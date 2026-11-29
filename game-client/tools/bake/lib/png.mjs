// A minimal, deterministic PNG encoder: 8-bit RGBA (or 8-bit greyscale, one channel: a layered
// figure's recolour mask page, FS-4X983 R9; or 8-bit indexed, a head layer's page quantized to a
// palette, lib/quantize.mjs), adaptive per-row filtering, zlib level 9.
// Only IHDR, (PLTE, tRNS,) IDAT and IEND are written: no tIME, no text, no gamma or colour-profile chunks,
// so identical pixels always produce identical bytes on the same Node (FS-2325V §B.3).

import { deflateSync, inflateSync } from "node:zlib";

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

const paeth = (a, b, c) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** Filters every row with each of the five PNG filters and keeps the smallest by sum |byte|. */
function filterRows(rgba, width, height, fast, bpp = 4) {
  if (fast) return upRows(rgba, width, height, bpp);
  const stride = width * bpp;
  const out = Buffer.alloc((stride + 1) * height);
  const cand = Array.from({ length: 5 }, () => Buffer.alloc(stride));
  const zero = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const row = rgba.subarray(y * stride, (y + 1) * stride);
    const up = y > 0 ? rgba.subarray((y - 1) * stride, y * stride) : zero;
    let best = 0;
    let bestScore = Infinity;
    for (let f = 0; f < 5; f++) {
      const c = cand[f];
      let score = 0;
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? row[i - bpp] : 0;
        const b = up[i];
        const d = i >= bpp ? up[i - bpp] : 0;
        const x = row[i];
        const v = (f === 0 ? x : f === 1 ? x - a : f === 2 ? x - b : f === 3 ? x - ((a + b) >> 1) : x - paeth(a, b, d)) & 0xff;
        c[i] = v;
        score += v < 128 ? v : 256 - v;
      }
      if (score < bestScore) {
        bestScore = score;
        best = f;
      }
    }
    out[y * (stride + 1)] = best;
    cand[best].copy(out, y * (stride + 1) + 1);
  }
  return out;
}

/** Every row with the Up filter: much faster, for large review images that ship nowhere. */
function upRows(rgba, width, height, bpp = 4) {
  const stride = width * bpp;
  const out = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const o = y * (stride + 1);
    out[o] = 2;
    const r = y * stride;
    for (let i = 0; i < stride; i++) out[o + 1 + i] = (rgba[r + i] - (y > 0 ? rgba[r - stride + i] : 0)) & 0xff;
  }
  return out;
}

/**
 * `fast` (review images) trades size for speed; baked art always uses the default. `channels: 1`
 * writes `rgba` as one byte a pixel, 8-bit greyscale.
 */
export function encodePng(width, height, rgba, { fast = false, channels = 4 } = {}) {
  if (channels !== 1 && channels !== 4) throw new Error("png: 1 or 4 channels");
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = channels === 4 ? 6 : 0; // colour type: RGBA, or greyscale
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const idat = deflateSync(filterRows(rgba, width, height, fast, channels), fast ? { level: 6 } : { level: 9, memLevel: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * An indexed PNG (colour type 3, 8 bits): `indices` one byte a pixel into `palette` ([[r, g, b,
 * a]], at most 256), the alphas in tRNS up to the last see-through entry. Rows are filtered both
 * ways (none, and adaptive) and the smaller IDAT kept, so the choice is the pixels' alone.
 */
export function encodeIndexedPng(width, height, indices, palette) {
  if (!palette.length || palette.length > 256) throw new Error("png: a palette holds 1 to 256 entries");
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 3; // colour type: indexed
  const plte = Buffer.alloc(palette.length * 3);
  palette.forEach((e, j) => plte.set(e.slice(0, 3), j * 3));
  let last = -1;
  palette.forEach((e, j) => e[3] !== 255 && (last = j));
  const trns = Buffer.from(palette.slice(0, last + 1).map((e) => e[3]));
  const none = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) indices.copy(none, y * (width + 1) + 1, y * width, (y + 1) * width);
  const opts = { level: 9, memLevel: 9 };
  const a = deflateSync(none, opts);
  const b = deflateSync(filterRows(indices, width, height, false, 1), opts);
  const idat = b.length < a.length ? b : a;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("PLTE", plte),
    ...(trns.length ? [chunk("tRNS", trns)] : []),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * Reads back what `encodePng` writes (8-bit RGBA or greyscale, not interlaced), or
 * `encodeIndexedPng` (read out to RGBA through its palette), for tests that check baked pixels:
 * `{ width, height, channels, rgba }`, `rgba` holding `channels` bytes a pixel (4, or 1 for
 * greyscale). Not a general PNG reader.
 */
export function decodePng(png) {
  if (png.length < 8 || png.readUInt32BE(0) !== 0x89504e47) throw new Error("png: not a PNG");
  let width = 0;
  let height = 0;
  let bpp = 4;
  let indexed = false;
  let plte = null;
  let trns = null;
  const idat = [];
  for (let o = 8; o < png.length; ) {
    const len = png.readUInt32BE(o);
    const type = png.toString("ascii", o + 4, o + 8);
    const data = png.subarray(o + 8, o + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || ![0, 3, 6].includes(data[9]) || data[12] !== 0) throw new Error("png: only 8-bit RGBA, greyscale or indexed, not interlaced");
      bpp = data[9] === 6 ? 4 : 1;
      indexed = data[9] === 3;
    } else if (type === "PLTE") plte = data;
    else if (type === "tRNS") trns = data;
    else if (type === "IDAT") idat.push(data);
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const rgba = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? rgba[row + i - bpp] : 0;
      const b = y > 0 ? rgba[row - stride + i] : 0;
      const c = i >= bpp && y > 0 ? rgba[row - stride + i - bpp] : 0;
      const p = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : paeth(a, b, c);
      rgba[row + i] = (src[i] + p) & 0xff;
    }
  }
  if (!indexed) return { width, height, channels: bpp, rgba };
  const out = Buffer.alloc(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const j = rgba[p];
    out[p * 4] = plte[j * 3];
    out[p * 4 + 1] = plte[j * 3 + 1];
    out[p * 4 + 2] = plte[j * 3 + 2];
    out[p * 4 + 3] = trns && j < trns.length ? trns[j] : 255;
  }
  return { width, height, channels: 4, rgba: out };
}
