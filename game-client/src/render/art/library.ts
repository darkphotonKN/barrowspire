/**
 * The art library: manifest names in, atlas frames out (FS-2325V §B.6).
 *
 * Scenes ask for art by manifest name ("door_x", state "open") and never see frame geometry.
 * Anything the library cannot resolve (no manifest, a missing sheet, an atlas that failed to
 * load, an unknown state) comes back as the placeholder, logged once, so a scene keeps drawing
 * instead of crashing (FS-2325V "Edge States").
 *
 * Phaser-free on purpose: this is the resolution logic, testable without a canvas. The Phaser
 * side (loading, registering frames and animations, building sprites) is `phaser.ts`.
 */

import {
  animationAtlas,
  sheetAtlases,
  type ArtLight,
  type ArtManifest,
  type ArtSheet,
} from "./manifest";

/** Texture key of the neutral stand-in `phaser.ts` generates for anything unresolved. */
export const PLACEHOLDER_TEXTURE = "art:placeholder";

/** The anchor a placeholder stands on: bottom centre, like a prop on its footprint. */
const PLACEHOLDER_ANCHOR = { x: 0.5, y: 1 } as const;

export interface ArtLogger {
  warn(message: string, context?: Record<string, unknown>): void;
}

export interface FrameQuery {
  /** Animation, state or variant set. Defaults to the sheet's first. */
  animation?: string;
  /**
   * 0 for single-direction sheets; for 8-way sheets the index in `DIRECTION_ORDER`
   * (`directionIndex(facing)`, manifest.ts).
   */
  direction?: number;
  /** Frame within the animation. Wraps, so a hash can pick a variant directly. */
  index?: number;
}

export type ResolvedFrame =
  | {
      placeholder: false;
      texture: string;
      frame: string;
      anchor: { x: number; y: number };
    }
  | {
      placeholder: true;
      texture: typeof PLACEHOLDER_TEXTURE;
      anchor: { x: number; y: number };
    };

export const atlasTextureKey = (atlas: string) => `art:${atlas}`;

/**
 * The texture key of an atlas page's recolour mask twin (FS-4X983 R9, R18): a single-channel texture
 * on the GPU (`recolourNode.ts`), loaded and freed with its page. Not under `art:`, as it is no page
 * a sheet sits on.
 */
export const maskTextureKey = (atlas: string) => `mask:${atlas}`;

/** The mask twin's texture key of a colour page's texture key: `art:<atlas>` → `mask:<atlas>`. */
export const maskOfTexture = (texture: string) => maskTextureKey(texture.replace(/^art:/, ""));

export const frameName = (
  sheet: string,
  animation: string,
  direction: number,
  index: number,
) => `${sheet}/${animation}/${direction}/${index}`;

export const animationName = (
  sheet: string,
  animation: string,
  direction: number,
) => `${sheet}/${animation}/${direction}`;

const wrap = (i: number, n: number) => ((Math.trunc(i) % n) + n) % n;

export class ArtLibrary {
  private readonly warned = new Set<string>();

  /**
   * @param loadedAtlases the atlases whose images actually loaded; a sheet on any other atlas
   *   resolves to the placeholder. Omitted means every atlas in the manifest loaded.
   */
  constructor(
    private readonly manifest: ArtManifest | null,
    private readonly logger: ArtLogger,
    private loadedAtlases?: ReadonlySet<string>,
  ) {}

  /** A library with no manifest: everything is the placeholder. */
  static empty(logger: ArtLogger): ArtLibrary {
    return new ArtLibrary(null, logger);
  }

  /** False when there is no manifest, so a scene can keep its own placeholder graphics. */
  get available(): boolean {
    return this.manifest !== null;
  }

  has(name: string): boolean {
    return this.sheet(name) !== undefined;
  }

  /**
   * Whether the manifest has the sheet at all, its pages loaded in this scene or not: a spec look
   * baked but not yet fetched (FS-1J1CB R16, R19).
   */
  lists(name: string): boolean {
    return this.manifest !== null && Object.hasOwn(this.manifest.sheets, name);
  }

  /**
   * Every atlas page the manifest puts the sheet on, loaded in this scene or not; none for a sheet
   * it does not list. Where a sheet's art is, read from the bake rather than from its name: a head
   * shared with another look sits on its owner's pages (FS-4X983 R26).
   */
  pages(name: string): readonly string[] {
    const sheet = this.manifest?.sheets[name];
    return sheet ? sheetAtlases(sheet) : [];
  }

  /** The sheet, if it exists and every atlas page it sits on loaded. */
  sheet(name: string): ArtSheet | undefined {
    const sheet = this.manifest?.sheets[name];
    if (!sheet) return undefined;
    const loaded = this.loadedAtlases;
    if (loaded && !sheetAtlases(sheet).every((a) => loaded.has(a)))
      return undefined;
    return sheet;
  }

  /**
   * Atlases that became textures after this library was made: an on-demand group, its frames and
   * animations registered (FS-VHGE7 §F R47, `onDemandArt`).
   */
  admit(atlases: Iterable<string>): void {
    if (this.loadedAtlases)
      this.loadedAtlases = new Set([...this.loadedAtlases, ...atlases]);
  }

  /**
   * Atlases evicted while the scene runs: a floor-scoped group a new floor's pool does not name
   * (FS-C8VM7 §G R43). Their sheets are not served again until they are admitted again.
   */
  forget(atlases: Iterable<string>): void {
    if (!this.loadedAtlases) return;
    const gone = new Set(atlases);
    this.loadedAtlases = new Set([...this.loadedAtlases].filter((atlas) => !gone.has(atlas)));
  }

  light(name: string): ArtLight | undefined {
    return this.sheet(name)?.light;
  }

  resolve(name: string, query: FrameQuery = {}): ResolvedFrame {
    const sheet = this.sheet(name);
    if (!sheet) return this.placeholder(name, this.missing(name));

    const animation = query.animation ?? Object.keys(sheet.animations)[0];
    const anim = sheet.animations[animation];
    if (!anim)
      return this.placeholder(`${name}/${animation}`, {
        reason: "no such animation",
      });

    const direction = wrap(query.direction ?? 0, sheet.directions);
    const index = wrap(query.index ?? 0, anim.frames[direction].length);
    return {
      placeholder: false,
      texture: atlasTextureKey(animationAtlas(sheet, anim)),
      frame: frameName(name, animation, direction, index),
      anchor: sheet.anchor,
    };
  }

  /** The registered Phaser animation key, or undefined when there is nothing to play. */
  animationKey(
    name: string,
    animation: string,
    direction = 0,
  ): string | undefined {
    const sheet = this.sheet(name);
    const anim = sheet?.animations[animation];
    if (!sheet || !anim || anim.frames[0].length < 2) return undefined;
    return animationName(name, animation, wrap(direction, sheet.directions));
  }

  /**
   * Why a sheet is not drawn: not in the manifest, or a page it sits on is not loaded in this
   * scene (it failed, or its group is not in the scene's set, FS-C4JWH §E R19–R20).
   */
  private missing(name: string): { reason: string; atlases?: string[] } {
    const sheet = this.manifest?.sheets[name];
    if (!sheet) return { reason: "no such sheet" };
    const loaded = this.loadedAtlases;
    return {
      reason: "an atlas it sits on is not loaded in this scene",
      atlases: sheetAtlases(sheet).filter((a) => !loaded?.has(a)),
    };
  }

  private placeholder(
    what: string,
    why: { reason: string; atlases?: string[] },
  ): ResolvedFrame {
    if (!this.warned.has(what)) {
      this.warned.add(what);
      this.logger.warn(`art: "${what}" drawn as placeholder`, why);
    }
    return {
      placeholder: true,
      texture: PLACEHOLDER_TEXTURE,
      anchor: PLACEHOLDER_ANCHOR,
    };
  }
}
