// The layered player figures' compositing and R41 gate (FS-4X983 §H R41, lib/layers.mjs), on fixtures:
// the head over the body, the seam faults, and the proof the bake holds each split to its whole figure.
import { describe, it, expect } from "vitest";
import { SEAM_TOLERANCE, composite, cutsAcrossHead, difference, holdToWhole, proofAgainstWhole, seamFaults, seamTolerance } from "./layers.mjs";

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
