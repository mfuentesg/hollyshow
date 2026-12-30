import type { Cue, ShowEntry, Slide, Resume } from "@hollyshow/protocol";

/** One section of a song as it is sung: its slides, together. */
export interface Block {
  id: string;
  /** Name of the section; none for text, images and countdowns. */
  label: string | null;
  /** Index of its first slide in the item. */
  start: number;
  slides: Slide[];
}

const words = (s: Slide) => JSON.stringify([s.lines, s.bible]);

/** Slides as the blocks of the ribbon. A section sung twice in a row is two blocks. */
export function blocksOf(slides: Slide[]): Block[] {
  const out: Block[] = [];
  slides.forEach((s, i) => {
    const last = out.at(-1);
    const again = last && s.label !== null && words(last.slides[0]!) === words(s);
    if (last && last.label === s.label && !again) last.slides.push(s);
    else out.push({ id: `${i}:${s.label ?? ""}`, label: s.label, start: i, slides: [s] });
  });
  return out;
}

/** Where «Next» goes: the same rule as the host (`next_target` in `crates/core/src/reducer.rs`). */
function nextSlide(show: ShowEntry[], live: Cue | null, preview: Cue | null, resume?: Resume) {
  const at = (c: Cue | null) => {
    const e = c?.itemId ? show.findIndex((x) => x.itemId === c.itemId) : -1;
    return e >= 0 && c!.slideIndex < show[e]!.slides.length ? { e, s: c!.slideIndex } : null;
  };
  const from = at(live);
  if (!from) {
    const prepared = at(preview);
    if (prepared) return prepared;
    // Where the service was, or what the operator chose.
    const r = resume ? show.findIndex((x) => x.itemId === resume.itemId) : -1;
    if (r >= 0) {
      const count = show[r]!.slides.length;
      const s = resume!.slideIndex + (resume!.shown ? 1 : 0);
      if (s < count) return { e: r, s };
      const e = show.findIndex((x, i) => i > r && x.slides.length > 0);
      return e < 0 ? null : { e, s: 0 };
    }
  }
  if (from && from.s + 1 < show[from.e]!.slides.length) return { e: from.e, s: from.s + 1 };
  const e = show.findIndex((x, i) => i > (from?.e ?? -1) && x.slides.length > 0);
  return e < 0 ? null : { e, s: 0 };
}

type OnScreen = { live: Cue | null; preview: Cue | null; resume?: Resume };

/** Whether the slide on screen belongs to the service. */
function placed(show: ShowEntry[], live: Cue | null): boolean {
  const e = live?.itemId ? show.find((x) => x.itemId === live.itemId) : undefined;
  return !!e && live!.slideIndex < e.slides.length;
}

/** Whether «Previous» and «Next» lead anywhere: the same rules as the host. */
export function canMove(show: ShowEntry[], { live, preview, resume }: OnScreen) {
  const e = show.findIndex((x) => x.itemId === live?.itemId);
  return {
    prev:
      placed(show, live) &&
      (live!.slideIndex > 0 || show.slice(0, e).some((x) => x.slides.length > 0)),
    next: nextSlide(show, live, preview, resume) !== null,
  };
}

export type Suggestion =
  { kind: "slide"; itemId: string; slideIndex: number } | { kind: "end" } | { kind: "nothing" };

/** With nothing prepared, the slide that comes: what follows the one on screen or, when none of the
    service is on screen, the start of the item being looked at. */
export function suggestNext(
  show: ShowEntry[],
  live: Cue | null,
  looking: string | null,
  resume?: Resume,
): Suggestion {
  const next = nextSlide(show, live, null, resume);
  // The host's own memory of the service counts as much as what is on screen.
  const known = !!resume && show.some((x) => x.itemId === resume.itemId);
  if (next && (placed(show, live) || known))
    return { kind: "slide", itemId: show[next.e]!.itemId, slideIndex: next.s };
  const seen = show.find((x) => x.itemId === looking);
  if (seen && seen.slides.length > 0 && looking !== live?.itemId)
    return { kind: "slide", itemId: seen.itemId, slideIndex: 0 };
  if (next) return { kind: "slide", itemId: show[next.e]!.itemId, slideIndex: next.s };
  return { kind: show.some((x) => x.slides.length > 0) ? "end" : "nothing" };
}

/** What «Next» shows when the host's own rule would not do: with nothing on screen nor prepared, the
    slide announced as next. Null leaves it to the host. */
export function nextAnnounced(
  show: ShowEntry[],
  { live, preview, resume }: OnScreen,
  looking: string | null,
): { itemId: string; slideIndex: number } | null {
  if (preview || placed(show, live)) return null;
  const next = suggestNext(show, live, looking, resume);
  return next.kind === "slide" ? next : null;
}

/** Whether the prepared slide needs its own button: it does unless «Next» already shows it, or it
    is the one on screen. */
export function takeOffered(show: ShowEntry[], { live, preview, resume }: OnScreen): boolean {
  if (!preview) return false;
  if (live?.itemId && live.itemId === preview.itemId && live.slideIndex === preview.slideIndex)
    return false;
  const next = nextSlide(show, live, preview, resume);
  return !(next && show[next.e]!.itemId === preview.itemId && next.s === preview.slideIndex);
}

/** Under this a slide cannot be read. */
export const THUMB_MIN = 138;
/** Size when they do not all fit: the ribbon scrolls, so they need not be squeezed. */
export const THUMB_SCROLL = 164;
export const THUMB_MAX = 176;
/** The same measures as `.blk` in ribbon.css. */
const PAD = 12;
const GAP = 8;
const BLOCK_GAP = 6;

/** Width of a slide in the ribbon: as wide as they fit, or a legible one and a scroll. */
export function thumbWidth(available: number, slides: number, blocks: number, extra = 0): number {
  if (slides === 0) return THUMB_MAX;
  const fixed = blocks * PAD + (slides - blocks) * GAP + (blocks - 1) * BLOCK_GAP + extra;
  const w = Math.floor((available - fixed) / slides);
  return w < THUMB_MIN ? THUMB_SCROLL : Math.min(w, THUMB_MAX);
}

/** Room left before what is brought into sight, so that it shows there is more behind. */
const PEEK = 40;

/** Where to scroll so that `from`–`to` is in sight, or null if it already is. */
export function scrollToShow(
  view: { left: number; width: number },
  from: number,
  to: number,
): number | null {
  if (from >= view.left && to <= view.left + view.width) return null;
  return Math.max(0, from - PEEK);
}

/** Words of a passage that still read at the size of the ribbon. */
const PASSAGE_CHARS = 64;

/** What a slide says when it is this small: no licence, and of a passage only how its first
    version begins. Two columns of verses would be specks. */
export function thumbSlide(slide: Slide): Slide {
  const first = slide.bible[0];
  if (!first) return { ...slide, footer: null };
  const cut = first.text.slice(0, PASSAGE_CHARS + 1).lastIndexOf(" ");
  const text = first.text.length > PASSAGE_CHARS ? `${first.text.slice(0, cut)}…` : first.text;
  return {
    ...slide,
    kind: "lyrics",
    lines: [text],
    bible: [],
    footer: null,
    sizeGroup: null,
  };
}
