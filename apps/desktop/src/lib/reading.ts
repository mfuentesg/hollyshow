import type { Cue, ParallelLayout, Passage, Verse } from "@hollyshow/protocol";
import { parseReference, samePassage } from "./bibleRef";

const at = (chapter: number, verse: number) => chapter * 1000 + verse;

export function inPassage(v: Verse, p: Passage): boolean {
  const o = at(v.reference.chapter, v.reference.verse ?? 0);
  return (
    v.reference.book === p.start.book &&
    o >= at(p.start.chapter, p.start.verse ?? 0) &&
    o <= at(p.end.chapter, p.end.verse ?? 999)
  );
}

export function verseAt(book: string, chapter: number, verse: number): Passage {
  const r = { book, chapter, verse };
  return { start: r, end: r };
}

/** The slides a passage is read in: one per verse, or all of it in one. */
export function pagesOf(passage: Passage, verses: Verse[], perVerse: boolean): Passage[] {
  if (!perVerse) return [passage];
  const seen = new Set<number>();
  for (const v of verses)
    if (v.reference.verse && inPassage(v, passage))
      seen.add(at(v.reference.chapter, v.reference.verse));
  if (seen.size === 0) return [passage];
  return [...seen]
    .sort((a, b) => a - b)
    .map((o) => verseAt(passage.start.book, Math.floor(o / 1000), o % 1000));
}

export const isOneVerse = (p: Passage) =>
  p.start.verse !== null && samePassage(p, { ...p, end: p.start });

/** Whether `b` is the verse, or starts at the verse, right after `a`. */
export function follows(a: Passage, b: Passage): boolean {
  return (
    a.start.book === b.start.book &&
    a.end.chapter === b.start.chapter &&
    a.end.verse !== null &&
    b.start.verse === a.end.verse + 1
  );
}

/** The passage of a cue sent from the Bible screen. A reading of the service is not one: it moves
    with its own service. */
export function passageOf(cue: Cue | null): Passage | null {
  if (!cue || cue.itemId !== null || cue.slide.kind !== "bible") return null;
  return parseReference(cue.slide.label ?? "")?.passage ?? null;
}

/** Whether a cue is this passage, in these versions and this layout. */
export function shows(
  cue: Cue | null,
  passage: Passage | null,
  versions: string[],
  layout: ParallelLayout,
): boolean {
  const p = passageOf(cue);
  return (
    !!p &&
    !!passage &&
    samePassage(p, passage) &&
    cue!.slide.layout === layout &&
    cue!.slide.bible.map((c) => c.version).join() === versions.join()
  );
}
