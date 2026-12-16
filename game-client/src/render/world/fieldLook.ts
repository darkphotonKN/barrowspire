/**
 * Each field world's look (FS-X2F2H §Requirements 54, CONTEXT.md "Field world"): the ground it
 * lays, the daylight it is lit by and what stands on its keep-outs. Past an outdoor field's edge
 * its own ground runs on, past an interior's lies the dark ({@link fieldGroundEdge}, FS-J08ZC §B R5,
 * R7). One entry per field id, so a field is drawn by adding its
 * entry here, as the Forlorn Fen is (FS-T1V3G §C). A field with no entry is drawn as
 * the Meadows. An interior field world (ADR-0113: a castle floor, a tomb level, the dev cellar) is
 * drawn dark by joining {@link INTERIOR_FIELDS}, the one list of interiors by id (FS-JMQ16 §H R34);
 * a castle floor with the castle in it (FS-94CK3 §J R54).
 *
 * A client constant, never on the wire. Every colour is mixed from `BARROW_HEX` tokens, and each
 * entry is held to the readability floor against its own lit ground (`src/render/markers/`).
 */

import type { FieldId } from "@/assets/types/client";
import type { MistLook } from "@/render/effects/mist";
import {
  BARRENS_AMBIENT,
  FEN_AMBIENT,
  PLAYER_TORCH,
  SANDS_AMBIENT,
  TOMB_AMBIENT,
  TOMB_TORCH_RADIUS,
  TOWER_AMBIENT,
} from "@/render/lighting/lighting";
import { atValue, mix } from "@/utils/canvasPalette";
import { BARROW_HEX } from "@/utils/theme";
import { BARRENS_FURNISHINGS, BARRENS_GRASS, BARRENS_ROADS, type BarrensLook } from "./barrensRoads";
import { AIN_VESHAN_DRESSING, AIN_VESHAN_PATCHES } from "./ainVeshan";
import type { GroundPatch, GroundPatchLooks } from "./groundPatch";
import { CASTLE_FLOORS, CASTLE_HALLS, CASTLE_INTERIOR, type CastleFloor, type CastleInteriorLook } from "./castleDressing";
import type { CastleLook } from "./castleExterior";
import { FEN_DRESSING, type FenLook } from "./fenDressing";
import type { FieldDressingLook } from "./fieldDressing";
import type { VergeLean } from "./forestDressing";
import { OUTDOOR_GROUND, TOWER_GROUND, type GroundLook } from "./ground";
import { SANDS_DRESSING, type GoldenDressingLook } from "./sandsDressing";
import { TOMB_DRESSING, TOMB_FIELDS, TOMB_KIT, type TombField, type TombKit } from "./tombDressing";
import type { TreeStandLook } from "./treeStands";
import { TOMB_WALLS, type WallSheets } from "./walls";
import { WAYFARERS_ROADS, type RoadLook } from "./wayfarersRoad";

interface FieldLookBase {
  /** The exterior theme's ground family, recoloured for this field. */
  ground: GroundLook;
  /** The field's fixed daylight (guideline "Lighting": fixed per field). */
  ambient: number;
  /** Props strewn along the trails' verges (a forest, FS-3QHQZ §Requirements 28). */
  verges?: VergeLean;
  /** A low mist drifting over the ground (a forest, FS-3QHQZ §Requirements 27; the Fen, FS-T1V3G §C R23). */
  mist?: MistLook;
  /**
   * A fen's own dressing (FS-T1V3G §C R20–R25): its water and ruin keep-outs, and the boardwalks,
   * wisps, graves and drowned houses of the dressing golden it names. Only the Fen has one.
   */
  fen?: FenLook;
  /**
   * Roads from a road golden (FS-W7RM2 §F R25, R30): each laid as dirt, a bare signpost at each road
   * end on the edge with no gate yet, and a bridge or ford at each crossing. Only the Road has one.
   */
  roads?: RoadLook;
  /**
   * A castle's exterior (FS-94CK3 §E R24, §J R57): the pieces it lays on the wire's `castle_*`
   * keep-outs by kind, in place of their dressing. Only the Barrens has one.
   */
  castle?: CastleLook;
  /**
   * The Barrens' own (FS-94CK3 §J R50–R52): broken paving along its golden's roads, its grass and
   * what grows on it, its old battlefield. Only the Barrens has one.
   */
  barrens?: BarrensLook;
  /**
   * A castle floor (FS-94CK3 §J R54–R56, R58): its partitions, furniture and furnishing slots, its
   * rooms' own floors, the grand stairs at its stair gates and its perimeter, drawn from the castle's
   * look in place of the interior's clutter. Only Castle Varnhold's four floors have one.
   */
  castleFloor?: { floor: CastleFloor; look: CastleInteriorLook };
  /**
   * Nothing marks a path here (FS-RSRDG §A R3): no road gate lays dirt, only its signpost stands.
   * Only the Sands is roadless.
   */
  roadless?: true;
  /**
   * The dressing a golden lays at its points by look (FS-RSRDG §A R9, §E R32): the Sands' dunes,
   * ripples, bones, scrub and reeds. Only the Sands has one.
   */
  goldenDressing?: GoldenDressingLook;
  /**
   * Ground patches a golden lays (FS-R1SG7 §G R26): each patch, and by its look the sheet and shade
   * it is laid in over the field's ground as overlay tiles. Only Ain Veshan has them.
   */
  groundPatches?: { patches: readonly GroundPatch[]; looks: GroundPatchLooks };
  /**
   * How far the player's torch reaches here, in world px (FS-RSRDG §E R34, §Change: Owner review 2026-12-06 OR9: a tomb's 210); absent,
   * {@link PLAYER_TORCH}'s 260. A look value, never a rule: what anyone can see or hit is unchanged.
   */
  torch?: number;
  /**
   * The wall-sheet option an interior look names (FS-RSRDG §E R33): its masonry keep-outs cut into
   * pieces of these sheets, as `walls.ts` cuts a run's. Only the tombs name one.
   */
  walls?: WallSheets;
  /** The sheet a sack is drawn as here, `closed` and `open` (a tomb's burial urn, FS-RSRDG §E R38); absent, the sack's own. */
  sack?: string;
  /**
   * A tomb level (FS-RSRDG §E R33–R34): its kit's props on its keep-outs by kind, and its golden's
   * dressing at its points. Only the five tomb levels have one.
   */
  tomb?: { kit: TombKit; dressing: GoldenDressingLook };
}

/**
 * How a field draws the server's keep-out walls: open country stands a sparse grove or a rock on
 * each (`dressing`); a forest fills every one with a tree stand (`stands`, FS-3QHQZ §Requirements
 * 23), so what blocks is what is drawn.
 */
export type FieldLook = FieldLookBase &
  (
    | { dressing: FieldDressingLook; stands?: undefined }
    | { stands: TreeStandLook; dressing?: undefined }
  );

/**
 * Gentle Meadows (D18): cozy, daylit greens, sparse trees. The grass is the outdoor family's,
 * tinted toward arcane-deep's green and lifted well past the
 * baked sheet, under a warm vellum-and-amber daylight at full value. Brightness is not capped for the readability floor:
 * in a field every marker wears a dark outline (`FIELD_MARKER_OUTLINE`), which carries 3:1
 * against any ground. The grass is ground material, never the safe channel: a lit meadow green,
 * not arcane's.
 */
export const MEADOWS_LOOK = {
  ground: {
    ...OUTDOOR_GROUND,
    tint: atValue(mix(BARROW_HEX.arcaneDeep, BARROW_HEX.vellum, 0.2), 1),
    lift: 0.5,
  },
  ambient: atValue(mix(BARROW_HEX.vellum, BARROW_HEX.amberBright, 0.25), 1),
  dressing: {
    // oaks mostly, a pine now and then: green, never autumn or gloom
    trees: ["tree_oak", "tree_oak", "tree_pine"],
    undergrowth: ["bush"],
    rocks: ["rock"],
    // the pond (FS-X2F2H §Change: A sprawling Meadows R86): the baked clear water, rippled, turned
    // a little toward teal so the warm daylight leaves it cool, never the pale flat fill it was
    // (FS-W7RM2 § Change: Owner review 2026-12-06); ferns stand in for reeds and rocks for rim
    // stones until those are baked
    water: {
      sheet: "ground_water",
      tint: atValue(mix(BARROW_HEX.necrotic, BARROW_HEX.slateLight, 0.6), 1),
      surface: atValue(mix(mix(BARROW_HEX.slate, BARROW_HEX.arcaneDeep, 0.45), BARROW_HEX.necrotic, 0.3), 0.85),
      reeds: ["fern", "fern", "decal_grass_tuft"],
      rim: ["rock"],
    },
    // a hedgerow: bushes mostly, ferns among them in place of bramble until it is baked
    hedge: { growth: ["bush", "bush", "bush", "fern"] },
    // a wolf den: the meadow's rocks heaped into an overhang, the tower's old bones at its mouth,
    // and a near-black hollow under it, drawn in code
    den: {
      rocks: ["rock"],
      bones: ["bone_pile"],
      hollow: mix(BARROW_HEX.pitch, BARROW_HEX.barrowDeep, 0.35),
    },
  },
} satisfies FieldLook;

/**
 * The Wayfarers' Road (FS-W7RM2 §F R24, R25, R30): lush, daylit, open country. The Meadows' grass
 * recoloured a richer, deeper green (less vellum in the tint, less lift), under the Meadows' own warm
 * daylight; oaks and pines in its groves and copses with bushes beneath, rocks on the small
 * keep-outs, the Meadows' water along its stream and the Meadows' dens; dirt roads from its golden,
 * a bridge and a ford at its crossings. The markers wear the field
 * outline, as in every field. Its camps from the road kit (§F R28): the campfire burning with a torch's
 * flame and pool, a canvas or hide tent, a bedroll and the town's crates round each fire.
 */
export const WAYFARERS_LOOK = {
  ground: {
    ...OUTDOOR_GROUND,
    tint: atValue(mix(BARROW_HEX.arcaneDeep, BARROW_HEX.vellum, 0.08), 1),
    lift: 0.38,
  },
  ambient: MEADOWS_LOOK.ambient,
  dressing: {
    trees: ["tree_oak", "tree_pine"],
    undergrowth: ["bush", "bush", "fern"],
    rocks: ["rock"],
    water: MEADOWS_LOOK.dressing.water,
    den: MEADOWS_LOOK.dressing.den,
    camp: {
      // the bake leaves the flame to the client: a wall torch's (amber, guttering as it does), its
      // halo low over the ring's logs, its pool a little wider for a fire on open ground
      fire: { sheet: "campfire", light: { offset: { x: 0, y: -12 }, radius: 240, color: "amber", flicker: 0.6 } },
      tent: { sheet: "tent", variants: ["canvas", "hide"] },
      bedroll: "bedroll",
      crates: ["crate", "crate", "crate_stack"],
    },
  },
  roads: { plan: WAYFARERS_ROADS, crossings: { bridge: "bridge_plank", ford: "ford_stones" } },
} satisfies FieldLook;

/** Wet and dark: the multiply over the Fen's dead trees, graves and drowned houses (FS-T1V3G §C R22, R25). */
const FEN_WET = atValue(mix(BARROW_HEX.slate, BARROW_HEX.arcaneDeep, 0.4), 0.72);

/**
 * The Forlorn Fen (FS-T1V3G §C R19–R25, R31): gloomy, cold and green-grey. Its open ground is
 * peat-dark mud (the outdoor family's dirt, trodden, recoloured and shaded down), so the grey-green
 * boardwalks read as the way through; its bog water is the baked bog sheet laid on every `water`
 * keep-out with reeds at its edges; its chapel ruins broken wall pieces; and every other keep-out a
 * stand of dead and drowned trees, wet-dark, no living canopy. A thicker, lower green-grey mist than
 * the old Forest's, and wisps at the golden's points. The markers
 * wear the field outline, as in every field.
 */
export const FEN_LOOK = {
  ground: {
    ...OUTDOOR_GROUND,
    tint: atValue(mix(BARROW_HEX.vellumDark, BARROW_HEX.necrotic, 0.45), 1),
    lift: 0.8,
    trodden: true,
    // the mud: the barrow dirt sunk to a dark peat
    trailShade: atValue(mix(BARROW_HEX.barrowDeep, BARROW_HEX.arcaneDeep, 0.25), 0.7),
    // under the dead stands: the grass sheet sunk to a dark, rotten moss
    litterShade: atValue(mix(BARROW_HEX.barrowDeep, BARROW_HEX.arcaneDeep, 0.4), 0.5),
  },
  ambient: FEN_AMBIENT,
  stands: {
    // no living canopy: the drowned trees in place of the forest's live ones, dead trees among them
    live: ["tree_drowned", "tree_drowned", "tree_dead"],
    dead: ["tree_dead", "tree_dead_snag"],
    // the forest's dead trees re-tinted wet-dark; the drowned tree is baked wet
    tint: { tree_dead: FEN_WET, tree_dead_snag: FEN_WET },
  },
  verges: {
    // the old Forest's 74 on its 3 120 x 2 000, held per area on the 4 000 x 3 200 Fen (R31)
    count: 150,
    weights: [
      [34, "reeds"],
      [54, "toadstools"],
      [70, "fallen_log"],
      [86, "stump"],
      [100, "bone_pile"],
    ],
  },
  // thicker and lower than the Forest's, green-grey, drifting slower (R23)
  mist: {
    color: atValue(mix(mix(BARROW_HEX.necrotic, BARROW_HEX.arcaneDeep, 0.35), BARROW_HEX.vellum, 0.25), 0.85),
    alpha: 0.48,
    drift: { x: 4, y: 1 },
  },
  fen: {
    dressing: FEN_DRESSING,
    water: { sheet: "ground_bog_water", reeds: ["reeds"] },
    ruin: {
      low: ["chapel_wall_front_plain", "chapel_wall_front_plain", "chapel_wall_front_pillar"],
      tall: ["chapel_wall_back_plain", "chapel_wall_back_lancet"],
      rubble: ["rubble"],
    },
    // weathered grey-green over the old planks
    boardwalk: { sheet: "ground_planks", shade: atValue(mix(BARROW_HEX.slateLight, BARROW_HEX.necrotic, 0.5), 1) },
    wisp: "wisp",
    graves: { mound: "grave_mound", wall: "graveyard_wall", flowers: "grave_flowers" },
    drowned: { stumps: "wall_front_plain", ridge: "roof_ridge" },
    wet: FEN_WET,
  },
} satisfies FieldLook;

/**
 * The Greywold Barrens (FS-94CK3 §J R50–R52, §E R24): cold, grey and bleak, with hope in it. Its
 * open ground is ash: the outdoor family's trodden dirt under a slate-and-vellum-dark tint, sunk
 * cooler still, with the grass sheet breaking through it in sparse muted patches (the golden's
 * hopeful patch and a hashed scatter); a cold grey daylight; dead trees and snags on its groves,
 * rocks on its small keep-outs, a ruin as crumbled wall, a watchtower, a toppled statue and a helm
 * cairn as their props; broken paving along its roads; the castle in the middle laid from the wire;
 * and a grey ash mist drifting fast on the wind (D16, visual only). The
 * markers wear the field outline, as in every field.
 */
export const BARRENS_LOOK = {
  ground: {
    ...OUTDOOR_GROUND,
    tint: atValue(mix(BARROW_HEX.slate, BARROW_HEX.vellumDark, 0.3), 1),
    lift: 0.6,
    trodden: true,
    // the ash: the barrow dirt cooled toward a grey
    trailShade: atValue(mix(BARROW_HEX.slateLight, BARROW_HEX.frost, 0.2), 0.95),
  },
  ambient: BARRENS_AMBIENT,
  dressing: {
    // dead trees, snags among them: nothing living stands in the Barrens' groves
    trees: ["tree_dead", "tree_dead", "tree_dead_snag"],
    undergrowth: ["grass_tuft_ash"],
    rocks: ["rock"],
    ruin: { stem: "ruin_wall", pier: ["ruin_pier"] },
    // the shared `statue` kind is the Barrens' toppled statue here (coordinator's ruling, 2026-12-06)
    props: {
      watchtower: { sheet: "watchtower_ruin", tall: true },
      statue: { sheet: "statue_toppled", tall: false },
      cairn: { sheet: "helm_cairn", tall: false },
    },
  },
  castle: {
    curtain: { x: "castle_curtain_x", y: "castle_curtain_y" },
    tower: "castle_tower",
    gatehouse: "castle_gatehouse",
    keep: "castle_keep",
    roof: { sheet: "castle_roof", ridges: ["x", "x", "y", "flat"] },
    // dark old stone inside the wall, under the keep and its roofs
    base: mix(BARROW_HEX.charcoal, BARROW_HEX.slate, 0.35),
  },
  barrens: {
    roads: BARRENS_ROADS,
    paving: "ground_flags",
    grass: BARRENS_GRASS,
    growth: { flowers: "wildflowers", tufts: "grass_tuft_ash" },
    furnishings: BARRENS_FURNISHINGS,
    battlefield: { banner: "banner_pole", bone_pile: "bone_pile" },
  },
  // a grey ash on the wind: thin, and fast (D16)
  mist: {
    color: atValue(mix(BARROW_HEX.slateLight, BARROW_HEX.silver, 0.5), 0.8),
    alpha: 0.26,
    drift: { x: 30, y: 7 },
  },
} satisfies FieldLook;

/**
 * The Ashmar Sands (FS-RSRDG §E R32): hot, barren, bright, and mostly the same throughout. Its open
 * ground is all sand: the outdoor family's trodden dirt, nothing growing and no trail shaded in,
 * tinted vellum a little toward amber-bright and lifted all the way, so it reads brighter than the
 * Meadows' grass; a hot daylight warmer and lighter than the Meadows' sun; no roads (§A R3). Its
 * keep-outs by kind: a half-buried statue, an obelisk, a stele, a mastaba and a palm as their desert-kit
 * props (the tall ones fade over a player), the cleft's cliffs as a run of the wild edge's sandstone
 * cliff (FS-R1SG7 §H R35), the oasis as still water with reeds at its edge, and an
 * outcrop, no kind, or a kind it does not know as sandstone outcrops (the baked rock re-tinted,
 * I-RSRDG-12). The golden's dunes and ripples lie flat under every body, its bones, scrub and reeds
 * stand low. A pale warm heat shimmer drifts quick and faint over it. The markers wear the field
 * outline, as in every field.
 */
export const SANDS_LOOK = {
  ground: {
    ...OUTDOOR_GROUND,
    decals: false,
    tint: atValue(mix(BARROW_HEX.vellum, BARROW_HEX.amberBright, 0.1), 1),
    lift: 1,
    trodden: true,
  },
  ambient: SANDS_AMBIENT,
  roadless: true,
  dressing: {
    // an outcrop is a rock group (§A R5): the size rule's stones and low clusters, all sandstone,
    // which is also what a keep-out with no kind or an unknown one draws as (Edge States)
    clutter: ["desert_outcrop"],
    undergrowth: [],
    rocks: ["desert_outcrop"],
    // the oasis pool: the baked clear water under the sun, a little bluer than the Road's stream
    // (FS-RSRDG § Change: Owner review 2026-12-06), reeds at its edge; the golden strews more round it
    water: {
      sheet: "ground_water",
      tint: atValue(mix(BARROW_HEX.necrotic, BARROW_HEX.umbraLight, 0.35), 1),
      surface: atValue(mix(mix(BARROW_HEX.slate, BARROW_HEX.necrotic, 0.55), BARROW_HEX.arcaneDeep, 0.2), 0.8),
      reeds: ["desert_reeds"],
      rim: [],
    },
    // the shared `statue` kind is the Sands' half-buried king here (coordinator's ruling, 2026-12-06)
    props: {
      statue: { sheet: "desert_statue", tall: true },
      obelisk: { sheet: "desert_obelisk", tall: true },
      stele: { sheet: "desert_stele", tall: false },
      mastaba: { sheet: "desert_mastaba", tall: true },
      palm: { sheet: "desert_palm", tall: true },
      // the cleft's flanks and back, a sandstone face joining along each (FS-R1SG7 §H R35): the baked
      // wild_cliff, a length every span (two tile edges, the bake's), sandstone outcrops until it is baked
      cliff: { sheet: "wild_cliff", tall: true, standIn: { sheet: "desert_outcrop" }, run: { pitch: 80 } },
    },
  },
  goldenDressing: {
    entries: SANDS_DRESSING,
    sheets: {
      dune: { sheet: "desert_dune", flat: true },
      dune_ripple: { sheet: "desert_dune_ripple", flat: true },
      bones: { sheet: "desert_bones", flat: false },
      scrub: { sheet: "desert_scrub", flat: false },
      reeds: { sheet: "desert_reeds", flat: false },
    },
  },
  // heat shimmer: a pale warm haze, faint, drifting quicker than the Barrens' ash on the wind
  mist: {
    color: atValue(mix(BARROW_HEX.vellum, BARROW_HEX.amberBright, 0.2), 1),
    alpha: 0.16,
    drift: { x: 38, y: -9 },
  },
} satisfies FieldLook;

/**
 * Ain Veshan (FS-R1SG7 §G R26): the Sands' own sun-pale sand under the Sands' warm daylight, roadless,
 * and still: no heat shimmer over it, one more quiet wrongness. The plaza is paved in the town house's
 * flagstone floor turned sandstone, the plots round it the outdoor grass turned a deep irrigated green,
 * both laid from the golden's patches. Its keep-outs by kind: the oasis water as the Sands' pool with
 * reeds at its edge, palms, and the town's own fountain (playing its `flow`), shrine, dry shaft and
 * dovecote, each in a desert-kit stand-in until baked, the fountain as water filling its rect; any
 * other kind sandstone outcrops, as the Sands. The golden's crops lie flat in rows, its reeds and scrub
 * stand low. The markers wear the field outline, as in every field.
 */
export const AIN_VESHAN_LOOK = {
  ground: SANDS_LOOK.ground,
  ambient: SANDS_LOOK.ambient,
  roadless: true,
  dressing: {
    clutter: SANDS_LOOK.dressing.clutter,
    undergrowth: [],
    rocks: SANDS_LOOK.dressing.rocks,
    water: SANDS_LOOK.dressing.water,
    props: {
      palm: SANDS_LOOK.dressing.props.palm,
      fountain: { sheet: "veshan_fountain", tall: true, loop: "flow", standIn: { kind: "water" } },
      shrine: { sheet: "veshan_shrine", tall: false, standIn: { sheet: "desert_stele" } },
      shaft: { sheet: "veshan_shaft", tall: false, standIn: { sheet: "desert_well_stone" } },
      dovecote: { sheet: "veshan_dovecote", tall: true, standIn: { sheet: "desert_obelisk" } },
    },
  },
  goldenDressing: {
    entries: AIN_VESHAN_DRESSING,
    sheets: {
      // the irrigated rows: the nature kit's grass tufts, flat underfoot
      crops: { sheet: "decal_grass_tuft", flat: true },
      reeds: SANDS_LOOK.goldenDressing.sheets.reeds,
      scrub: SANDS_LOOK.goldenDressing.sheets.scrub,
    },
  },
  groundPatches: {
    patches: AIN_VESHAN_PATCHES,
    looks: {
      // worn sandstone flags: the town house's floor, warmed toward the desert kit's stone
      paving: { sheet: OUTDOOR_GROUND.floor, shade: atValue(mix(BARROW_HEX.amberBright, BARROW_HEX.vellum, 0.45), 1) },
      // the grass deep and wet-green, against all that sand
      tilled: { sheet: "ground_grass", shade: atValue(mix(BARROW_HEX.arcaneDeep, BARROW_HEX.arcane, 0.35), 0.62) },
    },
  },
} satisfies FieldLook;

/**
 * An interior world (CONTEXT.md "Interior world"; FS-JMQ16 §H R34; ADR-0113): dark, lit by the
 * player's own torch and whatever burns inside. The tower interior's ambient (FS-8RBQY §B.6), darker than a run outdoors;
 * its worn flags, nothing growing; no daylight mist; black past its map. Its keep-outs stand the
 * run's baked barrels, crates and rubble, as stand-ins until an interior kit is baked (FS-JMQ16
 * Edge States "Interior with no art yet"). The player's torch is the light-map's carried pool,
 * which every field carries; in daylight it barely shows, here it is the light.
 */
export const INTERIOR_WORLD_LOOK = {
  ground: TOWER_GROUND,
  ambient: TOWER_AMBIENT,
  dressing: {
    // knee-high, so a player behind one is never faded over as by a tree
    clutter: ["barrel", "crate", "barrel"],
    undergrowth: ["broken_crate"],
    rocks: ["rubble", "bone_pile"],
  },
} satisfies FieldLook;

/**
 * The interior field worlds, by id: the one list (FS-JMQ16 §H R37; D6, D16). The server holds no
 * interior flag (§E R21): a field is an interior because it is drawn as one, here, and its gates
 * read as doors and stairs (`src/scenes/fieldGates.ts`). The zone FSs add their castle floors and
 * tomb levels to it.
 */
export const INTERIOR_FIELDS: ReadonlySet<string> = new Set<string>([
  ...(["dev_cellar_1", "dev_cellar_2"] satisfies FieldId[]),
  // Castle Varnhold's floors (FS-94CK3 §A, §J R54), so the Barrens' castle door reads as a door
  ...CASTLE_FLOORS,
  // the Sands' tomb levels (FS-RSRDG §E R37), so a mastaba's door reads as a door and a tomb's stairs as stairs
  ...TOMB_FIELDS,
]);

/**
 * A floor of Castle Varnhold (FS-94CK3 §J R54): the interior world's dark and its torch, its halls
 * laid in the floor's own stone (F1 and F2 flags, F3 and F4 dressed), and the castle drawn in it
 * from {@link CASTLE_INTERIOR}.
 */
const castleFloorLook = (floor: CastleFloor) =>
  ({
    ...INTERIOR_WORLD_LOOK,
    ground: { ...TOWER_GROUND, hall: CASTLE_HALLS[floor] },
    castleFloor: { floor, look: CASTLE_INTERIOR },
  }) satisfies FieldLook;

/** Each castle floor's look, by its field id. */
export const CASTLE_FLOOR_LOOKS: Readonly<Record<CastleFloor, FieldLook>> = {
  varnhold_hall: castleFloorLook("varnhold_hall"),
  varnhold_galleries: castleFloorLook("varnhold_galleries"),
  varnhold_quarters: castleFloorLook("varnhold_quarters"),
  varnhold_keep: castleFloorLook("varnhold_keep"),
};

/** A tomb level's floor (FS-RSRDG §Change: Owner review 2026-12-06 OR11): large limestone flags under drifted sand, laid as baked. */
const TOMB_FLOOR = "ground_tomb_floor";

/**
 * A tomb level (FS-RSRDG §E R33, R34, R38; §Change: Owner review 2026-12-06 OR9-OR11): the interior
 * world's look sunk dark, at {@link TOMB_AMBIENT}, the player's torch smaller; its own limestone
 * floor, untinted; its walls cut from the tomb's plastered and painted sheets, its keep-outs and
 * golden dressing from the tomb kit; a sack drawn as a burial urn. No roofs, no mist, black past
 * its map.
 */
const tombLook = (field: TombField) =>
  ({
    ...INTERIOR_WORLD_LOOK,
    ground: { ...TOWER_GROUND, hall: TOMB_FLOOR, floor: TOMB_FLOOR },
    ambient: TOMB_AMBIENT,
    torch: TOMB_TORCH_RADIUS,
    walls: TOMB_WALLS,
    sack: "tomb_urn",
    tomb: { kit: TOMB_KIT, dressing: { entries: TOMB_DRESSING[field], sheets: TOMB_KIT.dressing } },
  }) satisfies FieldLook;

/** Each tomb level's look, by its field id. */
export const TOMB_LOOKS: Readonly<Record<TombField, FieldLook>> = {
  tomb_veiled_queen: tombLook("tomb_veiled_queen"),
  tomb_scribe_priest_1: tombLook("tomb_scribe_priest_1"),
  tomb_scribe_priest_2: tombLook("tomb_scribe_priest_2"),
  tomb_nine_kings_1: tombLook("tomb_nine_kings_1"),
  tomb_nine_kings_2: tombLook("tomb_nine_kings_2"),
};

/** How far the player's torch reaches in a field of this look (FS-RSRDG §E R34). */
export const torchRadius = (look: FieldLook): number => look.torch ?? PLAYER_TORCH.radius;

/** Whether `place` (a field id, or `hub`) is an interior world: false for the hub and every outdoor field. */
export const isInteriorField = (place: string): boolean => INTERIOR_FIELDS.has(place);

/**
 * The dev rooms (FS-BDRTJ, FS-JMQ16 §H R37): no outdoor world, however lit, since their dark past the
 * edge is their look (FS-J08ZC §A R1). Only the wild edge reads this; the test room is still drawn in
 * the Meadows' daylight and its gates are no doors ({@link isInteriorField}).
 */
const DEV_ROOMS: ReadonlySet<string> = new Set<string>(["dev_test_room", "dev_cellar_1", "dev_cellar_2"] satisfies FieldId[]);

/**
 * Whether `place` (a field id, or `hub`) is an outdoor world (FS-J08ZC §A R1, CONTEXT.md "Outdoor
 * world"): its ground runs on past its edge under its wild edge. The hub and every field but an
 * interior and a dev room; a field not yet known is, as it is drawn as the Meadows.
 */
export const isOutdoorWorld = (place: string): boolean => !isInteriorField(place) && !DEV_ROOMS.has(place);

/**
 * How a field's ground meets its map's edge (FS-J08ZC §B R5, R7): an outdoor world's runs on over
 * the whole camera reach, out to the camera's `margin`; an interior's or a dev room's fades into the
 * pitch the camera shows past it, as it always has.
 */
export function fieldGroundEdge(
  field: string,
  margin: number,
): { runOn: true; margin: number } | { fadeEdge: true } {
  return isOutdoorWorld(field) ? { runOn: true, margin } : { fadeEdge: true };
}

/** Every field's look, by field id: each interior world's is {@link INTERIOR_WORLD_LOOK}, but a castle floor's and a tomb level's their own. */
export const FIELD_LOOKS: Partial<Record<FieldId, FieldLook>> = {
  gentle_meadows: MEADOWS_LOOK,
  forlorn_fen: FEN_LOOK,
  wayfarers_road: WAYFARERS_LOOK,
  greywold_barrens: BARRENS_LOOK,
  ashmar_sands: SANDS_LOOK,
  ain_veshan: AIN_VESHAN_LOOK,
  ...Object.fromEntries([...INTERIOR_FIELDS].map((id) => [id, INTERIOR_WORLD_LOOK])),
  ...CASTLE_FLOOR_LOOKS,
  ...TOMB_LOOKS,
};

/** The look a field is drawn with; a field with no entry of its own is drawn as the Meadows. */
export function fieldLook(field: string | undefined): FieldLook {
  const known = field !== undefined && Object.prototype.hasOwnProperty.call(FIELD_LOOKS, field);
  return (known && FIELD_LOOKS[field as FieldId]) || MEADOWS_LOOK;
}

/**
 * How a field's door gates are marked: "landmark" where the landmark they open into draws the door, so
 * no stand-in door stands on them: a castle's door is its gatehouse's dark arch (FS-94CK3 §E R23,
 * R24), a Sands tomb's its mastaba's sunken doorway, entered through the hole and never past a door
 * floating before it (FS-RSRDG § Change: Owner review 2026-12-06, OR7). Until the landmark is baked a
 * mastaba's gate is only "ring"ed on the ground, still no door piece (OR7), and a castle's keeps the
 * "stand-in" door, as every other field's door does.
 */
export function doorsInLandmarks(look: FieldLook, has: (sheet: string) => boolean): "landmark" | "ring" | "stand-in" {
  if (look.castle) return has(look.castle.gatehouse) ? "landmark" : "stand-in";
  const mastaba = look.dressing?.props?.mastaba;
  if (mastaba) return has(mastaba.sheet) ? "landmark" : "ring";
  return "stand-in";
}
