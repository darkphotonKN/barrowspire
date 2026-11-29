/**
 * A challenge vault's winch window on the HUD (FS-9TR4A §F R42): while a portcullis carries
 * `closes_in`, the shared countdown (FS-B3NDZ) the Braziers window shows (`sealWindow.ts`), under
 * the portcullis's own line, every member seeing it. The server sizes the window at the pull and
 * sends only what is left, so the length is the first value seen, and a new one when a pull
 * restarts it; the client never works the window out for itself.
 *
 * Pure: `SealWindowHud` draws the view it hands, as it draws the Braziers'.
 */

import type { BarrierState } from "@/types/gameState";
import { WindowClock, type SealWindowView } from "./sealWindow";

/** The panel's line. */
export const WINCH_WINDOW_LINE = "The portcullis holds.";

/** Each broadcast's barriers read into the countdown: the first that carries `closes_in`, or none. */
export class WinchWindowClock {
  private readonly clock = new WindowClock(WINCH_WINDOW_LINE);

  see(barriers: readonly BarrierState[] | undefined): {
    view: SealWindowView | null;
    changed: boolean;
  } {
    return this.clock.see(
      barriers?.find((b) => b.closes_in !== undefined)?.closes_in,
    );
  }

  /** Forget the window: a new floor's starts afresh. */
  reset(): void {
    this.clock.reset();
  }

  /** Forget the window and what was shown: the HUD went with the scene. */
  forget(): void {
    this.clock.forget();
  }
}
