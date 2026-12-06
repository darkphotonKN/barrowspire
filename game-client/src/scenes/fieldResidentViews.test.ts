import { describe, expect, it, vi } from "vitest";
import type { Facing8, Point } from "@/render/iso";
import type { NPCState } from "@/types/gameState";
import type { ShownDialogue } from "@/ui/uiBridge";
import { FieldResidentViews, RESIDENT_REACH, type ResidentStage } from "./fieldResidentViews";

// FS-6J5F3 §B R14, R15, R18, §F R38: a field's residents drawn as the state sends them, talked to the
// Elder's way with nothing sent, turned to the player while their card is open, and the card closed
// by a hit, a fall, the resident leaving the state or the world.

const mosswick = (x = 500, y = 500): NPCState => ({
  entity_id: "npc-1",
  name: "Old Mosswick",
  function: "",
  appearance: "hermit",
  position: { x, y },
});

function residents() {
  const placed: { npc: NPCState; facing: Facing8; alpha?: number; turned: Point[]; destroyed: boolean; shown: boolean }[] = [];
  const stage: ResidentStage = {
    place: (npc, facing, alpha) => {
      const figure = { npc, facing, alpha, turned: [] as Point[], destroyed: false, shown: true };
      placed.push(figure);
      return {
        parts: [{ x: npc.position.x, y: npc.position.y, visible: true, parentContainer: null }],
        body: () => ({ texture: { key: "folk_resident_trousers" }, frame: { name: 0 } }),
        show: (_at, toward) => void figure.turned.push(toward),
        setVisible: (visible) => void (figure.shown = visible),
        destroy: () => {
          figure.destroyed = true;
        },
      };
    },
  };
  const shown: (ShownDialogue | null)[] = [];
  const ui = {
    showDialogue: (d: ShownDialogue) => void shown.push(d),
    closeDialogue: () => void shown.push(null),
    play: vi.fn(),
  };
  const views = new FieldResidentViews(stage, () => ui);
  return { views, placed, shown, ui };
}

describe("FieldResidentViews (FS-6J5F3 §B)", () => {
  it("should draw each resident once, facing its table's way, and drop one no longer sent", () => {
    const { views, placed } = residents();
    views.sync([mosswick()]);
    views.sync([mosswick()]);
    expect(placed).toHaveLength(1);
    expect(placed[0].facing).toBe("s");

    views.sync([]);
    expect(placed[0].destroyed).toBe(true);
    expect(views.nearest({ x: 500, y: 500 })).toBeUndefined();
  });

  // FS-94CK3 §I R48: the Gatewarden's shade drawn at his table's alpha; a resident with none, as baked
  it("should draw each resident at its table's alpha, and one with none unset", () => {
    const { views, placed } = residents();
    views.sync([mosswick(), { ...mosswick(900, 500), entity_id: "npc-2", name: "Gatewarden", appearance: "gatewarden" }]);
    expect(placed.map((p) => [p.npc.name, p.alpha])).toEqual([
      ["Old Mosswick", undefined],
      ["Gatewarden", 0.7],
    ]);
  });

  it("should hide a resident, plate and all, where the hide rule says, and stand it among a building's occupants (§C R22)", () => {
    const { views, placed } = residents();
    views.sync([mosswick(500, 500), { ...mosswick(900, 500), entity_id: "npc-2", name: "Other" }]);

    views.hideWhere((at) => at.x === 500);

    expect(placed.map((p) => p.shown)).toEqual([false, true]);
    expect([...views.standing()].map((o) => o.at)).toEqual([
      { x: 500, y: 500 },
      { x: 900, y: 500 },
    ]);
  });

  it("should be nearest only within talk range", () => {
    const { views } = residents();
    views.sync([mosswick()]);
    expect(views.nearest({ x: 500 + RESIDENT_REACH, y: 500 })?.name).toBe("Old Mosswick");
    expect(views.nearest({ x: 500 + RESIDENT_REACH + 1, y: 500 })).toBeUndefined();
  });

  it("should open the telling at its first passage every time, with dialog_open, the bust from the figure", () => {
    const { views, shown, ui } = residents();
    views.sync([mosswick()]);
    const him = views.nearest({ x: 520, y: 500 })!;

    views.talk(him);
    expect(views.talking).toBe(true);
    expect(ui.play).toHaveBeenCalledWith("dialog_open");
    expect(shown[0]?.speaker).toEqual({
      name: "Old Mosswick",
      role: "Hermit of the Meadows",
      portrait: { texture: "folk_resident_trousers", frame: 0 },
    });
    expect(shown[0]?.text).toMatch(/^You've the town on your boots/);

    views.pick("on");
    views.pick("farewell");
    expect(views.talking).toBe(false);
    views.talk(him);
    expect(shown.at(-1)?.text).toMatch(/^You've the town on your boots/);
  });

  it("should give a resident with no lines a nod and Farewell", () => {
    const { views, shown } = residents();
    views.sync([{ ...mosswick(), name: "A Stranger" }]);
    views.talk(views.nearest({ x: 500, y: 500 })!);
    expect(shown[0]?.text).toBe("They nod, and say nothing.");
    expect(shown[0]?.options.map((o) => o.id)).toEqual(["farewell"]);
  });

  it("should turn the resident spoken to toward the player while the card is open, and back after", () => {
    const { views, placed } = residents();
    views.sync([mosswick()]);
    const player = { x: 560, y: 500 };

    views.frame(0, 16, player);
    expect(placed[0].turned.at(-1)?.y).toBeGreaterThan(0); // its own facing, south

    views.talk(views.nearest(player)!);
    views.frame(16, 16, player);
    expect(placed[0].turned.at(-1)).toEqual({ x: 60, y: 0 });

    views.dismiss();
    views.frame(32, 16, player);
    expect(placed[0].turned.at(-1)?.x).toBeCloseTo(0);
    expect(placed[0].turned.at(-1)?.y).toBeGreaterThan(0);
  });

  it("should close the card on a health drop, a fall, the resident leaving the state and the world, never on a heal", () => {
    const talkingAt = (health: number) => {
      const r = residents();
      r.views.sync([mosswick()]);
      r.views.follow({ health, fallen: false });
      r.views.talk(r.views.nearest({ x: 500, y: 500 })!);
      return r;
    };

    const healed = talkingAt(50);
    healed.views.follow({ health: 60, fallen: false });
    expect(healed.views.talking).toBe(true);
    healed.views.follow({ health: 59, fallen: false });
    expect(healed.views.talking).toBe(false);
    expect(healed.shown.at(-1)).toBeNull();

    const fell = talkingAt(50);
    fell.views.follow({ health: 50, fallen: true });
    expect(fell.views.talking).toBe(false);

    const gone = talkingAt(50);
    gone.views.sync([]);
    expect(gone.views.talking).toBe(false);
    expect(gone.shown.at(-1)).toBeNull();

    const left = talkingAt(50);
    left.views.release();
    expect(left.views.talking).toBe(false);
    expect(left.placed[0].destroyed).toBe(true);
    expect(left.shown.at(-1)).toBeNull();
  });
});
