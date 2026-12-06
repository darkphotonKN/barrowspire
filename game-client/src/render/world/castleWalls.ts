/**
 * A castle floor's partitions as drawn round the player (FS-94CK3 §J R54, §Change: Owner review
 * 2026-12-06): every wall full height but the two camera-facing walls of the cell the player stands
 * in (`castleWallRule`). Each piece and post is drawn once per height it has stood at and kept: when
 * the player steps into another cell, only the pieces whose height flips (those on the old and the new
 * cell's south and east lines) cross-fade from one face to the other over {@link CASTLE_WALL_EASE_MS},
 * at once under reduced motion. A full-height piece fades over a player behind it (the scene's
 * occluders); one rising eases toward the alpha that fade gives it, so it never stands opaque over the
 * player. The wall-hung slots by a partition show while the piece they hang on stands full height and
 * take its alpha, fading with it. The floor's fixed lights (the sconces of the pieces standing full
 * height, the lit slots, and any the scene hands in) go on the light-map nearest the player first,
 * within the interior's fixed-light budget (OR7). Phaser side of `castleDressing.ts`; `FieldScene`
 * owns one per castle floor.
 */

import type Phaser from "phaser";
import type { ArtLibrary } from "@/render/art/library";
import { screenToWorld, type Point, type Rect } from "@/render/iso/projection";
import type { LightMap, LightSource } from "@/render/lighting";
import type { WallState } from "@/types/gameState";
import { castleCellAt, castleWallRule, planCastleWalls, type InteriorPiece } from "./castleDressing";
import { FIXED_LIGHT_CAP, NearestLights } from "./floorLights";
import { addProp, addWallPieces, hasWallArt, type Occluders } from "./scene";
import type { WallHeight, WallPiece, WallPost, WallSheets } from "./walls";

/** How long a wall piece takes to rise or lower, ms (OR4: about 150 ms, never a pop mid-step). */
export const CASTLE_WALL_EASE_MS = 150;

/** What the castle's walls are drawn into: the scene's fading occluders and, in a lit interior, its light-map. */
export interface CastleWallsStage {
  occluders: Occluders;
  lightMap?: LightMap;
}

/** What the castle's walls are raised from. */
export interface CastleWallsPlan {
  walls: readonly WallState[];
  seed: number;
  sheets: WallSheets;
  cells: readonly Rect[];
  /**
   * The slots drawn with the walls: each wall-hung one by a partition (with a `wall`), shown while its
   * piece stands full height, and any other carrying a light, always shown, its light under the budget.
   */
  hung?: readonly InteriorPiece[];
  /** Reduced motion: a wall rises or lowers at once. */
  still?: boolean;
  /** The most fixed lights on the light-map at once; the interior's budget unless named. */
  lightCap?: number;
}

type Sprite = Phaser.GameObjects.Sprite;

/** One place a piece or post stands: its face at each height, the height it stands at now, and any ease under way. */
interface Slot {
  at: Point;
  plan: { back: WallPiece | WallPost; front: WallPiece | WallPost };
  post: boolean;
  height: WallHeight;
  sprites: Partial<Record<WallHeight, Sprite>>;
  /** The full-height face's sconce. */
  light?: LightSource;
  ease?: { t: number; from: Record<WallHeight, number> };
}

/** A slot drawn with the walls: its sprite, its light, and the piece it hangs on (none: always shown). */
interface Hung {
  sprite: Sprite;
  light?: LightSource;
  at: Point;
  slot?: Slot;
  shown: boolean;
}

const key = (p: Point) => `${Math.round(p.x)},${Math.round(p.y)}`;

export class CastleWalls {
  private cell?: Rect;
  /** Where the player was last followed to. */
  private at?: Point;
  private readonly slots: Slot[];
  private readonly hung: Hung[] = [];
  private readonly easing = new Set<Slot>();
  private readonly lights: NearestLights<LightSource>;

  /**
   * The partitions drawn full height all round, until the player is first followed into a cell; null
   * without the material's art, the scene's placeholder blocks drawn instead.
   */
  static raise(scene: Phaser.Scene, art: ArtLibrary, stage: CastleWallsStage, plan: CastleWallsPlan): CastleWalls | null {
    if (!hasWallArt(art, plan.sheets)) return null;
    return new CastleWalls(scene, art, stage, plan);
  }

  private constructor(
    private readonly scene: Phaser.Scene,
    private readonly art: ArtLibrary,
    private readonly stage: CastleWallsStage,
    private readonly plan: CastleWallsPlan,
  ) {
    this.lights = new NearestLights(stage.lightMap ?? { add: () => {}, remove: () => {} }, plan.lightCap ?? FIXED_LIGHT_CAP);
    const hung = (plan.hung ?? []).filter((piece) => art.has(piece.sheet));
    const planned = planCastleWalls(plan.walls, plan.seed, plan.sheets, hung);
    this.slots = [
      ...planned.pieces.map((p) => ({ at: p.at, plan: p, post: false, height: "back" as const, sprites: {} })),
      ...planned.posts.map((p) => ({ at: p.at, plan: p, post: true, height: "back" as const, sprites: {} })),
    ];
    this.draw(this.slots, "back");
    for (const slot of this.slots) if (slot.light) this.lights.add(slot.light, slot.at);
    hung.forEach((piece, i) => {
      const { sprite, light } = addProp(scene, art, piece.sheet, piece.at, { index: piece.index, animation: piece.animation });
      const on = planned.hungOn[i];
      this.hung.push({ sprite, light, at: piece.at, slot: on >= 0 ? this.slots[on] : undefined, shown: true });
      if (light) this.lights.add(light, piece.at);
    });
  }

  /**
   * A fixed light of the floor's own (an arrow slit's) under the same budget, standing at world point
   * `at`: by default the point under its source.
   */
  fix(source: LightSource, at: Point = screenToWorld(source.x, source.y)): void {
    this.lights.add(source, at);
    if (this.at) this.lights.light(this.at);
  }

  /**
   * One frame: the player stood at `at` (none while they are gone). Stepped into another cell, the
   * pieces whose height flips start to cross-fade (at once on the first cell, or under reduced
   * motion) and the lights nearest the player go on; in the same cell, or a doorway, nothing flips.
   * Every ease under way moves on by `dtMs`, and the hung slots take their pieces' alpha.
   */
  follow(at: Point | undefined, dtMs: number): void {
    if (at) {
      const first = !this.at;
      this.at = at;
      const cell = castleCellAt(this.plan.cells, at, this.cell);
      const moved = cell !== this.cell;
      if (moved) {
        this.cell = cell;
        this.flip(first || this.plan.still === true);
      }
      if (first || moved) this.lights.light(at);
    }
    this.ease(dtMs);
    this.mirror();
  }

  /** Every slot whose height flips round the current cell, started on its way to the other face. */
  private flip(instant: boolean): void {
    const rule = castleWallRule(this.cell);
    const flips = this.slots.filter((s) => rule.height(s.at) !== s.height);
    if (flips.length === 0) return;
    for (const height of ["back", "front"] as const)
      this.draw(
        flips.filter((s) => s.height !== height && !s.sprites[height]),
        height,
      );
    const { occluders } = this.stage;
    for (const s of flips) {
      s.height = s.height === "back" ? "front" : "back";
      const back = s.sprites.back!;
      const front = s.sprites.front!;
      occluders.hold([back]);
      s.ease = { t: 0, from: { back: back.visible ? back.alpha : 0, front: front.visible ? front.alpha : 0 } };
      const rising = s.height === "back" ? back : front;
      if (!rising.visible) rising.setAlpha(0).setVisible(true);
      this.easing.add(s);
      if (s.light) {
        if (s.height === "back") this.lights.add(s.light, s.at);
        else this.lights.remove(s.light);
      }
    }
    for (const h of this.hung) if (h.slot) this.show(h, h.slot.height === "back");
    if (instant) this.ease(CASTLE_WALL_EASE_MS);
  }

  /**
   * Each easing slot moved on by `dtMs`: its rising face toward its alpha (a full-height piece's the
   * occluders' fade gives it, a low one 1), its sinking face toward 0, hidden once there; a full-height
   * piece let back into the fade once it stands.
   */
  private ease(dtMs: number): void {
    const { occluders } = this.stage;
    for (const s of this.easing) {
      const ease = s.ease!;
      ease.t += dtMs;
      const p = Math.min(1, ease.t / CASTLE_WALL_EASE_MS);
      const back = s.sprites.back!;
      const front = s.sprites.front;
      const want = s.height === "back" ? { back: occluders.alphaFor(back), front: 0 } : { back: 0, front: 1 };
      back.setAlpha(ease.from.back + (want.back - ease.from.back) * p);
      front?.setAlpha(ease.from.front + (want.front - ease.from.front) * p);
      if (p < 1) continue;
      if (s.height === "back") {
        front?.setVisible(false);
        occluders.hold([back], false);
      } else back.setVisible(false);
      s.ease = undefined;
      this.easing.delete(s);
    }
  }

  /** Each hung slot on a piece shown as that piece's full-height face is, at its alpha (OR6). */
  private mirror(): void {
    for (const h of this.hung) {
      const back = h.slot?.sprites.back;
      if (!back) continue;
      if (h.sprite.visible !== back.visible) h.sprite.setVisible(back.visible);
      if (h.sprite.alpha !== back.alpha) h.sprite.setAlpha(back.alpha);
    }
  }

  private show(h: Hung, shown: boolean): void {
    if (h.shown === shown) return;
    h.shown = shown;
    if (!h.light) return;
    if (shown) this.lights.add(h.light, h.at);
    else this.lights.remove(h.light);
  }

  /**
   * The faces at `height` of these slots drawn and kept on their slots: a full-height face joins the
   * occluders (its bounds taken once) and its sconce is noted; a face drawn for a slot not standing at
   * that height starts hidden.
   */
  private draw(slots: readonly Slot[], height: WallHeight): void {
    if (slots.length === 0) return;
    const pieces = slots.filter((s) => !s.post);
    const posts = slots.filter((s) => s.post);
    const built = addWallPieces(
      this.scene,
      this.art,
      { pieces: pieces.map((s) => s.plan[height] as WallPiece), posts: posts.map((s) => s.plan[height] as WallPost) },
      this.plan.seed,
      this.plan.sheets,
    );
    if (!built) return;
    const ordered = [...pieces, ...posts];
    built.standing.forEach(({ sprite }, i) => {
      const slot = ordered[i];
      slot.sprites[height] = sprite;
      if (slot.height !== height) sprite.setAlpha(0).setVisible(false);
    });
    if (height !== "back") return;
    this.stage.occluders.add(ordered.map((s) => s.sprites.back!));
    const byPlace = new Map(pieces.map((s) => [key(s.at), s]));
    for (const { source, at } of built.lights) {
      const slot = byPlace.get(key(at));
      if (slot) slot.light = source;
    }
  }
}
