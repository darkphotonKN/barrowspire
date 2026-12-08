import { describe, expect, it } from "vitest";
import type { Point } from "@/render/iso/projection";
import type { PlayOptions } from "./runtime";
import { EARTHBREAKER_EFFECTS, playEarthbreaker } from "./earthbreaker";
import { Staged } from "./staged";
import type { EffectName } from "./table";

// FS-04EEA §H R43 (I-04EEA-9): a ground slam around the warrior, a shock ring out with cracks and
// dust, in the iso projection.

/** A clock whose due steps run on `advance`, skipping removed ones. */
function clock() {
  let now = 0;
  const due: { at: number; fn: () => void; removed: boolean }[] = [];
  return {
    time: {
      delayedCall: (delay: number, fn: () => void) => {
        const t = { at: now + delay, fn, removed: false };
        due.push(t);
        return { remove: () => void (t.removed = true) };
      },
    },
    now: () => now,
    advance(ms: number) {
      const until = now + ms;
      for (;;) {
        const next = due.filter((t) => !t.removed && t.at <= until).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        next.removed = true;
        now = next.at;
        next.fn();
      }
      now = until;
    },
  };
}

function onStage() {
  const clk = clock();
  const played: { t: number; owner: string; name: EffectName; at: Point; opts?: PlayOptions }[] = [];
  const fx = {
    play: (owner: string, name: EffectName, at: Point, opts?: PlayOptions) => {
      played.push({ t: clk.now(), owner, name, at, opts });
      return null;
    },
  };
  const steps = new Staged(clk.time as never);
  return { clk, played, fx, steps };
}

const feet = { x: 400, y: 300 };

describe("Earthbreaker slam (FS-04EEA §H R43)", () => {
  it("should slam at the warrior's feet at once, its dark cracked ground and its first band", () => {
    const { fx, steps, played } = onStage();
    playEarthbreaker(fx, steps, "self", feet);
    const now = played.filter((p) => p.t === 0);
    expect(now.find((p) => p.name === "earthbreakerSlam")?.at).toEqual(feet);
    expect(now.find((p) => p.name === "earthbreakerRing")?.at).toEqual(feet);
  });

  it("should play nothing more once its steps are cancelled (a floor change, a teardown)", () => {
    const { fx, steps, played, clk } = onStage();
    playEarthbreaker(fx, steps, "self", feet);
    const atOnce = played.length;
    steps.cancel();
    clk.advance(2000);
    expect(played).toHaveLength(atOnce);
  });

  it("should play everything under the caster's owner", () => {
    const { fx, steps, played, clk } = onStage();
    playEarthbreaker(fx, steps, "self", feet);
    clk.advance(2000);
    expect(new Set(played.map((p) => p.owner))).toEqual(new Set(["self"]));
    expect(new Set(played.map((p) => p.name))).toEqual(new Set(EARTHBREAKER_EFFECTS));
  });
});
