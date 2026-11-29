// The layered player figures as baked (FS-4X983 §B R6-R9, §H R41, lib/layers.mjs): their body
// sheets and every head, read from the committed atlases, composited as the client draws them;
// Human's default, recoloured to today's tones, held to today's whole figure, frame for frame. (The
// bake's own R41 proof, at today's tones before any recolour, is bake.mjs `proveHumanDefault`.)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { decodePng } from "./png.mjs";
import { CLIENT_ROOT } from "./source.mjs";
import { SEAM_TOLERANCE, composite, cutsAcrossHead, difference, embedFrame, frameKeys, holdToWhole, proofAgainstWhole, seamFaults, seamTolerance, wholeFrame } from "./layers.mjs";
import { recolour } from "./contact.mjs";
import { BODY_BASE_SKIN, RACE_APPEARANCE, RACE_IDS, headBaseTones, toneFor, toneRgb } from "../../../src/data/raceAppearance";

/**
 * How the recoloured reading of R41 is held: the shipped layers, baked at the light end and
 * recoloured by the ratio, against today's sheet. The ratio keeps a pixel's shading but not the
 * warm blotches the skin is painted with, so each pixel is held a little looser than the bake's own
 * proof at today's tones (SEAM_TOLERANCE, bake.mjs `proveHumanDefault`): `level` 48, not 32. The
 * drift also reaches the worst frame and the fault reading, measured on the committed atlases
 * (I-4X983-5): the wizard's worst frame (her death, 4/4) is 3.75% recoloured against 2.73% at
 * today's tones, so `worst` is 4%; and her recoloured head drifts up to 53 px a frame past 64
 * levels from today's, at most 1 past 96, so a head px drawn where the body was nearer (skin over
 * steel or cloth, far past any drift) is judged at `faultLevel` 96. The share stays the family's
 * (seamTolerance): 0.19% on the mercenary, 0.96% on the wizard.
 */
const RECOLOUR = { level: 48, worst: 0.04, faultLevel: 96 };

describe("compositing and comparing frames (lib/layers.mjs)", () => {
  const px = (...pixels) => Buffer.from(pixels.flat());

  it("draws the head over the body, and the body where the head is clear or see-through", () => {
    const body = px([200, 0, 0, 255], [200, 0, 0, 255], [0, 0, 0, 0]);
    const head = px([0, 200, 0, 255], [0, 200, 0, 0], [0, 200, 0, 255]);
    expect([...composite(body, head)]).toEqual([0, 200, 0, 255, 200, 0, 0, 255, 0, 200, 0, 255]);
    // half a head over the body: an even blend, opaque
    expect([...composite(px([200, 0, 0, 255]), px([0, 200, 0, 128]))]).toEqual([100, 100, 0, 255]);
  });

  it("counts the pixels two frames differ at past the level, of those either covers", () => {
    const a = px([10, 10, 10, 255], [0, 0, 0, 0], [100, 0, 0, 255], [0, 0, 0, 0]);
    const b = px([20, 10, 10, 255], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]);
    expect(difference(a, b, 16)).toEqual({ covered: 2, differing: 1, share: 0.5 });
  });

  it("finds a head pixel where the body was nearer, and a hole where the whole figure was opaque", () => {
    const whole = px([200, 0, 0, 255], [0, 200, 0, 255]);
    // the head drawn over the sword (the whole figure shows red there), and the skull's place left clear
    const head = px([0, 200, 0, 255], [0, 0, 0, 0]);
    const body = px([200, 0, 0, 255], [0, 0, 0, 0]);
    expect(seamFaults(whole, body, head)).toEqual({ headOverNearer: 1, holes: 1 });
  });

  it("finds the body across the head: clear head pixels inside the head's span on a row", () => {
    // one row of five: head, clear (the sword, on the body), head, clear, clear
    const head = px([0, 200, 0, 255], [0, 0, 0, 0], [0, 200, 0, 255], [0, 0, 0, 0], [0, 0, 0, 0]);
    const body = px([0, 0, 0, 0], [200, 0, 0, 255], [0, 0, 0, 0], [200, 0, 0, 255], [0, 0, 0, 0]);
    expect(cutsAcrossHead(body, head, 5)).toBe(1);
  });
});

describe("the bake's R41 gate (lib/layers.mjs proofAgainstWhole, holdToWhole)", () => {
  // a 40×40 figure, one frame: an opaque body (a red-brown smock) with a 10×10 head at (15, 4)
  // painted in skin stripes a column wide, so a head off by one pixel misses every stripe
  const N = 40;
  const HEAD = { x: 15, y: 4, w: 10, h: 10 };
  const SKIN = [[230, 180, 150], [150, 100, 70]];
  const inHead = (x, y) => x >= HEAD.x && x < HEAD.x + HEAD.w && y >= HEAD.y && y < HEAD.y + HEAD.h;
  const paint = (fn) => {
    const px = Buffer.alloc(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) px.set(fn(x, y) ?? [0, 0, 0, 0], (y * N + x) * 4);
    return px;
  };
  const sheet = (name, px) => ({ name, frameWidth: N, frameHeight: N, anchor: { x: 0.5, y: 1 }, animations: { idle: { frames: [[px.toString("base64")]] } } });
  const skinAt = (x) => [...SKIN[(x - HEAD.x) & 1], 255];
  const whole = sheet("char_fixture_base", paint((x, y) => (inHead(x, y) ? skinAt(x) : [120, 60, 40, 255])));
  const body = sheet("proof_char_fixture_base_m", paint((x, y) => (inHead(x, y) ? null : [120, 60, 40, 255])));
  /** The head layer, `fn` painting each of its pixels (by default, the whole figure's head). */
  const head = (fn = (x, y) => (inHead(x, y) ? skinAt(x) : null)) => sheet("proof_head_fixture_base_m_human_tied", paint(fn));

  it("passes the faithful split: the head where it was, in today's skin", () => {
    const r = proofAgainstWhole(whole, body, head());
    expect([r.share, r.worst.share, r.faults.n, r.ok]).toEqual([0, 0, 0, true]);
    expect(() => holdToWhole(whole, body, head(), "fixture_base_m")).not.toThrow();
  });

  it("fails a head offset by one pixel", () => {
    const shifted = head((x, y) => (inHead(x - 1, y) ? skinAt(x - 1) : null));
    const r = proofAgainstWhole(whole, body, shifted);
    expect(r.ok).toBe(false);
    expect(r.worst.share).toBeGreaterThan(SEAM_TOLERANCE.worst);
    expect(() => holdToWhole(whole, body, shifted, "fixture_base_m")).toThrow(/R41: proof_head_fixture_base_m_human_tied over proof_char_fixture_base_m does not draw char_fixture_base/);
  });

  it("fails a recoloured skin: the head in its place, a shade darker than today's", () => {
    const darker = head((x, y) => (inHead(x, y) ? [...skinAt(x).slice(0, 3).map((v) => Math.round(v * 0.7)), 255] : null));
    const r = proofAgainstWhole(whole, body, darker);
    // nothing is out of place, so no seam fault past its level: the skin alone fails it
    expect(r.ok).toBe(false);
    expect(r.share).toBeGreaterThan(SEAM_TOLERANCE.share);
    expect(() => holdToWhole(whole, body, darker, "fixture_base_m")).toThrow(/R41/);
  });

  it("fails a seam fault over the limit even where the share and the worst frame are within it", () => {
    // five head px drawn over the smock, where the body was nearer: 5 of 1600 covered px
    const over = head((x, y) => (inHead(x, y) ? skinAt(x) : y === 20 && x >= 2 && x < 2 + SEAM_TOLERANCE.faultPx + 1 ? [230, 180, 150, 255] : null));
    const r = proofAgainstWhole(whole, body, over);
    expect(r.share).toBeLessThanOrEqual(SEAM_TOLERANCE.share);
    expect(r.worst.share).toBeLessThanOrEqual(SEAM_TOLERANCE.worst);
    expect([r.faults.n, r.ok]).toEqual([SEAM_TOLERANCE.faultPx + 1, false]);
    expect(() => holdToWhole(whole, body, over, "fixture_base_m")).toThrow(/seam faults 5 px/);
  });

  it("holds each family to its own share: the wizard's long seam at 1.5%, every other figure at 1%", () => {
    expect(seamTolerance("mercenary_base_m")).toEqual(SEAM_TOLERANCE);
    expect(seamTolerance("wizard_base_f")).toEqual({ ...SEAM_TOLERANCE, share: 0.015 });
  });
});

describe("the layered figures as baked (FS-4X983 R8, R9, R41; I-4X983-2, I-4X983-5)", () => {
  const ART = join(CLIENT_ROOT, "public", "art");
  const manifest = JSON.parse(readFileSync(join(ART, "manifest.json"), "utf8"));
  const VALUES = manifest.masks.values;
  const pages = new Map();
  /** An atlas page, or (`mask`) its mask twin, decoded once. */
  const page = (key, mask = false) => {
    const image = mask ? manifest.atlases[key].mask.image : manifest.atlases[key].image;
    if (!pages.has(image)) pages.set(image, decodePng(readFileSync(join(ART, image))));
    return pages.get(image);
  };
  const frame = (name, k, mask = false) => {
    const s = manifest.sheets[name];
    return wholeFrame(s, k.anim, k.d, k.i, page(s.animations[k.anim].atlas ?? s.atlas, mask));
  };
  /** Of a layer's frame and its mask: how many pixels carry each mask byte, and how many are masked but clear. */
  const maskCounts = (px, mask) => {
    const counts = {};
    let clearButMasked = 0;
    for (let p = 0; p < mask.length; p++) {
      counts[mask[p]] = (counts[mask[p]] ?? 0) + 1;
      if (mask[p] && !px[p * 4 + 3]) clearButMasked++;
    }
    return { counts, clearButMasked };
  };

  describe.each([
    ["mercenary", "m", "male"],
    ["wizard", "f", "female"],
  ])("the %s (%s)", (base, g, gender) => {
    const family = `${base}_base_${g}`;
    const WHOLE = `char_${base}_base`;
    const BODY = `char_${family}`;
    const human = RACE_APPEARANCE.human;
    const HEAD = `head_${family}_human_${human.hairstyles[human.defaults[gender].hairstyle]}`;
    const heads = RACE_IDS.flatMap((race) => RACE_APPEARANCE[race].hairstyles.map((style) => `head_${family}_${race}_${style}`));
    const keys = [...frameKeys(manifest.sheets[BODY])];
    // one frame of every clip in every facing, for the checks every head takes
    const sample = keys.filter((k) => k.i === 0);

    it("bakes the body and a head for every race's every picked hairstyle, each on the body's frame box and on today's clips", () => {
      const w = manifest.sheets[WHOLE];
      for (const name of [BODY, ...heads]) {
        const s = manifest.sheets[name];
        expect(s, name).toBeDefined();
        expect([s.frameWidth, s.frameHeight, s.anchor, s.scale, s.trimmed, s.masked], name).toEqual([...["frameWidth", "frameHeight", "anchor", "scale", "trimmed"].map((k) => manifest.sheets[BODY][k]), true]);
        expect(Object.keys(s.animations), name).toEqual(Object.keys(w.animations));
      }
    });

    /**
     * Every frame of Human's default, the shipped layers recoloured to today's tones and
     * composited, against today's whole figure set on the layers' frame box: measured once.
     */
    let measured;
    const measures = () => {
      if (measured) return measured;
      const d = human.defaults[gender];
      const today = { skin: toneRgb(toneFor(human.skinShades[d.skinShade], gender)), hair: toneRgb(toneFor(human.hairColours[d.hairColour], gender)) };
      const headBase = headBaseTones("human", gender);
      const baked = { head: { skin: toneRgb(headBase.skin), hair: toneRgb(headBase.hair) }, body: { skin: toneRgb(BODY_BASE_SKIN) } };
      const b = manifest.sheets[BODY];
      const w = manifest.sheets[WHOLE];
      const [dx, dy] = [Math.round(b.anchor.x * b.frameWidth - w.anchor.x * w.frameWidth), Math.round(b.anchor.y * b.frameHeight - w.anchor.y * w.frameHeight)];
      measured = keys.map((k) => {
        const [bodyPx, headPx] = [frame(BODY, k), frame(HEAD, k)];
        const body = recolour(bodyPx, frame(BODY, k, true), baked.body, today, VALUES);
        const head = recolour(headPx, frame(HEAD, k, true), baked.head, today, VALUES);
        const whole = embedFrame(frame(WHOLE, k), w.frameWidth, w.frameHeight, b.frameWidth, b.frameHeight, dx, dy);
        return {
          at: `${k.anim} ${k.d}/${k.i}`,
          diff: difference(composite(body, head), whole, RECOLOUR.level),
          faults: seamFaults(whole, body, head, RECOLOUR.faultLevel),
          cuts: cutsAcrossHead(bodyPx, headPx, b.frameWidth),
        };
      });
      return measured;
    };

    it(`draws today's sheet with Human's default, the shipped layers recoloured to today's tones, within its family's seam share overall and the recoloured reading's worst frame (R41)`, () => {
      const tol = seamTolerance(family);
      const covered = measures().reduce((n, m) => n + m.diff.covered, 0);
      const differing = measures().reduce((n, m) => n + m.diff.differing, 0);
      expect(differing / covered).toBeLessThanOrEqual(tol.share);
      const worst = measures().reduce((a, m) => (m.diff.share > a.diff.share ? m : a));
      expect(worst.diff.share, worst.at).toBeLessThanOrEqual(RECOLOUR.worst);
    });

    it("draws no head pixel of Human's default where the body is nearer, and leaves no body hole where it is drawn, in any frame (R6)", () => {
      const faults = measures().filter((m) => m.faults.headOverNearer > SEAM_TOLERANCE.faultPx || m.faults.holes > SEAM_TOLERANCE.faultPx);
      expect(faults.map((m) => `${m.at}: ${JSON.stringify(m.faults)}`)).toEqual([]);
    });

    it("is held to it where the body does cross the head: some frames' heads are cut by the body (R6)", () => {
      expect(measures().filter((m) => m.cuts > 0).length).toBeGreaterThan(0);
    });

    it("recolours every head and the body to every pick of their race without clipping: no channel past 255 at the layer's brightest baked pixel (R10)", () => {
      /** The brightest value of each channel `name` bakes in `region`, over every frame. */
      const brightest = (name, region) => {
        const max = [0, 0, 0];
        for (const k of keys) {
          const [px, mask] = [frame(name, k), frame(name, k, true)];
          for (let p = 0; p < mask.length; p++) if (mask[p] === VALUES[region]) for (let c = 0; c < 3; c++) max[c] = Math.max(max[c], px[p * 4 + c]);
        }
        return max;
      };
      const clips = [];
      /** Each of `entries`' targets as the ratio lands it on `name`'s brightest `region` px, baked at `base`. */
      const check = (name, region, base, entries) => {
        const top = brightest(name, region);
        const b = toneRgb(base);
        for (const e of entries) {
          const t = toneRgb(toneFor(e, gender));
          for (let c = 0; c < 3; c++) {
            const v = Math.round(top[c] * (t[c] / Math.max(1, b[c])));
            if (v > 255) clips.push(`${name} ${region} ${"rgb"[c]}: ${top[c]} → ${v}`);
          }
        }
      };
      for (const race of RACE_IDS) {
        const r = RACE_APPEARANCE[race];
        const base = headBaseTones(race, gender);
        for (const style of r.hairstyles) {
          check(`head_${family}_${race}_${style}`, "skin", base.skin, r.skinShades);
          check(`head_${family}_${race}_${style}`, "hair", base.hair, r.hairColours);
        }
        check(BODY, "skin", BODY_BASE_SKIN, r.skinShades);
      }
      expect(clips).toEqual([]);
    });

    it("masks each layer in its own frame's place, one region a byte, only where the layer has pixels: skin and hair on every head, skin alone on the body (R9)", () => {
      const allowed = new Set(Object.values(VALUES).map(String));
      const total = {};
      for (const name of [BODY, ...heads])
        for (const k of sample) {
          const { counts, clearButMasked } = maskCounts(frame(name, k), frame(name, k, true));
          expect(Object.keys(counts).filter((v) => !allowed.has(v)), `${name} ${k.anim} ${k.d}/${k.i}`).toEqual([]);
          expect(clearButMasked, `${name} ${k.anim} ${k.d}/${k.i}`).toBe(0);
          for (const [v, n] of Object.entries(counts)) (total[name] ??= {})[v] = (total[name][v] ?? 0) + n;
        }
      for (const name of heads) for (const region of ["skin", "hair"]) expect(total[name][VALUES[region]] ?? 0, `${name} ${region}`).toBeGreaterThan(0);
      expect(total[BODY][VALUES.skin]).toBeGreaterThan(0);
      expect(total[BODY][VALUES.hair] ?? 0).toBe(0);
    });
  });
});
