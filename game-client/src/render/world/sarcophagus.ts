/**
 * A sarcophagus on the canvas (FS-THHST §G R30, FS-RSRDG §E R35): a dormant slot's prop in a field,
 * where a dormant monster lies unseen until a player walks up. Chosen from the server's `occupied`
 * as it changes: `shut` while its monster lies in it; on the wake, `opening`, the lid sliding aside
 * once, then `open` until the slot re-arms and it is `shut` again. First seen unoccupied, it is
 * `open` with no slide. Dressing only: never a pointer target, never interactable.
 *
 * Its baked sheet is `sarcophagus` (the tomb kit, `tomb_kit`), with clips `shut`, `opening` and
 * `open` (guideline "Props"); in a scene without that page, a placeholder texture per frame, built
 * in code (ADR-0021), stands in, and the slide is a cut to open.
 *
 * Phaser-free: it paints through {@link SarcophagusBrush}, the slice of
 * `Phaser.GameObjects.Graphics` it uses. A scene bakes both placeholders to textures once.
 */

import type { Point } from "@/render/iso/projection";
import { palette } from "@/utils/canvasPalette";

export type SarcophagusFrame = "shut" | "open";

/** The sarcophagus's baked sheet, and its placeholder textures' keys and size. */
export const SARCOPHAGUS = {
  sheet: "sarcophagus",
  width: 56,
  height: 40,
  /** The placeholder's origin: the middle of the box's footprint, where its monster rises. */
  origin: { x: 0.5, y: 0.7 },
  placeholder: { shut: "sarcophagus_shut", open: "sarcophagus_open" } as Record<SarcophagusFrame, string>,
} as const;

/** What a sarcophagus plays: a held frame, or the lid's one slide between them. */
export type SarcophagusClip = SarcophagusFrame | "opening";

/**
 * What a sarcophagus plays as its slot's `occupied` goes from `was` (undefined: first seen) to
 * `occupied` (FS-RSRDG §E R35): shut while occupied; the slide on the wake, never on first sight;
 * nothing new while it holds.
 */
export function sarcophagusClip(was: boolean | undefined, occupied: boolean): SarcophagusClip | null {
  if (was === occupied) return null;
  if (occupied) return "shut";
  return was === undefined ? "open" : "opening";
}

/** What the painter asks of a graphics object. */
export interface SarcophagusBrush {
  fillStyle(color: number, alpha?: number): unknown;
  fillRect(x: number, y: number, width: number, height: number): unknown;
  fillEllipse(x: number, y: number, width: number, height: number): unknown;
  fillPoints(points: Point[], closeShape?: boolean): unknown;
  lineStyle(width: number, color: number, alpha?: number): unknown;
  lineBetween(x1: number, y1: number, x2: number, y2: number): unknown;
}

/**
 * Paints one placeholder frame into a {@link SARCOPHAGUS}-sized texture, lit from screen-left: a
 * long slate box on a contact shadow, its front face, shaded right side and top. Shut, a lid slab
 * sits on it with a carved seam; open, the lid lies pushed askew to the right over a dark hollow.
 * No amber anywhere: a sarcophagus is not interactable (guideline "Gameplay accent").
 */
export function paintSarcophagus(g: SarcophagusBrush, frame: SarcophagusFrame): void {
  const { width: w, height: h } = SARCOPHAGUS;
  const foot = h - 4;

  // contact shadow, falling screen-right like the baked props'
  g.fillStyle(palette.inkDeep, 0.55);
  g.fillEllipse(w / 2 + 2, foot + 1, w - 6, 6);

  // the box: front face, shaded right side, and its top
  g.fillStyle(palette.wall, 1);
  g.fillRect(8, 20, 40, foot - 20);
  g.fillStyle(palette.wallShade, 1);
  g.fillPoints(
    [
      { x: 48, y: 20 },
      { x: 54, y: 16 },
      { x: 54, y: foot - 4 },
      { x: 48, y: foot },
    ],
    true,
  );
  g.fillStyle(palette.wallTop, 1);
  g.fillPoints(
    [
      { x: 8, y: 20 },
      { x: 14, y: 16 },
      { x: 54, y: 16 },
      { x: 48, y: 20 },
    ],
    true,
  );

  if (frame === "shut") {
    // the lid slab overhanging the box, its front edge, and the carved seam along it
    g.fillStyle(palette.wallLight, 1);
    g.fillPoints(
      [
        { x: 6, y: 19 },
        { x: 13, y: 13 },
        { x: 56, y: 13 },
        { x: 49, y: 19 },
      ],
      true,
    );
    g.fillStyle(palette.wallShade, 1);
    g.fillRect(6, 19, 43, 3);
    g.lineStyle(1, palette.wallShade, 1);
    g.lineBetween(14, 16, 48, 16);
  } else {
    // the dark hollow, and the lid shoved askew to the right, its shaded edge under it
    g.fillStyle(palette.inkDeep, 1);
    g.fillPoints(
      [
        { x: 11, y: 19 },
        { x: 15, y: 17 },
        { x: 52, y: 17 },
        { x: 47, y: 19 },
      ],
      true,
    );
    g.fillStyle(palette.wallLight, 1);
    g.fillPoints(
      [
        { x: 30, y: 14 },
        { x: 37, y: 8 },
        { x: 56, y: 11 },
        { x: 50, y: 17 },
      ],
      true,
    );
    g.lineStyle(2, palette.wallShade, 1);
    g.lineBetween(30, 15, 50, 18);
  }
}
