import { describe, expect, it } from "vitest";
import { worldToScreen } from "@/render/iso/projection";
import type { ResourceState } from "@/types/gameState";
import { swordArc } from "./cut";
import {
  ARMED_GLINT_MS,
  RIPOSTE_SHAPE,
  RiposteFx,
  glintAt,
  riposteArmed,
  type RiposteGraphics,
  type RiposteScene,
} from "./riposte";

const me = { x: 300, y: 200 };

interface Drawn {
  calls: { method: string; args: unknown[] }[];
  destroyed: number;
  last(method: string): unknown[] | undefined;
}

function fake() {
  const made: Drawn[] = [];
  const tweens: Record<string, unknown>[] = [];
  const scene: RiposteScene = {
    add: {
      graphics: () => {
        const d: Drawn = {
          calls: [],
          destroyed: 0,
          last: (method) => [...d.calls].reverse().find((c) => c.method === method)?.args,
        };
        made.push(d);
        const record =
          (method: string) =>
          (...args: unknown[]) => {
            d.calls.push({ method, args });
            return g;
          };
        const g: RiposteGraphics = {
          fillStyle: record("fillStyle"),
          fillPoints: record("fillPoints"),
          lineStyle: record("lineStyle"),
          strokePoints: record("strokePoints"),
          lineBetween: record("lineBetween"),
          setPosition: record("setPosition"),
          setDepth: record("setDepth"),
          destroy: () => {
            d.destroyed++;
          },
        };
        return g;
      },
    },
    tweens: { add: (config) => tweens.push(config as Record<string, unknown>) },
  };
  const live = () => made.filter((d) => d.destroyed === 0);
  const fx = new RiposteFx(scene);
  return { fx, made, live, tweens };
}

const charges = (current: number, kind: ResourceState["kind"] = "parry_charges") => ({
  resource: { kind, current, max: 3, ability_cost: 0 },
});

describe("riposteArmed (FS-MAMHR §E.23, §G.33)", () => {
  it("should be armed when the latest state shows 3 parry charges", () => {
    expect(riposteArmed(charges(3))).toBe(true);
  });

  it.each([0, 1, 2])("should not be armed at %i parry charges", (n) => {
    expect(riposteArmed(charges(n))).toBe(false);
  });

  it.each([
    ["stamina at 3 (another class's pool)", charges(3, "stamina")],
    ["mana at 3", charges(3, "mana")],
    ["no resource on the wire", {}],
    ["no state", undefined],
    ["out of the delve's state", null],
  ])("should not be armed with %s", (_, me) => {
    expect(riposteArmed(me)).toBe(false);
  });
});

describe("riposteArmed for a Duelist (FS-E1ZDG §I R32, §L R45)", () => {
  const duelist = (n: number) => ({ ...charges(n), specialization: "duelist" });

  it.each([2, 3])("should be armed at %i parry charges", (n) => {
    expect(riposteArmed(duelist(n))).toBe(true);
  });

  it.each([0, 1])("should not be armed at %i parry charges", (n) => {
    expect(riposteArmed(duelist(n))).toBe(false);
  });

  it("should still need 3 for an unspecialized merc", () => {
    expect(riposteArmed(charges(2))).toBe(false);
    expect(riposteArmed({ ...charges(2), specialization: undefined })).toBe(false);
  });

  it("should not arm another class's pool at 2", () => {
    expect(riposteArmed({ ...charges(2, "stamina"), specialization: "duelist" })).toBe(false);
  });
});

describe("riposteArmed for a Sellsword (FS-E1ZDG §J R33, §L R45)", () => {
  const sellsword = (n: number) => ({
    resource: { kind: "parry_charges" as const, current: n, max: 5, ability_cost: 0 },
    specialization: "sellsword",
  });

  it.each([0, 2, 3, 4, 5])("should never be armed, at %i parry charges", (n) => {
    expect(riposteArmed(sellsword(n))).toBe(false);
  });
});

describe("RiposteFx riposte slice (FS-MAMHR §G.33)", () => {
  it("should lay the wide band on the ground toward the cursor, projected", () => {
    const f = fake();
    const toward = { x: 400, y: 260 };
    f.fx.play(me, toward);
    expect(f.made).toHaveLength(1);
    const projected = swordArc(me, toward, RIPOSTE_SHAPE).map((p) => worldToScreen(p.x, p.y));
    expect(f.made[0].last("fillPoints")?.[0]).toEqual(projected);
  });

  it("should fade out, then go", () => {
    const f = fake();
    f.fx.play(me, { x: 400, y: 200 });
    expect(f.tweens).toHaveLength(1);
    expect(f.live()).toHaveLength(1);
    (f.tweens[0].onComplete as () => void)();
    expect(f.live()).toHaveLength(0);
  });

  it("should take a live slice down with the run, and stay down when its fade completes after", () => {
    const f = fake();
    f.fx.play(me, { x: 400, y: 200 });
    f.fx.forget();
    expect(f.live()).toHaveLength(0);
    expect(() => (f.tweens[0].onComplete as () => void)()).not.toThrow();
    f.fx.forget();
    expect(f.made[0].destroyed).toBeGreaterThanOrEqual(1);
  });
});

describe("RiposteFx armed tell (FS-MAMHR §G.34)", () => {
  it("should show the tell while the latest state shows 3 parry charges", () => {
    const f = fake();
    f.fx.sync(charges(3), 0);
    expect(f.fx.armedShown).toBe(true);
    expect(f.live().length).toBeGreaterThan(0);
  });

  it("should clear the tell when the count drops, and raise it again at 3", () => {
    const f = fake();
    f.fx.sync(charges(3), 0);
    f.fx.sync(charges(0), 16);
    expect(f.fx.armedShown).toBe(false);
    expect(f.live()).toHaveLength(0);
    f.fx.sync(charges(3), 32);
    expect(f.fx.armedShown).toBe(true);
  });

  it("should not draw the tell twice while the count holds at 3", () => {
    const f = fake();
    f.fx.sync(charges(3), 0);
    const n = f.made.length;
    f.fx.sync(charges(3), 16);
    expect(f.made).toHaveLength(n);
  });

  it.each([
    ["below 3 parry charges", charges(2)],
    ["another class at 3 of its pool", charges(3, "stamina")],
    ["no resource on the wire", {}],
  ])("should draw nothing %s", (_, state) => {
    const f = fake();
    f.fx.sync(state, 0);
    f.fx.follow(me, 0);
    expect(f.made).toHaveLength(0);
  });

  it("should show a Duelist's tell at 2 parry charges, and clear it at 1 (FS-E1ZDG §L R45)", () => {
    const f = fake();
    f.fx.sync({ ...charges(2), specialization: "duelist" }, 0);
    expect(f.fx.armedShown).toBe(true);
    f.fx.sync({ ...charges(1), specialization: "duelist" }, 16);
    expect(f.fx.armedShown).toBe(false);
  });

  it("should never show a Sellsword's tell, even at 5 parry charges (FS-E1ZDG §L R45)", () => {
    const f = fake();
    f.fx.sync({ resource: { kind: "parry_charges", current: 5, max: 5, ability_cost: 0 }, specialization: "sellsword" }, 0);
    expect(f.fx.armedShown).toBe(false);
    expect(f.made).toHaveLength(0);
  });

  it("should take the tell down when the merc is gone from the state (escaped)", () => {
    const f = fake();
    f.fx.sync(charges(3), 0);
    f.fx.sync(null, 16);
    expect(f.fx.armedShown).toBe(false);
  });

  it("should run the glint along the blade, hilt to point, and again", () => {
    const hilt = glintAt(0);
    const mid = glintAt(ARMED_GLINT_MS / 2);
    const point = glintAt(ARMED_GLINT_MS - 1);
    expect(mid).not.toEqual(hilt);
    expect(point.y).toBeGreaterThan(mid.y); // the point is carried low
    expect(glintAt(ARMED_GLINT_MS)).toEqual(hilt);
  });

  it("should move the glint frame to frame while the tell is up", () => {
    const f = fake();
    f.fx.sync(charges(3), 1000);
    f.fx.follow(me, 1000);
    const at = () => f.live().map((d) => d.last("setPosition"));
    const before = at();
    f.fx.follow(me, 1000 + ARMED_GLINT_MS / 2);
    expect(at()).not.toEqual(before);
  });

  it("should take the tell down with the run, and raise it afresh from the next state", () => {
    const f = fake();
    f.fx.sync(charges(3), 0);
    f.fx.forget();
    expect(f.live()).toHaveLength(0);
    expect(f.fx.armedShown).toBe(false);
    f.fx.sync(charges(3), 16);
    expect(f.fx.armedShown).toBe(true);
  });
});
