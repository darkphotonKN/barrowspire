/**
 * Phaser side of the world dressing (FS-2325V §C.1–§C.6): turns the pure plans in this folder into
 * sprites. Scenes ask for "the ground", "these walls", "this house's roof"; frame geometry stays
 * in the art library, and anything the library cannot resolve comes back as its placeholder.
 *
 * Every helper takes an `ArtLibrary` and returns null when there is no manifest at all, so the
 * scene keeps its own placeholder graphics (FS-2325V "Edge States": manifest missing or corrupt).
 */

import type Phaser from "phaser";
import { artSprite, showArt } from "@/render/art/phaser";
import type { ArtLibrary, ArtLogger } from "@/render/art/library";
import { sheetScale, type ArtLight } from "@/render/art/manifest";
import {
  WALL_HEIGHT,
  WORLD_PX_PER_TILE,
  addUprightBlock,
  addWorldPlane,
  boxFaces,
  projectRect,
  projectedBounds,
  raise,
  splitAlongLength,
  worldDepth,
  worldToScreen,
  type BlockStyle,
  type Point,
  type Rect,
} from "@/render/iso";
import type { WallState } from "@/types/gameState";
import { palette, shade } from "@/utils/canvasPalette";
import { BARROW_HEX } from "@/utils/theme";
import {
  sourceFromManifest,
  type LightSource,
} from "@/render/lighting/lighting";
import {
  OUTDOOR_GROUND,
  planEdgeFade,
  planGroundLayer,
  tileHash,
  type Apron,
  type GroundLook,
  type GroundPiece,
  type WorldKind,
} from "./ground";
import { BAKE } from "./bake";
import { ChunkGrid, ChunkVisibility, bothKeys, type Toggle } from "./chunks";
import { WILD_CHUNK, wildSheet, type FrameSize, type WildStanding } from "./wildEdge";
import {
  doorGaps,
  doorHead,
  gapDoor,
  planBuildings,
  planCap,
  type DoorGap,
  type DoorHead,
  type GapDoor,
  type WallLook,
} from "./buildingLooks";
import type { House } from "./houses";
import { FADED_ALPHA, occludes, stepAlpha, type Sorted } from "./occlusion";
import { planPerimeter } from "./perimeter";
import { planGables, planRoof, type GableEnd } from "./roofs";
import type { DressingPiece } from "./runDressing";
import {
  TIMBER_WALLS,
  planWalls,
  thicknessPx,
  trimCrop,
  type FixedKinds,
  type PieceRule,
  type WallPiece,
  type WallPost,
  type WallSheets,
} from "./walls";
import type { DrawnBuilding, DrawnWallSet, GroundShadows } from "./wallShadows";

/** Below every world object: the ground is flat and everything stands on it. */
export const GROUND_DEPTH = -1;

/**
 * The key of the scratch texture a chunk's wall shadows are drawn into (FS-V8FT3 §E): one at a
 * time, destroyed before the next is made.
 */
const SHADOW_SCRATCH = "ground-wall-shadows";

/** Whether two rects overlap by more than an edge. */
const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Screen px of ground drawn past the projected map, for tiles and decals that overhang it. */
export const GROUND_MARGIN = 48;

/** The ground one floor is painted with: its look, and the seed its tiles hash from. */
export interface FloorGround {
  look: GroundLook;
  seed: number;
}

/** The world a `GroundLayer` paints: its size and kind, its paths, and its look. */
interface GroundWorldBase {
  width: number;
  height: number;
  kind: WorldKind;
  paths?: readonly Rect[];
  /** Ground under a forest's stands, laid as leaf litter (FS-3QHQZ §Requirements 25). */
  litter?: readonly Rect[];
  /** Tiles over the ground, under the floors: a fen's bog water and boardwalks (FS-T1V3G §C R20, R21). */
  overlay?: readonly GroundPiece[];
  /** The wild edge's flat pieces past an outdoor world's edge, over the ground (FS-J08ZC §B R9). */
  wild?: readonly GroundPiece[];
  look?: GroundLook;
  /**
   * Paint the ground in chunks no larger than this a side, screen px (FS-KE075 §H.44), each its
   * own render texture shown or hidden on its own; never larger than CHUNK_MAX. Absent, one render
   * texture over the whole ground, as the hub and the fields have it.
   */
  chunk?: number;
  /**
   * Where the world has ground, by world point (a dungeon floor's cells); absent, everywhere. With
   * chunks, a chunk no ground falls in gets no render texture (FS-KE075 §H.44).
   */
  where?: (at: Point) => boolean;
  /** The floor's own look and seed, when known as the ground is made: its first paint is theirs. */
  floor?: FloorGround;
}

/**
 * A `GroundLayer`'s world: either its ground runs on past the edge (aprons, a margin, or all the way
 * round), or it fades out at the edge with nothing painted past it, never both.
 */
export type GroundWorld = GroundWorldBase &
  (
    | {
        /** Ground past the edge (FS-0XMCP R18), within `margin`'s reach of the map. */
        aprons?: readonly Apron[];
        /** Screen px of ground painted past the projected map; absent, GROUND_MARGIN. */
        margin?: number;
        /**
         * An outdoor world (FS-J08ZC §B R5): its own ground runs on past every edge over all of
         * `margin`, darkening with distance, its roads and aprons fading into it. `margin` is then the
         * camera's, never less.
         */
        runOn?: true;
        fadeEdge?: false;
      }
    | {
        /**
         * The ground fades out at the map's edge into the camera's pitch background, and nothing is
         * painted past it: an interior world (FS-KSD6K §Requirements 16; FS-J08ZC §B R7). So no
         * aprons, no margin and no running on: past the edge they would only be erased.
         */
        fadeEdge: true;
        aprons?: never;
        margin?: never;
        runOn?: never;
      }
  );

/** One chunk of the painted ground: its screen rect, shown and hidden on its own (FS-KE075 §H.45). */
export interface GroundChunk extends Toggle {
  readonly rect: Rect;
}

/**
 * A chunk as painted: its render texture (on a ground with `where`, made only once a tile falls in
 * it), and the lift drawn over it once a look asks for one.
 */
interface GroundPart {
  rect: Rect;
  rt?: Phaser.GameObjects.RenderTexture;
  lifted?: Phaser.GameObjects.Image;
  shown: boolean;
}

/**
 * The ground, painted once into render textures (it never moves): the world theme's ground look
 * (outdoor tiles, decals and flagstone under each house; or a tower's flags and planked rooms).
 * Repainted when the houses become known, and with the next floor's look and seed on a climb
 * (FS-8RBQY §C.3). One texture over the whole ground, or one per chunk when the world asks
 * (FS-KE075 §H.44): a ground that fits in one chunk is still one texture, exactly as before.
 */
export class GroundLayer {
  private readonly parts: GroundPart[];
  private readonly origin: Point;
  private floor?: FloorGround;
  /** The share the painted ground is added over itself at: a look's lift; 0 for none. */
  private liftShare = 0;
  /** The multiply over the painted ground: a look's tint; none for none. */
  private tint?: number;
  /** What was painted last, so the same paint asked again is not redrawn (FS-KE075 §H.44). */
  private painted?: { houses: readonly House[]; look: GroundLook; seed?: number };
  /** The walls' shadows this ground carries (FS-V8FT3 §E), and whether they lie on it now. */
  private shadows?: GroundShadows;
  private shaded = false;
  /** Each chunk, to show and hide as the camera passes (FS-KE075 §H.45). */
  readonly chunks: readonly GroundChunk[];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly art: ArtLibrary,
    private readonly world: GroundWorld,
  ) {
    const b = projectedBounds(world.width, world.height, world.margin ?? GROUND_MARGIN);
    this.origin = { x: b.x, y: b.y };
    const rects = world.chunk
      ? new ChunkGrid(b, world.chunk).rects
      : [{ x: b.x, y: b.y, width: Math.ceil(b.width), height: Math.ceil(b.height) }];
    // a ground with gaps (a dungeon's void) makes a chunk's texture only once a tile falls in it
    const lazy = !!world.where && !!world.chunk;
    this.parts = rects.map((rect) => {
      const part: GroundPart = { rect, shown: true };
      if (!lazy) this.make(part);
      return part;
    });
    this.chunks = this.parts.map((part) => ({
      rect: part.rect,
      setVisible: (visible: boolean) => {
        part.shown = visible;
        part.rt?.setVisible(visible);
        part.lifted?.setVisible(visible && this.liftShare > 0);
        return part;
      },
    }));
    this.paint([], world.floor);
  }

  /** The ground goes, its lift with it: a floor of another size paints its own (FS-KE075 §H.42). */
  destroy(): void {
    for (const part of this.parts) {
      part.lifted?.destroy();
      part.rt?.destroy();
    }
  }

  /** A chunk's render texture, as its ground now looks: tinted, lifted, shown as its chunk is. */
  private make(part: GroundPart): Phaser.GameObjects.RenderTexture {
    const { rect } = part;
    const rt = this.scene.add.renderTexture(rect.x, rect.y, rect.width, rect.height);
    rt.setOrigin(0, 0).setDepth(GROUND_DEPTH);
    if (this.tint !== undefined) rt.setTint(this.tint);
    if (!part.shown) rt.setVisible(false);
    part.rt = rt;
    this.liftPart(part);
    return rt;
  }

  /** Whether the ground has art; when not, the scene keeps its placeholder floor. */
  static available(
    art: ArtLibrary,
    kind: WorldKind,
    look: GroundLook = OUTDOOR_GROUND,
  ): boolean {
    return art.has(
      look.hall ?? (kind === "run" ? "ground_dirt" : "ground_grass"),
    );
  }

  /** Paints `houses`' floors over the ground; with `floor`, that floor's ground from now on. */
  paint(houses: readonly House[], floor?: FloorGround): void {
    if (floor) this.floor = floor;
    const { look: worldLook = OUTDOOR_GROUND, chunk: _chunk, floor: _floor, ...world } = this.world;
    const look = this.floor?.look ?? worldLook;
    const seed = this.floor?.seed;
    // the same ground asked again (a dungeon floor's walls, after the ground took its look) is
    // already there: painting is a whole texture's worth of stamps a chunk
    const last = this.painted;
    if (last && last.look === look && last.seed === seed && (last.houses === houses || (last.houses.length === 0 && houses.length === 0)))
      return;
    this.painted = { houses, look, seed };
    // a recoloured ground (a field's greens): the whole painted layer under one multiply
    this.tint = look.tint;
    for (const { rt } of this.parts) {
      if (look.tint === undefined) rt?.clearTint();
      else rt?.setTint(look.tint);
    }
    this.lift(look);
    for (const { rt } of this.parts) rt?.clear();
    const { fadeEdge, runOn, ...plan } = world;
    const beyond = runOn ? (world.margin ?? GROUND_MARGIN) : undefined;
    this.draw(planGroundLayer({ ...plan, houses, look, seed, beyond }));
    // Phaser 4 buffers a render texture's drawing until render()
    for (const { rt } of this.parts) rt?.render();
    // the tiles are new: the walls' shadows go over them once more (FS-V8FT3 R22)
    this.shaded = false;
    if (this.shadows) this.layShadows();
    if (fadeEdge) this.fadeEdge();
  }

  /**
   * Lays the walls' shadows over the ground already painted (FS-V8FT3 §E), without repainting a
   * tile: the same shadows asked again are already there. Other shadows over shadows already laid
   * repaint the ground first, so no px is darkened twice. A repaint lays them again.
   */
  shade(shadows: GroundShadows): void {
    if (shadows === this.shadows && this.shaded) return;
    const laid = this.shaded;
    this.shadows = shadows;
    if (!laid) {
      this.layShadows();
      return;
    }
    const houses = this.painted?.houses ?? [];
    this.painted = undefined;
    this.paint(houses);
  }

  /**
   * Forgets the walls' shadows this ground holds, repainting nothing: their walls are gone (a climb
   * to a floor of the same size keeps the ground, FS-V8FT3 Edge States "A new floor"). Those laid
   * stay until the next paint, which lays none of them; the next `shade` lays its own over it.
   */
  unshade(): void {
    this.shadows = undefined;
    this.shaded = false;
  }

  /**
   * The shadows into every chunk that has a texture and a shadow falling in it (R19–R23): all its
   * shapes drawn opaque, in the bake's shadow colour, into one scratch the chunk's size, the cuts
   * (ground no shadow may lie on) erased from it, and the scratch laid on the chunk once, at the
   * catcher's opacity, so a px under any number of shadows is darkened once. Each shape is drawn
   * from the ground's corner, so a shadow across two chunks lands on the same screen px in both.
   * The scratch goes once the chunk has rendered, and the shapes' graphics after the last: nothing
   * is kept, and no chunk's texture is made for a shadow.
   */
  private layShadows(): void {
    const shadows = this.shadows;
    this.shaded = true;
    if (!shadows || shadows.shapes.length === 0) return;
    const onGround = (p: Point) => {
      const s = worldToScreen(p.x, p.y);
      return { x: s.x - this.origin.x, y: s.y - this.origin.y };
    };
    const shapes = shadows.shapes.map((shape) => shape.map(onGround));
    const spans = shapes.map(spanOf);
    const ink = this.scene.make.graphics({}, false);
    ink.fillStyle(BAKE.SHADOW_COLOR, 1);
    for (const shape of shapes) ink.fillPoints(shape as Phaser.Math.Vector2[], true);
    // the ground no shadow may lie on: only the alpha erases, the colour is never seen
    const cut = shadows.cuts.length > 0 ? this.scene.make.graphics({}, false) : undefined;
    cut?.fillStyle(BAKE.SHADOW_COLOR, 1);
    for (const { x, y, width, height } of shadows.cuts) {
      const corners = [
        { x, y },
        { x: x + width, y },
        { x: x + width, y: y + height },
        { x, y: y + height },
      ].map(onGround);
      cut?.fillPoints(corners as Phaser.Math.Vector2[], true);
    }
    for (const { rect, rt } of this.parts) {
      if (!rt) continue;
      const dx = rect.x - this.origin.x;
      const dy = rect.y - this.origin.y;
      const chunk = { x: dx, y: dy, width: rect.width, height: rect.height };
      if (!spans.some((span) => overlaps(span, chunk))) continue;
      const scratch = this.scene.textures.addDynamicTexture(SHADOW_SCRATCH, rect.width, rect.height, false);
      if (!scratch) continue;
      scratch.draw(ink, -dx, -dy);
      if (cut) scratch.erase(cut, -dx, -dy);
      scratch.render();
      rt.stamp(SHADOW_SCRATCH, undefined, 0, 0, { alpha: BAKE.SHADOW_OPACITY, originX: 0, originY: 0 });
      // drawn before the scratch goes: the stamp reads it when the chunk renders
      rt.render();
      scratch.destroy();
    }
    ink.destroy();
    cut?.destroy();
  }

  /**
   * Erases the painted ground along the map's edge and past it (`planEdgeFade`), once per paint,
   * so it fades into the background the camera shows there. The lift is the same texture, so it
   * fades with it.
   */
  private fadeEdge(): void {
    const { width, height } = this.world;
    // far enough past the map to cover every px painted around it
    const reach = width + height;
    const g = this.scene.make.graphics({}, false);
    for (const band of planEdgeFade(width, height, reach)) {
      const corners = [
        worldToScreen(band.x, band.y),
        worldToScreen(band.x + band.width, band.y),
        worldToScreen(band.x + band.width, band.y + band.height),
        worldToScreen(band.x, band.y + band.height),
      ].map((p) => ({ x: p.x - this.origin.x, y: p.y - this.origin.y }));
      // only the alpha erases; the colour is never seen
      g.fillStyle(BARROW_HEX.pitch, band.erase);
      g.fillPoints(corners as Phaser.Math.Vector2[], true);
    }
    for (const { rect, rt } of this.parts) {
      if (!rt) continue;
      // the shape is drawn from the ground's corner; each chunk stands that far from it
      rt.erase(g, this.origin.x - rect.x, this.origin.y - rect.y);
      // drawn before the shape goes: the erase reads it when the texture renders
      rt.render();
    }
    g.destroy();
  }

  /**
   * A look's lift (a daylit field): the same painted texture drawn again just over it, additively,
   * at the lift's share and under the same tint, so the ground brightens with its texture intact.
   */
  private lift(look: GroundLook): void {
    this.liftShare = look.lift ?? 0;
    for (const part of this.parts) this.liftPart(part);
  }

  /** One chunk's lift, as the ground's look now asks: none, or its texture added over itself. */
  private liftPart(part: GroundPart): void {
    if (this.liftShare <= 0 || !part.rt) {
      part.lifted?.setVisible(false);
      return;
    }
    part.lifted ??= this.scene.add
      .image(part.rect.x, part.rect.y, part.rt.texture)
      .setOrigin(0, 0)
      .setDepth(GROUND_DEPTH)
      .setBlendMode("ADD");
    part.lifted.setVisible(part.shown).setAlpha(Math.min(1, this.liftShare));
    if (this.tint === undefined) part.lifted.clearTint();
    else part.lifted.setTint(this.tint);
  }

  /** Each piece into every chunk its frame overlaps, on the same screen px whichever chunk. */
  private draw(pieces: readonly GroundPiece[]): void {
    for (const p of pieces) {
      const sheet = this.art.sheet(p.sheet);
      const frame = this.art.resolve(p.sheet, {
        animation: p.animation,
        index: p.index,
      });
      if (!sheet || frame.placeholder) continue;
      const s = worldToScreen(p.at.x, p.at.y);
      // the frame's top-left from the ground's corner, on whole px
      const x = Math.round(s.x - sheet.anchor.x * sheet.frameWidth - this.origin.x);
      const y = Math.round(s.y - sheet.anchor.y * sheet.frameHeight - this.origin.y);
      for (const part of this.parts) {
        const { rect } = part;
        const dx = rect.x - this.origin.x;
        const dy = rect.y - this.origin.y;
        if (x >= dx + rect.width || y >= dy + rect.height) continue;
        if (x + sheet.frameWidth <= dx || y + sheet.frameHeight <= dy) continue;
        const rt = part.rt ?? this.make(part);
        // a frame's top-left at (x, y), as Phaser 3's batched frame draw placed it; a mirrored
        // tile from its centre, so it covers the same px
        rt.stamp(frame.texture, frame.frame, x - dx + (p.flip ? sheet.frameWidth / 2 : 0), y - dy, {
          alpha: p.alpha ?? 1,
          tint: p.shade,
          originX: p.flip ? 0.5 : 0,
          originY: 0,
          ...(p.flip ? { scaleX: -1 } : {}),
        });
      }
    }
  }
}

/** A light source for a sprite's sheet, if its manifest entry declares one, else `fallback`'s. */
function lightOf(
  art: ArtLibrary,
  sheet: string,
  anchor: Point,
  seed: number,
  fallback?: ArtLight,
): LightSource | undefined {
  const light = art.light(sheet) ?? fallback;
  return light && sourceFromManifest(light, anchor, seed);
}

/**
 * A baked prop standing on a world position, sorted by its footprint. `query.light` is a light the
 * sheet's manifest entry does not declare (a campfire's flame); one the sheet declares wins.
 */
export function addProp(
  scene: Phaser.Scene,
  art: ArtLibrary,
  sheet: string,
  at: Point,
  query: { animation?: string; index?: number; layer?: number; light?: ArtLight } = {},
): { sprite: Phaser.GameObjects.Sprite; light?: LightSource } {
  const s = worldToScreen(at.x, at.y);
  const { light: own, ...frame } = query;
  const sprite = artSprite(scene, art, s.x, s.y, sheet, frame);
  sprite.setDepth(worldDepth(at.x, at.y, query.layer ?? 0));
  return {
    sprite,
    light: lightOf(
      art,
      sheet,
      s,
      tileHash(Math.round(at.x), Math.round(at.y), 17),
      own,
    ),
  };
}

/** A sheet's frame as the planner reads it (FS-J08ZC §C R13): drawn size, screen px, and its foot. */
export function wildFrame(art: ArtLibrary): (sheet: string) => FrameSize | undefined {
  return (name) => {
    const sheet = art.sheet(name);
    if (!sheet) return undefined;
    const k = sheetScale(sheet);
    return { width: sheet.frameWidth / k, height: sheet.frameHeight / k, anchor: sheet.anchor };
  };
}

/** A wild edge's standing pieces as drawn (FS-J08ZC §C R17–R20). */
export interface WildEdgeDrawn {
  sprites: Phaser.GameObjects.Sprite[];
  /** What shows them as the camera passes: the scene updates it with the camera's view (R17). */
  chunks: ChunkVisibility;
  /**
   * One entry a piece for the scene's outdoor scenery (FS-9PN7X `Scenery`): it blacks out with the
   * rest of outside while the player is in a building (R19).
   */
  outdoors: { parts: readonly Toggle[]; at: Point }[];
  /** The sheets drawn neither as themselves nor as their stand-in, each once (R20). */
  skipped: string[];
}

/**
 * A wild edge's standing pieces (FS-J08ZC §C R17–R20): each its sheet, else its stand-in, else
 * skipped and named once, never a placeholder. Tinted by its plan, sorted by its foot, and shown
 * only while its chunk of the camera's `reach` (screen px, the ground's) is near the camera
 * (`chunks`) and outside is not blacked out (`outdoors`).
 * Decoration only: never interactive, never lit, never an occluder (§A R3). Static: nothing tweens.
 */
export function addWildEdge(
  scene: Phaser.Scene,
  art: ArtLibrary,
  standing: readonly WildStanding[],
  reach: Rect,
): WildEdgeDrawn {
  const chunks = new ChunkVisibility(new ChunkGrid(reach, WILD_CHUNK));
  const drawn: WildEdgeDrawn = { sprites: [], chunks, outdoors: [], skipped: [] };
  const has = (sheet: string) => art.has(sheet);
  for (const piece of standing) {
    const sheet = wildSheet(piece, has);
    if (!sheet) {
      if (!drawn.skipped.includes(piece.sheet)) drawn.skipped.push(piece.sheet);
      continue;
    }
    // its own sheet as the animation it names (a run's axis); a stand-in as its own first, never
    // the piece's, which it lacks. Its light, if its sheet declares one, is never lit (§A R3)
    const animation = sheet === piece.sheet ? piece.animation : undefined;
    const { sprite } = addProp(scene, art, sheet, piece.at, {
      index: piece.index,
      ...(animation !== undefined ? { animation } : {}),
    });
    sprite.setTint(piece.tint);
    const keys = bothKeys(sprite);
    chunks.add(keys.near, worldToScreen(piece.at.x, piece.at.y));
    drawn.sprites.push(sprite);
    drawn.outdoors.push({ parts: [keys.other], at: piece.at });
  }
  return drawn;
}

/** A floor's run dressing as drawn (FS-8RBQY §C.4): sprites, the tall ones, and brazier light. */
export interface BuiltDressing {
  sprites: Phaser.GameObjects.Sprite[];
  /** Tall enough to stand over a player: they fade like any occluder. */
  tall: Phaser.GameObjects.Sprite[];
  lights: LightSource[];
}

/**
 * Run dressing (and a forest's verges, FS-3QHQZ §Requirements 28) as baked props, each sorted by
 * its footprint. Decoration only: the sprites are
 * never made interactive and never join a physics group or collider. A piece whose sheet is
 * missing is skipped (§B.8), and with no manifest at all there is no dressing.
 */
export function addDressing(
  scene: Phaser.Scene,
  art: ArtLibrary,
  pieces: readonly (Omit<DressingPiece, "sheet"> & { sheet: string })[],
): BuiltDressing {
  const built: BuiltDressing = { sprites: [], tall: [], lights: [] };
  if (!art.available) return built;
  for (const p of pieces) {
    if (!art.has(p.sheet)) continue;
    // the sheet's own animation: variants for the strewn props, the one frame for a brazier
    const { sprite, light } = addProp(scene, art, p.sheet, p.at, {
      index: p.index,
    });
    built.sprites.push(sprite);
    if (p.tall) built.tall.push(sprite);
    if (light) built.lights.push(light);
  }
  return built;
}

export interface BuiltWalls extends DrawnWallSet {
  /**
   * The pieces and posts the sprites stand by, as planned: what the walls' ground shadows are cast
   * from (FS-V8FT3 §D), so they fall from the walls as drawn.
   */
  plan: { pieces: readonly WallPiece[]; posts: readonly WallPost[] };
  /** Every piece and post, by the server wall it belongs to. */
  byWall: Map<string, Phaser.GameObjects.Sprite[]>;
  /** Every piece and post with the world point it stands on (a dungeon floor's chunks, §H.45). */
  standing: { sprite: Phaser.GameObjects.Sprite; at: Point }[];
  /** Full-height pieces: tall enough to hide a player standing behind them. */
  tall: Phaser.GameObjects.Sprite[];
  /**
   * Declared lights, with the wall they hang on and the world point of the piece that holds them;
   * a back wall's stand under its house's roof.
   */
  lights: { source: LightSource; wallId: string; underRoof: boolean; at: Point }[];
}

/**
 * Server walls as baked pieces and corner posts, in timber unless other sheets are named, each by
 * its house side or, given one, by a piece rule (the Inn's partition). Null without a manifest,
 * or without those sheets: the scene draws its placeholder blocks instead.
 */
export function addWalls(
  scene: Phaser.Scene,
  art: ArtLibrary,
  walls: readonly WallState[],
  seed: number,
  sheets: WallSheets = TIMBER_WALLS,
  rule?: PieceRule,
): BuiltWalls | null {
  if (!hasWallArt(art, sheets)) return null;
  return addWallPieces(scene, art, planWalls(walls, seed, sheets, { rule }), seed, sheets);
}

/**
 * Whether a material's walls are drawn baked: a manifest, and its pieces' sheets. Without, they
 * are placeholder blocks, which cast no ground shadow (FS-V8FT3 Out of Scope).
 */
export const hasWallArt = (art: ArtLibrary, sheets: WallSheets): boolean =>
  art.available && art.has(`${sheets.prefix}wall_back_plain_x`);

/**
 * Planned wall pieces and posts as baked sprites, each where its plan stands it and sorted by the
 * point its plan names: what `addWalls` draws of a server wall's rect, and a dungeon floor's
 * walls cut on their wall edges (`planEdgeWalls`, FS-XK2B6). Every piece and post is multiplied by
 * `tint`, the floor's colour (FS-8RBQY §Change: A colour per floor, P9); without one they are drawn
 * as baked. Their lights keep their colours. Null without a manifest, or without the material's
 * sheets.
 */
export function addWallPieces(
  scene: Phaser.Scene,
  art: ArtLibrary,
  { pieces, posts }: { pieces: readonly WallPiece[]; posts: readonly WallPost[] },
  seed: number,
  sheets: WallSheets,
  tint?: number,
): BuiltWalls | null {
  if (!hasWallArt(art, sheets)) return null;
  const built: BuiltWalls = {
    plan: { pieces, posts },
    thickness: thicknessPx(sheets),
    byWall: new Map(),
    standing: [],
    tall: [],
    lights: [],
  };
  const keep = (wallId: string, sprite: Phaser.GameObjects.Sprite, at: Point) => {
    if (tint !== undefined) sprite.setTint(tint);
    const list = built.byWall.get(wallId);
    if (list) list.push(sprite);
    else built.byWall.set(wallId, [sprite]);
    built.standing.push({ sprite, at });
  };

  for (const p of pieces) {
    const s = worldToScreen(p.at.x, p.at.y);
    const sprite = pieceSprite(scene, art, p);
    keep(p.wallId, sprite, p.at);
    if (p.height === "back") built.tall.push(sprite);
    const light = lightOf(
      art,
      p.sheet,
      s,
      tileHash(Math.round(p.at.x), Math.round(p.at.y), seed),
    );
    if (light)
      built.lights.push({
        source: light,
        wallId: p.wallId,
        underRoof: p.height === "back",
        at: p.at,
      });
  }
  for (const post of posts) {
    const s = worldToScreen(post.at.x, post.at.y);
    const sprite = artSprite(scene, art, s.x, s.y, post.sheet);
    sprite.setDepth(worldDepth(post.at.x, post.at.y, 1));
    keep(post.wallId, sprite, post.at);
    if (post.height === "back") built.tall.push(sprite);
  }
  return built;
}

/** The tower's outer wall as drawn: its sprites, and the cold light each arrow slit lets in. */
export interface BuiltPerimeter {
  sprites: Phaser.GameObjects.Sprite[];
  lights: LightSource[];
}

/**
 * The tower's outer wall around a `width` × `height` play area (FS-8RBQY §B.5). Null without a
 * manifest or without the tower's perimeter sheets: the wall is then left out (§B.8, R4). Its
 * stone is multiplied by `tint`, the floor's colour (FS-8RBQY §Change: A colour per floor, P9),
 * and drawn as baked without one; the slits' light keeps its colour.
 */
export function addPerimeter(
  scene: Phaser.Scene,
  art: ArtLibrary,
  width: number,
  height: number,
  tint?: number,
): BuiltPerimeter | null {
  if (!art.available || !art.has("tower_perimeter_back_plain_x")) return null;
  const built: BuiltPerimeter = { sprites: [], lights: [] };
  const { pieces, posts } = planPerimeter(width, height);
  for (const p of pieces) {
    const s = worldToScreen(p.at.x, p.at.y);
    const sprite = artSprite(scene, art, s.x, s.y, p.sheet, {
      animation: "variants",
      index: p.index,
    });
    built.sprites.push(sprite.setDepth(worldDepth(p.depthAt.x, p.depthAt.y)));
    const light = lightOf(
      art,
      p.sheet,
      s,
      tileHash(Math.round(p.at.x), Math.round(p.at.y), 29),
    );
    if (light) built.lights.push(light);
  }
  for (const post of posts) {
    const s = worldToScreen(post.at.x, post.at.y);
    const sprite = artSprite(scene, art, s.x, s.y, post.sheet);
    built.sprites.push(
      sprite.setDepth(worldDepth(post.rect.x, post.rect.y, 1)),
    );
  }
  if (tint !== undefined) for (const sprite of built.sprites) sprite.setTint(tint);
  return built;
}

/**
 * A house's roof as baked slope and ridge pieces in the roof set `prefix` names (the town's `""`,
 * the chapel's `"chapel_"`, FS-R4MYX R42), or null without a manifest or without that set's slope:
 * the scene then lays the placeholder roof, never another set's.
 */
export function addRoof(
  scene: Phaser.Scene,
  art: ArtLibrary,
  house: House,
  prefix = "",
): Phaser.GameObjects.Sprite[] | null {
  if (!art.available || !art.has(`${prefix}roof_slope`)) return null;
  return planRoof(house, prefix).map((p) => {
    const s = worldToScreen(p.at.x, p.at.y);
    const sprite = artSprite(scene, art, s.x, s.y - p.lift, p.sheet, {
      animation: p.animation,
    });
    return sprite.setDepth(worldDepth(p.at.x, p.at.y, 2));
  });
}

/**
 * The timber gables closing a roof's two ends (FS-9PN7X §B.3, ADR-0036), each piece on its foot
 * lifted to the roof's line and sorted behind the end wall it rises from, which hides its foot.
 * They are the roof's: shown and hidden with it, and never faded (§E.4). None without a manifest
 * or the gable sheets of the roof set `prefix` names: the roof then stands open at its ends, as it
 * did before them. `plain` names the ends nothing crowns (`planGables`).
 */
export function addGables(
  scene: Phaser.Scene,
  art: ArtLibrary,
  house: House,
  wallThickness: number,
  prefix = "",
  plain: readonly GableEnd[] = [],
): Phaser.GameObjects.Sprite[] {
  const pieces = planGables(house, wallThickness, prefix, plain);
  if (pieces.length === 0 || !art.has(pieces[0].sheet)) return [];
  return pieces.map((p) => {
    const s = worldToScreen(p.at.x, p.at.y);
    const sprite = artSprite(scene, art, s.x, s.y - p.lift, p.sheet, { animation: p.animation, index: p.index });
    return sprite.setDepth(worldDepth(p.depthAt.x, p.depthAt.y));
  });
}

/** One drawn piece of a building: a baked sprite, or a placeholder block or slab. */
export type BuildingPart =
  | Phaser.GameObjects.Sprite
  | Phaser.GameObjects.Graphics
  | Phaser.GameObjects.Container;

/**
 * A drawn part as cover (FS-9PN7X §E.1): the screen bounds and depth it covers a player by, and
 * the part itself, whose pixels the silhouette shows through (§E.3).
 */
export interface Cover extends Sorted {
  part: BuildingPart;
}

/** Parts as drawn, with what each covers a player by. */
export interface BuiltParts {
  parts: BuildingPart[];
  cover: Cover[];
}

/**
 * One building drawn in both its looks (ADR-0036, FS-9PN7X §B): a scene shows one at a time. It
 * carries what it was drawn from (`DrawnBuilding`): the plan its wall sprites stand by, the door
 * gaps its heads close and its material's `thickness`, which its ground shadows are cast from
 * (FS-V8FT3 §F). That thickness is the drawn piece's, not `wall`, the server rects'.
 */
export interface BuiltBuilding extends DrawnBuilding {
  house: House;
  /** Standing in both looks: the north and west walls and the posts already full height. */
  shared: BuildingPart[];
  /**
   * The interior look only: the cut-away fronts and their low posts, and an open door in each of
   * its door gaps when asked for.
   */
  interior: BuildingPart[];
  /**
   * The building exterior only: the full-height fronts and their posts, the stone cap of a type
   * that has one, a door head over each of its door gaps, and a shut door in each gap when asked
   * for. The roof is the scene's, as it always was (`addRoof`).
   */
  exterior: BuildingPart[];
  /** Every part drawn from outside (shared and exterior), as what covers the player (§E.1). */
  cover: Cover[];
  /** Lights the interior look's walls declare, as `addWalls` hands them back. */
  lights: { source: LightSource; wallId: string; underRoof: boolean }[];
  /** Its walls' thickness in world px: the blackout's floor stops at their centrelines (§D). */
  wall: number;
}

export interface BuildingOptions {
  /** The building type's sheets (FS-9PN7X §B.1); timber unless named. */
  sheets?: WallSheets;
  /**
   * Where the walls leave a gap to hang a drawn door in (§B.5, amended 2026-11-03: an entrance
   * shows a door, not a dark opening): the hub's town doors are gaps with no `DoorState`, so it
   * passes `doorGaps`, and each gap gets a door shut in the exterior look and open in the
   * interior look. None by default: a run's room gaps hold the server's own doors.
   */
  doors?: (walls: readonly WallState[]) => readonly DoorGap[];
  /** Placeholder block colours; stone by default. */
  style?: BlockStyle;
  /** Where a missing sheet is reported, once per sheet per art library. */
  logger?: ArtLogger;
  /** The kinds a building fixes, which both its looks read (the chapel's windows, FS-R4MYX W1); none by default. */
  fixedOf?: (house: House) => FixedKinds | undefined;
}

/** The placeholder block a wall falls back to: stone, as the run scene's pre-art walls. */
export const PLACEHOLDER_STONE: BlockStyle = {
  top: palette.wall,
  south: palette.wallShade,
  east: shade(palette.wall, 0.5),
  edge: { width: 1, color: palette.wallLight, alpha: 0.6 },
};

/** Sheets already reported missing, per art library: one warning per sheet (FS-9PN7X §B.7). */
const reported = new WeakMap<ArtLibrary, Set<string>>();

function reportMissing(art: ArtLibrary, sheet: string, logger: ArtLogger): void {
  // no manifest at all is reported once by the loader
  if (!art.available) return;
  const seen = reported.get(art) ?? new Set<string>();
  reported.set(art, seen);
  if (seen.has(sheet)) return;
  seen.add(sheet);
  logger.warn(`art: no "${sheet}"; that building part is drawn as a placeholder`, { sheet });
}

/** The screen rect a set of screen points spans. */
function spanOf(points: readonly Point[]): Rect {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** How tall a placeholder side stands: as the baked pieces beside it, or the pre-art wall. */
function placeholderHeight(art: ArtLibrary, sheets: WallSheets, full: boolean): number {
  const baked = art.has(`${sheets.prefix}wall_${full ? "back" : "front"}_plain_x`);
  if (!baked) return WALL_HEIGHT;
  return (full ? BAKE.WALL_BACK : BAKE.WALL_FRONT) * BAKE.VPX;
}

/** An upright placeholder block on a world rect, with what each of its pieces covers. */
function placeholderBlock(
  scene: Phaser.Scene,
  rect: Rect,
  style: BlockStyle,
  height: number,
): BuiltParts {
  const { x, y, width, height: depth } = rect;
  const parts = addUprightBlock(scene, x, y, width, depth, style, height);
  // addUprightBlock cuts the rect exactly so, one graphics object per piece
  const pieces = splitAlongLength(x, y, width, depth, WORLD_PX_PER_TILE);
  const cover = parts.map((g, i) => {
    const p = pieces[i];
    const { top, south, east } = boxFaces(p.x, p.y, p.width, p.height, height);
    return { bounds: spanOf([...top, ...south, ...east]), depth: g.depth, part: g };
  });
  return { parts, cover };
}

/**
 * A flat slab on a plane lifted `lift` screen px over the ground, as cover (FS-9PN7X §E.1): the
 * screen span of its world `rect` raised so, and the depth `part` sorts at. A placeholder roof
 * or cap covers the player as the baked pieces do.
 */
export function slabCover(part: BuildingPart, rect: Rect, lift: number): Cover {
  const { x, y, width, height } = rect;
  return { bounds: spanOf(raise(projectRect(x, y, width, height), lift)), depth: part.depth, part };
}

/** A sprite as cover: its drawn bounds, taken once (building parts never move), and its depth. */
export const coverOf = (sprite: Phaser.GameObjects.Sprite): Cover => {
  const b = sprite.getBounds();
  return {
    bounds: { x: b.x, y: b.y, width: b.width, height: b.height },
    depth: sprite.depth,
    part: sprite,
  };
};

/** A wall piece as its baked sprite, trimmed and sorted as `addWalls` draws it; also a mystery wall's section copy (`mysteryWallStage.ts`). */
export function pieceSprite(
  scene: Phaser.Scene,
  art: ArtLibrary,
  p: WallPiece,
): Phaser.GameObjects.Sprite {
  const s = worldToScreen(p.at.x, p.at.y);
  const sprite = artSprite(scene, art, s.x, s.y, p.sheet, {
    animation: "variants",
    index: p.index,
  });
  sprite.setDepth(worldDepth(p.depthAt.x, p.depthAt.y));
  const sheet = art.sheet(p.sheet);
  if (p.keep < 1 && sheet) {
    const crop = trimCrop(p.axis, p.keep, {
      width: sheet.frameWidth,
      anchorX: sheet.anchor.x,
    });
    sprite.setCrop(crop.x, 0, crop.width, sheet.frameHeight);
  }
  return sprite;
}

/**
 * Every building the walls describe, drawn in both looks (FS-9PN7X §B), showing its exterior: the
 * player starts outside every building. Walls with no house are not drawn here (`addWalls`).
 *
 * Never null: without a manifest or a sheet, a wall falls back to a placeholder block as tall as
 * the pieces it stands beside, the cap and a door head to flat slabs at the wall top, a gap's door
 * to the run's placeholder door (a leaf on a plane at the wall top), so a building always closes
 * (§B.7). No part joins `Occluders` (§E.4): buildings
 * take the silhouette, not the fade.
 */
export function addBuildings(
  scene: Phaser.Scene,
  art: ArtLibrary,
  walls: readonly WallState[],
  seed: number,
  options: BuildingOptions = {},
): BuiltBuilding[] {
  const sheets = options.sheets ?? TIMBER_WALLS;
  const style = options.style ?? PLACEHOLDER_STONE;
  const logger = options.logger ?? console;
  const byId = new Map(walls.map((w) => [w.entity_id, w]));
  const gaps = options.doors?.(walls) ?? [];
  // every gap is closed over its door from outside, whoever's door stands in it (§B.5 amended)
  const heads = doorGaps(walls);

  return planBuildings(walls, seed, sheets, options.fixedOf).map((plan) => {
    const own = walls.filter((w) => w.house_id === plan.house.id);
    const built: BuiltBuilding = {
      plan,
      gaps: heads.filter((g) => g.houseId === plan.house.id),
      thickness: thicknessPx(sheets),
      house: plan.house,
      shared: [],
      interior: [],
      exterior: [],
      cover: [],
      lights: [],
      wall: Math.min(...own.map((w) => Math.min(w.width, w.height))),
    };
    const draw = (look: WallLook, full: boolean, lit: boolean): BuiltParts => {
      const out: BuiltParts = { parts: [], cover: [] };
      const byWall = new Map<string, WallPiece[]>();
      for (const p of look.pieces) byWall.set(p.wallId, [...(byWall.get(p.wallId) ?? []), p]);
      for (const [wallId, pieces] of byWall) {
        const missing = pieces.filter((p) => !art.has(p.sheet)).map((p) => p.sheet);
        if (missing.length > 0) {
          // one block for the whole wall: a side is never half baked, half placeholder
          for (const sheet of new Set(missing)) reportMissing(art, sheet, logger);
          const w = byId.get(wallId)!;
          const block = placeholderBlock(
            scene,
            { x: w.position.x, y: w.position.y, width: w.width, height: w.height },
            style,
            placeholderHeight(art, sheets, full),
          );
          out.parts.push(...block.parts);
          out.cover.push(...block.cover);
          continue;
        }
        for (const p of pieces) {
          const sprite = pieceSprite(scene, art, p);
          out.parts.push(sprite);
          out.cover.push(coverOf(sprite));
          const anchor = worldToScreen(p.at.x, p.at.y);
          const light =
            lit && lightOf(art, p.sheet, anchor, tileHash(Math.round(p.at.x), Math.round(p.at.y), seed));
          if (light)
            built.lights.push({ source: light, wallId, underRoof: p.height === "back" });
        }
      }
      // a missing post is left out: the placeholder blocks overlap at the corners anyway
      for (const post of look.posts) {
        if (!art.has(post.sheet)) {
          reportMissing(art, post.sheet, logger);
          continue;
        }
        const s = worldToScreen(post.at.x, post.at.y);
        const sprite = artSprite(scene, art, s.x, s.y, post.sheet);
        sprite.setDepth(worldDepth(post.at.x, post.at.y, 1));
        out.parts.push(sprite);
        out.cover.push(coverOf(sprite));
      }
      return out;
    };

    const shared = draw(plan.shared, true, true);
    const interior = draw(plan.interior, false, true);
    const exterior = draw(plan.exterior, true, false);
    if (sheets.cap) {
      const cap = addCap(scene, art, plan.house, sheets, seed, logger);
      exterior.parts.push(...cap.parts);
      exterior.cover.push(...cap.cover);
    }
    for (const gap of gaps.filter((g) => g.houseId === plan.house.id)) {
      // shut from outside, open from inside: the looks swap them (§B.5, amended 2026-11-03)
      const shut = addGapDoor(scene, art, gapDoor(gap, false), sheets, logger);
      exterior.parts.push(...shut.parts);
      exterior.cover.push(...shut.cover);
      interior.parts.push(...addGapDoor(scene, art, gapDoor(gap, true), sheets, logger).parts);
    }
    for (const gap of built.gaps) {
      const head = addDoorHead(scene, art, doorHead(gap, sheets), sheets, style, logger);
      exterior.parts.push(...head.parts);
      exterior.cover.push(...head.cover);
    }

    built.shared = shared.parts;
    built.interior = interior.parts;
    built.exterior = exterior.parts;
    built.cover = [...shared.cover, ...exterior.cover];
    showLook(built, "exterior");
    return built;
  });
}

/** Shows one of a building's looks and hides the other; the shared walls stand in both. */
export function showLook(building: BuiltBuilding, look: "exterior" | "interior"): void {
  for (const part of building.shared) part.setVisible(true);
  for (const part of building.exterior) part.setVisible(look === "exterior");
  for (const part of building.interior) part.setVisible(look === "interior");
}

/**
 * A masonry building's stone cap (FS-9PN7X §B.3): baked slabs sorted by their footprints like
 * roof pieces, or one flat placeholder slab at the wall top over the room (like the scenes'
 * `placeholderRoof`).
 */
function addCap(
  scene: Phaser.Scene,
  art: ArtLibrary,
  house: House,
  sheets: WallSheets,
  seed: number,
  logger: ArtLogger,
): BuiltParts {
  const pieces = planCap(house, sheets, seed);
  const out: BuiltParts = { parts: [], cover: [] };
  if (pieces.length === 0) return out;
  if (art.has(pieces[0].sheet)) {
    for (const p of pieces) {
      const s = worldToScreen(p.at.x, p.at.y);
      const sprite = artSprite(scene, art, s.x, s.y - p.lift, p.sheet, {
        animation: "variants",
        index: p.index,
      });
      sprite.setDepth(worldDepth(p.at.x, p.at.y, 2));
      out.parts.push(sprite);
      out.cover.push(coverOf(sprite));
    }
    return out;
  }
  reportMissing(art, pieces[0].sheet, logger);
  const lift = placeholderHeight(art, sheets, true);
  const plane = addWorldPlane(scene, lift);
  const { x, y, width, height } = house;
  plane.root.setDepth(worldDepth(x + width / 2, y + height / 2, 2));
  const slab = scene.add.graphics();
  slab.fillStyle(palette.wallShade, 1);
  slab.fillRect(x, y, width, height);
  slab.lineStyle(2, palette.wall, 1);
  slab.strokeRect(x, y, width, height);
  plane.surface.add(slab);
  out.parts.push(plane.root);
  out.cover.push(slabCover(plane.root, house, lift));
  return out;
}

/**
 * A town door gap's drawn door (FS-9PN7X §B.5, amended 2026-11-03): the run door's baked frame for
 * its state, sorted like a door by the back corner of its footprint, or without its sheet the run
 * scene's placeholder door: a door-coloured leaf on a plane lifted to the wall tops, swung a
 * quarter turn on its hinge when open (§B.7). Purely drawn: no collision, no interaction.
 */
function addGapDoor(
  scene: Phaser.Scene,
  art: ArtLibrary,
  door: GapDoor,
  sheets: WallSheets,
  logger: ArtLogger,
): BuiltParts {
  if (art.has(door.sheet)) {
    const s = worldToScreen(door.at.x, door.at.y);
    const sprite = artSprite(scene, art, s.x, s.y, door.sheet, { animation: door.frame });
    sprite.setDepth(worldDepth(door.depthAt.x, door.depthAt.y, 1));
    return { parts: [sprite], cover: [coverOf(sprite)] };
  }
  reportMissing(art, door.sheet, logger);
  const lift = placeholderHeight(art, sheets, true);
  const plane = addWorldPlane(scene, lift);
  plane.root.setDepth(worldDepth(door.depthAt.x, door.depthAt.y, 1));
  const { x, y, width, height } = door.rect;
  // the leaf hangs from the gap's near end; open, it swings a quarter turn into the building
  const leaf =
    door.frame === "open"
      ? door.axis === "x"
        ? { x, y: y + height - width, width: height, height: width }
        : { x: x + width - height, y, width: height, height: width }
      : door.rect;
  const g = scene.add.graphics();
  g.fillStyle(palette.wallLight, 1);
  g.fillRect(leaf.x, leaf.y, leaf.width, leaf.height);
  g.lineStyle(2, palette.wallLight, 1);
  g.strokeRect(leaf.x, leaf.y, leaf.width, leaf.height);
  plane.surface.add(g);
  return { parts: [plane.root], cover: [slabCover(plane.root, leaf, lift)] };
}

/**
 * The wall over a door gap's lintel (FS-9PN7X §B.5, §F.4, amended 2026-11-03): the type's baked
 * head, sorted like the door under it, or without its sheet a flat slab over the gap at the wall
 * top in the walls' placeholder colour (§B.7).
 */
function addDoorHead(
  scene: Phaser.Scene,
  art: ArtLibrary,
  head: DoorHead,
  sheets: WallSheets,
  style: BlockStyle,
  logger: ArtLogger,
): BuiltParts {
  if (art.has(head.sheet)) {
    const s = worldToScreen(head.at.x, head.at.y);
    const sprite = artSprite(scene, art, s.x, s.y, head.sheet);
    sprite.setDepth(worldDepth(head.depthAt.x, head.depthAt.y, 1));
    return { parts: [sprite], cover: [coverOf(sprite)] };
  }
  reportMissing(art, head.sheet, logger);
  const lift = placeholderHeight(art, sheets, true);
  const plane = addWorldPlane(scene, lift);
  plane.root.setDepth(worldDepth(head.depthAt.x, head.depthAt.y, 1));
  const { x, y, width, height } = head.rect;
  const slab = scene.add.graphics();
  slab.fillStyle(style.top, 1);
  slab.fillRect(x, y, width, height);
  plane.surface.add(slab);
  return { parts: [plane.root], cover: [slabCover(plane.root, head.rect, lift)] };
}

/**
 * Shows an interactable's baked frame for its server state (FS-2325V §C.4). Without that sheet it
 * keeps the scene's own placeholder texture when one is given, else the library's placeholder.
 */
export function showState(
  sprite: Phaser.GameObjects.Sprite,
  art: ArtLibrary,
  sheet: string,
  state: string,
  fallbackTexture?: string,
): void {
  if (!art.has(sheet) && fallbackTexture) {
    sprite.setTexture(fallbackTexture).setOrigin(0.5, 0.5);
    return;
  }
  showArt(sprite, art, sheet, { animation: state });
}

/**
 * Trees, tall props, back walls and roofs that fade while they stand over the player (§C.5).
 * Occluders do not move, so their bounds are taken once. One that something else eases for a while
 * (a castle wall piece rising or lowering, FS-94CK3 §Change: Owner review 2026-12-06) is held out of
 * the fade, its holder easing it toward {@link alphaFor}, and let go once it stands.
 */
/** One occluder: its sprite, its bounds as first taken, and whether it is held out of the fade. */
interface Occluder {
  sprite: Phaser.GameObjects.Sprite;
  bounds: Rect;
  held: boolean;
}

export class Occluders {
  private readonly items: Occluder[] = [];
  private readonly bySprite = new Map<Phaser.GameObjects.Sprite, Occluder>();
  /** The player as last seen by {@link update}, or null if gone. */
  private subject: { bounds: Rect; depth: number } | null = null;

  /** Each sprite faded from now on; one already held is left as it is. */
  add(sprites: readonly Phaser.GameObjects.Sprite[]): void {
    for (const sprite of sprites) {
      if (this.bySprite.has(sprite)) continue;
      const b = sprite.getBounds();
      const item = { sprite, bounds: { x: b.x, y: b.y, width: b.width, height: b.height }, held: false };
      this.items.push(item);
      this.bySprite.set(sprite, item);
    }
  }

  /**
   * Takes an occluder's bounds again: its frame changed size (an escape door set into its wall
   * once the floor's cells place it, FS-36KZS §G R38). A sprite not added is left be.
   */
  retake(sprite: Phaser.GameObjects.Sprite): void {
    const item = this.bySprite.get(sprite);
    if (!item) return;
    const b = sprite.getBounds();
    item.bounds = { x: b.x, y: b.y, width: b.width, height: b.height };
  }

  /** These occluders held out of the fade (`held`), or let go back into it; a sprite not held here is skipped. */
  hold(sprites: Iterable<Phaser.GameObjects.Sprite>, held = true): void {
    for (const sprite of sprites) {
      const item = this.bySprite.get(sprite);
      if (item) item.held = held;
    }
  }

  /** The alpha the fade wants for `sprite` where the player last stood: faded while it stands over them, else 1. */
  alphaFor(sprite: Phaser.GameObjects.Sprite): number {
    const item = this.bySprite.get(sprite);
    const bounds = item?.bounds ?? sprite.getBounds();
    return this.subject && occludes({ bounds, depth: sprite.depth }, this.subject) ? FADED_ALPHA : 1;
  }

  /** How many occluders are held. */
  get size(): number {
    return this.items.length;
  }

  /** Let go of every occluder: the floor they stood on has been torn down (FS-F6F88 req 33). */
  clear(): void {
    this.items.length = 0;
    this.bySprite.clear();
  }

  /** Let go of the occluders destroyed since: a floor's walls drawn again (FS-5FZ4J §J R56). */
  prune(): void {
    for (let i = this.items.length - 1; i >= 0; i--)
      if (!this.items[i].sprite.active) {
        this.bySprite.delete(this.items[i].sprite);
        this.items.splice(i, 1);
      }
  }

  /** Eases each occluder toward faded or restored; `subject` is the player, or null if gone. */
  update(subject: { bounds: Rect; depth: number } | null, dtMs: number): void {
    this.subject = subject;
    for (const { sprite, bounds, held } of this.items) {
      if (held || !sprite.active) continue;
      const target =
        subject && occludes({ bounds, depth: sprite.depth }, subject)
          ? FADED_ALPHA
          : 1;
      if (sprite.alpha !== target)
        sprite.setAlpha(stepAlpha(sprite.alpha, target, dtMs));
    }
  }
}
