/**
 * A field's lore objects (FS-6J5F3 §A R5): per key, its look and its line, one pure table beside
 * `loreCopy.ts`, which routes the `lore_object` reply here. The server places an object by a key it
 * never shows (R1); what it looks like and what it says are the client's. A key the table lacks
 * draws as a plain headstone and reads "Weathered past reading.", so a press never seems broken.
 *
 * Each zone FS adds its entries as `Content: FS-6J5F3`, in the game's voice. The mirror test
 * (`fieldLore.test.ts`) holds this table to every key the server's layouts lay (§D R31).
 */

import { BARROW_HEX } from "@/utils/theme";
import type { LoreLine } from "./loreLine";

/** The seal piece kind a field's lore object rides `seal_pieces` as (R3), and its reply's reason (R4). */
export const LORE_OBJECT = "lore_object";

/**
 * A lore object's look (R5): an existing baked prop sheet, the animation of it to show (none: the
 * sheet's first), and an optional multiply tint, a canvas palette token's value (ADR-0117).
 */
export interface LoreLook {
  sheet: string;
  animation?: string;
  tint?: number;
}

/** One lore object: how it is drawn and what it says when read. */
export interface FieldLoreEntry {
  look: LoreLook;
  line: LoreLine;
}

/** A key the table does not know: a plain headstone that reads as weathered (R5). */
export const UNKNOWN_LORE: FieldLoreEntry = {
  look: { sheet: "headstone", animation: "weathered" },
  line: { text: "Weathered past reading.", tone: "lore" },
};

/**
 * The table, keyed by the server's key. The Meadows' five: FS-6J5F3 §E R34's mechanism, FS-X2F2H
 * R79's copy and tones (the coordinator's ruling); each stands in on an existing prop until its own
 * is baked (FS-X2F2H R87): the squat west stone on the cut block, the east stone on the headstone.
 * The Sands' ten: FS-RSRDG §H.1's copy and tones; the tombs': §H.2's. The Road's eleven: FS-W7RM2 §E R21's copy.
 * Castle Varnhold's twelve: FS-94CK3 §I R46's copy. The Greywold Barrens' nine: §I R46's copy too.
 * Ain Veshan's six: FS-R1SG7 §F R21's copy.
 */
export const FIELD_LORE: Readonly<Record<string, FieldLoreEntry>> = {
  meadows_toppled_shrine: {
    look: { sheet: "wayside_cross" },
    line: {
      text: "A harvest shrine, face down in the grass. No one has set it up again. No harvest has been worth it.",
      tone: "lore",
    },
  },
  meadows_shepherd_grave: {
    look: { sheet: "grave_mound" },
    line: {
      text: "A shepherd's grave, his crook laid over it. The only grave for miles that has stayed shut.",
      tone: "hope",
    },
  },
  meadows_boundary_stone_west: {
    look: { sheet: "stone_block" },
    line: {
      text: "A boundary stone. The farm's name is worn away. The line it marked has outlasted the farm.",
      tone: "lore",
    },
  },
  meadows_boundary_stone_north: {
    look: { sheet: "stone_cross" },
    line: {
      text: "Cut deep: THUS FAR AND NO FARTHER. Under it, scratched later: the tower could not read.",
      tone: "dread",
    },
  },
  meadows_boundary_stone_east: {
    look: { sheet: "headstone" },
    line: {
      text: "The last stone of the meadow. Past it the grass gives way to cart ruts, and the ruts go east.",
      tone: "lore",
    },
  },

  // The Ashmar Sands' ten (FS-RSRDG §H.1), each on its desert-kit prop (§E R32, I-RSRDG-12's bake): the
  // stele for the gate stele and the three tomb steles, the half-buried statue for both statues, the
  // obelisk, the bleached bones for both bone fields, and the well-stone at the oasis.
  sands_gate_stele: {
    look: { sheet: "desert_stele" },
    line: { text: "Ashmar. The sun was a god here once. It still behaves like one.", tone: "lore" },
  },
  sands_statue_north: {
    look: { sheet: "desert_statue" },
    line: {
      text: "A king's face, sand to the lip. He looks north, at something that never came back.",
      tone: "lore",
    },
  },
  sands_statue_east: {
    look: { sheet: "desert_statue" },
    line: { text: "Another king. Someone chiselled the eyes out before the sand could take them.", tone: "lore" },
  },
  sands_obelisk: {
    look: { sheet: "desert_obelisk" },
    line: {
      text: "Glyphs climb the stone and stop halfway, as if the carver was called away. Or taken.",
      tone: "lore",
    },
  },
  sands_bones_skin: {
    look: { sheet: "desert_bones" },
    line: { text: "A water skin, bone dry, still slung on a bone shoulder. He was a day from the oasis.", tone: "lore" },
  },
  sands_bones_caravan: {
    look: { sheet: "desert_bones" },
    line: {
      text: "A caravan's ribs, picked clean. The sand kept the cargo. The jackals kept the rest.",
      tone: "lore",
    },
  },
  sands_well_stone: {
    look: { sheet: "desert_well_stone" },
    line: { text: "The well-stone reads: drink, and leave the dead their dark.", tone: "lore" },
  },
  sands_stele_queen: {
    look: { sheet: "desert_stele" },
    line: { text: "Here sleeps the Queen who would not be seen. Look upon her and go blind.", tone: "dread" },
  },
  sands_stele_scribe: {
    look: { sheet: "desert_stele" },
    line: {
      text: "He wrote the names of the dead, and the dead obeyed. He wrote his own name last.",
      tone: "dread",
    },
  },
  sands_stele_nine: {
    look: { sheet: "desert_stele" },
    line: {
      text: "Nine kings, one tomb, one oath: none would rule alone in death. Not one of them kept it.",
      tone: "dread",
    },
  },
  // The Tomb of the Veiled Queen's two (FS-RSRDG §H.2), each on its tomb-kit piece (I-RSRDG-13's
  // bake): the glyph panel, the canopic jars.
  tomb_queen_mural: {
    look: { sheet: "tomb_glyph_panel" },
    line: { text: "A queen behind a veil, and bowing figures with their eyes put out.", tone: "lore" },
  },
  tomb_queen_jars: {
    look: { sheet: "tomb_canopic" },
    line: {
      text: "Four jars, four lids: jackal, hawk, man, serpent. One lid was lifted from the inside.",
      tone: "dread",
    },
  },
  // The Tomb of the Scribe-Priest's four (FS-RSRDG §H.2), two on each level, likewise on the tomb
  // kit: the glyph panels; the glyph panel too for the tablet and the open urn for the ink bowl, until
  // the kit bakes a tablet and a bowl of their own.
  tomb_scribe_tablet: {
    look: { sheet: "tomb_glyph_panel" },
    line: {
      text: "A list of names in a careful hand. The last few are fresh. You stop before you find yours.",
      tone: "dread",
    },
  },
  tomb_scribe_mural: {
    look: { sheet: "tomb_glyph_panel" },
    line: { text: "Rows of scribes, pens raised. Behind each one a mummy, waiting to be written awake.", tone: "lore" },
  },
  tomb_scribe_ink: {
    look: { sheet: "tomb_urn", animation: "open" },
    line: { text: "Ink, black as tar, dried in a bowl of gold. It smells of myrrh and old blood.", tone: "lore" },
  },
  tomb_scribe_warning: {
    look: { sheet: "tomb_glyph_panel" },
    line: { text: "He named the dead and they rose. Speak no name in this room.", tone: "dread" },
  },
  // The Tomb of the Nine Kings' four (FS-RSRDG §H.2), two on each level, likewise on the tomb kit:
  // the glyph panel, the sandstone rubble for the collapse; the glyph panel too for the thrones' relief
  // and the dais stele, until the kit bakes a relief and a stele of its own.
  tomb_nine_thrones: {
    look: { sheet: "tomb_glyph_panel" },
    line: { text: "Nine thrones in a row. Eight faces chiselled away. One left whole, and smiling.", tone: "lore" },
  },
  tomb_nine_collapse: {
    look: { sheet: "tomb_rubble" },
    line: {
      text: "The roof came down here on purpose, from the look of the props. Someone wanted this way shut.",
      tone: "lore",
    },
  },
  tomb_nine_oath: {
    look: { sheet: "tomb_glyph_panel" },
    line: {
      text: "Nine names under one oath. Eight are scratched through, the scratches fresh as yesterday.",
      tone: "lore",
    },
  },
  tomb_nine_dais: {
    look: { sheet: "tomb_glyph_panel" },
    line: { text: "First of the Nine. Last to die. He made sure of it.", tone: "dread" },
  },
  // The Fen's eleven, telling how the fen took Hollowmere (FS-T1V3G §D R32, R34): R32's draft lines,
  // its line break a new line. The drowned saint and the fallen bell are the Fen's own, on its `fen`
  // group (R25, I-T1V3G-5's bake); the rest stand in on a resident prop until theirs is built: the
  // ferry post on the fence post (R25: a fence post with an unlit lamp-post head), the tally board
  // on the fence post, the spades in the water on the fence post, the crowned stones on a cut block.
  fen_waymark: {
    look: { sheet: "signpost" },
    line: { text: "HOLLOWMERE, ONE MILE. PEAT AND RUSHES.\nThe mile is water now. The sign still points.", tone: "lore" },
  },
  fen_ferry_post: {
    look: { sheet: "fence_post" },
    line: { text: "A post, a rotted rope, a bell with no tongue.\nCut in the wood: CORRAN CARRIES. ASK, AND WAIT.", tone: "dread" },
  },
  fen_grave_cutter: {
    look: { sheet: "grave_mound" },
    line: { text: "Here lies Wat Turvey, peat-cutter.\nHe dug for the town's fires. The fen dug back.", tone: "lore" },
  },
  fen_grave_small: {
    look: { sheet: "grave_mound" },
    line: { text: "A small stone, no name on it,\nscrubbed clean by someone who still comes.", tone: "hope" },
  },
  fen_grave_empty: {
    look: { sheet: "grave_mound" },
    line: { text: "A grave dug and never filled. Scratched on the stone:\nFOR CORRAN, WHEN HE LANDS.", tone: "dread" },
  },
  fen_cutters_tally: {
    look: { sheet: "fence_post" },
    line: { text: "The cutters' tally. Forty turves, sixty, ninety.\nThe last day reads: STRUCK STONE. STRUCK A KING.", tone: "dread" },
  },
  fen_last_cut: {
    look: { sheet: "fence_post" },
    line: {
      text: "The last cut. The spades still stand in it,\nupright in black water, as if the men only stepped away.",
      tone: "lore",
    },
  },
  fen_kings_barrow: {
    look: { sheet: "stone_block" },
    line: {
      text: "Old stones under the peat, cut with crowns.\nWhatever was laid here was laid in its finery. It is not here now.",
      tone: "dread",
    },
  },
  fen_drowned_saint: {
    look: { sheet: "drowned_saint" },
    line: { text: "A wayside saint, sunk to her breast in the bog.\nPeat and bone heaped at her feet. Some of it fresh.", tone: "dread" },
  },
  fen_chapel_lectern: {
    look: { sheet: "lectern" },
    line: {
      text: "The book is swollen shut but for one page:\n'We rang until the water took the tower. Lord, we rang.'",
      tone: "lore",
    },
  },
  fen_chapel_bell: {
    look: { sheet: "fallen_bell" },
    line: { text: "The bell lies on its side in the reeds.\nOn still nights the fen rings it for them.", tone: "lore" },
  },
  // The Wayfarers' Road's eleven (FS-W7RM2 §E R21), all `lore`, each on its own `road` prop (I-W7RM2-7's
  // bake) but the signpost, the town's: the milestone worn or tallied, the standing stone frost-split
  // or sun-warm, the ruined bridge laid as the road ran over it, along x. R21's italics are the
  // markdown's; the line is set in italic whole.
  road_crossroads_sign: {
    look: { sheet: "signpost" },
    line: {
      text: "Three arms. North, cold. South, sand. West, home. A fourth arm was snapped off long ago, and no one remembers where it pointed.",
      tone: "lore",
    },
  },
  road_milestone_worn: {
    look: { sheet: "milestone", animation: "worn" },
    line: { text: "A milestone. The miles are worn away. Only the word Spire is still sharp.", tone: "lore" },
  },
  road_milestone_tally: {
    look: { sheet: "milestone", animation: "tally" },
    line: { text: "Moss to the shoulder. Someone cut a tally of days beneath the miles. Then stopped.", tone: "lore" },
  },
  road_wagon: {
    look: { sheet: "wagon_broken" },
    line: { text: "A wagon on a broken wheel, its load long gone. The harness was cut, not unbuckled.", tone: "lore" },
  },
  road_burned_caravan: {
    look: { sheet: "wagons_burned" },
    line: { text: "Three wagons burned to the axles. Whoever drove them was not given time to run.", tone: "lore" },
  },
  road_bridge: {
    look: { sheet: "bridge_ruined", animation: "x" },
    line: { text: "The old bridge. Its middle fell the year the caravans stopped. No one came to mend it.", tone: "lore" },
  },
  road_shrine: {
    look: { sheet: "wayside_shrine" },
    line: { text: "A wayside shrine. A dozen candle stubs. Each one someone who meant to come back.", tone: "lore" },
  },
  road_notice: {
    look: { sheet: "notice_post" },
    line: {
      text: "A notice, rain-blurred: a bounty on bandit heads. The sum is struck out. Beneath, in another hand: come and collect.",
      tone: "lore",
    },
  },
  road_cairn: {
    look: { sheet: "cairn" },
    line: { text: "A traveller's cairn, a pair of boots set on top. Good boots. No one has taken them.", tone: "lore" },
  },
  road_stone_north: {
    look: { sheet: "standing_stone", animation: "frost" },
    line: { text: "Frost has split this stone clean through. North of it the grass goes grey.", tone: "lore" },
  },
  road_stone_south: {
    look: { sheet: "standing_stone", animation: "sun" },
    line: {
      text: "The stone is warm under your hand, though the sun is low. South of it the grass thins to sand.",
      tone: "lore",
    },
  },
  // The Greywold Barrens' nine (FS-94CK3 §I R46), `lore` but the wildflowers, the zone's one hopeful
  // line (§C R17), each on its baked `barrens_kit` prop (§J R52) but the milestone, the Road's, reused,
  // the tallied face: its words still read. The watchtower, the toppled king and the helm cairn stand at
  // the foot of a keep-out the Barrens' look already dresses as that very prop (`fieldLook.ts`), so each
  // draws a low piece at its foot, the tower's fallen stones, the broken plinth, the dead under the
  // helms, rather than a second tower, statue or cairn beside the first.
  barrens_milestone: {
    look: { sheet: "milestone", animation: "tally" },
    line: { text: "VARNHOLD, FOUR LEAGUES. Scratched under it, later: turn back.", tone: "lore" },
  },
  barrens_oath_stone: {
    look: { sheet: "oath_stone" },
    line: { text: "THE OATH HOLDS. Cut deep, and cut again by other hands, deeper.", tone: "lore" },
  },
  barrens_toppled_king: {
    look: { sheet: "rubble" },
    line: { text: "A king in stone, face down in the ash. The plinth names him Aldric the Unbending. He bent.", tone: "lore" },
  },
  barrens_helm_cairn: {
    look: { sheet: "bone_pile" },
    line: { text: "A cairn of helms, a hundred at least. Every one of them faces the castle.", tone: "lore" },
  },
  barrens_banner: {
    look: { sheet: "banner_pole" },
    line: { text: "The tower of Varnhold, white on red. The red has gone the colour of old blood.", tone: "lore" },
  },
  barrens_watchtower: {
    look: { sheet: "rubble" },
    line: { text: "The beacon is laid, the oil gone hard. No one lit it. No one was left to see it lit.", tone: "lore" },
  },
  barrens_letter: {
    look: { sheet: "bones_letter" },
    line: {
      text: "A letter, never sent: 'The lord has shut the gate. He says the oath holds us. Tell mother I tried.'",
      tone: "lore",
    },
  },
  barrens_chapel_bell: {
    look: { sheet: "chapel_bell_fallen" },
    line: {
      text: "The chapel bell lies cracked in the nettles. It rang for the oath, they say, and has not rung since.",
      tone: "lore",
    },
  },
  barrens_wildflowers: {
    look: { sheet: "wildflowers" },
    line: { text: "Grass, and a few pale flowers, pushing up through the ash. Something here still means to live.", tone: "hope" },
  },
  // Castle Varnhold's twelve, three a floor (FS-94CK3 §I R46), all `lore` (R46 names no tone), each on
  // its own baked `castle` dressing sheet (§J R55): the feast on the long table, the altar along y as
  // the chapel's east wall stands it, the portrait's cut frame and the bare rack, the wall pieces on
  // the north wall (`s`) or the west (`e`) as their cell puts them.
  varnhold_high_table: {
    look: { sheet: "castle_long_table", animation: "x" },
    line: {
      text: "The feast was laid for oath-day. The bread is stone, the wine is dust, and every place is still set.",
      tone: "lore",
    },
  },
  varnhold_altar: {
    look: { sheet: "castle_altar", animation: "y" },
    line: {
      text: "Here they swore to hold Varnhold until their lord released them. He never did. They are holding it still.",
      tone: "lore",
    },
  },
  varnhold_muster_roll: {
    look: { sheet: "castle_lectern" },
    line: { text: "A muster roll. Every name has a mark beside it. The last column reads: still at post.", tone: "lore" },
  },
  varnhold_chronicle: {
    look: { sheet: "castle_lectern" },
    line: { text: "The chronicle breaks off mid-line: 'The grey came down out of the north, and the lord bade us'", tone: "lore" },
  },
  varnhold_portraits: {
    look: { sheet: "castle_portrait", animation: "s_cut" },
    line: { text: "Lord after lord, each sterner than the last. The final frame is empty, the canvas cut out.", tone: "lore" },
  },
  varnhold_bare_racks: {
    look: { sheet: "castle_weapon_rack", animation: "x_bare" },
    line: { text: "Every rack is bare but one. They took their swords, and kept their oath.", tone: "lore" },
  },
  varnhold_cradle: {
    look: { sheet: "castle_cradle" },
    line: { text: "A cradle, rocking. There is no draught.", tone: "lore" },
  },
  varnhold_letters: {
    look: { sheet: "castle_bed" },
    line: { text: "The lady's bed is made. Her letters lie on it, all to Corvane, all unopened.", tone: "lore" },
  },
  varnhold_war_map: {
    look: { sheet: "castle_map_table" },
    line: {
      text: "A map of the kingdom, pinned with flags. The flags were moved toward the castle, one by one, until none were left outside.",
      tone: "lore",
    },
  },
  varnhold_plaque: {
    look: { sheet: "castle_wall_plaque", animation: "s" },
    line: { text: "SIR CORVANE, OATHBOUND, KEEPER OF VARNHOLD. Beneath, in another hand: HE KEEPS IT STILL.", tone: "lore" },
  },
  varnhold_window: {
    look: { sheet: "castle_window", animation: "e" },
    line: { text: "From up here you can see the whole kingdom. There is nothing in it.", tone: "lore" },
  },
  varnhold_oath_book: {
    look: { sheet: "castle_lectern" },
    line: {
      text: "The oath, in a fair hand: '...until I release you.' The next page is blank, and torn, as if someone tried to write and could not.",
      tone: "lore",
    },
  },
  // Ain Veshan's six (FS-R1SG7 §F R21), all `lore`, each a small marker before its keep-out's prop, never a
  // second copy of it: the well-stone at the fountain's rim and, tinted dark, at the dry shaft; the stele
  // before Veshani's shrine; the lectern and the crate inside Old Yessa's and Master Ferrand's huts; the
  // barrel, the seed bin, by the dovecote. The inscription's words are set in single quotes, as the house
  // sets written words (`fen_chapel_lectern`, `barrens_letter`): the whole line is already italic.
  veshan_fountain_inscription: {
    look: { sheet: "desert_well_stone" },
    line: {
      text: "Words cut in the basin's rim, worn soft by hands: 'She asks only to be loved.' The stone is cool, though the sun has been on it all day.",
      tone: "lore",
    },
  },
  veshan_shrine: {
    look: { sheet: "desert_stele" },
    line: {
      text: "Veshani's shrine. Fresh petals in her bowl, from a flower you have never seen growing. No one has ever lifted her veil.",
      tone: "lore",
    },
  },
  veshan_dry_shaft: {
    look: { sheet: "desert_well_stone", tint: BARROW_HEX.slateLight },
    line: {
      text: "A shaft dug a stride from the spring. The tally on its stone says forty feet. At the bottom, dry sand.",
      tone: "lore",
    },
  },
  veshan_births_ledger: {
    look: { sheet: "lectern" },
    line: {
      text: "The town's ledger of births, in many hands. Page on page of names. There is no column for those who left.",
      tone: "lore",
    },
  },
  veshan_chart: {
    look: { sheet: "crate" },
    line: {
      text: "A map-maker's chart of the Sands, every dune and tomb in a careful hand. Where this town stands, he has drawn nothing. Three times.",
      tone: "lore",
    },
  },
  veshan_dovecote: {
    look: { sheet: "barrel" },
    line: {
      text: "A dovecote, swept and whitewashed, a bin of seed full beside it. No feather on the floor. No mark of a nest.",
      tone: "lore",
    },
  },
};

/** A key's look and line; a key the table lacks (or none) is {@link UNKNOWN_LORE}. */
export function fieldLoreOf(key: string | undefined): FieldLoreEntry {
  return key !== undefined && Object.hasOwn(FIELD_LORE, key) ? FIELD_LORE[key] : UNKNOWN_LORE;
}
