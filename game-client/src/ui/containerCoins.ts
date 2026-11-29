/**
 * A held currency's slot in the container view (FS-T60CR §F R29a), the Phaser side: its icon, built in
 * code by `@/render/art/currencyIcons` (no baked art), the gold's amount as a stroked numeral on its
 * corner, as the pouch counter draws its counts, and the hover tip that names it. Which slots there are
 * and what they are called is `containerCurrency`'s, Phaser-free.
 */

import type Phaser from "phaser";
import { drawCurrencyIcon } from "@/render/art/currencyIcons";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { currencyName, type CurrencySlot } from "./containerCurrency";
import { tipGround, type ItemTip } from "./itemTip";

/** The icon's share of the slot's side: a coin or a stone sits a little inside an item's icon. */
const ICON_SHARE = 0.8;
const TIP_PAD = 10;

/**
 * The slot `size` px a side round its own centre, for the view to place, scale and fade as it does an
 * item's icon: the currency's icon, and for gold its amount on the lower right corner.
 */
export function coinSlot(scene: Phaser.Scene, slot: CurrencySlot, size: number): Phaser.GameObjects.Container {
  const side = size * ICON_SHARE;
  const icon = scene.add.graphics();
  drawCurrencyIcon(icon, slot.kind, { x: -side / 2, y: -side / 2, size: side });
  const parts: Phaser.GameObjects.GameObject[] = [icon];
  if (slot.gold !== undefined)
    parts.push(
      scene.add
        .text(size / 2, size / 2, String(slot.gold), {
          fontFamily: CANVAS_FONT.body,
          fontSize: "14px",
          color: toCss(palette.hudText),
          stroke: toCss(palette.markerStroke),
          strokeThickness: 3,
        })
        .setOrigin(1, 1),
    );
  return scene.add.container(0, 0, parts).setSize(size, size);
}

/** The tip naming a slot ("14 gold", "A diamond", "Fulgurite"), drawn with its top-left at (0, 0). */
export function coinTip(scene: Phaser.Scene, slot: CurrencySlot): ItemTip {
  const text = scene.add.text(TIP_PAD, TIP_PAD, currencyName(slot), {
    fontFamily: CANVAS_FONT.body,
    fontSize: "15px",
    color: toCss(palette.hudText),
    fontStyle: "bold",
  });
  const width = Math.round(text.width + 2 * TIP_PAD);
  const height = Math.round(text.height + 2 * TIP_PAD);
  return { container: scene.add.container(0, 0, [tipGround(scene, width, height), text]), width, height };
}
