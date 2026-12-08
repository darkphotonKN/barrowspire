import { describe, expect, it, vi } from "vitest";
import type { Point } from "@/render/iso/projection";
import { fakeArt, fakeLights } from "./fakeScene";
import type { EffectsScene, FxArt } from "./runtime";
import { HEAL_LOOK, ShimmerFx } from "./shimmer";

// FS-KZC92 §A, §B, §D: the granted base, against a fake scene, as the parry tests do.

interface Obj {
  kind: "image" | "container";
  args: unknown[];
  destroyed: boolean;
  /** The last arguments of each method called on it. */
  calls: Record<string, unknown[]>;
  children: Obj[];
}

interface Tween {
  config: Record<string, unknown>;
  stopped: boolean;
}

interface Timer {
  delay: number;
  removed: boolean;
  fire(): void;
}

const CHAINED = [
  "setOrigin",
  "setTint",
  "setAlpha",
  "setScale",
  "setRotation",
  "setDepth",
  "setPosition",
  "setBlendMode",
  "setVisible",
];

function stage() {
  const made: Obj[] = [];
  const tweens: Tween[] = [];
  const timers: Timer[] = [];
  const handles = new Map<unknown, Obj>();

  const obj = (kind: Obj["kind"], args: unknown[]) => {
    const record: Obj = {
      kind,
      args,
      destroyed: false,
      calls: {},
      children: [],
    };
    made.push(record);
    const o: Record<string, unknown> = {
      destroy: () => {
        record.destroyed = true;
        for (const c of record.children) c.destroyed = true;
      },
      add: (child: unknown) => {
        const list = Array.isArray(child) ? child : [child];
        for (const c of list) record.children.push(handles.get(c) as Obj);
        return o;
      },
    };
    for (const m of CHAINED)
      o[m] = (...a: unknown[]) => {
        record.calls[m] = a;
        return o;
      };
    handles.set(o, record);
    return o;
  };

  const scene = {
    add: {
      image: (...a: unknown[]) => obj("image", a),
      container: (...a: unknown[]) => obj("container", a),
      particles: () => {
        throw new Error("a shimmer emits no particles");
      },
    },
    tweens: {
      add: (config: Record<string, unknown>) => {
        const t: Tween = { config, stopped: false };
        tweens.push(t);
        return {
          stop: () => {
            t.stopped = true;
          },
        };
      },
    },
    time: {
      delayedCall: (delay: number, fire: () => void) => {
        const t = { delay, fire, removed: false };
        timers.push(t);
        return {
          remove: () => {
            t.removed = true;
          },
        };
      },
    },
  };

  const lights = fakeLights();
  const frameOf = (o: Obj) => String(o.args[3] ?? "");
  const images = (sheet: string) =>
    made.filter(
      (o) => o.kind === "image" && frameOf(o).startsWith(`${sheet}/`),
    );
  /** The glint containers: each holds one fx_glint and its fx_mote core. */
  const glints = () =>
    made.filter(
      (o) =>
        o.kind === "container" &&
        o.children.some((c) => frameOf(c).startsWith("fx_glint/")),
    );
  const targetOf = (t: Tween) => handles.get(t.config.targets);

  return {
    scene: scene as unknown as EffectsScene,
    made,
    tweens,
    timers,
    lights,
    images,
    glints,
    targetOf,
    live: () => made.filter((m) => !m.destroyed),
  };
}

/** A small seeded generator, so a test sees a spread of values and not one pinned point. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const AT: Point = { x: 300, y: 220 };
const quiet = { warn: () => {} };

function shimmer(
  opts: {
    random?: () => number;
    art?: FxArt;
    logger?: { warn: () => void };
  } = {},
) {
  const s = stage();
  const fx = new ShimmerFx(s.scene, opts.art ?? fakeArt, s.lights.lights, {
    random: opts.random ?? seeded(7),
    logger: opts.logger ?? quiet,
  });
  return { ...s, fx };
}

/** The glint's offset from the feet, in screen px: its position inside its layer. */

describe("ShimmerFx granted base (FS-KZC92 §B)", () => {
  it("should never shrink a scale nor yoyo one, and ease only in the allowlist (R9, FS-KYPQ9 §B.3, §B.4)", () => {
    const { fx, tweens } = shimmer();
    fx.playGranted(HEAL_LOOK, 80);
    expect(tweens.length).toBeGreaterThan(0);
    for (const t of tweens) {
      expect(String(t.config.ease)).toMatch(/^(Linear|(Sine|Quad|Cubic)\.(easeIn|easeOut|easeInOut))$/);
      const scale = t.config.scale as { from: number; to: number } | undefined;
      if (!scale) continue;
      expect(scale.to).toBeGreaterThanOrEqual(scale.from);
      expect(t.config.yoyo).toBeFalsy();
    }
  });

  it("should take every object and its light down when its end timer fires (R12)", () => {
    const { fx, timers, live, lights, tweens } = shimmer();
    fx.playGranted(HEAL_LOOK, 80);

    expect(timers).toHaveLength(1);
    timers[0].fire();
    expect(live()).toEqual([]);
    expect(lights.alive()).toEqual([]);
    expect(tweens.every((t) => t.stopped)).toBe(true);
    expect(fx.playing).toBe(0);
  });
});

describe("ShimmerFx follow, stacking and teardown (FS-KZC92 §D)", () => {
  it.each([
    ["granted", (fx: ShimmerFx) => fx.playGranted(HEAL_LOOK, 80)],
    ["invoked", (fx: ShimmerFx) => fx.playInvoked(HEAL_LOOK, 80)],
  ])(
    "should show nothing of a %s shimmer until the figure is first drawn, then all of it (Edge States)",
    (_base, play) => {
      const { fx, made, tweens } = shimmer();
      play(fx);
      // the tweens run a while before any follow: no glint or mote may wink in at the origin
      for (const t of tweens) (t.config.onUpdate as (() => void) | undefined)?.();
      const roots = made.filter((o) => !made.some((p) => p.children.includes(o)));
      expect(roots.length).toBeGreaterThan(0);
      for (const r of roots) expect(r.calls.setVisible).toEqual([false]);

      fx.follow(AT);
      for (const r of roots) expect(r.calls.setVisible).toEqual([true]);
    },
  );

  it("should show a shimmer started after the figure was drawn at once", () => {
    const { fx, made } = shimmer();
    fx.follow(AT);
    fx.playInvoked(HEAL_LOOK, 80);
    for (const o of made) expect(o.calls.setVisible ?? [true]).toEqual([true]);
  });

  it("should play two shimmers started together, both in full, and lose them one at a time", () => {
    const { fx, timers, lights, live } = shimmer();
    fx.playGranted(HEAL_LOOK, 80);
    fx.playGranted(HEAL_LOOK, 80);
    expect(lights.alive()).toHaveLength(2);
    expect(fx.playing).toBe(2);

    timers[0].fire();
    expect(fx.playing).toBe(1);
    expect(lights.alive()).toHaveLength(1);

    timers[1].fire();
    expect(live()).toEqual([]);
  });

  it("should take every live shimmer down at once on forget (R26)", () => {
    const { fx, timers, lights, live, tweens } = shimmer();
    fx.follow(AT);
    fx.playGranted(HEAL_LOOK, 80);
    fx.playGranted(HEAL_LOOK, 80);
    fx.forget();

    expect(live()).toEqual([]);
    expect(lights.alive()).toEqual([]);
    expect(tweens.every((t) => t.stopped)).toBe(true);
    expect(timers.every((t) => t.removed)).toBe(true);
    expect(fx.playing).toBe(0);

    // a late end timer is harmless, and the next shimmer waits for a fresh follow
    timers[0].fire();
    fx.playGranted(HEAL_LOOK, 80);
    expect(lights.added[2].light.hidden).toBe(true);
  });
});

describe("ShimmerFx without its sheets (FS-KZC92 R27)", () => {
  it.each(["fx_glint", "fx_mote", "fx_glow"])(
    "should play nothing and log once with %s missing",
    (sheet) => {
      const logger = { warn: vi.fn() };
      const art: FxArt = { ...fakeArt, has: (name) => name !== sheet };
      const { fx, made, lights, timers } = shimmer({ art, logger });
      fx.playGranted(HEAL_LOOK, 80);
      fx.playGranted(HEAL_LOOK, 80);

      expect(made).toEqual([]);
      expect(lights.added).toEqual([]);
      expect(timers).toEqual([]);
      expect(fx.playing).toBe(0);
      expect(logger.warn).toHaveBeenCalledTimes(1);
      expect(String(logger.warn.mock.calls[0][0])).toContain(sheet);
    },
  );
});

describe("ShimmerFx invoked base (FS-KZC92 §C)", () => {
  /** The climb tweens, in the order the motes were made: strand by strand, lead first. */
  const climbs = (s: ReturnType<typeof shimmer>) => s.tweens.filter((t) => "t" in t.config);
  /** Moves a mote's climb to progress `t`, as a frame of its tween would. */
  const climbTo = (tw: Tween, t: number) => {
    (tw.config.targets as { t: number }).t = t;
    (tw.config.onUpdate as () => void)();
  };
  /** The spiral's motes: fx_mote images standing on their own, not a glint's core. */
  const motesOf = (s: ReturnType<typeof shimmer>) =>
    s.images("fx_mote").filter((m) => !s.made.some((o) => o.children.includes(m)));

  it("should play nothing and log once with the ring's sheet missing", () => {
    const logger = { warn: vi.fn() };
    const art: FxArt = { ...fakeArt, has: (name) => name !== "fx_ring" };
    const s = shimmer({ art, logger });
    s.fx.playInvoked(HEAL_LOOK, 80);
    s.fx.playInvoked(HEAL_LOOK, 80);
    expect(s.made).toEqual([]);
    expect(s.lights.added).toEqual([]);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(String(logger.warn.mock.calls[0][0])).toContain("fx_ring");
  });

  it("should take the whole spiral down when its end timer fires", () => {
    const s = shimmer();
    s.fx.playInvoked(HEAL_LOOK, 80);
    expect(s.timers).toHaveLength(1);
    s.timers[0].fire();
    expect(s.live()).toEqual([]);
    expect(s.lights.alive()).toEqual([]);
    expect(s.tweens.every((t) => t.stopped)).toBe(true);
    expect(s.fx.playing).toBe(0);
  });

  it("should hold each mote unplaced and its light dark until the figure is first drawn", () => {
    const s = shimmer();
    s.fx.playInvoked(HEAL_LOOK, 80);
    const [climb] = climbs(s);
    const [mote] = motesOf(s);
    climbTo(climb, 0.5);
    // not drawn yet: the mote waits unplaced and the light stays dark (Edge States)
    expect(mote.calls.setPosition).toBeUndefined();
    expect(s.lights.added[0].light.hidden).toBe(true);

    s.fx.follow(AT);
    expect(mote.calls.setPosition).toBeDefined();
    expect(s.lights.added[0].light.hidden).toBe(false);
  });

  it("should stack beside a granted shimmer and go down with it on forget (R25, R26)", () => {
    const s = shimmer();
    s.fx.follow(AT);
    s.fx.playInvoked(HEAL_LOOK, 80);
    s.fx.playInvoked(HEAL_LOOK, 80);
    s.fx.playGranted(HEAL_LOOK, 80);
    expect(s.fx.playing).toBe(3);
    expect(s.lights.alive()).toHaveLength(3);

    s.fx.forget();
    expect(s.live()).toEqual([]);
    expect(s.lights.alive()).toEqual([]);
    expect(s.tweens.every((t) => t.stopped)).toBe(true);
    expect(s.timers.every((t) => t.removed)).toBe(true);
    expect(s.fx.playing).toBe(0);
  });
});
