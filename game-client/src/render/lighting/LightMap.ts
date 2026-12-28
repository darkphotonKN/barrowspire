/**
 * The light-map (FS-2325V §C.7, guideline "Lighting"): a camera-fixed layer that multiplies the
 * lit world, refilled each frame with the world's ambient, with an additive radial pool per light
 * source in view and the player's torch. Flame halos draw just above it; the vignette (905) and
 * the HUD (1000) stay above both.
 *
 * Built once, restamped per frame, never rebuilt: its texture lives in the game's texture manager
 * under one key, so a scene restart on reconnect reuses it rather than allocating another.
 */

import * as Phaser from "phaser";
import type { Point } from "@/render/iso";
import { viewRect } from "@/render/viewport";
import {
  HALO_DEPTH,
  LIGHTMAP_DEPTH,
  PLAYER_TORCH,
  cullInto,
  flickerAt,
  type LightSource,
} from "./lighting";

// the depths are the pure module's, so a Phaser-free caller (the dev gallery's cards) reads them too
export { HALO_DEPTH, LIGHTMAP_DEPTH };

const TEXTURE_KEY = "lightmap";
const FALLOFF_KEY = "lightmap:falloff";
const HALO_KEY = "lightmap:halo";
const FALLOFF_SIZE = 256;
const HALO_SIZE = 64;

/**
 * The light-map's px per backing px, each way. It holds only soft gradients, stretched back smoothly,
 * so a quarter looks the same and its refill and pools cost a sixteenth of the fill each frame.
 */
export const LIGHTMAP_SHARE = 1 / 4;

/** A halo's radius as a share of its source's pool radius. */
const HALO_SHARE = 0.16;
const HALO_ALPHA = 0.55;
/** How fast the carried pool fades when the player has gone (escaped or died), per frame. */
const CARRY_FADE = 0.92;
/** Short-lived sources lit at once (FS-KYPQ9 §C.3); past it, the oldest is dropped. */
export const TRANSIENT_CAP = 16;

/** What a caller gives for a short-lived pool. It burns steady unless told to flicker. */
export type TransientSpec = Omit<LightSource, "flicker" | "seed"> &
  Partial<Pick<LightSource, "flicker" | "seed">>;

/**
 * A short-lived light (FS-KYPQ9 §C.1): move it by setting `x`/`y`, fade it through `intensity`
 * (0..1), and `remove()` it. It is the stamped source itself, so a move shows on the next frame.
 */
export interface TransientLight extends LightSource {
  /** False once removed, expired, dropped past the cap, or cleared. */
  readonly alive: boolean;
  /**
   * Kept but not stamped while true: its effect stands where the hide rule hides it
   * (FS-9PN7X §C.2). Its lifetime still counts.
   */
  hidden?: boolean;
  remove(): void;
}

interface Transient extends TransientLight {
  alive: boolean;
  lifetimeMs?: number;
  /** The frame time it was first stamped at; its lifetime counts from there. */
  bornAt?: number;
}

/**
 * A white radial falloff: a pool stamp takes its colour from the tint. Drawn once per game.
 * The white is the multiply identity (full light leaves the art as baked), not a palette colour.
 */
function ensureFalloff(
  scene: Phaser.Scene,
  key: string,
  size: number,
  core: number,
): void {
  if (scene.textures.exists(key)) return;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d")!;
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, "rgba(255, 255, 255, 1)");
  grad.addColorStop(core, "rgba(255, 255, 255, 0.55)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  scene.textures.addCanvas(key, canvas);
}

/** The light-map's size for a camera: {@link LIGHTMAP_SHARE} of its backing px, in whole px. */
function textureSize(cam: { width: number; height: number }): { width: number; height: number } {
  return { width: Math.ceil(cam.width * LIGHTMAP_SHARE), height: Math.ceil(cam.height * LIGHTMAP_SHARE) };
}

export class LightMap {
  private texture: Phaser.Textures.DynamicTexture;
  private readonly image: Phaser.GameObjects.Image;
  private readonly sources: LightSource[] = [];
  private readonly visible: LightSource[] = [];
  /** Short-lived sources, oldest first. Never holds fixed sources or the carried pool. */
  private readonly transients: Transient[] = [];
  private readonly visibleTransients: LightSource[] = [];
  private readonly halos: Phaser.GameObjects.Image[] = [];
  /** When a source's flame can be seen; absent means always. */
  private readonly haloWhen = new Map<LightSource, () => boolean>();
  private readonly carried: LightSource = {
    x: 0,
    y: 0,
    ...PLAYER_TORCH,
    seed: 0.5,
  };
  private carriedAlpha = 0;
  private carrying = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private ambient: number,
  ) {
    const cam = scene.cameras.main;
    ensureFalloff(scene, FALLOFF_KEY, FALLOFF_SIZE, 0.45);
    ensureFalloff(scene, HALO_KEY, HALO_SIZE, 0.3);

    const existing = scene.textures.exists(TEXTURE_KEY)
      ? (scene.textures.get(TEXTURE_KEY) as Phaser.Textures.DynamicTexture)
      : undefined;
    // a share of the backing store's px, so it follows the render scale (FS-ZAJMH R6)
    this.texture = existing ?? this.makeTexture(cam);

    this.image = scene.add
      .image(0, 0, TEXTURE_KEY)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(LIGHTMAP_DEPTH)
      .setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.fit(cam);

    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.clearTransient(),
    );
  }

  /**
   * A fixed light source (a sconce, a brazier, a lit window), in camera-world coordinates.
   * `haloWhen` says when its flame itself is in sight: a sconce under a roof lights the ground
   * around it, but its halo must not glow through the roof.
   */
  add(source: LightSource, haloWhen?: () => boolean): void {
    this.sources.push(source);
    if (haloWhen) this.haloWhen.set(source, haloWhen);
  }

  /**
   * Forgets one fixed source and its halo gate: the wall that held it was redrawn (a Spire room's
   * walls, FS-9PN7X §D.6), so the floor's light budget counts its replacement once. A source it
   * does not hold is left be.
   */
  remove(source: LightSource): void {
    const at = this.sources.indexOf(source);
    if (at >= 0) this.sources.splice(at, 1);
    this.haloWhen.delete(source);
  }

  /**
   * A short-lived pool (FS-KYPQ9 §C): a fireball's light, an impact's decay, an escape column.
   * Stamped like a fixed source but never given a flame halo, so under a roof it lights the floor
   * and shows nothing through it. Past {@link TRANSIENT_CAP} the oldest is dropped.
   *
   * Removal has one owner per light. A caller that runs its own clock removes the light itself
   * and passes no `lifetimeMs`: the effects runtime does this, removing each light on the same
   * timer that ends its tween and sprites. `lifetimeMs` is for a caller with no clock of its own:
   * the light-map then removes the light, counted in frame time from the first frame it is
   * stamped. Removal is idempotent either way (see {@link drop}), so a late `remove()` after an
   * expiry, a cap drop or a `clearTransient()` does nothing.
   */
  addTransient(spec: TransientSpec, lifetimeMs?: number): TransientLight {
    while (this.transients.length >= TRANSIENT_CAP)
      this.drop(this.transients[0]);
    const light: Transient = {
      flicker: 0,
      seed: 0,
      ...spec,
      alive: true,
      lifetimeMs,
      remove: () => this.drop(light),
    };
    this.transients.push(light);
    return light;
  }

  /** Removes every short-lived source (scene SHUTDOWN, and `resetRun` in the run). */
  clearTransient(): void {
    for (const t of this.transients) t.alive = false;
    this.transients.length = 0;
  }

  /**
   * Forget every fixed source and hide its halo: the walls that held them are gone with their
   * floor (FS-F6F88 req 33). The player's carried torch is not a fixed source and stays.
   */
  clear(): void {
    this.sources.length = 0;
    this.visible.length = 0;
    this.haloWhen.clear();
    for (const halo of this.halos) halo.setVisible(false);
  }

  setAmbient(ambient: number): void {
    this.ambient = ambient;
  }

  /**
   * How far the player's torch reaches: a world's look value (a tomb's smaller torch, FS-RSRDG §E
   * R34), its colour, intensity and flicker unchanged. {@link PLAYER_TORCH}'s until set.
   */
  setTorchRadius(radius: number): void {
    this.carried.radius = radius;
  }

  /** Where the player's torch is this frame, or null once there is no player to carry it. */
  carry(at: Point | null): void {
    this.carrying = at !== null;
    if (at) {
      this.carried.x = at.x;
      this.carried.y = at.y;
    }
  }

  /** Refill and restamp. Call once per frame. */
  update(timeMs: number): void {
    const cam = this.scene.cameras.main;
    this.fit(cam);
    // not `worldView`: Phaser computes it for origin 0.5, and the camera runs at origin 0
    const view = viewRect(cam);
    this.carriedAlpha = this.carrying ? 1 : this.carriedAlpha * CARRY_FADE;

    // Each pool is its own ADD stamp over the ambient fill: Phaser 4 switches the blend per
    // stamp as it plays the texture's commands back, so a stamp's transparent corners add
    // nothing to the pools under it. There are a few dozen sources at most, and only those in
    // view. The commands are buffered until render(), below.
    const scale = cam.zoomX * LIGHTMAP_SHARE;
    this.texture.fill(this.ambient, 1);
    const lit = cullInto(this.sources, view, this.visible);
    for (const s of lit) this.stamp(s, view, scale, timeMs, 1);
    this.expire(timeMs);
    for (const s of cullInto(this.transients, view, this.visibleTransients))
      if (!(s as Transient).hidden) this.stamp(s, view, scale, timeMs, 1);
    if (this.carriedAlpha > 0.01)
      this.stamp(this.carried, view, scale, timeMs, this.carriedAlpha);
    this.texture.render();

    this.placeHalos(lit, timeMs);
  }

  /** Drops short-lived sources whose lifetime has run out. */
  private expire(timeMs: number): void {
    for (let i = this.transients.length - 1; i >= 0; i--) {
      const t = this.transients[i];
      if (t.lifetimeMs === undefined) continue;
      t.bornAt ??= timeMs;
      if (timeMs - t.bornAt >= t.lifetimeMs) this.drop(t);
    }
  }

  /**
   * Takes a short-lived source out of the stamp list. Harmless to repeat: it finds the light by
   * identity, so a second call (a `remove()` after an expiry, a cap drop or a clear) finds
   * nothing and never takes out another light.
   */
  private drop(light: Transient): void {
    light.alive = false;
    const i = this.transients.indexOf(light);
    if (i >= 0) this.transients.splice(i, 1);
  }

  /** A pool at its place in the view, in the texture's px: `zoom` of them per world unit. */
  private stamp(
    s: LightSource,
    view: ReturnType<typeof viewRect>,
    zoom: number,
    timeMs: number,
    alpha: number,
  ): void {
    const f = flickerAt(timeMs, s.seed, s.flicker);
    this.texture.stamp(
      FALLOFF_KEY,
      undefined,
      (s.x - view.x) * zoom,
      (s.y - view.y) * zoom,
      {
        scale: ((s.radius * 2) / FALLOFF_SIZE) * (0.94 + 0.06 * f) * zoom,
        tint: s.color,
        alpha: s.intensity * f * alpha,
        blendMode: Phaser.BlendModes.ADD,
      },
    );
  }

  /** A soft glow on each flame in view, reusing a pool of images. */
  private placeHalos(lit: readonly LightSource[], timeMs: number): void {
    let used = 0;
    for (const s of lit) {
      if (this.haloWhen.get(s)?.() === false) continue;
      let halo = this.halos[used++];
      if (!halo) {
        halo = this.scene.add
          .image(0, 0, HALO_KEY)
          .setDepth(HALO_DEPTH)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.halos.push(halo);
      }
      const f = flickerAt(timeMs, s.seed, s.flicker);
      halo
        .setVisible(true)
        .setPosition(s.x, s.y)
        .setTint(s.color)
        .setAlpha(HALO_ALPHA * f)
        .setScale(((s.radius * HALO_SHARE * 2) / HALO_SIZE) * (0.9 + 0.1 * f));
    }
    for (let i = used; i < this.halos.length; i++)
      this.halos[i].setVisible(false);
  }

  /** The texture for `cam`: whole px, rounded up so that drawn back it reaches the view's far edges. */
  private makeTexture(cam: { width: number; height: number }): Phaser.Textures.DynamicTexture {
    const { width, height } = textureSize(cam);
    // never `forceEven`: Phaser would lift an odd side by one, the size would never match, and the
    // texture would be made again every frame
    const texture = this.scene.textures.addDynamicTexture(TEXTURE_KEY, width, height, false)!;
    // a pool rounded to this texture's px would step against the world as the camera moves
    if (texture.camera) (texture.camera as { roundPixels: boolean }).roundPixels = false;
    return texture;
  }

  /**
   * Full-canvas at {@link LIGHTMAP_SHARE} of the camera's backing size, drawn back over the logical view (FS-2325V "Edge States", FS-ZAJMH R6). Checked each frame, so a window resize or a
   * render-scale change is followed on the next frame whichever order the re-fit ran in.
   */
  private fit(cam: { width: number; height: number; zoomX: number }): void {
    const { width, height } = textureSize(cam);
    if (this.texture.width !== width || this.texture.height !== height) {
      // made again, not resized (ADR-0057 §Render textures): the reason is gone, Phaser 3.90's
      // DynamicTexture.setSize left its GL target at the old size and Phaser 4.2.1's resizes it
      // (probe: drawn right after 64 -> 200x160). Kept because it is harmless: a resize is rare
      // and the texture is refilled every frame, so a fresh one costs nothing seen.
      this.texture.destroy();
      this.texture = this.makeTexture(cam);
      this.image.setTexture(TEXTURE_KEY).setSize(width, height);
    }
    this.image.setScale(1 / (cam.zoomX * LIGHTMAP_SHARE));
  }
}
