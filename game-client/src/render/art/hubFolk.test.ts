import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_RESIDENT_SHEET,
  FUNCTION_NPC_SHEETS,
  PROP_NPC_SHEETS,
  folkClip,
  folkLook,
  npcProp,
  type FolkSheets,
} from "./hubFolk";
import type { ArtManifest } from "./manifest";

/** A stand-in for the art library: which sheets exist and which clips each carries. */
function sheets(table: Record<string, string[]>): FolkSheets {
  return {
    sheet: (name) =>
      table[name] && {
        animations: Object.fromEntries(table[name].map((a) => [a, {}])),
      },
  };
}

const BAKED = sheets({
  folk_resident_trousers: ["idle", "walk", "idle_slate", "walk_slate"],
  folk_resident_skirt: ["idle", "walk", "idle_flax", "walk_flax"],
  folk_spirewarden: ["idle", "walk"],
  folk_quartermaster: ["idle", "walk"],
});

const resident = (appearance?: string) => ({
  function: "" as const,
  appearance,
});

describe("folkLook", () => {
  it.each([
    // the build's first palette is its plain clips; the others are variants
    ["rust_trousers", "folk_resident_trousers", undefined],
    ["slate_trousers", "folk_resident_trousers", "slate"],
    ["green_skirt", "folk_resident_skirt", undefined],
    ["flax_skirt", "folk_resident_skirt", "flax"],
  ])(
    "should draw a resident in %s from %s, variant %s",
    (appearance, sheet, variant) => {
      expect(folkLook(resident(appearance), BAKED)).toEqual({ sheet, variant });
    },
  );

  it("should give a palette the build was not baked in the build's own first palette", () => {
    expect(folkLook(resident("rust_skirt"), BAKED)).toEqual({
      sheet: "folk_resident_skirt",
      variant: undefined,
    });
  });

  it.each([["purple_cloak"], ["nonsense"], [""], [undefined]])(
    "should fall back to the default villager for %s",
    (appearance) => {
      expect(folkLook(resident(appearance), BAKED)).toEqual({
        sheet: DEFAULT_RESIDENT_SHEET,
        variant: undefined,
      });
    },
  );

  describe("a bespoke folk sheet (FS-R4MYX R18)", () => {
    const WITH_CONFESSOR = sheets({
      folk_resident_trousers: ["idle", "walk"],
      folk_confessor: ["idle", "walk"],
    });

    it("should draw the confessor from folk_confessor when the art has it", () => {
      expect(folkLook(resident("confessor"), WITH_CONFESSOR)).toEqual({
        sheet: "folk_confessor",
        variant: undefined,
      });
    });

    it("should draw the confessor as the default villager while the sheet is not baked", () => {
      expect(folkLook(resident("confessor"), BAKED)).toEqual({
        sheet: DEFAULT_RESIDENT_SHEET,
        variant: undefined,
      });
    });

    it("should take a bespoke sheet only for a look it names, not for any bare word", () => {
      // folk_quartermaster is baked, but it is a function NPC's, not a resident's look
      expect(folkLook(resident("quartermaster"), BAKED)).toEqual({
        sheet: DEFAULT_RESIDENT_SHEET,
        variant: undefined,
      });
    });

    // Old Mosswick (FS-6J5F3 §E R35, §B R14): the hermit's own sheet once baked, the villager until then
    it("should draw the hermit from folk_hermit when the art has it, and as the default villager until then", () => {
      const withHermit = sheets({ folk_resident_trousers: ["idle", "walk"], folk_hermit: ["idle", "walk"] });
      expect(folkLook(resident("hermit"), withHermit)).toEqual({ sheet: "folk_hermit", variant: undefined });
      expect(folkLook(resident("hermit"), BAKED)).toEqual({ sheet: DEFAULT_RESIDENT_SHEET, variant: undefined });
    });

    // FS-RSRDG §G R45: Ishra, the Ashmar Sands' resident, appearance `lantern_bearer`
    it("should draw the lantern-bearer from folk_lantern_bearer once baked, the default villager until then", () => {
      const withIshra = sheets({ folk_resident_trousers: ["idle", "walk"], folk_lantern_bearer: ["idle", "walk"] });
      expect(folkLook(resident("lantern_bearer"), withIshra)).toEqual({ sheet: "folk_lantern_bearer", variant: undefined });
      expect(folkLook(resident("lantern_bearer"), BAKED)).toEqual({ sheet: DEFAULT_RESIDENT_SHEET, variant: undefined });
    });

    // FS-T1V3G: Mother Silt, the Forlorn Fen's resident, appearance `bog_witch`
    it("should draw the bog-witch from folk_bog_witch once baked, the default villager until then", () => {
      const withSilt = sheets({ folk_resident_trousers: ["idle", "walk"], folk_bog_witch: ["idle", "walk"] });
      expect(folkLook(resident("bog_witch"), withSilt)).toEqual({ sheet: "folk_bog_witch", variant: undefined });
      expect(folkLook(resident("bog_witch"), BAKED)).toEqual({ sheet: DEFAULT_RESIDENT_SHEET, variant: undefined });
    });

    // FS-R1SG7 §G R30: Tamsa, Ain Veshan's Keeper of the Spring, appearance `spring_keeper`
    it("should draw the spring keeper from folk_spring_keeper once baked, the default villager until then", () => {
      const withTamsa = sheets({ folk_resident_trousers: ["idle", "walk"], folk_spring_keeper: ["idle", "walk"] });
      expect(folkLook(resident("spring_keeper"), withTamsa)).toEqual({ sheet: "folk_spring_keeper", variant: undefined });
      expect(folkLook(resident("spring_keeper"), BAKED)).toEqual({ sheet: DEFAULT_RESIDENT_SHEET, variant: undefined });
    });

    it("should keep drawing builds and palettes as before beside it", () => {
      expect(folkLook(resident("slate_trousers"), BAKED)).toEqual({
        sheet: "folk_resident_trousers",
        variant: "slate",
      });
    });
  });

  it.each([
    ["storyteller", "folk_resident_trousers"],
    ["storekeeper", "folk_quartermaster"],
    // the Confessor as a function NPC keeps his bespoke sheet (FS-8RZ51 § Change: A reset at the Confessor, U30)
    ["confessor", "folk_confessor"],
  ] as const)("should draw the %s NPC as their own character", (fn, sheet) => {
    expect(folkLook({ function: fn, appearance: "" }, BAKED)).toEqual({
      sheet,
      variant: undefined,
    });
  });

  it("should draw a function the client does not know as the default villager", () => {
    expect(
      folkLook(
        { function: "ferryman" as "storyteller", appearance: "" },
        BAKED,
      ),
    ).toEqual({ sheet: DEFAULT_RESIDENT_SHEET, variant: undefined });
  });

  it("should ignore a variant whose clips are missing from the sheet", () => {
    const partial = sheets({
      folk_resident_trousers: ["idle", "walk", "idle_slate"],
    });
    expect(folkLook(resident("slate_trousers"), partial)).toEqual({
      sheet: "folk_resident_trousers",
      variant: undefined,
    });
  });
});

describe("folkClip", () => {
  it("should play the plain clip without a variant", () => {
    expect(folkClip("walk", undefined)).toBe("walk");
  });

  it("should play the variant's clip with one", () => {
    expect(folkClip("idle", "slate")).toBe("idle_slate");
  });
});

// Every build appearance and function the hub sends today (read-only reference:
// game-server/game-service/internal/game/hub_map.go, hubResidents and hubNPCs). The bespoke
// `confessor` has its own test below: its sheet is baked (I-R4MYX-9), so it must not fall back.
const HUB_RESIDENTS = [
  "rust_trousers",
  "green_skirt",
  "slate_trousers",
  "flax_skirt",
];
const HUB_FUNCTIONS = ["storyteller", "storekeeper", "confessor"] as const;

describe("the shipped hub folk (public/art/manifest.json)", () => {
  const manifest = JSON.parse(
    readFileSync(join(__dirname, "../../../public/art/manifest.json"), "utf8"),
  ) as ArtManifest;
  const art: FolkSheets = { sheet: (name) => manifest.sheets[name] };

  it.each(HUB_RESIDENTS)(
    "should resolve %s to its own baked build and palette, not the fallback",
    (appearance) => {
      const look = folkLook(resident(appearance), art);
      const [palette, build] = appearance.split("_");
      expect(look.sheet).toBe(`folk_resident_${build}`);
      const sheet = manifest.sheets[look.sheet];
      // a palette is either the build's plain clips or a variant it carries
      if (look.variant) expect(look.variant).toBe(palette);
      for (const clip of ["idle", "walk"])
        expect(
          sheet.animations[folkClip(clip, look.variant)],
          clip,
        ).toBeDefined();
    },
  );

  it("should bake each resident palette exactly once across a build's clips", () => {
    // two residents of one build must not both land on its plain clips
    const looks = HUB_RESIDENTS.map((a) => folkLook(resident(a), art));
    const keys = looks.map((l) => `${l.sheet}:${l.variant ?? ""}`);
    expect(new Set(keys).size).toBe(HUB_RESIDENTS.length);
  });

  it("should resolve the confessor to the baked folk_confessor, not the fallback", () => {
    // a misnamed bake (or a misnamed BESPOKE_FOLK_SHEETS entry) would quietly draw the villager
    const look = folkLook(resident("confessor"), art);
    expect(look).toEqual({ sheet: "folk_confessor", variant: undefined });
    for (const clip of ["idle", "walk"])
      expect(
        manifest.sheets.folk_confessor.animations[clip],
        clip,
      ).toBeDefined();
  });

  it.each(HUB_FUNCTIONS)(
    "should give the %s NPC a baked sheet of their own",
    (fn) => {
      const look = folkLook({ function: fn, appearance: "" }, art);
      expect(look.sheet).toBe(FUNCTION_NPC_SHEETS[fn]);
      expect(manifest.sheets[look.sheet]).toBeDefined();
    },
  );

  it.each([DEFAULT_RESIDENT_SHEET, ...Object.values(FUNCTION_NPC_SHEETS)])(
    "%s is 8-way, idles and walks, looping, and records its head height",
    (name) => {
      const sheet = manifest.sheets[name];
      expect(sheet?.directions).toBe(8);
      expect(sheet.animations.idle.loop).toBe(true);
      expect(sheet.animations.walk.loop).toBe(true);
      expect(sheet.crown).toBeGreaterThan(manifest.tile.height);
    },
  );
});

// FS-R1SG7 §G R30, §J R43: Ain Veshan's folk in desert dress (read-only reference:
// game-server/game-service/internal/game/ain_veshan_map.go, its residents). The robes resolve
// through `folkLook` unchanged, as a third build; Tamsa is her own sheet. Master Ferrand's
// `slate_trousers` is the hub's, pinned above.
const AIN_VESHAN_ROBES = ["sand_robe", "indigo_robe", "ochre_robe"];

describe("the shipped Ain Veshan folk (public/art/manifest.json)", () => {
  const manifest = JSON.parse(
    readFileSync(join(__dirname, "../../../public/art/manifest.json"), "utf8"),
  ) as ArtManifest;
  const art: FolkSheets = { sheet: (name) => manifest.sheets[name] };

  it("should draw indigo_robe from the robe build in its indigo palette", () => {
    expect(folkLook(resident("indigo_robe"), art)).toEqual({ sheet: "folk_resident_robe", variant: "indigo" });
  });

  it("should give each robe palette its own clips, sand the plain ones", () => {
    const looks = AIN_VESHAN_ROBES.map((a) => folkLook(resident(a), art));
    expect(looks.map((l) => l.sheet)).toEqual(AIN_VESHAN_ROBES.map(() => "folk_resident_robe"));
    expect(looks.map((l) => l.variant)).toEqual([undefined, "indigo", "ochre"]);
    for (const look of looks)
      for (const clip of ["idle", "walk"])
        expect(manifest.sheets[look.sheet].animations[folkClip(clip, look.variant)], `${look.variant} ${clip}`).toBeDefined();
  });

  it("should resolve the spring keeper to the baked folk_spring_keeper, not the fallback", () => {
    expect(folkLook(resident("spring_keeper"), art)).toEqual({ sheet: "folk_spring_keeper", variant: undefined });
  });
});

// FS-S7HGK §E R17: the notice board is an NPC drawn as a baked prop, never a person: no folk sheet,
// no walk, no facing.
describe("npcProp (FS-S7HGK R17)", () => {
  it("should draw the notice board from its own prop sheet", () => {
    expect(npcProp({ function: "notice_board" })).toBe("notice_board");
  });

  it.each(["", ...HUB_FUNCTIONS] as const)("should draw an NPC of function %j as a person, with no prop", (fn) => {
    expect(npcProp({ function: fn })).toBeUndefined();
  });

  it("should keep the board out of the folk's sheets", () => {
    expect(Object.keys(FUNCTION_NPC_SHEETS)).not.toContain("notice_board");
  });

  it("should find every prop sheet baked as a still prop of one frame", () => {
    const manifest = JSON.parse(
      readFileSync(join(__dirname, "../../../public/art/manifest.json"), "utf8"),
    ) as ArtManifest;
    for (const name of Object.values(PROP_NPC_SHEETS)) {
      const sheet = manifest.sheets[name];
      expect(sheet, name).toBeDefined();
      expect(sheet.directions).toBe(1);
      expect(Object.values(sheet.animations).map((a) => a.frames.flat().length)).toEqual([1]);
    }
  });
});
