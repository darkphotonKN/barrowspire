/**
 * The pouch counter's view (FS-T60CR §F R26): the run gold and gems the player carries unbanked, as the
 * lines the counter beside the ability bar's potion square draws, read only from
 * `current_player.run_currency`. Pure and Phaser-free; it rides the ability bar's view to the UI scene.
 */

import type { CurrencyKind } from "@/render/art/currencyIcons";
import type { ClientGameState } from "@/types/gameState";
import { resolved } from "./party";

/** One line of the counter: a currency's icon and its count. */
export interface PouchLine {
  kind: CurrencyKind;
  count: number;
}

/**
 * The counter's lines for `state`, gold first: the gold always, 0 included, and a diamond or fulgurite only
 * while its count is above 0. None outside a run (the hub, a field) and once the player is out of the delve,
 * dead or escaped, whose pouch is lost or banked. A state without `run_currency` (an older server) reads as
 * a pouch of 0.
 */
export function pouchCounter(
  state: Pick<ClientGameState, "world_type" | "current_player">,
  world: "run" | "field",
): PouchLine[] | null {
  const me = state.current_player;
  if (
    world !== "run" ||
    state.world_type === "hub" ||
    state.world_type === "field" ||
    !me ||
    resolved(me)
  )
    return null;
  const { gold = 0, diamonds = 0, fulgurite = 0 } = me.run_currency ?? {};
  const gems: PouchLine[] = [
    { kind: "diamond", count: diamonds },
    { kind: "fulgurite", count: fulgurite },
  ];
  return [{ kind: "gold", count: gold }, ...gems.filter((g) => g.count > 0)];
}
