import { describe, expect, it } from "vitest";
import type { FieldId } from "@/assets/types/client";
import type { GateState } from "@/types/gameState";
import { gateKind, gateRoads, gateSign, type GateKind } from "./fieldGates";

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
  it.each<[string, FieldId, GateState["destination"], string | undefined]>([
    ["the road home", "gentle_meadows", "hub", "The road home"],
    ["a road to another outdoor field", "gentle_meadows", "forlorn_fen", "The Forlorn Fen"],
    ["a road back the other way", "forlorn_fen", "gentle_meadows", "Gentle Meadows"],
    // the Meadows' east gate and the Road's west gate, one pair (FS-X2F2H R89; FS-W7RM2 §F R33)
    ["the Meadows' east gate", "gentle_meadows", "wayfarers_road", "The Wayfarers' Road"],
    ["the Road's west gate", "wayfarers_road", "gentle_meadows", "Gentle Meadows"],
    // the Road's south gate and the Sands' north gate, one pair (FS-RSRDG §E R37)
    ["the Road's south gate", "wayfarers_road", "ashmar_sands", "The Ashmar Sands"],
    ["the Sands' north gate", "ashmar_sands", "wayfarers_road", "The Wayfarers' Road"],
    // the Road's north gate and the Barrens' south gate, one pair (FS-94CK3 §A, §J R49)
    ["the Road's north gate", "wayfarers_road", "greywold_barrens", "The Greywold Barrens"],
    ["the Barrens' south gate", "greywold_barrens", "wayfarers_road", "The Wayfarers' Road"],
    // the castle's great door at the gatehouse's foot: a door, so no signpost (FS-94CK3 §E R23)
    ["the castle door", "greywold_barrens", CASTLE_HALL, undefined],
    ["a door down into an interior", "dev_test_room", "dev_cellar_1", undefined],
    ["a door up out of an interior", "dev_cellar_1", "dev_test_room", undefined],
    ["stairs between two interiors", "dev_cellar_1", "dev_cellar_2", undefined],
    ["the road home from an interior", "dev_cellar_1", "hub", undefined],
  ])("should sign %s", (_what, here, destination, words) => {
    expect(gateSign(here, gateTo(destination))).toBe(words);
  });

  it("should name a gate to a field this client does not know by nothing, never its id", () => {
    expect(gateSign("gentle_meadows", gateTo("tomb_veiled_queen" as GateState["destination"]))).toBeUndefined();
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
