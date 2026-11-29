// A head layer's page quantized to a 256-colour palette (FS-4X983 R45, Kranti's "Shrink, then
// bake": the head pages are the budget's largest part, and a head is a few skin and hair tones).
// Lossy on colour, exact on coverage: a clear pixel stays clear, an opaque one stays opaque and a
// see-through edge stays see-through, so a frame's trim, its emptiness and its mask twin (exact,
// one byte a pixel) mean what they meant before. Deterministic: the same pixels give the same
// palette and the same indices, on any machine (no randomness, ties broken by colour).
//
// Small saturated clusters keep their colour (FS-4X983 P3: the Erfanthan's oxblood iris, a few px
// a face among thousands of skin and hair px, which a count-weighted cut would fold into a dull
// brown). After a first palette, every distinct opaque colour that lands far from its entry in
// OKLab, the eye's own space, and has a colour of its own (chroma) is salient; up to
// {@link RESERVED} entries are cut over the salient colours alone, each weighted by the square root
// of its count, so a small cluster weighs nearly what a large one does, and the rest of the palette
// is cut again round them. Every opaque pixel then takes its nearest entry in OKLab.
//
// How: entry 0 is the clear pixel. The opaque pixels and the see-through edge pixels are each cut
// into boxes by weighted median cut (the box with the largest error split at its weighted median
// on its widest axis), then refined by a few rounds of k-means over the distinct colours, and
// every pixel takes its partition's nearest entry. The edge gets a share of the entries by how
// many distinct edge colours there are, at most a quarter. Distances weight the channels as the
// eye does (green most, blue least) and, on the edge, its alpha too.

/** The most entries a page's palette holds (PNG colour type 3, bit depth 8). */
export const PALETTE_SIZE = 256;

/** Channel weights in the distance: r, g, b, a. */
const WEIGHT = [3, 4, 2, 3];

/** Rounds of k-means after the median cut. */
const ROUNDS = 6;

/** The most opaque entries kept for small saturated clusters. */
export const RESERVED = 16;

/** How far (OKLab) a colour must land from the first palette, and how much chroma it must have, to be salient. */
const SALIENT = { far: 0.035, chroma: 0.035 };

const linear = (v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** sRGB bytes to OKLab [L, a, b]. */
export function oklab(r, g, b) {
  const [R, G, B] = [linear(r), linear(g), linear(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const q = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * q, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * q, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * q];
}

const labDist = (x, y) => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);

/** Distinct colours (as 32-bit rgba keys) of `px` that `keep` admits, with their counts. */
function histogram(px, keep) {
  const counts = new Map();
  for (let o = 0; o < px.length; o += 4) {
    const a = px[o + 3];
    if (!keep(a)) continue;
    const k = ((px[o] << 24) | (px[o + 1] << 16) | (px[o + 2] << 8) | a) >>> 0;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  // in key order, so nothing below depends on the Map's insertion order
  const keys = [...counts.keys()].sort((x, y) => x - y);
  const colours = new Float64Array(keys.length * 4);
  const weights = new Float64Array(keys.length);
  keys.forEach((k, i) => {
    colours[i * 4] = k >>> 24;
    colours[i * 4 + 1] = (k >>> 16) & 255;
    colours[i * 4 + 2] = (k >>> 8) & 255;
    colours[i * 4 + 3] = k & 255;
    weights[i] = counts.get(k);
  });
  return { keys, colours, weights };
}

const dist = (c, i, p, j, dims) => {
  let d = 0;
  for (let k = 0; k < dims; k++) {
    const v = c[i * 4 + k] - p[j * 4 + k];
    d += WEIGHT[k] * v * v;
  }
  return d;
};

/** A box of colour indices: its weighted mean and its weighted squared error. */
function boxStats(colours, weights, idx, dims) {
  const mean = [0, 0, 0, 0];
  let w = 0;
  for (const i of idx) {
    w += weights[i];
    for (let k = 0; k < 4; k++) mean[k] += colours[i * 4 + k] * weights[i];
  }
  for (let k = 0; k < 4; k++) mean[k] /= w || 1;
  let err = 0;
  const spread = [0, 0, 0, 0];
  for (const i of idx)
    for (let k = 0; k < dims; k++) {
      const v = colours[i * 4 + k] - mean[k];
      spread[k] += weights[i] * v * v * WEIGHT[k];
      err += weights[i] * v * v * WEIGHT[k];
    }
  return { mean, err, spread };
}

/**
 * `n` palette entries for the distinct colours of a partition: median cut, then k-means. `dims`
 * is 3 for the opaque partition (alpha is 255 throughout) and 4 for the edge. Returns entries as
 * a flat Float64Array of rgba.
 */
function paletteOf({ colours, weights }, n, dims) {
  const count = weights.length;
  if (!count) return new Float64Array(0);
  if (count <= n) return colours.slice();
  let boxes = [{ idx: Array.from({ length: count }, (_, i) => i) }];
  boxes[0].stats = boxStats(colours, weights, boxes[0].idx, dims);
  while (boxes.length < n) {
    // the box with the largest error that can still be split; ties by its first colour
    let at = -1;
    for (let b = 0; b < boxes.length; b++) if (boxes[b].idx.length > 1 && (at < 0 || boxes[b].stats.err > boxes[at].stats.err)) at = b;
    if (at < 0) break;
    const box = boxes[at];
    let axis = 0;
    for (let k = 1; k < dims; k++) if (box.stats.spread[k] > box.stats.spread[axis]) axis = k;
    const sorted = [...box.idx].sort((x, y) => colours[x * 4 + axis] - colours[y * 4 + axis] || x - y);
    const total = sorted.reduce((s, i) => s + weights[i], 0);
    let acc = 0;
    let cut = 1;
    for (let j = 0; j < sorted.length - 1; j++) {
      acc += weights[sorted[j]];
      cut = j + 1;
      if (acc >= total / 2) break;
    }
    const a = { idx: sorted.slice(0, cut) };
    const b = { idx: sorted.slice(cut) };
    a.stats = boxStats(colours, weights, a.idx, dims);
    b.stats = boxStats(colours, weights, b.idx, dims);
    boxes.splice(at, 1, a, b);
  }
  const pal = new Float64Array(boxes.length * 4);
  boxes.forEach((b, j) => b.stats.mean.forEach((v, k) => (pal[j * 4 + k] = v)));
  // k-means over the distinct colours, weighted by count
  const m = boxes.length;
  const assign = new Int32Array(count);
  for (let round = 0; round < ROUNDS; round++) {
    const sum = new Float64Array(m * 4);
    const w = new Float64Array(m);
    for (let i = 0; i < count; i++) {
      let best = 0;
      let bd = Infinity;
      for (let j = 0; j < m; j++) {
        const d = dist(colours, i, pal, j, dims);
        if (d < bd) {
          bd = d;
          best = j;
        }
      }
      assign[i] = best;
      w[best] += weights[i];
      for (let k = 0; k < 4; k++) sum[best * 4 + k] += colours[i * 4 + k] * weights[i];
    }
    for (let j = 0; j < m; j++) if (w[j]) for (let k = 0; k < 4; k++) pal[j * 4 + k] = sum[j * 4 + k] / w[j];
  }
  return pal;
}

/** An entry rounded to bytes, its alpha held to its partition (255 opaque; 1..254 on the edge). */
const entry = (pal, j, opaque) => {
  const e = [0, 1, 2].map((k) => Math.max(0, Math.min(255, Math.round(pal[j * 4 + k]))));
  e.push(opaque ? 255 : Math.max(1, Math.min(254, Math.round(pal[j * 4 + 3]))));
  return e;
};

/** A partition's palette as rounded opaque entries. */
const entriesOf = (pal) => Array.from({ length: pal.length / 4 }, (_, j) => entry(pal, j, true));

/**
 * The opaque partition's `n` entries: a first palette, then up to {@link RESERVED} entries cut over
 * its salient colours (far from that palette in OKLab and saturated, weighted by the square root of
 * their counts), and the rest of the palette cut again over every colour round them.
 */
function opaquePalette(opaque, n) {
  if (opaque.weights.length <= n) return entriesOf(paletteOf(opaque, n, 3));
  const first = entriesOf(paletteOf(opaque, n - RESERVED, 3)).map((e) => oklab(...e));
  const salient = [];
  opaque.keys.forEach((k, i) => {
    const c = oklab(opaque.colours[i * 4], opaque.colours[i * 4 + 1], opaque.colours[i * 4 + 2]);
    if (Math.hypot(c[1], c[2]) < SALIENT.chroma) return;
    let bd = Infinity;
    for (const l of first) bd = Math.min(bd, labDist(c, l));
    if (bd > SALIENT.far) salient.push(i);
  });
  if (!salient.length) return entriesOf(paletteOf(opaque, n, 3));
  const sub = {
    colours: Float64Array.from(salient.flatMap((i) => [0, 1, 2, 3].map((c) => opaque.colours[i * 4 + c]))),
    weights: Float64Array.from(salient.map((i) => Math.sqrt(opaque.weights[i]))),
  };
  const kept = entriesOf(paletteOf(sub, RESERVED, 3));
  return [...entriesOf(paletteOf(opaque, n - kept.length, 3)), ...kept];
}

/**
 * Quantizes `rgba` (straight RGBA) to at most {@link PALETTE_SIZE} entries. Returns `{ palette,
 * indices, rgba }`: `palette` as [[r, g, b, a]], clear first, then the edge's entries, then the
 * opaque ones each run by luminance (so the PNG's tRNS stays short and neighbouring indices are
 * near in tone); `indices` one byte a pixel; `rgba` the quantized pixels, as the PNG decodes.
 */
export function quantize(rgba) {
  const opaque = histogram(rgba, (a) => a === 255);
  const edge = histogram(rgba, (a) => a > 0 && a < 255);
  const room = PALETTE_SIZE - 1;
  const edgeShare = edge.weights.length ? Math.min(Math.floor(room / 4), Math.max(1, Math.round((room * edge.weights.length) / (edge.weights.length + opaque.weights.length)))) : 0;
  const nEdge = Math.min(edge.weights.length, edgeShare);
  const nOpaque = Math.min(opaque.weights.length, room - nEdge);
  const lum = (e) => 299 * e[0] + 587 * e[1] + 114 * e[2];
  const byLum = (list) => list.map((e, j) => ({ e, j })).sort((x, y) => lum(x.e) - lum(y.e) || x.e[3] - y.e[3] || x.j - y.j);
  const edgePal = paletteOf(edge, nEdge, 4);
  const edgeEntries = byLum(Array.from({ length: edgePal.length / 4 }, (_, j) => entry(edgePal, j, false)));
  const opaqueEntries = byLum(opaquePalette(opaque, nOpaque));
  const palette = [[0, 0, 0, 0], ...edgeEntries.map((x) => x.e), ...opaqueEntries.map((x) => x.e)];
  // each distinct colour's nearest entry in its own partition
  const lookup = new Map();
  const nearest = (k, entries, from, dims) => {
    const c = [k >>> 24, (k >>> 16) & 255, (k >>> 8) & 255, k & 255];
    let best = 0;
    let bd = Infinity;
    entries.forEach((x, j) => {
      let d = 0;
      for (let q = 0; q < dims; q++) d += WEIGHT[q] * (c[q] - x.e[q]) ** 2;
      if (d < bd) {
        bd = d;
        best = j;
      }
    });
    return from + best;
  };
  for (const k of edge.keys) lookup.set(k, nearest(k, edgeEntries, 1, 4));
  // an opaque colour's nearest entry by eye (OKLab), so a salient colour finds its own
  const labs = opaqueEntries.map((x) => oklab(...x.e));
  for (const k of opaque.keys) {
    const c = oklab(k >>> 24, (k >>> 16) & 255, (k >>> 8) & 255);
    let best = 0;
    let bd = Infinity;
    labs.forEach((l, j) => {
      const d = labDist(c, l);
      if (d < bd) {
        bd = d;
        best = j;
      }
    });
    lookup.set(k, 1 + edgeEntries.length + best);
  }
  const n = rgba.length / 4;
  const indices = Buffer.alloc(n);
  const out = Buffer.alloc(rgba.length);
  for (let p = 0, o = 0; p < n; p++, o += 4) {
    if (!rgba[o + 3]) continue;
    const k = ((rgba[o] << 24) | (rgba[o + 1] << 16) | (rgba[o + 2] << 8) | rgba[o + 3]) >>> 0;
    const j = lookup.get(k);
    indices[p] = j;
    const e = palette[j];
    out[o] = e[0];
    out[o + 1] = e[1];
    out[o + 2] = e[2];
    out[o + 3] = e[3];
  }
  return { palette, indices, rgba: out };
}
