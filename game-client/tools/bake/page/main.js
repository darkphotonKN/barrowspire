// Page entry. The Node driver (tools/bake/bake.mjs) calls:
//   window.bakeInit()      → { renderer, sheets: [{ name, group }] }
//   window.bakeSheet(name) → one sheet's frames (base64 straight RGBA) and metadata
// Frames cross back to Node as raw pixels; packing and PNG encoding happen there, where they are
// deterministic and independent of the browser's encoder.

import { createBaker } from "./baker.js";
import { CATALOGUE, ICON_SIZE } from "./catalogue.js";
import { TILE_H, TILE_W } from "./projection.js";
import { FACINGS, yawFor } from "./facing.js";
import { cssRgb } from "./palette.js";
import { clearanceError, cloakClearance, cloakClearanceError, legClearance, mirroredGarment } from "./characters/clearance.js";
import { characterPoses } from "./characters/poses.js";
import { layeredFigureError } from "./characters/layers.js";

let baker = null;

function toBase64(bytes) {
  let s = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  return btoa(s);
}

window.bakeInit = () => {
  baker = createBaker();
  return {
    renderer: baker.info(),
    tile: { width: TILE_W, height: TILE_H },
    facings: FACINGS,
    // a layered figure's links and appearance (cast.js `layeredRows`), for the Node side's streaming
    // (its families and proofs) and its review (lib/contact.mjs): no pixels
    sheets: CATALOGUE.map((s) => ({ name: s.name, group: s.group, ...(s.layers ? { layers: layerMeta(s.layers) } : {}) })),
  };
};

/** What the Node side needs of a layered row's `layers`: everything but its build. */
const layerMeta = ({ pass, layer, family, gender, race, style, tones, body, heads, hairOff, proof, proofBody, facings }) => ({
  pass,
  layer,
  family,
  gender,
  race,
  style,
  tones,
  ...(body ? { body } : {}),
  ...(heads ? { heads } : {}),
  ...(hairOff ? { hairOff } : {}),
  ...(proof ? { proof, proofBody } : {}),
  ...(facings ? { facings } : {}),
});

window.bakeSheet = (name) => {
  const sheet = CATALOGUE.find((s) => s.name === name);
  if (!sheet) throw new Error(`bake: no sheet "${name}"`);
  if (sheet.kind === "character") return bakeCharacterSheet(sheet);

  // Flatten animation → direction → frame builders, bake, then fold the pixels back.
  const order = [];
  for (const [anim, a] of Object.entries(sheet.animations))
    a.frames.forEach((build, i) => order.push({ anim, i, build }));

  let pixels;
  let frameWidth;
  let frameHeight;
  let anchor;
  let light;
  if (sheet.kind === "tile") {
    pixels = order.map((f) => f.build());
    frameWidth = TILE_W;
    frameHeight = TILE_H;
    anchor = { x: 0.5, y: 0.5 };
  } else if (sheet.kind === "texture") {
    // drawn per pixel in code at a fixed size and anchor (models/fx.js, models/cursors.js)
    frameWidth = sheet.width;
    frameHeight = sheet.height;
    anchor = sheet.anchor;
    pixels = order.map((f) => {
      const px = f.build();
      if (px.length !== frameWidth * frameHeight * 4)
        throw new Error(`bake: ${name} frame is not ${frameWidth}×${frameHeight}`);
      return px;
    });
    // a drawn light source (the Fen's wisp) declares its light in screen px from the anchor
    if (sheet.light) light = sheet.light;
  } else if (sheet.kind === "icon") {
    pixels = order.map((f) => baker.bakeIcon(f.build, ICON_SIZE));
    frameWidth = ICON_SIZE;
    frameHeight = ICON_SIZE;
    anchor = { x: 0.5, y: 0.5 };
  } else {
    const out = baker.bakeProps(
      order.map((f) => f.build),
      { shadow: sheet.shadow !== false, pad: sheet.pad ?? 0.12 },
    );
    pixels = out.frames;
    frameWidth = out.frameWidth;
    frameHeight = out.frameHeight;
    anchor = { x: out.anchorPx[0] / frameWidth, y: out.anchorPx[1] / frameHeight };
    if (sheet.light) {
      const { at, ...rest } = sheet.light;
      light = { offset: baker.screenOffset(at), ...rest };
    }
  }

  const animations = {};
  order.forEach((f, k) => {
    const a = (animations[f.anim] ??= {
      fps: sheet.animations[f.anim].fps,
      loop: sheet.animations[f.anim].loop,
      frames: [[]],
    });
    a.frames[0][f.i] = toBase64(pixels[k]);
  });

  return {
    name,
    group: sheet.group,
    frameWidth,
    frameHeight,
    anchor,
    directions: 1,
    animations,
    ...(light ? { light } : {}),
    // frames cut to their pixels at pack time (bake.mjs, lib/trim.mjs)
    ...(sheet.trim ? { trim: true } : {}),
    // packed after its group's other sheets, from a page of its own (lib/pack.mjs)
    ...(sheet.appendPage ? { appendPage: sheet.appendPage } : {}),
    source: sheet.source,
    licence: sheet.licence,
  };
};

/**
 * A character or creature (FS-2325V §E): built once on the shared rig, posed through every key
 * frame of every clip (secondary motion simulated per clip), and baked from all 8 facings.
 * Frame lists come back in FACINGS order, which the manifest records.
 */
function bakeCharacterSheet(sheet) {
  const { rig, poses, animations } = characterPoses(sheet);
  // a sheet baked at `scale` px per screen px (FS-HF0WW): the same frame box and anchor,
  // every frame `scale` times as many px each way
  const scale = sheet.scale ?? 1;
  // a layered player figure's sheet (FS-4X983 §B): which of its passes this sheet is, and the
  // links the manifest records (cast.js `layeredRows`)
  const layers = sheet.layers ?? null;
  // a layer's rig must be a player's figure in its named gender (characters/layers.js)
  const notLayered = layers && layeredFigureError(sheet.name, rig, layers);
  if (notLayered) throw new Error(notLayered);
  // the guards hold on the figure's legs and cloak, the body sheet's (R12): checked once per
  // figure, on the whole figure's sheet and the body's, not again on its head and masks
  if (!layers || layers.pass === "body") {
    // the guard: no clip may show a leg outside its garment by a baked px (characters/clearance.js)
    const error = clearanceError(sheet.name, legClearance(rig, poses), { scale, mirrored: mirroredGarment(rig) });
    if (error) throw new Error(error);
    // and a playable class (the trimmed sheets) may not show a leg or a boot out through its cloak by
    // a baked px (the same file); the creatures' rag cloaks are held to it once each is re-baked
    // (today the ghost's attack reads 8.95 px), so their pixels do not move here
    if (sheet.trim) {
      const cloakError = cloakClearanceError(sheet.name, cloakClearance(rig, poses), { scale });
      if (cloakError) throw new Error(cloakError);
    }
  }
  // a preview body's clips baked only in the facings the creator draws (cast.js PREVIEW_FACINGS):
  // the rest come back clear, recorded empty
  const only = layers?.facings;
  const skip = only ? (k, d) => Boolean(only[poses[k].anim]) && !only[poses[k].anim].includes(FACINGS[d]) : null;
  const out = baker.bakeCharacter(
    rig.root,
    poses.map((p) => p.apply),
    FACINGS.map(yawFor),
    {
      ...(rig.opacity ? { opacity: rig.opacity } : {}),
      ...(skip ? { skip } : {}),
      scale,
      // the family's one frame box (R8); the R41 proof needs no mask
      ...(layers ? { pass: layers.pass, regions: rig.regions, bounds: familyBounds(layers.family), mask: !layers.proof } : {}),
    },
  );
  // a layered sheet's mask frames (FS-4X983 R9): one byte a pixel, in the frames' own order
  const masks = layers && !layers.proof ? Object.fromEntries(Object.entries(animations).map(([anim, a]) => [anim, a.frames.map(() => [])])) : null;
  poses.forEach((p, k) =>
    FACINGS.forEach((_, d) => {
      animations[p.anim].frames[d][p.i] = toBase64(out.frames[k][d]);
      if (masks) masks[p.anim][d][p.i] = toBase64(out.masks[k][d]);
    }),
  );
  return {
    name: sheet.name,
    group: sheet.group,
    frameWidth: out.frameWidth,
    frameHeight: out.frameHeight,
    anchor: { x: out.anchorPx[0] / out.frameWidth, y: out.anchorPx[1] / out.frameHeight },
    directions: FACINGS.length,
    ...(scale !== 1 ? { scale } : {}),
    // frames cut to their pixels at pack time (bake.mjs, lib/trim.mjs)
    ...(sheet.trim ? { trim: true } : {}),
    // packed after its group's other sheets, from a page of its own (lib/pack.mjs)
    ...(sheet.appendPage ? { appendPage: sheet.appendPage } : {}),
    // a layered figure's links, as the manifest records them (src/render/art/manifest.ts): a head's
    // body, a body's heads when it draws another look's (cast.js HEAD_OWNERS)
    ...(layers ? { layer: layers.layer, family: layers.family, ...(layers.body ? { body: layers.body } : {}), ...(layers.heads ? { heads: layers.heads } : {}), ...(masks ? { masks } : {}) } : {}),
    // what the layer is baked as, for the review's recolour (lib/contact.mjs; not in the manifest)
    ...(layers ? { appearance: { race: layers.race, style: layers.style, gender: layers.gender, tones: layers.tones } } : {}),
    // the R41 proof's: the whole figure it is held to, its body and its family's seam tolerance (bake.mjs; never shipped)
    ...(layers?.proof ? { proof: { whole: layers.proof, body: layers.proofBody, family: layers.family } } : {}),
    animations,
    // a quadruped's size tier is taken by its length (bake.mjs measures it), not its height
    ...(rig.p.quadruped ? { quadruped: true } : {}),
    source: sheet.source,
    licence: sheet.licence,
  };
}

/** Each layered figure family's frame box bounds, measured once (FS-4X983 R8). */
const FAMILY_BOUNDS = new Map();

/**
 * The bounds every sheet of a layered figure's `family` (cast.js `layeredRows`: one look in one
 * gender, its body and every head) is framed on: the union of each one's own pass-1 bounds and
 * shadow reach, so a crest or a fall longer than another head's still fits, and every layer
 * shares one frame size and anchor (R8).
 */
function familyBounds(family) {
  if (FAMILY_BOUNDS.has(family)) return FAMILY_BOUNDS.get(family);
  const yaws = FACINGS.map(yawFor);
  let union = null;
  for (const member of CATALOGUE.filter((s) => s.layers?.family === family)) {
    const { rig, poses } = characterPoses(member);
    const { b, reach } = baker.measure(rig.root, poses.map((p) => p.apply), yaws);
    union = union
      ? { b: { minX: Math.min(union.b.minX, b.minX), maxX: Math.max(union.b.maxX, b.maxX), minY: Math.min(union.b.minY, b.minY), maxY: Math.max(union.b.maxY, b.maxY) }, reach: Math.max(union.reach, reach) }
      : { b, reach };
  }
  FAMILY_BOUNDS.set(family, union);
  return union;
}

/**
 * How far each clip of a character sheet shows a leg outside its garment (1x px, model space),
 * without baking it: the guard's numbers, for tools/bake review and probes.
 */
window.bakeGuards = (name) => {
  const sheet = CATALOGUE.find((s) => s.name === name && s.kind === "character");
  if (!sheet) throw new Error(`bake: no character sheet "${name}"`);
  const { rig, poses } = characterPoses(sheet);
  const scale = sheet.scale ?? 1;
  return {
    leg: clearanceError(sheet.name, legClearance(rig, poses), { scale, mirrored: mirroredGarment(rig) }),
    cloak: sheet.trim ? cloakClearanceError(sheet.name, cloakClearance(rig, poses), { scale }) : null,
  };
};

/**
 * The leg and cloak guards' verdicts on a character sheet (null when it holds), without baking it:
 * for a quick check of a new build before a bake (FS-4X983 R35).
 */
window.bakeClearance = (name) => {
  const sheet = CATALOGUE.find((s) => s.name === name && s.kind === "character");
  if (!sheet) throw new Error(`bake: no character sheet "${name}"`);
  const { rig, poses } = characterPoses(sheet);
  return legClearance(rig, poses);
};

/**
 * Renders review labels (the contact sheet's titles and facing names) as straight RGBA, so the
 * Node side can stamp them without a font stack of its own. Review output only; never shipped.
 */
window.bakeLabels = (texts, { size = 13, color = "vellum" } = {}) =>
  texts.map((text) => {
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d");
    const font = `600 ${size}px sans-serif`;
    ctx.font = font;
    const w = Math.max(1, Math.ceil(ctx.measureText(text).width) + 2);
    const h = Math.ceil(size * 1.4);
    c.width = w;
    c.height = h;
    ctx.font = font;
    ctx.textBaseline = "middle";
    ctx.fillStyle = cssRgb(color);
    ctx.fillText(text, 1, h / 2);
    return { text, w, h, rgba: toBase64(new Uint8Array(ctx.getImageData(0, 0, w, h).data.buffer)) };
  });

window.bakeReady = true;
