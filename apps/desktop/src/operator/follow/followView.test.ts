import type { FollowStatus, PlaybackState } from "@hollyshow/protocol";
import { describe, expect, it } from "vitest";
import { followView } from "./followView";

const playback = {
  songId: "T1",
  title: "La visión",
  phase: "playing",
  sections: [
    { sectionId: "a", name: "Verso 1" },
    { sectionId: "b", name: "Coro" },
  ],
  sectionIndex: 1,
} as PlaybackState;

const status = (patch: Partial<FollowStatus>): FollowStatus => ({
  state: "following",
  connected: true,
  playback,
  link: null,
  suggestedSong: null,
  suggestedSections: {},
  problem: null,
  leadMs: 1500,
  marking: false,
  marked: false,
  ...patch,
});

describe("followView", () => {
  it("follows: names the song and the section, and the way to stop", () => {
    expect(followView(status({}))).toEqual({
      kind: "following",
      tone: "on",
      song: "La visión",
      section: "Coro",
      main: "hold",
      fix: null,
    });
  });

  it("offers to resume when held, whatever the player does", () => {
    expect(followView(status({ state: "held" }))).toMatchObject({ kind: "held", main: "resume" });
    expect(
      followView(status({ state: "held", playback: { ...playback, phase: "stopped" } })),
    ).toMatchObject({ kind: "held", main: "resume" });
  });

  it("offers to start when it never followed", () => {
    expect(followView(status({ state: "off" }))).toMatchObject({ kind: "off", main: "follow" });
  });

  it("says the slides wait while the music is paused or stopped", () => {
    expect(followView(status({ playback: { ...playback, phase: "paused" } })).kind).toBe("paused");
    expect(followView(status({ playback: { ...playback, phase: "stopped" } })).kind).toBe(
      "stopped",
    );
  });

  it("says when the player has no song open", () => {
    expect(followView(status({ playback: null })).kind).toBe("noSong");
    expect(followView(status({ playback: { ...playback, songId: "" } })).kind).toBe("noSong");
  });

  it("tells a lost connection from one never made", () => {
    expect(followView(status({ connected: false }))).toMatchObject({
      kind: "lost",
      tone: "warn",
      main: "connect",
    });
    for (const patch of [{ playback: null }, { state: "off" as const }]) {
      expect(followView(status({ connected: false, ...patch }))).toMatchObject({
        kind: "offline",
        tone: "quiet",
        main: "connect",
      });
    }
  });

  it.each(["unlinked", "unlinkedSection", "needsReview", "notInService"] as const)(
    "puts the %s problem and its way out first",
    (problem) => {
      expect(followView(status({ problem }))).toMatchObject({
        kind: problem,
        tone: "warn",
        main: "hold",
        fix: problem === "notInService" ? "add" : "review",
      });
    },
  );

  it("still offers the fix while held, but not what following does by itself", () => {
    expect(followView(status({ state: "held", problem: "unlinked" })).fix).toBe("review");
    expect(followView(status({ state: "held", problem: "notInService" })).fix).toBeNull();
  });
});
