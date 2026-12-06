import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { MONSTER_LOOKS, PLAYER_REFERENCE_SHEET, monsterLook } from "@/render/creatures/monsters";
import { palette } from "@/utils/canvasPalette";
import { characterSheet, classStem, figureLayers, type FigureWho } from "./animationSelect";
import { ArtLibrary } from "./library";
import { RACE_APPEARANCE, RACE_IDS } from "@/data/raceAppearance";
import { SPECIALIZATIONS } from "@/data/specializations";
import { DEFAULT_RESIDENT_SHEET, FUNCTION_NPC_SHEETS, folkLook } from "./hubFolk";
import { FIELD_LORE } from "@/ui/fieldLore";
import { RESIDENT_ART_PAGES, shippedManifest } from "./artLoader.standin";
import { sheetAtlases, type ArtManifest } from "./manifest";
import {
  AWAITING_WORLD_ART,
  BANDIT_ART,
  ENCOUNTER_ART,
  FIGURE_GROUPS,
  FLOOR_SCOPED_GROUPS,
  HEAD_ART,
  NPC_ART,
  ON_DEMAND_ART,
  PREVIEW_ART,
  WHOLE_FIGURE_ART,
  RESIDENT_ART,
  VARIANT_ART,
  VARNHOLD_ART,
  SCENE_ART,
  SCENE_SCOPED_GROUPS,
  SPEC_LOOK_ART,
  atlasGroup,
  banditLook,
  encounterLook,
  fieldArt,
  figureGroups,
  npcArtFor,
  onDemandFor,
  poolGroups,
  sceneAtlases,
  specLookFor,
  type OnDemandGroup,
} from "./sceneArt";

const manifest = shippedManifest();

const sorted = (keys: Iterable<string>) => [...keys].sort();

/** FS-C8VM7 §G R41: the Spire variants' groups, each named by its variant id. */
const VARIANT_GROUPS = [
  "ghast", "ravener", "ashen_archer", "wight_archer", "cave_troll", "blood_troll", "plague_thrall",
  "blightborn", "shade", "phantom", "banshee", "goblin", "goblin_cutthroat", "goblin_reaver",
  "goblin_warchief", "ogre", "ogre_mauler", "ogre_tyrant", "dark_warrior", "dark_reaper",
];

/**
 * The on-demand groups whose bakes are still to come, by id. Each lapses on its own: once the
 * manifest has pages on one, the check that none is baked yet fails until it is struck here. None
 * today: the zones' bake (2026-12-06) landed the Barrens' fallen, the undead knight, the Sands'
 * creatures and the mummy ({@link ZONE_ON_DEMAND_GROUPS}), and the wolf into `wildlife`.
 */
const AWAITING_BAKE: readonly string[] = [];

/** The sheets each look on a group {@link AWAITING_BAKE} is promised by its bake issue, by name. */
const PROMISED_SHEETS: Readonly<Record<string, readonly string[]>> = {};

/**
 * The zones' on-demand creature groups, baked (FS-94CK3 §J R53): the Barrens' fallen. The Sands'
 * creatures' `sands` was one until the Sands' row took it over (I-RSRDG-9), the undead knight's
 * `undead_knight` until the castle floors' rows and the Barrens' did (I-94CK3-11), and the tombs'
 * mummy's `tomb` until the tomb levels' rows did (I-RSRDG-10).
 */
const ZONE_ON_DEMAND_GROUPS = ["barrens"];

/**
 * The scene-scoped zone groups ({@link AWAITING_WORLD_ART}) whose bakes are still to come. Each
 * lapses on its own: once the manifest has pages on one, the check that none is baked yet fails
 * until it is struck here. None today ({@link ZONE_KIT_GROUPS} are baked).
 */
const KIT_AWAITING_BAKE: readonly string[] = [];

/**
 * The zone groups baked ahead of their worlds ({@link AWAITING_WORLD_ART}): none today. The Sands'
 * desert kit (I-RSRDG-12) was one until the Sands' scene row took it over, the Barrens' props and the
 * Gatewarden (I-94CK3-16) and the castle's exterior (I-94CK3-17) until the Barrens' row did
 * (I-94CK3-5), the castle's dressing and grand stairs (I-94CK3-18) and Sir Corvane (I-94CK3-19) until
 * the castle floors' rows did (I-94CK3-11), and the tombs' kit (I-RSRDG-13) and the mummy-king
 * (I-RSRDG-15) until the tomb levels' rows did (I-RSRDG-10).
 */
const ZONE_KIT_GROUPS: readonly string[] = [];

/** The castle floors' own groups (FS-94CK3 §J R54–R56, I-94CK3-11): its dressing, its knight, Sir Corvane. */
const CASTLE_GROUPS = ["castle", "undead_knight", "knight_lord"];

/** The tomb levels' own groups (FS-RSRDG §E R33, R36, I-RSRDG-10): their kit, the mummy, the kings. */
const TOMB_GROUPS = ["tomb_kit", "tomb", "mummy_king"];

/** The five tomb levels (FS-RSRDG §B R10), and the three that hold a king (§D R25). */
const TOMB_LEVELS = ["tomb_veiled_queen", "tomb_scribe_priest_1", "tomb_scribe_priest_2", "tomb_nine_kings_1", "tomb_nine_kings_2"] as const;
const KINGS_LEVELS: readonly string[] = ["tomb_veiled_queen", "tomb_scribe_priest_2", "tomb_nine_kings_2"];

/** FS-1J1CB R15: the eight spec looks' groups, `<stem>_<spec>`. */
const SPEC_LOOK_GROUPS = [
  "knight_guardian", "knight_berserker", "wizard_spellwarden", "wizard_pyromancer", "archer_hunter",
  "archer_shadow_ranger", "mercenary_duelist", "mercenary_sellsword",
];

/** FS-4X983 E5: each class's whole-figure group, `<stem>_whole`, written out. */
const WHOLE_GROUPS = ["knight_whole", "wizard_whole", "archer_whole", "mercenary_whole"];

/** Groups the shipped manifest has pages on. */
const bakedGroups = (m: ArtManifest) => new Set(Object.keys(m.atlases).map(atlasGroup));

describe("the scene art table (FS-C4JWH §A)", () => {
  it("should hold exactly the FS's rows (R4)", () => {
    expect(SCENE_ART).toEqual({
      MainMenuScene: [],
      CharacterCreationScene: [],
      HubScene: ["folk"],
      FieldScene: {
        gentle_meadows: ["wildlife", "folk"],
        forlorn_fen: ["fodder", "fen", "fen_dead", "folk"],
        wayfarers_road: ["wildlife", "folk", "road", "bandits"],
        ashmar_sands: ["folk", "desert", "sands"],
        greywold_barrens: ["fodder", "creatures", "barrens_kit", "castle_exterior", "folk", "road", "undead_knight"],
        varnhold_hall: ["castle", "undead_knight"],
        varnhold_galleries: ["castle", "undead_knight"],
        varnhold_quarters: ["castle", "undead_knight"],
        varnhold_keep: ["castle", "undead_knight", "knight_lord"],
        tomb_veiled_queen: ["tomb_kit", "tomb", "mummy_king"],
        tomb_scribe_priest_1: ["tomb_kit", "tomb"],
        tomb_scribe_priest_2: ["tomb_kit", "tomb", "mummy_king"],
        tomb_nine_kings_1: ["tomb_kit", "tomb"],
        tomb_nine_kings_2: ["tomb_kit", "tomb", "mummy_king"],
        dev_test_room: ["creatures", "boss"],
        dev_cellar_1: [],
        dev_cellar_2: [],
      },
      BarrowspireScene: ["creatures", "boss", "mercenary_whole"],
    });
  });

  it("should take the scene-scoped groups from the table, and only those (R2)", () => {
    expect(sorted(SCENE_SCOPED_GROUPS)).toEqual(
      sorted(["bandits", "barrens_kit", "blood_demon", "boss", "castle_exterior", "creatures", "encounter", "desert", "fodder", "fen", "fen_dead", "folk", "merchant", "road", "sands", "wildlife", ...VARIANT_GROUPS, ...ZONE_ON_DEMAND_GROUPS, ...ZONE_KIT_GROUPS, ...CASTLE_GROUPS, ...TOMB_GROUPS, ...AWAITING_BAKE, ...KIT_AWAITING_BAKE, ...SPEC_LOOK_GROUPS, ...HEAD_ART.map((row) => row.group), ...PREVIEW_ART, ...WHOLE_GROUPS]),
    );
  });

  it("should name each atlas page's group by its key without the page number (R1)", () => {
    expect(atlasGroup("boss-1")).toBe("boss");
    expect(atlasGroup("knight-1")).toBe("knight");
    // a class's first page is its whole figure's own group (FS-4X983 E5)
    expect(atlasGroup("knight-0")).toBe("knight_whole");
    expect(atlasGroup("some-long-name-12")).toBe("some-long-name");
  });

  it("should give each field its own groups, and an unknown field gentle_meadows' (R5)", () => {
    expect(fieldArt("gentle_meadows")).toEqual(["wildlife", "folk"]);
    expect(fieldArt("forlorn_fen")).toEqual(["fodder", "fen", "fen_dead", "folk"]);
    expect(fieldArt("ashmar_sands")).toEqual(["folk", "desert", "sands"]);
    expect(fieldArt("wayfarers_road")).toEqual(["wildlife", "folk", "road", "bandits"]);
    expect(fieldArt("greywold_barrens")).toEqual(["fodder", "creatures", "barrens_kit", "castle_exterior", "folk", "road", "undead_knight"]);
    expect(fieldArt("varnhold_hall")).toEqual(["castle", "undead_knight"]);
    expect(fieldArt("varnhold_keep")).toEqual(["castle", "undead_knight", "knight_lord"]);
    expect(fieldArt("tomb_scribe_priest_1")).toEqual(["tomb_kit", "tomb"]);
    expect(fieldArt("tomb_nine_kings_2")).toEqual(["tomb_kit", "tomb", "mummy_king"]);
    expect(fieldArt("dev_test_room")).toEqual(["creatures", "boss"]);
    expect(fieldArt("some_new_field")).toEqual(["wildlife", "folk"]);
    expect(fieldArt(undefined)).toEqual(["wildlife", "folk"]);
    expect(fieldArt("toString")).toEqual(["wildlife", "folk"]);
  });

  // a spec look or a head group not yet baked is skipped, not an error (FS-1J1CB R26, FS-4X983 R26)
  it("should name only groups the shipped manifest has, every variant group among them (FS-C8VM7 §H)", () => {
    const groups = bakedGroups(manifest);
    for (const group of SCENE_SCOPED_GROUPS)
      if (!FIGURE_GROUPS.has(group) && !AWAITING_BAKE.includes(group) && !KIT_AWAITING_BAKE.includes(group)) expect(groups, group).toContain(group);
    for (const group of VARIANT_GROUPS) expect(groups, group).toContain(group);
  });
});

describe("a scene's atlas pages (FS-C4JWH §A R3, §B R6–R7)", () => {
  // the archer's hound (FS-X2CMM R47) is a group no table names, so resident (§A R3)
  // and the mercenary's and the wizard's layered figures on their groups' later pages, their
  // default heads with them (FS-4X983 R24, R25); their other hairstyles are on demand (R26)
  // and the zones' kits no table names yet: a field hut's
  it("should hold the 32 resident pages and no scene-scoped one at boot", () => {
    expect(RESIDENT_ART_PAGES).toHaveLength(32);
    expect(sorted(sceneAtlases(manifest, RESIDENT_ART))).toEqual([...RESIDENT_ART_PAGES]);
  });

  it("should keep the tome and altar's group resident, and no variant group (FS-3103M §I, ADR-0081)", () => {
    const boot = sceneAtlases(manifest, RESIDENT_ART).map(atlasGroup);
    expect(boot).toContain("summoning");
    expect(SCENE_SCOPED_GROUPS.has("summoning")).toBe(false);
    for (const group of VARIANT_GROUPS) expect(boot).not.toContain(group);
  });

  it("should keep the creator's preview groups out of the boot download and every scene's set (FS-4X983 R34)", () => {
    const boot = sceneAtlases(manifest, RESIDENT_ART).map(atlasGroup);
    const preloaded = Object.values(SCENE_ART).flatMap((row) => (Array.isArray(row) ? row : Object.values(row).flat())) as string[];
    expect(bakedGroups(manifest)).toContain("knight_preview");
    for (const group of PREVIEW_ART) {
      expect(boot).not.toContain(group);
      expect(preloaded).not.toContain(group);
      expect(FIGURE_GROUPS.has(group)).toBe(true);
    }
  });

  it("should keep the sealed floor's props resident, so the run draws them on any floor (FS-5FZ4J §K R57)", () => {
    expect(sceneAtlases(manifest, RESIDENT_ART).map(atlasGroup)).toContain("sealed");
    expect(SCENE_SCOPED_GROUPS.has("sealed")).toBe(false);
  });

  it.each([
    ["the hub", SCENE_ART.HubScene, ["folk-0", "folk-1"]],
    ["gentle_meadows", fieldArt("gentle_meadows"), ["wildlife-0", "wildlife-1", "wildlife-2", "folk-0", "folk-1"]],
    ["forlorn_fen", fieldArt("forlorn_fen"), ["fodder-0", "fodder-1", "fen-0", "fen_dead-0", "fen_dead-1", "folk-0", "folk-1"]],
    ["ashmar_sands", fieldArt("ashmar_sands"), ["folk-0", "folk-1", "desert-0", "sands-0", "sands-1"]],
    [
      "greywold_barrens",
      fieldArt("greywold_barrens"),
      ["fodder-0", "fodder-1", "creatures-0", "creatures-1", "creatures-2", "creatures-3", "creatures-4", "barrens_kit-0", "castle_exterior-0", "folk-0", "folk-1", "road-0", "undead_knight-0", "undead_knight-1"],
    ],
    ["varnhold_hall", fieldArt("varnhold_hall"), ["castle-0", "undead_knight-0", "undead_knight-1"]],
    [
      "varnhold_keep",
      fieldArt("varnhold_keep"),
      ["castle-0", "undead_knight-0", "undead_knight-1", "knight_lord-0", "knight_lord-1", "knight_lord-2", "knight_lord-3", "knight_lord-4"],
    ],
    ["wayfarers_road", fieldArt("wayfarers_road"), ["wildlife-0", "wildlife-1", "wildlife-2", "folk-0", "folk-1", "road-0", "bandits-0", "bandits-1"]],
    ["tomb_nine_kings_1", fieldArt("tomb_nine_kings_1"), ["tomb_kit-0", "tomb-0", "tomb-1"]],
    ["tomb_veiled_queen", fieldArt("tomb_veiled_queen"), ["tomb_kit-0", "tomb-0", "tomb-1", "mummy_king-0", "mummy_king-1", "mummy_king-2", "mummy_king-3"]],
    ["the run", SCENE_ART.BarrowspireScene, ["boss-0", "boss-1", "boss-2", "creatures-0", "creatures-1", "creatures-2", "creatures-3", "creatures-4", "mercenary-0"]],
    ["the main menu", SCENE_ART.MainMenuScene, []],
    ["character creation", SCENE_ART.CharacterCreationScene, []],
  ])("should hold the resident pages plus %s's own", (_scene, groups, own) => {
    expect(sorted(sceneAtlases(manifest, groups))).toEqual(sorted([...RESIDENT_ART_PAGES, ...own]));
  });

  it("should keep a group the table does not name resident", () => {
    const grown = structuredClone(manifest);
    grown.atlases["newgroup-0"] = { ...manifest.atlases["props-0"], image: "newgroup-0.png" };
    expect(sceneAtlases(grown, RESIDENT_ART)).toContain("newgroup-0");
    expect(sceneAtlases(grown, SCENE_ART.HubScene)).toContain("newgroup-0");
  });
});

describe("the on-demand groups (FS-VHGE7 §F, ADR-0071)", () => {
  /** Every group a scene's preload may queue. */
  const preloaded = [
    SCENE_ART.MainMenuScene,
    SCENE_ART.CharacterCreationScene,
    SCENE_ART.HubScene,
    ...Object.values(SCENE_ART.FieldScene),
    SCENE_ART.BarrowspireScene,
  ].flat() as string[];

  it("should name the blood demon's group, what fetches it and what it draws meanwhile (R43, R46)", () => {
    expect(ON_DEMAND_ART.filter((entry) => entry.group === "blood_demon")).toEqual([
      {
        group: "blood_demon",
        archetype: "blood_demon",
        standIn: { archetype: "demon", tint: palette.bloodDemonStandIn },
      },
      {
        group: "blood_demon",
        archetype: "daagon",
        standIn: { archetype: "demon", tint: palette.bloodDemonStandIn },
      },
    ]);
    expect(onDemandFor("blood_demon")?.group).toBe("blood_demon");
    expect(onDemandFor("demon")).toBeUndefined();
  });

  it("should put Daa'gon on the blood demon's group, with the blood demon's stand-in (FS-M8CSE §H R41)", () => {
    expect(onDemandFor("daagon")?.group).toBe("blood_demon");
    expect(onDemandFor("daagon")?.standIn).toEqual(onDemandFor("blood_demon")?.standIn);
  });

  it("should count a group with two archetypes once, so its pages are fetched and evicted as one (FS-M8CSE §H R41)", () => {
    expect(new Set(ON_DEMAND_ART.map((entry) => entry.group))).toEqual(new Set(["blood_demon", ...VARIANT_GROUPS, ...ZONE_ON_DEMAND_GROUPS, ...AWAITING_BAKE]));
    expect(sorted(SCENE_SCOPED_GROUPS).filter((group) => group === "blood_demon")).toEqual(["blood_demon"]);
    const pages = sceneAtlases(manifest, ["blood_demon"]);
    expect(pages.length).toBe(new Set(pages).size);
  });

  it("should find no group awaiting its bake in the manifest yet, each an on-demand group", () => {
    const groups = bakedGroups(manifest);
    for (const group of AWAITING_BAKE) {
      expect(groups, group).not.toContain(group);
      expect(ON_DEMAND_ART.map((entry) => entry.group)).toContain(group);
    }
  });

  it("should count each among the scene-scoped groups, and in no scene's preload set (R43, R52)", () => {
    for (const { group } of ON_DEMAND_ART) {
      expect(SCENE_SCOPED_GROUPS).toContain(group);
      expect(preloaded).not.toContain(group);
    }
  });

  it("should leave dev_test_room's preload list as it was (R51)", () => {
    expect(fieldArt("dev_test_room")).toEqual(["creatures", "boss"]);
  });

  it("should leave boot and the run without the group's pages (R43)", () => {
    const blood = Object.keys(manifest.atlases).filter((a) => atlasGroup(a) === "blood_demon");
    expect(blood.length).toBeGreaterThan(0);
    for (const groups of [RESIDENT_ART, SCENE_ART.BarrowspireScene])
      for (const page of blood) expect(sceneAtlases(manifest, groups)).not.toContain(page);
  });

  it("should find the sheet on the group's pages, and only the green demon on boss's (R42)", () => {
    expect(sheetAtlases(manifest.sheets.creature_blood_demon_base).map(atlasGroup)).toEqual(
      expect.arrayContaining(["blood_demon"]),
    );
    expect(new Set(sheetAtlases(manifest.sheets.creature_blood_demon_base).map(atlasGroup))).toEqual(
      new Set(["blood_demon"]),
    );
    const onBoss = Object.entries(manifest.sheets)
      .filter(([, sheet]) => sheetAtlases(sheet).some((a) => atlasGroup(a) === "boss"))
      .map(([name]) => name);
    expect(onBoss).toEqual(["creature_demon_base"]);
    expect(manifest.sheets.creature_demon_base.animations.claw).toBeDefined();
  });
});

describe("the wandering merchant's group (FS-9JV5K §G R26, ADR-0071 Decision 6)", () => {
  const preloaded = [
    SCENE_ART.MainMenuScene,
    SCENE_ART.CharacterCreationScene,
    SCENE_ART.HubScene,
    ...Object.values(SCENE_ART.FieldScene),
    SCENE_ART.BarrowspireScene,
  ].flat() as string[];
  const merchantPages = () => Object.keys(manifest.atlases).filter((a) => atlasGroup(a) === "merchant");

  it("should name his group, the state key that fetches it, his sheet and what he draws meanwhile", () => {
    expect(NPC_ART).toEqual([
      {
        group: "merchant",
        stateKey: "merchant",
        sheet: "npc_merchant",
        standIn: { sheet: "char_mercenary_base", tint: palette.merchantStandIn },
      },
    ]);
    expect(npcArtFor("merchant")?.group).toBe("merchant");
    expect(npcArtFor("npcs")).toBeUndefined();
  });

  it("should bake his sheet idle only, in eight facings, on his group's pages alone", () => {
    const sheet = manifest.sheets.npc_merchant;
    expect(sheet.directions).toBe(8);
    expect(Object.keys(sheet.animations)).toEqual(["idle"]);
    expect(new Set(sheetAtlases(sheet).map(atlasGroup))).toEqual(new Set(["merchant"]));
    expect(merchantPages().length).toBeGreaterThan(0);
  });

  it("should keep his group scene-scoped, in no scene's preload set, out of boot and the run's preload", () => {
    expect(SCENE_SCOPED_GROUPS.has("merchant")).toBe(true);
    expect(preloaded).not.toContain("merchant");
    for (const groups of [RESIDENT_ART, SCENE_ART.BarrowspireScene])
      for (const page of merchantPages()) expect(sceneAtlases(manifest, groups)).not.toContain(page);
  });

  it("should draw a stand-in on a group the run holds meanwhile, on any floor, and out of the boot download (FS-4X983 E5)", () => {
    for (const { standIn } of NPC_ART) {
      expect(manifest.sheets[standIn.sheet]).toBeDefined();
      expect(outsideScene(manifest, SCENE_ART.BarrowspireScene, [standIn.sheet])).toEqual([]);
      expect(outsideScene(manifest, RESIDENT_ART, [standIn.sheet])).toEqual([standIn.sheet]);
    }
  });
});

describe("the dungeon encounters' group (FS-4EC7Z §H R36, ADR-0071 Decision 6)", () => {
  const preloaded = [
    SCENE_ART.MainMenuScene,
    SCENE_ART.CharacterCreationScene,
    SCENE_ART.HubScene,
    ...Object.values(SCENE_ART.FieldScene),
    SCENE_ART.BarrowspireScene,
  ].flat() as string[];
  const pages = () => Object.keys(manifest.atlases).filter((a) => atlasGroup(a) === "encounter");

  it("should name its group, the state key and the archetypes that fetch it, and what it draws meanwhile", () => {
    expect(ENCOUNTER_ART.group).toBe("encounter");
    expect(ENCOUNTER_ART.stateKey).toBe("encounter_npcs");
    expect(ENCOUNTER_ART.archetypes).toEqual(["cutthroat", "contract_mark"]);
    expect(ENCOUNTER_ART.standIn).toEqual({ sheet: "char_mercenary_base", tint: palette.encounterStandIn });
  });

  it("should draw each look the server sends from its sheet and its variant's clips", () => {
    expect(encounterLook("pilgrim_a")).toEqual({ sheet: "npc_pilgrim", suffix: "" });
    expect(encounterLook("pilgrim_b")).toEqual({ sheet: "npc_pilgrim", suffix: "_b" });
    expect(encounterLook("pilgrim_c")).toEqual({ sheet: "npc_pilgrim", suffix: "_c" });
    expect(encounterLook("captive_b")).toEqual({ sheet: "npc_captive", suffix: "_b" });
    expect(encounterLook("cutthroat_a")).toEqual({ sheet: "npc_cutthroat", suffix: "" });
    expect(encounterLook("hooded_duelist")).toEqual({ sheet: "npc_hooded_duelist", suffix: "" });
    expect(encounterLook("debtor_knight")).toEqual({ sheet: "npc_debtor_knight", suffix: "" });
  });

  it("should draw a variant the bake lacks as its kind's first, and a kind it lacks as nothing", () => {
    expect(encounterLook("cutthroat_c")).toEqual({ sheet: "npc_cutthroat", suffix: "" });
    expect(encounterLook("ogre_a")).toBeUndefined();
    expect(encounterLook("toString")).toBeUndefined();
    expect(encounterLook("constructor_b")).toBeUndefined();
  });

  it("should bake every look's sheet and clips on the group's pages alone", () => {
    for (const [look, { sheet, suffix }] of Object.entries(ENCOUNTER_ART.looks)) {
      const baked = manifest.sheets[sheet];
      expect(baked, look).toBeDefined();
      expect(baked.directions, look).toBe(8);
      for (const clip of ["idle", "walk", "attack", "death"]) expect(baked.animations, `${look} ${clip}${suffix}`).toHaveProperty(`${clip}${suffix}`);
      expect(new Set(sheetAtlases(baked).map(atlasGroup)), look).toEqual(new Set(["encounter"]));
    }
    expect(manifest.sheets.npc_pilgrim.animations).toHaveProperty("cower_c");
    expect(manifest.sheets.npc_captive.animations).toHaveProperty("bound_b");
    expect(pages().length).toBeGreaterThan(0);
  });

  it("should keep its group scene-scoped, in no scene's preload set, out of boot and the run's preload", () => {
    expect(SCENE_SCOPED_GROUPS.has("encounter")).toBe(true);
    expect(preloaded).not.toContain("encounter");
    for (const groups of [RESIDENT_ART, SCENE_ART.BarrowspireScene])
      for (const page of pages()) expect(sceneAtlases(manifest, groups)).not.toContain(page);
  });

  it("should draw a stand-in on a group the run holds meanwhile, and keep the cage and its key resident", () => {
    expect(outsideScene(manifest, SCENE_ART.BarrowspireScene, [ENCOUNTER_ART.standIn.sheet])).toEqual([]);
    expect(outsideScene(manifest, RESIDENT_ART, [ENCOUNTER_ART.standIn.sheet, "cage", "cage_key"])).toEqual([ENCOUNTER_ART.standIn.sheet]);
  });
});

// ── Coverage (FS-C4JWH §E R21) ──────────────────────────────────────────────

/**
 * The archetypes each scene meets, as game-service spawns them (read, not imported: the server
 * owns the spawns, so this is where the client says what it expects; D9).
 *
 * - gentle_meadows: boar (`internal/game/meadows_map.go:29`, FS-X2F2H §H R61), and the wolf at its
 *   three dens (`internal/game/meadows_map.go:117`, FS-X2F2H §Change: A sprawling Meadows R76)
 * - forlorn_fen: ghost and drowned zombie on its standard points, the mire lurker on its elite ones
 *   (`internal/game/fen_map.go`, FS-T1V3G §B R11, R12), on `fen_dead`, which the Fen preloads
 * - ashmar_sands: the husk, the jackal and the dust ghost on its spawn points
 *   (`internal/game/ashmar_sands_map.go`, FS-RSRDG §A R7), each on `sands`, which the Sands preloads
 * - greywold_barrens: the Fallen Soldier and the Fallen Ghoul on its spawn points, the undead knight
 *   on its road patrols (`internal/game/barrens_map.go`, FS-94CK3 §C R18), the fallen on `barrens`,
 *   each drawn meanwhile as the zombie and the ghoul (VARNHOLD_ART), which is why the Barrens holds
 *   `fodder` and `creatures`, and the knight on `undead_knight`, which the Barrens preloads; and the
 *   zombie, in no field's spawns now but the body the fallen soldier draws as while `barrens` lands
 *   (and the tombs' mummy too)
 * - Castle Varnhold's four floors: the undead knight, the one creature of every floor
 *   (`internal/game/varnhold_floors.go`, FS-94CK3 §F R32), on `undead_knight`, which each floor preloads
 * - the five tomb levels: the mummy, the one creature of every level, awake or risen from a slot
 *   (`internal/game/tombs_map.go`, FS-RSRDG §B R14), on `tomb`, which each level preloads; and on the
 *   three deepest, its king (§D R25), on `mummy_king`, which those levels preload
 * - wayfarers_road: the boar and the wolf (`wildlife`, as in the Meadows), and the three bandits at
 *   their camps and on the road, each in one of its looks (`internal/game/bandits.go`, FS-W7RM2 §D
 *   R15), on `bandits`, which the Road preloads (§F R32)
 * - dev_test_room: troll, elite troll and demon (`internal/game/dev_test_room.go`, FS-BDRTJ R14)
 * - the run: ghoul, troll, Barrow Thrall and Spire Wraith on every floor (FS-M8CSE §D R18), the
 *   demon on the top one and by chance on any other
 *   (`internal/game/monster_population.go:129,145-147`), and the blood demon by chance on any
 *   floor (FS-VHGE7 §A, §C R30), and Daa'gon on a Master Spire's top floor (FS-M8CSE §E R24);
 *   the Bone Archer in place of some of floor 1's ghouls (FS-B4SG9 §B); every tiered variant
 *   a floor's pool can draw, and a champion of any of them on the top floor (FS-C8VM7 §C, §D)
 */
const MET = [
  { scene: "gentle_meadows", groups: fieldArt("gentle_meadows"), archetypes: ["boar", "wolf"] },
  { scene: "forlorn_fen", groups: fieldArt("forlorn_fen"), archetypes: ["ghost", "drowned_zombie", "mire_lurker"] },
  { scene: "ashmar_sands", groups: fieldArt("ashmar_sands"), archetypes: ["sun_husk", "jackal", "dust_ghost"] },
  { scene: "greywold_barrens", groups: fieldArt("greywold_barrens"), archetypes: ["fallen_soldier", "fallen_ghoul", "undead_knight", "zombie"] },
  ...(["varnhold_hall", "varnhold_galleries", "varnhold_quarters", "varnhold_keep"] as const).map((scene) => ({
    scene,
    groups: fieldArt(scene),
    // the Keep also meets Sir Corvane, the boss its scene always holds (FS-94CK3 §H R39)
    archetypes: scene === "varnhold_keep" ? ["undead_knight", "knight_lord"] : ["undead_knight"],
  })),
  ...TOMB_LEVELS.map((scene) => ({
    scene,
    groups: fieldArt(scene),
    // a king's level also meets its king, the boss its scene always holds (FS-RSRDG §D R25)
    archetypes: KINGS_LEVELS.includes(scene) ? ["mummy", "mummy_king"] : ["mummy"],
  })),
  {
    scene: "wayfarers_road",
    groups: fieldArt("wayfarers_road"),
    archetypes: ["boar", "wolf", "bandit_cutthroat", "bandit_archer", "bandit_brute"],
  },
  { scene: "dev_test_room", groups: fieldArt("dev_test_room"), archetypes: ["troll", "demon"] },
  {
    scene: "the run",
    groups: SCENE_ART.BarrowspireScene,
    archetypes: [
      "ghoul", "troll", "bone_archer", "barrow_thrall", "spire_wraith", "demon", "blood_demon", "daagon",
      ...VARIANT_ART.map((entry) => entry.archetype),
    ],
  },
];

/** The sheets of `sheets` the scene holding `groups` would draw as a placeholder. */
function outsideScene(m: ArtManifest, groups: readonly string[], sheets: Iterable<string>): string[] {
  const held = new Set(sceneAtlases(m, groups));
  return [...new Set(sheets)].filter(
    (name) => !m.sheets[name] || !sheetAtlases(m.sheets[name]).every((atlas) => held.has(atlas)),
  );
}

/** Every sheet `folkLook` can return: each function NPC, the fallback, each build the art has. */
function folkSheets(m: ArtManifest): string[] {
  const art = { sheet: (name: string) => m.sheets[name] };
  const functions = Object.keys(FUNCTION_NPC_SHEETS) as (keyof typeof FUNCTION_NPC_SHEETS)[];
  const builds = Object.keys(m.sheets)
    .filter((name) => name.startsWith("folk_resident_"))
    .map((name) => name.slice("folk_resident_".length));
  return [
    DEFAULT_RESIDENT_SHEET,
    ...functions.map((fn) => folkLook({ function: fn, appearance: "" }, art).sheet),
    ...builds.map((build) => folkLook({ function: "", appearance: `any_${build}` }, art).sheet),
  ];
}

/** Every sheet an archetype may be drawn from: its look's own and its elite's. */
const monsterSheets = (archetypes: readonly string[]) =>
  archetypes.flatMap((archetype) => {
    const look = monsterLook(archetype);
    return look.elite ? [look.sheet, look.elite] : [look.sheet];
  });

/** The sheet a stand-in draws: its archetype's look's, or the sheet it names. */
const standInSheet = (standIn: OnDemandGroup["standIn"]) =>
  "archetype" in standIn ? monsterLook(standIn.archetype).sheet : standIn.sheet;

/**
 * What each archetype draws before its art can be there (FS-VHGE7 §F R52): a sheet on an on-demand
 * group is answered by its archetype's stand-in, and stays itself, to be reported, without one. A
 * sheet the bake has not made yet is never in, so it is answered the same way (FS-C8VM7 §G R44).
 */
const entrySheets = (
  m: ArtManifest,
  archetypes: readonly string[],
  table: readonly OnDemandGroup[] = ON_DEMAND_ART,
) =>
  archetypes.flatMap((archetype) =>
    monsterSheets([archetype]).map((sheet) => {
      const own = m.sheets[sheet];
      const onDemand =
        !own || sheetAtlases(own).some((a) => table.some((entry) => entry.group === atlasGroup(a)));
      const standIn = table.find((entry) => entry.archetype === archetype)?.standIn;
      return onDemand && standIn ? standInSheet(standIn) : sheet;
    }),
  );

/**
 * The looks the client has and no world yet, by name, each with the places that will meet it
 * (FS-94CK3 D19: the Barrens, the knight also the castle's floors, the knight-lord the Keep, §H R39;
 * FS-RSRDG: the mummy the five tombs, §B R11, the mummy-king their three deepest levels, §D R25). A look is
 * excused from the coverage only while none of its places has a field scene row ({@link awaiting}),
 * so a row landing forces its {@link MET} row, and a MET row meeting it fails ({@link stale}) until
 * it is struck here.
 */
type Awaited = readonly { archetypes: readonly string[]; places: readonly string[] }[];

const AWAITING_WORLD: Awaited = [
  // the Barrens' fallen and the undead knight were here until the Barrens' row met them (I-94CK3-5),
  // Sir Corvane until the Keep's row did (I-94CK3-11), and the mummy and the mummy-king until the
  // tomb levels' rows did (I-RSRDG-10)
];

/** The looks `table` excuses while the field scene table's rows are `rows`. */
const awaiting = (rows: Readonly<Record<string, unknown>>, table: Awaited = AWAITING_WORLD) =>
  table.filter(({ places }) => !places.some((place) => Object.hasOwn(rows, place))).flatMap(({ archetypes }) => archetypes);

/** The looks `table` names that a scene of `scenes` meets: each an entry to strike. */
const stale = (scenes: readonly { archetypes: readonly string[] }[] = MET, table: Awaited = AWAITING_WORLD) =>
  table.flatMap(({ archetypes }) => archetypes).filter((archetype) => scenes.some((s) => s.archetypes.includes(archetype)));

/** The archetypes with a look that no scene in {@link MET} meets, besides those {@link awaiting} a world. */
const unmet = (
  looks: Record<string, unknown>,
  rows: Readonly<Record<string, unknown>> = SCENE_ART.FieldScene,
  table: Awaited = AWAITING_WORLD,
) => Object.keys(looks).filter((archetype) => !awaiting(rows, table).includes(archetype) && !MET.some((s) => s.archetypes.includes(archetype)));

/**
 * The sheets the on-demand table's looks should have from their bake and do not: once the manifest
 * has pages on a row's group, its look's own sheet and elite are baked, and a sheet a look names
 * sits on no group but its row's. So a bake under another name or group is reported, rather than
 * leaving the look on its stand-in for good.
 */
function bakeMisses(m: ArtManifest, table: readonly OnDemandGroup[] = ON_DEMAND_ART): string[] {
  const baked = bakedGroups(m);
  return table.flatMap(({ group, archetype }) =>
    monsterSheets([archetype]).filter((sheet) => {
      const own = m.sheets[sheet];
      return own ? !sheetAtlases(own).every((a) => atlasGroup(a) === group) : baked.has(group);
    }),
  );
}

describe("every scene-scoped sheet a scene draws lies in its groups (FS-C4JWH §E R21)", () => {
  it("should hold every sheet folkLook can return in the hub", () => {
    const sheets = folkSheets(manifest);
    expect(sheets).toContain("folk_quartermaster");
    expect(sheets).toContain("folk_resident_skirt");
    expect(outsideScene(manifest, SCENE_ART.HubScene, sheets)).toEqual([]);
  });

  // a field resident draws through folkLook as the town's folk (FS-6J5F3 §B R14): Old Mosswick, the
  // default villager until his own sheet, folk_hermit, is baked (§E R35), which the Meadows holds then too;
  // likewise Mother Silt in the Fen (FS-T1V3G §C R26), Ishra at the Sands' oasis (FS-RSRDG §G R45) and
  // Brother Wend at the Road's shrine (FS-W7RM2 §F R32); and the Gatewarden's shade at the Barrens' castle
  // door, his own sheet on `barrens_kit` (FS-94CK3 §I R48)
  it("should hold the default villager in a field with a resident, and each resident's own look", () => {
    const art = { sheet: (name: string) => manifest.sheets[name] };
    const own = (appearance: string) => folkLook({ function: "", appearance }, art).sheet;
    expect(own("bog_witch")).toBe("folk_bog_witch");
    expect(own("road_pilgrim")).toBe("folk_road_pilgrim");
    expect(own("gatewarden")).toBe("folk_gatewarden");
    for (const [field, appearance] of [
      ["gentle_meadows", "hermit"],
      ["forlorn_fen", "bog_witch"],
      ["ashmar_sands", "lantern_bearer"],
      ["wayfarers_road", "road_pilgrim"],
      ["greywold_barrens", "gatewarden"],
    ] as const)
      expect(outsideScene(manifest, fieldArt(field), [DEFAULT_RESIDENT_SHEET, own(appearance)]), field).toEqual([]);
  });

  // FS-6J5F3 §A R5: a field's lore objects, each drawn from its look's sheet (the Fen's saint and bell
  // on its own `fen` group, FS-T1V3G §D R25; the Road's props on `road`, FS-W7RM2 §E R21; the castle's on
  // `castle`, which every floor loads, FS-94CK3 §I R46; the Barrens' on `barrens_kit`, the Road's milestone
  // and the resident tower's low pieces, §I R46, §J R52), by the field their key names (a world still
  // awaiting its row by the groups it awaits with), and the animation a look names on its sheet
  it.each([
    ["meadows_", "gentle_meadows"],
    ["fen_", "forlorn_fen"],
    ["sands_", "ashmar_sands"],
    ["road_", "wayfarers_road"],
    ["varnhold_", "varnhold_hall"],
    ["tomb_queen_", "tomb_veiled_queen"],
    ["tomb_scribe_", "tomb_scribe_priest_1"],
    ["tomb_nine_", "tomb_nine_kings_1"],
    ["barrens_", "greywold_barrens"],
  ] as const)("should hold every %s lore object's look in %s", (prefix, field) => {
    const looks = Object.entries(FIELD_LORE).filter(([key]) => key.startsWith(prefix)).map(([, entry]) => entry.look);
    expect(looks.length).toBeGreaterThan(0);
    const groups = Object.hasOwn(AWAITING_WORLD_ART, field) ? AWAITING_WORLD_ART[field] : fieldArt(field);
    expect(outsideScene(manifest, groups, looks.map((look) => look.sheet))).toEqual([]);
    for (const { sheet, animation } of looks)
      if (animation !== undefined) expect(manifest.sheets[sheet].animations, sheet).toHaveProperty(animation);
  });

  it.each(MET)("should hold every archetype $scene meets, its elite sheet included", ({ groups, archetypes }) => {
    expect(outsideScene(manifest, groups, entrySheets(manifest, archetypes))).toEqual([]);
  });

  it("should have every MONSTER_LOOKS archetype met by some scene", () => {
    expect(unmet(MONSTER_LOOKS)).toEqual([]);
  });

  it("should excuse only looks of the client's that no scene meets yet", () => {
    for (const archetype of AWAITING_WORLD.flatMap((entry) => entry.archetypes))
      expect(Object.hasOwn(MONSTER_LOOKS, archetype), archetype).toBe(true);
    expect(stale()).toEqual([]);
  });

  // I-RSRDG-14, I-94CK3-16, I-94CK3-19: a bake under another name or group fails, never keeps the stand-in
  it("should draw each look awaiting its bake from the sheets the bake promises, and find each baked on its own group", () => {
    for (const [archetype, sheets] of Object.entries(PROMISED_SHEETS)) expect(monsterSheets([archetype]), archetype).toEqual(sheets);
    expect(sorted(Object.keys(PROMISED_SHEETS))).toEqual(
      sorted(ON_DEMAND_ART.filter((entry) => AWAITING_BAKE.includes(entry.group)).map((entry) => entry.archetype)),
    );
    expect(bakeMisses(manifest)).toEqual([]);
  });

  // FS-4X983 E5: the whole figures kept as a fallback, each on demand on its own group; the layered bodies resident
  it("should keep the class's layered bodies and the monster sizing reference resident, and each whole figure on its own group", () => {
    const classes = ["mage", "archer", "mercenary", "warrior"];
    const bodies = classes.flatMap((cls) => (["male", "female"] as const).map((gender) => figureLayers({ class: cls, gender }, (s) => Object.hasOwn(manifest.sheets, s)).body));
    expect(outsideScene(manifest, RESIDENT_ART, [...bodies, PLAYER_REFERENCE_SHEET])).toEqual([]);
    const wholes = [...classes, undefined].map((cls) => characterSheet(cls));
    expect(new Set(wholes).size).toBe(4);
    expect(outsideScene(manifest, RESIDENT_ART, wholes)).toEqual(wholes.slice(0, 4));
    for (const cls of classes) {
      const whole = characterSheet(cls);
      expect(sheetAtlases(manifest.sheets[whole]).map(atlasGroup), whole).toEqual([`${classStem(cls)}_whole`]);
    }
  });

  it("should find each whole-figure page carrying its class's whole figure and nothing else, so no other sheet goes on demand with it", () => {
    for (const [page, group] of Object.entries(WHOLE_FIGURE_ART)) {
      const on = Object.keys(manifest.sheets).filter((name) => sheetAtlases(manifest.sheets[name]).includes(page));
      expect(on, page).toEqual([`char_${group.replace(/_whole$/, "")}_base`]);
      expect(FIGURE_GROUPS.has(group)).toBe(true);
    }
  });

  // What ties MET and the hub's row to the code: the client draws a folk sheet only through
  // folkLook and a creature only through a MonsterRoster, and names those sheets nowhere else.
  it("should find folk drawn only by the hub and the field's residents, and creatures only by the run and the fields", () => {
    const src = join(__dirname, "../..");
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.(test|standin)\./.test(e.name) ? [join(dir, e.name)] : [],
      );
    const using = (pattern: RegExp) =>
      files(src)
        .filter((f) => pattern.test(readFileSync(f, "utf8")))
        .map((f) => relative(src, f))
        .sort();

    // a field resident is drawn as the town's folk (FS-6J5F3 §B R14), in a field whose groups hold folk
    // through the one folk builder the town and the field share (folkFigure.ts)
    expect(using(/\bfolkLook\(/)).toEqual(["render/art/hubFolk.ts", "scenes/folkFigure.ts"]);
    expect(using(/\bbuildFolkFigure\(/)).toEqual(["scenes/HubScene.ts", "scenes/fieldResidentViews.ts", "scenes/folkFigure.ts"]);
    // fieldCombat is the field's (FieldScene's fieldCombatOnScene), for both fields in MET
    expect(using(/new MonsterRoster\(/)).toEqual(["scenes/BarrowspireScene.ts", "scenes/fieldCombat.ts"]);
    expect(using(/fieldCombatOnScene\(/)).toEqual(["scenes/FieldScene.ts", "scenes/fieldCombat.ts"]);
    // the archer's hound names its own sheet: on its resident group, so outside this check (FS-X2CMM R47)
    expect(using(/["`](folk|creature)_/)).toEqual(["render/art/hubFolk.ts", "render/creatures/hounds.ts", "render/creatures/monsters.ts"]);
    expect(MET.map((s) => s.scene)).toEqual([
      "gentle_meadows", "forlorn_fen", "ashmar_sands", "greywold_barrens",
      "varnhold_hall", "varnhold_galleries", "varnhold_quarters", "varnhold_keep",
      ...TOMB_LEVELS,
      "wayfarers_road", "dev_test_room", "the run",
    ]);
  });

  describe("the coverage check itself", () => {
    /** The manifest with `sheet` moved onto `atlas`. */
    const moved = (sheet: string, atlas: string) => {
      const m = structuredClone(manifest);
      m.sheets[sheet].atlas = atlas;
      for (const anim of Object.values(m.sheets[sheet].animations)) delete anim.atlas;
      return m;
    };

    it("should report a folk sheet moved to a group the hub does not hold", () => {
      const m = moved("folk_resident_skirt", "wildlife-0");
      expect(outsideScene(m, SCENE_ART.HubScene, folkSheets(m))).toEqual(["folk_resident_skirt"]);
    });

    it("should report a monster look moved to a group its scene does not hold", () => {
      const m = moved("creature_boar_elite", "fodder-0");
      expect(outsideScene(m, fieldArt("gentle_meadows"), monsterSheets(["boar"]))).toEqual([
        "creature_boar_elite",
      ]);
    });

    it("should report a look on an on-demand group with no stand-in (FS-VHGE7 §F R52)", () => {
      const noStandIn = [{ ...ON_DEMAND_ART[0], archetype: "ghoul" as const }];
      expect(
        outsideScene(manifest, SCENE_ART.BarrowspireScene, entrySheets(manifest, ["blood_demon"], noStandIn)),
      ).toEqual(["creature_blood_demon_base"]);
    });

    it("should report a stand-in on a group its scene does not hold (FS-VHGE7 §F R52)", () => {
      expect(
        outsideScene(manifest, fieldArt("forlorn_fen"), entrySheets(manifest, ["blood_demon"])),
      ).toEqual(["creature_demon_base"]);
    });

    it("should report a variant with no stand-in whose sheet is not baked (FS-C8VM7 §G R44)", () => {
      const unbaked = structuredClone(manifest);
      delete unbaked.sheets.creature_ogre_base;
      const noStandIn = VARIANT_ART.filter((entry) => entry.archetype !== "ogre");
      expect(
        outsideScene(unbaked, SCENE_ART.BarrowspireScene, entrySheets(unbaked, ["ogre", "ghast"], noStandIn)),
      ).toEqual(["creature_ogre_base"]);
    });

    it("should report a baked variant with no stand-in, its group not one the run preloads (FS-C8VM7 §G R44)", () => {
      const noStandIn = VARIANT_ART.filter((entry) => entry.archetype !== "ogre");
      expect(
        outsideScene(manifest, SCENE_ART.BarrowspireScene, entrySheets(manifest, ["ogre", "ghast"], noStandIn)),
      ).toEqual(["creature_ogre_base"]);
    });

    it("should report an archetype with a look that no scene meets", () => {
      expect(unmet({ ...MONSTER_LOOKS, wraith: MONSTER_LOOKS.ghost })).toEqual(["wraith"]);
    });

    /** A look no world meets yet, awaiting two places. */
    const future: Awaited = [{ archetypes: ["sand_wyrm"], places: ["far_dunes", "wyrm_lair"] }];
    const looks = { ...MONSTER_LOOKS, sand_wyrm: MONSTER_LOOKS.mummy };

    it("should stop excusing an awaited look once a place of its has a scene row", () => {
      expect(unmet(looks, SCENE_ART.FieldScene, future)).toEqual([]);
      expect(unmet(looks, { ...SCENE_ART.FieldScene, wyrm_lair: [] }, future)).toEqual(["sand_wyrm"]);
    });

    it("should report an awaited look that a scene meets", () => {
      expect(stale([...MET, { scene: "far_dunes", groups: [], archetypes: ["sand_wyrm"] }], future)).toEqual(["sand_wyrm"]);
      expect(stale(MET, future)).toEqual([]);
    });

    it("should report an awaited look's sheet the bake made under another name, or on another group", () => {
      // the manifest as it stood before the zones' bake: none of the zones' on-demand groups in it
      const m = structuredClone(manifest);
      for (const key of Object.keys(m.atlases)) if (ZONE_ON_DEMAND_GROUPS.includes(atlasGroup(key))) delete m.atlases[key];
      for (const [name, sheet] of Object.entries(m.sheets)) if (ZONE_ON_DEMAND_GROUPS.includes(atlasGroup(sheet.atlas))) delete m.sheets[name];
      m.sheets.creature_fallen_soldier_base = { ...manifest.sheets.creature_hound_base, atlas: "knight-1" };
      expect(bakeMisses(m)).toEqual(["creature_fallen_soldier_base"]);
      // once the group has pages, a look of its that is missing is reported too
      m.atlases["barrens-0"] = { ...manifest.atlases["props-0"], image: "barrens-0.png" };
      m.sheets.creature_fallen_soldier_base = { ...manifest.sheets.creature_hound_base, atlas: "barrens-0" };
      expect(bakeMisses(m)).toContain("creature_fallen_ghoul_base");
      expect(bakeMisses(m)).not.toContain("creature_fallen_soldier_base");
    });
  });
});

describe("the Barrens' and the castle's dead (FS-94CK3 §J R53)", () => {
  it("should put the fallen on demand on `barrens`, and the knight on a group of its own, never the player knight's", () => {
    expect(VARNHOLD_ART.map(({ group, archetype }) => [archetype, group])).toEqual([
      ["fallen_soldier", "barrens"],
      ["fallen_ghoul", "barrens"],
    ]);
    for (const group of ["barrens", "undead_knight"]) expect(FLOOR_SCOPED_GROUPS.has(group)).toBe(false);
    for (const sheet of monsterSheets(["undead_knight"]))
      expect(new Set(sheetAtlases(manifest.sheets[sheet]).map(atlasGroup)), sheet).toEqual(new Set(["undead_knight"]));
  });

  it("should stand each in for a look on a group a scene preloads: the zombie, the ghoul", () => {
    expect(VARNHOLD_ART.map((entry) => entry.standIn)).toEqual([{ archetype: "zombie" }, { archetype: "ghoul" }]);
    for (const { standIn } of VARNHOLD_ART) expect("archetype" in standIn && onDemandFor(standIn.archetype)).toBeUndefined();
  });

  // I-94CK3-11: the knight is every castle floor's one creature, so each floor and the Barrens load it with the scene
  it("should load the undead knight with the Barrens and every castle floor, never on demand", () => {
    expect(onDemandFor("undead_knight")).toBeUndefined();
    for (const place of ["greywold_barrens", "varnhold_hall", "varnhold_galleries", "varnhold_quarters", "varnhold_keep"])
      expect(fieldArt(place), place).toContain("undead_knight");
  });
});

describe("zone art baked ahead of its world (FS-94CK3 §J R45, R48, R52, R55–R57)", () => {
  const preloaded = [
    SCENE_ART.MainMenuScene,
    SCENE_ART.CharacterCreationScene,
    SCENE_ART.HubScene,
    ...Object.values(SCENE_ART.FieldScene),
    SCENE_ART.BarrowspireScene,
  ].flat() as string[];
  const kitGroups = [...new Set(Object.values(AWAITING_WORLD_ART).flat())];

  // the tombs' were the last, until the tomb levels' rows took them over (I-RSRDG-10)
  it("should name no place's groups today", () => {
    expect(AWAITING_WORLD_ART).toEqual({});
    expect(sorted(kitGroups)).toEqual(sorted([...ZONE_KIT_GROUPS, ...KIT_AWAITING_BAKE]));
  });

  // a world's scene row landing takes its groups over: its entry here is struck with it
  it("should name only places with no field scene row yet", () => {
    for (const place of Object.keys(AWAITING_WORLD_ART)) expect(Object.hasOwn(SCENE_ART.FieldScene, place), place).toBe(false);
  });

  it("should split the Barrens' props from its dead: the dead on demand on `barrens`, the props never on demand", () => {
    expect(onDemandFor("fallen_soldier")?.group).toBe("barrens");
    expect(kitGroups).not.toContain("barrens");
    // the Barrens' row holds its props and the castle's exterior with the scene, never its dead
    expect(fieldArt("greywold_barrens")).toEqual(expect.arrayContaining(["barrens_kit", "castle_exterior"]));
    expect(fieldArt("greywold_barrens")).not.toContain("barrens");
    for (const group of ["barrens_kit", "castle_exterior"]) expect(ON_DEMAND_ART.map((entry) => entry.group)).not.toContain(group);
    for (const group of kitGroups) expect(ON_DEMAND_ART.map((entry) => entry.group)).not.toContain(group);
  });

  it("should count each scene-scoped, in no scene's preload set, and keep its pages out of boot and every scene", () => {
    const grown = structuredClone(manifest);
    for (const group of kitGroups) grown.atlases[`${group}-0`] = { ...manifest.atlases["props-0"], image: `${group}-0.png` };
    for (const group of kitGroups) {
      expect(SCENE_SCOPED_GROUPS).toContain(group);
      expect(preloaded).not.toContain(group);
      expect(sceneAtlases(grown, RESIDENT_ART)).not.toContain(`${group}-0`);
      expect(sceneAtlases(grown, SCENE_ART.HubScene)).not.toContain(`${group}-0`);
    }
  });

  it("should find no kit group awaiting its bake in the manifest yet", () => {
    for (const group of KIT_AWAITING_BAKE) expect(bakedGroups(manifest), group).not.toContain(group);
  });
});

describe("the Ashmar Sands' creatures (FS-RSRDG §E R36, §F R44)", () => {
  // the Sands' row holds `sands` (I-RSRDG-9), as the Fen's holds its dead: no on-demand row, no stand-in
  it("should draw the husk, the jackal and the dust ghost from their own sheets on `sands`, which the Sands preloads", () => {
    for (const archetype of ["sun_husk", "jackal", "dust_ghost"]) {
      expect(onDemandFor(archetype), archetype).toBeUndefined();
      for (const sheet of monsterSheets([archetype])) expect(new Set(sheetAtlases(manifest.sheets[sheet]).map(atlasGroup)), sheet).toEqual(new Set(["sands"]));
    }
    expect(fieldArt("ashmar_sands")).toContain("sands");
    expect(fieldArt("ashmar_sands")).not.toContain("fodder");
  });

  // the mummy and its elite share `tomb` (I-RSRDG-15), the one creature of every tomb level, so each
  // level preloads it as each castle floor does its knight (I-RSRDG-10); the kings' `mummy_king` with
  // their levels; neither on demand
  it("should load the mummy on `tomb` with every tomb level and the mummy-king with each king's level", () => {
    expect(ON_DEMAND_ART.filter((entry) => entry.group === "sands" || entry.group === "tomb")).toEqual([]);
    for (const archetype of ["mummy", "mummy_king"]) expect(onDemandFor(archetype), archetype).toBeUndefined();
    for (const sheet of monsterSheets(["mummy"])) expect(new Set(sheetAtlases(manifest.sheets[sheet]).map(atlasGroup)), sheet).toEqual(new Set(["tomb"]));
    for (const level of TOMB_LEVELS) {
      expect(fieldArt(level), level).toContain("tomb");
      expect(fieldArt(level).includes("mummy_king"), level).toBe(KINGS_LEVELS.includes(level));
    }
    for (const group of ["sands", "tomb"]) expect(FLOOR_SCOPED_GROUPS.has(group)).toBe(false);
  });
});

describe("the Road's bandits (FS-W7RM2 §F R31–R32)", () => {
  it("should draw each look the server sends from its archetype's sheet and its variant's clips", () => {
    expect(banditLook("bandit_cutthroat_a")).toEqual({ sheet: "npc_bandit_cutthroat", suffix: "" });
    expect(banditLook("bandit_cutthroat_b")).toEqual({ sheet: "npc_bandit_cutthroat", suffix: "_b" });
    expect(banditLook("bandit_archer_a")).toEqual({ sheet: "npc_bandit_archer", suffix: "" });
    expect(banditLook("bandit_archer_b")).toEqual({ sheet: "npc_bandit_archer", suffix: "_b" });
    expect(banditLook("bandit_brute_a")).toEqual({ sheet: "npc_bandit_brute", suffix: "" });
  });

  it("should draw a look the bake lacks as its archetype's first, and a kind it lacks as nothing", () => {
    expect(banditLook("bandit_archer_c")).toEqual({ sheet: "npc_bandit_archer", suffix: "" });
    expect(banditLook("bandit_brute_b")).toEqual({ sheet: "npc_bandit_brute", suffix: "" });
    expect(banditLook("cutthroat_a")).toBeUndefined();
    expect(banditLook("toString")).toBeUndefined();
  });

  it("should bake every look's sheet and clips on the bandits' group alone, which the Road preloads", () => {
    expect(BANDIT_ART.group).toBe("bandits");
    expect(BANDIT_ART.archetypes).toEqual(["bandit_cutthroat", "bandit_archer", "bandit_brute"]);
    for (const [look, { sheet, suffix }] of Object.entries(BANDIT_ART.looks)) {
      const baked = manifest.sheets[sheet];
      expect(baked, look).toBeDefined();
      expect(baked.directions, look).toBe(8);
      for (const clip of ["idle", "walk", "attack", "death"]) expect(baked.animations, `${look} ${clip}${suffix}`).toHaveProperty(`${clip}${suffix}`);
      expect(new Set(sheetAtlases(baked).map(atlasGroup)), look).toEqual(new Set(["bandits"]));
    }
    expect(fieldArt("wayfarers_road")).toContain("bandits");
    expect(onDemandFor("bandit_cutthroat")).toBeUndefined();
  });

  // until the group is in, or if it fails, a bandit draws the encounters' stand-in (§F R32)
  it("should name the encounters' stand-in as what a bandit draws without its group", () => {
    expect(BANDIT_ART.standIn).toEqual(ENCOUNTER_ART.standIn);
  });
});

describe("the wolf (FS-X2F2H §Change: A sprawling Meadows R90)", () => {
  // I-X2F2H-14's bake: both sheets in `wildlife`, which every field the wolf roams preloads
  it("should draw the wolf from its own sheets on the wildlife group, with no on-demand row", () => {
    expect(onDemandFor("wolf")).toBeUndefined();
    for (const sheet of ["creature_wolf_base", "creature_wolf_elite"])
      expect(new Set(sheetAtlases(manifest.sheets[sheet]).map(atlasGroup)), sheet).toEqual(new Set(["wildlife"]));
    expect(outsideScene(manifest, fieldArt("gentle_meadows"), monsterSheets(["wolf"]))).toEqual([]);
    expect(outsideScene(manifest, fieldArt("wayfarers_road"), monsterSheets(["wolf"]))).toEqual([]);
  });
});

describe("the Spire variants' groups (FS-C8VM7 §G R41, R44; ADR-0081)", () => {
  /** The five tier-1 looks, loaded with the run on `creatures` (R41). */
  const TIER_ONE = ["ghoul", "bone_archer", "troll", "barrow_thrall", "spire_wraith"];
  const creaturePages = (sheet: string) => sheetAtlases(manifest.sheets[sheet]).map(atlasGroup);

  it("should put every variant beyond the five tier-1 looks on a group named by its variant id", () => {
    expect(new Set(VARIANT_ART.map((entry) => entry.group))).toEqual(new Set(VARIANT_GROUPS));
    for (const group of VARIANT_GROUPS) expect(onDemandFor(group)?.group).toBe(group);
    for (const archetype of TIER_ONE) expect(onDemandFor(archetype)).toBeUndefined();
  });

  it("should put a goblin variant's two looks on one group (R41)", () => {
    for (const v of ["goblin", "goblin_cutthroat", "goblin_reaver", "goblin_warchief"]) {
      expect(onDemandFor(`${v}_shield`)?.group).toBe(v);
      expect(onDemandFor(`${v}_shield`)?.standIn).toEqual(onDemandFor(v)?.standIn);
    }
  });

  it("should have a look of its own for every variant row, never the troll fallback", () => {
    for (const { archetype } of VARIANT_ART)
      expect(MONSTER_LOOKS[archetype]?.sheet).toBe(`creature_${archetype}_base`);
  });

  it("should hold every variant row to a stand-in on creatures, which every Spire floor holds (R44)", () => {
    for (const { standIn } of VARIANT_ART) {
      expect("archetype" in standIn && TIER_ONE.includes(standIn.archetype), JSON.stringify(standIn)).toBe(true);
      expect(new Set(creaturePages(standInSheet(standIn)))).toEqual(new Set(["creatures"]));
    }
  });

  it("should name the new families' stand-ins and tints: the goblin and dark warrior as the ghoul, the ogre as the troll", () => {
    const standIn = (archetype: string) => onDemandFor(archetype)?.standIn;
    expect(standIn("goblin_warchief")).toEqual({ archetype: "ghoul", tint: palette.goblinStandIn });
    expect(standIn("ogre_mauler")).toEqual({ archetype: "troll", tint: palette.ogreStandIn });
    expect(standIn("dark_warrior")).toEqual({ archetype: "ghoul", tint: palette.darkWarriorStandIn });
    expect(standIn("banshee")).toEqual({ archetype: "spire_wraith" });
    expect(standIn("ashen_archer")).toEqual({ archetype: "bone_archer" });
  });

  // never `creatures` or `boss`, so a floor fetches and evicts each on its own (ADR-0081 Consequences)
  it("should find each variant sheet baked, on its own group's pages only (FS-C8VM7 §H)", () => {
    for (const { group, archetype } of VARIANT_ART) {
      const sheet = manifest.sheets[monsterLook(archetype).sheet];
      expect(sheet, archetype).toBeDefined();
      expect(new Set(sheetAtlases(sheet).map(atlasGroup)), archetype).toEqual(new Set([group]));
    }
  });
});

describe("the floor-scoped groups and a floor's pool (FS-C8VM7 §G R40-R43, ADR-0081 Decisions 2, 6)", () => {
  it("should scope exactly the variant groups to the floor, and never the blood demon's", () => {
    expect(sorted(FLOOR_SCOPED_GROUPS)).toEqual(sorted(VARIANT_GROUPS));
    expect(FLOOR_SCOPED_GROUPS.has("blood_demon")).toBe(false);
    for (const group of FLOOR_SCOPED_GROUPS) expect(SCENE_SCOPED_GROUPS).toContain(group);
  });

  it("should name the groups of a pool's archetypes, a goblin variant's two looks as one, each once", () => {
    expect(poolGroups(["ghoul", "ghast", "goblin", "goblin_shield", "goblin_reaver_shield", "ogre_tyrant"])).toEqual([
      "ghast",
      "goblin",
      "goblin_reaver",
      "ogre_tyrant",
    ]);
  });

  it("should name no group for a tier-1 look, a boss or an archetype it does not know", () => {
    expect(poolGroups(["ghoul", "troll", "bone_archer", "barrow_thrall", "spire_wraith"])).toEqual([]);
    expect(poolGroups(["blood_demon", "daagon", "demon", "wyrm"])).toEqual([]);
  });
});

// FS-1J1CB §C R18, R26; ADR-0088 Decisions 1, 7: each spec look its own on-demand group.
describe("the spec looks' groups (FS-1J1CB §C)", () => {
  /** Every group a scene's preload set names. */
  const preloaded = [
    SCENE_ART.MainMenuScene,
    SCENE_ART.CharacterCreationScene,
    SCENE_ART.HubScene,
    ...Object.values(SCENE_ART.FieldScene),
    SCENE_ART.BarrowspireScene,
  ].flat() as string[];

  /**
   * The shipped manifest with a synthetic Berserker look: its sheet alone in its own group,
   * spilling to a second page, at 1.5x (R15). A fixture for a look over two pages: the shipped
   * Berserker's has fitted one page since his re-bake without the attacks on the move (FS-JS7C8
   * R154).
   */
  const withBerserker = () => {
    const m = structuredClone(manifest);
    const page = (image: string) => ({ ...manifest.atlases["knight-0"], image });
    m.atlases["knight_berserker-0"] = page("knight_berserker-0.png");
    m.atlases["knight_berserker-1"] = page("knight_berserker-1.png");
    const look = structuredClone(manifest.sheets.char_knight_base);
    look.atlas = "knight_berserker-1";
    for (const [clip, anim] of Object.entries(look.animations))
      anim.atlas = clip === "idle" ? "knight_berserker-1" : "knight_berserker-0";
    m.sheets.char_knight_berserker = { ...look, scale: 1.5 };
    return m;
  };

  it("should hold one row per look: its group, the class and spec that fetch it, both genders' bodies, and as stand-in the base body and the race's default head (FS-4X983 R25)", () => {
    expect(SPEC_LOOK_ART).toHaveLength(8);
    expect(SPEC_LOOK_ART.map((row) => row.group)).toEqual(SPEC_LOOK_GROUPS);
    expect(SPEC_LOOK_ART.find((row) => row.group === "knight_berserker")).toEqual({
      group: "knight_berserker",
      playerClass: "warrior",
      specialization: "berserker",
      bodies: { male: "char_knight_berserker_m", female: "char_knight_berserker_f" },
      standIn: {
        // the male knight's helm hides the hair: one head per race (R4)
        male: {
          body: "char_knight_base_m",
          heads: { human: "head_knight_base_m_human", orc: "head_knight_base_m_orc", dusk_elf: "head_knight_base_m_dusk_elf", erfanthan: "head_knight_base_m_erfanthan" },
        },
        female: {
          body: "char_knight_base_f",
          heads: {
            human: "head_knight_base_f_human_long",
            orc: "head_knight_base_f_orc_dreads",
            dusk_elf: "head_knight_base_f_dusk_elf_long_straight",
            erfanthan: "head_knight_base_f_erfanthan_bone_beads",
          },
        },
      },
    });
    // what the resolver draws for a body of the look before its group is in, in its race's default looks
    for (const row of SPEC_LOOK_ART)
      for (const gender of ["male", "female"] as const)
        for (const race of RACE_IDS) {
          const look = `_${classStem(row.playerClass)}_${row.specialization}`;
          const notIn = (sheet: string) => !sheet.endsWith(look) && !sheet.includes(`${look}_`);
          const who = { class: row.playerClass, specialization: row.specialization, race, gender, appearance: RACE_APPEARANCE[race].defaults[gender] };
          const { body, head } = figureLayers(who, notIn);
          expect(row.standIn[gender]).toMatchObject({ body, heads: { [race]: head } });
          expect(figureLayers(who, () => true).body).toBe(row.bodies[gender]);
        }
  });

  it("should find a class's look by its spec, and none for a spec of another class or an unknown one", () => {
    expect(specLookFor("mage", "spellwarden")?.group).toBe("wizard_spellwarden");
    expect(specLookFor("Archer", "shadow_ranger")?.group).toBe("archer_shadow_ranger");
    expect(specLookFor("warrior", "spellwarden")).toBeUndefined();
    expect(specLookFor("warrior", "warlock")).toBeUndefined();
    expect(specLookFor("warrior", undefined)).toBeUndefined();
  });

  it("should count each look's group scene-scoped, and in no scene's preload set nor any monster table (R18)", () => {
    for (const group of SPEC_LOOK_GROUPS) {
      expect(SCENE_SCOPED_GROUPS).toContain(group);
      expect(preloaded).not.toContain(group);
      expect(ON_DEMAND_ART.map((entry) => entry.group)).not.toContain(group);
      expect(FLOOR_SCOPED_GROUPS.has(group)).toBe(false);
    }
  });

  it("should hold every look's stand-in on a resident group, whether or not its sheet is baked (R26)", () => {
    const standIns = SPEC_LOOK_ART.flatMap((row) => Object.values(row.standIn).flatMap(({ body, heads }) => [body, ...Object.values(heads)]));
    const baked = standIns.filter((sheet): sheet is string => sheet !== undefined && manifest.sheets[sheet] !== undefined);
    expect(baked).toEqual(expect.arrayContaining(["char_mercenary_base_m", "head_mercenary_base_m_human_tied", "char_wizard_base_f"]));
    expect(outsideScene(manifest, RESIDENT_ART, baked)).toEqual([]);
  });

  it("should leave the boot download and every scene's pages unchanged by a baked look's two pages (R18)", () => {
    const grown = withBerserker();
    for (const groups of [RESIDENT_ART, ...preloadSets()])
      expect(sorted(sceneAtlases(grown, groups))).toEqual(sorted(sceneAtlases(manifest, groups)));
    expect(sorted(sceneAtlases(grown, RESIDENT_ART))).toEqual([...RESIDENT_ART_PAGES]);
  });

  it("should hold a look's pages only in a scene whose set names its group (ADR-0088 Decision 3)", () => {
    const grown = withBerserker();
    expect(sorted(sceneAtlases(grown, [...SCENE_ART.HubScene, "knight_berserker"]))).toEqual(
      sorted([...RESIDENT_ART_PAGES, "folk-0", "folk-1", "knight_berserker-0", "knight_berserker-1", "knight_berserker-2", "knight_berserker-3"]),
    );
    expect(outsideScene(grown, [...SCENE_ART.HubScene, "knight_berserker"], ["char_knight_berserker"])).toEqual([]);
    expect(outsideScene(grown, SCENE_ART.HubScene, ["char_knight_berserker"])).toEqual(["char_knight_berserker"]);
  });

  /** Each scene's preload set, each field's own. */
  function preloadSets(): (readonly string[])[] {
    return [
      SCENE_ART.MainMenuScene,
      SCENE_ART.CharacterCreationScene,
      SCENE_ART.HubScene,
      ...Object.values(SCENE_ART.FieldScene),
      SCENE_ART.BarrowspireScene,
    ];
  }
});

describe("the head groups (FS-4X983 §E R26-R30)", () => {
  const CLASSES = ["warrior", "mage", "archer", "mercenary"] as const;
  const specsOf = (playerClass: string) =>
    Object.entries(SPECIALIZATIONS).filter(([, spec]) => spec.class === playerClass).map(([id]) => id);
  /** Every figure the resolver can be asked for: each class look, gender, race and hairstyle. */
  const everyFigure: FigureWho[] = CLASSES.flatMap((playerClass) =>
    [undefined, ...specsOf(playerClass)].flatMap((specialization) =>
      (["male", "female"] as const).flatMap((gender) =>
        RACE_IDS.flatMap((race) =>
          RACE_APPEARANCE[race].hairstyles.map((_, hairstyle) => ({ class: playerClass, specialization, gender, race, appearance: { hairstyle } })),
        ),
      ),
    ),
  );
  const listed = (m: ArtManifest) => new ArtLibrary(m, { warn: () => {} });
  const groupsOf = (m: ArtManifest, sheet: string) => sheetAtlases(m.sheets[sheet]).map(atlasGroup);

  /**
   * The shipped manifest with a Sellsword whose heads are the mercenary's (I-4X983-6's shared
   * heads): his body on his own group, and a head layer for each race and hairstyle named for his
   * look but naming the mercenary's body as its owner and sitting on the mercenary's pages.
   */
  const withSharedHeads = () => {
    const m = structuredClone(manifest);
    m.atlases["mercenary_sellsword-0"] = { ...manifest.atlases["mercenary-2"], image: "mercenary_sellsword-0.png" };
    const body = structuredClone(manifest.sheets.char_mercenary_base_m);
    body.atlas = "mercenary_sellsword-0";
    for (const anim of Object.values(body.animations)) delete anim.atlas;
    m.sheets.char_mercenary_sellsword_m = body;
    for (const name of Object.keys(manifest.sheets).filter((n) => n.startsWith("head_mercenary_base_m_")))
      m.sheets[name.replace("_base_", "_sellsword_")] = structuredClone(manifest.sheets[name]);
    return m;
  };

  it("should name one group per class look × gender × race, and none for the gear looks (R26, R4)", () => {
    // 16 looks (each class's base, preview and two spec looks) × 2 genders, less the 7 gear pairs, × 4 races
    expect(HEAD_ART).toHaveLength((32 - 7) * 4);
    const names = HEAD_ART.map((row) => row.group);
    expect(names).toContain("head_mercenary_base_m_orc");
    expect(names).toContain("head_knight_base_f_dusk_elf"); // the female knight is bareheaded (D2)
    expect(names).toContain("head_archer_hunter_m_human");
    for (const gear of ["head_knight_base_m_human", "head_knight_guardian_f_orc", "head_archer_base_f_human", "head_archer_shadow_ranger_m_orc"])
      expect(names).not.toContain(gear);
    expect(HEAD_ART.find((row) => row.group === "head_wizard_base_f_erfanthan")).toEqual({
      group: "head_wizard_base_f_erfanthan",
      look: "wizard_base_f",
      race: "erfanthan",
    });
  });

  it("should count each scene-scoped and on demand: in no scene's set, out of boot's download (R26)", () => {
    const preloaded = [SCENE_ART.MainMenuScene, SCENE_ART.CharacterCreationScene, SCENE_ART.HubScene, ...Object.values(SCENE_ART.FieldScene), SCENE_ART.BarrowspireScene].flat() as string[];
    for (const { group } of HEAD_ART) {
      expect(SCENE_SCOPED_GROUPS.has(group)).toBe(true);
      expect(FIGURE_GROUPS.has(group)).toBe(true);
      expect(preloaded).not.toContain(group);
    }
    expect(sceneAtlases(manifest, RESIDENT_ART).filter((atlas) => atlas.startsWith("head_"))).toEqual([]);
  });

  it("should name every head group the bake has, so none is resident by omission", () => {
    const names = new Set(HEAD_ART.map((row) => row.group));
    const baked = [...bakedGroups(manifest)].filter((group) => group.startsWith("head_"));
    expect(baked.length).toBeGreaterThan(0);
    expect(baked.filter((group) => !names.has(group))).toEqual([]);
  });

  it("should find a figure's groups on its sheets' pages: a non-default head's group, none for a default head", () => {
    const art = listed(manifest);
    expect(figureGroups(art, { class: "mercenary", race: "orc", gender: "male", appearance: { hairstyle: 1 } })).toEqual(["head_mercenary_base_m_orc"]);
    expect(figureGroups(art, { class: "mercenary", race: "orc", gender: "male", appearance: { hairstyle: 0 } })).toEqual([]);
    expect(figureGroups(art, { class: "mage", race: "dusk_elf", appearance: { hairstyle: 2 } })).toEqual(["head_wizard_base_f_dusk_elf"]);
    // no layered bake of the look yet: its whole figure, resident
    expect(figureGroups(art, { class: "warrior", race: "orc", appearance: { hairstyle: 2 } })).toEqual([]);
  });

  it("should take a shared head's group from the manifest: its owner's, never one named for the look (R26)", () => {
    const art = listed(withSharedHeads());
    const sellsword = { class: "mercenary", specialization: "sellsword", race: "human", gender: "male", appearance: { hairstyle: 0 } };
    expect(figureLayers(sellsword, (s) => art.lists(s)).head).toBe("head_mercenary_sellsword_m_human_cropped");
    expect(figureGroups(art, sellsword)).toEqual(["mercenary_sellsword", "head_mercenary_base_m_human"]);
  });

  /**
   * The coverage check (R30): every head the resolver can name sits on groups a scene can load (a
   * resident one or a figure's on-demand one), and until its head group is in, the figure's stand-in
   * head is drawn from what its body's groups and the resident art hold: never the placeholder.
   */
  function uncovered(m: ArtManifest): string[] {
    const art = listed(m);
    const scoped = (group: string) => SCENE_SCOPED_GROUPS.has(group);
    const problems: string[] = [];
    for (const who of everyFigure) {
      const full = figureLayers(who, (s) => art.lists(s));
      if (!full.head) continue;
      const at = `${JSON.stringify(who)} ${full.head}`;
      for (const group of groupsOf(m, full.head))
        if (scoped(group) && !FIGURE_GROUPS.has(group)) problems.push(`${at}: on ${group}, which no scene loads`);
      const bodyGroups = new Set(groupsOf(m, full.body));
      const inBeforeHeads = (s: string) => art.lists(s) && groupsOf(m, s).every((g) => !HEAD_ART.some((row) => row.group === g));
      const standIn = figureLayers(who, inBeforeHeads);
      // the race's own default head, never Human's in its place (R27)
      if (standIn.body !== full.body || !standIn.head || standIn.headRace !== full.headRace) problems.push(`${at}: no stand-in head of its race`);
      else
        for (const group of groupsOf(m, standIn.head))
          if (scoped(group) && !bodyGroups.has(group)) problems.push(`${at}: stand-in ${standIn.head} on ${group}, not its body's`);
    }
    return problems;
  }

  it("should cover every head the resolver can name, on the shipped manifest and one with shared heads (R30)", () => {
    expect(uncovered(manifest)).toEqual([]);
    expect(uncovered(withSharedHeads())).toEqual([]);
  });

  it("should report a default head moved onto its head group: the figure would have no stand-in", () => {
    const moved = structuredClone(manifest);
    moved.sheets.head_mercenary_base_m_orc_scalp_lock.atlas = "head_mercenary_base_m_orc-0";
    for (const anim of Object.values(moved.sheets.head_mercenary_base_m_orc_scalp_lock.animations)) delete anim.atlas;
    expect(uncovered(moved).some((p) => p.includes("no stand-in head of its race"))).toBe(true);
  });
});
