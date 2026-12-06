/**
 * The escape door card's canvas (FS-36KZS §G R38, R39): in each facing (a row), the back row of a
 * chamber in the masonry theme, its back wall's pieces at the height the run draws them (full on
 * the north and west, cut away on the south and east, where the door facing north or west is cut
 * away with its wall), and the door on the middle cell, drawn by
 * the run's own look (`escapeDoor.ts`) and fed as a broadcast would feed it (`escapeDoorCard.ts`):
 * locked, unlocked, open, and first seen unlocked, its unlock looping. Under reduced motion it plays
 * as the run does: the unlock swaps straight to the unlocked look. Before the arch's sheet is baked,
 * the door is the free-standing one, as in the run.
 */

import * as Phaser from "phaser";
import { preloadArt, registerArt, showArtFrame } from "@/render/art/phaser";
import type { ArtLibrary } from "@/render/art/library";
import { RESIDENT_ART } from "@/render/art/sceneArt";
import { prefersReducedMotion } from "@/render/effects/mist";
import { WORLD_PX_PER_TILE, worldDepth, worldToScreen, type Point } from "@/render/iso";
import { projectRect } from "@/render/iso/shapes";
import { EscapeDoorUnlocks, FREE_STANDING_SHEET, escapeDoorArt, escapeDoorDepth, type DoorFacing } from "@/render/world/escapeDoor";
import { pieceSprite } from "@/render/world/scene";
import { MASONRY_WALLS, planEdgeWalls, thicknessPx } from "@/render/world/walls";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { ESCAPE_DOOR_CARDS, ESCAPE_DOOR_FACINGS, cardFeed, chamberWall, type EscapeDoorCardState } from "./escapeDoorCard";

const T = WORLD_PX_PER_TILE;
/** The masonry wall's thickness, world px: the run's (`thicknessPx`). */
const THICKNESS = thicknessPx(MASONRY_WALLS);
/** A floor cell, world px. */
const CELL = 2 * T;
/** World px between one column and the next along (x, -y), and one row and the next along (x, y). */
const COLUMN = 220;
const ROW = 300;

export const ESCAPE_DOOR_SHEET = { width: 1440, height: 1120 } as const;

/** Which way the back wall lies from the door's cell, world: the facing's opposite. */
const WALL_SIDE: Record<DoorFacing, Point> = { s: { x: 0, y: -1 }, n: { x: 0, y: 1 }, e: { x: -1, y: 0 }, w: { x: 1, y: 0 } };

interface Card {
  state: EscapeDoorCardState;
  facing: DoorFacing;
  at: Point;
  sprite: Phaser.GameObjects.Sprite;
  unlocks: EscapeDoorUnlocks;
  cycle: number;
  drawn?: string;
}

export class EscapeDoorScene extends Phaser.Scene {
  private art!: ArtLibrary;
  private cards: Card[] = [];
  private startedAt = 0;

  constructor() {
    super("escape-door-sheet");
  }

  preload(): void {
    preloadArt(this, RESIDENT_ART);
  }

  create(): void {
    this.art = registerArt(this, RESIDENT_ART);
    this.cameras.main.setBackgroundColor(palette.mapBackground);
    const reducedMotion = prefersReducedMotion();
    const floor = this.add.graphics().setDepth(-1);
    const label = (at: Point, text: string, dx = 0, dy = 0) =>
      this.add
        .text(at.x + dx, at.y + dy, text, { fontFamily: CANVAS_FONT.body, fontSize: "12px", color: toCss(palette.hudLabel) })
        .setDepth(1000);

    ESCAPE_DOOR_FACINGS.forEach((facing, r) => {
      ESCAPE_DOOR_CARDS.forEach(({ state, name }, c) => {
        // the door's cell's centre
        const at = { x: c * COLUMN + r * ROW + CELL / 2, y: -c * COLUMN + r * ROW + CELL / 2 };
        this.layChamber(floor, at, facing);
        const sprite = this.add.sprite(0, 0, FREE_STANDING_SHEET);
        this.cards.push({ state, facing, at, sprite, unlocks: new EscapeDoorUnlocks({ reducedMotion }), cycle: -1 });
        const foot = worldToScreen(at.x, at.y);
        if (r === 0) label(foot, name, -40, -250);
        if (c === 0) label(foot, `Facing ${facing}`, -190, 0);
      });
    });
    const first = worldToScreen(0, 0);
    const last = worldToScreen(3 * COLUMN + 3 * ROW, -3 * COLUMN + 3 * ROW);
    this.cameras.main.centerOn((first.x + last.x) / 2, (first.y + last.y) / 2 - 60);
    this.startedAt = this.time.now;
  }

  /**
   * The chamber's back row and the row before it, in front of its back wall, and that wall's pieces
   * laid and sorted by the run's own wall plan (`planEdgeWalls`: a cut-away wall's by its front corner).
   */
  private layChamber(floor: Phaser.GameObjects.Graphics, at: Point, facing: DoorFacing): void {
    const wall = WALL_SIDE[facing];
    const alongX = wall.x === 0;
    // three cells along the wall, two deep from it
    const [w, h] = alongX ? [3 * CELL, 2 * CELL] : [2 * CELL, 3 * CELL];
    const x0 = alongX ? at.x - 1.5 * CELL : wall.x < 0 ? at.x - CELL / 2 : at.x - 1.5 * CELL;
    const y0 = alongX ? (wall.y < 0 ? at.y - CELL / 2 : at.y - 1.5 * CELL) : at.y - 1.5 * CELL;
    floor.fillStyle(palette.floor, 1);
    floor.fillPoints(projectRect(x0, y0, w, h) as Phaser.Math.Vector2[], true);
    const { pieces } = planEdgeWalls({ runs: [chamberWall(at, facing, THICKNESS)], posts: [] }, 7, MASONRY_WALLS, () => false);
    for (const piece of pieces) pieceSprite(this, this.art, piece);
  }

  update(time: number): void {
    const t = time - this.startedAt;
    const has = (sheet: string) => this.art.has(sheet);
    for (const card of this.cards) {
      const feed = cardFeed(card.state, t);
      // a new loop is a run afresh
      if (feed.cycle !== card.cycle) {
        card.unlocks.reset();
        card.cycle = feed.cycle;
      }
      const shown = card.unlocks.shown(`door-${card.state}-${card.facing}`, feed.look, true, t);
      const art = escapeDoorArt(shown, card.facing, has);
      // no sheet at all: the free-standing door's stand-in, as the art library draws a missing sheet
      const sheet = "placeholder" in art ? FREE_STANDING_SHEET : art.sheet;
      const query = "placeholder" in art ? { animation: feed.look } : { animation: art.animation, index: art.index };
      const key = `${sheet}/${query.animation}/${"index" in query ? query.index : 0}`;
      if (key === card.drawn) continue;
      card.drawn = key;
      showArtFrame(card.sprite, this.art, sheet, query);
      // at its feet, sorted as the run sorts it: in a cut-away wall, just over that wall's pieces
      const feet = worldToScreen(card.at.x, card.at.y);
      const sorted = escapeDoorDepth(card.at, card.facing, CELL, THICKNESS);
      card.sprite.setPosition(feet.x, feet.y).setDepth(worldDepth(sorted.at.x, sorted.at.y, sorted.layer));
    }
  }
}
