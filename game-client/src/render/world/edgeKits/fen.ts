import { FEN_LOOK } from "../fieldLook";
import type { EdgeKit } from "../wildEdge";

/** The Fen's wet-dark re-tint of the forest's dead trees, as its own stands lay it (mixed from `BARROW_HEX`). */
const WET = FEN_LOOK.stands.tint;

/**
 * The Forlorn Fen's edge kit (FS-J08ZC §D R22, R25 "Forlorn Fen" row): dead trees, reeds and black
 * pools past its edge, all from sheets the Fen already loads (the resident `forest`, its own `fen`).
 *
 * - **Dead trees:** the drowned tree and the dead tree in groves of one kind (`cluster`), as the
 *   Fen's own stands mix them, with a snag scattered among; the dead and the snag re-tinted wet-dark
 *   as its stands tint them, the drowned tree baked wet. On the south and east they give way to the
 *   low pieces within the setback, and beyond it stand only where their frames clear a player (R13).
 * - **Low:** reeds most, then stumps and toadstools, in either band: the front thicket is a reed bed.
 * - **Black pools:** patches of the Fen's own bog water (`FEN_LOOK.fen.water`), laid flat in the
 *   ground (R9), untinted as its pools on the map; the wild's dusk alone sinks them black. A tile's
 *   radius, not the planner's 1.5: each pool a few tiles, so the flat cap (R16) carries them out to
 *   most of the camera's reach rather than spending it all within the first 600 px.
 *
 * No runs: the row names none, and on the north and west the groves are the wall already.
 */
export const FEN_EDGE_KIT: EdgeKit = {
  pieces: [
    { sheet: "tree_drowned", weight: 3, bands: ["thicket", "wild"], cluster: true },
    { sheet: "tree_dead", weight: 2, bands: ["thicket", "wild"], cluster: true, tint: WET.tree_dead },
    { sheet: "tree_dead_snag", weight: 1, bands: ["thicket", "wild"], tint: WET.tree_dead_snag },
    { sheet: "reeds", weight: 3, bands: ["thicket", "wild"], low: true },
    { sheet: "stump", weight: 1, bands: ["thicket", "wild"], low: true },
    { sheet: "toadstools", weight: 1, bands: ["thicket"], low: true },
  ],
  flats: [{ flat: "patch", sheet: FEN_LOOK.fen.water.sheet, weight: 1, bands: ["thicket", "wild"], radius: 1 }],
};
