/**
 * The quest complete banner, drawn (FS-VHYYH R57; owner, 2026-12-11, at the browser check): a dark
 * ribbon across the top centre of the screen, its ends fading into the world, edged above and below by a
 * double brass rule with a bright-brass lozenge at its middle and a brass one at each end of its core;
 * "QUEST COMPLETE" in letter-spaced body-serif caps in the HUD's bright brass over a faint brass glow,
 * and the quest's name under it in vellum. It is the arrival card's family (FS-PQ2TW: heading, rule and
 * line in the body serif, the blackletter bound keeping Pirata One off the HUD), drawn on the UI scene
 * in its own small band over the HUD and under every window.
 *
 * It settles in from just above, faded and a touch small; stands; fades; and goes. A player who asked for
 * less motion sees it only fade. It takes no input. Its place, measure and timing are `questBannerModel.ts`.
 */

import type Phaser from "phaser";
import { prefersReducedMotion } from "@/render/effects/mist";
import { crispen, viewport } from "@/render/viewport";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import type { CardView } from "./arrivalCard";
import { QUEST_BANNER, questBannerPlate, type BannerPlate, type ShownBanner } from "./questBannerModel";

/** What of the UI scene the banner is drawn and timed with. A `Phaser.Scene` is one. */
export interface QuestBannerStage {
  add: Pick<Phaser.GameObjects.GameObjectFactory, "container" | "text" | "graphics">;
  tweens: Pick<Phaser.Tweens.TweenManager, "add">;
  time: Pick<Phaser.Time.Clock, "delayedCall">;
}

export interface QuestBannerOptions {
  /** What the banner centres on: the logical view, unless a host draws on a canvas of its own. */
  view?: CardView;
  /** Whether the player asked for less motion: a fade alone. */
  reducedMotion?: () => boolean;
}

/** The ribbon's ground: the HUD's deepest panel, this strong across its core. */
const PLATE_ALPHA = 0.82;
/** Strips each fading end is laid in. */
const FADE_STEPS = 24;
/** The rules: the outer line's strength, and the inner hairline's, `RULE_GAP` px inside it. */
const RULE_ALPHA = 0.95;
const HAIRLINE_ALPHA = 0.35;
const RULE_GAP = 3;
/** The lozenges' half sizes: the bright one at each rule's middle, the brass ones at its core's ends. */
const MID_LOZENGE = 5;
const END_LOZENGE = 3;
/** The glow behind the title: many rings of very faint brass, so they pool toward its middle with no edge. */
const GLOW_RINGS = 16;
const GLOW_ALPHA = 0.018;
/** The short rule between the title and the name: its half length and its strength at the middle. */
const DIVIDER_HALF = 84;
const DIVIDER_ALPHA = 0.7;
/** The name's shadow: a soft dark under its letters. */
const NAME_SHADOW = { offsetY: 2, blur: 4 } as const;
/** The title's glow: its own brass, blurred round its letters. */
const TITLE_GLOW_BLUR = 8;

/** A lozenge (a diamond) at (x, y), `half` px from its middle to each point: two triangles. */
function diamond(g: Phaser.GameObjects.Graphics, x: number, y: number, half: number): void {
  g.fillTriangle(x - half, y, x, y - half, x + half, y);
  g.fillTriangle(x - half, y, x, y + half, x + half, y);
}

/** A lozenge in `colour` on a 1 px dark edge, so it reads off the rule it sits on. */
function lozenge(g: Phaser.GameObjects.Graphics, x: number, y: number, half: number, colour: number): void {
  g.fillStyle(palette.markerStroke, 1);
  diamond(g, x, y, half + 1);
  g.fillStyle(colour, 1);
  diamond(g, x, y, half);
}

/**
 * A band `height` px high at `y` across the plate: solid across the core at `alpha`, fading to nothing
 * over each end, laid in strips so both renderers draw it alike (never the WebGL-only gradient fill).
 */
function band(g: Phaser.GameObjects.Graphics, plate: BannerPlate, y: number, height: number, colour: number, alpha: number): void {
  const half = plate.core / 2;
  g.fillStyle(colour, alpha);
  g.fillRect(-half, y, plate.core, height);
  const step = QUEST_BANNER.fadeX / FADE_STEPS;
  for (let i = 0; i < FADE_STEPS; i++) {
    const fall = 1 - (i + 0.5) / FADE_STEPS;
    g.fillStyle(colour, alpha * fall * fall);
    g.fillRect(half + i * step, y, step, height);
    g.fillRect(-half - (i + 1) * step, y, step, height);
  }
}

/** The ribbon: its ground, its double rules top and foot, and their lozenges. */
function paintPlate(g: Phaser.GameObjects.Graphics, plate: BannerPlate): void {
  const H = QUEST_BANNER.height;
  g.clear();
  band(g, plate, 0, H, palette.hudPanelDeep, PLATE_ALPHA);
  for (const [y, inward] of [
    [0, 1],
    [H - 1, -1],
  ] as const) {
    band(g, plate, y, 1, palette.frame, RULE_ALPHA);
    band(g, plate, y + inward * RULE_GAP, 1, palette.frame, HAIRLINE_ALPHA);
    lozenge(g, 0, y + 0.5, MID_LOZENGE, palette.frameBright);
    lozenge(g, -plate.core / 2, y + 0.5, END_LOZENGE, palette.frame);
    lozenge(g, plate.core / 2, y + 0.5, END_LOZENGE, palette.frame);
  }
}

/** The faint brass pool behind the title, as wide as it and a little more, and the short rule under it. */
function paintGlow(g: Phaser.GameObjects.Graphics, titleWidth: number): void {
  g.clear();
  for (let i = 0; i < GLOW_RINGS; i++) {
    const k = Math.sqrt(1 - i / GLOW_RINGS);
    g.fillStyle(palette.frame, GLOW_ALPHA);
    g.fillEllipse(0, QUEST_BANNER.titleY, (titleWidth + 120) * k, 56 * k);
  }
  // the short rule between the title and the name, brightest at its middle and fading out each way
  const steps = 14;
  const step = DIVIDER_HALF / steps;
  for (let i = 0; i < steps; i++) {
    const fall = 1 - i / steps;
    g.fillStyle(palette.frame, DIVIDER_ALPHA * fall);
    g.fillRect(i * step, QUEST_BANNER.dividerY, step, 1);
    g.fillRect(-(i + 1) * step, QUEST_BANNER.dividerY, step, 1);
  }
  lozenge(g, 0, QUEST_BANNER.dividerY + 0.5, END_LOZENGE, palette.frame);
}

/**
 * Draws the banner of quest `name` on `stage`, entering now; `gone` is told once it has left on its own.
 */
export function drawQuestBanner(
  stage: QuestBannerStage,
  name: string,
  gone: () => void,
  options: QuestBannerOptions = {},
): ShownBanner {
  const B = QUEST_BANNER;
  const view = options.view ?? viewport;
  const reduced = (options.reducedMotion ?? (() => prefersReducedMotion()))();

  const glow = stage.add.graphics();
  const plate = stage.add.graphics();
  const title = stage.add.text(0, B.titleY, B.title, {
    fontFamily: CANVAS_FONT.body,
    fontSize: `${B.titlePx}px`,
    color: toCss(palette.frameBright),
    letterSpacing: B.titleSpacing,
  });
  // the letter spacing trails the last letter too: half of it back keeps the caps on the middle
  title.setOrigin(0.5).setX(B.titleSpacing / 2);
  title.setShadow(0, 0, toCss(palette.frame), TITLE_GLOW_BLUR, false, true);
  const words = stage.add.text(0, B.nameY, name, {
    fontFamily: CANVAS_FONT.body,
    fontSize: `${B.namePx}px`,
    color: toCss(palette.hudText),
  });
  words.setOrigin(0.5);
  words.setShadow(0, NAME_SHADOW.offsetY, toCss(palette.loreShadow), NAME_SHADOW.blur, false, true);

  const wordsWidth = () => Math.max(title.width, words.width);
  paintPlate(plate, questBannerPlate(view, wordsWidth()));
  paintGlow(glow, title.width);

  const banner = stage.add.container(view.centerX, B.top, [plate, glow, title, words]);
  banner.setScrollFactor(0).setDepth(B.depth).setAlpha(0);
  if (!reduced) banner.setScale(B.enterScale).setY(B.top - B.enterDrop);

  const tweens: { remove(): unknown }[] = [];
  tweens.push(
    stage.tweens.add({
      targets: banner,
      alpha: 1,
      ...(reduced ? {} : { scale: 1, y: B.top }),
      duration: B.enterMs,
      ease: "Cubic.easeOut",
    }),
  );
  const hold = stage.time.delayedCall(B.enterMs + B.holdMs, () => {
    tweens.push(
      stage.tweens.add({
        targets: banner,
        alpha: 0,
        duration: B.leaveMs,
        ease: "Sine.easeIn",
        onComplete: () => {
          banner.destroy();
          gone();
        },
      }),
    );
  });

  return {
    takeDown: () => {
      hold.remove(false);
      tweens.forEach((t) => t.remove());
      banner.destroy();
    },
    relayout: () => {
      banner.setX(view.centerX);
      paintPlate(plate, questBannerPlate(view, wordsWidth()));
      crispen([title, words]);
    },
  };
}
