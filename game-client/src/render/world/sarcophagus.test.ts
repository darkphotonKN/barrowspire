import { describe, expect, it } from "vitest";
import { SARCOPHAGUS, paintSarcophagus, sarcophagusClip, type SarcophagusBrush, type SarcophagusFrame } from "./sarcophagus";

// FS-THHST §G R30: a dormant slot's prop, a placeholder stone sarcophagus built in code.

/** A brush that records every point it touches. */
function recordingBrush() {
  const points: { x: number; y: number }[] = [];
  const box = (x: number, y: number, w: number, h: number) => void points.push({ x, y }, { x: x + w, y: y + h });
  const brush: SarcophagusBrush = {
    fillStyle: () => undefined,
    lineStyle: () => undefined,
    fillRect: box,
    fillEllipse: (x, y, w, h) => box(x - w / 2, y - h / 2, w, h),
    fillPoints: (ps) => void points.push(...ps),
    lineBetween: (x1, y1, x2, y2) => void points.push({ x: x1, y: y1 }, { x: x2, y: y2 }),
  };
  return { brush, points };
}

describe("sarcophagus (FS-THHST §G R30)", () => {
  // FS-RSRDG §E R35: shut while occupied, the lid sliding aside once on the wake, then held open
  it.each([
    [undefined, true, "shut"],
    [undefined, false, "open"],
    [true, false, "opening"],
    [false, true, "shut"],
    [true, true, null],
    [false, false, null],
  ] as const)("should go from occupied %s to %s by playing %s", (was, occupied, clip) => {
    expect(sarcophagusClip(was, occupied)).toBe(clip);
  });

  it("should name a baked sheet and its frames, so a bake slots in for the placeholders", () => {
    expect(SARCOPHAGUS.sheet).toBe("sarcophagus");
    expect(SARCOPHAGUS.placeholder).toEqual({ shut: "sarcophagus_shut", open: "sarcophagus_open" });
  });

  it.each<SarcophagusFrame>(["shut", "open"])("should paint the %s placeholder inside its texture", (frame) => {
    const { brush, points } = recordingBrush();
    paintSarcophagus(brush, frame);

    expect(points.length).toBeGreaterThan(0);
    for (const p of points) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(SARCOPHAGUS.width);
      expect(p.y).toBeLessThanOrEqual(SARCOPHAGUS.height);
    }
  });

  it("should paint the two placeholders differently", () => {
    const shut = recordingBrush();
    const open = recordingBrush();
    paintSarcophagus(shut.brush, "shut");
    paintSarcophagus(open.brush, "open");

    expect(open.points).not.toEqual(shut.points);
  });
});
