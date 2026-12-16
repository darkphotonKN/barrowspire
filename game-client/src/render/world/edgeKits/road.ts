import { WAYFARERS_LOOK } from "../fieldLook";
import type { EdgeKit, EdgePiece } from "../wildEdge";
import { MEADOWS_EDGE_KIT } from "./meadows";

/**
 * A low hill (§E R27, `wild_hill`, group `wilds_hills`): wild band only, where the open country
 * starts past the hedge, in rolls of its own kind (`cluster`). Grassed in the ground's own turf, so
 * the Road's ground tint (mixed from `BARROW_HEX`) is laid on it to read as the grass at its foot.
 * Until it is baked it stands in as a cluster of bush and rock: one entry for each stand-in.
 */
const hill = (standIn: "bush" | "rock", weight: number): EdgePiece => ({
  sheet: "wild_hill",
  standIn,
  weight,
  bands: ["wild"],
  cluster: true,
  tint: WAYFARERS_LOOK.ground.tint,
});

/**
 * The Wayfarers' Road's edge kit (FS-J08ZC §D R22, R25 "Wayfarers' Road" row): copses, hedgerows
 * and low hills past its edge, the open country the road crosses.
 *
 * - **Copses:** as the Meadows', oaks mostly and a pine now and then, each wood of one kind, over
 *   low bush. On the south and east the trees give way to bush, fern and rock within the setback (R13).
 * - **Hedgerows:** bush and fern in the thicket, and the Meadows' own runs of each beyond it on the
 *   north and west; on the south and east the low thicket is the hedge already.
 * - **Low hills:** `wild_hill` in the wild band, clustered, stood as bush and rock until baked.
 * - **Low:** bush, rock and, out in the wild, a cairn now and then by the old ways.
 * - **Tall grass:** `decal_grass_tuft`, laid flat in the ground.
 *
 * The copses stand untinted, as the Road's own trees do; the wild's dusk alone darkens them.
 */
export const ROAD_EDGE_KIT: EdgeKit = {
  pieces: [
    { sheet: "tree_oak", weight: 3, bands: ["thicket", "wild"], cluster: true },
    { sheet: "tree_pine", weight: 1, bands: ["thicket", "wild"], cluster: true },
    hill("bush", 2),
    hill("rock", 1),
    { sheet: "bush", weight: 3, bands: ["thicket", "wild"], low: true },
    { sheet: "fern", weight: 1, bands: ["thicket"], low: true },
    { sheet: "rock", weight: 1, bands: ["thicket", "wild"], low: true },
    { sheet: "cairn", weight: 1, bands: ["wild"], low: true },
  ],
  flats: [{ flat: "decal", sheet: "decal_grass_tuft", weight: 1, bands: ["thicket", "wild"] }],
  runs: MEADOWS_EDGE_KIT.runs,
};
