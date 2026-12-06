// The tombs' dead (FS-RSRDG §F R42, R43): mummy.js builds the mummy, its gilded elite and the
// mummy-king on the shared humanoid rig, measured here in their bind pose and their clips' poses with
// plain materials (the bake page paints with canvases): the clips the client plays and how long they
// run, the king at boss size against the mummy at the fodder band's top, the rise from lying to
// standing and the call held with the arms flung up.

import { describe, it, expect, vi } from "vitest";
import { BARROW } from "../../../../src/utils/theme";

const rgb = (c) => {
  if (typeof c !== "string") return c;
  const n = parseInt(BARROW[c].slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a, b, t) => rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t);
const shade = (c, v) => rgb(c).map((x) => x * v);

vi.mock("../palette.js", () => ({ cssRgb: () => "", mix, shade, color: () => 0, grey: () => [0, 0, 0] }));
vi.mock("../materials.js", async () => {
  const THREE = await import("three");
  const any = new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.MeshBasicMaterial()) });
  return { materials: () => any, mkCanvas: () => { throw new Error("no canvas in Node"); } };
});
vi.mock("./fabrics.js", async () => {
  const THREE = await import("three");
  const any = new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.MeshBasicMaterial()) });
  return {
    paint: (fn) => ({ tone: fn(0.5, 0.5).c }),
    mat: (tex) => Object.assign(new THREE.MeshBasicMaterial(), { userData: { tone: tex.tone } }),
    pf: () => 0.5,
    pn: () => 0.5,
    fabrics: () => any,
  };
});

const THREE = await import("three");
const { MUMMY_ANIMATIONS, MUMMY_KING_ANIMATIONS, eliteMummy, mummy, mummyKing } = await import("./mummy.js");
const { characterPoses } = await import("./poses.js");

const seconds = (spec) => spec.frames / spec.fps;

/** The highest point of the posed figure over the ground, in world units. */
function height(rig) {
  rig.root.updateMatrixWorld(true);
  let top = -Infinity;
  const v = new THREE.Vector3();
  rig.root.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 3) {
      if (o.isSkinnedMesh) o.getVertexPosition(i, v);
      else v.fromBufferAttribute(pos, i);
      v.applyMatrix4(o.matrixWorld);
      top = Math.max(top, v.y);
    }
  });
  return top;
}

/** Each pose of `anim` applied in turn, `fn(rig, i)` called on it. */
function eachPose(sheet, anim, fn) {
  const { rig, poses } = characterPoses(sheet);
  const mine = poses.filter((p) => p.anim === anim);
  mine.forEach((p) => {
    p.apply();
    rig.root.updateMatrixWorld(true);
    fn(rig, p.i);
  });
  return mine.length;
}

const sheet = (build, animations) => ({ name: build.name, build, animations });
const MUMMY = sheet(mummy, MUMMY_ANIMATIONS);
const KING = sheet(mummyKing, MUMMY_KING_ANIMATIONS);
/** A player's standing height in world units (cast.js: "a player stands about 2"). */
const PLAYER = 2;

describe("the mummy, its elite and the mummy-king (FS-RSRDG §F R42, R43)", () => {
  it("carry the standard four clips and `rise`, the king `call` too, rise over the wake time and call over its 1.0 s wind-up", () => {
    expect(Object.keys(MUMMY_ANIMATIONS)).toEqual(["idle", "walk", "attack", "death", "rise"]);
    expect(Object.keys(MUMMY_KING_ANIMATIONS)).toEqual(["idle", "walk", "attack", "death", "rise", "call"]);
    expect(seconds(MUMMY_ANIMATIONS.rise)).toBeCloseTo(1.2, 1);
    expect(seconds(MUMMY_KING_ANIMATIONS.call)).toBeCloseTo(1.0, 1);
    for (const anim of ["rise", "call"]) expect(MUMMY_KING_ANIMATIONS[anim].loop).toBe(false);
  });

  it("stand the mummy inside the fodder band's top and the king in the boss tier, by standing height", () => {
    let m = 0;
    let k = 0;
    eachPose(MUMMY, "idle", (rig, i) => i === 0 && (m = height(rig)));
    eachPose(KING, "idle", (rig, i) => i === 0 && (k = height(rig)));
    expect(m / PLAYER).toBeGreaterThan(0.85);
    expect(m / PLAYER).toBeLessThanOrEqual(1.05);
    expect(k / PLAYER).toBeGreaterThanOrEqual(1.8);
  });

  it("rises from lying in its sarcophagus to standing: low and flat at the start, upright at the end", () => {
    const tops = [];
    const n = eachPose(MUMMY, "rise", (rig) => tops.push(height(rig)));
    expect(n).toBe(MUMMY_ANIMATIONS.rise.frames);
    let stand = 0;
    eachPose(MUMMY, "idle", (rig, i) => i === 0 && (stand = height(rig)));
    expect(tops[0]).toBeLessThan(0.35 * stand);
    expect(tops.at(-1)).toBeGreaterThan(0.9 * stand);
  });

  it("calls with its arms flung up over its head, held to the clip's end", () => {
    const n = eachPose(KING, "call", (rig, i) => {
      if (i < 2) return;
      const head = new THREE.Vector3().setFromMatrixPosition(rig.bones.head.matrixWorld);
      for (const side of ["L", "R"]) {
        const hand = new THREE.Vector3().setFromMatrixPosition(rig.bones[`hand${side}`].matrixWorld);
        expect(hand.y, `frame ${i} hand${side}`).toBeGreaterThan(head.y);
      }
    });
    expect(n).toBe(MUMMY_KING_ANIMATIONS.call.frames);
  });

  it("winds the grasp up with both hands raised before it lands: a readable wind-up", () => {
    const handsUp = [];
    eachPose(MUMMY, "attack", (rig) => {
      const head = new THREE.Vector3().setFromMatrixPosition(rig.bones.head.matrixWorld);
      handsUp.push(["L", "R"].every((s) => new THREE.Vector3().setFromMatrixPosition(rig.bones[`hand${s}`].matrixWorld).y > head.y));
    });
    // up over its head for at least two frames (a sixth of a second at 12 fps) before the grasp
    expect(handsUp.slice(0, 4).filter(Boolean).length).toBeGreaterThanOrEqual(2);
    expect(handsUp[4]).toBe(false);
  });

  it("gilds the elite: its wrappings a re-tone of the mummy's linen, the build otherwise the same", () => {
    const tones = (build) => {
      const out = new Set();
      build().rig.root.traverse((o) => o.isMesh && o.material.userData?.tone && out.add(o.material.userData.tone.map(Math.round).join(",")));
      return out;
    };
    const plain = tones(mummy);
    const gilded = tones(eliteMummy);
    expect([...gilded].some((t) => !plain.has(t))).toBe(true);
    expect(eliteMummy().rig.H).toBe(mummy().rig.H);
  });
});
