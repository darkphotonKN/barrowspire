// The escape door set into its chamber's back wall (FS-36KZS §G R38–R40): an arched barrow doorway
// of dressed stone, made for the chamber's fixed shape (§B R10: the door on the middle cell of the
// chamber's back row, against the back wall). Locked: a stone slab in the arch, dim runes, an iron
// bar across. Unlocked: the bar dropped, the slab sunk into the threshold, the runes lit and cold
// light spilling out of the arch onto the chamber's floor. Open: the passage beyond lit bright, as
// the old free-standing door's `open` was. The unlock's frames run from the locked look to the
// unlocked one: the bar drops, the slab sinks, the runes light (R39).
//
// A door facing north or west stands in its chamber's south or east wall, which the run draws cut
// away at WALL_FRONT so the camera sees over it (dungeon.ts `edgeHeight`); so is the doorway, as
// the walls are, and since the client sorts it just over that wall's pieces (escapeDoor.ts
// `escapeDoorDepth`) it is built over the wall's outer face and top: its lower courses through the
// wall, a sill, the slab's and bar's stubs, the runes on the outer face, and the passage's light
// behind the slab. It carries no light on the floor; the client's own pool lights the chamber.
//
// Authored in code (ADR-0020, ADR-0021) on the shared camera, key light and scale: one three.js
// unit is one tile edge (40 world px), so a floor cell (80 px) is 2 units; +x is world x, +z world
// y, +y up. The origin is the door's cell's centre, where the server stands it; built facing +z
// (south: its back wall north), the wall's face one unit behind it, then turned to its facing. The
// surround stands a little proud of the wall's face, and the opening's dark recess covers the wall
// piece behind it, so the floor's own wall shows round it. Every colour is a BARROW blend (ADR-0013).
//
// Readability (design guideline, "Gameplay accent"): nothing here is amber. The client's outline
// and prompt mark the door actionable; its paint says only locked (cold, dark runes) or unlocked
// (cold light).

import * as THREE from "three";
import { rng, smoothstep } from "../noise.js";
import { color, mix, shade } from "../palette.js";
import { glow, materials, plain } from "../materials.js";
import { part } from "./util.js";
import { roughBox } from "./tower.js";
import { WALL_BACK, WALL_FRONT } from "../dimensions.js";

/** The wall's face behind the door: half a floor cell back from its centre. */
const FACE = -1;
/** The surround's front face, proud of the wall's. */
const FRONT = FACE + 0.2;
/** How deep the surround's stones reach back into the wall: the opening's reveal. */
const DEPTH = 0.34;
/** The opening: its width, the jambs' height to where the arch springs, and the arch's radius. */
const OPEN_W = 1.1;
const JAMB_H = 1.75;
const R = OPEN_W / 2;
/** The slab's full height: the jambs and the round head. */
const SLAB_H = JAMB_H + R;
/** The surround's stones: a jamb's width and the arch ring's thickness. */
const JAMB_W = 0.3;
/** The iron bar's height across the slab when locked; and in a cut-away doorway, low enough that it never rises past the cut as it drops. */
const BAR_Y = 1.1;
const BAR_Y_CUT = 0.85;
/** How far a rough stone's top may rise past its box (tower.js `roughBox` at the jambs' 0.14): a cut stone stops this short of the cut. */
const ROUGH_RISE = 0.015;
/** How far a rune stands off the face it is cut in: past the jambs' jitter and their rough faces. */
const RUNE_OFF = 0.045;
/**
 * A cut-away wall's outer face, the camera's side: the wall's face and a masonry wall's thickness
 * behind it (src/render/world/bake.ts `WALL_FOOT.masonry`, 0.24; a timber wall's 0.18 lies inside it).
 */
const OUTER = FACE - 0.24;

// ── Palette (BARROW blends only) ───────────────────────────────────────────────────
const DRESSED = mix(mix("slateLight", "vellumFaint", 0.36), "barrowBrown", 0.14);
const DRESSED_DARK = shade(DRESSED, 0.78);
const SLAB_STONE = mix(mix("slate", "slateLight", 0.5), "barrowBrown", 0.18);
const RUNE_DIM = shade(mix("necrotic", "slate", 0.5), 0.45);
/** The cold light: necrotic's cold teal paled toward vellum. */
const COLD = mix("necrotic", "vellum", 0.4);
const COLD_BRIGHT = mix(COLD, "vellum", 0.35);

/** The four facings' turns about +y, from the model's own +z (south). */
const TURN = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };

/** The wall height a door facing `facing` stands in: full in a north or west wall, cut away in a south or east one. */
export const wallHeightFor = (facing) => (facing === "n" || facing === "w" ? WALL_FRONT : WALL_BACK);

/** Eased share of `t` through [a, b]: 0 before, 1 after. */
const phase = (t, a, b) => smoothstep(a, b, t);

/**
 * A shape's flat geometry: the opening's outline, a rectangle up to the springing and a half disc
 * over it, `inset` in from the stones on every side, its foot on y = 0.
 */
function openingShape(inset = 0) {
  const r = R - inset;
  const s = new THREE.Shape();
  s.moveTo(-r, 0);
  s.lineTo(r, 0);
  s.lineTo(r, JAMB_H);
  s.absarc(0, JAMB_H, r, 0, Math.PI, false);
  s.lineTo(-r, 0);
  return new THREE.ShapeGeometry(s, 16);
}

/** One wedge stone of the arch ring, spanning angles [a0, a1], `proud` further out at its face. */
function voussoir(a0, a1, thick, proud = 0) {
  const s = new THREE.Shape();
  const r0 = R;
  const r1 = R + thick;
  s.moveTo(Math.cos(a0) * r0, Math.sin(a0) * r0);
  s.absarc(0, 0, r0, a0, a1, false);
  s.lineTo(Math.cos(a1) * r1, Math.sin(a1) * r1);
  s.absarc(0, 0, r1, a1, a0, true);
  s.lineTo(Math.cos(a0) * r0, Math.sin(a0) * r0);
  const geo = new THREE.ExtrudeGeometry(s, { depth: DEPTH + proud, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1, curveSegments: 4 });
  return geo;
}

/** A rune cut into a stone face: an upright stroke and a short cross stroke, the cross's height by `k`. */
function rune(material, k, at, back = false) {
  const g = new THREE.Group();
  g.add(part(new THREE.BoxGeometry(0.035, 0.14, 0.012), material));
  g.add(part(new THREE.BoxGeometry(0.09, 0.03, 0.012), material, { y: (k - 0.5) * 0.08, rz: (k - 0.5) * 0.9 }));
  g.position.set(at.x, at.y, at.z);
  if (back) g.rotation.y = Math.PI;
  g.userData.rune = true;
  return g;
}

/** A flat four-cornered patch of `material` on the floor: its near edge `w0` wide at `z0`, its far `w1` at `z1`. */
function floorPatch(w0, w1, z0, z1, y, material) {
  const geo = new THREE.BufferGeometry();
  const v = [-w0 / 2, y, z0, w0 / 2, y, z0, w1 / 2, y, z1, -w1 / 2, y, z1];
  geo.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  geo.setIndex([0, 2, 1, 0, 3, 2]);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.userData.noShadow = true;
  return mesh;
}

/** The light's falloff across the floor: three layers, each wider and fainter than the one before. */
const SPILL = [
  { w0: OPEN_W * 0.9, w1: OPEN_W * 1.3, len: 0.9, opacity: 0.34 },
  { w0: OPEN_W * 0.95, w1: OPEN_W * 1.8, len: 1.5, opacity: 0.2 },
  { w0: OPEN_W, w1: OPEN_W * 2.3, len: 2.0, opacity: 0.1 },
];

/**
 * The escape door in its wall. `state`: locked | unlocked | open | unlock (the unlock's frame at
 * `t`, 0 the locked look to 1 the unlocked). `facing`: s | e | n | w, away from its back wall.
 */
export function escapeDoorArch(state, facing, t = 0) {
  // how far through the unlock: locked 0, unlocked and open 1
  const u = state === "locked" ? 0 : state === "unlock" ? t : 1;
  const at = {
    open: state === "open",
    bar: phase(u, 0, 0.3),
    sink: phase(u, 0.25, 0.85),
    lit: phase(u, 0.45, 1),
  };
  const g = wallHeightFor(facing) === WALL_FRONT ? cutDoorway(at) : fullDoorway(at, state === "open" ? 1.5 : phase(u, 0.6, 1));
  // the model's own face is +z; the wall behind it stays one unit back whichever way it turns
  const turned = new THREE.Group();
  turned.add(g);
  turned.rotation.y = TURN[facing];
  return turned;
}

/** The parts both doorways share: their stones' materials, the runes' and the passage's light at this point of the unlock. */
function doorwayMaterials({ open, sink, lit }) {
  const M = materials();
  return {
    M,
    stone: plain(DRESSED, { rough: 0.95 }),
    stoneDark: plain(DRESSED_DARK, { rough: 1 }),
    slab: plain(SLAB_STONE, { rough: 0.95 }),
    rune: lit > 0 ? glow(COLD_BRIGHT, 0.4 + 2.4 * lit) : plain(RUNE_DIM, { rough: 0.6 }),
    // the passage behind the slab: dark while shut, lit once the slab has gone
    passage: open ? glow(COLD_BRIGHT, 1.6) : sink > 0 ? glow(shade(COLD, 0.3 + 0.5 * sink), 0.4 + 0.5 * sink) : M.black,
  };
}

/** A jamb's three courses a side on a plinth, each stone a little off true, between `zBack` and `zBack + depth`, none above `top`. */
function jambs(g, mat, zBack, depth, top) {
  const R0 = rng(7311);
  for (const sx of [-1, 1]) {
    const x = sx * (R + JAMB_W / 2);
    g.add(part(roughBox(JAMB_W + 0.1, 0.16, depth + 0.08, 7320 + sx, 0.12), mat.stoneDark, { x, y: 0.08, z: zBack + (depth + 0.08) / 2 - 0.04 }));
    const course = (JAMB_H - 0.16) / 3;
    for (let k = 0; k < 3; k++) {
      const w = JAMB_W + (k === 1 ? 0.06 : 0);
      const jx = (R0() - 0.5) * 0.02;
      const jz = (R0() - 0.5) * 0.02;
      // the course's foot and head, its head cut down to the cut-away wall's
      const foot = 0.16 + course * k + 0.015;
      const head = Math.min(foot + course - 0.03, top);
      if (head - foot < 0.05) continue;
      g.add(
        part(roughBox(w, head - foot, depth, 7330 + k * 3 + sx, 0.14), mat.stone, {
          x: x + sx * (k === 1 ? 0.03 : 0) + jx,
          y: (foot + head) / 2,
          z: zBack + depth / 2 + jz,
        }),
      );
    }
  }
}

/** The runes down each jamb (and on the keystone where it stands), on the face at `z`, turned to face -z when `back`, none above `top`. */
function runes(g, mat, z, back, top, keystone) {
  const R1 = rng(7360);
  const marks = [{ x: 0, y: JAMB_H + R + JAMB_W * 0.55 }];
  for (const sx of [-1, 1]) for (const y of [0.55, 0.95, 1.35]) marks.push({ x: sx * (R + JAMB_W / 2), y });
  for (const m of marks) {
    const k = R1();
    if (m.y + 0.07 > top) continue;
    // the keystone stands proud of the rest
    const proud = m.x === 0 ? keystone : 0;
    g.add(rune(mat.rune, k, { x: m.x, y: m.y, z: z + proud }, back));
  }
}

/** The iron bar across the doorway in two staples at height `y` on the face at `z`, `fall` of the way down to lie at `rest`, moving `out` as it falls. */
function bar(g, mat, { y, z, rest, out }, drop) {
  for (const sx of [-1, 1])
    g.add(part(new THREE.BoxGeometry(0.08, 0.16, 0.06), mat.M.iron, { x: sx * (R + 0.1), y, z }));
  const fall = drop * drop;
  g.add(
    part(new THREE.BoxGeometry(OPEN_W + 0.36, 0.08, 0.07), mat.M.iron, {
      y: y + (rest - y) * fall,
      z: z + Math.sign(out || 1) * 0.04 + out * fall,
      rz: Math.sin(Math.PI * Math.min(1, drop)) * 0.3,
      ry: 0.14 * fall,
    }),
  );
}

/**
 * The doorway in a full back wall (the door facing south or east): the arch, proud of the wall's
 * face, its recess covering the wall behind the opening, and the cold light spilling `spill` out of
 * it onto the chamber's floor.
 */
function fullDoorway(at, spill) {
  const g = new THREE.Group();
  const mat = doorwayMaterials(at);
  const zBack = FRONT - DEPTH;
  jambs(g, mat, zBack, DEPTH, Infinity);
  // the arch ring: seven wedges, the keystone proud and deeper
  const WEDGES = 7;
  const gap = 0.025;
  for (let k = 0; k < WEDGES; k++) {
    const a0 = (Math.PI * k) / WEDGES + gap;
    const a1 = (Math.PI * (k + 1)) / WEDGES - gap;
    const key = k === (WEDGES - 1) / 2;
    const proud = key ? 0.06 : 0;
    g.add(part(voussoir(a0, a1, JAMB_W + (key ? 0.08 : 0), proud), key ? mat.stoneDark : mat.stone, { y: JAMB_H, z: zBack }));
  }
  // the threshold and the slot the slab sinks into
  g.add(part(roughBox(OPEN_W + 0.04, 0.06, DEPTH + 0.1, 7350, 0.1), mat.stoneDark, { y: 0.03, z: zBack + (DEPTH + 0.1) / 2 - 0.05 }));
  g.add(part(new THREE.BoxGeometry(OPEN_W - 0.02, 0.012, 0.16), mat.M.black, { y: 0.062, z: FRONT - DEPTH / 2 }));
  g.add(part(openingShape(), mat.passage, { z: zBack + 0.01 }));

  // the slab: as much of it as stands above the threshold, its round head going under last
  const drop = at.sink * SLAB_H;
  const slabZ = FRONT - DEPTH * 0.45;
  const rect = JAMB_H - drop;
  const slabW = OPEN_W - 0.06;
  if (rect > 0.001) g.add(part(new THREE.BoxGeometry(slabW, rect, 0.14), mat.slab, { y: rect / 2, z: slabZ }));
  const head = Math.min(R - 0.03, SLAB_H - drop);
  if (head > 0.01) {
    const disc = new THREE.CylinderGeometry(R - 0.03, R - 0.03, 0.14, 18, 1, false, -Math.PI / 2, Math.PI);
    // its axis turned to run through the wall, the half disc standing up; squashed as it goes under
    g.add(part(disc, mat.slab, { y: Math.max(0, rect), z: slabZ, rx: -Math.PI / 2, sz: head / (R - 0.03) }));
  }

  runes(g, mat, FRONT + RUNE_OFF, false, Infinity, 0.075);
  bar(g, mat, { y: BAR_Y, z: FRONT + 0.03, rest: 0.05, out: 0.32 }, at.bar);

  // the cold light spilling out of the arch onto the chamber's floor
  if (spill > 0)
    SPILL.forEach((s, k) => {
      const light = new THREE.MeshBasicMaterial({
        color: color(k === 0 ? COLD_BRIGHT : COLD),
        transparent: true,
        opacity: Math.min(0.6, s.opacity * spill),
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      g.add(floorPatch(s.w0, s.w1, FRONT - 0.02, FRONT - 0.02 + s.len, 0.004 + k * 0.002, light));
    });
  return g;
}

/**
 * The doorway in a cut-away wall (the door facing north or west), cut at its height as the wall is.
 * The client sorts it just over the wall's pieces, so it is built over the wall's outer face (the
 * camera's side, `OUTER`) and its top, and fills its own opening, so the wall never shows through:
 * its jambs reach from inside the wall's inner face to proud of its outer face; a sill runs through;
 * the slab fills the wall's thickness, flush with its outer face, the passage's light behind it; the
 * bar and the runes on the outer face. No light on the floor: it would paint over the wall, and the
 * client's own pool lights the chamber.
 */
function cutDoorway(at) {
  const g = new THREE.Group();
  const mat = doorwayMaterials(at);
  const top = WALL_FRONT - ROUGH_RISE;
  const inner = FACE + 0.04;
  const proudOut = OUTER - 0.05;
  const depth = inner - proudOut;
  jambs(g, mat, proudOut, depth, top);
  // the sill through the doorway, proud of the outer face, and the slot the slab sinks into
  g.add(part(roughBox(OPEN_W + 0.04, 0.08, depth + 0.1, 7351, 0.1), mat.stoneDark, { y: 0.04, z: proudOut - 0.1 + (depth + 0.1) / 2 }));
  g.add(part(new THREE.BoxGeometry(OPEN_W - 0.02, 0.012, inner - OUTER - 0.04), mat.M.black, { y: 0.082, z: (inner + OUTER) / 2 }));

  // the passage's light at the wall's inner face, both sides lit: the slab stands against it
  // a copy: the dark passage is the shared black, which nothing else may have turned double-sided
  const passage = mat.passage.clone();
  passage.side = THREE.DoubleSide;
  g.add(part(new THREE.PlaneGeometry(OPEN_W, top), passage, { y: top / 2, z: inner - 0.02 }));
  // the slab: as high as it stands up to the cut, through the wall's thickness
  const stub = Math.min(top, SLAB_H - at.sink * SLAB_H);
  const through = inner - OUTER - 0.03;
  if (stub > 0.001) g.add(part(new THREE.BoxGeometry(OPEN_W - 0.06, stub, through), mat.slab, { y: stub / 2, z: OUTER + 0.005 + through / 2 }));

  runes(g, mat, proudOut - RUNE_OFF, true, top, 0);
  // the bar drops straight down the outer face onto the sill
  bar(g, mat, { y: BAR_Y_CUT, z: proudOut - 0.03, rest: 0.12, out: 0 }, at.bar);
  return g;
}

/** The unlock's baked frames: the first is the locked look, the last the unlocked one (src/render/world/escapeDoor.ts UNLOCK_FRAMES). */
export const UNLOCK_FRAMES = 8;
