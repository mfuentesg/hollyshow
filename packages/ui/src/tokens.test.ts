// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { tokens } from "./tokens";

describe("design tokens", () => {
  it("tokens.ts values appear in tokens.css", () => {
    const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8").toLowerCase();
    for (const v of Object.values(tokens)) expect(css).toContain(v.toLowerCase());
  });
});

/** Hex values of one theme; the light one only lists what changes. */
function theme(selector: string): Record<string, string> {
  const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
  const block = css.slice(css.indexOf(selector)).split("\n}")[0]!;
  return Object.fromEntries(
    [...block.matchAll(/--hs-([a-z-]+): (#[0-9a-f]{3,6});/g)].map((m) => [m[1]!, m[2]!]),
  );
}
function luminance(hex: string): number {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join("") : hex.slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

const dark = theme('[data-theme="dark"]');
const light = { ...dark, ...theme('[data-theme="light"] {') };

describe.each([
  ["dark", dark],
  ["light", light],
])("contrast of the %s theme (WCAG AA)", (_name, t) => {
  const surfaces = ["bg", "chrome", "surface", "card"];
  it.each(["text", "text-secondary", "accent-text", "danger-text", "live-text", "preview-text"])(
    "%s reads on every surface",
    (text) => {
      for (const s of [...surfaces, "elevated"]) {
        // Links and states are not used on a control's face.
        if (s === "elevated" && text === "preview-text") continue;
        expect(contrast(t[text]!, t[s]!), `${text} on ${s}`).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
  it.each([
    ["on-accent", "accent"],
    ["on-accent", "accent-hover"],
    ["on-amber", "amber"],
    ["amber-text", "amber-tint"],
    ["danger-text", "danger-tint"],
    ["live-text", "live-tint"],
    ["text", "danger-tint"],
    ["text", "amber-tint"],
    ["link", "link-tint"],
    ["on-state", "live"],
    ["on-state", "preview"],
    ["on-ok", "ok"],
    ["on-black", "black"],
    ["chip-blue-text", "chip-blue"],
    ["text", "key"],
    ["text", "key-hover"],
    ["text", "key-press"],
    ["accent-text", "accent-tint-hover"],
    ["on-accent", "accent-press"],
    ["danger-text", "danger-hover"],
  ])("%s reads on %s", (text, fill) => {
    expect(contrast(t[text]!, t[fill]!)).toBeGreaterThanOrEqual(4.5);
  });
  it("edges, focus and lamps stand out", () => {
    for (const mark of ["edge", "field-edge", "accent", "amber-line", "ok"]) {
      for (const s of surfaces) {
        expect(contrast(t[mark]!, t[s]!), `${mark} on ${s}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
