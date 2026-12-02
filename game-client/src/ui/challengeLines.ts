/**
 * What the world says of a floor's challenge rooms (FS-9TR4A §F R41, as changed by FS-310T5 §A R1, R6):
 * the events read off the state against the last broadcast, as lore lines in their tones. The words are
 * the client's. Pure, so the copy is tested without a canvas; the run scene says what these return. A first broadcast, and the
 * first of each new floor, is the baseline and says nothing (FS-XWHZP's rule), as `SealWatch` does.
 */

import type { LoreLine } from "./loreLine";

/** A broadcast as the watch reads it. */
interface Seen {
  floor?: number;
  reliquary_key_carried?: boolean;
}

/** The challenge rooms' events: the reliquary key taken (`reliquary_key_carried` turning true, §E R34). */
export class ChallengeWatch {
  private last?: { floor?: number; keyCarried: boolean };

  /** This broadcast's lines, in order. */
  see(state: Seen): LoreLine[] {
    const before = this.last;
    const keyCarried = state.reliquary_key_carried === true;
    this.last = { floor: state.floor, keyCarried };
    if (!before || before.floor !== state.floor) return [];
    if (!before.keyCarried && keyCarried) return [{ text: "A small iron key. Some lock on this floor wants it.", tone: "hope" }];
    return [];
  }

  /** Forget the last broadcast: the next one is a first. */
  reset(): void {
    this.last = undefined;
  }
}
