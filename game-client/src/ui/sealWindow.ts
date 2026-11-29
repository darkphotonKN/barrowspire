/**
 * The Braziers seal's window on the HUD (FS-5FZ4J §J R53): while `seal.window_ends_in` is set, the
 * shared countdown (FS-B3NDZ): a panel with its line, the whole seconds under it and the bar along
 * its foot, draining from the window's first sight to its end. The server sizes the window at the
 * first lighting and sends only what is left, so the length is the first value seen. When it ends
 * unbroken, the gutter line is `SealWatch`'s.
 *
 * Pure: the clock and the frame are tested without a canvas; `SealWindowHud` draws them on the UI
 * scene, where every screen-fixed piece stands (ADR-0086).
 */

import type { SealState } from "@/types/gameState";
import { countdownFraction } from "@/utils/countdown";
import { COUNTDOWN_BAR_H, countdownBarRect } from "./countdownBar";
import type { Rect } from "./partyPanelLayout";

/**
 * A window's countdown as the HUD shows it: the whole seconds left, how full the bar is, and the
 * panel's line: absent, the Braziers' (`SEAL_WINDOW_LINE`); a winch window names its own
 * (`winchWindow.ts`, FS-9TR4A §F R42).
 */
export interface SealWindowView {
  seconds: number;
  fraction: number;
  line?: string;
}

/** The panel's line. */
export const SEAL_WINDOW_LINE = "The braziers burn.";

/**
 * The seconds left of a window, each broadcast, read into the countdown, or none while no window
 * runs, and whether that differs from the last view seen: the HUD is told only on a change. The
 * length is the first value seen, or a new one when the seconds rise: a window restarted. `line`
 * is the panel's, carried on every view; none, the Braziers'.
 */
export class WindowClock {
  private length?: number;
  private left?: number;
  private shown: SealWindowView | null = null;

  constructor(private readonly line?: string) {}

  see(left: number | undefined): { view: SealWindowView | null; changed: boolean } {
    let view: SealWindowView | null = null;
    if (left === undefined) this.length = undefined;
    else {
      if (this.length === undefined || (this.left !== undefined && left > this.left)) this.length = left;
      view = { seconds: Math.max(0, Math.ceil(left)), fraction: countdownFraction(left, this.length) };
      if (this.line !== undefined) view.line = this.line;
    }
    this.left = left;
    const changed = view?.seconds !== this.shown?.seconds || view?.fraction !== this.shown?.fraction;
    this.shown = view;
    return { view, changed };
  }

  /** Forget the window: the next one seen starts afresh; one still shown is taken down by the next `see`. */
  reset(): void {
    this.length = undefined;
    this.left = undefined;
  }

  /** Forget the window and what was shown: the HUD went with the scene. */
  forget(): void {
    this.reset();
    this.shown = null;
  }
}

/** The Braziers window's clock: each broadcast's seal, its `window_ends_in` the seconds left. */
export class SealWindowClock {
  private readonly clock = new WindowClock();

  see(seal: SealState | undefined): { view: SealWindowView | null; changed: boolean } {
    return this.clock.see(seal?.window_ends_in);
  }

  reset(): void {
    this.clock.reset();
  }

  forget(): void {
    this.clock.forget();
  }
}

const WIDTH = 260;
/** Under the run's notices (at 100), clear of their two lines. */
const TOP_Y = 146;
const PAD_TOP = 8;
const LINE_H = 20;
const GAP = 2;
const SECONDS_H = 24;
const PAD_BOTTOM = 6;
const HEIGHT = PAD_TOP + LINE_H + GAP + SECONDS_H + PAD_BOTTOM + COUNTDOWN_BAR_H;

/** The panel's place on a view `viewWidth` wide: the line, the seconds under it, the bar along its foot. */
export function sealWindowFrame(viewWidth: number): { panel: Rect; line: Rect; seconds: Rect; bar: Rect } {
  const x = Math.round((viewWidth - WIDTH) / 2);
  const panel = { x, y: TOP_Y, width: WIDTH, height: HEIGHT };
  const line = { x, y: TOP_Y + PAD_TOP, width: WIDTH, height: LINE_H };
  return {
    panel,
    line,
    seconds: { x, y: line.y + LINE_H + GAP, width: WIDTH, height: SECONDS_H },
    bar: countdownBarRect(panel),
  };
}
