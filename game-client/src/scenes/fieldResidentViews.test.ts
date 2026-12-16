import type * as Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import type { Facing8, Point } from "@/render/iso";
import type { NPCState } from "@/types/gameState";
import type { ShownDialogue } from "@/ui/uiBridge";
import type { QuestMarkKind } from "@/render/markers";
import { createQuestStore } from "@/stores/questStore";
import { reachInField } from "./fieldReach";
import type { ArtLibrary } from "@/render/art/library";
import { FieldResidentViews, RESIDENT_REACH, fieldResidentsOnScene, type ResidentStage } from "./fieldResidentViews";
import { questsPort } from "./questPort";

// the folk builder is folkFigure's, tested there: here a body of a known height and a plate that records
// where it is stood, for the scene's stage (FS-R1SG7 §G R31)
const BODY_HEIGHT = 50;
const plates = vi.hoisted(() => [] as { x: number; y: number }[]);
vi.mock("./folkFigure", () => ({
  buildFolkFigure: () => {
    const name = {
      x: 0,
      y: 0,
      height: 10,
      visible: true,
      setPosition(x: number, y: number) {
        name.x = x;
        name.y = y;
        return name;
      },
      setVisible: () => name,
      destroy: () => undefined,
    };
    plates.push(name);
    return { anim: { baked: false }, body: { displayHeight: BODY_HEIGHT }, name };
  },
}));

// FS-6J5F3 §B R14, R15, R18, §F R38: a field's residents drawn as the state sends them, talked to the
// Elder's way with nothing sent, turned to the player while their card is open, and the card closed
// by a hit, a fall, the resident leaving the state or the world.

const mosswick = (x = 500, y = 500): NPCState => ({
  entity_id: "npc-1",
  npc_id: "old_mosswick",
  name: "Old Mosswick",
  function: "",
  appearance: "hermit",
  position: { x, y },
});

function residents() {
  const placed: {
    npc: NPCState;
    facing: Facing8;
    alpha?: number;
    scale?: number;
    turned: Point[];
    destroyed: boolean;
    shown: boolean;
    marks: (QuestMarkKind | null)[];
  }[] = [];
  const stage: ResidentStage = {
    place: (npc, facing, { alpha, scale }) => {
      const figure = { npc, facing, alpha, scale, turned: [] as Point[], destroyed: false, shown: true, marks: [] as (QuestMarkKind | null)[] };
      placed.push(figure);
      return {
        parts: [{ x: npc.position.x, y: npc.position.y, visible: true, parentContainer: null }],
        body: () => ({ texture: { key: "folk_resident_trousers" }, frame: { name: 0 } }),
        show: (_at, toward) => void figure.turned.push(toward),
        setVisible: (visible) => void (figure.shown = visible),
        mark: (kind) => void figure.marks.push(kind),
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
  const store = createQuestStore();
  const send = vi.fn();
  const views = new FieldResidentViews(stage, () => ui, questsPort({ sendMessage: send }, store));
  return { views, placed, shown, ui, store, send };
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

  // FS-R1SG7 §D R19: the town's plaza is close-packed; of two residents in reach, E answers the nearer
  it("should open the nearer one's telling on E with two residents in reach", () => {
    const { views, shown } = residents();
    const tamsa = { ...mosswick(1740, 1200), entity_id: "npc-tamsa", npc_id: "tamsa", name: "Tamsa" };
    const kemmat = { ...mosswick(1700, 1260), entity_id: "npc-kemmat", npc_id: "kemmat", name: "Kemmat" };
    views.sync([tamsa, kemmat]);
    const me = { x: 1720, y: 1240 };
    expect(Math.hypot(me.x - tamsa.position.x, me.y - tamsa.position.y)).toBeLessThanOrEqual(RESIDENT_REACH);

    expect(reachInField(me, { residents: views })).toBe(true);
    expect(shown[0]?.speaker?.name).toBe("Kemmat");

    views.pick("farewell");
    reachInField({ x: 1735, y: 1215 }, { residents: views });
    expect(shown.at(-1)?.speaker?.name).toBe("Tamsa");
  });

  // FS-R1SG7 §G R31, FS-94CK3 §I R48: each resident drawn at its table's scale and alpha, none as baked
  it("should draw Nim small, the Gatewarden faint, and anyone else as baked", () => {
    const { views, placed } = residents();
    views.sync([
      { ...mosswick(500, 500), entity_id: "npc-nim", npc_id: "nim", name: "Nim" },
      { ...mosswick(600, 500), entity_id: "npc-warden", npc_id: "gatewarden", name: "Gatewarden" },
      mosswick(700, 500),
    ]);
    expect(placed.map(({ scale, alpha }) => ({ scale, alpha }))).toEqual([
      { scale: 0.72, alpha: undefined },
      { scale: undefined, alpha: 0.7 },
      { scale: undefined, alpha: undefined },
    ]);
  });

  it("should open the telling at its first passage every time, and close it on farewell", () => {
    const { views, shown } = residents();
    views.sync([mosswick()]);
    const him = views.nearest({ x: 520, y: 500 })!;

    views.talk(him);
    expect(views.talking).toBe(true);
    expect(shown[0]?.speaker?.name).toBe("Old Mosswick");

    views.pick("on");
    views.pick("farewell");
    expect(views.talking).toBe(false);
    views.talk(him);
    expect(shown.at(-1)?.speaker?.name).toBe("Old Mosswick");
  });

  it("should give a resident with no lines a nod and Farewell", () => {
    const { views, shown } = residents();
    views.sync([{ ...mosswick(), name: "A Stranger" }]);
    views.talk(views.nearest({ x: 500, y: 500 })!);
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

  describe("quest marks (FS-VHYYH R54)", () => {
    const list = (available: string[], held: { quest_id: string; state: "in_progress" | "ready_to_turn_in"; progress: number[] }[] = []) => ({
      held,
      available,
      cap: 20,
    });
    // the golden's quests are all the Warden's: a field resident standing in as him
    const warden = (): NPCState => ({ ...mosswick(), npc_id: "warden" });

    it("should mark a resident as it is first drawn, from the quest list as it stands", () => {
      const { views, placed, store } = residents();
      store.getState().apply(list(["thin_the_dead"]));
      views.sync([warden(), { ...mosswick(900, 500), entity_id: "npc-2" }]);
      expect(placed.map((p) => p.marks.at(-1))).toEqual(["available", null]);
    });

    it("should change the marks as the quest list changes, ready over available, none in progress", () => {
      const { views, placed, store } = residents();
      views.sync([warden()]);
      store.getState().apply(list(["thin_the_dead"]));
      expect(placed[0].marks.at(-1)).toBe("available");
      store.getState().apply(list(["a_word_with_the_confessor"], [{ quest_id: "thin_the_dead", state: "ready_to_turn_in", progress: [15] }]));
      expect(placed[0].marks.at(-1)).toBe("ready");
      store.getState().apply(list([], [{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }]));
      expect(placed[0].marks.at(-1)).toBeNull();
    });

    it("should stop following the quest list when the visit is let go", () => {
      const { views, placed, store } = residents();
      views.sync([warden()]);
      views.release();
      const before = placed[0].marks.length;
      store.getState().apply(list(["thin_the_dead"]));
      expect(placed[0].marks).toHaveLength(before);
    });
  });

  describe("quests on the card (FS-VHYYH R55, R56)", () => {
    it("should report no talk as its card opens: only a quest's talk row reports one", () => {
      const { views, send } = residents();
      views.sync([mosswick()]);
      views.talk(views.nearest({ x: 500, y: 500 })!);
      expect(send).not.toHaveBeenCalled();
    });

    it("should report nothing for a resident without an NPC id", () => {
      const { views, send } = residents();
      views.sync([{ ...mosswick(), npc_id: "" }]);
      views.talk(views.nearest({ x: 500, y: 500 })!);
      expect(send).not.toHaveBeenCalled();
    });

    it("should add the resident's quest rows after its own, accept from the card, and let a refusal go as the card closes", () => {
      const { views, shown, store, send } = residents();
      store.getState().apply({ held: [], available: ["thin_the_dead"], cap: 20 });
      views.sync([{ ...mosswick(), npc_id: "warden" }]);
      views.talk(views.nearest({ x: 500, y: 500 })!);
      expect(shown.at(-1)?.options.at(-1)?.id).toBe("quest-thin_the_dead");

      views.pick("quest-thin_the_dead");
      // the offer runs over two pages (R2): Accept waits on the last
      views.pick("on");
      views.pick("accept");
      expect(send).toHaveBeenLastCalledWith("accept_quest", { quest_id: "thin_the_dead" });
      store.getState().refuse({ command: "accept_quest", quest_id: "thin_the_dead", message: "Your quest log is full.", reason: "log_full" });
      expect(views.talking).toBe(true);
      expect(shown.at(-1)?.text).toContain("\nYour quest log is full.\n");

      views.dismiss();
      expect(store.getState().refusal).toBeNull();
    });
  });
});

// FS-R1SG7 §G R31: the field scene's own stage draws a child's figure at its scale, its plate over the
// smaller head; a resident with no scale as baked
describe("fieldResidentsOnScene (FS-R1SG7 §G R31)", () => {
  /** A scene recording each figure's container and plate. */
  function onScene() {
    const containers: { scale: number }[] = [];
    const chain = () => {
      const o: Record<string, unknown> = {};
      for (const m of ["setDepth", "setVisible", "setPosition", "setAlpha", "clear", "destroy"]) o[m] = () => o;
      return o;
    };
    const scene = {
      add: {
        container: () => {
          const c = { ...chain(), scale: 1, setScale: (s: number) => ((c.scale = s), c) };
          containers.push(c);
          return c;
        },
        graphics: chain,
      },
    } as unknown as Phaser.Scene;
    const ui = { showDialogue: vi.fn(), closeDialogue: vi.fn(), play: vi.fn() };
    const views = fieldResidentsOnScene(scene, {} as ArtLibrary, () => ui, questsPort({ sendMessage: vi.fn() }, createQuestStore()));
    return { views, containers };
  }

  it("should scale a child's figure and stand its plate over the scaled head, anyone else as baked", () => {
    plates.length = 0;
    const { views, containers } = onScene();
    const nim = { ...mosswick(500, 500), entity_id: "npc-nim", npc_id: "nim", name: "Nim" };
    views.sync([nim, mosswick(500, 500)]);
    views.frame(0, 16, undefined);

    expect(containers.map((c) => c.scale)).toEqual([0.72, 1]);
    // both stand on one spot: the child's plate stands lower by the height its scale takes off
    const [nimPlate, mosswickPlate] = plates;
    expect(nimPlate.x).toBe(mosswickPlate.x);
    expect(nimPlate.y - mosswickPlate.y).toBeCloseTo(BODY_HEIGHT * (1 - 0.72));
  });
});

