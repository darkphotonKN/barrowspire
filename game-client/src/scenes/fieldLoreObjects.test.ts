import { describe, expect, it, vi } from "vitest";
import { ActionType } from "@/assets/types/client";
import type { SealPieceState } from "@/types/gameState";
import { fieldLoreOf, UNKNOWN_LORE, type LoreLook } from "@/ui/fieldLore";
import { FieldLoreObjects, LORE_REACH, READING_WINDOW_MS } from "./fieldLoreObjects";

// FS-6J5F3 §A R6-R10: a field's lore objects drawn as their looks, read with E, answered as lore lines.

const piece = (id: string, x: number, y: number, key?: string, kind = "lore_object"): SealPieceState => ({
  entity_id: id,
  kind,
  position: { x, y },
  cell: { x: 0, y: 0 },
  active: false,
  ...(key === undefined ? {} : { key }),
});

function lore() {
  const placed: { look: LoreLook; at: { x: number; y: number }; destroyed: boolean; shown: boolean }[] = [];
  const port = { send: vi.fn(), say: vi.fn() };
  let clock = 0;
  const objects = new FieldLoreObjects(
    {
      place: (look, at) => {
        const drawn = { look, at, destroyed: false, shown: true };
        placed.push(drawn);
        return {
          parts: [{ ...at, visible: true, parentContainer: null }],
          setVisible: (visible) => void (drawn.shown = visible),
          destroy: () => (drawn.destroyed = true),
        };
      },
    },
    port,
    () => clock,
  );
  return { objects, placed, port, tick: (ms: number) => (clock += ms) };
}

describe("FieldLoreObjects", () => {
  it("should draw each lore object as its table look, a key it does not know as a headstone, and nothing else sent (R6)", () => {
    const { objects, placed } = lore();
    objects.sync([
      piece("grave", 100, 100, "meadows_shepherd_grave"),
      piece("odd", 300, 100, "some_new_key"),
      piece("shrine", 500, 100, undefined, "shrine"),
    ]);

    expect(placed.map((p) => p.look)).toEqual([fieldLoreOf("meadows_shepherd_grave").look, UNKNOWN_LORE.look]);
    expect(placed[0].at).toEqual({ x: 100, y: 100 });
  });

  it("should keep one drawn while it is sent, and drop one no longer sent (R10)", () => {
    const { objects, placed } = lore();
    objects.sync([piece("grave", 100, 100, "meadows_shepherd_grave")]);
    objects.sync([piece("grave", 100, 100, "meadows_shepherd_grave")]);
    expect(placed).toHaveLength(1);

    objects.sync([]);
    expect(placed[0].destroyed).toBe(true);
    expect(objects.nearest({ x: 100, y: 100 })).toBeUndefined();
  });

  it("should hide a lore object where the hide rule says, and stand it among a building's occupants (§C R22)", () => {
    const { objects, placed } = lore();
    objects.sync([piece("grave", 100, 100, "meadows_shepherd_grave"), piece("stone", 300, 100, "meadows_boundary_stone_north")]);

    objects.hideWhere((at) => at.x === 100);

    expect(placed.map((p) => p.shown)).toEqual([false, true]);
    expect([...objects.standing()].map((o) => o.at)).toEqual([
      { x: 100, y: 100 },
      { x: 300, y: 100 },
    ]);
  });

  it("should reach only the nearest lore object within its range (R7)", () => {
    const { objects } = lore();
    objects.sync([piece("near", 140, 100, "a"), piece("nearer", 120, 100, "b")]);

    expect(objects.nearest({ x: 100, y: 100 })?.entity_id).toBe("nearer");
    expect(objects.nearest({ x: 100 - LORE_REACH, y: 100 })).toBeUndefined();
  });

  it("should read by sending one interact with its id, and say its reply's line (R7, R8)", () => {
    const { objects, port } = lore();
    const grave = piece("grave", 100, 100, "meadows_shepherd_grave");
    objects.sync([grave]);

    objects.read(grave);
    expect(port.send).toHaveBeenCalledTimes(1);
    expect(port.send).toHaveBeenCalledWith(ActionType.Interact, { entity_id: "grave" });

    expect(objects.replied({ success: true, message: "", reason: "lore_object", key: "meadows_shepherd_grave" })).toBe(true);
    expect(port.say).toHaveBeenCalledWith(fieldLoreOf("meadows_shepherd_grave").line);
  });

  it("should say an out-of-reach reply to a reading as the barrow's too-far line, and to nothing else (R8)", () => {
    const { objects, port, tick } = lore();
    const grave = piece("grave", 100, 100, "meadows_shepherd_grave");
    objects.sync([grave]);
    const tooFar = { success: false, message: "too far away to interact", reason: "too_far" };

    // a chest's too_far, with no reading waiting, is not the lore objects' to say
    expect(objects.replied(tooFar)).toBe(false);

    objects.read(grave);
    expect(objects.replied(tooFar)).toBe(true);
    expect(port.say).toHaveBeenLastCalledWith({ text: "Out of reach. Come closer.", tone: "lore" });

    // a reading answered is answered once; one not answered in its window is let go
    expect(objects.replied(tooFar)).toBe(false);
    objects.read(grave);
    tick(READING_WINDOW_MS + 1);
    expect(objects.replied(tooFar)).toBe(false);
  });

  it("should let everything go with the visit", () => {
    const { objects, placed } = lore();
    objects.sync([piece("grave", 100, 100, "meadows_shepherd_grave")]);
    objects.release();
    expect(placed[0].destroyed).toBe(true);
  });
});
