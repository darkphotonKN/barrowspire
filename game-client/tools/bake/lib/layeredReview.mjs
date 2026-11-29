// The layered figures' review read back from the written atlases (FS-4X983 R13, I-4X983-6): every
// body sheet with every head it draws, composited and recoloured as the client draws them, from the
// pages as shipped (a head page quantized, R45), so the review shows what the game loads. One set at
// a time, its pages decoded on demand a few at a time, so no review holds the whole bake.
//
// The sets and their composers are lib/contact.mjs's (`layeredSets`, `writeLayeredSet`); this
// module only feeds them frames from the atlases (lib/layers.mjs `wholeFrame`) and the layers'
// appearance from the catalogue (page/main.js `bakeInit`).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { decodePng } from "./png.mjs";
import { wholeFrame } from "./layers.mjs";
import { layeredSets, layeredTexts, writeLayeredSet } from "./contact.mjs";

/**
 * Frames and masks of the manifest's sheets read from the atlases in `dir`, each page decoded when
 * first read and the `keep` most recently read held.
 */
export function atlasReader(dir, manifest, keep = 6) {
  const cache = new Map();
  const read = (file) => {
    if (cache.has(file)) {
      const v = cache.get(file);
      cache.delete(file);
      cache.set(file, v);
      return v;
    }
    const v = decodePng(readFileSync(join(dir, file)));
    cache.set(file, v);
    if (cache.size > keep) cache.delete(cache.keys().next().value);
    return v;
  };
  const atlasOf = (s, anim) => manifest.atlases[s.animations[anim].atlas ?? s.atlas];
  return {
    frameOf: (s, k) => wholeFrame(s, k.anim, k.d, k.i, read(atlasOf(s, k.anim).image)),
    maskOf: (s, k) => wholeFrame(s, k.anim, k.d, k.i, read(atlasOf(s, k.anim).mask.image)),
  };
}

/** A manifest sheet as the review's sheets are: named, with a layer's links and appearance from `meta`. */
const layerSheet = (manifest, m) => ({
  ...manifest.sheets[m.name],
  name: m.name,
  layer: m.layers.layer,
  ...(m.layers.body ? { body: m.layers.body } : {}),
  ...(m.layers.heads ? { heads: m.layers.heads } : {}),
  appearance: { race: m.layers.race, style: m.layers.style, gender: m.layers.gender, tones: m.layers.tones },
});

/**
 * A whole sheet whose frames are base64, as contact.mjs's composers read a sheet, drawn from the
 * atlases the first time they are read.
 */
function base64Sheet(manifest, name, access) {
  const raw = { ...manifest.sheets[name], name };
  let frames = null;
  const out = { ...raw };
  Object.defineProperty(out, "animations", {
    enumerable: true,
    get: () =>
      (frames ??= Object.fromEntries(
        Object.entries(raw.animations).map(([anim, a]) => [anim, { fps: a.fps, loop: a.loop, frames: a.frames.map((dir, d) => dir.map((_, i) => access.frameOf(raw, { anim, d, i }).toString("base64"))) }]),
      )),
  });
  return out;
}

/** The shipped layered sheets in `meta` (page/main.js `bakeInit`'s rows: never the R41 proof's). */
const shipped = (manifest, meta) => meta.filter((m) => m.layers && !m.layers.proof && manifest.sheets[m.name]);

/** Each body's set as plain manifest sheets (no frames drawn): for its label texts. */
function plainSets(manifest, meta, table) {
  const sheets = shipped(manifest, meta).map((m) => layerSheet(manifest, m));
  const wholes = new Set(sheets.filter((s) => s.layer === "body").map((s) => s.name.replace(/_[mf]$/, "")));
  for (const w of wholes) if (manifest.sheets[w]) sheets.push({ ...manifest.sheets[w], name: w });
  return layeredSets(sheets, table);
}

/** The label texts the layered review needs (page/main.js `bakeLabels` renders them). */
export const layeredReviewTexts = (manifest, meta, table, facings) => layeredTexts(plainSets(manifest, meta, table), facings);

/**
 * Writes every layered set's review (lib/contact.mjs `writeLayeredSet`) from the atlases in `dir`,
 * one body at a time. Returns the files written.
 */
export function writeLayeredReview({ manifest, meta, dir, table, facings, labels, theme, ambient, out }) {
  const access = atlasReader(dir, manifest);
  const layers = shipped(manifest, meta).map((m) => layerSheet(manifest, m));
  const files = [];
  for (const body of layers.filter((s) => s.layer === "body")) {
    const heads = layers.filter((s) => s.layer === "head" && s.body === (body.heads ?? body.name));
    const wholeName = body.name.replace(/_[mf]$/, "");
    // beside today's whole figure, or the body alone where none exists (a new gender, a preview)
    const whole = base64Sheet(manifest, manifest.sheets[wholeName] ? wholeName : body.name, access);
    const sheets = [body, ...heads, base64Sheet(manifest, "creature_ghoul_base", access)];
    for (const set of layeredSets(sheets, table, { ...access, wholeOf: () => whole })) files.push(...writeLayeredSet(set, { facings, labels, theme, ambient, ...(out ? { dir: out } : {}) }));
  }
  return files;
}
