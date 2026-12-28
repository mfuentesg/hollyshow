import { describe, expect, it } from "vitest";
import i18n from "../i18n";
import { describeError } from "./errors";

describe("describeError", () => {
  it("explains a known code without the raw text", async () => {
    await i18n.changeLanguage("es");
    expect(describeError({ code: "locked", message: "service mode" }, i18n.t)).toEqual({
      title: "HollyShow está bloqueado",
      detail: expect.stringContaining("Pulsa «Bloqueado»"),
    });
  });

  it("keeps the raw text of an unknown one for support", async () => {
    await i18n.changeLanguage("en");
    const n = describeError({ code: "io", message: "disk full" }, i18n.t);
    expect(n.title).toBe("That did not work");
    expect(n.code).toBe("io: disk full");
    await i18n.changeLanguage("es");
  });
});
