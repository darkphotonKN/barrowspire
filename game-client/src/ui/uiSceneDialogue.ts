/**
 * The UI scene's dialogue slot (FS-TQZ5J Amendment A2 R29–R32): the town's NPC dialogue card, drawn
 * from the plain data the town shows through the UI bridge (`ShownDialogue`) with today's card
 * (`showDialogueCard`) at the popup band, over the corner row as it stood when both were the town's.
 * A row picked, by the pointer or by its key, goes back to the town as its id (`pickDialogue`, R30);
 * what a pick does stays the town's (its choices, its pendings, its pages).
 *
 * The town sends the card again whenever any part of it changes. The same speaker, text and option ids
 * retone the card standing, as today's `retone`, so a row the pointer is on keeps its hover; any other
 * replaces it, as today's close-then-show of a turned page (R29). It goes, sending nothing, as its world
 * leaves or another reports (R32).
 *
 * Its keys are the UI scene's while it is shown (R31), handed in once a frame as the menu's are
 * (`handKeys`): E and Enter pick the first actionable row (with none, they close it), 1–4 an actionable
 * row by number (1–3 until the owner's quests browser check, 2026-12-11: three quests and "Go on"). Esc's step is the menu slot's, which dismisses an open dialogue first (R17).
 * A card with tabs (the notice board's Daily and Weekly, FS-S7HGK §Change X22, owner 2026-12-12) has Tab too,
 * which flips to the next tab; a tab is picked as a row is, by its id, but silently, as the bag's Bag | Quest
 * tabs are (FS-JSMBB R15). The numbers and E only ever reach the shown tab's rows, the only ones sent.
 *
 * Phaser-free: the UI scene hands it the drawing, so the wiring is tested on its own.
 */

import type { UiEffect } from "@/audio/uiSounds";
import type { DialogueCardSpec } from "./npcDialogue";
import type { DialogueOption, DialogueSound, DialogueTabOption, ShownDialogue, UiBridge, WorldReport } from "./uiBridge";
import { MENU_LOOKS, type MenuKeysPressed, type UiMenuSlot } from "./uiSceneMenu";

/** A card standing in the slot, as `showDialogueCard` returns it. */
export interface DrawnCard {
  container: { destroy(): void };
  retone(): void;
  relayout(): void;
}

/** What of the bridge the slot reads, asks and plays through. */
export type DialogueBridge = Pick<UiBridge, "world" | "request" | "act" | "play">;

/** Each answer's sound as it is picked (FS-WDM0X § Change M15). */
const PICKED: Readonly<Record<DialogueSound, UiEffect>> = {
  click: "menu_click",
  confirm: "dialog_confirm",
  heavy: "dialog_confirm_heavy",
  cancel: "dialog_cancel",
};

/** An answer's sound: the one it names, else its register's. */
const soundOf = (option: DialogueOption): DialogueSound =>
  option.sound ?? (option.register === "cancel" ? "cancel" : "click");

/** The card's keys this frame: E or Enter, 1–4 as 0–3 (-1 for none), and Tab. */
export interface CardKeysPressed {
  confirm: boolean;
  numbered: number;
  tab?: boolean;
}

/** The keys the UI scene read this frame, for the slot that holds them: the menu's, E, and Tab (a card's alone). */
export interface UiKeysPressed extends MenuKeysPressed {
  e: boolean;
  tab?: boolean;
}

/** The tab Tab flips to: the one after the tab shown, round to the first; none on a card without two tabs. */
export function nextTab(tabs: readonly DialogueTabOption[] | undefined): string | undefined {
  if (!tabs || tabs.length < 2) return undefined;
  const at = tabs.findIndex((t) => t.chosen);
  return tabs[(at + 1) % tabs.length].id;
}

/** The card standing: what it shows now, the world that showed it, and its drawing. */
interface Standing {
  shown: ShownDialogue;
  report: WorldReport;
  card?: DrawnCard;
}

/** Whether `next` is the card standing again, changed only in what can be picked (R29). */
function sameCard(was: ShownDialogue, next: ShownDialogue): boolean {
  const ids = (shown: ShownDialogue) => shown.options.map((o) => o.id).join("\n");
  // a tab's words, its mark and which is shown are drawn, not retoned
  const tabs = (shown: ShownDialogue) => JSON.stringify(shown.tabs ?? []);
  return (
    tabs(was) === tabs(next) &&
    was.text === next.text &&
    was.speaker.name === next.speaker.name &&
    was.speaker.role === next.speaker.role &&
    was.speaker.portrait?.texture === next.speaker.portrait?.texture &&
    was.speaker.portrait?.frame === next.speaker.portrait?.frame &&
    ids(was) === ids(next)
  );
}

export class UiDialogueSlot {
  private standing: Standing | null = null;

  constructor(
    private readonly bridge: DialogueBridge,
    private readonly draw: (spec: DialogueCardSpec) => DrawnCard,
  ) {}

  isOpen(): boolean {
    return this.standing !== null;
  }

  /**
   * The world's dialogue, or none (R29): drawn, retoned in place, replaced, or taken down. Nothing is
   * drawn while no world is reported: there is no world to answer it.
   */
  show(shown: ShownDialogue | null): void {
    const standing = this.standing;
    if (shown && standing && standing.report === this.bridge.world && sameCard(standing.shown, shown)) {
      standing.shown = shown;
      standing.card?.retone();
      return;
    }
    this.close();
    const report = this.bridge.world;
    if (!shown || !report) return;
    // standing before it is drawn: its rows read whether they can be picked from it as they are made
    const drawing: Standing = { shown, report };
    this.standing = drawing;
    drawing.card = this.draw(this.spec(drawing));
  }

  /**
   * The keys pressed this frame, while a card is shown (R31): E or Enter its first actionable row,
   * or with none a close as Esc's (`dialog_cancel`); a number that actionable row. A dimmed row
   * answers nothing but `menu_error` (FS-WDM0X § Change M10, M13).
   */
  keys(pressed: CardKeysPressed): void {
    const shown = this.standing?.shown;
    if (!shown) return;
    const actionable = shown.options.filter((o) => o.register === "actionable");
    const flip = pressed.tab ? nextTab(shown.tabs) : undefined;
    if (flip) this.pickTab(flip);
    else if (pressed.confirm) {
      if (actionable.length === 0) this.played("dialog_cancel", () => this.bridge.request({ kind: "close", window: "dialogue" }));
      else this.pick(actionable[0].id);
    } else if (pressed.numbered >= 0) {
      const option = actionable[pressed.numbered];
      if (option) this.pick(option.id);
    }
  }

  /** The world's report heard again, or none as it leaves (R32): the card goes with the world that showed it. */
  sync(): void {
    if (this.standing && this.standing.report !== this.bridge.world) this.close();
  }

  /** The logical view changed: the card, its hit areas and its mask, back to the corner (FS-ZAJMH R13). */
  relayout(): void {
    this.standing?.card?.relayout();
  }

  /** Takes the card down, sending nothing: the world's close, its leaving, the UI scene's end. */
  close(): void {
    const standing = this.standing;
    if (!standing) return;
    this.standing = null;
    standing.card?.container.destroy();
  }

  /**
   * An option picked, by the pointer or its key: its id handed to the world, while it can be picked
   * (R30), inside the UI scene's act with its one sound; a dimmed one only `menu_error` (FS-WDM0X
   * § Change M2, M10, M15).
   */
  private pick(id: string): void {
    const option = this.option(id);
    // a faint row only tells: its press does nothing, not even the refused sound (FS-S7HGK R22)
    if (!option || option.register === "faint") return;
    if (!option.enabled) return this.bridge.play("menu_error");
    this.played(PICKED[soundOf(option)], () => this.bridge.request({ kind: "pickDialogue", id }));
  }

  /**
   * A tab picked, by the pointer or Tab: its id handed to the world while it is not the one shown, inside the
   * UI scene's act with no sound of its own, as the bag's tabs make none (FS-JSMBB R15).
   */
  private pickTab(id: string): void {
    const tab = this.standing?.shown.tabs?.find((t) => t.id === id);
    if (!tab || tab.chosen) return;
    this.bridge.act(() => this.bridge.request({ kind: "pickDialogue", id }));
  }

  /** A player's press, run through the UI scene's act with `effect` its one sound (FS-WDM0X § Change M2). */
  private played(effect: UiEffect, run: () => void): void {
    this.bridge.act(() => {
      this.bridge.play(effect);
      run();
    });
  }

  /** The option of the card standing now, by id: its `enabled` is the town's latest word. */
  private option(id: string): DialogueOption | undefined {
    return this.standing?.shown.options.find((o) => o.id === id);
  }

  /**
   * Today's card from the world's data (HubScene.showDialogue at 74ecdf3c): each row its key said on
   * its label (with one thing to do it is E, the key that opened the dialogue; with several each has
   * its number, so none is mouse-only; Esc always declines), amber to do, the cancel register to go
   * back, in the world's tones; whether it can be picked read from this card's latest data, so a
   * retone reads the town's latest word.
   */
  private spec(standing: Standing): DialogueCardSpec {
    const { shown, report } = standing;
    const tones = MENU_LOOKS[report.world].tones;
    const actionable = shown.options.filter((o) => o.register === "actionable");
    const hint = (option: DialogueOption) => {
      if (option.register === "faint") return "";
      if (option.register === "cancel") return "  [Esc]";
      if (actionable.length === 1) return "  [E]";
      return `  [${actionable.indexOf(option) + 1}]`;
    };
    return {
      name: shown.speaker.name,
      role: shown.speaker.role,
      line: shown.text,
      rows: shown.options.map((option) => ({
        id: option.id,
        label: `${option.label}${hint(option)}`,
        colour: option.register === "actionable" ? tones.actionable : option.register === "faint" ? tones.dim : tones.cancel,
        onPick: () => this.pick(option.id),
        enabled: () => option.register !== "faint" && (standing.shown.options.find((o) => o.id === option.id)?.enabled ?? false),
        ...(option.register === "faint" ? { inert: true } : {}),
      })),
      ...(shown.tabs ? { tabs: shown.tabs.map((tab) => ({ ...tab, onPick: () => this.pickTab(tab.id) })) } : {}),
      portrait: shown.speaker.portrait ? { ...shown.speaker.portrait } : undefined,
      tones,
      feedback: { hovered: () => this.bridge.play("menu_hover"), refused: () => this.bridge.play("menu_error") },
    };
  }
}

/**
 * The keys the UI scene read this frame (R17, R18, A2 R31), handed to whichever slot holds them: a shown
 * card's E, Enter, 1–4 and Tab; Esc's step and, with no card, the menu's keys, the menu slot's. The two are
 * never filled at once (the menu yields to a dialogue and does not open over one, R20).
 */
export function handKeys(pressed: UiKeysPressed, card: UiDialogueSlot | undefined, menu: UiMenuSlot | undefined): void {
  if (!pressed.esc && card?.isOpen()) {
    card.keys({ confirm: pressed.e || pressed.enter, numbered: pressed.numbered, tab: pressed.tab ?? false });
    return;
  }
  menu?.keys(pressed);
}
