import type { StateView } from "./generated/StateView";

/** Whether the congregation is looking at black: the panic button, or an output left black on its
    own after its monitor vanished. The stage screen is not counted. */
export function isBlack(view: Pick<StateView, "blackout" | "outputs" | "outputLayers">): boolean {
  return (
    view.blackout ||
    Object.entries(view.outputs).some(
      ([id, look]) => look?.enabled && look.kind !== "stage" && view.outputLayers[id]?.blackout,
    )
  );
}
