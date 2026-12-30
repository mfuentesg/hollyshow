import type { Background } from "@hollyshow/protocol";
import { useEffect, useRef, type CSSProperties } from "react";
import { paintFrame } from "./animated";

export type AnimatedSpec = Extract<Background, { kind: "animated" }>;

const FPS = 30;
/** The frame a still picture (thumbnail) shows. */
const STILL_SECONDS = 20;

const fill: CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%" };

/** Clock shared by every window, so the monitor and the projector move together. */
const now = () => (Date.now() / 1000) % 10_000;

/** Draws `bg` into `canvas` at `width` x `height`; false without WebGL. */
export function drawAnimated(
  canvas: HTMLCanvasElement,
  bg: AnimatedSpec,
  width: number,
  height: number,
  seconds = STILL_SECONDS,
): boolean {
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const { style, base, glow, accent } = bg;
  return paintFrame(ctx, { style, colors: [base, glow, accent], width, height, seconds });
}

export function AnimatedBackground({ bg, live }: { bg: AnimatedSpec; live: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { style, base, glow, accent } = bg;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    // Half resolution: the shapes are soft and it costs a quarter of the work.
    const draw = (seconds?: number) =>
      drawAnimated(
        canvas,
        bg,
        Math.min(960, Math.max(160, Math.round(canvas.clientWidth / 2))),
        Math.min(540, Math.max(90, Math.round(canvas.clientHeight / 2))),
        seconds,
      );
    if (!live) {
      draw();
      return;
    }
    let last = 0;
    let frame = 0;
    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      if (t - last < 1000 / FPS - 2) return;
      last = t;
      draw(now());
    };
    frame = requestAnimationFrame(loop);
    draw(now());
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [style, base, glow, accent, live]);

  return (
    <div style={{ ...fill, background: `linear-gradient(180deg, ${base}, ${glow})` }}>
      <canvas ref={ref} style={fill} />
      <div data-dim style={{ ...fill, background: "#000", opacity: bg.dim }} />
    </div>
  );
}
