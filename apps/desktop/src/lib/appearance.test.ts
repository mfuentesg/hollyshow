import { afterEach, describe, expect, it } from "vitest";
import { resolveTheme, setAppearance, startAppearance } from "./appearance";

afterEach(() => {
  setAppearance("dark");
  delete document.documentElement.dataset.theme;
  window.localStorage.clear();
});

describe("appearance", () => {
  it("is dark until the operator asks for something else", () => {
    startAppearance("#/operator");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("paints the stored theme before the first render", () => {
    window.localStorage.setItem("hollyshow.ui.theme", "light");
    startAppearance("#/operator");
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it.each(["#/output/main", "#/output/aux1", "#/stage"])("never themes %s", (hash) => {
    window.localStorage.setItem("hollyshow.ui.theme", "light");
    startAppearance(hash);
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it("follows the system only when asked to", () => {
    expect(resolveTheme("system", true)).toBe("light");
    expect(resolveTheme("system", false)).toBe("dark");
    expect(resolveTheme("dark", true)).toBe("dark");
  });
});
