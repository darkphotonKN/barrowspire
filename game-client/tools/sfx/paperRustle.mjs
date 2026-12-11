#!/usr/bin/env node
// The notice board's paper sounds, built in code (the art rule, ADR-0021, held for sound as the music
// holds it): three soft rustles a notice chosen plays, one picked at random and never the same twice
// running (FS-S7HGK §Change: The notice board window; owner, 2026-12-12: 「點選佈告欄的懸賞令可以有一些紙的聲音」),
// and the firmer sound of a notice pulled from its pin, Accept's on the board (I-S7HGK-20 plays it).
//
//   node tools/sfx/paperRustle.mjs [--wav <dir>]
//
// Each sound is a bed of band-passed noise (the paper's swish) under a scatter of tiny crackles (its
// fibres), shaped by a raised-cosine fade in and a long fade out to true silence, so neither end clicks;
// mono, 44.1 kHz, levels in line with menu_click (about -16 dBFS peak). Writes
// public/audio/sfx/<name>.m4a (AAC 96 kb/s through macOS's afconvert) and <name>.ogg (oggenc), the WAV
// master kept in a temp dir unless --wav names one. Seeded, so running this again gives the same sounds.

import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SR, seeded } from "../music/lib/synth.mjs";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "../../public/audio/sfx");

/** An RBJ band-pass biquad (constant 0 dB peak gain) over `x`, centred on `f` Hz with quality `q`. */
function bandPass(x, f, q) {
  const w = (2 * Math.PI * f) / SR;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const b2 = -alpha / a0;
  const a1 = (-2 * Math.cos(w)) / a0;
  const a2 = (1 - alpha) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

/** A raised-cosine ramp from 0 to 1 over `n` samples, at sample `i`. */
const ramp = (i, n) => (i >= n ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * i) / n));

/**
 * One paper sound. `ms` its length; `bed` the swish's band (centre Hz, q) and level; `crackles` how many
 * fibre crackles fall in it, their band and level; `snap` a firmer first crackle (the pin letting go);
 * `swell` where the swish is loudest, a fraction of the length; `peak` the level it is normalised to.
 */
function paper(seed, { ms, bed, crackles, snap, swell, peak }) {
  const rnd = seeded(seed);
  const n = Math.round((SR * ms) / 1000);
  const white = Float32Array.from({ length: n }, () => rnd() * 2 - 1);
  // the swish: noise in the paper's band, riding a slow swell and fall, a little uneven as a hand is
  const swish = bandPass(bandPass(white, bed.f, bed.q), bed.f * 1.6, bed.q);
  const out = new Float32Array(n);
  const flutter = Array.from({ length: 6 }, () => 0.55 + 0.45 * rnd());
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const shape = t < swell ? Math.sin(((Math.PI / 2) * t) / swell) : Math.cos(((Math.PI / 2) * (t - swell)) / (1 - swell));
    const wobble = flutter[Math.min(flutter.length - 1, Math.floor(t * flutter.length))];
    out[i] = swish[i] * bed.level * shape * shape * wobble;
  }
  // the fibres: tiny crackles, each a few ms of brighter noise with a sharp-but-soft attack
  const grain = Float32Array.from({ length: n }, () => rnd() * 2 - 1);
  const bright = bandPass(grain, crackles.f, crackles.q);
  const place = (at, len, level) => {
    const start = Math.round(at * n);
    const size = Math.round((SR * len) / 1000);
    for (let k = 0; k < size && start + k < n; k++) {
      const env = Math.min(1, k / (SR * 0.0008)) * Math.exp((-5 * k) / size);
      out[start + k] += bright[start + k] * level * env;
    }
  };
  for (let c = 0; c < crackles.count; c++) {
    // more of them where the swish is loudest
    const at = Math.min(0.85, Math.max(0.03, swell + (rnd() + rnd() - 1) * 0.45));
    place(at, 2 + rnd() * 9, crackles.level * (0.35 + 0.65 * rnd()));
  }
  if (snap) place(snap.at, snap.ms, snap.level);
  // DC out, then both ends faded to silence: a raised-cosine in over 6 ms and out over the last 30 ms
  let mean = 0;
  for (const v of out) mean += v / n;
  const fadeIn = Math.round(SR * 0.006);
  const fadeOut = Math.round(SR * 0.03);
  let top = 0;
  for (let i = 0; i < n; i++) {
    out[i] = (out[i] - mean) * ramp(i, fadeIn) * ramp(n - 1 - i, fadeOut);
    top = Math.max(top, Math.abs(out[i]));
  }
  const gain = 10 ** (peak / 20) / top;
  for (let i = 0; i < n; i++) out[i] *= gain;
  out[0] = 0;
  out[n - 1] = 0;
  return out;
}

/** 16-bit mono PCM WAV bytes. */
function monoWav(x) {
  const buf = Buffer.alloc(44 + x.length * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + x.length * 2, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2);
  return buf;
}

/** The four sounds: the three rustles, each its own length, band and scatter, then the take. */
const SOUNDS = {
  notice_pick_1: paper(1201, {
    ms: 170,
    bed: { f: 2600, q: 0.9, level: 1 },
    crackles: { count: 9, f: 4200, q: 1.4, level: 1.6 },
    swell: 0.3,
    peak: -15.5,
  }),
  notice_pick_2: paper(1202, {
    ms: 210,
    bed: { f: 2200, q: 0.8, level: 1 },
    crackles: { count: 12, f: 3600, q: 1.2, level: 1.4 },
    swell: 0.38,
    peak: -15.5,
  }),
  notice_pick_3: paper(1203, {
    ms: 140,
    bed: { f: 3000, q: 1, level: 1 },
    crackles: { count: 7, f: 4800, q: 1.5, level: 1.7 },
    swell: 0.25,
    peak: -16,
  }),
  // firmer: a lower, fuller swish and a snap at its start, the pin letting the paper go
  notice_take: paper(1204, {
    ms: 260,
    bed: { f: 1500, q: 0.7, level: 1 },
    crackles: { count: 14, f: 3000, q: 1.1, level: 1.5 },
    snap: { at: 0.04, ms: 14, level: 1.8 },
    swell: 0.22,
    peak: -13.5,
  }),
};

const args = process.argv.slice(2);
const keepAt = args[0] === "--wav" ? args[1] : undefined;
const work = keepAt ?? mkdtempSync(join(tmpdir(), "paper-"));
mkdirSync(work, { recursive: true });
try {
  for (const [name, samples] of Object.entries(SOUNDS)) {
    const master = join(work, `${name}.wav`);
    writeFileSync(master, monoWav(samples));
    execFileSync("afconvert", ["-f", "m4af", "-d", "aac", "-b", "96000", "-q", "127", master, join(OUT, `${name}.m4a`)]);
    execFileSync("oggenc", ["-Q", "-q", "4", "-o", join(OUT, `${name}.ogg`), master]);
    console.log(`${name}: ${((samples.length / SR) * 1000).toFixed(0)} ms`);
  }
} finally {
  if (!keepAt) rmSync(work, { recursive: true, force: true });
}
