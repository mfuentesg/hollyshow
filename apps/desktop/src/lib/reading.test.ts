import type { Cue, Verse } from "@hollyshow/protocol";
import { describe, expect, it } from "vitest";
import { parseReference } from "./bibleRef";
import { follows, isOneVerse, pagesOf, passageOf, shows, verseAt } from "./reading";

const p = (s: string) => parseReference(s)!.passage;
const v = (chapter: number, verse: number): Verse => ({
  reference: { book: "John", chapter, verse },
  text: "",
  marks: [],
});
const cue = (label: string, itemId: string | null = null) =>
  ({
    itemId,
    slideIndex: 0,
    slide: { kind: "bible", label, layout: "columns", bible: [{ version: "RVR1909" }] },
  }) as unknown as Cue;

describe("pagesOf", () => {
  it("reads verse by verse, across chapters too", () => {
    const verses = [v(3, 35), v(3, 36), v(4, 1), v(4, 2), v(3, 36)];
    expect(pagesOf(p("Jn 3:36-4:1"), verses, true)).toEqual([
      verseAt("John", 3, 36),
      verseAt("John", 4, 1),
    ]);
  });
  it("keeps it whole when asked, or when there is no text", () => {
    expect(pagesOf(p("Jn 3:16-18"), [v(3, 16)], false)).toEqual([p("Jn 3:16-18")]);
    expect(pagesOf(p("Jn 3:16-18"), [], true)).toEqual([p("Jn 3:16-18")]);
  });
});

it("knows which verse comes right after the one on screen", () => {
  expect(follows(p("Jn 3:16"), p("Jn 3:17"))).toBe(true);
  expect(follows(p("Jn 3:16-18"), p("Jn 3:19-20"))).toBe(true);
  expect(follows(p("Jn 3:16"), p("Jn 3:18"))).toBe(false);
  expect(follows(p("Jn 3"), p("Jn 3:1"))).toBe(false);
  expect(isOneVerse(p("Jn 3:16"))).toBe(true);
  expect(isOneVerse(p("Jn 3"))).toBe(false);
});

it("recognises what it sent, whatever the language of the version", () => {
  expect(passageOf(cue("John 3:16–18"))).toEqual(p("Jn 3:16-18"));
  expect(passageOf(cue("Juan 3:16", "a-reading-of-the-service"))).toBeNull();
  expect(shows(cue("Juan 3:16"), p("Jn 3:16"), ["RVR1909"], "columns")).toBe(true);
  expect(shows(cue("Juan 3:16"), p("Jn 3:16"), ["RVR1909", "KJV"], "columns")).toBe(false);
  expect(shows(cue("Juan 3:16"), p("Jn 3:16"), ["RVR1909"], "stacked")).toBe(false);
});
