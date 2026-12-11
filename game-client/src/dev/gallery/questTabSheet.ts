/**
 * The quests section's Quest tab canvas (FS-JSMBB §E R30): the game's own inventory panel (`GearOverlay`),
 * open in the town on an empty bag with its Quest tab shown, in the game's 1080 × 720 logical view. A card
 * (`QUEST_TAB_CARDS`) hands it the quest items carried, as the quest store would (`QuestItemsSource`), and the
 * tab redraws as it does in the game (R22). Hovering a cell shows its tip (R19); a gesture on one does
 * nothing (R20). The panel's × closes it; the next card opens it again on the Quest tab.
 */

import * as Phaser from "phaser";
import { installCrispText } from "@/render/crispText";
import { preloadArt, registerArt } from "@/render/art/phaser";
import { RESIDENT_ART } from "@/render/art/sceneArt";
import { backingSize, fitGame, viewport } from "@/render/viewport";
import { fitCamera } from "@/render/viewport/camera";
import { onSceneEnd } from "@/scenes/sceneEnd";
import { GearOverlay } from "@/ui/GearOverlay";
import type { QuestItemsSource } from "@/ui/questItemsTab";
import { BARROW, BARROW_HEX } from "@/utils/theme";
import type { QuestTabCard } from "./questCards";

/** The game's logical view, which the overlay lays its panels out in. */
export const QUEST_TAB_SHEET = { width: 1080, height: 720 } as const;

export class QuestTabScene extends Phaser.Scene {
  private overlay?: GearOverlay;
  private readonly listeners = new Set<() => void>();

  /** `card` is the card shown as the canvas opens, until another is shown: its quest items are what the Quest tab reads. */
  constructor(private card: QuestTabCard) {
    super({ key: "QuestTabScene" });
  }

  preload(): void {
    preloadArt(this, RESIDENT_ART);
  }

  create(): void {
    fitCamera(this.cameras.main);
    this.cameras.main.setBackgroundColor(BARROW_HEX.pitch);
    const art = registerArt(this, RESIDENT_ART);
    const overlay = new GearOverlay(this, art, "hub");
    const source: QuestItemsSource = {
      read: () => this.card.carried,
      subscribe: (changed) => {
        this.listeners.add(changed);
        return () => this.listeners.delete(changed);
      },
    };
    overlay.questItems = source;
    this.overlay = overlay;
    onSceneEnd(this, () => this.dispose());
    this.show(this.card);
  }

  /** The card's quest items carried, the inventory open on its Quest tab. */
  show(card: QuestTabCard): void {
    this.card = card;
    const overlay = this.overlay;
    if (!overlay) return;
    if (!overlay.isInventoryOpen()) overlay.show();
    overlay.showTab("quest");
    for (const changed of [...this.listeners]) changed();
  }

  dispose(): void {
    this.overlay?.hide();
    this.overlay = undefined;
    this.listeners.clear();
  }
}

/** The canvas's own game on `parent`, in the game's logical view. `unmount` ends it and puts the page's view back. */
export function mountQuestTab(parent: HTMLElement, first: QuestTabCard): { sheet: QuestTabScene; unmount(): void } {
  const before = viewport.current();
  viewport.set({ ...QUEST_TAB_SHEET, renderScale: 1, cssScale: 1 });
  installCrispText();
  const sheet = new QuestTabScene(first);
  const backing = backingSize(viewport.current());
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    scale: { mode: Phaser.Scale.NONE, width: backing.width, height: backing.height, zoom: 1 },
    backgroundColor: BARROW.pitch,
    render: { roundPixels: true, antialias: true, pixelArt: false },
    scene: [sheet],
  });
  const unfit = fitGame(game);
  return {
    sheet,
    unmount: () => {
      unfit();
      sheet.dispose();
      game.destroy(true);
      viewport.set(before);
    },
  };
}
