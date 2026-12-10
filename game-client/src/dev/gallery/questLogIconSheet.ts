/**
 * The quest log icon's contact sheet (FS-VHYYH §G R52): the new corner icon, a half-unrolled parchment,
 * idle, hovered, marked and in its fallback lines, beside the shapes it must not be mistaken for: the "Take
 * a Contract" page roundel (`PAGE_ICONS.take_a_contract`, a sealed scroll between two rolls) at the book's
 * size and the tome's, and the class book's corner icon, its neighbour on the row; under them, the real
 * corner row as it stands with all eight icons, the quest log and the tree marked. Each piece is drawn by
 * its real renderer (`Knockout`, `PageRoundel`, `HudCorner`) on the sheet's own canvas, at the viewport's
 * render scale, so what is approved is what ships.
 *
 * Not a gallery family (the FS keeps HUD chrome out of the dev gallery): it is mounted by
 * `tools/contact/questLogIcon.mjs` alone.
 */

import * as Phaser from "phaser";
import { installCrispText } from "@/render/crispText";
import { backingSize, fitGame, viewport } from "@/render/viewport";
import { fitCamera } from "@/render/viewport/camera";
import { onSceneEnd } from "@/scenes/sceneEnd";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { BARROW, BARROW_HEX } from "@/utils/theme";
import { drawPanelFrame } from "@/ui/panelFrame";
import { PAGE_ICONS } from "@/ui/pageIcons";
import { PAGE_ROUNDEL_SIZE, PageRoundel, drawPageLines } from "@/ui/pageRoundel";
import { BRONZE, Knockout, type KnockoutPicture } from "@/ui/knockout";
import { QUEST_SCROLL, drawQuestScrollLines } from "@/ui/knockoutQuestScroll";
import { CLASPED_BOOK } from "@/ui/knockoutClaspedBook";
import { MARKER_AT, MARKER_BOX, MARKER_INK, MARKER_KNOCKOUT, drawMarkerLines } from "@/ui/knockoutTree";
import { CORNER_ICON_H, CORNER_ICON_W, type Rect } from "@/ui/hudCornerLayout";
import { HudCorner, type CornerIconSpec } from "@/ui/HudCorner";

/** The sheet's size in logical units, the same at every render scale. */
export const QUEST_ICON_SHEET = { width: 760, height: 300 } as const;

const DEPTH = 10;
/** Each cell's width, and the top of the cells' slots. */
const CELL_W = 104;
const CELL_TOP = 74;
const LEFT = 24;

type Cell =
  | { kind: "knockout"; title: string; picture: KnockoutPicture; hovered?: boolean; marked?: boolean }
  | { kind: "lines"; title: string }
  | { kind: "roundel"; title: string; size: number };

const CELLS: Cell[] = [
  { kind: "knockout", title: "Quest log", picture: QUEST_SCROLL },
  { kind: "knockout", title: "hovered", picture: QUEST_SCROLL, hovered: true },
  { kind: "knockout", title: "marked (R53)", picture: QUEST_SCROLL, marked: true },
  { kind: "lines", title: "in lines (fallback)" },
  { kind: "knockout", title: "Book (neighbour)", picture: CLASPED_BOOK },
  { kind: "roundel", title: "Take a Contract 44", size: PAGE_ROUNDEL_SIZE.book },
  { kind: "roundel", title: "Take a Contract 64", size: PAGE_ROUNDEL_SIZE.tomePage },
];

/** The row as it stands in a field: all eight icons, the Mailbox greyed. */
const ROW: CornerIconSpec[] = [
  { icon: "menu" },
  { icon: "inventory" },
  { icon: "character" },
  { icon: "party" },
  { icon: "tree" },
  { icon: "book" },
  { icon: "quests" },
  { icon: "mail", greyed: true },
];

export class QuestLogIconScene extends Phaser.Scene {
  private parts: Phaser.GameObjects.GameObject[] = [];
  private owned: { destroy(): void }[] = [];
  private started = false;

  constructor() {
    super({ key: "QuestLogIconScene" });
  }

  create(): void {
    fitCamera(this.cameras.main);
    this.cameras.main.setBackgroundColor(BARROW_HEX.pitch);
    this.started = true;
    onSceneEnd(this, () => this.dispose());
    this.draw();
  }

  /** Takes the sheet down, every knockout with it. */
  dispose(): void {
    this.started = false;
    this.clear();
  }

  private draw(): void {
    this.clear();
    if (!this.started) return;
    const text = (x: number, y: number, words: string, px: number, color: number, origin: [number, number]) => {
      this.parts.push(
        this.add
          .text(x, y, words, { fontFamily: CANVAS_FONT.body, fontSize: `${px}px`, color: toCss(color) })
          .setOrigin(...origin)
          .setDepth(DEPTH + 1),
      );
    };
    const frame = this.add.graphics().setDepth(DEPTH - 1);
    drawPanelFrame(this, frame, { x: 8, y: 8, width: QUEST_ICON_SHEET.width - 16, height: 172 }, { close: false });
    const over = this.add.graphics().setDepth(DEPTH + 1);
    this.parts.push(frame, over);
    text(LEFT, 22, "FS-VHYYH R52: the quest log corner icon, a half-unrolled parchment (one roll, loose top, no seal, no ribbon)", 12, palette.hudText, [0, 0]);
    text(LEFT, 40, "beside the Take a Contract page (two rolls, wax seal, ribbon). No settlement-record scroll icon exists in the client.", 11, palette.hudLabel, [0, 0]);

    CELLS.forEach((cell, i) => {
      const cx = LEFT + i * CELL_W + CELL_W / 2;
      text(cx, CELL_TOP - 4, cell.title, 10, palette.hudLabel, [0.5, 1]);
      if (cell.kind === "roundel") {
        const box = { x: cx - cell.size / 2, y: CELL_TOP + 8, width: cell.size, height: cell.size };
        const icon = PAGE_ICONS.take_a_contract;
        const roundel = new PageRoundel({ scene: this, depth: DEPTH, icon, size: cell.size, name: "take_a_contract", lost: () => this.draw() });
        this.owned.push(roundel);
        if (!roundel.show(box, "ready", false)) drawPageLines(over, icon, box, cell.size, "ready");
        return;
      }
      const slot: Rect = { x: cx - CORNER_ICON_W / 2, y: CELL_TOP + 8, width: CORNER_ICON_W, height: CORNER_ICON_H };
      const sy = slot.y + slot.height / 2;
      if (cell.kind === "lines") {
        drawQuestScrollLines(over, cx, sy, palette.interactable, 0.85);
        drawMarkerLines(over, cx, sy);
        return;
      }
      const knockout = new Knockout({ scene: this, depth: DEPTH, picture: cell.picture, ink: BRONZE, name: cell.title, lost: () => this.draw() });
      this.owned.push(knockout);
      knockout.show(slot, !!cell.hovered);
      if (cell.marked) {
        const mark = new Knockout({ scene: this, depth: DEPTH, picture: MARKER_KNOCKOUT, ink: MARKER_INK, name: "the mark" });
        this.owned.push(mark);
        mark.show({ x: cx + MARKER_AT[0] - MARKER_BOX / 2, y: sy + MARKER_AT[1] - MARKER_BOX / 2, width: MARKER_BOX, height: MARKER_BOX }, false);
      }
    });

    text(QUEST_ICON_SHEET.width - 16, QUEST_ICON_SHEET.height - 82, "the row as it stands, in a field (quest log and tree marked)", 11, palette.hudLabel, [1, 1]);
    const row = new HudCorner(this, { icons: ROW.map((spec) => ({ ...spec, press: spec.greyed ? undefined : () => {} })) });
    row.mark("tree", true);
    row.mark("quests", true);
    this.owned.push(row);
  }

  private clear(): void {
    for (const o of this.owned) o.destroy();
    this.owned = [];
    for (const p of this.parts) p.destroy();
    this.parts = [];
  }
}

/** The sheet's own game on `parent`, in the sheet's own view. `unmount` ends it and puts the page's view back. */
export function mountQuestLogIconSheet(parent: HTMLElement): { sheet: QuestLogIconScene; unmount(): void } {
  const before = viewport.current();
  viewport.set({ ...QUEST_ICON_SHEET, renderScale: 1, cssScale: 1 });
  installCrispText();
  const sheet = new QuestLogIconScene();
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
