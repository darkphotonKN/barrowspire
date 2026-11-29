/**
 * Left Alt, the reveal key (FS-0CQS4 §F R31, R37), bound in the run alone: keydown and keyup events
 * read from `RUN_ACTIONS`, never an added key, judged by `KeyboardEvent.code` so Right Alt does
 * nothing. The run stops the browser's own Alt (the menu bar's focus) on each Left Alt it hears. It
 * holds from a press to its release; {@link RevealKey.clear} lets go of it (a blur, the menu, chat, a
 * floor change, a stop), and only a fresh press holds it again, never the held key's repeats.
 *
 * It sends nothing and changes nothing about play (R32, R36): it only says whether the outlines show.
 * Phaser-free, so it is tested without a scene.
 */

import { RUN_ACTIONS } from "./runActions";

/** The keyboard the run binds Left Alt on: Phaser's, or a test's. */
export interface RevealKeyboard {
  on(event: string, fn: (event?: KeyboardEvent) => void): unknown;
}

export class RevealKey {
  private down = false;

  /** Whether the outlines show: Left Alt pressed, and neither let go of nor cleared since. */
  get held(): boolean {
    return this.down;
  }

  /** Binds Left Alt on `keyboard`; a press while `allowed` says no (the menu open, chat typing) shows nothing. */
  bind(keyboard: RevealKeyboard | null | undefined, allowed: () => boolean): void {
    const { key, code } = RUN_ACTIONS.reveal;
    keyboard?.on(`keydown-${key}`, (event?: KeyboardEvent) => {
      if (event?.code !== code) return;
      event.preventDefault();
      if (event.repeat || !allowed()) return;
      this.down = true;
    });
    keyboard?.on(`keyup-${key}`, (event?: KeyboardEvent) => {
      if (event?.code !== code) return;
      event.preventDefault();
      this.down = false;
    });
  }

  /** Lets go of the key: the outlines go, and a fresh press is needed to show them again. */
  clear(): void {
    this.down = false;
  }
}
