/**
 * The quest tracker on the UI scene (FS-VHYYH §G, owner 2026-12-11; ADR-0086 rules 1.1, 1.2: fixed to the
 * screen and shared by every world): the tracker for each world reported, taken down as it leaves, standing
 * under that world's top-right column, wherever the world says the column ends (`topRightBottom`), read each
 * frame as the minimap changes size or the run's lines come and go.
 *
 * It reads the quest store (R58) and the tracked quests (the client's own, never sent), and keeps the two in
 * step: each quest list the store takes tells the tracked quests what the log holds, so a quest that left
 * stops being tracked and a quest newly accepted is tracked while fewer than three are. A cleared store (a
 * change of character, a return to the menu) tells them nothing. Either changing redraws it. A board quest's
 * time left (FS-S7HGK §Change X20) is read by the client's clock on each frame's draw, so it is redrawn as soon
 * as it reads differently, the piece building again only then.
 *
 * Its header folds it, with the click a list choice plays, and a quest's name opens the log on that quest,
 * through the quest log's slot (`reveal`, under J's refusals). A press or a move is its only on its own
 * grounds, the top object Phaser lists under the pointer.
 *
 * Phaser-free: the UI scene hands it the builder (`mountQuestTracker` on itself), so the wiring is tested on
 * its own.
 */

import type { StoreApi } from "zustand";
import { viewport } from "@/render/viewport";
import { questLog, useQuestStore, type QuestStoreState } from "@/stores/questStore";
import type { QuestTrackState } from "@/stores/questTrackStore";
import type { CornerView, Rect } from "./hudCornerLayout";
import { questTrackerFrame } from "./questTrackerLayout";
import { questTrackerView, type QuestTrackerView } from "./questTrackerModel";
import { topRightCorner } from "./topRightColumn";
import type { UiBridge, World, WorldReport } from "./uiBridge";

/** The tracker as the UI scene keeps it. `QuestTracker` is one. */
export interface QuestTrackerPiece {
  /** What it shows, and the room it has: none, and it is gone. */
  show(view: QuestTrackerView | null, frame: Rect): void;
  /** A move over the UI scene, logical units: its hovers. */
  pointerMove(x: number, y: number): void;
  /** A press over the UI scene, logical units: whether it was the tracker's. */
  pointerDown(x: number, y: number): boolean;
  /** Whether an object Phaser lists under the pointer is one of its grounds. */
  owns(object: unknown): boolean;
  destroy(): void;
}

/** What its presses do. */
export interface QuestTrackerWiring {
  /** A quest's name pressed: the log opens on it. */
  reveal(questId: string): void;
  /** Its header pressed: folded, or unfolded. */
  fold(): void;
}

export interface QuestTrackerDeps {
  /** The quest store it reads (R58); the app's, unless a test hands its own. */
  store?: StoreApi<QuestStoreState>;
  /** The tracked quests, the quest log's too. */
  tracking: StoreApi<QuestTrackState>;
  /** The quest log opened on a quest (`UiQuestLogSlot.reveal`). */
  reveal: (questId: string) => void;
  /** The logical view now; the app's viewport, unless a test hands its own. */
  view?: () => CornerView;
  /** The client's clock in unix ms, a board quest's time left read by it (FS-S7HGK §Change X19); `Date.now`. */
  now?: () => number;
}

/** What of the bridge the slot reads and plays through. */
export type QuestTrackerBridge = Pick<UiBridge, "world" | "act" | "play">;

export class UiQuestTrackerSlot {
  private piece: QuestTrackerPiece | null = null;
  private builtFor: World | null = null;
  private report: WorldReport | null = null;
  private readonly store: StoreApi<QuestStoreState>;
  private readonly tracking: StoreApi<QuestTrackState>;
  private readonly unsubscribe: (() => void)[];

  constructor(
    private readonly bridge: QuestTrackerBridge,
    private readonly build: (world: World, wiring: QuestTrackerWiring) => QuestTrackerPiece,
    private readonly deps: QuestTrackerDeps,
  ) {
    this.store = deps.store ?? useQuestStore;
    this.tracking = deps.tracking;
    this.unsubscribe = [
      this.store.subscribe(() => {
        this.follow();
        this.draw();
      }),
      this.tracking.subscribe(() => this.draw()),
    ];
    this.follow();
  }

  /** Heard each world report, and none as the world leaves: a tracker for the world reported, kept while it stands. */
  show(report: WorldReport | null): void {
    this.report = report;
    if (report && this.piece && this.builtFor === report.world) return this.draw();
    this.takeDown();
    if (!report) return;
    this.piece = this.build(report.world, {
      reveal: (questId) => this.deps.reveal(questId),
      fold: () =>
        this.bridge.act(() => {
          this.bridge.play("menu_click");
          this.tracking.getState().fold();
        }),
    });
    this.builtFor = report.world;
    this.draw();
  }

  /** Each frame: under the column where it ends now. */
  sync(): void {
    this.draw();
  }

  relayout(): void {
    this.draw();
  }

  pointerMove(x: number, y: number, over: readonly unknown[]): void {
    const piece = this.piece;
    if (!piece) return;
    if (this.mine(piece, over)) piece.pointerMove(x, y);
    else piece.pointerMove(-1, -1);
  }

  /** A press over the UI scene: the tracker's only on its own grounds; whether it took it. */
  pointerDown(x: number, y: number, over: readonly unknown[]): boolean {
    const piece = this.piece;
    return !!piece && this.mine(piece, over) && piece.pointerDown(x, y);
  }

  destroy(): void {
    for (const stop of this.unsubscribe) stop();
    this.takeDown();
  }

  /** The tracked quests told what the log holds now; not before the first list, nor from a cleared store. */
  private follow(): void {
    const state = this.store.getState();
    if (state.cap <= 0) return;
    this.tracking.getState().sync(questLog(state).map((q) => q.definition.id));
  }

  private draw(): void {
    const piece = this.piece;
    if (!piece) return;
    const view = this.deps.view?.() ?? viewport;
    const bottom = this.report?.topRightBottom?.() ?? topRightCorner(view, null).below;
    const { tracked, folded } = this.tracking.getState();
    const now = this.deps.now?.() ?? Date.now();
    piece.show(questTrackerView(this.store.getState(), tracked, folded, undefined, undefined, now), questTrackerFrame(view, bottom));
  }

  private mine(piece: QuestTrackerPiece, over: readonly unknown[]): boolean {
    return over.length > 0 && piece.owns(over[0]);
  }

  private takeDown(): void {
    const piece = this.piece;
    this.piece = null;
    this.builtFor = null;
    piece?.destroy();
  }
}
