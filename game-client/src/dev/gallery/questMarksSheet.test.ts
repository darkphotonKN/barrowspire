import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The owner's quests browser check, 2026-12-11 (I-VHYYH-19): the gallery's quest marks stand where the
// town and a field stand theirs (FS-VHYYH R54). The scenes keep their gaps private, so they are read here.

const src = (file: string) => readFileSync(path.resolve(__dirname, file), "utf8");
const gap = (source: string, name: string) => Number(new RegExp(`const ${name} = (\\d+);`).exec(source)?.[1]);

describe("the gallery's quest marks sheet", () => {
  const sheet = src("questMarksSheet.ts");

  it("should stand a name and a sigil by the town's gaps", () => {
    const hub = src("../../scenes/HubScene.ts");
    expect(gap(sheet, "NAME_GAP")).toBe(gap(hub, "NAME_GAP"));
    expect(gap(sheet, "SIGIL_GAP")).toBe(gap(hub, "SIGIL_GAP"));
  });

  it("should stand a field resident's name by the field's gap", () => {
    expect(gap(sheet, "NAME_GAP")).toBe(gap(src("../../scenes/fieldResidentViews.ts"), "NAME_GAP"));
  });
});
