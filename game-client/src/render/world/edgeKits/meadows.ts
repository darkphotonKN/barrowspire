import { THICKET_DEPTH, type EdgeKit, type EdgeRun, type WildSide } from "../wildEdge";

/**
 * A hedgerow along the thicket's outer side (R25 "hedgerows"), as `MEADOWS_LOOK.dressing.hedge`
 * grows: bush every step, a fern among them every few, each a run on its own depth so the row is
 * two-deep and never one straight file. Laid on the north and west only, behind the copses there:
 * on the south and east the thicket lies inside the setback, all low bush, fern and rock, and is
 * the hedge already, so a run there would only spend the cap the far wild needs (R16).
 */
const HEDGE = {
  bush: { pitch: 36, depth: THICKET_DEPTH + 16 },
  fern: { pitch: 120, depth: THICKET_DEPTH + 30 },
} as const;

const hedgerow = (side: WildSide): EdgeRun[] =>
  (["bush", "fern"] as const).map((sheet) => ({ side, sheet, ...HEDGE[sheet], low: true }));

/**
 * Gentle Meadows's edge kit (FS-J08ZC §D R22, R25 "Gentle Meadows" row): copses, hedgerows,
 * boulders and tall grass past its edge, all from the resident `nature` and `forest` sheets.
 *
 * - **Copses:** oaks mostly, a pine now and then (as its own dressing's trees), each wood of one
 *   kind (`cluster`), standing over low bush. On the south and east the trees give way to the
 *   bush, fern and rock within the setback, so the front thicket reads as hedge (R13).
 * - **Hedgerows:** bush and fern in the thicket, and a run of each beyond it on the north and west.
 * - **Boulders:** `rock`, low, in either band.
 * - **Tall grass:** `decal_grass_tuft`, laid flat in the ground.
 *
 * No tint: the Meadows is daylit and its own trees stand untinted; the wild's dusk alone darkens it.
 */
export const MEADOWS_EDGE_KIT: EdgeKit = {
  pieces: [
    { sheet: "tree_oak", weight: 3, bands: ["thicket", "wild"], cluster: true },
    { sheet: "tree_pine", weight: 1, bands: ["thicket", "wild"], cluster: true },
    { sheet: "bush", weight: 3, bands: ["thicket", "wild"], low: true },
    { sheet: "fern", weight: 1, bands: ["thicket"], low: true },
    { sheet: "rock", weight: 1, bands: ["thicket", "wild"], low: true },
  ],
  flats: [{ flat: "decal", sheet: "decal_grass_tuft", weight: 1, bands: ["thicket", "wild"] }],
  runs: (["n", "w"] as const).flatMap(hedgerow),
};
