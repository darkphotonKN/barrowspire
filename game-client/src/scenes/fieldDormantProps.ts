/**
 * A field's dormant props (FS-THHST §G R30, R33; FS-RSRDG §E R35): each prop the state's
 * `dormant_props` sends is drawn at its point, its lid shut while `occupied`, sliding aside once on
 * the state that wakes it and held open until one re-arms it ({@link sarcophagusClip}); one no
 * longer sent (out of nearness) is dropped, and drawn afresh when it comes back, open with no slide
 * if it is unoccupied then. Every prop kind is drawn as the sarcophagus today, the only kind there
 * is. Dressing only: depth-sorted with the field's props, never a pointer target, never reached with
 * E. The server decides every wake and re-arm; this draws what the state says.
 *
 * The class is Phaser-free: the scene hands it a stage to draw on. {@link fieldDormantPropsOnScene}
 * is the field scene's stage.
 */

import type * as Phaser from "phaser";
import type { ArtLibrary } from "@/render/art/library";
import { standAt, type Point } from "@/render/iso";
import { showState } from "@/render/world";
import {
  SARCOPHAGUS,
  paintSarcophagus,
  sarcophagusClip,
  type SarcophagusClip,
  type SarcophagusFrame,
} from "@/render/world/sarcophagus";
import type { DormantPropState } from "@/types/gameState";

/** A dormant prop as drawn: the scene shows a held frame, or plays the lid's slide and holds it open. */
export interface DormantPropSprite {
  show(clip: SarcophagusClip): unknown;
  destroy(): void;
}

/** Where dormant props are drawn: one prop of a kind at a world point. */
export interface DormantPropStage {
  place(prop: string, at: Point): DormantPropSprite;
}

export class FieldDormantProps {
  private readonly drawn = new Map<string, { sprite: DormantPropSprite; occupied: boolean }>();

  constructor(private readonly stage: DormantPropStage) {}

  /** One state's dormant props are the whole truth: each drawn, shown anew only when its `occupied` changes. */
  sync(props: readonly DormantPropState[]): void {
    const present = new Set(props.map((p) => p.entity_id));
    for (const [id, drawn] of this.drawn) {
      if (present.has(id)) continue;
      drawn.sprite.destroy();
      this.drawn.delete(id);
    }
    for (const prop of props) {
      let drawn = this.drawn.get(prop.entity_id);
      const clip = sarcophagusClip(drawn?.occupied, prop.occupied);
      if (!drawn) {
        const sprite = this.stage.place(prop.prop, { x: prop.position.x, y: prop.position.y });
        drawn = { sprite, occupied: prop.occupied };
        this.drawn.set(prop.entity_id, drawn);
      }
      drawn.occupied = prop.occupied;
      if (clip) drawn.sprite.show(clip);
    }
  }

  /** Everything one visit drew is let go, as the field's scene ends. */
  release(): void {
    for (const { sprite } of this.drawn.values()) sprite.destroy();
    this.drawn.clear();
  }
}

/** Phaser's `Animations.Events.ANIMATION_COMPLETE`: the lid's slide has played out. */
const SLID = "animationcomplete";

/**
 * The field scene's dormant props: the baked `sarcophagus` sheet where the scene has its page (its
 * slide played once, then its open frame held), its code-built placeholders elsewhere (baked to
 * textures once; the slide a cut to open), stood on the prop's point and sorted as the field's
 * chests are. Not interactive, so never under the pointer.
 */
export function fieldDormantPropsOnScene(scene: Phaser.Scene, art: ArtLibrary): FieldDormantProps {
  for (const frame of ["shut", "open"] as const) {
    if (scene.textures.exists(SARCOPHAGUS.placeholder[frame])) continue;
    const g = scene.make.graphics({});
    paintSarcophagus(g, frame);
    g.generateTexture(SARCOPHAGUS.placeholder[frame], SARCOPHAGUS.width, SARCOPHAGUS.height);
    g.destroy();
  }
  return new FieldDormantProps({
    place: (_prop, at) => {
      const sprite = scene.add.sprite(0, 0, SARCOPHAGUS.placeholder.shut);
      standAt(sprite, at);
      const hold = (frame: SarcophagusFrame) => {
        sprite.stop();
        showState(sprite, art, SARCOPHAGUS.sheet, frame, SARCOPHAGUS.placeholder[frame]);
        // the placeholder stands on its footprint; a baked sheet brings its own anchor
        if (!art.has(SARCOPHAGUS.sheet)) sprite.setOrigin(SARCOPHAGUS.origin.x, SARCOPHAGUS.origin.y);
      };
      return {
        show: (clip) => {
          // a slide still playing when the slot re-arms ends where it is
          sprite.off(SLID);
          if (clip !== "opening") return hold(clip);
          if (!art.animationKey(SARCOPHAGUS.sheet, "opening")) return hold("open");
          showState(sprite, art, SARCOPHAGUS.sheet, "opening");
          sprite.once(SLID, () => sprite.active && hold("open"));
        },
        destroy: () => sprite.destroy(),
      };
    },
  });
}
