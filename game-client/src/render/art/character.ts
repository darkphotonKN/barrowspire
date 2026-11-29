/**
 * A character's baked sheet on a scene sprite (FS-2325V §E.4, §E.5): what it is doing, from state
 * the scene already has, played in its 8-way facing and stood on its footprint by the sheet's
 * anchor.
 *
 * Scenes own the sprite and the world position; this owns the clip. Each frame a scene hands it
 * the eased world position it just drew, and whether the character is dead; attacks arrive as
 * {@link CharacterAnimator.attack} from the effect trigger the scene already fires.
 *
 *   const anim = new CharacterAnimator(art, player.class);   // or a look: { sheet, variant }
 *   if (anim.baked) anim.dress(sprite);
 *   ...
 *   const choice = anim.step(pos, time, delta, dead);
 *   if (anim.baked) anim.show(sprite, choice); else  // today's placeholder texture and legs
 *
 * A layered player figure (FS-4X983 §D, ADR-0105) is a body sheet and a head layer: the look names
 * its `head`, and the scene gives the head's own sprite, stood beside the body's (`addHeadSprite`),
 * to `dress`, `show` and `redress`. The body plays its clip; the head is set to the body's frame and
 * takes whatever the scene did to the body ({@link CharacterAnimator.follow}), so the two never part.
 */

import type { Facing8, Point } from "@/render/iso";
import type { ArtLibrary } from "./library";
import { directionIndex, sheetScale } from "./manifest";
import {
  characterSheet,
  figureLayers,
  selectAnimation,
  type FigureWho,
  type AnimationChoice,
  type CharacterAnimation,
} from "./animationSelect";
import { figureRecolour, paintRecolour, type FigureRecolour, type RecolourSprite } from "./recolour";

/**
 * A clip's manifest animation name under a palette variant (`death_b`): the plain clip with none.
 * One sheet carries several looks this way (the town's folk, the encounter cast, FS-4EC7Z §H R36).
 */
export const variantClip = (clip: string, variant?: string): string => (variant ? `${clip}_${variant}` : clip);

/**
 * How quickly the measured speed follows the drawn motion, in ms. Positions ease toward server
 * ticks that land every other frame, so the raw per-frame speed stutters; smoothed over about
 * six frames it reads as the pace the body is actually covering.
 */
const SPEED_SMOOTHING_MS = 100;
/** An attack window when there is no sheet to time it by: the placeholder turns for this long. */
const PLACEHOLDER_ATTACK_MS = 400;

/**
 * A sheet to draw a character from directly, rather than by class: a hub resident or function
 * NPC (`hubFolk.ts`). `variant` names a palette the sheet carries as `<clip>_<variant>` clips.
 */
export interface CharacterLook {
  sheet: string;
  variant?: string;
  /** A layered player figure's head layer, drawn over `sheet`, its body sheet (FS-4X983 R19). */
  head?: string;
  /** A layered figure's skin and hair, by mask in the draw (FS-4X983 §C): each layer's tones. */
  recolour?: FigureRecolour;
}

/**
 * The look a player figure draws from (FS-4X983 R21): its layers, as far as `art` has them in, by
 * the one resolution rule.
 */
export function figureLook(art: Pick<ArtLibrary, "has">, who: FigureWho): CharacterLook {
  const layers = figureLayers(who, (sheet) => art.has(sheet));
  return layers.head ? { sheet: layers.body, head: layers.head, recolour: figureRecolour(layers) } : { sheet: layers.body };
}

/** The slice of a Phaser sprite {@link CharacterAnimator} drives. */
export interface AnimatedSprite {
  setTexture(key: string, frame?: string | number): unknown;
  setOrigin(x: number, y: number): unknown;
  setScale(x: number, y?: number): unknown;
  play(
    key: string | { key: string; startFrame?: number },
    ignoreIfPlaying?: boolean,
  ): unknown;
  anims: {
    currentAnim: { key: string; frames: unknown[] } | null;
    currentFrame: unknown;
    timeScale: number;
  };
}

/**
 * A body sprite as its head layer reads it each frame (FS-4X983 R20): its clip, and how the scene
 * draws it: place, depth, origin, scale, turn, flip, alpha, visibility and tint.
 */
export interface LayerBody extends AnimatedSprite {
  readonly x: number;
  readonly y: number;
  readonly depth: number;
  readonly originX: number;
  readonly originY: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly rotation: number;
  readonly flipX: boolean;
  readonly flipY: boolean;
  readonly alpha: number;
  readonly visible: boolean;
  readonly tintTopLeft: number;
  readonly tintTopRight: number;
  readonly tintBottomLeft: number;
  readonly tintBottomRight: number;
  readonly tintMode: number;
}

/** The slice of a Phaser sprite a head layer is drawn on: set to its body's frame and display state. */
export interface HeadSprite {
  setTexture(key: string, frame?: string | number): unknown;
  setPosition(x: number, y: number): unknown;
  setDepth(depth: number): unknown;
  setOrigin(x: number, y: number): unknown;
  setScale(x: number, y?: number): unknown;
  setRotation(radians: number): unknown;
  setFlip(x: boolean, y: boolean): unknown;
  setAlpha(alpha: number): unknown;
  setVisible(visible: boolean): unknown;
  setTint(topLeft: number, topRight?: number, bottomLeft?: number, bottomRight?: number): unknown;
  setTintMode(mode: number): unknown;
}

/** Which of the optional clips a sheet carries ({@link CharacterMotion}). */
export interface SheetClips {
  run?: boolean;
  /** The off-hand clip, `attack_offhand` (FS-1J1CB §D): only the Berserker's. */
  offhand?: boolean;
  /** The class's baked roll, `roll` (FS-7P736 R15). */
  roll?: boolean;
}

/** How a swing is drawn beyond its aim ({@link CharacterMotion.attack}). */
export interface Swing {
  /** Keep the attack pose this long (ms) if that is longer than the clip. */
  holdMs?: number;
}

/**
 * The motion half, Phaser-free: measures the drawn velocity, keeps the facing, and times the
 * attack window, then asks {@link selectAnimation} for the clip.
 */
export class CharacterMotion {
  private velocity = { vx: 0, vy: 0 };
  private last?: Point;
  private attackEnds = -Infinity;
  private aim?: Point;
  private holding?: Point;
  private guarding = false;
  /** Swings this motion has started: the even ones the right hand's, the odd the left's (FS-1J1CB R29). */
  private swings = 0;
  /** The swing running is on the off hand: the last {@link attack} took the left. */
  private leftHand = false;
  /** The way the body rolls while it rolls (FS-7P736 R15), told every frame; none when it is not. */
  private rolling?: Point;

  private readonly clips: Required<SheetClips>;

  /**
   * `clips.run`: the sheet carries the `run` clip (FS-JS7C8 §A), so a moving class runs.
   * `clips.offhand`: it carries `attack_offhand` (the Berserker's, FS-1J1CB §D), so each swing
   * takes the other hand from the one before.
   */
  constructor(
    public facing: Facing8 = "se",
    private readonly attackMs = PLACEHOLDER_ATTACK_MS,
    clips: SheetClips = {},
  ) {
    this.clips = {
      run: clips.run ?? false,
      offhand: clips.offhand ?? false,
      roll: clips.roll ?? false,
    };
  }

  /**
   * Whether the body is rolling, and which world way (FS-7P736 R15), told every frame. A roll is the
   * newest thing the body did: a swing still running is cut short, as a raised guard cuts it. Whether
   * this started a roll.
   */
  roll(dir: Point | undefined, now: number): boolean {
    const started = dir !== undefined && this.rolling === undefined;
    if (started) this.attackEnds = Math.min(this.attackEnds, now);
    this.rolling = dir && { ...dir };
    return started;
  }

  /**
   * Starts the attack clip, facing `aim` (a world vector toward the target) when given. A new
   * attack restarts the window: skill cooldowns are shorter than the clip, and every cast the
   * server receives should show a swing.
   *
   * `swing.holdMs` keeps the attack pose for longer than the clip, its last frame held: the
   * warrior's charge, played as `attack` while the server carries the body. A hold shorter than
   * the clip changes nothing.
   *
   * On a sheet with the off-hand clip every attack, a charge and one cut short included, takes
   * the other hand from the one before, the right first (FS-1J1CB R29).
   */
  attack(now: number, aim?: Point, swing: Swing = {}): void {
    this.attackEnds = now + Math.max(this.attackMs, swing.holdMs ?? 0);
    this.leftHand = this.clips.offhand && this.swings++ % 2 === 1;
    this.aim = aim && (aim.x !== 0 || aim.y !== 0) ? { ...aim } : undefined;
  }

  /**
   * Stands the character in its idle clip turned to `aim` (a world vector), from the next step
   * until it is let go with undefined: an archer drawing a Shadow Shot (FS-JTNPR req 10). The
   * facing it was turned to is kept once let go.
   */
  holdAim(aim: Point | undefined): void {
    this.holding = aim ? { ...aim } : undefined;
  }

  /**
   * Whether the Mercenary's parry stance is up (FS-MAMHR §G.35), told every frame. Raising it is
   * the newest thing he did: a swing still running is cut short so the guard shows at once, while
   * a cut thrown inside the stance plays over it. Whether this raised the guard.
   */
  guard(up: boolean, now: number): boolean {
    const raised = up && !this.guarding;
    if (raised) this.attackEnds = Math.min(this.attackEnds, now);
    this.guarding = up;
    return raised;
  }

  /**
   * Takes on `from`'s motion: its facing, its measured pace, a swing, a held aim, a guard and a roll
   * under way. A body changing sheet mid-scene goes on as it was (FS-1J1CB R21), save the hand:
   * its next swing is the right one (R30), as for a body first seen mid-session.
   */
  carry(from: CharacterMotion): void {
    this.facing = from.facing;
    this.velocity = { ...from.velocity };
    this.last = from.last && { ...from.last };
    this.attackEnds = from.attackEnds;
    this.aim = from.aim;
    this.holding = from.holding;
    this.guarding = from.guarding;
    this.rolling = from.rolling;
  }

  /** One frame: `pos` is the world position just drawn, `deltaMs` the frame's length. */
  step(pos: Point, now: number, deltaMs: number, dead: boolean): AnimationChoice {
    if (this.last && deltaMs > 0) {
      const k = 1 - Math.exp(-deltaMs / SPEED_SMOOTHING_MS);
      const vx = ((pos.x - this.last.x) * 1000) / deltaMs;
      const vy = ((pos.y - this.last.y) * 1000) / deltaMs;
      this.velocity = {
        vx: this.velocity.vx + (vx - this.velocity.vx) * k,
        vy: this.velocity.vy + (vy - this.velocity.vy) * k,
      };
    }
    this.last = { x: pos.x, y: pos.y };

    const attacking = now < this.attackEnds;
    const choice = selectAnimation({
      velocity: this.velocity,
      facing: this.facing,
      attacking,
      dead,
      aim: attacking ? this.aim : undefined,
      holding: this.holding,
      guarding: this.guarding,
      run: this.clips.run,
      offhand: this.leftHand,
      rolling: this.rolling,
      roll: this.clips.roll,
    });
    this.facing = choice.facing;
    return choice;
  }
}

/** A character's clip on its sprite: {@link CharacterMotion} plus the sheet it plays from. */
export class CharacterAnimator {
  readonly sheet: string;
  /** False when the sheet is missing or its atlas failed: the scene keeps its placeholder. */
  readonly baked: boolean;
  private readonly motion: CharacterMotion;
  /** Set by {@link attack}: the next attack frame replays from the start, even on the same key. */
  private swingPending = false;
  /** Set as the guard is raised: the parry clip raises from its first frame. */
  private guardPending = false;
  /** Whether the sheet carries the parry clip: only the Mercenary's does (FS-MAMHR §G.35). */
  private readonly guards: boolean;
  /** Set as a roll starts: the roll clip plays from its first frame. */
  private rollPending = false;
  /**
   * Whether the sheet carries its class's baked roll (FS-7P736 R15). Without it the scene draws the
   * in-code tumble over the sprite while it rolls (`rollDraw.ts`).
   */
  readonly rolls: boolean;
  /**
   * The sprite scale that draws the sheet at its true size: 1 over its `scale` (a 2x sheet's
   * 0.5, FS-HF0WW). Not a size: markers, the crown and the footprint stay screen px. 1
   * when there is no baked sheet.
   */
  readonly artScale: number;
  /**
   * The head layer drawn over the body (FS-4X983 R19), when the look names one and it is in with its
   * idle clip; undefined on a whole-figure sheet, whose head sprite the animator keeps hidden.
   */
  readonly head?: string;

  private readonly variant?: string;
  /** The layers' tones (FS-4X983 §C), set on each sprite as it is dressed; none on a whole figure. */
  private readonly recolour?: FigureRecolour;
  /** The clip chosen at the last {@link step}: what a re-dress carries on ({@link redress}). */
  private chosen?: AnimationChoice;

  /** `who` is a server class (`characterSheet`), or the {@link CharacterLook} to draw. */
  constructor(
    private readonly art: ArtLibrary,
    who: string | undefined | CharacterLook,
    facing: Facing8 = "se",
  ) {
    const look = typeof who === "object" ? who : { sheet: characterSheet(who) };
    this.sheet = look.sheet;
    this.variant = look.variant;
    this.recolour = look.recolour;
    this.head = look.head && art.sheet(look.head)?.animations.idle ? look.head : undefined;
    const attack = art.sheet(this.sheet)?.animations.attack;
    this.baked = this.carries("idle");
    this.guards = this.carries("parry");
    this.rolls = this.baked && this.carries("roll");
    const sheet = this.baked ? art.sheet(this.sheet) : undefined;
    this.artScale = sheet ? 1 / sheetScale(sheet) : 1;
    this.motion = new CharacterMotion(
      facing,
      attack && attack.fps > 0
        ? (attack.frames[0].length / attack.fps) * 1000
        : PLACEHOLDER_ATTACK_MS,
      {
        run: this.carries("run"),
        offhand: this.carries("attack_offhand"),
        roll: this.rolls,
      },
    );
  }

  get facing(): Facing8 {
    return this.motion.facing;
  }

  /**
   * The sheet's head height, px above the anchor (manifest `crown`), where name plates and HP
   * bars sit; undefined when there is no baked sheet, or it records none.
   */
  get crown(): number | undefined {
    if (!this.baked) return undefined;
    const body = this.art.sheet(this.sheet)?.crown;
    // a crest or knot may stand over the body's crown: the marker rides the higher (FS-4X983 R20)
    const head = this.head === undefined ? undefined : this.art.sheet(this.head)?.crown;
    return head === undefined || body === undefined ? body : Math.max(body, head);
  }

  /** Starts a swing from its first frame; `swing` as {@link CharacterMotion.attack}. */
  attack(now: number, aim?: Point, swing?: Swing): void {
    this.motion.attack(now, aim, swing);
    this.swingPending = true;
  }

  /** Holds the idle clip turned to `aim`; as {@link CharacterMotion.holdAim}. */
  holdAim(aim: Point | undefined): void {
    this.motion.holdAim(aim);
  }

  /**
   * The parry stance is up or down (FS-MAMHR §G.35); as {@link CharacterMotion.guard}. A sheet
   * without the parry clip keeps whatever it was playing.
   */
  guard(up: boolean, now: number): void {
    if (this.motion.guard(up && this.guards, now)) this.guardPending = true;
    else if (!up) this.guardPending = false;
  }

  /**
   * Whether the body is rolling and which world way (FS-7P736 R15), told every frame; as
   * {@link CharacterMotion.roll}. A sheet with the roll clip plays it from its first frame.
   */
  roll(dir: Point | undefined, now: number): void {
    if (this.motion.roll(dir, now)) this.rollPending = this.rolls;
    else if (!dir) this.rollPending = false;
  }

  step(pos: Point, now: number, deltaMs: number, dead: boolean): AnimationChoice {
    this.chosen = this.motion.step(pos, now, deltaMs, dead);
    return this.chosen;
  }

  /**
   * A new animator for `look`, carrying this one's motion and the clip it last chose: a body
   * re-dressed in its spec look (FS-1J1CB R21-R22, ADR-0071 Decision 3's swap). Put it on the
   * body's own sprite with {@link redress}.
   */
  wearing(look: CharacterLook): CharacterAnimator {
    const next = new CharacterAnimator(this.art, look, this.motion.facing);
    next.motion.carry(this.motion);
    next.chosen = this.chosen;
    next.swingPending = this.swingPending;
    next.guardPending = this.guardPending;
    next.rollPending = this.rollPending && next.rolls;
    return next;
  }

  /**
   * Puts this sheet on a sprite that was playing another's, between one frame and the next: dressed
   * as {@link dress} does, then the clip it carries played on at its place ({@link show}), so the
   * sprite never goes without a texture and the stride or swing does not restart.
   */
  redress(sprite: AnimatedSprite, size?: number): void;
  redress(sprite: LayerBody, size: number, head: HeadSprite | undefined): void;
  redress(sprite: AnimatedSprite, size = 1, head?: HeadSprite): void {
    this.dress(sprite as LayerBody, size, head);
    if (this.chosen) this.show(sprite as LayerBody, this.chosen, head);
  }

  /**
   * Puts the sheet on a sprite, standing on its footprint: the anchor is where the feet meet
   * the ground, so the sprite's position is the projection of the world position (FS-2325V §E.5).
   * `size` is how large to draw it (a menu figure's 1.5, a monster's tier); the sprite's scale is
   * that times {@link artScale}, so a 2x sheet stands exactly as large as a 1x one would.
   */
  dress(sprite: AnimatedSprite, size?: number): void;
  dress(sprite: LayerBody, size: number, head: HeadSprite | undefined): void;
  dress(sprite: AnimatedSprite, size = 1, head?: HeadSprite): void {
    const frame = this.art.resolve(this.sheet, {
      animation: this.clip("idle"),
      direction: directionIndex(this.motion.facing),
    });
    if (frame.placeholder) sprite.setTexture(frame.texture);
    else sprite.setTexture(frame.texture, frame.frame);
    sprite.setOrigin(frame.anchor.x, frame.anchor.y);
    sprite.setScale(size * this.artScale);
    paintRecolour(sprite as RecolourSprite, this.recolour?.body);
    if (head) this.follow(sprite as LayerBody, head);
  }

  /**
   * Plays the chosen clip. The same clip carries on (a finished attack, guard or death holds its
   * last frame rather than replaying) unless a new attack or guard was started; a looping clip
   * turning to a new facing keeps its place in the cycle, so a stride does not restart at every
   * turn. A clip continuing from another sheet (a re-dress, FS-VHGE7 §F R48) keeps its place too, a
   * one-shot included, and so does an off-hand swing re-dressed onto a sheet whose motion swings the
   * right hand (FS-1J1CB R30): it carries on as `attack` from as far through as it got.
   */
  show(sprite: AnimatedSprite, choice: AnimationChoice): void;
  show(sprite: LayerBody, choice: AnimationChoice, head: HeadSprite | undefined): void;
  show(sprite: AnimatedSprite, choice: AnimationChoice, head?: HeadSprite): void {
    this.play(sprite, choice);
    if (head) this.follow(sprite as LayerBody, head);
  }

  /**
   * The head layer onto the body's frame and the body's display state (FS-4X983 R19, R20): the same
   * clip, facing and frame on the head's own sheet, the same place, depth, origin, scale, turn, flip,
   * alpha, visibility and tint, and the head's own skin and hair tones (FS-4X983 §C). `show` calls
   * it; a scene that changes the body after `show` (the run's tumble, a lift, a hit's flash) calls it again once everything has (its post-update). Off a
   * layered look, or a frame the head has none of, the head is hidden.
   */
  follow(body: LayerBody, head: HeadSprite): void {
    const frame = this.head ? this.headFrame(body) : undefined;
    if (!frame) return void head.setVisible(false);
    head.setTexture(frame.texture, frame.frame);
    paintRecolour(head as RecolourSprite, this.recolour?.head);
    head.setPosition(body.x, body.y);
    head.setDepth(body.depth);
    head.setOrigin(body.originX, body.originY);
    head.setScale(body.scaleX, body.scaleY);
    head.setRotation(body.rotation);
    head.setFlip(body.flipX, body.flipY);
    head.setAlpha(body.alpha);
    head.setVisible(body.visible);
    head.setTint(body.tintTopLeft, body.tintTopRight, body.tintBottomLeft, body.tintBottomRight);
    head.setTintMode(body.tintMode);
  }

  /**
   * The head's frame for the body's: the body's clip, direction and frame index on the head's sheet,
   * or, before the body plays one of this sheet's clips, the idle frame it was dressed in.
   */
  private headFrame(body: AnimatedSprite): { texture: string; frame: string } | undefined {
    if (!this.head) return undefined;
    const current = body.anims.currentAnim;
    const playing = current && sheetOf(current.key) === this.sheet;
    const frame = this.art.resolve(this.head, {
      animation: playing ? animationOf(current.key) : this.clip("idle"),
      direction: playing ? directionOf(current.key) : directionIndex(this.motion.facing),
      index: playing ? Math.max(0, current.frames.indexOf(body.anims.currentFrame)) : 0,
    });
    return frame.placeholder ? undefined : { texture: frame.texture, frame: frame.frame };
  }

  /** The body's half of {@link show}: the chosen clip on the body's sprite. */
  private play(sprite: AnimatedSprite, choice: AnimationChoice): void {
    const clip = this.clip(choice.animation);
    const key = this.art.animationKey(this.sheet, clip, choice.direction);
    if (!key) return;
    const anims = sprite.anims;
    const current = anims.currentAnim;
    if (SWINGS.has(choice.animation) && this.swingPending) {
      this.swingPending = false;
      sprite.play({ key, startFrame: 0 });
    } else if (choice.animation === "parry" && this.guardPending) {
      this.guardPending = false;
      sprite.play({ key, startFrame: 0 });
    } else if (choice.animation === "roll" && this.rollPending) {
      this.rollPending = false;
      sprite.play({ key, startFrame: 0 });
    } else if (current?.key !== key) {
      const from = current ? animationOf(current.key) : undefined;
      const at = current ? Math.max(0, current.frames.indexOf(anims.currentFrame)) : 0;
      let startFrame = 0;
      if (current && from === clip && (this.loops(clip) || sheetOf(current.key) !== this.sheet))
        startFrame = Math.min(at, this.frameCount(clip) - 1);
      // a swing re-dressed mid-shot onto the other hand's clip (FS-1J1CB R30): it carries on
      // from as far through as this one got, rather than drawing the shot again from the start
      else if (current && from !== clip && from && this.swingClips.has(from) && this.swingClips.has(clip))
        startFrame = Math.min(
          this.frameCount(clip) - 1,
          Math.floor((at * this.frameCount(clip)) / Math.max(1, current.frames.length)),
        );
      sprite.play({ key, startFrame });
    }
    anims.timeScale = choice.timeScale;
  }

  /** The manifest clips one swing may play: the attack with either hand. */
  private get swingClips(): ReadonlySet<string> {
    return new Set([...SWINGS].map((a) => this.clip(a)));
  }

  /** Whether the sheet carries `animation`, under this look's palette variant. */
  private carries(animation: CharacterAnimation): boolean {
    return this.art.animationKey(this.sheet, this.clip(animation)) !== undefined;
  }

  private frameCount(clip: string): number {
    return this.art.sheet(this.sheet)?.animations[clip]?.frames[0]?.length ?? 1;
  }

  private loops(clip: string): boolean {
    return this.art.sheet(this.sheet)?.animations[clip]?.loop ?? false;
  }

  /** The manifest animation a clip plays under this look's palette variant. */
  private clip(animation: CharacterAnimation): string {
    return variantClip(animation, this.variant);
  }
}

/** `sheet/animation/direction` (library.ts `animationName`) → `animation`. */
const animationOf = (key: string) => key.split("/")[1];
/** `sheet/animation/direction` (library.ts `animationName`) → `sheet`. */
const sheetOf = (key: string) => key.split("/")[0];
/** `sheet/animation/direction` (library.ts `animationName`) → `direction`. */
const directionOf = (key: string) => Number(key.split("/")[2]);

/** The clips an attack plays, moving or not: `attack`, with either hand (FS-1J1CB R29). */
const SWINGS: ReadonlySet<CharacterAnimation> = new Set(["attack", "attack_offhand"]);
