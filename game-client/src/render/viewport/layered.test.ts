import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { ArtManifest, ArtSheet } from "@/render/art/manifest";
import { LAYER_ROUND_MODE, backingNudge, drawAsOne, drawnAsOne, type BackingCamera } from "./layered";
import { ROUND_MODE } from "./rounding";

const manifest = JSON.parse(
  readFileSync(join(__dirname, "../../../public/art/manifest.json"), "utf8"),
) as ArtManifest;
const BODY = manifest.sheets.char_mercenary_base_m;
const HEAD = manifest.sheets.head_mercenary_base_m_human_tied;

const camera = (zoom: number, scrollX = 0, scrollY = 0): BackingCamera => ({ x: 0, y: 0, zoomX: zoom, zoomY: zoom, scrollX, scrollY });

/**
 * Where a layer's frame-box column `u` (its own px) lands in backing px, as Phaser draws a trimmed
 * frame's quad (`TransformerImage`): its cut's corners from the sprite's place, rounded on their own
 * when `rounded`, the texels spread between them.
 */
function texelAt(sheet: ArtSheet, cut: { at: number; size: number }, place: number, zoom: number, rounded: boolean) {
  const s = 1 / (sheet.scale ?? 1);
  const origin = sheet.anchor.x * sheet.frameWidth;
  const r = rounded ? Math.round : (v: number) => v;
  const lo = r(zoom * (place + (cut.at - origin) * s));
  const hi = r(zoom * (place + (cut.at + cut.size - origin) * s));
  return (u: number) => lo + ((u - cut.at) / cut.size) * (hi - lo);
}

/** The worst gap between the body's and the head's texels along x, over every frame both draw. */
function worstSeam(zoom: number, place: number, rounded: boolean): number {
  let worst = 0;
  for (const [clip, anim] of Object.entries(BODY.animations))
    anim.frames.forEach((dir, d) =>
      dir.forEach((bf, i) => {
        const hf = HEAD.animations[clip].frames[d][i];
        if (hf.empty || !bf.trim || !hf.trim) return;
        const body = texelAt(BODY, { at: bf.trim.x, size: bf.trim.w }, place, zoom, rounded);
        const head = texelAt(HEAD, { at: hf.trim.x, size: hf.trim.w }, place, zoom, rounded);
        const from = Math.max(bf.trim.x, hf.trim.x);
        const to = Math.min(bf.trim.x + bf.trim.w, hf.trim.x + hf.trim.w);
        for (let u = from; u <= to; u++) worst = Math.max(worst, Math.abs(body(u) - head(u)));
      }),
    );
  return worst;
}

/** The sprite's x, nudged as {@link drawAsOne} nudges it for a draw. */
const nudgedPlace = (x: number, zoom: number) =>
  x +
  backingNudge(
    { x, y: 0, displayOriginX: BODY.anchor.x * BODY.frameWidth, displayOriginY: 0, scaleX: 1 / BODY.scale!, scaleY: 1, parentContainer: null },
    camera(zoom),
  ).dx;

// FS-4X983 R19 and the I-4X983-1 spike: the head/body seam holds at fractional render scales
describe("the shipped mercenary's layers drawn as one (FS-4X983 R19)", () => {
  const PLACES = [0, 0.13, 0.37, 0.5, 0.71, 0.9, 413.26];

  it("would part by up to a backing px at 1.37 were each quad rounded on its own: why the layers opt out", () => {
    expect(Math.max(...PLACES.map((x) => worstSeam(1.37, x, true)))).toBeGreaterThan(0.5);
  });

  it.each([1, 1.2, 1.37, 1.5, 1.8, 2, 2.4])("should meet with no gap or doubled edge at zoom %s", (zoom) => {
    for (const x of PLACES) expect(worstSeam(zoom, nudgedPlace(x, zoom), false)).toBeLessThan(1e-9);
  });

  it.each([1, 1.5, 2])("should stand every corner on a whole backing px at zoom %s, as rounding did", (zoom) => {
    for (const x of PLACES) {
      const place = nudgedPlace(x, zoom);
      for (const anim of Object.values(BODY.animations))
        for (const dir of anim.frames)
          for (const f of dir) {
            const at = texelAt(BODY, { at: f.trim!.x, size: f.trim!.w }, place, zoom, false);
            for (const corner of [at(f.trim!.x), at(f.trim!.x + f.trim!.w)]) expect(corner).toBeCloseTo(Math.round(corner), 6);
          }
    }
  });
});

describe("backingNudge", () => {
  it("should put the frame box's top-left on a backing px, through its containers and the camera's scroll", () => {
    const layer = { x: 3.3, y: -1.1, displayOriginX: 100, displayOriginY: 200, scaleX: 0.5, scaleY: 0.5, parentContainer: { x: 210.27, y: 90.4, parentContainer: null } };
    const cam = camera(1.37, 12.4, 7.9);
    const { dx, dy } = backingNudge(layer, cam);
    const left = 1.37 * (210.27 + 3.3 + dx - 50 - 12.4);
    const top = 1.37 * (90.4 - 1.1 + dy - 100 - 7.9);
    expect(left).toBeCloseTo(Math.round(left), 9);
    expect(top).toBeCloseTo(Math.round(top), 9);
    expect(Math.abs(dx * 1.37)).toBeLessThanOrEqual(0.5);
  });
});

describe("drawAsOne", () => {
  function stage(parentContainer: { x: number; y: number; parentContainer: null } | null = null) {
    const handlers = new Map<string, () => void>();
    const scene = {
      events: { on: (e: string, fn: () => void) => handlers.set(e, fn), off: vi.fn((e: string) => handlers.delete(e)) },
      cameras: { main: camera(1.37) },
    };
    const layer = () => ({ x: 10.2, y: 20.6, displayOriginX: 0, displayOriginY: 0, scaleX: 1, scaleY: 1, parentContainer, visible: true, vertexRoundMode: ROUND_MODE });
    let destroyed = () => {};
    const body = Object.assign(layer(), { once: (_e: string, fn: () => void) => ((destroyed = fn), body) });
    const head = layer();
    drawAsOne(scene as never, body as never, head);
    return { handlers, body, head, destroy: () => destroyed() };
  }

  it("should nudge both layers alike for the draw, unrounded, and put them back after", () => {
    const { handlers, body, head } = stage();
    handlers.get("prerender")!();
    expect([body.vertexRoundMode, head.vertexRoundMode]).toEqual([LAYER_ROUND_MODE, LAYER_ROUND_MODE]);
    expect(head.x).toBe(body.x);
    expect(1.37 * body.x).toBeCloseTo(Math.round(1.37 * body.x), 9);
    handlers.get("render")!();
    expect([body.x, body.y, head.x, head.y]).toEqual([10.2, 20.6, 10.2, 20.6]);
  });

  it("should leave a whole-figure body rounded as every object is, and stop with the body", () => {
    const { handlers, body, head, destroy } = stage();
    head.visible = false;
    handlers.get("prerender")!();
    expect(body.vertexRoundMode).toBe(ROUND_MODE);
    expect(body.x).toBe(10.2);
    destroy();
    expect(handlers.size).toBe(0);
  });

  // a draw outside the scene's own (the indoor blackout's mask: a render texture's stamps) holds
  // the px the screen shows only if it places the figure as the scene's draw does
  describe("drawnAsOne", () => {
    it("should place a figure it holds for another camera's draw, found through its container, and put it back", () => {
      const holder = { x: 300.31, y: 140.77, parentContainer: null };
      const { body, head } = stage(holder);
      const other = { x: 0, y: 0, visible: true, parentContainer: null };
      const texture = camera(1.5, 290 + 2 / 3, 100);
      const seen = drawnAsOne([{ ...holder, list: [body, head] }, other], texture, () => ({
        modes: [body.vertexRoundMode, head.vertexRoundMode],
        body: [body.x, body.y],
        head: [head.x, head.y],
        left: 1.5 * (holder.x + body.x - texture.scrollX),
        top: 1.5 * (holder.y + body.y - texture.scrollY),
      }));
      expect(seen.modes).toEqual([LAYER_ROUND_MODE, LAYER_ROUND_MODE]);
      expect(seen.head).toEqual(seen.body);
      expect(seen.left).toBeCloseTo(Math.round(seen.left), 9);
      expect(seen.top).toBeCloseTo(Math.round(seen.top), 9);
      expect([body.x, body.y, head.x, head.y]).toEqual([10.2, 20.6, 10.2, 20.6]);
      expect(other).toEqual({ x: 0, y: 0, visible: true, parentContainer: null });
    });

    it("should leave a whole-figure body where it stands, rounded as every object is", () => {
      const { body, head } = stage();
      head.visible = false;
      const at = drawnAsOne([body, head], camera(1.5), () => [body.x, body.vertexRoundMode]);
      expect(at).toEqual([10.2, ROUND_MODE]);
    });
  });
});
