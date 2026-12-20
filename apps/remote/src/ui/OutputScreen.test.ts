import { describe, expect, it } from "vitest";
import { outputIdFromPath } from "./OutputScreen";

describe("outputIdFromPath", () => {
  it("reads the output id of a TV screen", () => {
    expect(outputIdFromPath("/output/tv1")).toBe("tv1");
    expect(outputIdFromPath("/output/side-left/")).toBe("side-left");
  });
  it("ignores every other path", () => {
    expect(outputIdFromPath("/")).toBeNull();
    expect(outputIdFromPath("/output")).toBeNull();
    expect(outputIdFromPath("/output/a/b")).toBeNull();
    expect(outputIdFromPath("/output/../x")).toBeNull();
  });
});
