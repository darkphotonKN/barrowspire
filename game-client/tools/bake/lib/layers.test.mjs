// The layered player figure as baked (FS-4X983 §B R6-R9, §H R41, lib/layers.mjs): its body sheet
// and Human default head, read from the committed atlases, composited as the client draws them and
// held to today's whole figure, frame for frame.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { decodePng } from "./png.mjs";
import { CLIENT_ROOT } from "./source.mjs";
import { SEAM_TOLERANCE, composite, cutsAcrossHead, difference, frameKeys, seamFaults, wholeFrame } from "./layers.mjs";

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

describe("the mercenary's layered figure as baked (FS-4X983 R41, I-4X983-2)", () => {
  const ART = join(CLIENT_ROOT, "public", "art");
  const manifest = JSON.parse(readFileSync(join(ART, "manifest.json"), "utf8"));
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
  const WHOLE = "char_mercenary_base";
  const BODY = "char_mercenary_base_m";
  const HEAD = "head_mercenary_base_m_human_tied";
  const keys = [...frameKeys(manifest.sheets[BODY])];
  // every frame, measured once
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
  const measures = keys.map((k) => {
    const whole = frame(WHOLE, k);
    const body = frame(BODY, k);
    const head = frame(HEAD, k);
    return {
      k,
      diff: difference(composite(body, head), whole),
      faults: seamFaults(whole, body, head, SEAM_TOLERANCE.faultLevel),
      cuts: cutsAcrossHead(body, head, manifest.sheets[BODY].frameWidth),
      masks: { body: maskCounts(body, frame(BODY, k, true)), head: maskCounts(head, frame(HEAD, k, true)) },
    };
  });
  const VALUES = manifest.masks.values;

  it("bakes the body and its head on today's frame box, every clip and facing", () => {
    for (const name of [BODY, HEAD]) {
      const s = manifest.sheets[name];
      const w = manifest.sheets[WHOLE];
      expect([s.frameWidth, s.frameHeight, s.anchor, s.scale, s.trimmed], name).toEqual([w.frameWidth, w.frameHeight, w.anchor, w.scale, w.trimmed]);
      expect(Object.keys(s.animations)).toEqual(Object.keys(w.animations));
    }
  });

  it(`matches today's sheet frame for frame within the seam tolerance (${SEAM_TOLERANCE.share * 100}% of pixels past ${SEAM_TOLERANCE.level} levels, overall)`, () => {
    const covered = measures.reduce((n, m) => n + m.diff.covered, 0);
    const differing = measures.reduce((n, m) => n + m.diff.differing, 0);
    expect(differing / covered).toBeLessThanOrEqual(SEAM_TOLERANCE.share);
    const worst = measures.reduce((a, m) => (m.diff.share > a.diff.share ? m : a));
    expect(worst.diff.share, `${worst.k.anim} ${worst.k.d}/${worst.k.i}`).toBeLessThanOrEqual(SEAM_TOLERANCE.worst);
  });

  it("draws no head pixel where the body is nearer, and leaves no body hole where the skull is (R6)", () => {
    const faults = measures.filter((m) => m.faults.headOverNearer > SEAM_TOLERANCE.faultPx || m.faults.holes > SEAM_TOLERANCE.faultPx);
    expect(faults.map((m) => `${m.k.anim} ${m.k.d}/${m.k.i}: ${JSON.stringify(m.faults)}`)).toEqual([]);
  });

  it("is held to it where the body does cross the head: some frames' heads are cut by the body", () => {
    expect(measures.filter((m) => m.cuts > 0).length).toBeGreaterThan(0);
  });

  it("masks each layer in its own frame's place, one region a byte, only where the layer has pixels (R9)", () => {
    const allowed = new Set(Object.values(VALUES).map(String));
    for (const m of measures)
      for (const layer of ["body", "head"]) {
        const { counts, clearButMasked } = m.masks[layer];
        expect(Object.keys(counts).filter((v) => !allowed.has(v)), `${layer} ${m.k.anim} ${m.k.d}/${m.k.i}`).toEqual([]);
        expect(clearButMasked, `${layer} ${m.k.anim} ${m.k.d}/${m.k.i}`).toBe(0);
      }
    const total = (layer, region) => measures.reduce((n, m) => n + (m.masks[layer].counts[VALUES[region]] ?? 0), 0);
    // the head: its skin, its hair and beard (the brows ride with them); the body: the bare neck's skin, no hair
    for (const region of ["skin", "hair"]) expect(total("head", region), `head ${region}`).toBeGreaterThan(0);
    expect(total("body", "skin")).toBeGreaterThan(0);
    expect(total("body", "hair")).toBe(0);
  });
});
