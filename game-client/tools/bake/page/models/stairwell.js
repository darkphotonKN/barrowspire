// The stairs down (FS-2A6D8 §H R43): a stairwell cut into the floor, its treads falling away north
// into the dark under a heavy lintel, a low masonry parapet round three sides and the entrance open
// to the south. The spiral's opposite at a glance: where the stairs up rise out of the floor in a
// lit drum, these sink into it and go dark. Authored in code (ADR-0021) in the tower interior's
// stone (tower.js), on the shared camera, key light and scale: one three.js unit is one tile edge,
// +x is world +x, +z is world +y, +y is up, and the origin is the centre of the footprint.
//
// The bake renders a model with no ground under it, so anything below the floor would show through
// where the floor should hide it. The model carries its own floor as a holdout: flat planes round
// the opening that write depth and no colour, drawn first, so whatever lies below them is hidden and
// the sprite stays transparent there for the client's own ground. They reach as far toward the
// camera as the deepest stone could show (stairwell.test.mjs pins it).
//
// Readability (design guideline, "Gameplay accent"): the amber is on the threshold and the north
// (stepping-off) nosings of the top two treads only, where the player steps in and where the camera
// sees them (stairwell.test.mjs ray-tests it). Every colour is a BARROW blend (ADR-0013).

import * as THREE from "three";
import { smoothstep } from "../noise.js";
import { mix } from "../palette.js";
import { plain } from "../materials.js";
import { part } from "./util.js";
import { masonry, PX, roughBox, stoneMat, towerMaterials } from "./tower.js";
import { ELEVATION } from "../projection.js";

/** The stairwell's opening in the floor, model space: narrower across (x) than along (z). */
export const OPENING = { x0: -0.6, x1: 0.6, z0: -0.8, z1: 0.8 };
const TREADS = 6;
const RISE = 0.15;
const RUN = (OPENING.z1 - OPENING.z0) / TREADS;
/** The bottom tread's top, and how far the well's walls reach below it. */
const DEPTH = TREADS * RISE;
const WALL_FOOT = DEPTH + 0.05;
const WALL_T = 0.1;
/** The parapet round the west, north and east sides: knee-low, so the opening still shows. */
const PARAPET_H = 0.18;
const PARAPET_T = 0.14;

/** Where the pool sits: over the threshold, so it lights the top treads and the way in. */
export const STAIRS_DOWN_LIGHT = [0, 0.4, OPENING.z1 + 0.05];

/** A point `d` below the floor shows where the floor point this far toward the camera does, on x and z. */
const SHIFT = 1 / Math.tan(ELEVATION) / Math.SQRT2;
/** How far the holdout reaches past the opening toward the camera: past the deepest wall's foot. */
const HOLD_REACH = WALL_FOOT * SHIFT + WALL_T + 0.05;

const VOID = mix(mix("pitch", "umber", 0.5), "barrowDeep", 0.15);

/** Darkness falling: albedo multiplier at height y. The floor's lip reads in full; the foot nearly black, never quite. */
const fadeAt = (y) => 1 - 0.86 * smoothstep(0.05, DEPTH, -y);

/** Writes a vertex colour per vertex from its world height (`dy` lifts local y). */
function fadeColours(geo, dy = 0) {
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const f = fadeAt(pos.getY(i) + dy);
    cols[i * 3] = cols[i * 3 + 1] = cols[i * 3 + 2] = f;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  return geo;
}

/** A box from [x0, x1] × [y0, y1] × [z0, z1], its vertices faded by height. */
function fadedBox([x0, x1], [y0, y1], [z0, z1], material, seg = 6) {
  const geo = fadeColours(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0, 1, seg, 1), (y0 + y1) / 2);
  return part(geo, material, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 });
}

/** The floor's stand-in round the opening: depth only, drawn before everything, no shadow. */
function holdout() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, side: THREE.DoubleSide });
  const o = OPENING;
  const back = 0.2;
  const strips = [
    // south and east, toward the camera, far enough for the deepest stone; west and north a hair past the parapet
    [o.x0 - back, o.x1 + HOLD_REACH, o.z1, o.z1 + HOLD_REACH],
    [o.x1, o.x1 + HOLD_REACH, o.z0 - back, o.z1],
    [o.x0 - back, o.x0, o.z0 - back, o.z1],
    [o.x0, o.x1, o.z0 - back, o.z0],
  ];
  for (const [x0, x1, z0, z1] of strips) {
    const m = part(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mat, { x: (x0 + x1) / 2, z: (z0 + z1) / 2, rx: -Math.PI / 2 });
    m.name = "holdout";
    m.renderOrder = -1;
    m.userData.noShadow = true;
    g.add(m);
  }
  return g;
}

export function stairsDown() {
  const T = towerMaterials();
  const g = new THREE.Group();
  const o = OPENING;
  const width = o.x1 - o.x0;
  const length = o.z1 - o.z0;
  // big worn blocks for the treads, the partition walls' coursed stone for the well, both faded
  const treadMat = stoneMat(masonry(128, 128, { key: 5900, course: [128, 128], block: [128, 128], grime: 0.25, damp: 0.3, flaws: 1, lift: 1.25 }), { vc: true, bump: 1 });
  const wellMat = stoneMat(
    masonry(Math.round(length * PX), Math.round(WALL_FOOT * PX), { key: 5910, course: [24, 34], block: [40, 70], lift: 1.05, grime: 0.5, damp: 0.5, moss: 0.25 }),
    { vc: true, bump: 1.3 },
  );

  g.add(holdout());

  // the treads, falling north from the threshold: tread k's top is (k + 1) rises down, its nosing
  // (the edge stepped off going down) on its north edge; each a block reaching under the one before,
  // so no gap shows
  for (let k = 0; k < TREADS; k++) {
    const top = -(k + 1) * RISE;
    const zs = o.z1 - k * RUN;
    // the bottom one runs on under the lintel, into the mouth
    const z0 = k === TREADS - 1 ? zs - RUN - WALL_T : zs - RUN;
    g.add(fadedBox([o.x0, o.x1], [Math.max(top - RISE - 0.03, -WALL_FOOT), top], [z0, zs], treadMat, 3));
    if (k < 2) {
      // the interactable cue on the top two nosings, where the camera sees down past the tread
      // above (a south edge lies under the floor's lip or the tread before)
      const nosing = part(new THREE.BoxGeometry(width - 0.2, 0.02, 0.034), T.amberTrim, { y: top + 0.008, z: zs - RUN + 0.03 });
      nosing.name = "nosing";
      g.add(nosing);
    }
  }

  // the well's west and north faces, the two the camera sees down into (the east and south face
  // away from it); the north wall stands over a dark mouth where the stair carries on under it
  g.add(fadedBox([o.x0 - WALL_T, o.x0], [-WALL_FOOT, 0], [o.z0 - WALL_T, o.z1], wellMat));
  const lintel = -0.42;
  g.add(fadedBox([o.x0 - WALL_T, o.x1 + WALL_T], [lintel, 0], [o.z0 - WALL_T, o.z0], wellMat));
  // a corbel under each end of the lintel
  for (const x of [o.x0 + 0.07, o.x1 - 0.07])
    g.add(part(new THREE.BoxGeometry(0.14, 0.08, WALL_T + 0.02), T.block, { x, y: lintel - 0.04, z: o.z0 - WALL_T / 2 }));
  g.add(part(new THREE.BoxGeometry(width, WALL_FOOT + lintel, 0.02), plain(VOID, { rough: 1 }), { y: (lintel - WALL_FOOT) / 2, z: o.z0 - WALL_T - 0.01 }));

  // the parapet: rough-dressed blocks on the west, north and east sides, a coping along their top,
  // and a squat post either side of the entrance
  const course = (x0, x1, z0, z1, seed) => {
    const along = x1 - x0 > z1 - z0 ? "x" : "z";
    const len = along === "x" ? x1 - x0 : z1 - z0;
    const n = Math.max(2, Math.round(len / 0.34));
    for (let i = 0; i < n; i++) {
      const a = (len / n) * (i + 0.5) - len / 2;
      const w = len / n - 0.012;
      const geo = along === "x" ? roughBox(w, PARAPET_H - 0.04, PARAPET_T, seed + i, 0.12, 2) : roughBox(PARAPET_T, PARAPET_H - 0.04, w, seed + i, 0.12, 2);
      const at = along === "x" ? { x: (x0 + x1) / 2 + a, z: (z0 + z1) / 2 } : { x: (x0 + x1) / 2, z: (z0 + z1) / 2 + a };
      g.add(part(geo, i % 3 === 1 ? T.blockLight : T.block, { ...at, y: (PARAPET_H - 0.04) / 2 }));
    }
    g.add(part(new THREE.BoxGeometry(x1 - x0 + 0.02, 0.04, z1 - z0 + 0.02), T.cap, { x: (x0 + x1) / 2, y: PARAPET_H - 0.02, z: (z0 + z1) / 2 }));
  };
  const post = 0.2;
  course(o.x0 - PARAPET_T, o.x0, o.z0 - PARAPET_T, o.z1 - post, 5920);
  course(o.x0 - PARAPET_T, o.x1 + PARAPET_T, o.z0 - PARAPET_T, o.z0, 5930);
  course(o.x1, o.x1 + PARAPET_T, o.z0 - PARAPET_T, o.z1 - post, 5940);
  for (const x of [o.x0 - PARAPET_T / 2, o.x1 + PARAPET_T / 2]) {
    g.add(part(roughBox(post, 0.3, post, 5950 + Math.round(x * 10), 0.08, 2), T.block, { x, y: 0.15, z: o.z1 - post / 2 }));
    g.add(part(new THREE.BoxGeometry(post + 0.04, 0.05, post + 0.04), T.cap, { x, y: 0.325, z: o.z1 - post / 2 }));
  }

  // the threshold: a worn sill flush with the floor, its inner edge marked
  g.add(part(roughBox(width, 0.03, 0.14, 5960, 0.05, 2), T.blockLight, { y: 0.015, z: o.z1 + 0.07 }));
  const threshold = part(new THREE.BoxGeometry(width - 0.12, 0.016, 0.03), T.amberTrim, { y: 0.03, z: o.z1 + 0.015 });
  threshold.name = "threshold";
  g.add(threshold);
  return g;
}
