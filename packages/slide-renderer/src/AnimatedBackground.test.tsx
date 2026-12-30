import type { Background } from "@hollyshow/protocol";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SHADERS } from "./animated";
import { BackgroundContent } from "./BackgroundLayer";
import { defaultMediaResolver } from "./media";

const bg: Background = {
  kind: "animated",
  style: "aurora",
  base: "#0b1a2e",
  glow: "#1f4e8c",
  accent: "#5b3fa8",
  dim: 0.35,
};

describe("animated background", () => {
  it("has a shader for every style", () => {
    expect(Object.keys(SHADERS).sort()).toEqual(
      ["aurora", "crystals", "lights", "mist", "nebula", "silk", "stars", "water"].sort(),
    );
  });

  it("darkens behind the words and keeps the colours without WebGL", () => {
    const html = renderToString(
      <BackgroundContent
        spec={{ bg, overrideId: null }}
        resolve={defaultMediaResolver}
        live={false}
      />,
    );
    expect(html).toContain("<canvas");
    expect(html).toContain("linear-gradient(180deg, #0b1a2e, #1f4e8c)");
    expect(html).toMatch(/data-dim[^>]*opacity:0\.35/);
  });
});
