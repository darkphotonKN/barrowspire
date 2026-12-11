import { describe, expect, it } from "vitest";
import { HUB_TOWN_GOLDEN } from "@/render/world/hubTownGolden";
import { townOutline } from "@/render/world/hubTown.fixture";
import { HUB_SIZE } from "@/render/world/hubKeepOut";
import type { WallState } from "@/types/gameState";
import { HUB_STASH_CHEST } from "@/render/world/hubStash";
import { TownPlan, townMap } from "./townMap";

// FS-P0HSP §B (I-P0HSP-1): the town's map from a hub state's walls and gates, and the town's size.

/** The town's size, the scene's one hub size (FS-R4MYX R22). */
const TOWN = HUB_SIZE;
/** The town's buildings walled as hub_map.go walls them, each wall with its house's id; partitions and furnishings too. */
const WALLS: WallState[] = HUB_TOWN_GOLDEN.buildings.flatMap((b, i) => {
  const house = `house-${i}`;
  const rects = [
    ...townOutline(b),
    ...b.partitions.map((p) => [p.x, p.y, p.w, p.h] as const),
    ...b.furnishings.map((f) => [f.x, f.y, f.w, f.h] as const),
  ];
  return rects.map(([x, y, width, height], j) => ({
    entity_id: `${house}-wall-${j}`,
    house_id: house,
    position: { x, y },
    width,
    height,
  }));
});
const gate = (destination: string, x: number, y: number) => ({
  entity_id: `${destination}-gate`,
  destination: destination as "spire",
  position: { x, y },
  range: 80,
});
const GATES = [gate("spire", 1000, 50), gate("fen", 40, 580), gate("meadows", 1960, 360), gate("dev_test_room", 120, 900)];

describe("townMap (FS-P0HSP §B, I-P0HSP-1)", () => {
  it("should change its key only with what it draws: the same state twice, one key", () => {
    const a = townMap({ walls: WALLS, gates: GATES }, TOWN);
    const b = townMap({ walls: [...WALLS], gates: [...GATES] }, TOWN);
    expect(a.key).toBe(b.key);
    expect(townMap({ walls: WALLS.slice(1), gates: GATES }, TOWN).key).not.toBe(a.key);
    expect(townMap({ walls: WALLS, gates: GATES.slice(1) }, TOWN).key).not.toBe(a.key);
  });
});

// FS-P0HSP §C (I-P0HSP-2): the town's map marks.
describe("townMap marks (FS-P0HSP §C, I-P0HSP-2)", () => {
  const npc = (entity_id: string, fn: string, x: number, y: number) => ({
    entity_id,
    name: entity_id,
    function: fn as "",
    position: { x, y },
  });
  const ELDER = npc("elder", "storyteller", 1140, 680);
  const QUARTERMASTER = npc("quartermaster", "storekeeper", 1280, 270);
  const RESIDENT = npc("resident", "", 600, 700);
  const NPCS = [ELDER, QUARTERMASTER, RESIDENT];

  it("should mark the Spire's gate a tower, every other gate a teleport, the stash a chest and the Quartermaster a bag (§C.14)", () => {
    const { marks } = townMap({ walls: WALLS, gates: GATES, npcs: NPCS }, TOWN);
    expect(marks).toEqual([
      { kind: "tower", at: { x: 1000, y: 50 } },
      { kind: "teleport", at: { x: 40, y: 580 } },
      { kind: "teleport", at: { x: 1960, y: 360 } },
      { kind: "teleport", at: { x: 120, y: 900 } },
      { kind: "chest", at: HUB_STASH_CHEST.at },
      { kind: "bag", at: { x: 1280, y: 270 } },
    ]);
  });

  // Nick, 2026-11-12: "只是講故事的 NPC 不需要在地圖上標"
  it("should mark nothing for the Elder: a storyteller only tells a story, and is no lozenge either (§C.14, §C.15)", () => {
    const { marks } = townMap({ walls: WALLS, gates: [], npcs: [ELDER] }, TOWN);
    expect(marks).toEqual([{ kind: "chest", at: HUB_STASH_CHEST.at }]);
    expect(marks.some((m) => m.at.x === 1140 && m.at.y === 680)).toBe(false);
  });

  // FS-S7HGK §E R18: the notice board has no glyph, as the Elder has none
  it("should mark nothing for the notice board", () => {
    const board = npc("board", "notice_board", 1125, 555);
    const { marks } = townMap({ walls: WALLS, gates: [], npcs: [board] }, TOWN);
    expect(marks).toEqual([{ kind: "chest", at: HUB_STASH_CHEST.at }]);
  });

  it("should mark nothing for an ambient resident, and a lozenge for a function the client has no glyph for (§C.14, §C.15)", () => {
    const { marks } = townMap({ walls: WALLS, gates: [], npcs: [RESIDENT, npc("smith", "smith", 1600, 200)] }, TOWN);
    expect(marks).toEqual([
      { kind: "chest", at: HUB_STASH_CHEST.at },
      { kind: "lozenge", at: { x: 1600, y: 200 } },
    ]);
  });

  it("should keep its key while only the residents walk, and change it when a function NPC or a gate does (§C.20)", () => {
    const key = townMap({ walls: WALLS, gates: GATES, npcs: NPCS }, TOWN).key;
    const walked = townMap({ walls: WALLS, gates: GATES, npcs: [ELDER, QUARTERMASTER, { ...RESIDENT, position: { x: 900, y: 650 } }] }, TOWN).key;
    expect(walked).toBe(key);
    const moved = townMap({ walls: WALLS, gates: GATES, npcs: [ELDER, { ...QUARTERMASTER, position: { x: 1290, y: 270 } }, RESIDENT] }, TOWN).key;
    expect(moved).not.toBe(key);
    expect(townMap({ walls: WALLS, gates: GATES, npcs: [ELDER, RESIDENT] }, TOWN).key).not.toBe(key);
  });
});

// FS-P0HSP §C.20 (review round 1): the town's plan built only when what it is built from changes,
// so the 30 Hz hub states of an unchanged town cost nothing but a short key.
describe("TownPlan (FS-P0HSP §A.4, §C.20)", () => {
  const npc = (entity_id: string, fn: string, x: number, y: number) => ({ entity_id, name: entity_id, function: fn as "", position: { x, y } });
  const QUARTERMASTER = npc("quartermaster", "storekeeper", 1280, 270);
  const ELDER = npc("elder", "storyteller", 1140, 680);
  const resident = (x: number) => npc("resident", "", x, 700);
  /** A hub state's town as a fresh broadcast parses it: new arrays and objects, the same content. */
  const broadcast = (npcs = [QUARTERMASTER, ELDER, resident(600)]) => ({
    walls: WALLS.map((w) => ({ ...w, position: { ...w.position } })),
    gates: GATES.map((g) => ({ ...g, position: { ...g.position } })),
    npcs: npcs.map((n) => ({ ...n, position: { ...n.position } })),
  });

  it("should build the town's map as townMap does", () => {
    const town = broadcast();
    const plan = new TownPlan(TOWN).of(town);
    const built = townMap(town, TOWN);
    expect(plan.key).toBe(built.key);
    expect(plan.marks).toEqual(built.marks);
    expect(plan.lines).toEqual(built.lines);
  });

  it("should hand back the plan it built, building nothing, while the town is unchanged state after state", () => {
    const plans = new TownPlan(TOWN);
    const first = plans.of(broadcast());
    expect(plans.of(broadcast())).toBe(first);
    // the same arrays again: not even a key to read
    const same = broadcast();
    const again = plans.of(same);
    expect(plans.of(same)).toBe(again);
    expect(again).toBe(first);
  });

  it("should build nothing while only the residents walk, or the Elder, who has no mark", () => {
    const plans = new TownPlan(TOWN);
    const first = plans.of(broadcast());
    expect(plans.of(broadcast([QUARTERMASTER, { ...ELDER, position: { x: 1150, y: 690 } }, resident(900)]))).toBe(first);
  });

  it("should build anew when the walls, a gate or a marked NPC change", () => {
    const plans = new TownPlan(TOWN);
    const first = plans.of(broadcast());
    const fewer = plans.of({ ...broadcast(), walls: WALLS.slice(1) });
    expect(fewer).not.toBe(first);
    expect(fewer.key).toBe(townMap({ ...broadcast(), walls: WALLS.slice(1) }, TOWN).key);
    const gateless = plans.of({ ...broadcast(), gates: GATES.slice(1) });
    expect(gateless).not.toBe(fewer);
    const moved = plans.of(broadcast([{ ...QUARTERMASTER, position: { x: 1290, y: 270 } }, ELDER]));
    expect(moved).not.toBe(gateless);
    expect(moved.marks.find((m) => m.kind === "bag")!.at).toEqual({ x: 1290, y: 270 });
  });
});
