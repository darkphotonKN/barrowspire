/**
 * The skin and hair recolour of a layered player figure (FS-4X983 §C, ADR-0105 Decision 3): what
 * each layer's mask regions are multiplied by, and the same rule on the CPU for a bust's own
 * texture. On the canvas the rule runs in the draw (`recolourNode.ts`): no recoloured copy of any
 * page is made (R14), and every figure on a layer shares its colour page and its mask.
 *
 * The rule (R15): in each mask region a pixel's channels are scaled by the target tone over the
 * layer's baked tone, so a target equal to the baked tone gives identical pixels and every other
 * keeps the pixel's shading. The brows ride the hair region (R9), baked as the hair darkened, so the
 * hair's ratio keeps them darkened. A pixel of no region (gear, tusks, eyes, mouth) is as baked.
 *
 * Phaser-free: the tones come from the one per-race table (`raceAppearance.ts`, R16), all tokens
 * (ADR-0013).
 */

import {
  BODY_BASE_SKIN,
  RACE_APPEARANCE,
  headBaseTones,
  toneFor,
  toneRgb,
  type Tone,
} from "@/data/raceAppearance";
import type { FigureLayers } from "./animationSelect";
import { MASK_ENCODING } from "./manifest";

export type Rgb = readonly [number, number, number];

/** What one layer's mask regions are multiplied by, per channel (the target over the baked tone). */
export interface LayerRecolour {
  skin: Rgb;
  hair: Rgb;
}

/** A layered figure's recolour: its body sheet's and, when it has one, its head layer's. */
export interface FigureRecolour {
  body: LayerRecolour;
  head?: LayerRecolour;
}

const ONE: Rgb = [1, 1, 1];

/** A tone as the bake paints it: its triple clamped to 0..255. */
const painted = (tone: Tone): Rgb => toneRgb(tone).map((c) => Math.min(255, Math.max(0, c))) as unknown as Rgb;

/** Target over base per channel; a channel baked at 0 holds nothing to scale and keeps 1. */
function ratio(base: Tone, target: Tone): Rgb {
  const b = painted(base);
  const t = painted(target);
  return [0, 1, 2].map((c) => (b[c] === 0 ? 1 : t[c] / b[c])) as unknown as Rgb;
}

/**
 * A layer baked at `base` recoloured to `target`, region by region. A region the layer has no base
 * for (a body sheet holds no hair, R5) stays as baked.
 */
export function layerRecolour(
  base: { skin: Tone; hair?: Tone },
  target: { skin: Tone; hair: Tone },
): LayerRecolour {
  return {
    skin: ratio(base.skin, target.skin),
    hair: base.hair === undefined ? ONE : ratio(base.hair, target.hair),
  };
}

/**
 * A figure's recolour from its resolved layers (R21's recolour keys): the body from the skin every
 * body sheet is baked in ({@link BODY_BASE_SKIN}), the head from the tones its own race's heads are
 * baked in (R10), so Human's stand-in head (R27) is taken from Human's base to the figure's tones.
 */
export function figureRecolour(layers: FigureLayers): FigureRecolour {
  const { race, gender, appearance } = layers.recolour;
  const looks = RACE_APPEARANCE[race];
  const target = {
    skin: toneFor(looks.skinShades[appearance.skinShade], gender),
    hair: toneFor(looks.hairColours[appearance.hairColour], gender),
  };
  const body = layerRecolour({ skin: BODY_BASE_SKIN }, target);
  if (layers.head === undefined) return { body };
  return { body, head: layerRecolour(headBaseTones(layers.headRace ?? race, gender), target) };
}

/** The byte step between regions (none 0, skin 85, hair 170): the shader decodes by the same. */
export const MASK_STEP = MASK_ENCODING.values.skin;

/**
 * Recolours `rgba` (straight-alpha RGBA bytes, a canvas's) in place by `mask`, the same pixels of
 * its mask twin read as RGBA (its grey in the red channel): {@link LayerRecolour} per region,
 * clamped at 255, alpha untouched. The shader's rule (`recolourNode.ts`), for a bust's own texture.
 */
export function recolourPixels(rgba: Uint8ClampedArray, mask: Uint8ClampedArray, recolour: LayerRecolour): void {
  for (let i = 0; i < rgba.length; i += 4) {
    const region = Math.round(mask[i] / MASK_STEP);
    const f = region === 1 ? recolour.skin : region === 2 ? recolour.hair : undefined;
    if (!f || rgba[i + 3] === 0) continue;
    // Uint8ClampedArray rounds and clamps on write
    rgba[i] = rgba[i] * f[0];
    rgba[i + 1] = rgba[i + 1] * f[1];
    rgba[i + 2] = rgba[i + 2] * f[2];
  }
}

/** The render nodes the recolour draws through, by name (`recolourNode.ts` registers them). */
export const RECOLOUR_SUBMITTER = "RecolourSubmitter";
export const RECOLOUR_BATCH = "RecolourBatchHandler";

/** The slice of a Phaser 4 game object the recolour is set on: its render node roles. */
export interface RecolourSprite {
  setRenderNodeRole?(key: string, node: string | null, data?: object): unknown;
  renderNodeData?: Record<string, unknown> | null;
}

/**
 * Draws `sprite` recoloured by `recolour` from its next draw, or as baked with none. A no-op on a
 * renderer without the recolour's nodes (the Canvas renderer: figures draw at their baked tones)
 * and on a sprite already set to the same recolour.
 */
export function paintRecolour(sprite: RecolourSprite, recolour: LayerRecolour | undefined): void {
  if (!sprite.setRenderNodeRole) return;
  const data = sprite.renderNodeData?.[RECOLOUR_SUBMITTER] as { recolour?: LayerRecolour } | undefined;
  if (data?.recolour === recolour) return;
  if (!recolour) {
    if (!data) return;
    sprite.setRenderNodeRole("Submitter", null);
    sprite.setRenderNodeRole("BatchHandler", null);
    return;
  }
  sprite.setRenderNodeRole("Submitter", RECOLOUR_SUBMITTER, { recolour });
  sprite.setRenderNodeRole("BatchHandler", RECOLOUR_BATCH);
}

/** The slice of a Phaser scene that says whether the recolour draws on its renderer. */
export interface RecolourScene {
  /** Its renderer: a WebGL one has `renderNodes`, a Canvas one none. */
  sys?: { renderer?: unknown };
}

/**
 * Whether the scene's renderer draws the recolour: WebGL with its nodes registered (`recolourNode.ts`).
 * Not on the Canvas renderer, which has no render nodes: figures draw there at their baked tones.
 */
export function drawsRecolour(scene: RecolourScene): boolean {
  const renderer = scene.sys?.renderer as { renderNodes?: { hasNode(name: string): boolean } } | null | undefined;
  return renderer?.renderNodes?.hasNode(RECOLOUR_SUBMITTER) ?? false;
}
