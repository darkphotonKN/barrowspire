/**
 * The tutorial cards' pictures (FS-PG5A4 R3, R32, R36): small scenes drawn in code into the card's fixed
 * picture box, never an image file. Each is a function a catalogue entry names; it drives the card through
 * {@link PictureStage}, so it is tested without a canvas (as `RevealStage` is).
 *
 * - **The reveal key** (R32): a carved key cap reading the reveal's own key (its legend read off
 *   `RUN_ACTIONS.reveal.label`, never typed again) beside a patch of barrow floor holding one chest, the
 *   chest outlined in `REVEAL_TINT` as the held key outlines it in a run: its silhouette laid under it
 *   in the amber, nudged a little each way, so only the rim shows (`revealLook.ts`'s approach).
 * - **The Spire** (R36): the tower over a low line of the town's roofs on a grey morning, mist on the
 *   barrow field between, one high window lit in the Spire's cold light.
 *
 * Tokens only (ADR-0013), the canvas palette (ADR-0025).
 */

import { RUN_ACTIONS } from "@/scenes/runActions";
import { REVEAL_TINT } from "@/render/world/revealLook";
import { mix, palette, shade, tint } from "@/utils/canvasPalette";

/** A point in the card's space, logical px. */
export interface PicturePoint {
  x: number;
  y: number;
}

/** Where a picture draws: its box on the card, logical px. Nothing it draws leaves it. */
export interface PictureBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The picture box's size on every card. */
export const PICTURE_SIZE = { width: 340, height: 132 } as const;

/** The slice of a Phaser graphics a picture draws with. */
export interface PictureGraphics {
  fillStyle(color: number, alpha?: number): this;
  fillRect(x: number, y: number, width: number, height: number): this;
  fillRoundedRect(x: number, y: number, width: number, height: number, radius: number): this;
  fillPoints(points: PicturePoint[], closeShape?: boolean): this;
  fillCircle(x: number, y: number, radius: number): this;
  fillEllipse(x: number, y: number, width: number, height: number): this;
  lineStyle(width: number, color: number, alpha?: number): this;
  lineBetween(x1: number, y1: number, x2: number, y2: number): this;
  strokeRoundedRect(x: number, y: number, width: number, height: number, radius: number): this;
}

/** A line of a picture's own words: its size, colour, letter spacing and anchor. Body serif always. */
export interface PictureTextStyle {
  px: number;
  color: number;
  spacing?: number;
  origin: readonly [number, number];
}

/** What a picture asks of the card: a graphics to draw on, and its own words over it. */
export interface PictureStage {
  graphics(): PictureGraphics;
  text(x: number, y: number, words: string, style: PictureTextStyle): void;
}

/** A card's picture: draws into `box` on `stage`. */
export type TutorialPicture = (stage: PictureStage, box: PictureBox) => void;

/** A key cap's legend: the key large, the side of a pair ("Left") small over it. */
export interface KeyCapLegend {
  key: string;
  side?: string;
}

/** A binding's label as a cap reads it: its last word is the key, any word before it the side. */
export function keyCapLegend(label: string): KeyCapLegend {
  const words = label.trim().split(/\s+/);
  const key = words.pop() ?? label;
  return words.length ? { key, side: words.join(" ") } : { key };
}

/** How far each copy of the chest's silhouette sits off it: the outline's width, in the card's px. */
export const PICTURE_RIM = 2;

/** The four nudges of the silhouette's copies, as `revealLook.ts` lays a sprite's. */
const NUDGES: readonly PicturePoint[] = [
  { x: PICTURE_RIM, y: 0 },
  { x: -PICTURE_RIM, y: 0 },
  { x: 0, y: PICTURE_RIM },
  { x: 0, y: -PICTURE_RIM },
];

const lerp = (a: PicturePoint, b: PicturePoint, t: number): PicturePoint => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

const up = (p: PicturePoint, by: number): PicturePoint => ({ x: p.x, y: p.y - by });

// ── The reveal key ────────────────────────────────────────────────────────

/** The Left Alt card's picture (R32): the key cap, a lead of brass marks, the floor patch and its chest. */
export const revealKeyPicture: TutorialPicture = (stage, box) => {
  const g = stage.graphics();
  const capX = box.x + 72;
  const capY = box.y + 56;
  drawKeyCap(stage, g, capX, capY, keyCapLegend(RUN_ACTIONS.reveal.label));
  // the lead from the key to what it shows: three brass chevrons, brighter toward the floor
  for (const [i, x] of [box.x + 124, box.x + 133, box.x + 142].entries()) {
    g.lineStyle(1.5, palette.frame, 0.35 + 0.2 * i);
    g.lineBetween(x, capY - 5, x + 4, capY);
    g.lineBetween(x + 4, capY, x, capY + 5);
  }
  drawFloorPatch(g, { x: box.x + 244, y: box.y + 78 });
};

/**
 * A carved key cap centred on (`x`, `y`): a dark skirt, a raised umber face in a brass rim lit along its
 * top, the key in vellum and its side over it in the label tone, "HOLD" under the cap.
 */
function drawKeyCap(stage: PictureStage, g: PictureGraphics, x: number, y: number, legend: KeyCapLegend): void {
  const face = { x: x - 34, y: y - 32, width: 68, height: 52 };
  const skirt = { x: x - 40, y: y - 28, width: 80, height: 62 };
  g.fillStyle(palette.inkDeep, 0.55);
  g.fillRoundedRect(skirt.x - 1, skirt.y + 4, skirt.width + 2, skirt.height, 8);
  g.fillStyle(palette.hudPanelDeep, 1);
  g.fillRoundedRect(skirt.x, skirt.y, skirt.width, skirt.height, 7);
  // the skirt's left side catches the light, its foot falls away
  g.fillStyle(tint(palette.hudPanelDeep, 0.08), 1);
  g.fillPoints(
    [
      { x: skirt.x + 2, y: skirt.y + 6 },
      { x: face.x, y: face.y + 8 },
      { x: face.x, y: face.y + face.height },
      { x: skirt.x + 3, y: skirt.y + skirt.height - 5 },
    ],
    true,
  );
  g.lineStyle(1, palette.frame, 0.45);
  g.strokeRoundedRect(skirt.x + 0.5, skirt.y + 0.5, skirt.width - 1, skirt.height - 1, 7);
  g.fillStyle(palette.hudPanel, 1);
  g.fillRoundedRect(face.x, face.y, face.width, face.height, 6);
  // the face lit from above: its upper half a touch lighter
  g.fillStyle(tint(palette.hudPanel, 0.05), 1);
  g.fillRoundedRect(face.x + 1, face.y + 1, face.width - 2, face.height / 2, 5);
  g.lineStyle(1, palette.frame, 0.9);
  g.strokeRoundedRect(face.x + 0.5, face.y + 0.5, face.width - 1, face.height - 1, 6);
  g.lineStyle(1, palette.frameBright, 0.55);
  g.lineBetween(face.x + 6, face.y + 1.5, face.x + face.width - 6, face.y + 1.5);
  stage.text(x, y - 4, legend.key, { px: 22, color: palette.hudText, origin: [0.5, 0.5] });
  if (legend.side)
    stage.text(face.x + 7, face.y + 6, legend.side.toUpperCase(), {
      px: 9,
      color: palette.hudLabel,
      spacing: 1,
      origin: [0, 0],
    });
  stage.text(x, y + 46, "HOLD", { px: 10, color: palette.hudLabel, spacing: 3, origin: [0.5, 0.5] });
}

/** The floor patch's half width and half height, its slab's depth, and its flagstones a side. */
const FLOOR = { halfWidth: 84, halfHeight: 42, depth: 6, stones: 4 } as const;

/**
 * A diamond of barrow flagstones centred on `at`, a slab's edge under it, a torch's warmth on it, rubble
 * at its far corner that nothing outlines, and the chest on its middle, outlined in the reveal's amber.
 */
function drawFloorPatch(g: PictureGraphics, at: PicturePoint): void {
  const top = { x: at.x, y: at.y - FLOOR.halfHeight };
  const right = { x: at.x + FLOOR.halfWidth, y: at.y };
  const bottom = { x: at.x, y: at.y + FLOOR.halfHeight };
  const left = { x: at.x - FLOOR.halfWidth, y: at.y };
  const down = (p: PicturePoint) => up(p, -FLOOR.depth);
  // the slab's two faces, the right one in shadow
  g.fillStyle(shade(palette.floorShade, 0.2), 1);
  g.fillPoints([left, bottom, down(bottom), down(left)], true);
  g.fillStyle(shade(palette.floorShade, 0.45), 1);
  g.fillPoints([bottom, right, down(right), down(bottom)], true);
  g.fillStyle(palette.floor, 1);
  g.fillPoints([top, right, bottom, left], true);
  // a point on the patch: `u` along its top-right edge, `v` along its top-left
  const at2 = (u: number, v: number): PicturePoint => ({
    x: top.x + u * (right.x - top.x) + v * (left.x - top.x),
    y: top.y + u * (right.y - top.y) + v * (left.y - top.y),
  });
  const n = FLOOR.stones;
  // a few stones worn darker or paler, so the floor is laid, not printed
  for (const [i, j, tone] of [
    [0, 1, shade(palette.floor, 0.14)],
    [2, 0, tint(palette.floor, 0.06)],
    [1, 3, shade(palette.floor, 0.1)],
    [3, 2, tint(palette.floor, 0.05)],
    [3, 3, shade(palette.floor, 0.18)],
  ] as const) {
    g.fillStyle(tone, 1);
    g.fillPoints(
      [at2(i / n, j / n), at2((i + 1) / n, j / n), at2((i + 1) / n, (j + 1) / n), at2(i / n, (j + 1) / n)],
      true,
    );
  }
  // the joints, each a dark cut with a faint lit lip under it
  for (let k = 1; k < n; k++) {
    const t = k / n;
    for (const [a, b] of [
      [lerp(top, right, t), lerp(left, bottom, t)],
      [lerp(top, left, t), lerp(right, bottom, t)],
    ]) {
      g.lineStyle(1, shade(palette.floorShade, 0.25), 0.9);
      g.lineBetween(a.x, a.y, b.x, b.y);
      g.lineStyle(1, tint(palette.floor, 0.12), 0.25);
      g.lineBetween(a.x, a.y + 1, b.x, b.y + 1);
    }
  }
  // the far rim of the patch falls into the dark
  g.fillStyle(palette.inkDeep, 0.3);
  g.fillPoints([top, lerp(top, right, 0.5), at2(0.5, 0.25), lerp(top, left, 0.5)], true);
  // the torch's warmth, low, over the middle
  g.fillStyle(palette.torch, 0.06);
  g.fillEllipse(at.x - 6, at.y + 4, 118, 54);
  g.fillStyle(palette.torch, 0.05);
  g.fillEllipse(at.x - 4, at.y + 4, 66, 30);
  // rubble on a far stone: there, and nothing the key would outline
  const rubble = at2(0.78, 0.2);
  g.fillStyle(palette.inkDeep, 0.4);
  g.fillEllipse(rubble.x, rubble.y + 2, 18, 6);
  g.fillStyle(palette.wallShade, 1);
  g.fillEllipse(rubble.x - 3, rubble.y, 9, 6);
  g.fillStyle(palette.wall, 1);
  g.fillEllipse(rubble.x + 4, rubble.y - 1, 7, 5);
  g.fillStyle(palette.wallTop, 1);
  g.fillEllipse(rubble.x + 3, rubble.y - 2, 3, 2);
  drawChest(g, at2(0.5, 0.5));
}

/** The chest's footprint half width and half height, its body's height and its lid's, and the lid's overhang. */
const CHEST = { halfWidth: 26, halfHeight: 13, body: 18, lid: 8, overhang: 2 } as const;

/** A chest standing on `at` (the middle of its footprint), outlined in `REVEAL_TINT` under it (R32). */
function drawChest(g: PictureGraphics, at: PicturePoint): void {
  const { halfWidth: w, halfHeight: h, body, lid, overhang: o } = CHEST;
  const left = { x: at.x - w, y: at.y };
  const front = { x: at.x, y: at.y + h };
  const right = { x: at.x + w, y: at.y };
  // the lid's corners, a little proud of the body's
  const lidLeft = { x: at.x - w - o, y: at.y - body };
  const lidFront = { x: at.x, y: at.y + h + o / 2 - body };
  const lidRight = { x: at.x + w + o, y: at.y - body };
  const lidBack = { x: at.x, y: at.y - h - o / 2 - body };
  const silhouette = [left, front, right, up(lidRight, lid), up(lidBack, lid), up(lidLeft, lid)];
  // its shadow on the floor
  g.fillStyle(palette.inkDeep, 0.5);
  g.fillEllipse(at.x + 4, at.y + 5, 2 * w + 14, 2 * h + 8);
  // the outline: the silhouette laid under the chest in the reveal's amber, nudged each way
  g.fillStyle(REVEAL_TINT, 1);
  for (const n of NUDGES)
    g.fillPoints(
      silhouette.map((p) => ({ x: p.x + n.x, y: p.y + n.y })),
      true,
    );
  // the body: its front-left face lit, its front-right in shadow
  g.fillStyle(palette.coffer, 1);
  g.fillPoints([left, front, up(front, body), up(left, body)], true);
  g.fillStyle(shade(palette.coffer, 0.35), 1);
  g.fillPoints([front, right, up(right, body), up(front, body)], true);
  // the lid: its two faces, then its top
  g.fillStyle(tint(palette.coffer, 0.08), 1);
  g.fillPoints([lidLeft, lidFront, up(lidFront, lid), up(lidLeft, lid)], true);
  g.fillStyle(shade(palette.coffer, 0.22), 1);
  g.fillPoints([lidFront, lidRight, up(lidRight, lid), up(lidFront, lid)], true);
  g.fillStyle(tint(palette.coffer, 0.2), 1);
  g.fillPoints([up(lidLeft, lid), up(lidFront, lid), up(lidRight, lid), up(lidBack, lid)], true);
  // the lid's front edges catch the light
  g.lineStyle(1, tint(palette.coffer, 0.4), 0.7);
  g.lineBetween(lidLeft.x, lidLeft.y - lid, lidFront.x, lidFront.y - lid);
  g.lineBetween(lidFront.x, lidFront.y - lid, lidRight.x, lidRight.y - lid);
  // the seam under the lid
  g.lineStyle(1, palette.inkDeep, 0.75);
  g.lineBetween(left.x, left.y - body, front.x, front.y - body);
  g.lineBetween(front.x, front.y - body, right.x, right.y - body);
  // two iron bands round each face, over the lid
  for (const [a, b, lidA, lidB] of [
    [left, front, lidLeft, lidFront],
    [front, right, lidFront, lidRight],
  ]) {
    for (const t of [0.22, 0.78]) {
      const foot = lerp(a, b, t);
      const crown = up(lerp(lidA, lidB, t), lid);
      g.lineStyle(3, palette.cofferIron, 1);
      g.lineBetween(foot.x, foot.y - 1, crown.x, crown.y + 1);
      g.lineStyle(1, tint(palette.cofferIron, 0.2), 0.6);
      g.lineBetween(foot.x - 1, foot.y - 1, crown.x - 1, crown.y + 1);
    }
  }
  // the brass hasp on the lit face, its keyhole dark
  const hasp = up(lerp(left, front, 0.5), body - 2);
  g.fillStyle(palette.cofferBrass, 1);
  g.fillRect(hasp.x - 3, hasp.y - 4, 6, 8);
  g.fillStyle(palette.inkDeep, 1);
  g.fillCircle(hasp.x, hasp.y, 1.2);
}

// ── The Spire ─────────────────────────────────────────────────────────────

/** One house of the town's roof line: its left edge from the box's, its width, its wall and its roof's rise. */
interface House {
  x: number;
  width: number;
  wall: number;
  roof: number;
  /** A lit window at this fraction of its width, if any. */
  window?: number;
  /** A chimney at this fraction of its width, if any. */
  chimney?: number;
}

/** The town's roofs, left to right, low enough that the Spire stands over them. */
const HOUSES: readonly House[] = [
  { x: -6, width: 44, wall: 16, roof: 16, window: 0.3 },
  { x: 34, width: 34, wall: 20, roof: 13, chimney: 0.7 },
  { x: 64, width: 52, wall: 14, roof: 19, window: 0.6 },
  { x: 112, width: 30, wall: 18, roof: 12 },
  { x: 138, width: 46, wall: 15, roof: 17, window: 0.25, chimney: 0.8 },
  { x: 180, width: 38, wall: 19, roof: 14 },
  { x: 214, width: 56, wall: 13, roof: 20, window: 0.7 },
  { x: 266, width: 32, wall: 17, roof: 13, chimney: 0.3 },
  { x: 294, width: 52, wall: 15, roof: 18, window: 0.4 },
];

/** The welcome's picture (R36): the Spire over the town's roofs on a grey morning. */
export const spirePicture: TutorialPicture = (stage, box) => {
  const g = stage.graphics();
  const foot = box.y + box.height;
  // a grey morning: the sky lightening toward the field
  const bands = 12;
  const high = mix(palette.inkDeep, palette.wall, 0.5);
  const low = mix(palette.wall, palette.hudFaint, 0.35);
  for (let i = 0; i < bands; i++) {
    g.fillStyle(mix(high, low, i / (bands - 1)), 1);
    const y = box.y + (i * box.height) / bands;
    // each band a pixel deeper than its share, so no seam shows, but never past the box's foot
    g.fillRect(box.x, y, box.width, Math.min(box.height / bands + 1, foot - y));
  }
  // the sun, no more than a paler patch in the haze
  g.fillStyle(palette.hudText, 0.07);
  g.fillCircle(box.x + 62, box.y + 52, 18);
  g.fillStyle(palette.hudText, 0.12);
  g.fillCircle(box.x + 62, box.y + 52, 9);
  // the barrow field: low mounds along the horizon
  const field = box.y + 102;
  g.fillStyle(mix(palette.wallShade, palette.ground, 0.5), 1);
  for (const [x, w, h] of [
    [38, 70, 10],
    [118, 54, 8],
    [262, 80, 11],
  ] as const)
    g.fillEllipse(box.x + x, field, w, 2 * h);
  g.fillRect(box.x, field, box.width, foot - field);
  drawSpire(g, { x: box.x + 212, y: field + 2 }, box.y + 4);
  // mist on the field, over the Spire's foot
  g.fillStyle(palette.hudFaint, 0.08);
  g.fillRect(box.x, field - 12, box.width, 14);
  g.fillStyle(palette.hudFaint, 0.06);
  g.fillRect(box.x, field - 4, box.width, 10);
  drawRoofs(g, box, foot);
  // the ground the town stands on
  g.fillStyle(palette.inkDeep, 1);
  g.fillRect(box.x, foot - 3, box.width, 3);
};

/**
 * The Spire rising from `base` to `topY`: a tapering shaft lit on its left by the morning, coursed and
 * slit with windows, a ledge, a narrower upper stage and a needle; one high window in the Spire's cold
 * light (the hostile tone: its corruption, never an amber the player could act on).
 */
function drawSpire(g: PictureGraphics, base: PicturePoint, topY: number): void {
  const ledgeY = topY + 30;
  const shaft = { bottom: 14, top: 9 };
  const stage2 = { bottom: 7, top: 5, top2Y: topY + 16 };
  const half = (bottomW: number, topW: number, y0: number, y1: number, side: -1 | 1) => [
    { x: base.x, y: y0 },
    { x: base.x + side * bottomW, y: y0 },
    { x: base.x + side * topW, y: y1 },
    { x: base.x, y: y1 },
  ];
  // a dark shape against the pale morning, its lit side only a little lifted
  const lit = palette.wall;
  const dark = shade(palette.wallShade, 0.2);
  // the shaft
  g.fillStyle(lit, 1);
  g.fillPoints(half(shaft.bottom, shaft.top, base.y, ledgeY, -1), true);
  g.fillStyle(dark, 1);
  g.fillPoints(half(shaft.bottom, shaft.top, base.y, ledgeY, 1), true);
  // its courses
  g.lineStyle(1, palette.inkDeep, 0.3);
  for (let y = base.y - 9; y > ledgeY + 3; y -= 9) {
    const t = (base.y - y) / (base.y - ledgeY);
    const w = shaft.bottom + (shaft.top - shaft.bottom) * t;
    g.lineBetween(base.x - w, y, base.x + w, y);
  }
  // the ledge, proud of the shaft
  g.fillStyle(palette.wallTop, 1);
  g.fillRect(base.x - shaft.top - 3, ledgeY - 3, 2 * shaft.top + 6, 3);
  g.fillStyle(palette.inkDeep, 0.6);
  g.fillRect(base.x - shaft.top - 3, ledgeY, 2 * shaft.top + 6, 1);
  // the upper stage and its needle
  g.fillStyle(lit, 1);
  g.fillPoints(half(stage2.bottom, stage2.top, ledgeY - 3, stage2.top2Y, -1), true);
  g.fillStyle(dark, 1);
  g.fillPoints(half(stage2.bottom, stage2.top, ledgeY - 3, stage2.top2Y, 1), true);
  g.fillStyle(lit, 1);
  g.fillPoints(
    [
      { x: base.x - stage2.top, y: stage2.top2Y },
      { x: base.x, y: stage2.top2Y },
      { x: base.x, y: topY },
    ],
    true,
  );
  g.fillStyle(dark, 1);
  g.fillPoints(
    [
      { x: base.x + stage2.top, y: stage2.top2Y },
      { x: base.x, y: stage2.top2Y },
      { x: base.x, y: topY },
    ],
    true,
  );
  // slit windows, dark, staggered up the shaft
  g.fillStyle(palette.inkDeep, 0.85);
  for (const [dx, y] of [
    [-5, base.y - 26],
    [4, base.y - 42],
    [-3, base.y - 58],
  ] as const)
    g.fillRect(base.x + dx, y, 2, 5);
  // the one lit window, high in the upper stage
  const glow = { x: base.x - 1, y: ledgeY - 10 };
  g.fillStyle(palette.hostile, 0.16);
  g.fillCircle(glow.x + 1, glow.y + 2.5, 6);
  g.fillStyle(palette.hostile, 0.9);
  g.fillRect(glow.x, glow.y, 2, 5);
}

/** The town's roof line along `foot`: each house's wall and gabled roof, lit on its left slope, a few windows lit warm. */
function drawRoofs(g: PictureGraphics, box: PictureBox, foot: number): void {
  const roofTone = shade(palette.ground, 0.38);
  const wallTone = shade(palette.ground, 0.58);
  const edge = (x: number) => Math.min(Math.max(x, box.x), box.x + box.width);
  for (const house of HOUSES) {
    const x0 = edge(box.x + house.x);
    const x1 = edge(box.x + house.x + house.width);
    const eaves = foot - house.wall;
    const peak = { x: edge(box.x + house.x + house.width / 2), y: eaves - house.roof };
    if (house.chimney !== undefined) {
      const cx = edge(box.x + house.x + house.width * house.chimney);
      g.fillStyle(roofTone, 1);
      g.fillRect(cx - 2, eaves - house.roof * 0.8, 5, house.roof * 0.8);
      // a thread of smoke, barely there
      g.fillStyle(palette.hudFaint, 0.07);
      g.fillCircle(cx + 1, eaves - house.roof - 4, 3);
      g.fillCircle(cx + 3, eaves - house.roof - 10, 4);
    }
    g.fillStyle(wallTone, 1);
    g.fillRect(x0, eaves, x1 - x0, house.wall);
    g.fillStyle(roofTone, 1);
    g.fillPoints([{ x: x0, y: eaves }, peak, { x: x1, y: eaves }], true);
    g.lineStyle(1, tint(palette.ground, 0.15), 0.6);
    g.lineBetween(x0, eaves, peak.x, peak.y);
    if (house.window !== undefined) {
      const wx = edge(box.x + house.x + house.width * house.window);
      g.fillStyle(palette.ember, 0.18);
      g.fillCircle(wx + 1.5, eaves + 5, 4);
      g.fillStyle(palette.ember, 0.85);
      g.fillRect(wx, eaves + 3, 3, 4);
    }
  }
}
