import { describe, expect, it } from "vitest";
import { RegionGrid } from "@/render/world/dungeon";
import { Exploration } from "@/render/world/exploration";
import type { ContainerState, FloorRegion, TrapState } from "@/types/gameState";
import type { RevealView } from "./revealTargets";
import { RevealCardTrigger, type RevealCardState } from "./tutorialTriggers";

// FS-PG5A4 §E R31 (I-PG5A4-5): the Left Alt card is due the first time, in a run, a chest the reveal
// would outline or a detected trap is in view by the reveal key's own rule (FS-0CQS4 R34).

const CELL = 80;
const mid = (cx: number, cy: number) => ({ x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL });

const container = (entity_id: string, kind: string, cx: number, cy: number, is_open = false): ContainerState => ({
  container_id: `c-${entity_id}`,
  entity_id,
  kind: kind as ContainerState["kind"],
  position: mid(cx, cy),
  is_open,
  items: [],
});

const trap = (entity_id: string, cx: number, cy: number): TrapState => ({
  entity_id,
  kind: "spikes",
  cell: { x: cx, y: cy },
  armed: true,
  revealed: true,
});

/** Room A (1) over cells 1–4 × 1–4, room B (2) over cells 1–4 × 8–11, no way between them on this map. */
const room = (id: number, x: number, y: number): FloorRegion => ({ id, kind: "room", cells: [{ x, y, w: 4, h: 4 }] });
const grid = new RegionGrid({ width: 8 * CELL, height: 14 * CELL, cell_size: CELL, regions: [room(1, 1, 1), room(2, 1, 8)] });

/** The party's exploration after a member stood at each of `stands` in turn; the last one is where they stand now. */
const exploredFrom = (...stands: [number, number][]) => {
  const seen = new Exploration(grid);
  for (const [cx, cy] of stands) seen.see([mid(cx, cy)]);
  return seen;
};

const view = (seen: Exploration, onCamera: RevealView["onCamera"] = () => true): RevealView => ({
  onCamera,
  regions: { grid, visible: (r) => seen.state(r) === "visible" },
});

const due = (state: RevealCardState, v: RevealView) => new RevealCardTrigger().due(state, v, CELL);

describe("RevealCardTrigger (FS-PG5A4 §E R31)", () => {
  it("should be due for a shut chest in a visible region on the camera, and not once its region is only explored", () => {
    const state = { containers: [container("chest", "chest", 2, 2)] };
    expect(due(state, view(exploredFrom([2, 2])))).toBe(true);
    // the party walked on to room B: room A is explored, no longer visible
    const walkedOn = exploredFrom([2, 2], [2, 9]);
    expect(walkedOn.state(1)).toBe("explored");
    expect(due(state, view(walkedOn))).toBe(false);
  });

  it("should not be due for a chest off the camera, nor on a floor of buildings off the camera", () => {
    const state = { containers: [container("chest", "chest", 2, 2)] };
    expect(due(state, view(exploredFrom([2, 2]), () => false))).toBe(false);
    expect(due(state, { onCamera: () => true })).toBe(true);
    expect(due(state, { onCamera: () => false })).toBe(false);
  });

  it("should be due for a detected trap in view, and not for one in an unexplored region", () => {
    expect(due({ traps: [trap("spikes", 3, 3)] }, view(exploredFrom([2, 2])))).toBe(true);
    expect(due({ traps: [trap("spikes", 3, 9)] }, view(exploredFrom([2, 2])))).toBe(false);
  });

  it("should not be due for a sack, a drop pile, a hidden cache or an open empty chest; a reliquary (a kind drawn as a chest) and an open chest still holding plunder count", () => {
    const seen = exploredFrom([2, 2]);
    const none = [
      container("sack", "sack", 2, 2),
      container("pile", "drop_pile", 2, 2),
      container("cache", "hidden_cache", 2, 2),
      container("emptied", "chest", 2, 2, true),
    ];
    expect(due({ containers: none }, view(seen))).toBe(false);
    expect(due({ containers: [container("reliquary", "reliquary", 2, 2)] }, view(seen))).toBe(true);
    expect(due({ containers: [{ ...container("looted", "chest", 2, 2, true), currency: { gold: 5 } }] }, view(seen))).toBe(true);
  });

  it("should judge a new state afresh, and the same state as the camera moves", () => {
    const trigger = new RevealCardTrigger();
    const seen = exploredFrom([2, 2]);
    expect(trigger.due({ containers: [] }, view(seen), CELL)).toBe(false);
    expect(trigger.due({ containers: [container("chest", "chest", 2, 2)] }, view(seen), CELL)).toBe(true);
    // the same state, the camera moved off it
    const state = { containers: [container("chest", "chest", 2, 2)] };
    expect(trigger.due(state, view(seen), CELL)).toBe(true);
    expect(trigger.due(state, view(seen, () => false), CELL)).toBe(false);
  });

  it("should re-key what it watches on a floor's regions re-sent: the same state, the chest's region read off the new grid", () => {
    const trigger = new RevealCardTrigger();
    const state = { containers: [container("chest", "chest", 2, 2)] };
    // the re-sent map numbers the rooms the other way round: the chest now stands in region 2
    const resent = new RegionGrid({ width: 8 * CELL, height: 14 * CELL, cell_size: CELL, regions: [room(2, 1, 1), room(1, 1, 8)] });
    const onlyVisible = (g: RegionGrid, region: number): RevealView => ({
      onCamera: () => true,
      regions: { grid: g, visible: (r) => r === region },
    });
    expect(trigger.due(state, onlyVisible(grid, 1), CELL)).toBe(true);
    expect(trigger.due(state, onlyVisible(resent, 2), CELL)).toBe(true);
    expect(trigger.due(state, onlyVisible(resent, 1), CELL)).toBe(false);
  });

  it("should hold nothing of the last state once reset: the same state read afresh", () => {
    const trigger = new RevealCardTrigger();
    const seen = exploredFrom([2, 2]);
    const state: { containers: ContainerState[] } = { containers: [] };
    expect(trigger.due(state, view(seen), CELL)).toBe(false);
    // what it watches is read once a state: the same object, grown, is not read again until a reset
    state.containers.push(container("chest", "chest", 2, 2));
    expect(trigger.due(state, view(seen), CELL)).toBe(false);
    trigger.reset();
    expect(trigger.due(state, view(seen), CELL)).toBe(true);
  });
});
