import { describe, expect, it } from "vitest";
import type { Rect } from "@/render/iso";
import { planPerimeter } from "./perimeter";

/** The run's play area: the client's `mapWidth` × `mapHeight`. */
const W = 1440;
const H = 960;

/** Whether a rect has any area inside the play area (touching its edge is outside). */
const intrudes = (r: Rect) =>
  r.x < W && r.x + r.width > 0 && r.y < H && r.y + r.height > 0;

describe("planPerimeter (FS-8RBQY §B.5)", () => {
  const { pieces, posts } = planPerimeter(W, H);
  const side = (s: string) => pieces.filter((p) => p.side === s);

  it("should stand every piece and post wholly outside the play area", () => {
    for (const p of [...pieces, ...posts])
      expect(intrudes(p.rect), JSON.stringify(p)).toBe(false);
  });

  it("should put the inner face of every run on the play area's edge", () => {
    for (const p of side("north")) expect(p.rect.y + p.rect.height).toBe(0);
    for (const p of side("west")) expect(p.rect.x + p.rect.width).toBe(0);
    for (const p of side("south")) expect(p.rect.y).toBe(H);
    for (const p of side("east")) expect(p.rect.x).toBe(W);
  });

  it("should plan the same wall on every call", () => {
    expect(planPerimeter(W, H)).toEqual({ pieces, posts });
  });
});
