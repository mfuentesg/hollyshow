import type { Cue, ShowEntry, Slide } from "@hollyshow/protocol";
import { describe, expect, it } from "vitest";
import {
  THUMB_MAX,
  THUMB_MIN,
  THUMB_SCROLL,
  blocksOf,
  canMove,
  scrollToShow,
  nextAnnounced,
  suggestNext,
  takeOffered,
  thumbSlide,
  thumbWidth,
} from "./ribbon";

const slide = (id: string, label: string | null, ...lines: string[]): Slide => ({
  id,
  kind: "lyrics",
  label,
  lines: lines.length ? lines : [id],
  translation: [],
  chart: [],
  bible: [],
  layout: "columns",
  media: null,
  footer: null,
  themeId: null,
  sizeGroup: null,
});
const entry = (itemId: string, n: number): ShowEntry => ({
  itemId,
  title: itemId,
  durationSecs: null,
  slides: Array.from({ length: n }, (_, i) => slide(`${itemId}:${i}`, null)),
});
const cue = (itemId: string | null, slideIndex: number): Cue => ({
  itemId,
  slideIndex,
  slide: slide("x", null),
});

describe("blocksOf", () => {
  it("joins the slides of one section and keeps where each block starts", () => {
    const b = blocksOf([slide("a", "Verso 1"), slide("b", "Verso 1"), slide("c", "Coro")]);
    expect(b.map((x) => [x.label, x.start, x.slides.length])).toEqual([
      ["Verso 1", 0, 2],
      ["Coro", 2, 1],
    ]);
  });
  it("keeps a section that comes back as its own block", () => {
    const b = blocksOf([slide("a", "Coro"), slide("b", "Verso 1"), slide("c", "Coro")]);
    expect(b.map((x) => x.label)).toEqual(["Coro", "Verso 1", "Coro"]);
    expect(new Set(b.map((x) => x.id)).size).toBe(3);
  });
  it("tells a chorus sung twice in a row from a long chorus", () => {
    const b = blocksOf([
      slide("a", "Coro", "uno"),
      slide("b", "Coro", "dos"),
      slide("c", "Coro", "uno"),
      slide("d", "Coro", "dos"),
    ]);
    expect(b.map((x) => x.slides.length)).toEqual([2, 2]);
  });
  it("puts slides without a section (text, image, countdown) in one unnamed block", () => {
    const b = blocksOf([slide("a", null), slide("b", null)]);
    expect(b).toHaveLength(1);
    expect(b[0]!.label).toBeNull();
  });
  it("has nothing to show without slides", () => expect(blocksOf([])).toEqual([]));
});

describe("takeOffered", () => {
  const show = [entry("a", 2), entry("empty", 0), entry("b", 2)];
  it("is not offered while «Next» shows that same slide", () => {
    expect(takeOffered(show, { live: cue("a", 0), preview: cue("a", 1) })).toBe(false);
    // «Next» skips an item without slides.
    expect(takeOffered(show, { live: cue("a", 1), preview: cue("b", 0) })).toBe(false);
  });
  it("is offered for any other slide", () => {
    expect(takeOffered(show, { live: cue("a", 0), preview: cue("b", 1) })).toBe(true);
    // A Bible passage prepared by itself: «Next» would not show it.
    expect(takeOffered(show, { live: cue("a", 0), preview: cue(null, 0) })).toBe(true);
    // At the end of the service «Next» goes nowhere.
    expect(takeOffered(show, { live: cue("b", 1), preview: cue("a", 0) })).toBe(true);
  });
  it("is not offered with nothing live: «Next» shows the prepared slide", () => {
    expect(takeOffered(show, { live: null, preview: cue("b", 1) })).toBe(false);
    expect(takeOffered(show, { live: cue(null, 0), preview: cue("b", 1) })).toBe(false);
  });
  it("is offered when only a passage is prepared and nothing is live", () => {
    expect(takeOffered(show, { live: null, preview: cue(null, 0) })).toBe(true);
  });
  it("is not offered for the slide that is already on screen", () => {
    expect(takeOffered(show, { live: cue("a", 1), preview: cue("a", 1) })).toBe(false);
  });
  it("is not offered with nothing prepared", () => {
    expect(takeOffered(show, { live: cue("a", 0), preview: null })).toBe(false);
  });
});

describe("thumbWidth", () => {
  it("fills the ribbon when every slide stays legible", () => {
    const w = thumbWidth(1400, 9, 5);
    expect(w).toBeGreaterThanOrEqual(THUMB_MIN);
    expect(w).toBeLessThanOrEqual(THUMB_MAX);
  });
  it("never goes under the legible size: it scrolls instead, with bigger slides", () => {
    expect(thumbWidth(1160, 9, 5)).toBe(THUMB_SCROLL);
    expect(thumbWidth(980, 30, 12)).toBe(THUMB_SCROLL);
  });
  it("does not blow up a single slide", () => expect(thumbWidth(1400, 1, 1)).toBe(THUMB_MAX));
  it("has an answer before it is measured", () => expect(thumbWidth(0, 9, 5)).toBe(THUMB_SCROLL));
});

describe("scrollToShow", () => {
  it("stays still while what matters is in sight", () => {
    expect(scrollToShow({ left: 0, width: 1000 }, 200, 600)).toBeNull();
  });
  it("brings it near the start when it is out on either side", () => {
    expect(scrollToShow({ left: 0, width: 1000 }, 1200, 1500)).toBe(1160);
    expect(scrollToShow({ left: 900, width: 1000 }, 300, 600)).toBe(260);
    expect(scrollToShow({ left: 900, width: 1000 }, 10, 300)).toBe(0);
  });
});

describe("thumbSlide", () => {
  const col = (version: string, text: string) => ({
    version,
    reference: "Juan 3:16",
    text,
    copyright: null,
  });
  it("leaves a song slide as it is, without the licence", () => {
    const s = { ...slide("a", "Coro", "Santo"), footer: "Dominio público" };
    expect(thumbSlide(s)).toEqual({ ...s, footer: null });
  });
  it("of a passage shows how the first version begins, cut between words", () => {
    const text =
      "Porque de tal manera amó Dios al mundo, que ha dado á su Hijo unigénito, para que todo";
    const out = thumbSlide({
      ...slide("b", "Juan 3:16"),
      kind: "bible",
      lines: [],
      bible: [col("RVR1909", text), col("KJV", "For God so loved")],
    });
    expect(out.bible).toEqual([]);
    expect(out.lines).toHaveLength(1);
    const shown = out.lines[0]!;
    expect(shown.endsWith("…")).toBe(true);
    expect(shown.length).toBeLessThanOrEqual(65);
    expect(text.startsWith(`${shown.slice(0, -1)} `)).toBe(true);
  });
  it("shows a short verse whole", () => {
    const s = { ...slide("c", "Juan 11:35"), lines: [], bible: [col("RVR1909", "Y lloró Jesús.")] };
    expect(thumbSlide(s).lines).toEqual(["Y lloró Jesús."]);
  });
});

describe("canMove", () => {
  const show = [entry("a", 2), entry("empty", 0), entry("b", 1)];
  it("goes both ways in the middle and stops at the ends", () => {
    expect(canMove(show, { live: cue("a", 1), preview: null })).toEqual({ prev: true, next: true });
    expect(canMove(show, { live: cue("a", 0), preview: null })).toEqual({
      prev: false,
      next: true,
    });
    expect(canMove(show, { live: cue("b", 0), preview: null })).toEqual({
      prev: true,
      next: false,
    });
  });
  it("only goes forward with nothing on screen, or with a passage that is not in the order", () => {
    expect(canMove(show, { live: null, preview: null })).toEqual({ prev: false, next: true });
    expect(canMove(show, { live: cue(null, 0), preview: null })).toEqual({
      prev: false,
      next: true,
    });
  });
  it("goes nowhere without slides", () => {
    expect(canMove([entry("e", 0)], { live: null, preview: null })).toEqual({
      prev: false,
      next: false,
    });
  });
});

describe("suggestNext", () => {
  const show = [entry("empty", 0), entry("a", 2), entry("b", 1)];
  it("offers what is being looked at", () => {
    expect(suggestNext(show, null, "b")).toEqual({ kind: "slide", itemId: "b", slideIndex: 0 });
  });
  it("offers the first slide of the service when nothing useful is being looked at", () => {
    for (const looking of [null, "empty"]) {
      expect(suggestNext(show, null, looking)).toEqual({
        kind: "slide",
        itemId: "a",
        slideIndex: 0,
      });
    }
  });
  it("offers what follows the live slide, not the live item again", () => {
    expect(suggestNext(show, cue("a", 0), "a")).toEqual({
      kind: "slide",
      itemId: "a",
      slideIndex: 1,
    });
  });
  it("does not announce another item while «Next» would go on with the live one", () => {
    expect(suggestNext(show, cue("a", 0), "b")).toMatchObject({ itemId: "a", slideIndex: 1 });
  });
  it("says it is the end, and that there is nothing to show", () => {
    expect(suggestNext(show, cue("b", 0), "b")).toEqual({ kind: "end" });
    expect(suggestNext([], null, null)).toEqual({ kind: "nothing" });
  });
});

describe("nextAnnounced", () => {
  const show = [entry("a", 2), entry("b", 1)];
  it("is the announced slide with nothing of the service on screen nor prepared", () => {
    for (const live of [null, cue(null, 0)])
      expect(nextAnnounced(show, { live, preview: null }, "b")).toMatchObject({
        itemId: "b",
        slideIndex: 0,
      });
  });
  it("leaves it to the host with something live or prepared, or nothing to show", () => {
    expect(nextAnnounced(show, { live: cue("a", 0), preview: null }, "b")).toBeNull();
    expect(nextAnnounced(show, { live: null, preview: cue("a", 1) }, "b")).toBeNull();
    expect(nextAnnounced([], { live: null, preview: null }, null)).toBeNull();
  });
});

describe("where «Next» goes on from", () => {
  const show = [entry("a", 2), entry("b", 2)];
  const loose = cue(null, 0);
  const resume = (itemId: string, slideIndex: number, shown: boolean) => ({
    itemId,
    slideIndex,
    shown,
  });

  it("after a loose passage, the slide after the last one of the service", () => {
    const on = { live: loose, preview: null, resume: resume("a", 0, true) };
    expect(nextAnnounced(show, on, "a")).toEqual({ kind: "slide", itemId: "a", slideIndex: 1 });
    expect(suggestNext(show, loose, "a", on.resume)).toEqual({
      kind: "slide",
      itemId: "a",
      slideIndex: 1,
    });
  });

  it("with nothing on screen, the item chosen", () => {
    const on = { live: null, preview: null, resume: resume("b", 0, false) };
    expect(nextAnnounced(show, on, "b")).toEqual({ kind: "slide", itemId: "b", slideIndex: 0 });
  });
});
