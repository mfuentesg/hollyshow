import type { HealthInfo } from "../api/host";

/** Frames the projector lost lately. The host only counts them since its window opened. */
export interface OutputWatch {
  dropped: number;
  /** Lost in the current bad spell. */
  lost: number;
  lostAt: number | null;
}

/** How long a bad spell stays in view after its last lost frame. */
export const RECENT_MS = 60_000;
/** One or two slow frames happen when something loads; from here on it can be seen. */
const NOTICEABLE = 3;
/** Slower than film: motion breaks up. A 30 Hz projector is fine. */
const SLOW_FPS = 24;

export function watchOutput(
  prev: OutputWatch | null,
  health: HealthInfo | null,
  now: number,
): OutputWatch | null {
  if (!health) return prev;
  const dropped = health.droppedFrames;
  // The first look, or a window opened again: count from here.
  if (!prev || dropped < prev.dropped) return { dropped, lost: 0, lostAt: null };
  if (dropped === prev.dropped) return prev;
  const same = prev.lostAt !== null && now - prev.lostAt <= RECENT_MS;
  return { dropped, lost: (same ? prev.lost : 0) + dropped - prev.dropped, lostAt: now };
}

export type OutputProblem = { kind: "dropped"; count: number } | { kind: "slow"; fps: number };

/** What is wrong with the picture people see, if anything is. */
export function outputProblem(
  watch: OutputWatch | null,
  health: HealthInfo | null,
  now: number,
): OutputProblem | null {
  if (watch?.lostAt != null && now - watch.lostAt <= RECENT_MS && watch.lost >= NOTICEABLE)
    return { kind: "dropped", count: watch.lost };
  // 0 fps: no output window has reported.
  if (health && health.fps > 0 && health.fps < SLOW_FPS)
    return { kind: "slow", fps: Math.round(health.fps) };
  return null;
}
