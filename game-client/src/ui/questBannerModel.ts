/**
 * The quest complete banner (FS-VHYYH R57; owner, 2026-12-11, at the browser check): as a held quest
 * becomes ready to turn in, besides its notice line, a banner at the top centre of the screen says
 * "QUEST COMPLETE" with the quest's name under it, a chime with it, stands about 2.5 s and fades. One
 * at a time: quests made ready in quick succession wait their turn.
 *
 * Here are its place, type, timing, depth and sound, its plate's measure, and its queue, Phaser-free;
 * the drawing is `QuestBanner.ts`, the UI scene's wiring `uiSceneQuestBanner.ts`. Presentation only: it
 * reads and writes no game state, takes no input, and nothing waits on it.
 */

import type { CardView } from "./arrivalCard";

/** The banner's place, type, timing, depth and sound; a retune is an edit here. */
export const QUEST_BANNER = {
  title: "QUEST COMPLETE",
  /**
   * The plate's top edge, logical px: under the town's and the field's notice line (72) and the run's
   * notification (100), so the ready line said with it stays readable over it, and clear of the target
   * frame and the boss frame at the very top.
   */
  top: 134,
  /** The plate's height, top rule to bottom rule; its words' middles and the short rule between them, down from its top. */
  height: 96,
  titleY: 32,
  dividerY: 52,
  nameY: 70,
  /** The title: body serif caps, letter-spaced (the blackletter bound keeps Pirata One off the HUD). */
  titlePx: 26,
  titleSpacing: 6,
  namePx: 20,
  /** The plate's solid core runs this far past the wider of its words each side, at the least `minCore` wide. */
  padX: 64,
  minCore: 320,
  /** The plate's ends fade to nothing over this many px each side. */
  fadeX: 96,
  /** Kept clear of the view's sides. */
  margin: 16,
  /**
   * Over the HUD (1000), the arrival card (960, 961), the gear overlay (1100), the party panel, the tree,
   * the book, the quest log (1400) and the notice board window (1450), so a turn-in made at the board shows
   * its banner over it (owner, 2026-12-12); under the settlement record (1600), the letter (1800), the menu
   * (2000) and every tip (2200). It takes no pointer, so standing over a window costs it nothing.
   */
  depth: 1460,
  /** Its entrance: a fade in as it settles down from `enterDrop` px above and from `enterScale`. */
  enterMs: 220,
  enterDrop: 12,
  enterScale: 0.94,
  /** How long it stands in full, then its fade out. */
  holdMs: 2500,
  leaveMs: 600,
  /** From one banner gone to the next one's entrance. */
  gapMs: 250,
  /**
   * Its chime as it enters: the owner's heaviest notice bell, loaded since FS-WDM0X and reserved for the
   * rare and weighty (the party invite); no new file.
   */
  sound: "quest_complete",
} as const;

/** The plate's measure: its centre across the view, its top, its full width and its solid core's. */
export interface BannerPlate {
  x: number;
  top: number;
  width: number;
  core: number;
}

/**
 * The plate for words `wordsWidth` px wide in `view`: centred across the top, its core the words and
 * their padding (at the least `minCore`), its ends fading beyond; the whole kept inside the view's
 * margin, the core shrinking first.
 */
export function questBannerPlate(view: CardView, wordsWidth: number): BannerPlate {
  const B = QUEST_BANNER;
  const room = Math.max(0, view.width - 2 * B.margin);
  const core = Math.min(Math.max(B.minCore, Math.ceil(wordsWidth) + 2 * B.padX), Math.max(0, room - 2 * B.fadeX));
  return { x: view.centerX, top: B.top, width: core + 2 * B.fadeX, core };
}

/** A banner standing: taken down early, or laid out again in a new view. */
export interface ShownBanner {
  takeDown(): void;
  relayout(): void;
}

/** A timer the queue can call off. Phaser's `TimerEvent` is one. */
export type BannerTimer = { remove(dispatchCallback?: boolean): unknown };

/**
 * The banners, one at a time (the owner's "queue them, one after another"): a quest's banner shows at
 * once when none stands, else waits its turn; the next enters `gapMs` after the one before has gone. A
 * quest already showing or waiting is not said twice. `show` draws one and tells `gone` once it has left
 * on its own; `later` is the clock.
 */
export class QuestBannerQueue {
  private waiting: string[] = [];
  private showing?: { name: string; banner: ShownBanner };
  private gap?: BannerTimer;

  constructor(
    private readonly show: (name: string, gone: () => void) => ShownBanner,
    private readonly later: (ms: number, run: () => void) => BannerTimer,
    private readonly gapMs: number = QUEST_BANNER.gapMs,
  ) {}

  /** The quest whose banner stands now, if any. */
  get current(): string | undefined {
    return this.showing?.name;
  }

  /** The quests waiting, the next first. */
  get queued(): readonly string[] {
    return this.waiting;
  }

  /** A quest made ready: its banner now, or after those ahead of it. */
  say(name: string): void {
    if (this.showing?.name === name || this.waiting.includes(name)) return;
    if (!this.showing && !this.gap) return this.start(name);
    this.waiting = [...this.waiting, name];
  }

  /** The view changed: the banner standing stands at its place in the new view. */
  relayout(): void {
    this.showing?.banner.relayout();
  }

  /** The banner taken down and the queue emptied: its world left, the UI scene ended. */
  clear(): void {
    this.showing?.banner.takeDown();
    this.gap?.remove(false);
    this.showing = undefined;
    this.gap = undefined;
    this.waiting = [];
  }

  private start(name: string): void {
    const shown: { name: string; banner?: ShownBanner } = { name };
    const banner = this.show(name, () => {
      // a banner taken down by a clear, or replaced since, says nothing late
      if (this.showing !== shown) return;
      this.showing = undefined;
      this.next();
    });
    shown.banner = banner;
    this.showing = shown as { name: string; banner: ShownBanner };
  }

  private next(): void {
    if (this.waiting.length === 0) return;
    this.gap = this.later(this.gapMs, () => {
      this.gap = undefined;
      const [name, ...rest] = this.waiting;
      this.waiting = rest;
      if (name) this.start(name);
    });
  }
}
