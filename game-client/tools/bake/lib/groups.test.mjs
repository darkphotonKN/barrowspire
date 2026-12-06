// The group-scoped bake (bake.mjs BAKE_GROUPS, lib/groups.mjs): the named groups' pages and sheets
// replaced, every other entry of manifest.json kept as it is, in the order a full bake writes.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CLIENT_ROOT } from "./source.mjs";
import { groupOfAtlas, groupRows, mergeManifest, parseGroups } from "./groups.mjs";

const page = (image, extra = {}) => ({ image, width: 64, height: 64, sha256: image, ...extra });
const sheet = (atlas, extra = {}) => ({ atlas, animations: { idle: { fps: 4, loop: true, frames: [[{ x: 0, y: 0 }]] } }, ...extra });
const base = (atlases, sheets) => ({ version: 1, tile: { w: 64, h: 32 }, facings: ["s"], atlases, sheets });

describe("BAKE_GROUPS, parsed", () => {
  it("reads a comma-separated list of groups, ignoring blanks", () => {
    expect(parseGroups("fen, hut,,wildlife ")).toEqual(new Set(["fen", "hut", "wildlife"]));
  });

  it("is null when unset or empty, so the bake bakes the whole catalogue", () => {
    expect(parseGroups(undefined)).toBeNull();
    expect(parseGroups(" , ")).toBeNull();
  });
});

describe("the group of a page", () => {
  it("is its key without the page number", () => {
    expect(groupOfAtlas("wildlife-2")).toBe("wildlife");
    expect(groupOfAtlas("head_knight_base_f_orc-0")).toBe("head_knight_base_f_orc");
  });
});

describe("the catalogue rows a group bake bakes", () => {
  const rows = [
    { name: "creature_boar_base", group: "wildlife" },
    { name: "creature_wolf_base", group: "wildlife" },
    { name: "reeds", group: "fen" },
    { name: "char_knight_base", group: "knight", layers: { family: "knight" } },
  ];

  it("keeps the named groups' rows only, in catalogue order", () => {
    expect(groupRows(rows, new Set(["fen", "wildlife"])).map((r) => r.name)).toEqual(["creature_boar_base", "creature_wolf_base", "reeds"]);
  });

  it("refuses a group the catalogue has no row in, so a typo never bakes nothing", () => {
    expect(() => groupRows(rows, new Set(["fen", "fenn"]))).toThrow(/fenn/);
  });

  it("refuses a layered figure's group, whose families and heads span groups", () => {
    expect(() => groupRows(rows, new Set(["knight"]))).toThrow(/layered/);
  });
});

describe("the manifest a group bake merges", () => {
  const old = base(
    { "folk-0": page("folk-0.png"), "hound-0": page("hound-0.png"), "wildlife-0": page("wildlife-0.png"), "wildlife-1": page("wildlife-1.png"), "wildlife-2": page("wildlife-2.png") },
    { folk_confessor: sheet("folk-0"), creature_hound_base: sheet("hound-0"), creature_boar_base: sheet("wildlife-0", { animations: { idle: { fps: 4, loop: true, frames: [] }, walk: { fps: 8, loop: true, atlas: "wildlife-1", frames: [] } } }), creature_stoat: sheet("wildlife-2") },
  );
  const fresh = base(
    { "fen-0": page("fen-0.png"), "wildlife-0": page("wildlife-0.png"), "wildlife-1": page("wildlife-1.png", { sha256: "new" }) },
    { reeds: sheet("fen-0"), creature_boar_base: sheet("wildlife-0"), creature_wolf_base: sheet("wildlife-1") },
  );
  const { manifest, stale } = mergeManifest(old, fresh, new Set(["fen", "wildlife"]));

  it("keeps every other group's pages and sheets exactly as they were", () => {
    expect(manifest.atlases["folk-0"]).toBe(old.atlases["folk-0"]);
    expect(manifest.atlases["hound-0"]).toBe(old.atlases["hound-0"]);
    expect(manifest.sheets.folk_confessor).toBe(old.sheets.folk_confessor);
    expect(manifest.sheets.creature_hound_base).toBe(old.sheets.creature_hound_base);
  });

  it("replaces the named groups' pages and sheets with the fresh bake's, a sheet it no longer has dropped", () => {
    expect(manifest.atlases["wildlife-1"].sha256).toBe("new");
    expect(manifest.sheets.creature_boar_base).toBe(fresh.sheets.creature_boar_base);
    expect(manifest.sheets.creature_wolf_base).toBe(fresh.sheets.creature_wolf_base);
    expect(manifest.sheets.reeds).toBe(fresh.sheets.reeds);
    expect(manifest.sheets.creature_stoat).toBeUndefined();
  });

  it("lays the pages as a full bake does, groups sorted and each group's pages in order, the sheets by name", () => {
    expect(Object.keys(manifest.atlases)).toEqual(["fen-0", "folk-0", "hound-0", "wildlife-0", "wildlife-1"]);
    expect(Object.keys(manifest.sheets)).toEqual(["creature_boar_base", "creature_hound_base", "creature_wolf_base", "folk_confessor", "reeds"]);
  });

  it("names the named groups' old pages the fresh bake no longer has, and no other group's", () => {
    expect(stale).toEqual(["wildlife-2.png"]);
  });

  it("refuses a fresh bake whose facings differ from the manifest's", () => {
    expect(() => mergeManifest(old, { ...fresh, facings: ["s", "n"] }, new Set(["fen", "wildlife"]))).toThrow(/facings/);
  });

  it("refuses a fresh page outside the named groups", () => {
    expect(() => mergeManifest(old, fresh, new Set(["fen"]))).toThrow(/outside BAKE_GROUPS/);
  });

  // the committed manifest re-merged with its own entries for a group comes back byte for byte: the
  // order rule is the full bake's (bake.mjs createStream `finish`)
  it("gives back the committed manifest unchanged when a group bakes as it did", () => {
    const committed = JSON.parse(readFileSync(join(CLIENT_ROOT, "public", "art", "manifest.json"), "utf8"));
    for (const group of ["wildlife", "folk", "props", "creatures"]) {
      const named = (k) => groupOfAtlas(k) === group;
      const own = base(
        Object.fromEntries(Object.entries(committed.atlases).filter(([k]) => named(k))),
        Object.fromEntries(Object.entries(committed.sheets).filter(([, s]) => named(s.atlas))),
      );
      const same = { ...own, version: committed.version, tile: committed.tile, facings: committed.facings };
      const merged = mergeManifest(committed, same, new Set([group]));
      expect(JSON.stringify(merged.manifest), group).toBe(JSON.stringify(committed));
      expect(merged.stale, group).toEqual([]);
    }
  });
});
