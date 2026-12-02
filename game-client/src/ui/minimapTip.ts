/**
 * A map mark's name on hover (FS-310T5 §D R24–R25; CONTEXT.md "Map mark"): in the run's normal and
 * enlarged minimap, the mark under the pointer named in a small tip, the name only. Its look and
 * place are the map mode icon's hint's (FS-56CKV §Change: Map mode icon, D7): the canvas item tip's
 * ground, the hint's type and padding, its right edge 6 px left of the map, its middle at the
 * hovered mark's, kept inside the view.
 *
 * Game palette, tokens only (ADR-0013, ADR-0025). Nothing of it is a Phaser hit area: the scene
 * hit-tests the marks in logical units from its own pointer listeners (`Minimap.markAt`), so
 * the tip takes no pointer events and nothing waits on it.
 *
 * Draws through {@link MinimapTipStage}, the map mode icon's stage with a text whose words change.
 */

import type { Rect } from "@/render/iso/projection";
import { crispen } from "@/render/viewport/crispen";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { paintTipGround } from "./itemTip";
import type { MinimapMarkHit } from "./minimap";
import { markName } from "./minimapMarks";
import { MINIMAP_MODE_HINT, type ModeIconGraphics, type ModeIconText } from "./minimapModeIcon";

/** What of a Phaser Text the tip's words are: the hint's, its words set as the mark changes. */
export interface MinimapTipText extends ModeIconText {
  setText(words: string): unknown;
}

/** What the tip asks of the scene: `this.add.graphics` and `this.add.text`. */
export interface MinimapTipStage {
  graphics(): ModeIconGraphics;
  text(words: string, style: { fontFamily: string; fontSize: string; color: string }): MinimapTipText;
}

/** What the tip shows: the mark's name and its ground's rect, logical px. */
export interface MinimapTipShown {
  name: string;
  box: Rect;
}

export class MinimapTip {
  private readonly ground: ModeIconGraphics;
  private readonly words: MinimapTipText;
  private at: MinimapTipShown | null = null;

  constructor(stage: MinimapTipStage) {
    // made bottom to top: the ground, then its words
    this.ground = stage.graphics();
    this.words = stage.text("", {
      fontFamily: CANVAS_FONT.body,
      fontSize: MINIMAP_MODE_HINT.fontSize,
      color: toCss(palette.hudText),
    });
    for (const o of [this.ground, this.words]) {
      o.setScrollFactor(0);
      o.setDepth(MINIMAP_MODE_HINT.depth);
      o.setVisible(false);
    }
  }

  /** What it shows now, or null while no mark is hovered. */
  get shown(): MinimapTipShown | null {
    return this.at;
  }

  /**
   * The mark under the pointer now, or none: named left of `hit.map`, its middle at the mark's,
   * kept inside `view` (R25); hidden with none. Drawn again only when the name or its place changes.
   */
  show(hit: MinimapMarkHit | null, view: { width: number; height: number }): void {
    if (!hit) {
      this.hide();
      return;
    }
    const name = markName(hit.mark);
    if (name !== this.at?.name) {
      this.words.setText(name);
      // rasterised again at the render scale of now (FS-ZAJMH R5)
      crispen([this.words]);
    }
    const { padding, gap } = MINIMAP_MODE_HINT;
    const width = Math.ceil(this.words.width) + padding.x * 2;
    const height = Math.ceil(this.words.height) + padding.y * 2;
    const middle = hit.box.y + hit.box.height / 2;
    const keep = (v: number, room: number) => Math.max(0, Math.min(v, Math.floor(room)));
    const x = keep(Math.round(hit.map.x - gap - width), view.width - width);
    const y = keep(Math.round(middle - height / 2), view.height - height);
    const was = this.at;
    if (was && was.name === name && was.box.x === x && was.box.y === y && was.box.width === width && was.box.height === height) return;
    this.at = { name, box: { x, y, width, height } };
    const g = this.ground;
    g.clear();
    paintTipGround(g, width, height);
    g.setPosition(x, y);
    this.words.setPosition(x + padding.x, y + padding.y);
    g.setVisible(true);
    this.words.setVisible(true);
  }

  destroy(): void {
    this.at = null;
    this.ground.destroy();
    this.words.destroy();
  }

  private hide(): void {
    if (!this.at) return;
    this.at = null;
    this.ground.setVisible(false);
    this.words.setVisible(false);
  }
}
