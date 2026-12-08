import { describe, expect, it } from "vitest";
import type { PlayerState } from "@/types/gameState";
import { STATUS_MARK_LINES, statusMarkRects, statusMarks } from "./statusMarks";

const me = (over: Partial<PlayerState> = {}) =>
  ({ id: "p1", entity_id: "e1", username: "Wenna", class: "warrior", position: { x: 1, y: 2 }, escape: false, current_health: 80, max_health: 100, ...over }) as PlayerState;

// FS-5FZ4J §J R55 (I-5FZ4J-11): the Blessing as a small status mark beside the player's own health bar
describe("the player's status marks (FS-5FZ4J §J R55)", () => {
  it("should mark the Blessing while blessed, and nothing without it", () => {
    expect(statusMarks({ world_type: "run", current_player: me({ blessed: true }) })).toEqual(["blessed"]);
    expect(statusMarks({ world_type: "run", current_player: me() })).toEqual([]);
  });

  // FS-4EC7Z §G R34 (I-4EC7Z-6)
  it("should mark Contract Settled while the player holds it, after the Blessing", () => {
    expect(statusMarks({ world_type: "run", current_player: me({ contract_settled: true }) })).toEqual(["contract_settled"]);
    expect(statusMarks({ world_type: "run", current_player: me({ blessed: true, contract_settled: true }) })).toEqual(["blessed", "contract_settled"]);
    expect(STATUS_MARK_LINES.contract_settled).toEqual(expect.any(String));
  });

  it("should mark nothing in the hub, before the player's first state, or out of the delve", () => {
    expect(statusMarks({ world_type: "hub", current_player: me({ blessed: true }) })).toEqual([]);
    expect(statusMarks({ world_type: "run", current_player: null })).toEqual([]);
    expect(statusMarks({ world_type: "run", current_player: me({ blessed: true, escape: true }) })).toEqual([]);
    expect(statusMarks({ world_type: "run", current_player: me({ blessed: true, current_health: 0 }) })).toEqual([]);
    expect(statusMarks({ world_type: "run", current_player: me({ contract_settled: true, current_health: 0 }) })).toEqual([]);
  });

  it("should lay several marks in a row, left to right, apart", () => {
    const [a, b] = statusMarkRects({ x: 200, y: 20 }, 2);
    expect(b.y).toBe(a.y);
    expect(b.x).toBeGreaterThan(a.x + a.width);
  });
});
