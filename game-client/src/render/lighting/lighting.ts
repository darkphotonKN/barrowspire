/**
 * The light-map's rules, without Phaser (FS-2325V §C.7–§C.9, guideline "Lighting").
 *
 * The light-map multiplies the lit world by a layer filled with the world's ambient, plus an
 * additive pool per light source. Here: what a light source is, which ones are in view, how each
 * flickers on its own clock, what ambient each world gets, and what the light-map and vignette
 * leave of the ground at the canvas edge. `LightMap.ts` draws it.
 *
 * The readability floor is not met here. Ambient is never lifted for it: hostile markers draw
 * above the light-map and vignette (`src/render/markers/`), and are tested against
 * {@link litEdgeGround}.
 *
 * Light is presentation only (CONTEXT.md "Light source"): it never changes what anyone can see
 * or hit.
 */

import type { Point, Rect } from "@/render/iso";
import type { ArtLight, ArtRgb } from "@/render/art/manifest";
import type { WorldKind } from "@/render/world/ground";
import { atValue, palette } from "@/utils/canvasPalette";
import { BARROW_HEX } from "@/utils/theme";

/** Above world objects (the 100–101 band), below effects (140–160), names, the vignette and HUD. */
export const LIGHTMAP_DEPTH = 135;
/** Flame halos: above the light-map, so a flame reads as the source of its own pool. */
export const HALO_DEPTH = 136;

export interface LightSource {
  /** Screen-space position in the camera's world (a projected point, before scroll). */
  x: number;
  y: number;
  /** Pool radius, screen px. */
  radius: number;
  /** 0xRRGGBB, from a BARROW token. */
  color: number;
  /** 0..1: how strongly the pool adds its colour at its centre. */
  intensity: number;
  /** 0 is steady; 1 gutters most. */
  flicker: number;
  /** Phase for this source's own flicker clock. */
  seed: number;
}

/** How strongly a manifest-declared prop light adds at its centre. */
const PROP_INTENSITY = 0.7;

/** A prop's declared light, placed at the prop's anchor on screen. */
export function sourceFromManifest(
  light: ArtLight,
  anchor: Point,
  seed: number,
): LightSource {
  return {
    x: anchor.x + light.offset.x,
    y: anchor.y + light.offset.y,
    radius: light.radius,
    color: BARROW_HEX[light.color],
    intensity: PROP_INTENSITY,
    flicker: light.flicker,
    seed,
  };
}

/** The pool the player carries; replaces FS-W6BP1's overlay torch. */
export const PLAYER_TORCH = {
  radius: 260,
  color: BARROW_HEX.amber,
  intensity: 0.8,
  flicker: 0.3,
} as const;

/**
 * The torch's reach in a tomb (FS-RSRDG §E R34; §Change: Owner review 2026-12-06 OR9, 180 to 210): a
 * small light round the player, still short of the 260 elsewhere, a look value only.
 */
export const TOMB_TORCH_RADIUS = 210;

/**
 * The sources whose pool reaches the view, written into `out` (cleared first) so the per-frame
 * cull allocates nothing. FS-2325V "Edge States": off-screen sources are culled before stamping.
 */
export function cullInto(
  sources: readonly LightSource[],
  view: Rect,
  out: LightSource[],
): LightSource[] {
  out.length = 0;
  for (const s of sources) {
    const nx = Math.max(view.x, Math.min(s.x, view.x + view.width));
    const ny = Math.max(view.y, Math.min(s.y, view.y + view.height));
    if ((s.x - nx) ** 2 + (s.y - ny) ** 2 <= s.radius * s.radius) out.push(s);
  }
  return out;
}

/** The deepest a flicker dims a source, as a share of its `flicker` amount. */
const FLICKER_DEPTH = 0.35;

/**
 * A source's brightness multiplier at a moment: 1 at full, dipping by up to
 * `amount × FLICKER_DEPTH`. Time-based (three detuned waves on the source's own phase), so it is
 * smooth, frame-rate independent, and no two sources gutter together.
 */
export function flickerAt(
  timeMs: number,
  seed: number,
  amount: number,
): number {
  if (amount === 0) return 1;
  const p = seed * 12.9898;
  const wave =
    0.5 +
    0.25 * Math.sin(timeMs * 0.0071 + p) +
    0.15 * Math.sin(timeMs * 0.0173 + p * 1.7) +
    0.1 * Math.sin(timeMs * 0.0419 + p * 2.3);
  return 1 - amount * FLICKER_DEPTH * wave;
}

// ── Colour maths ──────────────────────────────────────────────────────────

const channels = (c: number): [number, number, number] => [
  (c >> 16) & 0xff,
  (c >> 8) & 0xff,
  c & 0xff,
];
const pack = ([r, g, b]: number[]) =>
  (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);

function mix(a: number, b: number, t: number): number {
  const ca = channels(a);
  const cb = channels(b);
  return pack(ca.map((v, i) => v + (cb[i] - v) * t));
}

const linear = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** WCAG relative luminance, 0..1. */
export function relativeLuminance(c: number): number {
  const [r, g, b] = channels(c).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1..21. */
export function contrastRatio(a: number, b: number): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// ── Ambient, and the ground it leaves at the edge ─────────────────────────

/**
 * Warm dusk in the hub, dark barrow in a run (FS-2325V §C.8), daylight in a field (FS-X2F2H
 * §Requirements 54). `field` is the cozy meadow's daylight; each field picks its own ambient in
 * its look (`src/render/world/fieldLook.ts`), Gentle Meadows taking this one. Fixed: the world
 * may stay dark, because hostile markers carry readability above the light-map (§C.9).
 */
export const AMBIENT: Record<WorldKind, number> = {
  hub: mix(BARROW_HEX.barrowBrown, BARROW_HEX.amberBright, 0.55),
  run: mix(BARROW_HEX.slate, BARROW_HEX.necrotic, 0.4),
  field: mix(BARROW_HEX.vellum, BARROW_HEX.amberBright, 0.2),
};

/**
 * The tower interior's ambient (FS-8RBQY §B.6): the run's cold slate, sunk toward pitch, so the
 * inside of the Barrowspire is darker than a run outdoors and its sconces and slits throw their
 * pools into it. The exterior world theme keeps {@link AMBIENT}`.run`. Never lifted for
 * readability: markers carry that above the light-map. On a fog floor it gives way to
 * {@link FOG_FLOOR_AMBIENT} while the fog stands, as a look (FS-SRA9J §Change: Lighter fog and lit
 * regions, F7).
 */
export const TOWER_AMBIENT = mix(
  mix(BARROW_HEX.slate, BARROW_HEX.necrotic, 0.3),
  BARROW_HEX.pitch,
  0.33,
);

/**
 * A tomb's ambient (FS-RSRDG §E R34): the tower's cold dark warmed a little toward the barrow's
 * brown, a faint sandstone undertone so a tomb never reads as the Spire, then sunk toward pitch, to
 * 70-90 % of {@link TOWER_AMBIENT}'s light (§Change: Owner review 2026-12-06 OR9, "a little
 * brighter": the pitch share 0.45 to 0.25, about 77 %). The tower's dark stays its ceiling, so the
 * dread holds. Never lifted for readability: hostile markers carry it above the light-map
 * (FS-8RBQY §B.7).
 */
export const TOMB_AMBIENT = mix(mix(TOWER_AMBIENT, BARROW_HEX.barrowBrown, 0.4), BARROW_HEX.pitch, 0.25);

/**
 * A fog floor's ambient (FS-SRA9J §Change: Lighter fog and lit regions, F7; ADR-0090 Decision 2):
 * the run's own, {@link AMBIENT}`.run`, in place of {@link TOWER_AMBIENT} while the floor's fog
 * stands. The fog carries the dark there, so the region the party is in reads clearly brighter
 * than the veiled ones around it. A look, not a readability lift: FS-8RBQY §B.7's "never lifted"
 * holds on floors without fog, and markers still carry readability above the light-map. Named
 * once, so the owner's eyeball retune is a one-word swap (D4).
 */
export const FOG_FLOOR_AMBIENT = AMBIENT.run;

/**
 * The Forlorn Fen's ambient (FS-T1V3G §C R19): gloomy, cold, green-grey, darker and greener than
 * the old Forest's overcast (`vellumDark` toward `necrotic` at 0.3), still lighter than a run's
 * barrow cold. Fixed for the field like every ambient, and never lifted for readability: field
 * markers carry their outline.
 */
export const FEN_AMBIENT = mix(mix(BARROW_HEX.vellumDark, BARROW_HEX.necrotic, 0.5), BARROW_HEX.arcaneDeep, 0.2);

/**
 * The Greywold Barrens' ambient (FS-94CK3 §J R50; ADR-0116: north is cold): a cold grey daylight,
 * slate-light toward vellum, cooled with silver and a breath of frost, so the light is grey and never
 * warm; brighter than the Fen's gloom, dimmer than the Meadows' sun. Still daylight: field markers
 * keep their outline. Fixed for the field, never lifted for readability.
 */
export const BARRENS_AMBIENT = mix(
  mix(mix(BARROW_HEX.slateLight, BARROW_HEX.vellum, 0.5), BARROW_HEX.silver, 0.5),
  BARROW_HEX.frost,
  0.15,
);

/**
 * The Ashmar Sands' ambient (FS-RSRDG §E R32): a hot, bright daylight, warmer and at least as light
 * as the Meadows' sun. The Meadows' vellum pushed further toward amber-bright for the heat, and a
 * breath of arcane's green-gold to lift it past the Meadows' without cooling it (at full red, more
 * green is the only way to more light with less blue), at full value. Fixed for the field, never
 * lifted for readability: field markers carry their outline.
 */
export const SANDS_AMBIENT = atValue(mix(mix(BARROW_HEX.vellum, BARROW_HEX.amberBright, 0.3), BARROW_HEX.arcane, 0.1), 1);

/**
 * A baked sheet's mean under a sprite tint: the GPU multiplies each texel by the tint, so the
 * tinted sheet's mean is its mean multiplied by the tint (a field's recoloured ground, FS-X2F2H
 * §Requirements 54). Rounded to whole channels, as a mean is measured.
 */
export function tinted(mean: ArtRgb, tint: number): ArtRgb {
  const [r, g, b] = channels(tint);
  return {
    r: Math.round((mean.r * r) / 255),
    g: Math.round((mean.g * g) / 255),
    b: Math.round((mean.b * b) / 255),
  };
}

/**
 * A baked ground sheet's mean as a ground look paints it (FS-X2F2H §Requirements 54): under the
 * look's tint, then lifted by adding the tinted ground again at `lift`'s share, as the ground
 * layer's additive copy does. Clipped at full, as the GPU clips.
 */
export function groundMean(
  mean: ArtRgb,
  look: { tint?: number; lift?: number },
): ArtRgb {
  const base = look.tint === undefined ? mean : tinted(mean, look.tint);
  const k = 1 + (look.lift ?? 0);
  const up = (v: number) => Math.min(255, Math.round(v * k));
  return { r: up(base.r), g: up(base.g), b: up(base.b) };
}

/**
 * A baked ground colour as it reaches the eye: multiplied by the ambient, then under the
 * vignette's dark at `vignette` alpha (FS-2325V §C.9: ambient × baked ground mean × vignette).
 * Both are sRGB operations, so lighting a sheet's mean equals the mean of its lit pixels.
 */
export function litEdgeGround(
  mean: ArtRgb,
  ambient: number,
  vignette: number,
): number {
  const a = channels(ambient);
  const dark = channels(palette.inkDeep);
  return pack(
    [mean.r, mean.g, mean.b].map(
      (v, i) => ((v * a[i]) / 255) * (1 - vignette) + dark[i] * vignette,
    ),
  );
}
