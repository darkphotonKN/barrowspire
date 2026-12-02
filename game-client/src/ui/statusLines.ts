/**
 * What the world says of the player's own statuses (FS-5FZ4J §J R53, as changed by FS-310T5 §A R1,
 * R6): lore lines in their tones, the words the client's, read off `current_player` against the
 * previous broadcast (§I R48). A first broadcast is the baseline and says nothing (a connect, a
 * reconnect), as `SealWatch` does. Pure, so the copy is tested without a canvas; the run scene says
 * what this returns.
 */

import type { PublicPlayerState } from "@/types/gameState";
import type { LoreLine } from "./loreLine";

/** The player's statuses as the watch reads them. */
type Statuses = Pick<PublicPlayerState, "poisoned_for" | "blessed">;

export class StatusWatch {
  /** The last broadcast's player, or `undefined` before the first: the baseline. */
  private last?: { poisoned: boolean; blessed: boolean } | null;

  /** This broadcast's lines, in order. A missing player says nothing, and the next broadcast after it is a first. */
  see(me: Statuses | null | undefined): LoreLine[] {
    const before = this.last;
    this.last = me ? { poisoned: me.poisoned_for !== undefined, blessed: me.blessed === true } : null;
    if (before === undefined || !before || !me) return [];
    const lines: LoreLine[] = [];
    // a trap's harm, in dread (FS-310T5 §A R4)
    if (!before.poisoned && me.poisoned_for !== undefined) lines.push({ text: "Poison in the blood. It burns as it climbs.", tone: "dread" });
    // the hallowed altar's Blessing gained (FS-5FZ4J §G R43)
    if (!before.blessed && me.blessed === true) lines.push({ text: "The altar's grace settles on you.", tone: "hope" });
    return lines;
  }

  /** Forget the last broadcast: the next one is a first. */
  reset(): void {
    this.last = undefined;
  }
}
