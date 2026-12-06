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
  washingPost,
  washingLine,
  flowerBox,
  chimney,
} from "./models/town.js";
import { FX_TEXTURES } from "./models/fx.js";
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
import { CAST } from "./characters/cast.js";
import { FOLK, MERCHANT } from "./characters/folk.js";
import { ENCOUNTER } from "./characters/encounter.js";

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
  ...interiorSheets(),
  ...hallSheets(),
  ...buildingSheets(),
  ...chapelSheets(),
  ...chapelBuildingSheets(),
  chapelTowerSheet(),
].map((s) => ({ licence: LICENCE, ...s }));
