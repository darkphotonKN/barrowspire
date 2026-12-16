// The wild edge's cold and green pieces (FS-J08ZC §E R27): the grey crag and the mountain mass the
// Greywold Barrens' wilderness is made of (group `wilds_north`), and the low grassy hill of the
// Wayfarers' Road's open country (group `wilds_hills`). They stand only past an outdoor world's
// edge, where nobody walks; the sandstone mesa and cliff are desert.js's.
//
// Authored in code (ADR-0020, ADR-0021) on the same camera, key light and scale as every world
// sheet: one three.js unit is one tile edge, +x is world +x, +z is world +y (south, toward the
// viewer), +y is up; each model's origin is the centre of its footprint. Every colour is a BARROW
// blend (palette.js). The north is cold (ADR-0116): the crag is frost-touched and the mountain
// carries snow on its upper faces. The hill is grassed in the ground tiles' own grass (ground.js),
// so a world's tint reads on it as on its ground. Nothing here is lit, nothing amber.

import * as THREE from "three";
import { clamp, fbm, fbm3, rng, smoothstep, vnoise } from "../noise.js";
import { color, grey, mix, shade } from "../palette.js";
import { materials, pixelTexture, textured } from "../materials.js";
import { MATERIALS as GROUND } from "../ground.js";
import { bush, grassTuft, rock } from "./nature.js";
import { scaled } from "./util.js";

// ── Palette (BARROW blends only) ─────────────────────────────────────────────────────
// a cold grey stone, the Barrens' own slate gone pale with weather
const ROCK_LO = mix("slate", "charcoal", 0.35);
const ROCK_MID = mix("slate", "slateLight", 0.55);
const ROCK_HI = mix(mix("slateLight", "vellumFaint", 0.4), "necrotic", 0.08);
const LICHEN = mix(mix("arcaneDeep", "slateLight", 0.55), "vellumFaint", 0.2);
// hoar frost and old snow: the parchment white cooled toward the necrotic blue-green
const FROST = mix(mix("vellum", "necrotic", 0.3), "slateLight", 0.2);
const SNOW = shade(mix("vellum", "necrotic", 0.22), 1.12);
const SNOW_SHADE = mix(SNOW, "necrotic", 0.35);

let KIT = null;

/**
 * The pieces' own materials, built once per bake. The shared set (`materials`, the rocks' and the
 * pines' stone and bark) always first: where two surfaces meet at one depth the renderer breaks
 * the tie by material id, so a bake of these groups alone and one of the whole catalogue must make
 * them in one order.
 */
function wildsMaterials() {
  if (KIT) return KIT;
  materials();
  KIT = {
    // the stone's grain alone, a grey multiplier: its colour is in the vertex colours (frost, snow)
    rock: textured(grainTexture(7101), { rough: 0.96, bump: 1.4, vc: true, side: THREE.DoubleSide }),
    // the ground tiles' own grass, a tile to a repeat, so the hill's turf is the ground's
    turf: textured(turfTexture(), { rough: 1, bump: 0.6, vc: true }),
  };
  KIT.turf.transparent = true;
  return KIT;
}

/** Stone grain, no hue: speckle, a few cracks and lighter crystals. Tiles one tile edge both ways. */
function grainTexture(seed) {
  const P = 128;
  return pixelTexture(P, P, (x, y) => {
    const u = x / P;
    const v = y / P;
    let g = 0.78 + 0.22 * fbm(u * 8, v * 8, seed, 4, 8);
    g *= 0.9 + 0.14 * vnoise(u * 64, v * 64, seed + 1, 64);
    if (Math.abs(fbm(u * 4, v * 4, seed + 2, 3, 4) - 0.5) < 0.01) g *= 0.86;
    if (vnoise(u * 48, v * 48, seed + 3, 48) > 0.86) g *= 1.08;
    return grey(clamp(g, 0, 1) * 255);
  });
}

/** The ground tiles' grass (ground.js `grass`), unshaded, a tile edge to a repeat. */
function turfTexture() {
  const P = 128;
  return pixelTexture(P, P, (x, y) => GROUND.grass(x / P, y / P, 7).c);
}

/** Linear [r, g, b] of a palette colour, for vertex colours. */
const lin = (c) => {
  const k = color(c);
  return [k.r, k.g, k.b];
};

/** A mesh of the stone, its colours `paint(p, n)` per vertex (p its position, n its normal). */
function stoneMesh(geo, paint) {
  const n = geo.attributes.normal;
  const p = geo.attributes.position;
  const cols = new Float32Array(p.count * 3);
  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) cols.set(lin(paint(P.fromBufferAttribute(p, i), N.fromBufferAttribute(n, i))), i * 3);
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  return new THREE.Mesh(geo, wildsMaterials().rock);
}

/**
 * The cold stone's colour at `p` with normal `n`: grey in beds of its own tones, lichen on the
 * steep faces, frost settled on what faces up (`frost`, how much). `amount` scales its noise (0 at
 * a mountain's ends, where it meets its neighbour), `seed` picks it, `lift` brightens it.
 */
function coldStone(p, n, seed, { amount = 1, frost: hoar = 1, lift = 1.3 } = {}) {
  const t = 0.5 + amount * (fbm3(p.x * 0.7, p.y * 2.2, p.z * 0.7, seed) - 0.5) * 1.5;
  let c = t < 0.5 ? mix(ROCK_LO, ROCK_MID, t * 2) : mix(ROCK_MID, ROCK_HI, (t - 0.5) * 2);
  const lichen = amount * smoothstep(0.62, 0.74, fbm3(p.x * 2.5, p.y * 2.5, p.z * 2.5, seed + 1)) * (1 - Math.abs(n.y));
  c = mix(c, LICHEN, 0.55 * lichen);
  // frost on whatever faces up, thickest in the hollows the noise leaves
  const frost = hoar * smoothstep(0.45, 0.85, n.y) * (0.55 + 0.45 * amount * fbm3(p.x * 3, p.y * 3, p.z * 3, seed + 2));
  return shade(mix(c, FROST, 0.75 * frost), lift);
}

// ── The crag ─────────────────────────────────────────────────────────────────────────

/**
 * One block of the crag: a chunky, faceted stone, `w` × `h` × `d`, narrowing toward its top by
 * `taper`, its base cut flat on the ground. Faceted (the icosahedron is unindexed, so each face
 * keeps its own normal), as broken stone is.
 */
function cragBlock(w, h, d, taper, seed) {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k = 1 + (fbm3(v.x * 1.7 + seed, v.y * 1.7, v.z * 1.7, seed, 2) - 0.5) * 0.7;
    const up = (v.y + 1) / 2;
    const s = 1 - taper * up;
    pos.setXYZ(i, v.x * k * s * w * 0.5, Math.max(0, (v.y * k + 0.55) * h * 0.65), v.z * k * s * d * 0.5);
  }
  geo.computeVertexNormals();
  return geo;
}

/** The crag's blocks by variant: `[x, z, w, h, d, taper, yaw, lean]`, in tile edges. */
const CRAG = [
  // twin fangs over a broken shoulder
  [
    [-0.25, -0.1, 0.95, 2.1, 0.85, 0.55, 0.3, 0.06],
    [0.45, -0.3, 0.75, 1.55, 0.7, 0.6, 1.2, -0.1],
    [0.3, 0.45, 1.1, 0.75, 0.9, 0.3, 0.7, 0],
    [-0.75, 0.4, 0.7, 0.5, 0.6, 0.25, 2.1, 0],
  ],
  // a tilted slab, bedded and broken off
  [
    [0, -0.15, 1.9, 1.35, 0.85, 0.35, 0.45, 0.22],
    [-0.6, 0.5, 0.8, 0.6, 0.7, 0.3, 1.6, 0],
    [0.75, 0.45, 0.6, 0.45, 0.55, 0.3, 0.2, 0],
  ],
  // a low knot of stones round one leaning fang
  [
    [0.15, 0, 0.8, 1.7, 0.75, 0.6, 0.9, -0.18],
    [-0.55, -0.3, 0.95, 0.8, 0.85, 0.3, 0.4, 0],
    [0.7, -0.35, 0.8, 0.65, 0.75, 0.3, 1.9, 0],
    [-0.2, 0.6, 1.0, 0.55, 0.7, 0.25, 0.1, 0],
  ],
];

/**
 * The grey crag (FS-J08ZC §E R27): a knot of broken, faceted grey stone about two and a half tiles
 * across, one or two fangs standing over the rest, frost white on every face that looks up and a
 * crust of lichen down the steep ones, scree and a few stones round its foot. Frost-touched, as the
 * north is (ADR-0116). Three variants (`CRAG`): twin fangs, a tilted slab, and a low knot round one
 * leaning fang.
 */
export function wildCrag(seed = 1) {
  const R = rng(7200 + seed * 13);
  const g = new THREE.Group();
  const s = 7200 + seed * 31;
  CRAG[(seed - 1) % CRAG.length].forEach(([x, z, w, h, d, taper, yaw, lean], i) => {
    const m = stoneMesh(cragBlock(w, h, d, taper, s + i * 7), (p, n) => coldStone(p, n, s + i));
    m.position.set(x, 0, z);
    m.rotation.set(0, yaw, lean);
    g.add(m);
  });
  // scree at the foot, most of it on the faces the viewer sees (+x, +z)
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 3 + R() * Math.PI * 1.1;
    const r = 0.95 + R() * 0.25;
    const sz = 0.12 + R() * 0.14;
    const m = stoneMesh(cragBlock(sz * 1.3, sz, sz, 0.2, s + 50 + i), (p, n) => coldStone(p, n, s + 60));
    m.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    m.rotation.y = R() * Math.PI;
    g.add(m);
  }
  return g;
}

// ── The mountain ─────────────────────────────────────────────────────────────────────

/**
 * The mountain's measures, in tile edges: `span` along its run (the Barrens' north wall lays one
 * every `span`), `depth` across it, the `saddle` (the col's height where two meet) and the `ridge`
 * line's z. Its noise falls to nothing at its two ends, so every variant ends in the one profile and
 * any joins any.
 */
export const WILD_MOUNTAIN = { span: 7, depth: 5.5, saddle: 1.8, ridge: -0.8 };

/** How high a ledge of the mountain's bedded stone stands, tile edges. */
const LEDGE = 0.45;

/** Each variant's peaks along the ridge: `x`, height `h`, and half-width `w`. */
const PEAKS = [
  // one great peak
  [{ x: -0.4, h: 6.2, w: 1.9 }],
  // two, the eastern higher
  [
    { x: -1.5, h: 5.2, w: 1.2 },
    { x: 1.2, h: 6.0, w: 1.4 },
  ],
  // a broad massif with a shoulder to the west
  [
    { x: 0.6, h: 5.6, w: 1.8 },
    { x: -1.7, h: 4.4, w: 1.0 },
  ],
];

/**
 * The mountain mass (FS-J08ZC §E R27): seven tiles of grey mountain along its run, its peak (or
 * peaks) six tiles high, ribbed by spurs and gullies down its face, snow on its upper faces and
 * frost below them, scree and boulders at its foot (ADR-0116: the north is cold). Its two ends fall
 * to a col of one profile, so laid side by side the masses join into a wall (the Barrens' north
 * edge); the last of a run, where a gate's corridor breaks it, shows its stone in section. It runs
 * along world x, its face toward +y (the screen's lower left). Three variants (`PEAKS`): one great
 * peak, twin peaks, and a massif with a shoulder. No ground shadow: it stands behind the map, and a
 * shadow beside it would darken its neighbour at the join.
 */
export function wildMountain(seed = 1) {
  const { span: S, depth: Dp, saddle, ridge } = WILD_MOUNTAIN;
  const peaks = PEAKS[(seed - 1) % PEAKS.length];
  const ns = 7300 + seed * 17;
  const g = new THREE.Group();
  // how much of the piece's own shape shows: none at its ends, where it meets its neighbours
  const ease = (x) => smoothstep(0, 1.3, S / 2 - Math.abs(x));
  const crest = (x) => {
    const e = ease(x);
    let top = 0;
    for (const p of peaks) top = Math.max(top, (p.h - saddle) * Math.exp(-((Math.abs(x - p.x) / p.w) ** 1.4)));
    return saddle + e * top;
  };
  const ridgeZ = (x) => ridge + ease(x) * (fbm(x * 0.45, 3.5, ns, 3) - 0.5) * 0.9;
  const footZ = (x) => Dp / 2 + ease(x) * (fbm(x * 0.6, 7.5, ns + 1, 3) - 0.5) * 1.1;
  // s runs from the back foot (-1) over the ridge (0) to the front foot (1)
  const at = (x, s) => {
    const zr = ridgeZ(x);
    const z = zr + Math.abs(s) * ((s >= 0 ? footZ(x) : -Dp / 2) - zr);
    const c = s >= 0 ? (1 - s) ** 1.55 : (1 - -s) ** 1.2;
    const e = ease(x);
    // spurs and gullies down the fall line, strongest mid-slope; and rough stone over all
    const fall = (1 - Math.abs(2 * fbm(x * 1.1 + z * 0.15, z * 0.3, ns + 2, 2) - 1)) ** 2;
    const rib = (fall - 0.35) * 1.5 * 4 * c * (1 - c) * smoothstep(0, 0.25, s);
    const rough = (fbm3(x * 2.2, c * 3, z * 2.2, ns + 3, 4) - 0.5) * 0.55 * smoothstep(0, 0.12, c);
    const y = crest(x) * c + e * (rib + rough) * smoothstep(0, 0.1, c);
    // ledges where the beds outcrop: each step's riser steep, its tread near flat
    const t = y / LEDGE;
    const step = LEDGE * (Math.floor(t) + smoothstep(0.35, 0.65, t - Math.floor(t)));
    return [x, Math.max(0, y + e * 0.4 * (step - y)), z];
  };

  const NX = S * 14;
  const NS = 72;
  const pos = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j <= NS; j++)
    for (let i = 0; i <= NX; i++) {
      const [x, y, z] = at(-S / 2 + (S * i) / NX, -1 + (2 * j) / NS);
      pos.push(x, y, z);
      // a tile edge to a repeat along the run, so the grain carries over every join
      uv.push(x + S / 2, y + z * 0.5);
    }
  const row = NX + 1;
  for (let j = 0; j < NS; j++)
    for (let i = 0; i < NX; i++) {
      const a = j * row + i;
      idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  g.add(
    stoneMesh(geo, (p, n) => {
      const e = ease(p.x);
      // the snow line wavers along the face; snow holds where the slope lets it
      const line = 3.1 + e * (fbm(p.x * 0.8, p.z * 0.8, ns + 4, 3) - 0.5) * 1.4;
      const lie = smoothstep(0.12, 0.45, n.y) * smoothstep(line - 0.4, line + 0.4, p.y);
      // grey stone, darker than the crag's, frost only high up where the cold holds it
      const rock = coldStone(p, n, ns + 5, { amount: e, frost: 0.7 * smoothstep(1.6, 3.6, p.y), lift: 1.05 });
      if (lie <= 0) return rock;
      const snow = mix(SNOW_SHADE, SNOW, smoothstep(0.4, 0.95, n.y));
      return mix(rock, snow, clamp(lie * (0.75 + 0.5 * e * fbm3(p.x * 3, p.y * 3, p.z * 3, ns + 6)), 0, 1));
    }),
  );

  // the two ends: the one profile on every variant, closed down to the ground
  for (const x of [-S / 2, S / 2]) {
    const ring = [];
    for (let j = 0; j <= NS; j++) ring.push(at(x, -1 + (2 * j) / NS));
    const cp = [];
    const cuv = [];
    const cidx = [];
    cp.push(x, 0, ridge);
    cuv.push(ridge, 0);
    for (const [px, py, pz] of ring) {
      cp.push(px, py, pz);
      cuv.push(pz, py);
    }
    for (let k = 1; k < ring.length; k++) cidx.push(0, k, k + 1);
    const cg = new THREE.BufferGeometry();
    cg.setAttribute("position", new THREE.Float32BufferAttribute(cp, 3));
    cg.setAttribute("uv", new THREE.Float32BufferAttribute(cuv, 2));
    cg.setIndex(cidx);
    cg.computeVertexNormals();
    g.add(stoneMesh(cg, (p, n) => coldStone(p, n, ns + 5, { amount: 0, frost: 0, lift: 1.05 })));
  }

  // boulders at the front foot, clear of the ends
  const R = rng(ns + 7);
  for (let i = 0; i < 5; i++) {
    const x = (R() - 0.5) * (S - 2.6);
    const [, , z] = at(x, 0.97);
    const b = scaled(rock(7400 + seed * 5 + i), 0.55 + R() * 0.5);
    b.position.set(x, 0, z - 0.2 - R() * 0.3);
    g.add(b);
  }
  return g;
}

// ── The hill ─────────────────────────────────────────────────────────────────────────

/** The hill's measures by variant: half-widths `rx`, `rz` and crests `[x, z, h, r]`, tile edges. */
const HILL = [
  // a round hill, a stone on its brow
  { rx: 2.4, rz: 1.9, crests: [[0, -0.1, 0.8, 1.3]] },
  // a long hill, its back lifting to the west
  {
    rx: 2.6,
    rz: 1.5,
    crests: [
      [-0.6, 0, 0.62, 1.6],
      [1.1, 0.1, 0.45, 1.2],
    ],
  },
  // a double hummock
  {
    rx: 2.5,
    rz: 2.0,
    crests: [
      [-0.8, -0.3, 0.58, 1.1],
      [0.9, 0.35, 0.5, 1.0],
    ],
  },
];

/**
 * The low hill (FS-J08ZC §E R27): a soft swell of turf four to six tiles across and well under a
 * tile high, grassed in the ground tiles' own grass so a world's tint reads on it as on its ground,
 * its rim fading into the ground it rises from; tufts of tall grass on it, and on some a stone or a
 * bush. No ground shadow: its slopes are gentler than the light, so it casts none. Three variants
 * (`HILL`): a round hill, a long one, and a double hummock.
 */
export function wildHill(seed = 1) {
  const { rx, rz, crests } = HILL[(seed - 1) % HILL.length];
  const ns = 7500 + seed * 19;
  const R = rng(ns);
  const g = new THREE.Group();
  // the rim, an ellipse worn a little uneven
  const edge = (a) => 1 + (fbm(Math.cos(a) * 1.5 + 3, Math.sin(a) * 1.5 + 3, ns, 3) - 0.5) * 0.25;
  const height = (x, z) => {
    let h = 0;
    for (const [cx, cz, ch, cr] of crests) {
      const d = Math.hypot((x - cx) / cr, (z - cz) / cr);
      h = Math.max(h, ch * Math.exp(-(d * d)));
    }
    return h;
  };
  const RINGS = 24;
  const SEGS = 72;
  const pos = [];
  const uv = [];
  const cols = [];
  const idx = [];
  const W = [1, 1, 1];
  pos.push(0, 0, 0);
  uv.push(0, 0);
  cols.push(...W, 1);
  for (let r = 1; r <= RINGS; r++)
    for (let s = 0; s < SEGS; s++) {
      const a = (s / SEGS) * Math.PI * 2;
      const t = r / RINGS;
      const k = t * edge(a);
      const x = Math.cos(a) * rx * k;
      const z = Math.sin(a) * rz * k;
      // falls to the ground at its rim, whatever its crests
      const y = (height(x, z) + (fbm(x * 1.4, z * 1.4, ns + 1, 3) - 0.5) * 0.08) * (1 - smoothstep(0.55, 1, t));
      pos.push(x, Math.max(0, y), z);
      uv.push(x, z);
      // the turf's rim fades out, so the hill rises from the ground with no line
      cols.push(...W, 1 - smoothstep(0.82, 1, t));
    }
  for (let s = 0; s < SEGS; s++) idx.push(0, 1 + ((s + 1) % SEGS), 1 + s);
  for (let r = 1; r < RINGS; r++)
    for (let s = 0; s < SEGS; s++) {
      const a = 1 + (r - 1) * SEGS + s;
      const b = 1 + (r - 1) * SEGS + ((s + 1) % SEGS);
      const c = 1 + r * SEGS + s;
      const e = 1 + r * SEGS + ((s + 1) % SEGS);
      idx.push(a, b, e, a, e, c);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 4));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, wildsMaterials().turf));

  const on = (x, z) => height(x, z) * (1 - smoothstep(0.55, 1, Math.hypot(x / rx, z / rz)));
  // tufts of tall grass over it, thickest toward its foot
  for (let i = 0; i < 14; i++) {
    const a = R() * Math.PI * 2;
    const t = 0.45 + Math.sqrt(R()) * 0.45;
    const x = Math.cos(a) * rx * t;
    const z = Math.sin(a) * rz * t;
    const tuft = scaled(grassTuft(ns + 10 + i), 0.8 + R() * 0.35);
    tuft.position.set(x, on(x, z) - 0.01, z);
    g.add(tuft);
  }
  // a stone on the round hill's brow, a bush on the long one's flank, both on the hummocks
  const [cx, cz] = crests[0];
  if (seed % 3 !== 2) {
    const st = scaled(rock(ns + 30), 0.5);
    st.position.set(cx + 0.2, on(cx + 0.2, cz + 0.1) - 0.04, cz + 0.1);
    g.add(st);
  }
  if (seed % 3 !== 1) {
    const bx = crests[crests.length - 1][0] + 0.5;
    const bz = crests[crests.length - 1][1] + 0.6;
    const b = scaled(bush(ns + 40), 0.8);
    b.position.set(bx, on(bx, bz) - 0.05, bz);
    g.add(b);
  }
  return g;
}
