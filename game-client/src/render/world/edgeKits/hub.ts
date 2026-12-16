import type { EdgeKit } from "../wildEdge";

/**
 * The hub's edge kit (FS-J08ZC §D R22, R25 "Hub" row): pine and oak woods and rocks round the town,
 * the forest its west trail already runs into (FS-0XMCP R18) carried round every side. All of it the
 * resident nature group's, baked and loaded everywhere: no stand-in, no tint (the hub is the warm
 * dusk the trees were baked for, and the in-town trees stand untinted).
 *
 * The trees stand in woods of one kind (pine, oak, the odd autumn oak); bushes and rocks are the
 * knee-high pieces, the only ones on the south and east setback (R13), and mixed through the woods
 * as their undergrowth. Grass tufts and pebbles lie in the ground.
 */
export const HUB_EDGE_KIT: EdgeKit = {
  pieces: [
    { sheet: "tree_pine", weight: 4, bands: ["thicket", "wild"], cluster: true },
    { sheet: "tree_oak", weight: 3, bands: ["thicket", "wild"], cluster: true },
    { sheet: "tree_oak_autumn", weight: 1, bands: ["thicket", "wild"], cluster: true },
    { sheet: "bush", weight: 2, bands: ["thicket", "wild"], low: true },
    { sheet: "rock", weight: 1, bands: ["thicket", "wild"], low: true },
  ],
  flats: [
    { flat: "decal", sheet: "decal_grass_tuft", weight: 3, bands: ["thicket", "wild"] },
    { flat: "decal", sheet: "decal_pebbles", weight: 1, bands: ["thicket", "wild"] },
  ],
};
