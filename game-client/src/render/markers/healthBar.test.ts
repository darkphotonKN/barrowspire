import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/render/lighting/lighting";
import {
  CHIP_DRAIN_MS,
  CHIP_HOLD_MS,
  DamageChip,
  barSpans,
  healthBarKey,
  onBackingGrid,
  paintHealthBar,
} from "./healthBar";
import { MARKER_BAR } from "./markers";

// FS-48CTQ §F (owner, playtest 2026-11-07): one HP bar look for every monster bar, overhead and
// in the target frame: no rim, a deep-red trough, a shaded fill with a highlight line, and the
// damage chip (owner, playtest 2026-11-07: "沒有筐 底色有比較深的紅色"). Crisp at render scales 1,
// 1.5 and 2 (ADR-0056/0057).

interface Fill {
  colour: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

function painter() {
  let colour = 0;
  const fills: Fill[] = [];
  return {
    fills,
    fillStyle(c: number) {
      colour = c;
    },
    fillRect(x: number, y: number, w: number, h: number) {
      fills.push({ colour, x, y, w, h });
    },
  };
}
describe("paintHealthBar (FS-48CTQ §F.21)", () => {

  it("should draw no fill and no chip on an empty bar, only the trough", () => {
    const g = painter();
    paintHealthBar(g, { x: 0, y: 0, width: 40, height: 5 }, 0, 0, 1);
    expect(g.fills.map((f) => f.colour)).toEqual([MARKER_BAR.trough]);
  });
});

describe("the bar's redraw key (FS-48CTQ §F.23)", () => {
  const bar = { width: 40, height: 5 };

  it("should not change for a health change too small to move a backing px", () => {
    expect(healthBarKey(bar, 0.5, 0.5, 1)).toBe(healthBarKey(bar, 0.501, 0.501, 1));
  });

  it("should change when the fill, the chip or the render scale moves a backing px", () => {
    const at = healthBarKey(bar, 0.5, 0.5, 1);
    expect(healthBarKey(bar, 0.45, 0.45, 1)).not.toBe(at);
    expect(healthBarKey(bar, 0.5, 0.6, 1)).not.toBe(at);
    expect(healthBarKey(bar, 0.5, 0.5, 2)).not.toBe(at);
  });

  it("should measure the spans in whole backing px, the chip never short of the fill", () => {
    expect(barSpans(40, 0.3, 0.2, 1.5)).toEqual({ fill: 18, chip: 18 });
    expect(barSpans(40, 0.3, 0.9, 1.5)).toEqual({ fill: 18, chip: 54 });
  });

  it("should snap a logical position to the backing grid", () => {
    expect(onBackingGrid(10.3, 1)).toBe(10);
    expect(onBackingGrid(10.3, 1.5)).toBe(10);
    expect(onBackingGrid(10.4, 1.5)).toBeCloseTo(10 + 2 / 3, 9);
    expect(onBackingGrid(10.3, 2)).toBe(10.5);
  });
});

describe("DamageChip (FS-48CTQ §F.22)", () => {
  it("should start with no chip", () => {
    const chip = new DamageChip(0.8);
    expect([chip.fill, chip.chip, chip.draining]).toEqual([0.8, 0.8, false]);
  });

  it("should hold the health lost for a moment, then drain it to the new health and stop", () => {
    const chip = new DamageChip(1);
    chip.set(0.6, true);
    expect([chip.fill, chip.chip, chip.draining]).toEqual([0.6, 1, true]);
    chip.step(CHIP_HOLD_MS);
    expect(chip.chip).toBe(1);
    chip.step(CHIP_DRAIN_MS / 2);
    expect(chip.chip).toBeLessThan(1);
    expect(chip.chip).toBeGreaterThan(0.6);
    chip.step(CHIP_DRAIN_MS / 2);
    expect([chip.chip, chip.draining]).toEqual([0.6, false]);
  });

  it("should drain only ever downward, never past the fill", () => {
    const chip = new DamageChip(1);
    chip.set(0.2, true);
    let last = chip.chip;
    for (let t = 0; t < CHIP_HOLD_MS + CHIP_DRAIN_MS + 100; t += 16) {
      chip.step(16);
      expect(chip.chip).toBeLessThanOrEqual(last);
      expect(chip.chip).toBeGreaterThanOrEqual(0.2);
      last = chip.chip;
    }
    expect(chip.draining).toBe(false);
  });

  it("should keep the chip where it is and hold again on a second hit mid-drain", () => {
    const chip = new DamageChip(1);
    chip.set(0.6, true);
    chip.step(CHIP_HOLD_MS + CHIP_DRAIN_MS / 2);
    const mid = chip.chip;
    chip.set(0.4, true);
    expect(chip.chip).toBe(mid);
    chip.step(CHIP_HOLD_MS);
    expect(chip.chip).toBe(mid);
    chip.step(CHIP_DRAIN_MS);
    expect([chip.chip, chip.draining]).toEqual([0.4, false]);
  });

  it("should snap with no chip when the hit is not to be chipped", () => {
    const chip = new DamageChip(1);
    chip.set(0.5, false);
    expect([chip.chip, chip.draining]).toEqual([0.5, false]);
  });

  it("should end the chip when health rises past it, and keep draining when it rises short of it", () => {
    const past = new DamageChip(1);
    past.set(0.5, true);
    past.step(CHIP_HOLD_MS + CHIP_DRAIN_MS / 2);
    past.set(0.95, true);
    expect([past.fill, past.chip, past.draining]).toEqual([0.95, 0.95, false]);
    const short = new DamageChip(1);
    short.set(0.5, true);
    short.set(0.7, true);
    expect([short.fill, short.chip, short.draining]).toEqual([0.7, 1, true]);
  });

  it("should drop the chip on clear", () => {
    const chip = new DamageChip(1);
    chip.set(0.5, true);
    chip.clear();
    expect([chip.chip, chip.draining]).toEqual([0.5, false]);
  });
});

describe("the bar's tones (FS-48CTQ §F.21, ADR-0013)", () => {

  it("should keep the fill's end cap reading against the trough with no rim", () => {
    expect(contrastRatio(MARKER_BAR.shade, MARKER_BAR.trough)).toBeGreaterThanOrEqual(1.5);
  });
});
