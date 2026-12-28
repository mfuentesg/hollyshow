import type { FollowStatus } from "@hollyshow/protocol";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import i18n from "../i18n";
import { renderApp } from "../test-utils";

async function connected(patch: Partial<FollowStatus>) {
  const r = renderApp("/operator");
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

describe("FollowChip", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("es");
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
});
