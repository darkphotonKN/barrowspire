/**
 * The edge kits' registry (FS-J08ZC §D R23): each outdoor world's kit, by world (`"hub"` or a
 * `FieldId`), each in its own file so the zones are built apart. A new outdoor world joins with its
 * own `<world>.ts` and one entry here, as Ain Veshan did (FS-R1SG7 §I R39).
 */

import type { FieldId } from "@/assets/types/client";
// by path, not the barrel: the barrel pulls in the Phaser drawing helpers
import { isOutdoorWorld } from "../fieldLook";
import type { EdgeKit } from "../wildEdge";
import { AIN_VESHAN_EDGE_KIT } from "./ain_veshan";
import { BARRENS_EDGE_KIT } from "./barrens";
import { FEN_EDGE_KIT } from "./fen";
import { HUB_EDGE_KIT } from "./hub";
import { MEADOWS_EDGE_KIT } from "./meadows";
import { ROAD_EDGE_KIT } from "./road";
import { SANDS_EDGE_KIT } from "./sands";

/** Every outdoor world's edge kit. */
export const EDGE_KITS: Readonly<Partial<Record<"hub" | FieldId, EdgeKit>>> = {
  hub: HUB_EDGE_KIT,
  gentle_meadows: MEADOWS_EDGE_KIT,
  forlorn_fen: FEN_EDGE_KIT,
  wayfarers_road: ROAD_EDGE_KIT,
  ashmar_sands: SANDS_EDGE_KIT,
  greywold_barrens: BARRENS_EDGE_KIT,
  ain_veshan: AIN_VESHAN_EDGE_KIT,
};

/**
 * The kit a world's wild edge is planned from, or none: an interior world or a dev room plans
 * nothing (§A R1), and a world with no entry gets the ground running on alone (R23).
 */
export function edgeKitOf(world: string): EdgeKit | undefined {
  if (!isOutdoorWorld(world) || !Object.prototype.hasOwnProperty.call(EDGE_KITS, world)) return undefined;
  return EDGE_KITS[world as keyof typeof EDGE_KITS];
}
