import { atValue, mix } from "@/utils/canvasPalette";
import { BARROW_HEX } from "@/utils/theme";
import { THICKET_DEPTH, type EdgeKit, type EdgeRun } from "../wildEdge";

/**
 * The Barrens' frost-touched grey (R26, ADR-0116): silver cooled toward frost, laid over its stone
 * so the crags, and the rock that stands in for them, read as the cold north's.
 */
const COLD_STONE = atValue(mix(BARROW_HEX.silver, BARROW_HEX.frost, 0.25), 0.9);
/** The dead pines' cold: the forest's gloom pine and snag drained toward a frosted slate. */
const DEAD_PINE = atValue(mix(BARROW_HEX.slateLight, BARROW_HEX.frost, 0.2), 0.85);

/**
 * The mountain wall along the north edge (R25 "a run along the north edge"), two runs deep, behind
 * the thicket and broken only by a gate's corridor (the Barrens has none on its north):
 *
 * - **A close rank of crags** in front, every crag overlapping the next, so while the wall is not
 *   baked it stands as a close rank of the Barrens' grey stone (`rock`), and once it is, the crags
 *   are the foothills at the mountains' foot.
 * - **The mountains** behind, each `wild_mountain` overlapping its neighbours into one wall, stood
 *   as `rock` until baked. A planner piece falls back one sheet only (R20), so the mountain's
 *   stand-in is the rock the crags stand in as, not the crag itself.
 *
 * Both stand close behind the thicket, the mountains a crag's depth behind the crags so the crags
 * stand at their foot. A plan held to its cap never thins a run (R16), so the wall stands whole
 * however far out the wild runs.
 *
 * North pieces stand behind the map on screen and sort behind it by their foot (R13): any height.
 */
const WALL: EdgeRun[] = [
  { side: "n", sheet: "wild_crag", standIn: "rock", pitch: 64, depth: THICKET_DEPTH + 30, tint: COLD_STONE },
  { side: "n", sheet: "wild_mountain", standIn: "rock", pitch: 280, depth: THICKET_DEPTH + 120, tint: COLD_STONE },
];

/**
 * The Greywold Barrens' edge kit (FS-J08ZC §D R22, R25 "Greywold Barrens" row): grey crags, dead
 * pines and a mountain wall on the north edge past its edge, from the resident `forest` and
 * `nature`, its own `barrens_kit` and the `wilds_north` crag and mountain.
 *
 * - **Crags:** `wild_crag` in fields of their own (`cluster`), stood as the Barrens' grey `rock`
 *   until baked and loaded (R20).
 * - **Dead pines:** the gloom pine in groves of one kind, a dead snag scattered among them.
 * - **Low:** ash grass most, then rock, in either band: the front thicket is ash and stone. On the
 *   south and east the crags and pines give way to them within the setback, and beyond it stand only
 *   where their frames clear a player (R13).
 * - **The mountain wall:** two runs along the north edge ({@link WALL}).
 *
 * It leans cold (R26, ADR-0116): the crags, the pines and the wall under a frost-touched tint mixed
 * from `BARROW_HEX`. The low rock and ash grass stand untinted, as they do on the Barrens' own map,
 * so the edge shows no seam at their foot. No flats: the row names none.
 */
export const BARRENS_EDGE_KIT: EdgeKit = {
  pieces: [
    { sheet: "tree_pine_gloom", weight: 3, bands: ["thicket", "wild"], cluster: true, tint: DEAD_PINE },
    { sheet: "wild_crag", standIn: "rock", weight: 2, bands: ["thicket", "wild"], cluster: true, tint: COLD_STONE },
    { sheet: "tree_dead_snag", weight: 1, bands: ["thicket", "wild"], tint: DEAD_PINE },
    { sheet: "grass_tuft_ash", weight: 3, bands: ["thicket", "wild"], low: true },
    { sheet: "rock", weight: 2, bands: ["thicket", "wild"], low: true },
  ],
  runs: WALL,
};
