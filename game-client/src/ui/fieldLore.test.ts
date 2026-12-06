import { describe, expect, it } from "vitest";
import { FIELD_LORE, UNKNOWN_LORE, fieldLoreOf } from "./fieldLore";

// FS-6J5F3 §A R5, §D R31: a field's lore objects, their looks and lines, keyed by the server's key.

/** The Ashmar Sands' ten keys (FS-RSRDG §H.1), as `ashmar_sands_map.go` lays them. */
const SANDS_LORE_KEYS = [
  "sands_gate_stele",
  "sands_statue_north",
  "sands_statue_east",
  "sands_obelisk",
  "sands_bones_skin",
  "sands_bones_caravan",
  "sands_well_stone",
  "sands_stele_queen",
  "sands_stele_scribe",
  "sands_stele_nine",
];

/** The Wayfarers' Road's eleven keys (FS-W7RM2 §E R21), as `wayfarers_road_map.go` lays them. */
const ROAD_LORE_KEYS = [
  "road_crossroads_sign",
  "road_milestone_worn",
  "road_milestone_tally",
  "road_wagon",
  "road_burned_caravan",
  "road_bridge",
  "road_shrine",
  "road_notice",
  "road_cairn",
  "road_stone_north",
  "road_stone_south",
];
/** The Greywold Barrens' nine keys (FS-94CK3 §I R46), as `barrens_map.go` lays them. */
const BARRENS_LORE_KEYS = [
  "barrens_milestone",
  "barrens_oath_stone",
  "barrens_toppled_king",
  "barrens_helm_cairn",
  "barrens_banner",
  "barrens_watchtower",
  "barrens_letter",
  "barrens_chapel_bell",
  "barrens_wildflowers",
];
/** Castle Varnhold's twelve keys (FS-94CK3 §I R46), as `varnhold_floors.go` lays them, three a floor. */
const VARNHOLD_LORE_KEYS = [
  "varnhold_high_table",
  "varnhold_altar",
  "varnhold_muster_roll",
  "varnhold_chronicle",
  "varnhold_portraits",
  "varnhold_bare_racks",
  "varnhold_cradle",
  "varnhold_letters",
  "varnhold_war_map",
  "varnhold_plaque",
  "varnhold_window",
  "varnhold_oath_book",
];
/**
 * The tombs' keys (FS-RSRDG §H.2), as `tombs_map.go` lays them: the Veiled Queen's two, the Scribe-Priest's
 * four, the Nine Kings' four.
 */
const TOMB_LORE_KEYS = [
  "tomb_queen_mural",
  "tomb_queen_jars",
  "tomb_scribe_tablet",
  "tomb_scribe_mural",
  "tomb_scribe_ink",
  "tomb_scribe_warning",
  "tomb_nine_thrones",
  "tomb_nine_collapse",
  "tomb_nine_oath",
  "tomb_nine_dais",
];

/**
 * Every key the server's field layouts lay, mirrored by hand (R31): a key added to a layout and not
 * here fails this test, as the town's mirror does. game-service `meadows_map.go` `meadowsLoreObjects`,
 * `ashmar_sands_map.go` `ashmarSandsStamps` (FS-RSRDG §H.1),
 * `fen_map.go` `fenLoreObjects`, `wayfarers_road_map.go` `wayfarersRoadLoreObjects` (FS-W7RM2 §E R21),
 * `tombs_map.go` `tombVeiledQueenStamps`, `tombScribePriest1Stamps`, `tombScribePriest2Stamps`,
 * `tombNineKings1Stamps`, `tombNineKings2Stamps` (FS-RSRDG §H.2),
 * `varnhold_floors.go` the floor plans' cells, `barrens_map.go` `barrensLoreSites` (FS-94CK3 §I R46).
 */
const SERVER_LORE_KEYS = [
  "meadows_toppled_shrine",
  "meadows_shepherd_grave",
  "meadows_boundary_stone_west",
  "meadows_boundary_stone_north",
  "meadows_boundary_stone_east",
  ...SANDS_LORE_KEYS,
  "fen_waymark",
  "fen_ferry_post",
  "fen_grave_cutter",
  "fen_grave_small",
  "fen_grave_empty",
  "fen_cutters_tally",
  "fen_last_cut",
  "fen_kings_barrow",
  "fen_drowned_saint",
  "fen_chapel_lectern",
  "fen_chapel_bell",
  ...ROAD_LORE_KEYS,
  ...TOMB_LORE_KEYS,
  ...VARNHOLD_LORE_KEYS,
  ...BARRENS_LORE_KEYS,
];

describe("fieldLoreOf (FS-6J5F3 R5)", () => {
  it("should hold a look and a line for every key the server's layouts lay (R31)", () => {
    for (const key of SERVER_LORE_KEYS) {
      expect(Object.hasOwn(FIELD_LORE, key), key).toBe(true);
      expect(fieldLoreOf(key).line.text, key).not.toBe(UNKNOWN_LORE.line.text);
    }
  });

  it("should say the Meadows' lines in their tones (FS-X2F2H R79)", () => {
    expect(fieldLoreOf("meadows_shepherd_grave").line).toEqual({
      text: "A shepherd's grave, his crook laid over it. The only grave for miles that has stayed shut.",
      tone: "hope",
    });
    expect(fieldLoreOf("meadows_boundary_stone_west").line).toEqual({
      text: "A boundary stone. The farm's name is worn away. The line it marked has outlasted the farm.",
      tone: "lore",
    });
    expect(fieldLoreOf("meadows_boundary_stone_east").line).toEqual({
      text: "The last stone of the meadow. Past it the grass gives way to cart ruts, and the ruts go east.",
      tone: "lore",
    });
    expect(fieldLoreOf("meadows_boundary_stone_north").line.tone).toBe("dread");
    expect(fieldLoreOf("meadows_toppled_shrine").line.tone).toBe("lore");
  });

  // FS-RSRDG §H.1, §E R32: lore by default, the three tomb steles dread; each on its desert-kit prop
  it("should say the Ashmar Sands' lines in their tones, each on its desert-kit prop (FS-RSRDG §H.1)", () => {
    expect(fieldLoreOf("sands_gate_stele").line).toEqual({
      text: "Ashmar. The sun was a god here once. It still behaves like one.",
      tone: "lore",
    });
    expect(fieldLoreOf("sands_stele_nine").line).toEqual({
      text: "Nine kings, one tomb, one oath: none would rule alone in death. Not one of them kept it.",
      tone: "dread",
    });
    const tones = Object.fromEntries(SANDS_LORE_KEYS.map((key) => [key, fieldLoreOf(key).line.tone]));
    expect(Object.entries(tones).filter(([, tone]) => tone === "dread").map(([key]) => key)).toEqual([
      "sands_stele_queen",
      "sands_stele_scribe",
      "sands_stele_nine",
    ]);
    const sheets = Object.fromEntries(SANDS_LORE_KEYS.map((key) => [key, fieldLoreOf(key).look.sheet]));
    expect(sheets).toEqual({
      sands_gate_stele: "desert_stele",
      sands_statue_north: "desert_statue",
      sands_statue_east: "desert_statue",
      sands_obelisk: "desert_obelisk",
      sands_bones_skin: "desert_bones",
      sands_bones_caravan: "desert_bones",
      sands_well_stone: "desert_well_stone",
      sands_stele_queen: "desert_stele",
      sands_stele_scribe: "desert_stele",
      sands_stele_nine: "desert_stele",
    });
  });

  // FS-RSRDG §H.2: the jars dread, the mural lore; each on its tomb-kit prop (I-RSRDG-10)
  it("should say the Veiled Queen's two lines in their tones, each on its tomb-kit prop (FS-RSRDG §H.2)", () => {
    expect(fieldLoreOf("tomb_queen_mural")).toEqual({
      look: { sheet: "tomb_glyph_panel" },
      line: { text: "A queen behind a veil, and bowing figures with their eyes put out.", tone: "lore" },
    });
    expect(fieldLoreOf("tomb_queen_jars")).toEqual({
      look: { sheet: "tomb_canopic" },
      line: {
        text: "Four jars, four lids: jackal, hawk, man, serpent. One lid was lifted from the inside.",
        tone: "dread",
      },
    });
  });

  // FS-RSRDG §H.2: the tablet and the warning dread, the mural and the ink lore
  it("should say the Scribe-Priest's four lines in their tones (FS-RSRDG §H.2)", () => {
    expect(fieldLoreOf("tomb_scribe_tablet").line).toEqual({
      text: "A list of names in a careful hand. The last few are fresh. You stop before you find yours.",
      tone: "dread",
    });
    expect(fieldLoreOf("tomb_scribe_mural").line).toEqual({
      text: "Rows of scribes, pens raised. Behind each one a mummy, waiting to be written awake.",
      tone: "lore",
    });
    expect(fieldLoreOf("tomb_scribe_ink").line).toEqual({
      text: "Ink, black as tar, dried in a bowl of gold. It smells of myrrh and old blood.",
      tone: "lore",
    });
    expect(fieldLoreOf("tomb_scribe_warning").line).toEqual({
      text: "He named the dead and they rose. Speak no name in this room.",
      tone: "dread",
    });
  });

  // FS-RSRDG §H.2: the dais dread, the rest lore
  it("should say the Nine Kings' four lines in their tones (FS-RSRDG §H.2)", () => {
    expect(fieldLoreOf("tomb_nine_thrones").line).toEqual({
      text: "Nine thrones in a row. Eight faces chiselled away. One left whole, and smiling.",
      tone: "lore",
    });
    expect(fieldLoreOf("tomb_nine_collapse").line).toEqual({
      text: "The roof came down here on purpose, from the look of the props. Someone wanted this way shut.",
      tone: "lore",
    });
    expect(fieldLoreOf("tomb_nine_oath").line).toEqual({
      text: "Nine names under one oath. Eight are scratched through, the scratches fresh as yesterday.",
      tone: "lore",
    });
    expect(fieldLoreOf("tomb_nine_dais").line).toEqual({
      text: "First of the Nine. Last to die. He made sure of it.",
      tone: "dread",
    });
  });

  it("should say the Fen's lines, two lines each, as R32 drafts them (FS-T1V3G §D R32)", () => {
    expect(fieldLoreOf("fen_waymark").line.text).toBe("HOLLOWMERE, ONE MILE. PEAT AND RUSHES.\nThe mile is water now. The sign still points.");
    expect(fieldLoreOf("fen_chapel_lectern").line.text).toBe(
      "The book is swollen shut but for one page:\n'We rang until the water took the tower. Lord, we rang.'",
    );
    for (const key of SERVER_LORE_KEYS.filter((k) => k.startsWith("fen_"))) {
      expect(fieldLoreOf(key).line.text.split("\n"), key).toHaveLength(2);
    }
  });

  // R25: the drowned saint and the fallen bell on the `fen` group's own sheets; the rest on interim props
  it("should draw the Fen's lore objects from its own baked saint and bell, the rest on interim props (FS-T1V3G §D R25)", () => {
    const keys = SERVER_LORE_KEYS.filter((k) => k.startsWith("fen_"));
    expect(Object.fromEntries(keys.map((key) => [key, fieldLoreOf(key).look.sheet]))).toEqual({
      fen_waymark: "signpost",
      fen_ferry_post: "fence_post",
      fen_grave_cutter: "grave_mound",
      fen_grave_small: "grave_mound",
      fen_grave_empty: "grave_mound",
      fen_cutters_tally: "fence_post",
      fen_last_cut: "fence_post",
      fen_kings_barrow: "stone_block",
      fen_drowned_saint: "drowned_saint",
      fen_chapel_lectern: "lectern",
      fen_chapel_bell: "fallen_bell",
    });
  });

  // FS-W7RM2 §E R21: the table's lines word for word (its markdown italics dropped: the line is italic
  // whole), all `lore`, each on its `road` prop but the town's signpost
  it("should say the Road's eleven lines in R21's words, each on its prop (FS-W7RM2 §E R21)", () => {
    const entries = Object.fromEntries(ROAD_LORE_KEYS.map((key) => [key, fieldLoreOf(key)]));
    expect(Object.fromEntries(Object.entries(entries).map(([key, entry]) => [key, entry.line.text]))).toEqual({
      road_crossroads_sign:
        "Three arms. North, cold. South, sand. West, home. A fourth arm was snapped off long ago, and no one remembers where it pointed.",
      road_milestone_worn: "A milestone. The miles are worn away. Only the word Spire is still sharp.",
      road_milestone_tally: "Moss to the shoulder. Someone cut a tally of days beneath the miles. Then stopped.",
      road_wagon: "A wagon on a broken wheel, its load long gone. The harness was cut, not unbuckled.",
      road_burned_caravan: "Three wagons burned to the axles. Whoever drove them was not given time to run.",
      road_bridge: "The old bridge. Its middle fell the year the caravans stopped. No one came to mend it.",
      road_shrine: "A wayside shrine. A dozen candle stubs. Each one someone who meant to come back.",
      road_notice:
        "A notice, rain-blurred: a bounty on bandit heads. The sum is struck out. Beneath, in another hand: come and collect.",
      road_cairn: "A traveller's cairn, a pair of boots set on top. Good boots. No one has taken them.",
      road_stone_north: "Frost has split this stone clean through. North of it the grass goes grey.",
      road_stone_south: "The stone is warm under your hand, though the sun is low. South of it the grass thins to sand.",
    });
    for (const [key, entry] of Object.entries(entries)) expect(entry.line.tone, key).toBe("lore");
    expect(Object.fromEntries(Object.entries(entries).map(([key, entry]) => [key, entry.look]))).toEqual({
      road_crossroads_sign: { sheet: "signpost" },
      road_milestone_worn: { sheet: "milestone", animation: "worn" },
      road_milestone_tally: { sheet: "milestone", animation: "tally" },
      road_wagon: { sheet: "wagon_broken" },
      road_burned_caravan: { sheet: "wagons_burned" },
      road_bridge: { sheet: "bridge_ruined", animation: "x" },
      road_shrine: { sheet: "wayside_shrine" },
      road_notice: { sheet: "notice_post" },
      road_cairn: { sheet: "cairn" },
      road_stone_north: { sheet: "standing_stone", animation: "frost" },
      road_stone_south: { sheet: "standing_stone", animation: "sun" },
    });
  });

  // FS-94CK3 §I R46: the castle floors' twelve lines word for word, all `lore` (the FS names no tone),
  // each on its baked `castle` dressing sheet (§J R55), wall pieces on the wall their cell puts them on
  it("should say Castle Varnhold's twelve lines in R46's words, each on its castle prop (FS-94CK3 §I R46)", () => {
    const entries = Object.fromEntries(VARNHOLD_LORE_KEYS.map((key) => [key, fieldLoreOf(key)]));
    expect(Object.fromEntries(Object.entries(entries).map(([key, entry]) => [key, entry.line.text]))).toEqual({
      varnhold_high_table: "The feast was laid for oath-day. The bread is stone, the wine is dust, and every place is still set.",
      varnhold_altar:
        "Here they swore to hold Varnhold until their lord released them. He never did. They are holding it still.",
      varnhold_muster_roll: "A muster roll. Every name has a mark beside it. The last column reads: still at post.",
      varnhold_chronicle: "The chronicle breaks off mid-line: 'The grey came down out of the north, and the lord bade us'",
      varnhold_portraits: "Lord after lord, each sterner than the last. The final frame is empty, the canvas cut out.",
      varnhold_bare_racks: "Every rack is bare but one. They took their swords, and kept their oath.",
      varnhold_cradle: "A cradle, rocking. There is no draught.",
      varnhold_letters: "The lady's bed is made. Her letters lie on it, all to Corvane, all unopened.",
      varnhold_war_map:
        "A map of the kingdom, pinned with flags. The flags were moved toward the castle, one by one, until none were left outside.",
      varnhold_plaque: "SIR CORVANE, OATHBOUND, KEEPER OF VARNHOLD. Beneath, in another hand: HE KEEPS IT STILL.",
      varnhold_window: "From up here you can see the whole kingdom. There is nothing in it.",
      varnhold_oath_book:
        "The oath, in a fair hand: '...until I release you.' The next page is blank, and torn, as if someone tried to write and could not.",
    });
    for (const [key, entry] of Object.entries(entries)) expect(entry.line.tone, key).toBe("lore");
    expect(Object.fromEntries(Object.entries(entries).map(([key, entry]) => [key, entry.look]))).toEqual({
      varnhold_high_table: { sheet: "castle_long_table", animation: "x" },
      varnhold_altar: { sheet: "castle_altar", animation: "y" },
      varnhold_muster_roll: { sheet: "castle_lectern" },
      varnhold_chronicle: { sheet: "castle_lectern" },
      varnhold_portraits: { sheet: "castle_portrait", animation: "s_cut" },
      varnhold_bare_racks: { sheet: "castle_weapon_rack", animation: "x_bare" },
      varnhold_cradle: { sheet: "castle_cradle" },
      varnhold_letters: { sheet: "castle_bed" },
      varnhold_war_map: { sheet: "castle_map_table" },
      varnhold_plaque: { sheet: "castle_wall_plaque", animation: "s" },
      varnhold_window: { sheet: "castle_window", animation: "e" },
      varnhold_oath_book: { sheet: "castle_lectern" },
    });
  });

  // FS-94CK3 §I R46: the Barrens' nine lines word for word, `lore` but the wildflowers, the zone's one
  // hopeful line (§C R17); each on its baked `barrens_kit` prop (§J R52), the milestone the Road's, reused.
  // The watchtower, the toppled king and the helm cairn stand at the foot of a keep-out the Barrens'
  // look already dresses as that prop, so each draws a low piece there rather than a second copy.
  it("should say the Barrens' nine lines in R46's words, each on its prop (FS-94CK3 §I R46)", () => {
    const entries = Object.fromEntries(BARRENS_LORE_KEYS.map((key) => [key, fieldLoreOf(key)]));
    expect(Object.fromEntries(Object.entries(entries).map(([key, entry]) => [key, entry.line.text]))).toEqual({
      barrens_milestone: "VARNHOLD, FOUR LEAGUES. Scratched under it, later: turn back.",
      barrens_oath_stone: "THE OATH HOLDS. Cut deep, and cut again by other hands, deeper.",
      barrens_toppled_king: "A king in stone, face down in the ash. The plinth names him Aldric the Unbending. He bent.",
      barrens_helm_cairn: "A cairn of helms, a hundred at least. Every one of them faces the castle.",
      barrens_banner: "The tower of Varnhold, white on red. The red has gone the colour of old blood.",
      barrens_watchtower: "The beacon is laid, the oil gone hard. No one lit it. No one was left to see it lit.",
      barrens_letter: "A letter, never sent: 'The lord has shut the gate. He says the oath holds us. Tell mother I tried.'",
      barrens_chapel_bell: "The chapel bell lies cracked in the nettles. It rang for the oath, they say, and has not rung since.",
      barrens_wildflowers: "Grass, and a few pale flowers, pushing up through the ash. Something here still means to live.",
    });
    expect(Object.fromEntries(Object.entries(entries).map(([key, entry]) => [key, entry.line.tone]))).toEqual({
      ...Object.fromEntries(BARRENS_LORE_KEYS.map((key) => [key, "lore"])),
      barrens_wildflowers: "hope",
    });
    expect(Object.fromEntries(Object.entries(entries).map(([key, entry]) => [key, entry.look]))).toEqual({
      barrens_milestone: { sheet: "milestone", animation: "tally" },
      barrens_oath_stone: { sheet: "oath_stone" },
      barrens_toppled_king: { sheet: "rubble" },
      barrens_helm_cairn: { sheet: "bone_pile" },
      barrens_banner: { sheet: "banner_pole" },
      barrens_watchtower: { sheet: "rubble" },
      barrens_letter: { sheet: "bones_letter" },
      barrens_chapel_bell: { sheet: "chapel_bell_fallen" },
      barrens_wildflowers: { sheet: "wildflowers" },
    });
  });

  it("should draw a key it does not know as a plain headstone that reads weathered (R5)", () => {
    for (const key of ["some_new_key", "", undefined, "toString"]) {
      expect(fieldLoreOf(key)).toBe(UNKNOWN_LORE);
    }
    expect(UNKNOWN_LORE.look.sheet).toBe("headstone");
    expect(UNKNOWN_LORE.line).toEqual({ text: "Weathered past reading.", tone: "lore" });
  });
});

// FS-RSRDG §H.2 (I-RSRDG-10): the tombs' ten on the tomb kit, stand-ins where the kit has no piece of
// their own yet: the glyph panel for the tablet, the reliefs and the dais stele, the open urn for the ink bowl
describe("the tombs' lore looks (FS-RSRDG §H.2)", () => {
  it("should draw each tomb key on its tomb-kit piece", () => {
    const looks = Object.fromEntries(TOMB_LORE_KEYS.map((key) => [key, fieldLoreOf(key).look]));
    expect(looks).toEqual({
      tomb_queen_mural: { sheet: "tomb_glyph_panel" },
      tomb_queen_jars: { sheet: "tomb_canopic" },
      tomb_scribe_tablet: { sheet: "tomb_glyph_panel" },
      tomb_scribe_mural: { sheet: "tomb_glyph_panel" },
      tomb_scribe_ink: { sheet: "tomb_urn", animation: "open" },
      tomb_scribe_warning: { sheet: "tomb_glyph_panel" },
      tomb_nine_thrones: { sheet: "tomb_glyph_panel" },
      tomb_nine_collapse: { sheet: "tomb_rubble" },
      tomb_nine_oath: { sheet: "tomb_glyph_panel" },
      tomb_nine_dais: { sheet: "tomb_glyph_panel" },
    });
  });
});
