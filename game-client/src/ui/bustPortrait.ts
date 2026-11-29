/**
 * A medallion bust on a scene: head and shoulders cut from a standing figure's frame (`bust.ts`),
 * scaled into a circle and masked to it. The NPC dialogue card and the party frames (FS-R82NV R34)
 * both draw theirs through this, so the two crops never drift apart.
 *
 * A party bust is a player's ({@link figureBust}, FS-4X983 R33): its figure's layers, body and head,
 * drawn into the bust's own texture, so the bust holds no frame of any atlas, scene-scoped or not
 * (ADR-0059 Decision 5), and {@link freeBust} lets that texture go with the bust.
 */

import type Phaser from "phaser";
import { palette } from "@/utils/canvasPalette";
import { maskInView } from "@/render/viewport/mask";
import { maskTextureKey } from "@/render/art/library";
import { recolourPixels, type LayerRecolour } from "@/render/art/recolour";
import { bustCrop, bustSize, type Bounds } from "./bust";

/** The frame to cut a bust from. */
export interface Portrait {
  texture: string;
  frame: string | number;
  /**
   * A figure layer's skin and hair (FS-4X983 §C): a {@link figureBust} draws the layer recoloured by
   * its page's mask, where the mask is in (the WebGL renderer's); without one, as baked.
   */
  recolour?: LayerRecolour;
}

/** The scene slice a bust draws with; without textures there is nothing to cut. */
export type BustStage = Pick<Phaser.Scene, "add"> &
  Partial<Pick<Phaser.Scene, "make" | "textures" | "cameras">>;

export interface MaskedBust {
  image: Phaser.GameObjects.Image;
  /** Lives outside any container: its owner destroys it with the image. */
  mask?: Phaser.GameObjects.Graphics;
  /** The bust's own texture's key, a {@link figureBust}'s: removed with it by {@link freeBust}. */
  texture?: string;
}

interface Figure {
  bounds: Bounds;
  /** The middle of the opaque pixels across the bust's rows. */
  centreX: number;
}

const figureCache = new Map<string, Figure | undefined>();

/** Where the figure is in its frame, read once from the frame's pixels and remembered. */
function figureOf(
  scene: Phaser.Scene,
  texture: string,
  frameName: string | number,
): Figure | undefined {
  const cacheKey = `${texture}:${frameName}`;
  if (figureCache.has(cacheKey)) return figureCache.get(cacheKey);

  let figure: Figure | undefined;
  const frame = scene.textures.getFrame(texture, frameName);
  // not loaded (yet): asked again next time, not remembered as blank. A scene-scoped page may be
  // missing once, a failed download, and there the next time it is entered (FS-C4JWH)
  if (!frame) return undefined;
  const image = frame.source.image as CanvasImageSource | undefined;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (image && ctx) {
    // the whole frame, so the bounds are in its px: a trimmed frame's cut (FS-HF0WW) is put
    // back at its offset, which is 0, 0 on a whole frame; a crop reads the same px (`setCrop`)
    const w = (canvas.width = frame.realWidth);
    const h = (canvas.height = frame.realHeight);
    const [cw, ch] = [frame.cutWidth, frame.cutHeight];
    ctx.drawImage(
      image,
      frame.cutX,
      frame.cutY,
      cw,
      ch,
      frame.x,
      frame.y,
      cw,
      ch,
    );
    const { data } = ctx.getImageData(0, 0, w, h);
    const solid = (x: number, y: number) => data[(y * w + x) * 4 + 3] > 40;

    let left = w,
      top = h,
      right = 0,
      bottom = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!solid(x, y)) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x + 1);
        bottom = Math.max(bottom, y + 1);
      }
    }
    if (right > left) {
      const bounds = { left, top, right, bottom };
      let sum = 0,
        count = 0;
      for (let y = top; y < Math.min(h, top + bustSize(bounds)); y++) {
        for (let x = left; x < right; x++) {
          if (!solid(x, y)) continue;
          sum += x;
          count++;
        }
      }
      figure = { bounds, centreX: sum / count };
    }
  }
  figureCache.set(cacheKey, figure);
  return figure;
}

function bustImage(
  scene: BustStage,
  portrait: Portrait,
  mx: number,
  my: number,
  r: number,
): Phaser.GameObjects.Image | undefined {
  if (!scene.textures) return undefined;
  const frame = scene.textures.getFrame(portrait.texture, portrait.frame);
  const figure = figureOf(
    scene as Phaser.Scene,
    portrait.texture,
    portrait.frame,
  );
  if (!frame || !figure) return undefined;
  const crop = bustCrop(figure.bounds, figure.centreX, frame.realWidth);
  const scale = (r * 2) / crop.size;
  // Placed by the figure's centre, not the crop's edge: a figure near its frame's edge has
  // its crop clamped, and would otherwise sit off-centre in the ring.
  return scene.add
    .image(
      mx - figure.centreX * scale,
      my - r - crop.y * scale,
      portrait.texture,
      portrait.frame,
    )
    .setOrigin(0, 0)
    .setCrop(crop.x, crop.y, crop.size, crop.size)
    .setScale(scale);
}

/**
 * The bust in a circle of radius `r` centred on (mx, my), masked to `r - 1`, camera-fixed. None
 * when the frame is missing or blank: the caller's medallion stays an empty disc.
 */
export function maskedBust(
  scene: BustStage,
  portrait: Portrait,
  mx: number,
  my: number,
  r: number,
): MaskedBust | undefined {
  const image = bustImage(scene, portrait, mx, my, r);
  if (!image) return undefined;
  if (!scene.make || !scene.cameras) return { image };
  const mask = scene.make.graphics({}, false).setScrollFactor(0);
  // a mask reads only the shape's alpha: its fill is never drawn, so any token will do. Phaser 4's
  // mask filter draws the disc unmultisampled, so its edge is hard where 3.90's was smoothed
  // (I-ADR0057-2 Answer, review fix round 2: left for Nick in I-ADR0057-5)
  mask.fillStyle(palette.hudText);
  mask.fillCircle(mx, my, r - 1);
  maskInView(image, mask, scene.cameras.main);
  return { image, mask };
}

/** Each {@link figureBust}'s own texture is named apart, so a freed key is never drawn again. */
let ownedBusts = 0;

/** The frame a bust's own texture holds: the canvas whole. */
const WHOLE = "__BASE";

/** The slice of Phaser's texture manager a figure bust draws its own texture through. */
type BustTextures = Pick<Phaser.Textures.TextureManager, "getFrame" | "addCanvas" | "remove" | "exists" | "get">;

/**
 * A player's bust (FS-4X983 R33): `layers` (the body's frame, then the head's, each the same frame
 * box) drawn in that order into a canvas of the whole frame's size, the bust's own texture, and the
 * bust cut from it as {@link maskedBust} cuts one. None when a layer's frame is not loaded, or
 * there is nothing to cut.
 */
export function figureBust(
  scene: BustStage,
  layers: readonly Portrait[],
  mx: number,
  my: number,
  r: number,
): MaskedBust | undefined {
  const textures = scene.textures as BustTextures | undefined;
  if (!textures || layers.length === 0) return undefined;
  const frames = layers.map((l) => textures.getFrame(l.texture, l.frame));
  if (frames.some((f) => !f)) return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = frames[0]!.realWidth;
  canvas.height = frames[0]!.realHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  // each cut back at its trim offset in the whole frame, the head over the body (R19), recoloured
  ;(frames as Phaser.Textures.Frame[]).forEach((f, i) => {
    const cut = recolouredCut(textures, layers[i], f) ?? (f.source.image as CanvasImageSource);
    const [sx, sy] = cut === f.source.image ? [f.cutX, f.cutY] : [0, 0];
    ctx.drawImage(cut, sx, sy, f.cutWidth, f.cutHeight, f.x, f.y, f.cutWidth, f.cutHeight);
  });
  const key = `bust:figure:${++ownedBusts}`;
  textures.addCanvas(key, canvas);
  const bust = maskedBust(scene, { texture: key, frame: WHOLE }, mx, my, r);
  if (!bust) {
    forget(textures, key);
    return undefined;
  }
  return { ...bust, texture: key };
}

/**
 * A layer's cut recoloured on the CPU by its page's mask, the shader's rule (`recolourPixels`), on a
 * canvas of the cut's size; none without a recolour or a mask in, and the cut is drawn as baked.
 * The mask twin is laid out frame for frame like its page, so the same rect cuts both.
 */
function recolouredCut(
  textures: BustTextures,
  layer: Portrait,
  f: Phaser.Textures.Frame,
): HTMLCanvasElement | undefined {
  const maskKey = maskTextureKey(layer.texture.replace(/^art:/, ""));
  const mask = layer.recolour && textures.exists(maskKey) ? textures.get(maskKey).source[0]?.image : undefined;
  if (!layer.recolour || !mask) return undefined;
  const [w, h] = [f.cutWidth, f.cutHeight];
  const read = (image: CanvasImageSource) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true });
    g?.drawImage(image, f.cutX, f.cutY, w, h, 0, 0, w, h);
    return { c, g, data: g?.getImageData(0, 0, w, h) };
  };
  const colour = read(f.source.image as CanvasImageSource);
  const twin = read(mask as CanvasImageSource);
  if (!colour.g || !colour.data || !twin.data) return undefined;
  recolourPixels(colour.data.data, twin.data.data, layer.recolour);
  colour.g.putImageData(colour.data, 0, 0);
  return colour.c;
}

/** A bust taken down: its image, its mask and, for a {@link figureBust}, its own texture. */
export function freeBust(scene: BustStage, bust: MaskedBust): void {
  bust.image.destroy();
  bust.mask?.destroy();
  if (bust.texture && scene.textures) forget(scene.textures as BustTextures, bust.texture);
}

function forget(textures: BustTextures, key: string): void {
  textures.remove(key);
  figureCache.delete(`${key}:${WHOLE}`);
}
