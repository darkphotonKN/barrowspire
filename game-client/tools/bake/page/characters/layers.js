// The layered player figure's bake passes (FS-4X983 §B, ADR-0105). One rig, posed once per frame,
// is rendered as its body sheet and as its head layer, and each of those again as its recolour
// mask. Every pass keeps the whole figure in the scene, so each layer is lit and shadowed as the
// figure is (R5), and holds the other layer out (R6): the held-out meshes write depth (and cast
// shadow) but no colour, so a pixel of one layer exists only where that layer is nearest the camera.
//
//   body       the body's meshes drawn; the shared skull (head() marked `markSkull`) held out; the
//              rest of the head (ears, face, brows, hair, beard) left out, so no race or hairstyle
//              leaves a hole in the body or a shadow on it. The ground shadow is this pass's alone.
//   head       the head layer's meshes drawn; the whole body held out. No ground shadow.
//   bodyMask   the body pass, each drawn mesh in its region's flat colour (below), unlit.
//   headMask   the head pass, likewise.
//
// A mesh is the head layer's when `dress().headLayer` tagged it (`userData.layer === "head"`), else
// the body's: all head gear is the body's (D2).
//
// The mask (R9). The recolour is a shader that samples the mask in the same draw as the colour
// page, at the same UV, NEAREST (FS-4X983 §C, the I-4X983-1 spike). So a mask frame is one byte a
// pixel, cut and packed exactly as its colour frame (bake.mjs writes it onto a one-channel page
// twin to the colour page), and each byte names one region, never a blend of two: MASK_VALUES,
// recorded in the manifest. There are two regions, skin and hair. A mask pass draws each channel's
// meshes in a flat primary (red skin, green hair, blue the hair's brows: MASK_CHANNELS) and every
// other drawn mesh black, so each pixel reads back as each channel's share of that layer pixel's
// colour; the pixel takes the region with the largest share, "none" (eyes, the mouth's parting,
// gear, cloth) included, the brows' channel folding into the hair region. A channel is named by
// material (the builder's `rig.regions`); a painted shell over a region (the face's eyes and
// mouth) is drawn black through its paint's alpha, so it takes its painted share off the skin
// under it.

import * as THREE from "three";

/**
 * The channels a mask pass draws in red, green and blue: the two regions, skin and hair, and the
 * hair region's brows, on a channel of their own only so a sub-px brow can still claim its pixel
 * for the hair ({@link maskValues}). A builder's `rig.regions` names each channel's materials.
 */
export const MASK_CHANNELS = ["skin", "hair", "hairBrows"];

/**
 * Each mask byte's meaning: no region (the pixel keeps its baked colour), or one region. The brows
 * ride in the hair region (they are baked darker than the hair, and the recolour keeps the ratio):
 * at play size a brow is under a px wide, so on its own it would rarely hold a pixel.
 */
export const MASK_VALUES = { none: 0, skin: 85, hair: 170 };

/** A brow's share of a pixel at which the pixel is the brow's (hair), whatever else is in it. */
const BROW_SHARE = 85;

/**
 * Why a layered sheet's built `rig` is not a layered player figure (FS-4X983 §B), or null: its
 * rig must name the recolour regions (`rig.regions`: skin and hair), carry a head layer (meshes
 * `dress().headLayer` tagged) and be built in the gender its name carries (`layers.gender`, as
 * `rig.gender`). So a class built without a player's head, or in a gender no build has yet, fails
 * the bake instead of baking a whole figure, or the other gender's, under a layer's name.
 */
export function layeredFigureError(name, rig, layers) {
  const regions = rig.regions ?? {};
  if (!regions.skin?.length || !regions.hair?.length) return `bake: ${name} is a layered sheet whose rig names no recolour regions (skin and hair): build it with a player's head`;
  let head = false;
  rig.root.traverse((o) => (head ||= Boolean(o.isMesh && o.userData.layer === "head")));
  if (!head) return `bake: ${name} is a layered sheet whose rig has no head layer (no mesh built in dress().headLayer)`;
  if (rig.gender !== layers.gender) return `bake: ${name} is named ${layers.gender}, but its build is ${rig.gender ?? "of no gender"}`;
  return null;
}

/** The mask pass of a layer's pass. */
export const maskPassOf = (pass) => ({ body: "bodyMask", head: "headMask" })[pass];

/** The passes a layered sheet is baked in, and the layer each draws. */
export const PASSES = { body: "body", head: "head", bodyMask: "body", headMask: "head" };

/** Whether `pass` is a mask's. */
export const isMaskPass = (pass) => pass === "bodyMask" || pass === "headMask";

/**
 * What one mesh does in `pass`: `draw` it (in its own material, or its region's colour in a mask
 * pass), `holdout` (depth and shadow, no colour) or `hide`. `layer` is the mesh's ("body" or
 * "head"); `skull` marks the shared skull.
 *
 * @returns {"draw" | "holdout" | "hide"}
 */
export function roleOf(pass, layer, skull = false) {
  const drawn = PASSES[pass];
  if (!drawn) throw new Error(`layers: no pass "${pass}" (one of ${Object.keys(PASSES).join(", ")})`);
  if (layer === drawn) return "draw";
  // the head layer is held out by the whole body; the body only by the skull every head shares
  if (drawn === "head" || skull) return "holdout";
  return "hide";
}

/** The channel a material is drawn in, by `regions` ({ skin: [materials], hair, hairBrows }), or null. */
export function channelOf(material, regions = {}) {
  for (const name of MASK_CHANNELS) if (regions[name]?.includes(material)) return name;
  return null;
}

const CHANNEL_COLOUR = { skin: [1, 0, 0], hair: [0, 1, 0], hairBrows: [0, 0, 1] };

const holdouts = new WeakMap();
/** A material's holdout: itself (its side, alpha cut and depth rules) writing no colour. */
function holdoutOf(m) {
  let h = holdouts.get(m);
  if (!h) {
    h = m.clone();
    h.colorWrite = false;
    holdouts.set(m, h);
  }
  return h;
}

const flats = new WeakMap();
/**
 * A material's mask stand-in: unlit, untoned, in its channel's colour (black for none), with its
 * depth rules; a see-through material keeps its map, so a painted shell covers through its paint.
 */
function flatOf(m, channel) {
  let byChannel = flats.get(m);
  if (!byChannel) flats.set(m, (byChannel = new Map()));
  const key = channel ?? "none";
  if (!byChannel.has(key)) {
    const seeThrough = m.transparent || m.alphaTest > 0;
    byChannel.set(
      key,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(...(CHANNEL_COLOUR[channel] ?? [0, 0, 0])),
        toneMapped: false,
        side: m.side,
        transparent: m.transparent,
        opacity: m.opacity,
        depthWrite: m.depthWrite,
        depthTest: m.depthTest,
        alphaTest: m.alphaTest,
        polygonOffset: m.polygonOffset,
        polygonOffsetFactor: m.polygonOffsetFactor,
        polygonOffsetUnits: m.polygonOffsetUnits,
        map: seeThrough ? m.map : null,
        alphaMap: m.alphaMap ?? null,
      }),
    );
  }
  return byChannel.get(key);
}

/**
 * The draw order of a holdout: before everything drawn. A holdout writes no colour, so one drawn
 * after a farther pixel of the layer could not take that colour back; drawn first, its depth is
 * down before the layer's colour, and the layer's pixel behind it fails the depth test. (three.js
 * sorts opaque meshes nearest first by their centres, which a tumbling roll can turn round.)
 */
const HOLDOUT_ORDER = -1e6;

/**
 * Sets the posed figure under `root` up for `pass`: each mesh drawn, held out (drawn first) or
 * hidden (roleOf), a mask pass's drawn meshes in their regions' colours. Returns the undo, which
 * puts every mesh's material, visibility and draw order back.
 */
export function applyPass(root, pass, regions = {}) {
  const mask = isMaskPass(pass);
  const undo = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const role = roleOf(pass, o.userData.layer === "head" ? "head" : "body", o.userData.skull === true);
    if (role === "draw" && !mask) return;
    undo.push([o, o.material, o.visible, o.renderOrder]);
    if (role === "hide") o.visible = false;
    else if (role === "holdout") {
      o.material = Array.isArray(o.material) ? o.material.map(holdoutOf) : holdoutOf(o.material);
      o.renderOrder = HOLDOUT_ORDER + o.renderOrder;
    }
    else o.material = Array.isArray(o.material) ? o.material.map((m) => flatOf(m, channelOf(m, regions))) : flatOf(o.material, channelOf(o.material, regions));
  });
  return () => {
    for (const [o, material, visible, order] of undo) {
      o.material = material;
      o.visible = visible;
      o.renderOrder = order;
    }
  };
}

/**
 * A mask pass's frame (straight RGBA, as the baker reads it back: each region's share in red,
 * green and blue, the layer's coverage in alpha) as a mask frame: one byte a pixel, the
 * MASK_VALUES of the region with the largest share of that pixel's colour, "none" included, the
 * brows counted with the hair; a pixel at least a third brow is hair, so a sub-px brow still
 * takes the hair colour. A pixel the layer leaves clear is none. A tie keeps the earlier of none,
 * skin, hair.
 */
export function maskValues(px) {
  const out = new Uint8Array(px.length / 4);
  for (let i = 0, p = 0; i < px.length; i += 4, p++) {
    if (!px[i + 3]) continue;
    const [skin, hair, brow] = [px[i], px[i + 1], px[i + 2]];
    if (brow >= BROW_SHARE) {
      out[p] = MASK_VALUES.hair;
      continue;
    }
    const shares = [255 - Math.min(255, skin + hair + brow), skin, hair + brow];
    let best = 0;
    for (let k = 1; k < 3; k++) if (shares[k] > shares[best]) best = k;
    out[p] = [MASK_VALUES.none, MASK_VALUES.skin, MASK_VALUES.hair][best];
  }
  return out;
}
