/**
 * One builder for the town's folk, the town's and a field's alike (FS-6J5F3 §B R14), so a field's
 * resident never drifts from the town's: everyone is a baked character on the players' rig in their
 * look through `folkLook` (FS-2325V §G), and only with no sheet at all do the placeholders stand in: a
 * villager texture for the folk, the player silhouette tinted brass for a function NPC, whose tint is
 * the body, not a marker (FS-MRZH7 req 6). The name plate is amber and a step larger for a function NPC,
 * vellum for the folk (FS-MRZH7 req 2, 5, 7). The world stands the figure, and adds its own marks.
 * An NPC that is no person (the notice board, FS-S7HGK R17) is a prop figure instead: its prop's
 * baked frame and the same plate, with no animator, so it never walks, idles or turns.
 */

import type * as Phaser from "phaser";
import { CharacterAnimator } from "@/render/art/character";
import { folkLook } from "@/render/art/hubFolk";
import type { ArtLibrary } from "@/render/art/library";
import { artSprite } from "@/render/art/phaser";
import { nearestScreenFacing, type Facing8 } from "@/render/iso";
import { MARKER_DEPTH, NPC_NAME_PX, isFunctionNPC } from "@/render/markers";
import type { NPCState } from "@/types/gameState";
import { ensureVillagerTexture, placeholderTexture } from "@/utils/characterTextures";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { BARROW_HEX } from "@/utils/theme";

/** A folk figure as built, before its world stands it. */
export interface FolkFigure {
  anim: CharacterAnimator;
  /** The placeholder villager's texture, its screen facing appended; none while baked or a function NPC. */
  villager?: string;
  /** The body, named `body`: the bust's frame. */
  body: Phaser.GameObjects.Sprite;
  name: Phaser.GameObjects.Text;
}

/** An NPC drawn as a still prop (FS-S7HGK R17): a body and a plate, and no animator to walk or turn it. */
export interface PropFigure {
  anim?: undefined;
  villager?: undefined;
  /** The prop's frame, named `body` so the plate stands over it; it gives no bust. */
  body: Phaser.GameObjects.Sprite;
  name: Phaser.GameObjects.Text;
}

/** An outline round the name plate, as a field's markers wear one to read on daylit ground. */
export interface PlateOutline {
  color: number;
  thickness: number;
}

/** The folk figure of `npc`, first facing `facing`, its plate outlined when `outline` is given. */
export function buildFolkFigure(
  scene: Phaser.Scene,
  art: ArtLibrary,
  npc: NPCState,
  facing: Facing8,
  outline?: PlateOutline,
): FolkFigure {
  const isFunction = isFunctionNPC(npc);
  const anim = new CharacterAnimator(art, folkLook(npc, art), facing);
  const villager = anim.baked || isFunction ? undefined : ensureVillagerTexture(scene, npc.appearance ?? "green_trousers");
  const body = villager
    ? scene.add.sprite(0, 0, `${villager}_${nearestScreenFacing(facing)}`)
    : scene.add.sprite(0, 0, placeholderTexture("warrior", "down"));
  if (anim.baked) anim.dress(body);
  else if (isFunction) body.setTint(BARROW_HEX.brassBright);
  body.setName("body");
  return { anim, villager, body, name: npcPlate(scene, npc, outline) };
}

/** The prop figure of `npc`, from the baked prop `sheet` (FS-S7HGK R17); with no sheet, the art's placeholder. */
export function buildPropFigure(
  scene: Phaser.Scene,
  art: ArtLibrary,
  npc: NPCState,
  sheet: string,
): PropFigure {
  const body = artSprite(scene, art, 0, 0, sheet).setName("body");
  return { body, name: npcPlate(scene, npc) };
}

/** An NPC's name plate: amber and a step larger for a function NPC, vellum for the folk (FS-MRZH7 req 2, 5, 7). */
function npcPlate(scene: Phaser.Scene, npc: NPCState, outline?: PlateOutline): Phaser.GameObjects.Text {
  const isFunction = isFunctionNPC(npc);
  return scene.add
    .text(0, 0, npc.name, {
      fontFamily: CANVAS_FONT.body,
      fontSize: `${isFunction ? NPC_NAME_PX.function : NPC_NAME_PX.ambient}px`,
      color: toCss(isFunction ? palette.markerFunction : palette.markerHub),
      ...(outline ? { stroke: toCss(outline.color), strokeThickness: outline.thickness } : {}),
    })
    .setOrigin(0.5)
    .setDepth(MARKER_DEPTH.name);
}
