/**
 * The way out at the fallen top boss on the canvas (FS-R82P4 §E R18, R19, R23): the escape door's
 * `open` frame under a pale tint, at the broadcast position, stood and occluded as the escape door
 * is. There is never more than one; the broadcast is the whole truth, so a state without it (a
 * run's end, a world change) takes it down.
 *
 * Its look lives here, so a new one swaps without touching the logic. The set drives the scene's
 * objects through {@link WayOutStage}, so it is tested without a canvas, as `StairsSet` is.
 */

import type { Point } from "@/render/iso/projection";
import type { LightSource } from "@/render/lighting/lighting";
import type { WayOutState } from "@/types/gameState";
import { palette } from "@/utils/canvasPalette";
import { INTERACT_RANGE } from "./stairs";

/** The pale cast over the escape door's open frame (R18). */
export const WAY_OUT_TINT = palette.wayOutTint;

/** What the way out draws: a baked sheet's frame, the scene's own texture without the sheet, and its tint. */
export interface WayOutLook {
  readonly sheet: string;
  readonly frame: string;
  readonly placeholder: string;
  readonly tint: number;
}

/** The escape door's open frame (the `escape_door_x` art, as `updateEscapeDoors` shows it), tinted pale. */
export const WAY_OUT_LOOK: WayOutLook = {
  sheet: "escape_door_x",
  frame: "open",
  placeholder: "escape_door_open",
  tint: WAY_OUT_TINT,
};

/**
 * The pool the way out stands in (R18), among the floor's fixed lights as kind `way_out`, which the
 * budget never drops: pale, hung over the doorway from its feet (screen px), wider and brighter than
 * an interactable's glint so a delver rooms away walks to it. Steady per place by `seed`.
 */
export function wayOutLight(feet: Point, seed: number): LightSource {
  return {
    x: feet.x,
    y: feet.y - 32,
    radius: 132,
    color: palette.wayOutLight,
    intensity: 0.7,
    flicker: 0.06,
    seed,
  };
}

/** What the set asks of the scene: draw the way out at a world point, or move it there. */
export interface WayOutStage<S extends { destroy(): void }> {
  add(look: WayOutLook, at: Point): S;
  stand(sprite: S, at: Point): void;
}

export class WayOutSet<S extends { destroy(): void }> {
  private drawn: { entityId: string; sprite: S; pos: Point } | null = null;

  constructor(private readonly stage: WayOutStage<S>) {}

  /** Make the canvas match the broadcast: drawn while `way_out` is sent, gone once it is not. */
  sync(state: { way_out?: WayOutState }): void {
    const wire = state.way_out;
    if (this.drawn && this.drawn.entityId !== wire?.entity_id) this.clear();
    if (!wire) return;

    const pos = { x: wire.position.x, y: wire.position.y };
    if (!this.drawn) {
      this.drawn = { entityId: wire.entity_id, sprite: this.stage.add(WAY_OUT_LOOK, pos), pos };
    } else if (this.drawn.pos.x !== pos.x || this.drawn.pos.y !== pos.y) {
      this.drawn.pos = pos;
      this.stage.stand(this.drawn.sprite, pos);
    }
  }

  /** The way out's entity when the interact key reaches it from `me` (R19), or `null`. */
  nearby(me: Point): string | null {
    const d = this.drawn;
    if (!d || Math.hypot(me.x - d.pos.x, me.y - d.pos.y) >= INTERACT_RANGE) return null;
    return d.entityId;
  }

  /** The way out drawn, with where it stands: what the hide rule and the occupants read. */
  placed(): { readonly sprite: S; readonly pos: Point }[] {
    return this.drawn ? [{ sprite: this.drawn.sprite, pos: this.drawn.pos }] : [];
  }

  /** Destroy it and forget it. */
  clear(): void {
    this.drawn?.sprite.destroy();
    this.drawn = null;
  }

  /** Forget it without touching it: the scene has already destroyed its objects. */
  forget(): void {
    this.drawn = null;
  }
}
