/**
 * Ain Veshan's golden (FS-R1SG7 §C R15, §G R26): the crops, reeds and scrub `ain_veshan_map.go`
 * strews, and the ground patches it lays (the plaza's paving, the irrigated plots), non-blocking
 * and never on the wire. Read from `ainVeshan.golden.json`, written by its Go golden test and
 * imported here as data, never hand-edited, as the Sands' is (`sandsDressing.ts`). The patches are
 * laid by `planGroundPatches` (`groundPatch.ts`).
 */

import golden from "./ainVeshan.golden.json";
import type { GroundPatch } from "./groundPatch";
import type { GoldenDressing } from "./sandsDressing";

/** The town's dressing entries, in the golden's order. */
export const AIN_VESHAN_DRESSING: readonly GoldenDressing[] = golden.dressing.map(({ x, y, look }) => ({ at: { x, y }, look }));

/** The town's ground patches, in the golden's order: `paving` and `tilled`. */
export const AIN_VESHAN_PATCHES: readonly GroundPatch[] = golden.ground.map(({ x, y, w, h, look }) => ({ x, y, width: w, height: h, look }));
