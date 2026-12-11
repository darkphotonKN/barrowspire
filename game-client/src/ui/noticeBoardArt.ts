/**
 * The notice board's painted surfaces (FS-S7HGK §Change: The notice board window, W7; owner, 2026-12-12:
 * 「背景木頭色再深一點 老舊一點有真實木頭的紋理感咖啡色或是缺角破洞 釘子也用比較真實一點的 紙的材質也用老舊一點的紋理 可以有一點羊皮紙的感覺
 * 紙不要這麼平整」): the board's old, dark wood and each notice's parchment, painted pixel by pixel from seeded
 * noise, so every client paints the same board and the same paper for the same quest.
 *
 * - The wood ({@link paintWood}): planks laid across, each its own shade, the rings of a flat-sawn plank arching
 *   along it, warped and bending round its knots, fine fibre streaks and pores; dark gaps between the planks, their
 *   edges bevelled and chipped; weathered toward grey in patches, streaked where rain ran down and grimed toward
 *   the rim; a knot fallen out and worm holes; a broken corner or two; hand-forged iron nails at the planks' ends,
 *   each with its rust halo and the rust run down under it, and old nail holes rusted the same.
 * - The parchment ({@link paintParchment}): mottled, grained and veined, burnt brown toward its torn edges, foxed
 *   and water-stained; never flat: lit and shaded across its sheet as if wrinkled, with fold creases (a lit lip and
 *   a dark fold), a dimple round its pin, one corner torn away and one curled up off the board, its underside
 *   showing and its shadow on the paper and the wood; its border ruled by hand in its rarity's ink; and its drop
 *   shadow on the wood, deeper and farther where the paper lifts.
 * - The ink written on it ({@link wearInk}): thinned where the paper's grain (its **tooth**) stands proud through it,
 *   and a little uneven along each stroke, so the words read as written into the paper, not printed on it.
 *
 * Phaser-free and DOM-free: each painter returns RGBA bytes at the render scale asked for (px per logical unit),
 * which `NoticeBoardPanel` lays into a canvas texture once per size and scale. Every colour comes in as a palette
 * token (ADR-0013).
 */

/** A small seeded random source (mulberry32): the same seed, the same run of numbers in [0, 1). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 1831565813) >>> 0; // mulberry32
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number in [from, to) off a seeded source. */
export const between = (rnd: () => number, from: number, to: number): number => from + rnd() * (to - from);

/** RGBA bytes, `width` x `height` px, row by row. */
export interface Painted {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

type Rgb = [number, number, number];
const rgbOf = (c: number): Rgb => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ---- noise: one fixed lattice of value noise, each surface its own offset into it ----

const LATTICE_BITS = 8;
const WRAP = (1 << LATTICE_BITS) - 1;
let lattice: Float32Array | undefined;
function table(): Float32Array {
  if (lattice) return lattice;
  const rnd = seeded(1852798053);
  lattice = new Float32Array(1 << (2 * LATTICE_BITS));
  for (let i = 0; i < lattice.length; i++) lattice[i] = rnd();
  return lattice;
}

/** Value noise in [0, 1], smooth between whole-number lattice points. */
function noise(x: number, y: number): number {
  const t = lattice ?? table();
  const xf = Math.floor(x);
  const yf = Math.floor(y);
  const fx = x - xf;
  const fy = y - yf;
  const x0 = xf & WRAP;
  const x1 = (xf + 1) & WRAP;
  const y0 = (yf & WRAP) << LATTICE_BITS;
  const y1 = ((yf + 1) & WRAP) << LATTICE_BITS;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = t[y0 + x0];
  const top = a + (t[y0 + x1] - a) * u;
  const c = t[y1 + x0];
  const bottom = c + (t[y1 + x1] - c) * u;
  return top + (bottom - top) * v;
}

/** Fractal value noise in [0, 1]: `octaves` of `noise`, each twice as fine and half as strong. */
function fbm(x: number, y: number, octaves: number): number {
  let f = 0;
  let amp = 0.5;
  let sum = 0;
  for (let i = 0; i < octaves; i++) {
    f += amp * noise(x, y);
    sum += amp;
    x = x * 2.03 + 17.17;
    y = y * 2.03 + 9.71;
    amp *= 0.5;
  }
  return f / sum;
}

/** A per-pixel speck in [0, 1), fixed by the pixel and the seed. */
function speck(i: number, j: number, s: number): number {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Low-frequency work done once every `step` logical units and read back smoothly between its samples: `channels`
 * values a sample, `at` filling each sample's from `slot`. `locate` a point once, then `get` each channel there.
 */
class Field {
  private readonly cols: number;
  private readonly rows: number;
  private readonly values: Float32Array;
  private readonly inv: number;
  private i = 0;
  private fx = 0;
  private fy = 0;
  constructor(
    width: number,
    height: number,
    step: number,
    private readonly channels: number,
    at: (x: number, y: number, out: Float32Array, slot: number) => void,
  ) {
    this.inv = 1 / step;
    this.cols = Math.ceil(width / step) + 2;
    this.rows = Math.ceil(height / step) + 2;
    this.values = new Float32Array(this.cols * this.rows * channels);
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) at(c * step, r * step, this.values, (r * this.cols + c) * channels);
  }
  locate(x: number, y: number): this {
    let gx = x * this.inv;
    let gy = y * this.inv;
    gx = gx < 0 ? 0 : gx > this.cols - 1.001 ? this.cols - 1.001 : gx;
    gy = gy < 0 ? 0 : gy > this.rows - 1.001 ? this.rows - 1.001 : gy;
    const c = gx | 0;
    const r = gy | 0;
    this.fx = gx - c;
    this.fy = gy - r;
    this.i = (r * this.cols + c) * this.channels;
    return this;
  }
  get(channel: number): number {
    const v = this.values;
    const i = this.i + channel;
    const down = this.cols * this.channels;
    const n = this.channels;
    const top = v[i] + (v[i + n] - v[i]) * this.fx;
    const bottom = v[i + down] + (v[i + down + n] - v[i + down]) * this.fx;
    return top + (bottom - top) * this.fy;
  }
}

/** `f` sampled at each px's middle along a run of `n` px at `scale` px per unit, starting `from` units in. */
function run(n: number, scale: number, from: number, f: (t: number) => number): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = f((i + 0.5) / scale + from);
  return out;
}

/** The light the surfaces are lit by: from the top left, a little above, as the windows' frames are lit. */
const LIGHT = (() => {
  const [x, y, z] = [-0.55, -0.75, 1.1];
  const n = Math.hypot(x, y, z);
  return { x: x / n, y: y / n, z: z / n };
})();
/** The half-way vector between the light and the eye, for a glint. */
const GLINT = (() => {
  const n = Math.hypot(LIGHT.x, LIGHT.y, LIGHT.z + 1);
  return { x: LIGHT.x / n, y: LIGHT.y / n, z: (LIGHT.z + 1) / n };
})();

/** The distance in from corner `corner` (0 top left, clockwise) of a `w` x `h` rect along its horizontal edge. */
const alongX = (corner: number, x: number, w: number) => (corner === 0 || corner === 3 ? x : w - x);
/** The same along its vertical edge. */
const alongY = (corner: number, y: number, h: number) => (corner === 0 || corner === 1 ? y : h - y);

// ---- the wood ----

/** The board's inks: palette tokens (`palette.noticeBoard`). */
export interface WoodInks {
  /** The planks' earlywood, the paler part of each ring. */
  wood: number;
  /** The latewood: the ring's dark band, the knots. */
  woodGrain: number;
  /** A plank's lit top edge and the fresh broken wood of a chip. */
  woodLit: number;
  /** The gaps between the planks and the holes through them. */
  woodGap: number;
  /** Weathered wood, gone grey in patches. */
  woodWeather: number;
  /** Grime toward the rim. */
  grime: number;
  /** Rust round a nail and run down under it. */
  rust: number;
  /** A forged nail's iron, and its lit glint. */
  nail: number;
  nailLit: number;
}

/** How many planks the board is laid in. */
export const BOARD_PLANKS = 5;
/** A nail's head radius, logical units. */
const NAIL_R = 4.2;
/** How far in from the board's ends the planks are nailed. */
const NAIL_IN = 11;

interface Knot {
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** Fallen out, leaving a hole through the plank. */
  hole: boolean;
}

interface Plank {
  top: number;
  bottom: number;
  /** Its own shade and its lean to grey. */
  tone: number;
  weather: number;
  /** Its rings per unit; where the log's heart ran across it, how deep the cut stood off it and how that changes along it (the rings' arches). */
  rings: number;
  pith: number;
  depth: number;
  taper: number;
  /** Its grain's offsets into the noise. */
  ox: number;
  oy: number;
  knots: Knot[];
}

/** An iron nail through the board, or the hole an old one left. */
export interface BoardNail {
  x: number;
  y: number;
  /** Its head's radius; 0 where only its hole is left. */
  r: number;
  /** The head's facets' turn, so no two heads are hammered alike. */
  turn: number;
}

/** The board's planks, knots, nails, holes and broken corners: fixed by its size and seed, so a redraw never reshuffles them. */
export interface BoardPlan {
  planks: Plank[];
  nails: BoardNail[];
  worms: { x: number; y: number; r: number }[];
  /** Corners broken off: 0 top left, clockwise; `size` along each edge. */
  breaks: { corner: number; size: number }[];
}

/** The board's plan for its size and seed. */
export function boardPlan(size: { width: number; height: number }, seed: number): BoardPlan {
  const rnd = seeded(seed);
  const { width: w, height: h } = size;
  const plankH = h / BOARD_PLANKS;
  const planks: Plank[] = [];
  const nails: BoardNail[] = [];
  for (let p = 0; p < BOARD_PLANKS; p++) {
    const top = p * plankH;
    const knots: Knot[] = [];
    const count = rnd() < 0.3 ? 0 : rnd() < 0.65 ? 1 : 2;
    for (let k = 0; k < count; k++) {
      const ry = between(rnd, 2.6, 6);
      knots.push({ x: between(rnd, 40, w - 40), y: between(rnd, plankH * 0.3, plankH * 0.7), rx: ry * between(rnd, 1.3, 2.1), ry, hole: false });
    }
    planks.push({
      top,
      bottom: top + plankH,
      tone: between(rnd, 0.8, 1.16),
      weather: between(rnd, 0, 0.35),
      rings: between(rnd, 0.085, 0.14),
      pith: between(rnd, -plankH * 0.4, plankH * 1.4),
      depth: between(rnd, 2, 26),
      taper: between(rnd, -0.08, 0.08),
      ox: between(rnd, 0, 200),
      oy: between(rnd, 0, 200),
      knots,
    });
    // each plank nailed near each end, sometimes the hole of an earlier nail beside
    for (const end of [NAIL_IN, w - NAIL_IN]) {
      const x = end + between(rnd, -2.5, 2.5);
      nails.push({ x, y: top + plankH * between(rnd, 0.38, 0.62), r: NAIL_R * between(rnd, 0.88, 1.12), turn: between(rnd, 0, Math.PI * 2) });
      if (rnd() < 0.45) nails.push({ x: x + between(rnd, -6, 6), y: top + plankH * between(rnd, 0.2, 0.8), r: 0, turn: 0 });
    }
  }
  // one knot fallen out, leaving its hole
  const holed = planks.flatMap((p) => p.knots).filter((k) => k.ry > 3.4);
  if (holed.length) holed[Math.floor(rnd() * holed.length)].hole = true;
  // old nail holes across the wood, where notices were nailed before
  for (let k = 0; k < 7; k++) nails.push({ x: between(rnd, 30, w - 30), y: between(rnd, 10, h - 10), r: 0, turn: 0 });
  const worms = Array.from({ length: 26 }, () => ({ x: between(rnd, 6, w - 6), y: between(rnd, 6, h - 6), r: between(rnd, 0.45, 0.85) }));
  const first = Math.floor(rnd() * 4);
  const breaks = [{ corner: first, size: between(rnd, 14, 22) }];
  if (rnd() < 0.6) breaks.push({ corner: (first + 2) % 4, size: between(rnd, 7, 12) });
  return { planks, nails, worms, breaks };
}

/** A painter's pixels between two pauses, as whole rows: a ms or two of work. */
const PIXELS_PER_STEP = 6000;
/** Whether a painter `width` px wide pauses before row `j`. */
const pauseAt = (j: number, width: number) => j > 0 && j % Math.max(1, Math.round(PIXELS_PER_STEP / width)) === 0;

/** A painter run to its end at once. */
export function finish<T>(steps: Generator<void, T, void>): T {
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

/**
 * The board's old dark wood, `size` logical units at `scale` px per unit, its seed fixing every plank, knot, nail
 * and chip (see the module's note). Opaque but where a corner is broken off or the rim is chipped.
 */
export function paintWood(size: { width: number; height: number }, scale: number, seed: number, inks: WoodInks): Painted {
  return finish(woodSteps(size, scale, seed, inks));
}

/** `paintWood` a few rows at a time: it pauses (yields) between them, so it can be spread over frames. */
export function* woodSteps(size: { width: number; height: number }, scale: number, seed: number, inks: WoodInks): Generator<void, Painted, void> {
  const W = size.width;
  const H = size.height;
  const pw = Math.max(1, Math.round(W * scale));
  const ph = Math.max(1, Math.round(H * scale));
  const data = new Uint8ClampedArray(pw * ph * 4);
  const plan = boardPlan(size, seed);
  const early = rgbOf(inks.wood);
  const late = rgbOf(inks.woodGrain);
  const lit = rgbOf(inks.woodLit);
  const gap = rgbOf(inks.woodGap);
  const grey = rgbOf(inks.woodWeather);
  const grime = rgbOf(inks.grime);
  const rust = rgbOf(inks.rust);
  const iron = rgbOf(inks.nail);
  const ironLit = rgbOf(inks.nailLit);
  const plankH = H / BOARD_PLANKS;
  const o = seed % 997;
  // the rim's chips along each edge, and each plank's gap and chips along its length: once per px of run
  const chip = (t: number, lane: number) => Math.max(0, noise(t * 0.07 + o, lane) - 0.8) * 22;
  const rims = [run(pw, scale, 0, (x) => chip(x, 3.3)), run(ph, scale, 0, (y) => chip(y, 13.3)), run(pw, scale, 0, (x) => chip(x, 23.3)), run(ph, scale, 0, (y) => chip(y, 33.3))];
  const halves = plan.planks.map((_, p) => run(pw, scale, 0, (x) => 0.75 + 0.6 * noise(x * 0.06 + p * 31.7, 1.5)));
  const chipsTop = plan.planks.map((_, p) => run(pw, scale, 0, (x) => (p > 0 ? Math.max(0, noise(x * 0.085 + p * 13.3, 4.1) - 0.68) * 13 : 0)));
  const chipsBottom = plan.planks.map((_, p) =>
    run(pw, scale, 0, (x) => (p < BOARD_PLANKS - 1 ? Math.max(0, noise(x * 0.085 + p * 13.3 + 50, 4.1) - 0.68) * 13 : 0)),
  );
  // each plank's grain warp and ring wobble; over the whole board its weathering and the rain run down it
  const grains: Field[] = [];
  for (const pl of plan.planks) {
    grains.push(
      new Field(W, plankH, 1.5, 2, (x, yl, out, s) => {
        out[s] = 18 * (fbm(x * 0.004 + pl.ox, yl * 0.03 + pl.oy, 2) - 0.5) + 3.5 * (noise(x * 0.03 + pl.oy, yl * 0.12) - 0.5);
        out[s + 1] = 0.6 * noise(x * 0.02 + pl.oy, yl * 0.08 + pl.ox);
      }),
    );
    yield;
  }
  const weather = new Field(W, H, 2, 2, (x, y, out, s) => {
    out[s] = smooth(0.5, 0.78, fbm(x * 0.011 + o, y * 0.016 + o, 3));
    out[s + 1] = smooth(0.56, 0.82, fbm(x * 0.14 + o * 2, y * 0.007, 2));
  });
  yield;
  let r = 0;
  let g = 0;
  let b = 0;
  for (let j = 0; j < ph; j++) {
    if (pauseAt(j, pw)) yield;
    const y = (j + 0.5) / scale;
    const p = Math.min(BOARD_PLANKS - 1, Math.floor(y / plankH));
    const plank = plan.planks[p];
    const yl = y - plank.top;
    const half = halves[p];
    const chipTop = chipsTop[p];
    const chipBottom = chipsBottom[p];
    const grain = grains[p];
    const knots = plank.knots;
    const nails = plan.nails.filter((n) => y > n.y - 12 && y < n.y + 30);
    const worms = plan.worms.filter((wh) => Math.abs(y - wh.y) < 2);
    const dTop = p > 0 ? yl : 99;
    const dBot = p < BOARD_PLANKS - 1 ? plankH - yl : 99;
    for (let i = 0; i < pw; i++) {
      const x = (i + 0.5) / scale;
      const k = (j * pw + i) * 4;
      // the rim chipped here and there, and a corner or two broken off: the panel shows through
      const rim = Math.min(x, W - x, y, H - y);
      let edge = rim;
      if (rim < 8) edge -= rim === y ? rims[0][i] : rim === W - x ? rims[1][j] : rim === H - y ? rims[2][i] : rims[3][j];
      if (Math.min(x, W - x) + Math.min(y, H - y) < 30)
        for (const br of plan.breaks) {
          const u = alongX(br.corner, x, W);
          const v = alongY(br.corner, y, H);
          edge = Math.min(edge, (u + v - br.size * (1 + 0.4 * (noise((u - v) * 0.3 + o, 7.7) - 0.5))) * 0.7071);
        }
      const alpha = edge * scale + 0.5;
      if (alpha <= 0) continue;
      // the gaps between the planks, irregular, and the planks' edges chipped into them
      const hf = half[i];
      if (dTop < hf || dBot < hf) {
        const d = 0.75 + 0.5 * speck(i, j, seed);
        data[k] = gap[0] * d;
        data[k + 1] = gap[1] * d;
        data[k + 2] = gap[2] * d;
        data[k + 3] = clamp01(alpha) * 255;
        continue;
      }
      const inTop = dTop - hf - chipTop[i];
      const inBot = dBot - hf - chipBottom[i];
      // the grain: rings of a flat-sawn plank arching along it (the cut runs across the log's taper), warped, bent round each knot
      grain.locate(x, yl);
      let wv = yl + grain.get(0);
      let knotAt = -1;
      let knotR = 0;
      let knotDx = 0;
      let knotDy = 0;
      for (let n = 0; n < knots.length; n++) {
        const kn = knots[n];
        const dx = x - kn.x;
        const dy = yl - kn.y;
        const q = (dx / kn.rx) ** 2 + (dy / kn.ry) ** 2;
        wv += ((dy / Math.sqrt(dy * dy + 0.25 * kn.ry * kn.ry)) * kn.ry * 2.6) / (1 + q * 0.14);
        if (q < 1.82 && knotAt < 0) {
          knotAt = n;
          knotR = Math.sqrt(q);
          knotDx = dx / kn.rx;
          knotDy = dy / kn.ry;
        }
      }
      const depth = plank.depth + plank.taper * x;
      const across = wv - plank.pith;
      const phase = Math.sqrt(depth * depth + across * across) * plank.rings + grain.get(1);
      const ring = phase - Math.floor(phase);
      // each ring: pale earlywood darkening into its latewood band, which ends sharp where the next ring starts
      const band = smooth(0.4, 0.92, ring) * (1 - smooth(0.94, 1, ring));
      const fibre = noise(x * 0.045 + plank.ox, wv * 1.3);
      const pore = smooth(0.74, 0.88, noise(x * 0.42 + plank.oy, wv * 3.4));
      const t = clamp01(0.06 + 0.62 * band + 0.42 * (fibre - 0.5) + 0.2 * pore);
      r = early[0] + (late[0] - early[0]) * t;
      g = early[1] + (late[1] - early[1]) * t;
      b = early[2] + (late[2] - early[2]) * t;
      // the knot itself: tight dark rings, or the hole it left
      if (knotAt >= 0) {
        const kn = knots[knotAt];
        const into = smooth(1.35, 0.95, knotR);
        const tone = 0.5 + 0.22 * (0.5 + 0.5 * Math.sin(knotR * 19));
        r = lerp(r, late[0] * tone, into);
        g = lerp(g, late[1] * tone, into);
        b = lerp(b, late[2] * tone, into);
        if (kn.hole && knotR < 0.72) {
          // the hole's far wall lit at its lower right, the rest dark through the board
          const wall = smooth(0.35, 0.72, knotR) * clamp01(-(knotDx * LIGHT.x + knotDy * LIGHT.y) / (knotR || 1)) * 0.75;
          r = lerp(gap[0], late[0] * 1.3, wall);
          g = lerp(gap[1], late[1] * 1.3, wall);
          b = lerp(gap[2], late[2] * 1.3, wall);
        } else if (kn.hole && knotR < 0.84) {
          r = late[0] * 0.5;
          g = late[1] * 0.5;
          b = late[2] * 0.5;
        }
      }
      // the plank's own shade, a patch gone grey, rain run down it
      weather.locate(x, y);
      const wthr = weather.get(0);
      const greyBy = clamp01(plank.weather + 0.5 * wthr) * 0.5;
      r = lerp(r, grey[0], greyBy);
      g = lerp(g, grey[1], greyBy);
      b = lerp(b, grey[2], greyBy);
      let m = plank.tone * (1 - 0.2 * wthr) * (1 - 0.2 * weather.get(1));
      // bevelled plank edges: lit along the top, dark along the foot; a chip shows fresh broken wood, then the dark behind
      if (inTop < 0 || inBot < 0) {
        const fresh = smooth(-1.4, 0, Math.min(inTop, inBot)) * 0.6;
        r = lerp(gap[0] * 1.5, lit[0] * 0.9, fresh);
        g = lerp(gap[1] * 1.5, lit[1] * 0.9, fresh);
        b = lerp(gap[2] * 1.5, lit[2] * 0.9, fresh);
        m = 1;
      } else m *= 1 + 0.18 * Math.exp(-inTop / 0.9) - 0.34 * Math.exp(-inBot / 1.6);
      // grime toward the rim, darker yet at its very edge; the specks of a sawn surface
      const gr = 0.5 * (1 - smooth(0, 36, rim)) + 0.3 * (1 - smooth(0, 3, edge));
      const s = 1 + 0.08 * (speck(i, j, seed) - 0.5);
      r = lerp(r * m, grime[0], gr) * s;
      g = lerp(g * m, grime[1], gr) * s;
      b = lerp(b * m, grime[2], gr) * s;
      // worm holes, each a dark pit with a lit lip at its lower right
      for (let n = 0; n < worms.length; n++) {
        const wh = worms[n];
        const dx = x - wh.x;
        if (dx > 2 || dx < -2) continue;
        const dy = y - wh.y;
        const d = Math.hypot(dx, dy);
        const pit = smooth(wh.r + 0.35, wh.r - 0.2, d) * 0.9;
        const lip = smooth(wh.r + 0.9, wh.r + 0.3, d) * (1 - pit) * clamp01(-(dx * LIGHT.x + dy * LIGHT.y) / (d || 1)) * 0.5;
        r = lerp(lerp(r, lit[0], lip), gap[0], pit);
        g = lerp(lerp(g, lit[1], lip), gap[1], pit);
        b = lerp(lerp(b, lit[2], lip), gap[2], pit);
      }
      // the nails: rust round each and run down under it, its shadow, its forged head
      for (let n = 0; n < nails.length; n++) {
        const nail = nails[n];
        const dx = x - nail.x;
        if (dx > 12 || dx < -12) continue;
        const dy = y - nail.y;
        const d = Math.hypot(dx, dy);
        const reach = (nail.r || 1.2) * 3.2;
        let rr = d < reach ? 0.62 * (1 - smooth(nail.r * 0.6, reach, d)) * (0.55 + 0.6 * noise(x * 0.6 + o, y * 0.6)) : 0;
        if (dy > 0 && dx < 2.6 && dx > -2.6) rr = Math.max(rr, 0.4 * Math.exp(-dy / 16) * (1 - Math.abs(dx) / 2.6) * (0.6 + 0.6 * noise(x * 0.9, y * 0.08 + o)));
        if (rr > 0) {
          rr = clamp01(rr);
          r = lerp(r, rust[0], rr);
          g = lerp(g, rust[1], rr);
          b = lerp(b, rust[2], rr);
        }
        if (!nail.r) {
          const hole = smooth(1.1, 0.6, d);
          r = lerp(r, gap[0], hole);
          g = lerp(g, gap[1], hole);
          b = lerp(b, gap[2], hole);
          continue;
        }
        if (d > nail.r + 3) continue;
        const shadow = 1 - 0.6 * smooth(nail.r + 1.3, nail.r - 0.4, Math.hypot(dx - 1.1, dy - 1.5));
        r *= shadow;
        g *= shadow;
        b *= shadow;
        const theta = Math.atan2(dy, dx);
        const edgeR = nail.r * (1 + 0.32 * (noise(theta * 1.3 + nail.turn * 3, nail.turn) - 0.5));
        const cover = smooth(edgeR + 0.5 / scale, edgeR - 0.5 / scale, d);
        if (cover <= 0) continue;
        // a low dome hammered flat in facets: a flat crown, six faces sloping off it
        const rn = d / edgeR;
        const facet = Math.floor((((theta + nail.turn + Math.PI * 4) % (Math.PI * 2)) / (Math.PI * 2)) * 6);
        const fa = (facet + 0.5) * (Math.PI / 3) - nail.turn;
        const slope = rn > 0.38 ? 0.55 + 0.4 * rn : 0.08;
        const nx = Math.cos(fa) * slope;
        const ny = Math.sin(fa) * slope;
        const nl = Math.hypot(nx, ny, 1);
        const diff = Math.max(0, (nx * LIGHT.x + ny * LIGHT.y + LIGHT.z) / nl);
        const spec = Math.pow(Math.max(0, (nx * GLINT.x + ny * GLINT.y + GLINT.z) / nl), 24);
        const rusty = smooth(0.5, 0.8, noise(x * 0.9 + nail.turn * 7, y * 0.9)) * 0.7;
        const lift = (0.3 + 0.95 * diff) * (rn > 0.86 ? 0.65 : 1);
        const glint = spec * 0.8 * (1 - rusty);
        r = lerp(r, lerp(iron[0], rust[0] * 0.8, rusty) * lift + ironLit[0] * glint, cover);
        g = lerp(g, lerp(iron[1], rust[1] * 0.8, rusty) * lift + ironLit[1] * glint, cover);
        b = lerp(b, lerp(iron[2], rust[2] * 0.8, rusty) * lift + ironLit[2] * glint, cover);
      }
      data[k] = r;
      data[k + 1] = g;
      data[k + 2] = b;
      data[k + 3] = clamp01(alpha) * 255;
    }
  }
  return { width: pw, height: ph, data };
}

// ---- the parchment ----

/** The parchment's inks: palette tokens (`palette.noticeBoard`), its hue the notice's own. */
export interface ParchmentInks {
  /** The paper's own hue (one of the three). */
  tone: number;
  /** Age, foxing, water stains. */
  stain: number;
  /** The burnt brown its very edges go. */
  burn: number;
  /** A crease's lit lip. */
  lit: number;
  /** Its shadow on the wood. */
  shadow: number;
  /** Its border's ink: its rarity's colour (W8). */
  border: number;
}

/** A corner cut: torn away, or curled up off the board; 0 top left, clockwise; `size` along each edge. */
export interface PaperCut {
  corner: number;
  size: number;
}

/** Room round the paper in its texture for its shadow on the wood, logical units. */
export const PARCHMENT_PAD = 10;
/** The most the paper's age and stains darken it toward the stain tone anywhere under its words (the ink is checked against it). */
export const STAIN_MOST = 0.16;
/** The least light the paper's wrinkles and creases leave anywhere under its words, as a share of its own light. */
export const WORDS_LIGHT_LEAST = 0.95;
/** The tooth's most: how much the paper's grain thins the ink written over it at its proudest, 0 to 1 (`wearInk`). */
export const TOOTH_MOST = 0.2;
/** The border's inset from the paper's edges, logical units. */
export const BORDER_IN = 7;
/** How far a curled corner's flap reaches back over the paper, as a share of a flat fold's. */
const FLAP = 0.62;
/** The corners a tear may take: never the bottom left, where the paper curls, nor the top right, where a ready notice's "?" stands. */
const TEARABLE = [0, 2] as const;
/** The corner that curls up off the board. */
const CURLED = 3;

/** A paper's torn corner and its curled one, by its seed. */
export function paperCuts(seed: number): { tear: PaperCut; curl: PaperCut } {
  const rnd = seeded(seed ^ 1668641907);
  return {
    tear: { corner: TEARABLE[Math.floor(rnd() * TEARABLE.length)], size: between(rnd, 11, 17) },
    curl: { corner: CURLED, size: between(rnd, 16, 22) },
  };
}

/** What a parchment is painted for: its paper's size, the render scale, its seed, and where its words and its pin stand on it. The texture is `PARCHMENT_PAD` larger than the paper on every side, for its shadow. */
export interface ParchmentSpec {
  width: number;
  height: number;
  scale: number;
  seed: number;
  /** Where the words stand, paper-local: its stains and wrinkles are held light enough there for the ink to read. */
  words: { x: number; y: number; width: number; height: number };
  /** The pin's place, paper-local: the paper dimpled round it, a little rust. */
  pin: { x: number; y: number };
}

/** The paper's grain at a paper-local point for its seed, in [0, 1]: its mottle, and where it shows through the ink written on it (`wearInk`). */
function paperGrain(seed: number): (x: number, y: number) => number {
  const rnd = seeded(seed);
  const ox = between(rnd, 0, 220);
  const oy = between(rnd, 0, 220);
  return (x, y) => noise(x * 0.55 + ox, y * 0.55 + oy);
}

/**
 * The ink written on a paper worn into it (owner, 2026-12-12: written, not printed): `words`, the paper's own size at
 * `scale` px per unit, its ink thinned where the paper's grain (by its `seed`, as `paintParchment` painted it) stands
 * proud through it, by up to `TOOTH_MOST`, and a little uneven along each stroke as a pen's ink is.
 */
export function wearInk(words: Painted, scale: number, seed: number): void {
  const grain = paperGrain(seed);
  const { width, height, data } = words;
  for (let j = 0; j < height; j++) {
    const y = (j + 0.5) / scale;
    for (let i = 0; i < width; i++) {
      const k = (j * width + i) * 4 + 3;
      if (!data[k]) continue;
      const x = (i + 0.5) / scale;
      const tooth = smooth(0.58, 0.85, grain(x, y)) * (0.55 + 0.45 * speck(j, i, seed)) * TOOTH_MOST;
      const flow = 0.96 + 0.04 * noise(x * 0.3 + 40, y * 0.3);
      data[k] *= (1 - tooth) * flow;
    }
  }
}

/**
 * A notice's parchment (see the module's note), `spec.width` x `spec.height` logical units plus `PARCHMENT_PAD`
 * round it, at `spec.scale` px per unit; its seed fixes its wrinkles, creases, stains, edges and corners.
 */
export function paintParchment(spec: ParchmentSpec, inks: ParchmentInks): Painted {
  return finish(parchmentSteps(spec, inks));
}

/** `paintParchment` a few rows at a time: it pauses (yields) between them, so it can be spread over frames. */
export function* parchmentSteps(spec: ParchmentSpec, inks: ParchmentInks): Generator<void, Painted, void> {
  const { width: w, height: h, scale, seed } = spec;
  const P = PARCHMENT_PAD;
  const pw = Math.max(1, Math.round((w + 2 * P) * scale));
  const ph = Math.max(1, Math.round((h + 2 * P) * scale));
  const paper = new Uint8ClampedArray(pw * ph * 4);
  const rnd = seeded(seed);
  const ox = between(rnd, 0, 220);
  const oy = between(rnd, 0, 220);
  const grainAt = paperGrain(seed);
  const { tear, curl } = paperCuts(seed);
  const tone = rgbOf(inks.tone);
  const stain = rgbOf(inks.stain);
  const burn = rgbOf(inks.burn);
  const lit = rgbOf(inks.lit);
  const shadowInk = rgbOf(inks.shadow);
  const border = rgbOf(inks.border);
  const wx0 = spec.words.x - 3;
  const wy0 = spec.words.y - 3;
  const wx1 = spec.words.x + spec.words.width + 3;
  const wy1 = spec.words.y + spec.words.height + 3;
  const pin = spec.pin;

  // folds: one across, sometimes one down too, each a line through the sheet
  const creases: { px: number; py: number; nx: number; ny: number; depth: number }[] = [];
  {
    const a = between(rnd, -0.05, 0.05);
    creases.push({ px: w / 2, py: h * between(rnd, 0.4, 0.62), nx: -Math.sin(a), ny: Math.cos(a), depth: between(rnd, 0.8, 1.3) });
    if (rnd() < 0.55) {
      const b = between(rnd, -0.05, 0.05);
      creases.push({ px: w * between(rnd, 0.38, 0.62), py: h / 2, nx: Math.cos(b), ny: Math.sin(b), depth: between(rnd, 0.5, 1) });
    }
  }
  // foxing: small brown spots; a water stain's tide ring
  const fox = Array.from({ length: 5 + Math.floor(rnd() * 6) }, () => ({ x: between(rnd, 4, w - 4), y: between(rnd, 4, h - 4), r: between(rnd, 0.5, 2.2) }));
  const ring = rnd() < 0.7 ? { x: between(rnd, w * 0.2, w * 0.8), y: between(rnd, h * 0.45, h * 0.9), r: between(rnd, 9, 17) } : undefined;

  // the torn edges, once per px along each edge (top, right, bottom, left); the torn corner's jag along its cut
  const rough = (t: number, lane: number) => 1.5 * fbm(t * 0.11 + ox + lane * 50, 2.2, 2) + 0.9 * noise(t * 0.7 + oy + lane * 50, 5.5);
  const roughX = [run(pw, scale, -P, (t) => rough(t, 0)), run(pw, scale, -P, (t) => rough(t, 2))];
  const roughY = [run(ph, scale, -P, (t) => rough(t, 1)), run(ph, scale, -P, (t) => rough(t, 3))];
  const jagFrom = -(w + h);
  const jag = run(Math.ceil(2 * (w + h) * scale), scale, jagFrom, (t) => 0.5 * (noise(t * 0.35 + ox, 8.8) - 0.5));
  const jagAt = (t: number) => jag[Math.min(jag.length - 1, Math.max(0, ((t - jagFrom) * scale) | 0))];

  // the curl's fold line, bowed, and its flap, in the curled corner's own distances (u, v)
  const C = curl.size;
  const curlNear = C * (1 + FLAP) + 16;
  const fold = (u: number, v: number) => C + (0.07 * (u - v) * (u - v)) / C;
  let flapIn = -9;
  let flapAlong = 0;
  /** How far inside the flap a point is (negative outside: `flapIn`), and how far along it from the fold to its tip (`flapAlong`). */
  const flapAt = (x: number, y: number) => {
    const u = alongX(curl.corner, x, w);
    const v = alongY(curl.corner, y, h);
    flapIn = -9;
    if (u + v > curlNear) return;
    const q0 = fold(u, v);
    const q = u + v - q0;
    const reach = FLAP * (q0 - Math.abs(u - v));
    if (reach <= 0) return;
    flapIn = Math.min(q, reach - q) * 0.7071;
    flapAlong = clamp01(q / reach);
  };
  /** The flat paper's signed distance in from its outline at px column `i` and row `j`: torn edges, the torn corner, and (unless `whole`) the curled corner lifted away. */
  const sdf = (x: number, y: number, whole: boolean): number => {
    const i = Math.min(pw - 1, Math.max(0, ((x + P) * scale) | 0));
    const j = Math.min(ph - 1, Math.max(0, ((y + P) * scale) | 0));
    let d = y - roughX[0][i];
    let e = h - y - roughX[1][i];
    if (e < d) d = e;
    e = x - roughY[1][j];
    if (e < d) d = e;
    e = w - x - roughY[0][j];
    if (e < d) d = e;
    let u = alongX(tear.corner, x, w);
    let v = alongY(tear.corner, y, h);
    if (u + v < tear.size * 2 + 6) {
      e = (u + v - tear.size * (1 + jagAt(u - v))) * 0.7071;
      if (e < d) d = e;
    }
    if (!whole) {
      u = alongX(curl.corner, x, w);
      v = alongY(curl.corner, y, h);
      if (u + v < curlNear) {
        e = (u + v - fold(u, v)) * 0.7071;
        if (e < d) d = e;
      }
    }
    return d;
  };

  // the sheet's relief, once a unit: wrinkled undulation and crumple, the folds' valleys, the pin's dimple, the curl's lift
  const relief = new Field(w, h, 1, 1, (x, y, out, s) => {
    let rr = 2.6 * fbm(x * 0.028 + ox, y * 0.028 + oy, 3);
    const n = noise(x * 0.075 + oy, y * 0.075 + ox);
    rr += 1 - Math.abs(2 * n - 1);
    for (const c of creases) rr -= c.depth * Math.exp(-Math.abs((x - c.px) * c.nx + (y - c.py) * c.ny) / 1.7);
    const pd = Math.hypot(x - pin.x, y - pin.y);
    rr -= 1.1 * Math.exp(-(pd * pd) / 14) + 0.25 * Math.exp(-pd / 5) * Math.cos(Math.atan2(y - pin.y, x - pin.x) * 7);
    const u = alongX(curl.corner, x, w);
    const v = alongY(curl.corner, y, h);
    rr += 2.4 * smooth(fold(u, v) * (1 + FLAP) + 16, fold(u, v), u + v);
    out[s] = rr;
  });
  yield;
  const height = (x: number, y: number) => relief.locate(x, y).get(0);
  // the paper's light off that relief, mottled; its stains' blotches; how far in its edges have aged
  const ground = new Field(w, h, 1, 3, (x, y, out, s) => {
    const nx = -0.3 * (height(x + 1, y) - height(x - 1, y));
    const ny = -0.3 * (height(x, y + 1) - height(x, y - 1));
    const light = (nx * LIGHT.x + ny * LIGHT.y + LIGHT.z) / Math.hypot(nx, ny, 1) / LIGHT.z;
    out[s] = light * (1 + 0.26 * (fbm(x * 0.07 + oy, y * 0.07 + ox, 3) - 0.5));
    out[s + 1] = 0.3 * smooth(0.54, 0.8, fbm(x * 0.022 + ox * 2, y * 0.022 + oy, 3)) + 0.08 * fbm(x * 0.012 + oy, y * 0.012, 2);
    out[s + 2] = 9 + 10 * fbm(x * 0.05 + ox, y * 0.05 + oy, 2);
  });

  yield;
  let r = 0;
  let g = 0;
  let b = 0;
  for (let j = 0; j < ph; j++) {
    if (pauseAt(j, pw)) yield;
    const y = (j + 0.5) / scale - P;
    const foxed = fox.filter((f) => Math.abs(y - f.y) < f.r * 2.5);
    const creased = creases.filter((c) => Math.abs(c.ny) < 0.5 || Math.abs(y - c.py) < 3);
    const ringed = ring && Math.abs(y - ring.y) < ring.r + 3 ? ring : undefined;
    const rowInWords = y > wy0 && y < wy1;
    for (let i = 0; i < pw; i++) {
      const x = (i + 0.5) / scale - P;
      const k = (j * pw + i) * 4;
      const d = sdf(x, y, false);
      flapAt(x, y);
      const onFlap = flapIn > -1 ? clamp01(flapIn * scale + 0.5) : 0;
      const along = flapAlong;
      const fin = flapIn;
      // the flap's own shadow, cast down and right on the paper beside it and the wood under it
      flapAt(x - 1.9, y - 2.4);
      const flapShadow = flapIn > -3 ? smooth(-2.2, 1, flapIn) : 0;
      const onPaper = clamp01(d * scale + 0.5);
      let shadow = 0;
      if (onPaper < 1 && onFlap < 1) {
        // its shadow on the wood: the whole sheet's, the curled corner too, cast down and right, deeper and farther where it lifts
        const lift = Math.exp(-(alongX(curl.corner, x, w) + alongY(curl.corner, y, h)) / 22);
        const blur = 2.2 + 2.6 * lift;
        shadow = Math.max(0.5 * smooth(-blur, blur * 0.5, sdf(x - 2.4 - 3.2 * lift, y - 3.2 - 3.6 * lift, true)), 0.55 * flapShadow);
      }
      let a = 0;
      if (onPaper > 0 || onFlap > 0) {
        // the flat paper: lit off its relief, mottled, grained, a faint vein
        ground.locate(x, y);
        const grain = grainAt(x, y);
        const vein = noise(x * 0.045 + oy, y * 0.045 + ox);
        let light = ground.get(0) * (1 + 0.07 * (grain - 0.5)) * (1 + 0.06 * (speck(i, j, seed) - 0.5));
        light *= (1 - 0.035 * smooth(0.03, 0, Math.abs(vein - 0.5))) * (1 - 0.34 * flapShadow);
        let st = ground.get(1);
        if (d < 19) {
          const edgeAge = 1 - smooth(0, ground.get(2), d);
          st += 0.66 * edgeAge * edgeAge;
        }
        for (let n = 0; n < foxed.length; n++) {
          const f = foxed[n];
          if (Math.abs(x - f.x) < f.r * 2.5) st += 0.5 * smooth(f.r * 1.6, f.r * 0.4, Math.hypot(x - f.x, y - f.y) + 0.6 * (grain - 0.5));
        }
        if (ringed && Math.abs(x - ringed.x) < ringed.r + 3) {
          const rd = Math.hypot(x - ringed.x, y - ringed.y) + 1.4 * (vein - 0.5);
          st += 0.06 * smooth(ringed.r + 0.5, ringed.r - 0.5, rd) + 0.26 * Math.exp(-Math.abs(rd - ringed.r) / 0.55);
        }
        const pdx = x - pin.x;
        const pdy = y - pin.y;
        if (pdx * pdx + pdy * pdy < 196) st += 0.32 * Math.exp(-Math.max(0, Math.hypot(pdx, pdy) - 4) / 2.2);
        // where the words stand the paper is held light enough to read them
        const held = rowInWords && x > wx0 && x < wx1;
        if (held) {
          if (st > STAIN_MOST) st = STAIN_MOST;
          if (light < WORDS_LIGHT_LEAST) light = WORDS_LIGHT_LEAST;
        }
        st = clamp01(st);
        r = (tone[0] + (stain[0] - tone[0]) * st) * light;
        g = (tone[1] + (stain[1] - tone[1]) * st) * light;
        b = (tone[2] + (stain[2] - tone[2]) * st) * light;
        // a crease's hairline, dark in its fold with its lit lip
        for (let n = 0; n < creased.length; n++) {
          const c = creased[n];
          const t = (x - c.px) * c.nx + (y - c.py) * c.ny;
          if (t > 2 || t < -2) continue;
          const hold = held ? 0.5 : 1;
          const dark = 0.16 * c.depth * Math.exp(-Math.abs(t + 0.3) / 0.32) * hold;
          const lip = 0.12 * Math.exp(-Math.abs(t - 0.9) / 0.45) * hold;
          r = lerp(lerp(r, lit[0], lip), stain[0] * 0.6, dark);
          g = lerp(lerp(g, lit[1], lip), stain[1] * 0.6, dark);
          b = lerp(lerp(b, lit[2], lip), stain[2] * 0.6, dark);
        }
        // its border, ruled by hand in its rarity's ink: a slight waver, the ink thinner and thicker along it
        const inset = Math.min(x, w - x, y, h - y);
        if (d > 2.5 && inset > BORDER_IN - 1.6 && inset < BORDER_IN + 1.6) {
          const wav = 0.45 * (noise((inset === x || inset === w - x ? y : x) * 0.08 + ox, 3.3) - 0.5);
          const ink = smooth(0.85, 0.35, Math.abs(inset - BORDER_IN - wav)) * (0.72 + 0.28 * grain);
          r = lerp(r, border[0], ink);
          g = lerp(g, border[1], ink);
          b = lerp(b, border[2], ink);
        }
        // its very edge burnt brown, darker in its torn fibres
        if (d < 1.6) {
          const burnt = clamp01(0.55 * smooth(1.6, 0, d) * (0.7 + 0.6 * grain));
          r = lerp(r, burn[0], burnt);
          g = lerp(g, burn[1], burnt);
          b = lerp(b, burn[2], burnt);
        }
        a = onPaper;
        // the curled flap over it: the paper's underside, dark in the curl's hollow at the fold, lit along its roll, its tip's edge dark
        if (onFlap > 0) {
          const under = (1 + 0.07 * (grain - 0.5)) * (0.62 + 0.34 * Math.sin(along * Math.PI * 0.82)) * (1 - 0.3 * smooth(0.9, 0, fin));
          r = lerp(r, (tone[0] + (stain[0] - tone[0]) * 0.28) * under, onFlap);
          g = lerp(g, (tone[1] + (stain[1] - tone[1]) * 0.28) * under, onFlap);
          b = lerp(b, (tone[2] + (stain[2] - tone[2]) * 0.28) * under, onFlap);
          if (onFlap > a) a = onFlap;
        }
      }
      // the paper over its shadow
      const sa = shadow * (1 - a);
      const out = a + sa;
      if (out <= 0) continue;
      paper[k] = (r * a + shadowInk[0] * sa) / out;
      paper[k + 1] = (g * a + shadowInk[1] * sa) / out;
      paper[k + 2] = (b * a + shadowInk[2] * sa) / out;
      paper[k + 3] = out * 255;
    }
  }
  return { width: pw, height: ph, data: paper };
}
