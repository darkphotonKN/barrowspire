/**
 * The mystery wall's look on a Phaser scene (FS-36KZS §F R37): the {@link MysteryWallStage} the run
 * and the dev gallery's card both hand `mysteryWall.ts`, so the card shows what the run draws.
 *
 * A section copy is the wall piece's own baked sprite (`pieceSprite`, the floor's wall theme), sorted
 * just over the piece as a decal is, unseen until it stands in for the piece (the re-sent map took
 * the real one ahead of the open) or sinks. It is shown under a mask
 * of everything above its floor line, so what has gone below the floor is cut away along the
 * wall's own diagonal foot. The overlay is a Graphics in world-screen px over the section.
 */

import type Phaser from "phaser";
import type { ArtLibrary } from "@/render/art/library";
import { WORLD_PX_PER_TILE, worldToScreen, type Point } from "@/render/iso/projection";
import { worldDepth } from "@/render/iso/shapes";
import { maskInView } from "@/render/viewport/mask";
import { palette } from "@/utils/canvasPalette";
import type { MysteryWallStage } from "./mysteryWall";
import { pieceSprite } from "./scene";
import type { WallPiece } from "./walls";

/** Screen px of the wall's foot kept under its centreline as it sinks: its thickness toward the camera. */
const FOOT = 5;
/** Screen px the mask reaches above the floor line: past the tallest piece's top. */
const MASK_REACH = 400;

/**
 * The look's stage on `scene`, its art read when a section is laid (a scene's library stands once it
 * is created). `tint` is the floor's colour the walls are drawn in (FS-8RBQY §Change: A colour per
 * floor, P9), so a copy matches the piece it stands over; none, as baked.
 */
export function phaserMysteryWallStage(
  scene: Phaser.Scene,
  art: () => ArtLibrary,
  tint: () => number | undefined = () => undefined,
): MysteryWallStage<Phaser.GameObjects.Sprite, WallPiece> {
  const masks = new WeakMap<Phaser.GameObjects.Sprite, Phaser.GameObjects.Graphics>();
  return {
    section: (face) => {
      const sprite = pieceSprite(scene, art(), face);
      sprite.setDepth(worldDepth(face.depthAt.x, face.depthAt.y, 2)).setAlpha(0);
      const t = tint();
      if (t !== undefined) sprite.setTint(t);
      return sprite;
    },
    sink: (sprite, face, drop) => {
      if (!masks.has(sprite)) {
        const mask = floorLineMask(scene, face);
        masks.set(sprite, mask);
        maskInView(sprite, mask, scene.cameras.main);
        sprite.once("destroy", () => mask.destroy());
      }
      sprite.setAlpha(1).setY(worldToScreen(face.at.x, face.at.y).y + drop);
    },
    overlay: (depthAt: Point) => scene.add.graphics().setDepth(worldDepth(depthAt.x, depthAt.y, 3)),
    shown: (sprite) => sprite.visible,
  };
}

/** Everything above a piece's floor line, its foot kept: what of a sinking copy still shows. */
function floorLineMask(scene: Phaser.Scene, face: WallPiece): Phaser.GameObjects.Graphics {
  const half = WORLD_PX_PER_TILE / 2;
  const end = (d: number) =>
    face.axis === "x" ? worldToScreen(face.at.x + d, face.at.y) : worldToScreen(face.at.x, face.at.y + d);
  const [a, b] = [end(-half), end(half)];
  const mask = scene.make.graphics({}, false);
  // a mask reads only the shape's alpha: any token will do
  mask.fillStyle(palette.mysteryWallDust, 1);
  mask.beginPath();
  mask.moveTo(a.x, a.y + FOOT);
  mask.lineTo(b.x, b.y + FOOT);
  mask.lineTo(b.x, b.y - MASK_REACH);
  mask.lineTo(a.x, a.y - MASK_REACH);
  mask.closePath();
  mask.fillPath();
  return mask;
}
