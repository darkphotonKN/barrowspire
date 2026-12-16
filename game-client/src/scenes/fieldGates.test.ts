import { describe, expect, it } from "vitest";
import type { FieldId } from "@/assets/types/client";
import type { GateState } from "@/types/gameState";
import { ROAD_RUN_ON } from "@/render/world/ground";
import { drawnGates, gateKind, gateRoads, gateSign, isHiddenGate, type GateKind } from "./fieldGates";

// FS-JMQ16 §H R33, R37; D2, D16: what a field's gate says on the ground.

/** Castle Varnhold's great hall, a floor the client does not draw yet (FS-94CK3 §F; I-94CK3-11). */
const CASTLE_HALL = "varnhold_hall" as GateState["destination"];

const gateTo = (destination: GateState["destination"]): GateState => ({
  entity_id: `to-${destination}`,
  destination,
  position: { x: 40, y: 300 },
  range: 80,
});

describe("gateSign (FS-JMQ16 §H R33)", () => {
  it("should name a gate to a field this client does not know by nothing, never its id", () => {
    expect(gateSign("gentle_meadows", gateTo("tomb_veiled_queen" as GateState["destination"]))).toBeUndefined();
  });
});

describe("hidden gates (FS-R1SG7 §H R38)", () => {
  it("should hide the Sands' cleft gate to Ain Veshan and no other pair", () => {
    expect(isHiddenGate("ashmar_sands", "ain_veshan")).toBe(true);
    for (const [here, destination] of [
      ["ain_veshan", "ashmar_sands"],
      ["ashmar_sands", "wayfarers_road"],
      ["ashmar_sands", "hub"],
      ["wayfarers_road", "ain_veshan"],
      ["gentle_meadows", "hub"],
    ] as const)
      expect(isHiddenGate(here, destination), `${here} -> ${destination}`).toBe(false);
  });

  it("should draw every gate but a hidden one: no signpost, words, ring or pool for the cleft", () => {
    /** The Sands' gates as the server sends them, the cleft last: looked up by destination, never by place. */
    const north = { ...gateTo("wayfarers_road"), position: { x: 3000, y: 60 } };
    const tomb = { ...gateTo("tomb_veiled_queen" as GateState["destination"]), position: { x: 900, y: 2700 } };
    const cleft = { ...gateTo("ain_veshan"), position: { x: 5240, y: 4140 } };
    expect(drawnGates("ashmar_sands", [north, tomb, cleft])).toEqual([north, tomb]);
    // the town's north gate back is not hidden, nor is any gate elsewhere
    const back = gateTo("ashmar_sands");
    expect(drawnGates("ain_veshan", [back])).toEqual([back]);
    expect(drawnGates("wayfarers_road", [gateTo("ain_veshan")])).toHaveLength(1);
  });
});

describe("gateKind (FS-JMQ16 §H R33; D16)", () => {
  it.each<[string, FieldId, GateState["destination"], GateKind]>([
    ["stairs between two interiors", "dev_cellar_1", "dev_cellar_2", "stairs"],
    ["stairs back up", "dev_cellar_2", "dev_cellar_1", "stairs"],
    ["a door down from the dev room into the cellar", "dev_test_room", "dev_cellar_1", "door"],
    ["a door up out of the cellar", "dev_cellar_1", "dev_test_room", "door"],
    ["a door from an interior to the hub", "dev_cellar_1", "hub", "door"],
    ["the road home", "gentle_meadows", "hub", "road"],
    ["a road between outdoor fields", "gentle_meadows", "forlorn_fen", "road"],
    ["the Barrens' castle door into the great hall", "greywold_barrens", CASTLE_HALL, "door"],
    ["the great hall's door out to the Barrens", "varnhold_hall" as FieldId, "greywold_barrens", "door"],
    ["the Barrens' south gate to the Road", "greywold_barrens", "wayfarers_road", "road"],
  ])("should draw %s as a %s", (_what, here, destination, kind) => {
    expect(gateKind(here, destination)).toBe(kind);
  });
});

describe("gateRoads (FS-X2F2H §Change: A sprawling Meadows R89; FS-KSD6K §Requirements 16)", () => {
  /** The Meadows as the server sends it: the road home mid-west, the gate to the Road mid-east. */
  const MEADOWS = { width: 4000, height: 2600 };
  const at = (destination: GateState["destination"], x: number, y: number): GateState => ({
    ...gateTo(destination),
    position: { x, y },
  });
  const home = at("hub", 40, 1300);
  const east = at("wayfarers_road", 3960, 1300);
  const reaches = (paths: { x: number; y: number; width: number; height: number }[], p: { x: number; y: number }) =>
    paths.some((r) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height);

  it("should lay the road home and the east road, each through its gate and over its own edge", () => {
    const paths = gateRoads("gentle_meadows", [home, east], MEADOWS);

    expect(reaches(paths, home.position)).toBe(true);
    expect(reaches(paths, east.position)).toBe(true);
    expect(Math.min(...paths.map((p) => p.x))).toBeLessThan(0);
    expect(Math.max(...paths.map((p) => p.x + p.width))).toBeGreaterThan(MEADOWS.width);
    expect(reaches(paths, { x: MEADOWS.width / 2, y: 1300 })).toBe(false);
  });

  it("should run each road on past its edge as far as it fades into the wild ground (FS-J08ZC §B R8)", () => {
    const paths = gateRoads("gentle_meadows", [home, east], MEADOWS);

    expect(reaches(paths, { x: -ROAD_RUN_ON, y: 1300 })).toBe(true);
    expect(reaches(paths, { x: MEADOWS.width + ROAD_RUN_ON, y: 1300 })).toBe(true);
  });

  it("should lay the Road's south and north roads, each through its gate and over its own edge (FS-W7RM2 §B R7)", () => {
    const ROAD = { width: 6400, height: 4000 };
    const south = at("ashmar_sands", 5400, 3960);
    // the Barrens' id, which this client does not know yet: the road is laid all the same
    const north = at("greywold_barrens", 3400, 40);

    const paths = gateRoads("wayfarers_road", [south, north], ROAD);

    expect(reaches(paths, south.position)).toBe(true);
    expect(reaches(paths, north.position)).toBe(true);
    expect(Math.max(...paths.map((p) => p.y + p.height))).toBeGreaterThan(ROAD.height);
    expect(Math.min(...paths.map((p) => p.y))).toBeLessThan(0);
    expect(reaches(paths, { x: 3400, y: ROAD.height / 2 })).toBe(false);
  });

  it("should lay no road through the Sands' north gate: nothing marks a path in the Sands (FS-RSRDG §A R3)", () => {
    expect(gateRoads("ashmar_sands", [at("wayfarers_road", 3000, 60)], { width: 6000, height: 4800 })).toEqual([]);
  });

  it("should lay the Barrens' south road through its gate and over the south edge, and none through the castle door", () => {
    const BARRENS = { width: 5600, height: 4800 };
    const south = at("wayfarers_road", 2800, 4760);
    const door = at(CASTLE_HALL, 2800, 2700);

    const paths = gateRoads("greywold_barrens", [door, south], BARRENS);

    expect(paths).toEqual(gateRoads("greywold_barrens", [south], BARRENS));
    expect(reaches(paths, south.position)).toBe(true);
    expect(Math.max(...paths.map((p) => p.y + p.height))).toBeGreaterThan(BARRENS.height);
  });

  it("should lay no road for a door or stairs", () => {
    expect(gateRoads("dev_test_room", [at("dev_cellar_1", 500, 40)], MEADOWS)).toEqual([]);
    expect(gateRoads("dev_cellar_1", [at("dev_cellar_2", 500, 40)], MEADOWS)).toEqual([]);
  });
});
