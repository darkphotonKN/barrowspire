/**
 * The tutorial card on the UI scene (FS-PG5A4 §A–§C): the reusable popup that tells the player one thing,
 * raised over the town, a field or a run. A card is due when something asks for it (`due`, the bridge's
 * `tutorialDue`) and the gate admits it (`admit`, the account's seen set, §D); its trigger is the caller's.
 *
 * - **Queued, never stacked** (R18): first come, first shown, each card held once; the next opens a beat
 *   after the standing one's fade out.
 * - **It waits for the screen** (R19): never while the ESC menu's slot is filled, the destroy confirm is
 *   open, the player types in the chat, the world holds cards back (`WorldBlockers.tutorial`, its arrival
 *   card) or no world is up; it opens on the first frame none of those holds.
 * - **It owns the screen** (R10, R12): the UI's state reports it (`tutorial`), which `screenOwned` reads,
 *   so every world's keys, presses and holds wait and a hold in progress is let go (`confirmOpened`).
 *   Nothing is paused (R11).
 * - **Only its button goes** (R6, R7, R14): a click on it or Enter presses it once the card is fully in;
 *   Esc, a click on the dim and a world switch do nothing (R20). The press hands the screen back at once,
 *   plays `dialog_confirm`, and tells `onPressed` the card's id (the seen mark hangs there, §D R22).
 *
 * Phaser-free: the UI scene hands it the drawing (`TutorialCard.ts`) and its clock, so it is tested alone.
 */

import type { UiBridge } from "./uiBridge";
import { TUTORIAL_CARDS, type TutorialCard, type TutorialCardId } from "./tutorialCards";

/** How long the dim and the card take to fade in, and to fade out, ms (R7). */
export const TUTORIAL_FADE_IN_MS = 200;
export const TUTORIAL_FADE_OUT_MS = 150;
/** The beat between one card's fade out and the next card's opening, ms (R18). */
export const TUTORIAL_BEAT_MS = 300;

/** What the drawing is handed: the card, its button's press and its hover. */
export interface TutorialCardSpec {
  readonly card: TutorialCard;
  /** The button clicked: a press, which the slot takes only once the card is fully in. */
  press(): void;
  /** The pointer came onto the button: `menu_hover`, as every HUD button's. */
  hovered(): void;
}

/** The drawn card, as the drawing returns it. */
export interface TutorialCardView {
  /** Back to the view's centre: the logical view changed. */
  relayout(): void;
  /** Fades the card and its dim out and takes them down; they take no input from now on. */
  close(): void;
  /** Takes the card and its dim down at once. */
  destroy(): void;
}

/** What of the bridge the slot reads, reports and plays through. */
export type TutorialBridge = Pick<UiBridge, "play" | "reportUi" | "ui" | "world">;

/** The slot's clock, its gate and its press hook. */
export interface TutorialWiring {
  /** The UI scene's clock, ms. */
  now(): number;
  /**
   * Whether the account still owes the card (R16, R17): read answered, unseen, not shown this load. A card
   * it admits counts as shown from then on. Required: triggers ask again on every state, so a slot without
   * it would queue a pressed card again and never stop showing it.
   */
  admit(id: TutorialCardId): boolean;
  /** A card's button pressed (R22): the seen mark hangs here. */
  onPressed?(id: TutorialCardId): void;
}

/** The card standing: its id, what is drawn, and when it opened. */
interface Standing {
  id: TutorialCardId;
  view: TutorialCardView;
  openedAt: number;
}

export class UiTutorialSlot {
  private readonly queue: TutorialCardId[] = [];
  private standing: Standing | null = null;
  /** No card opens before this time: the last one's fade out and the beat after it (R18). */
  private nextAt = -Infinity;

  constructor(
    private readonly bridge: TutorialBridge,
    private readonly draw: (spec: TutorialCardSpec) => TutorialCardView,
    private readonly wiring: TutorialWiring,
  ) {}

  isOpen(): boolean {
    return this.standing !== null;
  }

  /**
   * A card's trigger asks for it (R16–R18): queued once, behind any already due, if the gate admits it; one
   * standing or queued stays as it is, the gate not asked again.
   */
  due(id: TutorialCardId): void {
    if (this.standing?.id === id || this.queue.includes(id)) return;
    if (!this.wiring.admit(id)) return;
    this.queue.push(id);
  }

  /** Each frame: the next due card opens, if none stands, the beat has passed and the screen is free (R18, R19). */
  frame(): void {
    if (this.standing || this.queue.length === 0) return;
    if (this.wiring.now() < this.nextAt || !this.screenFree()) return;
    const id = this.queue.shift()!;
    const view = this.draw({
      card: TUTORIAL_CARDS[id],
      press: () => this.press(id),
      hovered: () => this.bridge.play("menu_hover"),
    });
    this.standing = { id, view, openedAt: this.wiring.now() };
    this.bridge.reportUi({ tutorial: true });
    this.bridge.play("dialog_open");
  }

  /**
   * This frame's keys, read by the UI scene before any other piece's (R6, R14): while a card stands, Enter
   * presses it and every key is taken, Esc too, so nothing under it answers. Whether it took them.
   */
  keys(pressed: { enter: boolean }): boolean {
    const standing = this.standing;
    if (!standing) return false;
    if (pressed.enter) this.press(standing.id);
    return true;
  }

  relayout(): void {
    this.standing?.view.relayout();
  }

  /** The UI scene ends: the card taken down at once, the queue dropped, the screen handed back. */
  clear(): void {
    this.queue.length = 0;
    const standing = this.standing;
    if (!standing) return;
    this.standing = null;
    standing.view.destroy();
    this.bridge.reportUi({ tutorial: false });
  }

  /** The button pressed, by click or Enter (R6, R7): taken only once the card is fully in. */
  private press(id: TutorialCardId): void {
    const standing = this.standing;
    if (!standing || standing.id !== id) return;
    const now = this.wiring.now();
    if (now - standing.openedAt < TUTORIAL_FADE_IN_MS) return;
    this.standing = null;
    this.nextAt = now + TUTORIAL_FADE_OUT_MS + TUTORIAL_BEAT_MS;
    standing.view.close();
    this.bridge.reportUi({ tutorial: false });
    this.bridge.play("dialog_confirm");
    this.wiring.onPressed?.(id);
  }

  /** Whether nothing holds the screen that a card waits for (R19). */
  private screenFree(): boolean {
    const { ui, world } = this.bridge;
    if (!world) return false;
    return !ui.menuOpen && !ui.destroyConfirm && !ui.typing && !world.blockers().tutorial;
  }
}
