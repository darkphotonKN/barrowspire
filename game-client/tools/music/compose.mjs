#!/usr/bin/env node
// The town's indoor music and the menu's, composed and rendered in code: the chapel's, the Inn's
// and the menu's tracks. All three sit with the village track, D minor with its A at the centre,
// each a seamless loop: the chapel and the Inn about -14 dBFS RMS, the menu quieter at -16.
//
//   node tools/music/compose.mjs [chapel|inn|menu ...]
//
// Writes public/audio/music/<name>.m4a (AAC, 192 kb/s) through macOS's afconvert, the WAV master
// kept only in a temp dir: the render is seeded, so running this again gives the same file.

import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  bell,
  bowed,
  bus,
  cents,
  drum,
  fipple,
  hall,
  hz,
  master,
  mixIn,
  organStops,
  pluck,
  seeded,
  soften,
  sung,
  voice,
  wav,
  wheel,
} from "./lib/synth.mjs";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "../../public/audio/music");

/** Chord tones by name, low to high, for the organ and the lute. */
const CHORDS = {
  Dm: ["D", "F", "A"],
  F: ["F", "A", "C"],
  C: ["C", "E", "G"],
  Bb: ["Bb", "D", "F"],
  Gm: ["G", "Bb", "D"],
  A: ["A", "C#", "E"],
};

// ---------------------------------------------------------------------------------------------
// The chapel: a slow, grave office. Organ chords under a chant sung by low men's voices, the
// chant doubled a fifth above in organum on its second half, a bell tolling every eight bars.

function chapel() {
  const rnd = seeded(0xc4a9e1);
  const beat = 60 / 54;
  const bar = beat * 4;
  const bars = ["Dm", "Dm", "Bb", "F", "Gm", "Dm", "A", "Dm", "Dm", "C", "Bb", "F", "Gm", "Bb", "A", "A", "Dm", "F", "C", "Gm", "Bb", "Gm", "A", "Dm"];
  const loop = bars.length * bar;
  const tail = 9;
  const b = bus(loop + tail);

  // the organ: each chord held a bar, its root low in the pedal, the bar's change a touch legato
  bars.forEach((name, i) => {
    const [r, t, f] = CHORDS[name];
    const soft = i < 4 ? 0.7 : 1;
    const notes = [`${r}2`, `${f}2`, `${r}3`, `${t}3`, `${f}3`];
    for (const [k, n] of notes.entries()) {
      for (const detune of [-3, 3]) {
        const v = voice(hz(n) * cents(detune), bar + 0.05, { amp: organStops, attack: 0.35, release: 1.1, drift: 1.5, rnd, top: 5000 });
        mixIn(b, v, i * bar, detune < 0 ? -0.25 : 0.25, (k < 2 ? 0.085 : 0.06) * soft);
      }
    }
  });

  // the chant, in beats: low men's voices on "ah", from the fifth bar
  const chant = [
    [4, [["G3", 2], ["A3", 1], ["Bb3", 1]]],
    [5, [["A3", 3], ["F3", 1]]],
    [6, [["E3", 2], ["A3", 2]]],
    [7, [["D3", 4]]],
    [8, [["A3", 2], ["A3", 1], ["A3", 1]]],
    [9, [["G3", 2], ["E3", 1], ["G3", 1]]],
    [10, [["F3", 2], ["D3", 1], ["F3", 1]]],
    [11, [["A3", 2], ["C4", 2]]],
    [12, [["D4", 2], ["Bb3", 1], ["A3", 1]]],
    [13, [["Bb3", 2], ["A3", 1], ["G3", 1]]],
    [14, [["A3", 2], ["E3", 2]]],
    [15, [["A3", 4]]],
    [16, [["D4", 2], ["C4", 1], ["A3", 1]]],
    [17, [["C4", 2], ["A3", 1], ["F3", 1]]],
    [18, [["G3", 2], ["E3", 1], ["G3", 1]]],
    [19, [["Bb3", 2], ["A3", 1], ["G3", 1]]],
    [20, [["F3", 2], ["D3", 1], ["F3", 1]]],
    [21, [["G3", 2], ["A3", 1], ["Bb3", 1]]],
    [22, [["A3", 2], ["G3", 1], ["E3", 1]]],
    [23, [["D3", 4]]],
  ];
  const sing = (note, at, len, vowel, gain, voices, pan) => {
    for (let k = 0; k < voices; k++) {
      const v = voice(hz(note) * cents((rnd() - 0.5) * 14), len + 0.12, {
        amp: sung(vowel),
        attack: 0.18 + rnd() * 0.08,
        release: 0.45,
        vibRate: 4.6 + rnd() * 0.9,
        vibDepth: 9 + rnd() * 8,
        vibDelay: 0.2,
        drift: 4,
        rnd,
        top: 4200,
      });
      mixIn(b, v, at + (rnd() - 0.5) * 0.05, pan + (k / (voices - 1) - 0.5) * 0.7, gain / voices);
    }
  };
  // a fifth above, sung softer on "oh", from the thirteenth bar: organum, as the office was sung
  const fifthAbove = { D3: "A3", E3: "B3", F3: "C4", G3: "D4", A3: "E4", Bb3: "F4", C4: "G4", D4: "A4" };
  for (const [i, line] of chant) {
    let at = i * bar;
    for (const [note, beats] of line) {
      sing(note, at, beats * beat, "a", 0.5, 5, -0.1);
      if (i >= 12 && i < 23) sing(fifthAbove[note], at, beats * beat, "o", 0.22, 4, 0.15);
      at += beats * beat;
    }
  }

  // the bell, tolling the hour from the tower: bars 1, 9 and 17
  for (const i of [0, 8, 16]) mixIn(b, bell(hz("D3"), { ring: 9, rnd }), i * bar, 0.1, 0.22);

  soften(b, 7000);
  const wet = hall(b, { room: 0.93, damp: 0.45, size: 1.45 });
  return { loop, mix: master(b, wet, { loop, wetGain: 0.75, rmsDb: -14.5 }) };
}

// ---------------------------------------------------------------------------------------------
// The Inn: a grave dance in 6/8, D minor, the A major chord turning it home. A hurdy-gurdy
// drones under a lute, a bodhran keeps the step, the fiddle takes the tune, then the recorder
// with the fiddle under it.

function inn() {
  const rnd = seeded(0x7a7e12);
  const eighth = 60 / 72 / 3;
  const bar = eighth * 6;
  const intro = ["Dm", "Dm", "Bb", "A"];
  const tune = [
    // A: bars 1 to 16
    ["Dm", [["D5", 3], ["E5", 1], ["F5", 2]]],
    ["Dm", [["A5", 2], ["G5", 1], ["F5", 2], ["E5", 1]]],
    ["C", [["G5", 3], ["E5", 1], ["C5", 2]]],
    ["C", [["E5", 2], ["D5", 1], ["C5", 2], ["E5", 1]]],
    ["Bb", [["F5", 3], ["D5", 1], ["Bb4", 2]]],
    ["Bb", [["D5", 2], ["C5", 1], ["Bb4", 2], ["D5", 1]]],
    ["A", [["C#5", 3], ["E5", 1], ["A4", 2]]],
    ["A", [["A4", 6]]],
    ["Dm", [["D5", 3], ["E5", 1], ["F5", 2]]],
    ["Dm", [["A5", 2], ["G5", 1], ["F5", 2], ["E5", 1]]],
    ["C", [["G5", 3], ["E5", 1], ["C5", 2]]],
    ["C", [["E5", 2], ["D5", 1], ["C5", 2], ["E5", 1]]],
    ["Bb", [["F5", 2], ["G5", 1], ["A5", 2], ["F5", 1]]],
    ["C", [["G5", 2], ["E5", 1], ["C5", 2], ["E5", 1]]],
    ["Dm", [["F5", 2], ["E5", 1], ["D5", 3]]],
    ["Dm", [["D5", 6]]],
    // B: bars 17 to 32
    ["F", [["A5", 3], ["C6", 1], ["A5", 2]]],
    ["F", [["G5", 2], ["F5", 1], ["G5", 2], ["A5", 1]]],
    ["C", [["G5", 3], ["E5", 1], ["G5", 2]]],
    ["C", [["F5", 2], ["E5", 1], ["D5", 2], ["E5", 1]]],
    ["Dm", [["F5", 3], ["A5", 1], ["F5", 2]]],
    ["Dm", [["E5", 2], ["D5", 1], ["E5", 2], ["F5", 1]]],
    ["A", [["E5", 3], ["C#5", 1], ["E5", 2]]],
    ["A", [["A5", 6]]],
    ["F", [["A5", 2], ["G5", 1], ["F5", 2], ["A5", 1]]],
    ["C", [["G5", 2], ["F5", 1], ["E5", 2], ["G5", 1]]],
    ["Bb", [["F5", 2], ["E5", 1], ["D5", 2], ["F5", 1]]],
    ["A", [["E5", 3], ["D5", 1], ["C#5", 2]]],
    ["Dm", [["D5", 3], ["A4", 1], ["D5", 2]]],
    ["Dm", [["F5", 2], ["E5", 1], ["D5", 3]]],
    ["A", [["C#5", 3], ["E5", 1], ["A4", 2]]],
    ["Dm", [["D5", 6]]],
  ];
  const score = [...intro.map((c) => [c, null, 0]), ...tune.map(([c, m]) => [c, m, 1]), ...tune.map(([c, m]) => [c, m, 2])];
  const loop = score.length * bar;
  const tail = 4;
  const b = bus(loop + tail);
  const swing = () => (rnd() - 0.5) * 0.012;

  // the hurdy-gurdy's drones, D and A, the whole loop long, the wheel's speed wavering a little;
  // a second's rise at the start and fall past the end, which the fold lays over each other, so
  // the drone crosses the loop's seam unbroken
  for (const [n, g, pan] of [["D3", 0.05, -0.35], ["A3", 0.03, -0.3]]) {
    const v = voice(hz(n), loop, { amp: wheel, attack: 1, release: 1, drift: 3, rnd, top: 5000 });
    const sway = v.map((s, i) => s * (0.85 + 0.15 * Math.sin((2 * Math.PI * 0.55 * i) / 44100)));
    mixIn(b, sway, 0, pan, g);
  }

  score.forEach(([name, melody, pass], i) => {
    const t0 = i * bar;
    const [r, th, f] = CHORDS[name];
    // the lute: the root low on the step, then the chord broken in eighths
    const low = name === "Bb" || name === "A" ? 2 : 3;
    const pattern = [`${r}${low}`, `${f}3`, `${r}4`, `${th}4`, `${f}3`, `${r}4`];
    pattern.forEach((n, k) => {
      const accent = k === 0 ? 1 : k === 3 ? 0.8 : 0.55;
      const p = pluck(hz(n), { ring: k === 0 ? 2.6 : 1.5, bright: 0.45, rnd });
      mixIn(b, p, t0 + k * eighth + swing(), 0.25, 0.16 * accent * (0.9 + rnd() * 0.2));
    });

    // the bodhran: the two steps of the bar, a light tap before each
    const steps = pass === 0 ? [[0, 1], [3, 0.7]] : [[0, 1], [2, 0.3], [3, 0.75], [5, 0.35]];
    for (const [k, v] of steps) {
      const hit = v > 0.5 ? drum(68, { decay: 0.3, slap: 0.3, rnd }) : drum(105, { decay: 0.12, slap: 0.5, rnd });
      mixIn(b, hit, t0 + k * eighth + swing(), 0.05, 0.3 * v);
    }

    if (!melody) return;
    // the tune: the fiddle on the first pass, the recorder on the second
    let at = t0;
    for (const [n, len] of melody) {
      const dur = len * eighth;
      if (pass === 1) {
        const v = voice(hz(n), dur * 0.95, { amp: bowed, attack: 0.05, release: 0.12, vibRate: 5.6, vibDepth: 14, vibDelay: 0.22, drift: 2, rnd, top: 7000 });
        mixIn(b, v, at + swing(), -0.05, 0.14);
      } else {
        const v = voice(hz(n), dur * 0.9, { amp: fipple, attack: 0.03, release: 0.08, vibRate: 5, vibDepth: 6, vibDelay: 0.25, drift: 1, rnd, top: 6000 });
        mixIn(b, v, at + swing(), 0.1, 0.13);
      }
      at += dur;
    }
    // the second pass: the fiddle low under the recorder, the chord's tones a dotted quarter each
    if (pass === 2) {
      const under = [`${r}4`, `${name === "A" ? "E" : th}4`];
      under.forEach((n, k) => {
        const v = voice(hz(n), bar / 2 - 0.02, { amp: bowed, attack: 0.09, release: 0.15, vibRate: 5.2, vibDepth: 10, vibDelay: 0.25, drift: 2, rnd, top: 6000 });
        mixIn(b, v, t0 + (k * bar) / 2 + swing(), -0.3, 0.075);
      });
    }
  });

  soften(b, 9000);
  const wet = hall(b, { room: 0.7, damp: 0.5, size: 0.9 });
  return { loop, mix: master(b, wet, { loop, wetGain: 0.35, rmsDb: -14 }) };
}

// ---------------------------------------------------------------------------------------------
// The menu: low and secret, the barrow before the delve. A dark viol drone on D and A under a
// harp picking slow broken chords, D minor clouded by E flat; a distant recorder, low in its
// range, wanders through two phrases; men hum under the second half; a deep bell far off.

function menu() {
  const rnd = seeded(0x3e9a51);
  const beat = 60 / 50;
  const bar = beat * 4;
  const bars = ["Dm", "Dm", "Eb", "Dm", "Bb", "C", "Dm", "A", "Dm", "Eb", "Dm", "Gm", "Bb", "Eb", "Dm", "A", "Gm", "Eb", "A", "Dm"];
  const loop = bars.length * bar;
  const tail = 8;
  const b = bus(loop + tail);
  const chord = { ...CHORDS, Eb: ["Eb", "G", "Bb"] };

  // the viol's drone, D and A low, the whole loop long, swelling and sinking slowly; its release
  // past the end folds over its attack, so it crosses the seam unbroken
  for (const [n, g, pan, rate] of [["D2", 0.12, -0.2, 2], ["A2", 0.065, 0.2, 3]]) {
    const v = voice(hz(n), loop, { amp: bowed, attack: 1.5, release: 1.5, vibRate: 4.2, vibDepth: 4, drift: 3, rnd, top: 1800 });
    // a whole number of swells per loop, so the swell meets itself at the seam
    const swell = v.map((s, i) => s * (0.75 + 0.25 * Math.sin((2 * Math.PI * rate * i) / (loop * 44100))));
    mixIn(b, swell, 0, pan, g);
  }

  // the harp: dark gut strings, the chord broken slow and upward, a beat apart, the odd bar sparer
  bars.forEach((name, i) => {
    const [r, th, f] = chord[name];
    const low = ["Bb", "C", "A", "Eb"].includes(name) ? 2 : 3;
    const pattern = i % 2 ? [[0, `${r}${low}`], [1.5, `${f}3`], [2.5, `${th}4`]] : [[0, `${r}${low}`], [1, `${f}3`], [2, `${r}4`], [3, `${th}4`]];
    for (const [k, n] of pattern) {
      const p = pluck(hz(n), { ring: k === 0 ? 4.5 : 3.2, bright: 0.22, rnd });
      mixIn(b, p, i * bar + k * beat + (rnd() - 0.5) * 0.03, -0.3, (k === 0 ? 0.26 : 0.17) * (0.85 + rnd() * 0.3));
    }
  });

  // the recorder, far off and low: two phrases, bars 5 to 8 and 13 to 20, in beats
  const tune = [
    [4, [["F4", 2], ["G4", 1], ["A4", 1]]],
    [5, [["G4", 3], ["E4", 1]]],
    [6, [["F4", 2], ["D4", 2]]],
    [7, [["E4", 4]]],
    [12, [["D5", 2], ["C5", 1], ["Bb4", 1]]],
    [13, [["G4", 3], ["Bb4", 1]]],
    [14, [["A4", 4]]],
    [15, [["C#5", 2], ["A4", 2]]],
    [16, [["Bb4", 2], ["A4", 1], ["G4", 1]]],
    [17, [["G4", 2], ["F4", 1], ["Eb4", 1]]],
    [18, [["E4", 2], ["C#4", 2]]],
    [19, [["D4", 3.6]]],
  ];
  for (const [i, line] of tune) {
    let at = i * bar;
    for (const [n, beats] of line) {
      const dur = beats * beat;
      const v = voice(hz(n), dur * 0.94, { amp: fipple, attack: 0.12, release: 0.5, vibRate: 4.6, vibDepth: 9, vibDelay: 0.35, drift: 2, rnd, top: 4500 });
      mixIn(b, v, at + (rnd() - 0.5) * 0.04, 0.25, 0.1);
      at += dur;
    }
  }

  // men humming on "oo" from bar 9, the chord low and close, each bar's change breathed over
  bars.forEach((name, i) => {
    if (i < 8) return;
    const [r, th, f] = chord[name];
    const notes = ["Bb", "C", "A", "Eb"].includes(name) ? [`${r}2`, `${f}2`, `${th}3`] : [`${r}3`, `${th}3`, `${f}3`];
    for (const n of notes) {
      for (let k = 0; k < 3; k++) {
        const v = voice(hz(n) * cents((rnd() - 0.5) * 12), bar + 0.3, { amp: sung("u"), attack: 1.2, release: 1.4, vibRate: 4.4 + rnd(), vibDepth: 6, vibDelay: 0.6, drift: 4, rnd, top: 3000 });
        mixIn(b, v, i * bar - 0.15, (k - 1) * 0.5, 0.032);
      }
    }
  });

  // a deep bell far off: bars 1 and 11
  for (const i of [0, 10]) mixIn(b, bell(hz("A2"), { ring: 10, rnd }), i * bar + beat * 0.5, 0.35, 0.09);

  soften(b, 5000);
  const wet = hall(b, { room: 0.92, damp: 0.6, size: 1.35 });
  return { loop, mix: master(b, wet, { loop, wetGain: 0.8, rmsDb: -16 }) };
}

const TRACKS = { chapel, inn, menu };
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(TRACKS);
const tmp = mkdtempSync(join(tmpdir(), "barrowspire-music-"));
try {
  for (const name of names) {
    const make = TRACKS[name];
    if (!make) throw new Error(`no track ${name}: ${Object.keys(TRACKS).join(", ")}`);
    const started = Date.now();
    const { loop, mix } = make();
    const master = join(tmp, `${name}.wav`);
    writeFileSync(master, wav(mix));
    if (process.env.KEEP_WAV) writeFileSync(join(process.env.KEEP_WAV, `${name}.wav`), wav(mix));
    execFileSync("afconvert", ["-f", "m4af", "-d", "aac", "-b", "192000", master, join(OUT, `${name}.m4a`)]);
    console.log(`${name}: ${loop.toFixed(1)} s loop, rendered in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
