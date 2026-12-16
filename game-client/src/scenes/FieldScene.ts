import * as Phaser from "phaser";
import { ActionType, type DestroyItemReply, type FieldId } from "@/assets/types/client";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { socketManager } from "@/utils/class/SocketManager";
import type { ClientGameState, GateState, PlayerState, Position, PublicPlayerState, WallState } from "@/types/gameState";
import { BARROW_HEX } from "@/utils/theme";
import { ensureCharacterTextures, placeholderTexture } from "@/utils/characterTextures";
import {
  addWorldPlane,
  facingFrom,
  nearestScreenFacing,
  projectedBounds,
  standAt,
  worldToScreen,
  type Facing8,
  type Point,
} from "@/render/iso";
import { addHeadSprite, artSprite, cachedArt, onDemandArt, preloadArt, registerArt, showArt } from "@/render/art/phaser";
import { fieldArt, type SceneGroups } from "@/render/art/sceneArt";
import { SpecLooks, containedBodies, withOwnLook } from "@/render/art/specLooks";
import { Auras } from "@/render/effects/aura";
import { drawTorchBar } from "@/ui/torchBar";
import type { ArtLibrary } from "@/render/art/library";
import { CharacterAnimator } from "@/render/art/character";
import { HALO_DEPTH, LightMap, sourceFromManifest, type LightSource } from "@/render/lighting";
import { FIELD_MARKER_OUTLINE, MARKER_DEPTH, NameplateTitle } from "@/render/markers";
import {
  GroundLayer,
  LevelLights,
  MEADOWS_LOOK,
  TOMB_FIXED_LIGHT_CAP,
  Occluders,
  UNDERFOOT_DEPTH,
  CASTLE_FURNISHINGS,
  addDressing,
  addPerimeter,
  addProp,
  addWalls,
  addWildEdge,
  castlePassage,
  doorsInLandmarks,
  edgeKitOf,
  fieldGroundEdge,
  fieldLook,
  forestStatics,
  castleBase,
  interactablePool,
  isTombMasonry,
  planBareSignposts,
  planBarrensGround,
  planBattlefield,
  planBrokenPaving,
  planCastleExterior,
  planCastleFurnishings,
  planCastleKeepOuts,
  planCrossings,
  planDenHollows,
  planFenGround,
  planFenKeepOuts,
  planFenLandmarks,
  planGoldenDressing,
  planGroundPatches,
  planKeepOutDressing,
  planPatchGrowth,
  planRoadHome,
  planRoadPaths,
  planRoomFloors,
  planStillWater,
  planTombGlints,
  planWaterTiles,
  planTombKeepOuts,
  planTreeStands,
  planVerges,
  planWildEdge,
  showState,
  splitBuildings,
  splitCastle,
  standInKinds,
  standSheet,
  tileHash,
  torchRadius,
  wildFrame,
  worldSeed,
  type CastleLook,
  type FenPiece,
  type FieldDressingLook,
  type InteriorPiece,
  type FieldLook,
  type Figure,
  type KeepOut,
  type Occupant,
  type WaterSurface,
  type Scenery,
  type WildEdgePlan,
} from "@/render/world";
import type { ChunkVisibility } from "@/render/world/chunks";
import { clearOfHuts, hutGround, hutKitOf, hutLookOf, planHutKit, planHutStilts, type HutStilts } from "@/render/world/hutKit";
import { GROUND_DEPTH } from "@/render/world/scene";
import { CastleWalls } from "@/render/world/castleWalls";
import { CASTLE_CELLS } from "@/render/world/castleDressing";
import { addMist, prefersReducedMotion } from "@/render/effects/mist";
import { DROP_PILE, paintDropPile } from "@/render/world/dropPile";
import { CHEST, chestFrame, paintChest } from "@/render/world/chest";
import { SACK, paintSack, sackFrame } from "@/render/world/sack";
import { progressOf } from "@/ui/progress";
import { sceneUiSoundStage } from "@/audio/uiSounds";
import { browserSfxStore } from "@/audio/sfxSetting";
import { GameplaySounds } from "@/audio/gameplaySounds";
import { abilityBar } from "@/ui/abilityBarView";
import { hudBars } from "@/ui/resources";
import { createAtmosphere } from "@/utils/atmosphere";
import { cursorWorldOf, fieldCombatOnScene, type FieldCombat } from "./fieldCombat";
import { bindTreeAbilityKey } from "./treeAbilityKey";
import { placeOnJump } from "@/render/jump";
import { FieldPiles } from "./fieldPiles";
import { personalLook } from "@/render/world/personalContainer";
import { fieldBossFrameOnScene, type FieldBossFrame } from "./fieldBossFrame";
import { fieldLoreOnScene, type FieldLoreObjects, type LorePort } from "./fieldLoreObjects";
import { fieldDormantPropsOnScene, type FieldDormantProps } from "./fieldDormantProps";
import { reachInField } from "./fieldReach";
import { fieldResidentsOnScene, type FieldResidentViews } from "./fieldResidentViews";
import { questsPort } from "./questPort";
import { townBuildingsOnScene, type TownBuildings } from "./townBuildings";
import { placeholderWarning } from "@/render/world/hubInteriors";
import type { InteractReply } from "@/ui/floor";
import { onSceneEnd, releaseCaptures, type SceneEnd } from "./sceneEnd";
import {
  NO_FACTS,
  NO_UI,
  answering,
  confirmOpened,
  gearOpened,
  reportWorld,
  screenOwned,
  worldContainer,
  type WorldSide,
  type WorldUi,
  type WorldWindows,
} from "@/ui/uiBridge";
import {
  COUNTDOWN_SECONDS_PX,
  countdownSecondsText,
  drawCountdownBar,
} from "@/ui/countdownBar";
import type { Rect } from "@/ui/partyPanelLayout";
import { FALLEN_LINE, FallenCountdown, fallenFrame, isFallen } from "./fieldFallen";
import { fieldRefusalCopy } from "./fieldRefusals";
import { gateAt, gateEdges } from "./hubGates";
import { drawnGates, gateKind, gateRoads, gateSign, type GateKind } from "./fieldGates";
import { afterFrameSetUp, boundCamera, followWith, relayoutOn, viewRect, viewport, zoomWorldView } from "@/render/viewport";
import { usePartyStore } from "@/stores/partyStore";
import { useGameStore } from "@/stores/gameStore";
import { useQuestStore } from "@/stores/questStore";
import { browserFieldChartStore, type FieldChartStore } from "@/ui/fieldChart";
import { FieldChartKeeper } from "@/ui/fieldChartKeeper";
import { fieldMap } from "@/ui/fieldMap";
import type { MinimapStage } from "@/ui/minimap";
import { browserMinimapStore, type MinimapModeStore } from "@/ui/minimapMode";
import type { ModeIconStage } from "@/ui/minimapModeIcon";
import { canvasImage } from "@/ui/paintKit";
import { WorldMinimapController, bindMinimapKey } from "@/ui/worldMinimapController";
import { ArrivalCard, cardLeaves } from "@/ui/arrivalCard";
import { minimapPlaceName } from "@/ui/minimapName";
import { placeCard } from "@/ui/placeCard";
import { LORE_OBJECT } from "@/ui/fieldLore";
import { findPointerLook } from "@/render/cursors";
// the class book and the roll, the run's own pieces wired into the field (ADR-0118)
import { worldDepth } from "@/render/iso/shapes";
import { TRAIL_BED_DEPTH } from "@/render/world/trails";
import { BookEffectSet, type BookEffectLight } from "@/render/world/bookEffects";
import { HoundSet, phaserHoundStage } from "@/render/creatures";
import { DUNGEON_CELL } from "@/render/world/dungeon";
import { BookStateMarks } from "@/render/world/bookStates";
import { RollPrediction, rollReach } from "@/render/world/rollPrediction";
import { RollBodies, RollTumble, tumbleMiddle } from "@/render/world/rollDraw";
import { CastBar } from "@/ui/castBar";
import { PAGE_ROUNDEL_SIZE, PageRoundel } from "@/ui/pageRoundel";
import { PAGE_ICONS, type PageId } from "@/ui/pageIcons";
import { rollPipView } from "@/ui/rollPipView";
import { encounterReplyNotice } from "@/ui/encounterLines";
import type { BookTimedState, RollState } from "@/types/gameState";
import { bindRollKey, rollAllowed, rollDirection } from "./rollKey";
import type { AimBody, AimScene } from "./pageAim";
import { AimCandidates } from "./aimInteractables";

/**
 * A field world (FS-X2F2H §H): the ground, the player and the others in this pod's channel, the
 * field's keep-out areas and its gates, the road home and any on to other fields. Each field is
 * drawn in its own look (`fieldLook`, keyed by the field id from world_entered): its daylit ground,
 * its ambient, trees and rocks on the server's keep-outs, and past the map's edge only its flat edge
 * tint, the ground fading into it (FS-KSD6K §Requirements 14, 16). An interior is drawn dark, lit by
 * the player's torch, its doors and stairs drawn as gates with no words (FS-JMQ16 §H R33, R34). Monsters
 * and the fight with them are the run scene's own pieces, composed in `fieldCombat`; drop piles
 * and the satchel they are taken through, in `fieldPiles`, a pile held for someone else's kill
 * drawn faint and not offered (§Requirements 56, 59). The equip HUD is the run's own
 * (on the gear and bag overlay, FS-HRH2J), on the run's keys: I or B opens it,
 * E over it equips, and a full bag refuses pickups and unequips with the field's notice. The overlay,
 * the satchel and their keys are the UI scene's: the field hands them its state and answers their
 * equips and takes (FS-TQZ5J § Change: Phase 3, R50–R56).
 * The class kit is the run's too (FS-8AY7S, FS-JTNPR, FS-MAMHR): the Health and class resource
 * bars top-left, the ability bar over the level bar, the archer's Shadow Shot hold (the keys read
 * released while it is drawn) and the Mercenary's cut, riposte and parry, all through `fieldCombat`.
 *
 * Walking into any of its gates, the road home or a road, door or stairs on to another field world,
 * sends one leave_field naming where the gate leads and waits for world_entered or a refusal, as the
 * hub does for its own sends (§Requirements 57; FS-JMQ16 §H R31). A crossing's world_entered starts
 * this scene again for the next field (FS-JMQ16 §H R32).
 *
 * A fallen player lies in the run scene's death pose under a short fallen state counting 3-2-1,
 * then stands at their way in: no result card, no loss copy (§Requirements 58). The wait wears the
 * shared countdown, its bar draining along the panel's foot (FS-B3NDZ R12).
 */

/**
 * Each field's size in world px, as the server builds it (FS-X2F2H §Requirements 51); the scene's
 * test pins the Meadows', the Fen's, the Wayfarers' Road's and the Ashmar Sands' to the server's
 * constants.
 */
const FIELD_SIZE: Record<FieldId, { width: number; height: number }> = {
  // constants.MeadowsMapWidth/Height (FS-X2F2H §Change: A sprawling Meadows R63)
  gentle_meadows: { width: 4000, height: 2600 },
  // constants.FenMapWidth/Height (FS-T1V3G §A R3)
  forlorn_fen: { width: 4000, height: 3200 },
  // constants.WayfarersRoadMapWidth/Height (FS-W7RM2 §A R2; wayfarersRoad.golden.json's mapSize)
  wayfarers_road: { width: 6400, height: 4000 },
  // constants.AshmarSandsMapWidth/Height (FS-RSRDG §A R1, R9; ashmarSands.golden.json's mapSize)
  ashmar_sands: { width: 6000, height: 4800 },
  // constants.AinVeshanMapWidth/Height (FS-R1SG7 §A R1, §G R25; ainVeshan.golden.json's mapSize)
  ain_veshan: { width: 3200, height: 2400 },
  // constants.GreywoldBarrensMapWidth/Height (FS-94CK3 §C R15; varnhold.golden.json's mapSize)
  greywold_barrens: { width: 5600, height: 4800 },
  // game.VarnholdFloorWidth/Height, each floor's (FS-94CK3 §F R27; varnhold.golden.json's mapSize)
  varnhold_hall: { width: 2400, height: 1800 },
  varnhold_galleries: { width: 2400, height: 1800 },
  varnhold_quarters: { width: 2400, height: 1800 },
  varnhold_keep: { width: 2400, height: 1800 },
  // constants.TombMapWidth/Height, each tomb level's (FS-RSRDG §B R10; tombs.golden.json's mapSize)
  tomb_veiled_queen: { width: 1800, height: 1400 },
  tomb_scribe_priest_1: { width: 1800, height: 1400 },
  tomb_scribe_priest_2: { width: 1800, height: 1400 },
  tomb_nine_kings_1: { width: 1800, height: 1400 },
  tomb_nine_kings_2: { width: 1800, height: 1400 },
  // the room and its placed-enemy yard east of it (FS-BDRTJ R6, FS-THHST §H R34)
  dev_test_room: { width: 1800, height: 600 },
  // the dev cellar's two floors under the room (FS-JMQ16 §H R37)
  dev_cellar_1: { width: 900, height: 600 },
  dev_cellar_2: { width: 900, height: 600 },
};

const CAMERA_MARGIN = 120;
const POSITION_LERP = 0.3;
const NAME_GAP = 4;
/** The fallen state's depth, as it has always stood: the HUD's. */
const FALLEN_DEPTH = 1000;
/** The fallen line's size, as it has always been. */
const FALLEN_LINE_PX = 18;
/** The baked signpost a road's name hangs over, as at the hub's field gates. */
const SIGNPOST = "signpost";
/** A stilt hut's deck plank's width, and its posts' heads' side, in world px (FS-T1V3G §C R26). */
const STILT_PLANK = 12;
const STILT_POST = 10;
/** A wisp's slow bob over its point (FS-T1V3G §C R23): how far up and down, screen px, and how long one rise and fall takes. */
const WISP_BOB_PX = 5;
const WISP_BOB_MS = 3200;
/** A tomb's gold glint (FS-RSRDG §E R34): a few px of sparkle over the heap, twinkling on its own clock. */
const GLINT_RISE_PX = 10;
const GLINT_SIZE_PX = 3;
const GLINT_TWINKLE_MS = 2300;
/** How far off a boardwalk's edge the verges keep, world px: a verge piece's footprint (FS-T1V3G §C R31). */
const BOARDWALK_CLEAR = 14;
/**
 * What a door and stairs between field worlds are drawn with (FS-JMQ16 §H R33): the run's baked
 * door, standing open, and the tower's spiral stairs, stand-ins until each zone bakes its own (the
 * castle's grand stairs, FS-94CK3).
 */
const PASSAGE_ART: Record<Exclude<GateKind, "road">, { sheet: string; animation?: string }> = {
  door: { sheet: "door_x", animation: "open" },
  stairs: { sheet: "stairs_spiral" },
};
/** Every marker's dark outline in a field, so it reads on daylit ground (guideline "Daylit fields"). */
const FIELD_MARKER_STROKE = {
  stroke: toCss(FIELD_MARKER_OUTLINE.color),
  strokeThickness: FIELD_MARKER_OUTLINE.thickness,
};

/** A server wall's rect. */
function rectOfWall(wall: WallState): { x: number; y: number; width: number; height: number } {
  return { x: wall.position.x, y: wall.position.y, width: wall.width, height: wall.height };
}

/** A server wall as a keep-out: its rect and its dressing kind, if it names one (FS-X2F2H R73). */
function keepOutOfWall(wall: WallState): KeepOut {
  return { ...rectOfWall(wall), dressing: wall.dressing };
}

interface PlayerView {
  sprite: Phaser.GameObjects.Container;
  name: Phaser.GameObjects.Text;
  /** The title line under the name (FS-E1ZDG §K.41), stood with it; none before the pick. */
  title: NameplateTitle;
  pos: Point;
  target: Point;
  facing: Facing8;
  anim: CharacterAnimator;
  /** At 0 HP by the last state: drawn in the death pose, and snapped, not eased, when they rise. */
  fallen: boolean;
}

export class FieldScene extends Phaser.Scene {
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd?: Record<"up" | "down" | "left" | "right", Phaser.Input.Keyboard.Key>;
  /**
   * The last move this visit sent, which the field body walks; none yet at a start. The body may
   * be walking already: the server routes a move by the player's record, which the world left
   * moves here before the client hears of it, so that world's last move may walk the field body.
   * The first frame sends whatever the keys say.
   */
  private lastSent?: { vx: number; vy: number };

  private field: FieldId = "gentle_meadows";
  /**
   * Whether this start is an arrival (FS-PQ2TW R5–R8): decided once, at the world switch, and
   * handed over in the start data. A start with no verdict is no arrival. An arrival plays the
   * field's card from `create`; a return plays nothing.
   */
  private arrival = false;
  /** How this field is drawn, by its id (FS-X2F2H §Requirements 54). */
  private look: FieldLook = MEADOWS_LOOK;
  private size = FIELD_SIZE.gentle_meadows;
  /** Trees and the signpost, faded while they stand over the player (FS-2325V §C.5). */
  private occluders = new Occluders();
  /** A castle floor's partitions, standing up or cutting away round the player's cell (FS-94CK3 §Change: Owner review 2026-12-06). */
  private castleWalls?: CastleWalls;
  private art!: ArtLibrary;
  /**
   * The field's groups and its own player's spec look, decided at preload (FS-1J1CB R20); the
   * same set registered in create.
   */
  private artGroups?: SceneGroups;
  /** The player bodies' spec looks, fetched as the state carries them (FS-1J1CB §C R19, R21). */
  private looks?: SpecLooks;
  /** The Spellwardens' wards and the Shadow Rangers' glooms, one per body (FS-1J1CB §E). */
  private auras?: Auras;
  private lightMap?: LightMap;
  private views = new Map<string, PlayerView>();
  private selfEntityID: string | null = null;
  private followedSprite?: unknown;
  /**
   * The field's walls, every one, as its `world_entered` carried them: read from the store as the
   * scene starts, never from a state, which carries none (FS-JMQ16 §H R35b, §G R30d–R30e).
   */
  private walls: readonly WallState[] = [];
  /** Drawn once: a field's keep-out areas and gates never move. */
  private groundDrawn = false;
  /** The field's painted ground, kept so its huts' floors go on it once they are drawn. */
  private groundLayer?: GroundLayer;
  private obstaclesDrawn = false;
  /** The field's huts, drawn once from the arrival's walls; none in a field without one (FS-6J5F3 §C). */
  private huts?: TownBuildings;
  private hutsDrawn = false;
  /** The keep-outs' dressing and the verges, each piece where it stands: hidden by footprint while the player is in a hut. */
  private outdoors: Scenery[] = [];
  /** The wild edge's standing pieces, shown as the camera passes their chunks (FS-J08ZC §C R17); none indoors. */
  private wildChunks?: ChunkVisibility;
  /** A fen's wisps, each bobbing slowly over its point, never off it (FS-T1V3G §C R23); none under reduced motion. */
  private wisps: { sprite: Phaser.GameObjects.Sprite; y: number; phase: number }[] = [];
  /** A tomb's gold glints, each twinkling on its own phase (FS-RSRDG §E R34); held still under reduced motion. */
  private glints: { glint: Phaser.GameObjects.Graphics; phase: number }[] = [];
  /**
   * A tomb level's fixed lights, under its cap as their walls, containers, lore objects and gates
   * arrive (FS-RSRDG §E R34): made in `create` in a tomb, gone with the visit.
   */
  private levelLights?: LevelLights<LightSource>;
  /** Says, once per rect, that a hut's furnishing has no mirror entry and stands as a placeholder (§C R23: a hut has none). */
  private readonly warnUnmirrored = placeholderWarning();
  private gatesDrawn = false;
  /** The gate the player stands in, by their server-reported position (§Requirements 57; FS-JMQ16 §H R31). */
  private atGate?: GateState;
  /** A leave_field has been sent and its reply has not come (§Requirements 57). */
  private leavingField = false;
  /** The field's monsters and the player's fight with them (§Requirements 56). */
  private fight?: FieldCombat;
  /** A leave_hub has been sent from the menu and not answered yet (FS-G4VMQ R25). */
  private leavingHub = false;
  /** The player's own fall and its 3-2-1 (§Requirements 58). */
  private fallen = new FallenCountdown();
  /** The fallen state on screen: its panel, line, number and countdown bar (FS-B3NDZ R12). */
  private fallenView?: {
    panel: Phaser.GameObjects.Graphics;
    bar: Phaser.GameObjects.Graphics;
    barRect: Rect;
    line: Phaser.GameObjects.Text;
    seconds: Phaser.GameObjects.Text;
  };
  /**
   * The field's drop piles and the run's satchel they are taken through (§Requirements 56, 59): the
   * satchel the UI scene's, reached through the bridge (FS-TQZ5J § Change: Phase 3, R52, R53).
   */
  private piles?: FieldPiles;
  /** An engaged boss's target frame, the run's (FS-THHST §G R32): made in `create`, gone with the visit. */
  private bossFrame?: FieldBossFrame;
  /** The field's lore objects, read with E as lore lines (FS-6J5F3 §A): made in `create`, gone with the visit. */
  private lore?: FieldLoreObjects;
  /** The field's residents, drawn as the state sends them, and the card their talk rides (FS-6J5F3 §B). */
  private residents?: FieldResidentViews;
  /** The field's dormant props, shut or opened as the state says (FS-THHST §G R30): made in `create`, gone with the visit. */
  private dormantProps?: FieldDormantProps;
  /**
   * The field's minimap at the top of the top-right column (FS-P0HSP): built with the field's
   * first state, from the stage create wires; gone with the visit.
   */
  private minimap?: WorldMinimapController;
  /** What the field's minimap draws with: the scene's graphics, its canvas images and the camera's frames. */
  private minimapStage?: MinimapStage;
  /** The map mode icon's own stage, its glyph and hint (FS-56CKV §Change: Map mode icon): the scene's graphics and text. */
  private modeIconStage?: ModeIconStage;
  /**
   * This visit's charted ground (FS-P0HSP §D), the player's own, read at the first state for the
   * active character then, and when its map redraws and its browser write are due.
   */
  private charting?: FieldChartKeeper;
  /** Where this browser keeps charted ground (ADR-0078). */
  private readonly chartStore: FieldChartStore = browserFieldChartStore;
  /** The arrival's walls and the field's gates as last sent: what its map is built from with the chart. */
  private mapField: { walls: readonly WallState[]; gates: readonly GateState[] } = { walls: [], gates: [] };
  /** Where this browser keeps the minimap's mode, the run's key (FS-1SEF0 §A.4; FS-P0HSP §F.32). */
  private readonly minimapStore: MinimapModeStore = browserMinimapStore;
  /**
   * What the player's actions that can open or close a window, and the minimap's step, run through:
   * the game's UI bridge, to the UI scene's interface sounds (FS-TQZ5J R12, R22; FS-WDM0X S9). Its
   * game's, from create on, before anything that hears a player; until then, and in a game lent no
   * bridge, each action runs as it is. Nothing the game does on its own comes through here (S4).
   */
  private ui: WorldUi = NO_UI;
  /** The gameplay sound effects' player (FS-AND39 R16), made in `create`, for the world's own plays: the fight's hits and casts, a take. */
  private gameplaySounds?: GameplaySounds;
  /** The latest field state, for the ability bar's redraw as the lockout or the hold starts and ends. */
  private lastState?: ClientGameState;
  /** The player's server-reported position, for reaching a pile. */
  private selfAt?: Point;
  private unsubscribeState?: () => void;
  /**
   * The field's arrival card (FS-PQ2TW R37): the shared piece's, told once the field's first state
   * is drawn, and leaves as the card's one switch says, ash (FS-PQ2TW §Change: Ash R53). It lets
   * its own card go at a scene end.
   */
  private readonly arrivalCard = new ArrivalCard(this, cardLeaves(this, () => this.art));
  /**
   * The roll this client predicts on its own body (FS-7P736 R14), as the run's: while it stands, the body is
   * drawn where it says, then eases back to the server (ADR-0118: the roll works in every world but the town).
   */
  private readonly rolled = new RollPrediction();
  /** Who is drawn rolling, by entity id (FS-7P736 R15), and the in-code tumble over a sheet with no baked roll. */
  private readonly rollDraws = new RollBodies();
  private readonly tumble = new RollTumble();
  /**
   * The class book's world effects, from state (FS-X2CMM §I R47; ADR-0118): a witchlight's globe, halo and
   * pool on the field's light-map, a rune's ring, a draught's flask, as the run draws them.
   */
  private readonly bookEffects = new BookEffectSet<Phaser.GameObjects.Graphics>({
    layer: (id, kind, at) => {
      const g = this.add.graphics().setName(`book:${id}:${kind}`);
      if (kind === "ground") return g.setDepth(TRAIL_BED_DEPTH);
      if (kind === "body") return g.setDepth(worldDepth(at.x, at.y, 1));
      return g.setDepth(HALO_DEPTH).setBlendMode(Phaser.BlendModes.ADD);
    },
    light: (spec): BookEffectLight => this.lightMap?.addTransient(spec) ?? { ...spec, remove: () => undefined },
    cell: () => DUNGEON_CELL,
    reducedMotion: prefersReducedMotion(),
  });
  /**
   * The archers' hounds, from the state's book effects (FS-X2CMM §I R47; ADR-0118), a body that runs, bites and
   * falls, drawn by its own set as the run draws it. Made with the scene, its art the field's.
   */
  private hounds?: HoundSet;
  /** The class book's states on every body, from state (FS-X2CMM §I R47), each on its body's drawn feet. */
  private readonly bookStates = new BookStateMarks<Phaser.GameObjects.Graphics>({
    layer: (body, state, kind) => {
      const g = this.add.graphics().setName(`book:${body}:${state}:${kind}`);
      return kind === "ground" ? g.setDepth(TRAIL_BED_DEPTH) : g;
    },
    reducedMotion: prefersReducedMotion(),
  });
  /** The cast bar under the player's feet while their own `book.casting` is present (FS-X2CMM R43). */
  private readonly castBar = new CastBar({
    graphics: () => this.add.graphics().setScrollFactor(0).setDepth(MARKER_DEPTH.bar).setName("cast-bar"),
    roundel: (page) =>
      new PageRoundel({ scene: this, depth: MARKER_DEPTH.bar + 1, icon: PAGE_ICONS[page], size: PAGE_ROUNDEL_SIZE.castBar, name: page }),
  });
  /** Stops the cast bar hearing the main camera's frames. */
  private stopCastBar?: () => void;
  /** The interactables an armed interactable page may snap to, named once per state (`aimScene`). */
  private readonly aimCandidates = new AimCandidates();

  constructor() {
    super({ key: "FieldScene" });
  }

  /**
   * The field this start is for, from the start data: Phaser hands it to `init` and `create`,
   * never to `preload`, which loads this field's own creatures (FS-C4JWH §B R8). And whether it
   * is an arrival (FS-PQ2TW R8).
   */
  init(data?: { field?: FieldId; arrival?: boolean }): void {
    this.field = data?.field ?? "gentle_meadows";
    this.arrival = data?.arrival ?? false;
    // what the body walks is not known at a start: the first frame says (reported 2026-11-12)
    this.lastSent = undefined;
    // this arrival's walls, which its world_entered left in the store before this start (R35b)
    this.walls = useGameStore.getState().fieldWalls;
  }

  preload(): void {
    // the player's own spec look with the field's art, from the character read (FS-1J1CB R20)
    this.artGroups = withOwnLook(fieldArt(this.field), useGameStore.getState().getActiveCharacter(), cachedArt(this));
    preloadArt(this, this.artGroups, {
      bar: () => drawTorchBar(this),
      fadeIn: true,
    });
  }

  create(): void {
    // the world stands closer than the logical view, its HUD on a camera of its own at the logical
    // view; first, so whatever is laid out for the world camera sees its zoom (FS-ZAJMH § Change:
    // Closer world camera)
    zoomWorldView(this);
    // an arrival is dark before anything of the field is made: the world's fade-in opens on the
    // dark, and the field's name, known now, comes after its dark hold (FS-PQ2TW R11, R13)
    if (this.arrival) this.arrivalCard.play(placeCard({ world: "field", field: this.field }), { built: false });
    // the UI scene comes up over this world, and sleeps when it stops; the player's actions reach
    // its interface sounds from here on (FS-TQZ5J R3, R9, R12)
    this.ui = reportWorld(this, "field", this.worldSide());
    this.look = fieldLook(this.field);
    this.size = FIELD_SIZE[this.field] ?? FIELD_SIZE.gentle_meadows;
    const { width, height } = this.size;

    const camera = this.cameras.main;
    const bounds = projectedBounds(width, height, CAMERA_MARGIN);
    boundCamera(camera, bounds);

    ensureCharacterTextures(this);
    const groups = this.artGroups ?? fieldArt(this.field);
    this.art = registerArt(this, groups);
    this.looks = new SpecLooks(this.art, onDemandArt(this, this.art), containedBodies(this.views), groups);
    this.auras = new Auras(this, this.art, { reducedMotion: prefersReducedMotion() });
    // past the map's edge, pitch: an outdoor field's ground runs on over it, and it shows only where
    // something failed to draw; an interior's ground fades into it (FS-J08ZC §B R5, R7)
    camera.setBackgroundColor(BARROW_HEX.pitch);
    this.mountGameplaySounds();
    this.bindInput();

    // the field's own ambient: an outdoor field's daylight, an interior's tower dark, where the
    // torch the player carries is the light, as in a run; the vignette and dust stay, as in every
    // world (FS-X2F2H §Requirements 54; FS-JMQ16 §H R34; guideline "Lighting")
    this.lightMap = new LightMap(this, this.look.ambient);
    // a tomb's torch is smaller, its lights held under the level's cap (FS-RSRDG §E R34)
    this.lightMap.setTorchRadius(torchRadius(this.look));
    if (this.look.tomb) this.levelLights = new LevelLights(this.lightMap, TOMB_FIXED_LIGHT_CAP);
    createAtmosphere(this);
    // the Fen's low mist over its ground, under everything standing (FS-3QHQZ §Requirements 27; FS-T1V3G §C R23)
    if (this.look.mist) addMist(this, this.look.mist, worldSeed("field"));
    this.fight = fieldCombatOnScene(this, this.art, this.lightMap, {
      selfAnim: () => this.selfView()?.anim,
      selfAt: () => this.selfView()?.pos,
      bodyOf: (entityID) =>
        this.views.get(entityID)?.sprite.getByName("body") as Phaser.GameObjects.Sprite | undefined,
      takesPointer: (x, y, primary) => this.takesPointer(x, y, primary),
      // a press on the UI scene's chat window during a held world press (FS-TQZ5J § Change: Batch 6, R129)
      pressClaimed: (pointer) => this.ui.pressClaimed(pointer),
      // the lockout and the Shadow Shot hold are the bar's to show (FS-Q18Q3 R22, R23, R40)
      abilityChanged: () => this.showAbilityBar(),
      sounds: this.gameplaySounds,
      say: (line) => this.ui.lore({ world: "field", kind: "say", line }),
      // the field as an armed class book page reads it (FS-X2CMM R41; ADR-0118)
      aimScene: (cursor) => this.aimScene(cursor),
    });
    this.hounds = new HoundSet(phaserHoundStage(this, TRAIL_BED_DEPTH), this.art);
    this.createPiles();
    this.bossFrame = fieldBossFrameOnScene(this);
    this.lore = fieldLoreOnScene(this, this.art, this.lorePort());
    // its talk on the UI scene's dialogue card, as the town's (FS-6J5F3 §B R15, R16)
    this.residents = fieldResidentsOnScene(this, this.art, () => this.ui, questsPort(socketManager));
    this.dormantProps = fieldDormantPropsOnScene(this, this.art);
    this.bindHudKeys();
    this.bindTreeAbilityKey();
    this.bindMinimapKey();
    // Space rolls, as in a run (FS-7P736 R13; ADR-0118)
    bindRollKey(this.input.keyboard, () => this.roll());
    // the cast bar on the player's feet, set each frame once the camera is (FS-X2CMM R43)
    this.stopCastBar = afterFrameSetUp(this.cameras.main, (scroll) => this.drawCastBar(scroll));
    // the field's minimap, built with its first state (FS-P0HSP §A.1); as the overlay, held
    // against the screen from the main camera's frames (FS-1SEF0 §C.19)
    this.minimapStage = {
      graphics: () => this.add.graphics(),
      canvasImage: (...image) => canvasImage(this, ...image),
      frames: (listener) => afterFrameSetUp(this.cameras.main, listener),
    };
    // the map mode icon's, apart from the map's layers (FS-56CKV §Change: Map mode icon)
    this.modeIconStage = {
      graphics: () => this.add.graphics(),
      text: (words, style) => this.add.text(0, 0, words, style),
    };

    this.unsubscribeState = socketManager.onGameStateUpdate((state) => this.renderState(state));
    this.listen();
    // the chat window is the UI scene's, built as the field is reported (FS-TQZ5J § Change: Batch 6, R125)
    // T and the party panel are the UI scene's (FS-TQZ5J § Change: Phase 2: the party, R36)
    // party invites are the UI scene's: never hidden in a field, stacked clear of its chat window
    // (FS-NCC9J R24; FS-TQZ5J § Change: Phase 2: the party, R38; § Change: Batch 6, R132)
    // the HUD back to its anchors whenever the logical view changes (FS-ZAJMH R12, R13)
    relayoutOn(this, () => this.relayoutHud());

    // a stop, or the game's destroy mid-field (the page unmounts), which skips SHUTDOWN
    onSceneEnd(this, (end) => this.release(end));
  }

  /**
   * The gameplay effects' player (FS-AND39 R13, R16): on the interface effects' stage and the same kept
   * level, for the world's own plays. The coffer opens and the gear moves are the UI scene's, which
   * plays them (FS-TQZ5J § Change: Merge with main, 2026-11-14).
   */
  private mountGameplaySounds(): void {
    this.gameplaySounds = new GameplaySounds(sceneUiSoundStage(this), browserSfxStore);
  }

  /**
   * What the field reports with its name (FS-TQZ5J R9, R11): its windows as they are when read, a
   * resident's card while it is open (FS-6J5F3 R15, as the town's dialogue), and its answers to the UI
   * scene's requests. The corner row's presses come as these
   * (R14): Menu the menu's path, Inventory and Character I's and C's, Party T's, each under its own
   * refusals.
   */
  private worldSide(): WorldSide {
    return {
      windows: () => this.windows(),
      // a resident's card keeps the screen as the town's dialogue does: T, the gear overlay and the chat's
      // input turned away while it is open (FS-6J5F3 R18; FS-TQZ5J A2 R29)
      // the quest notices wait for its arrival card to leave (FS-VHYYH R57, owner 2026-12-11)
      blockers: () => ({ dialogue: this.talking, party: this.talking, gear: this.talking, chat: this.talking, arrival: this.arrivalCard.up }),
      // its invites stack above the UI scene's chat window (FS-NCC9J R24; FS-TQZ5J § Change: Batch 6, R132)
      invitesAboveChat: true,
      // the quest tracker stands under the minimap (FS-VHYYH §G, owner 2026-12-11)
      topRightBottom: () => this.minimap?.below(),
      // a field is never queued (FS-X2F2H R20): Change character, dimmed while it is asked
      facts: () => ({ ...NO_FACTS, leaving: this.leavingHub }),
      // the menu or a gear panel opening ends a Shadow Shot hold or an Arrow Rain aim (FS-JTNPR req 15;
      // FS-04EEA R38; FS-TQZ5J § Change: Phase 3, R53); the menu opens over no window, the gear overlay and
      // the party panel the UI scene's (FS-3EBCA R17)
      heardUi: (ui, was) => {
        // and the destroy confirm opening, which closes nothing (FS-DQ0VV R19)
        if ((ui.menuOpen && !was.menuOpen) || gearOpened(ui, was) || confirmOpened(ui, was)) this.fight?.cancelAim();
        // an armed page lives while the book is open and nothing opens over it: the book closing or the menu
        // or a gear panel opening disarms (FS-X2CMM R41)
        if (!ui.book || (ui.menuOpen && !was.menuOpen) || gearOpened(ui, was)) this.fight?.disarm();
      },
      answer: answering({
        // a resident's card: Esc's step is its dismiss, and a row picked by the pointer or its key (FS-TQZ5J
        // R17, A2 R30)
        close: { dialogue: () => this.residents?.dismiss() },
        pickDialogue: (id) => this.residents?.pick(id),
        changeCharacter: () => this.changeCharacter(),
        // the gear overlay's wear and take off, sent as the run sends them (§ Change: Phase 3, R54)
        equip: (item) => socketManager.sendMessage(ActionType.Equip, { item_entity_id: item }),
        unequip: (item) => socketManager.sendMessage(ActionType.Unequip, { item_entity_id: item }),
        // a take from the satchel: sent by the piles, and held in the bag while pending
        // it sounds only once sent: a reserved pile's refusal is its words alone (FS-AND39 R7)
        take: (item) => {
          if (!this.piles?.loot(item)) return;
          this.gameplaySounds?.play("item_pickup");
          this.ui.gear({ kind: "taken", item });
        },
        // the destroy confirm's Destroy on a bag item, as the run sends it: a field destroys too, the owner's
        // override of FS-DQ0VV R36 (2026-12-02); the gear holds it faint until a state without it or the reply
        destroy: (item) => socketManager.sendMessage(ActionType.DestroyItem, { item_entity_id: item }),
        // the class book asks, the field casts (FS-X2CMM R40, R44a; ADR-0085 Decision 1; ADR-0118): a ready
        // page arms or casts at once; Esc's first step while one is armed disarms it, nothing else
        page: (page) => this.pressPage(page),
        disarm: () => void this.fight?.disarm(),
      }),
    };
  }

  /**
   * Whether the UI scene owns the screen: its menu slot filled (FS-TQZ5J R10), or the destroy confirm open
   * (FS-DQ0VV R18). Every guard that read the field's own menu reads this.
   */
  private get uiOwnsScreen(): boolean {
    return screenOwned(this.ui.ui);
  }

  /** A resident's card is open: movement, attacks, abilities and E are held (FS-6J5F3 §B R18). */
  private get talking(): boolean {
    return this.residents?.talking ?? false;
  }

  /**
   * Which of the field's windows are open now, as its report to the UI bridge reads them (FS-TQZ5J R9;
   * FS-WDM0X S8): a field has no letter panel; Inventory and Character are the UI scene's (§ Change:
   * Phase 3, R55).
   */
  private windows(): WorldWindows {
    return { letter: false };
  }

  /**
   * The logical view changed (FS-ZAJMH R13): what keeps to the right or the centre goes back to
   * its anchor, open panels included. The bars, the chat window and the party frames
   * keep to the left and the bottom, which a width change does not move; the gear overlay follows
   * Phaser's resize itself.
   */
  private relayoutHud(): void {
    this.arrivalCard.relayout();
    this.bossFrame?.relayout();
    this.minimap?.place();
    if (this.fallenView) {
      this.showFallen();
      this.drainFallen(this.time.now);
    }
  }

  /** The field's answer to leaving: a refusal keeps the player here and says why. */
  private listen(): void {
    // leaving for the roster from the menu (FS-G4VMQ § Change C3): the scene switches on the
    // server's world_left; a refusal keeps the player here and says why in passing
    socketManager.on("world_left", () => {
      if (!this.leavingHub) return;
      this.leavingHub = false;
      // the quests are the character's (FS-VHYYH R19): the roster may choose another
      useQuestStore.getState().clear();
      this.scene.start("MainMenuScene");
    });
    socketManager.onError(ActionType.LeaveHub, (info) => {
      if (!this.leavingHub) return;
      this.leavingHub = false;
      // Change character comes back on the menu (FS-TQZ5J R9)
      this.ui.changed();
      this.notice(info.message ?? "The field will not let you go yet. Ask again.");
    });
    socketManager.onError(ActionType.LeaveField, (info) => {
      if (!this.leavingField) return;
      this.leavingField = false;
      this.notice(fieldRefusalCopy(ActionType.LeaveField, info.reason));
    });
    // a refused pickup: a pile still held for its killer says so (§Requirements 33, 60)
    // a lore object's reading, or a reading out of reach, is a lore line (FS-6J5F3 §A R8)
    socketManager.on(ActionType.Interact, (reply: InteractReply | undefined) => {
      if (reply && this.lore?.replied(reply)) return;
      if (reply?.success === false) this.piles?.refused(reply.reason);
    });
    // a page refused by the world it works on is answered on the cast's reply with its reason, in the client's
    // words, as in a run: a field's Recall by a mage in no party among them (FS-4EC7Z §F R27; ADR-0118)
    socketManager.on("cast_skill", (reply: InteractReply | undefined) => {
      const notice = reply ? encounterReplyNotice(reply) : null;
      if (notice) this.notice(notice.text);
    });
    // a destroy answered (FS-DQ0VV R31): to the gear, for the item the reply names, which draws a refused
    // item as before, with no notice; a reply naming no item answers none (amended 2026-12-02, review S1)
    socketManager.on(ActionType.DestroyItem, (reply: DestroyItemReply | undefined) => {
      const item = reply?.item_entity_id;
      if (item) this.ui.gear({ kind: "destroyAnswered", item, success: reply.success === true });
    });
  }

  /**
   * The field's drop piles (§Requirements 56, 59): the run's heap texture and the run's satchel,
   * composed, never copied. A Forest clearing chest is the run's chest, opened through the same
   * satchel (FS-3QHQZ §Requirements 19), and so is a clearing sack, drawn as itself (FS-1D6BX
   * §Requirements 13). E reaches for the nearest pile, chest or sack, F takes its first item, a
   * click on the open satchel takes that one.
   */
  private createPiles(): void {
    if (!this.textures.exists(DROP_PILE.texture)) {
      const g = this.make.graphics({});
      paintDropPile(g);
      g.generateTexture(DROP_PILE.texture, DROP_PILE.width, DROP_PILE.height);
      g.destroy();
    }
    // the run's chest placeholders, should the baked chest sheet be missing (FS-3QHQZ §Requirements 19)
    for (const frame of ["closed", "open"] as const) {
      if (this.textures.exists(CHEST.placeholder[frame])) continue;
      const g = this.make.graphics({});
      paintChest(g, frame);
      g.generateTexture(CHEST.placeholder[frame], CHEST.width, CHEST.height);
      g.destroy();
    }
    // and the run's sack placeholders, until the baked sack sheet lands (FS-1D6BX §Requirements 17)
    for (const frame of ["closed", "open"] as const) {
      if (this.textures.exists(SACK.placeholder[frame])) continue;
      const g = this.make.graphics({});
      paintSack(g, frame);
      g.generateTexture(SACK.placeholder[frame], SACK.width, SACK.height);
      g.destroy();
    }
    // the run's satchel, the UI scene's: its take pre-checked by its gear's bag, sent here as `take`
    // (FS-TQZ5J § Change: Phase 3, R52–R54)
    const satchel = worldContainer(() => this.ui);
    this.piles = new FieldPiles(
      {
        place: (at) => {
          const sprite = this.add.sprite(0, 0, DROP_PILE.texture).setOrigin(DROP_PILE.origin.x, DROP_PILE.origin.y);
          standAt(sprite, at);
          return sprite;
        },
        // a clearing chest, its frame shown as the run shows a coffer's, from is_open each state
        placeChest: (at) => {
          const sprite = this.add.sprite(0, 0, CHEST.placeholder.closed);
          return {
            show: (isOpen) => {
              const frame = chestFrame(isOpen);
              showState(sprite, this.art, CHEST.sheet, frame, CHEST.placeholder[frame]);
              standAt(sprite, at);
            },
            destroy: () => sprite.destroy(),
          };
        },
        // a clearing sack, drawn as the run draws one: a chest in all but its look (FS-1D6BX R13); in a
        // tomb, a burial urn, closed until opened (FS-RSRDG §E R38)
        placeSack: (at) => {
          const sprite = this.add.sprite(0, 0, SACK.placeholder.closed);
          const sheet = this.look.sack ?? SACK.sheet;
          return {
            show: (isOpen) => {
              const frame = sackFrame(isOpen);
              showState(sprite, this.art, sheet, frame, SACK.placeholder[frame]);
              standAt(sprite, at);
            },
            destroy: () => sprite.destroy(),
          };
        },
        // a tomb's personal container drawn as the dressing it stands in place of: the burial urn,
        // closed until opened, or the open sarcophagus; dimmed while spent (FS-RSRDG §Change: Tomb loot
        // 2026-12-06 TL9)
        placePersonal: (at, kind) => {
          const sprite = this.add.sprite(0, 0, personalLook(kind, false, false).fallback);
          return {
            show: (isOpen, spent) => {
              const look = personalLook(kind, isOpen, spent ?? false);
              showState(sprite, this.art, look.sheet, look.frame, look.fallback);
              sprite.setAlpha(look.alpha);
              standAt(sprite, at);
            },
            destroy: () => sprite.destroy(),
          };
        },
      },
      satchel,
      {
        notice: (text) => this.notice(text),
        send: (action, payload) => socketManager.sendMessage(action, payload),
      },
    );
  }

  /**
   * The lore objects' sends, and their lines said through the UI scene's lore slot as the run says
   * its own, never a HUD notice (FS-6J5F3 §A R8).
   */
  private lorePort(): LorePort {
    return {
      send: (action, payload) => socketManager.sendMessage(action, payload),
      say: (line) => this.ui.lore({ world: "field", kind: "say", line }),
    };
  }

  /**
   * Out of the field for the roster (FS-G4VMQ § Change C3, R25): one leave_hub, which the server
   * takes from a field (FS-X2F2H R18), and nothing more until it is answered.
   */
  private changeCharacter(): void {
    if (this.leavingHub) return;
    this.leavingHub = true;
    socketManager.sendMessage(ActionType.LeaveHub, {});
  }

  /**
   * The field's E: reaching for a pile, chest, sack or lore object, unless the UI scene's open inventory holds it (its
   * E equips or unequips there). I, B, C, Q and F are the UI scene's, with the overlay and the satchel
   * (FS-TQZ5J § Change: Phase 3, R56), as Esc and the ESC menu's keys are (R17, R18): the field binds
   * none of them.
   */
  private bindHudKeys(): void {
    this.input.keyboard?.on("keydown-E", () => {
      // held while a resident's card is open: its own keys answer it (FS-6J5F3 §B R18)
      if (this.uiOwnsScreen || this.ui.ui.inventory || this.talking) return;
      // a draught on the ground, drunk by interacting with it, as in a run (FS-X2CMM R27; ADR-0118)
      const draught = this.selfAt && !this.fallen.isDown() ? this.bookEffects.nearbyDraught(this.selfAt) : null;
      if (draught) {
        socketManager.sendMessage(ActionType.Interact, { entity_id: draught });
        return;
      }
      // the nearest of piles, chests, sacks, lore objects and residents in reach (FS-6J5F3 §A R7, §B R15)
      if (this.selfAt && !this.fallen.isDown())
        reachInField(this.selfAt, { piles: this.piles, lore: this.lore, residents: this.residents });
      // a resident's card opening ends an aim already held, as the menu's does: nothing casts behind it (§B R18)
      if (this.talking) this.fight?.cancelAim();
    });
    this.input.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      // the map is laid out in logical units; Phaser's pointer.x/y are backing px (FS-ZAJMH R15)
      const at = viewport.toLogical(pointer);
      // the map mode icon lit under the pointer, unless a panel or a UI piece lies over it (FS-56CKV
      // §Change: Map mode icon, D7; FS-TQZ5J § Change: Phase 2: the party, R41)
      if (this.ui.overUi) this.minimap?.pointerOut();
      else this.minimap?.pointerMove(at.x, at.y);
    });
    this.input.on("gameout", () => this.minimap?.pointerOut());
  }

  /**
   * Key 3, the tree ability's cast at the world point under the cursor (FS-04EEA R35, R36), as the run binds
   * it: held back while the UI scene's menu reads it as its third row, chat types or a gear panel is open; a
   * fallen player sends nothing (`FieldCombat.treeAbility`). Letting go of it casts an archer's Arrow Rain aim
   * at the cursor, or only cancels it while the UI scene holds the key back (FS-04EEA R38).
   */
  private bindTreeAbilityKey(): void {
    // held while a resident's card is open, pressed or let go: a let-go then only cancels (FS-6J5F3 §B R18)
    bindTreeAbilityKey(this.input.keyboard, () => this.ui.ui, (repeat) => {
      if (!this.talking) this.fight?.treeAbility(cursorWorldOf(this), repeat);
    }, {
      release: () => {
        if (this.talking) this.fight?.cancelAim();
        else this.fight?.releaseTreeAbility(cursorWorldOf(this));
      },
      cancel: () => this.fight?.cancelAim(),
    });
  }

  /**
   * A press on the map mode icon is M's: never an attack, a cast or a Shadow Shot hold. A press on the chat
   * window, over the overlay's panels or on the open satchel is the UI scene's and never reaches the field
   * (FS-TQZ5J § Change: Phase 3, R59; § Change: Batch 6, R129); one in the overlay's clear middle band
   * attacks as with it closed (FS-HRH2J R8).
   */
  private takesPointer(x: number, y: number, primary: boolean): boolean {
    // the open menu's rows take their own presses; nothing in the world answers one (FS-G4VMQ R5),
    // nor the map mode icon, whose guards the menu is one of; nor while a resident's card is open, which
    // holds attacks and abilities (FS-6J5F3 §B R18)
    if (this.uiOwnsScreen || this.talking) return true;
    // a press on the map mode icon is M's, never an attack or a cast (FS-56CKV §Change: Map mode icon, D6)
    return this.minimap?.pointerDown(x, y, primary) ?? false;
  }

  /**
   * Everything one visit made is let go: Phaser reuses the scene instance for the next. On the
   * game's destroy the scene's plugins are already gone and are asked nothing (`SceneEnd`).
   */
  private release(end: SceneEnd): void {
    this.unsubscribeState?.();
    socketManager.offError(ActionType.LeaveField);
    socketManager.off(ActionType.Interact);
    socketManager.off(ActionType.DestroyItem);
    socketManager.off("cast_skill");
    // the roll and the class book's effects, states and cast bar go with the visit (ADR-0118)
    this.rolled.clear();
    this.rollDraws.clear();
    this.bookEffects.forget();
    this.hounds?.forget();
    this.hounds = undefined;
    this.bookStates.forget();
    this.stopCastBar?.();
    this.stopCastBar = undefined;
    this.castBar.forget();
    socketManager.off("world_left");
    socketManager.offError(ActionType.LeaveHub);
    this.leavingHub = false;
    this.piles?.release();
    this.piles = undefined;
    this.bossFrame = undefined;
    this.lore?.release();
    this.lore = undefined;
    // leaving the world closes a resident's card (FS-6J5F3 §B R18)
    this.residents?.release();
    this.residents = undefined;
    this.dormantProps?.release();
    this.dormantProps = undefined;
    // what was charted since the last write, kept as the scene ends (FS-P0HSP §D.25)
    this.charting?.saveLast();
    this.minimap?.destroy();
    this.minimap = undefined;
    this.minimapStage = undefined;
    this.modeIconStage = undefined;
    this.charting = undefined;
    this.mapField = { walls: [], gates: [] };
    this.walls = [];
    this.lastState = undefined;
    this.selfAt = undefined;
    this.views.clear();
    this.auras?.clear();
    this.auras = undefined;
    this.selfEntityID = null;
    this.followedSprite = undefined;
    this.groundDrawn = false;
    this.groundLayer = undefined;
    // the display list took the wild edge's sprites; the next visit plans its own (FS-J08ZC §C R11)
    this.wildChunks?.clear();
    this.wildChunks = undefined;
    this.obstaclesDrawn = false;
    // the blackout and the silhouette go with the visit; the display list took the drawn parts
    this.huts?.view.destroy();
    this.huts = undefined;
    this.hutsDrawn = false;
    this.outdoors = [];
    this.wisps = [];
    this.glints = [];
    this.levelLights = undefined;
    this.gatesDrawn = false;
    this.occluders.clear();
    this.castleWalls = undefined;
    this.atGate = undefined;
    this.leavingField = false;
    this.fallen.reset();
    this.hideFallen();
    this.fight?.release();
    this.fight = undefined;
    this.lightMap = undefined;
    // a destroyed game took its input manager, the cursor and the captures with it
    if (end === "shutdown") this.handBackInput();
  }

  /** What the visit left on the game's input, which Phaser keeps across stops (`SceneEnd`). */
  private handBackInput(): void {
    // the fight's strike-mark is the field's; the hand stays, for the menus wear it too
    // (FS-KYPQ9 § Change: The pressed hand, and the hand on the menus, P7)
    findPointerLook(this)?.base("hand");
    releaseCaptures(this.input.keyboard, [
      ...Object.values(this.cursors ?? {}),
      ...Object.values(this.wasd ?? {}),
    ]);
  }

  update(time: number, delta: number): void {
    this.sendMovementIntent();
    this.drawFieldMap();
    // the charted ground kept in this browser, as often as its keeper says (FS-P0HSP §D.25)
    this.charting?.save(this.time.now);
    this.fight?.update(delta);
    this.hounds?.update(delta);
    // an engaged boss's frame, of the monsters shown; the arrival card holds the top centre (FS-THHST §G R32)
    this.bossFrame?.update(delta, this.lastState, this.fight?.monsters.targetable() ?? [], this.arrivalCard.up);
    this.drainFallen(this.time.now);
    for (const [id, view] of this.views) {
      // a predicted roll draws the own body where it says (FS-7P736 R14), and the ease takes it back after
      const predicted = id === this.selfEntityID ? this.rolled.at(this.time.now) : null;
      view.pos.x = predicted ? predicted.x : Phaser.Math.Linear(view.pos.x, view.target.x, POSITION_LERP);
      view.pos.y = predicted ? predicted.y : Phaser.Math.Linear(view.pos.y, view.target.y, POSITION_LERP);
      standAt(view.sprite, view.pos, 1);
      // afloat draws the body raised a little over its feet (FS-X2CMM R47)
      view.sprite.y -= this.bookStates.lift(id, time, view.anim.crown);
      const body = view.sprite.getByName("body") as Phaser.GameObjects.Sprite | null;
      // a layered figure's head on the body's frame (FS-4X983 R19)
      const head = (view.sprite.getByName("head") as Phaser.GameObjects.Sprite | null) ?? undefined;
      // rolling plays the class's baked roll, else its stride under the in-code tumble (FS-7P736 R15)
      const rolling = this.rollDraws.at(id, this.time.now);
      view.anim.roll(rolling?.dir, this.time.now);
      if (view.anim.baked && body) view.anim.show(body, view.anim.step(view.pos, time, delta, view.fallen), head);
      this.tumbleView(body, head, rolling && !view.anim.rolls && !view.fallen ? rolling : null, view.anim);
      const s = worldToScreen(view.pos.x, view.pos.y);
      view.name.setPosition(s.x, s.y - this.standingHeight(body) - NAME_GAP);
      view.title.stand(view.name);
    }
    this.followBook(time);
    this.showHuts();
    this.bobWisps(time);
    this.twinkleGlints(time);
    this.followAuras(time);
    // the residents idle, the one spoken to turned to the player (FS-6J5F3 §B R14)
    this.residents?.frame(time, delta, this.selfView()?.pos);
    // the torch rides with the player as in every world: faint in daylight, the light in an interior
    const self = this.selfEntityID ? this.views.get(this.selfEntityID) : undefined;
    this.lightMap?.carry(self ? { x: self.sprite.x, y: self.sprite.y } : null);
    this.lightMap?.update(time);
    this.followMapOverlay();
    // the wild edge near the camera shown, the rest hidden (FS-J08ZC §C R17)
    this.wildChunks?.update(viewRect(this.cameras.main));
    const selfBody = self?.sprite.getByName("body") as Phaser.GameObjects.Sprite | null | undefined;
    this.castleWalls?.follow(self?.pos, delta);
    this.occluders.update(
      self && selfBody ? { bounds: selfBody.getBounds(), depth: self.sprite.depth } : null,
      delta,
    );
  }

  /** Every body's aura on the feet just drawn; none from the fall to the rising (FS-1J1CB R35). */
  private followAuras(time: number): void {
    if (!this.auras) return;
    for (const [id, view] of this.views)
      this.auras.follow(id, view.sprite.visible && !view.fallen ? view.pos : null, view.anim.crown, time);
  }

  private bindInput(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) return;
    this.cursors = keyboard.createCursorKeys();
    this.wasd = {
      up: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      down: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      left: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      right: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
    };
  }

  /** Velocity, sent only when it changes, and always on a visit's first frame ({@link lastSent}). */
  private sendMovementIntent(): void {
    if (!this.cursors || !this.wasd) return;
    // the fallen do not walk; the server would refuse it
    if (this.fallen.isDown()) return;
    const { vx, vy } = this.heldStride();
    if (vx === this.lastSent?.vx && vy === this.lastSent?.vy) return;
    this.lastSent = { vx, vy };
    socketManager.sendMessage(ActionType.Move, { vx, vy });
  }

  /**
   * The stride the movement keys ask for, -1, 0 or 1 on each axis: what `move` sends, and the way a roll goes
   * (FS-7P736 R13). The keys read released while an archer draws a Shadow Shot (FS-JTNPR req 9), and while the
   * ESC menu owns them (FS-G4VMQ R5), and while a resident's card is open (FS-6J5F3 §B R18): a stride it
   * interrupts stops.
   */
  private heldStride(): { vx: number; vy: number } {
    if (!this.cursors || !this.wasd) return { vx: 0, vy: 0 };
    if (this.fight?.aiming === true || this.uiOwnsScreen || this.talking) return { vx: 0, vy: 0 };
    const left = this.cursors.left.isDown || this.wasd.left.isDown;
    const right = this.cursors.right.isDown || this.wasd.right.isDown;
    const up = this.cursors.up.isDown || this.wasd.up.isDown;
    const down = this.cursors.down.isDown || this.wasd.down.isDown;
    return { vx: (right ? 1 : 0) - (left ? 1 : 0), vy: (down ? 1 : 0) - (up ? 1 : 0) };
  }

  /**
   * Space (FS-7P736 R13, R14; ADR-0118): a roll the client judges allowed goes up as `roll`, the held keys'
   * way else the facing, and is started on the own body at once, swept as the server sweeps it against the
   * field's walls and its edge. The cooldown is the wire's alone. Nothing while an archer draws a Shadow Shot
   * or a resident's card is open.
   */
  private roll(): void {
    const me = this.lastState?.current_player;
    const self = this.selfView();
    const now = this.time.now;
    const gate = { spectating: false, predicting: this.rolled.inFlight(now), ui: this.ui.ui };
    if (!self || !this.selfEntityID || this.talking || this.fight?.aiming || !rollAllowed(me, gate)) return;
    const facing = self.anim.baked ? self.anim.facing : self.facing;
    const dir = rollDirection(this.heldStride(), facing);
    socketManager.sendMessage(ActionType.Roll, dir);
    const length = Math.hypot(dir.dir_x, dir.dir_y);
    const unit = { x: dir.dir_x / length, y: dir.dir_y / length };
    // swept from where the server last put the body, the roll's real start; drawn from where it is drawn
    const end = rollReach(self.target, unit, undefined, this.rollBlockers());
    const reach = Math.hypot(end.x - self.target.x, end.y - self.target.y);
    this.rolled.start(self.pos, unit, reach, now);
    // drawn rolling at once, with the scuff where the drawn body pushes off (R15)
    if (this.rollDraws.start(this.selfEntityID, unit, now)) this.fight?.rollDust(this.selfEntityID, self.pos, unit);
  }

  /** What stops a roll in a field (FS-7P736 R4): its walls, and its edge as four walls just outside it. */
  private rollBlockers(): { x: number; y: number; width: number; height: number }[] {
    const { width, height } = this.size;
    const far = 1000;
    return [
      ...this.walls.map(rectOfWall),
      { x: -far, y: -far, width: width + 2 * far, height: far },
      { x: -far, y: height, width: width + 2 * far, height: far },
      { x: -far, y: 0, width: far, height },
      { x: width, y: 0, width: far, height },
    ];
  }

  /**
   * The in-code tumble on a view's body and its layered head this frame, or none (FS-7P736 R15): over a sheet
   * with no baked roll, the placeholder's too, so the roll never waits on art.
   */
  private tumbleView(
    body: Phaser.GameObjects.Sprite | null,
    head: Phaser.GameObjects.Sprite | undefined,
    roll: ReturnType<RollBodies["at"]>,
    anim: CharacterAnimator,
  ): void {
    const middle = tumbleMiddle(anim.baked, anim.crown);
    if (body) this.tumble.apply(body, roll, middle);
    if (head) this.tumble.apply(head, roll, middle);
  }

  /** A body's height as it stands, the tumble taken off: where its name goes, held still over a roll. */
  private standingHeight(body: Phaser.GameObjects.Sprite | null): number {
    if (!body) return 60;
    const stood = this.tumble.standing(body);
    return stood === body ? body.displayHeight : body.height * Math.abs(stood.scaleY);
  }

  /**
   * The class book and the roll from this state (ADR-0118), as the run reads them: the server's answer to a
   * predicted roll, the own cast bar, the book's world effects and every body's book states and roll.
   */
  private syncBookAndRolls(state: ClientGameState): void {
    const me = state.current_player;
    const now = this.time.now;
    this.rolled.hear(me);
    this.castBar.hear(me?.book?.casting, now);
    this.bookEffects.sync(state.book_effects, now);
    // the archers' hounds, which run, bite and fall (FS-X2CMM §I R47)
    this.hounds?.sync(state.book_effects);
    const states: (readonly [string, BookTimedState[] | undefined])[] = (state.other_players ?? []).map(
      (p) => [p.entity_id, p.book_states] as const,
    );
    const rolls: (readonly [string, RollState | undefined])[] = (state.other_players ?? []).map(
      (p) => [p.entity_id, p.roll] as const,
    );
    if (me) {
      states.push([me.entity_id, me.book_states]);
      rolls.push([me.entity_id, me.roll]);
    }
    this.bookStates.sync(states, now);
    for (const { id, dir } of this.rollDraws.sync(rolls, now)) {
      const at = this.views.get(id)?.pos;
      if (at) this.fight?.rollDust(id, at, dir);
    }
  }

  /** Each frame: the book's effects breathe and every body's book states ride on its drawn feet (FS-X2CMM R47). */
  private followBook(time: number): void {
    this.bookEffects.frame(time);
    for (const [id, view] of this.views) this.bookStates.follow(id, view.sprite.visible && !view.fallen ? view.pos : null, view.anim.crown, time);
  }

  /** The cast bar this frame (FS-X2CMM R43), under the player's drawn feet, in logical px. */
  private drawCastBar(scroll: Point): void {
    const self = this.selfView();
    if (!self) return;
    const feet = worldToScreen(self.pos.x, self.pos.y);
    this.castBar.frame({ x: feet.x - scroll.x, y: feet.y - scroll.y }, this.time.now);
  }

  /**
   * A ready page pressed in the class book (FS-X2CMM R40, R44a; ADR-0118): armed, or cast at once, while this
   * player stands in the field, no resident's card open and the menu shut; otherwise nothing.
   */
  private pressPage(page: PageId): void {
    if (this.uiOwnsScreen || this.talking || this.fallen.isDown()) return;
    this.fight?.pressPage(page);
  }

  /**
   * The field as an armed page reads it (FS-X2CMM R41): the player's drawn feet, the world point `cursor`, the
   * dungeon's cell (a field has none), every standing player where they are drawn (the player among them, by
   * the id the server knows them by, §C R15), the last state's interactables, and the walkable ground: inside
   * the field and in no wall, as the server judges a ground page's point there.
   */
  private aimScene(cursor: Point): AimScene {
    const state = this.lastState;
    const self = this.selfView();
    const me = state?.current_player;
    const allies: AimBody[] = me && !isFallen(me) ? [{ id: me.id, at: self?.pos ?? me.position, self: true }] : [];
    for (const other of state?.other_players ?? []) {
      if (!isFallen(other)) allies.push({ id: other.id, at: this.views.get(other.entity_id)?.pos ?? other.position });
    }
    const candidates = this.aimCandidates;
    const { width, height } = this.size;
    const walls = this.walls;
    return {
      from: self?.pos ?? me?.position ?? cursor,
      cursor,
      cell: DUNGEON_CELL,
      allies,
      get interactables() {
        return candidates.of(state, DUNGEON_CELL);
      },
      walkable: (p) =>
        p.x >= 0 &&
        p.y >= 0 &&
        p.x < width &&
        p.y < height &&
        !walls.some((w) => p.x >= w.position.x && p.x < w.position.x + w.width && p.y >= w.position.y && p.y < w.position.y + w.height),
    };
  }

  private renderState(state: ClientGameState): void {
    // a field never draws another world's state (FS-X2F2H §Requirements 55)
    if (state.world_type !== "field") return;

    const present = new Set<string>();
    if (state.current_player) {
      this.placePlayer(state.current_player, true);
      present.add(state.current_player.entity_id);
      this.selfEntityID = state.current_player.entity_id;
      const self = this.views.get(this.selfEntityID);
      if (self) this.keepCameraOn(self.sprite);
      this.followEntrance(state.current_player.position, state.gates ?? []);
      this.followFall(state.current_player);
      // the player's own bar, fallen or not: experience is kept either way (FS-77DVN §C.13, §C.14)
      // the UI scene's level bar, along the bottom middle (FS-77DVN §A; FS-TQZ5J § Change: Batch 5, R68)
      const progress = progressOf(state.current_player);
      if (progress) this.ui.hud({ world: "field", kind: "progress", progress });
    }

    this.drawGround(state.gates ?? [], this.walls);
    this.drawObstacles(state);
    this.drawHuts();
    this.drawGates(state.gates ?? []);

    for (const other of state.other_players ?? []) {
      this.placePlayer(other, false);
      present.add(other.entity_id);
    }

    for (const [entityID, view] of this.views) {
      if (present.has(entityID)) continue;
      view.sprite.destroy();
      view.name.destroy();
      view.title.destroy();
      this.views.delete(entityID);
      this.looks?.forget(entityID);
      this.auras?.forget(entityID);
    }

    // the field's monsters, projectiles and struck players, once the bodies stand
    this.fight?.sync(state);
    // the class book's effects, states and cast bar, and every body's roll (ADR-0118)
    this.syncBookAndRolls(state);

    // the field's piles, each as faint as its reservation for me says (§Requirements 59)
    const me = state.current_player;
    this.selfAt = me ? { x: me.position.x, y: me.position.y } : undefined;
    // the overlay's bag, slots and stats panel, from this state (FS-HRH2J R24, R30): the UI scene's
    // (FS-TQZ5J § Change: Phase 3, R52)
    if (me) this.ui.gear({ kind: "seen", carried: me, character: me });
    this.ui.gear({ kind: "level", level: me?.level });
    this.piles?.sync(state.containers ?? [], me?.id, this.selfAt);
    if (this.selfAt) this.piles?.follow(this.selfAt);
    // the field's lore objects, as this state sends them (FS-6J5F3 §A R6, R10)
    this.lore?.sync(state.seal_pieces ?? []);
    // in a tomb, each coffer and lore object in its faint pool as it arrives (FS-RSRDG §E R34)
    this.poolInteractables(state);
    // and its residents, a card open on one no longer sent closed; a hit or a fall closes it (§B R18, §F R38)
    this.residents?.sync(state.npcs ?? []);
    if (me?.current_health !== undefined) this.residents?.follow({ health: me.current_health, fallen: isFallen(me) });
    // the field's sarcophagi, shut while a dormant monster lies in one (FS-THHST §G R30)
    this.dormantProps?.sync(state.dormant_props ?? []);

    this.lastState = state;
    this.showClassHud(state);
    // the party frames are the UI scene's: this state's players, as plain data (FS-R82NV R34, R35;
    // FS-TQZ5J § Change: Phase 2: the party, R38)
    this.ui.partySeen(state);
    this.showFieldMap(state);
    // the field is drawn: an arrival's dark lifts off it (FS-PQ2TW R12)
    this.arrivalCard.built();
  }

  /**
   * The field's minimap from this state (FS-P0HSP §B, §D, §E): built with the field's first state;
   * the ground round the local player charted, alive or fallen, never round a party member's; the
   * map drawn at once the first time and after at most every `FIELD_CHART.redraw` while new
   * ground is charted ({@link drawFieldMap}); the party's dots on every state.
   */
  private showFieldMap(state: ClientGameState): void {
    if (!this.minimap) {
      if (!this.minimapStage) return;
      this.minimap = new WorldMinimapController({
        stage: this.minimapStage,
        world: this.size,
        store: this.minimapStore,
        renderScale: () => viewport.renderScale,
        // a press on its map mode icon is M's, under M's guards in a field (FS-56CKV §Change: Map mode icon, D6)
        icon: this.modeIconStage && { stage: this.modeIconStage, blocked: () => this.minimapKeysOwned() },
        // the field's name on it, as its arrival card titles it (FS-56CKV §Change: Map name, E1)
        name: minimapPlaceName({ world: "field", field: this.field }),
        // only M and the icon step it, both the player's (FS-WDM0X S7)
        stepped: () => this.ui.play("map_mode_switch"),
      });
      // this character's ground in this field, as this browser kept it (FS-P0HSP §D.25)
      const owner = useGameStore.getState().activeCharacterId;
      this.charting = new FieldChartKeeper(this.chartStore, owner, this.field, this.size, this.time.now);
    }
    const me = state.current_player;
    if (me) this.charting?.chart.chartAround(me.position);
    this.mapField = { walls: this.walls, gates: state.gates ?? this.mapField.gates };
    this.drawFieldMap();
    this.charting?.save(this.time.now);
    this.minimap.party(state, usePartyStore.getState().party?.members.map((m) => m.player_id) ?? []);
  }

  /**
   * The field's map drawn again where what it shows changed (FS-P0HSP §D.28): newly charted ground
   * or the field's walls, as often as the chart's keeper says is due. Each frame and each state;
   * it builds nothing while nothing is new.
   */
  private drawFieldMap(): void {
    const map = this.minimap;
    const kept = this.charting;
    if (!map || !kept || !kept.redrawDue(this.mapField.walls.length, this.time.now)) return;
    map.show(fieldMap(kept.chart, this.mapField, this.size));
  }

  /**
   * M (FS-P0HSP §F.31, §F.33): the run's three modes on the field's minimap, kept in this browser
   * on the run's one key. Not while chat is typing, nor while the ESC menu is up, which owns the
   * keys as the town's does (FS-G4VMQ § Change C4); the rest of M's guards are the minimap's own.
   */
  private bindMinimapKey(): void {
    bindMinimapKey(this.input.keyboard ?? undefined, () => this.minimapKeysOwned(), () => this.minimap);
  }

  /** M's guards in a field, the key's and the map mode icon's (FS-P0HSP §F.33): chat typing, or the ESC menu owning the keys. */
  private minimapKeysOwned(): boolean {
    // the player typing in the UI scene's chat (FS-TQZ5J § Change: Batch 6, R127)
    return !!this.ui.ui.typing || this.uiOwnsScreen;
  }

  /** The map overlay on the player (FS-P0HSP §F.31): each frame, after the figures have eased. */
  private followMapOverlay(): void {
    this.minimap?.follow(this.selfView()?.pos, (id) => this.views.get(id)?.pos);
  }

  /**
   * The run's Health and class resource bars (FS-8AY7S req 20–25) and the ability bar (FS-Q18Q3 §E, §G),
   * by the same rules: up while the player stands in the field, down while they lie fallen.
   */
  private showClassHud(state: ClientGameState): void {
    // the UI scene's, in the field's corner (FS-TQZ5J § Change: Batch 5, R68, R69)
    this.ui.hud({ world: "field", kind: "bars", bars: hudBars(state) });
    this.showAbilityBar();
    // the roll cooldown pip beside the ability bar, swept from roll_cooldown (FS-7P736 R16; ADR-0118)
    this.ui.hud({ world: "field", kind: "roll", roll: rollPipView(state) });
  }

  /**
   * The ability bar, judged on every state and as the lockout or the hold starts and ends (FS-Q18Q3 R40):
   * handed to the UI scene, which draws it over the level bar (R41), the potion square always greyed here.
   */
  private showAbilityBar(): void {
    const state = this.lastState;
    if (!state) return;
    const bar = abilityBar(state, {
      world: "field",
      lockedOut: this.fight?.lockedOut ?? false,
      aiming: this.fight?.aiming ?? false,
    });
    this.ui.hud({ world: "field", kind: "bar", bar });
  }

  /** This client's player as drawn, once the field has reported them. */
  private selfView(): PlayerView | undefined {
    return this.selfEntityID ? this.views.get(this.selfEntityID) : undefined;
  }

  /**
   * The gates' trigger, on each state with the player's server-reported position and the server's
   * gates: stepping into any gate, the nearest where two reach, sends one leave_field for where it
   * leads (§Requirements 57; FS-JMQ16 §H R31).
   */
  private followEntrance(pos: Position, gates: readonly GateState[]): void {
    const at = gateAt(pos, gates);
    const { entered } = gateEdges(this.atGate, at);
    this.atGate = at;
    if (entered) this.leave(entered);
  }

  /**
   * The player's own fall (§Requirements 58): on the state that reports it, the fallen state goes
   * up, counted down each frame; on the state that has them standing again, at their way in, it
   * comes down and a key still held walks them on.
   */
  private followFall(me: PlayerState): void {
    const change = this.fallen.observe(isFallen(me), this.time.now);
    if (change === "fell") {
      this.showFallen();
      this.drainFallen(this.time.now);
    } else if (change === "rose") {
      this.hideFallen();
      // the server stopped them as they fell: a key still held is sent again
      this.lastSent = { vx: 0, vy: 0 };
    }
  }

  /**
   * The fallen state as the shared countdown (FS-B3NDZ R12): a charcoal panel centred on the
   * canvas, the line, the whole seconds under it, and the bar along its foot.
   */
  private showFallen(): void {
    this.hideFallen();
    const f = fallenFrame(viewport.width, viewport.height);
    const panel = this.add.graphics().setScrollFactor(0).setDepth(FALLEN_DEPTH);
    panel.fillStyle(BARROW_HEX.charcoal, 1);
    panel.fillRect(f.panel.x, f.panel.y, f.panel.width, f.panel.height);
    const text = (r: Rect, content: string, px: number, colour: number) =>
      this.add
        .text(r.x + r.width / 2, r.y + r.height / 2, content, {
          fontFamily: CANVAS_FONT.body,
          fontSize: `${px}px`,
          color: toCss(colour),
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(FALLEN_DEPTH);
    this.fallenView = {
      panel,
      bar: this.add.graphics().setScrollFactor(0).setDepth(FALLEN_DEPTH),
      barRect: f.bar,
      line: text(f.line, FALLEN_LINE, FALLEN_LINE_PX, BARROW_HEX.vellum),
      seconds: text(f.seconds, "", COUNTDOWN_SECONDS_PX, palette.hudText),
    };
  }

  /** Once a frame while down: the number counts 3-2-1 and the bar drains from the right. */
  private drainFallen(now: number): void {
    const view = this.fallenView;
    const count = this.fallen.count(now);
    const fraction = this.fallen.fraction(now);
    if (!view || count === undefined || fraction === undefined) return;
    view.seconds.setText(countdownSecondsText(count));
    view.bar.clear();
    drawCountdownBar(view.bar, view.barRect, fraction);
  }

  private hideFallen(): void {
    const view = this.fallenView;
    if (!view) return;
    view.panel.destroy();
    view.bar.destroy();
    view.line.destroy();
    view.seconds.destroy();
    this.fallenView = undefined;
  }

  /**
   * Out through `gate`: one leave_field naming where it leads, home or the next field (FS-JMQ16 D5),
   * and nothing more until it is answered.
   */
  private leave(gate: GateState): void {
    if (this.leavingField) return;
    this.leavingField = true;
    socketManager.sendMessage(ActionType.LeaveField, { to: gate.destination });
  }

  private keepCameraOn(sprite: Phaser.GameObjects.Container): void {
    if (sprite === this.followedSprite) return;
    followWith(this.cameras.main, sprite);
    this.followedSprite = sprite;
  }

  /**
   * The field's ground in its look (§Requirements 54), with each road (home, or on to another field)
   * running from inside its gate over the map's edge: an outdoor field's ground runs on past it over
   * the camera's reach, darkening, its roads fading into it; an interior's fades into the pitch there
   * (FS-J08ZC §B R5–R8; FS-KSD6K §Requirements 16): laid once, with the first state, which carries
   * the gate. A field of stands
   * (the Fen) waits for its walls, its stands' litter laid under them (FS-3QHQZ §Requirements 25),
   * and its bog water and boardwalks over its mud (FS-T1V3G §C R20, R21). The Barrens waits for its
   * walls too, for its castle's dirt ring, and lays its grass in its ash and broken paving along its
   * roads (FS-94CK3 §J R50, R51). Without the ground's art, a placeholder meadow floor.
   */
  private drawGround(gates: readonly GateState[], walls: readonly WallState[]): void {
    if (this.groundDrawn || ((this.look.stands || this.look.castle) && walls.length === 0)) return;
    this.groundDrawn = true;
    const { width, height } = this.size;
    const look = this.look.ground;
    // an outdoor field's wild edge, planned once with the first state, which carries its gates; its
    // flat pieces lie in the ground, the rest stand (FS-J08ZC §C R9, R11)
    const wild = this.planWild(gates);
    this.drawWild(wild);
    if (GroundLayer.available(this.art, "field", look)) {
      const seed = worldSeed("field");
      // a hut's walls are no stand: no litter under them (FS-6J5F3 §C R21); nor a fen's water or ruin
      const keepOuts = splitBuildings(walls).keepOuts.map(keepOutOfWall);
      // a field with a road golden lays its roads from it (FS-W7RM2 §F R25)
      const roads = this.look.roads;
      // the Barrens' roads and castle ring, and its grass clear of them (FS-94CK3 §J R50, R51)
      const barrens = this.look.barrens && planBarrensGround(this.look.barrens, splitCastle(keepOuts).castle, this.size, seed);
      const paths = [
        ...gateRoads(this.field, gates, this.size),
        ...(roads ? planRoadPaths(roads.plan) : []),
        ...(barrens?.paths ?? []),
      ];
      const fen = this.look.fen;
      const stands = fen ? planFenKeepOuts(keepOuts, fen, seed).stands : keepOuts;
      // a castle floor's rooms laid in their own floors over its halls' stone (FS-94CK3 §J R54)
      const castleFloor = this.look.castleFloor;
      const patches = this.look.groundPatches;
      const overlay = fen
        ? planFenGround(keepOuts, fen)
        : castleFloor
          ? planRoomFloors(castleFloor.look.rooms[castleFloor.floor], seed)
          : patches
            ? planGroundPatches(patches.patches, patches.looks, seed)
            : this.look.barrens && planBrokenPaving(this.look.barrens.roads, this.look.barrens.paving, seed);
      this.groundLayer = new GroundLayer(this, this.art, {
        width,
        height,
        kind: "field",
        look,
        paths,
        litter: this.look.stands ? stands : (barrens?.grass ?? []),
        // a fen's bog water and boardwalks (FS-T1V3G §C R20, R21); the Barrens' broken paving (FS-94CK3 §J R51);
        // a castle floor's rooms (FS-94CK3 §J R54); Ain Veshan's paving and tilled plots (FS-R1SG7 §G R26)
        ...(overlay ? { overlay } : {}),
        ...(wild ? { wild: wild.flat } : {}),
        // outdoors the ground runs on over the camera's reach; indoors it fades into pitch (FS-J08ZC §B R5, R7)
        ...fieldGroundEdge(this.field, CAMERA_MARGIN),
      });
      return;
    }
    // at the baked ground's own depth, so what lies on the ground (the still water) shows over either
    const plane = addWorldPlane(this);
    plane.root.setDepth(GROUND_DEPTH);
    const ground = this.add.graphics();
    ground.fillStyle(BARROW_HEX.arcaneDeep, 1);
    ground.fillRect(0, 0, width, height);
    ground.lineStyle(4, BARROW_HEX.brass, 0.4);
    ground.strokeRect(0, 0, width, height);
    plane.surface.add(ground);
  }

  /**
   * The field's wild edge (FS-J08ZC §C R10, R11, §D R23): planned from its edge kit over the camera's
   * reach, each of its edge gates keeping a corridor. None for an interior, a dev room or a field with
   * no kit.
   */
  private planWild(gates: readonly GateState[]): WildEdgePlan | undefined {
    const kit = edgeKitOf(this.field);
    if (!kit) return undefined;
    const { width, height } = this.size;
    return planWildEdge({
      width,
      height,
      reach: projectedBounds(width, height, CAMERA_MARGIN),
      kit,
      gates: gates.map((gate) => ({ at: gate.position, range: gate.range })),
      keepClear: [],
      seed: worldSeed("field"),
      frame: wildFrame(this.art),
    });
  }

  /**
   * The wild edge's standing pieces (FS-J08ZC §C R17–R20), in chunks over the ground's reach shown
   * as the camera passes, and among the outdoor scenery that blacks out in a hut (R19). A sheet with
   * no stand-in either is named once.
   */
  private drawWild(plan: WildEdgePlan | undefined): void {
    if (!plan || plan.standing.length === 0) return;
    const { width, height } = this.size;
    const drawn = addWildEdge(this, this.art, plan.standing, projectedBounds(width, height, CAMERA_MARGIN));
    this.wildChunks = drawn.chunks;
    this.wildChunks.update(viewRect(this.cameras.main));
    this.outdoors.push(...drawn.outdoors);
    if (drawn.skipped.length > 0)
      console.warn(`${this.field}: no art for ${drawn.skipped.map((s) => `"${s}"`).join(", ")}; that wild edge is not drawn`);
  }

  /**
   * The field's keep-out areas, server entities like the hub's walls, drawn in the field's look on
   * the server's own rects (§Requirements 52, 54): open country stands a tree cluster or a rock on
   * each; the Fen dresses its water and ruins by kind, fills every other with a stand of dead and
   * drowned trees (occluders), stands its golden's landmarks and wisps, and strews its verges off
   * its boardwalks (FS-3QHQZ §Requirements 23, 28; FS-T1V3G §C R20–R25, R31); the Sands strews its
   * golden's dunes, bones, scrub and reeds, the dunes flat under every body (FS-RSRDG §E R32); a tomb
   * level draws its own masonry, kit and golden ({@link drawTomb}, §E R33). Decoration only: never interactive, never a collider. Without
   * the art, placeholder blocks. The walls are the arrival's, all together, from the store (FS-JMQ16
   * §H R35b); the state gives the verges what else stands.
   */
  private drawObstacles(state: ClientGameState): void {
    if (this.obstaclesDrawn || this.walls.length === 0) return;
    this.obstaclesDrawn = true;
    // a building's walls are drawn as the building, never dressed as a keep-out, and nothing of the
    // keep-outs' dressing stands on its ground: its footprint under the eave, or before its door
    // (FS-6J5F3 §C R21), or a stilt hut's deck out over its water (FS-T1V3G §C R26)
    const { buildings, keepOuts: walls } = splitBuildings(this.walls);
    // a tomb level's walls are its own: masonry, the kit's props and its golden (FS-RSRDG §E R33)
    if (this.look.tomb) {
      this.drawTomb(walls, this.look.tomb);
      return;
    }
    const hutsKept = [...hutGround(buildings), ...planHutStilts(this.field, this.walls).flatMap((s) => s.deck)];
    const clear = (piece: { at: Point }) => clearOfHuts(piece.at, hutsKept);
    // a castle's rects are drawn as the castle, never dressed as keep-outs (FS-94CK3 §E R26)
    const { castle, rest: outside } = this.look.castle
      ? splitCastle(walls.map(keepOutOfWall))
      : { castle: [], rest: walls.map(keepOutOfWall) };
    const seed = worldSeed("field");
    // a castle floor's walls by kind: its partitions, its furniture and furnishing slots, and only what
    // the castle does not know left to the interior's clutter (FS-94CK3 §J R54, R55, R58)
    const interior = this.look.castleFloor && this.drawCastleFloor(walls, outside, seed);
    const has = (sheet: string) => this.art.has(sheet);
    // a kind whose prop is not baked yet may stand in as another kind: Ain Veshan's fountain as water (FS-R1SG7 §G R26)
    const kept = interior ? interior.rest : outside;
    const keepOuts = this.look.dressing ? standInKinds(kept, this.look.dressing, has) : kept;
    // a road golden's crossings: a bridge or a ford, the stream's water run on under it (FS-W7RM2 §F R30)
    const crossings = this.look.roads ? planCrossings(this.look.roads, keepOuts) : { pieces: [], water: [] };
    if (this.look.dressing?.water) this.drawStillWater(keepOuts, this.look.dressing.water, crossings.water);
    if (this.look.dressing?.den) this.drawDenHollows(keepOuts, this.look.dressing.den.hollow);
    // a fen dresses its water and ruins by kind and stands its landmarks from its golden; the rest
    // are its dead stands (FS-T1V3G §C R20–R25)
    const fen = this.look.fen && planFenKeepOuts(keepOuts, this.look.fen, seed);
    const landmarks = this.look.fen && planFenLandmarks(this.look.fen, seed);
    const stands = this.look.stands;
    const pieces: (FenPiece & { flat?: boolean })[] = interior ? [...interior.pieces] : [];
    pieces.push(...(stands
      ? [
          ...(fen?.pieces ?? []),
          ...(landmarks?.pieces ?? []),
          ...planTreeStands(fen?.stands ?? keepOuts, this.size, stands, seed).map((tree) => ({
            ...tree,
            // before the forest's own trees are baked, the oak and pine stand in for them
            sheet: standSheet(tree.sheet, has),
            tall: true,
            tint: stands.tint?.[tree.sheet],
          })),
        ]
      : planKeepOutDressing(keepOuts, this.look.dressing, seed, { baked: has, still: prefersReducedMotion() })));
    pieces.push(...crossings.pieces);
    // a golden's dressing at its points by look: the Sands' dunes flat under every body (FS-RSRDG §E R32)
    if (this.look.goldenDressing) pieces.push(...planGoldenDressing(this.look.goldenDressing, seed));
    // the Barrens' battlefield and what grows on its grass (FS-94CK3 §C R17, §J R52)
    const barrens = this.look.barrens;
    if (barrens) {
      const { grass } = planBarrensGround(barrens, castle, this.size, seed);
      pieces.push(
        ...planBattlefield(barrens.furnishings, barrens.battlefield, seed),
        ...planPatchGrowth(barrens.grass, grass.slice(barrens.grass.length), barrens.growth, seed),
      );
    }
    if (this.look.castle) this.drawCastle(castle, this.look.castle, seed);
    const baked = pieces.filter((piece) => has(piece.sheet) && clear(piece));
    for (const piece of baked) {
      const { sprite, light } = addProp(this, this.art, piece.sheet, piece.at, {
        index: piece.index,
        animation: piece.animation,
        light: piece.light,
      });
      // a campfire's flame: its halo and pool on the light-map, as a torch's (FS-W7RM2 §F R28)
      if (light) this.lightMap?.add(light);
      // a looping prop plays (Ain Veshan's fountain, FS-R1SG7 §G R26); under reduced motion the plan holds its first frame
      if (piece.loop) showArt(sprite, this.art, piece.sheet, { animation: piece.animation });
      if (piece.tint !== undefined) sprite.setTint(piece.tint);
      if (piece.flat) sprite.setDepth(UNDERFOOT_DEPTH);
      if (piece.tall) this.occluders.add([sprite]);
      this.outdoors.push({ parts: [sprite], at: piece.at });
    }
    if (landmarks) this.drawWisps(landmarks.wisps);
    if (this.look.verges) {
      const { gates, containers } = state;
      const statics = forestStatics({ walls: [...walls], gates, containers }, this.size.width, this.size.height);
      // nothing strewn on a fen's boardwalks: along them, on the mud beside (FS-T1V3G §C R31)
      const boards = (this.look.fen?.dressing.boardwalks ?? []).map((b) => ({
        x: b.x - BOARDWALK_CLEAR,
        y: b.y - BOARDWALK_CLEAR,
        width: b.width + 2 * BOARDWALK_CLEAR,
        height: b.height + 2 * BOARDWALK_CLEAR,
      }));
      const verges = planVerges(this.look.verges, seed, statics).filter(
        (piece) => has(piece.sheet) && clear(piece) && clearOfHuts(piece.at, boards),
      );
      // each hides by its footprint while the player is in a hut, as the town's street does
      const { sprites } = addDressing(this, this.art, verges);
      sprites.forEach((sprite, i) => this.outdoors.push({ parts: [sprite], at: verges[i].at }));
    }
    if (baked.length > 0 || interior?.walled) return;

    const plane = addWorldPlane(this);
    plane.root.setDepth(1);
    const shapes = this.add.graphics();
    shapes.fillStyle(BARROW_HEX.barrowDeep, 0.9);
    for (const wall of walls) shapes.fillRect(wall.position.x, wall.position.y, wall.width, wall.height);
    plane.surface.add(shapes);
  }

  /**
   * A castle floor's walls and furnishings (FS-94CK3 §J R54, R55, R58): its `wall`s as the castle's
   * masonry partitions, full height round every cell but the player's, whose two camera-facing walls
   * cut away (their full-height pieces fading over a player behind them, and easing up or down as the
   * player steps into another cell, §Change: Owner review 2026-12-06), its bounds rung by the tower's
   * perimeter wall, the golden's wall-hung slots by a partition hung while that wall stands full height,
   * every fixed light of the floor (sconces, lit slots, arrow slits) on the light-map nearest the
   * player within the interior's budget (OR7), and the pieces its furniture and the other slots
   * stand, for the obstacles to draw with the rest. Hands back the keep-outs the castle does not know,
   * for the interior's clutter, and whether its walls were drawn baked: without the tower's art they
   * are left to the placeholder blocks, and every slot is drawn with the rest.
   */
  private drawCastleFloor(
    walls: readonly WallState[],
    keepOuts: readonly KeepOut[],
    seed: number,
  ): { pieces: InteriorPiece[]; rest: KeepOut[]; walled: boolean } {
    const { floor, look } = this.look.castleFloor!;
    const { partitions, pieces, rest } = planCastleKeepOuts(keepOuts, look, this.size);
    const partitionWalls = walls.filter((w) => w.dressing === "wall");
    const slots = planCastleFurnishings(CASTLE_FURNISHINGS[floor], look, partitions, this.size);
    const hung = slots.filter((slot) => slot.wall || this.art.light(slot.sheet));
    const stage = { occluders: this.occluders, lightMap: this.lightMap };
    const plan = { walls: partitionWalls, seed, sheets: look.walls, cells: CASTLE_CELLS[floor], hung, still: prefersReducedMotion() };
    this.castleWalls = CastleWalls.raise(this, this.art, stage, plan) ?? undefined;
    const perimeter = look.perimeter && addPerimeter(this, this.art, this.size.width, this.size.height);
    for (const light of perimeter ? perimeter.lights : []) {
      if (this.castleWalls) this.castleWalls.fix(light);
      else this.lightMap?.add(light);
    }
    pieces.push(...(this.castleWalls ? slots.filter((slot) => !hung.includes(slot)) : slots));
    return { pieces, rest, walled: this.castleWalls !== undefined };
  }

  /**
   * A tomb level's walls and dressing (FS-RSRDG §E R33, R34): its masonry (a `wall`, or a keep-out with
   * no kind) cut into the sandstone pieces its look's wall sheets name, carved glyph panels among them,
   * the full-height pieces fading over a player behind them; each prop kind the kit knows its piece on
   * its rect, a brazier's flame a fixed light under the level's cap; the golden's gold, urns, glyph
   * panels and open sarcophagi at their points, each gold heap glinting above the light-map and lighting
   * nothing. A kind the kit does not know, a prop with no art and, without the wall art, the masonry
   * too, are placeholder blocks on their rects: nothing that blocks goes undrawn, nothing throws.
   */
  private drawTomb(walls: readonly WallState[], tomb: NonNullable<FieldLook["tomb"]>): void {
    const seed = worldSeed("field");
    const masonry = walls.filter((w) => isTombMasonry(w.dressing));
    const built = this.look.walls ? addWalls(this, this.art, masonry, seed, this.look.walls) : null;
    if (built) this.occluders.add(built.tall);
    const { props, rest } = planTombKeepOuts(walls.map(keepOutOfWall), tomb.kit);
    const blocks: KeepOut[] = [...rest, ...(built ? [] : masonry.map(keepOutOfWall))];
    for (const piece of props) {
      if (!this.art.has(piece.sheet)) {
        blocks.push(piece.rect);
        continue;
      }
      const { sprite } = addProp(this, this.art, piece.sheet, piece.at, { index: piece.index, animation: piece.animation });
      if (piece.tall) this.occluders.add([sprite]);
      // the brazier's flame, at the tomb's radius (not the run's), stamped with the wall that casts it
      if (piece.light) {
        const s = worldToScreen(piece.at.x, piece.at.y);
        const source = sourceFromManifest(piece.light, s, tileHash(Math.round(piece.at.x), Math.round(piece.at.y), 17));
        this.levelLights?.add(`brazier:${piece.at.x},${piece.at.y}`, "brazier", source);
      }
    }
    for (const piece of planGoldenDressing(tomb.dressing, seed)) {
      if (!this.art.has(piece.sheet)) continue;
      const { sprite } = addProp(this, this.art, piece.sheet, piece.at, { index: piece.index, animation: piece.animation });
      if (piece.flat) sprite.setDepth(UNDERFOOT_DEPTH);
    }
    // a glint only over a heap that is drawn: golden dressing with no art draws nothing (Edge States)
    const drawn = tomb.dressing.entries.filter(({ look }) => Object.hasOwn(tomb.dressing.sheets, look) && this.art.has(tomb.dressing.sheets[look].sheet));
    this.drawGlints(planTombGlints(drawn, tomb.kit));
    if (blocks.length === 0) return;
    const plane = addWorldPlane(this);
    plane.root.setDepth(1);
    const shapes = this.add.graphics();
    shapes.fillStyle(BARROW_HEX.barrowDeep, 0.9);
    for (const r of blocks) shapes.fillRect(r.x, r.y, r.width, r.height);
    plane.surface.add(shapes);
  }

  /**
   * A tomb's gold glints (FS-RSRDG §E R34): a small sparkle over each heap, above the light-map as a
   * flame's halo is, so gold catches the eye in the dark; it casts no pool. Twinkling on its own
   * phase, unless the player asked for less motion.
   */
  private drawGlints(points: readonly Point[]): void {
    const still = prefersReducedMotion();
    for (const at of points) {
      const s = worldToScreen(at.x, at.y);
      const glint = this.add.graphics();
      glint.fillStyle(palette.graveGoldGlint, 1);
      glint.fillRect(-GLINT_SIZE_PX / 2, -GLINT_SIZE_PX * 1.5, GLINT_SIZE_PX, GLINT_SIZE_PX * 3);
      glint.fillRect(-GLINT_SIZE_PX * 1.5, -GLINT_SIZE_PX / 2, GLINT_SIZE_PX * 3, GLINT_SIZE_PX);
      glint.setPosition(s.x, s.y - GLINT_RISE_PX);
      glint.setDepth(HALO_DEPTH);
      const phase = ((tileHash(Math.round(at.x), Math.round(at.y), 0x474c) & 0xff) / 0xff) * 2 * Math.PI;
      if (!still) this.glints.push({ glint, phase });
    }
  }

  /** Each gold glint at its twinkle, by the clock: mostly faint, now and then bright. */
  private twinkleGlints(time: number): void {
    for (const { glint, phase } of this.glints)
      glint.setAlpha(0.15 + 0.85 * Math.max(0, Math.sin((2 * Math.PI * time) / GLINT_TWINKLE_MS + phase)) ** 3);
  }

  /**
   * In a tomb, each container and lore object in the faint interactable pool as it arrives, so a coffer
   * or a glyph panel never sinks into the dark (FS-RSRDG §E R34; FS-8RBQY §B.7), under the level's cap.
   * A drop pile is no container point and stands in none.
   */
  private poolInteractables(state: ClientGameState): void {
    if (!this.levelLights) return;
    const pool = (key: string, at: Point) => {
      const s = worldToScreen(at.x, at.y);
      this.levelLights?.add(key, "interactable", interactablePool({ x: s.x, y: s.y - 12 }, tileHash(Math.round(at.x), Math.round(at.y), 23)));
    };
    for (const c of state.containers ?? []) if (c.kind !== "drop_pile") pool(`container:${c.container_id}`, c.position);
    for (const piece of state.seal_pieces ?? []) if (piece.kind === LORE_OBJECT) pool(`lore:${piece.entity_id}`, piece.position);
  }

  /**
   * A castle's exterior (FS-94CK3 §E R24–R26): its dark stone base on the ground inside the curtain,
   * drawn in code, and its baked pieces laid on the wire's castle rects by kind, each fading over a
   * player behind it (FS-9PN7X's occlusion rule), the gatehouse's lanterns on the light-map. Before the
   * pieces are baked or loaded, every castle rect is filled with the base, so the castle is never
   * missing.
   */
  private drawCastle(castle: readonly KeepOut[], look: CastleLook, seed: number): void {
    if (castle.length === 0) return;
    const baked = planCastleExterior(castle, look, seed).filter((piece) => this.art.has(piece.sheet));
    const plane = addWorldPlane(this);
    plane.root.setDepth(GROUND_DEPTH + 0.5);
    const base = this.add.graphics();
    base.fillStyle(look.base, 1);
    for (const r of baked.length > 0 ? castleBase(castle) : castle) base.fillRect(r.x, r.y, r.width, r.height);
    plane.surface.add(base);
    for (const piece of baked) {
      const { sprite, light } = addProp(this, this.art, piece.sheet, piece.at, { index: piece.index, animation: piece.animation });
      if (light) this.lightMap?.add(light);
      this.occluders.add([sprite]);
      this.outdoors.push({ parts: [sprite], at: piece.at });
    }
  }

  /**
   * A fen's wisps (FS-T1V3G §C R23): each the baked pale mote on its golden point, its necrotic pool
   * on the light-map from its manifest entry, bobbing slowly over the point (never off it) unless
   * the player asked for less motion. Never collidable, never interactive. A wisp with no art is
   * not drawn.
   */
  private drawWisps(wisps: readonly FenPiece[]): void {
    const still = prefersReducedMotion();
    for (const wisp of wisps) {
      if (!this.art.has(wisp.sheet)) continue;
      const { sprite, light } = addProp(this, this.art, wisp.sheet, wisp.at, { index: wisp.index });
      if (light) this.lightMap?.add(light);
      this.outdoors.push({ parts: [sprite], at: wisp.at });
      const phase = ((tileHash(Math.round(wisp.at.x), Math.round(wisp.at.y), 0x5749) & 0xff) / 0xff) * 2 * Math.PI;
      if (!still) this.wisps.push({ sprite, y: sprite.y, phase });
    }
  }

  /** Each wisp at its point in its bob, by the clock. */
  private bobWisps(time: number): void {
    for (const w of this.wisps) w.sprite.y = w.y + Math.sin((2 * Math.PI * time) / WISP_BOB_MS + w.phase) * WISP_BOB_PX;
  }

  /**
   * The field's huts (FS-6J5F3 §C R19–R24): each building among the arrival's walls drawn exactly as a
   * town building, through the town's own assembly (`townBuildings.ts`), once, with the field's other
   * keep-outs (§F R38): its floor and walls' shadows on the ground, its roof lifting while the player
   * stands inside, the indoor blackout outside, and the hide rule for what stands in it. Its room holds
   * its field's hut kit laid by its footprint as the walls give it (R23), never a second list of
   * coordinates. A stilt hut stands on its plank platform at its water edges (FS-T1V3G §C R26).
   * Walking through its door changes no world (R24). A field without one draws nothing.
   */
  private drawHuts(): void {
    if (this.hutsDrawn || this.walls.length === 0) return;
    this.hutsDrawn = true;
    this.drawStilts(planHutStilts(this.field, this.walls));
    this.huts = townBuildingsOnScene(this, this.art, splitBuildings(this.walls).buildings, {
      name: "field",
      size: this.size,
      seed: worldSeed("field"),
      cover: [],
      ground: this.groundLayer,
      lightMap: this.lightMap,
      occluders: this.occluders,
      // the field's own house look once its sheets are baked (Ain Veshan's adobe), the town's timber until then
      look: () => hutLookOf(this.field, (sheet) => this.art.has(sheet)),
      // the field's own kit; its own sheets once baked, their stand-ins until then
      dressing: ({ house, gaps, wall }) =>
        planHutKit(house, gaps[0], wall, { kit: hutKitOf(this.field), baked: (sheet) => this.art.has(sheet) }),
      warnUnmirrored: this.warnUnmirrored,
      // the keep-outs' dressing and the verges hide by footprint while the player is in a hut
      scenery: () => this.outdoors,
      occupants: () => this.occupants(),
    });
  }

  /**
   * Each stilt hut's plank platform (FS-T1V3G §C R26): its deck out over the water at its water
   * faces, planks laid across the run, and its posts along the deck's outer edge, flat on a plane
   * over the bog water's and under everything standing, so it shows past the roof's eave from
   * outside. Drawn in code, so it needs no baked sheet. Decoration only: the server's walls collide.
   */
  private drawStilts(stilts: readonly HutStilts[]): void {
    if (stilts.length === 0) return;
    const plane = addWorldPlane(this);
    plane.root.setDepth(GROUND_DEPTH + 0.6);
    const g = this.add.graphics();
    for (const { deck, posts } of stilts) {
      for (const r of deck) {
        g.fillStyle(BARROW_HEX.barrowBrown, 1);
        g.fillRect(r.x, r.y, r.width, r.height);
        // the seams between planks, across the deck's run
        g.lineStyle(2, BARROW_HEX.barrowDeep, 0.9);
        const alongX = r.width >= r.height;
        for (let t = STILT_PLANK; t < (alongX ? r.width : r.height); t += STILT_PLANK)
          alongX ? g.lineBetween(r.x + t, r.y, r.x + t, r.y + r.height) : g.lineBetween(r.x, r.y + t, r.x + r.width, r.y + t);
        g.strokeRect(r.x, r.y, r.width, r.height);
      }
      // each post's head through the deck, dark with a pale cut top
      for (const p of posts) {
        g.fillStyle(BARROW_HEX.pitch, 1);
        g.fillRect(p.x - STILT_POST / 2, p.y - STILT_POST / 2, STILT_POST, STILT_POST);
        g.fillStyle(BARROW_HEX.vellumDark, 0.5);
        g.fillRect(p.x - STILT_POST / 2 + 2, p.y - STILT_POST / 2 + 2, STILT_POST - 4, STILT_POST - 4);
      }
    }
    plane.surface.add(g);
  }

  /**
   * Whatever stands in the field besides its huts' walls, for the blackout's mask (FS-9PN7X §D): every
   * player's body from their eased position (their plates stand over the dark), the monsters, the
   * archers' hounds, the residents and the lore objects.
   */
  private *occupants(): Iterable<Occupant> {
    for (const view of this.views.values()) yield { parts: [view.sprite], at: view.pos };
    // the roster's sprites are this scene's Phaser objects: its stage made them
    for (const m of this.fight?.monsters.standing() ?? []) yield m as unknown as Occupant;
    // a hound's sprites are this scene's Phaser objects too: its stage made them
    for (const h of this.hounds?.standing() ?? []) yield h as unknown as Occupant;
    yield* this.residents?.standing() ?? [];
    yield* this.lore?.standing() ?? [];
  }

  /**
   * The huts for where the player stands, each frame (FS-6J5F3 §C R22, FS-9PN7X §A–§E): stepping in
   * lifts that hut's roof and darkens the field outside; whoever stands where the one hide rule says
   * is hidden, plate and all: a resident, players, monsters with their shots and effects, lore objects
   * (FS-B0H2D R20). The player
   * is never hidden. Nothing to do in a field without a hut.
   */
  private showHuts(): void {
    const huts = this.huts;
    if (!huts) return;
    const self = this.selfView();
    const body = self?.sprite.getByName("body") as Phaser.GameObjects.Sprite | null | undefined;
    // a layered figure is silhouetted whole (FS-4X983 R20)
    const head = self?.sprite.getByName("head") as Phaser.GameObjects.Sprite | null | undefined;
    const figure: Figure | undefined =
      self && body ? { body, ...(head?.visible ? { head } : {}), bounds: body.getBounds(), depth: self.sprite.depth } : undefined;
    huts.view.update(self?.pos, figure);
    const hidden = (at: Point) => huts.view.hidden(at);
    for (const view of this.views.values()) {
      const shown = !hidden(view.pos);
      view.sprite.setVisible(shown);
      view.name.setVisible(shown);
      view.title.setVisible(shown);
    }
    // the monsters, their shots in flight and the fight's effects, as a run floor hides them
    this.fight?.hideWhere(hidden);
    this.bookEffects.hideWhere(hidden);
    // a hound is a body that moves, hidden as a monster is (FS-X2CMM R47)
    this.hounds?.hideWhere(hidden);
    this.residents?.hideWhere(hidden);
    this.lore?.hideWhere(hidden);
  }

  /**
   * Still water on each `water` keep-out (§Change: A sprawling Meadows R86), over the grass and under
   * every prop, its reeds and rim stones standing round it from `planKeepOutDressing`. A stream's
   * rects run on into each other, banked only where they meet the ground, and its water runs on under
   * each crossing (`extra`; FS-W7RM2 §F R26, R30). The look's baked water, laid a tile at a time as
   * the Fen lays its bog, soft at its banks and coloured by the look's multiply (`planWaterTiles`;
   * FS-W7RM2, FS-RSRDG § Change: Owner review 2026-12-06); until that sheet is baked, a flat surface
   * on the ground plane, rounded at its banked corners.
   */
  private drawStillWater(
    keepOuts: readonly KeepOut[],
    look: NonNullable<FieldDressingLook["water"]>,
    extra: readonly WaterSurface[] = [],
  ): void {
    const pools = [...planStillWater(keepOuts), ...extra];
    if (pools.length === 0) return;
    if (look.sheet && this.art.has(look.sheet)) {
      for (const tile of planWaterTiles(pools, look.sheet, worldSeed("field"))) {
        const s = worldToScreen(tile.at.x, tile.at.y);
        // on whole px, as the ground's own tiles are stamped, so no seam opens between two
        const sprite = artSprite(this, this.art, Math.round(s.x), Math.round(s.y), tile.sheet, { animation: tile.animation, index: tile.index });
        sprite.setDepth(GROUND_DEPTH + 0.5).setAlpha(tile.alpha ?? 1);
        if (look.tint !== undefined) sprite.setTint(look.tint);
      }
      return;
    }
    const plane = addWorldPlane(this);
    plane.root.setDepth(GROUND_DEPTH + 0.5);
    const water = this.add.graphics();
    for (const pool of pools) {
      const { x, y, width, height, corners } = pool;
      water.fillStyle(look.surface, 1);
      water.fillRoundedRect(x, y, width, height, corners);
      // a pale line of daylight along its banks
      water.lineStyle(3, BARROW_HEX.vellum, 0.18);
      if (pool.banks.length === 4) {
        water.strokeRoundedRect(x, y, width, height, corners);
        continue;
      }
      const [r, b] = [x + width, y + height];
      for (const side of pool.banks) {
        if (side === "north") water.lineBetween(x + corners.tl, y, r - corners.tr, y);
        if (side === "south") water.lineBetween(x + corners.bl, b, r - corners.br, b);
        if (side === "west") water.lineBetween(x, y + corners.tl, x, b - corners.bl);
        if (side === "east") water.lineBetween(r, y + corners.tr, r, b - corners.br);
      }
    }
    plane.surface.add(water);
  }

  /**
   * The dark hollow under each wolf den's overhang (§Change: A sprawling Meadows R86), laid flat on
   * the ground plane under its stones and bones from `planKeepOutDressing`. Drawn in code, so it
   * needs no baked sheet.
   */
  private drawDenHollows(keepOuts: readonly KeepOut[], hollow: number): void {
    const hollows = planDenHollows(keepOuts);
    if (hollows.length === 0) return;
    const plane = addWorldPlane(this);
    plane.root.setDepth(GROUND_DEPTH + 0.5);
    const shade = this.add.graphics();
    shade.fillStyle(hollow, 0.9);
    for (const h of hollows) shade.fillEllipse(h.x, h.y, 2 * h.radiusX, 2 * h.radiusY);
    plane.surface.add(shade);
  }

  /**
   * The field's gates, drawn once with the first state that carries them (§Requirements 54; FS-JMQ16
   * §H R33), each as its two ends make it (`gateKind`): a road, home or on to another outdoor field,
   * or a door or stairs into and between interiors. A hidden gate draws nothing at all (FS-R1SG7 §H
   * R38), though walking into it crosses as into any.
   */
  private drawGates(gates: readonly GateState[]): void {
    if (this.gatesDrawn || gates.length === 0) return;
    this.gatesDrawn = true;
    for (const gate of drawnGates(this.field, gates)) {
      const kind = gateKind(this.field, gate.destination);
      if (kind === "road") {
        this.drawGate(gate, gateSign(this.field, gate));
        continue;
      }
      // a castle's door is its gatehouse's dark arch, drawn with the castle (FS-94CK3 §E R23, R24); a
      // Sands tomb's its mastaba's sunken doorway, only ringed until the mastaba is baked and never a
      // door piece (FS-RSRDG § Change: Owner review 2026-12-06, OR7)
      const mark = kind === "door" ? doorsInLandmarks(this.look, (sheet) => this.art.has(sheet)) : "stand-in";
      if (mark === "ring") this.ringGate(gate);
      else if (mark === "stand-in") this.drawPassage(gate, kind);
    }
    // a road end with no gate yet keeps its signpost, reading nothing (FS-W7RM2 §B R6, R7)
    if (this.look.roads && this.art.has(SIGNPOST))
      for (const at of planBareSignposts(this.look.roads.plan, gates)) {
        const { sprite } = addProp(this, this.art, SIGNPOST, at);
        this.occluders.add([sprite]);
      }
  }

  /**
   * A road: its signpost beside the gate, the road home's laid with the ground, and its words over it
   * (`gateSign`), amber for a place to walk into: a marker, above the light-map. Without a baked
   * signpost, or a name to hang on it, the gate's reach is ringed on the ground instead.
   */
  private drawGate(gate: GateState, words: string | undefined): void {
    let at = worldToScreen(gate.position.x, gate.position.y);
    let rise = 40;
    const post = words ? this.art.sheet(SIGNPOST) : undefined;
    if (post) {
      const { signpost } = planRoadHome(gate.position, this.size);
      const { sprite } = addProp(this, this.art, SIGNPOST, signpost);
      this.occluders.add([sprite]);
      at = worldToScreen(signpost.x, signpost.y);
      rise = post.frameHeight * post.anchor.y + NAME_GAP;
    } else {
      this.ringGate(gate);
    }
    if (!words) return;

    this.add
      .text(at.x, at.y - rise, words, {
        fontFamily: CANVAS_FONT.body,
        fontSize: "14px",
        color: toCss(palette.markerGate),
        ...FIELD_MARKER_STROKE,
      })
      .setOrigin(0.5)
      .setDepth(MARKER_DEPTH.name);
  }

  /**
   * A door or stairs (FS-JMQ16 §H R33): its baked stand-in on the gate, fading over a player behind
   * it, its own pool on the light-map where the sheet carries one (the stairs' lamp, in a dark
   * interior); no signpost and no words. Without the art, the gate's reach ringed on the ground.
   */
  private drawPassage(gate: GateState, kind: Exclude<GateKind, "road">): void {
    // a castle floor's grand stair up or down at its stair gate, and its door out a lit threshold
    // spilling grey daylight (FS-94CK3 §J R56); the run's stand-ins until the grand stairs are there
    const castle = this.look.castleFloor?.look;
    const grand = castle && castlePassage(this.field, gate.destination, castle);
    const { sheet, animation } = grand && this.art.has(grand) ? { sheet: grand, animation: undefined } : PASSAGE_ART[kind];
    if (!this.art.has(sheet)) {
      this.ringGate(gate);
      this.poolGate(gate);
      return;
    }
    const daylight = castle && kind === "door" ? castle.daylight : undefined;
    const { sprite, light } = addProp(this, this.art, sheet, gate.position, { animation, light: daylight });
    this.occluders.add([sprite]);
    if (this.levelLights) this.poolGate(gate, light);
    else if (light) this.lightMap?.add(light);
  }

  /**
   * In a tomb, a door or stairs standing in its pool, the stairs' own lamp or a faint one, counted
   * with the level's lights and never dropped (FS-RSRDG §E R34). Elsewhere, nothing.
   */
  private poolGate(gate: GateState, light?: LightSource): void {
    if (!this.levelLights) return;
    const { x, y } = gate.position;
    const s = worldToScreen(x, y);
    const pool = light ?? interactablePool({ x: s.x, y: s.y - 12 }, tileHash(Math.round(x), Math.round(y), 23));
    this.levelLights.add(`gate:${gate.destination}:${x},${y}`, "gate", pool);
  }

  /** A gate's reach ringed on the ground, amber: where to walk to leave. */
  private ringGate(gate: GateState): void {
    const plane = addWorldPlane(this);
    plane.root.setDepth(1);
    const reach = this.add.graphics();
    reach.lineStyle(3, BARROW_HEX.amber, 0.6);
    reach.strokeCircle(gate.position.x, gate.position.y, gate.range);
    plane.surface.add(reach);
  }

  private placePlayer(player: PublicPlayerState, isSelf: boolean): void {
    const existing = this.views.get(player.entity_id);
    const fallen = isFallen(player);
    if (existing) {
      // a jump, a Blink, is placed there at once, never glided (FS-04EEA R41); the own Blink lands there (R44)
      if (placeOnJump(existing.pos, existing.target, player.position) && isSelf) this.fight?.landed(player.position);
      existing.target = { x: player.position.x, y: player.position.y };
      // risen at their way in: stand there at once rather than slide across the field
      if (existing.fallen && !fallen) existing.pos = { ...existing.target };
      existing.fallen = fallen;
      const { vx, vy } = player.direction ?? { vx: 0, vy: 0 };
      existing.facing = facingFrom(vx, vy, existing.facing);
      existing.title.show(player);
      // a pick applied here shows its look once in (FS-1J1CB R22)
      this.looks?.see(player.entity_id, player);
      this.auras?.see(player.entity_id, player);
      if (!existing.anim.baked) {
        const body = existing.sprite.getByName("body") as Phaser.GameObjects.Sprite | null;
        body?.setTexture(placeholderTexture(player.class, nearestScreenFacing(existing.facing)));
      }
      return;
    }

    const body = this.add.sprite(0, 0, placeholderTexture(player.class, "down"));
    body.setName("body");
    // a spec look once it is in, its base class's sheet until then (FS-1J1CB R16, R21)
    const anim = new CharacterAnimator(this.art, this.looks?.look(player) ?? player.class);
    if (anim.baked) anim.dress(body);
    else if (!isSelf) body.setTint(BARROW_HEX.vellumDark);

    const nameStyle = { fontFamily: CANVAS_FONT.body, color: toCss(palette.markerHub), ...FIELD_MARKER_STROKE };
    const name = this.add
      .text(0, 0, player.username, { ...nameStyle, fontSize: "12px" })
      .setOrigin(0.5)
      .setDepth(MARKER_DEPTH.name);
    const title = new NameplateTitle(this, nameStyle);
    title.show(player);

    const pos = { x: player.position.x, y: player.position.y };
    const sprite = this.add.container(0, 0, [body]);
    // a layered figure's head over the body in its container, one object (FS-4X983 R19, R20)
    const head = addHeadSprite(this, body, sprite);
    if (anim.baked) anim.follow(body, head);
    standAt(sprite, pos, 1);
    this.views.set(player.entity_id, { sprite, name, title, pos, target: { ...pos }, facing: "se", anim, fallen });
    this.looks?.see(player.entity_id, player);
    this.auras?.see(player.entity_id, player);
  }

  /**
   * A line said in passing, in the neutral HUD register. The UI scene draws it, over the interface,
   * and takes it down as the field leaves (FS-TQZ5J A2 R33, R34).
   */
  private notice(text: string): void {
    this.ui.notice({ text, look: { world: "field" } });
  }
}
