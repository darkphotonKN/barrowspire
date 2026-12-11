/**
 * Hostile markers (FS-2325V §C.9, guideline "Lighting → The readability floor"): the name plates
 * and HP bar drawn over characters, and later a creature's glowing eyes.
 *
 * Markers draw above the light-map and the vignette, so darkness never dims them, and each keeps
 * at least 3:1 contrast against the darkest lit ground at the canvas edge. They carry readability
 * so the world itself may stay dark; ambient is never lifted for it. In a daylit field world the
 * ground may be bright instead, and every marker there wears {@link FIELD_MARKER_OUTLINE}.
 *
 * Phaser-free: depths, inks and placement, tested without a canvas. Scenes draw them.
 */

import { palette } from "@/utils/canvasPalette";

/** The HUD, and the container view with it (`CONTAINER_VIEW_DEPTH`). Markers stay under both. */
export const HUD_DEPTH = 1000;

/**
 * Above the light-map (135), the atmosphere (902–905) and the indoor mask (500); below the HUD.
 * A bar draws over its name.
 */
export const MARKER_DEPTH = { name: 950, bar: 951 } as const;

/** Every ink a marker is read by, each held to the readability floor (tested). */
export const MARKER_INKS = {
  "own name": palette.markerSelf,
  "ally name": palette.markerAlly,
  "hub name": palette.markerHub,
  "function NPC name": palette.markerFunction,
  "monster name": palette.markerHostile,
  "elite prefix": palette.markerElite,
  "gate name": palette.markerGate,
  "HP fill": palette.markerHp,
  "HP fill, poisoned": palette.poisoned,
  "HP damage chip": palette.markerHpChip,
} as const;

/**
 * The outline every marker wears in a field world (FS-X2F2H §Requirements 54, guideline "Daylit
 * fields keep the floor"): a dark stroke between ink and ground, so each ink keeps 3:1 against its
 * own outline however bright the field's daylight. Field worlds only: the hub's and a run's
 * markers are drawn as they always were. A quest mark wears this ink thinner
 * (`FIELD_QUEST_MARK_STROKE`): a shape's stroke lies over its fill, where a name's lies under it.
 */
export const FIELD_MARKER_OUTLINE = {
  color: palette.markerStroke,
  thickness: 3,
} as const;

/**
 * The HP bar's parts. Health only: nothing draws a resource overhead (FS-8AY7S req 26, 27).
 * `rim` is the party members' bar (FS-CH21F); a monster's bar and the target frame's are drawn by
 * `paintHealthBar` in `frame` (the brass rim), `backing` (the trough), `hp` shaded by `light` and
 * `shade`, and `chip` (FS-48CTQ §F.21).
 */
export const MARKER_BAR = {
  backing: palette.markerBarBacking,
  rim: palette.markerBarRim,
  hp: palette.markerHp,
  trough: palette.markerHpTrough,
  light: palette.markerHpLight,
  shade: palette.markerHpShade,
  chip: palette.markerHpChip,
} as const;

/** Screen px between a baked character's head and the lower edge of its marker stack. */
export const HEAD_GAP = 3;

/** The slice of a sprite {@link markerBase} reads. */
export interface StandingSprite {
  y: number;
  displayOriginY: number;
  scaleY: number;
}

/**
 * The screen y a character's markers stack up from, or null when it shows none.
 *
 * - A baked sheet records its head height (`crown`, px above the anchor): the stack sits a
 *   {@link HEAD_GAP} over the head. The frame's top is no guide there, being padded for attack
 *   and death poses.
 * - A baked corpse shows none: it lies at the feet, and a plate over the empty air where the
 *   head was reads as a bug.
 * - A placeholder (no `crown`) keeps the frame's top, exactly where its markers always were.
 *
 * `artScale` is the part of the sprite's scale that only draws a 2x sheet at its true size
 * (`CharacterAnimator.artScale`, FS-HF0WW): the crown is screen px already, so only the
 * rest of the scale (a monster's tier, a menu's size) lifts the stack.
 */
export function markerBase(
  sprite: StandingSprite,
  crown: number | undefined,
  dead: boolean,
  artScale = 1,
): number | null {
  if (crown === undefined)
    return sprite.y - sprite.displayOriginY * sprite.scaleY;
  if (dead) return null;
  return sprite.y - (crown + HEAD_GAP) * (sprite.scaleY / artScale);
}
