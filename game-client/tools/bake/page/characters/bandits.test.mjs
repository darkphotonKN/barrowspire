// The Road's bandits (FS-W7RM2 §G R34): each sheet built by bandits.js and posed exactly as the bake
// poses it (poses.js), with plain materials (the bake page paints with canvases), each keyed by the
// slot it was cut from so a look's cloth reads back: the sheets and their looks, the outlaw clause's
// one red darker than a player's oxblood, no glowing eyes, the helms "some wear", and the legs kept
// inside the clothes through every clip.

import { describe, it, expect, vi } from "vitest";
import { BARROW } from "../../../../src/utils/theme";

const rgb = (c) => {
  if (typeof c !== "string") return c;
  const n = parseInt(BARROW[c].slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a, b, t) => rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t);

/** One plain material per key, tagged with it. */
const keyed = async (tag) => {
  const THREE = await import("three");
  return new Proxy({}, { get: (t, k) => (t[k] ??= Object.assign(new THREE.MeshBasicMaterial(), { userData: { key: `${tag}.${String(k)}` } })) });
};
vi.mock("../materials.js", async () => {
  const M = await keyed("M");
  return { materials: () => M, mkCanvas: () => { throw new Error("no canvas in Node"); } };
});
vi.mock("./fabrics.js", async () => {
  const THREE = await import("three");
  const F = await keyed("F");
  const E = await keyed("E");
  return {
    fabrics: () => F,
    encounterFabrics: () => E,
    encounterVariant: () => E,
    folkFabrics: () => F,
    retonedFabrics: () => F,
    // the bandits' own cloth: a material carrying the tone it was painted in
    mat: (tex) => Object.assign(new THREE.MeshBasicMaterial(), { userData: { tone: tex.tone } }),
    leather: (tone) => ({ tone }),
    wool: (tone) => ({ tone }),
    paint: (fn) => ({ tone: fn(0, 2).c }),
    pf: () => 0.5,
  };
});
vi.mock("../palette.js", () => ({ cssRgb: () => "", mix, shade: (c, v) => rgb(c).map((x) => x * v) }));

const { BANDITS, BANDIT_TONES, banditFabrics } = await import("./bandits.js");
const { characterPoses } = await import("./poses.js");
const { materials } = await import("../materials.js");
const { KNOWN_CLIPPING, MIRRORED_LEGACY, clearanceError, clearanceLimit, legClearance, mirroredGarment } = await import("./clearance.js");

const row = (sheet) => BANDITS.find((c) => c.sheet === sheet);
const worst = (clips) => Object.entries(clips ?? {}).reduce((w, [anim, c]) => (c.px > w.px ? { anim, ...c } : w), { anim: null, px: 0, frame: 0 });
/** Relative luminance of an sRGB triple (0..255). */
const luminance = ([r, g, b]) => {
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
/** Every look of every sheet, with its sheet and the idle clip it plays (`idle`, `idle_b`). */
const LOOKS = BANDITS.flatMap((c) => c.letters.map((letter, k) => ({ look: `${c.sheet.replace(/^npc_/, "")}_${letter}`, c, idle: k === 0 ? "idle" : `idle_${letter}` })));
/** The meshes shown when `c`'s rig is posed on `anim`'s first key, its hidden branches pruned. */
function shownIn(c, anim) {
  const { rig, poses } = characterPoses(c);
  poses.find((p) => p.anim === anim && p.i === 0).apply();
  const out = [];
  const walk = (o) => {
    if (o.visible === false) return;
    if (o.isMesh) out.push(o);
    for (const k of o.children) walk(k);
  };
  walk(rig.root);
  return out;
}

describe("the Road's bandits (FS-W7RM2 §G R34)", () => {
  // the server's BanditLooks (game-service bandits.go): bandit_cutthroat_a|b, bandit_archer_a|b, bandit_brute_a
  it("bakes the five looks on three sheets in one group, `bandits`, each look the server sends", () => {
    expect(LOOKS.map((l) => l.look)).toEqual(["bandit_cutthroat_a", "bandit_cutthroat_b", "bandit_archer_a", "bandit_archer_b", "bandit_brute_a"]);
    for (const c of BANDITS) {
      expect(c.group, c.sheet).toBe("bandits");
      expect(c.trim, c.sheet).toBe(true);
      expect(Object.keys(c.animations), c.sheet).toEqual(["idle", "walk", "attack", "death"]);
    }
  });

  it.each(BANDITS.map((c) => [c.sheet, c]))("%s carries each look as <anim>_<letter> after the plain clips", (sheet, c) => {
    const clips = Object.keys(c.animations);
    expect(Object.keys(characterPoses(c).animations)).toEqual([...clips, ...c.letters.slice(1).flatMap((l) => clips.map((a) => `${a}_${l}`))]);
  });

  it("shoots as the archer class does, the arrow loosed on the strike key", () => {
    expect(row("npc_bandit_archer").build().style.attack).toBe("shot");
  });

  // the outlaw clause: one red, dyed darker than a player's heraldic oxblood, worn by every look
  it("dyes the outlaws' red darker than oxblood, from oxblood toward umber and charcoal, and puts it on every look", () => {
    expect(luminance(BANDIT_TONES.red)).toBeLessThan(luminance(rgb("oxblood")));
    expect(BANDIT_TONES.red[0]).toBeGreaterThan(BANDIT_TONES.red[2]);
    const red = banditFabrics().red;
    for (const { look, c, idle } of LOOKS) expect(shownIn(c, idle).some((m) => m.material === red), look).toBe(true);
  });

  it("gives no outlaw glowing eyes: none wears the hostile eye", () => {
    const eye = materials().hostileEye;
    for (const { look, c, idle } of LOOKS) expect(shownIn(c, idle).filter((m) => m.material === eye), look).toEqual([]);
  });

  // "Some wear helmets" [user]: cutthroat b, archer b and the brute
  it("helms cutthroat b, archer b and the brute, and no other look", () => {
    const helmed = LOOKS.filter(({ c, idle }) => shownIn(c, idle).some((m) => m.userData.helm)).map((l) => l.look);
    expect(helmed).toEqual(["bandit_cutthroat_b", "bandit_archer_b", "bandit_brute_a"]);
  });

  it.each(BANDITS.map((c) => [c.sheet, c]))("%s keeps its legs inside its clothes through every clip, to one baked px at 1x, with no exemption", (sheet, c) => {
    const { rig, poses } = characterPoses(c);
    expect(mirroredGarment(rig)).toBe(false);
    expect(MIRRORED_LEGACY.has(sheet)).toBe(false);
    expect(KNOWN_CLIPPING.has(sheet)).toBe(false);
    const clips = legClearance(rig, poses);
    const w = worst(clips);
    expect(w.px, `${sheet} ${w.anim} frame ${w.frame}`).toBeLessThanOrEqual(clearanceLimit(1));
    expect(clearanceError(sheet, clips, { mirrored: false, known: new Map(), legacy: new Set() })).toBeNull();
  });
});
