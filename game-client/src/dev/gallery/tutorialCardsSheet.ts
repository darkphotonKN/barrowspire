/**
 * The Tutorial cards sheet (FS-PG5A4 R9): every card in the catalogue drawn by the real piece
 * (`showTutorialCard`), side by side at the size it stands in the game, over a patch of barrow floor under
 * the game's dim. Live: the button glows under the pointer, and a press fades the card out and, a beat
 * later, in again, at the game's own timings. Its own canvas, drawn at the viewport's render scale.
 */

import * as Phaser from "phaser";
import { installCrispText } from "@/render/crispText";
import { backingSize, fitGame, relayoutOn, viewport } from "@/render/viewport";
import { fitCamera } from "@/render/viewport/camera";
import { onSceneEnd } from "@/scenes/sceneEnd";
import { palette } from "@/utils/canvasPalette";
import { BARROW, BARROW_HEX } from "@/utils/theme";
import { TUTORIAL_DEPTH, TUTORIAL_DIM_ALPHA, showTutorialCard } from "@/ui/TutorialCard";
import { TUTORIAL_CARDS, type TutorialCardId } from "@/ui/tutorialCards";
import { TUTORIAL_BEAT_MS, TUTORIAL_FADE_OUT_MS, type TutorialCardView } from "@/ui/uiSceneTutorial";

/** Each card's column width and the gap round the columns, logical px. */
const COLUMN = 380;
const GAP = 40;
const IDS = Object.keys(TUTORIAL_CARDS) as TutorialCardId[];

/** The sheet's size in logical units, the same at every render scale. */
export const TUTORIAL_SHEET = { width: IDS.length * (COLUMN + GAP) + GAP, height: 520 } as const;

export class TutorialCardsScene extends Phaser.Scene {
  private views = new Map<TutorialCardId, TutorialCardView>();
  private parts: Phaser.GameObjects.GameObject[] = [];

  constructor() {
    super({ key: "TutorialCardsScene" });
  }

  create(): void {
    fitCamera(this.cameras.main);
    this.cameras.main.setBackgroundColor(BARROW_HEX.pitch);
    onSceneEnd(this, () => this.dispose());
    this.drawGround();
    IDS.forEach((id) => this.show(id));
    relayoutOn(this, () => this.views.forEach((view) => view.relayout()));
  }

  /** Every card fades in again from nothing, as it opens in the game. */
  replay(): void {
    for (const id of IDS) {
      this.views.get(id)?.destroy();
      this.show(id);
    }
  }

  dispose(): void {
    for (const view of this.views.values()) view.destroy();
    this.views.clear();
    for (const p of this.parts) p.destroy();
    this.parts = [];
  }

  /** Card `id` in its column, a press fading it out and, after the game's beat, in again. */
  private show(id: TutorialCardId): void {
    const i = IDS.indexOf(id);
    const centre = { x: GAP + COLUMN / 2 + i * (COLUMN + GAP), y: TUTORIAL_SHEET.height / 2 };
    const view = showTutorialCard(
      this,
      {
        card: TUTORIAL_CARDS[id],
        press: () => {
          if (this.views.get(id) !== view) return;
          this.views.delete(id);
          view.close();
          this.time.delayedCall(TUTORIAL_FADE_OUT_MS + TUTORIAL_BEAT_MS, () => this.show(id));
        },
        hovered: () => {},
      },
      { centre: () => centre, dim: false },
    );
    this.views.set(id, view);
  }

  /** A patch of the world under the game's dim, so the dim reads as it does over a floor. */
  private drawGround(): void {
    const g = this.add.graphics().setDepth(0);
    const tile = { w: 64, h: 32 };
    for (let row = -1; row * (tile.h / 2) < TUTORIAL_SHEET.height + tile.h; row++)
      for (let col = -1; col * tile.w < TUTORIAL_SHEET.width + tile.w; col++) {
        const x = col * tile.w + (row % 2 ? tile.w / 2 : 0);
        const y = row * (tile.h / 2);
        g.fillStyle((row + col) % 3 === 0 ? palette.floorShade : palette.floor, 1);
        g.fillTriangle(x - tile.w / 2, y, x, y - tile.h / 2, x + tile.w / 2, y);
        g.fillTriangle(x - tile.w / 2, y, x, y + tile.h / 2, x + tile.w / 2, y);
        g.lineStyle(1, palette.ground, 0.8);
        g.lineBetween(x - tile.w / 2, y, x, y - tile.h / 2);
        g.lineBetween(x, y - tile.h / 2, x + tile.w / 2, y);
      }
    const dim = this.add
      .rectangle(0, 0, TUTORIAL_SHEET.width, TUTORIAL_SHEET.height, palette.inkDeep, TUTORIAL_DIM_ALPHA)
      .setOrigin(0)
      .setDepth(TUTORIAL_DEPTH - 1);
    this.parts.push(g, dim);
  }
}

/** The sheet's own game on `parent`, in the sheet's own view. `unmount` ends it and puts the page's view back. */
export function mountTutorialCards(parent: HTMLElement): { sheet: TutorialCardsScene; unmount(): void } {
  const before = viewport.current();
  viewport.set({ ...TUTORIAL_SHEET, renderScale: 1, cssScale: 1 });
  installCrispText();
  const sheet = new TutorialCardsScene();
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
