import { describe, expect, it } from "vitest";
import { ago } from "./ago";

const now = Date.parse("2026-12-28T12:00:00Z");
const before = (ms: number) => new Date(now - ms).toISOString();

describe("ago", () => {
  it("speaks in the largest unit that fits", () => {
    expect(ago(before(5 * 60_000), now, "es")).toBe("hace 5 minutos");
    expect(ago(before(3 * 3_600_000), now, "es")).toBe("hace 3 horas");
    expect(ago(before(24 * 3_600_000), now, "es")).toBe("ayer");
    expect(ago(before(5 * 60_000), now, "en")).toBe("5 minutes ago");
  });

  it("has no answer for the last minute, a clock ahead or an unreadable date", () => {
    expect(ago(before(20_000), now, "es")).toBeNull();
    expect(ago(before(-90_000), now, "es")).toBeNull();
    expect(ago("nope", now, "es")).toBeNull();
  });
});
