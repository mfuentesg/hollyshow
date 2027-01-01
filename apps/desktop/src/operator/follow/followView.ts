import type { FollowProblem, FollowStatus } from "@hollyshow/protocol";

export type FollowKind =
  | "offline"
  | "lost"
  | "off"
  | "held"
  | "noSong"
  | "following"
  | "paused"
  | "stopped"
  | "marking"
  | FollowProblem;

export interface FollowView {
  kind: FollowKind;
  tone: "quiet" | "on" | "warn";
  song: string;
  /** The part of the song being played. */
  section: string | null;
  main: "connect" | "follow" | "resume" | "hold";
  /** How to solve what keeps the slides still, if anything does. */
  fix: "review" | "add" | null;
}

/** What the operator needs to know about following Holly Tracks: one state, one main action. */
export function followView(status: FollowStatus): FollowView {
  const { state, playback, problem } = status;
  const hasSong = Boolean(playback?.songId);
  const base = {
    song: hasSong ? playback!.title : "",
    section: playback?.sections?.[playback.sectionIndex ?? -1]?.name ?? null,
    fix: null,
  };
  if (!status.connected) {
    // It was following and playing: the slides stopped on their own, which must be noticed.
    const lost = state === "following" && hasSong;
    return {
      ...base,
      kind: lost ? "lost" : "offline",
      tone: lost ? "warn" : "quiet",
      main: "connect",
    };
  }
  // A song missing from the service adds itself once it is followed.
  const review = problem && problem !== "notInService" ? ("review" as const) : null;
  if (state === "off") return { ...base, kind: "off", tone: "quiet", main: "follow", fix: review };
  if (state === "held") return { ...base, kind: "held", tone: "warn", main: "resume", fix: review };
  // A rehearsal: nothing moves by itself, whatever else is going on.
  if (status.marking) return { ...base, kind: "marking", tone: "warn", main: "hold", fix: review };
  if (!hasSong) return { ...base, kind: "noSong", tone: "quiet", main: "hold" };
  if (problem) return { ...base, kind: problem, tone: "warn", main: "hold", fix: review ?? "add" };
  const phase = playback!.phase;
  return {
    ...base,
    kind: phase === "playing" ? "following" : phase,
    tone: phase === "playing" ? "on" : "quiet",
    main: "hold",
  };
}
