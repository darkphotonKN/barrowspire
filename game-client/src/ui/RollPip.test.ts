import { describe, expect, it } from "vitest";
import type Phaser from "phaser";
import { sweepPolygon } from "./abilityCooldown";
import { RollPip } from "./RollPip";
import { rollPipFrame, type RollPipView } from "./rollPipView";

// FS-7P736 §B R16: the roll pip as the UI scene draws it from the plain view the run hands, on a recording
// stand-in for the scene: swept from `roll_cooldown` and run down between states as FS-Q18Q3's squares are

interface Op {
  m: string;
  args: unknown[];
}
interface Made {
  kind: "graphics" | "text";
  ops: Op[];
  destroyed: boolean;
}

const VIEW = { width: 1280, height: 720 };

function fakeScene() {
  const made: Made[] = [];
  const time = { now: 0 };
  const updates: (() => void)[] = [];
  const object = (kind: Made["kind"]) => {
    const m: Made = { kind, ops: [], destroyed: false };
    made.push(m);
    const self: Record<string, unknown> = new Proxy(
      {},
      {
        get: (_t, prop) => {
          if (prop === "then") return undefined;
          if (prop === "destroy") return () => void (m.destroyed = true);
          if (prop === "clear")
            return () => {
              m.ops = [];
              return self;
            };
          return (...args: unknown[]) => {
            m.ops.push({ m: String(prop), args });
            return self;
          };
        },
      },
    );
    return self;
  };
  const scene = {
    add: { graphics: () => object("graphics"), text: () => object("text") },
    time,
    events: {
      on: (event: string, fn: () => void) => void (event === "update" && updates.push(fn)),
      off: (event: string, fn: () => void) => void (event === "update" && updates.includes(fn) && updates.splice(updates.indexOf(fn), 1)),
    },
  } as unknown as Phaser.Scene;
  const tick = (ms: number) => {
    time.now += ms;
    for (const fn of [...updates]) fn();
  };
  const wedges = () => made.filter((m) => !m.destroyed).flatMap((m) => m.ops).filter((o) => o.m === "fillPoints").map((o) => o.args[0]);
  return { scene, wedges, tick };
}

const cooling = (remaining: number): RollPipView => ({ label: "Space", ready: false, cooldown: { remaining, total: 3 } });

describe("RollPip (FS-7P736 R16)", () => {
  const well = () => rollPipFrame(VIEW).well;

  it("should sweep the wire's cooldown while it runs", () => {
    const { scene, wedges } = fakeScene();
    new RollPip(scene, VIEW).show(cooling(1.5));
    expect(wedges()).toEqual([sweepPolygon(well(), 0.5)]);
  });

  it("should run the sweep down between states on the scene's own frames, and the next state correct it", () => {
    const { scene, wedges, tick } = fakeScene();
    const pip = new RollPip(scene, VIEW);
    pip.show(cooling(1.5));
    tick(750);
    expect(wedges()).toEqual([sweepPolygon(well(), 0.25)]);
    pip.show(cooling(1.2));
    expect(wedges()).toEqual([sweepPolygon(well(), 0.4)]);
  });
});
