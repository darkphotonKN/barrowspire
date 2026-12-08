import { describe, expect, it } from "vitest";
import { fourPointStar } from "./star";

describe("fourPointStar (FS-MAMHR §G.34, §G.35)", () => {
  it("should be eight points, centred about `at`", () => {
    const at = { x: 10, y: 20 };
    const points = fourPointStar(at, 8);
    expect(points).toHaveLength(8);
    const mean = points.reduce((s, p) => ({ x: s.x + p.x / 8, y: s.y + p.y / 8 }), { x: 0, y: 0 });
    expect(mean.x).toBeCloseTo(at.x);
    expect(mean.y).toBeCloseTo(at.y);
  });

  it("should reach its arms out to `r` from `at`", () => {
    const at = { x: 0, y: 0 };
    const points = fourPointStar(at, 5);
    const far = Math.max(...points.map((p) => Math.hypot(p.x - at.x, p.y - at.y)));
    expect(far).toBeCloseTo(5);
  });
});
