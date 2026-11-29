/**
 * The recolour in the draw (FS-4X983 §C R14, the I-4X983-1 spike's build): a player figure's skin
 * and hair, recoloured by mask as each layer is drawn, inside Phaser 4's batched quad path.
 *
 * - **A batch handler of its own** (`RecolourBatchHandler`), Phaser's quad handler with two more
 *   per-vertex attributes, the layer's skin and hair multipliers (`recolour.ts`); the tint
 *   attribute stays the tint (other players draw tinted `vellumDark`). Its shader is Phaser's own
 *   with one addition between the texture read and the tint: the mask, sampled at the colour's own
 *   UV in the same draw, picks the multiplier. Not a Filter: a Filter per figure cost about 7× the
 *   frame time.
 * - **A submitter of its own** (`RecolourSubmitter`), Phaser's quad submitter that hands the handler
 *   the sprite's tones and the mask of the page its frame sits on, then submits as Phaser's does.
 *   Both are set on a layer's sprite as its `Submitter` and `BatchHandler` roles (`paintRecolour`).
 * - **Masks are single-channel textures**, 1 byte per pixel, uploaded from the mask twin's image by
 *   a raw `texImage2D` with `UNPACK_ALIGNMENT` 1, no colour-space conversion and the same `flipY` as
 *   the colour page, sampled `NEAREST`: `R8` / `RED` on a WebGL2 context, `LUMINANCE` on WebGL1
 *   (what Phaser 4.2.1 makes by default; the same byte, read from `.r`). Each is a texture of the
 *   texture manager (`maskTextureKey`), loaded and evicted with its page (`phaser.ts`, `evict.ts`).
 * - **Warmed at boot:** the handler is built and its program compiled when it is installed, so the
 *   first figure costs no compile hitch.
 *
 * On the Canvas renderer none of this exists: nothing is installed, no mask is fetched, and every
 * figure draws at its baked tones.
 */

import * as Phaser from "phaser";
import { maskTextureKey } from "./library";
import { MASK_STEP, RECOLOUR_BATCH, RECOLOUR_SUBMITTER, type LayerRecolour } from "./recolour";

type WebGLRenderer = Phaser.Renderer.WebGL.WebGLRenderer;
type TextureWrapper = Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper;

/** The skin and hair multipliers' attributes: three floats each, after Phaser's own. */
const RECOLOUR_ATTRIBUTES = [
  { name: "inSkin", size: 3 },
  { name: "inHair", size: 3 },
];
/** Phaser's quad vertex (position, UV, texture datum, tint effect, tint) and the two multipliers, in 32-bit words. */
const WORDS_PER_VERTEX = 7 + 6;
/** The texture unit the mask is bound to, beside the colour page's 0. */
const MASK_UNIT = 1;

const ONE: LayerRecolour = { skin: [1, 1, 1], hair: [1, 1, 1] };

/**
 * The shader addition: the multipliers through to the fragment, and the region the mask names
 * (none 0, skin 1, hair 2, by the byte over {@link MASK_STEP}) scaling the colour, premultiplied as
 * Phaser's textures are, clamped at the pixel's alpha (full on the straight colour), before the tint.
 */
const RECOLOUR_ADDITION = {
  name: "Recolour",
  additions: {
    vertexHeader: "attribute vec3 inSkin;\nattribute vec3 inHair;\nvarying vec3 outSkin;\nvarying vec3 outHair;",
    vertexProcess: "outSkin = inSkin;\noutHair = inHair;",
    fragmentHeader: "uniform sampler2D uMaskSampler;\nvarying vec3 outSkin;\nvarying vec3 outHair;",
    fragmentProcess: [
      `float region = floor(texture2D(uMaskSampler, texCoord).r * ${(255 / MASK_STEP).toFixed(1)} + 0.5);`,
      "vec3 recolour = region == 1.0 ? outSkin : region == 2.0 ? outHair : vec3(1.0);",
      "fragColor.rgb = min(fragColor.rgb * recolour, vec3(fragColor.a));",
    ].join("\n"),
  },
  tags: ["RECOLOUR"],
};

/** What a game's renderer holds once the recolour is installed on it. */
interface Installed {
  blank: TextureWrapper;
}
const installed = new WeakMap<WebGLRenderer, Installed>();

/**
 * Installs the recolour on `game`'s renderer, once: its two nodes registered, its handler built and
 * its shader compiled (warmed), and every mask texture the game loads turned single-channel as it
 * lands. Nothing on a Canvas renderer. Call before any scene preloads art (the boot scene's create).
 */
export function installRecolour(game: Phaser.Game): void {
  const renderer = game?.renderer as WebGLRenderer | undefined;
  if (!(renderer && "gl" in renderer && renderer.renderNodes) || installed.has(renderer)) return;
  const gl = renderer.gl;
  // a mask with no region anywhere: what a page with no mask twin draws through, as baked
  const blank = renderer.createTexture2D(0, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.LUMINANCE, new Uint8Array([0]), 1, 1, false);
  installed.set(renderer, { blank });

  const { Batch, Submitter } = recolourNodes(blank);
  const nodes = renderer.renderNodes;
  nodes.addNodeConstructor(RECOLOUR_BATCH, Batch as never);
  nodes.addNodeConstructor(RECOLOUR_SUBMITTER, Submitter as never);

  game.textures.on(Phaser.Textures.Events.ADD, (key: string, texture: Phaser.Textures.Texture) => {
    if (key.startsWith(maskTextureKey(""))) singleChannel(renderer, texture);
  });

  // warm: built and compiled now, not on the first figure's draw
  const batch = nodes.getNode(RECOLOUR_BATCH) as unknown as InstanceType<typeof Batch>;
  nodes.getNode(RECOLOUR_SUBMITTER);
  batch.finalizeTextureCount(1);
  batch.programManager.getCurrentProgramSuite();
}

/**
 * A mask texture's colour upload swapped for a single-channel one of the same image, its `flipY`
 * kept so one UV serves the mask and its page. The image stays the texture's source: a bust reads
 * its pixels (`bustPortrait.ts`), and a restored context re-uploads it (as `LUMINANCE`).
 */
function singleChannel(renderer: WebGLRenderer, texture: Phaser.Textures.Texture): void {
  const source = texture.source[0];
  const image = source?.image as TexImageSource | undefined;
  if (!source || !image) return;
  const gl = renderer.gl;
  const webgl2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
  const mask = renderer.createTexture2D(0, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.LUMINANCE, undefined, 1, 1, false, true, source.flipY);

  renderer.glTextureUnits.bind(mask, 0);
  renderer.glWrapper.updateTexturing({ texturing: { flipY: source.flipY, premultiplyAlpha: false } });
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  if (webgl2) {
    const gl2 = gl as unknown as WebGL2RenderingContext;
    gl2.texImage2D(gl2.TEXTURE_2D, 0, gl2.R8, source.width, source.height, 0, gl2.RED, gl2.UNSIGNED_BYTE, image);
  } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, image);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);

  Object.assign(mask, { width: source.width, height: source.height, pixels: image });
  renderer.deleteTexture(source.glTexture as TextureWrapper);
  source.glTexture = mask;
}

/** The two node classes, made once Phaser's runtime is in (never at import: tests stand Phaser in). */
function recolourNodes(blank: TextureWrapper) {
  const { BatchHandlerQuad, SubmitterQuad } = Phaser.Renderer.WebGL.RenderNodes;
  const getTint = Phaser.Renderer.WebGL.Utils.getTintAppendFloatAlpha;
  type Context = Phaser.Renderer.WebGL.DrawingContext;
  type Options = Phaser.Types.Renderer.WebGL.RenderNodes.BatchHandlerQuadRenderOptions;

  const base = (BatchHandlerQuad.prototype as unknown as { defaultConfig: { shaderAdditions: { tags?: string[] }[] } })
    .defaultConfig.shaderAdditions;
  const after = base.findIndex((a) => a.tags?.includes("TEXTURE")) + 1;
  const additions = [...base.slice(0, after), RECOLOUR_ADDITION, ...base.slice(after)];

  class Batch extends BatchHandlerQuad {
    /** The next quad's tones and mask, handed over by the submitter just before it batches. */
    private tones: LayerRecolour = ONE;
    private mask: TextureWrapper = blank;
    /** The submitter's options with what the recolour draws without: one page per draw, no lighting. */
    private readonly options = { multiTexturing: false, lighting: null, smoothPixelArt: false, alphaStrategy: "keep" };

    constructor(manager: Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager) {
      super(manager, {
        name: RECOLOUR_BATCH,
        shaderName: "RECOLOUR",
        shaderAdditions: additions,
        vertexBufferLayoutAdd: RECOLOUR_ATTRIBUTES,
      } as never);
      // `batch` writes the words in this order: a Phaser upgrade that moves them must fail here, not draw garbage
      if (this.floatsPerInstance !== WORDS_PER_VERTEX * this.verticesPerInstance)
        throw new Error(`recolour: ${this.floatsPerInstance} words per quad, not ${WORDS_PER_VERTEX * 4}`);
    }

    next(tones: LayerRecolour | undefined, mask: TextureWrapper | undefined): void {
      this.tones = tones ?? ONE;
      this.mask = mask ?? blank;
    }

    updateRenderOptions(renderOptions: Options): void {
      const given = renderOptions as unknown as { smoothPixelArt?: boolean; alphaStrategy: string };
      this.options.smoothPixelArt = !!given.smoothPixelArt;
      this.options.alphaStrategy = given.alphaStrategy;
      super.updateRenderOptions(this.options as unknown as Options);
    }

    /** The colour page on unit 0 and its mask on 1: a new draw whenever either changes. */
    batchTextures(glTexture: TextureWrapper): number {
      const entry = this.currentBatchEntry;
      if (entry.texture[0] !== glTexture || entry.texture[MASK_UNIT] !== this.mask) {
        this.pushCurrentBatchEntry();
        const next = this.currentBatchEntry;
        next.texture[0] = glTexture;
        next.texture[MASK_UNIT] = this.mask;
        next.unit = MASK_UNIT + 1;
      }
      return 0;
    }

    finalizeTextureCount(_count?: number): void {
      super.finalizeTextureCount(1);
    }

    setupUniforms(drawingContext: Context): void {
      super.setupUniforms(drawingContext);
      this.programManager.setUniform("uMaskSampler", MASK_UNIT);
    }

    /** Phaser 4.2.1's `BatchHandlerQuad.batch`, each vertex carrying the two multipliers after its own words. */
    batch(
      currentContext: Context,
      glTexture: TextureWrapper,
      x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number,
      texX: number, texY: number, texWidth: number, texHeight: number,
      tintMode: number,
      tintTL: number, tintBL: number, tintTR: number, tintBR: number,
      renderOptions: Options,
      tint2TL?: number, tint2BL?: number, tint2TR?: number, tint2BR?: number,
    ): void {
      if (this.instanceCount === 0) this.manager.setCurrentBatchNode(this, currentContext);
      (renderOptions as unknown as { alphaStrategy: unknown }).alphaStrategy = (currentContext as unknown as { alphaStrategy: unknown }).alphaStrategy;
      this.updateRenderOptions(renderOptions);
      const self = this as unknown as { _renderOptionsChanged: boolean };
      if (self._renderOptionsChanged) {
        this.run(currentContext);
        this.updateShaderConfig();
      }
      const datum = this.batchTextures(glTexture);

      let t2 = [tint2BL, tint2TL, tint2BR, tint2TR];
      t2 = tint2TL === undefined ? t2.map(() => tintMode << 24) : t2.map((t) => getTint(t!, tintMode / 255));
      const corners = [
        [x1, y1, texX, texY + texHeight, tintBL],
        [x0, y0, texX, texY, tintTL],
        [x3, y3, texX + texWidth, texY + texHeight, tintBR],
        [x2, y2, texX + texWidth, texY, tintTR],
      ];
      const buffer = this.vertexBufferLayout.buffer;
      const f32 = buffer.viewF32!;
      const u32 = buffer.viewU32!;
      const { skin, hair } = this.tones;
      let o = this.instanceCount * this.floatsPerInstance;
      for (let i = 0; i < 4; i++) {
        const [x, y, u, v, tint] = corners[i];
        f32[o++] = x;
        f32[o++] = y;
        f32[o++] = u;
        f32[o++] = v;
        f32[o++] = datum;
        u32[o++] = t2[i]!;
        u32[o++] = tint;
        f32[o++] = skin[0];
        f32[o++] = skin[1];
        f32[o++] = skin[2];
        f32[o++] = hair[0];
        f32[o++] = hair[1];
        f32[o++] = hair[2];
      }
      this.instanceCount++;
      this.currentBatchEntry.count++;
      if (this.instanceCount === this.instancesPerBatch) this.run(currentContext);
    }
  }

  /** The mask key of each colour page's texture key, `art:<atlas>` → `mask:<atlas>`, remembered. */
  const maskKeys = new Map<string, string>();
  const maskKeyOf = (key: string) => {
    let mask = maskKeys.get(key);
    if (mask === undefined) maskKeys.set(key, (mask = maskTextureKey(key.replace(/^art:/, ""))));
    return mask;
  };

  class Submitter extends SubmitterQuad {
    constructor(manager: Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager) {
      super(manager, { name: RECOLOUR_SUBMITTER, role: "Submitter", batchHandler: "BatchHandler" } as never);
    }

    run(drawingContext: Context, gameObject: Phaser.GameObjects.GameObject, ...rest: unknown[]): void {
      const go = gameObject as Phaser.GameObjects.Sprite;
      const handler = (go.customRenderNodes as Record<string, unknown>).BatchHandler;
      if (handler instanceof Batch) {
        const list = go.scene.sys.textures.list as Record<string, Phaser.Textures.Texture | undefined>;
        const mask = list[maskKeyOf(go.texture.key)]?.source[0]?.glTexture ?? undefined;
        const data = (go.renderNodeData as Record<string, unknown>)[RECOLOUR_SUBMITTER] as { recolour?: LayerRecolour } | undefined;
        handler.next(data?.recolour, mask as TextureWrapper | undefined);
      }
      (SubmitterQuad.prototype.run as (...args: unknown[]) => void).call(this, drawingContext, gameObject, ...rest);
    }
  }

  return { Batch, Submitter };
}
