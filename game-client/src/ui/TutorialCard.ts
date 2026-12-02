/**
 * The tutorial card, drawn on the UI scene (FS-PG5A4 §A R1–R8): one piece for every card in the catalogue
 * (`tutorialCards.ts`). A framed panel in the windows' frame (`drawPanelFrame`, no ×: the button is the one
 * way out), top to bottom: the title in the windows' title style, the card's picture in a sunken well
 * (`tutorialPictures.ts`), its words, a brass rule with a lozenge, and its one button, a bevelled stone
 * plate in a brass rim whose rim lifts and glows under the pointer (design guideline "Buttons in the
 * world"). Under it a dim in the canvas ink over the whole view (R5) takes every press and hover, so
 * nothing under it answers and no click reaches the world (R13). The card and the dim fade in and out
 * (R7); what a press does, and when one is taken, is the slot's (`uiSceneTutorial.ts`).
 *
 * Centred on the view over every HUD piece and panel, under nothing (R4); a new logical view draws it
 * again at the new centre. Tokens only (ADR-0013), the canvas palette (ADR-0025).
 */

import type Phaser from "phaser";
import { viewport } from "@/render/viewport";
import { CANVAS_FONT, mix, palette, shade, tint, toCss } from "@/utils/canvasPalette";
import { PANEL_TITLE_BAND, drawPanelFrame, drawPanelTitle, type FrameRect } from "./panelFrame";
import { PICTURE_SIZE, type PictureBox, type PictureStage } from "./tutorialPictures";
import {
  TUTORIAL_FADE_IN_MS,
  TUTORIAL_FADE_OUT_MS,
  type TutorialCardSpec,
  type TutorialCardView,
} from "./uiSceneTutorial";

/** The card's depth: over the tips (2200) and every flash, under nothing on the UI scene (R4). Its dim stands one under. */
export const TUTORIAL_DEPTH = 2400;
/** The dim's alpha over the world, the HUD and any open panel (R5). */
export const TUTORIAL_DIM_ALPHA = 0.62;

/** The card's width, and how far in from its sides the picture and the words keep. */
const WIDTH = PICTURE_SIZE.width + 40;
/** The gap from the title band to the picture, the picture to the words, between paragraphs. */
const PICTURE_TOP = 6;
const WORDS_GAP = 16;
const PARAGRAPH_GAP = 8;
/** The rule's gap under the words and over the button, the button's size, and the foot under it. */
const RULE_GAP = 14;
const BUTTON = { width: 132, height: 32 } as const;
const FOOT = 18;
/** The words' and the button's type. */
const WORDS_PX = 14;
const WORDS_LINE_SPACING = 3;
const BUTTON_PX = 15;

/** Where each part of the card sits, logical px. */
export interface TutorialCardLayout {
  panel: FrameRect;
  picture: PictureBox;
  /** The left edge every paragraph starts at, and each paragraph's top. */
  wordsX: number;
  paragraphs: readonly number[];
  /** The rule's line, across the words' width. */
  rule: { y: number; left: number; right: number };
  button: FrameRect;
}

/** The words' wrap width: the picture's. */
const TUTORIAL_WORDS_WIDTH = PICTURE_SIZE.width;

/**
 * The card centred on `centre` (R4), its words' paragraphs `paragraphHeights` tall as the canvas measured
 * them: the title band, the picture, the words, the rule and the button, top to bottom, on whole px.
 */
export function tutorialCardLayout(
  centre: { x: number; y: number },
  paragraphHeights: readonly number[],
): TutorialCardLayout {
  const words =
    paragraphHeights.reduce((sum, h) => sum + h, 0) + PARAGRAPH_GAP * Math.max(0, paragraphHeights.length - 1);
  const pictureY = PANEL_TITLE_BAND + PICTURE_TOP;
  const wordsY = pictureY + PICTURE_SIZE.height + WORDS_GAP;
  const ruleY = wordsY + words + RULE_GAP;
  const buttonY = ruleY + RULE_GAP;
  const height = buttonY + BUTTON.height + FOOT;
  const panel = {
    x: Math.round(centre.x - WIDTH / 2),
    y: Math.round(centre.y - height / 2),
    width: WIDTH,
    height,
  };
  const inner = panel.x + (WIDTH - PICTURE_SIZE.width) / 2;
  const paragraphs: number[] = [];
  let top = panel.y + wordsY;
  for (const h of paragraphHeights) {
    paragraphs.push(top);
    top += h + PARAGRAPH_GAP;
  }
  return {
    panel,
    picture: { x: inner, y: panel.y + pictureY, ...PICTURE_SIZE },
    wordsX: inner,
    paragraphs,
    rule: {
      y: panel.y + ruleY,
      left: inner + 24,
      right: inner + PICTURE_SIZE.width - 24,
    },
    button: {
      x: Math.round(panel.x + (WIDTH - BUTTON.width) / 2),
      y: panel.y + buttonY,
      ...BUTTON,
    },
  };
}

/** A part of the card the fade reaches, fixed to the view at its depth. */
type Faded = Phaser.GameObjects.GameObject & {
  setAlpha(alpha: number): unknown;
  setDepth(depth: number): unknown;
  setScrollFactor(factor: number): unknown;
};

/**
 * Where a card stands, and whether it lays its own dim: the view's centre and a dim, in the game. The dev
 * gallery stands two side by side under one dim of its own.
 */
export interface TutorialCardPlace {
  centre?: () => { x: number; y: number };
  dim?: boolean;
}

/**
 * The card drawn now at its centre, its dim under it, fading in; redrawn whole, fully in, on a relayout.
 * `close` fades it out and takes it down, taking no input meanwhile.
 */
export function showTutorialCard(
  scene: Phaser.Scene,
  spec: TutorialCardSpec,
  at: TutorialCardPlace = {},
): TutorialCardView {
  const place = at.centre ?? (() => ({ x: viewport.centerX, y: viewport.centerY }));
  const dimmed = at.dim ?? true;
  /** What is drawn, every part faded; and what takes input, the dim and the button's hit. */
  let parts: Faded[] = [];
  let takers: Phaser.GameObjects.GameObject[] = [];
  let closing = false;
  const takeDown = () => {
    for (const part of new Set([...parts, ...takers])) part.destroy();
    parts = [];
    takers = [];
  };
  const draw = (fade: boolean) => {
    const keep = <T extends Faded>(part: T, depth: number): T => {
      part.setScrollFactor(0);
      part.setDepth(depth);
      parts.push(part);
      return part;
    };
    // the dim over the whole view: it takes every press and hover, and a press stops at it (R5, R13)
    const dim = dimmed
      ? keep(
          scene.add.rectangle(0, 0, viewport.width, viewport.height, palette.inkDeep, TUTORIAL_DIM_ALPHA).setOrigin(0),
          TUTORIAL_DEPTH - 1,
        )
      : null;
    dim
      ?.setInteractive()
      .setName("tutorial-dim")
      .on("pointerdown", (_p: unknown, _x: unknown, _y: unknown, event?: { stopPropagation(): void }) =>
        event?.stopPropagation(),
      );
    // the words first, measured, so the card is laid out round them
    const words = spec.card.words.map((paragraph) =>
      keep(
        scene.add.text(0, 0, paragraph, {
          fontFamily: CANVAS_FONT.body,
          fontSize: `${WORDS_PX}px`,
          color: toCss(palette.hudText),
          lineSpacing: WORDS_LINE_SPACING,
          wordWrap: { width: TUTORIAL_WORDS_WIDTH, useAdvancedWrap: true },
        }),
        TUTORIAL_DEPTH + 1,
      ),
    );
    const g = tutorialCardLayout(
      place(),
      words.map((w) => w.height),
    );
    words.forEach((w, i) => w.setPosition(g.wordsX, g.paragraphs[i]));
    const frame = keep(scene.add.graphics(), TUTORIAL_DEPTH);
    drawPanelFrame(scene, frame, g.panel, { close: false });
    keep(drawPanelTitle(scene, g.panel, spec.card.title), TUTORIAL_DEPTH + 1);
    // the picture's well, the picture in it, its rim over it
    frame.fillStyle(palette.inkDeep, 0.92);
    frame.fillRect(g.picture.x, g.picture.y, g.picture.width, g.picture.height);
    const stage: PictureStage = {
      graphics: () => keep(scene.add.graphics(), TUTORIAL_DEPTH + 1),
      text: (x, y, line, style) =>
        void keep(
          scene.add
            .text(x, y, line, {
              fontFamily: CANVAS_FONT.body,
              fontSize: `${style.px}px`,
              color: toCss(style.color),
              letterSpacing: style.spacing ?? 0,
            })
            .setOrigin(style.origin[0], style.origin[1]),
          TUTORIAL_DEPTH + 2,
        ),
    };
    spec.card.picture(stage, g.picture);
    const over = keep(scene.add.graphics(), TUTORIAL_DEPTH + 2);
    drawWellRim(over, g.picture);
    drawRule(over, g.rule);
    // the button: its plate, its label, and a hit over both
    const plate = keep(scene.add.graphics(), TUTORIAL_DEPTH + 1);
    const label = keep(
      scene.add
        .text(g.button.x + g.button.width / 2, g.button.y + g.button.height / 2, spec.card.button, {
          fontFamily: CANVAS_FONT.body,
          fontSize: `${BUTTON_PX}px`,
          color: toCss(palette.interactable),
          letterSpacing: 1,
        })
        .setOrigin(0.5),
      TUTORIAL_DEPTH + 2,
    );
    const lit = (on: boolean) => {
      drawButton(plate, g.button, on);
      label.setColor(toCss(on ? palette.interactableBright : palette.interactable));
    };
    lit(false);
    const hit = scene.add
      .zone(g.button.x, g.button.y, g.button.width, g.button.height)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(TUTORIAL_DEPTH + 3)
      .setInteractive()
      .setName("tutorial-button");
    hit.on("pointerover", () => {
      lit(true);
      spec.hovered();
    });
    hit.on("pointerout", () => lit(false));
    // on the release, as every HUD button answers (FS-R82NV R28)
    hit.on("pointerup", () => spec.press());
    takers = dim ? [dim, hit] : [hit];
    if (!fade) return;
    for (const part of parts) part.setAlpha(0);
    scene.tweens.add({
      targets: parts,
      alpha: 1,
      duration: TUTORIAL_FADE_IN_MS,
    });
  };
  draw(true);
  return {
    relayout: () => {
      if (closing) return;
      takeDown();
      draw(false);
    },
    close: () => {
      if (closing) return;
      closing = true;
      // nothing takes input from now on: the screen is the world's again
      for (const taker of takers) taker.disableInteractive();
      scene.tweens.add({
        targets: parts,
        alpha: 0,
        duration: TUTORIAL_FADE_OUT_MS,
        onComplete: takeDown,
      });
    },
    destroy: takeDown,
  };
}

/** The picture well's rim: a brass hairline, a shadow along its inside top, and a bright tick at each corner. */
function drawWellRim(g: Phaser.GameObjects.Graphics, box: PictureBox): void {
  g.lineStyle(1, palette.inkDeep, 0.8);
  g.lineBetween(box.x + 1, box.y + 1.5, box.x + box.width - 1, box.y + 1.5);
  g.lineStyle(1, palette.frame, 0.6);
  g.strokeRect(box.x - 0.5, box.y - 0.5, box.width + 1, box.height + 1);
  g.lineStyle(1, palette.frameBright, 0.8);
  for (const [x, y, dx, dy] of [
    [box.x - 0.5, box.y - 0.5, 1, 1],
    [box.x + box.width + 0.5, box.y - 0.5, -1, 1],
    [box.x - 0.5, box.y + box.height + 0.5, 1, -1],
    [box.x + box.width + 0.5, box.y + box.height + 0.5, -1, -1],
  ]) {
    g.lineBetween(x, y, x + 6 * dx, y);
    g.lineBetween(x, y, x, y + 6 * dy);
  }
}

/** A brass hairline across the card with a small lozenge at its middle, the line broken round it. */
function drawRule(g: Phaser.GameObjects.Graphics, rule: TutorialCardLayout["rule"]): void {
  const mid = (rule.left + rule.right) / 2;
  const y = rule.y + 0.5;
  g.lineStyle(1, palette.frame, 0.55);
  g.lineBetween(rule.left, y, mid - 9, y);
  g.lineBetween(mid + 9, y, rule.right, y);
  g.fillStyle(palette.frame, 0.9);
  g.fillTriangle(mid - 5, y, mid, y - 4, mid + 5, y);
  g.fillTriangle(mid - 5, y, mid, y + 4, mid + 5, y);
  g.fillStyle(palette.frameBright, 0.8);
  g.fillCircle(mid, y, 1.2);
}

/**
 * The button's bevelled stone plate in a brass rim (design guideline "Buttons in the world"): lit along its
 * top, dark at its foot, a brass stud at each end; under the pointer its rim brightens and a brass glow
 * stands round it.
 */
function drawButton(g: Phaser.GameObjects.Graphics, r: FrameRect, hovered: boolean): void {
  const stone = mix(palette.hudPanel, palette.wall, 0.35);
  g.clear();
  if (hovered) {
    g.fillStyle(palette.frameBright, 0.08);
    g.fillRoundedRect(r.x - 5, r.y - 5, r.width + 10, r.height + 10, 8);
    g.fillStyle(palette.frameBright, 0.1);
    g.fillRoundedRect(r.x - 2, r.y - 2, r.width + 4, r.height + 4, 6);
  }
  g.fillStyle(palette.inkDeep, 0.6);
  g.fillRoundedRect(r.x, r.y + 2, r.width, r.height, 4);
  g.fillStyle(stone, 1);
  g.fillRoundedRect(r.x, r.y, r.width, r.height, 4);
  g.fillStyle(tint(stone, 0.06), 1);
  g.fillRoundedRect(r.x + 1, r.y + 1, r.width - 2, r.height / 2 - 1, 3);
  g.lineStyle(1, tint(stone, 0.2), 0.8);
  g.lineBetween(r.x + 4, r.y + 1.5, r.x + r.width - 4, r.y + 1.5);
  g.lineStyle(1, shade(stone, 0.5), 0.9);
  g.lineBetween(r.x + 4, r.y + r.height - 1.5, r.x + r.width - 4, r.y + r.height - 1.5);
  g.lineStyle(1, hovered ? palette.frameBright : palette.frame, hovered ? 1 : 0.85);
  g.strokeRoundedRect(r.x + 0.5, r.y + 0.5, r.width - 1, r.height - 1, 4);
  for (const x of [r.x + 8, r.x + r.width - 8]) {
    g.fillStyle(palette.frame, 1);
    g.fillCircle(x, r.y + r.height / 2, 2);
    g.fillStyle(palette.frameBright, 0.9);
    g.fillCircle(x - 0.5, r.y + r.height / 2 - 0.5, 0.9);
  }
}
