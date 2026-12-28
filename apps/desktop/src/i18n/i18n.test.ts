import { describe, expect, it } from "vitest";
import en from "./en.json";
import es from "./es.json";
import updateEn from "../operator/update/update.en.json";
import updateEs from "../operator/update/update.es.json";

function keys(o: object, prefix = ""): string[] {
  return Object.entries(o).flatMap(([k, v]) =>
    typeof v === "object" && v !== null ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe("i18n catalogs", () => {
  it.each([
    ["app", es, en],
    ["update", updateEs, updateEn],
  ])("es and en define the same keys: %s", (_name, a, b) => {
    expect(keys(b).sort()).toEqual(keys(a).sort());
  });

  it("no text is empty", () => {
    const empty = (o: object): string[] =>
      Object.entries(o).flatMap(([k, v]) =>
        typeof v === "object" && v !== null ? empty(v) : v === "" ? [k] : [],
      );
    expect([es, en, updateEs, updateEn].flatMap(empty)).toEqual([]);
  });
});
