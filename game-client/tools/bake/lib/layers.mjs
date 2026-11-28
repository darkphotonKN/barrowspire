// A layered player figure read back from the bake (FS-4X983 §B, §H R41): its frames put back
// whole, the head layer composited over its body sheet as the client draws them (head over body,
// one anchor, unrecoloured: R7, R19), and the measures the bake test and the contact sheet judge
// the seam by.
//
// Every frame here is straight RGBA at the sheet's frame size (the cut put back where its `trim`
// says), so the body, its head and the whole figure line up pixel for pixel: they share one frame
// box (R8).

import { expandFrame } from "./trim.mjs";

/**
 * The seam tolerance (R41), named. A composite frame "matches" today's whole figure when no more
 * than `share` of the pixels either covers, over the whole sheet, and `worst` in any one frame,
 * differ from it by more than `level` (0..255, any channel, premultiplied). The difference lives at
 * the seam: the bake's box filter blends each layer's edge px with the clear background, not with
 * the other layer, so where the two meet (a sword's edge across the face, the jaw over the collar)
 * the composite's px are a few levels lighter or more see-through than the whole figure's; and the
 * body sheet carries no shadow of the hair or beard (they are the head layer's, and differ by
 * head: R6). A seam fault (a head px where the body was nearer, a hole the whole figure covers) is
 * a wrong layer drawn, far past any edge blend: `faultPx` such px per frame at most, judged at
 * `faultLevel`. Measured on the mercenary (I-4X983-2): 0.33% of px past 32 levels over the sheet,
 * 1.6% in the worst frame (the roll), and at most one fault px in a frame.
 */
export const SEAM_TOLERANCE = { level: 32, share: 0.01, worst: 0.03, faultLevel: 64, faultPx: 4 };

/**
 * Frame `i` of facing `d` of clip `anim` of `sheet` (a manifest entry), whole, from `page` (an
 * atlas's { width, height, channels, rgba }, as decodePng reads it): straight RGBA from a colour
 * page, one byte a pixel from a mask twin, which is laid out as its page is (FS-4X983 R9).
 */
export function wholeFrame(sheet, anim, d, i, page) {
  const f = sheet.animations[anim].frames[d][i];
  const n = page.channels ?? 4;
  const w = f.trim ? f.trim.w : sheet.frameWidth;
  const h = f.trim ? f.trim.h : sheet.frameHeight;
  const cut = Buffer.alloc(w * h * n);
  for (let row = 0; row < h; row++) page.rgba.copy(cut, row * w * n, ((f.y + row) * page.width + f.x) * n, ((f.y + row) * page.width + f.x + w) * n);
  if (!f.trim) return cut;
  if (n === 4) return expandFrame(cut, f.trim, sheet.frameWidth, sheet.frameHeight);
  const out = Buffer.alloc(sheet.frameWidth * sheet.frameHeight);
  for (let row = 0; row < h; row++) cut.copy(out, (f.trim.y + row) * sheet.frameWidth + f.trim.x, row * w, (row + 1) * w);
  return out;
}

/** `head` over `body` (straight RGBA, same size), the source-over the client draws: straight RGBA. */
export function composite(body, head) {
  const out = Buffer.alloc(body.length);
  for (let o = 0; o < body.length; o += 4) {
    const ha = head[o + 3] / 255;
    const ba = body[o + 3] / 255;
    const a = ha + ba * (1 - ha);
    if (a === 0) continue;
    for (let c = 0; c < 3; c++) out[o + c] = Math.round((head[o + c] * ha + body[o + c] * ba * (1 - ha)) / a);
    out[o + 3] = Math.round(a * 255);
  }
  return out;
}

/** A pixel's premultiplied channels, 0..255. */
const pre = (px, o) => {
  const a = px[o + 3];
  return [(px[o] * a) / 255, (px[o + 1] * a) / 255, (px[o + 2] * a) / 255, a];
};

/**
 * How `a` differs from `b` (straight RGBA, same size): of the pixels either covers (`covered`),
 * how many differ by more than `level` in any premultiplied channel (`differing`), and that share.
 */
export function difference(a, b, level = SEAM_TOLERANCE.level) {
  let covered = 0;
  let differing = 0;
  for (let o = 0; o < a.length; o += 4) {
    if (!a[o + 3] && !b[o + 3]) continue;
    covered++;
    const pa = pre(a, o);
    const pb = pre(b, o);
    if (pa.some((v, c) => Math.abs(v - pb[c]) > level)) differing++;
  }
  return { covered, differing, share: covered ? differing / covered : 0 };
}

/**
 * The seams' two faults, counted (R6): `headOverNearer`, an opaque head pixel where the whole
 * figure shows something else (the body was nearer there, so the head should have been held out);
 * `holes`, a pixel the whole figure covers opaquely that the composite leaves see-through by more
 * than `level` (the skull's place left empty in the body, or a head cut where it was nearest).
 */
export function seamFaults(whole, body, head, level = SEAM_TOLERANCE.level) {
  let headOverNearer = 0;
  let holes = 0;
  const comp = composite(body, head);
  for (let o = 0; o < whole.length; o += 4) {
    if (head[o + 3] === 255) {
      const pw = pre(whole, o);
      const ph = pre(head, o);
      if (ph.some((v, c) => Math.abs(v - pw[c]) > level)) headOverNearer++;
    }
    if (whole[o + 3] === 255 && comp[o + 3] < 255 - level) holes++;
  }
  return { headOverNearer, holes };
}

/**
 * Where the body cuts the head (R6, "a sword across the face"): pixels inside the head's own span
 * on their row (head pixels to the left and to the right of them) that the head leaves clear and
 * the body covers opaquely. A frame with none has nothing of the body across the head.
 */
export function cutsAcrossHead(body, head, width) {
  let cuts = 0;
  const rows = head.length / 4 / width;
  for (let y = 0; y < rows; y++) {
    let first = -1;
    let last = -1;
    for (let x = 0; x < width; x++)
      if (head[(y * width + x) * 4 + 3] > 0) {
        if (first < 0) first = x;
        last = x;
      }
    for (let x = first + 1; x < last; x++) {
      const o = (y * width + x) * 4;
      if (head[o + 3] === 0 && body[o + 3] === 255) cuts++;
    }
  }
  return cuts;
}

/** Every (clip, facing, frame) of `sheet`, in manifest order. */
export function* frameKeys(sheet) {
  for (const [anim, a] of Object.entries(sheet.animations)) for (let d = 0; d < a.frames.length; d++) for (let i = 0; i < a.frames[d].length; i++) yield { anim, d, i };
}
