// Castle Varnhold's dressing and its grand stairs (FS-94CK3 §J R55, R56): the furniture of a
// kingdom that stopped on oath-day, sized to the server's rects where it collides (§B R11's
// furniture kinds: long_table, high_table, altar_dais, bookcase, reading_table, throne), the rest
// drawn where the golden's furnishing slots say and never blocking. Authored in code (ADR-0020,
// ADR-0021) in the town's wood and the tower's stone (materials.js, tower.js), grey with dust and
// webs: a feast laid and gone to stone, books left open, racks stripped. The stair's sconce is the
// only amber; the keep's window gives a cold grey light.
//
// One three.js unit is one tile edge (40 world px), +x is world +x, +z is world +y (south, toward
// the viewer), +y is up; each model's origin is the centre of its footprint. A wall-hung piece's
// `s` face is on a north wall facing south, its `e` face on a west wall facing east, its back on
// the slot's wall edge half a tile behind the origin.

import * as THREE from "three";
import { fbm, rng, vnoise } from "../noise.js";
import { color, cssRgb, mix, shade } from "../palette.js";
import { canvasTexture, materials, mkCanvas, pixelTexture, plain, textured } from "../materials.js";
import { part, rod, V3 } from "./util.js";
import { PX, masonry, roughBox, stoneMat, towerMaterials } from "./tower.js";
import { lectern } from "./chapel.js";

// ── Footprints (world px, as the server's rects; FS-94CK3 §F) ────────────────────────
const u = (px) => px / 40;
/** The colliding pieces' rects, [along x, along y] for the `x` frame. */
export const RECTS = {
  long_table: [240, 60],
  high_table: [400, 60],
  throne: [80, 60],
  altar_dais: [160, 60],
  bookcase: [200, 40],
  reading_table: [120, 60],
  stairs: [160, 120],
};
/** A table's top height; a seat's. */
const TABLE_TOP = 0.92;
const SEAT = 0.5;
/** Where a wall-hung piece's back stands: the wall's face, half a tile behind the slot. */
const WALL_BACK = -0.5;

// ── Palette (BARROW blends only) ─────────────────────────────────────────────────────
const DUST = mix("vellumFaint", "slateLight", 0.4);
const CLOTH_WHITE = mix(mix("vellumDark", "slateLight", 0.35), "charcoal", 0.15);
const OXBLOOD = mix("oxblood", "barrowDeep", 0.3);
const TOWER_PALE = mix("vellumDark", "slateLight", 0.3);
const GILT = mix(mix("brass", "barrowDeep", 0.45), "umber", 0.15);
const STONE_FOOD = mix("slate", "vellumFaint", 0.4);
const COLD_LIGHT = mix("slateLight", "vellum", 0.4);

let SET = null;

/** The dressing's own materials, once per bake (seeded, so deterministic). */
function dressMaterials() {
  if (SET) return SET;
  const M = materials();
  const T = towerMaterials();
  const flat = (tone, s, o = {}) =>
    textured(
      pixelTexture(128, 128, (x, y) => shade(tone, (0.72 + 0.4 * fbm(x / 12, y / 12, s)) * (0.92 + 0.12 * vnoise(x / 2, y / 2, s + 1)))),
      { rough: o.rough ?? 0.9, bump: o.bump ?? 0.6, metal: o.metal ?? 0, side: o.side },
    );
  // the dust laid over everything: wood gone grey on its top faces
  const dusty = (s) =>
    textured(
      pixelTexture(128, 128, (x, y) => mix(shade(mix("barrowDeep", "barrowBrown", 0.35), 0.7 + 0.18 * Math.sin(x * 0.25 + fbm(x / 30, y / 8, s) * 8) + 0.3 * fbm(x / 6, y / 40, s + 1)), DUST, 0.35 + 0.3 * fbm(x / 14, y / 14, s + 2))),
      { rough: 0.95, bump: 0.5 },
    );
  SET = {
    M,
    T,
    wood: M.woodDark,
    beam: M.beam,
    dust: dusty(7101),
    cloth: flat(CLOTH_WHITE, 7103, { side: THREE.DoubleSide, bump: 0.3 }),
    oxblood: flat(OXBLOOD, 7105, { side: THREE.DoubleSide, bump: 0.3 }),
    pale: flat(TOWER_PALE, 7107, { side: THREE.DoubleSide, bump: 0.3 }),
    gilt: flat(GILT, 7109, { metal: 0.6, rough: 0.5 }),
    food: flat(STONE_FOOD, 7111, { rough: 1 }),
    iron: M.iron,
    steel: M.steel,
    rust: T.rust,
    web: T.web,
    stone: T.block,
    stoneLight: T.blockLight,
    cap: T.cap,
    dark: plain(mix("pitch", "charcoal", 0.3), { rough: 1 }),
    void: new THREE.MeshBasicMaterial({ color: color("pitch") }),
    books: [mix("oxblood", "barrowDeep", 0.5), mix("barrowBrown", "barrowDeep", 0.3), mix("arcaneDeep", "charcoal", 0.5), mix("slate", "barrowDeep", 0.4), mix("brass", "barrowDeep", 0.55)].map((c, i) => flat(c, 7120 + i, { rough: 0.85 })),
    window: new THREE.MeshStandardMaterial({ color: color("pitch"), emissive: color(COLD_LIGHT), emissiveIntensity: 0.6 }),
    flame: M.flame,
    coal: M.coal,
    vellum: M.vellum,
    leather: M.leather,
  };
  return SET;
}

const box = (w, h, d, mat, o = {}) => part(new THREE.BoxGeometry(w, h, d), mat, o);
/** The `y` frame of a piece built along x: turned a quarter, so it runs along world y. */
const onAxis = (g, axis) => {
  if (axis === "y") g.rotation.y = Math.PI / 2;
  return g;
};
/**
 * A wall-hung piece's facing: `s` as built (on a north wall), `e` turned onto a west wall. It hangs
 * clear of the ground, so a hidden guide at its slot's foot keeps the anchor (the slot) inside its
 * frame, as tower.js's frame guides do: still counted by the bake's framing, never drawn.
 */
const onWall = (g, facing) => {
  const guide = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), new THREE.MeshBasicMaterial());
  guide.visible = false;
  g.add(guide);
  if (facing === "e") g.rotation.y = Math.PI / 2;
  return g;
};
/** A trestle table's legs under a top `L` × `D` at `top`: trestles at its ends and middle. */
function trestles(g, K, L, D, top, n = 3) {
  for (let i = 0; i < n; i++) {
    const tx = -L / 2 + 0.4 + (i * (L - 0.8)) / (n - 1);
    g.add(box(0.13, 0.09, D - 0.08, K.beam, { x: tx, y: 0.045 }));
    g.add(box(0.11, top - 0.15, 0.15, K.wood, { x: tx, y: 0.09 + (top - 0.15) / 2 }));
    g.add(box(0.11, 0.07, D - 0.16, K.beam, { x: tx, y: top - 0.1 }));
  }
  g.add(box(L - 0.8, 0.1, 0.07, K.beam, { y: 0.32 }));
}
/** The feast gone to stone on a table: plates, cups, a loaf, a cold candlestick per few places. */
function feast(g, K, L, D, top, seed) {
  const R = rng(seed);
  const places = Math.floor(L / 0.8);
  for (let i = 0; i < places; i++) {
    const x = -L / 2 + 0.4 + i * ((L - 0.8) / Math.max(1, places - 1));
    for (const sz of [-1, 1]) {
      g.add(part(new THREE.CylinderGeometry(0.12, 0.1, 0.02, 10), K.iron, { x, y: top + 0.01, z: sz * (D / 2 - 0.2) }));
      if (R() < 0.6) g.add(part(new THREE.CylinderGeometry(0.035, 0.03, 0.12, 8), K.gilt, { x: x + 0.16, y: top + 0.06, z: sz * (D / 2 - 0.26) }));
      if (R() < 0.4) g.add(part(new THREE.SphereGeometry(0.06, 7, 5), K.food, { x, y: top + 0.05, z: sz * (D / 2 - 0.2), sy: 0.6 }));
    }
    if (i % 3 === 1) {
      g.add(part(new THREE.CylinderGeometry(0.05, 0.07, 0.04, 8), K.gilt, { x, y: top + 0.02 }));
      g.add(part(new THREE.CylinderGeometry(0.014, 0.014, 0.26, 6), K.gilt, { x, y: top + 0.15 }));
      g.add(part(new THREE.CylinderGeometry(0.024, 0.024, 0.08, 6), K.cloth, { x, y: top + 0.32 }));
    }
  }
}

// ── The hall ─────────────────────────────────────────────────────────────────────────

/**
 * A long trestle table (R55, rect 240 × 60): three dusty boards on trestles, the oath-day feast
 * still laid on it, gone to stone. `axis` the way it runs.
 */
export function castleLongTable(axis) {
  const K = dressMaterials();
  const [L, D] = RECTS.long_table.map(u);
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) g.add(box(L, 0.07, D / 3 - 0.01, K.dust, { y: TABLE_TOP - 0.035, z: -D / 2 + (i + 0.5) * (D / 3) }));
  trestles(g, K, L, D, TABLE_TOP);
  feast(g, K, L, D, TABLE_TOP, 7131);
  return onAxis(g, axis);
}

/**
 * The high table (R55, rect 400 × 60): the lord's board across the hall's end, a pale cloth over it
 * hanging to the floor in front, an oxblood runner down it, the high places set, a great empty
 * chair at its middle behind it.
 */
export function highTable() {
  const K = dressMaterials();
  const [L, D] = RECTS.high_table.map(u);
  const g = new THREE.Group();
  g.add(box(L, 0.07, D, K.dust, { y: TABLE_TOP - 0.035 }));
  trestles(g, K, L, D, TABLE_TOP, 4);
  // the cloth: over the top, hanging to the floor before it, ragged at the hem
  g.add(box(L - 0.04, 0.012, D - 0.02, K.cloth, { y: TABLE_TOP + 0.006 }));
  g.add(box(L - 0.04, TABLE_TOP - 0.06, 0.012, K.cloth, { y: (TABLE_TOP + 0.06) / 2, z: D / 2 - 0.02 }));
  g.add(box(L - 0.6, 0.008, 0.36, K.oxblood, { y: TABLE_TOP + 0.016 }));
  feast(g, K, L, D, TABLE_TOP + 0.012, 7133);
  // the lord's chair behind the middle, its back high
  const chair = new THREE.Group();
  chair.add(box(0.7, 0.08, 0.6, K.wood, { y: SEAT }));
  chair.add(box(0.7, 1.4, 0.1, K.wood, { y: SEAT + 0.7, z: -0.3 }));
  chair.add(box(0.5, 0.9, 0.02, K.oxblood, { y: SEAT + 0.7, z: -0.24 }));
  for (const [x, z] of [
    [-0.3, -0.25],
    [0.3, -0.25],
    [-0.3, 0.25],
    [0.3, 0.25],
  ])
    chair.add(box(0.07, SEAT, 0.07, K.beam, { x, y: SEAT / 2, z }));
  chair.position.set(0, 0, -D / 2 - 0.15);
  g.add(chair);
  return g;
}

/** A bench (R55): a long plank seat on two splayed ends, dust on it; it never blocks. */
export function castleBench(axis) {
  const K = dressMaterials();
  const g = new THREE.Group();
  const L = 2.8;
  g.add(box(L, 0.07, 0.36, K.dust, { y: SEAT - 0.03 }));
  for (const sx of [-1, 1]) {
    g.add(box(0.07, SEAT - 0.06, 0.32, K.wood, { x: sx * (L / 2 - 0.3), y: (SEAT - 0.06) / 2 }));
    g.add(box(0.12, 0.05, 0.4, K.beam, { x: sx * (L / 2 - 0.3), y: 0.025 }));
  }
  g.add(box(L - 0.7, 0.06, 0.05, K.beam, { y: 0.2 }));
  return onAxis(g, axis);
}

/**
 * The throne (R55, rect 80 × 60) on a drawn dais: a high-backed chair of black oak and iron,
 * Varnhold's tower carved in its back over an oxblood cushion, on a stepped stone dais drawn
 * wider than the rect (the dais never blocks). `n` faces north (F4's throne, its back to the south
 * wall, facing the great doors), `s` south.
 */
export function throne(facing) {
  const K = dressMaterials();
  const [W, D] = RECTS.throne.map(u);
  const g = new THREE.Group();
  // the dais: two steps, flagged, drawn round the throne's rect
  g.add(box(W + 1.6, 0.16, D + 1.2, K.stone, { y: 0.08, z: 0.15 }));
  g.add(box(W + 0.7, 0.16, D + 0.5, K.stoneLight, { y: 0.24 }));
  // the throne itself, its rect W × D on the dais's top
  const t = new THREE.Group();
  t.userData.collider = true;
  const seat = 0.32 + SEAT;
  t.add(box(W, seat - 0.32, D, K.wood, { y: 0.32 + (seat - 0.32) / 2 }));
  t.add(box(W - 0.2, 0.1, D - 0.2, K.oxblood, { y: seat + 0.05, z: 0.04 }));
  t.add(box(W, 2.1, 0.18, K.wood, { y: seat + 1.05, z: -D / 2 + 0.09 }));
  // the back's crown: a crenellated top, iron finials
  for (let i = 0; i < 5; i++) t.add(box(0.22, 0.24, 0.18, K.wood, { x: -W / 2 + 0.2 + i * ((W - 0.4) / 4), y: seat + 2.22, z: -D / 2 + 0.09 }));
  for (const sx of [-1, 1]) {
    t.add(box(0.18, 0.6, D, K.wood, { x: sx * (W / 2 - 0.09), y: seat + 0.3 }));
    t.add(part(new THREE.ConeGeometry(0.07, 0.3, 6), K.iron, { x: sx * (W / 2 - 0.1), y: seat + 2.5, z: -D / 2 + 0.09 }));
  }
  // the tower carved in the back, pale, over an oxblood field
  t.add(box(0.9, 1.3, 0.02, K.oxblood, { y: seat + 1.1, z: -D / 2 + 0.19 }));
  t.add(box(0.26, 0.8, 0.03, K.pale, { y: seat + 1.0, z: -D / 2 + 0.2 }));
  for (const dx of [-0.1, 0, 0.1]) t.add(box(0.07, 0.12, 0.03, K.pale, { x: dx, y: seat + 1.46, z: -D / 2 + 0.2 }));
  g.add(t);
  if (facing === "n") g.rotation.y = Math.PI;
  return g;
}

// ── The chapel ───────────────────────────────────────────────────────────────────────

/**
 * The chapel altar (R55) on its dais rect (160 × 60 along its length): a stone table on a stone
 * dais, a pale cloth over it, the oath book open on it between two cold candlesticks, Varnhold's
 * tower on a panel in front. `y` runs along world y facing west (F1's chapel altar against the east
 * wall); `x` along world x facing south.
 */
export function castleAltar(axis) {
  const K = dressMaterials();
  const [L, D] = RECTS.altar_dais.map(u);
  const g = new THREE.Group();
  g.add(box(L, 0.18, D, K.stone, { y: 0.09 }));
  g.add(part(roughBox(L - 0.5, 0.82, D - 0.55, 7141, 0.04), K.stoneLight, { y: 0.18 + 0.41 }));
  g.add(box(L - 0.3, 0.1, D - 0.4, K.cap, { y: 1.05 }));
  g.add(box(L - 0.36, 0.012, D - 0.36, K.cloth, { y: 1.106 }));
  g.add(box(L - 0.36, 0.5, 0.012, K.cloth, { y: 0.86, z: (D - 0.36) / 2 }));
  // the tower on the altar's front panel
  g.add(box(0.5, 0.5, 0.012, K.oxblood, { y: 0.55, z: (D - 0.55) / 2 + 0.01 }));
  g.add(box(0.14, 0.32, 0.016, K.pale, { y: 0.52, z: (D - 0.55) / 2 + 0.018 }));
  // the open book and the candlesticks
  for (const sx of [-1, 1]) {
    g.add(box(0.24, 0.03, 0.32, K.vellum, { x: sx * 0.13, y: 1.13, rz: sx * -0.08 }));
    g.add(part(new THREE.CylinderGeometry(0.05, 0.07, 0.04, 8), K.gilt, { x: sx * 1.1, y: 1.13 }));
    g.add(part(new THREE.CylinderGeometry(0.016, 0.016, 0.34, 6), K.gilt, { x: sx * 1.1, y: 1.3 }));
    g.add(part(new THREE.CylinderGeometry(0.026, 0.026, 0.14, 6), K.cloth, { x: sx * 1.1, y: 1.52 }));
  }
  g.add(box(0.5, 0.02, 0.36, K.leather, { y: 1.12 }));
  if (axis === "y") g.rotation.y = -Math.PI / 2;
  return g;
}

// ── The library and the armoury ──────────────────────────────────────────────────────

/**
 * A bookcase (R55, rect 200 × 40): a tall dark case of five shelves crammed with books, gaps where
 * some fell, webs in its top corners. Its face to +z (`x`), or to +x (`y`).
 */
export function bookcase(axis) {
  const K = dressMaterials();
  const [L, D] = RECTS.bookcase.map(u);
  const H = 2.6;
  const g = new THREE.Group();
  g.add(box(L, H, 0.06, K.wood, { y: H / 2, z: -D / 2 + 0.03 }));
  for (const sx of [-1, 1]) g.add(box(0.08, H, D, K.wood, { x: sx * (L / 2 - 0.04), y: H / 2 }));
  g.add(box(L + 0.08, 0.1, D + 0.06, K.beam, { y: H + 0.05 }));
  const R = rng(7151);
  const shelves = 5;
  for (let k = 0; k < shelves; k++) {
    const y = 0.08 + k * ((H - 0.2) / shelves);
    g.add(box(L - 0.12, 0.05, D - 0.06, K.dust, { y }));
    let x = -L / 2 + 0.1;
    while (x < L / 2 - 0.15) {
      const w = 0.05 + R() * 0.05;
      if (R() < 0.12) {
        x += 0.2 + R() * 0.2;
        continue;
      }
      const h = 0.28 + R() * 0.16;
      const lean = R() < 0.08 ? 0.35 : 0;
      g.add(box(w, h, D - 0.14, K.books[Math.floor(R() * K.books.length)], { x: x + w / 2, y: y + 0.025 + h / 2, z: 0.02, rz: lean }));
      x += w + 0.008;
    }
  }
  g.add(part(new THREE.PlaneGeometry(0.6, 0.6), K.web, { x: -L / 2 + 0.38, y: H - 0.36, z: D / 2 - 0.02 }));
  g.add(part(new THREE.PlaneGeometry(0.5, 0.5), K.web, { x: L / 2 - 0.33, y: H - 0.32, z: D / 2 - 0.02, rz: -Math.PI / 2 }));
  return onAxis(g, axis);
}

/** A reading table (R55, rect 120 × 60): a heavy table, a book left open on it, a stub of candle, a chair pushed back. */
export function readingTable() {
  const K = dressMaterials();
  const [L, D] = RECTS.reading_table.map(u);
  const g = new THREE.Group();
  g.add(box(L, 0.08, D, K.dust, { y: TABLE_TOP - 0.04 }));
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])
    g.add(box(0.1, TABLE_TOP - 0.08, 0.1, K.wood, { x: x * (L / 2 - 0.1), y: (TABLE_TOP - 0.08) / 2, z: z * (D / 2 - 0.1) }));
  for (const sx of [-1, 1]) g.add(box(0.36, 0.025, 0.46, K.vellum, { x: sx * 0.19 - 0.3, y: TABLE_TOP + 0.02, rz: sx * -0.06 }));
  g.add(box(0.78, 0.02, 0.5, K.leather, { x: -0.3, y: TABLE_TOP + 0.005 }));
  g.add(part(new THREE.CylinderGeometry(0.05, 0.06, 0.03, 8), K.iron, { x: 0.8, y: TABLE_TOP + 0.015, z: -0.2 }));
  g.add(part(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 6), K.cloth, { x: 0.8, y: TABLE_TOP + 0.08, z: -0.2 }));
  g.add(box(0.8, 0.015, 0.4, K.vellum, { x: 0.55, y: TABLE_TOP + 0.01, z: 0.2, ry: 0.3 }));
  return g;
}

/** An armour stand (R55): a cross-post wearing a dented cuirass, mail and a helm, a shield at its foot. */
export function armourStand() {
  const K = dressMaterials();
  const g = new THREE.Group();
  g.add(box(0.5, 0.06, 0.5, K.beam, { y: 0.03 }));
  g.add(box(0.07, 1.5, 0.07, K.wood, { y: 0.78 }));
  g.add(box(0.6, 0.06, 0.06, K.wood, { y: 1.42 }));
  g.add(part(new THREE.CylinderGeometry(0.2, 0.16, 0.55, 12), K.rust, { y: 1.2, sz: 0.7 }));
  g.add(part(new THREE.CylinderGeometry(0.18, 0.22, 0.35, 12, 1, true), K.iron, { y: 0.82, sz: 0.75 }));
  for (const sx of [-1, 1]) g.add(part(new THREE.SphereGeometry(0.11, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), K.rust, { x: sx * 0.26, y: 1.38, rz: -sx * 0.4 }));
  g.add(part(new THREE.CylinderGeometry(0.11, 0.12, 0.24, 10), K.rust, { y: 1.62 }));
  g.add(part(new THREE.SphereGeometry(0.11, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.35), K.rust, { y: 1.74 }));
  g.add(box(0.16, 0.025, 0.02, K.dark, { y: 1.64, z: 0.115 }));
  // the shield leant at its foot
  const sh = new THREE.Shape();
  sh.moveTo(-0.22, 0.32);
  sh.lineTo(0.22, 0.32);
  sh.quadraticCurveTo(0.22, -0.1, 0, -0.32);
  sh.quadraticCurveTo(-0.22, -0.1, -0.22, 0.32);
  g.add(part(new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false }), [K.oxblood, K.wood], { y: 0.34, z: 0.28, rx: -0.3 }));
  return g;
}

/**
 * A weapon rack (R55): a wall-backed frame of pegs. `full` holds swords and spears in their rows;
 * `bare` is stripped but for a broken haft ("every rack is bare but one"). Its face to +z (`x`) or
 * to +x (`y`).
 */
export function weaponRack(axis, state) {
  const K = dressMaterials();
  const g = new THREE.Group();
  const L = 2.2;
  g.add(box(L, 0.08, 0.36, K.beam, { y: 0.04 }));
  for (const sx of [-1, 0, 1]) g.add(box(0.08, 1.9, 0.08, K.wood, { x: sx * (L / 2 - 0.06), y: 0.95, z: -0.12 }));
  for (const y of [0.55, 1.7]) g.add(box(L, 0.07, 0.1, K.wood, { y, z: -0.12 }));
  const R = rng(state === "full" ? 7161 : 7162);
  for (let i = 0; i < 9; i++) {
    const x = -L / 2 + 0.2 + i * ((L - 0.4) / 8);
    g.add(box(0.03, 0.03, 0.12, K.wood, { x, y: 1.7, z: -0.04 }));
    if (state === "full") {
      if (i % 2 === 0) {
        g.add(box(0.035, 1.05, 0.012, K.steel, { x, y: 1.1, z: 0.0 }));
        g.add(box(0.16, 0.025, 0.03, K.iron, { x, y: 0.56, z: 0.0 }));
        g.add(box(0.03, 0.22, 0.03, K.leather, { x, y: 0.42, z: 0.0 }));
      } else {
        g.add(rod(V3(x, 0.08, 0.04), V3(x + (R() - 0.5) * 0.06, 2.1, -0.02), 0.018, 0.016, K.wood, 5));
        g.add(part(new THREE.ConeGeometry(0.035, 0.22, 4), K.steel, { x, y: 2.2, z: -0.02 }));
      }
    }
  }
  if (state === "bare") g.add(rod(V3(0.3, 0.08, 0.05), V3(0.22, 0.95, -0.02), 0.018, 0.016, K.wood, 5));
  return onAxis(g, axis);
}

// ── Wall pieces ──────────────────────────────────────────────────────────────────────

/** A wall banner (R55): Varnhold's tower on oxblood, hung from an iron rod, worn at its tongued hem. */
export function wallBanner(facing) {
  const K = dressMaterials();
  const g = new THREE.Group();
  const bw = 0.8;
  const bh = 2.2;
  const z = WALL_BACK + 0.06;
  const top = 3.1;
  g.add(part(new THREE.CylinderGeometry(0.015, 0.015, bw + 0.2, 6), K.iron, { y: top, z, rz: Math.PI / 2 }));
  const geo = new THREE.PlaneGeometry(bw, bh, 8, 16);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = (y + bh / 2) / bh;
    // a swallow-tailed hem
    const notch = t < 0.12 ? Math.abs(x) < 0.1 ? 0.15 * (1 - t / 0.12) : 0 : 0;
    pos.setXYZ(i, x, y + notch, Math.sin((x / bw) * Math.PI * 2) * 0.015);
  }
  geo.computeVertexNormals();
  g.add(part(geo, K.oxblood, { y: top - bh / 2 - 0.02, z: z + 0.01 }));
  g.add(box(0.2, 0.9, 0.012, K.pale, { y: top - 1.1, z: z + 0.025 }));
  for (const dx of [-0.07, 0, 0.07]) g.add(box(0.05, 0.1, 0.012, K.pale, { x: dx, y: top - 0.6, z: z + 0.025 }));
  g.add(box(0.06, 0.18, 0.012, K.dark, { y: top - 1.46, z: z + 0.03 }));
  return onWall(g, facing);
}

/**
 * A portrait (R55): a lord in a gilt frame, stern, dark with age. `cut`: the last frame, empty, the
 * canvas cut out of it and hanging in a flap.
 */
export function portrait(facing, which) {
  const K = dressMaterials();
  const g = new THREE.Group();
  const w = 0.9;
  const h = 1.2;
  const y = 2.0;
  const z = WALL_BACK + 0.05;
  for (const [x, yy, bw, bh] of [
    [0, h / 2, w + 0.12, 0.1],
    [0, -h / 2, w + 0.12, 0.1],
    [w / 2, 0, 0.1, h],
    [-w / 2, 0, 0.1, h],
  ])
    g.add(box(bw, bh, 0.06, K.gilt, { x, y: y + yy, z }));
  if (which === "cut") {
    g.add(box(w - 0.04, h - 0.04, 0.01, K.dark, { y, z: z - 0.02 }));
    g.add(part(new THREE.PlaneGeometry(0.4, 0.5), K.portrait ?? portraitMaterial(K), { x: -0.2, y: y - 0.45, z: z + 0.05, rx: 0.5, rz: 0.3 }));
  } else g.add(part(new THREE.PlaneGeometry(w - 0.04, h - 0.04), portraitMaterial(K), { y, z: z + 0.005 }));
  return onWall(g, facing);
}

/** The painted lord: a dark ground, a pale face over a black and oxblood shoulder, a gilt chain. */
function portraitMaterial(K) {
  if (K.portrait) return K.portrait;
  const S = 64;
  const c = mkCanvas(S, S);
  const ctx = c.getContext("2d");
  ctx.fillStyle = cssRgb(mix("charcoal", "barrowDeep", 0.4));
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = cssRgb(mix("pitch", "oxblood", 0.3));
  ctx.beginPath();
  ctx.ellipse(32, 64, 28, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = cssRgb(mix("vellumDark", "barrowBrown", 0.35));
  ctx.beginPath();
  ctx.ellipse(32, 26, 9, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = cssRgb(mix("pitch", "charcoal", 0.5));
  ctx.fillRect(22, 12, 20, 6);
  ctx.strokeStyle = cssRgb(GILT);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(32, 44, 12, 0.2, Math.PI - 0.2);
  ctx.stroke();
  K.portrait = new THREE.MeshStandardMaterial({ map: canvasTexture(c), roughness: 0.8, side: THREE.DoubleSide });
  return K.portrait;
}

/** The wall plaque (R55): a dark stone tablet in a moulded frame, cut letters, a second hand's below. */
export function wallPlaque(facing) {
  const K = dressMaterials();
  const g = new THREE.Group();
  const z = WALL_BACK + 0.05;
  g.add(part(roughBox(1.1, 0.8, 0.1, 7171, 0.02), K.stoneLight, { y: 1.8, z }));
  g.add(box(0.9, 0.6, 0.02, K.cap, { y: 1.8, z: z + 0.05 }));
  const R = rng(7172);
  for (const [y, n, rough] of [
    [2.0, 8, 0],
    [1.88, 10, 0],
    [1.76, 9, 0],
    [1.6, 7, 1],
  ])
    for (let k = 0; k < n; k++)
      g.add(box(0.025, 0.06, 0.01, K.dark, { x: -0.36 + (k / (n - 1)) * 0.72, y: y + (rough ? (R() - 0.5) * 0.03 : 0), z: z + 0.065, rz: rough ? (R() - 0.5) * 0.8 : 0 }));
  return onWall(g, facing);
}

/** A keep window (R55): a tall narrow window deep in the wall, the cold grey of the empty kingdom in it. */
export function keepWindow(facing) {
  const K = dressMaterials();
  const g = new THREE.Group();
  const z = WALL_BACK + 0.02;
  g.add(box(0.5, 1.5, 0.02, K.window, { y: 2.0, z }));
  for (const sx of [-1, 1]) g.add(box(0.14, 1.7, 0.16, K.stoneLight, { x: sx * 0.32, y: 2.0, z: z + 0.06 }));
  g.add(box(0.8, 0.16, 0.18, K.stoneLight, { y: 2.85, z: z + 0.06 }));
  g.add(box(0.8, 0.1, 0.32, K.cap, { y: 1.2, z: z + 0.12, rx: -0.15 }));
  g.add(box(0.04, 1.5, 0.03, K.iron, { y: 2.0, z: z + 0.02 }));
  g.add(box(0.5, 0.04, 0.03, K.iron, { y: 2.2, z: z + 0.02 }));
  return onWall(g, facing);
}

// ── The quarters ─────────────────────────────────────────────────────────────────────

/** The lady's bed (R55): a curtained bed, made, its covers dusty, letters lying on it. */
export function castleBed() {
  const K = dressMaterials();
  const g = new THREE.Group();
  const L = 2.4;
  const W = 1.6;
  g.add(box(W, 0.45, L, K.wood, { y: 0.225 }));
  g.add(box(W - 0.06, 0.18, L - 0.1, K.cloth, { y: 0.54 }));
  g.add(box(W - 0.04, 0.1, L * 0.62, K.oxblood, { y: 0.66, z: 0.42 }));
  g.add(box(W - 0.4, 0.14, 0.38, K.cloth, { y: 0.7, z: -L / 2 + 0.3 }));
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])
    g.add(box(0.1, 2.2, 0.1, K.wood, { x: (x * W) / 2, y: 1.1, z: (z * L) / 2 }));
  g.add(box(W + 0.1, 0.1, L + 0.1, K.wood, { y: 2.2 }));
  g.add(box(W, 1.2, 0.08, K.wood, { y: 1.0, z: -L / 2 }));
  // the curtains, drawn back to the posts at the foot
  for (const sx of [-1, 1]) g.add(box(0.2, 1.6, 0.25, K.oxblood, { x: sx * (W / 2 - 0.05), y: 1.3, z: L / 2 - 0.15 }));
  // her letters on the cover, unopened
  const R = rng(7181);
  for (let i = 0; i < 5; i++) g.add(box(0.2, 0.012, 0.14, K.vellum, { x: (R() - 0.5) * 0.8, y: 0.72, z: 0.2 + R() * 0.6, ry: R() * 2 }));
  return g;
}

/** A cradle (R55): a small rocker of dark wood on curved runners, a pale blanket in it, a web across its hood. */
export function cradle() {
  const K = dressMaterials();
  const g = new THREE.Group();
  const L = 1.0;
  for (const sx of [-1, 1]) {
    const runner = new THREE.TorusGeometry(0.55, 0.035, 5, 16, 1.2);
    g.add(part(runner, K.beam, { x: sx * 0.24, y: 0.6, rz: -Math.PI / 2 - 0.6, ry: Math.PI / 2 }));
  }
  g.add(box(0.5, 0.36, L, K.wood, { y: 0.32 }));
  g.add(box(0.42, 0.06, L - 0.1, K.cloth, { y: 0.48 }));
  g.add(part(new THREE.CylinderGeometry(0.3, 0.3, 0.5, 10, 1, true, -Math.PI / 2, Math.PI), K.wood, { y: 0.5, z: -L / 2 + 0.15, rz: Math.PI / 2 }));
  g.add(part(new THREE.PlaneGeometry(0.4, 0.3), K.web, { y: 0.62, z: -L / 2 + 0.38, rx: -0.4 }));
  return g;
}

/** The war map table (R55): a broad table under a map of the kingdom, its flags drawn in round the castle. */
export function mapTable() {
  const K = dressMaterials();
  const g = new THREE.Group();
  const L = 2.4;
  const D = 1.4;
  g.add(box(L, 0.08, D, K.dust, { y: TABLE_TOP - 0.04 }));
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])
    g.add(box(0.12, TABLE_TOP - 0.08, 0.12, K.wood, { x: x * (L / 2 - 0.12), y: (TABLE_TOP - 0.08) / 2, z: z * (D / 2 - 0.12) }));
  g.add(box(L - 0.2, 0.01, D - 0.2, K.vellum, { y: TABLE_TOP + 0.005 }));
  // the castle drawn at the map's heart, and the flags all pinned close round it
  g.add(box(0.14, 0.012, 0.14, K.dark, { y: TABLE_TOP + 0.012 }));
  const R = rng(7191);
  for (let i = 0; i < 9; i++) {
    const a = R() * Math.PI * 2;
    const d = 0.14 + R() * 0.12;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d * 0.7;
    g.add(part(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 4), K.iron, { x, y: TABLE_TOP + 0.08, z }));
    g.add(box(0.06, 0.04, 0.005, K.oxblood, { x: x + 0.03, y: TABLE_TOP + 0.14, z }));
  }
  return g;
}

/** A lectern (R55): the chapel's oak reading stand (chapel.js), a book on its desk; one model, re-dressed nowhere. */
export function castleLectern() {
  return lectern();
}

// ── The grand stairs (R56) ───────────────────────────────────────────────────────────

/** The grand stairs' measures: their 160 × 120 footprint, the tread count and each tread's rise. */
export const GRAND = { w: u(RECTS.stairs[0]), d: u(RECTS.stairs[1]), treads: 10, rise: 0.34 };
/** Where the up stair's sconce burns: at the flight's foot, on the west balustrade's newel. */
export const GRAND_SCONCE = [-GRAND.w / 2 + 0.2, 1.7, GRAND.d / 2 - 0.25];

/** A stone tread, its face worn hollow at the middle, shaded darker as it climbs into the dark. */
function tread(K, w, h, d, dark, seed) {
  const m = stoneMat(masonry(PX * 2, 32, { key: 5350, seed, course: [32, 32], block: [60, 110], lift: 1.1 * (1 - 0.75 * dark), grime: 0, damp: 0.2, flaws: 1 }), { bump: 1.2 });
  return part(roughBox(w, h, d, seed, 0.02), m, {});
}

/** A balustrade along `len` (z) at x: a coping rail on squat balusters, its newel at the foot. */
function balustrade(g, K, x, z0, z1, y0, y1, ry = 0) {
  const s = new THREE.Group();
  const len = Math.hypot(z1 - z0, y1 - y0);
  const ang = Math.atan2(y1 - y0, z0 - z1);
  const n = Math.max(3, Math.round(len / 0.32));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const z = z0 + (z1 - z0) * t;
    const y = y0 + (y1 - y0) * t;
    s.add(part(new THREE.CylinderGeometry(0.06, 0.08, 0.7, 6), K.stoneLight, { x, y: y + 0.35, z }));
  }
  s.add(part(new THREE.BoxGeometry(0.22, 0.14, len + 0.1), K.cap, { x, y: (y0 + y1) / 2 + 0.76, z: (z0 + z1) / 2, rx: ang }));
  s.add(part(new THREE.BoxGeometry(0.3, 1.2, 0.3), K.stoneLight, { x, y: y0 + 0.6, z: z0 }));
  s.rotation.y = ry;
  g.add(s);
}

/**
 * The grand stair up (R56): a broad straight flight of worn stone treads rising north against the
 * back wall into shadow between stone balustrades, a sconce burning at its foot (the only amber),
 * on its 160 × 120 footprint at the stair gate.
 */
export function grandStairsUp() {
  const K = dressMaterials();
  const M = K.M;
  const { w, d, treads, rise } = GRAND;
  const g = new THREE.Group();
  const run = d / treads;
  const inner = w - 0.5;
  for (let k = 0; k < treads; k++) {
    const h = rise * (k + 1);
    const z = d / 2 - run * (k + 0.5);
    g.add(tread(K, inner, h, run + 0.01, k / treads, 7201 + k).translateY(h / 2).translateZ(z));
  }
  for (const sx of [-1, 1]) balustrade(g, K, sx * (w / 2 - 0.15), d / 2 - 0.15, -d / 2 + 0.1, 0, rise * treads);
  // the shadow the flight climbs into, against the back wall
  g.add(part(new THREE.PlaneGeometry(inner, 1.6), K.void, { y: rise * treads + 0.8, z: -d / 2 + 0.02 }));
  // the sconce on the west newel at the foot: an iron cup, a burning torch
  const [sx, sy, sz] = GRAND_SCONCE;
  g.add(part(new THREE.CylinderGeometry(0.07, 0.045, 0.14, 8, 1, true), M.ironDouble, { x: sx, y: sy - 0.22, z: sz }));
  g.add(part(new THREE.CylinderGeometry(0.03, 0.022, 0.3, 8), M.woodDark, { x: sx, y: sy - 0.18, z: sz }));
  g.add(part(new THREE.SphereGeometry(0.045, 7, 5), M.coal, { x: sx, y: sy - 0.04, z: sz }));
  g.add(part(new THREE.ConeGeometry(0.06, 0.2, 8), M.flame, { x: sx, y: sy + 0.04, z: sz }));
  return g;
}

/** How far each of the down stair's treads drops: shallow, the dark carried by the shade (see below). */
export const GRAND_DOWN_STEP = 0.045;

/**
 * The grand stair down (R56): a broad stairwell opening in the floor, its treads falling
 * south-to-north into the dark, a balustrade round it on three sides (west, north, east) and open
 * to the south where the way in is, on its 160 × 120 footprint at the stair gate. No light: the dark
 * below is the point.
 *
 * A sprite has no floor round it to hide what lies below the ground, so a deep flight would show
 * through the floor south and east of the opening. The treads fall only a hand's depth in all and
 * the descent is carried by their shade, each darker than the last until the north end is black;
 * the well's west and north faces stand inside the opening, the faces the camera cannot see are
 * left out.
 */
export function grandStairsDown() {
  const K = dressMaterials();
  const { w, d, treads } = GRAND;
  const g = new THREE.Group();
  const rim = 0.3;
  const ow = w - 2 * rim;
  const od = d - rim;
  const x0 = -ow / 2;
  const zN = -d / 2 + rim;
  // the rim round the opening: flags on the floor's plane, west, east and north
  g.add(box(rim, 0.04, d, K.cap, { x: -w / 2 + rim / 2, y: 0.02 }));
  g.add(box(rim, 0.04, d, K.cap, { x: w / 2 - rim / 2, y: 0.02 }));
  g.add(box(ow, 0.04, rim, K.cap, { y: 0.02, z: -d / 2 + rim / 2 }));
  const depth = GRAND_DOWN_STEP * (treads + 1);
  // the well's west and north faces, inside the opening, going black as they go down
  const wellWest = new THREE.PlaneGeometry(od, depth);
  g.add(part(wellWest, K.T.dark, { x: x0, y: -depth / 2, z: d / 2 - od / 2, ry: Math.PI / 2 }));
  g.add(part(new THREE.PlaneGeometry(ow, depth), K.void, { y: -depth / 2, z: zN }));
  // the treads, each a step lower and darker than the last, toward the north
  const run = od / treads;
  for (let k = 0; k < treads; k++) {
    const top = -GRAND_DOWN_STEP * (k + 1);
    const z = d / 2 - run * (k + 0.5);
    const dark = Math.min(1, ((k + 1) / treads) ** 0.7);
    g.add(tread(K, ow - 0.02, 0.04, run - 0.01, dark, 7221 + k).translateY(top - 0.02).translateZ(z));
    // the riser's shadow under the tread's nose
    g.add(box(ow - 0.02, 0.01, 0.06, K.void, { y: top - 0.035, z: z - run / 2 + 0.03 }));
  }
  // the balustrade on three sides of the opening
  for (const sx of [-1, 1]) balustrade(g, K, sx * (w / 2 - rim / 2), d / 2 - 0.15, -d / 2 + rim / 2, 0, 0);
  balustrade(g, K, d / 2 - rim / 2, -ow / 2, ow / 2, 0, 0, Math.PI / 2);
  return g;
}
