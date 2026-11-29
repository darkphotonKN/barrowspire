// A layered player figure's frames held compact while the bake streams (FS-4X983 R45, Kranti's
// "Shrink, then bake"): some 250 layered sheets of 300-odd frames each would not fit any heap as
// the base64 page/main.js hands back. So each frame becomes a Buffer the moment its sheet arrives,
// is cut to its trim (lib/trim.mjs, exactly as the packer stores it) with its mask cut alike, and is
// deduped by the hash of its cut, its place in the frame and its mask; the sheet's base64 is let
// go. The crown, which reads whole frames, is measured first. A compact frame put back whole
// ({@link framePixels}) is byte-identical to the frame baked (trim.mjs is lossless).

import { createHash } from "node:crypto";
import { cropFrame, expandFrame, trimGrid, trimRect } from "./trim.mjs";
import { crownHeight } from "./crown.mjs";
import { downscale } from "./downscale.mjs";

/** The `rect` of a `width`-wide one-byte-a-pixel mask frame, as its own bytes. */
export function cropMask(mask, width, rect) {
  const out = Buffer.alloc(rect.w * rect.h);
  for (let row = 0; row < rect.h; row++) mask.copy(out, row * rect.w, (rect.y + row) * width + rect.x, (rect.y + row) * width + rect.x + rect.w);
  return out;
}

/** Whether `sheet`'s frames are compact records (not base64). */
export const isCompact = (sheet) => sheet.compact === true;

/**
 * Compacts a baked sheet (page/main.js: frames, and a layer's masks, as base64 straight RGBA and
 * one byte a pixel) in place: every frame becomes a record `{ rect, px, mask, empty }`, `px` its
 * colour cut to `rect` (its trim on the sheet's trim grid), `mask` its mask cut by the same rect,
 * `empty` when the frame holds no pixel (a layer wholly held out, R8); identical frames share one
 * record. Measures the sheet's crown first (as bake.mjs does a whole sheet's). Returns the sheet.
 */
export function compactSheet(sheet) {
  const W = sheet.frameWidth;
  const H = sheet.frameHeight;
  const scale = sheet.scale ?? 1;
  if (sheet.animations.idle) {
    const at1x = (b64) => downscale(Buffer.from(b64, "base64"), W, H, scale);
    sheet.crown = crownHeight(sheet.animations.idle.frames.flat().map(at1x), W / scale, Math.round((sheet.anchor.y * H) / scale));
  }
  const grid = trimGrid(scale);
  const seen = new Map();
  for (const [anim, a] of Object.entries(sheet.animations))
    a.frames = a.frames.map((dir, d) =>
      dir.map((b64, i) => {
        const px = Buffer.from(b64, "base64");
        const rect = trimRect(px, W, H, { grid });
        const cut = cropFrame(px, W, rect);
        const mask = sheet.masks ? cropMask(Buffer.from(sheet.masks[anim][d][i], "base64"), W, rect) : null;
        const h = createHash("sha256").update(JSON.stringify(rect)).update(cut);
        if (mask) h.update(mask);
        const key = h.digest("hex");
        if (!seen.has(key)) seen.set(key, { rect, px: cut, mask, empty: !px.some((v) => v !== 0) });
        return seen.get(key);
      }),
    );
  delete sheet.masks;
  sheet.compact = true;
  return sheet;
}

/** Frame `k` ({ anim, d, i }) of `sheet`, whole: straight RGBA at the sheet's frame size. */
export function framePixels(sheet, k) {
  const f = sheet.animations[k.anim].frames[k.d][k.i];
  if (!isCompact(sheet)) return Buffer.from(f, "base64");
  return expandFrame(f.px, f.rect, sheet.frameWidth, sheet.frameHeight);
}

/** The mask of frame `k` of a compact layered `sheet`, whole: one byte a pixel. */
export function maskPixels(sheet, k) {
  const f = sheet.animations[k.anim].frames[k.d][k.i];
  const out = Buffer.alloc(sheet.frameWidth * sheet.frameHeight);
  for (let row = 0; row < f.rect.h; row++) f.mask.copy(out, (f.rect.y + row) * sheet.frameWidth + f.rect.x, row * f.rect.w, (row + 1) * f.rect.w);
  return out;
}

/** The frames a compact sheet holds once each (its distinct records), and the bytes they take. */
export function compactSize(sheet) {
  const records = new Set(Object.values(sheet.animations).flatMap((a) => a.frames.flat()));
  let bytes = 0;
  for (const r of records) bytes += r.px.length + (r.mask?.length ?? 0);
  return { records: records.size, bytes };
}

/**
 * The head sheets a body that borrows another look's heads (its `heads`, cast.js HEAD_OWNERS) is
 * listed with (FS-4X983 R11, R45): for every head of the owner, the same manifest entry under the
 * wearing look's name, `head_<stem>_<look>_<g>_...` for the owner's `head_<owner>_...`. Its `body`
 * stays the owner's body sheet and its frames the owner's spots, on the owner's pages and so in the
 * owner's groups (R25, R26).
 */
export function borrowedHeads(sheets, manifestSheets) {
  const out = {};
  for (const body of sheets.filter((s) => s.layer === "body" && s.heads)) {
    const owner = body.heads.replace(/^char_/, "");
    const wearer = body.name.replace(/^char_/, "");
    for (const [name, sheet] of Object.entries(manifestSheets))
      if (sheet.layer === "head" && sheet.body === body.heads) out[name.replace(`head_${owner}`, `head_${wearer}`)] = structuredClone(sheet);
  }
  return out;
}
