/**
 * Where the hub's props and dressing stand, and the ground they must keep off (FS-KYPQ9 §A.3–§A.5).
 *
 * Dressing is decoration only (CONTEXT.md "Dressing"): nothing stops a player or a resident
 * walking through it, so placement is what keeps it believable. Every spot here clears the
 * keep-out rule, K1–K8, which `hubKeepOut.test.ts` checks at review. The scene still refuses a
 * prop inside a building at draw time (`blocked()`), because the walls are the server's.
 *
 * Pure data and maths, no Phaser.
 */

// by path, not the barrel: the barrel pulls in the Phaser drawing helpers
import { WORLD_PX_PER_TILE, screenToWorld, worldToScreen, type Point, type Rect } from "@/render/iso/projection";
import type { WallState } from "@/types/gameState";
import { pastEdge, wildDuskShade } from "./ground";
import type { FrameSize } from "./wildEdge";

/**
 * The hub's size in world px: game-service's HubMapWidth × HubMapHeight, grown south for the
 * chapel and its graveyard (FS-R4MYX R1), and again to 2000 when the chapel moved to the far left
 * with its graveyard along its south wall (T4, T26), and to 2200 when the owner had the strip made
 * twice as deep (A5). The one hub size on the client (R22): K7, and
 * HubScene's ground, camera, blackout and town minimap. `hubKeepOut.test.ts` holds it to the town
 * golden's `mapSize`, which the server's golden test writes from those constants.
 */
export const HUB_SIZE = { width: 2000, height: 2200 } as const;

/**
 * Screen px of dark beyond the projected diamond the camera may show at the map edge: the
 * camera's reach is `projectedBounds(HUB_SIZE, HUB_CAMERA_MARGIN)`. The Spire's facade is baked
 * tall enough that this reach cuts its tower off (FS-0XMCP R16), so the two are checked together.
 */
export const HUB_CAMERA_MARGIN = 64;

/** The hearth's brazier: client scenery, at the middle of the gathering ground. */
export const HUB_HEARTH: [number, number] = [1000, 640];

type PathRect = [number, number, number, number];

/** Where a gate leads (FS-0XMCP R1): the server's `GateDestination`. */
export type GateDestination = "spire" | "fen" | "meadows";

/**
 * The gates' approaches (FS-0XMCP R19): trodden ground from the hearth's paths to each gate, so
 * the hub reads as a crossroads. The first rect of each runs through its gate to the map's edge,
 * and on past it where the ground goes on beyond (the trail and the road); the ground plan lays
 * only what lies on an apron or inside the map. A tile is dirt when its centre lies in a rect.
 *
 * Laid round the town's buildings (FS-B0H2D R24), none of them across a room's floor:
 * - north lane `[950, 0, 100, 500]` runs between the Inn and the store to the Spire's steps;
 * - west trail runs in from the Fen gate (y 580: the great hall filled the old trail's lane)
 *   along the Inn's front, south of its eave, then steps down to the hearth's west arm;
 * - east road runs in under the smithy, past the store's east side, steps along the store's
 *   front, and drops to the hearth's east arm down `[1340, 390, 60, 300]`, as before.
 */
export const HUB_APPROACHES: Record<GateDestination, PathRect[]> = {
  spire: [[950, 0, 100, 500]],
  fen: [
    [-200, 555, 780, 50],
    [560, 600, 160, 60],
  ],
  meadows: [
    [1440, 340, 760, 50],
    [1290, 390, 210, 50],
    [1340, 390, 60, 300],
  ],
};

/**
 * A short trodden spur from each town building's door gap (FS-B0H2D R24) to the road in front:
 * as wide as the gap (a run door's width, FS-MMA2H R14), from its sill outward on its door face
 * (FS-R4MYX R10): south of a south door from its west jamb, east of the chapel's east door from
 * its north jamb. Ground paint only, telling a player the house is meant to be entered. In
 * hub_map.go's order: the Inn, the Quartermaster's store, the smithy, the chapel. Kept by hand and
 * held to the golden's door gaps by `hubKeepOut.test.ts`: the store's and the smithy's gaps are
 * centred, the Inn's stands at x 525–605, against its partition (ADR-0073), the chapel's at
 * y 1480–1560 in its east wall, its spur running to the chapel lane.
 */
export const HUB_DOOR_SPURS: PathRect[] = [
  [525, 490, 80, 65],
  [1240, 390, 80, 30],
  [1590, 290, 80, 50],
  [840, 1480, 120, 80],
];

/**
 * The chapel lane (FS-R4MYX R31, redrawn by T22): south from the foot of the square's own path,
 * past the spawn, to the graveyard spur. Its x 960–1030 clears the crates and the signpost south
 * of the spawn. The chapel's door spur meets it from the west (HUB_DOOR_SPURS).
 */
export const HUB_CHAPEL_LANE: PathRect = [960, 820, 70, 1100];

/**
 * The graveyard spur (T22): from the chapel lane west to the gap in the east side of the
 * graveyard's low wall (hubGraveyard.ts), south of the chapel's door spur.
 */
export const HUB_GRAVEYARD_SPUR: PathRect = [840, 1855, 120, 50];

/**
 * The trodden way to the chapel and its graveyard in the town's far south-west (T22): the lane
 * and the graveyard spur. Nothing leads to the chapel's old site: the four rects of R31's way
 * (the hearth's east arm carried on, the lane east of the old chapel, the spur along its south
 * side and the path into the old gap) are gone (T5).
 */
const HUB_CHAPEL_WAY: PathRect[] = [HUB_CHAPEL_LANE, HUB_GRAVEYARD_SPUR];

/**
 * Trodden ground, joining the spawn to the people worth walking to, then the way to the chapel,
 * the gates' approaches and the town buildings' door spurs: [x, y, w, h].
 */
export const HUB_PATHS: PathRect[] = [
  [940, 500, 130, 320],
  [700, 660, 360, 70],
  [1000, 660, 380, 70],
  ...HUB_CHAPEL_WAY,
  ...Object.values(HUB_APPROACHES).flat(),
  ...HUB_DOOR_SPURS,
];

/**
 * K3–K6: read-only facts copied from the server. The spawn and the function NPCs' places come
 * from game-server/game-service/common/constants/game.go (HubSpawnX/Y, NPCInteractRange) and
 * game-server/game-service/internal/game/hub_map.go (hubNPCs: the Elder at the spawn +
 * (140, -120), the Quartermaster inside his store, FS-B0H2D R8); the
 * residents' wander regions from hub_map.go (hubResidents), as top-left x, y and w × h, the way
 * WanderSystem.choose reads them. A server change to any of them needs this updated; the
 * keep-out vitest is where that drift is caught.
 */
export const HUB_KEEP_OUT = {
  /** K3: arrivals land here. */
  spawn: { at: { x: 1000, y: 800 }, clearance: 60 },
  /** K4: where a player stands to talk to a function NPC (NPCInteractRange). */
  npcs: {
    at: [
      { x: 1140, y: 680 },
      { x: 1280, y: 270 },
    ],
    clearance: 80,
  },
  /** K5: the hearth's gathering ground. */
  hearth: { at: { x: HUB_HEARTH[0], y: HUB_HEARTH[1] }, clearance: 80 },
  /**
   * K6: the residents' quarters, each wholly outside every town building (FS-B0H2D R7), held to
   * the golden's `wanderRegions` (FS-R4MYX R40). The Woodcutter's and the Bellringer's lie in the
   * east field, where no building's bulk shares a screen column with them (R5, R39, T2).
   */
  wander: [
    { name: "Cottar", x: 560, y: 560, width: 180, height: 200 },
    { name: "Herbwife", x: 1260, y: 540, width: 240, height: 220 },
    { name: "Woodcutter", x: 1780, y: 1000, width: 180, height: 160 },
    { name: "Bellringer", x: 1780, y: 1240, width: 180, height: 160 },
  ],
  /**
   * K8: the gates (FS-0XMCP R2, R4), from hub_map.go (hubGates) and their range (GateRange,
   * the Elder's NPCInteractRange). Their approaches are HUB_APPROACHES.
   */
  gates: {
    at: [
      { destination: "spire", x: 1000, y: 50 },
      { destination: "fen", x: 40, y: 580 },
      { destination: "meadows", x: 1960, y: 360 },
    ],
    range: 80,
  },
} as const;

/** One prop on one footprint. `r` is the half-width of its square, for `blocked()` and K1–K7. */
export interface PropSpot {
  sheet: string;
  at: Point;
  r: number;
  /** Variant frame (awning, sacks), by index so every client sees the same hub. */
  index?: number;
  /** The sheet's animation, where it has one per axis (a flower box along a wall). */
  animation?: string;
  /** Tall enough to hide a player: joins the occluders and fades over them. */
  tall?: boolean;
}

/** A post-and-rail fence along one world axis, from `at` for `length` world px. */
export interface FenceRun {
  at: Point;
  length: number;
  axis: "x" | "y";
  r: number;
}

/**
 * The well (§A.4), on the open ground between the Forest trail and the hearth's west arm, its
 * trough beside it. Tall: its hoist and roof stand over a player behind it.
 */
export const HUB_WELL: PropSpot = { sheet: "well", at: { x: 850, y: 580 }, r: 22, tall: true };

/**
 * Market stalls (§A.4); the awning variant is the index: oxblood, arcaneDeep, barrowBrown. The
 * first stands by the store, off its threshold; the second south of the Forest trail, west of
 * the Cottar's quarter; the third in the south-west yard.
 */
export const HUB_STALLS: PropSpot[] = [
  { sheet: "market_stall", at: { x: 1190, y: 500 }, r: 40, index: 0, tall: true },
  { sheet: "market_stall", at: { x: 470, y: 690 }, r: 40, index: 1, tall: true },
  { sheet: "market_stall", at: { x: 630, y: 950 }, r: 40, index: 2, tall: true },
];

/**
 * Carts (§A.4): the first stands in the west yard south of the Forest trail, by the yard's fence;
 * the second is the hay cart in the fenced south-west yard.
 */
export const HUB_CARTS: PropSpot[] = [
  { sheet: "cart", at: { x: 160, y: 770 }, r: 26 },
  { sheet: "hay_cart", at: { x: 400, y: 880 }, r: 26 },
];

/**
 * Crates (§A.4): the first two beside the east road's drop, east of the store's door, the
 * third by the west yard, the last two south of the spawn, all where the fixed camera sees them.
 */
export const HUB_CRATES: PropSpot[] = [
  { sheet: "crate", at: { x: 1320, y: 484 }, r: 14 },
  { sheet: "crate", at: { x: 1320, y: 519 }, r: 14 },
  { sheet: "crate", at: { x: 530, y: 730 }, r: 14 },
  { sheet: "crate", at: { x: 1050, y: 910 }, r: 14 },
  { sheet: "crate_stack", at: { x: 1110, y: 935 }, r: 14 },
];

/**
 * Fence runs (§A.4): the second stands along the east road's south side, the smithy standing on
 * its north side now, cut short of the Meadows gate's range (FS-0XMCP K8); the first and third
 * fence the south-west yard.
 */
export const HUB_FENCES: FenceRun[] = [
  { at: { x: 300, y: 760 }, length: 220, axis: "x", r: 20 },
  { at: { x: 1700, y: 450 }, length: 130, axis: "x", r: 20 },
  { at: { x: 240, y: 950 }, length: 240, axis: "x", r: 20 },
];

/** Sacks variants: grain, then market goods. */
const GRAIN = 0;
const GOODS = 1;

/**
 * New dressing (§A.5). Lit props (lamp posts, braziers) light the ground through their manifest
 * light. Wall-hugging rows (flower boxes) stand just outside eave clearance, laid along the wall they
 * stand against, and only on faces the camera sees (south and east): two on the Inn's front
 * either side of its door, one on the store's front, one on the store's east side, in the alley
 * between the store and the smithy. Nothing stands west or north of a house, where its roof
 * would hide it, nor on a door's threshold.
 */
export const HUB_DRESSING: PropSpot[] = [
  { sheet: "lamp_post", at: { x: 925, y: 760 }, r: 12, tall: true },
  { sheet: "lamp_post", at: { x: 1085, y: 760 }, r: 12, tall: true },
  { sheet: "brazier", at: { x: 1080, y: 440 }, r: 16, tall: true },
  { sheet: "brazier", at: { x: 300, y: 528 }, r: 16, tall: true },
  { sheet: "water_trough", at: { x: 790, y: 580 }, r: 20 },
  { sheet: "water_trough", at: { x: 310, y: 840 }, r: 20 },
  { sheet: "woodpile", at: { x: 660, y: 880 }, r: 24 },
  { sheet: "sacks", at: { x: 618, y: 530 }, r: 12, index: GRAIN },
  { sheet: "sacks", at: { x: 1125, y: 455 }, r: 12, index: GRAIN },
  { sheet: "sacks", at: { x: 600, y: 840 }, r: 12, index: GOODS },
  { sheet: "signpost", at: { x: 1085, y: 520 }, r: 10, tall: true },
  { sheet: "signpost", at: { x: 1050, y: 880 }, r: 10, tall: true },
  { sheet: "flower_box", at: { x: 440, y: 512 }, r: 10, animation: "x" },
  { sheet: "flower_box", at: { x: 660, y: 512 }, r: 10, animation: "x" },
  { sheet: "flower_box", at: { x: 1190, y: 412 }, r: 10, animation: "x" },
  { sheet: "flower_box", at: { x: 1452, y: 270 }, r: 10, animation: "y" },
  { sheet: "barrel", at: { x: 200, y: 800 }, r: 12 },
  { sheet: "barrel", at: { x: 610, y: 810 }, r: 12 },
  { sheet: "barrel", at: { x: 340, y: 800 }, r: 12 },
];

/**
 * The washing line in the open ground south of the Forest trail: its footprint is its two posts,
 * and the line with its cloth sorts by the span's midpoint. The `washing_line` sheet spans
 * exactly the posts' 80 world px along x.
 */
export const HUB_WASHING_LINE: { posts: [PropSpot, PropSpot]; line: PropSpot } = {
  posts: [
    { sheet: "washing_post", at: { x: 240, y: 690 }, r: 8, tall: true },
    { sheet: "washing_post", at: { x: 320, y: 690 }, r: 8, tall: true },
  ],
  line: { sheet: "washing_line", at: { x: 280, y: 690 }, r: 0, tall: true },
};

/** A tree's trunk, for the keep-out rule: the crown overhangs, the trunk stands. */
const TRUNK = 14;
const tree = (sheet: "tree_pine" | "tree_oak", x: number, y: number, index: number): PropSpot => ({
  sheet,
  at: { x, y },
  r: TRUNK,
  index,
  tall: true,
});

/**
 * The gates' dressing inside the hub (FS-0XMCP R18): a signpost beside each field gate, just
 * outside its range, and the first trees of the forest at the west trail's mouth. Trees stand at
 * their trunk's foot; `index` is the sheet's variant.
 */
export const HUB_GATE_DRESSING: PropSpot[] = [
  { sheet: "signpost", at: { x: 140, y: 650 }, r: 10, tall: true },
  { sheet: "signpost", at: { x: 1860, y: 420 }, r: 10, tall: true },
  tree("tree_pine", 60, 300, 0),
  tree("tree_pine", 90, 470, 1),
  tree("tree_oak", 60, 700, 1),
];

/**
 * Dressing drawn beyond the map's edge (FS-0XMCP R11, R18, D12), where nobody walks: the forest
 * thickening past the west trail's mouth, darkening as the wild edge round it does (FS-J08ZC R31,
 * {@link beyondEdgeTint}). Each clears the gates' ranges and the trail running on past the edge
 * (K8); none needs collision.
 */
export const HUB_BEYOND_EDGE: PropSpot[] = [
  // south of the trail as it leaves (y 580)
  tree("tree_oak", -70, 680, 1),
  tree("tree_pine", -140, 650, 0),
  tree("tree_pine", -210, 700, 1),
  // north of it, where the trail ran before the Inn grew
  tree("tree_pine", -40, 330, 1),
  tree("tree_oak", -60, 480, 0),
  tree("tree_pine", -100, 350, 0),
  tree("tree_pine", -110, 490, 1),
  tree("tree_oak", -150, 300, 1),
  tree("tree_pine", -170, 520, 0),
  tree("tree_pine", -190, 360, 1),
  tree("tree_pine", -210, 470, 0),
  tree("tree_oak", -250, 410, 0),
];

/**
 * Fences beyond the east edge (FS-0XMCP R18): post and rail either side of the road as it leaves
 * for the meadows, past the gate's range; the hub's own run along the road's north side ends
 * short of the gate, so the road opens between them.
 */
export const HUB_BEYOND_EDGE_FENCES: FenceRun[] = [
  { at: { x: 2060, y: 300 }, length: 140, axis: "x", r: 20 },
  { at: { x: 2060, y: 420 }, length: 140, axis: "x", r: 20 },
];

/**
 * Ground past the edge at each gate (FS-0XMCP R18): its paths fading out over `fade` world px from
 * where they leave the map (`from`, on the edge at the gate) into the hub's own ground running on
 * past the edge (FS-J08ZC §B R8), within its rect. The trail runs
 * west into the trees, the road east onto lighter ground (HubScene lights it), and the lane north
 * under the Spire's steps. The ground plan carries HUB_PATHS through them.
 */
export const HUB_APRONS = [
  { x: -280, y: 330, width: 280, height: 530, from: { x: 0, y: 580 }, fade: 270 },
  { x: 2000, y: -40, width: 400, height: 810, from: { x: 2000, y: 365 }, fade: 400 },
  { x: 700, y: -300, width: 600, height: 300, from: { x: 1000, y: 0 }, fade: 300 },
] as const;

/**
 * The Spire's entrance (FS-0XMCP R15–R17): one baked prop beyond the north edge, its origin the
 * foot of the great door's threshold, centred on the Spire gate. Its steps run down to the edge.
 * It is the gate's own building, so the keep-out rule does not apply to it; it sorts behind
 * everything in the hub (HubScene), since nothing walkable lies north of it.
 */
export const HUB_SPIRE_FACADE: PropSpot = { sheet: "spire_facade", at: { x: 1000, y: -60 }, r: 0 };

/**
 * The facade's frame as drawn, screen px: the baked `spire_facade` sheet's, which
 * `hubKeepOut.test.ts` holds it to. Tall enough that the camera's reach cuts its tower off
 * (FS-0XMCP R16), and the screen the wild edge keeps its feet out of (FS-J08ZC R15).
 */
export const HUB_SPIRE_FACADE_FRAME: FrameSize = { width: 508, height: 736, anchor: { x: 141 / 508, y: 649 / 736 } };

/**
 * Daylight over the road east (FS-0XMCP R18): the ground beyond the Meadows gate is lighter, a
 * pale steady pool on the light-map where the road leaves the hub; its radius is screen px. Not
 * amber: nothing to act on.
 */
export const HUB_MEADOWS_DAYLIGHT = { at: { x: 2120, y: 365 }, radius: 320, intensity: 0.5 } as const;

/**
 * The multiply over an old tree past the edge (FS-J08ZC R31): the wild edge's own dusk at its
 * foot, as a wild piece of a kit with no tint takes, so all of the hub's wilderness darkens alike.
 */
export function beyondEdgeTint(at: Point): number {
  return wildDuskShade(pastEdge(at, HUB_SIZE.width, HUB_SIZE.height));
}

/** A footprint: the square `± r` swept from `from` to `to` (one point for a single prop). */
export interface Footprint {
  from: Point;
  to: Point;
  r: number;
}

export const spotFootprint = (s: PropSpot): Footprint => ({ from: s.at, to: s.at, r: s.r });

/** The whole run, not just its start (§A.3): a fence clears only if every segment clears. */
export function fenceFootprint(run: FenceRun): Footprint {
  return { from: run.at, to: endOf(run), r: run.r };
}

const endOf = (run: FenceRun): Point =>
  run.axis === "x"
    ? { x: run.at.x + run.length, y: run.at.y }
    : { x: run.at.x, y: run.at.y + run.length };

const rectOf = (fp: Footprint): Rect => {
  const x = Math.min(fp.from.x, fp.to.x) - fp.r;
  const y = Math.min(fp.from.y, fp.to.y) - fp.r;
  return {
    x,
    y,
    width: Math.abs(fp.to.x - fp.from.x) + 2 * fp.r,
    height: Math.abs(fp.to.y - fp.from.y) + 2 * fp.r,
  };
};

/** Edges inclusive, as `blocked()` tests them. */
const overlaps = (a: Rect, b: Rect) =>
  a.x + a.width >= b.x && a.x <= b.x + b.width && a.y + a.height >= b.y && a.y <= b.y + b.height;

/** Distance from `p` to the nearest point of the segment from `a` to `b`. */
function distanceTo(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export type KeepOutRule = "K1" | "K2" | "K3" | "K4" | "K5" | "K6" | "K7" | "K8";

/**
 * The keep-out rules a footprint breaks (§A.3), empty when it clears. K1 is `blocked()`'s test:
 * the square against each wall grown by the roof's eave. K3–K5 measure from the footprint's
 * centre line, K2, K6 and K7 test its square. K8 (FS-0XMCP R20) does both: a gate's range from
 * the centre line, its approach against the square.
 */
export function keepOutBreaches(fp: Footprint, walls: readonly WallState[], eave: number): KeepOutRule[] {
  const square = rectOf(fp);
  const near = (p: Point, clearance: number) => distanceTo(p, fp.from, fp.to) <= clearance + fp.r;
  const out: KeepOutRule[] = [];
  const k1 = walls.some((w) =>
    overlaps(square, {
      x: w.position.x - eave,
      y: w.position.y - eave,
      width: w.width + 2 * eave,
      height: w.height + 2 * eave,
    }),
  );
  if (k1) out.push("K1");
  if (HUB_PATHS.some(([x, y, width, height]) => overlaps(square, { x, y, width, height }))) out.push("K2");
  if (near(HUB_KEEP_OUT.spawn.at, HUB_KEEP_OUT.spawn.clearance)) out.push("K3");
  if (HUB_KEEP_OUT.npcs.at.some((p) => near(p, HUB_KEEP_OUT.npcs.clearance))) out.push("K4");
  if (near(HUB_KEEP_OUT.hearth.at, HUB_KEEP_OUT.hearth.clearance)) out.push("K5");
  if (HUB_KEEP_OUT.wander.some((region) => overlaps(square, region))) out.push("K6");
  const inside =
    square.x >= 0 &&
    square.y >= 0 &&
    square.x + square.width <= HUB_SIZE.width &&
    square.y + square.height <= HUB_SIZE.height;
  if (!inside) out.push("K7");
  const { gates } = HUB_KEEP_OUT;
  const onApproach = Object.values(HUB_APPROACHES).some((rects) =>
    rects.some(([x, y, width, height]) => overlaps(square, { x, y, width, height })),
  );
  if (onApproach || gates.at.some((g) => near(g, gates.range))) out.push("K8");
  return out;
}

/** One tile of fence, sorted by the back corner of what it keeps, like a wall piece. */
export interface FenceSegment {
  sheet: "fence_x" | "fence_y";
  axis: "x" | "y";
  /** The centre of a whole tile of fence (the sheet's origin). */
  at: Point;
  /** How much of the tile is fence, 0..1; below 1 the segment is trimmed at its far end. */
  keep: number;
  depthAt: Point;
}

const T = WORLD_PX_PER_TILE;
const EPSILON = 1e-6;

/**
 * Cuts a fence run into one-tile segments along its axis, the way walls are cut into pieces
 * (walls.ts `cutWall`): the last is trimmed, and a `fence_post` stands at each end.
 */
export function fenceSegments(run: FenceRun): { segments: FenceSegment[]; posts: [Point, Point] } {
  const whole = Math.floor(run.length / T + EPSILON);
  const rest = run.length / T - whole;
  const count = rest > EPSILON ? whole + 1 : whole;
  const along = (d: number): Point =>
    run.axis === "x" ? { x: run.at.x + d, y: run.at.y } : { x: run.at.x, y: run.at.y + d };
  const segments: FenceSegment[] = [];
  for (let k = 0; k < count; k++)
    segments.push({
      sheet: run.axis === "x" ? "fence_x" : "fence_y",
      axis: run.axis,
      at: along((k + 0.5) * T),
      keep: k < whole ? 1 : rest,
      depthAt: along(k * T),
    });
  return { segments, posts: [run.at, endOf(run)] };
}

/** How far round an old tree's foot the wild edge stands nothing, world px: its crown. */
const TREE_CROWN = 60;

/**
 * World rects, a tile deep each, that together hold every world point whose foot lies in the
 * screen rect `r`: a screen rect is a slanted square in the world, so it is covered in slices.
 * Each slice may run a little past the slanted sides, never short of them.
 */
function screenRectCover(r: Rect): Rect[] {
  // a screen x fixes x − y, a screen y fixes x + y
  const u = (sx: number) => {
    const p = screenToWorld(sx, 0);
    return p.x - p.y;
  };
  const v = (sy: number) => {
    const p = screenToWorld(0, sy);
    return p.x + p.y;
  };
  const [u0, u1, v0, v1] = [u(r.x), u(r.x + r.width), v(r.y), v(r.y + r.height)];
  const out: Rect[] = [];
  for (let y0 = Math.floor((v0 - u1) / 2 / T) * T; y0 < (v1 - u0) / 2; y0 += T) {
    const y1 = y0 + T;
    // over the slice, x lies within [max(u0 + y, v0 − y), min(u1 + y, v1 − y)]
    const x0 = Math.max(u0 + y0, v0 - y1);
    const x1 = Math.min(u1 + y1, v1 - y0);
    if (x0 <= x1) out.push({ x: x0, y: y0, width: x1 - x0, height: T });
  }
  return out;
}

/** The screen rect a light's radius, or a frame stood on a foot, covers. */
function frameOn(frame: FrameSize, at: Point): Rect {
  const s = worldToScreen(at.x, at.y);
  return { x: s.x - frame.anchor.x * frame.width, y: s.y - frame.anchor.y * frame.height, width: frame.width, height: frame.height };
}

/**
 * What the hub's wild edge keeps its standing feet out of (FS-J08ZC §C R15): the town's own dressing
 * past its edge. Each gate's apron, where its trodden ground fades; the Spire facade's footprint and
 * drawn frame (its foot lies inside the frame), so no wild tree stands over the gate's own building;
 * the east road's fences; the daylight pool's bright core, within half its radius, where the road
 * leaves for the meadows; and a crown round each old tree past the west edge.
 */
export const HUB_WILD_KEEP_CLEAR: readonly Rect[] = [
  ...HUB_APRONS.map(({ x, y, width, height }) => ({ x, y, width, height })),
  ...screenRectCover(frameOn(HUB_SPIRE_FACADE_FRAME, HUB_SPIRE_FACADE.at)),
  ...HUB_BEYOND_EDGE_FENCES.map((run) => rectOf(fenceFootprint(run))),
  ...screenRectCover(
    frameOn(
      { width: HUB_MEADOWS_DAYLIGHT.radius, height: HUB_MEADOWS_DAYLIGHT.radius, anchor: { x: 0.5, y: 0.5 } },
      HUB_MEADOWS_DAYLIGHT.at,
    ),
  ),
  ...HUB_BEYOND_EDGE.map(({ at }) => ({ x: at.x - TREE_CROWN, y: at.y - TREE_CROWN, width: 2 * TREE_CROWN, height: 2 * TREE_CROWN })),
];
