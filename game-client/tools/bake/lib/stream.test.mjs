// A layered sheet held compact while the bake streams (lib/stream.mjs, FS-4X983 R45).
import { describe, it, expect } from "vitest";
import { borrowedHeads, compactSheet, framePixels, maskPixels } from "./stream.mjs";

/** A 6×6 frame (base64 straight RGBA) with one opaque px at (x, y), or clear. */
const frame = (x, y) => {
  const px = Buffer.alloc(6 * 6 * 4);
  if (x >= 0) px.set([200, 100, 50, 255], (y * 6 + x) * 4);
  return px;
};
const mask = (x, y) => {
  const m = Buffer.alloc(36);
  if (x >= 0) m[y * 6 + x] = 85;
  return m;
};
const b64 = (b) => b.toString("base64");

describe("compactSheet", () => {
  const raw = [frame(2, 2), frame(2, 2), frame(-1, 0), frame(4, 1)];
  const masks = [mask(2, 2), mask(2, 2), mask(-1, 0), mask(4, 1)];
  const sheet = () => ({
    name: "head_x",
    frameWidth: 6,
    frameHeight: 6,
    anchor: { x: 0.5, y: 1 },
    animations: { attack: { fps: 1, loop: false, frames: [raw.map(b64)] } },
    masks: { attack: [masks.map(b64)] },
  });

  it("puts every frame and its mask back byte for byte, and lets the base64 go", () => {
    const s = compactSheet(sheet());
    expect(s.masks).toBeUndefined();
    raw.forEach((px, i) => {
      expect(Buffer.compare(framePixels(s, { anim: "attack", d: 0, i }), px)).toBe(0);
      expect(Buffer.compare(maskPixels(s, { anim: "attack", d: 0, i }), masks[i])).toBe(0);
    });
  });

  it("cuts each frame to its trim, marks a clear one empty, and keeps identical frames once", () => {
    const f = compactSheet(sheet()).animations.attack.frames[0];
    expect(f[0]).toBe(f[1]);
    expect(f[0].rect).toEqual({ x: 1, y: 1, w: 3, h: 3 });
    expect(f[0].px).toHaveLength(3 * 3 * 4);
    expect(f[0].mask).toHaveLength(3 * 3);
    expect([f[0].empty, f[2].empty]).toEqual([false, true]);
  });
});

describe("borrowedHeads", () => {
  it("lists the owner's every head under the wearing look's name, its body and frames the owner's", () => {
    const sell = { name: "char_mercenary_sellsword_m", layer: "body", heads: "char_mercenary_base_m" };
    const own = { name: "char_mercenary_base_m", layer: "body" };
    const head = { atlas: "mercenary-3", layer: "head", body: "char_mercenary_base_m", animations: { idle: { frames: [[{ x: 1, y: 2 }]] } } };
    const out = borrowedHeads([own, sell], { char_mercenary_base_m: { layer: "body" }, head_mercenary_base_m_human_tied: head, head_wizard_base_f_human_long: { layer: "head", body: "char_wizard_base_f" } });
    expect(out).toEqual({ head_mercenary_sellsword_m_human_tied: head });
    expect(out.head_mercenary_sellsword_m_human_tied).not.toBe(head);
  });
});
