/**
 * The map-marks card (FS-310T5 §E R27): every run map mark's glyph, named, drawn by the minimap's
 * own glyph drawing (`drawGlyph`) on the minimap's own ground: at the map's size, 9 × 9 as the
 * normal, enlarged and overlay modes all draw it (FS-1SEF0 §B.9, §C.16), and blown up px for px to
 * read its shape.
 */

import * as Phaser from "phaser";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { MINIMAP_GLYPH, drawGlyph } from "@/ui/minimap";
import { MAP_MARK_CARDS } from "./mapMarks";

const COLS = 4;
const CELL_W = 200;
const CELL_H = 96;
const PAD = 20;
/** Glyph px to a sheet px in the blow-up. */
const BLOW_UP = 4;

export const MAP_MARKS_SHEET = {
  width: PAD * 2 + COLS * CELL_W,
  height: PAD * 2 + Math.ceil(MAP_MARK_CARDS.length / COLS) * CELL_H,
} as const;

export class MapMarksScene extends Phaser.Scene {
  constructor() {
    super("map-marks-sheet");
  }

  create(): void {
    const g = this.add.graphics();
    const label = (x: number, y: number, text: string, size: number) =>
      this.add.text(x, y, text, { fontFamily: CANVAS_FONT.body, fontSize: `${size}px`, color: toCss(palette.hudLabel) });
    /** The minimap's panel and seen stone round a `size`-px glyph at (x, y), 6 px of stone each side. */
    const ground = (x: number, y: number, size: number) => {
      g.fillStyle(palette.hudPanel, 0.85);
      g.fillRect(x - 8, y - 8, size + 16, size + 16);
      g.fillStyle(palette.minimapExplored, 1);
      g.fillRect(x - 6, y - 6, size + 12, size + 12);
    };
    MAP_MARK_CARDS.forEach(({ kind, name }, i) => {
      const x = PAD + (i % COLS) * CELL_W;
      const y = PAD + Math.floor(i / COLS) * CELL_H;
      label(x, y, name, 12);
      const top = y + 28;
      // at the map's size, as every mode draws it
      ground(x + 8, top, MINIMAP_GLYPH.box);
      drawGlyph(g, kind, { x: x + 8, y: top }, 1);
      label(x + 4, top + MINIMAP_GLYPH.box + 12, "map", 10);
      // px for px, larger
      const big = MINIMAP_GLYPH.box * BLOW_UP;
      ground(x + 48, top, big);
      drawGlyph(g, kind, { x: x + 48, y: top }, BLOW_UP);
    });
  }
}
