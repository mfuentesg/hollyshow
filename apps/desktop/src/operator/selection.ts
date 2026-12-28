import type { ShowEntry } from "@hollyshow/protocol";
import { cmd } from "../lib/cmd";
import { nextAnnounced } from "../lib/ribbon";
import type { OperatorCtx } from "./OperatorContext";

/** Entry shown in the slide grid: the selected one, else the live one, else the first with slides. */
export function selectedEntry(op: Pick<OperatorCtx, "p" | "selectedItemId">): ShowEntry | null {
  const { show, view } = op.p;
  return (
    show.find((e) => e.itemId === op.selectedItemId) ??
    show.find((e) => e.itemId === view.live?.itemId) ??
    show.find((e) => e.slides.length > 0) ??
    null
  );
}

/** «Next», from its button, the keyboard or the palette: it shows what «Up next» announces. */
export function goNext(op: Pick<OperatorCtx, "p" | "selectedItemId" | "send">): void {
  const { show, view } = op.p;
  const to = nextAnnounced(show, view, selectedEntry(op)?.itemId ?? null);
  void op.send(to ? cmd.goTo(to.itemId, to.slideIndex, "live") : cmd.next(view));
}
