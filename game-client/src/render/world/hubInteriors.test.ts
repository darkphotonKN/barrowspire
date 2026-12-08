import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { Facing8 } from "@/render/iso/facing";
import { worldToScreen, type Rect } from "@/render/iso/projection";
import type { WallState } from "@/types/gameState";
import { housesFrom, insideHouse, type House } from "./houses";
import {
  HUB_FIXED_RESIDENTS,
  HUB_FURNISHINGS,
  HUB_INDOOR_DRESSING,
  HUB_CHAPEL,
  furnishingOf,
  isBellTower,
  isChapel,
  isFurnishing,
  isInn,
  townHouseLook,
  isPartition,
  partitionInside,
  placeholderWarning,
  residentFacing,
  splitBellTower,
  splitFurnishings,
  type IndoorSpot,
} from "./hubInteriors";
import { eastDoorWalls } from "./eastDoor.fixture";
import { HUB_GRAVEYARD } from "./hubGraveyard";
import { buildingAt, hidden } from "./indoors";
import { TOWN_WALL_THICK, townDoorGap, townDoorStrip, townOutline, townWalls } from "./hubTown.fixture";
import { HUB_TOWN_GOLDEN, type TownRect } from "./hubTownGolden";
import { planGables } from "./roofs";

/**
 * The town's buildings and furnishings, from the golden of
 * game-server/game-service/internal/game/hub_map.go (hubBuildings): walled 20 thick as
 * addHubBuilding does, the wall on its door face cut in two around its door gap (hubTown.fixture.ts;
 * FS-R4MYX R6), each furnishing a wall carrying its building's house id (FS-B0H2D R1–R3, R9, R10,
 * R12), and the Inn's partition as hub_map.go walls it, north edge to south edge either side of
 * its door gap. In hub_map.go's order: the Inn, the Quartermaster's store, the smithy, the chapel.
 */
const rect4 = ({ x, y, w, h }: TownRect): [number, number, number, number] => [x, y, w, h];
const BUILDINGS = HUB_TOWN_GOLDEN.buildings.map(rect4);
const THICK = TOWN_WALL_THICK;

const wall = (id: string, house: string, [x, y, w, h]: number[]): WallState => ({
  entity_id: id,
  house_id: house,
  position: { x, y },
  width: w,
  height: h,
});
const BUILDING_WALLS: WallState[] = HUB_TOWN_GOLDEN.buildings.flatMap((b, i) =>
  townOutline(b).map((r, k) => wall(`b${i}w${k}`, `b${i}`, r)),
);
const PARTITION_WALLS: WallState[] = HUB_TOWN_GOLDEN.buildings.flatMap((b, i) =>
  b.partitions.map((p, k) => wall(`b${i}p${k}`, `b${i}`, rect4(p))),
);
const FURNISHING_WALLS: WallState[] = HUB_TOWN_GOLDEN.buildings.flatMap((b, i) =>
  b.furnishings.map((f, k) => wall(`b${i}f${k}`, `b${i}`, rect4(f))),
);
const WALLS = [...BUILDING_WALLS, ...PARTITION_WALLS, ...FURNISHING_WALLS];
const HOUSES = housesFrom(WALLS);
const houseOf = (w: WallState): House => HOUSES.find((h) => h.id === w.house_id)!;

const rectOf = (w: WallState): Rect => ({ x: w.position.x, y: w.position.y, width: w.width, height: w.height });
const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const footprint = (s: IndoorSpot): Rect => ({
  x: s.at.x - s.size[0] / 2,
  y: s.at.y - s.size[1] / 2,
  width: s.size[0],
  height: s.size[1],
});

describe("isFurnishing (FS-B0H2D R19)", () => {
  it("should call every building wall a wall, every furnishing a furnishing, and no partition one", () => {
    const misread = [
      ...BUILDING_WALLS.filter((w) => isFurnishing(w, houseOf(w))),
      ...FURNISHING_WALLS.filter((w) => !isFurnishing(w, houseOf(w))),
      ...PARTITION_WALLS.filter((w) => isFurnishing(w, houseOf(w))),
    ].map((w) => w.entity_id);
    expect(misread).toEqual([]);
  });

  it("should split the broadcast walls into building walls, partitions and furnishings", () => {
    const { building, partitions, furnishings } = splitFurnishings(WALLS);
    expect(building.map((w) => w.entity_id)).toEqual(BUILDING_WALLS.map((w) => w.entity_id));
    expect(partitions.map((w) => w.entity_id)).toEqual(PARTITION_WALLS.map((w) => w.entity_id));
    expect(furnishings.map((w) => w.entity_id)).toEqual(FURNISHING_WALLS.map((w) => w.entity_id));
  });

  it("should leave a wall with no house among the building walls", () => {
    const loose = { entity_id: "x", position: { x: 0, y: 0 }, width: 10, height: 10 };
    expect(splitFurnishings([loose]).building).toEqual([loose]);
  });
});

describe("the Inn's partition (hub_map.go hubPartition)", () => {
  it("should call each partition segment a partition, and no building or furnishing wall one", () => {
    const misread = [
      ...PARTITION_WALLS.filter((w) => !isPartition(w, houseOf(w))),
      ...[...BUILDING_WALLS, ...FURNISHING_WALLS].filter((w) => isPartition(w, houseOf(w))),
    ].map((w) => w.entity_id);
    expect(misread).toEqual([]);
  });

  it("should tell a partition across the room along x from the walls round it", () => {
    const house: House = { id: "h", x: 0, y: 0, width: 300, height: 240 };
    expect(isPartition(wall("p", "h", [0, 100, 125, 20]), house)).toBe(true);
    expect(isPartition(wall("s", "h", [0, 220, 125, 20]), house)).toBe(false);
  });

  it("should draw each segment inside the room only, trimmed to the inner faces of the walls it meets", () => {
    const inn = houseOf(PARTITION_WALLS[0]);
    const inside = PARTITION_WALLS.map((w) => partitionInside(w, inn));
    // the door gap between them is the server's: as wide as the Inn's street gap, centred on the
    // Inn's depth (y 230–310, ADR-0073 Decision 3)
    expect(inside[1].position.y - (inside[0].position.y + inside[0].height)).toBe(
      HUB_TOWN_GOLDEN.buildings[0].doorGap.w,
    );
    // trimming keeps the wall it came from
    expect(inside.map((w) => w.entity_id)).toEqual(PARTITION_WALLS.map((w) => w.entity_id));
  });
});

describe("HUB_INN, the Inn's footprint (hub_map.go hubBuildings)", () => {
  it("should know the Inn among the houses the walls build, and only the Inn", () => {
    expect(HOUSES.map(isInn)).toEqual(HUB_TOWN_GOLDEN.buildings.map((b) => b.name === "Inn"));
  });
});

describe("HUB_CHAPEL, the chapel's footprint (hub_map.go hubBuildings; FS-R4MYX R2–R4, R21)", () => {
  const chapel = HUB_TOWN_GOLDEN.buildings.find((b) => b.name === "Chapel")!;

  it("should know the chapel among the houses the walls build, and only the chapel", () => {
    expect(HOUSES.map(isChapel)).toEqual(HUB_TOWN_GOLDEN.buildings.map((b) => b.name === "Chapel"));
  });

  it("should wall the chapel by its east door face, as the server cuts an east door (FS-R4MYX R6)", () => {
    expect(chapel.doorFace).toBe("east");
    const rects = (ws: readonly WallState[]) => ws.map((w) => [w.position.x, w.position.y, w.width, w.height]);
    expect(townOutline(chapel)).toEqual(rects(eastDoorWalls(chapel.x, chapel.y, chapel.w, chapel.h, "chapel")));
  });
});

describe("HUB_BELL_TOWER, the bell tower's rect (hub_map.go hubBellTower; FS-R4MYX T6, T9, T10)", () => {
  const { x, y, w, h } = HUB_TOWN_GOLDEN.bellTower;
  const tower = wall("tower", "tower-own-id", [x, y, w, h]);
  const TOWN_AND_TOWER = [...BUILDING_WALLS, tower];

  it("should tell the tower's wall by its rect, and no other wall of the town", () => {
    expect(isBellTower(tower)).toBe(true);
    expect(BUILDING_WALLS.filter(isBellTower)).toEqual([]);
    expect(isBellTower(wall("near", "x", [x + 1, y, w, h]))).toBe(false);
    expect(isBellTower(wall("smaller", "x", [x, y, w - 10, h]))).toBe(false);
    expect(townWalls().filter(isBellTower)).toHaveLength(1);
  });

  it("should take the tower's wall out of the walls houses are built from, so it makes no house", () => {
    const { tower: found, rest } = splitBellTower(TOWN_AND_TOWER);
    expect(found).toBe(tower);
    expect(rest).toEqual(BUILDING_WALLS);
    expect(housesFrom(rest).map((house) => house.id)).toEqual(HOUSES.map((house) => house.id));
    // left in, its lone house id would build a fifth house
    expect(housesFrom(TOWN_AND_TOWER)).toHaveLength(HOUSES.length + 1);
  });

  it("should find no tower in a state without one, and leave its walls as they came", () => {
    expect(splitBellTower(BUILDING_WALLS)).toEqual({ tower: undefined, rest: BUILDING_WALLS });
  });
});

describe("townHouseLook, how each town building is built", () => {
  describe("the chapel (FS-R4MYX R23, R42)", () => {
    const chapel = () => HOUSES.find(isChapel)!;

    it("should leave no other house a plain end (§Change: the bell tower, T16)", () => {
      for (const house of HOUSES.filter((h) => !isChapel(h))) {
        const look = townHouseLook(house);
        expect(look.roof.plainGables ?? []).toEqual([]);
        expect(planGables(house, 20, look.roof.prefix, look.roof.plainGables)).toEqual(planGables(house, 20, look.roof.prefix));
      }
    });

    it("should fix kinds on the chapel's walls, and on no other house's (FS-R4MYX §Change: windows match, W1, W7)", () => {
      expect(townHouseLook(chapel()).fixed).toBeDefined();
      for (const house of HOUSES.filter((h) => !isChapel(h))) expect(townHouseLook(house).fixed, house.id).toBeUndefined();
    });
  });
});

describe("HUB_FURNISHINGS, the client's mirror of the furnishings (FS-B0H2D R19, R23)", () => {
  it("should name a prop for every furnishing the server stands, by its rect", () => {
    for (const w of FURNISHING_WALLS) expect(furnishingOf(w), w.entity_id).toBeDefined();
    expect(HUB_FURNISHINGS).toHaveLength(FURNISHING_WALLS.length);
  });

  it("should stand the chapel's pews and altar inside the chapel (FS-R4MYX R12, R21)", () => {
    const inChapel = HUB_FURNISHINGS.filter((f) => f.kind === "pew" || f.kind === "altar");
    expect(inChapel.length).toBeGreaterThan(0);
    for (const f of inChapel) expect(insideHouse({ x: f.rect.x, y: f.rect.y }, { id: "", ...HUB_CHAPEL })).toBe(true);
  });

  it("should know no furnishing on a rect the mirror lacks", () => {
    expect(furnishingOf(wall("z", "b0", [600, 200, 33, 33]))).toBeUndefined();
  });
});

describe("placeholderWarning (FS-B0H2D R19)", () => {
  it("should warn once per rect, however often the room is drawn", () => {
    const unmirrored = wall("z", "b0", [600, 200, 33, 33]);
    const warn = vi.fn();
    const warnFor = placeholderWarning(warn);
    warnFor(unmirrored);
    warnFor({ ...unmirrored, entity_id: "z2" });
    expect(warn).toHaveBeenCalledOnce();
    warnFor(wall("y", "b0", [610, 200, 33, 33]));
    expect(warn).toHaveBeenCalledTimes(2);
  });
});

describe("the chapel's people under its roof (FS-R4MYX R19, R20, R25)", () => {
  const chapel = HOUSES.find((h) => h.x === HUB_CHAPEL.x && h.y === HUB_CHAPEL.y)!;
  const MOURNERS = ["Keener", "Widower", "Veteran"];
  const at = (name: string) => HUB_FIXED_RESIDENTS.find((r) => r.name === name)!.at;

  it("should stand exactly the three mourners outdoors, every other fixed resident in a building", () => {
    const outdoors = HUB_FIXED_RESIDENTS.filter((r) => !buildingAt(r.at, HOUSES)).map((r) => r.name);
    expect(outdoors).toEqual(MOURNERS);
  });

  it("should hide the Confessor with the chapel's roof on, and show them with the player inside", () => {
    expect(buildingAt(at("Confessor"), HOUSES)).toBe(chapel);
    expect(hidden(at("Confessor"), HOUSES, undefined)).toBe(true);
    expect(hidden(at("Confessor"), HOUSES, chapel)).toBe(false);
  });

  it("should never hide any mourner under a roof: shown from the street", () => {
    expect(MOURNERS.filter((name) => hidden(at(name), HOUSES, undefined))).toEqual([]);
  });
});

describe("indoor dressing (FS-B0H2D R15)", () => {
  const spots = HUB_INDOOR_DRESSING.map((s, i) => [`${s.sheet}#${i}`, s] as const);
  const inner = (h: House): Rect => ({
    x: h.x + THICK,
    y: h.y + THICK,
    width: h.width - 2 * THICK,
    height: h.height - 2 * THICK,
  });
  const homeOf = (s: IndoorSpot) => HOUSES.find((h) => insideHouse(s.at, h));
  const INN = HOUSES[0];
  /** The partition's west face: the great hall is west of it, the taproom east of its east face. */
  const PARTITION_X = PARTITION_WALLS[0].position.x;
  const inGreatHall = (s: IndoorSpot) => insideHouse(s.at, INN) && s.at.x < PARTITION_X;
  const inTaproom = (s: IndoorSpot) => insideHouse(s.at, INN) && s.at.x > PARTITION_X + THICK;

  it("should stand every dressing piece inside a house's inner area", () => {
    const outside = spots.filter(([, s]) => {
      const home = homeOf(s);
      if (!home) return true;
      const f = footprint(s);
      const room = inner(home);
      return !(f.x >= room.x && f.y >= room.y && f.x + f.width <= room.x + room.width && f.y + f.height <= room.y + room.height);
    });
    expect(outside.map(([n]) => n)).toEqual([]);
  });

  it("should keep every dressing piece off the partition, and off every furnishing unless it lies flat (FS-R4MYX R14)", () => {
    const clashes = spots.flatMap(([n, s]) =>
      [...(s.flat ? [] : FURNISHING_WALLS), ...PARTITION_WALLS].filter((w) => overlaps(footprint(s), rectOf(w))).map((w) => `${n} on ${w.entity_id}`),
    );
    expect(clashes).toEqual([]);
  });

  it("should keep every dressing piece off its door's threshold (FS-R4MYX R10)", () => {
    const strips = HUB_TOWN_GOLDEN.buildings.map(townDoorGap).map((gap) => {
      const [x, y, width, height] = townDoorStrip(gap, 80, "inside");
      return { x, y, width, height };
    });
    const clashes = spots.filter(([, s]) => strips.some((r) => overlaps(footprint(s), r))).map(([n]) => n);
    expect(clashes).toEqual([]);
  });

  describe("the crucifix and the murals behind the Confessor (FS-R4MYX §Change: windows match, W12)", () => {
    const chapel = HOUSES.find((h) => h.x === HUB_CHAPEL.x && h.y === HUB_CHAPEL.y)!;
    const [crucifix] = HUB_INDOOR_DRESSING.filter((s) => s.sheet === "chapel_crucifix");
    const murals = HUB_INDOOR_DRESSING.filter((s) => s.sheet === "chapel_mural");
    const hung = [crucifix, ...murals];

    it("should hang the crucifix and both murals on the west wall's inner face, none overlapping another", () => {
      for (const s of hung) {
        expect(homeOf(s)).toBe(chapel);
        const f = footprint(s);
        expect(f.y).toBeGreaterThanOrEqual(1320);
        expect(f.y + f.height).toBeLessThanOrEqual(1720);
      }
      for (const [i, a] of hung.entries())
        for (const b of hung.slice(i + 1)) expect(overlaps(footprint(a), footprint(b)), `${a.sheet} ${b.sheet}`).toBe(false);
    });

    it("should keep every frame of the three clear of the candelabra's and the lectern's on screen, as drawn", () => {
      const manifest = JSON.parse(readFileSync(new URL("../../../public/art/manifest.json", import.meta.url), "utf8")) as {
        sheets: Record<string, { frameWidth: number; frameHeight: number; anchor: { x: number; y: number } }>;
      };
      /** A sheet's frame on screen, drawn at its point by its anchor, as addProp draws it. */
      const frame = (s: IndoorSpot): Rect => {
        const sheet = manifest.sheets[s.sheet];
        expect(sheet, s.sheet).toBeDefined();
        const at = worldToScreen(s.at.x, s.at.y);
        return {
          x: at.x - sheet.anchor.x * sheet.frameWidth,
          y: at.y - sheet.anchor.y * sheet.frameHeight,
          width: sheet.frameWidth,
          height: sheet.frameHeight,
        };
      };
      const standing = HUB_INDOOR_DRESSING.filter((s) => (s.sheet === "candelabra" || s.sheet === "lectern") && homeOf(s) === chapel);
      expect(standing).toHaveLength(3);
      for (const a of hung)
        for (const b of standing) expect(overlaps(frame(a), frame(b)), `${a.sheet}#${a.index ?? 0} over ${b.sheet} at ${b.at.x}, ${b.at.y}`).toBe(false);
    });
  });

  it("should keep the chapel's dais under the altar, and its standing dressing off the altar and the pews", () => {
    const inChapel = HUB_INDOOR_DRESSING.filter((s) => insideHouse(s.at, { id: "", ...HUB_CHAPEL }));
    const dais = inChapel.find((s) => s.sheet === "dais")!;
    const altar = HUB_FURNISHINGS.find((f) => f.kind === "altar")!;
    expect(overlaps(footprint(dais), altar.rect)).toBe(true);
    const clashes = inChapel
      .filter((s) => s !== dais)
      .flatMap((s) => HUB_FURNISHINGS.filter((f) => overlaps(footprint(s), f.rect)).map((f) => `${s.sheet} on ${f.kind}`));
    expect(clashes).toEqual([]);
  });

  it("should dress every house: the Inn's two rooms, the store's shelves, the smithy's anvil", () => {
    const sheetsIn = (i: number) => {
      const [x, y, width, height] = BUILDINGS[i];
      return HUB_INDOOR_DRESSING.filter((s) => insideHouse(s.at, { id: "", x, y, width, height })).map((s) => s.sheet);
    };
    expect(sheetsIn(1)).toEqual(expect.arrayContaining(["shelf", "crate", "barrel"]));
    expect(sheetsIn(2)).toEqual(expect.arrayContaining(["anvil"]));
    // the old Inn's lone hearth is the great hall's furnishing now
    expect(sheetsIn(0)).not.toContain("inn_hearth");
  });

  it("should furnish the taproom: stools at its tables and bar, kegs, chests and lanterns, and every Inn piece in one room or the other", () => {
    const taproom = HUB_INDOOR_DRESSING.filter(inTaproom).map((s) => s.sheet);
    expect(taproom).toEqual(expect.arrayContaining(["stool", "keg", "hall_chest", "lantern"]));
    expect(taproom).not.toContain("hall_chair");
    const inn = HUB_INDOOR_DRESSING.filter((s) => insideHouse(s.at, INN));
    expect(inn.every((s) => inGreatHall(s) || inTaproom(s))).toBe(true);
  });

  it("should lay every rug in an aisle clear of the chairs", () => {
    const rugs = HUB_INDOOR_DRESSING.filter((s) => s.sheet === "rug");
    expect(rugs.length).toBeGreaterThan(0);
    const chairs = HUB_INDOOR_DRESSING.filter((s) => s.sheet === "hall_chair");
    for (const rug of rugs) for (const c of chairs) expect(overlaps(footprint(rug), footprint(c))).toBe(false);
  });

  it("should seat the long table's chairs each facing it", () => {
    const table = HUB_FURNISHINGS.find((f) => f.kind === "long_table")!.rect;
    const chairs = HUB_INDOOR_DRESSING.filter((s) => s.sheet === "hall_chair");
    const west = chairs.filter((c) => c.at.x < table.x);
    const east = chairs.filter((c) => c.at.x > table.x + table.width);
    expect(west.every((c) => c.animation === "e")).toBe(true);
    expect(east.every((c) => c.animation === "w")).toBe(true);
    for (const c of chairs) {
      expect(c.at.y, `chair at ${c.at.x}, ${c.at.y}`).toBeGreaterThan(table.y);
      expect(c.at.y).toBeLessThan(table.y + table.height);
    }
  });

  /** Hung on a wall, its bracket or frame well above a low wall's top: paintings, the chapel's crucifix and murals, and wall lanterns. */
  const HUNG_SHEETS = ["painting", "chapel_crucifix", "chapel_mural"];
  const wallHung = (d: IndoorSpot) => HUNG_SHEETS.includes(d.sheet) || d.animation === "wall_s" || d.animation === "wall_e";

  it("should hang every west-facing wall piece on its house's full-height west wall, never on the low partition (ADR-0036)", () => {
    const west = HUB_INDOOR_DRESSING.filter((d) => wallHung(d) && (d.animation === "e" || d.animation === "wall_e"));
    expect(west.length).toBeGreaterThan(0);
    for (const s of west) expect(footprint(s).x, `${s.sheet} at ${s.at.x}, ${s.at.y}`).toBeGreaterThanOrEqual(inner(homeOf(s)!).x);
  });

  it("should hang nothing on the partition, which is drawn low: a bracket or frame there would float", () => {
    const nearPartition = (s: IndoorSpot) => {
      const f = footprint(s);
      return f.x <= PARTITION_X + THICK + 13 && f.x + f.width >= PARTITION_X - 13;
    };
    expect(HUB_INDOOR_DRESSING.filter(wallHung).filter(nearPartition)).toEqual([]);
  });

  it("should light the chapel by its two candelabra only, its furnishings and other dressing unlit (FS-R4MYX R15)", () => {
    const manifest = JSON.parse(readFileSync(new URL("../../../public/art/manifest.json", import.meta.url), "utf8")) as {
      sheets: Record<string, { light?: unknown }>;
    };
    const chapel = { id: "", ...HUB_CHAPEL };
    const chapelSheets = [
      ...HUB_INDOOR_DRESSING.filter((s) => insideHouse(s.at, chapel)).map((s) => s.sheet),
      ...HUB_FURNISHINGS.filter((f) => insideHouse({ x: f.rect.x, y: f.rect.y }, chapel)).map((f) => f.sheet),
    ];
    // the candelabra carry the manifest's light; nothing else in the room may
    expect(manifest.sheets.candelabra?.light).toBeDefined();
    for (const sheet of chapelSheets.filter((x) => !!manifest.sheets[x]?.light)) expect(sheet).toBe("candelabra");
  });

  it("should light the Inn by its hearth, candelabra and lanterns only (as the manifest declares lights)", () => {
    const manifest = JSON.parse(readFileSync(new URL("../../../public/art/manifest.json", import.meta.url), "utf8")) as {
      sheets: Record<string, { light?: unknown }>;
    };
    const lit = (sheet: string) => !!manifest.sheets[sheet]?.light;
    const innSheets = [
      ...HUB_INDOOR_DRESSING.filter((s) => insideHouse(s.at, INN)).map((s) => s.sheet),
      ...HUB_FURNISHINGS.filter((f) => insideHouse({ x: f.rect.x, y: f.rect.y }, INN)).map((f) => f.sheet),
    ];
    for (const sheet of innSheets.filter(lit)) expect(["hall_hearth", "candelabra", "lantern"]).toContain(sheet);
    // the lights themselves are placed, whether or not their sheets are baked yet
    expect(innSheets).toEqual(expect.arrayContaining(["hall_hearth", "candelabra", "lantern"]));
  });
});

describe("fixed residents' facing (FS-B0H2D R25; FS-R4MYX R17, R26)", () => {
  /** A step of 45° in world space, as Facing8 names it. */
  const STEP: Record<Facing8, [number, number]> = {
    n: [0, -1],
    ne: [1, -1],
    e: [1, 0],
    se: [1, 1],
    s: [0, 1],
    sw: [-1, 1],
    w: [-1, 0],
    nw: [-1, -1],
  };
  /** Whether walking `facing` from `at` reaches the rect within `reach` px. */
  const looksAt = (at: { x: number; y: number }, facing: Facing8, r: Rect, reach = 60) => {
    const [dx, dy] = STEP[facing];
    for (let t = 0; t <= reach; t += 1) {
      const p = { x: at.x + dx * t, y: at.y + dy * t };
      if (p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height) return true;
    }
    return false;
  };
  /** The angle, in degrees, between `facing` and the bearing from `at` to the rect's nearest point. */
  const offBearing = (at: { x: number; y: number }, facing: Facing8, r: Rect) => {
    const near = {
      x: Math.min(Math.max(at.x, r.x), r.x + r.width),
      y: Math.min(Math.max(at.y, r.y), r.y + r.height),
    };
    const [dx, dy] = STEP[facing];
    const bearing = Math.atan2(near.y - at.y, near.x - at.x);
    const turned = Math.abs(bearing - Math.atan2(dy, dx)) * (180 / Math.PI);
    return Math.min(turned, 360 - turned);
  };
  /** A grave's head as the graveyard lays it (hubGraveyard.ts): a headstone, or a fresh mound. */
  const GRAVES: Rect[] = HUB_GRAVEYARD.filter((s) => s.sheet === "headstone" || s.sheet === "grave_mound").map((s) => ({
    x: s.at.x - s.r,
    y: s.at.y - s.r,
    width: 2 * s.r,
    height: 2 * s.r,
  }));
  /** A town building's street door: the gap its door face is cut round (the golden's). */
  const DOORS: Rect[] = HUB_TOWN_GOLDEN.buildings.map(({ doorGap: { x, y, w, h } }) => ({ x, y, width: w, height: h }));
  /** What a fixed resident may face: the furnishings of its kind, the graveyard's graves, or a door. */
  const facedBy = (r: (typeof HUB_FIXED_RESIDENTS)[number]): Rect[] =>
    r.faces === "grave"
      ? GRAVES
      : r.faces === "door"
        ? DOORS
        : HUB_FURNISHINGS.filter((f) => f.kind === r.faces).map((f) => f.rect);
  const WORSHIPPERS = ["Penitent", "Chandler", "Goodwife", "Ploughman"];
  const named = (name: string) => HUB_FIXED_RESIDENTS.find((r) => r.name === name)!;

  it("should turn each resident, but the worshippers and the Confessor, to face what they stand at, within arm's reach", () => {
    const off = HUB_FIXED_RESIDENTS.filter((r) => ![...WORSHIPPERS, "Confessor"].includes(r.name)).filter(
      (r) => residentFacing(r.name) !== r.facing || !facedBy(r).some((rect) => looksAt(r.at, r.facing, rect)),
    );
    expect(off.map((r) => r.name)).toEqual([]);
  });

  it("should turn the Penitent west across the nave to the altar (FS-R4MYX R17)", () => {
    const r = named("Penitent");
    expect(residentFacing("Penitent")).toBe("w");
    expect(r.faces).toBe("altar");
    const [altar] = facedBy(r);
    // the altar is ahead of them, not off to the side: within one step of eight of where they face
    expect(offBearing(r.at, "w", altar)).toBeLessThanOrEqual(45);
    expect(altar.x + altar.width).toBeLessThan(r.at.x);
  });

  it("should turn the Confessor east down the aisle to the chapel's door, nothing standing between (FS-R4MYX R17)", () => {
    const r = named("Confessor");
    expect(residentFacing("Confessor")).toBe("e");
    expect(r.faces).toBe("door");
    const chapel = HUB_TOWN_GOLDEN.buildings.find((b) => b.name === "Chapel")!;
    const door = DOORS[HUB_TOWN_GOLDEN.buildings.indexOf(chapel)];
    expect(looksAt(r.at, "e", door, chapel.w)).toBe(true);
    for (const f of HUB_FURNISHINGS.filter((f) => f.rect.x > r.at.x && f.rect.x < door.x))
      expect(r.at.y > f.rect.y && r.at.y < f.rect.y + f.rect.height, `${f.kind} at (${f.rect.x}, ${f.rect.y})`).toBe(false);
  });

  it("should stand the Confessor in front of the dais, not on it or behind the altar (FS-R4MYX R17, owner feedback F2)", () => {
    const r = named("Confessor");
    const dais = HUB_INDOOR_DRESSING.find((s) => s.sheet === "dais")!;
    const daisEast = dais.at.x + dais.size[0] / 2;
    const altar = HUB_FURNISHINGS.find((f) => f.kind === "altar")!;
    expect(r.at.x).toBeGreaterThan(daisEast);
    expect(r.at.x).toBeGreaterThan(altar.rect.x + altar.rect.width);
    expect(Math.abs(r.at.y - dais.at.y)).toBeLessThan(dais.size[1] / 2);
  });

  it("should name each furnishing faced by a kind that is one of its kind in town", () => {
    const kinds = new Set(HUB_FIXED_RESIDENTS.map((r) => r.faces).filter((k) => k !== "grave" && k !== "door"));
    for (const kind of kinds) expect(HUB_FURNISHINGS.filter((f) => f.kind === kind), kind).toHaveLength(1);
  });

  it("should know no facing for a name it has none for, so the default stands", () => {
    expect(residentFacing("Cottar")).toBeUndefined();
  });
});
