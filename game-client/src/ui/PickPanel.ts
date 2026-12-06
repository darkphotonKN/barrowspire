/**
 * The pick at the Altar of Transferring Light, drawn on the UI scene (FS-544VP §E R29): every window's
 * frame with the altar's name for its title, the line under it, and a row per item the altar would take
 * (its icon, its name in its rarity colour, and Send), its item tip shown while the pointer is over the
 * row, as every item view's is (FS-4R9M9 R59).
 *
 * It draws only what the run hands it (`ShownPick`); its Send and its × are the wiring's (`UiPickSlot`).
 * In the wares panel's band: over the gear overlay (1100) and the party panel (1110), under the controls
 * panel (1200), with a ground over its rect so a press on it never reaches the world.
 */

import type Phaser from "phaser";
import { itemView } from "@/items/itemView";
import { wearLook } from "@/render/art/potionLooks";
import { artSprite } from "@/render/art/phaser";
import type { ArtLibrary } from "@/render/art/library";
import { crispen, viewport } from "@/render/viewport";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { buildItemTip, type ItemTip } from "./itemTip";
import { PICK_LINE, PICK_SEND, PICK_TITLE, type PickRow, type ShownPick } from "./offering";
import { drawPanelFrame, drawPanelTitle, lightClose } from "./panelFrame";
import { pickLayout } from "./pickLayout";
import { uiGround } from "./uiGround";
import type { PickPiece, PickWiring } from "./uiSceneOffering";

/** The wares panel's band: over the gear overlay (1100) and the party panel (1110), under the controls panel (1200). */
export const PICK_PANEL_DEPTH = 1150;

/** An item's tip, as every UI tip stands (UI depth 2200), and its gap from the panel's edge. */
const TIP_DEPTH = 2200;
const TIP_GAP = 8;

const text = (size: number, colour: number) => ({ fontFamily: CANVAS_FONT.body, fontSize: `${size}px`, color: toCss(colour) });

export class PickPanel implements PickPiece {
  private shown?: ShownPick;
  /** What is drawn now, taken down whole on a redraw. */
  private parts: { destroy(): void }[] = [];
  private tip?: ItemTip;
  /** The data last drawn, as a key: a show that changes nothing draws nothing. */
  private drawnKey = "";

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly art: () => ArtLibrary,
    private readonly wiring: PickWiring,
    /** The character's level, where known: a tip marks a requirement above it (FS-BDA7X R45). */
    private readonly level: () => number | undefined = () => undefined,
  ) {}

  set(shown: ShownPick): void {
    this.shown = shown;
    const key = JSON.stringify(shown);
    if (key === this.drawnKey) return;
    this.drawnKey = key;
    this.draw();
  }

  relayout(): void {
    this.draw();
  }

  destroy(): void {
    this.takeDown();
    this.shown = undefined;
    this.drawnKey = "";
  }

  private draw(): void {
    this.takeDown();
    const shown = this.shown;
    if (!shown) return;
    const scene = this.scene;
    const layout = pickLayout({ x: viewport.centerX, y: viewport.centerY }, shown.rows.length);
    const { panel } = layout;
    const fixed = <T extends Phaser.GameObjects.GameObject & { setDepth(d: number): T; setScrollFactor(f: number): T }>(o: T) =>
      o.setDepth(PICK_PANEL_DEPTH).setScrollFactor(0);
    const keep = <T extends { destroy(): void }>(o: T) => (this.parts.push(o), o);

    // the ground first, so the hits made after it at the same depth take their presses
    keep(uiGround(scene, PICK_PANEL_DEPTH)(panel));
    const bg = keep(fixed(scene.add.graphics()));
    const frame = drawPanelFrame(scene, bg, panel);
    keep(fixed(frame.glyph));
    keep(fixed(drawPanelTitle(scene, panel, PICK_TITLE)));
    const line = keep(fixed(scene.add.text(layout.line.x, layout.line.y, PICK_LINE, text(11, palette.hudLabel))));
    line.setOrigin(0.5);
    const words: Phaser.GameObjects.Text[] = [frame.glyph, line];

    shown.rows.forEach((row, i) => {
      const at = layout.rows[i];
      const icon = keep(fixed(artSprite(scene, this.art(), at.icon.x + at.icon.width / 2, at.icon.y + at.icon.height / 2, row.icon)));
      icon.setOrigin(0.5);
      wearLook(icon, row.look, at.icon.width / (Math.max(icon.width, icon.height) || 1));
      const nameColour = row.rarity ? palette.rarity[row.rarity] : palette.hudText;
      const name = keep(fixed(scene.add.text(at.textX, at.band.y + at.band.height / 2, row.name, text(13, nameColour))));
      name.setOrigin(0, 0.5);
      // the row's tip while the pointer is over it, left of Send
      keep(
        fixed(scene.add.zone(at.band.x, at.band.y, at.band.width, at.band.height))
          .setOrigin(0, 0)
          .setInteractive()
          .on("pointerover", () => this.showTip(row, at.band.y))
          .on("pointerout", () => this.hideTip()),
      );
      const button = keep(fixed(scene.add.graphics()));
      button.lineStyle(1, palette.interactable, 1).strokeRoundedRect(at.send.x, at.send.y, at.send.width, at.send.height, 4);
      const label = keep(fixed(scene.add.text(at.send.x + at.send.width / 2, at.send.y + at.send.height / 2, PICK_SEND, text(12, palette.interactable))));
      label.setOrigin(0.5);
      words.push(name, label);
      keep(
        fixed(scene.add.zone(at.send.x, at.send.y, at.send.width, at.send.height))
          .setOrigin(0, 0)
          .setInteractive()
          .on("pointerover", () => label.setColor(toCss(palette.interactableBright)))
          .on("pointerout", () => label.setColor(toCss(palette.interactable)))
          .on("pointerup", () => this.wiring.send(row.item)),
      );
    });

    const close = frame.close;
    keep(
      fixed(scene.add.zone(close.x, close.y, close.width, close.height))
        .setOrigin(0, 0)
        .setInteractive()
        .on("pointerover", () => lightClose(frame.glyph, true))
        .on("pointerout", () => lightClose(frame.glyph, false))
        .on("pointerup", () => this.wiring.close()),
    );
    // the words rasterised at the render scale of now (FS-ZAJMH R5)
    crispen(words);
  }

  /** The row's item tip beside the panel, at the row's top: right of it, or left where it would leave the view. */
  private showTip(row: PickRow, top: number): void {
    this.hideTip();
    const panel = pickLayout({ x: viewport.centerX, y: viewport.centerY }, this.shown?.rows.length ?? 0).panel;
    const tip = buildItemTip(this.scene, itemView(row.tip, this.level(), "run"));
    const right = panel.x + panel.width + TIP_GAP;
    const x = right + tip.width <= viewport.width ? right : panel.x - TIP_GAP - tip.width;
    const y = Math.max(4, Math.min(top, viewport.height - tip.height - 4));
    tip.container.setPosition(x, y).setDepth(TIP_DEPTH).setScrollFactor(0);
    this.tip = tip;
  }

  private hideTip(): void {
    this.tip?.container.destroy();
    this.tip = undefined;
  }

  private takeDown(): void {
    this.hideTip();
    for (const part of this.parts) part.destroy();
    this.parts = [];
  }
}
