import { lyricSlide } from "@hollyshow/protocol";
import { SlideView, defaultTheme } from "@hollyshow/slide-renderer";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("SlideView mount", () => {
  it("does not start a transition on mount (no stale outgoing layer)", () => {
    // jsdom has no layout, so the first frame is fitted for the default 1920x1080 box: fading out
    // of it would leave an oversized copy of the slide on screen.
    const theme = {
      ...defaultTheme,
      transition: { ...defaultTheme.transition, kind: "crossfade" as const, durationMs: 300 },
    };
    const { container } = render(
      <SlideView slide={lyricSlide("s", null, ["Hola"])} theme={theme} />,
    );
    expect(container.querySelectorAll("[data-slide-frame]")).toHaveLength(1);
  });

  it("still cross-fades when the slide changes", () => {
    const theme = {
      ...defaultTheme,
      transition: { ...defaultTheme.transition, kind: "crossfade" as const, durationMs: 300 },
    };
    const { container, rerender } = render(
      <SlideView slide={lyricSlide("a", null, ["Uno"])} theme={theme} />,
    );
    rerender(<SlideView slide={lyricSlide("b", null, ["Dos"])} theme={theme} />);
    expect(container.querySelectorAll("[data-slide-frame]").length).toBeGreaterThanOrEqual(2);
  });
});
