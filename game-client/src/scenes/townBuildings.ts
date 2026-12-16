/**
 * The town's walk-in buildings as drawn and seen (FS-B0H2D, FS-9PN7X): the one assembly the hub's
 * buildings and a field's huts (FS-6J5F3 §C R19, R22) are drawn through, so a hut draws exactly as a
 * town building does.
 *
 * From the walls a world sent, each house (a house id on its walls, `housesFrom`) is drawn in the look
 * `townHouseLook` names, or the one the world names in its place (a field's huts, FS-R1SG7 §G R33):
 * its outer walls through the building pieces in both looks (ADR-0036), a drawn door in its door
 * gap, the town's dark timber blocks without art; its own wall flames, lit only from
 * inside (§D.6); its baked roof and gables, or the pitched placeholder roof without them, covering the
 * player from outside (§E.1). A partition stands as low interior masonry inside it, a furnishing as its
 * furniture (or a low block), then the indoor dressing the world hands it (the town's spots, a hut's
 * kit): together its room, shown only under its lifted roof, its hearth lights with it (FS-B0H2D
 * R19–R22). The house floors and the walls' shadows go on the world's ground (FS-V8FT3 §F). Then the
 * one building view: the roof lifting while the player is inside, the indoor blackout outside, and the
 * hide rule for what stands in a house (FS-9PN7X §A–§E).
 *
 * Collision is the server's: this is drawing only. A wall of no house is the world's own to draw.
 */

import type * as Phaser from "phaser";
import type { ArtLibrary } from "@/render/art/library";
import { WALL_HEIGHT, addUprightBlock, addWorldPlane, worldDepth } from "@/render/iso";
import type { LightMap, LightSource } from "@/render/lighting";
import {
  BAKE,
  BuildingView,
  PLACEHOLDER_STONE,
  addBuildings,
  addGables,
  addProp,
  addRoof,
  addWalls,
  coverOf,
  doorGaps,
  hasWallArt,
  housesFrom,
  slabCover,
  type BuiltBuilding,
  type BuiltWalls,
  type Cover,
  type GroundLayer,
  type House,
  type Occupant,
  type Scenery,
  type Stamp,
  type Visible,
} from "@/render/world";
import {
  furnishingOf,
  partitionInside,
  splitFurnishings,
  townHouseLook,
  type IndoorSpot,
  type RoofSet,
  type TownHouseLook,
} from "@/render/world/hubInteriors";
import { ROOF_EAVE } from "@/render/world/roofs";
import { INTERIOR_PARTITION, MASONRY_WALLS, type WallSheets } from "@/render/world/walls";
import { buildingWallShadows, shadowsWithin, type GroundShadows } from "@/render/world/wallShadows";
import type { WallState } from "@/types/gameState";
import { shade } from "@/utils/canvasPalette";
import { BARROW_HEX } from "@/utils/theme";

/** A town wall's placeholder block without art: dark timber, as the pre-art town was drawn. */
export const TIMBER_PLACEHOLDER = {
  top: BARROW_HEX.barrowDeep,
  south: shade(BARROW_HEX.barrowDeep, 0.3),
  east: shade(BARROW_HEX.barrowDeep, 0.5),
  edge: { width: 2, color: BARROW_HEX.barrowBrown, alpha: 0.8 },
};
/** A rug lies on the boards, under everyone standing on it. */
export const FLOOR_DECAL_DEPTH = 1;
/** A furnishing's placeholder block without its prop: low, so it never reads as a wall. */
const FURNISHING_PLACEHOLDER_HEIGHT = 8;
/** A partition's placeholder block without the masonry pieces: low interior stone, never wall-high. */
const PARTITION_PLACEHOLDER_HEIGHT = 12;

/** A house's room: what stands in it, shown only while its roof is lifted, and its lights. */
export interface Interior {
  house: House;
  parts: (Stamp & Visible)[];
  lights: { source: LightSource; intensity: number }[];
}

/**
 * A house's roof as drawn, in the roof set its look names (`set`). `baked` is false for the
 * placeholder roof drawn without roof art, which carries no chimney.
 */
export interface DrawnRoof {
  house: House;
  set: RoofSet;
  baked: boolean;
  parts: { setVisible(visible: boolean): unknown }[];
}

/** What the world hands its buildings: its own parts, what else stands in it, and its ground. */
export interface TownBuildingsWorld {
  /** Which world, for the console: "hub", "field". */
  name: string;
  /** The world's size in world px: how far the blackout reaches. */
  size: { width: number; height: number };
  /** The world's seed for its wall pieces (`worldSeed`). */
  seed: number;
  /** The world's cover list: the roofs' cover joins it, and the view reads it (the town's chimneys and tower join it too). */
  cover: Cover[];
  /** The world's ground, for the house floors and the walls' shadows; none without ground art. */
  ground?: Pick<GroundLayer, "paint" | "shade">;
  /** Walls of no house the world drew, whose shadows the ground carries with the buildings'. */
  loose?: BuiltWalls | null;
  lightMap?: LightMap;
  /** Where a tall indoor prop fades over the player. */
  occluders?: { add(parts: Phaser.GameObjects.Sprite[]): void };
  /**
   * The look a house is built in, in place of the one `townHouseLook` names: a field's own house look
   * for its huts (FS-R1SG7 §G R33). Absent, or none for a house, it keeps the town's.
   */
  look?(house: House): TownHouseLook | undefined;
  /** The indoor dressing that stands in a building besides its furnishings: the town's spots, a hut's kit. */
  dressing(building: BuiltBuilding): readonly IndoorSpot[];
  /** Says that a furnishing has no mirror entry and stands as a placeholder (FS-B0H2D R19). */
  warnUnmirrored(wall: WallState): void;
  /** The world's own scenery, hidden by footprint while the player is in a house; the roofs join it. */
  scenery(): Iterable<Scenery>;
  /** Whatever stands in the world besides the buildings, for the blackout's mask; the rooms join it. */
  occupants(): Iterable<Occupant>;
  /** What else follows the player's house, after the rooms and their lights (the town's street lamps). */
  onShow?(): void;
}

/** The buildings as drawn and seen. */
export interface TownBuildings {
  /** The one building view: the player's house, the hide rule, the blackout. */
  readonly view: BuildingView;
  readonly houses: readonly House[];
  readonly roofs: DrawnRoof[];
  readonly interiors: Interior[];
  /** Each house's own wall flames, lit only while the player is inside it (§D.6). */
  readonly lights: { house: House; source: LightSource; intensity: number }[];
  /** Each room, its lights and its house's wall flames shown for the player's house, and only it. */
  showInteriors(): void;
}

/**
 * The buildings among `walls`, drawn and set in their building view; none for walls that make no
 * house. A wall of no house is left to the world.
 */
export function townBuildingsOnScene(
  scene: Phaser.Scene,
  art: ArtLibrary,
  walls: readonly WallState[],
  world: TownBuildingsWorld,
): TownBuildings | undefined {
  const houses = housesFrom(walls);
  if (houses.length === 0) return undefined;
  const { building: outer, partitions, furnishings } = splitFurnishings([...walls]);
  let view: BuildingView | undefined;
  const lifted = (house: House) => view?.building?.id === house.id;

  // each house's look, read once: its walls' sheets and its roof set, the world's own where it names
  // one (a drawn building's house is one of these, by id)
  const looks = new Map(houses.map((house) => [house.id, world.look?.(house) ?? townHouseLook(house)]));
  const lookOf = (house: House) => looks.get(house.id)!;
  // each house's walls in the sheets its look names (the Inn's and the chapel's carry no light of their
  // own), and with the kinds it fixes, if any (the chapel's windows, FS-R4MYX W1)
  const bySheets = new Map<WallSheets, WallState[]>();
  for (const house of houses) {
    const { sheets } = lookOf(house);
    bySheets.set(sheets, [...(bySheets.get(sheets) ?? []), ...outer.filter((w) => w.house_id === house.id)]);
  }
  const fixedOf = (house: House) => lookOf(house).fixed;
  const drawn = [...bySheets].map(([sheets, own]) => ({
    sheets,
    buildings: addBuildings(scene, art, own, world.seed, { doors: doorGaps, style: TIMBER_PLACEHOLDER, sheets, fixedOf }),
  }));
  const buildings = drawn.flatMap((d) => d.buildings);
  const lights: TownBuildings["lights"] = [];
  for (const { house, lights: own } of buildings)
    for (const { source } of own) {
      // a house's wall flames are its own: lit, halo and all, only from inside (§D.6)
      lights.push({ house, source, intensity: source.intensity });
      world.lightMap?.add(source, () => lifted(house));
    }

  // Walls carry the building they belong to, so the footprints are reassembled here rather than being
  // a second list to keep in step with the server's. A roof on each: baked slope and ridge pieces
  // sorted by their own footprints (FS-2325V §C.3) closed at both ends by gables (ADR-0036), or
  // without art a placeholder roof on a plane lifted to the wall tops. Either covers the player from
  // outside (§E.1).
  const roofs: DrawnRoof[] = [];
  for (const house of houses) {
    // in the roof set its look names: the chapel's slate, or the town's (FS-R4MYX R23)
    const set = lookOf(house).roof;
    const { prefix } = set;
    const roof = addRoof(scene, art, house, prefix);
    const own = outer.find((w) => w.house_id === house.id);
    const gables = own ? addGables(scene, art, house, Math.min(own.width, own.height), prefix, set.plainGables) : [];
    const top = [...(roof ?? []), ...gables];
    world.cover.push(...top.map(coverOf));
    if (roof) {
      roofs.push({ house, set, baked: true, parts: top });
      continue;
    }
    const slab = placeholderRoof(scene, house);
    const eave = { x: house.x - ROOF_EAVE, y: house.y - ROOF_EAVE, width: house.width + ROOF_EAVE * 2, height: house.height + ROOF_EAVE * 2 };
    world.cover.push(slabCover(slab, eave, WALL_HEIGHT));
    roofs.push({ house, set, baked: false, parts: [slab, ...gables] });
  }

  // each house's room, by its id: a drawn building carries its own copy of its house
  const rooms = new Map<string, Interior>(houses.map((house) => [house.id, { house, parts: [], lights: [] }]));
  const trimmed = partitions.flatMap((wall) => {
    const house = houses.find((h) => h.id === wall.house_id);
    return house ? [{ house, wall: partitionInside(wall, house) }] : [];
  });
  const partition = partitionOnScene(scene, art, trimmed, world.seed, rooms);
  // the houses' floors, and the walls' shadows over them in the same step, from the walls as they were
  // just drawn (FS-V8FT3 §F)
  world.ground?.paint(houses);
  world.ground?.shade(wallShadows(art, world.loose ?? null, drawn, partition, trimmed));
  furnish(scene, art, world, houses, buildings, furnishings, rooms, lifted);
  const interiors = [...rooms.values()];

  const showInteriors = () => {
    for (const { house, parts, lights: own } of interiors) {
      const open = lifted(house);
      parts.forEach((p) => p.setVisible(open));
      own.forEach((l) => (l.source.intensity = open ? l.intensity : 0));
    }
    // the house's own wall flames too (FS-9PN7X §D.6): from outside the room is closed
    for (const l of lights) l.source.intensity = lifted(l.house) ? l.intensity : 0;
  };

  // the dark outside whichever house the player stands in, as tall as the walls drawn (FS-9PN7X §D.2)
  const baked = art.available && art.has("wall_back_plain_x");
  const wallTop = baked ? BAKE.WALL_BACK * BAKE.VPX : WALL_HEIGHT;
  const cover = world.cover;
  view = new BuildingView(scene, {
    blackout: { wallTop: () => wallTop, reach: (world.size.width + world.size.height) * 2 },
    cover: () => cover,
    // the roofs are only ever seen from outside (their own house's is lifted), so they hide by
    // footprint with the world's scenery
    scenery: () => [...roofs.map(({ parts }) => ({ parts })), ...world.scenery()],
    occupants: function* () {
      yield* world.occupants();
      for (const { house, parts } of interiors)
        yield { parts, at: { x: house.x + house.width / 2, y: house.y + house.height / 2 } };
    },
    // the rooms under the roofs and their lights follow the player's house, and whatever else the world's do
    onShow: () => {
      showInteriors();
      world.onShow?.();
    },
  });
  for (const building of buildings) view.set(building);
  showInteriors();
  return { view, houses, roofs, interiors, lights, showInteriors };
}

/**
 * The rooms under the roofs (FS-B0H2D R19–R22): each furnishing as its baked prop on its rect, or a
 * low placeholder block on that rect when the mirror has no entry for it or its sheet is missing
 * (never invisible), then the indoor dressing the world hands each building, skipped where its sheet
 * is missing. Each piece joins its house's room (a partition's already stands in it), which shows
 * only while that roof is lifted; a hearth's, candelabra's, lantern's or forge's light joins it too.
 * Decoration only: collision is the server's.
 */
function furnish(
  scene: Phaser.Scene,
  art: ArtLibrary,
  world: TownBuildingsWorld,
  houses: readonly House[],
  buildings: readonly BuiltBuilding[],
  furnishings: readonly WallState[],
  rooms: Map<string, Interior>,
  lifted: (house: House) => boolean,
): void {
  const prop = (house: House, spot: { sheet: string; at: { x: number; y: number }; index?: number; animation?: string; tall?: boolean; flat?: boolean }) => {
    const room = rooms.get(house.id)!;
    const { sprite, light } = addProp(scene, art, spot.sheet, spot.at, { index: spot.index, animation: spot.animation });
    // a rug lies on the boards, under everyone and everything standing on it
    if (spot.flat) sprite.setDepth(FLOOR_DECAL_DEPTH);
    room.parts.push(sprite);
    if (spot.tall) world.occluders?.add([sprite]);
    if (light) {
      room.lights.push({ source: light, intensity: light.intensity });
      // the flame's halo, like a back wall's flame, is in sight only under a lifted roof
      world.lightMap?.add(light, () => lifted(house));
    }
  };

  for (const wall of furnishings) {
    const house = houses.find((h) => h.id === wall.house_id);
    if (!house) continue;
    const look = furnishingOf(wall);
    if (look && art.has(look.sheet)) {
      const { x, y, width, height } = look.rect;
      prop(house, { ...look, at: { x: x + width / 2, y: y + height / 2 } });
      continue;
    }
    if (!look) world.warnUnmirrored(wall);
    const block = addUprightBlock(
      scene,
      wall.position.x,
      wall.position.y,
      wall.width,
      wall.height,
      {
        top: BARROW_HEX.barrowBrown,
        south: shade(BARROW_HEX.barrowBrown, 0.3),
        east: shade(BARROW_HEX.barrowBrown, 0.5),
        edge: { width: 1, color: BARROW_HEX.barrowDeep, alpha: 0.8 },
      },
      FURNISHING_PLACEHOLDER_HEIGHT,
    );
    rooms.get(house.id)!.parts.push(...block);
  }

  const unbaked: string[] = [];
  for (const building of buildings)
    for (const spot of world.dressing(building)) {
      if (!art.has(spot.sheet)) {
        if (!unbaked.includes(spot.sheet)) unbaked.push(spot.sheet);
        continue;
      }
      prop(building.house, spot);
    }
  if (unbaked.length > 0 && art.available)
    console.warn(`${world.name}: no art for ${unbaked.map((s) => `"${s}"`).join(", ")}; that indoor dressing is not drawn`);
}

/**
 * A house's partition (the Inn's, between its great hall and taproom) as interior masonry: each
 * segment trimmed to inside the walls (`partitionInside`), cut in the tower's low masonry pieces with
 * posts at both jambs of its door gap and no light, or without that art a low stone placeholder block.
 * Never a building wall: it has no exterior look, and joins its house's room, hidden under the roof.
 * The baked pieces as drawn, or null for none or for placeholders.
 */
function partitionOnScene(
  scene: Phaser.Scene,
  art: ArtLibrary,
  inside: readonly { house: House; wall: WallState }[],
  seed: number,
  rooms: Map<string, Interior>,
): BuiltWalls | null {
  if (inside.length === 0) return null;
  const baked = addWalls(scene, art, inside.map((p) => p.wall), seed, MASONRY_WALLS, INTERIOR_PARTITION);
  for (const { house, wall } of inside) {
    const room = rooms.get(house.id)!;
    if (baked) {
      room.parts.push(...(baked.byWall.get(wall.entity_id) ?? []));
      continue;
    }
    const { x, y } = wall.position;
    room.parts.push(...addUprightBlock(scene, x, y, wall.width, wall.height, PLACEHOLDER_STONE, PARTITION_PLACEHOLDER_HEIGHT));
  }
  return baked;
}

/**
 * The walls' shadows the ground carries (FS-V8FT3 §F), cast from the walls as they were drawn, of
 * those drawn baked only: placeholder walls never had one. A wall of no house as drawn, full height
 * (R28); each house by the look each side of its outline is seen in, in its look's sheets (R26, R27);
 * a partition as drawn, low, inside its house (R25). Nothing is cut from them.
 */
function wallShadows(
  art: ArtLibrary,
  loose: BuiltWalls | null,
  drawn: readonly { sheets: WallSheets; buildings: readonly BuiltBuilding[] }[],
  partition: BuiltWalls | null,
  partitions: readonly { house: House; wall: WallState }[],
): GroundShadows {
  const baked = drawn.filter(({ sheets }) => hasWallArt(art, sheets)).flatMap((d) => d.buildings);
  const shapes = buildingWallShadows(baked, loose);
  if (partition)
    for (const house of new Set(partitions.map((p) => p.house))) {
      const own = new Set(partitions.filter((p) => p.house === house).map((p) => p.wall.entity_id));
      const { pieces, posts } = partition.plan;
      const plan = { pieces: pieces.filter((p) => own.has(p.wallId)), posts: posts.filter((p) => own.has(p.wallId)) };
      shapes.push(...shadowsWithin(plan, partition.thickness, house));
    }
  return { shapes, cuts: [] };
}

/** The pre-art roof: two shaded slopes on a plane lifted to the wall tops. */
function placeholderRoof(scene: Phaser.Scene, house: House): Phaser.GameObjects.Container {
  const roofPlane = addWorldPlane(scene, WALL_HEIGHT);
  // sorted by the centre of its footprint: over a player behind the house, under one in front
  roofPlane.root.setDepth(worldDepth(house.x + house.width / 2, house.y + house.height / 2));
  const roof = scene.add.graphics();
  roofPlane.surface.add(roof);
  roofOver(roof, { x: house.x, y: house.y, w: house.width, h: house.height });
  return roofPlane.root;
}

/**
 * Puts a roof on a footprint.
 *
 * Seen from above, a pitched roof is two slopes meeting at a ridge, so it is drawn as two shaded
 * halves either side of a line — lit on the side the torch pool falls from — with the eaves
 * overhanging the walls they sit on.
 */
function roofOver(g: Phaser.GameObjects.Graphics, { x, y, w, h }: { x: number; y: number; w: number; h: number }): void {
  const eave = ROOF_EAVE;
  const left = x - eave;
  const top = y - eave;
  const width = w + eave * 2;
  const height = h + eave * 2;

  // the ridge runs along the longer side
  const alongX = width >= height;
  const ridge = alongX ? top + height / 2 : left + width / 2;

  g.fillStyle(BARROW_HEX.barrowBrown, 1);
  g.fillRect(left, top, width, height);

  // the far slope, in shadow
  g.fillStyle(BARROW_HEX.pitch, 0.28);
  if (alongX) {
    g.fillRect(left, ridge, width, height / 2);
  } else {
    g.fillRect(ridge, top, width / 2, height);
  }

  // thatch: courses running with the pitch, not across it
  g.lineStyle(1, BARROW_HEX.pitch, 0.2);
  const step = 7;
  if (alongX) {
    for (let ly = top + step; ly < top + height; ly += step) {
      g.lineBetween(left, ly, left + width, ly);
    }
  } else {
    for (let lx = left + step; lx < left + width; lx += step) {
      g.lineBetween(lx, top, lx, top + height);
    }
  }

  // the ridge beam, and the eave line all round
  g.lineStyle(3, BARROW_HEX.barrowDeep, 1);
  if (alongX) {
    g.lineBetween(left, ridge, left + width, ridge);
  } else {
    g.lineBetween(ridge, top, ridge, top + height);
  }

  g.lineStyle(2, BARROW_HEX.barrowDeep, 0.9);
  g.strokeRect(left, top, width, height);
}
