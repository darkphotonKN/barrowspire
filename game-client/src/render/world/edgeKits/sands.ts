import { THICKET_DEPTH, type EdgeKit, type EdgeRun, type WildSide } from "../wildEdge";

/**
 * The dune ridges (R25 "high dunes ... in overlapping ranks as ridges"): ranks of `desert_dune` laid
 * beyond the thicket on every side, each at its own depth and pitch so the crests never line up in
 * one file. A pitch under the dune's drawn width along the edge overlaps each dune with the next, so
 * a rank reads as one long ridge. On the south and east the dune clears a player past the setback
 * (R13); the planner checks every one.
 */
const RIDGES = [
  { depth: THICKET_DEPTH + 40, pitch: 110 },
  { depth: THICKET_DEPTH + 130, pitch: 140 },
] as const;

const ridges = (side: WildSide): EdgeRun[] => RIDGES.map((rank) => ({ side, sheet: "desert_dune", ...rank }));

/**
 * The Ashmar Sands' edge kit (FS-J08ZC §D R22, R25 "Ashmar Sands" row): high dunes, sandstone mesas
 * and bones past its edge, from the Sands' own `desert` kit and its `wilds_sandstone` mesa.
 *
 * - **High dunes:** `desert_dune` ridges in overlapping ranks along every side (the runs), and dunes
 *   scattered through both bands. Not `low`: on the south and east they give way within the setback
 *   to the bones and scrub, and stand beyond it only where they clear a player (R13).
 * - **Mesas:** `wild_mesa`, in the wild band only, drawn as the Sands' `desert_outcrop` until it is
 *   baked and loaded (R20).
 * - **Low:** scrub most, bleached bones among it, in either band: the front thicket is scrub and bone.
 * - **Flat:** `desert_dune_ripple`, laid in the sand.
 *
 * No tint: the desert kit was baked sun-bleached for the Sands (R26), and every desert piece on its
 * map stands untinted, so a tint here would show a seam at the edge. The wild's dusk alone darkens it.
 * The Sands is roadless (FS-RSRDG §A R3): its north gate's corridor lies open, with no road in it.
 */
export const SANDS_EDGE_KIT: EdgeKit = {
  pieces: [
    { sheet: "desert_dune", weight: 4, bands: ["thicket", "wild"] },
    { sheet: "wild_mesa", standIn: "desert_outcrop", weight: 1, bands: ["wild"] },
    { sheet: "desert_scrub", weight: 3, bands: ["thicket", "wild"], low: true },
    { sheet: "desert_bones", weight: 1, bands: ["thicket", "wild"], low: true },
  ],
  flats: [{ flat: "decal", sheet: "desert_dune_ripple", weight: 1, bands: ["thicket", "wild"] }],
  runs: (["n", "e", "s", "w"] as const).flatMap(ridges),
};
