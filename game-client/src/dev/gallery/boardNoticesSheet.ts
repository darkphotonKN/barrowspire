/**
 * The quests section's board notices canvas (FS-S7HGK §Change: The notice board window, W19): a notice of each
 * rarity and of each state, and one chosen, pinned on a strip of the window's own wooden board and drawn by the
 * window's own `drawBoard` and `drawNotice` at the window's paper size, never a copy of them. Made once the notice
 * hand has come (`canvasFontReady`), so its words are written in it; at `renderScale` px per unit, as the game is
 * on a dense screen, its wood and papers painted at that scale.
 */

import * as Phaser from "phaser";
import { canvasFontReady } from "@/render/canvasFont";
import { installCrispText } from "@/render/crispText";
import { viewport } from "@/render/viewport";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { drawBoard, drawNotice } from "@/ui/NoticeBoardPanel";
import { paperIn } from "@/ui/noticeBoardLayout";
import { BOARD_NOTICE_CELL, BOARD_NOTICE_RARITY_CARDS, BOARD_NOTICE_STATE_CARDS, type BoardNoticeCard } from "./questCards";

const PAD = 16;
/** Each notice's cell: the window's own (`paperIn` sizes the paper in it), so a summary wraps as in game. */
const CELL_W = BOARD_NOTICE_CELL.width;
const CELL_H = BOARD_NOTICE_CELL.height;
const LABEL_H = 24;
const ROWS: readonly (readonly BoardNoticeCard[])[] = [BOARD_NOTICE_RARITY_CARDS, BOARD_NOTICE_STATE_CARDS];
const COLUMNS = Math.max(...ROWS.map((row) => row.length));

export const BOARD_NOTICES_SHEET = {
  width: PAD * 2 + COLUMNS * CELL_W,
  height: PAD * 2 + ROWS.length * (LABEL_H + CELL_H + PAD),
} as const;

export class BoardNoticesScene extends Phaser.Scene {
  constructor() {
    super({ key: "BoardNoticesScene" });
  }

  create(): void {
    this.cameras.main.setOrigin(0, 0).setZoom(viewport.renderScale);
    ROWS.forEach((cards, r) => {
      const top = PAD + r * (LABEL_H + CELL_H + PAD);
      const board = { x: PAD, y: top + LABEL_H, width: cards.length * CELL_W, height: CELL_H };
      drawBoard(this, board);
      cards.forEach((card, c) => {
        const cell = { x: board.x + c * CELL_W, y: board.y, width: CELL_W, height: CELL_H };
        this.add.text(cell.x + 8, top + 4, card.name, {
          fontFamily: CANVAS_FONT.body,
          fontSize: "12px",
          color: toCss(palette.hudLabel),
          wordWrap: { width: CELL_W - 12 },
        });
        const paper = paperIn(cell);
        drawNotice(this, { x: paper.x + paper.width / 2, y: paper.y + paper.height / 2 }, paper, card.notice, !!card.chosen);
      });
    });
  }
}

/**
 * The canvas's own game on `parent`, at `zoom`, once the notice hand has come; drawn at the view's render scale
 * (`viewport.renderScale`), its canvas that many px per unit. `unmount` ends it.
 */
export function mountBoardNotices(parent: HTMLElement, background: string, zoom: number): { unmount(): void } {
  let game: Phaser.Game | undefined;
  let gone = false;
  void canvasFontReady(CANVAS_FONT.notice).then(() => {
    if (gone) return;
    // its words written at the render scale, as the game's are
    installCrispText();
    const scale = viewport.renderScale;
    game = new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      width: BOARD_NOTICES_SHEET.width * scale,
      height: BOARD_NOTICES_SHEET.height * scale,
      zoom: zoom / scale,
      backgroundColor: background,
      render: { roundPixels: true, antialias: true, pixelArt: false },
      scene: [new BoardNoticesScene()],
    });
  });
  return {
    unmount: () => {
      gone = true;
      game?.destroy(true);
    },
  };
}
