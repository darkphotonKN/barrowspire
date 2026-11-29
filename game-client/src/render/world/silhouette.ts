/**
 * The player's silhouette (FS-9PN7X §E.3, CONTEXT.md "Silhouette"): while a building exterior
 * stands between the player and the camera, a dim, tinted copy of the player's current body frame
 * shows through it, so they are never lost behind a closed building. It replaces the occluder fade
 * for buildings; trees and tall props still fade.
 *
 * It shows only where the covering pieces' own pixels are: a hidden render texture holds them,
 * redrawn each frame, and masks the copy, so the part of the player still in sight (a head over a
 * roof's eave) stays the player, not brass. The mask is WebGL's (a mask filter, `maskInView`);
 * under the canvas renderer there is none and the whole body is tinted, as before.
 *
 * A layered player figure (FS-4X983 R20) is copied whole and as one: its head layer's frame over
 * its body's, the two images in one container under the one mask (ADR-0057: share one mask), drawn
 * as the figure itself is (`drawAsOne`: one transform, the same nudge onto the backing px), so the
 * neck seam the figure closes stays closed in its silhouette. The container's draw is dimmed once,
 * as a whole (its filter camera's alpha), so where the layers meet the fill is never darker.
 *
 * The helper only draws. Who is copied (the player, never anyone else, §E.2) and which pieces
 * cover them (`covering`, while outside every building, §E.1, §E.5) are the scene's rules.
 */

import type Phaser from "phaser";
import { drawAsOne, type BackingCamera, type BodyLayer, type LayeredScene } from "@/render/viewport/layered";
import { maskInView, type MaskCamera, type Maskable } from "@/render/viewport/mask";
import { palette } from "@/utils/canvasPalette";

/**
 * The silhouette's fill: the player's own marker colour (brass, `palette.markerSelf`), so it reads
 * as "you, behind this" without opening the building. A flat fill of the body's shape, not a tint
 * over its colours, so it never reads as the body itself drawn through the wall.
 */
export const SILHOUETTE_TINT = palette.markerSelf;

/** Dim: the building stays the thing in front. */
export const SILHOUETTE_ALPHA = 0.45;

/**
 * Above the whole world band (every building piece sorts by `worldDepth`, ≥ 100 and well short
 * of this), under the light-map (135) so it is lit like the player it copies, and so under the
 * indoor blackout (500), the markers and the HUD.
 */
export const SILHOUETTE_DEPTH = 134;

/**
 * The mask's texture, around the body's drawn position (its feet): wide and tall enough for the
 * largest character frame baked (`char_wizard_base`, 194 × 170, anchor 0.43, 0.75) with room over.
 */
export const SILHOUETTE_MASK = { width: 320, height: 320, above: 240 } as const;

/** A container a body sits in: only its offset is read (characters are never scaled or turned). */
interface Parent {
  x: number;
  y: number;
  parentContainer: Parent | null;
}

/** The slice of a body sprite the silhouette copies. */
export interface SilhouetteBody {
  texture: { key: string };
  frame: { name: string | number };
  x: number;
  y: number;
  originX: number;
  originY: number;
  scaleX: number;
  scaleY: number;
  flipX: boolean;
  parentContainer: Parent | null;
}

/** Phaser 4's `TintModes.FILL`: the tint replaces the frame's colours, its alpha kept. */
const TINT_FILL = 1;

/** One layer's copy: a body or head frame, filled; placed and drawn as `drawAsOne` reads it. */
interface SilhouetteImage extends BodyLayer {
  setTexture(key: string, frame?: string | number): this;
  setPosition(x: number, y: number): this;
  setOrigin(x: number, y: number): this;
  setScale(x: number, y: number): this;
  setFlipX(flip: boolean): this;
  setTint(color: number): this;
  setTintMode(mode: number): this;
  setVisible(visible: boolean): this;
  destroy(): void;
}

/** A copy as the scene makes it: a game object, so the container can hold it. */
type Copy = SilhouetteImage & Phaser.GameObjects.GameObject;

/** The container the copies stand in: masked, dimmed and sorted as one. */
interface SilhouetteGroup extends Maskable {
  /** Phaser 4's filter camera: what the masked whole is drawn out through, at its alpha. */
  readonly filterCamera?: { setOrigin(x: number, y?: number): unknown; setAlpha(alpha: number): unknown } | null;
  setDepth(depth: number): this;
  setAlpha(alpha: number): this;
  destroy(): void;
}

/** A drawn piece covering the player: a building part, drawn into the mask where it stands. */
export interface SilhouetteCover {
  x: number;
  y: number;
  visible: boolean;
}

interface MaskTexture {
  setOrigin(x: number, y: number): this;
  setPosition(x: number, y: number): this;
  setVisible(visible: boolean): this;
  clear(): this;
  /** Phaser 4: the entry drawn offset by (`x`, `y`) from where it stands, once `render` runs. */
  draw(entry: SilhouetteCover, x: number, y: number): this;
  render(): unknown;
  destroy(): void;
}

/** The slice of a Phaser scene the silhouette draws with. */
export interface SilhouetteScene extends LayeredScene {
  add: {
    image(x: number, y: number, texture: string): Copy;
    container(x: number, y: number, children: Phaser.GameObjects.GameObject[]): SilhouetteGroup;
    renderTexture(x: number, y: number, width: number, height: number): MaskTexture;
  };
  cameras: { main: MaskCamera & BackingCamera };
}

/** Phaser's always-present blank texture: what the image holds before it copies a body. */
const BLANK = "__DEFAULT";

export class Silhouette {
  private readonly image: Copy;
  /** A layered figure's head, copied over the body's image; hidden for a whole-figure look. */
  private readonly headImage: Copy;
  private readonly group: SilhouetteGroup;
  /** The covering pieces, drawn afresh each frame; never on screen itself, only as the mask. */
  private readonly mask: MaskTexture;

  constructor(scene: SilhouetteScene) {
    const { width, height } = SILHOUETTE_MASK;
    this.mask = scene.add.renderTexture(0, 0, width, height).setOrigin(0, 0).setVisible(false);
    const fill = () =>
      scene.add.image(0, 0, BLANK).setTint(SILHOUETTE_TINT).setTintMode(TINT_FILL).setVisible(false);
    this.image = fill();
    this.headImage = fill();
    this.group = scene.add.container(0, 0, [this.image, this.headImage]).setDepth(SILHOUETTE_DEPTH);
    const masked = maskInView(this.group, this.mask, scene.cameras.main);
    // dimmed as the masked whole is drawn out; under the canvas renderer (no filters) each copy is
    if (masked && this.group.filterCamera) this.group.filterCamera.setAlpha(SILHOUETTE_ALPHA);
    else this.group.setAlpha(SILHOUETTE_ALPHA);
    drawAsOne(scene, this.image, this.headImage);
  }

  /**
   * Once a frame: while any piece is `covering` the player, copy `body`'s current frame onto its
   * drawn position and show it where those pieces are; otherwise (or with no body: not spawned,
   * dead, gone) hide. `head`, a layered figure's head layer as drawn, is copied over the body.
   */
  update(body: SilhouetteBody | null, covering: readonly SilhouetteCover[], head?: SilhouetteBody): void {
    if (!body || covering.length === 0) {
      this.image.setVisible(false);
      this.headImage.setVisible(false);
      return;
    }
    const { x, y } = copy(this.image, body);
    if (head) copy(this.headImage, head);
    else this.headImage.setVisible(false);
    this.cover(x, y, covering);
  }

  /** Redraws the mask around the body's feet at (`x`, `y`) from the pieces covering it. */
  private cover(x: number, y: number, covering: readonly SilhouetteCover[]): void {
    const left = x - SILHOUETTE_MASK.width / 2;
    const top = y - SILHOUETTE_MASK.above;
    this.mask.setPosition(left, top).clear();
    // offset from where each piece stands to its place in the texture
    for (const piece of covering) if (piece.visible) this.mask.draw(piece, -left, -top);
    this.mask.render();
  }

  destroy(): void {
    // its copies with it, and with the body copy `drawAsOne` stops
    this.group.destroy();
    this.mask.destroy();
  }
}

/** `sprite`'s current frame onto `image` where it is drawn; that drawn position (its feet). */
function copy(image: SilhouetteImage, sprite: SilhouetteBody): { x: number; y: number } {
  let x = sprite.x;
  let y = sprite.y;
  for (let p = sprite.parentContainer; p; p = p.parentContainer) {
    x += p.x;
    y += p.y;
  }
  image
    .setTexture(sprite.texture.key, sprite.frame.name)
    .setPosition(x, y)
    .setOrigin(sprite.originX, sprite.originY)
    .setScale(sprite.scaleX, sprite.scaleY)
    .setFlipX(sprite.flipX)
    .setVisible(true);
  return { x, y };
}
