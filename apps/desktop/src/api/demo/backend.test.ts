import { describe, expect, it } from "vitest";
import { createDemoBackend } from "./backend";

describe("demo show", () => {
  it("starts every song on its title", async () => {
    const demo = createDemoBackend();
    await demo.api.dispatch({ kind: "goTo", itemId: "i-santo", slideIndex: 0, target: "live" });
    expect(demo.state.live?.slide.id).toBe("#title:i-santo");
    expect(demo.state.live?.slide.label).toBeNull();
    expect(demo.state.live?.slide.lines).toHaveLength(1);
  });
});
