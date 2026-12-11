/**
 * The notice board window on the UI scene (FS-S7HGK §Change: The notice board window, W6–W18; ADR-0084;
 * ADR-0086 rule 1.1): built as the town says it opens (`noticeBoard`, a typed show through the bridge, as the
 * dialogue card's `showDialogue`) and taken down as the town says it closes or the town leaves. The town owns
 * whether it is open, as it owned the board's card: it holds the player still while it is up, its E opens no
 * other NPC, and its `blockers()` refuse the other windows' keys and icons under it (W16). The window reads
 * the quest store itself (ADR-0085 D2), so nothing crosses the bridge but the town's open and close and the
 * window's own close asked back (`close`, window `board`).
 *
 * Its keys, handed in by the UI scene once a frame: E closes it, Tab flips its tabs; Esc's step is the
 * menu slot's, in the escape order (W16). Its ×, E and Esc ask the town to close it, inside the UI scene's
 * act, so the windows' rule plays the close as it goes (W6). A tab pressed or Tab shows that tab, silently, as
 * the bag's tabs are (X22), choosing its first notice; a notice pressed chooses it (W13) with one of three soft
 * paper rustles, never the same twice running (owner, 2026-12-12); choosing sends nothing. The tab shown and
 * the notice chosen are the window's alone, Daily and the first notice as it opens.
 *
 * It redraws from the store whenever the store changes while it is open (W17, FS-VHYYH R58), and as the
 * clock passes each whole minute (`sync`, each frame), so the countdown is never stale (W9, X21): every
 * rollover falls on a whole minute, so it reads differently only then (`timeLeftSpan`).
 *
 * The details pane's Accept and Turn in (W15) go from the window itself through the quest commands the card
 * used (`questsPort`'s `accept`, the store's wait on an accept included, and `turnIn`; ADR-0085 Decision 3:
 * composing them reads only the quest id), for the chosen notice alone, and are held, drawn inert, until a new
 * quest list or a new refusal answers, as the card judged it (`waitOutcome`); an accept the socket let go as it
 * closed (a reconnect) is let go here too. Turn in sounds the card's confirm as it goes; Accept sounds nothing
 * until the list that holds the quest lands, then the notice comes off its pin (`notice_take`, owner 2026-12-12).
 * A refusal of the window's commands stands in the pane until another notice is chosen (a tab flipped too) or the
 * window closes, which clears it, as a card's close clears its own; another piece's refusal is left alone. A
 * success leaves the window open, the notice taking its new state as the list lands. A command unanswered as the
 * window closes is forgotten here; its answer still lands in the store.
 *
 * Phaser-free: the UI scene hands it the builder (`mountNoticeBoard` on itself), so the wiring is tested on
 * its own.
 */

import type { StoreApi } from "zustand";
import type { UiEffect } from "@/audio/uiSounds";
import { useQuestStore, type QuestDefinitions, type QuestStoreState } from "@/stores/questStore";
import { timeLeftSpan } from "./boardTimeLeft";
import type { QuestsPort } from "@/scenes/questPort";
import {
  noticeBoardView,
  noticeWait,
  otherTab,
  waitOutcome,
  windowRefusal,
  type BoardTab,
  type Notice,
  type NoticeBoardView,
  type NoticeCommand,
  type NoticeWait,
} from "./noticeBoardModel";
import type { NoticeBoardMessage, UiBridge, WorldReport } from "./uiBridge";

/** The window as the UI scene keeps it. `NoticeBoardPanel` is one. */
export interface NoticeBoardPiece {
  isOpen(): boolean;
  open(): void;
  close(): void;
  /** What it shows now: drawn at once while open, and as it opens. */
  show(view: NoticeBoardView): void;
  /** A move over the UI scene, logical units: its hovers. */
  pointerMove(x: number, y: number): void;
  /** A press over the UI scene, logical units: whether it was the window's. */
  pointerDown(x: number, y: number): boolean;
  /** The wheel over the UI scene, logical units: whether it was the window's. */
  pointerWheel(x: number, y: number, dy: number): boolean;
  /** Whether an object Phaser lists under the pointer is the window's own ground. */
  owns(object: unknown): boolean;
  relayout(): void;
  destroy(): void;
}

/** What the window is built with: what its presses do, each the player's own action. */
export interface NoticeBoardWiring {
  /** Its own × pressed: the town is asked to close it. */
  dismiss(): void;
  /** A tab pressed: its notices shown (X22). */
  tab(tab: BoardTab): void;
  /** A notice pressed: it is chosen (W13). */
  choose(questId: string): void;
  /** Another page of notices shown (W10). */
  paged(): void;
  /** The pane's Accept or Turn in pressed for the chosen notice (W15). */
  act(command: NoticeCommand, questId: string): void;
  /** The pointer came onto a control: `menu_hover`, as every HUD button's. */
  hovered(): void;
}

/** What the slot reaches beside the bridge. */
export interface NoticeBoardDeps {
  /** The quest store it reads (W17); the app's, unless a test hands its own. */
  store?: StoreApi<QuestStoreState>;
  /** Where a quest's definition is found: the golden's, unless a test hands its own. */
  definitions?: QuestDefinitions;
  /** The client's clock in unix ms, the countdown read by it (X19); `Date.now`. */
  now?: () => number;
  /** Picks a paper rustle: a number in [0, 1); `Math.random`. */
  random?: () => number;
  /** The quest commands the card used, over the app's socket (W15). None, and nothing is sent. */
  commands?: Pick<QuestsPort, "accept" | "turnIn">;
  /** Paints the board's wood and its notices' papers ahead, a few ms a frame, while the window is shut in the town. None, and nothing is. */
  warmer?: NoticeWarmer;
}

/** What paints the board's art ahead of its opening (`noticeBoardWarmer`): the notices wanted, then a little each frame. */
export interface NoticeWarmer {
  want(notices: readonly Notice[]): void;
  work(): void;
}

/** What of the bridge the slot reads, asks, acts and plays through. */
export type NoticeBoardBridge = Pick<UiBridge, "world" | "act" | "play" | "request">;

/** The three soft paper rustles a notice chosen plays (owner, 2026-12-12). */
export const NOTICE_PICK_SOUNDS = ["notice_pick_1", "notice_pick_2", "notice_pick_3"] as const satisfies readonly UiEffect[];

/** The firmer sound of a notice pulled from its pin: Accept's, played as the list that holds the quest lands (W15). */
export const NOTICE_TAKE_SOUND = "notice_take" as const satisfies UiEffect;

/** A rustle other than `last`, picked by `random` in [0, 1) from the other two (one of the three with none last). */
export function nextNoticePick(last: UiEffect | null, random: number): (typeof NOTICE_PICK_SOUNDS)[number] {
  const choices = NOTICE_PICK_SOUNDS.filter((s) => s !== last);
  return choices[Math.min(choices.length - 1, Math.floor(random * choices.length))];
}

/** The keys the UI scene read this frame, for the open window. */
export interface NoticeBoardKeys {
  e: boolean;
  tab: boolean;
}

export class UiNoticeBoardSlot {
  private piece: NoticeBoardPiece | null = null;
  /** Whether the town is the world reported: an open from no town draws nothing. */
  private inTown = false;
  private tab: BoardTab = "daily";
  /** The notice chosen (W13): the window's alone, never sent. */
  private chosen: string | null = null;
  /** The clock's span the window was last drawn in: the countdown reads differently only past it. */
  private drawnSpan: number | undefined;
  /** The rustle last played, so the next is another. */
  private lastPick: UiEffect | null = null;
  /** A command sent from the window and not yet answered (W15): the pane's action is held while it stands. */
  private wait: NoticeWait | null = null;
  private unsubscribe: (() => void) | null = null;
  /** The store's state the board's art was last wanted for. */
  private warmedFor: QuestStoreState | undefined;
  private readonly store: StoreApi<QuestStoreState>;

  constructor(
    private readonly bridge: NoticeBoardBridge,
    private readonly build: (wiring: NoticeBoardWiring) => NoticeBoardPiece,
    private readonly deps: NoticeBoardDeps = {},
  ) {
    this.store = deps.store ?? useQuestStore;
  }

  /** Heard each world report, and none as the world leaves: it stands in the town alone, and goes with it (W16). */
  world(report: WorldReport | null): void {
    this.inTown = report?.world === "hub";
    if (!this.inTown) this.takeDown();
  }

  /** The town's word (W6, W16): the window opens on Daily with its first notice chosen, or it is taken down. */
  hear(message: NoticeBoardMessage): void {
    if (message.kind === "close") return this.takeDown();
    if (!this.inTown || this.piece) return;
    this.piece = this.build({
      dismiss: () => this.close(),
      tab: (tab) => this.showTab(tab),
      choose: (questId) => this.choose(questId),
      paged: () => this.bridge.act(() => this.bridge.play("menu_click")),
      act: (command, questId) => this.send(command, questId),
      hovered: () => this.bridge.play("menu_hover"),
    });
    this.tab = "daily";
    this.chosen = null;
    this.wait = null;
    this.piece.open();
    this.redraw();
    // the store changing redraws the open window (W17)
    this.unsubscribe = this.store.subscribe(() => this.redraw());
  }

  isOpen(): boolean {
    return this.piece?.isOpen() ?? false;
  }

  /** The player's close (its ×, E, Esc's step): the town is asked to close it, inside the UI scene's act. */
  close(): void {
    if (!this.piece) return;
    this.bridge.act(() => this.bridge.request({ kind: "close", window: "board" }));
  }

  /** The keys this frame while it is open: E closes it, Tab flips its tabs (W16). */
  keys(pressed: NoticeBoardKeys): void {
    if (!this.isOpen()) return;
    if (pressed.e) this.close();
    else if (pressed.tab) this.showTab(otherTab(this.tab));
  }

  /**
   * Each frame: still open, it is drawn again as the clock passes a whole minute, so its countdown keeps time (W9).
   * Shut in the town, the board's art is painted ahead a little (owner, 2026-12-12): both tabs' notices wanted again
   * whenever the store has changed, so the window opens on what is painted already.
   */
  sync(): void {
    if (this.isOpen()) {
      if (timeLeftSpan(this.now()) !== this.drawnSpan) this.redraw();
      return;
    }
    const warmer = this.deps.warmer;
    if (!warmer || !this.inTown) return;
    const state = this.store.getState();
    if (state !== this.warmedFor) {
      this.warmedFor = state;
      const now = this.now();
      const notices = (["daily", "weekly"] as const).flatMap((tab) => noticeBoardView(state, tab, null, now, this.deps.definitions).notices);
      warmer.want(notices);
    }
    warmer.work();
  }

  /** A move over the UI scene, with what Phaser lists under it: the open window's, unless another piece is on top. */
  pointerMove(x: number, y: number, over: readonly unknown[]): void {
    const piece = this.piece;
    if (!piece?.isOpen()) return;
    if (this.under(piece, over)) piece.pointerMove(-1, -1);
    else piece.pointerMove(x, y);
  }

  /** A press over the UI scene: the open window's only on its own ground; whether it took it. */
  pointerDown(x: number, y: number, over: readonly unknown[]): boolean {
    const piece = this.piece;
    if (!piece?.isOpen() || this.under(piece, over)) return false;
    return piece.pointerDown(x, y);
  }

  /** The wheel over the UI scene: the open window's only on its own ground; whether it took it. */
  pointerWheel(x: number, y: number, dy: number, over: readonly unknown[]): boolean {
    const piece = this.piece;
    if (!piece?.isOpen() || this.under(piece, over)) return false;
    return piece.pointerWheel(x, y, dy);
  }

  relayout(): void {
    this.piece?.relayout();
  }

  destroy(): void {
    this.takeDown();
  }

  /** A tab shown (X22): its first notice chosen, silently, sending nothing; the one shown, nothing. */
  private showTab(tab: BoardTab): void {
    if (tab === this.tab || !this.isOpen()) return;
    this.bridge.act(() => {
      this.tab = tab;
      this.chosen = null;
      this.clearRefusal();
      this.redraw();
    });
  }

  /** A notice chosen (W13): lit, with a paper rustle, sending nothing; the one chosen, nothing. */
  private choose(questId: string): void {
    const view = this.view();
    if (questId === view.chosen || !view.notices.some((n) => n.id === questId)) return;
    const rustle = nextNoticePick(this.lastPick, (this.deps.random ?? Math.random)());
    this.bridge.act(() => {
      this.bridge.play(rustle);
      this.lastPick = rustle;
      this.chosen = questId;
      this.clearRefusal();
      this.redraw();
    });
  }

  /**
   * The pane's action pressed (W15): its command sent for the chosen notice while that notice offers it and no
   * command waits, the wait taken just before it goes, so the store's own change as it goes is not its answer.
   */
  private send(command: NoticeCommand, questId: string): void {
    const commands = this.deps.commands;
    const action = this.view().details;
    if (!commands || this.wait || action?.id !== questId || action.action?.command !== command) return;
    this.bridge.act(() => {
      this.wait = noticeWait(command, questId, this.store.getState());
      if (command === "turn_in_quest") {
        // a yes that commits the player, as the card's Turn in (FS-WDM0X § Change M12)
        this.bridge.play("dialog_confirm");
        commands.turnIn(questId);
      } else commands.accept(questId);
      this.redraw();
    });
  }

  /** A wait answered is let go (W15): an accept the list holds takes the notice from its pin as it lands. */
  private settle(): void {
    if (!this.wait) return;
    const outcome = waitOutcome(this.wait, this.store.getState());
    if (outcome === "waiting") return;
    this.wait = null;
    if (outcome === "taken") this.bridge.play(NOTICE_TAKE_SOUND);
  }

  /**
   * A refusal of the window's commands cleared (W15): another notice chosen, or the window closed. A wait standing
   * takes the cleared refusal as the one it was sent under, so the clearing is never its answer.
   */
  private clearRefusal(): void {
    const state = this.store.getState();
    if (!windowRefusal(state.refusal)) return;
    if (this.wait) this.wait = { ...this.wait, refusal: null };
    state.clearRefusal();
  }

  /** The window now; the chosen notice kept as the one the view chose, so one that left gives way to the first. */
  private view(): NoticeBoardView {
    const view = noticeBoardView(this.store.getState(), this.tab, this.chosen, this.now(), this.deps.definitions, {
      waiting: this.wait !== null,
    });
    this.chosen = view.chosen;
    return view;
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  private redraw(): void {
    if (!this.piece?.isOpen()) return;
    this.settle();
    this.drawnSpan = timeLeftSpan(this.now());
    this.piece.show(this.view());
  }

  /** Whether another piece is the top object under the pointer. */
  private under(piece: NoticeBoardPiece, over: readonly unknown[]): boolean {
    return over.length > 0 && !piece.owns(over[0]);
  }

  private takeDown(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    const piece = this.piece;
    this.piece = null;
    this.wait = null;
    if (!piece) return;
    // the window's refusal goes with it, as a card's close clears its own (W15)
    this.clearRefusal();
    piece.close();
    piece.destroy();
  }
}
