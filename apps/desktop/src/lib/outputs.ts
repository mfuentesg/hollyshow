import type { OutputLook } from "@hollyshow/protocol";

/** Whether people can see an output. `windows` maps each open window to its monitor (null when it
    has none), or is null before it is known. */
export type OutputState = "off" | "unknown" | "closed" | "noMonitor" | "showing";

export function outputState(
  look: OutputLook,
  windows: Record<string, number | null> | null,
  id: string,
): OutputState {
  if (!look.enabled) return "off";
  if (!windows) return "unknown";
  const monitor = windows[id];
  if (monitor === undefined) return "closed";
  return monitor === null ? "noMonitor" : "showing";
}

/** Name of an output as people know it, numbered only when there are several of its kind. */
export function outputName(
  outputs: Record<string, OutputLook>,
  id: string,
  t: (key: string, o?: Record<string, unknown>) => string,
): string {
  const kind = outputs[id]!.kind;
  const same = Object.keys(outputs).filter((x) => outputs[x]!.kind === kind);
  const name = t(`outputs.kind.${kind}`, { defaultValue: id });
  return same.length > 1 ? `${name} ${same.indexOf(id) + 1}` : name;
}
