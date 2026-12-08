import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { palette } from "@/utils/canvasPalette";
import { EFFECT_CARDS, type Stage } from "./effects";

// FS-1819Q R12: every effect module has a card, so the gallery can't fall behind the effects.
// At least one card per module: a module may carry several (shimmer.ts: a granted base and an
// invoked base, FS-KZC92).

const EFFECTS_DIR = path.resolve(__dirname, "../../render/effects");

/** Helpers beside the effects that play nothing of their own. Adding one is a deliberate call. */
const HELPERS = new Set([
  "runtime",
  "table",
  "fakeScene",
  "star",
  "flights",
  "projectile",
  "sourceScan",
  // what the arrival card's three leaves share (FS-PQ2TW): it plays nothing of its own
  "cardLeaveCore",
  // when an effect's steps play, for the tree abilities' staged looks (FS-04EEA §H): it plays nothing of its own
  "staged",
]);

const modules = readdirSync(EFFECTS_DIR)
  .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
  .map((f) => f.slice(0, -".ts".length))
  .filter((m) => !HELPERS.has(m));

const carded = new Set(EFFECT_CARDS.map((c) => c.module));

describe("effect cards", () => {
  it.each(modules)("%s has a card", (module) => {
    expect(
      carded.has(module),
      `${module}: add a card in src/dev/gallery/effects.ts`,
    ).toBe(true);
  });

  it.each(EFFECT_CARDS.map((c) => [c.module, c.name]))(
    "card %s (%s) names a module that exists",
    (module) => {
      expect(
        existsSync(path.join(EFFECTS_DIR, `${module}.ts`)),
        `stale card "${module}": no src/render/effects/${module}.ts; fix or remove it in src/dev/gallery/effects.ts`,
      ).toBe(true);
    },
  );

  // I-X2CMM-27: Far Hand arms on an interactable (FS-X2CMM §H R41, §J R50), so its amber ring is carded
  it("should card the reticle's ground ring, the interactable ring in amber and the hound's paw, one after another", () => {
    const card = EFFECT_CARDS.find((c) => c.module === "pageReticle");
    if (!card?.demo) throw new Error("the pageReticle card must play");
    const inks: number[] = [];
    const graphics = new Proxy({} as Record<string, unknown>, {
      get: (_, key) => (...args: unknown[]) => {
        if (key === "lineStyle") inks.push(args[1] as number);
        return graphics;
      },
    });
    const later: (() => void)[] = [];
    const stage = {
      scene: { add: { graphics: () => graphics } },
      aim: { x: 400, y: 300 },
      later: (_ms: number, fn: () => void) => later.push(fn),
    } as unknown as Stage;
    card.demo(stage);
    for (const step of later) step();
    const runs = inks.filter((ink, i) => ink !== inks[i - 1]);
    expect(runs).toEqual([palette.reticleGround, palette.reticleInteractable, palette.reticleGround]);
  });

  it("should give every card that can't be played a reason", () => {
    const unexplained = EFFECT_CARDS.filter(
      (c) => c.demo === null && !c.reason.trim(),
    ).map((c) => c.name);
    expect(unexplained, "a demo: null card needs a one-line reason").toEqual(
      [],
    );
  });
});
