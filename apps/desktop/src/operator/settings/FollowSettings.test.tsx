import type { PlaybackState } from "@hollyshow/protocol";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import i18n from "../../i18n";
import { renderApp } from "../../test-utils";

const playback: PlaybackState = {
  hostId: "h",
  songToken: "t",
  songId: "T1",
  title: "Santo",
  artist: null,
  capoSongId: null,
  phase: "playing",
  setlistIndex: null,
  sections: [
    {
      sectionId: "V",
      name: "Verse 1",
      type: "verse",
      startBeat: 0,
      lengthBeats: 16,
      capoSection: null,
    },
    {
      sectionId: "V",
      name: "Verse 1",
      type: "verse",
      startBeat: 16,
      lengthBeats: 16,
      capoSection: null,
    },
  ],
  sectionIndex: 0,
  queuedIndex: null,
  beat: 0,
  bpm: 72,
  pass: 0,
  nextIndex: null,
  leadMs: null,
};

async function setup() {
  const r = renderApp("/operator/settings/tracks");
  const found = await r.backend.api.query({ kind: "searchSongs", text: "", limit: 1 });
  const { song } = await r.backend.api.query({ kind: "getSong", id: found.items[0]!.id });
  r.backend.follow.connected = true;
  r.backend.follow.playback = playback;
  r.backend.follow.suggestedSong = song!.id;
  r.backend.follow.suggestedSections = { V: song!.sections[0]!.id };
  return { ...r, song: song! };
}

describe("FollowSettings", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("es");
  });

  it("says when no player is connected", async () => {
    renderApp("/operator/settings/tracks");
    expect(await screen.findByText("Holly Tracks no está conectado")).toBeInTheDocument();
  });

  it("prefills the suggestion, one row per section, and saves only on Save", async () => {
    const user = userEvent.setup();
    const { backend, song } = await setup();
    const rows = await screen.findAllByLabelText("Verse 1", undefined, { timeout: 3000 });
    expect(rows).toHaveLength(1);
    await waitFor(() => expect(rows[0]).toHaveValue(`id:${song.sections[0]!.id}`));
    expect(screen.getByLabelText("Canción en HollyShow")).toHaveValue(song.id);
    expect(backend.follow.link).toBeNull();
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(backend.follow.link).toEqual({
        tracksSongId: "T1",
        songId: song.id,
        sections: { V: { kind: "section", id: song.sections[0]!.id } },
      }),
    );
  });

  it("says why nothing moves while the player is stopped", async () => {
    const { backend } = await setup();
    backend.follow.playback = { ...playback, phase: "stopped" };
    expect(
      await screen.findByText("Holly Tracks está detenido: la letra no cambia.", undefined, {
        timeout: 3000,
      }),
    ).toBeInTheDocument();
  });

  it("holds and resumes following", async () => {
    const user = userEvent.setup();
    const { backend } = await setup();
    await user.click(await screen.findByRole("button", { name: "Seguir" }));
    await waitFor(() => expect(backend.follow.state).toBe("following"));
    await user.click(await screen.findByRole("button", { name: "Pausar" }, { timeout: 3000 }));
    await waitFor(() => expect(backend.follow.state).toBe("held"));
  });

  it("changes how long before a part its lyrics appear", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator/settings/tracks");
    const lead = await screen.findByRole("combobox", { name: "Adelantar la letra" });
    expect(lead).toHaveValue("1500");
    expect(lead).toHaveAccessibleDescription("Necesita que Holly Tracks avise qué parte viene.");
    await user.selectOptions(lead, "2000");
    expect(backend.follow.leadMs).toBe(2000);
    await waitFor(() => expect(lead).toHaveValue("2000"));
  });

  it("names the songs of Holly Tracks that would not follow", async () => {
    const { backend } = renderApp("/operator/settings/tracks");
    backend.followCatalog = {
      total: 3,
      songs: [
        { tracksSongId: "A", title: "Santo", songId: "s1", parts: ["Puente", "Coro 2"] },
        { tracksSongId: "B", title: "Nueva", songId: null, parts: [] },
      ],
    };
    const card = await screen.findByRole(
      "region",
      { name: "Canciones por corregir" },
      { timeout: 6000 },
    );
    expect(card).toHaveTextContent("Santo");
    expect(card).toHaveTextContent("Sin letra para: Puente, Coro 2");
    expect(card).toHaveTextContent("No está en HollyShow");
    expect(card).toHaveTextContent("2 de 3 canciones de Holly Tracks no seguirán bien.");
  }, 10000);
});
