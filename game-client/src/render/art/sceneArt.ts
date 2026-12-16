/**
 * Which baked art each scene holds (FS-C4JWH §A, ADR-0059).
 *
 * The manifest's atlas pages fall into **atlas groups**, a page's key without its page number
 * (`boss-0`, `boss-1` → `boss`). A group is either **resident**, loaded at boot by PreloadScene
 * and kept for the game, or **scene-scoped**, loaded by the scenes that draw it and evicted once
 * the next scene has loaded without it. The table below is the one place that says which
 * scene-scoped groups each scene holds; every group it does not name is resident, so a group the
 * bake adds later costs memory, never draws as a placeholder by omission (§A R3). A scene-scoped
 * group may instead be **on demand** ({@link ON_DEMAND_ART}): in no scene's set, fetched while a
 * scene runs (FS-VHGE7 §F, ADR-0071), a spec look's ({@link SPEC_LOOK_ART}, FS-1J1CB §C,
 * ADR-0088), fetched when the world state carries a player who wears it, an NPC's
 * ({@link NPC_ART}, FS-9JV5K §G R26), fetched when the world state first carries him, or the
 * dungeon encounters' humans' ({@link ENCOUNTER_ART}, FS-4EC7Z §H R36), when it first carries one,
 * or a player figure's other hairstyles ({@link HEAD_ART}, FS-4X983 §E R26), when it carries a player
 * who wears one.
 *
 * Pure, so it is tested against the real manifest without a canvas. The loading itself is
 * `preloadArt` / `registerArt` (`phaser.ts`).
 */

import type { FieldId } from "@/assets/types/client";
import type { ClassKey } from "@/data/classLore";
import { SPECIALIZATIONS, specializationOf, type SpecializationId } from "@/data/specializations";
import type { MonsterArchetype } from "@/types/gameState";
import { palette } from "@/utils/canvasPalette";
import { RACE_APPEARANCE, RACE_IDS, type RaceId } from "@/data/raceAppearance";
import type { Gender } from "@/data/classDefaults";
import { GEAR_LOOKS, PREVIEW_LOOK, classStem, figureLayers, type FigureWho } from "./animationSelect";
import type { ArtManifest } from "./manifest";

/** The scene-scoped groups a scene holds beyond the resident ones. */
export type SceneGroups = readonly string[];

/** The resident art only, and no scene-scoped group: boot, and any scene the table does not name. */
export const RESIDENT_ART: SceneGroups = [];

/**
 * FS-C4JWH §A R4 (D3: what each scene draws today). The menus draw only class sheets; the hub
 * its townsfolk (`folkLook`); a field its wildlife or its dead, and its resident as folk, the run its creatures and the boss
 * on every floor (`MONSTER_LOOKS`, §B R9). The coverage test (`sceneArt.test.ts`) walks every
 * scene's sheets against it.
 */
export const SCENE_ART = {
  MainMenuScene: [],
  CharacterCreationScene: [],
  HubScene: ["folk"],
  FieldScene: {
    // and its field resident, drawn as the town's folk (FS-6J5F3 §B R14)
    gentle_meadows: ["wildlife", "folk"],
    // the ghost on `fodder`; its own kit, the bog water, drowned trees, reeds, wisps and its lore
    // props (FS-T1V3G §C R28); its own dead, the drowned zombie and the mire lurker (R27); its dead
    // trees and verge props are the resident forest group's (the hub's graveyard and the Meadows'
    // ferns draw them too); and Mother Silt drawn as the town's folk, her own bog-witch sheet on it (R26)
    forlorn_fen: ["fodder", "fen", "fen_dead", "folk"],
    // its boars and wolves; Brother Wend drawn as the town's folk, his own pilgrim's sheet on it (§F R32);
    // its props, its lore objects among them (§E R21, I-W7RM2-7's bake); and its bandits on a group of
    // their own (FS-W7RM2 §F R32, {@link BANDIT_ART}); and the wild edge's low hills (FS-J08ZC §E R28)
    wayfarers_road: ["wildlife", "folk", "road", "bandits", "wilds_hills"],
    // Ishra drawn as the town's folk (FS-RSRDG §G R45), its desert kit (§F R39), taken over from the
    // zone art baked ahead of it ({@link AWAITING_WORLD_ART}), and its own creatures, the husk, the
    // jackal and the dust ghost (§F R41, R44), met wherever the Sands is walked, so loaded with it as
    // the Fen's dead are rather than fetched on demand; and the wild edge's sandstone, its mesas
    // (FS-J08ZC §E R28)
    ashmar_sands: ["folk", "desert", "sands", "wilds_sandstone"],
    // its residents drawn as the town's folk (FS-R1SG7 §G R30); the Sands' desert kit, re-tinted, and
    // the stand-ins its own props draw as until baked; and its fountain, shrine, dry shaft and dovecote,
    // taken over from the zone art baked ahead of it ({@link AWAITING_WORLD_ART}) (§G R26, R27); and
    // the wild edge's sandstone, the cliffs ringing the hollow and the mesas beyond (§I R40); and its
    // adobe hut kit, the huts' mud-plaster walls and palm-thatch roofs (§G R33, §J R42)
    ain_veshan: ["folk", "desert", "veshan", "adobe", "wilds_sandstone"],
    // the zombie and the ghoul its fallen stand in as while `barrens` lands (VARNHOLD_ART); its
    // outdoor props and the castle's exterior pieces (FS-94CK3 §J R52, R57), baked ahead of it
    // ({@link AWAITING_WORLD_ART}), the Gatewarden's shade's sheet among them; the town's folk for his
    // fallback (§I R47, R48); the Road's milestone, reused as one of its lore objects (§I R46, §J R52);
    // and the undead knight on its road patrols, the castle's own creature, loaded with every place
    // that meets it rather than fetched on demand (FS-94CK3 §G R37); and the wild edge's crags and its
    // mountain wall on the north edge (FS-J08ZC §E R28)
    greywold_barrens: ["fodder", "creatures", "barrens_kit", "castle_exterior", "folk", "road", "undead_knight", "wilds_north"],
    // Castle Varnhold's floors (FS-94CK3 §J R54–R56): the castle's dressing and grand stairs, and the
    // undead knight, the one creature of every floor (§F R32), taken over from the zone art baked ahead
    // of them ({@link AWAITING_WORLD_ART}); the keep holds Sir Corvane's sheet too, the boss it always
    // holds (§H)
    varnhold_hall: ["castle", "undead_knight"],
    varnhold_galleries: ["castle", "undead_knight"],
    varnhold_quarters: ["castle", "undead_knight"],
    varnhold_keep: ["castle", "undead_knight", "knight_lord"],
    // the Sands' tomb levels (FS-RSRDG §E R33, R36, §F R40, R42–R44): the tomb kit, the sarcophagus among
    // it, and the mummy and its gilded elite on `tomb`, the one creature of every level, loaded with the
    // scene as the castle floors' knight is rather than fetched on demand, all taken over from the zone art
    // baked ahead of them ({@link AWAITING_WORLD_ART}); each king's level holds the kings' one sheet too,
    // the boss it always holds (§D R25)
    tomb_veiled_queen: ["tomb_kit", "tomb", "mummy_king"],
    tomb_scribe_priest_1: ["tomb_kit", "tomb"],
    tomb_scribe_priest_2: ["tomb_kit", "tomb", "mummy_king"],
    tomb_nine_kings_1: ["tomb_kit", "tomb"],
    tomb_nine_kings_2: ["tomb_kit", "tomb", "mummy_king"],
    dev_test_room: ["creatures", "boss"],
    // the dev cellar holds no creatures (FS-JMQ16 D22): nothing of its own to load
    dev_cellar_1: [],
    dev_cellar_2: [],
  },
  // the mercenary's whole figure: the merchant's and the encounters' stand-in ({@link NPC_ART}, {@link ENCOUNTER_ART})
  BarrowspireScene: ["creatures", "boss", "mercenary_whole"],
} as const satisfies {
  MainMenuScene: SceneGroups;
  CharacterCreationScene: SceneGroups;
  HubScene: SceneGroups;
  FieldScene: Record<FieldId, SceneGroups>;
  BarrowspireScene: SceneGroups;
};

/**
 * A scene-scoped group no scene preloads: it is fetched while a scene runs (FS-VHGE7 §F). One row
 * per archetype drawn from it; two rows on a group are still one fetch and one eviction, of the
 * group (FS-M8CSE §H R41).
 */
export interface OnDemandGroup {
  group: string;
  /** A monster archetype whose first listing in a snapshot fetches the group. */
  archetype: MonsterArchetype;
  /**
   * What that archetype draws until the group is in, on a group its scenes hold, under a multiply
   * `tint`: another archetype's look, or a sheet no archetype is drawn from (the archer's resident
   * wolf), at the waiting look's own measure.
   */
  standIn: { archetype: MonsterArchetype; tint?: number } | { sheet: string; tint?: number };
}

/** The blood demon's group and what its archetypes draw until it is in. */
const BLOOD_DEMON_ART = {
  group: "blood_demon",
  standIn: { archetype: "demon", tint: palette.bloodDemonStandIn },
} as const;

/**
 * A Spire variant's group and stand-in (FS-C8VM7 §G R41, R44; ADR-0081 Decisions 1, 5): the group
 * is named by its variant id, and both of a goblin variant's looks are on it; until it is in, the
 * look draws `family`, a tier-1 look on `creatures`, under `tint` where one is named (the old
 * families' steps recolour their tier-1 look, so theirs is drawn as baked).
 */
const variantArt = (
  group: string,
  archetypes: readonly MonsterArchetype[],
  family: MonsterArchetype,
  tint?: number,
): OnDemandGroup[] =>
  archetypes.map((archetype) => ({
    group,
    archetype,
    standIn: tint === undefined ? { archetype: family } : { archetype: family, tint },
  }));

/** One variant per group, named by its own id, drawn as `family` meanwhile. */
const ownGroups = (variants: readonly MonsterArchetype[], family: MonsterArchetype, tint?: number) =>
  variants.flatMap((v) => variantArt(v, [v], family, tint));

/** A goblin variant's group holds its blade look and its blade-and-shield look (§A R8). */
const goblinGroups = (variants: readonly ("goblin" | "goblin_cutthroat" | "goblin_reaver" | "goblin_warchief")[]) =>
  variants.flatMap((v) => variantArt(v, [v, `${v}_shield`], "ghoul", palette.goblinStandIn));

/**
 * FS-C8VM7 §G R41: every Spire variant beyond the five tier-1 looks, each its own on-demand group
 * (ADR-0081 Decision 1), with its stand-in (R44: the goblin and the dark warrior as the ghoul, the
 * ogre as the troll, each tinted).
 */
export const VARIANT_ART: readonly OnDemandGroup[] = [
  ...ownGroups(["ghast", "ravener"], "ghoul"),
  ...ownGroups(["ashen_archer", "wight_archer"], "bone_archer"),
  ...ownGroups(["cave_troll", "blood_troll"], "troll"),
  ...ownGroups(["plague_thrall", "blightborn"], "barrow_thrall"),
  ...ownGroups(["shade", "phantom", "banshee"], "spire_wraith"),
  ...goblinGroups(["goblin", "goblin_cutthroat", "goblin_reaver", "goblin_warchief"]),
  ...ownGroups(["ogre", "ogre_mauler", "ogre_tyrant"], "troll", palette.ogreStandIn),
  ...ownGroups(["dark_warrior", "dark_reaper"], "ghoul", palette.darkWarriorStandIn),
];

/**
 * FS-94CK3 §D R21, §J R53: the Barrens' dead, the fallen re-tints on group `barrens`, each drawn
 * meanwhile as its stand-in (the zombie, the ghoul). `barrens` holds the dead only: §J R52 puts the
 * Barrens' props in it too, but an on-demand group is in no scene's preload (ADR-0071), so the props
 * are on `barrens_kit` ({@link AWAITING_WORLD_ART}). The undead knight was here, on its own
 * `undead_knight` (§G R37's `knight` is the player knight's resident group), until the castle's
 * floors, where it is the only creature, took it into their rows and the Barrens' with them
 * (I-94CK3-11).
 */
export const VARNHOLD_ART: readonly OnDemandGroup[] = [
  { group: "barrens", archetype: "fallen_soldier", standIn: { archetype: "zombie" } },
  { group: "barrens", archetype: "fallen_ghoul", standIn: { archetype: "ghoul" } },
];

/**
 * ADR-0071 Decision 2: the groups fetched on demand. A group here is scene-scoped, so boot skips
 * it and eviction frees it, and in no row of {@link SCENE_ART}; the coverage test
 * (`sceneArt.test.ts`) holds each to a stand-in its scenes hold.
 */
export const ON_DEMAND_ART: readonly OnDemandGroup[] = [
  { ...BLOOD_DEMON_ART, archetype: "blood_demon" },
  // ADR-0071 Decision 6, a table change: Daa'gon is drawn from the same sheet (FS-M8CSE §H R41)
  { ...BLOOD_DEMON_ART, archetype: "daagon" },
  // ADR-0081: the Spire's variants, by the same table (ADR-0071 Decision 6)
  ...VARIANT_ART,
  // FS-94CK3 §J R53: the Barrens' dead, by the same table (the tombs' mummy was here, on `tomb`, until
  // the tomb levels' rows took it, I-RSRDG-10)
  ...VARNHOLD_ART,
];

/**
 * Zone art baked ahead of its world (FS-94CK3 §J R45, R48, R52, R55–R57): each place's groups,
 * by the field id the world will have (FS-94CK3 D19), for a world not yet in {@link FieldId}. Each
 * group is scene-scoped, so neither the boot download nor any scene holds it until its world does;
 * when a world's {@link SCENE_ART} row lands it takes its scene-preloaded groups over and its entry
 * here is struck (the coverage test fails until it is). None waits today. (Ain Veshan's props, `veshan`
 * (FS-R1SG7 §J R41), were here until the town's row took them over (§G R27); the Sands' `desert` kit until its row took it over, and the Barrens'
 * `barrens_kit`, its props and the Gatewarden's shade, and `castle_exterior`, the castle's walls,
 * towers, gatehouse, keep and roofs, until the Barrens' row took them; and the castle's `castle`, its
 * dressing and grand stairs, and `knight_lord`, Sir Corvane's sheet, until the castle floors' rows
 * took them, the keep's the knight-lord with it; and the tombs' `tomb_kit`, their kit, and
 * `mummy_king`, the kings' one sheet, until the tomb levels' rows took them, each king's level the
 * mummy-king with it (I-RSRDG-10); the Sands' creatures' `sands` is the Sands' row's.)
 */
export const AWAITING_WORLD_ART: Readonly<Record<string, SceneGroups>> = {};

/**
 * An NPC drawn from a group of his own, fetched on demand (ADR-0071 Decision 6, a table change):
 * a world scene queues `group` the first time a game-state snapshot carries `stateKey`, whether or
 * not he is in sight, and draws `standIn` until every page has landed.
 */
export interface NpcArtGroup {
  group: string;
  /** The game-state key whose first appearance in a snapshot fetches the group. */
  stateKey: string;
  /** His sheet, on the group. */
  sheet: string;
  /** What he draws until the group is in: a sheet on a group his scene holds, under a multiply `tint`. */
  standIn: { sheet: string; tint?: number };
}

/**
 * FS-9JV5K §G R26: the wandering merchant, on group `merchant`, fetched when a run's state first
 * carries `merchant` (§A R4); until it lands he is the mercenary's resident base sheet under a
 * road-dust wash, an unarmoured body in a coat, so the run never draws him as the placeholder. That
 * sheet is on the mercenary's whole-figure group, which the run preloads (FS-4X983 E5).
 */
export const NPC_ART: readonly NpcArtGroup[] = [
  {
    group: "merchant",
    stateKey: "merchant",
    sheet: "npc_merchant",
    standIn: { sheet: "char_mercenary_base", tint: palette.merchantStandIn },
  },
];

/** What an encounter look is drawn from: its sheet, and the variant whose clips it plays. */
export interface EncounterLook {
  sheet: string;
  /**
   * The variant's clip suffix: the sheet's first variant plays the plain clips (`idle`), every
   * other one its own (`idle_b`), as a hub resident's palette does (`hubFolk.ts`).
   */
  suffix: string;
}

/**
 * The dungeon encounters' humans (FS-4EC7Z §H R36), on a group of their own fetched on demand
 * (ADR-0071 Decision 6, a table change): a run queues `group` the first time a snapshot carries
 * `stateKey` or a monster of one of `archetypes`, whether or not it is in sight, and draws
 * `standIn` for each until every page has landed.
 */
export interface EncounterArtGroup {
  group: string;
  /** The game-state key whose first appearance in a snapshot fetches the group (§F R22). */
  stateKey: string;
  /** The monster archetypes drawn from the group (§F R24): the hostile humans. */
  archetypes: readonly string[];
  /** Each look the server sends (`look`), by name: the cast's variants and the mark's two looks. */
  looks: Readonly<Record<string, EncounterLook>>;
  /** What every look draws meanwhile: a sheet on a group the run holds, under a multiply `tint`. */
  standIn: { sheet: string; tint?: number };
}

/** A sheet's variants as looks `<kind>_<letter>`, the first on the plain clips. */
const variantLooks = (kind: string, letters: readonly string[]): Record<string, EncounterLook> =>
  Object.fromEntries(letters.map((l, i) => [`${kind}_${l}`, { sheet: `npc_${kind}`, suffix: i === 0 ? "" : `_${l}` }]));

/**
 * FS-4EC7Z §H R36: the pilgrims (three variants, game-service `PilgrimLooks`), the captives and the
 * cutthroats (two each) and the contract mark's two looks, on group `encounter`, fetched when a
 * run's state first carries `encounter_npcs` or a `cutthroat` or `contract_mark` monster. Until it
 * lands each is the mercenary's base sheet (the run's, FS-4X983 E5) under the merchant's road-dust wash: a drab
 * human in a coat, never a player's madder, and never the placeholder. The pilgrim's `cower` and
 * the captive's `bound` (caged, wrists roped) are clips of their own; the cage and its key are on
 * the resident `sealed` group (`cage`: `shut`/`open`, each also as `_back` and `_front` layers to
 * draw the captives between; `cage_key`).
 */
export const ENCOUNTER_ART: EncounterArtGroup = {
  group: "encounter",
  stateKey: "encounter_npcs",
  archetypes: ["cutthroat", "contract_mark"],
  looks: {
    ...variantLooks("pilgrim", ["a", "b", "c"]),
    ...variantLooks("captive", ["a", "b"]),
    ...variantLooks("cutthroat", ["a", "b"]),
    hooded_duelist: { sheet: "npc_hooded_duelist", suffix: "" },
    debtor_knight: { sheet: "npc_debtor_knight", suffix: "" },
  },
  standIn: { sheet: "char_mercenary_base", tint: palette.encounterStandIn },
};

/**
 * FS-W7RM2 §F R31–R32: the Road's bandits, each archetype one sheet holding its looks (game-service
 * `BanditLooks`), on the scene-scoped group `bandits`, which the Road preloads. Until it is in, or if
 * it fails, every bandit draws the encounters' stand-in, the mercenary's whole figure.
 */
export const BANDIT_ART = {
  group: "bandits",
  archetypes: ["bandit_cutthroat", "bandit_archer", "bandit_brute"],
  looks: {
    ...variantLooks("bandit_cutthroat", ["a", "b"]),
    ...variantLooks("bandit_archer", ["a", "b"]),
    ...variantLooks("bandit_brute", ["a"]),
  },
  standIn: ENCOUNTER_ART.standIn,
} as const satisfies Pick<EncounterArtGroup, "group" | "archetypes" | "looks" | "standIn">;

/**
 * What `look` is drawn from in `looks`: its own row, or for a variant the bake does not carry
 * (`cutthroat_c`) its kind's first variant, so a look the server adds draws as its kind; undefined
 * for a kind the table does not hold.
 */
function lookIn(looks: Readonly<Record<string, EncounterLook>>, look: string): EncounterLook | undefined {
  if (Object.hasOwn(looks, look)) return looks[look];
  const kind = /^(.+)_[a-z]$/.exec(look)?.[1];
  const first = `${kind}_a`;
  return kind !== undefined && Object.hasOwn(looks, first) ? looks[first] : undefined;
}

/** What encounter look `look` is drawn from ({@link lookIn}). */
export const encounterLook = (look: string): EncounterLook | undefined => lookIn(ENCOUNTER_ART.looks, look);

/** What bandit look `look` is drawn from ({@link lookIn}): `bandit_archer_c` as the archer's `a`. */
export const banditLook = (look: string): EncounterLook | undefined => lookIn(BANDIT_ART.looks, look);

/** The on-demand NPC group a game-state key fetches, if any. */
export const npcArtFor = (stateKey: string): NpcArtGroup | undefined =>
  NPC_ART.find((entry) => entry.stateKey === stateKey);

/** The on-demand group an archetype's art is on, if any. */
export const onDemandFor = (archetype: string): OnDemandGroup | undefined =>
  ON_DEMAND_ART.find((entry) => entry.archetype === archetype);

/**
 * ADR-0081 Decisions 4, 6: the on-demand groups scoped to the floor, fetched with a floor whose pool
 * names them and evicted with one that does not. Only the variants' groups: the blood demon's keeps
 * its scene scope (ADR-0071).
 */
export const FLOOR_SCOPED_GROUPS: ReadonlySet<string> = new Set(VARIANT_ART.map((entry) => entry.group));

/**
 * The floor-scoped groups a floor map's `enemy_pool` names (FS-C8VM7 §G R40, R42), each once, in
 * the pool's order: a tier-1 look is on `creatures`, and an archetype on no variant group names none.
 */
export function poolGroups(pool: readonly string[]): string[] {
  const groups = pool
    .map((archetype) => onDemandFor(archetype)?.group)
    .filter((group): group is string => group !== undefined && FLOOR_SCOPED_GROUPS.has(group));
  return [...new Set(groups)];
}

/**
 * A spec look's group (FS-1J1CB R15, R26; ADR-0088 Decision 7): the look's body sheets and their
 * default heads (FS-4X983 R25), packed alone in group `<stem>_<spec>`, which a player of
 * `playerClass` holding `specialization` fetches. Until it is in, the body draws `standIn`.
 */
export interface SpecLookGroup {
  group: string;
  playerClass: ClassKey;
  specialization: SpecializationId;
  /** The look's body sheets, both genders' (FS-4X983 R25): `char_<stem>_<spec>_<m|f>`, on its group. */
  bodies: Record<Gender, string>;
  /**
   * What a body of the look draws until its group is in (FS-1J1CB R21, FS-4X983 R25, R27): per
   * gender, its class's base body and, per race, that race's default head, all resident (ADR-0059
   * Decision 1), recoloured to the player's own tones where it is drawn.
   */
  standIn: Record<Gender, { body: string; heads: Record<RaceId, string | undefined> }>;
}

/** The look's stand-in for `gender`: the resolver's figure for a body of it with none of its art in. */
function lookStandIn(playerClass: ClassKey, specialization: SpecializationId, gender: Gender) {
  const own = new RegExp(`_${classStem(playerClass)}_${specialization}(_|$)`);
  const heads = Object.fromEntries(
    RACE_IDS.map((race) => {
      const who = { class: playerClass, specialization, race, gender, appearance: RACE_APPEARANCE[race].defaults[gender] };
      return [race, figureLayers(who, (sheet) => !own.test(sheet)).head];
    }),
  ) as Record<RaceId, string | undefined>;
  return { body: figureLayers({ class: playerClass, gender }, () => true).body, heads };
}

/**
 * FS-1J1CB R18, R26 (ADR-0088 Decision 1): one row per spec look, each its own on-demand group,
 * scene-scoped and in no scene's set, so neither the boot download nor any scene's preload holds
 * one; a world fetches it when its state carries a player who wears it, and preloads only its own
 * player's (Decision 3). Named by the rule of R15 from FS-E1ZDG's eight, so a look the bake adds
 * is on demand by its name, and one not yet baked resolves to its base (R16).
 */
export const SPEC_LOOK_ART: readonly SpecLookGroup[] = (
  Object.entries(SPECIALIZATIONS) as [SpecializationId, (typeof SPECIALIZATIONS)[SpecializationId]][]
).map(([specialization, { class: playerClass }]) => ({
  group: `${classStem(playerClass)}_${specialization}`,
  playerClass,
  specialization,
  bodies: {
    male: figureLayers({ class: playerClass, specialization, gender: "male" }, () => true).body,
    female: figureLayers({ class: playerClass, specialization, gender: "female" }, () => true).body,
  },
  standIn: { male: lookStandIn(playerClass, specialization, "male"), female: lookStandIn(playerClass, specialization, "female") },
}));

/**
 * The spec look a player of `playerClass` holding `specialization` wears, if any: none before the
 * pick, nor for an id the client does not know or one of another class (FS-1J1CB R16).
 */
export function specLookFor(
  playerClass: string,
  specialization: string | undefined,
): SpecLookGroup | undefined {
  const spec = specializationOf(playerClass, specialization);
  return spec && SPEC_LOOK_ART.find((row) => row.specialization === spec);
}

/**
 * A head group (FS-4X983 R26, D5): one class look × gender × race's other hairstyles, its default
 * head being on the look's own group (R25). Scene-scoped and in no scene's set: a world fetches it
 * the first time a snapshot carries a player who needs it, and until it is in the figure draws its
 * race's default head, recoloured (R27).
 */
export interface HeadGroup {
  /** `head_<stem>_<look>_<m|f>_<race>`. */
  group: string;
  /** The class look × gender whose rig its heads are baked on, `<stem>_<look>_<m|f>`: its owner. */
  look: string;
  race: RaceId;
}

const PLAYER_CLASSES = ["warrior", "mage", "archer", "mercenary"] as const;

/**
 * Every class look × gender, `<stem>_<look>_<m|f>`: the base look, its bareheaded preview
 * (FS-4X983 R34, the creator's; baked for the male knight and both archers, the others' base being
 * bareheaded already) and the two spec looks of each class.
 */
const CLASS_LOOKS: readonly string[] = PLAYER_CLASSES.flatMap((playerClass) => {
  const specs = SPEC_LOOK_ART.filter((row) => row.playerClass === playerClass).map((row) => row.specialization);
  return ["base", PREVIEW_LOOK, ...specs].flatMap((look) => ["m", "f"].map((g) => `${classStem(playerClass)}_${look}_${g}`));
});

/**
 * FS-4X983 R26, R30: the head groups by the rule, one per class look × gender × race, but none for
 * the gear looks (R4): under their head gear every hairstyle draws the same, so their one head per
 * race is the default, on the look's own group. A look whose heads another look owns (its head
 * layers' `body` naming the owner's body sheet) has no group of its own baked: its heads are on the
 * owner's, which is why a figure's groups are read from the manifest ({@link figureGroups}).
 */
export const HEAD_ART: readonly HeadGroup[] = CLASS_LOOKS.filter((look) => !GEAR_LOOKS.has(look)).flatMap((look) =>
  RACE_IDS.map((race) => ({ group: `head_${look}_${race}`, look, race })),
);

/**
 * FS-4X983 R34: each class's preview group, `<stem>_preview`, the creator's bareheaded bodies and
 * their default heads. On demand: the creator fetches it for the figure it shows, never the boot.
 */
export const PREVIEW_ART: readonly string[] = PLAYER_CLASSES.map((playerClass) => `${classStem(playerClass)}_${PREVIEW_LOOK}`);

/**
 * FS-4X983 R44 as escalation E5 settled it (Kranti, 2026-11-29: kept as a fallback, not retired):
 * each class's whole-figure base sheet, `char_<stem>_base`, alone on its class group's first page,
 * is out of the boot download. That page is a group of its own, `<stem>_whole` ({@link atlasGroup}),
 * on demand: fetched only where a figure resolves to it, or by the scene that draws a stand-in from
 * it. The class group's other pages, the layered bodies and default heads, stay resident.
 */
export const WHOLE_FIGURE_ART: Readonly<Record<string, string>> = Object.fromEntries(
  PLAYER_CLASSES.map((playerClass) => [`${classStem(playerClass)}-0`, `${classStem(playerClass)}_whole`]),
);

/**
 * The on-demand groups a player figure is drawn from: the spec looks', the head groups, the
 * creator's previews and the whole figures.
 */
export const FIGURE_GROUPS: ReadonlySet<string> = new Set([
  ...SPEC_LOOK_ART.map((row) => row.group),
  ...HEAD_ART.map((row) => row.group),
  ...PREVIEW_ART,
  ...Object.values(WHOLE_FIGURE_ART),
]);

/** What {@link figureGroups} reads of the art: which sheets the manifest has, and their pages. */
export interface ListedArt {
  lists(sheet: string): boolean;
  pages(sheet: string): readonly string[];
}

/**
 * The on-demand groups figure `who` is drawn from once every layer it resolves to is in (FS-4X983
 * R21, R26; FS-1J1CB R19), each once: the groups of the pages its body sheet and its head layer sit
 * on, read from the manifest, never from the sheets' names, so a head shared with another look comes
 * from its owner's group. A resident page names none.
 */
export function figureGroups(art: ListedArt, who: FigureWho): string[] {
  const { body, head } = figureLayers(who, (sheet) => art.lists(sheet));
  const groups = [body, ...(head ? [head] : [])].flatMap((sheet) => art.pages(sheet).map(atlasGroup));
  return [...new Set(groups.filter((group) => FIGURE_GROUPS.has(group)))];
}

/**
 * A preload set with the groups `figures` are drawn from added ({@link figureGroups}), and `also`
 * before them, each group once and none the set holds already: the world's own player (FS-1J1CB R20,
 * FS-4X983 R28) and the characters a menu shows (R28) alike. The set itself when nothing is added.
 */
export function withFigureGroups(
  groups: SceneGroups,
  figures: readonly FigureWho[],
  art: ListedArt | undefined,
  also: readonly string[] = [],
): SceneGroups {
  const added = [...also, ...(art ? figures.flatMap((who) => figureGroups(art, who)) : [])].filter((g) => !groups.includes(g));
  return added.length > 0 ? [...groups, ...new Set(added)] : groups;
}

/** Every group the tables name: the scene-scoped groups (§A R2). */
export const SCENE_SCOPED_GROUPS: ReadonlySet<string> = new Set([
  ...[
    SCENE_ART.MainMenuScene,
    SCENE_ART.CharacterCreationScene,
    SCENE_ART.HubScene,
    ...Object.values(SCENE_ART.FieldScene),
    SCENE_ART.BarrowspireScene,
  ].flat(),
  ...ON_DEMAND_ART.map((entry) => entry.group),
  ...Object.values(AWAITING_WORLD_ART).flat(),
  ...NPC_ART.map((entry) => entry.group),
  ENCOUNTER_ART.group,
  ...FIGURE_GROUPS,
]);

/**
 * The group an atlas page belongs to: its key without the page number (§A R1), but a class's
 * whole-figure page, which is its own group ({@link WHOLE_FIGURE_ART}).
 */
export const atlasGroup = (atlas: string): string => WHOLE_FIGURE_ART[atlas] ?? atlas.replace(/-\d+$/, "");

/** A field's groups; a field the table does not know takes gentle_meadows', as its look does (§A R5). */
export function fieldArt(field: string | undefined): SceneGroups {
  const fields: Record<string, SceneGroups> = SCENE_ART.FieldScene;
  return field !== undefined && Object.hasOwn(fields, field)
    ? fields[field]
    : SCENE_ART.FieldScene.gentle_meadows;
}

/** The manifest's atlas pages a scene holding `groups` has: every resident page, and its own. */
export function sceneAtlases(
  manifest: Pick<ArtManifest, "atlases">,
  groups: SceneGroups,
): string[] {
  return Object.keys(manifest.atlases).filter((atlas) => {
    const group = atlasGroup(atlas);
    return !SCENE_SCOPED_GROUPS.has(group) || groups.includes(group);
  });
}
