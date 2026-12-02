/**
 * The destroy confirm, drawn on the UI scene (FS-DQ0VV §C R16, R18): a centred popup in the party
 * panel's frame (`drawPanelFrame`, no ×: Keep and Esc are the ways out), in the popup band over the gear
 * overlay, with four rows: "Destroy this item?", the item's name alone in its rarity's colour, "It is
 * lost for good.", then [Destroy] [Keep] in the party panel's button (`drawHudButton`). Under it a
 * blocker over the whole view takes every press and hover, as the open menu's does (FS-3EBCA R18), so
 * nothing under it answers. Where each part sits is `destroyConfirmLayout`'s; what answering does is
 * the confirm's (`uiSceneDestroy.ts`). A new logical view draws it again at the new centre.
 */

import type Phaser from "phaser";
import { viewport } from "@/render/viewport";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import {
  DESTROY_ASK,
  DESTROY_BUTTON,
  DESTROY_WARNING,
  KEEP_BUTTON,
  destroyConfirmLayout,
  destroyNameLine,
} from "./destroyConfirmLayout";
import { MENU_DEPTH, menuBlocker } from "./menuPanel";
import { drawPanelFrame } from "./panelFrame";
import { drawHudButton } from "./PartyPanel";
import type { DestroyConfirmSpec, DestroyConfirmView } from "./uiSceneDestroy";

/** The lines' sizes: the question and the name, and the warning under them. */
const LINE_PX = 15;
const WARNING_PX = 13;

const textStyle = (colour: number, px: number) => ({
  fontFamily: CANVAS_FONT.body,
  fontSize: `${px}px`,
  color: toCss(colour),
});

/** The confirm drawn at the view's centre now, its blocker under it; redrawn whole on a relayout. */
export function showDestroyConfirm(scene: Phaser.Scene, spec: DestroyConfirmSpec): DestroyConfirmView {
  let parts: { destroy(): void }[] = [];
  const draw = () => {
    const g = destroyConfirmLayout({ x: viewport.centerX, y: viewport.centerY });
    const blocker = menuBlocker(scene, { name: "destroy-confirm-blocker" });
    const frame = scene.add.graphics().setScrollFactor(0).setDepth(MENU_DEPTH);
    drawPanelFrame(scene, frame, g.panel, { close: false });
    const line = (text: string, y: number, colour: number, px: number) =>
      scene.add.text(g.textX, y, text, textStyle(colour, px)).setOrigin(0.5).setScrollFactor(0).setDepth(MENU_DEPTH + 1);
    const ask = line(DESTROY_ASK, g.rows[0], palette.hudText, LINE_PX);
    // the name measured on the canvas as it is cut, then drawn in its rarity's colour (R16)
    const name = line("", g.rows[1], palette.hudText, LINE_PX);
    const fitted = destroyNameLine(spec.item, g.innerWidth, (text) => name.setText(text).width);
    name.setText(fitted.text).setColor(toCss(fitted.colour));
    const warning = line(DESTROY_WARNING, g.rows[2], palette.hudLabel, WARNING_PX);
    const button = (rect: typeof g.destroy, label: string, press: () => void) =>
      drawHudButton(scene, frame, {
        rect,
        label,
        enabled: true,
        press,
        depth: MENU_DEPTH + 1,
        feedback: { hovered: spec.hovered },
      });
    const destroy = button(g.destroy, DESTROY_BUTTON, spec.destroy);
    const keep = button(g.keep, KEEP_BUTTON, spec.keep);
    parts = [blocker, frame, ask, name, warning, destroy, keep];
  };
  const takeDown = () => {
    for (const part of parts) part.destroy();
    parts = [];
  };
  draw();
  return {
    relayout: () => {
      takeDown();
      draw();
    },
    destroy: takeDown,
  };
}
