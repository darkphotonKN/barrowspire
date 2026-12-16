// The catalogue: every sheet the bake produces, by manifest name (FS-2325V §B.4).
//
// A sheet is one kind of thing. Its animations are its states (door locked/unlocked/open),
// facings (chair n/e/s/w), variants (grass: frames a..d, picked by the scene with a hash), or,
// later, real animations (walk). Every frame of a sheet shares one size and one anchor.
//
// `group` decides which atlas a sheet is packed into, so a scene can load only what it draws.
// World directions: n = -y, s = +y, e = +x, w = -x (server axes; screen: s/e fall toward the
// viewer).

import {
  oak,
  pine,
  bush,
  rock,
  grassTuft,
  pebbles,
  deadTree,
  deadSnag,
  fern,
  stump,
  fallenLog,
  toadstools,
  LEAF,
} from "./models/nature.js";
import {
  wallPiece,
  post,
  roofSlope,
  roofRidge,
  WALL_BACK,
  WALL_FRONT,
  SCONCE_FLAME,
  CRESSET_FLAME,
  WINDOW_GLASS,
} from "./models/architecture.js";
import { brazier, lampPost, table, chair, barrel, BRAZIER_FLAME, LAMP_GLASS } from "./models/props.js";
import { door, escapeDoor, lever, chest, sack, tome, altar, HALLOWED_CANDLES, TRANSFER_LIGHT } from "./models/interactables.js";
import {
  GAS_PUFF,
  GLYPHS,
  bridgeCell,
  bridgeLever,
  cage,
  cageKey,
  dartWall,
  fireJet,
  fountain,
  gasVent,
  gate,
  loreShrine,
  mural,
  pitCell,
  pressurePlate,
  sealLever,
  secretCracks,
  spikePlate,
  stairKey,
  stoneBlock,
  tripwire,
} from "./models/sealed.js";
import { ICONS } from "./models/items.js";
// a field hut's kit (FS-6J5F3 §C R23)
import { cot, hangingHerbs, pot } from "./models/hut.js";
import {
  AWNINGS,
  SACKS,
  marketStall,
  cart,
  hayCart,
  well,
  crate,
  crateStack,
  fenceSegment,
  fencePost,
  waterTrough,
  woodpile,
  sacks,
  signpost,
  noticeBoard,
  washingPost,
  washingLine,
  flowerBox,
  chimney,
} from "./models/town.js";
import { FX_TEXTURES } from "./models/fx.js";
// FS-W7RM2 §F R27, §G R34–R35 (I-W7RM2-7, I-W7RM2-10): the Wayfarers' Road's props, bandits and pilgrim
import { ROAD_SHEETS } from "./models/road.js";
import { BANDITS } from "./characters/bandits.js";
import { ROAD_FOLK } from "./characters/folk.js";
// FS-X2F2H §Change: A sprawling Meadows R90 (I-X2F2H-14): the field's hostile wolf and its elite
import { WOLF_ANIMATIONS, wolf, eliteWolf } from "./characters/hound.js";
import { CURSORS, CURSOR_SIZE } from "./models/cursors.js";
import { groundTile, transitionTile } from "./ground.js";
import {
  partitionWall,
  partitionPost,
  perimeterWall,
  perimeterPost,
  rubble,
  bonePile,
  brokenCrate,
  roots,
  chains,
  spiralStairs,
  PERIMETER_BACK,
  PERIMETER_FRONT,
  SLIT_LIGHT,
  STAIRS_LIGHT,
} from "./models/tower.js";
import { stairsDown, STAIRS_DOWN_LIGHT } from "./models/stairwell.js";
import { escapeDoorArch, UNLOCK_FRAMES } from "./models/escapeDoor.js";
import { spireFacade, DOOR_LIGHT } from "./models/spire.js";
import { counter, innTable, stool, innHearth, shelf, forge, anvil, HEARTH_FLAME, FORGE_COALS } from "./models/interior.js";
import { timberExterior, masonryExterior, towerCap, timberGable, doorHead } from "./models/building.js";
import {
  PAINTINGS,
  CANDELABRA_FLAMES,
  HALL_HEARTH_FLAME,
  LANTERN_GLASS,
  candelabra,
  hallChair,
  hallChest,
  hallHearth,
  keg,
  lantern,
  longTable,
  painting,
  pottedPlant,
  rug,
} from "./models/hall.js";
import {
  HEADSTONES,
  MURALS,
  WALL_STATES,
  chapelAltar,
  chapelCrucifix,
  chapelMural,
  dais,
  graveFlowers,
  graveMound,
  graveyardWall,
  headstone,
  lectern,
  pew,
  stoneCross,
  waysideCross,
} from "./models/chapel.js";
import {
  chapelDoorHead,
  chapelExterior,
  chapelGable,
  chapelPost,
  chapelRoofRidge,
  chapelRoofSlope,
  chapelWall,
} from "./models/chapelBuilding.js";
import { chapelTower } from "./models/chapelTower.js";
import { WISP, WISP_LIGHT_OFFSET, drownedSaint, drownedTree, fallenBell, reeds, wisp } from "./models/fen.js";
// FS-RSRDG §F R39, R40 (I-RSRDG-12, I-RSRDG-13): the Ashmar Sands' desert kit and the tombs' kit
// and FS-J08ZC §E R27 (I-J08ZC-1): the wild edge's sandstone, the mesa and the cliff
import { bleachedBones, dune, duneRipple, halfBuriedStatue, mastaba, obelisk, outcrop, palm, reeds as desertReeds, scrub, stele, wildCliff, wildMesa } from "./models/desert.js";
// FS-J08ZC §E R27 (I-J08ZC-2): the wild edge's crag, mountain and hill
import { wildCrag, wildHill, wildMountain } from "./models/wilds.js";
// FS-R1SG7 §J R41 (I-R1SG7-1): Ain Veshan's props
import { FLOW, dovecote as veshanDovecote, dryShaft, fountain as veshanFountain, shrine as veshanShrine } from "./models/veshan.js";
import { ADOBE_SKIN } from "./models/adobe.js";
// FS-R1SG7 §J R43 (I-R1SG7-3): Ain Veshan's folk in desert dress
import { DESERT_FOLK } from "./characters/folk.js";
import { SARCOPHAGUS_OPENING, burialUrn, canopicJars, glyphSlab, goldHeap, sarcophagus, tombPost, tombRubble, tombWall } from "./models/tomb.js";
import { CAST } from "./characters/cast.js";
import { FOLK, MERCHANT } from "./characters/folk.js";
import { ENCOUNTER } from "./characters/encounter.js";
// ── FS-94CK3 (I-94CK3-16..19): the Greywold Barrens and Castle Varnhold ──
import { ashGrass, bannerPole, bonesLetter, chapelBell, helmCairn, oathStone, ruinPier, ruinWall, toppledStatue, watchtower, wildflowers } from "./models/barrens.js";
import { GATEWARDEN } from "./characters/gatewarden.js";
import { GATE_LIGHT, cornerTower, curtainSegment, gatehouse, innerRoof, keepMass } from "./models/castle.js";
import {
  GRAND_SCONCE,
  armourStand,
  bookcase,
  castleAltar,
  castleBed,
  castleBench,
  castleLectern,
  castleLongTable,
  cradle,
  grandStairsDown,
  grandStairsUp,
  highTable,
  keepWindow,
  mapTable,
  portrait,
  readingTable,
  throne,
  wallBanner,
  wallPlaque,
  weaponRack,
} from "./models/castleDressing.js";
// ── end FS-94CK3 imports ──

export const LICENCE = "Barrowspire original work (procedural, no third-party assets)";
const src = (file, fn) => `procedural: tools/bake/page/${file}#${fn}`;

export const ICON_SIZE = 64;

const still = (...frames) => ({ fps: 0, loop: false, frames });
/** Rotates a model-space point a quarter turn about +y, as a y-axis piece is. */
const onAxis = (p, axis) => (axis === "y" ? [p[2], p[1], -p[0]] : p);

function groundSheets() {
  const sheets = [];
  for (const material of ["grass", "dirt", "cobble", "flagstone"])
    sheets.push({
      name: `ground_${material}`,
      group: "ground",
      kind: "tile",
      animations: { variants: still(...[0, 1, 2, 3].map((v) => () => groundTile(material, v))) },
      source: src("ground.js", material),
    });
  for (const [a, b] of [
    ["grass", "dirt"],
    ["grass", "cobble"],
  ]) {
    const animations = {};
    for (const edge of ["n", "e", "s", "w", "ne", "se", "sw", "nw"])
      animations[edge] = still(() => transitionTile(a, b, edge));
    sheets.push({
      name: `ground_${a}_${b}`,
      group: "ground",
      kind: "tile",
      animations,
      source: src("ground.js", `transitionTile(${a}, ${b})`),
    });
  }
  // the clear water every daylit field lays on its water keep-outs, re-tinted per field: the Road's
  // stream, the Meadows' pond, the Sands' oasis (FS-W7RM2, FS-RSRDG § Change: Owner review 2026-12-06)
  sheets.push({
    name: "ground_water",
    group: "ground",
    kind: "tile",
    animations: { variants: still(...[0, 1, 2].map((v) => () => groundTile("water", v))) },
    source: src("ground.js", "water"),
  });
  return sheets;
}

function natureSheets() {
  const prop = (name, file, fn, builders, opts = {}) => ({
    name,
    group: "nature",
    kind: "prop",
    animations: { variants: still(...builders) },
    source: src(file, fn),
    ...opts,
  });
  return [
    prop("decal_grass_tuft", "models/nature.js", "grassTuft", [11, 12, 13].map((s) => () => grassTuft(s)), { pad: 0.05 }),
    prop("decal_pebbles", "models/nature.js", "pebbles", [21, 22, 23].map((s) => () => pebbles(s)), { pad: 0.05 }),
    prop("tree_oak", "models/nature.js", "oak", [() => oak(3, LEAF.oak), () => oak(15, LEAF.oakDeep)]),
    prop("tree_oak_autumn", "models/nature.js", "oak", [() => oak(8, LEAF.autumn)]),
    prop("tree_pine", "models/nature.js", "pine", [() => pine(4), () => pine(9)]),
    prop("bush", "models/nature.js", "bush", [() => bush(2), () => bush(6)]),
    prop("rock", "models/nature.js", "rock", [() => rock(1), () => rock(5), () => rock(11)]),
  ];
}

/**
 * A wall's ground shadow is not in its sprite: the client paints wall shadows into the ground,
 * flat, one per run, so a joint is never darkened twice (FS-V8FT3 §B R4, R5). Wall pieces, posts,
 * exterior pieces and door heads of both materials bake without the catcher; their parts still
 * shade one another (R6), and their frame is their models' own (R7).
 */
const PAINTED_SHADOW = { shadow: false };

const WALL_LIGHTS = {
  back: {
    torch: { at: SCONCE_FLAME, radius: 220, color: "amber", flicker: 0.6 },
    window: { at: WINDOW_GLASS, radius: 140, color: "amberBright", flicker: 0.1 },
  },
  front: {
    torch: { at: CRESSET_FLAME, radius: 160, color: "amber", flicker: 0.6 },
    window: { at: [0, WALL_FRONT - 0.3, 0.09], radius: 90, color: "amberBright", flicker: 0.1 },
  },
};

function architectureSheets() {
  const sheets = [];
  for (const [height, H] of [
    ["back", WALL_BACK],
    ["front", WALL_FRONT],
  ])
    for (const variant of ["plain", "brace", "window", "torch"])
      for (const axis of ["x", "y"]) {
        const light = WALL_LIGHTS[height][variant];
        sheets.push({
          name: `wall_${height}_${variant}_${axis}`,
          group: "architecture",
          kind: "prop",
          animations: { variants: still(...[1, 6].map((seed) => () => wallPiece(H, variant, axis, seed + (H > 2 ? 0 : 2)))) },
          light: light && { ...light, at: onAxis(light.at, axis) },
          source: src("models/architecture.js", "wallPiece"),
          ...PAINTED_SHADOW,
        });
      }
  for (const [height, H] of [
    ["back", WALL_BACK],
    ["front", WALL_FRONT],
  ])
    sheets.push({
      name: `post_${height}`,
      group: "architecture",
      kind: "prop",
      animations: { default: still(() => post(H)) },
      source: src("models/architecture.js", "post"),
      ...PAINTED_SHADOW,
    });
  sheets.push({
    name: "roof_slope",
    group: "architecture",
    kind: "prop",
    shadow: false,
    animations: Object.fromEntries(["s", "e", "n", "w"].map((f) => [f, still(() => roofSlope(f))])),
    source: src("models/architecture.js", "roofSlope"),
  });
  sheets.push({
    name: "roof_ridge",
    group: "architecture",
    kind: "prop",
    shadow: false,
    animations: Object.fromEntries(["x", "y"].map((a) => [a, still(() => roofRidge(a))])),
    source: src("models/architecture.js", "roofRidge"),
  });
  return sheets;
}

function propSheets() {
  const sheets = [];
  const states = (fn, list, ...args) => Object.fromEntries(list.map((s) => [s, still(() => fn(s, ...args))]));
  for (const axis of ["x", "y"]) {
    sheets.push({
      name: `door_${axis}`,
      group: "props",
      kind: "prop",
      // `shut` last, so the existing states keep their frames
      animations: states(door, ["locked", "unlocked", "open", "shut"], axis),
      source: src("models/interactables.js", "door"),
    });
    sheets.push({
      name: `escape_door_${axis}`,
      group: "props",
      kind: "prop",
      animations: states(escapeDoor, ["locked", "unlocked", "open"], axis),
      source: src("models/interactables.js", "escapeDoor"),
    });
  }
  sheets.push(
    {
      name: "switch",
      group: "props",
      kind: "prop",
      animations: states(lever, ["inactive", "active"]),
      source: src("models/interactables.js", "lever"),
    },
    {
      name: "chest",
      group: "props",
      kind: "prop",
      animations: states(chest, ["closed", "open"]),
      source: src("models/interactables.js", "chest"),
    },
    {
      name: "lamp_post",
      group: "props",
      kind: "prop",
      animations: { default: still(lampPost) },
      light: { at: LAMP_GLASS, radius: 220, color: "amberBright", flicker: 0.15 },
      source: src("models/props.js", "lampPost"),
    },
    {
      name: "brazier",
      group: "props",
      kind: "prop",
      animations: { default: still(brazier) },
      light: { at: BRAZIER_FLAME, radius: 300, color: "amber", flicker: 0.7 },
      source: src("models/props.js", "brazier"),
    },
    {
      name: "table",
      group: "props",
      kind: "prop",
      animations: { default: still(table) },
      source: src("models/props.js", "table"),
    },
    {
      name: "chair",
      group: "props",
      kind: "prop",
      animations: states(chair, ["s", "e", "n", "w"]),
      source: src("models/props.js", "chair"),
    },
    {
      name: "barrel",
      group: "props",
      kind: "prop",
      animations: { default: still(barrel) },
      source: src("models/props.js", "barrel"),
    },
  );
  return sheets;
}

/**
 * The Tome of Filth and the Altar of Consecration (FS-3103M §H R23): two small props of the run,
 * resident (charter default, not on demand: they are tiny), on an atlas of their own so no
 * committed atlas reflows. The tome is one still frame; the altar's two states are framed together,
 * as the chest's are, so the swap from `dormant` to `burned` never moves the sprite.
 */
function summoningSheets() {
  return [
    {
      name: "tome",
      group: "summoning",
      kind: "prop",
      animations: { default: still(tome) },
      source: src("models/interactables.js", "tome"),
    },
    {
      name: "altar",
      group: "summoning",
      kind: "prop",
      animations: { dormant: still(() => altar("dormant")), burned: still(() => altar("burned")) },
      source: src("models/interactables.js", "altar"),
    },
  ];
}

/**
 * The sack (FS-1D6BX R17): the chest's humbler cousin, one frame per state like the chest. It packs
 * on its own `containers` atlas rather than `props`, so every existing props frame keeps its place
 * and every committed atlas its bytes (the props shelf packs tallest first, and the sack would
 * land ahead of the switch). The client loads every atlas the manifest names.
 */
function containerSheets() {
  const states = (fn, list) => Object.fromEntries(list.map((s) => [s, still(() => fn(s))]));
  return [
    {
      name: "sack",
      group: "containers",
      kind: "prop",
      animations: states(sack, ["closed", "open"]),
      source: src("models/interactables.js", "sack"),
    },
  ];
}

/**
 * The hub's town props and dressing (FS-KYPQ9 §A.1), authored in code (ADR-0021) and packed on
 * their own atlas so the existing ones keep their layout. Variant frames are picked by index
 * (src/render/world/hubKeepOut.ts): awnings in AWNINGS order, sacks in SACKS order.
 */
function townSheets() {
  const sheet = (name, fn, animations, opts = {}) => ({
    name,
    group: "town",
    kind: "prop",
    animations,
    source: `authored: tools/bake/page/models/town.js#${fn}`,
    ...opts,
  });
  const one = (build) => ({ default: still(build) });
  return [
    sheet("market_stall", "marketStall", { variants: still(...AWNINGS.map((_, i) => () => marketStall(i))) }),
    sheet("cart", "cart", one(cart)),
    sheet("hay_cart", "hayCart", one(hayCart)),
    sheet("well", "well", one(well)),
    sheet("crate", "crate", one(crate)),
    sheet("crate_stack", "crateStack", one(crateStack)),
    sheet("fence_x", "fenceSegment", one(() => fenceSegment("x"))),
    sheet("fence_y", "fenceSegment", one(() => fenceSegment("y"))),
    sheet("fence_post", "fencePost", one(fencePost)),
    sheet("water_trough", "waterTrough", one(waterTrough)),
    sheet("woodpile", "woodpile", one(woodpile)),
    sheet("sacks", "sacks", { variants: still(...SACKS.map((v) => () => sacks(v))) }),
    sheet("signpost", "signpost", one(signpost)),
    // the hub's notice board, drawn at its NPC's place (FS-S7HGK R17)
    sheet("notice_board", "noticeBoard", one(noticeBoard)),
    sheet("washing_post", "washingPost", one(washingPost)),
    sheet("washing_line", "washingLine", one(washingLine)),
    sheet("flower_box", "flowerBox", { x: still(() => flowerBox("x")), y: still(() => flowerBox("y")) }),
    // stands on a roof, which carries its own shading: no ground shadow, like the roof pieces
    sheet("chimney", "chimney", one(chimney), { shadow: false }),
  ];
}

function iconSheets() {
  return Object.entries(ICONS).map(([name, build]) => ({
    name: `icon_${name}`,
    group: "icons",
    kind: "icon",
    animations: { default: still(build) },
    source: src("models/items.js", name),
  }));
}

/**
 * Characters and creatures (FS-2325V §E), authored in code on the shared rig (ADR-0021): each is
 * one 8-direction sheet with idle, walk, attack and death (characters/clips.js ANIMATIONS). A
 * layered player figure's rows (FS-4X983 §B, cast.js `layeredRows`) carry the pass the bake renders
 * and the links the manifest records.
 */
function characterSheets() {
  return CAST.map((c) => ({
    name: c.sheet,
    group: c.group,
    kind: "character",
    build: c.build,
    ...(c.animations ? { animations: c.animations } : {}),
    ...(c.scale ? { scale: c.scale } : {}),
    ...(c.trim ? { trim: true } : {}),
    // a layered figure's tier: 1 its bodies, 2 its heads, each from pages of their own (lib/pack.mjs)
    ...(c.appendPage ? { appendPage: c.appendPage } : {}),
    ...(c.layers ? { layers: c.layers } : {}),
    source: `authored: tools/bake/page/characters/${c.module ?? "cast"}.js#${c.fn}`,
  }));
}

/**
 * The hub's folk (FS-2325V §G), on the same rig: residents and function NPCs, idle and walk only
 * (characters/folk.js), each resident build carrying its palettes as variants.
 */
function folkSheets() {
  return FOLK.map((c) => ({
    name: c.sheet,
    group: c.group,
    kind: "character",
    build: c.build,
    animations: c.animations,
    // packed after its group's committed page, from a page of its own (Old Mosswick, FS-6J5F3 R35)
    ...(c.appendPage ? { appendPage: c.appendPage } : {}),
    source: `authored: tools/bake/page/characters/folk.js#${c.fn}`,
  }));
}

/**
 * The wandering merchant (FS-9JV5K §G R26): a townsfolk build on the same rig, idle only in eight
 * facings, packed on a group of his own that the run fetches on demand the first time a state
 * carries him (ADR-0071 Decision 6; src/render/art/sceneArt.ts `NPC_ART`).
 */
function merchantSheets() {
  return MERCHANT.map((c) => ({
    name: c.sheet,
    group: c.group,
    kind: "character",
    build: c.build,
    animations: c.animations,
    source: `authored: tools/bake/page/characters/folk.js#${c.fn}`,
  }));
}

/**
 * The dungeon encounters' cast (FS-4EC7Z §H R36): the pilgrim, the captive and the cutthroat, each
 * with its variants as `<anim>_<letter>` clips, and the contract mark's two looks, on the shared rig
 * in eight facings, each frame trimmed to its pixels, packed on group `encounter`, which the run
 * fetches on demand the first time a state carries one of them (ADR-0071 Decision 6;
 * src/render/art/sceneArt.ts `ENCOUNTER_ART`).
 */
function encounterSheets() {
  return ENCOUNTER.map((c) => ({
    name: c.sheet,
    group: c.group,
    kind: "character",
    build: c.build,
    animations: c.animations,
    ...(c.trim ? { trim: true } : {}),
    source: `authored: tools/bake/page/characters/encounter.js#${c.fn}`,
  }));
}

/**
 * Effect textures and cursors (FS-KYPQ9 §B.10, §H.2), drawn per pixel in code (ADR-0021) and
 * packed together on the fx atlas. A cursor's anchor is its hotspot.
 */
function fxSheets() {
  const fx = FX_TEXTURES.map((t) => ({
    name: t.name,
    group: "fx",
    kind: "texture",
    width: t.width,
    height: t.height,
    anchor: t.anchor,
    animations: { [t.frames.length > 1 ? "variants" : "default"]: still(...t.frames) },
    source: `authored: tools/bake/page/models/fx.js#${t.fn}`,
  }));
  const cursors = CURSORS.map((c) => ({
    name: c.name,
    group: "fx",
    kind: "texture",
    width: CURSOR_SIZE,
    height: CURSOR_SIZE,
    anchor: { x: c.hotspot[0] / CURSOR_SIZE, y: c.hotspot[1] / CURSOR_SIZE },
    animations: { default: still(c.build) },
    source: `authored: tools/bake/page/models/cursors.js#${c.fn}`,
  }));
  return [...fx, ...cursors];
}

/**
 * The tower interior (FS-8RBQY §D, §E), authored in code (ADR-0021) and packed on its own atlas
 * so every existing atlas keeps its bytes. Partition pieces mirror the timber wall and post sheets
 * (same heights, span and frame) so the client cuts walls exactly as today; the perimeter is the
 * tower's thicker, taller outer wall; dressing is low and unlit; the stairs carry their own pool.
 */
const TOWER_LIGHTS = {
  sconce: { at: SCONCE_FLAME, radius: 220, color: "amber", flicker: 0.6 },
  // faint and cold: the grey daylight of the world outside, through a hand's breadth of slit
  slit: { at: SLIT_LIGHT, radius: 120, color: "necrotic", flicker: 0.05 },
};

function towerSheets() {
  const sheets = [];
  const tower = (name, file, fn, animations, opts = {}) =>
    sheets.push({ name, group: "tower", kind: "prop", animations, source: `authored: tools/bake/page/${file}#${fn}`, ...opts });
  for (const material of ["flags", "planks", "dressed"])
    tower(`ground_${material}`, "ground.js", material, { variants: still(...[0, 1, 2, 3].map((v) => () => groundTile(material, v))) }, { kind: "tile" });
  const edges = {};
  for (const edge of ["n", "e", "s", "w", "ne", "se", "sw", "nw"]) edges[edge] = still(() => transitionTile("flags", "dirt", edge));
  tower("ground_flags_dirt", "ground.js", "transitionTile(flags, dirt)", edges, { kind: "tile" });

  const pieces = { back: ["plain", "pillar", "sconce", "banner", "cobweb"], front: ["plain", "pillar"] };
  for (const [height, H] of [
    ["back", WALL_BACK],
    ["front", WALL_FRONT],
  ]) {
    for (const variant of pieces[height])
      for (const axis of ["x", "y"]) {
        const light = height === "back" ? TOWER_LIGHTS[variant] : undefined;
        tower(
          `tower_wall_${height}_${variant}_${axis}`,
          "models/tower.js",
          "partitionWall",
          { variants: still(...[1, 6].map((seed) => () => partitionWall(H, variant, axis, seed + (H > 2 ? 0 : 2)))) },
          light ? { light: { ...light, at: onAxis(light.at, axis) }, ...PAINTED_SHADOW } : PAINTED_SHADOW,
        );
      }
    tower(`tower_post_${height}`, "models/tower.js", "partitionPost", { default: still(() => partitionPost(H)) }, PAINTED_SHADOW);
  }

  for (const variant of ["plain", "slit"])
    for (const axis of ["x", "y"]) {
      const light = TOWER_LIGHTS[variant];
      tower(
        `tower_perimeter_back_${variant}_${axis}`,
        "models/tower.js",
        "perimeterWall",
        { variants: still(...[3, 8].map((seed) => () => perimeterWall(PERIMETER_BACK, variant, axis, seed))) },
        light ? { light: { ...light, at: onAxis(light.at, axis) } } : {},
      );
    }
  for (const axis of ["x", "y"])
    tower(`tower_perimeter_front_plain_${axis}`, "models/tower.js", "perimeterWall", {
      variants: still(...[4, 9].map((seed) => () => perimeterWall(PERIMETER_FRONT, "plain", axis, seed))),
    });
  tower("tower_perimeter_post_back", "models/tower.js", "perimeterPost", { default: still(() => perimeterPost(PERIMETER_BACK)) });
  tower("tower_perimeter_post_front", "models/tower.js", "perimeterPost", { default: still(() => perimeterPost(PERIMETER_FRONT)) });

  // dressing: two variants each, picked by the client's hash; never lit (brazier is reused)
  const dressing = [
    ["rubble", "rubble", rubble, [301, 302]],
    ["bone_pile", "bonePile", bonePile, [311, 312]],
    ["broken_crate", "brokenCrate", brokenCrate, [321, 322]],
    ["roots", "roots", roots, [331, 332]],
    ["chains", "chains", chains, [341, 342]],
  ];
  for (const [name, fn, build, seeds] of dressing)
    tower(name, "models/tower.js", fn, { variants: still(...seeds.map((s) => () => build(s))) }, { pad: 0.06 });

  tower("stairs_spiral", "models/tower.js", "spiralStairs", { default: still(spiralStairs) }, {
    light: { at: STAIRS_LIGHT, radius: 210, color: "amber", flicker: 0.35 },
  });
  // the stairs down (FS-2A6D8 §H R43), the spiral's opposite: a stairwell sinking into the floor,
  // in a smaller pool; on a page of its own after the others, so the committed tower-0 keeps its bytes
  tower("stairs_down", "models/stairwell.js", "stairsDown", { default: still(stairsDown) }, {
    light: { at: STAIRS_DOWN_LIGHT, radius: 160, color: "amber", flicker: 0.35 },
    appendPage: true,
  });
  return sheets;
}

/**
 * The Spire's entrance at the hub's north edge (FS-0XMCP §R15–§R17), authored in code (ADR-0021)
 * in the tower interior's stone and packed on its own atlas so every existing atlas keeps its
 * bytes. It stands beyond the map, where the hub has no ground, so it casts no catcher shadow; its
 * own flagstones ground it. The door's light is the only amber on it.
 */
function spireSheets() {
  return [
    {
      name: "spire_facade",
      group: "spire",
      kind: "prop",
      shadow: false,
      animations: { default: still(spireFacade) },
      light: { at: DOOR_LIGHT, radius: 200, color: "amber", flicker: 0.5 },
      source: "authored: tools/bake/page/models/spire.js#spireFacade",
    },
  ];
}

/**
 * The Forlorn Forest's trees and floor dressing (FS-3QHQZ §C R24, R28), authored in code
 * (ADR-0020, ADR-0021) and packed on their own atlas so every existing atlas keeps its bytes. A
 * stand mixes the live gloom trees and the dead ones about two to one; the dressing is low,
 * unlit, never amber. Variants are picked by the client's seeded hash. Bone piles reuse the run's
 * `bone_pile` sheet.
 */
function forestSheets() {
  const prop = (name, fn, builders, opts = {}) => ({
    name,
    group: "forest",
    kind: "prop",
    animations: { variants: still(...builders) },
    source: src("models/nature.js", fn),
    ...opts,
  });
  return [
    prop("tree_oak_gloom", "oak", [() => oak(23, LEAF.oakGloom), () => oak(31, LEAF.oakGloomDeep)]),
    prop("tree_pine_gloom", "pine", [() => pine(14, LEAF.pineGloom), () => pine(27, LEAF.pineGloom)]),
    prop("tree_dead", "deadTree", [401, 402].map((s) => () => deadTree(s))),
    prop("tree_dead_snag", "deadSnag", [411, 412].map((s) => () => deadSnag(s))),
    prop("fern", "fern", [421, 422, 423].map((s) => () => fern(s)), { pad: 0.06 }),
    prop("stump", "stump", [431, 432].map((s) => () => stump(s)), { pad: 0.06 }),
    prop("fallen_log", "fallenLog", [441, 442].map((s) => () => fallenLog(s)), { pad: 0.06 }),
    prop("toadstools", "toadstools", [450, 451, 452].map((s) => () => toadstools(s)), { pad: 0.05 }),
  ];
}

/**
 * The Forlorn Fen's kit (FS-T1V3G §C R20, R22, R23, R25, R28), authored in code (ADR-0020,
 * ADR-0021, models/fen.js and ground.js) and packed on their own atlas, `fen`, so every existing
 * atlas keeps its bytes. The bog water is a ground tile (its mean colour measured, as every
 * ground sheet's); the drowned tree, reeds and wisp carry variants the client picks by its seeded
 * hash. The wisp is the one light: a pale cold mote, necrotic, drawn per pixel as the fx are, its
 * light at its heart. Nothing else here glows, and nothing is amber.
 */
function fenSheets() {
  const prop = (name, fn, animations, opts = {}) => ({
    name,
    group: "fen",
    kind: "prop",
    animations,
    source: `authored: tools/bake/page/models/fen.js#${fn}`,
    ...opts,
  });
  return [
    {
      name: "ground_bog_water",
      group: "fen",
      kind: "tile",
      animations: { variants: still(...[0, 1, 2].map((v) => () => groundTile("bog_water", v))) },
      source: src("ground.js", "bog_water"),
    },
    prop("tree_drowned", "drownedTree", { variants: still(...[461, 462].map((s) => () => drownedTree(s))) }),
    prop("reeds", "reeds", { variants: still(...[471, 472, 473].map((s) => () => reeds(s))) }, { pad: 0.05 }),
    prop("wisp", "wisp", { variants: still(...[0, 1, 2].map((v) => () => wisp(v))) }, {
      kind: "texture",
      width: WISP.width,
      height: WISP.height,
      anchor: WISP.anchor,
      light: { offset: WISP_LIGHT_OFFSET, radius: 150, color: "necrotic", flicker: 0.25 },
    }),
    prop("fallen_bell", "fallenBell", { default: still(fallenBell) }, { pad: 0.06 }),
    prop("drowned_saint", "drownedSaint", { default: still(drownedSaint) }, { pad: 0.06 }),
  ];
}

/**
 * The town buildings' furniture and fittings (FS-B0H2D §G R30), authored in code (ADR-0020,
 * ADR-0021) and packed on their own atlas so every existing atlas keeps its bytes. The crates and
 * barrels reuse `crate` and `barrel`; the Inn's tables are their own `inn_table`, sized to the
 * server's table rects, which the reused `table` would stand far past. The counter turns to
 * run along either world axis; stools and shelves carry variants, picked by index. The hearth
 * and the forge are the only lights, and the scene lights them only under a lifted roof (R22).
 */
function interiorSheets() {
  const sheet = (name, fn, animations, opts = {}) => ({
    name,
    group: "interior",
    kind: "prop",
    animations,
    source: `authored: tools/bake/page/models/interior.js#${fn}`,
    ...opts,
  });
  const one = (build) => ({ default: still(build) });
  return [
    sheet("counter", "counter", { x: still(() => counter("x")), y: still(() => counter("y")) }),
    sheet("inn_table", "innTable", { narrow: still(() => innTable("narrow")), wide: still(() => innTable("wide")) }),
    sheet("stool", "stool", { variants: still(...[0, 1].map((v) => () => stool(v))) }),
    sheet("inn_hearth", "innHearth", one(innHearth), {
      light: { at: HEARTH_FLAME, radius: 280, color: "amber", flicker: 0.6 },
    }),
    sheet("shelf", "shelf", { variants: still(...[0, 1].map((v) => () => shelf(v))) }),
    sheet("forge", "forge", one(forge), {
      light: { at: FORGE_COALS, radius: 260, color: "ember", flicker: 0.45 },
    }),
    sheet("anvil", "anvil", one(anvil)),
  ];
}

/**
 * The enlarged Inn's great hall and taproom (thin line "Town building interiors", FS-B0H2D §G's
 * rule carried over), authored in code (ADR-0020, ADR-0021) and packed on their own atlas,
 * `hall`, so every existing atlas keeps its bytes (the `interior` group is held closed by
 * manifest.test.ts). Reused, not re-baked: table, stool, counter, barrel, crate. `chair` and `chest`
 * already name sheets (the props chair, the run's container chest), so the hall's are
 * `hall_chair` and `hall_chest`, as its hearth is `hall_hearth` beside `inn_hearth`. Faced props
 * name their animations by facing.js facing (s/e/n/w); a wall-backed prop has `s` (on a north
 * wall) and `e` (on a west wall). Variants are frames, picked by index (models/hall.js lists
 * them). The floor is a ground tile like every floor (the scene's GroundLook `floor`).
 */
function hallSheets() {
  const sheet = (name, fn, animations, opts = {}) => ({
    name,
    group: "hall",
    kind: "prop",
    animations,
    source: `authored: tools/bake/page/models/hall.js#${fn}`,
    ...opts,
  });
  const facings = (list, build) => Object.fromEntries(list.map((f) => [f, still(() => build(f))]));
  const faced = (list, build, variants) => Object.fromEntries(list.map((f) => [f, still(...variants.map((v) => () => build(f, v)))]));
  return [
    {
      name: "ground_plank_floor",
      group: "hall",
      kind: "tile",
      animations: { variants: still(...[0, 1, 2, 3].map((v) => () => groundTile("plank_floor", v))) },
      source: "authored: tools/bake/page/ground.js#plank_floor",
    },
    sheet("long_table", "longTable", { x: still(() => longTable("x")), y: still(() => longTable("y")) }),
    sheet("hall_chair", "hallChair", facings(["s", "e", "n", "w"], hallChair)),
    sheet("hall_hearth", "hallHearth", { default: still(hallHearth) }, {
      light: { at: HALL_HEARTH_FLAME, radius: 340, color: "amber", flicker: 0.6 },
    }),
    sheet("candelabra", "candelabra", { default: still(candelabra) }, {
      light: { at: CANDELABRA_FLAMES, radius: 200, color: "amber", flicker: 0.35 },
    }),
    // wall-hung, so no ground shadow: it would fall on the floor a body's length from the wall
    sheet("lantern", "lantern", facings(["wall_s", "wall_e", "post"], lantern), {
      shadow: false,
      light: { at: LANTERN_GLASS, radius: 180, color: "amberBright", flicker: 0.2 },
    }),
    sheet("painting", "painting", faced(["s", "e"], painting, PAINTINGS), { shadow: false }),
    sheet("potted_plant", "pottedPlant", { variants: still(...[0, 1].map((v) => () => pottedPlant(v))) }),
    sheet("hall_chest", "hallChest", faced(["s", "e"], hallChest, [0, 1])),
    sheet("keg", "keg", faced(["s", "e"], keg, [0, 1])),
    // laid flat on the boards: no ground shadow, and a hair of pad
    sheet("rug", "rug", faced(["x", "y"], rug, [0, 1]), { shadow: false, pad: 0.04 }),
  ];
}

// --- a field hut's kit (FS-6J5F3 §C R23) ------------------------------------------------------

/**
 * A field hut's kit (FS-6J5F3 §C R23; client hutKit.ts `KIT`): the cot, the pot and the hanging
 * herbs, authored in code (ADR-0020, ADR-0021) and packed on their own atlas, `hut`, so every
 * existing atlas keeps its bytes (the kit's stool is the interior group's). Resident: no scene
 * table names the group, so every field with a hut draws it without a load. The cot is cut per
 * axis like the rug (`x`, `y`: the world axis its length runs along), with two variants.
 */
function hutSheets() {
  const sheet = (name, fn, animations, opts = {}) => ({
    name,
    group: "hut",
    kind: "prop",
    animations,
    source: `authored: tools/bake/page/models/hut.js#${fn}`,
    ...opts,
  });
  return [
    sheet("cot", "cot", Object.fromEntries(["x", "y"].map((axis) => [axis, still(...[0, 1].map((v) => () => cot(axis, v)))]))),
    sheet("pot", "pot", { default: still(pot) }),
    sheet("hanging_herbs", "hangingHerbs", { default: still(hangingHerbs) }),
  ];
}

// --- end of the hut kit

/**
 * Building exteriors (FS-9PN7X §F, ADR-0036), authored in code (ADR-0020, ADR-0021) and packed on
 * their own atlas, `building` (never "exterior", which names the run theme), so every existing
 * atlas keeps its bytes. One exterior per building type, named by its WallSheets prefix: timber
 * (`""`) and masonry (`tower_`). Exterior pieces stand on the back pieces' footprint and frame;
 * the cap closes a masonry room at the back walls' top; a door head carries the wall on over a door
 * gap's lintel to the wall top. A doorway seen from outside shows the run door's own sheet
 * (`door_{x,y}`) under its head, never a dark opening (FS-9PN7X §F.4, amended 2026-11-03).
 * Nothing here is lit: from outside, a building's lights are off.
 */
function buildingSheets() {
  const sheet = (name, fn, animations, opts = {}) => ({
    name,
    group: "building",
    kind: "prop",
    animations,
    source: `authored: tools/bake/page/models/building.js#${fn}`,
    ...opts,
  });
  const sheets = [];
  for (const axis of ["x", "y"]) {
    for (const variant of ["plain", "brace", "window"])
      sheets.push(
        sheet(
          `wall_exterior_${variant}_${axis}`,
          "timberExterior",
          { variants: still(...[2, 7].map((seed) => () => timberExterior(variant, axis, seed))) },
          PAINTED_SHADOW,
        ),
      );
    for (const variant of ["plain", "pillar"])
      sheets.push(
        sheet(
          `tower_wall_exterior_${variant}_${axis}`,
          "masonryExterior",
          { variants: still(...[2, 7].map((seed) => () => masonryExterior(variant, axis, seed))) },
          PAINTED_SHADOW,
        ),
      );
    // the wall carried over a door gap: its shadow is the wall's, painted across the gap (R5)
    sheets.push(sheet(`door_head_${axis}`, "doorHead", { default: still(() => doorHead("timber", axis)) }, PAINTED_SHADOW));
    sheets.push(sheet(`tower_door_head_${axis}`, "doorHead", { default: still(() => doorHead("masonry", axis)) }, PAINTED_SHADOW));
  }
  // laid on the walls' copings, which carry their own shading: no ground shadow, like the roof
  sheets.push(sheet("tower_cap", "towerCap", { variants: still(...[0, 1, 2, 3].map((v) => () => towerCap(v))) }, { shadow: false }));
  // the timber gables closing a roof's ends, named for the ridge as roof_ridge's animations, one
  // animation per roof half by its downhill side as roof_slope's; laid against the roof, which
  // carries their shading, so no ground shadow
  for (const [axis, halves] of [
    ["x", ["s", "n"]],
    ["y", ["e", "w"]],
  ])
    sheets.push(
      sheet(`roof_gable_${axis}`, "timberGable", Object.fromEntries(halves.map((h) => [h, still(() => timberGable(axis, h))])), { shadow: false }),
    );
  return sheets;
}

/**
 * The chapel and its graveyard (FS-R4MYX §H R36, §I R41–R42), authored in code (ADR-0020, ADR-0021)
 * and packed on their own atlas, `chapel`, so every existing atlas keeps its bytes (the `interior`
 * group is held closed by manifest.test.ts, and the town's would reflow). The group is resident: no
 * scene in SCENE_ART names it, so the hub draws it without a scene change. The chapel's altar is
 * `chapel_altar`, since `altar` names the run's Altar of Consecration (FS-3103M). Reused, not
 * re-baked: `candelabra` (the chapel's only light), `tree_dead`, `tree_dead_snag` and the door.
 * Nothing here is lit. Variant frames are picked by index: a headstone's by its state's list in
 * HEADSTONES, a wall tile's by WALL_STATES, a mural's by MURALS (models/chapel.js).
 */
function chapelSheets() {
  const sheet = (name, fn, animations, opts = {}) => ({
    name,
    group: "chapel",
    kind: "prop",
    animations,
    source: `authored: tools/bake/page/models/chapel.js#${fn}`,
    ...opts,
  });
  const one = (build) => ({ default: still(build) });
  return [
    sheet("pew", "pew", one(pew)),
    sheet("chapel_altar", "chapelAltar", one(chapelAltar)),
    sheet("lectern", "lectern", one(lectern)),
    // laid flat on the floor under the altar: no ground shadow, and a hair of pad, like the rug
    sheet("dais", "dais", one(dais), { shadow: false, pad: 0.04 }),
    sheet(
      "headstone",
      "headstone",
      Object.fromEntries(Object.entries(HEADSTONES).map(([state, list]) => [state, still(...list.map((_, i) => () => headstone(state, i)))])),
      { pad: 0.06 },
    ),
    sheet("grave_flowers", "graveFlowers", { fresh: still(() => graveFlowers("fresh")), withered: still(() => graveFlowers("withered")) }, { pad: 0.05 }),
    sheet("grave_mound", "graveMound", one(graveMound), { pad: 0.06 }),
    sheet("stone_cross", "stoneCross", one(stoneCross)),
    sheet(
      "graveyard_wall",
      "graveyardWall",
      Object.fromEntries(["x", "y"].map((axis) => [axis, still(...WALL_STATES.map((state) => () => graveyardWall(axis, state)))])),
      { pad: 0.06 },
    ),
    sheet("wayside_cross", "waysideCross", one(waysideCross)),
    // hung on the west wall behind the Confessor, faced e as a painting on a west wall (W9, W10):
    // wall-hung, so no ground shadow; the murals' frames by MURALS
    sheet("chapel_crucifix", "chapelCrucifix", { e: still(chapelCrucifix) }, { shadow: false }),
    sheet("chapel_mural", "chapelMural", { e: still(...MURALS.map((_, i) => () => chapelMural(i))) }, { shadow: false }),
  ];
}

/**
 * The chapel's own building (FS-R4MYX §I R42, models/chapelBuilding.js), on the `chapel` atlas after
 * its props (chapelSheets): whitewashed limestone walls, posts and door heads cut and framed as the
 * tower's masonry pieces they stand in for (the same kinds' frame sizes, anchors and variant
 * counts: seeds as the tower's), and a slate roof set cut as the town's `roof_` pieces, with the same animations, so planRoof and planGables lay it unchanged. A gable
 * animation has two frames: the plain piece first (the town gable's one frame), then the apex
 * piece planGables lays against the ridge (its first, k = 0), which carries its half of the rose
 * window and of the cross finial. No stone cap and no lit kind (R23).
 */
function chapelBuildingSheets() {
  const building = (name, fn, animations, opts = {}) => ({
    name,
    group: "chapel",
    kind: "prop",
    animations,
    source: `authored: tools/bake/page/models/chapelBuilding.js#${fn}`,
    ...opts,
  });
  const walls = [];
  // the back wall alone carries the lancet seen from inside (W8): the cut-away front shows none (W7)
  for (const [height, H, kinds] of [
    ["back", WALL_BACK, ["plain", "pillar", "lancet"]],
    ["front", WALL_FRONT, ["plain", "pillar"]],
  ]) {
    for (const variant of kinds)
      for (const axis of ["x", "y"])
        walls.push(
          building(
            `chapel_wall_${height}_${variant}_${axis}`,
            "chapelWall",
            { variants: still(...[1, 6].map((seed) => () => chapelWall(H, variant, axis, seed + (H > 2 ? 0 : 2)))) },
            PAINTED_SHADOW,
          ),
        );
    walls.push(building(`chapel_post_${height}`, "chapelPost", { default: still(() => chapelPost(H)) }, PAINTED_SHADOW));
  }
  for (const axis of ["x", "y"]) {
    for (const variant of ["plain", "lancet", "buttress"])
      walls.push(
        building(
          `chapel_wall_exterior_${variant}_${axis}`,
          "chapelExterior",
          { variants: still(...[2, 7].map((seed) => () => chapelExterior(variant, axis, seed))) },
          PAINTED_SHADOW,
        ),
      );
    // the wall carried over a door gap: its shadow is the wall's, painted across the gap
    walls.push(building(`chapel_door_head_${axis}`, "chapelDoorHead", { default: still(() => chapelDoorHead(axis)) }, PAINTED_SHADOW));
  }
  // the slate roof: laid on the walls, which carry their own shading, so no ground shadow
  const roof = [
    building("chapel_roof_slope", "chapelRoofSlope", Object.fromEntries(["s", "e", "n", "w"].map((f) => [f, still(() => chapelRoofSlope(f))])), { shadow: false }),
    building("chapel_roof_ridge", "chapelRoofRidge", Object.fromEntries(["x", "y"].map((a) => [a, still(() => chapelRoofRidge(a))])), { shadow: false }),
    ...[
      ["x", ["s", "n"]],
      ["y", ["e", "w"]],
    ].map(([axis, halves]) =>
      building(
        `chapel_roof_gable_${axis}`,
        "chapelGable",
        Object.fromEntries(halves.map((h) => [h, still(() => chapelGable(axis, h), () => chapelGable(axis, h, true))])),
        { shadow: false },
      ),
    ),
  ];
  return [...walls, ...roof];
}

/**
 * The chapel's bell tower (FS-R4MYX §Change: The chapel moves to the far left and gains a bell
 * tower, T24–T25; models/chapelTower.js): one prop frame on the `chapel` atlas, framed round the
 * tower wall's 140 × 140 footprint with its anchor on the centre. Unlit (T15), and no baked ground
 * shadow: a tower this tall would paint its own across the chapel's roof from inside one sprite.
 */
function chapelTowerSheet() {
  return {
    name: "chapel_tower",
    group: "chapel",
    kind: "prop",
    animations: { default: still(chapelTower) },
    source: "authored: tools/bake/page/models/chapelTower.js#chapelTower",
    shadow: false,
  };
}

/**
 * The sealed floor's props (FS-5FZ4J §K R57), authored in code (ADR-0020, ADR-0021) and packed on
 * their own atlas, `sealed`, so every committed atlas keeps its bytes. Resident: no scene in
 * SCENE_ART names it, so the run draws it on any floor without a fetch. Each prop's states are
 * framed together (a swap never moves the sprite) and named as the client plays them. Reused, not
 * copied: the seal's brazier is the run's `brazier` with a `cold` state (models/props.js), and the
 * hallowed altar and the Altar of Transferring Light are the Altar of Consecration's `altar` in its
 * `hallowed` and `transferring` looks (models/interactables.js). How the client lays the cell pieces:
 *  - `seal_lever`: `up`/`down`, and a `glyph_<glyph>` frame per GLYPHS (only the brass glyph in the
 *    lever's panels), drawn over the lever at the same spot: the lever's glyph is on the wire.
 *  - `gate_x`/`gate_y`: one piece per gate cell, at each cell's centre, `_x` for a gate running
 *    along world x (across a corridor that runs along y); the corridor walls are its jambs.
 *  - `pit_cell`: ground, one per pit cell: `open`, or `n`/`w`/`nw` where that neighbour is floor.
 *  - `bridge_cell`: ground, one per lowered lane cell in place of its pit, `x` for a crossing
 *    along world x.
 *  - `secret_cracks`: a decal at a masonry wall piece's own spot, over it, on every piece of the
 *    door's face: `x`/`y` on a back piece, `front_x`/`front_y` on a cut-away one.
 *  - `trap_*`: `armed`/`sprung`; the gas vent's `puff` is its short effect (GAS_PUFF, not looped).
 *  - `cage` (FS-4EC7Z §H R36): `shut`/`open`, the whole cage; and each split in two layers drawn
 *    either side of the captives inside it, `<state>_back` under them (with the cage's shadow) and
 *    `<state>_front` over them, all framed with the whole, so the three lie on one spot.
 *  - `cage_key`: the key where it lies.
 */
const CAGE_STATES = Object.fromEntries(
  ["shut", "open"].flatMap((s) => [
    [s, still(() => cage(s))],
    [`${s}_back`, still(() => cage(s, "back"))],
    [`${s}_front`, still(() => cage(s, "front"))],
  ]),
);

function sealedSheets() {
  const sheet = (name, file, fn, animations, opts = {}) => ({
    name,
    group: "sealed",
    kind: "prop",
    animations,
    source: src(file, fn),
    ...opts,
  });
  const states = (list, build) => Object.fromEntries(list.map((s) => [s, still(() => build(s))]));
  const S = "models/sealed.js";
  const GROUND = { shadow: false, pad: 0.04 };
  return [
    sheet("seal_lever", S, "sealLever", states(["up", "down", ...GLYPHS.map((g) => `glyph_${g}`)], sealLever)),
    sheet("pressure_plate", S, "pressurePlate", states(["up", "pressed"], pressurePlate), { pad: 0.06 }),
    sheet("stone_block", S, "stoneBlock", { default: still(stoneBlock) }),
    sheet("seal_brazier", "models/props.js", "brazier", states(["cold", "lit"], brazier), {
      light: { at: BRAZIER_FLAME, radius: 300, color: "amber", flicker: 0.7 },
    }),
    sheet("stair_key", S, "stairKey", { default: still(stairKey) }),
    sheet("bridge_lever", S, "bridgeLever", states(["up", "down"], bridgeLever)),
    sheet("mural", S, "mural", { default: still(mural) }),
    sheet("lore_shrine", S, "loreShrine", { default: still(loreShrine) }),
    ...["x", "y"].map((axis) => sheet(`gate_${axis}`, S, "gate", states(["shut", "open"], (s) => gate(s, axis)))),
    sheet("pit_cell", S, "pitCell", states(["open", "n", "w", "nw"], pitCell), GROUND),
    sheet("bridge_cell", S, "bridgeCell", states(["x", "y"], bridgeCell), GROUND),
    sheet("secret_cracks", S, "secretCracks", states(["x", "y", "front_x", "front_y"], secretCracks), { shadow: false, pad: 0.04 }),
    sheet("trap_spike_plate", S, "spikePlate", states(["armed", "sprung"], spikePlate), { pad: 0.06 }),
    sheet("trap_dart_wall", S, "dartWall", states(["armed", "sprung"], dartWall), { pad: 0.06 }),
    sheet("trap_fire_jet", S, "fireJet", states(["armed", "sprung"], fireJet), { pad: 0.06 }),
    sheet("trap_tripwire", S, "tripwire", states(["armed", "sprung"], tripwire), { pad: 0.06 }),
    sheet(
      "trap_gas_vent",
      S,
      "gasVent",
      {
        ...states(["armed", "sprung"], gasVent),
        puff: { fps: 10, loop: false, frames: GAS_PUFF.map((_, i) => () => gasVent("puff", i)) },
      },
      { pad: 0.06 },
    ),
    sheet("healing_fountain", S, "fountain", states(["full", "dry"], fountain)),
    sheet("hallowed_altar", "models/interactables.js", "altar", states(["dormant", "prayed"], (s) => altar(s, "hallowed")), {
      light: { at: HALLOWED_CANDLES, radius: 140, color: "amberBright", flicker: 0.3 },
    }),
    // the Captives' cage and its key (FS-4EC7Z §H R36), on a page of their own after the props
    // above, so the committed sealed-0 keeps its bytes (lib/pack.mjs `appendPage`)
    sheet("cage", S, "cage", CAGE_STATES, { appendPage: true }),
    sheet("cage_key", S, "cageKey", { default: still(cageKey) }, { appendPage: true }),
    // the Altar of Transferring Light (FS-544VP §F R34–R35): the altar in its `transferring` look,
    // its held light in its own token, steady; on a third page so sealed-0 and sealed-1 keep their bytes.
    // The declared light is not read at runtime: the floor light comes from code (floorLights.ts
    // transferAltarLight, FS-544VP R26), so tuning it here changes nothing in the game.
    sheet("transfer_altar", "models/interactables.js", "altar", { lit: still(() => altar("lit", "transferring")) }, {
      light: { at: TRANSFER_LIGHT, radius: 150, color: "transferLight", flicker: 0.08 },
      appendPage: 2,
    }),
  ];
}

/**
 * The escape door set into its chamber's back wall (FS-36KZS §G R38–R40): per facing (`s`, `e`,
 * `n`, `w`, away from the back wall), its `locked`, `unlocked` and `open` looks as still frames and
 * its `unlock` (bar drops, slab sinks, runes light) as UNLOCK_FRAMES frames from the locked look to
 * the unlocked, every frame framed together so a swap never moves the sprite. Facing `n` and `w` it
 * stands in a cut-away south or east wall and is cut away at WALL_FRONT with it, built over that
 * wall's outer face and top (the client sorts it just over the wall's pieces), with no light on the
 * floor (the client's own pool lights the chamber). The client steps the
 * unlock itself (src/render/world/escapeDoor.ts), once a run. Resident, on a group of its own so no
 * committed atlas reflows; no ground shadow, as it is part of the wall. The old free-standing door
 * (`escape_door_{x,y}`) stays: the way out's look, and a door standing in the open.
 */
function escapeDoorArchSheet() {
  const animations = {};
  for (const facing of ["s", "e", "n", "w"]) {
    for (const state of ["locked", "unlocked", "open"]) animations[`${state}_${facing}`] = still(() => escapeDoorArch(state, facing));
    animations[`unlock_${facing}`] = {
      fps: UNLOCK_FRAMES,
      loop: false,
      frames: Array.from({ length: UNLOCK_FRAMES }, (_, k) => () => escapeDoorArch("unlock", facing, k / (UNLOCK_FRAMES - 1))),
    };
  }
  return {
    name: "escape_door_arch",
    group: "escape_door",
    kind: "prop",
    shadow: false,
    animations,
    source: src("models/escapeDoor.js", "escapeDoorArch"),
  };
}

// ── FS-W7RM2 §F R27, §G R34–R35 (I-W7RM2-7, I-W7RM2-10): the Wayfarers' Road ─────────
/**
 * The Wayfarers' Road's camp, wrecks, markers, crossings and compass stones, authored in code
 * (ADR-0020, ADR-0021; models/road.js) and packed on an atlas of their own, `road`, so every
 * existing atlas keeps its bytes. Named for the client's slices to find (FS-W7RM2 slices 2, 8, 9):
 * `tent` (`canvas`/`hide`), `campfire` (its flame and light are the client's), `bedroll`;
 * `milestone` (`worn`/`tally`), `wagon_broken`, `wagons_burned`, `notice_post`, `cairn`;
 * `bridge_ruined`, `bridge_plank` and `ford_stones`, each `x`/`y` by the way the road runs over
 * the stream; `wayside_shrine`; `standing_stone` (`frost`/`sun`, ADR-0116). Unlit: nothing amber.
 */
function roadSheets() {
  return ROAD_SHEETS.map(({ name, fn, animations, pad }) => ({
    name,
    group: "road",
    kind: "prop",
    animations: Object.fromEntries(Object.entries(animations).map(([anim, build]) => [anim, still(build)])),
    source: `authored: tools/bake/page/models/road.js#${fn}`,
    ...(pad ? { pad } : {}),
  }));
}

/**
 * The Road's bandits (FS-W7RM2 §G R34; characters/bandits.js): five looks on three whole-figure
 * sheets, each second look as `<anim>_b`, trimmed at 1x, on group `bandits`, which the Road
 * preloads (§F R32). And Brother Wend (§G R35), a bespoke folk sheet in the folk group on a page
 * of its own (`appendPage`), so folk-0 keeps its bytes.
 */
function roadCastSheets() {
  const bandits = BANDITS.map((c) => ({
    name: c.sheet,
    group: c.group,
    kind: "character",
    build: c.build,
    animations: c.animations,
    trim: true,
    source: `authored: tools/bake/page/characters/bandits.js#${c.fn}`,
  }));
  const folk = ROAD_FOLK.map((c) => ({
    name: c.sheet,
    group: c.group,
    kind: "character",
    build: c.build,
    animations: c.animations,
    appendPage: c.appendPage,
    source: `authored: tools/bake/page/characters/folk.js#${c.fn}`,
  }));
  return [...bandits, ...folk];
}
// ── end FS-W7RM2 §F R27, §G R34–R35 ───────────────────────────────────────────────

// ── FS-X2F2H §Change: A sprawling Meadows R90 (I-X2F2H-14): the hostile wolf ──────────────────
/**
 * The field's hostile wolf and its elite (characters/hound.js: options on the archer's wolf's
 * build), on the quadruped rig, in `wildlife` beside the boar, so every field that loads wildlife
 * draws them (the Meadows, the Road). On a page of their own after the boar's (`appendPage`), so
 * wildlife-0 and wildlife-1 keep their bytes.
 */
function wolfSheets() {
  return [
    ["creature_wolf_base", "wolf", wolf],
    ["creature_wolf_elite", "eliteWolf", eliteWolf],
  ].map(([name, fn, build]) => ({
    name,
    group: "wildlife",
    kind: "character",
    build,
    animations: WOLF_ANIMATIONS,
    appendPage: true,
    source: `authored: tools/bake/page/characters/hound.js#${fn}`,
  }));
}
// ── end FS-X2F2H R90 ──────────────────────────────────────────────────────────────

// ── FS-RSRDG §F R39 (I-RSRDG-12): the Ashmar Sands' desert kit ─────────────────────

/**
 * The desert kit (FS-RSRDG §F R39, R44), authored in code (ADR-0020, ADR-0021) and packed on group
 * `desert` so no existing atlas reflows: the walls' kinds (`statue`, `obelisk`, `stele`, `mastaba`,
 * `palm`, `outcrop`), the golden's dressing (`dune`, `dune_ripple`, `bones`, `scrub`, `reeds`) and
 * the lore objects' looks (the stele, the statue, the obelisk, the bones, the squat well-stone),
 * each a sheet `desert_<look>` whose variants the client picks by its seeded hash. The outcrop and
 * the bones are re-tints of the baked `rock` and `bone_pile`, not new models (ADR-0117). Nothing
 * here is lit; the dunes and ripples are low and walk-over, drawn under bodies by the client.
 */
function desertSheets() {
  const prop = (name, fn, builders, opts = {}) => ({
    name,
    group: "desert",
    kind: "prop",
    animations: { variants: still(...builders) },
    source: `authored: tools/bake/page/models/desert.js#${fn}`,
    ...opts,
  });
  return [
    prop("desert_mastaba", "mastaba", [() => mastaba(1)]),
    prop("desert_obelisk", "obelisk", [() => obelisk(1), () => obelisk(2)]),
    prop("desert_statue", "halfBuriedStatue", [() => halfBuriedStatue(1), () => halfBuriedStatue(2)]),
    prop("desert_stele", "stele", [() => stele(1), () => stele(2)]),
    prop("desert_well_stone", "stele", [() => stele(3, { squat: true })]),
    prop("desert_palm", "palm", [() => palm(1), () => palm(2), () => palm(3)]),
    prop("desert_reeds", "reeds", [601, 602, 603].map((s) => () => desertReeds(s)), { pad: 0.06 }),
    prop("desert_scrub", "scrub", [611, 612, 613].map((s) => () => scrub(s)), { pad: 0.06 }),
    prop("desert_dune", "dune", [621, 622].map((s) => () => dune(s)), { pad: 0.04 }),
    prop("desert_dune_ripple", "duneRipple", [631, 632, 633].map((s) => () => duneRipple(s)), { pad: 0.04 }),
    // re-tints (ADR-0117): the baked rock in sandstone, the run's bone pile sun-bleached
    prop("desert_outcrop", "outcrop", [1, 5, 11].map((s) => () => outcrop(s))),
    prop("desert_bones", "bleachedBones", [311, 312].map((s) => () => bleachedBones(s)), { pad: 0.06 }),
  ];
}

// ── end FS-RSRDG desert kit ───────────────────────────────────────────────────────

// ── FS-RSRDG §F R40 (I-RSRDG-13): the tombs' kit ──────────────────────────────────

/**
 * The tomb kit (FS-RSRDG §F R40, R44), authored in code and packed on group `tomb_kit` so no
 * existing atlas reflows. The wall pieces are the tower's partition pieces cut in sandstone (same
 * heights, span, frame and anchor), named for a `WallSheets` of prefix `tomb_`: back `plain`,
 * `pillar` and `glyph` (a carved panel of glyph rows), front `plain` and `pillar`, and the corner
 * posts; like the tower's, they bake no ground shadow (the client paints a wall's). The
 * sarcophagus is the one sheet dormant slots and dressing share (src/render/world/sarcophagus.ts
 * `SARCOPHAGUS`): `shut` and `open`, framed together so the swap never moves it, and `opening`,
 * the lid sliding aside over ~0.6 s, between them. The urn's `closed` and `open` are the sack's
 * states, for a sack in a tomb (§E R38). Braziers reuse `brazier`; the stele is the desert kit's.
 * Nothing here is lit. The walls and posts are faced as the Sands' people built, a limestone dado,
 * lime plaster and painted bands, and the tombs' floor is its own ground tile, `ground_tomb_floor`,
 * large limestone flags under drifted sand (§Change: Owner review 2026-12-06 OR10, OR11).
 */
function tombKitSheets() {
  const sheet = (name, fn, animations, opts = {}) => ({
    name,
    group: "tomb_kit",
    kind: "prop",
    animations,
    source: `authored: tools/bake/page/models/tomb.js#${fn}`,
    ...opts,
  });
  const sheets = [
    {
      name: "ground_tomb_floor",
      group: "tomb_kit",
      kind: "tile",
      animations: { variants: still(...[0, 1, 2, 3].map((v) => () => groundTile("tomb_floor", v))) },
      source: "authored: tools/bake/page/ground.js#tomb_floor",
    },
  ];
  const pieces = { back: ["plain", "pillar", "glyph"], front: ["plain", "pillar"] };
  for (const [height, H] of [
    ["back", WALL_BACK],
    ["front", WALL_FRONT],
  ]) {
    for (const variant of pieces[height])
      for (const axis of ["x", "y"])
        sheets.push(
          sheet(`tomb_wall_${height}_${variant}_${axis}`, "tombWall", { variants: still(...[1, 6].map((seed) => () => tombWall(H, variant, axis, seed + (H > 2 ? 0 : 2)))) }, PAINTED_SHADOW),
        );
    sheets.push(sheet(`tomb_post_${height}`, "tombPost", { default: still(() => tombPost(H)) }, PAINTED_SHADOW));
  }
  const { frames, fps } = SARCOPHAGUS_OPENING;
  sheets.push(
    sheet("sarcophagus", "sarcophagus", {
      shut: still(() => sarcophagus(0)),
      open: still(() => sarcophagus(1)),
      opening: { fps, loop: false, frames: Array.from({ length: frames }, (_, i) => () => sarcophagus((i + 1) / frames)) },
    }),
    sheet("tomb_canopic", "canopicJars", { variants: still(() => canopicJars(1), () => canopicJars(2)) }, { pad: 0.06 }),
    sheet("tomb_urn", "burialUrn", { closed: still(() => burialUrn("closed")), open: still(() => burialUrn("open")) }),
    sheet("tomb_gold", "goldHeap", { variants: still(() => goldHeap(1), () => goldHeap(2)) }, { pad: 0.06 }),
    sheet("tomb_glyph_panel", "glyphSlab", { variants: still(() => glyphSlab(1), () => glyphSlab(2)) }),
    // a re-tint (ADR-0117): the tower's rubble in sandstone
    sheet("tomb_rubble", "tombRubble", { variants: still(...[301, 302].map((s) => () => tombRubble(s))) }, { pad: 0.06 }),
  );
  return sheets;
}

// ── end FS-RSRDG tomb kit ─────────────────────────────────────────────────────────

// ── FS-94CK3 (I-94CK3-16..19): the Greywold Barrens and Castle Varnhold ─────────────────────
/**
 * The Greywold Barrens' outdoor props (FS-94CK3 §J R52), authored in code (ADR-0020, ADR-0021) and
 * packed on their own atlas, `barrens_kit`, so every existing atlas keeps its bytes. R52 names the
 * group `barrens`, but `barrens` is the on-demand group of the Barrens' dead (cast.js, sceneArt.ts
 * VARNHOLD_ART), and an on-demand group is in no scene's preload (ADR-0071); so the dead stay on
 * `barrens` and the props, which the Barrens' scene preloads, are split onto `barrens_kit`. The
 * crumbled wall runs one tile per piece (the client lays a ruin rect's length in them, `_x` along
 * world x, `_y` along world y, its variants picked by the client's hash: tall, mid, low, breach),
 * a pier at its corners and ends. Lore looks (§I R46) are props by the lore key's look: the
 * milestone is the Road's (I-W7RM2-7), reused, never baked twice. Unlit, never amber.
 */
function barrensSheets() {
  const sheet = (name, fn, animations, opts = {}) => ({
    name,
    group: "barrens_kit",
    kind: "prop",
    animations,
    source: `authored: tools/bake/page/models/barrens.js#${fn}`,
    ...opts,
  });
  const one = (build) => ({ default: still(build) });
  const ruin = (axis) => ({ variants: still(...["tall", "mid", "low", "breach"].map((v, i) => () => ruinWall(v, axis, 11 + i))) });
  return [
    sheet("ruin_wall_x", "ruinWall", ruin("x")),
    sheet("ruin_wall_y", "ruinWall", ruin("y")),
    sheet("ruin_pier", "ruinPier", { variants: still(() => ruinPier(3), () => ruinPier(8)) }),
    sheet("watchtower_ruin", "watchtower", one(watchtower)),
    sheet("statue_toppled", "toppledStatue", one(toppledStatue)),
    sheet("helm_cairn", "helmCairn", one(helmCairn)),
    sheet("banner_pole", "bannerPole", { variants: still(() => bannerPole(false), () => bannerPole(true)) }),
    sheet("oath_stone", "oathStone", one(oathStone)),
    sheet("chapel_bell_fallen", "chapelBell", one(chapelBell), { pad: 0.08 }),
    sheet("bones_letter", "bonesLetter", one(bonesLetter), { pad: 0.06 }),
    sheet("wildflowers", "wildflowers", { variants: still(...[601, 602, 603].map((s) => () => wildflowers(s))) }, { pad: 0.05 }),
    sheet("grass_tuft_ash", "ashGrass", { variants: still(...[611, 612, 613].map((s) => () => ashGrass(s))) }, { pad: 0.05 }),
    // the Gatewarden's shade (§I R48): idle only, in eight facings, the client's resident table
    // reaching it through BESPOKE_FOLK_SHEETS; on the kit group the Barrens' scene preloads
    ...GATEWARDEN.map((c) => ({
      name: c.sheet,
      group: c.group,
      kind: "character",
      build: c.build,
      animations: c.animations,
      source: `authored: tools/bake/page/characters/gatewarden.js#${c.fn}`,
    })),
  ];
}

/**
 * Castle Varnhold's exterior pieces (FS-94CK3 §E R24, §J R57; models/castle.js), packed on their own
 * atlas, `castle_exterior`, so every existing atlas keeps its bytes. The client lays them on the
 * castle stamp's rects by kind (R26): `castle_curtain_x`/`_y` along a curtain rect's sides (160 px
 * each, `plain` and `slit` variants by the client's hash), `castle_tower` on a tower rect,
 * `castle_gatehouse` on the gatehouse rect, and inside the curtain `castle_keep` and the
 * `castle_roof` cells (`x`, `y`: the ridge's axis; `flat`: leaded, a chimney). No piece is taller
 * than the frame (castle.test.mjs). The gatehouse's lanterns are its one light.
 */
function castleExteriorSheets() {
  const sheet = (name, fn, animations, opts = {}) => ({
    name,
    group: "castle_exterior",
    kind: "prop",
    animations,
    source: `authored: tools/bake/page/models/castle.js#${fn}`,
    ...opts,
  });
  const curtain = (axis) => ({ variants: still(() => curtainSegment(axis, "plain"), () => curtainSegment(axis, "slit")) });
  return [
    sheet("castle_curtain_x", "curtainSegment", curtain("x")),
    sheet("castle_curtain_y", "curtainSegment", curtain("y")),
    sheet("castle_tower", "cornerTower", { default: still(cornerTower) }),
    sheet("castle_gatehouse", "gatehouse", { default: still(gatehouse) }, { light: { at: GATE_LIGHT, radius: 220, color: "amber", flicker: 0.5 } }),
    sheet("castle_keep", "keepMass", { default: still(keepMass) }),
    sheet("castle_roof", "innerRoof", { x: still(() => innerRoof("x")), y: still(() => innerRoof("y")), flat: still(() => innerRoof("flat")) }),
  ];
}

/**
 * Castle Varnhold's dressing and grand stairs (FS-94CK3 §J R55, R56; models/castleDressing.js),
 * packed on their own atlas, `castle`, so every existing atlas keeps its bytes (and no name of the
 * hall's: its `long_table` is the Inn's, so the castle's are `castle_*`). The colliding pieces
 * are sized to the server's rects (castleDressing.test.mjs). Axis-turned pieces name their
 * animations `x`/`y` (the way they run, or for a wall-backed case the way its face looks: `x` to
 * the south, `y` to the east); wall-hung pieces `s` (on a north wall) and `e` (on a west wall), and
 * cast no ground shadow. The weapon rack's `full` and `bare` are states of either axis. The up
 * stair's sconce and the keep window are the two lights; the window's is cold.
 */
function castleSheets() {
  const sheet = (name, fn, animations, opts = {}) => ({
    name,
    group: "castle",
    kind: "prop",
    animations,
    source: `authored: tools/bake/page/models/castleDressing.js#${fn}`,
    ...opts,
  });
  const axes = (build) => ({ x: still(() => build("x")), y: still(() => build("y")) });
  const walls = (build) => ({ s: still(() => build("s")), e: still(() => build("e")) });
  const HUNG = { shadow: false };
  return [
    sheet("castle_long_table", "castleLongTable", axes(castleLongTable)),
    sheet("castle_high_table", "highTable", { default: still(highTable) }),
    sheet("castle_bench", "castleBench", axes(castleBench)),
    sheet("castle_throne", "throne", { n: still(() => throne("n")), s: still(() => throne("s")) }),
    sheet("castle_altar", "castleAltar", axes(castleAltar)),
    sheet("castle_bookcase", "bookcase", axes(bookcase)),
    sheet("castle_reading_table", "readingTable", { default: still(readingTable) }),
    sheet("castle_armour_stand", "armourStand", { default: still(armourStand) }),
    sheet("castle_weapon_rack", "weaponRack", {
      x_full: still(() => weaponRack("x", "full")),
      x_bare: still(() => weaponRack("x", "bare")),
      y_full: still(() => weaponRack("y", "full")),
      y_bare: still(() => weaponRack("y", "bare")),
    }),
    sheet("castle_wall_banner", "wallBanner", walls(wallBanner), HUNG),
    sheet("castle_portrait", "portrait", {
      s: still(() => portrait("s", "lord")),
      e: still(() => portrait("e", "lord")),
      s_cut: still(() => portrait("s", "cut")),
      e_cut: still(() => portrait("e", "cut")),
    }, HUNG),
    sheet("castle_lectern", "castleLectern", { default: still(castleLectern) }),
    sheet("castle_bed", "castleBed", { default: still(castleBed) }),
    sheet("castle_cradle", "cradle", { default: still(cradle) }),
    sheet("castle_map_table", "mapTable", { default: still(mapTable) }),
    sheet("castle_wall_plaque", "wallPlaque", walls(wallPlaque), HUNG),
    sheet("castle_window", "keepWindow", walls(keepWindow), { ...HUNG, light: { at: [0, 2.0, 0], radius: 140, color: "slateLight", flicker: 0.05 } }),
    sheet("stairs_grand_up", "grandStairsUp", { default: still(grandStairsUp) }, { light: { at: GRAND_SCONCE, radius: 200, color: "amber", flicker: 0.4 } }),
    sheet("stairs_grand_down", "grandStairsDown", { default: still(grandStairsDown) }, { shadow: false }),
  ];
}
// ── end FS-94CK3 sheets ──

// ── FS-J08ZC §E R27–R29 (I-J08ZC-1): the wild edge's sandstone ───────────────────

/**
 * The wild edge's sandstone (FS-J08ZC §E R27, R28; models/desert.js), packed on its own
 * scene-scoped group, `wilds_sandstone`, so every existing atlas keeps its bytes and only the worlds
 * that draw it load it. `wild_mesa`'s variants are a broad mesa, a tall one and a butte on its
 * bench, picked by the client's hash. `wild_cliff` is a two-tile length (`WILD_CLIFF.span`) that
 * joins its neighbours into a run: `x` runs along world x, its face to +y, `y` along world y, its
 * face to +x, each in three variants that join any other. Nothing here is lit.
 */
function wildSandstoneSheets() {
  const prop = (name, fn, animations) => ({
    name,
    group: "wilds_sandstone",
    kind: "prop",
    animations,
    source: `authored: tools/bake/page/models/desert.js#${fn}`,
  });
  const cliffs = (axis) => still(...[1, 2, 3].map((s) => () => wildCliff(s, axis)));
  return [
    prop("wild_mesa", "wildMesa", { variants: still(...[1, 2, 3].map((s) => () => wildMesa(s))) }),
    prop("wild_cliff", "wildCliff", { x: cliffs("x"), y: cliffs("y") }),
  ];
}
// ── end FS-J08ZC sandstone ──

// ── FS-J08ZC §E R27–R29 (I-J08ZC-2): the wild edge's north and hills ─────────────

/**
 * The wild edge's cold pieces and its hill (FS-J08ZC §E R27, R28; models/wilds.js), each group
 * scene-scoped so every existing atlas keeps its bytes: `wilds_north` for the Greywold Barrens, the
 * grey crag and the mountain mass, and `wilds_hills` for the Wayfarers' Road, the low hill. Each in
 * three variants, picked by the client's hash. `wild_mountain`'s `x` is a seven-tile length
 * (`WILD_MOUNTAIN.span`) along world x, its face to +y, any variant joining any other into the
 * north wall; it and the hill cast no ground shadow. Nothing here is lit.
 */
function wildNorthAndHillSheets() {
  const prop = (name, group, fn, animations, opts = {}) => ({
    name,
    group,
    kind: "prop",
    animations,
    source: `authored: tools/bake/page/models/wilds.js#${fn}`,
    ...opts,
  });
  const three = (build) => still(...[1, 2, 3].map((s) => () => build(s)));
  return [
    prop("wild_crag", "wilds_north", "wildCrag", { variants: three(wildCrag) }),
    prop("wild_mountain", "wilds_north", "wildMountain", { x: three(wildMountain) }, { shadow: false, pad: 0.04 }),
    prop("wild_hill", "wilds_hills", "wildHill", { variants: three(wildHill) }, { shadow: false, pad: 0.04 }),
  ];
}
// ── end FS-J08ZC north and hills ──

// ── FS-R1SG7 §J R41 (I-R1SG7-1): Ain Veshan's props ─────────────────────────────────

/**
 * Ain Veshan's props (FS-R1SG7 §J R41; models/veshan.js), on their own scene-scoped group,
 * `veshan`, so every existing atlas keeps its bytes. Each footprint is its keep-out (§C R10): the
 * fountain 200 × 200 px, the shrine 120 × 70, the shaft 80 × 80, the dovecote 60 × 60. The fountain
 * is only ever drawn moving: `flow`, its water spilling tier to tier, a loop of `FLOW.frames`. Nothing
 * here is lit.
 */
function veshanSheets() {
  const prop = (name, fn, animations) => ({
    name,
    group: "veshan",
    kind: "prop",
    animations,
    source: `authored: tools/bake/page/models/veshan.js#${fn}`,
  });
  return [
    prop("veshan_fountain", "fountain", {
      flow: { fps: FLOW.fps, loop: true, frames: Array.from({ length: FLOW.frames }, (_, i) => () => veshanFountain(i)) },
    }),
    prop("veshan_shrine", "shrine", { default: still(veshanShrine) }),
    prop("veshan_shaft", "dryShaft", { default: still(dryShaft) }),
    prop("veshan_dovecote", "dovecote", { default: still(veshanDovecote) }),
  ];
}
// ── end FS-R1SG7 props ──

// ── FS-R1SG7 §J R42 (I-R1SG7-2): the adobe hut kit ──────────────────────────────────

/**
 * Ain Veshan's houses (FS-R1SG7 §J R42; models/adobe.js), on their own scene-scoped group, `adobe`,
 * so every existing atlas keeps its bytes: every piece of the town house (architecture's walls,
 * posts and roof; building's exteriors, door heads and gables) baked again by its own builder in
 * `ADOBE_SKIN`, named `adobe_` + the timber piece's name, with its kinds, seeds, animations and
 * lights, so each frames and anchors as its twin and the wall cutter, planRoof and planGables lay
 * it unchanged. No chimney: the town's roof set names none for these houses.
 */
function adobeSheets() {
  const sheet = (name, file, fn, animations, opts = {}) => ({
    name: `adobe_${name}`,
    group: "adobe",
    kind: "prop",
    animations,
    source: `authored: tools/bake/page/models/${file}#${fn}`,
    ...opts,
  });
  const S = ADOBE_SKIN;
  const sheets = [];
  for (const [height, H] of [
    ["back", WALL_BACK],
    ["front", WALL_FRONT],
  ])
    for (const variant of ["plain", "brace", "window", "torch"])
      for (const axis of ["x", "y"]) {
        const light = WALL_LIGHTS[height][variant];
        sheets.push(
          sheet(
            `wall_${height}_${variant}_${axis}`,
            "architecture.js",
            "wallPiece",
            { variants: still(...[1, 6].map((seed) => () => wallPiece(H, variant, axis, seed + (H > 2 ? 0 : 2), S))) },
            { light: light && { ...light, at: onAxis(light.at, axis) }, ...PAINTED_SHADOW },
          ),
        );
      }
  for (const [height, H] of [
    ["back", WALL_BACK],
    ["front", WALL_FRONT],
  ])
    sheets.push(sheet(`post_${height}`, "architecture.js", "post", { default: still(() => post(H, S)) }, PAINTED_SHADOW));
  for (const axis of ["x", "y"]) {
    for (const variant of ["plain", "brace", "window"])
      sheets.push(
        sheet(
          `wall_exterior_${variant}_${axis}`,
          "building.js",
          "timberExterior",
          { variants: still(...[2, 7].map((seed) => () => timberExterior(variant, axis, seed, S))) },
          PAINTED_SHADOW,
        ),
      );
    sheets.push(sheet(`door_head_${axis}`, "building.js", "doorHead", { default: still(() => doorHead("timber", axis, S)) }, PAINTED_SHADOW));
  }
  // the thatch: laid on the walls, which carry their own shading, so no ground shadow
  sheets.push(
    sheet("roof_slope", "architecture.js", "roofSlope", Object.fromEntries(["s", "e", "n", "w"].map((f) => [f, still(() => roofSlope(f, S))])), { shadow: false }),
    sheet("roof_ridge", "architecture.js", "roofRidge", Object.fromEntries(["x", "y"].map((a) => [a, still(() => roofRidge(a, S))])), { shadow: false }),
    ...[
      ["x", ["s", "n"]],
      ["y", ["e", "w"]],
    ].map(([axis, halves]) =>
      sheet(`roof_gable_${axis}`, "building.js", "timberGable", Object.fromEntries(halves.map((h) => [h, still(() => timberGable(axis, h, S))])), { shadow: false }),
    ),
  );
  return sheets;
}
// ── end FS-R1SG7 adobe ──

// ── FS-R1SG7 §J R43 (I-R1SG7-3): Ain Veshan's folk ──
/**
 * The town's folk: the robe build in its sand, indigo and ochre palettes and Tamsa, the Keeper of
 * the Spring, in the folk group on a page after the committed folk pages (`appendPage` tier 2), so
 * folk-0 and folk-1 keep their bytes. Last in the catalogue, so every folk sheet before them bakes
 * as it did.
 */
function desertFolkSheets() {
  return DESERT_FOLK.map((c) => ({
    name: c.sheet,
    group: c.group,
    kind: "character",
    build: c.build,
    animations: c.animations,
    appendPage: c.appendPage,
    source: `authored: tools/bake/page/characters/folk.js#${c.fn}`,
  }));
}
// ── end FS-R1SG7 folk ──

export const CATALOGUE = [
  ...groundSheets(),
  ...natureSheets(),
  ...architectureSheets(),
  ...propSheets(),
  escapeDoorArchSheet(),
  ...containerSheets(),
  ...summoningSheets(),
  ...sealedSheets(),
  ...townSheets(),
  ...iconSheets(),
  ...characterSheets(),
  ...folkSheets(),
  ...merchantSheets(),
  ...encounterSheets(),
  ...fxSheets(),
  ...towerSheets(),
  ...spireSheets(),
  ...forestSheets(),
  ...fenSheets(),
  ...interiorSheets(),
  ...hallSheets(),
  // a field hut's kit (FS-6J5F3 §C R23)
  ...hutSheets(),
  ...buildingSheets(),
  ...chapelSheets(),
  ...chapelBuildingSheets(),
  chapelTowerSheet(),
  // FS-W7RM2 §F R27, §G R34–R35 (I-W7RM2-7, I-W7RM2-10)
  ...roadSheets(),
  ...roadCastSheets(),
  // FS-X2F2H §Change: A sprawling Meadows R90 (I-X2F2H-14)
  ...wolfSheets(),
  // FS-RSRDG §F R39 (I-RSRDG-12): the desert kit, on group `desert`
  ...desertSheets(),
  // FS-RSRDG §F R40 (I-RSRDG-13): the tomb kit, on group `tomb_kit`
  ...tombKitSheets(),
  // FS-94CK3 (I-94CK3-16..19): each in its own groups, after every shipped sheet
  ...barrensSheets(),
  ...castleExteriorSheets(),
  ...castleSheets(),
  // FS-J08ZC §E R27–R29: the wild edge's new pieces, each on its own group
  ...wildSandstoneSheets(),
  ...wildNorthAndHillSheets(),
  // FS-R1SG7 §J R41: Ain Veshan's props, on their own group
  ...veshanSheets(),
  // FS-R1SG7 §J R42: Ain Veshan's adobe hut kit, on its own group
  ...adobeSheets(),
  // FS-R1SG7 §J R43: Ain Veshan's folk, on a folk page of their own
  ...desertFolkSheets(),
].map((s) => ({ licence: LICENCE, ...s }));
