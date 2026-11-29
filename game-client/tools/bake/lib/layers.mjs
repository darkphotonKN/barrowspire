// A layered player figure read back from the bake (FS-4X983 §B, §H R41): its frames put back
// whole, the head layer composited over its body sheet as the client draws them (head over body,
// one anchor, unrecoloured: R7, R19), and the measures the bake test and the contact sheet judge
// the seam by.
//
// Every frame here is straight RGBA at the sheet's frame size (the cut put back where its `trim`
// says), so the body, its head and the whole figure line up pixel for pixel: they share one frame
// box (R8).

import { expandFrame } from "./trim.mjs";
import { framePixels } from "./stream.mjs";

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
 * 1.6% in the worst frame (the roll), and at most one fault px in a frame. Measured on the wizard
 * (I-4X983-5): 1.05% over the sheet, 2.7% in the worst frame (her death), 2 fault px: her long
 * hair and fall are the head layer's, so their ground shadow is gone from the body (R5) and the
 * seam runs the length of her back. That is hers, not every figure's, so her `share` is raised to
 * 1.5% alone ({@link SEAM_SHARE}); every other family keeps 1%.
 */
export const SEAM_TOLERANCE = { level: 32, share: 0.01, worst: 0.03, faultLevel: 64, faultPx: 4 };

/**
 * A layered figure family's own `share` (cast.js `layeredRows`: `<base>_base_<gender>`), where its
 * seam is measured longer than {@link SEAM_TOLERANCE}'s: the wizard's long hair and fall (above).
 */
export const SEAM_SHARE = { wizard_base_f: 0.015 };

/** The seam tolerance a layered figure `family` is held to (R41). */
export const seamTolerance = (family) => ({ ...SEAM_TOLERANCE, share: SEAM_SHARE[family] ?? SEAM_TOLERANCE.share });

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

/**
 * `px` (straight RGBA, `w` × `h`) set into a clear `W` × `H` frame with its top-left at (`dx`,
 * `dy`): a whole figure's frame put on a layered figure's larger frame box (FS-4X983 R8: a
 * family's box is the union of its heads'), each anchored on the same whole px.
 */
export function embedFrame(px, w, h, W, H, dx, dy) {
  if (dx < 0 || dy < 0 || dx + w > W || dy + h > H) throw new Error(`layers: a ${w}×${h} frame at ${dx},${dy} is outside ${W}×${H}`);
  const out = Buffer.alloc(W * H * 4);
  for (let row = 0; row < h; row++) px.copy(out, ((dy + row) * W + dx) * 4, row * w * 4, (row + 1) * w * 4);
  return out;
}

/** A baked sheet's anchor, in whole px of its frame. */
const anchorPx = (s) => [Math.round(s.anchor.x * s.frameWidth), Math.round(s.anchor.y * s.frameHeight)];

/**
 * Human's default drawn at today's tones held to today's whole figure (FS-4X983 R41), as the bake
 * holds its proof rows (cast.js `layeredRows`): `whole`, `body` and `head` are baked sheets (base64
 * straight RGBA frames, as page/main.js returns them, or compact, lib/stream.mjs), the whole figure's frames set on the layers'
 * frame box by their anchors. Returns the share of covered pixels past the seam level over the
 * sheet and in its worst frame, the most seam faults in a frame, and whether all are within
 * {@link SEAM_TOLERANCE}.
 */
export function proofAgainstWhole(whole, body, head, tol = SEAM_TOLERANCE) {
  const [ax, ay] = anchorPx(body);
  const [wx, wy] = anchorPx(whole);
  const W = body.frameWidth;
  const H = body.frameHeight;
  let covered = 0;
  let differing = 0;
  let worst = { share: 0, at: null };
  let faults = { n: 0, at: null };
  for (const k of frameKeys(body)) {
    const px = (s) => framePixels(s, k);
    const w = embedFrame(px(whole), whole.frameWidth, whole.frameHeight, W, H, ax - wx, ay - wy);
    const b = px(body);
    const h = px(head);
    const diff = difference(composite(b, h), w, tol.level);
    covered += diff.covered;
    differing += diff.differing;
    const at = `${k.anim} ${k.d}/${k.i}`;
    if (diff.share > worst.share) worst = { share: diff.share, at };
    const f = seamFaults(w, b, h, tol.faultLevel);
    const n = Math.max(f.headOverNearer, f.holes);
    if (n > faults.n) faults = { n, at };
  }
  const share = covered ? differing / covered : 0;
  return { share, worst, faults, ok: share <= tol.share && worst.share <= tol.worst && faults.n <= tol.faultPx };
}

/**
 * The bake's R41 gate (bake.mjs): {@link proofAgainstWhole} for the proof's `family`, held to
 * {@link seamTolerance}. Throws, failing the bake, when Human's default does not draw today's whole
 * figure; otherwise returns the measures' line for the bake's log.
 */
export function holdToWhole(whole, body, head, family) {
  const tol = seamTolerance(family);
  const r = proofAgainstWhole(whole, body, head, tol);
  const pct = (v) => `${(v * 100).toFixed(2)}%`;
  const line = `${pct(r.share)} px past ${tol.level} levels (limit ${pct(tol.share)}; worst ${pct(r.worst.share)}, ${r.worst.at}); seam faults ${r.faults.n} px at most (${r.faults.at ?? "none"})`;
  if (!r.ok) throw new Error(`bake: R41: ${head.name} over ${body.name} does not draw ${whole.name}: ${line}`);
  return line;
}
