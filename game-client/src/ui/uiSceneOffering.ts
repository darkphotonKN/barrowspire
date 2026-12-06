/**
 * The run's pick at the Altar of Transferring Light on the UI scene (FS-544VP §E R29; ADR-0084–0086):
 * drawn from the data the run hands ({@link ShownPick}), built on its first show and taken down on its
 * close, as the wares panel is (`uiSceneWares.ts`). The run owns what it means: which altar it is open
 * at and what it lists. Its Send and its close (its ×, Esc) are requests back; the run answers a close
 * by taking it down, and closing it sends nothing.
 *
 * Phaser-free: the UI scene hands it the builder (`PickPanel`), so the wiring is tested on its own.
 */

import type { PickMessage, ShownPick } from "./offering";
import type { UiBridge, WorldReport } from "./uiBridge";

/** The panel as the UI scene keeps it. `PickPanel` is one. */
export interface PickPiece {
  /** Drawn with the run's data now. */
  set(shown: ShownPick): void;
  /** The logical view changed: back to the centre. */
  relayout(): void;
  destroy(): void;
}

/** What the panel's own inputs do: a row's Send, its ×. */
export interface PickWiring {
  send(item: string): void;
  close(): void;
}

/** What of the bridge the slot asks and plays through. */
export type PickBridge = Pick<UiBridge, "request" | "act" | "play">;

export class UiPickSlot {
  private piece: PickPiece | null = null;
  /** Whether the run is the world reported: a show from no run draws nothing. */
  private inRun = false;

  constructor(
    private readonly bridge: PickBridge,
    private readonly build: (wiring: PickWiring) => PickPiece,
  ) {}

  /** Heard each world report, and none as the world leaves: it stands in the run alone, and goes with it. */
  world(report: WorldReport | null): void {
    this.inRun = report?.world === "run";
    if (!this.inRun) this.takeDown();
  }

  /** The run's data: shown, or the panel down. */
  hear(message: PickMessage): void {
    if (message.kind === "close") return this.takeDown();
    if (!this.inRun) return;
    this.piece ??= this.build({
      send: (item) => this.played("menu_click", () => this.bridge.request({ kind: "send", item })),
      close: () => this.close(),
    });
    this.piece.set(message.pick);
  }

  isOpen(): boolean {
    return this.piece !== null;
  }

  /** The player's close (its ×, Esc's step): the run is asked to close it, and takes it down. */
  close(): void {
    if (!this.piece) return;
    this.played("dialog_cancel", () => this.bridge.request({ kind: "close", window: "pick" }));
  }

  relayout(): void {
    this.piece?.relayout();
  }

  destroy(): void {
    this.takeDown();
  }

  private played(effect: "menu_click" | "dialog_cancel", run: () => void): void {
    this.bridge.act(() => {
      this.bridge.play(effect);
      run();
    });
  }

  private takeDown(): void {
    this.piece?.destroy();
    this.piece = null;
  }
}
