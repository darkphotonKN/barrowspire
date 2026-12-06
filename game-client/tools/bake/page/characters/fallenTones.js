// The Greywold Barrens' fallen soldiers (FS-94CK3 §D R21, D4): two re-tints of the shipped dead,
// no new geometry. Kept as data with no imports, as variantTones.js is, and outside its roster's
// deepening rule (a fallen soldier is no step of the family it re-tints, so it is never measured
// against one), so a unit test holds each recipe to its own rule without a browser.
//
// Rusted armour and ash skin are read through tone alone: the Fallen Soldier is the Forest's
// zombie (forlorn.js `zombie`) with its shroud gone rust brown over ash-grey rot; the Fallen Ghoul
// is the Spire's ghoul (cast.js `ghoul`) with its bone gone ash-grey and its rags rust-black. A
// recipe is variantTones.js's: a BARROW token (`base`) mixed toward others in turn (`steps`), then
// shaded (`shade`, default 1); resolve it with that file's `toneOf`.

/**
 * Each fallen soldier, by archetype id: the model it re-tints (`model`) and its tones, the keys its
 * builder re-paints (forlorn.js's corpse tones; fabrics.js's `bone` and `rag`).
 */
export const FALLEN_TONES = {
  fallen_soldier: {
    model: "zombie",
    tones: {
      // the rot gone the grey of cold ash, the Barrens' ash caked on it where the Forest's carry moss
      rot: { base: "slateLight", steps: [["vellumDark", 0.35], ["charcoal", 0.12]] },
      bruise: { base: "slate", steps: [["pitch", 0.4]] },
      moss: { base: "slate", steps: [["vellumFaint", 0.3]] },
      earth: { base: "charcoal", steps: [["slate", 0.45]] },
      // the winding sheet gone rust brown: a soldier's surcoat, rotted on him
      shroud: { base: "barrowBrown", steps: [["ember", 0.28], ["barrowDeep", 0.35]], shade: 0.9 },
      hairDead: { base: "pitch", steps: [["slate", 0.35]] },
    },
  },
  fallen_ghoul: {
    model: "ghoul",
    tones: {
      // old bone gone ash-grey
      bone: { base: "slateLight", steps: [["vellumFaint", 0.45]] },
      // the rags rust-black: a soldier's cloth burnt dark, a rust cast left in it
      rag: { base: "pitch", steps: [["ember", 0.16], ["barrowDeep", 0.3]] },
    },
  },
};

/** A fallen soldier's tones, each key's colour, through palette.js's `mix` and `shade` and variantTones.js's `toneOf`. */
export function fallenTones(toneOf, mix, shade, id) {
  const f = FALLEN_TONES[id];
  if (!f) throw new Error(`fallenTones: no fallen soldier "${id}"`);
  return Object.fromEntries(Object.entries(f.tones).map(([k, r]) => [k, toneOf(mix, shade, r)]));
}
