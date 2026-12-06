/**
 * The mystery wall card's canvas (FS-36KZS §F R37): four lengths of a tower room's back wall in
 * the masonry theme, the middle two pieces of each a mystery wall, drawn by the run's own look and
 * stage (`mysteryWall.ts`, `mysteryWallStage.ts`) and fed as a broadcast would feed it
 * (`mysteryWallCard.ts`): shut, detected, worked and opening, looping. Under reduced motion it
 * plays as the run does: no dust, no sink.
 */

import * as Phaser from "phaser";
import { preloadArt, registerArt } from "@/render/art/phaser";
import type { ArtLibrary } from "@/render/art/library";
import { RESIDENT_ART } from "@/render/art/sceneArt";
import { prefersReducedMotion } from "@/render/effects/mist";
import { WORLD_PX_PER_TILE, worldToScreen } from "@/render/iso/projection";
import { projectRect } from "@/render/iso/shapes";
import { MysteryWallSet } from "@/render/world/mysteryWall";
import { phaserMysteryWallStage } from "@/render/world/mysteryWallStage";
import { pieceSprite } from "@/render/world/scene";
import { MASONRY_WALLS, type WallPiece } from "@/render/world/walls";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { MYSTERY_WALL_CARDS, cardFeed, type MysteryWallCardState } from "./mysteryWallCard";

const T = WORLD_PX_PER_TILE;
/** Wall pieces in each card's length of wall, and which of them are the mystery wall. */
const PIECES = 4;
const SECTION = [1, 2];
/** World px between one card and the next along (x, -y): a screen row. */
const STEP = 180;
/** World px of floor in front of the wall. */
const FLOOR = 2 * T;

export const MYSTERY_WALL_SHEET = { width: 1120, height: 330 } as const;

interface Card {
  state: MysteryWallCardState;
  look: MysteryWallSet<Phaser.GameObjects.Sprite, WallPiece>;
  section: WallPiece[];
  standing: Phaser.GameObjects.Sprite[];
  cycle: number;
}

export class MysteryWallScene extends Phaser.Scene {
  private art!: ArtLibrary;
  private cards: Card[] = [];
  private startedAt = 0;

  constructor() {
    super("mystery-wall-sheet");
  }

  preload(): void {
    preloadArt(this, RESIDENT_ART);
  }

  create(): void {
    this.art = registerArt(this, RESIDENT_ART);
    this.cameras.main.setBackgroundColor(palette.mapBackground);
    const stage = phaserMysteryWallStage(this, () => this.art);
    const reducedMotion = prefersReducedMotion();
    const floor = this.add.graphics().setDepth(-1);
    this.cards = MYSTERY_WALL_CARDS.map(({ state, name }, i) => {
      const x0 = i * STEP;
      const y0 = -i * STEP;
      // the room's floor in front of the wall, and the wall's foot along y0
      floor.fillStyle(palette.floor, 1);
      floor.fillPoints(projectRect(x0, y0, PIECES * T, FLOOR) as Phaser.Math.Vector2[], true);
      const pieces: WallPiece[] = Array.from({ length: PIECES }, (_, k) => {
        const at = { x: x0 + (k + 0.5) * T, y: y0 - 4 };
        return {
          wallId: `card-${state}`,
          sheet: `${MASONRY_WALLS.prefix}wall_back_plain_x`,
          height: "back",
          index: k,
          axis: "x",
          at,
          keep: 1,
          depthAt: { x: at.x, y: y0 },
        };
      });
      const sprites = pieces.map((p) => pieceSprite(this, this.art, p));
      const label = worldToScreen(x0, y0 + FLOOR);
      this.add
        .text(label.x - 40, label.y + 14, name, { fontFamily: CANVAS_FONT.body, fontSize: "12px", color: toCss(palette.hudLabel) })
        .setDepth(1000);
      return {
        state,
        look: new MysteryWallSet(stage, { reducedMotion }),
        section: SECTION.map((k) => pieces[k]),
        standing: SECTION.map((k) => sprites[k]),
        cycle: -1,
      };
    });
    const first = worldToScreen(0, 0);
    const last = worldToScreen((MYSTERY_WALL_CARDS.length - 1) * STEP + PIECES * T, -(MYSTERY_WALL_CARDS.length - 1) * STEP);
    this.cameras.main.centerOn((first.x + last.x) / 2, (first.y + last.y) / 2 - 40);
    this.startedAt = this.time.now;
  }

  update(time: number, delta: number): void {
    for (const card of this.cards) {
      const feed = cardFeed(card.state, time - this.startedAt);
      // a new loop is a wall found afresh
      if (feed.cycle !== card.cycle) {
        card.look.clear();
        card.cycle = feed.cycle;
      }
      const id = `mystery-${card.state}`;
      card.look.sync(
        feed.listed ? [{ entityId: id, open: feed.open, faces: card.section }] : [],
        feed.worked ? { entityId: id, ...feed.worked } : undefined,
      );
      card.look.step(delta);
      for (const sprite of card.standing) sprite.setVisible(feed.wallStands);
    }
  }
}
