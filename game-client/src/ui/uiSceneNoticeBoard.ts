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
 * The details pane's Accept and Turn in are I-S7HGK-20's: the piece's wiring is where they join.
 *
 * Phaser-free: the UI scene hands it the builder (`mountNoticeBoard` on itself), so the wiring is tested on
 * its own.
 */

import type { StoreApi } from "zustand";
import type { UiEffect } from "@/audio/uiSounds";
import { useQuestStore, type QuestDefinitions, type QuestStoreState } from "@/stores/questStore";
import { timeLeftSpan } from "./boardTimeLeft";
import { noticeBoardView, otherTab, type BoardTab, type NoticeBoardView } from "./noticeBoardModel";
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
}

/** What of the bridge the slot reads, asks, acts and plays through. */
export type NoticeBoardBridge = Pick<UiBridge, "world" | "act" | "play" | "request">;

/** The three soft paper rustles a notice chosen plays (owner, 2026-12-12). */
export const NOTICE_PICK_SOUNDS = ["notice_pick_1", "notice_pick_2", "notice_pick_3"] as const satisfies readonly UiEffect[];

/** The firmer sound of a notice pulled from its pin: Accept's, which I-S7HGK-20 plays. */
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
  private unsubscribe: (() => void) | null = null;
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
      hovered: () => this.bridge.play("menu_hover"),
    });
    this.tab = "daily";
    this.chosen = null;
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

  /** Each frame: still open, it is drawn again as the clock passes a whole minute, so its countdown keeps time (W9). */
  sync(): void {
    if (this.isOpen() && timeLeftSpan(this.now()) !== this.drawnSpan) this.redraw();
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
      this.redraw();
    });
  }

  /** The window now; the chosen notice kept as the one the view chose, so one that left gives way to the first. */
  private view(): NoticeBoardView {
    const view = noticeBoardView(this.store.getState(), this.tab, this.chosen, this.now(), this.deps.definitions);
    this.chosen = view.chosen;
    return view;
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  private redraw(): void {
    if (!this.piece?.isOpen()) return;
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
    if (!piece) return;
    piece.close();
    piece.destroy();
  }
}
