import { RUN_AXIS, THICKET_DEPTH, type EdgeKit, type EdgeRun, type WildSide } from "../wildEdge";

/**
 * Where the ring stands on each side, world px past the edge. The cliff's face is baked toward +y
 * (`x`) or +x (`y`): toward the town on the north and west, toward the camera on the south and east,
 * so its palms stand on the face's side, at its foot as drawn. The bake has no face toward -y or
 * -x, and none is wanted: a face turned up the screen is turned from the camera, so the south and
 * east walls show the camera their face and the town their unseen back.
 *
 * - **North and west:** the cliffs close the thicket's far edge, where the wild band starts, so the
 *   whole high desert lies behind them; the palms stand inside the thicket at their foot. Both are
 *   behind the map on screen and sorted behind it by their foot (R13): any height.
 * - **South and east:** the cliffs stand clear of the setback where their frame (and their stand-in's)
 *   clears a player at the edge (R13; the planner checks every one), the palms past them in front of
 *   their face, where the palm's taller frame clears a player too.
 */
const RING: Record<WildSide, { cliff: number; palm: number }> = {
  n: { cliff: THICKET_DEPTH, palm: THICKET_DEPTH - 40 },
  w: { cliff: THICKET_DEPTH, palm: THICKET_DEPTH - 40 },
  s: { cliff: 300, palm: 360 },
  e: { cliff: 300, palm: 360 },
};

/** `WILD_CLIFF.span` (the bake's): two tile edges anchor to anchor, so each length joins the next. */
const CLIFF_PITCH = 80;
/** The palms' pitch: off the cliffs' own, so the palms never line up with their joins. */
const PALM_PITCH = 170;

const ring = (side: WildSide): EdgeRun[] => [
  // the length baked along the side's own axis (the stand-in is drawn as its own variants), carried
  // round each corner to meet the next wall
  {
    side,
    sheet: "wild_cliff",
    standIn: "desert_outcrop",
    animation: RUN_AXIS[side],
    pitch: CLIFF_PITCH,
    depth: RING[side].cliff,
    corners: true,
  },
  { side, sheet: "desert_palm", pitch: PALM_PITCH, depth: RING[side].palm },
];

/**
 * Ain Veshan's edge kit (FS-R1SG7 §I R39, FS-J08ZC §D R22, R25 "Ain Veshan" row): sandstone cliffs
 * ringing the hollow, palms at their foot, from the town's `desert` kit and the `wilds_sandstone`
 * cliff and mesa.
 *
 * - **The ring:** a `wild_cliff` run on every side, one length every span so the run reads as one
 *   face, drawn as a `desert_outcrop` until it is baked and loaded (R20), and a `desert_palm` run at
 *   its foot ({@link RING}). Each wall is the length baked along its own side (`x` north and south,
 *   `y` west and east) and carries on round its corners to meet the next; the palms stop at their
 *   side's ends, since carried round they would cross the next wall. A plan held to its cap never
 *   thins a run (R16), and the north gate's corridor (R14) is the ring's one opening: the way back
 *   to the Sands.
 * - **The hollow's thicket:** palms and scrub, so the palms crowd the cliffs' foot on the north and
 *   west; on the south and east they give way within the setback to the scrub (R13).
 * - **Beyond the cliffs:** the high desert, `wild_mesa` (stood as `desert_outcrop` until baked),
 *   outcrops and dunes, with scrub among them. On the north and west all of it lies past the cliffs;
 *   on the south and east, where the setback holds the cliffs out (R13), it starts inside them.
 *
 * No tint: the town's desert pieces stand untinted, so a tint here would show a seam at the edge.
 * No flats: the row names none, and the ground runs on in the town's own sand.
 */
export const AIN_VESHAN_EDGE_KIT: EdgeKit = {
  pieces: [
    { sheet: "desert_palm", weight: 2, bands: ["thicket"] },
    { sheet: "desert_outcrop", weight: 1, bands: ["thicket", "wild"] },
    { sheet: "desert_scrub", weight: 3, bands: ["thicket", "wild"], low: true },
    { sheet: "wild_mesa", standIn: "desert_outcrop", weight: 2, bands: ["wild"] },
    { sheet: "desert_dune", weight: 2, bands: ["wild"] },
  ],
  runs: (["n", "e", "s", "w"] as const).flatMap(ring),
};
