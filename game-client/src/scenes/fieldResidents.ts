/**
 * What the fields' residents say and which way they face (FS-6J5F3 §B R14, R17): one entry per field
 * resident, keyed by the exact name the server gives them (a field layout's `Residents`), as the town
 * folk's are (`townLines.ts`): an optional role under the name, one to six passages told the Elder's
 * way (`telling.ts`), the way they stand facing while nobody talks to them, and, for a shade, how
 * opaque they are drawn (FS-94CK3 §I R48; unset, as baked). This is the one place
 * their words live; each zone FS adds its resident's entry here (`Content: FS-6J5F3`).
 *
 * Pure: no Phaser, no state.
 */

import type { Facing8 } from "@/render/iso";
import type { TownLines } from "./townLines";

/** A field resident's entry: their telling and the way they face. */
export interface FieldResidentLines extends TownLines {
  /** The way they stand facing while nobody talks to them; none, the default facing. */
  facing?: Facing8;
  /** How opaque the figure is drawn, 0 to 1; none, as baked. Only a shade sets it (FS-94CK3 §I R48). */
  alpha?: number;
}

export const FIELD_RESIDENTS: Readonly<Record<string, FieldResidentLines>> = {
  // the Meadows' hermit at his hut's middle, facing its south door (FS-6J5F3 §E R33); his passages
  // the Meadows' own (FS-X2F2H § Change: A sprawling Meadows, R82, W9)
  "Old Mosswick": {
    role: "Hermit of the Meadows",
    facing: "s",
    passages: [
      "You've the town on your boots. Sit if you like.\nI've the one stool, and I'm on it.",
      "I came out here before the tower. The boars were here first.\nWe've an understanding. I don't eat them, they don't eat me.",
      "Wolves came down out of the north this year. They never used to.\nSomething up there is pushing them south.",
      "East is the old road. Carts used to come with salt and news.\nNow it's only the ones who don't know better. Like you.",
      "That shepherd under the crook on the hill, I buried him.\nHe stays put. Ask me why and I'll tell you I don't know.",
    ],
  },
  // the Sands' lantern-bearer on the oasis' south bank, facing away from the pool (FS-RSRDG §G R45);
  // her passages the Sands' own (§H.3)
  Ishra: {
    role: "The lantern-bearer",
    facing: "s",
    passages: [
      "Sit, if you like. The shade is free. The water costs you a story.",
      "I keep the lamp lit so the dead know where the living are. They have long memories and short tempers.",
      "Three tombs. The Queen's lies west and shallow. The Scribe's lies east and goes down. The Nine lie south, deepest of all.",
      "The sarcophagi are not empty. They are patient. Walk soft past the closed ones.",
      "The kings call their dead when they bleed. Kill the king quick, or kill the court first.",
      "North is the Road and the cold country. South is only sand, and sand forgets everything.",
    ],
  },
  // the Fen's bog-witch, Hollowmere's midwife, by her hut's hearth, facing its east door (FS-T1V3G
  // §D R33); her figure the default villager until her own sheet is baked
  "Mother Silt": {
    role: "Bog-witch of the Fen",
    facing: "e",
    passages: [
      "Mind the planks, love. The water keeps\nwhat it takes, and it takes the careless first.",
      "I birthed half of Hollowmere. I count them now,\nas they come up the walks at night. None missing yet.",
      "They cut too deep. The peat was holding\nsomething down, and the peat let go.",
      "The pale ones were my neighbours. They mean you no harm.\nThey mean nothing, any more. Strike quick.",
      "The big ones in the mud are the old kings from the cut.\nThey wore crowns once. Now they wear the fen.",
      "Corran still poles the black water, they say.\nIf he hails you, don't answer. He takes no fares back.",
    ],
  },
  // the Road's road-worn pilgrim at the waystation shrine by the main fork, facing it and the road
  // north-east of him (FS-W7RM2 §E R22); his figure his own pilgrim sheet (`hubFolk.ts`)
  "Brother Wend": {
    role: "Pilgrim of the Wayside",
    facing: "ne",
    passages: [
      "Sit, if you like. The shrine asks nothing of you. That is why I keep it.",
      "I walked to the Spire once. Stood at its door three days. It never opened for me. They tell me that was a mercy.",
      "North, the road goes grey. There was a king up there. Now there is a castle, and something in it still keeping his oath.",
      "South is sand, and tombs older than the Spire. The dead in them sleep light. Walk softly, or not at all.",
      "The bandits? Caravan guards, most of them, once. Then the caravans stopped coming. A sword wants feeding.",
      "Keep to the road. It was laid by people who meant to arrive.",
    ],
  },
  // the Greywold Barrens' Gatewarden's shade, west of the castle-door path, facing it (FS-94CK3 §I R47); his
  // passages tell by clues and never say his lord is dead (FS-94CK3 § Change: Owner review 2026-12-06, OR12);
  // his own ghost-pale sheet (`hubFolk.ts`), drawn at about 70% alpha (§I R48)
  Gatewarden: {
    role: "Shade of the gate",
    facing: "e",
    alpha: 0.7,
    passages: [
      "Halt. Name your... ah. Living. I forget there are still such things.\nForgive me. It has been quiet at the gate. Quiet a long while.",
      "Lord Corvane is up in the keep. He took me in off the road, a boy.\nI owe him everything. A good lord, the best of them. I owe him everything.",
      "No word has come down from the keep. Not today. Not for some days.\nHe is busy. A lord is always busy. He will send for me.",
      "The banners have gone pale. Varnhold has seen its best days, I think.\nWe keep the watch because we always kept the watch.",
      "He was ever proud, my lord. He will not see the house has grown old.\nIf someone bested him and sat him down, it might be a mercy. Good for him.",
      "Go up, if you mean to. Tell him the gate is kept. He likes to hear it.\nTell him his gatewarden sent you. He will know me. The gate is kept.",
    ],
  },
};

/** What a resident with no entry says: one passage, and *Farewell* (R17). */
export const SILENT_RESIDENT: TownLines = { passages: ["They nod, and say nothing."] };

/** The way a resident faces with no facing of their own: toward the viewer, as the town's folk start. */
export const DEFAULT_RESIDENT_FACING: Facing8 = "se";

/** A field resident's telling, facing and alpha (none, as baked), by the exact name the server gives them. */
export function fieldResident(name: string): { lines: TownLines; facing: Facing8; alpha?: number } {
  const entry = Object.hasOwn(FIELD_RESIDENTS, name) ? FIELD_RESIDENTS[name] : undefined;
  return {
    lines: entry ?? SILENT_RESIDENT,
    facing: entry?.facing ?? DEFAULT_RESIDENT_FACING,
    alpha: entry?.alpha,
  };
}
