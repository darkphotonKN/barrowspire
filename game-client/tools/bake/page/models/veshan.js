// Ain Veshan's props (FS-R1SG7 §J R41), group `veshan`: the miracle fountain on the plaza, a
// three-tiered round basin whose water spills from tier to tier and brims in the foot basin, its
// `flow` a looped run of frames; Veshani's shrine, a small domed niche with the veiled goddess
// inside and an offering bowl before her; the dry shaft, a mud-brick ring round a dark hole under a
// rope windlass, its heap of pale spoil beside it; and the dovecote, a tall whitewashed mud-brick
// tower pierced with nesting holes, clean.
//
// Authored in code (ADR-0020, ADR-0021) on the same camera, key light and scale as every world
// sheet: one three.js unit is one tile edge (40 world px), +x is world +x, +z is world +y (south,
// toward the viewer), +y is up, and each model's origin is the centre of its footprint, which is
// its keep-out (§C R10). The stone is the desert kit's sandstone (models/desert.js); every colour
// is a BARROW blend through palette.js. Nothing here casts a light, glows or sparkles: the
// fountain's water is only water that should not be there.

import * as THREE from "three";
import { fbm, rng, smoothstep, vnoise } from "../noise.js";
import { mix, shade } from "../palette.js";
import { materials, pixelTexture, plain, textured } from "../materials.js";
import { part, rod, V3 } from "./util.js";
import { roughBox } from "./tower.js";
import { SAND, SANDSTONE, desertMaterials, retinted, sandMound } from "./desert.js";

// ── Palette (BARROW blends only) ─────────────────────────────────────────────────────

// the clear water of the ground's water tile (ground.js), so the fountain reads as the town's
// channels and the oasis do: the cool of necrotic and slate, the light of vellum
const WATER_DEEP = shade(mix("necrotic", "slate", 0.15), 0.62);
const WATER_SHALLOW = shade(mix("necrotic", "slateLight", 0.08), 0.92);
const WATER_SHEEN = mix(mix("necrotic", "vellum", 0.45), "slateLight", 0.1);
// water broken white as it falls: aerated, never bright
const WATER_FALL = mix(WATER_SHEEN, "vellum", 0.25);
// sun-baked mud brick, sand and ochre, and its mortar a shade darker
const MUD = mix(mix("barrowBrown", "vellumDark", 0.55), "pigmentOchre", 0.3);
const MUD_MORTAR = mix(MUD, "barrowDeep", 0.35);
// whitewash over the brick: bone-pale, a touch warm
const WASH = mix("pigmentBone", "vellum", 0.3);
// the spoil out of the shaft, paler than the sand it lies on
const SPOIL = mix(SAND, "vellumDark", 0.22);
const HOLLOW = mix("pitch", "barrowDeep", 0.3);
// Veshani: her carved figure in a pale stone, her veil a dyed linen in a water tint
const FIGURE = mix("pigmentBone", "vellumDark", 0.25);
const VEIL = mix(mix("pigmentLapis", "necrotic", 0.35), "vellum", 0.4);
const PETALS = [mix("pigmentMadder", "oxbloodText", 0.4), mix("pigmentOchre", "brassBright", 0.3), "pigmentBone", mix("pigmentMadder", "pigmentBone", 0.45)];
const TALLOW = mix("vellum", "pigmentBone", 0.4);
const ROPE = mix("vellumDark", "barrowBrown", 0.3);

/** The fountain's loop: `frames` frames at `fps`, one whole cycle of the water (§J R41 `flow`). */
export const FLOW = { frames: 8, fps: 8 };

/**
 * How many whole turns each motion of the water makes over the loop: the rings running out across
 * a pool, the churn where a sheet strikes (two patterns turning against each other), a sheet's
 * coarse and fine streaks, the spring's swell. A whole number each, so the loop closes.
 */
const TURNS = { rings: 1, churn: 1, counterChurn: 2, streak: 1, fineStreak: 2, swell: 1 };

/**
 * Where frame `i` stands in each motion, in turns (one turn is 2π of its wave): `i` is not wrapped,
 * so frame `FLOW.frames` lies a whole number of turns on from frame 0 in every motion.
 */
export function flowPhases(i) {
  const t = i / FLOW.frames;
  return Object.fromEntries(Object.entries(TURNS).map(([k, n]) => [k, n * t]));
}

// ── Materials ────────────────────────────────────────────────────────────────────────

let KIT = null;

/**
 * The props' own materials, built once per bake (seeded, so a re-bake paints alike). The shared
 * sets (`materials`, the desert kit's) always first: where two surfaces meet at one depth the
 * renderer breaks the tie by material id, so a bake of `veshan` alone and one of the whole
 * catalogue must make them in one order. Every water frame is made here too, in frame order.
 */
function veshanMaterials() {
  if (KIT) return KIT;
  materials();
  desertMaterials();
  KIT = {
    // the basins' lips, worn smooth by hands and water: paler, finer, almost no bump
    worn: textured(stoneTexture(7301, 1.12, 0.45), { rough: 0.7, bump: 0.25 }),
    mud: textured(mudTexture(7311, false), { rough: 1, bump: 1.1 }),
    wash: textured(mudTexture(7313, true), { rough: 0.95, bump: 0.5 }),
    hollow: plain(HOLLOW, { rough: 1 }),
    figure: textured(stoneTexture(7321, 1.2, 0.3, FIGURE), { rough: 0.85, bump: 0.3 }),
    veil: plain(VEIL, { rough: 0.95, side: THREE.DoubleSide }),
    tallow: plain(TALLOW, { rough: 0.8 }),
    wick: plain("pitch", { rough: 1 }),
    rope: plain(ROPE, { rough: 1 }),
    copper: plain(mix("copper", "barrowBrown", 0.45), { rough: 0.45, metal: 0.7 }),
    petals: PETALS.map((c) => plain(c, { rough: 0.9, side: THREE.DoubleSide })),
    pool: [],
    fall: [],
  };
  for (let i = 0; i < FLOW.frames; i++) {
    const p = flowPhases(i);
    KIT.pool.push(waterMaterial(poolTexture(p)));
    KIT.fall.push(waterMaterial(fallTexture(p), 0.66));
  }
  return KIT;
}

/** Clear water over stone: a sheen from the sky, no light of its own. `opacity` < 1 for a falling sheet. */
function waterMaterial(map, opacity = 1) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.16, metalness: 0.25 });
  if (opacity < 1) Object.assign(m, { transparent: true, opacity, depthWrite: false });
  return m;
}

/** Sandstone, the desert kit's grain at `lift`, its bump softened by `smooth` (0 sharp, 1 flat). */
function stoneTexture(seed, lift, smooth, base = null) {
  return pixelTexture(128, 128, (x, y) => {
    const m = fbm(x / 14, y / 14, seed, 4, 128 / 14);
    const pit = vnoise(x / 2.2, y / 2.2, seed + 1) > 0.84 ? 1 - 0.2 * (1 - smooth) : 1;
    const c = base ?? mix(SANDSTONE.lo, SANDSTONE.hi, 0.35 + 0.5 * m);
    return shade(c, lift * (0.86 + 0.24 * m * (1 - smooth * 0.5)) * pit);
  });
}

/**
 * Mud brick in courses, a tile edge of wall to the texture: eight courses of bricks laid half-bond,
 * pressed with straw, the mortar a shade darker. `washed`: under whitewash, the courses only a
 * faint relief through it and the wash streaked where the brush went.
 */
function mudTexture(seed, washed) {
  const P = 128;
  const course = P / 8;
  const brick = P / 4;
  return pixelTexture(P, P, (x, y) => {
    const row = Math.floor(y / course);
    const bx = (x + (row % 2) * (brick / 2)) % brick;
    const by = y % course;
    const joint = bx < 2 || by < 2;
    const m = fbm(x / 10, y / 10, seed, 3, P / 10);
    const straw = vnoise(x / 1.5, y / 6, seed + 1) > 0.88 ? 1.08 : 1;
    if (washed) {
      const brush = 0.96 + 0.05 * Math.sin(y * 0.9 + fbm(x / 20, y / 40, seed + 2, 2) * 4);
      return shade(WASH, (joint ? 0.9 : 1) * brush * (0.95 + 0.07 * m));
    }
    const per = 0.9 + 0.16 * vnoise(Math.floor((x + (row % 2) * (brick / 2)) / brick), row, seed + 3);
    return joint ? shade(MUD_MORTAR, 0.85 + 0.2 * m) : shade(MUD, per * straw * (0.82 + 0.3 * m));
  });
}

/**
 * A pool's surface at phases `p` (flowPhases), the texture laid over a disc (u, v across it): rings
 * running out from where a sheet falls in (r 0.72 of the pool, the same for every tier) and from
 * the welling spring at the top bowl's middle, a churn along the fall line.
 */
function poolTexture(p) {
  const P = 128;
  const TAU = Math.PI * 2;
  return pixelTexture(P, P, (x, y) => {
    const dx = (x + 0.5) / (P / 2) - 1;
    const dy = (y + 0.5) / (P / 2) - 1;
    const r = Math.hypot(dx, dy);
    const a = Math.atan2(dy, dx);
    const from = Math.abs(r - 0.72);
    const wave = 0.5 + 0.5 * Math.sin(TAU * (7 * Math.min(from, r) - p.rings));
    const fade = 1 - smoothstep(0.05, 0.45, Math.min(from, r));
    let c = mix(WATER_DEEP, WATER_SHALLOW, 0.35 + 0.35 * fbm(dx * 3 + 3, dy * 3 + 3, 7331, 3));
    c = shade(c, 0.9 + 0.14 * wave * fade);
    c = mix(c, WATER_SHEEN, 0.4 * smoothstep(0.72, 0.98, wave) * fade);
    // the churn where the sheet strikes: broken water, turning with the loop
    const churn = (1 - smoothstep(0.02, 0.07, from)) * (0.55 + 0.45 * Math.sin(23 * a + TAU * p.churn) * Math.sin(37 * a - TAU * p.counterChurn));
    return mix(c, WATER_FALL, 0.55 * churn);
  });
}

/**
 * A falling sheet at phases `p` (flowPhases), laid round a lathe (u round the sheet, v up it):
 * streaks of thicker and thinner water, each column its own, running down a third of the sheet per
 * loop, broken white where it lands.
 */
function fallTexture(p) {
  const W = 64;
  const H = 64;
  const TAU = Math.PI * 2;
  return pixelTexture(W, H, (x, y) => {
    const u = x / W;
    const v = 1 - y / H;
    const col = fbm(u * 16, 0.5, 7341, 2, 16);
    const col2 = fbm(u * 16, 3.5, 7343, 2, 16);
    const streak = 0.5 + 0.25 * Math.sin(TAU * (3 * v + p.streak) + 6 * col) + 0.25 * Math.sin(TAU * (5 * v + p.fineStreak) + 6 * col2);
    const thread = smoothstep(0.35, 0.75, fbm(u * 32, 0.5, 7345, 2, 32));
    const c = mix(WATER_SHALLOW, WATER_FALL, 0.2 + 0.8 * smoothstep(0.25, 0.85, streak) * (0.45 + 0.55 * thread));
    return mix(c, WATER_FALL, 0.5 * (1 - smoothstep(0.04, 0.22, v)));
  });
}

// ── Helpers ──────────────────────────────────────────────────────────────────────────

/** Water and other things that should throw no ground shadow. */
const unshadowed = (mesh) => {
  mesh.userData.noShadow = true;
  return mesh;
};

/**
 * A lathe of `profile` ([r, y] pairs, from the bottom up so its outside faces out), its uv scaled so
 * the texture's one tile edge lies on about one tile edge of the surface, whole repeats round it.
 */
function lathe(profile, material, { segments = 48, x = 0, y = 0, z = 0 } = {}) {
  const pts = profile.map(([r, h]) => new THREE.Vector2(r, h));
  const geo = new THREE.LatheGeometry(pts, segments);
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += pts[i].distanceTo(pts[i - 1]);
  const round = Math.max(1, Math.round(Math.PI * 2 * Math.max(...profile.map(([r]) => r))));
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * round, uv.getY(i) * Math.max(0.25, len));
  return part(geo, material, { x, y, z });
}

/**
 * A box geometry (`BoxGeometry` or tower.js `roughBox`) of `w` × `h` × `d` with its uv scaled per
 * face, so a tile edge of texture lies on a tile edge of every face and a long slab is not smeared.
 */
function tiledBox(geo, w, h, d) {
  // BoxGeometry's faces in order: ±x (d × h), ±y (w × d), ±z (w × h)
  const sizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  const uv = geo.attributes.uv;
  const index = geo.index.array;
  geo.groups.forEach(({ start, count }, k) => {
    const seen = new Set();
    for (let j = start; j < start + count; j++) {
      const v = index[j];
      if (seen.has(v)) continue;
      seen.add(v);
      uv.setXY(v, uv.getX(v) * sizes[k][0], uv.getY(v) * sizes[k][1]);
    }
  });
  return geo;
}

/** A flat disc of water at height `y`, radius `r`, its texture laid across it. */
const pool = (r, y, material) => unshadowed(part(new THREE.CircleGeometry(r, 48), material, { y, rx: -Math.PI / 2 }));

/**
 * The water spilling over a rim, in `n` sheets round the axis with narrow gaps between them, each
 * sheet a strip of `profile` (a lathe from the landing up to the lip), drawn inside face first and
 * outside face over it, so the far side shows through the near. `seed` sets the sheets' widths.
 */
function sheets(profile, material, order, n, seed) {
  const R = rng(seed);
  const g = new THREE.Group();
  const pts = profile.map(([r, h]) => new THREE.Vector2(r, h));
  const step = (Math.PI * 2) / n;
  const faces = [THREE.BackSide, THREE.FrontSide].map((side) => {
    const m = material.clone();
    m.side = side;
    return m;
  });
  for (let k = 0; k < n; k++) {
    const width = step * (0.5 + 0.25 * R());
    const start = k * step + (step - width) * R();
    const geo = new THREE.LatheGeometry(pts, 8, start, width);
    // the streaks a tile edge of texture to a tile edge of water across the sheet
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * width * pts[0].x);
    faces.forEach((m, side) => {
      const mesh = unshadowed(new THREE.Mesh(geo, m));
      mesh.renderOrder = order + side;
      g.add(mesh);
    });
  }
  return g;
}

/**
 * A bowl on a pedestal: its underside swelling from `foot` (the pedestal's radius, at `y0`) to a
 * rounded lip of radius `lip` at height `y1`, worn pale, and its floor `depth` below the lip.
 * Returns the bowl and the radius its water fills to.
 */
function bowl(foot, y0, lip, y1, depth, K, D) {
  const g = new THREE.Group();
  g.add(lathe([[foot, y0], [foot + (lip - foot) * 0.35, y0 + (y1 - y0) * 0.22], [foot + (lip - foot) * 0.75, y0 + (y1 - y0) * 0.6], [lip - 0.02, y1 - 0.06]], D.stone));
  g.add(lathe([[lip - 0.02, y1 - 0.06], [lip, y1 - 0.02], [lip - 0.03, y1 + 0.02], [lip - 0.08, y1 + 0.02], [lip - 0.11, y1 - 0.02]], K.worn));
  g.add(lathe([[lip - 0.11, y1 - 0.02], [lip - 0.18, y1 - depth * 0.6], [lip * 0.45, y1 - depth], [0, y1 - depth]], D.stoneDark));
  return g;
}

// ── The fountain ─────────────────────────────────────────────────────────────────────

/**
 * The fountain's measures, in tile edges: the foot step's radius (its footprint, 200 px across), the
 * foot basin's, and each bowl's lip, radius and height.
 */
const FOUNTAIN = { foot: 2.48, basin: 2.3, middle: { r: 1.25, y: 1.5 }, top: { r: 0.62, y: 2.36 } };

/**
 * The miracle fountain at frame `i` of its `flow`: a round foot basin on a low worn step, its water
 * brimming to the lip; a pedestal rising out of it to a middle bowl, and a slimmer one to the top
 * bowl, each spilling over its rim in thin sheets into the tier below. The top bowl is fed by
 * nothing: the water wells up at its middle round a small stone bud, from no pipe and no spout. The
 * stone is the desert kit's sandstone, the lips paler where hands and water have worn them smooth.
 */
export function fountain(i = 0) {
  const K = veshanMaterials();
  const D = desertMaterials();
  const f = ((i % FLOW.frames) + FLOW.frames) % FLOW.frames;
  const g = new THREE.Group();
  const { foot, basin, middle, top } = FOUNTAIN;
  const footWater = 0.52;

  // the step the basin stands on, and the basin: its wall, then its rounded lip, then the floor
  g.add(lathe([[foot, 0], [foot, 0.08], [foot - 0.04, 0.11], [basin, 0.11]], D.stoneDark));
  g.add(lathe([[basin, 0.11], [basin, 0.42]], D.stone));
  g.add(lathe([[basin, 0.42], [basin - 0.02, 0.5], [basin - 0.08, 0.55], [basin - 0.16, 0.56], [basin - 0.24, 0.53], [basin - 0.26, 0.47]], K.worn));
  g.add(lathe([[basin - 0.26, 0.47], [basin - 0.26, 0.16], [0, 0.16]], D.stoneDark));
  g.add(pool(basin - 0.25, footWater, K.pool[f]));

  // the pedestal: a moulded foot in the water, a shaft with a ring at its middle, the middle bowl
  g.add(lathe([[0.48, 0.16], [0.48, 0.28], [0.38, 0.34], [0.3, 0.4], [0.28, 0.82], [0.33, 0.86], [0.33, 0.92], [0.27, 0.96], [0.25, 1.1]], D.stone));
  g.add(bowl(0.25, 1.1, middle.r, middle.y, 0.16, K, D));
  const midWater = middle.y - 0.015;
  g.add(pool(middle.r - 0.1, midWater, K.pool[f]));

  // the slimmer pedestal and the top bowl
  g.add(lathe([[0.18, middle.y - 0.16], [0.16, middle.y], [0.14, 2.0], [0.18, 2.04], [0.18, 2.08], [0.13, 2.12]], D.stone));
  g.add(bowl(0.13, 2.12, top.r, top.y, 0.1, K, D));
  const topWater = top.y - 0.012;
  g.add(pool(top.r - 0.09, topWater, K.pool[f]));

  // the bud the spring wells round, and the welling: a low swell of water over it, rising and
  // settling once a loop
  g.add(part(new THREE.SphereGeometry(0.08, 12, 8), K.worn, { y: topWater, sy: 0.8 }));
  const swell = 0.06 + 0.025 * (0.5 + 0.5 * Math.sin(Math.PI * 2 * flowPhases(f).swell));
  g.add(unshadowed(part(new THREE.SphereGeometry(0.17, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), K.pool[f], { y: topWater, sy: swell / 0.17 })));

  // the sheets: over the top bowl's rim into the middle pool, over the middle rim into the foot,
  // each falling clear of the stone and flaring a little as it goes
  const fall = (lip, y, to, flare) => [
    [lip + flare, to],
    [lip + flare * 0.72, to + (y - to) * 0.4],
    [lip + flare * 0.4, to + (y - to) * 0.75],
    [lip + flare * 0.15, y - 0.02],
    [lip + 0.01, y + 0.02],
  ];
  g.add(sheets(fall(top.r, top.y, midWater, 0.16), K.fall[f], 2, 7, 7351));
  g.add(sheets(fall(middle.r, middle.y, footWater, 0.22), K.fall[f], 0, 11, 7353));
  return g;
}

// ── Veshani's shrine ─────────────────────────────────────────────────────────────────

/**
 * Veshani's shrine: a small domed niche of sandstone on a stepped platform, its arched mouth to the
 * south (+z, toward the fountain), and inside it the goddess, carved in a pale stone and veiled in
 * dyed linen from crown to knee, her face never shown, her hands folded under the veil. Before her
 * on the step, a shallow copper bowl heaped with petals and a few burnt-down lamp stubs, unlit.
 */
export function shrine() {
  const K = veshanMaterials();
  const D = desertMaterials();
  const R = rng(7401);
  const g = new THREE.Group();
  // the platform, two steps; its top is the floor the niche and the offerings stand on
  g.add(part(tiledBox(roughBox(2.86, 0.18, 1.56, 7402, 0.03), 2.86, 0.18, 1.56), D.stoneDark, { y: 0.09 }));
  g.add(part(tiledBox(roughBox(2.4, 0.14, 1.34, 7403, 0.03), 2.4, 0.14, 1.34), D.stone, { y: 0.25, z: -0.06 }));
  const floor = 0.32;

  // the niche: back wall, two piers, an arched spandrel over the mouth, and its roof slab
  const nz = -0.24;
  const W = 1.5;
  const Dp = 0.86;
  const H = 1.3;
  const mouth = 0.43;
  g.add(part(tiledBox(new THREE.BoxGeometry(W, H, 0.18), W, H, 0.18), D.stone, { y: floor + H / 2, z: nz - Dp / 2 + 0.09 }));
  for (const sx of [-1, 1]) g.add(part(tiledBox(new THREE.BoxGeometry(W / 2 - mouth, H, Dp), W / 2 - mouth, H, Dp), D.stone, { x: sx * (W / 2 + mouth) / 2, y: floor + H / 2, z: nz }));
  const arch = new THREE.Shape();
  arch.moveTo(-mouth, 0);
  arch.absarc(0, 0, mouth, Math.PI, 0, true);
  arch.lineTo(mouth, 0.48);
  arch.lineTo(-mouth, 0.48);
  arch.lineTo(-mouth, 0);
  const spandrel = new THREE.ExtrudeGeometry(arch, { depth: 0.2, bevelEnabled: false, curveSegments: 16 });
  g.add(part(spandrel, D.stone, { y: floor + H - 0.48, z: nz + Dp / 2 - 0.2 }));
  // a moulding round the arch, worn pale
  g.add(part(new THREE.TorusGeometry(mouth + 0.03, 0.035, 6, 24, Math.PI), K.worn, { y: floor + H - 0.48, z: nz + Dp / 2 + 0.01 }));
  g.add(part(tiledBox(roughBox(W + 0.16, 0.14, Dp + 0.12, 7404, 0.02), W + 0.16, 0.14, Dp + 0.12), D.stoneLight, { y: floor + H + 0.07, z: nz }));
  // the dome on its drum, and a small stone finial
  const top = floor + H + 0.14;
  g.add(part(new THREE.CylinderGeometry(0.56, 0.58, 0.14, 32), D.stone, { y: top + 0.07, z: nz }));
  g.add(part(new THREE.SphereGeometry(0.56, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2), D.stoneLight, { y: top + 0.14, z: nz, sy: 0.9 }));
  g.add(part(new THREE.SphereGeometry(0.07, 10, 8), K.worn, { y: top + 0.14 + 0.52, z: nz }));
  g.add(part(new THREE.ConeGeometry(0.035, 0.16, 8), K.worn, { y: top + 0.14 + 0.64, z: nz }));

  // Veshani: a low pedestal, her robed figure, and the veil over all of her but the hem
  const vz = nz;
  g.add(part(new THREE.CylinderGeometry(0.2, 0.22, 0.1, 20), D.stoneLight, { y: floor + 0.05, z: vz }));
  const base = floor + 0.1;
  g.add(lathe([[0.2, 0], [0.19, 0.12], [0.15, 0.4], [0.13, 0.6], [0.1, 0.7], [0, 0.72]], K.figure, { segments: 24, y: base, z: vz }));
  g.add(part(new THREE.SphereGeometry(0.085, 16, 12), K.figure, { y: base + 0.8, z: vz, sy: 1.15 }));
  g.add(lathe([[0.17, 0.32], [0.16, 0.5], [0.14, 0.66], [0.11, 0.76], [0.095, 0.85], [0.06, 0.92], [0, 0.94]], K.veil, { segments: 24, y: base, z: vz }));
  // her hands folded at her breast, under the veil's fall
  g.add(part(new THREE.SphereGeometry(0.06, 10, 8), K.veil, { y: base + 0.56, z: vz + 0.13, sx: 1.4, sy: 0.8 }));

  // the offerings before her on the step: a copper bowl of petals, lamp stubs round it
  const oz = 0.42;
  g.add(lathe([[0.04, 0], [0.16, 0.02], [0.22, 0.07], [0.23, 0.09]], K.copper, { segments: 24, y: floor, z: oz }));
  for (let k = 0; k < 22; k++) {
    const a = R() * Math.PI * 2;
    const d = Math.sqrt(R()) * 0.17;
    g.add(part(new THREE.SphereGeometry(0.035, 6, 4), K.petals[k % K.petals.length], { x: Math.cos(a) * d, y: floor + 0.07 + R() * 0.02, z: oz + Math.sin(a) * d, sy: 0.25, ry: R() * 3, rz: (R() - 0.5) * 0.6 }));
  }
  for (const [x, z, h] of [[-0.42, 0.36, 0.09], [-0.3, 0.56, 0.05], [0.33, 0.52, 0.07], [0.46, 0.3, 0.04], [0.02, 0.68, 0.06]]) {
    g.add(part(new THREE.CylinderGeometry(0.05, 0.06, 0.03, 12), D.stoneDark, { x, y: floor + 0.015, z }));
    g.add(part(new THREE.CylinderGeometry(0.03, 0.035, h, 10), K.tallow, { x, y: floor + 0.03 + h / 2, z }));
    g.add(part(new THREE.CylinderGeometry(0.004, 0.004, 0.02, 4), K.wick, { x, y: floor + 0.04 + h, z }));
  }
  return g;
}

// ── The dry shaft ────────────────────────────────────────────────────────────────────

/**
 * The dry shaft, dug a stride from the spring: a ring of mud brick round a dark hole that falls
 * away out of sight, a windlass over it on two forked posts, its drum wound with rope and the rope
 * let down into the dark; beside it a heap of pale dry spoil, an empty bucket on its side and a few
 * loose bricks. Nothing in it is wet.
 */
export function dryShaft() {
  const K = veshanMaterials();
  const M = materials();
  const R = rng(7501);
  const g = new THREE.Group();
  const cx = 0.05;
  const cz = -0.3;
  const out = 0.62;
  const inn = 0.44;
  // the ring, its coping, and the hole: the inner wall running down into the dark
  const ring = new THREE.Group();
  ring.position.set(cx, 0, cz);
  g.add(ring);
  ring.add(lathe([[out, 0], [out, 0.44], [out - 0.04, 0.5], [inn + 0.04, 0.5], [inn, 0.44], [inn, 0]], K.mud));
  ring.add(lathe([[inn, 0], [inn, -0.8]], K.hollow, { segments: 32 }));
  ring.add(part(new THREE.CircleGeometry(inn, 32), K.hollow, { y: -0.8, rx: -Math.PI / 2 }));

  // the windlass: two forked posts either side, the axle across, a rope drum, a crank
  const post = 0.74;
  const axle = 1.02;
  for (const sx of [-1, 1]) {
    ring.add(rod(V3(sx * post, 0, 0), V3(sx * post, axle - 0.06, 0), 0.06, 0.05, M.wood, 7));
    for (const dz of [-1, 1]) ring.add(rod(V3(sx * post, axle - 0.08, 0), V3(sx * post, axle + 0.1, dz * 0.07), 0.025, 0.02, M.wood, 5));
  }
  ring.add(rod(V3(-post - 0.06, axle, 0), V3(post + 0.06, axle, 0), 0.045, 0.045, M.woodDark, 10));
  ring.add(rod(V3(-0.26, axle, 0), V3(0.26, axle, 0), 0.09, 0.09, K.rope, 16));
  for (let k = -5; k <= 5; k++) ring.add(part(new THREE.TorusGeometry(0.09, 0.012, 4, 16), K.rope, { x: k * 0.048, y: axle, ry: Math.PI / 2 }));
  ring.add(rod(V3(post + 0.06, axle, 0), V3(post + 0.06, axle - 0.26, 0.04), 0.022, 0.022, M.woodDark, 6));
  ring.add(rod(V3(post + 0.06, axle - 0.26, 0.04), V3(post + 0.16, axle - 0.26, 0.04), 0.02, 0.02, M.wood, 6));
  // the rope let down, hanging straight into the hole
  ring.add(rod(V3(0.02, axle - 0.09, 0.0), V3(0.02, -0.4, 0.0), 0.012, 0.012, K.rope, 5));

  // the spoil heap, pale and dry, and what lies by it
  const heap = retinted(sandMound(1.05, 0.92, 0.42, 7503, { lean: 0.5 }), SAND, SPOIL);
  heap.position.set(-0.42, 0, 0.5);
  g.add(heap);
  g.add(retinted(sandMound(0.5, 0.4, 0.14, 7505), SAND, SPOIL).translateX(0.18).translateZ(0.62));
  const bucket = lathe([[0.1, 0], [0.12, 0.02], [0.14, 0.22], [0.13, 0.22], [0.11, 0.03], [0, 0.03]], M.staves, { segments: 16 });
  bucket.rotation.set(Math.PI / 2 - 0.1, 0, 0.6);
  bucket.position.set(0.66, 0.13, 0.62);
  g.add(bucket);
  for (let k = 0; k < 4; k++)
    g.add(part(roughBox(0.22, 0.09, 0.12, 7510 + k, 0.1), K.mud, { x: 0.38 + R() * 0.4, y: 0.045 + (k === 3 ? 0.08 : 0), z: 0.2 + R() * 0.25, ry: R() * 3 }));
  return g;
}

// ── The dovecote ─────────────────────────────────────────────────────────────────────

/** The dovecote's measures: the tower's radius at its foot and its height to the dome's crown. */
const DOVECOTE = { foot: 0.64, wall: 2.7 };

/**
 * The dovecote: a tall round tower of mud brick, whitewashed above a bare mud dado, tapering as it
 * rises, its upper half pierced with row on row of small arched nesting holes, a peg under each
 * second row for a bird to land on; a projecting ledge at the top, a ring of little rounded
 * pinnacles and a low dome over all. A small plank door at its foot faces south. It is clean: no
 * mark of a bird on it anywhere.
 */
export function dovecote() {
  const K = veshanMaterials();
  const M = materials();
  const g = new THREE.Group();
  const { foot, wall } = DOVECOTE;
  const radius = (y) => foot - 0.16 * (y / wall);
  // the bare mud dado, then the washed tower over it
  g.add(lathe([[foot + 0.04, 0], [foot + 0.04, 0.26], [radius(0.3), 0.3]], K.mud));
  g.add(lathe([[radius(0.3), 0.3], [radius(wall), wall]], K.wash));
  // the ledge, the parapet, the pinnacles and the dome
  const r = radius(wall);
  g.add(lathe([[r, wall], [r + 0.08, wall + 0.04], [r + 0.08, wall + 0.1], [r - 0.02, wall + 0.12]], K.wash));
  g.add(lathe([[r - 0.04, wall + 0.12], [r - 0.04, wall + 0.3], [r - 0.12, wall + 0.3]], K.wash));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const p = new THREE.Group();
    p.position.set(Math.cos(a) * (r - 0.08), wall + 0.3, Math.sin(a) * (r - 0.08));
    p.add(part(new THREE.CylinderGeometry(0.06, 0.07, 0.16, 10), K.wash, { y: 0.08 }));
    p.add(part(new THREE.SphereGeometry(0.06, 10, 8), K.wash, { y: 0.17, sy: 1.5 }));
    g.add(p);
  }
  g.add(part(new THREE.SphereGeometry(r - 0.12, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2), K.wash, { y: wall + 0.3, sy: 0.7 }));

  // the nesting holes, row on row round the upper tower, each row set half a hole round from the
  // last; a peg under every second row
  const rows = 7;
  const per = 14;
  for (let row = 0; row < rows; row++) {
    const y = 1.2 + row * 0.2;
    const rr = radius(y);
    for (let k = 0; k < per; k++) {
      const a = ((k + (row % 2) * 0.5) / per) * Math.PI * 2;
      const hole = new THREE.Group();
      hole.position.set(Math.cos(a) * rr, y, Math.sin(a) * rr);
      hole.rotation.y = Math.PI / 2 - a;
      hole.add(part(new THREE.BoxGeometry(0.07, 0.07, 0.03), K.hollow, { y: 0, z: 0.0 }));
      hole.add(part(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 10, 1, false, -Math.PI / 2, Math.PI), K.hollow, { y: 0.035, rx: -Math.PI / 2 }));
      if (row % 2 === 0) hole.add(rod(V3(0, -0.06, 0), V3(0, -0.07, 0.11), 0.008, 0.008, M.wood, 4));
      g.add(hole);
    }
  }
  // the door at the foot, to the south
  const dz = foot + 0.05;
  g.add(part(new THREE.BoxGeometry(0.34, 0.6, 0.04), M.woodDark, { y: 0.3, z: dz }));
  g.add(part(new THREE.BoxGeometry(0.44, 0.07, 0.06), M.wood, { y: 0.63, z: dz + 0.01 }));
  return g;
}

