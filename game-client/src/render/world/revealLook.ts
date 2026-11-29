/**
 * The reveal key's look (FS-0CQS4 §F R35): a thin outline in the palette's interactable amber round each
 * outlined thing's drawn shape, round its cells for a barrier, and a small ring on the floor for one
 * drawn with no sprite (a draught's flask, a door's placeholder slab). No new art: a sprite's outline is
 * its own frame copied four times under it, filled amber and nudged a pixel each way, so only the rim
 * shows past the sprite (the silhouette's fill, `silhouette.ts`); the cells and rings are strokes.
 *
 * What is outlined is `scenes/revealTargets.ts`'s, and the scene resolves each target to its shape; this
 * only draws, so the look swaps without touching the logic. It drives the scene through
 * {@link RevealStage}, so it is tested without a canvas.
 */

import { worldToScreen, type Point } from "@/render/iso/projection";
import type { CellState } from "@/types/gameState";
import { palette } from "@/utils/canvasPalette";

/** The outline's colour: amber means interactable (docs/design-guideline.md "Gameplay accent"). */
export const REVEAL_TINT = palette.interactable;

/** How far, in world-camera px, each copy sits off its sprite: the rim's width. Thin (R35). */
export const REVEAL_OUTLINE_PX = 1;

/** The cells' and rings' stroke width, world-camera px. */
export const REVEAL_LINE_WIDTH = 1;

/**
 * The strokes' depth: over the whole world band, so a barrier's cells show at the foot of its wall or
 * bars; under the light-map (135), lit like what they ring, and the silhouette (134).
 */
export const REVEAL_STROKE_DEPTH = 133;

/** How far under its sprite a copy sorts: below one sub-layer of an object (`worldDepth`'s `PER_LAYER`). */
const UNDER = 1e-6;

/** A ring's size on screen: the floor's diamond about a prop's feet. */
const RING = { width: 40, height: 20 } as const;

/** The four nudges of a sprite's copies. */
const NUDGES: readonly Point[] = [
  { x: REVEAL_OUTLINE_PX, y: 0 },
  { x: -REVEAL_OUTLINE_PX, y: 0 },
  { x: 0, y: REVEAL_OUTLINE_PX },
  { x: 0, y: -REVEAL_OUTLINE_PX },
];

/** Phaser 4's `TintModes.FILL`: the tint replaces the frame's colours, its alpha kept. */
const TINT_FILL = 1;

/** A container a sprite sits in: its offset and depth are read. */
interface Parent {
  x: number;
  y: number;
  depth: number;
  parentContainer: Parent | null;
}

/** The slice of a drawn sprite an outline copies. */
export interface RevealSprite {
  texture: { key: string };
  frame: { name: string | number };
  x: number;
  y: number;
  originX: number;
  originY: number;
  scaleX: number;
  scaleY: number;
  flipX: boolean;
  depth: number;
  visible: boolean;
  parentContainer: Parent | null;
}

/** What one target is outlined round: its drawn sprites, its cells, or a ring at a world point. */
export type RevealShape =
  | { readonly sprites: readonly RevealSprite[] }
  | { readonly cells: readonly CellState[]; readonly cell: number }
  | { readonly ring: Point };

/** An outline copy, as the scene makes it. */
export interface RevealImage {
  setTexture(key: string, frame?: string | number): this;
  setPosition(x: number, y: number): this;
  setOrigin(x: number, y: number): this;
  setScale(x: number, y: number): this;
  setFlipX(flip: boolean): this;
  setDepth(depth: number): this;
  setTint(color: number): this;
  setTintMode(mode: number): this;
  setVisible(visible: boolean): this;
  destroy(): void;
}

/** The strokes, as the scene makes them. */
export interface RevealStrokes {
  clear(): this;
  lineStyle(width: number, color: number, alpha?: number): this;
  lineBetween(x1: number, y1: number, x2: number, y2: number): this;
  strokeEllipse(x: number, y: number, width: number, height: number): this;
  setDepth(depth: number): this;
  setVisible(visible: boolean): this;
  destroy(): void;
}

/** What the look asks of the scene. */
export interface RevealStage {
  image(): RevealImage;
  strokes(): RevealStrokes;
}

/** The world-px edges round a set of cells: each cell's sides that no other cell of the set shares. */
export function cellOutline(cells: readonly CellState[], cell: number): [Point, Point][] {
  const has = new Set(cells.map((c) => `${c.x},${c.y}`));
  const edges: [Point, Point][] = [];
  for (const { x, y } of cells) {
    const [x0, y0, x1, y1] = [x * cell, y * cell, (x + 1) * cell, (y + 1) * cell];
    if (!has.has(`${x},${y - 1}`)) edges.push([{ x: x0, y: y0 }, { x: x1, y: y0 }]);
    if (!has.has(`${x},${y + 1}`)) edges.push([{ x: x0, y: y1 }, { x: x1, y: y1 }]);
    if (!has.has(`${x - 1},${y}`)) edges.push([{ x: x0, y: y0 }, { x: x0, y: y1 }]);
    if (!has.has(`${x + 1},${y}`)) edges.push([{ x: x1, y: y0 }, { x: x1, y: y1 }]);
  }
  return edges;
}

/**
 * The outlines on the canvas: {@link show} draws exactly the shapes given, once a frame while the key is
 * held, reusing its copies; {@link hide} takes them off without destroying anything.
 */
export class RevealOutlines {
  private readonly copies: RevealImage[] = [];
  private shown = 0;
  private lines?: RevealStrokes;

  constructor(private readonly stage: RevealStage) {}

  /** Outline `shapes`, and nothing else: a sprite hidden this frame (elsewhere, in the fog) is left bare. */
  show(shapes: readonly RevealShape[]): void {
    let used = 0;
    const lines = this.strokes().clear().lineStyle(REVEAL_LINE_WIDTH, REVEAL_TINT, 1);
    for (const shape of shapes) {
      if ("sprites" in shape) {
        for (const sprite of shape.sprites) {
          if (!sprite.visible) continue;
          for (const nudge of NUDGES) this.copy(used++, sprite, nudge);
        }
      } else if ("cells" in shape) {
        for (const [a, b] of cellOutline(shape.cells, shape.cell)) {
          const [p, q] = [worldToScreen(a.x, a.y), worldToScreen(b.x, b.y)];
          lines.lineBetween(p.x, p.y, q.x, q.y);
        }
      } else {
        const at = worldToScreen(shape.ring.x, shape.ring.y);
        lines.strokeEllipse(at.x, at.y, RING.width, RING.height);
      }
    }
    lines.setVisible(true);
    for (let i = used; i < this.shown; i++) this.copies[i].setVisible(false);
    this.shown = used;
  }

  /** Take every outline off; the copies are kept for the next hold. */
  hide(): void {
    for (let i = 0; i < this.shown; i++) this.copies[i].setVisible(false);
    this.shown = 0;
    this.lines?.clear().setVisible(false);
  }

  /** Destroy every outline and forget it. */
  clear(): void {
    for (const c of this.copies) c.destroy();
    this.lines?.destroy();
    this.forget();
  }

  /** Forget every outline without touching it: the scene has already destroyed its objects. */
  forget(): void {
    this.copies.length = 0;
    this.shown = 0;
    this.lines = undefined;
  }

  private strokes(): RevealStrokes {
    this.lines ??= this.stage.strokes().setDepth(REVEAL_STROKE_DEPTH);
    return this.lines;
  }

  /** Copy `i`, made on first use, onto `sprite`'s frame and drawn place, nudged, just under it. */
  private copy(i: number, sprite: RevealSprite, nudge: Point): void {
    let image = this.copies[i];
    if (!image) {
      image = this.stage.image().setTint(REVEAL_TINT).setTintMode(TINT_FILL);
      this.copies[i] = image;
    }
    let { x, y, depth } = sprite;
    for (let p = sprite.parentContainer; p; p = p.parentContainer) {
      x += p.x;
      y += p.y;
      depth = p.depth;
    }
    image
      .setTexture(sprite.texture.key, sprite.frame.name)
      .setPosition(x + nudge.x, y + nudge.y)
      .setOrigin(sprite.originX, sprite.originY)
      .setScale(sprite.scaleX, sprite.scaleY)
      .setFlipX(sprite.flipX)
      .setDepth(depth - UNDER)
      .setVisible(true);
  }
}
