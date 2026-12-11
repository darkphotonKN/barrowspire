/**
 * The quest log on the UI scene (FS-VHYYH §G R48–R51; ADR-0086 rules 1.1, 1.2: fixed to the screen and
 * shared by every world): the log's window, built for each world reported and taken down as it leaves, as
 * the passive tree is (`uiSceneTree.ts`). It reads the quest store (R58; ADR-0085 D2: app state the socket
 * feeds, which no world's field holds), so no world changes for it and no request crosses the bridge but
 * the letter panel's close as it opens.
 *
 * J and the corner row's quest log icon toggle it, under the passive tree's refusals: the menu slot filled
 * (or a popup holding the screen), or the world's `blockers().gear` (a dialogue card, R48); J, the tree's P
 * as the UI scene hears it, is refused while the player types and after the run's end, and the run's end
 * closes the log silently. It is one of the windows: its opening closes the gear overlay's panels, the tree
 * and the class book and asks the world to close its letter panel, as the tree's opening does; it steps
 * aside, silently, when any other window opens after it (`sync`, each frame, as the class book does). Esc
 * closes it in the escape order (`escapeOrder.ts`). Its open state is a part of the UI's state
 * (`reportUi({ quests })`), so the bridge's `gearOpened` ends a world's aim as it opens, and the interface
 * sounds' window rule plays the tree's panel sounds for it (R51).
 *
 * The quest shown beside the list is the slot's (R49, owner 2026-12-11): a title pressed chooses it, with the
 * click a list choice plays; it is kept across closes while held, and the first held quest stands in for one
 * that left. It is never the store's and never sent. The wheel over the open log is the log's, its pane
 * scrolling.
 *
 * Its Track control ticks a quest into the quest tracker or lets it go (owner 2026-12-11), through the
 * tracked quests' store; a name pressed in the tracker opens the log on that quest (`reveal`).
 *
 * The log redraws from the store whenever the store changes while it is open (R58), and the store sets the
 * corner icon's ember mark, open or not, while any held quest is ready to turn in (R53). Its abandon (R50) asks
 * first: the ask is the slot's, the press and the answer the piece's, and Abandon sends through the log's
 * own commands (ADR-0085 Decision 2), never a bridge request; the quest leaves the log as the server's new
 * quest list lands. A refused abandon's words stand in the log until it closes.
 *
 * Phaser-free: the UI scene hands it the builder (`mountQuestLog` on itself), so the wiring is tested on its
 * own.
 */

import type { StoreApi } from "zustand";
import { ActionType } from "@/assets/types/client";
import { anyReady, useQuestStore, type QuestStoreState } from "@/stores/questStore";
import type { QuestTrackState } from "@/stores/questTrackStore";
import type { QuestLogCommands } from "./questLogCommands";
import { questLogView, type QuestLogView } from "./questLogModel";
import { timeLeftSpan } from "./boardTimeLeft";
import { screenOwned, type UiBridge, type World, type WorldReport } from "./uiBridge";

/** The log's window as the UI scene keeps it. `QuestLogPanel` is one. */
export interface QuestLogPiece {
  isOpen(): boolean;
  open(): void;
  close(): void;
  /** What it shows now: drawn at once while open, and as it opens. */
  show(view: QuestLogView): void;
  /** A move over the UI scene, logical units: its hovers. */
  pointerMove(x: number, y: number): void;
  /** A press over the UI scene, logical units: whether it was the log's. */
  pointerDown(x: number, y: number): boolean;
  /** The wheel over the UI scene, logical units: whether it was the log's (its pane scrolls). */
  pointerWheel(x: number, y: number, dy: number): boolean;
  /** Whether an object Phaser lists under the pointer is the log's own ground. */
  owns(object: unknown): boolean;
  relayout(): void;
  destroy(): void;
}

/** What a world's log is built with: what its presses do, each the player's own action. */
export interface QuestLogWiring {
  /** Its own × pressed: it closes through the UI scene's act, its state reported after. */
  dismiss(): void;
  /** A quest's title pressed in the list: it is shown beside the list (R49, owner 2026-12-11). */
  select(questId: string): void;
  /** A quest's Track pressed: it is kept in the quest tracker, or let go (owner 2026-12-11). */
  track(questId: string): void;
  /** A quest's Abandon pressed: the confirm asks (R50). */
  ask(questId: string): void;
  /** The confirm answered: Abandon sends the command, Keep drops the ask (R50). */
  answer(abandon: boolean): void;
  /** Another page of quests shown. */
  paged(): void;
  /** The pointer came onto a button: `menu_hover`, as every HUD button's. */
  hovered(): void;
}

/** What the slot reaches beside the bridge. */
export interface QuestLogDeps {
  /** The gear overlay's Inventory and Character, closed as the log opens. */
  gear?: { close(): boolean };
  /** The passive tree, closed as the log opens. */
  tree?: { close(): boolean };
  /** The class book, closed as the log opens. */
  book?: { close(): boolean };
  /** Every other window now, open or not, the UI scene's to say; none, none is open. */
  others?: () => Readonly<Record<string, boolean>>;
  /** The quest store it reads (R58); the app's, unless a test hands its own. */
  store?: StoreApi<QuestStoreState>;
  /** The tracked quests (owner 2026-12-11): the Track control's, read and ticked; none, and no quest is tracked. */
  tracking?: StoreApi<QuestTrackState>;
  /** The log's own commands (ADR-0085 Decision 2): the abandon. None, and nothing is sent. */
  commands?: QuestLogCommands;
  /** The corner icon's ember mark, on exactly while a held quest is ready to turn in (R53). */
  marker?: (on: boolean) => void;
  /** The client's clock in unix ms, a board quest's time left read by it (FS-S7HGK §Change X19); `Date.now`. */
  now?: () => number;
}

/** What of the bridge the slot reads, asks, acts, plays and reports through. */
export type QuestLogBridge = Pick<UiBridge, "world" | "ui" | "act" | "play" | "request" | "reportUi">;

export class UiQuestLogSlot {
  private piece: QuestLogPiece | null = null;
  /** The world the standing piece was built for. */
  private builtFor: World | null = null;
  /** The quest whose abandon is being asked (R50); none. */
  private asking: string | null = null;
  /**
   * The quest shown beside the list (R49, owner 2026-12-11): the UI's alone, never the store's and never
   * sent. Kept across closes and worlds; the first held quest while none is chosen or the chosen one left.
   */
  private selected: string | null = null;
  /** The other windows as last read: at the last `sync`, or as the log opened. */
  private seen: Readonly<Record<string, boolean>> = {};
  private readonly store: StoreApi<QuestStoreState>;
  private readonly unsubscribe: () => void;
  private readonly unsubscribeTracking: () => void;
  /** The mark as last set, so a change that leaves it alone sets nothing. */
  private marked: boolean | undefined;
  /** The clock's span the log was last drawn in: a time left reads differently only past it (FS-S7HGK §Change X20). */
  private drawnSpan: number | undefined;

  constructor(
    private readonly bridge: QuestLogBridge,
    private readonly build: (world: World, wiring: QuestLogWiring) => QuestLogPiece,
    private readonly deps: QuestLogDeps = {},
  ) {
    this.store = deps.store ?? useQuestStore;
    // the store changing redraws the open log (R58) and sets the corner icon's mark (R53), open or not
    this.unsubscribe = this.store.subscribe(() => {
      this.redraw();
      this.mark();
    });
    // a quest ticked or let go, here or as it leaves the log, redraws the open log's Track
    this.unsubscribeTracking = deps.tracking?.subscribe(() => this.redraw()) ?? (() => {});
    this.mark();
  }

  /** Heard each world report, and none as the world leaves: a log for the world reported, kept while it stands. */
  show(report: WorldReport | null): void {
    if (report && this.piece && this.builtFor === report.world) return;
    this.takeDown();
    if (!report) return;
    this.piece = this.build(report.world, {
      dismiss: () => this.bridge.act(() => void this.close()),
      select: (questId) => this.select(questId),
      track: (questId) => this.track(questId),
      ask: (questId) => this.ask(questId),
      answer: (abandon) => this.answer(abandon),
      paged: () => this.bridge.play("menu_click"),
      hovered: () => this.bridge.play("menu_hover"),
    });
    this.builtFor = report.world;
  }

  isOpen(): boolean {
    return this.piece?.isOpen() ?? false;
  }

  /**
   * The corner row's quest log icon, and J inside the UI scene's act (R48, R52): refused while the screen is
   * owned or the world turns the gear away (a dialogue card), as the tree is. Opening it closes the gear
   * overlay, the tree and the book and asks the world to close its letter panel.
   */
  toggle(): void {
    const piece = this.piece;
    const report = this.bridge.world;
    if (!piece || !report || screenOwned(this.bridge.ui) || report.blockers().gear) return;
    if (piece.isOpen()) this.shut();
    else {
      this.deps.gear?.close();
      this.deps.tree?.close();
      this.deps.book?.close();
      this.bridge.request({ kind: "close", window: "letter" });
      piece.open();
      piece.show(this.view());
      this.seen = this.others();
    }
    this.report();
  }

  /** J (R48): the toggle through the UI scene's act, refused as the tree's P is after the run's end. */
  key(): void {
    const report = this.bridge.world;
    if (!report || !this.piece || screenOwned(this.bridge.ui) || report.facts().ended) return;
    this.bridge.act(() => this.toggle());
  }

  /**
   * A quest's name pressed in the quest tracker (owner 2026-12-11): the log shows that quest, opening under
   * J's refusals as J opens it (the screen owned, a dialogue card, the run's end); open already, the quest is
   * shown with the click a list choice plays.
   */
  reveal(questId: string): void {
    const report = this.bridge.world;
    if (!report || !this.piece || screenOwned(this.bridge.ui) || report.facts().ended || report.blockers().gear) return;
    this.bridge.act(() => {
      this.selected = questId;
      this.asking = null;
      if (!this.isOpen()) return this.toggle();
      this.bridge.play("menu_click");
      this.redraw();
    });
  }

  /** It closes: Esc's quest log step, the menu opening. Whether it was open. */
  close(): boolean {
    const was = this.isOpen();
    this.shut();
    this.report();
    return was;
  }

  /**
   * Each frame: while open, it steps aside, silently, for any other window opened since the last frame, as
   * the class book does (FS-X2CMM R36); its sound is the opened window's alone. Still open, it is drawn again
   * as the clock passes a whole minute, so a board quest's time left is never stale (FS-S7HGK §Change X20):
   * every rollover falls on a whole minute, so its time left reads differently only then (`timeLeftSpan`).
   */
  sync(): void {
    const now = this.others();
    const was = this.seen;
    this.seen = now;
    if (!this.isOpen()) return;
    if (Object.keys(now).some((window) => now[window] && !was[window])) {
      this.close();
      return;
    }
    if (timeLeftSpan(this.now()) !== this.drawnSpan) this.redraw();
  }

  /** The run's end appeared: it closes outside any player action, so it plays nothing. */
  endPopped(): void {
    this.close();
  }

  /** A move over the UI scene, with what Phaser lists under it: the open log's, unless another piece is on top. */
  pointerMove(x: number, y: number, over: readonly unknown[]): void {
    const piece = this.piece;
    if (!piece?.isOpen()) return;
    if (this.under(piece, over)) piece.pointerMove(-1, -1);
    else piece.pointerMove(x, y);
  }

  /** A press over the UI scene: the open log's only on its own ground; whether it took it. */
  pointerDown(x: number, y: number, over: readonly unknown[]): boolean {
    const piece = this.piece;
    if (!piece?.isOpen() || this.under(piece, over)) return false;
    return piece.pointerDown(x, y);
  }

  /** The wheel over the UI scene: the open log's only on its own ground (its pane scrolls); whether it took it. */
  pointerWheel(x: number, y: number, dy: number, over: readonly unknown[]): boolean {
    const piece = this.piece;
    if (!piece?.isOpen() || this.under(piece, over)) return false;
    return piece.pointerWheel(x, y, dy);
  }

  relayout(): void {
    this.piece?.relayout();
  }

  destroy(): void {
    this.unsubscribe();
    this.unsubscribeTracking();
    this.takeDown();
  }

  /**
   * A title pressed in the list (R49, owner 2026-12-11): that quest is shown beside the list, with the
   * click a list choice plays, and an abandon asked of another quest is dropped. The one shown, nothing.
   */
  private select(questId: string): void {
    const view = questLogView(this.store.getState(), null, questId);
    if (view.selected !== questId || this.view().selected === questId) return;
    this.bridge.act(() => {
      this.bridge.play("menu_click");
      this.selected = questId;
      this.asking = null;
      this.redraw();
    });
  }

  /** A quest's Track pressed (owner 2026-12-11): ticked into the tracker or let go, with a click; held while three are. */
  private track(questId: string): void {
    const tracking = this.deps.tracking;
    if (!tracking) return;
    const was = tracking.getState().tracked;
    this.bridge.act(() => {
      tracking.getState().toggle(questId);
      if (tracking.getState().tracked !== was) this.bridge.play("menu_click");
    });
  }

  /** A quest's Abandon pressed (R50): the confirm asks, sending nothing; none for a quest without the control. */
  private ask(questId: string): void {
    if (questLogView(this.store.getState(), questId).asking !== questId) return;
    this.bridge.act(() => {
      this.bridge.play("dialog_open");
      this.clearRefusal();
      this.asking = questId;
      this.redraw();
    });
  }

  /** The confirm answered (R50): Abandon sends through the log's own commands, Keep sends nothing. */
  private answer(abandon: boolean): void {
    const asking = questLogView(this.store.getState(), this.asking).asking;
    if (!asking) return;
    this.bridge.act(() => {
      this.bridge.play(abandon ? "dialog_confirm_heavy" : "dialog_cancel");
      this.asking = null;
      if (abandon) this.deps.commands?.abandon(asking);
      this.redraw();
    });
  }

  /** The corner icon's mark from the store now (R53): on while any held quest is ready to turn in. */
  private mark(): void {
    const on = anyReady(this.store.getState());
    if (on === this.marked) return;
    this.marked = on;
    this.deps.marker?.(on);
  }

  /** The log now; the quest it shows beside the list kept as the chosen one, so one that left is let go. */
  private view(): QuestLogView {
    const now = this.now();
    const view = questLogView(this.store.getState(), this.asking, this.selected, this.deps.tracking?.getState().tracked, undefined, undefined, now);
    this.selected = view.selected;
    this.drawnSpan = timeLeftSpan(now);
    return view;
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  /** The open log drawn from the store now (R58). */
  private redraw(): void {
    if (this.piece?.isOpen()) this.piece.show(this.view());
  }

  /** The piece shut, its ask and an abandon's refusal forgotten. */
  private shut(): void {
    this.piece?.close();
    this.asking = null;
    this.clearRefusal();
  }

  /** An abandon's refusal is the log's: cleared as it closes or asks again; another command's is its card's. */
  private clearRefusal(): void {
    const state = this.store.getState();
    if (state.refusal?.command === ActionType.AbandonQuest) state.clearRefusal();
  }

  private others(): Readonly<Record<string, boolean>> {
    return this.deps.others?.() ?? {};
  }

  /** Whether another piece is the top object under the pointer. */
  private under(piece: QuestLogPiece, over: readonly unknown[]): boolean {
    return over.length > 0 && !piece.owns(over[0]);
  }

  private report(): void {
    this.bridge.reportUi({ quests: this.isOpen() });
  }

  private takeDown(): void {
    const piece = this.piece;
    this.piece = null;
    this.builtFor = null;
    this.asking = null;
    if (!piece) return;
    piece.close();
    piece.destroy();
    this.report();
  }
}
