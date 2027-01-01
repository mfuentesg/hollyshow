import type { FollowStatus } from "@hollyshow/protocol";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import i18n from "../../i18n";
import { renderApp } from "../../test-utils";

async function connected(patch: Partial<FollowStatus>, path = "/operator") {
  const r = renderApp(path);
  // A song no service holds yet.
  const songId = "song-new";
  const found = await r.backend.api.query({ kind: "searchSongs", text: "Amazing", limit: 1 });
  const { song } = await r.backend.api.query({ kind: "getSong", id: found.items[0]!.id });
  await r.backend.host.saveSong({ ...song!, id: songId, title: "Nueva" });
  Object.assign(r.backend.follow, {
    connected: true,
    link: { tracksSongId: "T1", songId, sections: {} },
    ...patch,
  });
  return { ...r, songId };
}

describe("FollowBar", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("es");
  });

  it("stays out of the way of someone who does not use Holly Tracks", async () => {
    const r = renderApp("/operator");
    await screen.findByRole("complementary", { name: "Orden del culto" });
    await waitFor(() => expect(screen.queryByRole("region", { name: "Holly Tracks" })).toBeNull());
    expect(r.backend.follow.state).toBe("off");
  });

  it("resumes with the R key", async () => {
    const user = userEvent.setup();
    const { backend } = await connected({ state: "held" });
    await screen.findByRole("button", { name: "Retomar" }, { timeout: 3000 });
    await user.keyboard("r");
    await waitFor(() => expect(backend.follow.state).toBe("following"));
  });

  it("does nothing with R unless it is paused", async () => {
    const user = userEvent.setup();
    const { backend } = await connected({ state: "off" });
    await screen.findByRole("button", { name: "Seguir la música" }, { timeout: 3000 });
    await user.keyboard("r");
    expect(backend.follow.state).toBe("off");
  });

  it("marks the times in a rehearsal, and stops", async () => {
    const user = userEvent.setup();
    const playback = {
      songId: "T1",
      title: "Nueva",
      phase: "playing",
      sections: [],
      sectionIndex: null,
    } as unknown as FollowStatus["playback"];
    const { backend } = await connected({ state: "following", playback });
    await user.click(
      await screen.findByRole("button", { name: "Marcar tiempos" }, { timeout: 3000 }),
    );
    await waitFor(() => expect(backend.follow.marking).toBe(true));
    await screen.findByText("Marcando tiempos", undefined, { timeout: 3000 });
    await user.click(screen.getByRole("button", { name: "Terminar de marcar" }));
    await waitFor(() => expect(backend.follow.marking).toBe(false));
  });

  it("resumes following from the main screen", async () => {
    const user = userEvent.setup();
    const { backend } = await connected({ state: "held" });
    await user.click(await screen.findByRole("button", { name: "Retomar" }, { timeout: 3000 }));
    await waitFor(() => expect(backend.follow.state).toBe("following"));
  });

  it("adds the playing song to the service while following", async () => {
    const { backend, songId } = await connected({ state: "following", problem: "notInService" });
    await waitFor(
      async () => {
        const list = await backend.api.query({ kind: "listPlaylists" });
        const all = await Promise.all(
          list.items.map((p) => backend.api.query({ kind: "getPlaylist", id: p.id })),
        );
        const songs = all.flatMap((r) => r.playlist?.items ?? []);
        expect(songs.some((i) => i.content.kind === "song" && i.content.songId === songId)).toBe(
          true,
        );
      },
      { timeout: 3000 },
    );
  });

  it("adds it from any other screen too", async () => {
    const { backend, songId } = await connected(
      { state: "following", problem: "notInService" },
      "/operator/songs",
    );
    await waitFor(
      async () => {
        const id = await backend.host.getActivePlaylistId();
        const { playlist } = await backend.api.query({ kind: "getPlaylist", id: id! });
        expect(
          playlist?.items.some((i) => i.content.kind === "song" && i.content.songId === songId),
        ).toBe(true);
      },
      { timeout: 3000 },
    );
  });

  it("sits with the slides, not in the footer, and explains the pause", async () => {
    await connected({ state: "held" });
    const bar = await screen.findByRole("region", { name: "Holly Tracks" });
    await within(bar).findByText("En pausa: tú mueves las diapositivas", undefined, {
      timeout: 3000,
    });
    expect(bar.closest("footer")).toBeNull();
    expect(within(bar).getByText(/cambias la pantalla a mano/)).toBeInTheDocument();
  });

  it("keeps the focus on the same button when the state changes", async () => {
    const user = userEvent.setup();
    await connected({ state: "held" });
    await user.click(await screen.findByRole("button", { name: "Retomar" }, { timeout: 3000 }));
    expect(await screen.findByRole("button", { name: "Pausar" })).toHaveFocus();
  });

  it("opens the Holly Tracks panel without turning remote control on", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator", { remoteEnabled: false });
    // Someone who follows, with the player gone.
    backend.follow.state = "held";
    const bar = await screen.findByRole("region", { name: "Holly Tracks" });
    await user.click(await within(bar).findByRole("button", { name: "Conectar" }));
    expect(await screen.findByRole("dialog", { name: "Control remoto" })).toBeInTheDocument();
    expect((await backend.host.getPairing()).enabled).toBe(false);
  });
});
