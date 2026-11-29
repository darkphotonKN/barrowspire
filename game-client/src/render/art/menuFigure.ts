/**
 * A baked character shown in a menu (FS-2325V §F): the class's own sheet, the one that walks in
 * the run, idle on a lit plinth and facing the viewer; its attack plays once when it is picked.
 * The creator's preview turns it through the eight facings (`setFacing`, FS-KHVYR R27).
 *
 *   const hero = new MenuFigure(this, art, x, feetY, char.className, { scale: 1.5 });
 *   hero.setClass("mage");   // swaps sheet, plays the mage's attack
 *   hero.flourish();          // the attack again, same class
 *
 * The figure drives itself from the scene's update event and stops when it (or a parent
 * container) is destroyed, or the scene shuts down. With no art it stands the library's neutral
 * placeholder on the plinth, and never throws (FS-2325V "Edge States").
 *
 * The class → sheet rule and the clip playback are the run's own (`characterSheet`,
 * `CharacterAnimator`), so what a menu shows cannot drift from what walks.
 *
 * Given a character's choices (`figure`), it is that character's layered figure (FS-4X983 R31, R32):
 * its base look's body sheet and the head its race, gender and appearance resolve to (`figureLook`),
 * a head sprite over the body in the same container, cropped with it in a portrait. Without them it
 * draws the class's whole-figure sheet, as before. A head on a head group the menu did not preload
 * (R28, {@link withShownHeads}) is fetched through `fetch`, the race's default head drawn until it
 * lands (R27).
 */

import type Phaser from "phaser";
import { palette, shade, tint } from "@/utils/canvasPalette";
import { addTorchPool } from "@/ui/menuChrome";
import type { Facing8 } from "@/render/iso/facing";
import type { AnimationChoice, FigureWho } from "./animationSelect";
import { CharacterAnimator, figureLook } from "./character";
import { addHeadSprite, type OnDemandArt } from "./phaser";
import type { ArtLibrary } from "./library";
import { directionIndex, screenStep, sheetScale } from "./manifest";
import { figureGroups, withFigureGroups, type ListedArt, type SceneGroups } from "./sceneArt";

/**
 * In screen px: a menu never draws a figure smaller than the game does (1 screen px per 1x px),
 * nor past 1.5x that (§F.3). A 2x sheet's frame at 1 is drawn at half its baked px (FS-HF0WW).
 */
export const MIN_MENU_SCALE = 1;
export const MAX_MENU_SCALE = 1.5;

/** A menu figure stands still, looking at the camera: on the 2:1 iso camera that is `se`. */
export const MENU_FACING: Facing8 = "se";

/** Headroom kept above the crown in a portrait, so the top of the head is not clipped flat. */
const PORTRAIT_HEADROOM = 4;
/** Plinth width per 1x of figure scale: a little wider than a player's stance. */
const PLINTH_WIDTH = 104;

export interface MenuFigureOptions {
  /** Of the baked frame, clamped to {@link MIN_MENU_SCALE}..{@link MAX_MENU_SCALE}. Default 1. */
  scale?: number;
  /**
   * A head-and-shoulders crop, for roster cards too small for the whole figure, at 1x and
   * without a plinth. The figure's (x, y) is then the top centre of this window.
   */
  portrait?: { width: number; height: number };
  /**
   * The character's race, gender and appearance, from its read (FS-KHVYR), any absent: the figure is
   * then layered in them (FS-4X983 R22, R32), in its class's base look.
   */
  figure?: MenuChoices;
  /**
   * The scene's on-demand art (`onDemandArt`): a head its preload did not bring is fetched, and the
   * figure re-dressed in it once it lands (FS-4X983 R26, R27). Without it the figure keeps the
   * race's default head.
   */
  fetch?: Pick<OnDemandArt, "fetch">;
  /**
   * The creator's preview (FS-4X983 R34): a layered figure drawn bareheaded, on its class's preview
   * body and a hair-on head where they are baked (the male knight, both archers), fetched through
   * `fetch` and the helmed base look drawn until they land; the others' base looks are bareheaded
   * already. The preview's attack is drawn facing the viewer only: in another facing it idles.
   */
  bareheaded?: boolean;
}

/** What a menu knows of a character's looks beyond its class: the creator's choices. */
export type MenuChoices = Pick<FigureWho, "race" | "gender" | "appearance">;

/** A character a menu shows: its class and its choices. */
export interface ShownCharacter extends MenuChoices {
  className: string;
}

/**
 * A menu scene's preload set with the head groups of the characters it shows (FS-4X983 R28), each in
 * its base look as a menu draws it, read from `art`'s manifest; each group once.
 */
export function withShownHeads(groups: SceneGroups, shown: readonly ShownCharacter[], art: ListedArt): SceneGroups {
  return withFigureGroups(groups, shown.map(({ className, race, gender, appearance }) => ({ class: className, race, gender, appearance })), art);
}

/** What a figure's head is fetched through: the scene's `onDemandArt`. */
type HeadFetch = Pick<OnDemandArt, "fetch">;

/**
 * Per scene's fetch, per group: the figures waiting on it, or null once it has landed. `onDemandArt`
 * answers only a group's first asker, so a menu asks once a group and fans its landing out to every
 * figure still waiting (the roster's portraits, the hero, a card rebuilt mid-fetch), as `SpecLooks`
 * does for the worlds' bodies. Keyed weakly by the fetch, so a scene's waits go with it.
 */
const waiting = new WeakMap<HeadFetch, Map<string, Set<() => void> | null>>();

/**
 * Waits `redress` on `group`'s landing through `fetch`, which is asked for it only by the first
 * figure to wait; a group landed already waits nothing. Returns how to stop waiting.
 */
function awaitGroup(fetch: HeadFetch, group: string, redress: () => void): () => void {
  let groups = waiting.get(fetch);
  if (!groups) waiting.set(fetch, (groups = new Map()));
  const known = groups.get(group);
  if (known === null) return () => undefined;
  const figures = known ?? new Set<() => void>();
  figures.add(redress);
  if (!known) {
    groups.set(group, figures);
    fetch.fetch(group, () => {
      groups.set(group, null);
      for (const figure of [...figures]) figure();
      figures.clear();
    });
  }
  return () => void figures.delete(redress);
}

export class MenuFigure {
  /** Holds the plinth and the figure; its position is where the feet stand. */
  readonly container: Phaser.GameObjects.Container;
  private readonly sprite: Phaser.GameObjects.Sprite;
  /** The head layer's sprite over {@link sprite}: a layered figure's only, made with its first choices. */
  private head?: Phaser.GameObjects.Sprite;
  private figure?: MenuChoices;
  private playerClass: string | undefined;
  private readonly scale: number;
  /** Where the figure looks: the viewer, unless a turning preview sets another. */
  private facing: Facing8 = MENU_FACING;
  /** When the attack picked last finishes; the figure idles from then on. */
  private attackEnds = -Infinity;
  private animator: CharacterAnimator;
  private destroyed = false;
  /** Stops the waits on the groups its head is on (FS-4X983 R26). */
  private unwait: (() => void)[] = [];
  /**
   * A trimmed sheet's portrait window, set again after every frame change. Phaser (3.90 and
   * 4.2.1 alike) crops a trimmed frame by overwriting the crop with its overlap with that frame's
   * cut (`Frame.setCropUVs`), and crops the next frame of the animation from that overlap
   * (`TextureCrop.setFrame` → `updateCropUVs`), so the window would shrink as the clip plays.
   */
  private trimmedCrop?: [x: number, y: number, width: number, height: number];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly art: ArtLibrary,
    x: number,
    y: number,
    playerClass: string | undefined,
    private readonly options: MenuFigureOptions = {},
  ) {
    const portrait = options.portrait !== undefined;
    this.scale = portrait
      ? MIN_MENU_SCALE
      : Math.min(MAX_MENU_SCALE, Math.max(MIN_MENU_SCALE, options.scale ?? 1));

    this.container = scene.add.container(x, y);
    if (!portrait) {
      const pool = PLINTH_WIDTH * this.scale * 2.4;
      this.container.add([
        addTorchPool(scene, 0, 0, pool, pool * 0.55),
        this.plinth(),
      ]);
    }

    this.figure = options.figure;
    this.playerClass = playerClass;
    this.animator = this.animatorFor(playerClass);
    this.sprite = scene.add.sprite(0, 0, "").setScale(this.scale);
    this.container.add(this.sprite);
    if (this.figure) this.head = addHeadSprite(scene, this.sprite, this.container);
    this.dress();
    this.fetchHead();

    scene.events.on("update", this.tick);
    scene.events.once("shutdown", this.destroy);
    this.container.once("destroy", this.detach);
  }

  /** False when the sheet is missing: the plinth holds a neutral placeholder. */
  get baked(): boolean {
    return this.animator.baked;
  }

  /**
   * Shows another class's sheet and plays its attack once, as a pick does; a layered figure in
   * `figure`'s choices when given (the first ones a figure made without them gets make its head),
   * else in the ones it had.
   */
  setClass(playerClass: string | undefined, flourish = true, figure?: MenuChoices): void {
    if (this.destroyed) return;
    if (figure) {
      this.figure = figure;
      this.head ??= addHeadSprite(this.scene, this.sprite, this.container);
    }
    this.playerClass = playerClass;
    this.animator = this.animatorFor(playerClass);
    this.sprite.anims?.stop?.();
    this.dress();
    if (flourish) this.flourish();
    this.fetchHead();
  }

  /** Faces the figure one of the eight ways from the next frame on, the clip it plays kept. */
  setFacing(facing: Facing8): void {
    this.facing = facing;
  }

  /** Plays the attack once from the start, in the figure's facing. Picking again restarts it. */
  flourish(): void {
    if (this.destroyed || !this.animator.baked) return;
    const now = this.scene.time.now;
    const durationMs = this.attackMs();
    if (durationMs > 0) this.attackEnds = now + durationMs;
    this.animator.attack(now);
  }

  readonly destroy = (): void => {
    if (this.destroyed) return;
    this.detach();
    this.container.destroy();
  };

  private readonly detach = (): void => {
    this.destroyed = true;
    this.stopWaiting();
    this.scene.events.off("update", this.tick);
    this.scene.events.off("shutdown", this.destroy);
  };

  private readonly tick = (): void => {
    if (this.destroyed || !this.animator.baked) return;
    this.animator.show(this.sprite, this.pose(this.scene.time.now), this.head);
    // after the clip has stepped this frame (the scene's sprites update first), before drawing
    if (this.trimmedCrop) {
      this.sprite.setCrop(...this.trimmedCrop);
      this.head?.setCrop(...this.trimmedCrop);
    }
  };

  /**
   * The groups a layered figure's head is on, where its head is not in: each fetched, and once one
   * lands the figure re-dressed in what is in by then (FS-4X983 R26, R27). A figure gone meanwhile
   * has stopped waiting; one re-classed waits on its new groups alone.
   */
  private fetchHead(): void {
    this.stopWaiting();
    const fetch = this.options.fetch;
    if (!fetch || !this.figure) return;
    const redress = () => {
      if (this.destroyed) return;
      const next = this.animatorFor(this.playerClass);
      if (next.sheet === this.animator.sheet && next.head === this.animator.head) return;
      this.animator = next;
      this.dress();
    };
    for (const group of figureGroups(this.art, this.who(this.playerClass, this.figure)))
      this.unwait.push(awaitGroup(fetch, group, redress));
  }

  private stopWaiting(): void {
    this.unwait.forEach((stop) => stop());
    this.unwait = [];
  }

  /** Who a layered figure resolves as: the class, the choices, and bareheaded for the creator's (R34). */
  private who(playerClass: string | undefined, figure: MenuChoices): FigureWho {
    return { class: playerClass, ...figure, ...(this.options.bareheaded ? { bareheaded: true } : {}) };
  }

  /** The class's whole figure, or with the character's choices its layered base look (R32). */
  private animatorFor(playerClass: string | undefined): CharacterAnimator {
    return new CharacterAnimator(this.art, this.figure ? figureLook(this.art, this.who(playerClass, this.figure)) : playerClass);
  }

  /** Whether the sheet's attack is drawn in the figure's facing: a preview's is in `se` alone (R34). */
  private attacksFacing(): boolean {
    const frames = this.art.sheet(this.animator.sheet)?.animations.attack?.frames[directionIndex(this.facing)];
    return frames !== undefined && frames.some((frame) => !frame.empty);
  }

  private pose(now: number): AnimationChoice {
    return {
      animation: now < this.attackEnds && this.attacksFacing() ? "attack" : "idle",
      facing: this.facing,
      direction: directionIndex(this.facing),
      timeScale: 1,
    };
  }

  /**
   * Puts the current sheet on the sprite at the figure's scale (a 2x sheet drawn at half that,
   * `CharacterAnimator.dress`), cropped to a portrait if this is one.
   */
  private dress(): void {
    this.animator.dress(this.sprite, this.scale, this.head);
    this.trimmedCrop = undefined;
    const portrait = this.options.portrait;
    if (!portrait) return;
    const crop = this.cropPortrait(portrait);
    // the head stands, and is cut, where the body is (FS-4X983 R20)
    if (this.head) {
      this.animator.follow(this.sprite, this.head);
      if (crop) this.head.setCrop(...crop);
      else this.head.setCrop();
    }
  }

  /**
   * A portrait's head-and-shoulders window on the body, over the figure's higher crown: the crop,
   * none for the placeholder.
   */
  private cropPortrait(portrait: { width: number; height: number }): [number, number, number, number] | undefined {
    const sheet = this.animator.baked
      ? this.art.sheet(this.animator.sheet)
      : undefined;
    if (!sheet) {
      // The placeholder is small enough to stand whole in the window, feet on its bottom edge.
      this.sprite.setCrop();
      this.sprite.setPosition(0, portrait.height);
      return undefined;
    }
    // The window and the head are screen px; the crop is in the frame's own px, `k` of them to
    // a screen px (FS-HF0WW). At 1.5 a screen px is a whole frame px only on even screen px
    // (ADR-0076), so the window's left and top edges step out to that grid and its size up to it:
    // the crop is whole frame px, never a half px that would sample between texels.
    const k = sheetScale(sheet);
    const step = screenStep(sheet);
    const down = (v: number) => Math.floor(v / step) * step;
    const up = (v: number) => Math.ceil(v / step) * step;
    const anchorX = Math.round((sheet.anchor.x * sheet.frameWidth) / k);
    const anchorY = Math.round((sheet.anchor.y * sheet.frameHeight) / k);
    const above =
      anchorY -
      down(
        anchorY -
          Math.min(anchorY, (this.animator.crown ?? anchorY) + PORTRAIT_HEADROOM),
      );
    const crop: [number, number, number, number] = [
      down(anchorX - Math.round(portrait.width / 2)) * k,
      (anchorY - above) * k,
      up(portrait.width) * k,
      up(portrait.height) * k,
    ];
    this.sprite.setCrop(...crop);
    if (sheet.trimmed) this.trimmedCrop = crop;
    this.sprite.setPosition(0, above);
    return crop;
  }

  /** The sheet's attack clip length; 0 when there is none to play. */
  private attackMs(): number {
    const attack = this.art.sheet(this.animator.sheet)?.animations.attack;
    return attack && attack.fps > 0
      ? (attack.frames[0].length / attack.fps) * 1000
      : 0;
  }

  /**
   * A round stone plinth, seen from the isometric camera (2:1), lit by a pool of bone light from
   * above and edged in iron, the menus' Bone & Soot (design-guideline "UI Chrome"). The figure's
   * own baked shadow falls on its top face.
   */
  private plinth(): Phaser.GameObjects.Graphics {
    const w = PLINTH_WIDTH * this.scale;
    const h = w / 2;
    const depth = 10 * this.scale;
    const g = this.scene.add.graphics();

    // The drum: shadowed side, then the lit top face, a bone lift toward the key light.
    g.fillStyle(shade(palette.wall, 0.45), 1);
    g.fillEllipse(0, depth, w, h);
    g.fillRect(-w / 2, 0, w, depth);
    g.fillStyle(palette.wall, 1);
    g.fillEllipse(0, 0, w, h);
    g.fillStyle(tint(palette.wall, 0.12), 0.9);
    g.fillEllipse(-w * 0.06, -h * 0.05, w * 0.82, h * 0.78);
    g.fillStyle(palette.menu.torch, 0.08);
    g.fillEllipse(-w * 0.1, -h * 0.08, w * 0.55, h * 0.5);
    // 1px iron rims: the top edge, and the foot of the drum.
    g.lineStyle(1, palette.menu.frameBright, 0.7);
    g.strokeEllipse(0, 0, w, h);
    g.lineStyle(1, palette.menu.frame, 0.4);
    g.strokeEllipse(0, depth, w, h);
    return g;
  }
}
