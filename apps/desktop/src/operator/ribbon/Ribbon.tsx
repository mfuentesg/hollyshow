import type { Slide, Theme } from "@hollyshow/protocol";
import { SlideView } from "@hollyshow/slide-renderer";
import { forwardRef, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { scrollToShow, thumbSlide, thumbWidth } from "../../lib/ribbon";

/** Scrolls a ribbon, if it must, to have the tiles `from`–`to` in sight. */
export function showTiles(el: HTMLElement, from: number, to: number): void {
  const tiles = el.querySelectorAll<HTMLElement>("[data-slide-tile]");
  const first = tiles[from];
  const last = tiles[to] ?? first;
  if (!first || !last) return;
  const base = el.getBoundingClientRect().left - el.scrollLeft;
  const x = scrollToShow(
    { left: el.scrollLeft, width: el.clientWidth },
    first.getBoundingClientRect().left - base,
    last.getBoundingClientRect().right - base,
  );
  if (x === null) return;
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollTo?.({ left: x, behavior: calm ? "auto" : "smooth" });
}

/** The song as one ribbon of sections: the same on the service screen (to move along it) and in
    the editor (to put it in order). Children are the `<li className="blk">` of each section. */
export function Ribbon({
  label,
  slides,
  blocks,
  children,
  trackRef,
}: {
  label: string;
  /** How many slides and sections it shows, to size them. */
  slides: number;
  blocks: number;
  children: ReactNode;
  trackRef?: React.RefObject<HTMLUListElement | null>;
}) {
  const own = useRef<HTMLUListElement>(null);
  const ref = trackRef ?? own;
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const { paddingLeft, paddingRight } = getComputedStyle(el);
      setWidth(el.clientWidth - (parseFloat(paddingLeft) || 0) - (parseFloat(paddingRight) || 0));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return (
    <ul
      ref={ref as React.RefObject<HTMLUListElement>}
      className="cinta"
      aria-label={label}
      style={{ "--thumb": `${thumbWidth(width, slides, blocks)}px` } as React.CSSProperties}
    >
      {children}
    </ul>
  );
}

/** A slide small enough for the ribbon: same words, colours and background, but drawn with the
    text as large as it fits. What it looks like for real is in the monitors. */
export const Thumb = forwardRef<HTMLSpanElement, { slide: Slide; theme: Theme }>(function Thumb(
  { slide, theme },
  ref,
) {
  const big = useMemo<Theme>(
    () => ({
      ...theme,
      margins: { top: 5, right: 4, bottom: 5, left: 4 },
      font: { ...theme.font, maxPx: theme.font.maxPx * 1.7 },
    }),
    [theme],
  );
  const plain = useMemo(() => thumbSlide(slide), [slide]);
  return (
    <span className="blk__thumb" ref={ref}>
      <SlideView slide={plain} theme={big} />
    </span>
  );
});
