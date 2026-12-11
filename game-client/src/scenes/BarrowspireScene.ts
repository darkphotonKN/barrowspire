/**
 * BarrowspireScene - 簡化版遊戲場景
 * 移動邏輯 + WebSocket + 建築（進入後看不到外面）
 */

import * as Phaser from "phaser";
import { ActionType, type DestroyItemReply, type SettlementPayload } from "@/assets/types/client";
import { socketManager } from "@/utils/class/SocketManager";
import { drawPlayerLegs, drawMercenary, placeholderTexture } from "@/utils/characterTextures";
import { createAtmosphere as buildAtmosphere } from "@/utils/atmosphere";
import { useGameStore } from "@/stores/gameStore";
import { usePartyStore } from "@/stores/partyStore";
import { FloorMapWait } from "./floorMapWait";
import {
  ClientGameState,
  PlayerState,
  ContainerState,
  TimedOpenState,
  type ContainerKind,
  holdsPlunder,
  placedKind,
  EscapeDoorState,
  SwitchState,
  WallState,
  type FloorMap,
  DoorState,
  ProjectileState,
  type BookTimedState,
  type RollState,
  type CurrencyPlunder,
} from "@/types/gameState";
import { ArrivalCard, cardLeaves } from "@/ui/arrivalCard";
import { lootMessage } from "@/ui/ContainerView";
import { takeCurrencyMessage } from "@/ui/containerCurrency";
import {
  floorChanged,
  floorLabel,
  isTopFloor,
  lateFrame,
  sameFloorChange,
  showsFloorLine,
  type FloorStamp,
  type InteractReply,
  type NoticeTone,
} from "@/ui/floor";
import { placeCard } from "@/ui/placeCard";
import { carriedKeys } from "@/ui/keyCells";
import { tremble, type LoreLine } from "@/ui/loreLine";
import { burnHeard, loreForEvent, loreForFall, loreForPick, loreForReply, newlyEscaped, shutWalls, turnedOn, wallShifted } from "@/ui/loreCopy";
import { SealReplies, SealWatch } from "@/ui/sealLines";
import { EncounterWatch, encounterLineText, encounterReplyNotice } from "@/ui/encounterLines";
import { GEM_FIND, currencyLine, type Gem } from "@/ui/currencyLines";
import { ChallengeWatch } from "@/ui/challengeLines";
import { ContractWatch, contractLine } from "@/ui/contractLines";
import { StatusWatch } from "@/ui/statusLines";
import { statusMarks } from "@/ui/statusMarks";
import { rollPipView } from "@/ui/rollPipView";
import { SealWindowClock } from "@/ui/sealWindow";
import { WinchWindowClock } from "@/ui/winchWindow";
import {
  nextWatched,
  resolved,
  resolvedView,
  watchable,
  type ResolvedKind,
  type ResolvedView,
} from "@/ui/party";
import { browserMusicStore } from "@/audio/musicSetting";
import type { UiEffect } from "@/audio/uiSounds";
import { WorldMusic, preloadMusic, sceneMusicStage, worldTrack } from "@/audio/worldMusic";
import { DrinkInFlight, bagDrink, healthPotionCount, drinkRefusal, type UseItemReply } from "@/ui/potions";
import { WaresTrade, type BuyReply, type ShownWares } from "@/ui/wares";
import { AltarPick, type ShownPick } from "@/ui/offering";
import { sceneUiSoundStage } from "@/audio/uiSounds";
import { browserSfxStore } from "@/audio/sfxSetting";
import { GameplaySounds } from "@/audio/gameplaySounds";
import { PotionDrinkWatcher } from "@/ui/potionDrink";
import { RUN_ACTIONS } from "./runActions";
import { bindTreeAbilityKey } from "./treeAbilityKey";
import { bindRollKey, rollAllowed, rollDirection } from "./rollKey";
import { RollPrediction, rollReach, type RollBlocker } from "@/render/world/rollPrediction";
import { RollBodies, RollTumble, tumbleMiddle } from "@/render/world/rollDraw";
import { playRollDust } from "@/render/effects/rollDust";
import { placeOnJump } from "@/render/jump";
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
  type WorldFacts,
  type WorldSide,
  type WorldUi,
  type WorldWindows,
} from "@/ui/uiBridge";
import { holdOneShots, type HeldMessages, type OneShotHandlers } from "./heldMessages";
import { reachAfter, reachMade, type ReachSeen } from "./chestReach";
import { type HealthSeen, costHealth, healthIn } from "./ownHealth";
import { ViewBaseline } from "./viewMove";

/**
 * What the server sends a run once, unasked: the exit unlocking, the run's end and this player's
 * settlement. The replies to the run's own asks (interact, equip, leave, fall) cannot come before
 * create, which sends them.
 */
const RUN_ONE_SHOTS = ["exit_door_unlocked", "end_game", "settlement"];
import { RUN_BUTTON_H } from "@/ui/hudCornerLayout";
import { runOwnHud, type OwnHud } from "@/ui/abilityBarView";
import { teammateHealthFill } from "@/ui/resources";
import { equipRefusal, progressOf, type EquipReply } from "@/ui/progress";
import {
  POSITION_READOUT,
  positionReadoutBox,
  positionReadoutPlace,
  readoutGivesWay,
  showsPositionReadout,
  type PositionReadoutPlace,
} from "@/ui/positionReadout";
import { ResultHold } from "@/components/resultHold";
import { settlementRecord, type RecordView } from "@/ui/settlement";
import { recordHoldsTown } from "@/ui/recordHold";
import {
  buttonWidth,
  centredLefts,
  resolvedRow,
  resolvedRowY,
  rowLefts,
  rowSpan,
  spectateRowY,
  switcherRect,
  type RowButton,
  type RowSpan,
} from "@/ui/resolvedRow";
import { SpectateSwitcher } from "@/ui/spectateSwitcher";
import { GameStateLogger } from "@/utils/gameStateLogger";
import {
  CANVAS_FONT,
  palette,
  rgba,
  shade,
  tint,
  toCss,
} from "@/utils/canvasPalette";
import {
  WALL_HEIGHT,
  addUprightBlock,
  addWorldPlane,
  facingFrom,
  nearestScreenFacing,
  PLAYER_RADIUS,
  projectedBounds,
  screenToWorld,
  standAt,
  WORLD_PX_PER_TILE,
  worldDepth,
  worldToScreen,
  worldToScreenInto,
  type Facing8,
  type Point,
  type Rect,
  type WorldPlane,
} from "@/render/iso";
import { addHeadSprite, artSprite, cachedArt, onDemandArt, preloadArt, registerArt, showArtFrame, type OnDemandArt } from "@/render/art/phaser";
import { ENCOUNTER_ART, SCENE_ART, type SceneGroups } from "@/render/art/sceneArt";
import { SpecLooks, withOwnLook, type LookBodies } from "@/render/art/specLooks";
import type { WireFigure } from "@/render/art/animationSelect";
import { FloorPoolArt } from "@/render/art/floorArt";
import { drawTorchBar } from "@/ui/torchBar";
import { drawOpenBar, openBarFraction, openBarLabel, openBarOver, openBarRect } from "@/ui/openBar";
import { CastBar } from "@/ui/castBar";
import { PAGE_ROUNDEL_SIZE, PageRoundel } from "@/ui/pageRoundel";
import { PAGE_ICONS, type PageId } from "@/ui/pageIcons";
import type { AimBody, AimScene } from "./pageAim";
import { AimCandidates } from "./aimInteractables";
import { RevealKey } from "./revealKey";
import { inView, revealTargets, type RevealTarget, type RevealView } from "./revealTargets";
import { RevealCardTrigger } from "./tutorialTriggers";
import type { ArtLibrary } from "@/render/art/library";
import { CharacterAnimator } from "@/render/art/character";
import { FOG_FLOOR_AMBIENT, HALO_DEPTH, LightMap, type LightSource } from "@/render/lighting";
import { ensurePointerLook, findPointerLook, type PointerLook } from "@/render/cursors";
import { EffectsRuntime } from "@/render/effects/runtime";
import { HitFeedback } from "@/render/effects/hit";
import { ANTIDOTE_LOOK, HEAL_LOOK, restoreLook, ShimmerFx } from "@/render/effects/shimmer";
import { Auras } from "@/render/effects/aura";
import { prefersReducedMotion } from "@/render/effects/mist";
import { playSlash } from "@/render/effects/slash";
import { CHARGE_MS, playCharge, type Charge } from "@/render/effects/charge";
import { DeathDust } from "@/render/effects/death";
import { playEscape } from "@/render/effects/escape";
import { EntranceMarker } from "@/render/effects/entrance";
import { ProjectileFlights } from "@/render/effects/projectile";
import { projectileFlightOf } from "@/render/effects/flights";
import { playFireballCast } from "@/render/effects/fireball";
import { playArrowRelease } from "@/render/effects/arrow";
import { playArcherShotRelease } from "@/render/effects/heavyShot";
import { playDemonClaw } from "@/render/effects/demonClaw";
import { StunTells } from "@/render/effects/stun";
import { MARKER_DEPTH, NameplateTitle, TEAMMATE_BAR, markerBase, paintTeammateBar, teammateBarTop } from "@/render/markers";
import {
  HoundSet,
  MonsterRoster,
  phaserHoundStage,
  phaserMonsterStage,
  type MonsterEffects,
  type MonsterTargeting,
} from "@/render/creatures";
import { MARKER_MODES, markerMode, type MarkerMode, type MarkerModes } from "@/render/creatures/markerMode";
import { BossEngagement, LastHitTracker, castTarget, pickTarget } from "@/render/creatures/targetPick";
import { TargetFrame } from "@/ui/targetFrame";
import { Minimap, type MinimapFixture } from "@/ui/minimap";
import { minimapMarks } from "@/ui/minimapMarks";
import { MinimapModeIcon, type ModeIconStage } from "@/ui/minimapModeIcon";
import { MinimapName, minimapPlaceName } from "@/ui/minimapName";
import { MinimapTip } from "@/ui/minimapTip";
import {
  browserMinimapStore,
  nextMinimapMode,
  readMinimapMode,
  rememberMinimapMode,
  type MinimapMode,
  type MinimapModeStore,
} from "@/ui/minimapMode";
import { TOP_RIGHT_EDGE, TOP_RIGHT_LINE, cornerMinimap, topRightColumn } from "@/ui/topRightColumn";
import { canvasImage } from "@/ui/paintKit";
import { PlayerCombat } from "@/render/combat/playerCombat";
import { ClassKitFx } from "@/render/combat/classKitFx";
import {
  BAKE,
  BuildingView,
  DROP_PILE,
  FIXED_LIGHT_CAP,
  GroundLayer,
  Occluders,
  PLACEHOLDER_STONE,
  RUN_WORLD_THEME,
  WORLD_THEMES,
  addBuildings,
  addDressing,
  addPerimeter,
  addProp,
  addRoof,
  addWallPieces,
  addWalls,
  budgetLights,
  buildingAt,
  coverOf,
  dressingStatics,
  floorLook,
  interactablePool,
  planDressing,
  tileHash,
  footprintHitArea,
  hasWallArt,
  housesFrom,
  insideHouse,
  paintDropPile,
  showState,
  slabCover,
  StairsSet,
  TRAIL_BED_DEPTH,
  TrailSet,
  type BuildingPart,
  type BuiltBuilding,
  type Cover,
  type Figure,
  type Occupant,
  type Scenery,
  type Stamp,
  type FixedLight,
  type FixedLightKind,
  type FloorLook,
  type WorldThemeLook,
} from "@/render/world";
import { CHEST, chestFrame, paintChest } from "@/render/world/chest";
import { chestTint } from "@/render/world/challengeLooks";
import { SummoningSet, type SummoningLook, type SummoningTarget } from "@/render/world/altar";
import { RespiteSet } from "@/render/world/respites";
import { WayOutSet, wayOutLight, type WayOutLook } from "@/render/world/wayOut";
import { RevealOutlines, type RevealShape, type RevealSprite } from "@/render/world/revealLook";
import { MerchantSet, merchantLantern, type MerchantLook } from "@/render/world/merchant";
import { EncounterSet } from "@/render/world/encounters";
import { EncounterBodies } from "@/render/world/encounterBodies";
import { OverheadLines } from "@/render/world/overheadLines";
import { CageSet } from "@/render/world/cage";
import { SEAL_GROUND_DEPTH, SealSet, type SealBand, type SealStage } from "@/render/world/seal";
import { MysteryWallSet } from "@/render/world/mysteryWall";
import {
  EscapeDoorUnlocks,
  escapeDoorArt,
  escapeDoorDepth,
  escapeDoorFacing,
  escapeDoorLight,
  escapeDoorLook,
  type DoorFacing,
  type EscapeDoorLook,
  type EscapeDoorShown,
} from "@/render/world/escapeDoor";
import { phaserMysteryWallStage } from "@/render/world/mysteryWallStage";
import type { SealLook } from "@/render/world/sealLooks";
import { TrapSet } from "@/render/world/traps";
import { CHUNK_MAX, ChunkGrid, ChunkVisibility, DUNGEON_CHUNK } from "@/render/world/chunks";
import {
  DUNGEON_CELL,
  RegionGrid,
  dressingRooms,
  dungeonWalls,
  isDungeon,
  sameRegions,
  wallPlan,
  type DungeonMap,
} from "@/render/world/dungeon";
import { buildingWallShadows, dungeonShadows } from "@/render/world/wallShadows";
import { Exploration, KeptFloors, partyPositions, regionAt } from "@/render/world/exploration";
import { BookEffectSet, litPoints, type BookEffectLight } from "@/render/world/bookEffects";
import { BookStateMarks } from "@/render/world/bookStates";
import { FloorLights, transferAltarLight } from "@/render/world/floorLights";
import { Fog, wallLayout } from "@/render/world/fog";
import { dressingStandsBy, planRoomDressing, type DressingPiece } from "@/render/world/runDressing";
import { GROUND_MARGIN } from "@/render/world/scene";
import { SACK, paintSack, sackFrame } from "@/render/world/sack";
import { hiddenCacheLook } from "@/render/world/hiddenCache";
import { thicknessPx, type WallHeight, type WallPiece } from "@/render/world/walls";
import {
  afterFrameSetUp,
  anchorAt,
  boundCamera,
  crispen,
  followWith,
  relayoutOn,
  viewRect,
  viewport,
  zoomWorldView,
} from "@/render/viewport";

/** World px the placeholder roof overhangs its house's walls by. */
const ROOF_EAVE = 5;
/** A world rect grown by `by` on every side. */
const grown = (r: { x: number; y: number; width: number; height: number }, by: number) => ({
  x: r.x - by,
  y: r.y - by,
  width: r.width + by * 2,
  height: r.height + by * 2,
});
/** Px each way of the arcade body a 1x sheet's player sprite has: the 60x60 placeholder's. */
const PLAYER_BODY_PX = 60;
/**
 * A sheet baked at 2x is drawn at half scale (FS-HF0WW). The arcade body is sized off the
 * sprite's scale, so it is sized here from the fixed 1x size to keep the size a 1x sheet's body
 * has; calling it again leaves it as it is.
 */
export function keepBodySize(
  sprite: Pick<Phaser.Physics.Arcade.Sprite, "body">,
  artScale: number,
): void {
  const body = sprite.body as Phaser.Physics.Arcade.Body | null | undefined;
  if (!body || artScale === 1) return;
  body.setSize(PLAYER_BODY_PX / artScale, PLAYER_BODY_PX / artScale, false);
}
/** Screen px of dark beyond the projected diamond the camera may show at the map edge. */
const CAMERA_MARGIN = 160;
/**
 * How strongly the stairs' pool adds at its centre: a touch above a prop light's 0.7, so the
 * stair's foot and lowest treads sit in warm light under the tower's dark ambient (FS-8RBQY §E.3).
 * The manifest names the pool's radius and colour; it has no intensity of its own.
 */
const STAIRS_POOL_INTENSITY = 0.85;
/** The own body's key among the run's player bodies' spec looks: never a player id (FS-1J1CB R21). */
const OWN_BODY = "self";
/**
 * The resolved player's card (FS-QPDKN req 1–6): over the HUD (1000), under the passing notices
 * (2000), which still have the last word while it is up.
 */
const RESOLVED_CARD_DEPTH = 1500;
/**
 * The resolved player's bottom-centre row, WATCH, LEAVE and SETTLEMENT (FS-QPDKN req 3, amended 2026-11-02;
 * FS-GV8WN R21), and the spectate row under the switcher (FS-QPDKN § Change: The party death flow and the
 * spectate switcher, R158): in the HUD band (1000), their hit areas one over it.
 */
const RESOLVED_ROW_DEPTH = 1000;
/** A button over the world: what it says, the name its hit area answers to, what a press does. */
interface ButtonSpec {
  name: string;
  label: string;
  onPress: () => void;
  /** Its press's one sound, read as it is pressed; `menu_click` without one (FS-WDM0X § Pass 2b E3, E5). */
  sound?: () => UiEffect;
}
/** A button as drawn: its face and label, its hit area, and how it is dimmed or taken down. */
interface WorldButton {
  parts: (Phaser.GameObjects.Graphics | Phaser.GameObjects.Text)[];
  hit: Phaser.GameObjects.Rectangle;
  setEnabled(on: boolean): void;
  destroy(): void;
}
const BUTTON_H = RUN_BUTTON_H;
/**
 * Every run button's label (FS-TQZ5J § Change: Batch 6, R121): EB Garamond bold 13 px, letter-spaced 1, the
 * design guideline's label step; each button as wide as its label plus its padding (`buttonWidth`, R122).
 */
const BUTTON_LABEL = { fontSize: "13px", fontStyle: "bold", letterSpacing: 1 } as const;
// The Health and class resource bars stand in the very top left, the party frames under them
// (`RESOURCE_HUD_AT`, FS-77DVN §E.17), the level bar along the bottom middle (`xpBarLayout`, FS-77DVN §A)
// and the ability bar over it (`abilityBarLayout`, FS-Q18Q3 §B): the UI scene's HUD slot stands them
// (FS-TQZ5J § Change: Batch 5, R69, `HUD_PLACES`).
/** The top-right column's corner, now shared with the town and the fields (FS-P0HSP §G.35). */
export { TOP_RIGHT_EDGE };
/**
 * Screen px above a player's marker base (`markerBase`: a baked head, or a placeholder's frame
 * top) to their name label. Markers draw above the light-map and vignette (FS-2325V §C.9). The
 * player has no bar over their own head (FS-8AY7S req 26), so their name sits there too.
 */
const NAME_GAP = 5;

/** What goes with the merchant's body (FS-9JV5K §F R21): the animator it plays, its nameplate, its lantern. */
interface MerchantParts {
  name: Phaser.GameObjects.Text;
  anim?: CharacterAnimator;
  lantern?: LightSource;
  /** Where he stands: his lantern hangs over it. */
  at?: Point;
}
/**
 * A teammate's overhead health bar (FS-8AY7S req 27, `paintTeammateBar`): their name lifts clear of
 * it by this many px. Drawn only while the scene's `showTeammateBars` switch is on, which it is not
 * for now (FS-CH21F R14).
 */
const NAME_OVER_BAR_GAP = 2;

/** A teammate's overhead health bar, and how full it is (null: none drawn). */
interface TeammateBar {
  graphics: Phaser.GameObjects.Graphics;
  fill: number | null;
  /** While the teammate is poisoned: the fill takes the poison tint (FS-5FZ4J §J R55). */
  poisoned: boolean;
}

/**
 * The backing a HUD notice is drawn on, by tone: a success in arcane green, a refusal in lifted
 * oxblood (both as before), and the stairs waiting for the party on the neutral HUD panel.
 */
const NOTICE_BACKING: Record<NoticeTone, number> = {
  done: palette.safe,
  refused: palette.damageBright,
  waiting: palette.hudPanel,
};

/**
 * The keys the run's own ESC menu captured, Enter and 1 and 2 (FS-9K8EZ req 1): the menu and its keys
 * are the UI scene's now (FS-TQZ5J R17, R18), which captures only Esc; the run keeps these captured,
 * so the page's default for them is as it was while the run stands.
 */
const menuKeyCaptures = (): number[] => {
  const codes = Phaser.Input.Keyboard.KeyCodes;
  return [codes.ENTER, codes.ONE, codes.TWO];
};

/** The player's state as the menu reads it (FS-9K8EZ req 2): its rows are right for this and no other. */
interface MenuState {
  resolved: boolean;
}

/** Health the server already sends, run out: a player's death clip plays on it. */
const isDead = (player?: { current_health?: number } | null) =>
  player?.current_health !== undefined && player.current_health <= 0;

/** A room or house, drawn: the `housesFrom` rect, its id the walls' `house_id`, and its parts. */
interface Building {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  doorSide: "top" | "bottom" | "left" | "right";
  wallGroup: Phaser.Physics.Arcade.StaticGroup;
  /** Baked roof pieces, or the placeholder roof: hidden together while the player is inside. */
  roof: { setVisible(visible: boolean): unknown; destroy(): void }[];
  /** The entrance glow (FS-KYPQ9 §H.1); absent only if walls came before the effects runtime. */
  doorMarker?: EntranceMarker;
  // Door properties
  door: Phaser.GameObjects.Graphics;
  doorCollider: Phaser.GameObjects.Rectangle;
  isOpen: boolean;
}

/**
 * Where a fixed light stands, for its building's gate (FS-9PN7X §D.6): the building whose wall it
 * hangs on, or the world point it stands on. With neither (a perimeter slit), it stands outside
 * every room.
 */
interface LightRoom {
  room?: string;
  at?: Point;
}

/**
 * An escape door as drawn: its look as broadcast, its facing from the floor's cells (none standing
 * in the open), and the frame it draws now, `<sheet>/<animation>/<index>` or a scene texture, with
 * that sheet or texture (FS-36KZS §G R38).
 */
interface DrawnEscapeDoor {
  sprite: Phaser.GameObjects.Sprite;
  entityId: string;
  pos: Point;
  look: EscapeDoorLook;
  facing?: DoorFacing;
  drawn?: string;
  sheet?: string;
  /** Its cold pool while unlocked or open, one of the floor's fixed lights, and the look it was made for. */
  pool?: { source: LightSource; look: EscapeDoorLook };
}

/**
 * A dungeon floor as drawn (FS-KE075 §H.44–§H.47): its cells, what stands in each ground chunk,
 * and its fixed lights by chunk, of which only those near the camera are on the light-map; and its
 * fog of war (FS-SRA9J): what the party has explored, and the fog drawn over the rest.
 */
interface DungeonFloor {
  floor: number;
  grid: RegionGrid;
  chunks: ChunkVisibility;
  /** Its fixed lights, each by its chunk and the region it lights (FS-SRA9J §C.12), and those on the light-map now. */
  lights: FloorLights<LightSource>;
  /** The party's exploration of this floor: from nothing on a first visit, as it was left on a return (FS-2A6D8 §G R39). */
  seen: Exploration;
  /** The fog over it, once its walls stand. */
  fog?: Fog;
  /** Its minimap (FS-SRA9J §E), built with the fog and gone with the floor. */
  minimap?: Minimap;
  /** Its minimap's map mode icon, built and gone with it (FS-56CKV §Change: Map mode icon, D4). */
  modeIcon?: MinimapModeIcon;
  /** Its minimap's map name, the floor's, built and gone with it (FS-56CKV §Change: Map name, E6). */
  mapName?: MinimapName;
  /** Its minimap's hovered mark's name, built and gone with it (FS-310T5 §D R24). */
  markTip?: MinimapTip;
  /** Its run dressing, piece by piece, for a container that turns out to stand by one (§H.47). */
  dressed: DressedPiece[];
  /** Its quiet rooms by region id, from its floor map, dressed for ambience (FS-KE075 §Change: Room variety R85). */
  quiet: ReadonlySet<number>;
  /**
   * Its wall pieces as planned, once its walls stand: what a secret door's cracks are laid over
   * (FS-5FZ4J §J R51), and what a mystery wall's section is copied from (FS-36KZS §F R37).
   */
  faces?: readonly WallPiece[];
  /** The flames its wall pieces carry, once its walls stand: what a rebuild of its walls takes away (FS-5FZ4J §J R56). */
  wallLights?: ReadonlySet<LightSource>;
}

/** A dressing piece on a dungeon floor: its sprites and flame, and whether it has given way. */
interface DressedPiece {
  piece: DressingPiece;
  sprites: Phaser.GameObjects.Sprite[];
  lights: LightSource[];
  gone: boolean;
}

/** Limited barrow palette for the wizard-player sprite (0x ints). */
interface WizardPalette {
  hat: number;
  hatShade: number;
  band: number;
  robe: number;
  robeShade: number;
  robeLight: number;
  face: number;
  eye: number;
  staff: number;
  orb: number;
  orbGlow: number;
  ink: number;
}

/** Limited barrow palette for the knight-player sprite (0x ints). */
interface KnightPalette {
  helm: number;
  helmShade: number;
  helmLight: number;
  plate: number;
  plateShade: number;
  plateLight: number;
  surcoat: number;
  surcoatShade: number;
  visor: number; // bright slit
  visorGlow: number; // soft halo (rendered semi-transparent)
  sword: number;
  swordHilt: number;
  shield: number;
  shieldTrim: number;
  ink: number;
}

/** Limited barrow palette for the archer-player sprite (0x ints). */
interface ArcherPalette {
  hood: number;
  hoodShade: number;
  leather: number;
  leatherShade: number;
  trim: number;
  face: number;
  eye: number;
  bow: number;
  string: number;
  ink: number;
}

/** How a projectile is drawn in flight, shared with the field scene (FS-JTNPR req 20, 23). */
export { projectileFlightOf };

export class BarrowspireScene extends Phaser.Scene {
  /** The local player's sprite, drawn at the projection of `playerPos`. */
  private player?: Phaser.Physics.Arcade.Sprite;
  /**
   * The local player's world position as rendered (eased toward the server's).
   * Every gameplay calculation uses this, never `player.x/y`, which are screen
   * coordinates. CONTEXT.md "World position".
   */
  private playerPos?: Point;
  private otherPlayers: Map<string, Phaser.Physics.Arcade.Sprite> = new Map();
  /** Eased world positions of other players; their sprites sit at the projection. */
  private otherPlayersPos: Map<string, Point> = new Map();
  /** The bodies an armed page may snap to, as the last state left them (`seeAimAllies`). */
  private aimAllies: readonly AimBody[] = [];
  /** The interactables an armed interactable page may snap to, named once per state (`aimScene`). */
  private readonly aimCandidates = new AimCandidates();
  private otherPlayersTargets: Map<string, { x: number; y: number }> =
    new Map();

  // leg graphics for walking animation
  private playerLegs?: Phaser.GameObjects.Graphics;
  /** The health bar over each teammate's head, by player id (FS-8AY7S req 27). */
  private teammateHealthBars: Map<string, TeammateBar> = new Map();
  /**
   * Whether those bars are drawn at all. Off for now: teammates' health lives in the party
   * frames, and FS-CH21F R14 supersedes FS-8AY7S req 27 with no overhead bars over players.
   */
  private showTeammateBars = false;
  /** The warm pool the player carries. Built once; only ever repositioned. */
  private otherPlayersLegs: Map<string, Phaser.GameObjects.Graphics> =
    new Map();
  /** One of eight world directions (FS-2325V §A.6); "se" faces the viewer. */
  private playerFacing: Facing8 = "se";
  private walkPhase = 0;
  private otherPlayersFacing: Map<string, Facing8> = new Map();
  private otherPlayersWalkPhase: Map<string, number> = new Map();
  private playerTexturePrefix: string = "player_warrior";
  private otherPlayersClass: Map<string, string> = new Map();
  /**
   * Each player's baked character sheet (FS-2325V §E.4). When a sheet is not `baked` the player
   * keeps its placeholder texture, facing swaps and drawn legs above.
   */
  private playerAnim?: CharacterAnimator;
  private otherPlayersAnim: Map<string, CharacterAnimator> = new Map();
  /**
   * Each player body's head sprite (FS-4X983 R19), the own under {@link OWN_BODY}, every other by its
   * player id: stood over its body in the display list, destroyed with it, set to the body's frame and
   * display state once everything has drawn the body this frame ({@link followHeads}).
   */
  private heads: Map<string, Phaser.GameObjects.Sprite> = new Map();

  // username labels
  private playerNameText?: Phaser.GameObjects.Text;
  /** The title lines under the names (FS-E1ZDG §K.41), the player's own and each other's; none before the pick. */
  private playerTitle?: NameplateTitle;
  private otherPlayersTitles: Map<string, NameplateTitle> = new Map();
  private otherPlayersNameTexts: Map<string, Phaser.GameObjects.Text> =
    new Map();

  // HP change tracking for damage flash
  private otherPlayersPrevHp: Map<string, number> = new Map();
  /**
   * The local player's health in the last state that had it: the hurt flash and the container
   * view's close on a hit both read it. Unset until a start's first state, so that one is no hit.
   */
  private ownHealth?: HealthSeen;

  // Controls
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: {
    up: Phaser.Input.Keyboard.Key;
    down: Phaser.Input.Keyboard.Key;
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
  };

  /**
   * `end_game` has arrived: the run is over, and nothing in it answers any more. No card goes up
   * (FS-GV8WN R24); the settlement record, if open, holds the return to the town (R23).
   */
  private runEnded = false;
  /**
   * Holds the hub `world_entered` while the settlement record is open, until it is closed
   * (FS-GV8WN R23). Read by the `world_entered` handler in `PhaserGame.tsx`.
   */
  readonly resultHold = new ResultHold();
  /**
   * The settlement record (FS-GV8WN R21): its content from the first `settlement` on, opened by it,
   * then closed and reopened by the player until the scene stops (R22). The UI scene draws it from
   * this, handed through the bridge (FS-TQZ5J § Change: Phase 3, R52, R57).
   */
  private record?: { view: RecordView; open: boolean };
  /** The resolved player's card (FS-QPDKN req 1): up until Watch is pressed or `end_game`. */
  private resolvedCard?: Phaser.GameObjects.Container;
  /** What the card shows, to build it again at the centre when the logical view changes. */
  private resolvedCardView?: Extract<ResolvedView, { kind: "dead" }>;
  /** An escaped player with a teammate still in play, not yet watching: Watch stands in the row. */
  private canWatch = false;
  /**
   * This player has been seen escaped in this run, watching or not: Leave stands in the row
   * (FS-GV8WN R25). Sticky until the run resets, so a state that drops their own (the broadcast no
   * longer sending an escaped player) keeps it, and one that merely lacks it never raises it.
   */
  private canLeave = false;
  /**
   * This player has fallen in this run, seen in a state or told by their record (FS-QPDKN § Change: The party
   * death flow and the spectate switcher, R151): their row stands only while they watch. Sticky until the run
   * resets.
   */
  private fell = false;
  /** The own bars and ability bar as the first state out of the delve drew them, held for the run (R168; FS-Q18Q3 R30). */
  private heldHud?: OwnHud;
  /**
   * The bottom-centre row as drawn: which buttons, by name, the buttons themselves, and its Leave
   * when it holds one, so a pending leave dims it as it dims the dead player's.
   */
  private row: { names: string; buttons: WorldButton[]; leave?: WorldButton; span: RowSpan | null } = {
    names: "",
    buttons: [],
    span: null,
  };
  /** The teammate this resolved player watches through (req 7); set only while spectating. */
  private watchedPlayerId?: string;
  /** The sprite the camera was last latched onto while spectating, so it is latched once. */
  private followedSprite?: unknown;
  /**
   * The run `world_entered` put us in. The server may still broadcast another world this
   * member has a body in (a stale run, the hub); drawing those frames here would snap the
   * player between two positions every tick.
   */
  private sessionID?: string;
  /**
   * Whether this start is an arrival (FS-PQ2TW R5–R8): decided once, at the world switch, and
   * handed over in the start data. A start with no verdict is no arrival. An arrival is dark from
   * `create` and plays its floor's card at the first broadcast; a return plays nothing. A climb
   * is not a world switch (ADR-0015): the run detects it itself.
   */
  private arrival = false;
  /**
   * "◄ <name> ►", whose eyes and how to switch (req 9; FS-QPDKN § Change: The party death flow and
   * the spectate switcher, R159–R163); up while spectating, over the spectate row. With the key it was drawn
   * for, so it is drawn again only when what it shows or where it stands changes.
   */
  private switcher?: { piece: SpectateSwitcher; key: string };
  /** How this player is out of the delve, while the card or the spectate view is up (req 2, 10). */
  private resolvedKind?: ResolvedKind;
  /**
   * The dead player's way out on their card (req 2, 13). Every other LEAVE is the row's (`row.leave`): the
   * escaped player's, and the spectator's (FS-QPDKN § Change: The party death flow and the spectate
   * switcher, R158).
   */
  private leaveButton?: WorldButton;
  /** A `leave_run` is on its way and unanswered: further presses send nothing (req 13). */
  private leavePending = false;
  /** The server's one-shots, held from init until create is done (FS-C4JWH Edge States). */
  private held?: HeldMessages;
  private oneShots?: OneShotHandlers;
  /** A `forfeit_run` is on its way and unanswered: Fall is dimmed until a reply or the death (req 3). */
  private fallPending = false;
  /** Whether the last frame sent a stride, so the menu that interrupts it can stop it once (req 5). */
  private striding = false;
  /** The menu's keys the run keeps captured while it stands, handed back on its stop (`menuKeyCaptures`). */
  private menuKeysCaptured: number[] = [];
  private readonly watchSpec: ButtonSpec = {
    name: "watch-the-delve",
    // the owner's words (FS-TQZ5J § Change: Batch 6, R120)
    label: "WATCH",
    onPress: () => this.startWatching(),
  };
  private readonly leaveSpec: ButtonSpec = {
    name: "leave-the-barrow",
    label: "LEAVE",
    onPress: () => this.leaveTheBarrow(),
  };
  private readonly settlementSpec: ButtonSpec = {
    name: "settlement",
    label: "SETTLEMENT",
    onPress: () => this.toggleRecord(),
    // the record brought back is a popup at the player's hand; taken down, an ordinary press (E3)
    sound: () => (this.record?.open ? "menu_click" : "dialog_open"),
  };
  /**
   * Whether this run's end has popped up (FS-WDM0X § Pass 2b E1; FS-TQZ5J § Change: Phase 2, R47):
   * the first of the resolved card and the settlement record to appear chimes and shuts the party
   * panel, the other nothing more.
   */
  private endPopped = false;
  /** Whether the UI scene was last told the ability bar is live, up and not held (FS-84N1G R4; FS-Q18Q3 R42). */
  private barLive = false;
  /** Tab, the next player to watch (req 8); made with the run, removed with it. */
  private tabKey?: Phaser.Input.Keyboard.Key;
  /**
   * What the player's actions that can open or close a window, and the minimap's step, run through:
   * the game's UI bridge, to the UI scene's interface sounds (FS-TQZ5J R12, R22; FS-WDM0X S9). Its
   * game's, from create on, before anything that hears a player; until then, and in a game lent no
   * bridge, each action runs as it is. Nothing the game does on its own comes through here (S4).
   */
  private ui: WorldUi = NO_UI;
  /**
   * The gameplay sound effects' player (FS-AND39 R16), made in `create`, for the world's own plays: the
   * monster hits, the player's own wound, the four casts, a take sent.
   */
  private gameplaySounds?: GameplaySounds;
  /**
   * The tower's music (FS-28DDG § Change: The tower's music on every floor of a run, W2): made with
   * the first run, and kept with this scene instance, which is this game's, across its stops, as
   * the fade-out outlives the stop (R3). A climb rebuilds the floor inside the running scene and
   * leaves it be (W3).
   */
  private music?: WorldMusic;
  /**
   * The player's own class kit drawn (FS-MAMHR §G.32–§G.36, FS-JTNPR req 11), shared with the
   * field scene: the merc's cut, riposte, stance and parry flash, the archer's aim line, and the tree
   * abilities' looks on this run's effects runtime (FS-04EEA §H R43–R46).
   */
  private readonly kit = new ClassKitFx(this, { fx: () => this.fx, art: () => this.art });
  /** This player's level, for the "Requires level N" hints (req 45); unknown until the server sends it. */
  private characterLevel?: number;

  // Game state
  private gameStateUnsubscribe?: () => void;
  private connectionStatusUnsubscribe?: () => void;
  private targetPosition: { x: number; y: number } | null = null;
  /**
   * The roll this client predicts on its own body (FS-7P736 R14): while it stands, the body is drawn where it
   * says instead of easing toward `targetPosition`; once it lets go the ease takes the body back to the server.
   */
  private readonly rolled = new RollPrediction();
  /**
   * Who is drawn rolling (FS-7P736 R15): the own body under {@link OWN_BODY} from its press, every other
   * delver by player id from `other_players[].roll`; and the in-code tumble over a sheet with no baked roll.
   */
  private readonly rollDraws = new RollBodies();
  private readonly tumble = new RollTumble();

  // 地圖大小: the floor's own, from its floor map (FS-KE075 §H.42); none until a map sizes it
  private mapWidth = 0;
  private mapHeight = 0;
  /**
   * The size the camera, physics and ground were fitted to, the dungeon cells the ground was
   * painted under (none on a floor of buildings), and the floor it was last fitted for; none before
   * the first map.
   */
  private fittedTo?: { width: number; height: number; cells?: RegionGrid; floor: number };
  /** The dungeon floor being drawn (FS-KE075 §H.44–§H.47); none on a floor of buildings. */
  private dungeon?: DungeonFloor;
  /** Each dungeon floor's exploration kept for the run, the floor left's put back on return (FS-2A6D8 §G R39). */
  private readonly keptFloors = new KeptFloors();
  /** The floor whose map is built (FS-KE075 §H.43): none until one is, and none after a teardown. */
  private builtFloor?: number;
  /** The built floor's walls, as its map gave them: what the dressing keeps clear of. */
  private floorWalls: WallState[] = [];
  /** Asks for a floor's map while a snapshot's floor has none (FS-KE075 §H.41). */
  private readonly mapWait = new FloorMapWait();
  private floorMapUnsubscribe?: () => void;

  // 建築
  private buildings: Building[] = [];
  private outsideObjects: Phaser.GameObjects.GameObject[] = [];
  /**
   * The rooms as the player sees them from where they stand (ADR-0036, FS-9PN7X): each drawn in
   * both its looks, what covers the player, their silhouette and the indoor blackout. Made with
   * the first floor's walls, cleared at each floor's teardown, gone with the run.
   */
  private view?: BuildingView;
  /**
   * The fixed lights standing in a building, with their own intensity: lit only while the player
   * is in it (FS-9PN7X §D.6). `hung` marks a light on the room's own walls, which goes when the
   * room is redrawn. Stamped with the floor, forgotten with it.
   */
  private roomLights: { room: string; source: LightSource; intensity: number; hung: boolean }[] = [];
  /**
   * Every other fixed light (hall sconces, braziers, the stairs and interactable pools in the
   * halls, the perimeter's slits), with its own intensity and where it stands: out, pool and halo,
   * while the player is in a room it is not in (the owner's addition 1). Forgotten with the floor.
   */
  private hallLights: { source: LightSource; intensity: number; at?: Point }[] = [];
  /** An exterior house's roof as cover, baked pieces or the placeholder slab (§E.1). */
  private roofCover: Cover[] = [];

  // 寶箱 (從後端同步) — `pos` is the world position; the sprite is drawn at its projection.
  // Drop piles with loot left in them are held here too: they open and loot like a chest, but the
  // fog shows them by the monster rule (FS-SRA9J §D.16)
  private chests: Map<
    string,
    { sprite: Phaser.GameObjects.Sprite; entityId: string; pos: Point; pile: boolean }
  > = new Map();

  // 逃脫門 (從後端同步): each with its look as broadcast, its facing from the floor's cells (none
  // standing in the open), and the frame it draws now (FS-36KZS §G R38)
  private escapeDoors: Map<string, DrawnEscapeDoor> = new Map();
  /** The escape doors' unlocks played this run, kept across floors (FS-36KZS §G R39). */
  private escapeDoorUnlocks = new EscapeDoorUnlocks({ reducedMotion: prefersReducedMotion() });
  /** The frame's time, ms, as `update` was handed it: what a door's unlock is timed by. */
  private frameNow = 0;

  // 開關/按鈕 (從後端同步)
  private switches: Map<
    string,
    { sprite: Phaser.GameObjects.Sprite; entityId: string; pos: Point }
  > = new Map();

  /** Stairs up to the next floor, from state (FS-F6F88 req 30); none on the top floor. */
  private stairs = new StairsSet<Phaser.GameObjects.Sprite>({
    add: (at) => this.addStairs(at),
    stand: (sprite, at) => standAt(sprite, at),
  });

  /** Stairs down to the kept floor below, from state (FS-2A6D8 §G R36); none on the run's first floor. */
  private stairsDown = new StairsSet<Phaser.GameObjects.Sprite>({
    add: (at) => this.addStairsDown(at),
    stand: (sprite, at) => standAt(sprite, at),
  });

  /**
   * The Tome of Filth and the Altar of Consecration, from state (FS-3103M §I R27): baked props on
   * the resident `summoning` group, the altar's frame following `burned`.
   */
  private summoning = new SummoningSet<Phaser.GameObjects.Sprite>({
    add: (look, at) => this.addSummoning(look, at),
    show: (sprite, look) => showState(sprite, this.art, look.sheet, look.frame),
    stand: (sprite, at) => standAt(sprite, at),
  });

  /**
   * A sealed floor's seal pieces, gate and pits, from state (FS-5FZ4J §J R51): baked props on the
   * resident `sealed` group, each in the frame its state names; a stone block slides each frame.
   */
  private readonly sealStage: SealStage<Phaser.GameObjects.Sprite> = {
    add: (look, at, band, layer) => this.addSealPiece(look, at, band, layer),
    show: (sprite, look) => showState(sprite, this.art, look.sheet, look.frame),
    stand: (sprite, at, layer) => this.standSealPiece(sprite, at, layer),
    glow: (sprite, at, on, kind) => this.glowSealPiece(sprite, at, on, kind),
    decal: (look, at, depthAt) => this.addSealDecal(look, at, depthAt),
  };
  /**
   * And each detected mystery wall in its own look (FS-36KZS §F R37): its seam, dust and cracks while
   * the player shifts it, the section sinking on opening; its section copied from the floor's own
   * wall pieces in the floor's colour. Under reduced motion, no dust and no sink.
   */
  private seal = new SealSet<Phaser.GameObjects.Sprite, WallPiece>(
    this.sealStage,
    new MysteryWallSet(
      phaserMysteryWallStage(this, () => this.art, () => this.currentFloorLook().ground.tint),
      { reducedMotion: prefersReducedMotion() },
    ),
  );
  /**
   * A floor's healing fountain and the hallowed altar, from state (FS-5FZ4J §J R51, R52): baked props
   * on the resident `sealed` group, drawn, stood and lit through the seal's own stage; the altar's
   * candles burn while it is dormant. And the Altar of Transferring Light (FS-544VP §E R26), from its
   * own sheet once the manifest holds it, a stand-in until then, its held light always lit.
   */
  private respites = new RespiteSet<Phaser.GameObjects.Sprite>(this.sealStage, (sheet) => this.art.has(sheet));
  /**
   * The top floor's way out once its boss has fallen, from state (FS-R82P4 §E R18): the escape
   * door's open frame under its pale tint, stood and occluded as the escape door is; E reaches it last.
   */
  private wayOut = new WayOutSet<Phaser.GameObjects.Sprite>({
    add: (look, at) => this.addWayOut(look, at),
    stand: (sprite, at) => {
      standAt(sprite, at);
      this.lightWayOut(at);
    },
  });
  /** The pool the way out stands in while it stands (FS-R82P4 §E R18), a fixed light of kind `way_out`. */
  private wayOutPool?: LightSource;
  /**
   * Left Alt held (FS-0CQS4 §F R31, R37): whether the outlines show. Bound with the run's keys, let go of
   * on a blur, the menu, chat, a floor change and a stop.
   */
  private readonly revealKey = new RevealKey();
  /**
   * The reveal key's outlines (FS-0CQS4 §F R35): drawn each frame it is held, once the camera is set up
   * for the frame (`stopReveal`), round what this frame draws for each interactable in view.
   */
  private readonly reveal = new RevealOutlines({
    image: () => this.add.image(0, 0, "__DEFAULT"),
    strokes: () => this.add.graphics(),
  });
  private stopReveal?: () => void;
  /**
   * The floor's wandering merchant, from state (FS-9JV5K §F R21): his own sheet on the on-demand
   * `merchant` group, his stand-in until it lands, with his nameplate and lantern light, which go
   * with his body ({@link merchantParts}).
   */
  private merchant = new MerchantSet<Phaser.GameObjects.Sprite>(
    {
      add: (look, at) => this.addMerchant(look, at),
      wear: (body, look) => this.dressMerchant(body, look),
      stand: (body, at) => this.standMerchant(body, at),
    },
    () => (this.art ? { has: (sheet) => this.art.has(sheet), fetch: (group, landed) => this.onDemand?.fetch(group, landed) } : undefined),
  );
  /** The merchant's nameplate and lantern, by his body: what goes with it. */
  private readonly merchantParts = new Map<Phaser.GameObjects.Sprite, MerchantParts>();
  /** The wares panel's run side (FS-9JV5K §F R22, R23): whose panel is open and the purchase in flight. */
  private readonly trade = new WaresTrade();
  /** The gear's Drink in flight (FS-9JV5K §F R24): a second press on it sends nothing until it is answered. */
  private readonly drinking = new DrinkInFlight();
  /** The wares last handed to the UI scene, as a key: a state that changes nothing hands nothing. */
  private shownWaresKey = "";
  /** The pick's run side at the Altar of Transferring Light (FS-544VP §E R28, R29): the altar it is open at and what it lists. */
  private readonly altarPick = new AltarPick();
  /** The pick last handed to the UI scene, as a key: a state that changes nothing hands nothing. */
  private shownPickKey = "";
  /** The scene's on-demand art (ADR-0071), what the merchant's group is fetched through. */
  private onDemand?: OnDemandArt;
  /**
   * The encounter NPCs' bodies, plates and over-head lines on this scene (FS-4EC7Z §G R29, R30): the
   * stage the encounter set and the lines draw through.
   */
  private readonly encounterBodies = new EncounterBodies(this, () => this.art);
  /**
   * A floor's encounter NPCs, from state (FS-4EC7Z §G R29): their looks on the on-demand `encounter`
   * group, its stand-in until it lands, each with its plate (an ally's the ally plate); E talks.
   */
  private encounters = new EncounterSet<Phaser.GameObjects.Sprite>(this.encounterBodies, () =>
    this.art
      ? {
          has: (sheet) => this.art.has(sheet),
          carries: (sheet, clip) => this.art.animationKey(sheet, clip) !== undefined,
          fetch: () => this.fetchEncounterArt(),
        }
      : undefined,
  );
  /** What the encounter NPCs say, over their heads for 4 s, once per `line_at` (FS-4EC7Z §G R30). */
  private npcLines = new OverheadLines<Phaser.GameObjects.Text>(this.encounterBodies, encounterLineText);
  /** The Captives' cage and its key, from state (FS-4EC7Z §G R31): baked props on the resident `sealed` group. */
  private cages = new CageSet<Phaser.GameObjects.Sprite>({
    add: (look, at, depthAt) => {
      const { sprite } = addProp(this, this.art, look.sheet, at, { animation: look.frame });
      sprite.setDepth(worldDepth(depthAt.x, depthAt.y, 1));
      return sprite;
    },
    show: (sprite, look) => showState(sprite, this.art, look.sheet, look.frame),
  });
  /** The encounters' events against the previous broadcast, a first one the baseline (FS-4EC7Z §G R31, R33). */
  private encounterWatch = new EncounterWatch();
  /** The challenge rooms' events against the previous broadcast, a first one the baseline (FS-9TR4A §F R41). */
  private challengeWatch = new ChallengeWatch();
  /** The player's contract's end against the previous broadcast, a first one the baseline (FS-4EC7Z §G R34). */
  private contractWatch = new ContractWatch();
  /** The contract's heading line last handed to the UI scene: a state that changes nothing hands nothing. */
  private shownContractLine: string | null = null;
  /**
   * A floor's detected traps, from state (FS-5FZ4J §J R51): baked props on the resident `sealed`
   * group, faint while they wait, sprung at full strength when they fire.
   */
  private traps = new TrapSet<Phaser.GameObjects.Sprite>({
    add: (look, at, alpha) => addProp(this, this.art, look.sheet, at, { animation: look.frame }).sprite.setAlpha(alpha),
    show: (sprite, look, alpha) => {
      showState(sprite, this.art, look.sheet, look.frame);
      sprite.setAlpha(alpha);
    },
    spring: (sprite, look, settle) => this.springTrap(sprite, look, settle),
    // a trap a page revealed is washed in the finding's ochre (FS-X2CMM §J R49)
    reveal: (sprite, revealed) => void (revealed ? sprite.setTint(palette.bookEffect.revealedTrap) : sprite.clearTint()),
  });
  /** The player's own statuses against the previous broadcast, a first one the baseline (FS-5FZ4J §J R53). */
  private statusWatch = new StatusWatch();
  /** The seal pieces laid on the ground, which keep the ground band as they stand. */
  private sealGround = new WeakSet<Phaser.GameObjects.Sprite>();
  /** The flame each seal brazier's sheet declares, by its sprite: lit only while the brazier is (I-5FZ4J-8). */
  private sealLights = new Map<Phaser.GameObjects.Sprite, LightSource>();
  /** Which of those are the Altar of Transferring Light's held light, made in code (FS-544VP §E R26). */
  private transferLights = new WeakSet<LightSource>();
  /** The seal's events against the previous broadcast, a first one the baseline (FS-5FZ4J §I R48, §J R53). */
  private sealWatch = new SealWatch();
  /** The Braziers window's countdown, and whether the HUD needs telling (R53). */
  private sealWindow = new SealWindowClock();
  /** A challenge vault's winch window, on the same countdown (FS-9TR4A §F R42). */
  private winchWindow = new WinchWindowClock();
  /** The seal's reply lines, the shrine's turning with each read this run (R53). */
  private sealReplies = new SealReplies();

  /**
   * Burning trails, from state (FS-4R9M9 req 56, 61): a ground bed and an additive glow each,
   * named for the trail they burn for.
   */
  private trails = new TrailSet<Phaser.GameObjects.Graphics>({
    bed: (id) => this.add.graphics().setDepth(TRAIL_BED_DEPTH).setName(`trail:${id}:bed`),
    glow: (id) =>
      this.add
        .graphics()
        .setDepth(HALO_DEPTH)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setName(`trail:${id}:glow`),
    // the glow sorts above the roofs: like a sconce's halo, it is only in sight while no roof the
    // player is outside of stands over either end of the trail
    glowShown: (trail) => !this.underRoof(trail.from) && !this.underRoof(trail.to),
  });

  /**
   * The class book's world effects, from state (FS-X2CMM §I R47): a witchlight's globe and its halo over the
   * light-map, with its pool; a rune's ring on the floor and its flash; a draught's flask in an amber pool.
   */
  private bookEffects = new BookEffectSet<Phaser.GameObjects.Graphics>({
    layer: (id, kind, at) => {
      const g = this.add.graphics().setName(`book:${id}:${kind}`);
      if (kind === "ground") return g.setDepth(TRAIL_BED_DEPTH);
      if (kind === "body") return g.setDepth(worldDepth(at.x, at.y, 1));
      return g.setDepth(HALO_DEPTH).setBlendMode(Phaser.BlendModes.ADD);
    },
    light: (spec): BookEffectLight =>
      this.lightMap?.addTransient(spec) ?? { ...spec, remove: () => undefined },
    cell: () => this.dungeon?.grid.cell ?? DUNGEON_CELL,
    reducedMotion: prefersReducedMotion(),
  });

  /**
   * The class book's states on every body, from state (FS-X2CMM §I R47): afloat's shadow and lift, hardened's
   * sheen, the long night's ring, tracker's eye's ring, the draught's heal, each on its body's drawn feet.
   */
  private bookStates = new BookStateMarks<Phaser.GameObjects.Graphics>({
    layer: (body, state, kind) => {
      const g = this.add.graphics().setName(`book:${body}:${state}:${kind}`);
      return kind === "ground" ? g.setDepth(TRAIL_BED_DEPTH) : g;
    },
    reducedMotion: prefersReducedMotion(),
  });

  // 牆壁 (從後端同步) — baked wall pieces and posts (FS-2325V §C.2), or the
  // placeholder blocks without a manifest; either way, one-tile pieces sorted by footprint.
  // A room's walls are drawn with their room (`rooms`), so they hold no pieces here: only the
  // room they belong to. A wall of no room keeps its pieces and its footprint's centre, which the
  // hide rule reads (FS-9PN7X §C.1)
  private walls: Map<
    string,
    { pieces: BuildingPart[]; entityId: string; houseId?: string; pos?: Point }
  > = new Map();

  // 門 (從後端同步) — the baked door showing its state's frame (FS-2325V §C.4); without a
  // manifest, the placeholder slab on its own lifted plane. `pos` is the closed door's
  // centre, the point interaction is measured from
  private serverDoors: Map<
    string,
    {
      sprite?: Phaser.GameObjects.Sprite;
      slab?: { rect: Phaser.GameObjects.Rectangle; plane: WorldPlane };
      /** In a room's wall: part of the room, so it covers the player from outside (§E.1). */
      inRoom: boolean;
      entityId: string;
      isOpen: boolean;
      pos: Point;
    }
  > = new Map();
  private serverBuildingsCreated = false;
  /** The placeholder floor drawn under each house when there is no baked ground to paint it on. */
  private houseFloors: Phaser.GameObjects.GameObject[] = [];

  /**
   * 寶箱跳窗: the satchel a coffer opens into (FS-2325V §D), the UI scene's, reached through the bridge:
   * what it is open for read from the UI's state, its open, items and close told (FS-TQZ5J § Change:
   * Phase 3, R52, R53).
   */
  private readonly containerView = worldContainer(() => this.ui);
  /** Where the player stood as the server had them when the view opened (FS-1D6BX R27, M2). */
  private readonly viewBaseline = new ViewBaseline();
  /**
   * The shut container the player reached for, until the server answers: its coffer opens on the
   * state that shows it open, never before, so a refused reach shows no coffer (FS-KE075 §J R60).
   */
  private reaching?: string;
  /**
   * What the states have shown of that reach: once one shows the player's timed open on it, the
   * reach is given up when their position changes from that state's, and when the timed open is
   * gone with the container still shut (FS-MQYEX R26).
   */
  private reachSeen: ReachSeen = reachMade();
  /**
   * The player's own timed open as the last state carried it, when that state arrived, and the
   * open bar drawn for it over the container (FS-MQYEX R22). Unset while no state carries one:
   * the bar only shows what the server counts, and never opens anything.
   */
  private timedOpen?: { open: TimedOpenState; seenAt: number; bar: Phaser.GameObjects.Graphics; label?: Phaser.GameObjects.Text };
  /**
   * The cast bar under the player's feet while their own `book.casting` is present (FS-X2CMM R43), with the
   * page's roundel on its left: screen-fixed, set each frame once the camera is (`stopCastBar`), so the
   * roundel and the bar stand together on the feet. It follows the player, so it is the world's (ADR-0086 2.1).
   */
  private readonly castBar = new CastBar({
    graphics: () => this.add.graphics().setScrollFactor(0).setDepth(MARKER_DEPTH.bar).setName("cast-bar"),
    roundel: (page) =>
      new PageRoundel({ scene: this, depth: MARKER_DEPTH.bar + 1, icon: PAGE_ICONS[page], size: PAGE_ROUNDEL_SIZE.castBar, name: page }),
  });
  /** Stops the cast bar hearing the main camera's frames. */
  private stopCastBar?: () => void;

  /** The player's strike and casts, shared with the field scene (FS-X2F2H §Requirements 56). */
  private readonly combat = new PlayerCombat(
    {
      sendMessage: (action, payload) => socketManager.sendMessage(action, payload),
      later: (ms, fn) => this.time.delayedCall(ms, fn),
      now: () => this.time.now,
      // a cast sent over a living, shown monster names it the last-hit one (FS-48CTQ §C.6)
      castSent: () => {
        const named = castTarget(this.monsters?.hoveredId, this.monsters?.targetable() ?? []);
        if (named) this.lastHit.aimed(named, this.time.now);
      },
    },
    {
      slash: (from, to) => this.playWarriorSlashEffect(from.x, from.y, to.x, to.y),
      dash: (from, to) => this.playWarriorDashEffect(from.x, from.y, to.x, to.y),
      arrow: (from, to) => {
        if (this.fx) playArrowRelease(this.fx, "self", from, to);
      },
      fireball: (from, to) => {
        if (this.fx) playFireballCast(this.fx, "self", from, to);
      },
      cut: (from, to) => this.kit.playCut(from, to),
      riposte: (from, to) => this.kit.playRiposte(from, to),
      parry: () => this.kit.raiseParry(this.time.now),
      // the Shadow Shot's for a Shadow Ranger, the Heavy Shot's for any other archer (FS-1J1CB §F R41)
      shadowShot: (from, to, shadow) => {
        if (this.fx) playArcherShotRelease(this.fx, "self", from, to, shadow);
      },
      aim: (from, ready, shadow) => this.drawAim(from, ready, shadow),
      endAim: () => this.endAimDrawing(),
      // key 3's Arrow Rain aim circle, a world effect the run draws (FS-04EEA R38; ADR-0086 2.2)
      rainAim: (centre) => this.kit.rainAim(centre),
      endRainAim: () => this.kit.endRainAim(),
      // the armed class book page's reticle, a world effect the run draws (FS-X2CMM R41; ADR-0086 2.2)
      reticle: (reticle) => this.kit.reticle(reticle),
      endReticle: () => this.kit.endReticle(),
      // the tree abilities' looks, world effects the run draws, the caster's own (FS-04EEA §H R42–R46)
      earthbreaker: (from) => this.kit.earthbreaker(from),
      blink: (from) => this.kit.blink(from, this.time.now),
      settleTheDebt: (from, charges) => this.kit.settleTheDebt(from, charges),
      arrowRain: (from, centre) => this.kit.arrowRain(from, centre),
      // a charge only when one carries the player (FS-3V7GC R6): every other clip is the plain attack
      attackClip: (aim, swing) =>
        swing === undefined
          ? this.playerAnim?.attack(this.time.now, aim)
          : this.playerAnim?.attack(this.time.now, aim, swing),
      // the lockout and the Shadow Shot hold are the bar's to show (FS-Q18Q3 R22, R23, R40)
      abilityChanged: () => this.showOwnHud(),
      // each class's ability sounds as it is sent (FS-AND39 R4)
      abilityCast: (ability) => this.gameplaySounds?.play(ability),
    },
    () => this.lastGameState?.current_player,
  );
  /** Projectiles in flight: baked body, trail, riding light, impact (FS-KYPQ9 §E.2–§F.4). */
  private projectiles?: ProjectileFlights;
  /** The map floor, a world-coordinate plane; house floors are added to it. */
  private groundPlane?: WorldPlane;
  /** Baked art (FS-2325V §B.6); an empty library draws placeholders. */
  private art!: ArtLibrary;
  /**
   * The run's groups and its own player's spec look, decided at preload (FS-1J1CB R20); the same
   * set registered in create.
   */
  private artGroups: SceneGroups = SCENE_ART.BarrowspireScene;
  /** The player bodies' spec looks, fetched as the state carries them (FS-1J1CB §C R19, R21). */
  private looks?: SpecLooks;
  /** Baked ground, when the manifest has it; otherwise `groundPlane` is the placeholder floor. */
  private groundLayer?: GroundLayer;
  /** How this run is drawn: its world theme's look (FS-8RBQY §A). */
  private worldLook: WorldThemeLook = WORLD_THEMES[RUN_WORLD_THEME];
  /** The tower's outer wall around this floor (FS-8RBQY §B.5); rebuilt for each floor. */
  private perimeter?: Phaser.GameObjects.Sprite[];
  /**
   * What this floor is drawn with: its band's ground, walls and dressing, and its seed
   * (FS-8RBQY §C.1–§C.3). Resolved from the floor's first broadcast, forgotten at `leaveFloor`.
   */
  private floorLook?: FloorLook;
  /** This floor's run dressing (FS-8RBQY §C.4); built once its static entities are known. */
  private dressing?: Phaser.GameObjects.Sprite[];
  /** The same dressing, each piece with where it stands, for the hide rule (FS-9PN7X §C.2). */
  private dressingAt: { sprite: Phaser.GameObjects.Sprite; pos: Point }[] = [];
  /** Fixed lights built this broadcast, waiting on the floor's light budget (FS-8RBQY §C.6). */
  private pendingLights: FixedLight<{ source: LightSource } & LightRoom>[] = [];
  /** How many fixed lights this floor has stamped so far. */
  private stampedLights = 0;
  /**
   * The containers whose pool this floor has queued, by entity id: on a dungeon floor a container
   * leaves the snapshot and comes back (FS-KE075 §H.48), and keeps the one pool it has.
   */
  private pooledContainers = new Set<string>();
  /** FS-2325V §C.7: replaces the overlay torch pool. */
  private lightMap?: LightMap;
  /** Every world effect's sprites, emitters, tweens and lights, by owner (FS-KYPQ9 §B.9). */
  private fx?: EffectsRuntime;
  /** The stun tell over each stunned monster's head, for every viewer (FS-04EEA §H R47). */
  private stunTells?: StunTells;
  /** The warrior's charge kicking dust at their drawn feet while the server carries it (§D.2). */
  private charge?: Charge;
  /** The struck-character tint (FS-KYPQ9 §G.1). */
  private hits?: HitFeedback;
  /** The local player's shimmers: the heal shimmer on a drink (FS-KZC92 §G). */
  private shimmers?: ShimmerFx;
  /**
   * The Spellwardens' wards and the Shadow Rangers' glooms, the player's own and every rival's,
   * one per body (FS-1J1CB §E). A heal shimmer plays over a ward as over any body (R37).
   */
  private auras?: Auras;
  /** Reads a drink off `current_player` alone; never a teammate's (FS-KZC92 R33–R35). */
  private readonly drinks = new PotionDrinkWatcher();
  /** Which characters have settled their death dust this death (FS-KYPQ9 §G.2). */
  private readonly deathDust = new DeathDust();
  /** The run's monsters and corpses, from state (FS-77AB6 req 34–39). */
  private monsters?: MonsterRoster;
  /** The archers' hounds, from the state's book effects, for every viewer (FS-X2CMM §I R47). */
  private hounds?: HoundSet;
  /** The variant art a floor's pool names, fetched and evicted with the floor (FS-C8VM7 §G, ADR-0081). */
  private poolArt?: FloorPoolArt;
  /**
   * What a living monster under the pointer does (FS-77AB6 req 39): strike-mark, and a strike. A
   * strike sent names its monster the last-hit one (FS-48CTQ §C.6).
   */
  private readonly monsterTargeting: MonsterTargeting = {
    strike: (monster) => {
      // a monster under the chat window, pressed during a held world press, is not struck: the UI scene
      // claimed the press (FS-TQZ5J § Change: Batch 6, R129)
      if (this.ui.pressClaimed(this.input?.activePointer)) return;
      if (this.strike(monster.entity_id, monster.position)) this.lastHit.aimed(monster, this.time.now);
    },
    // an armed page's click never strikes (FS-X2CMM R41): no strike-mark over a monster while one is armed
    hover: (monster) => this.pointerLook?.base(monster && !this.combat.armed ? "strike" : "hand"),
  };
  /**
   * What a monster's actions play on the world (FS-VHGE7 §D R32–33): a demon's fire claw; and a
   * hit's thud (FS-AND39 R2).
   */
  private readonly monsterEffects: MonsterEffects = {
    claw: (monster, at) => {
      if (this.fx) playDemonClaw(this.fx, monster.entity_id, at, monster.facing);
    },
    hit: () => this.gameplaySounds?.play("hit_monster"),
  };
  /**
   * The table the floor's marker mode is read from: the shipped one, which names no floor today, or
   * the entry a test opts a floor in by (FS-48CTQ § Change: Floor 1 carries overhead markers; no
   * floor uses the target frame, 26).
   */
  private markerModes: MarkerModes = MARKER_MODES;
  /** The floor's marker mode (FS-48CTQ §A.1): overhead plates, or the target frame. */
  private markers: MarkerMode = "overhead";
  /** The top-centre frame naming one monster on a `frame` floor (FS-48CTQ §C). */
  private targetFrame?: TargetFrame;
  /** How the minimap is shown (FS-1SEF0 §A): this browser's choice, read as the run's HUD is made; M steps it. */
  private minimapMode: MinimapMode = "normal";
  /** Where this browser keeps the minimap's mode (FS-1SEF0 §A.4). */
  private readonly minimapStore: MinimapModeStore = browserMinimapStore;
  /** The pointer over the canvas, in the HUD's logical units; none once it left it (FS-310T5 §D R24). */
  private hudPointer?: Point;
  /** The monster the local player last hit, held 3 s from their last own hit (FS-48CTQ §C.6). */
  private readonly lastHit = new LastHitTracker();
  /** The boss engaged with the party, latched across broadcasts (FS-48CTQ §D.10). */
  private readonly bosses = new BossEngagement();
  private occluders = new Occluders();
  /** How far above the floor a house's walls reach on screen, for the blackout's hole. */
  private wallTop = WALL_HEIGHT;
  private lastGameState?: ClientGameState;

  // 狀態追蹤：避免重複通知（每秒 33 幀會重複收到相同狀態）
  /**
   * The escape door's and the switch's flags on the previous broadcast of this floor; none before
   * its first, which is the baseline (FS-XWHZP R22, R23).
   */
  private previousEscapeDoorOpened?: boolean;
  private previousSwitchActivated?: boolean;
  /** Whether the previous broadcast of this floor sent `way_out`; none before its first (FS-R82P4 §E R21). */
  private previousWayOut?: boolean;
  /** This floor's altar on the previous broadcast: what the burn is heard against (FS-3103M R26). */
  private previousAltar?: { burned: boolean };
  /** The player's `sent_home` on the previous broadcast of this floor; none before its first (FS-544VP §E R31). */
  private previousSentHome?: boolean;
  /** The mystery walls the previous broadcast of this floor listed shut: what a shift is seen against (FS-36KZS §F R35). */
  private previousShutWalls?: Set<string>;
  /** The players whose escape has been said this run; none before the first broadcast (R23, R24). */
  private escapedPlayers?: Set<string>;
  private escapedCountText?: Phaser.GameObjects.Text;
  /** The dev position readout (FS-56CKV §C); none in a production build. */
  private positionReadout?: Phaser.GameObjects.Text;
  /** Where the readout stands now, and what at the top centre it gives way to (FS-56CKV §Change: Map name, E7; F4). */
  private readoutPlace?: PositionReadoutPlace;
  /** Where the top-right column ends, readout included, as last placed: the quest tracker stands under it. */
  private topRightBottom?: number;
  private readoutCovers: readonly (Rect | null | undefined)[] = [];
  /**
   * "Floor N" (FS-M8CSE R7), hidden where the broadcast carries no floor, and wherever the
   * minimap's name already names the floor (FS-56CKV §Change: Map name, E9).
   */
  private floorText?: Phaser.GameObjects.Text;
  /** The floor the floor line says, none while it has no label. */
  private shownFloor: number | undefined;
  /**
   * The floor and floor change the last broadcast stood on (FS-F6F88 req 28, FS-2A6D8 §G R38). Undefined
   * until the first broadcast of a start, so a reconnect builds the party's floor directly with no
   * transition (req 32).
   */
  private lastStamp?: FloorStamp;
  /**
   * The arrival card a climb comes back up through (FS-PQ2TW R37): the shared piece's, told when
   * the new floor is built from its map (FS-KE075 §H.41), and leaves as the card's one switch says,
   * ash (FS-PQ2TW §Change: Ash R53). It lets its own card go at a scene end.
   */
  private readonly arrivalCard = new ArrivalCard(this, cardLeaves(this, () => this.art));
  /** The Left Alt card's trigger (FS-PG5A4 §E R31): what it watches read once a state, judged each frame. */
  private readonly revealCard = new RevealCardTrigger();
  /** The in-view rule `revealView` hands out, built once a floor and its fog, read live (FS-0CQS4 R34). */
  private inViewOf?: { dungeon?: DungeonFloor; fog: boolean; view: RevealView };

  constructor() {
    super({ key: "BarrowspireScene" });
  }

  /**
   * Phaser reuses this instance when the scene restarts (a reconnect mid-run is a
   * `world_entered` for the run the player is already in), so everything a run
   * builds is forgotten when it stops, and the next start rebuilds it through the
   * same code path (FS-2325V "Edge States": reconnect mid-run).
   */
  init(data?: { sessionID?: string; arrival?: boolean }): void {
    // the run this scene was started for; state from any other world is not ours to draw
    this.sessionID = data?.sessionID;
    // whether the switch that started it was an arrival (FS-PQ2TW R8); a reconnect is a return
    this.arrival = data?.arrival ?? false;
    // a Leave the last run left pending (one pressed while it still loaded) is not this run's
    this.leavePending = false;
    // a stop, or the game's destroy mid-run (the page unmounts), which skips SHUTDOWN
    onSceneEnd(this, (end) => this.resetRun(end));
    // the run's creatures may download before create subscribes: a refresh into a run whose art the
    // menu evicted (FS-C4JWH Edge States); handed over at the end of create
    this.held = holdOneShots(this, socketManager, RUN_ONE_SHOTS, (action, payload) => {
      // A run that ends while it still downloads: its own settlement will open the record once
      // create hands it over, so the hub that comes with the end waits behind it, as it does once
      // the run has loaded (FS-GV8WN R23). Another run's settlement opens nothing, and holds nothing.
      if (action === "settlement" && this.ownSettlement(payload as SettlementPayload)) this.resultHold.raise();
    });
  }

  /**
   * Drops every subscription and every reference to the stopped run's world. Phaser
   * has already destroyed the game objects; what is left here are the maps and flags
   * that would otherwise make the next start skip building walls, roofs and players,
   * or touch sprites that no longer exist. On the game's destroy the scene's plugins are already
   * gone and are asked nothing (`SceneEnd`).
   */
  private resetRun(end: SceneEnd): void {
    // the tower's music falls away on the game's step, past this stop, a stop during preload
    // included; a destroyed game took it (FS-28DDG R3, R13, R21; § Change W9)
    this.music?.leave(end);
    this.gameStateUnsubscribe?.();
    this.gameStateUnsubscribe = undefined;
    this.floorMapUnsubscribe?.();
    this.floorMapUnsubscribe = undefined;
    this.connectionStatusUnsubscribe?.();
    this.connectionStatusUnsubscribe = undefined;
    socketManager.off("exit_door_unlocked");
    socketManager.off("interact");
    socketManager.off("cast_skill");
    socketManager.off("equip");
    socketManager.off("end_game");
    socketManager.off("settlement");
    socketManager.off("leave_run");
    socketManager.off("buy");
    socketManager.off("use_item");
    socketManager.off(ActionType.DestroyItem);
    socketManager.off("currency_plunder");
    socketManager.offError("leave_run");
    socketManager.offError("forfeit_run");

    this.player = undefined;
    this.playerPos = undefined;
    this.playerLegs = undefined;
    this.playerNameText = undefined;
    this.playerTitle = undefined;
    this.playerAnim = undefined;
    this.looks = undefined;
    this.playerFacing = "se";
    this.walkPhase = 0;
    this.ownHealth = undefined;
    this.targetPosition = null;
    this.rolled.clear();
    this.rollDraws.clear();

    this.otherPlayers.clear();
    this.otherPlayersPos.clear();
    this.aimAllies = [];
    this.otherPlayersTargets.clear();
    this.teammateHealthBars.clear();
    this.otherPlayersLegs.clear();
    this.otherPlayersFacing.clear();
    this.otherPlayersWalkPhase.clear();
    this.otherPlayersClass.clear();
    this.otherPlayersAnim.clear();
    this.heads.clear();
    this.otherPlayersNameTexts.clear();
    this.otherPlayersTitles.clear();
    this.otherPlayersPrevHp.clear();

    this.buildings = [];
    // Phaser has destroyed the rooms and the blackout's Graphics already, which destroying again
    // leaves be; the next run makes its own with its first floor's walls
    this.view?.destroy();
    this.view = undefined;
    this.roomLights = [];
    this.hallLights = [];
    this.roofCover = [];
    this.outsideObjects = [];
    this.chests.clear();
    // the bar went down with the scene's objects
    this.timedOpen = undefined;
    this.escapeDoors.clear();
    this.switches.clear();
    this.stairs.forget();
    this.stairsDown.forget();
    this.summoning.forget();
    this.seal.forget();
    this.respites.forget();
    this.wayOut.forget();
    this.merchant.forget();
    this.merchantParts.clear();
    this.encounters.forget();
    this.encounterBodies.forget();
    this.npcLines.forget();
    this.cages.forget();
    this.shownContractLine = null;
    this.trade.reset();
    this.drinking.reset();
    this.shownWaresKey = "";
    this.altarPick.close();
    this.shownPickKey = "";
    this.onDemand = undefined;
    this.sealLights.clear();
    this.traps.forget();
    this.trails.forget();
    this.bookEffects.forget();
    this.hounds?.forget();
    this.bookStates.forget();
    this.walls.clear();
    this.serverDoors.clear();
    this.serverBuildingsCreated = false;
    // projectiles cleared by a reset land nowhere: no impact, no body, trail or light left (§B.9)
    this.projectiles?.clear();
    this.projectiles = undefined;
    // every effect's sprites, emitters, tweens, timers and short-lived lights (FS-KYPQ9 §B.9, §C.4)
    this.fx?.clearAll();
    this.fx = undefined;
    this.stunTells = undefined;
    this.charge = undefined;
    this.hits?.clearAll();
    this.hits = undefined;
    // every live shimmer and its light, and the next run's first state is a baseline (FS-KZC92 R26)
    this.shimmers?.forget();
    this.shimmers = undefined;
    this.auras?.clear();
    this.auras = undefined;
    this.drinks.forget();
    this.lightMap?.clearTransient();
    this.houseFloors = [];
    this.groundPlane = undefined;
    this.groundLayer = undefined;
    this.perimeter = undefined;
    this.floorLook = undefined;
    this.dressing = undefined;
    this.dressingAt = [];
    this.pendingLights = [];
    this.stampedLights = 0;
    this.pooledContainers = new Set();
    this.lightMap = undefined;
    this.monsters = undefined;
    this.wallTop = WALL_HEIGHT;

    this.runEnded = false;
    // a hub held behind the record must not switch the next run away (FS-GV8WN R23), and the
    // record is this run's alone: entering any other world clears it (R22). Its objects went
    // down with the scene's.
    this.resultHold.clear();
    this.record = undefined;
    this.resolvedCard = undefined;
    this.endPopped = false;
    this.barLive = false;
    this.canWatch = false;
    this.canLeave = false;
    this.fell = false;
    this.heldHud = undefined;
    this.row = { names: "", buttons: [], span: null };
    this.watchedPlayerId = undefined;
    this.followedSprite = undefined;
    this.switcher = undefined;
    this.resolvedKind = undefined;
    this.leaveButton = undefined;
    this.leavePending = false;
    this.fallPending = false;
    this.striding = false;
    // on a stop the keyboard is handed back, by the keys still held here; either way the next
    // run's create binds its keys afresh
    if (end === "shutdown") this.handBackKeyboard();
    // a monster's strike-mark is the run's; the hand stays, for the menus wear it too (FS-KYPQ9
    // § Change: The pressed hand, and the hand on the menus, P7)
    if (end === "shutdown") findPointerLook(this)?.base("hand");
    this.tabKey = undefined;
    // the kit's tells, slices and aim line go with the run, and the next first state is a fresh
    // baseline: a reconnect flashes nothing (FS-MAMHR §G.36)
    this.kit.forget();
    // the cast bar goes with the run, its roundel's view watch with it (FS-X2CMM R43)
    this.stopCastBar?.();
    this.stopCastBar = undefined;
    this.castBar.clear();
    // the reveal key lets go with the run, its outlines down with the scene's objects (FS-0CQS4 R37)
    this.stopReveal?.();
    this.stopReveal = undefined;
    this.revealKey.clear();
    this.reveal.forget();
    this.game?.events.off(Phaser.Core.Events.BLUR, this.letGoReveal, this);
    this.game?.events.off(Phaser.Core.Events.HIDDEN, this.letGoReveal, this);
    // a hold dies with its run: nothing is sent, nothing queued for later (FS-JTNPR req 15); the
    // combat's reset below drops the hold and the lockout
    this.game?.events.off(Phaser.Core.Events.BLUR, this.cancelAim, this);
    this.game?.events.off(Phaser.Core.Events.HIDDEN, this.cancelAim, this);
    this.characterLevel = undefined;
    this.escapedCountText = undefined;
    this.floorText = undefined;
    this.positionReadout = undefined;
    // the frame went down with the scene's objects; the next run's first state sets its floor's mode
    this.targetFrame = undefined;
    this.lastHit.clear();
    this.bosses.clear();
    this.markers = "overhead";
    this.shownFloor = undefined;
    this.readoutPlace = undefined;
    this.topRightBottom = undefined;
    this.readoutCovers = [];
    this.lastStamp = undefined;
    // the next run is sized and built from its own map
    this.mapWidth = 0;
    this.mapHeight = 0;
    this.fittedTo = undefined;
    this.dungeon = undefined;
    // every floor's explored fog goes with the run: the next start, a reconnect included, starts over (FS-2A6D8 §G R39)
    this.keptFloors.forget();
    this.builtFloor = undefined;
    this.floorWalls = [];
    this.mapWait.reset();
    this.combat.reset();
    this.lastGameState = undefined;
    // the Left Alt card's in-view rule held the stopped run's floor, its trigger the last state and map
    this.inViewOf = undefined;
    this.revealCard.reset();
    // the map mark tip's pointer was this run's; the next is named only once the pointer moves (FS-310T5 §D R24)
    this.hudPointer = undefined;
    this.sessionID = undefined;
    // the escape door's unlock plays again in the next run (FS-36KZS §G R39)
    this.escapeDoorUnlocks.reset();
    this.previousEscapeDoorOpened = undefined;
    this.previousSwitchActivated = undefined;
    this.previousWayOut = undefined;
    this.previousAltar = undefined;
    this.previousSentHome = undefined;
    this.previousShutWalls = undefined;
    this.escapedPlayers = undefined;
    this.sealWatch.reset();
    this.statusWatch.reset();
    this.sealWindow.forget();
    this.winchWindow.forget();
    this.encounterWatch.reset();
    this.challengeWatch.reset();
    this.contractWatch.reset();
  }

  /**
   * What the run left on the scene's keyboard, which Phaser keeps across restarts. Only on a stop:
   * a destroyed game took its keyboard, keys and captures with it (`SceneEnd`).
   */
  private handBackKeyboard(): void {
    const keyboard = this.input?.keyboard;
    if (!keyboard) return;
    // the run's end locks the keyboard, so the next run would start unable to move
    keyboard.enabled = true;
    // Phaser's stop destroyed the run's keys already and kept their captures: each would stay
    // prevented in the hub and its DOM overlays
    releaseCaptures(keyboard, [
      ...Object.values(this.cursors ?? {}),
      ...Object.values(this.wasd ?? {}),
      this.tabKey,
      ...this.menuKeysCaptured.map((keyCode) => ({ keyCode })),
    ]);
    this.menuKeysCaptured = [];
  }

  /** The run's keys, polled each frame or answered on press. Each captures its key (`SceneEnd`). */
  private bindKeys(): void {
    // 輸入控制
    this.cursors = this.input.keyboard!.createCursorKeys();
    this.wasd = {
      up: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      down: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      left: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      right: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.D),
    };

    // Tab: the next player to watch (FS-QPDKN req 8); nothing happens unless this player is
    // spectating. Not captured: the game frame keeps Tab from moving focus while nothing on the
    // page holds it (keepTab, src/components/gameFocus.ts), so on a focused page control it moves on.
    this.tabKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.TAB, false);
    this.tabKey.on("down", () => this.cycleWatched(1));

    // The run's ESC menu is the UI scene's, Esc and its keys with it (FS-TQZ5J R17, R18): the run
    // binds none of them. Enter, 1 and 2, which the run's menu keys captured, stay captured while the
    // run stands, so the page's default for them is as it was.
    this.menuKeysCaptured = menuKeyCaptures();
    this.input.keyboard!.addCapture(this.menuKeysCaptured);
  }

  /**
   * `end_game`: the run is over. No card goes up (FS-GV8WN R24): the resolved view comes down,
   * the menu and an aim with it, and the keys are locked. The hub `world_entered` that comes with
   * it waits only on an open settlement record (R23, `resultHold`); otherwise it applies at once.
   */
  private endRun(): void {
    if (this.runEnded) return;
    this.runEnded = true;
    // the run's end carries the last word; the menu never covers it (FS-9K8EZ req 6): the UI
    // scene's yields as it hears the end
    this.takeDownResolvedView();
    this.closeWares();
    this.closePick();
    this.ui.changed();
    // the run is over: a Shadow Shot hold ends with nothing sent (FS-JTNPR req 15), an armed page disarms
    // (FS-X2CMM R41)
    this.cancelAim();
    this.combat.disarm();
    // a half-typed line went as the UI scene's chat heard the change above, and both keyboards were
    // handed back before this one is switched off here, so nothing turns it on again (FS-WJGFJ R27;
    // FS-TQZ5J § Change: Batch 6, R128)
    if (this.input.keyboard) {
      this.input.keyboard.enabled = false;
    }
  }

  /**
   * `settlement` (FS-GV8WN R19–R21): the first opens the record at once; every one replaces its
   * content, so a confirmed copy moves only the status line. A record the player closed stays
   * closed: the Settlement button brings it back.
   */
  private showSettlement(payload: SettlementPayload): void {
    // a late confirmation of an earlier run, landing in this one, is not its record (R20)
    if (!this.ownSettlement(payload)) return;
    // the UI scene draws it; its Close plays menu_click, then asks the run to close it (FS-WDM0X
    // § Pass 2b E4, E5; FS-TQZ5J § Change: Phase 3, R57)
    const first = !this.record;
    // a death's record says so before the state does: the dead player's row waits for them to watch (FS-QPDKN
    // § Change: The party death flow and the spectate switcher, R151)
    if (payload.outcome === "died") this.fell = true;
    this.record = { view: settlementRecord(payload), open: this.record?.open ?? false };
    if (first) {
      this.openRecord();
      this.endPopsUp();
    } else this.sendRecord();
    this.syncRow();
  }

  /**
   * The run's end popped up, once a run, for whichever of the resolved card and the record came
   * first; a redraw never asks. `dialog_open` on the UI scene's one player (FS-WDM0X § Pass 2b E1,
   * E2), and the party panel, drawn over the end's pieces, shut (FS-TQZ5J § Change: Phase 2, R47):
   * in the party store, as the town shuts it for its letter panel (R39), outside any player action,
   * so it plays no close (FS-WDM0X S4). T and the Party icon reopen it while the run goes on.
   */
  private endPopsUp(): void {
    if (this.endPopped) return;
    this.endPopped = true;
    this.ui.play("dialog_open");
    usePartyStore.getState().closePanel();
    // the moved windows step aside too, silently, so their grounds take no press meant for the end's
    // buttons (FS-TQZ5J § Change: Phase 3, R58)
    this.ui.endPopped();
  }

  /** Whether a settlement is this run's record: one for another run is a late confirmation (R20). */
  private ownSettlement(payload: SettlementPayload): boolean {
    return payload?.run_id === undefined || this.sessionID === undefined || payload.run_id === this.sessionID;
  }

  /** The record up, and the return to the town held behind it unless a Leave is on its way (R23). */
  private openRecord(): void {
    if (!this.record) return;
    this.record.open = true;
    this.sendRecord();
    this.holdBehindRecord();
  }

  /** Holds the return to the town behind the record when {@link recordHoldsTown} says so (R23). */
  private holdBehindRecord(): void {
    const state = {
      recordOpen: this.record?.open ?? false,
      leavePending: this.leavePending,
    };
    if (recordHoldsTown(state)) this.resultHold.raise();
  }

  /**
   * The record's Close pressed (FS-QPDKN § Change: The party death flow and the spectate switcher, R152,
   * R153): one sound, before the close acts, which may let a held town in and stop this scene (FS-WDM0X
   * § Pass 2b E5). A close that brings the dead player's card is heard as the card's `dialog_open` alone,
   * in place of `menu_click` (FS-WDM0X S3, as E3).
   */
  private recordClosePressed(): void {
    this.ui.play(this.closeBringsCard() ? "dialog_open" : "menu_click");
    this.closeRecord();
  }

  /** Whether the record's close would put the dead player's card up now (R152). */
  private closeBringsCard(): boolean {
    const state = this.lastGameState;
    return (
      !this.runEnded &&
      this.watchedPlayerId === undefined &&
      !this.resolvedCard &&
      state !== undefined &&
      resolvedView(state)?.kind === "dead"
    );
  }

  /**
   * The record down, the dead player's card up behind it if it is due (FS-QPDKN § Change: The party death
   * flow and the spectate switcher, R152), and a hub held behind it applied (R23). Client-only: nothing is
   * sent.
   */
  private closeRecord(): void {
    if (this.record) this.record.open = false;
    this.sendRecord();
    if (this.lastGameState) this.syncResolvedView(this.lastGameState);
    this.resultHold.release();
  }

  /** The Settlement button: the record up if it is down, down if it is up (R21). */
  private toggleRecord(): void {
    if (this.record?.open) this.closeRecord();
    else this.openRecord();
  }

  /** The record as it stands, to the UI scene, which draws it (FS-TQZ5J § Change: Phase 3, R52, R57). */
  private sendRecord(): void {
    this.ui.record(this.record ? { ...this.record } : null);
  }

  /** The bottom-centre row's line: the buttons' centre y, by the rule the UI scene's record keeps over. */
  private rowY(): number {
    return resolvedRowY(viewport);
  }

  /**
   * The bottom-centre row (FS-QPDKN req 3, amended; FS-GV8WN R21, R25): Watch the delve for an
   * escaped player who can, Leave the barrow for an escaped player, and Settlement once a record
   * has come: WATCH, LEAVE, SETTLEMENT, left to right off the open chat window (FS-TQZ5J § Change:
   * Batch 6, R123). Redrawn only when the buttons it holds change; none once the run has ended. A
   * Leave drawn while a leave is pending comes up dimmed.
   */
  private syncRow(): void {
    const watching = this.watchedPlayerId !== undefined;
    const names: RowButton[] = this.runEnded
      ? []
      : resolvedRow({
          canWatch: this.canWatch,
          canLeave: this.canLeave,
          hasRecord: this.record !== undefined,
          fell: this.fell,
          watching,
        });
    // the spectate row stands lower, under the switcher (FS-QPDKN § Change: The party death flow and the
    // spectate switcher, R158)
    const key = `${names.join(",")}|${watching ? "spectating" : "resolved"}`;
    if (key === this.row.names) return;
    this.row.buttons.forEach((button) => button.destroy());
    const specs: Record<RowButton, ButtonSpec> = {
      watch: this.watchSpec,
      leave: this.leaveSpec,
      settlement: this.settlementSpec,
    };
    const y = watching ? spectateRowY(viewport) : this.rowY();
    // left to right, each its label's width, off the open chat window (FS-TQZ5J § Change: Batch 6, R123)
    const widths = names.map((name) => this.buttonWidth(specs[name]));
    const lefts = rowLefts(widths, viewport);
    const buttons = names.map((name, i) =>
      this.hudButton(specs[name], { x: lefts[i] + widths[i] / 2, y }, RESOLVED_ROW_DEPTH, widths[i]),
    );
    const leaveAt = names.indexOf("leave");
    this.row = { names: key, buttons, leave: leaveAt < 0 ? undefined : buttons[leaveAt], span: rowSpan(lefts, widths) };
    this.row.leave?.setEnabled(!this.leavePending);
  }

  preload(): void {
    // 1. Wizard (Mage) Palettes
    const playerPalette: WizardPalette = {
      hat: palette.playerCloak,
      hatShade: shade(palette.playerCloak, 0.45),
      band: palette.frame,
      robe: tint(palette.playerCloak, 0.06),
      robeShade: palette.playerCloakShade,
      robeLight: tint(palette.playerCloak, 0.16),
      face: palette.hoodShadow,
      eye: palette.torch,
      staff: palette.floor,
      orb: palette.torchCore,
      orbGlow: palette.torch,
      ink: palette.ink,
    };
    const rivalPalette: WizardPalette = {
      hat: tint(palette.rivalCloak, 0.02),
      hatShade: shade(palette.rivalCloak, 0.45),
      band: palette.hostile,
      robe: tint(palette.rivalCloak, 0.04),
      robeShade: shade(palette.rivalCloak, 0.35),
      robeLight: tint(palette.rivalCloak, 0.14),
      face: palette.inkDeep,
      eye: palette.safe,
      staff: palette.wall,
      orb: palette.safe,
      orbGlow: palette.safe,
      ink: palette.inkDeep,
    };

    // 2. Knight (Warrior) Palettes
    const knightPalette: KnightPalette = {
      helm: palette.wallTop,
      helmShade: palette.wall,
      helmLight: tint(palette.wallTop, 0.16),
      plate: tint(palette.wall, 0.1),
      plateShade: shade(palette.wall, 0.2),
      plateLight: tint(palette.wallTop, 0.12),
      surcoat: tint(palette.ground, 0.08),
      surcoatShade: shade(palette.ground, 0.2),
      visor: palette.torchCore,
      visorGlow: palette.torch,
      sword: tint(palette.wallTop, 0.3),
      swordHilt: palette.frame,
      shield: palette.ground,
      shieldTrim: palette.frame,
      ink: palette.ink,
    };
    const rivalKnightPalette: KnightPalette = {
      helm: 0x3e4248,
      helmShade: 0x292c30,
      helmLight: 0x54585f,
      plate: 0x2d3136,
      plateShade: 0x1c1f23,
      plateLight: 0x3d4248,
      surcoat: 0x2b1c2b,
      surcoatShade: 0x1b1c20,
      visor: 0x5294e2,
      visorGlow: 0x4ecca3,
      sword: 0x5a5e65,
      swordHilt: 0x4a4e55,
      shield: 0x1b141c,
      shieldTrim: 0x52555c,
      ink: 0x0d0b0a,
    };

    // 3. Archer Palettes
    const archerPalette: ArcherPalette = {
      hood: 0x3c5a36,        // forest green
      hoodShade: 0x243b20,   // darker forest green
      leather: 0x6e4e37,     // brown leather jerkin
      leatherShade: 0x4a3322,// dark brown leather
      trim: 0xd4a373,        // brass/gold buckles
      face: 0xdcbd9d,        // skin tone
      eye: 0xe8a14d,         // eye highlight
      bow: 0x8c6239,         // wood bow
      string: 0xf2ebd9,      // cream bowstring
      ink: 0x0d0b0a,
    };
    const rivalArcherPalette: ArcherPalette = {
      hood: 0x252e27,        // dark forest green-black
      hoodShade: 0x151c16,   // necrotic dark green
      leather: 0x35312e,     // dark charcoal leather
      leatherShade: 0x1a1918,// black leather
      trim: 0x7d6b58,        // dull bronze
      face: 0x323a30,        // necrotic skin tone
      eye: 0x6f8f4a,         // glowing green eye
      bow: 0x423830,         // dark wood
      string: 0x8a929a,      // cold gray string
      ink: 0x15171a,
    };

    // --- Build Fallbacks ---
    this.createKnightTextures("player", knightPalette);
    this.createSoldierTextures("otherPlayer", rivalPalette);

    // --- Build Class Sprites ---
    // Local player class sprites
    this.createKnightTextures("player_warrior", knightPalette);
    this.createSoldierTextures("player_mage", playerPalette);
    this.createArcherTextures("player_archer", archerPalette);
    // the Mercenary's own placeholder: his fallback when the art is missing, as every class has
    this.createMercenaryTextures("player_mercenary");

    // Other players class sprites
    this.createKnightTextures("other_warrior", rivalKnightPalette);
    this.createSoldierTextures("other_mage", rivalPalette);
    this.createArcherTextures("other_archer", rivalArcherPalette);
    this.createMercenaryTextures("other_mercenary");

    this.createChestTextures();
    this.createSackTextures();
    this.createEscapeDoorTextures();
    this.createSwitchTextures();
    this.createStairsTexture();
    this.createStairsDownTexture();
    this.createDropPileTexture();

    // baked world and prop art (FS-2325V §B.6); the textures above stay as placeholders. The
    // creatures and the boss load with the run, for every floor: a climb loads nothing, and the
    // demon is never drawn before its art is in (FS-C4JWH §B R9)
    // and the player's own spec look with them, from the character read (FS-1J1CB R20)
    this.artGroups = withOwnLook(SCENE_ART.BarrowspireScene, useGameStore.getState().getActiveCharacter(), cachedArt(this));
    preloadArt(this, this.artGroups, {
      bar: () => drawTorchBar(this),
      fadeIn: true,
    });
    // the tower's music, with the run's art, so the torch bar counts it; skipped while still cached
    // (FS-28DDG § Change: The tower's music on every floor of a run, W9)
    preloadMusic(this, worldTrack("run"));
  }

  private createSoldierTextures(prefix: string, pal: WizardPalette): void {
    const facings: Array<"down" | "up" | "left" | "right"> = [
      "down",
      "up",
      "left",
      "right",
    ];
    for (const facing of facings) {
      const g = this.make.graphics({});
      this.drawWizard(g, facing, pal);
      g.generateTexture(this.facingTextureKey(prefix, facing), 60, 60);
      g.destroy();
    }
  }

  /**
   * The player/rival sprite: a hooded wizard-player — pointed wide-brim hat,
   * flowing robe, and a staff with a glowing orb. Hand-placed pixel blocks on a
   * 24×26 logical grid (2px cells), dark-outlined so the figure reads against
   * the barrow dark. Same 60×60 frame and 4-facing rig as before — only the
   * drawing changed. See docs/design-guideline.md.
   */
  private drawWizard(
    g: Phaser.GameObjects.Graphics,
    facing: "up" | "down" | "left" | "right",
    pal: WizardPalette,
  ): void {
    const P = 2; // device px per logical pixel — chunky, readable
    const W = 24;
    const H = 26;
    const ox = (60 - W * P) / 2; // centre the figure in the 60×60 frame
    const oy = (60 - H * P) / 2;

    const grid: (number | null)[][] = Array.from({ length: H }, () =>
      Array<number | null>(W).fill(null),
    );
    const soft: boolean[][] = Array.from({ length: H }, () =>
      Array<boolean>(W).fill(false),
    );
    const set = (x: number, y: number, c: number, isSoft = false) => {
      if (x < 0 || x >= W || y < 0 || y >= H) return;
      grid[y][x] = c;
      soft[y][x] = isSoft;
    };
    const bar = (y: number, x0: number, x1: number, c: number) => {
      for (let x = x0; x <= x1; x++) set(x, y, c);
    };

    const back = facing === "up";
    const left = facing === "left";
    const right = facing === "right";
    const side = left || right;
    const lean = left ? -1 : right ? 1 : 0; // hat-tip lean on profiles

    // staff + glowing orb (orb halo is soft → excluded from the hard outline)
    const staffCol = left ? 3 : 20;
    for (let y = 5; y <= 24; y++) set(staffCol, y, pal.staff);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        set(staffCol + dx, 3 + dy, pal.orbGlow, true);
    set(staffCol, 3, pal.orb, true);

    // pointed hat cone
    const cone: Array<[number, number]> = [
      [12, 12],
      [12, 13],
      [11, 13],
      [11, 14],
      [10, 15],
      [10, 15],
      [9, 16],
    ];
    cone.forEach(([a, b], i) => {
      bar(i, a + lean, b + lean, pal.hat);
      const mid = Math.ceil((a + b) / 2) + lean;
      for (let x = mid + 1; x <= b + lean; x++) set(x, i, pal.hatShade);
    });
    bar(7, 8, 17, pal.band); // hat band
    bar(8, 6, 19, pal.hat); // wide brim
    bar(9, 5, 20, pal.hat);
    for (let x = 12; x <= 20; x++) set(x, 9, pal.hatShade); // brim underside

    // head / face under the brim
    if (back) {
      bar(10, 9, 14, pal.hat);
      bar(11, 9, 14, pal.hatShade);
      bar(12, 10, 13, pal.hat);
    } else {
      bar(10, 9, 14, pal.face);
      bar(11, 9, 14, pal.face);
      bar(12, 10, 13, pal.face);
      if (side) {
        set(left ? 9 : 14, 11, pal.eye, true); // single eye toward facing
      } else {
        set(10, 11, pal.eye, true);
        set(13, 11, pal.eye, true);
      }
    }

    // robe: shoulders → hem (narrower in profile)
    const robe: Array<[number, number]> = [
      [8, 15],
      [8, 16],
      [7, 16],
      [7, 17],
      [6, 17],
      [6, 18],
      [6, 18],
      [5, 18],
      [5, 19],
      [5, 19],
      [4, 19],
      [4, 19],
      [4, 19],
    ];
    robe.forEach(([a, b], i) => {
      const y = 13 + i;
      const lo = side ? a + 2 : a;
      const hi = side ? b - 2 : b;
      bar(y, lo, hi, pal.robe);
      const sh = Math.floor((lo + hi) / 2) + 1;
      for (let x = sh; x <= hi; x++) set(x, y, pal.robeShade); // shadow side
      if (i > 0 && i < 10) set(lo + 1, y, pal.robeLight); // lit seam
    });

    // derive a dark outline (soft/glow cells are not outline sources)
    const ink: Array<[number, number]> = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (grid[y][x] !== null) continue;
        const near =
          (grid[y][x - 1] != null && !soft[y][x - 1]) ||
          (grid[y][x + 1] != null && !soft[y][x + 1]) ||
          (grid[y - 1]?.[x] != null && !soft[y - 1][x]) ||
          (grid[y + 1]?.[x] != null && !soft[y + 1][x]);
        if (near) ink.push([x, y]);
      }
    }
    ink.forEach(([x, y]) => set(x, y, pal.ink));

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const c = grid[y][x];
        if (c === null) continue;
        g.fillStyle(c, soft[y][x] && c === pal.orbGlow ? 0.45 : 1);
        g.fillRect(ox + x * P, oy + y * P, P, P);
      }
    }
  }

  /** The Mercenary's placeholder at the four facings, drawn as the hub draws it. */
  private createMercenaryTextures(prefix: string): void {
    for (const facing of ["down", "up", "left", "right"] as const) {
      const g = this.make.graphics({});
      drawMercenary(g, facing);
      g.generateTexture(this.facingTextureKey(prefix, facing), 60, 60);
      g.destroy();
    }
  }

  private createArcherTextures(prefix: string, pal: ArcherPalette): void {
    const facings: Array<"down" | "up" | "left" | "right"> = [
      "down",
      "up",
      "left",
      "right",
    ];
    for (const facing of facings) {
      const g = this.make.graphics({});
      this.drawArcher(g, facing, pal);
      g.generateTexture(this.facingTextureKey(prefix, facing), 60, 60);
      g.destroy();
    }
  }

  private drawArcher(
    g: Phaser.GameObjects.Graphics,
    facing: "up" | "down" | "left" | "right",
    pal: ArcherPalette,
  ): void {
    const P = 2; // device px per logical pixel
    const W = 24;
    const H = 26;
    const ox = (60 - W * P) / 2;
    const oy = (60 - H * P) / 2;

    const grid: (number | null)[][] = Array.from({ length: H }, () =>
      Array<number | null>(W).fill(null),
    );
    const soft: boolean[][] = Array.from({ length: H }, () =>
      Array<boolean>(W).fill(false),
    );
    const set = (x: number, y: number, c: number, isSoft = false) => {
      if (x < 0 || x >= W || y < 0 || y >= H) return;
      grid[y][x] = c;
      soft[y][x] = isSoft;
    };
    const bar = (y: number, x0: number, x1: number, c: number) => {
      for (let x = x0; x <= x1; x++) set(x, y, c);
    };

    const back = facing === "up";
    const left = facing === "left";
    const right = facing === "right";
    const side = left || right;

    // --- Draw Bow ---
    if (left) {
      // Arc
      set(5, 7, pal.bow);
      set(4, 8, pal.bow);
      set(3, 9, pal.bow);
      set(3, 10, pal.bow);
      set(2, 11, pal.bow);
      set(2, 12, pal.bow);
      set(2, 13, pal.bow);
      set(2, 14, pal.bow);
      set(3, 15, pal.bow);
      set(3, 16, pal.bow);
      set(4, 17, pal.bow);
      set(5, 18, pal.bow);
      set(6, 19, pal.bow);
      // Bowstring
      for (let y = 7; y <= 19; y++) set(6, y, pal.string, true);
    } else if (right) {
      // Arc
      set(18, 7, pal.bow);
      set(19, 8, pal.bow);
      set(20, 9, pal.bow);
      set(20, 10, pal.bow);
      set(21, 11, pal.bow);
      set(21, 12, pal.bow);
      set(21, 13, pal.bow);
      set(21, 14, pal.bow);
      set(20, 15, pal.bow);
      set(20, 16, pal.bow);
      set(19, 17, pal.bow);
      set(18, 18, pal.bow);
      set(17, 19, pal.bow);
      // Bowstring
      for (let y = 7; y <= 19; y++) set(17, y, pal.string, true);
    } else if (facing === "down") {
      // Held on left side
      set(5, 8, pal.bow);
      set(4, 9, pal.bow);
      set(4, 10, pal.bow);
      set(4, 11, pal.bow);
      set(3, 12, pal.bow);
      set(3, 13, pal.bow);
      set(3, 14, pal.bow);
      set(4, 15, pal.bow);
      set(4, 16, pal.bow);
      set(4, 17, pal.bow);
      set(5, 18, pal.bow);
      // Bowstring
      for (let y = 8; y <= 18; y++) set(6, y, pal.string, true);
    } else if (back) {
      // Slung on back
      for (let i = 0; i < 11; i++) {
        set(7 + i, 8 + i, pal.bow);
        set(8 + i, 7 + i, pal.string, true);
      }
    }

    // --- Draw Hood (Head) ---
    // Rounded hood cap y = 5 to 9
    bar(5, 10, 13, pal.hood);
    bar(6, 9, 14, pal.hood);
    bar(7, 9, 14, pal.hood);
    bar(8, 8, 15, pal.hood);
    bar(9, 8, 15, pal.hood);
    
    // Add hood shadows/shading on right half
    for (let y = 5; y <= 9; y++) {
      const startX = 12;
      const endX = y === 5 ? 13 : y === 6 ? 14 : y === 7 ? 14 : 15;
      for (let x = startX; x <= endX; x++) set(x, y, pal.hoodShade);
    }

    // Face / Hood Opening (y = 10 to 12)
    if (back) {
      bar(10, 8, 15, pal.hoodShade);
      bar(11, 9, 14, pal.hoodShade);
      bar(12, 10, 13, pal.hoodShade);
    } else if (left) {
      // Face facing left
      bar(10, 8, 10, pal.face);
      bar(11, 8, 10, pal.face);
      bar(12, 9, 10, pal.face);
      set(8, 11, pal.eye, true); // Eye
      // Hood backing
      bar(10, 11, 14, pal.hood);
      bar(11, 11, 13, pal.hoodShade);
      bar(12, 11, 12, pal.hoodShade);
    } else if (right) {
      // Face facing right
      bar(10, 13, 15, pal.face);
      bar(11, 13, 15, pal.face);
      bar(12, 13, 14, pal.face);
      set(15, 11, pal.eye, true); // Eye
      // Hood backing
      bar(10, 9, 12, pal.hood);
      bar(11, 10, 12, pal.hoodShade);
      bar(12, 11, 12, pal.hoodShade);
    } else {
      // Facing down (front)
      bar(10, 10, 13, pal.face);
      bar(11, 10, 13, pal.face);
      bar(12, 10, 13, pal.face);
      set(10, 11, pal.eye, true);
      set(13, 11, pal.eye, true);
      // Hood wrap sides
      bar(10, 8, 9, pal.hood);
      bar(10, 14, 15, pal.hoodShade);
      bar(11, 8, 9, pal.hood);
      bar(11, 14, 14, pal.hoodShade);
      bar(12, 9, 9, pal.hood);
      bar(12, 14, 14, pal.hoodShade);
    }

    // --- Body / Leather Jerkin (y = 13 to 21) ---
    const bodyWidths: Array<[number, number]> = [
      [8, 15], // 13
      [8, 15], // 14
      [7, 16], // 15
      [7, 16], // 16
      [7, 16], // 17 (belt line)
      [6, 17], // 18
      [6, 17], // 19
      [6, 17], // 20
      [6, 17], // 21
    ];

    bodyWidths.forEach(([a, b], idx) => {
      const y = 13 + idx;
      const lo = side ? a + 1 : a;
      const hi = side ? b - 1 : b;
      
      // Draw leather base
      bar(y, lo, hi, pal.leather);
      
      // Shading on the right
      const mid = Math.floor((lo + hi) / 2) + 1;
      for (let x = mid; x <= hi; x++) set(x, y, pal.leatherShade);
      
      // Belt at y = 17
      if (y === 17) {
        bar(y, lo, hi, 0x14110c); // dark belt
        set(Math.floor((lo + hi) / 2), y, pal.trim); // buckle
      }
    });

    // --- Legs / Pants & Boots (y = 22 to 25) ---
    // Pants (y = 22, 23)
    bar(22, 8, 10, pal.hood);
    bar(22, 13, 15, pal.hoodShade);
    bar(23, 8, 9, pal.hood);
    bar(23, 14, 15, pal.hoodShade);
    // Boots (y = 24, 25)
    bar(24, 8, 9, pal.leatherShade);
    bar(24, 14, 15, pal.leatherShade);
    bar(25, 7, 9, pal.leatherShade);
    bar(25, 14, 16, pal.leatherShade);

    // --- Dark Outline ---
    const ink: Array<[number, number]> = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (grid[y][x] !== null) continue;
        const near =
          (grid[y][x - 1] != null && !soft[y][x - 1]) ||
          (grid[y][x + 1] != null && !soft[y][x + 1]) ||
          (grid[y - 1]?.[x] != null && !soft[y - 1][x]) ||
          (grid[y + 1]?.[x] != null && !soft[y + 1][x]);
        if (near) ink.push([x, y]);
      }
    }
    ink.forEach(([x, y]) => set(x, y, pal.ink));

    // Render grid to Phaser graphics object
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const c = grid[y][x];
        if (c === null) continue;
        g.fillStyle(c, 1);
        g.fillRect(ox + x * P, oy + y * P, P, P);
      }
    }
  }

  private createKnightTextures(prefix: string, pal: KnightPalette): void {
    const facings: Array<"down" | "up" | "left" | "right"> = [
      "down",
      "up",
      "left",
      "right",
    ];
    for (const facing of facings) {
      const g = this.make.graphics({});
      this.drawKnight(g, facing, pal);
      g.generateTexture(this.facingTextureKey(prefix, facing), 60, 60);
      g.destroy();
    }
  }

  /**
   * The knight-player sprite: battered medieval plate, a great helm with a narrow
   * glowing visor slit (the readable accent in the dark), a muted barrow-tone
   * surcoat, a sword and a kite shield. Hand-placed pixel blocks on the SAME
   * 24×26 logical grid (2px cells) and SAME 60×60 frame / 4-facing rig as the
   * wizard — only the drawing differs, so no animation/config changes. Dark
   * outline is derived so the figure reads against the barrow dark. See
   * docs/design-guideline.md.
   */
  private drawKnight(
    g: Phaser.GameObjects.Graphics,
    facing: "up" | "down" | "left" | "right",
    pal: KnightPalette,
  ): void {
    const P = 2; // device px per logical pixel — chunky, readable
    const W = 24;
    const H = 26;
    const ox = (60 - W * P) / 2; // centre the figure in the 60×60 frame
    const oy = (60 - H * P) / 2;

    const grid: (number | null)[][] = Array.from({ length: H }, () =>
      Array<number | null>(W).fill(null),
    );
    const soft: boolean[][] = Array.from({ length: H }, () =>
      Array<boolean>(W).fill(false),
    );
    const set = (x: number, y: number, c: number, isSoft = false) => {
      if (x < 0 || x >= W || y < 0 || y >= H) return;
      grid[y][x] = c;
      soft[y][x] = isSoft;
    };
    const bar = (y: number, x0: number, x1: number, c: number) => {
      for (let x = x0; x <= x1; x++) set(x, y, c);
    };

    const back = facing === "up";
    const left = facing === "left";
    const right = facing === "right";
    const side = left || right;
    const lean = left ? -1 : right ? 1 : 0; // slight profile lean

    // sword: a vertical blade on one side (mirrors the wizard's staff column).
    const swordCol = left ? 3 : 20;
    for (let y = 4; y <= 17; y++) set(swordCol, y, pal.sword);
    set(swordCol, 3, pal.sword); // tip
    set(swordCol + 1, 10, pal.swordHilt); // crossguard
    set(swordCol - 1, 18, pal.swordHilt);
    set(swordCol, 18, pal.swordHilt);
    set(swordCol + 1, 18, pal.swordHilt);
    set(swordCol, 19, pal.swordHilt); // grip
    set(swordCol, 20, pal.swordHilt); // pommel

    // great helm — bucket over the head (lean shifts it on profiles)
    bar(5, 9 + lean, 14 + lean, pal.helm);
    bar(6, 8 + lean, 15 + lean, pal.helm);
    for (let y = 7; y <= 13; y++) bar(y, 8 + lean, 15 + lean, pal.helm);
    // shaded right side + lit left edge for plate form
    for (let y = 5; y <= 13; y++) {
      for (let x = 12 + lean; x <= 15 + lean; x++)
        if (grid[y]?.[x] != null) set(x, y, pal.helmShade);
      set(8 + lean, y, pal.helmLight);
    }
    // small brass crest knob on top
    if (!back) {
      set(11 + lean, 3, pal.swordHilt);
      set(12 + lean, 3, pal.swordHilt);
      set(11 + lean, 4, pal.swordHilt);
      set(12 + lean, 4, pal.swordHilt);
    }

    // visor slit — the readable glowing accent (soft so it stays out of the ink)
    if (back) {
      bar(10, 9, 14, pal.helmShade); // back of helm: shaded band, no slit
      set(10, 8, pal.helmLight);
      set(13, 8, pal.helmLight);
    } else if (side) {
      const sx = left ? 8 : 13;
      set(sx + lean, 10, pal.visor, true);
      set(sx + 1 + lean, 10, pal.visor, true);
      set(sx + lean, 11, pal.visorGlow, true);
    } else {
      for (let x = 9; x <= 14; x++) set(x, 10, pal.visor, true);
      set(9, 11, pal.visorGlow, true);
      set(14, 11, pal.visorGlow, true);
    }

    // body: pauldrons → cuirass → faulds (narrower in profile)
    const body: Array<[number, number, number]> = [
      [13, 6, 17], // pauldrons
      [14, 6, 17],
      [15, 7, 16],
      [16, 7, 16],
      [17, 8, 15], // cuirass
      [18, 8, 15],
      [19, 8, 15],
      [20, 8, 15], // faulds
      [21, 9, 14],
    ];
    body.forEach(([y, a, b]) => {
      const lo = side ? a + 2 : a;
      const hi = side ? b - 2 : b;
      bar(y, lo, hi, pal.plate);
      const sh = Math.floor((lo + hi) / 2) + 1;
      for (let x = sh; x <= hi; x++) set(x, y, pal.plateShade); // shadow side
      set(lo, y, pal.plateLight); // lit edge
    });

    // surcoat / tabard down the front (front + profile), with a brass seam
    if (!back) {
      const cx0 = side ? (left ? 9 : 11) : 10;
      const cx1 = side ? (left ? 12 : 14) : 13;
      for (let y = 15; y <= 23; y++) {
        bar(y, cx0, cx1, pal.surcoat);
        for (let x = Math.floor((cx0 + cx1) / 2) + 1; x <= cx1; x++)
          set(x, y, pal.surcoatShade);
      }
      const seam = side ? (left ? 10 : 12) : 11;
      for (let y = 15; y <= 22; y++) set(seam, y, pal.swordHilt);
    }

    // greaves / boots flanking the surcoat
    for (let y = 22; y <= 25; y++) {
      set(side ? 10 : 9, y, pal.plate);
      set(side ? 11 : 10, y, pal.plateShade);
      if (!side) {
        set(13, y, pal.plate);
        set(14, y, pal.plateShade);
      }
    }

    // kite shield held on the off-hand (front/back only; omitted in profile for
    // a cleaner sword-forward silhouette)
    if (!side) {
      const kite: Array<[number, number]> = [
        [11, 3],
        [12, 3],
        [13, 3],
        [14, 3],
        [15, 4],
        [16, 4],
        [17, 4],
        [18, 4],
        [19, 5],
      ];
      kite.forEach(([y, a]) => {
        const b = y <= 14 ? 6 : y <= 17 ? 6 : 5;
        bar(y, a, b, pal.shield);
        set(a, y, pal.shieldTrim); // brass edge
      });
      set(6, 11, pal.shieldTrim);
      set(5, 14, pal.visor, true); // faint amber boss
      set(4, 14, pal.visorGlow, true);
    }

    // derive a dark outline (soft/glow cells are not outline sources)
    const ink: Array<[number, number]> = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (grid[y][x] !== null) continue;
        const near =
          (grid[y][x - 1] != null && !soft[y][x - 1]) ||
          (grid[y][x + 1] != null && !soft[y][x + 1]) ||
          (grid[y - 1]?.[x] != null && !soft[y - 1][x]) ||
          (grid[y + 1]?.[x] != null && !soft[y + 1][x]);
        if (near) ink.push([x, y]);
      }
    }
    ink.forEach(([x, y]) => set(x, y, pal.ink));

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const c = grid[y][x];
        if (c === null) continue;
        g.fillStyle(c, soft[y][x] && c === pal.visorGlow ? 0.45 : 1);
        g.fillRect(ox + x * P, oy + y * P, P, P);
      }
    }
  }

  private facingTextureKey(prefix: string, facing: string): string {
    return `${prefix}${facing.charAt(0).toUpperCase()}${facing.slice(1)}`;
  }

  /**
   * A targeted `attack` on the entity standing at world point `them` (FS-77AB6 req 39): only a
   * monster is ever one, players being allies (req 40). Sent only from a player still in the
   * delve, off cooldown and within reach, as the server would refuse anything else. Whether it
   * was sent.
   */
  private strike(entityId: string, them: Point): boolean {
    const me = this.playerPos;
    if (!this.player || !me || this.runEnded) return false;
    if (resolved(this.lastGameState?.current_player)) return false;
    // the pointer is the menu's while it is open (FS-9K8EZ req 5)
    if (this.uiOwnsScreen) return false;

    // an archer's right button is the Shadow Shot hold, never a strike (FS-JTNPR req 8, 16)
    return this.combat.strike(me, entityId, them, this.ownClass(), this.input.activePointer?.button);
  }

  /**
   * Legs under a player drawn at screen `(x, y)`. The placeholder rig has four
   * facings, so an 8-way facing shows as the nearest of them until §E sheets land.
   */
  private drawLegs(
    graphics: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    facing: Facing8,
    walkPhase: number,
    isMoving: boolean,
    darkColor: number,
  ): void {
    drawPlayerLegs(graphics, x, y, nearestScreenFacing(facing), walkPhase, isMoving, darkColor);
  }

  /** The texture key for a class prefix and an 8-way facing (nearest placeholder facing). */
  private facingTexture(prefix: string, facing: Facing8): string {
    return this.facingTextureKey(prefix, nearestScreenFacing(facing));
  }

  /** 寶箱: the chest's placeholder frames, shared with the field's chests (render/world/chest). */
  private createChestTextures(): void {
    for (const frame of ["closed", "open"] as const) {
      const g = this.make.graphics({});
      paintChest(g, frame);
      g.generateTexture(CHEST.placeholder[frame], CHEST.width, CHEST.height);
      g.destroy();
    }
  }

  /**
   * The sack's placeholder frames (FS-1D6BX R17), shared with the field's sacks
   * (render/world/sack), until its baked sheet lands.
   */
  private createSackTextures(): void {
    for (const frame of ["closed", "open"] as const) {
      const g = this.make.graphics({});
      paintSack(g, frame);
      g.generateTexture(SACK.placeholder[frame], SACK.width, SACK.height);
      g.destroy();
    }
  }

  private createEscapeDoorTextures(): void {
    const size = 80;
    const centerX = size / 2;
    const centerY = size / 2;

    // ⚫ 鎖定的逃脫門 - 灰色魔法陣 (未啟動)
    const locked = this.make.graphics({});

    // 外圈 - 灰色
    locked.lineStyle(3, palette.wallTop, 0.8);
    locked.strokeCircle(centerX, centerY, 35);
    locked.strokeCircle(centerX, centerY, 30);

    // 內圈 - 灰色
    locked.lineStyle(2, palette.wallLight, 0.7);
    locked.strokeCircle(centerX, centerY, 20);

    // 魔法陣符文 (6個點)
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const radius = 28;
      const x = centerX + Math.cos(angle) * radius;
      const y = centerY + Math.sin(angle) * radius;
      locked.fillStyle(palette.wallTop, 0.8);
      locked.fillCircle(x, y, 3);
    }

    // 六芒星 (灰色)
    locked.lineStyle(2, palette.wallTop, 0.6);
    for (let i = 0; i < 6; i++) {
      const angle1 = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const angle2 = ((i + 2) / 6) * Math.PI * 2 - Math.PI / 2;
      const radius = 25;
      const x1 = centerX + Math.cos(angle1) * radius;
      const y1 = centerY + Math.sin(angle1) * radius;
      const x2 = centerX + Math.cos(angle2) * radius;
      const y2 = centerY + Math.sin(angle2) * radius;
      locked.beginPath();
      locked.moveTo(x1, y1);
      locked.lineTo(x2, y2);
      locked.strokePath();
    }

    // 中心鎖圖示 (灰色)
    locked.fillStyle(palette.floor, 1);
    locked.fillCircle(centerX, centerY, 8);
    locked.fillStyle(palette.hudPanel, 1);
    locked.fillCircle(centerX, centerY, 5);
    locked.fillCircle(centerX, centerY + 2, 2);

    locked.generateTexture("escape_door_locked", size, size);
    locked.destroy();

    // 🟢 解鎖的逃脫門 - 綠色魔法陣 (已解鎖但未啟動)
    const unlocked = this.make.graphics({});

    // 外圈 - 綠色發光
    unlocked.lineStyle(3, palette.safe, 0.9);
    unlocked.strokeCircle(centerX, centerY, 35);
    unlocked.lineStyle(2, palette.safe, 0.7);
    unlocked.strokeCircle(centerX, centerY, 30);

    // 內圈 - 亮綠色
    unlocked.lineStyle(2, palette.safe, 0.8);
    unlocked.strokeCircle(centerX, centerY, 20);

    // 發光光暈
    unlocked.fillStyle(palette.safe, 0.15);
    unlocked.fillCircle(centerX, centerY, 35);

    // 魔法陣符文 (6個發光點)
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const radius = 28;
      const x = centerX + Math.cos(angle) * radius;
      const y = centerY + Math.sin(angle) * radius;
      // 發光效果
      unlocked.fillStyle(palette.safe, 0.3);
      unlocked.fillCircle(x, y, 5);
      unlocked.fillStyle(palette.safe, 1);
      unlocked.fillCircle(x, y, 3);
    }

    // 六芒星 (綠色發光)
    unlocked.lineStyle(2, palette.safe, 0.7);
    for (let i = 0; i < 6; i++) {
      const angle1 = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const angle2 = ((i + 2) / 6) * Math.PI * 2 - Math.PI / 2;
      const radius = 25;
      const x1 = centerX + Math.cos(angle1) * radius;
      const y1 = centerY + Math.sin(angle1) * radius;
      const x2 = centerX + Math.cos(angle2) * radius;
      const y2 = centerY + Math.sin(angle2) * radius;
      unlocked.beginPath();
      unlocked.moveTo(x1, y1);
      unlocked.lineTo(x2, y2);
      unlocked.strokePath();
    }

    // 中心圖示 - 解鎖符號 (亮綠色)
    unlocked.fillStyle(palette.safe, 1);
    unlocked.fillCircle(centerX, centerY, 8);
    unlocked.fillStyle(palette.safe, 1);
    unlocked.fillCircle(centerX, centerY, 6);
    // 向上箭頭
    unlocked.fillStyle(palette.hudText, 1);
    unlocked.fillTriangle(
      centerX,
      centerY - 4,
      centerX - 3,
      centerY + 2,
      centerX + 3,
      centerY + 2,
    );

    unlocked.generateTexture("escape_door_unlocked", size, size);
    unlocked.destroy();

    // ✨ 打開的逃脫門 - 激活的綠色魔法陣 (透明發光)
    const open = this.make.graphics({});

    // 最外層發光
    for (let i = 0; i < 4; i++) {
      const alpha = 0.2 - i * 0.04;
      const radius = 38 + i * 3;
      open.fillStyle(palette.safe, alpha);
      open.fillCircle(centerX, centerY, radius);
    }

    // 外圈 - 強烈綠光
    open.lineStyle(4, palette.safe, 1);
    open.strokeCircle(centerX, centerY, 35);
    open.lineStyle(3, palette.safe, 0.8);
    open.strokeCircle(centerX, centerY, 30);

    // 內圈 - 亮綠色
    open.lineStyle(3, palette.safe, 0.9);
    open.strokeCircle(centerX, centerY, 20);

    // 傳送門中心 - 綠色帶透明
    open.fillStyle(palette.safe, 0.4);
    open.fillCircle(centerX, centerY, 30);
    open.fillStyle(palette.safe, 0.3);
    open.fillCircle(centerX, centerY, 20);

    // 魔法陣符文 (6個強烈發光點)
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const radius = 28;
      const x = centerX + Math.cos(angle) * radius;
      const y = centerY + Math.sin(angle) * radius;
      // 強烈發光
      open.fillStyle(palette.safe, 0.5);
      open.fillCircle(x, y, 6);
      open.fillStyle(palette.hudText, 1);
      open.fillCircle(x, y, 3);
    }

    // 旋轉的六芒星 (強烈綠光)
    open.lineStyle(3, palette.safe, 0.9);
    for (let i = 0; i < 6; i++) {
      const angle1 = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const angle2 = ((i + 2) / 6) * Math.PI * 2 - Math.PI / 2;
      const radius = 25;
      const x1 = centerX + Math.cos(angle1) * radius;
      const y1 = centerY + Math.sin(angle1) * radius;
      const x2 = centerX + Math.cos(angle2) * radius;
      const y2 = centerY + Math.sin(angle2) * radius;
      open.beginPath();
      open.moveTo(x1, y1);
      open.lineTo(x2, y2);
      open.strokePath();
    }

    // 中心強烈發光
    open.fillStyle(palette.hudText, 0.9);
    open.fillCircle(centerX, centerY, 10);
    open.fillStyle(palette.safe, 0.7);
    open.fillCircle(centerX, centerY, 15);
    open.fillStyle(palette.safe, 0.4);
    open.fillCircle(centerX, centerY, 20);

    // 粒子效果 (8個旋轉的光點)
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const radius = 18;
      const x = centerX + Math.cos(angle) * radius;
      const y = centerY + Math.sin(angle) * radius;
      open.fillStyle(palette.hudText, 0.9);
      open.fillCircle(x, y, 2);
    }

    open.generateTexture("escape_door_open", size, size);
    open.destroy();
  }

  private createSwitchTextures(): void {
    const size = 30;

    // dormant rune-stone
    const inactive = this.make.graphics({});
    inactive.fillStyle(palette.hudPanel, 1); // stone base
    inactive.fillRect(0, 0, size, size);
    inactive.fillStyle(palette.wall, 1); // sunken disc
    inactive.fillCircle(size / 2, size / 2, size / 3);
    inactive.lineStyle(2, palette.frame, 0.6); // brass ring
    inactive.strokeCircle(size / 2, size / 2, size / 3);
    inactive.fillStyle(palette.hostile, 0.5); // dim necrotic rune
    inactive.fillCircle(size / 2, size / 2, size / 6);
    inactive.lineStyle(2, palette.inkDeep, 1);
    inactive.strokeRect(0, 0, size, size);
    inactive.generateTexture("switch_inactive", size, size);
    inactive.destroy();

    // lit rune-stone (arcane glow)
    const active = this.make.graphics({});
    active.fillStyle(palette.hudPanel, 1);
    active.fillRect(0, 0, size, size);
    active.fillStyle(palette.safe, 0.35); // arcane glow halo
    active.fillCircle(size / 2, size / 2, size / 2.4);
    active.fillStyle(palette.wall, 1); // disc
    active.fillCircle(size / 2, size / 2, size / 3);
    active.lineStyle(2, palette.frameBright, 0.9); // brass ring
    active.strokeCircle(size / 2, size / 2, size / 3);
    active.fillStyle(palette.safe, 1); // lit rune
    active.fillCircle(size / 2, size / 2, size / 6);
    active.fillStyle(palette.switchOn, 1); // amber core
    active.fillCircle(size / 2, size / 2, size / 12);
    active.lineStyle(2, palette.inkDeep, 1);
    active.strokeRect(0, 0, size, size);
    active.generateTexture("switch_active", size, size);
    active.destroy();
  }

  /**
   * Placeholder stairs up (FS-F6F88 req 30), kept as the no-art fallback for the baked
   * `stairs_spiral` (FS-8RBQY §E.5): stone treads
   * climbing away from the viewer, each with an amber nosing. Amber because the player can act
   * on them (guideline "Gameplay accent").
   */
  private createStairsTexture(): void {
    const size = 36;
    const steps = 4;
    const g = this.make.graphics({});
    g.fillStyle(palette.hudPanel, 1); // stone footing
    g.fillRect(0, 0, size, size);
    const rise = size / steps;
    for (let i = 0; i < steps; i++) {
      // the nearest tread is widest; each one up is narrower and lit a touch more
      const inset = 3 + i * 3;
      const y = size - (i + 1) * rise;
      g.fillStyle(palette.stairsRiser, 1);
      g.fillRect(inset, y, size - inset * 2, rise);
      g.fillStyle(tint(palette.stairsTread, i * 0.06), 1);
      g.fillRect(inset, y, size - inset * 2, rise - 3);
      g.lineStyle(2, palette.stairsNosing, 0.85);
      g.lineBetween(inset, y + 1, size - inset, y + 1);
    }
    g.lineStyle(2, palette.inkDeep, 1);
    g.strokeRect(0, 0, size, size);
    g.generateTexture("stairs_up", size, size);
    g.destroy();
  }

  /**
   * Placeholder stairs down (FS-2A6D8 §H R42), the working look until the baked `stairs_down`
   * (I-2A6D8-6): a dark well cut in the stone footing, its treads sinking away from the viewer, each
   * deeper one narrower and darker, the nearest nosing amber. Read against `stairs_up` at a glance:
   * a hole you go down into, where those climb lit out of the footing.
   */
  private createStairsDownTexture(): void {
    const size = 36;
    const steps = 4;
    const g = this.make.graphics({});
    g.fillStyle(palette.hudPanel, 1); // stone footing
    g.fillRect(0, 0, size, size);
    g.fillStyle(palette.inkDeep, 1); // the well
    g.fillRect(4, 4, size - 8, size - 8);
    const rise = (size - 8) / steps;
    for (let i = 0; i < steps; i++) {
      // the nearest tread at the well's lip; each one down is narrower and sinks into the dark
      const inset = 5 + i * 3;
      const y = size - 4 - (i + 1) * rise;
      const depth = i * 0.2;
      g.fillStyle(shade(palette.stairsRiser, depth), 1);
      g.fillRect(inset, y, size - inset * 2, rise);
      g.fillStyle(shade(palette.stairsTread, depth), 1);
      g.fillRect(inset, y + 3, size - inset * 2, rise - 3);
      g.lineStyle(2, palette.stairsNosing, 0.85 - depth);
      g.lineBetween(inset, y + rise - 1, size - inset, y + rise - 1);
    }
    g.lineStyle(2, palette.inkDeep, 1);
    g.strokeRect(0, 0, size, size);
    g.generateTexture("stairs_down", size, size);
    g.destroy();
  }

  /** Placeholder drop pile (FS-4R9M9 req 61), built in code until a baked prop exists. */
  private createDropPileTexture(): void {
    const g = this.make.graphics({});
    paintDropPile(g);
    g.generateTexture(DROP_PILE.texture, DROP_PILE.width, DROP_PILE.height);
    g.destroy();
  }

  private updateContainers(state: ContainerState[]): void {
    // an emptied drop pile stays in state, but there is nothing left to draw or take (FS-4R9M9 R46);
    // one still holding currency is not empty (FS-T60CR §B R8)
    // a chest or sack stays drawn, open, once emptied (FS-1D6BX D3); an unknown kind is a chest (D2)
    const containers = state.filter((c) => placedKind(c) !== "drop_pile" || holdsPlunder(c));
    const activeEntityIds = new Set(containers.map((c) => c.entity_id));

    // 移除不存在的寶箱
    this.chests.forEach((chest, entityId) => {
      if (!activeEntityIds.has(entityId)) {
        chest.sprite.destroy();
        this.chests.delete(entityId);
      }
    });

    // 新增或更新寶箱
    containers.forEach((container) => {
      let chest = this.chests.get(container.entity_id);

      const pos = { x: container.position.x, y: container.position.y };
      const kind = placedKind(container);
      if (!chest) {
        // 新增寶箱 or sack — or the heap a slain monster's loot lies in, always open (FS-4R9M9 R61)
        const sprite =
          kind === "drop_pile"
            ? this.add
                .sprite(0, 0, DROP_PILE.texture)
                .setOrigin(DROP_PILE.origin.x, DROP_PILE.origin.y)
            : this.add.sprite(0, 0, (kind === "chest" ? CHEST : SACK).placeholder.closed);
        chest = { sprite, entityId: container.entity_id, pos, pile: kind === "drop_pile" };
        this.chests.set(container.entity_id, chest);
        // one coming back into the snapshot is drawn as it now is, open or shut, in the pool it
        // already has (FS-KE075 §H.48)
        if (kind !== "drop_pile" && !this.pooledContainers.has(container.entity_id)) {
          this.pooledContainers.add(container.entity_id);
          this.poolInteractable(pos);
        }
        // a dungeon floor's dressing makes room for it (FS-KE075 §H.47)
        if (kind !== "drop_pile") this.giveWay(pos);
      } else {
        chest.pos = pos;
      }
      // 更新寶箱狀態
      if (kind !== "drop_pile") this.showContainerFrame(chest.sprite, kind, container);
      standAt(chest.sprite, pos);

      // 如果是打開的寶箱，更新跳窗內容
      if (container.is_open && this.reaching === container.entity_id) {
        // the server opened what the player reached for: now its coffer shows (FS-KE075 §J R60)
        this.reaching = undefined;
        // this state is its baseline, so the state that opens the view never closes it (FS-1D6BX M3)
        this.openContainerView(container.entity_id, placedKind(container));
      }
      if (
        container.is_open &&
        this.containerView.entityId === container.entity_id
      ) {
        this.containerView.setItems(container.items, container.currency);
      }
    });
  }

  /**
   * A reach still pending once the state's open containers are read is kept or given up by what
   * the state shows of the player (FS-MQYEX R26): given up, no view opens for it later.
   */
  private settleReach(state: ClientGameState): void {
    if (!this.reaching) return;
    const seen = reachAfter(this.reaching, this.reachSeen, state);
    if (seen) this.reachSeen = seen;
    else this.reaching = undefined;
  }

  /**
   * The open bar follows the state (FS-MQYEX R22, R23, R25): up while the player's own
   * `timed_open` names a target drawn here, gone with no notice on a state that carries none,
   * whether the target gave or the timed interact was cancelled. A container's open stands over a
   * shut container, as a locked reliquary's force does, labelled "Forcing…" (FS-9TR4A §F R41); a
   * search over a detected shut secret door's cracks, labelled "Searching…", and a prayer likewise
   * "Praying…" (FS-5FZ4J §I R49, §J R54); a shift over a detected shut mystery wall, labelled
   * "Shifting…", a timed interact like these, never the countdown (FS-36KZS §F R35); an offering
   * over the Altar of Transferring Light, labelled "Offering…" (FS-544VP §E R30). Only
   * `current_player` is read, never another player's entry, and nothing is drawn while spectating.
   */
  private showTimedOpen(state: ClientGameState): void {
    const open = this.watchedPlayerId === undefined ? state.current_player?.timed_open : undefined;
    if (!open || this.timedTarget(open, state).length === 0) {
      this.timedOpen?.bar.destroy();
      this.timedOpen?.label?.destroy();
      this.timedOpen = undefined;
      return;
    }
    const bar = this.timedOpen?.bar ?? this.add.graphics().setDepth(MARKER_DEPTH.bar).setName("open-bar");
    const words = openBarLabel(open.target_kind);
    let label = this.timedOpen?.label;
    if (!words) {
      label?.destroy();
      label = undefined;
    } else if (!label)
      label = this.add
        .text(0, 0, words, {
          fontFamily: CANVAS_FONT.body,
          fontSize: "11px",
          color: toCss(palette.hudText),
          stroke: toCss(palette.markerStroke),
          strokeThickness: 3,
        })
        .setOrigin(0.5, 1)
        .setDepth(MARKER_DEPTH.bar)
        .setName("open-bar-label");
    else label.setText(words);
    this.timedOpen = { open, seenAt: this.time.now, bar, label };
    this.drawTimedOpen();
  }

  /**
   * What the player's own timed interact works, as drawn here, by its `target_kind` (FS-5FZ4J §I
   * R49): a search's or a shift's, what the seal drew for its target (a detected shut secret door's
   * cracks, a mystery wall's look: FS-36KZS §F R35); a
   * prayer's, the hallowed altar; an offering's, the Altar of Transferring Light (FS-544VP §E R30); an
   * open's, a shut container's sprite; none while it is not drawn.
   */
  private timedTarget(open: TimedOpenState, state: ClientGameState | undefined): Phaser.GameObjects.Sprite[] {
    switch (open.target_kind) {
      case "search":
      case "shift":
        return this.seal.drawnFor(open.entity_id);
      case "pray":
      case "offer":
        return this.respites.drawnFor(open.entity_id);
      default: {
        // a container's open or a locked reliquary's force (FS-9TR4A §E R35), from a server before
        // FS-5FZ4J with no kind, or a kind this client does not know
        const chest = this.chests.get(open.entity_id)?.sprite;
        return chest && state?.containers?.some((c) => c.entity_id === open.entity_id && !c.is_open) ? [chest] : [];
      }
    }
  }

  /**
   * Draws the open bar as it stands this frame: the state's fill, run on by the real time since
   * that state so it reads smooth, never past full (R22). Over its target's sprites, and hidden with
   * them; its label just over it.
   */
  private drawTimedOpen(): void {
    if (!this.timedOpen) return;
    const { open, seenAt, bar, label } = this.timedOpen;
    const shown = this.timedTarget(open, this.lastGameState).filter((sprite) => sprite.visible);
    bar.setVisible(shown.length > 0);
    label?.setVisible(shown.length > 0);
    if (shown.length === 0) return;
    bar.clear();
    const over = openBarOver(shown.map((sprite) => sprite.getBounds()));
    drawOpenBar(bar, over, openBarFraction(open, this.time.now - seenAt));
    const rect = openBarRect(over);
    label?.setPosition(rect.x + rect.width / 2, rect.y - 2);
  }

  private updateEscapeDoors(escapeDoors: EscapeDoorState[]): void {
    const activeEntityIds = new Set(escapeDoors.map((d) => d.entity_id));

    // 移除不存在的逃脫門
    this.escapeDoors.forEach((door, entityId) => {
      if (!activeEntityIds.has(entityId)) {
        door.sprite.destroy();
        this.escapeDoors.delete(entityId);
      }
    });

    // 新增或更新逃脫門 — the baked frame for its state (FS-2325V §C.4), set into its chamber's
    // back wall where the floor's cells give it one (FS-36KZS §G R38)
    escapeDoors.forEach((door) => {
      let escapeDoor = this.escapeDoors.get(door.entity_id);
      const created = !escapeDoor;
      const pos = { x: door.position.x, y: door.position.y };
      // 更新逃脫門狀態: locked, unlocked, open, as the server says
      const look = escapeDoorLook(door);

      if (!escapeDoor) {
        // 新增逃脫門
        const sprite = this.add.sprite(0, 0, "escape_door_locked");
        const drawn: DrawnEscapeDoor = { sprite, entityId: door.entity_id, pos, look };
        escapeDoor = drawn;
        this.escapeDoors.set(door.entity_id, drawn);
        // its pool goes with it, whatever takes it down (FS-36KZS §G R38)
        sprite.once("destroy", () => this.unlightEscapeDoor(drawn));
      } else {
        escapeDoor.pos = pos;
        escapeDoor.look = look;
      }
      escapeDoor.facing = this.dungeon ? escapeDoorFacing(this.dungeon.grid, pos) : undefined;
      // never begun from a broadcast: whether the door is seen is the frame's hide rule's word
      this.drawEscapeDoor(escapeDoor, false);
      this.standEscapeDoor(escapeDoor);
      this.lightEscapeDoor(escapeDoor);
      // a tall arch: it fades while it stands over the player (FS-2325V §C.5)
      if (created) this.occluders.add([escapeDoor.sprite]);
    });
  }

  /**
   * An unlocked or open door's cold pool (FS-36KZS §G R38), queued as an `escape_door` fixed light,
   * which the budget never drops; taken off when it locks again or goes. Remade only when its look changes.
   */
  private lightEscapeDoor(door: DrawnEscapeDoor): void {
    if (door.look === (door.pool?.look ?? "locked")) return;
    this.unlightEscapeDoor(door);
    const { x, y } = door.pos;
    const source = escapeDoorLight(worldToScreen(x, y), tileHash(Math.round(x), Math.round(y), 41), door.look);
    if (!source) return;
    door.pool = { source, look: door.look };
    this.queueLight("escape_door", source, { at: door.pos });
  }

  /**
   * A door drawn at its feet and sorted by {@link escapeDoorDepth}: in a cut-away wall, just over the
   * wall's pieces across its cell, so the wall never draws on the doorway set into it.
   */
  private standEscapeDoor(door: DrawnEscapeDoor): void {
    const cell = this.dungeon?.grid.cell ?? DUNGEON_CELL;
    const sorted = escapeDoorDepth(door.pos, door.facing, cell, thicknessPx(this.currentFloorLook().walls));
    const feet = worldToScreen(door.pos.x, door.pos.y);
    door.sprite.setPosition(feet.x, feet.y);
    door.sprite.setDepth(worldDepth(sorted.at.x, sorted.at.y, sorted.layer));
  }

  /** A door's pool off the floor. */
  private unlightEscapeDoor(door: DrawnEscapeDoor): void {
    const source = door.pool?.source;
    if (!source) return;
    door.pool = undefined;
    this.unlightFixed(source);
  }

  /**
   * Each escape door's frame, after the frame's hide rule: the first frame this client sees one
   * unlocked, set into its wall, it plays its unlock, once a run (FS-36KZS §G R39).
   */
  private showEscapeDoors(): void {
    for (const door of this.escapeDoors.values()) this.drawEscapeDoor(door, this.seesEscapeDoor(door));
  }

  /**
   * Whether this client sees a door this frame: set into its wall, shown by the hide rule, out of
   * the remembered fog, and on the camera. The hide rule alone shows a fixed thing in any explored
   * region, and exploration is the party's: a door a teammate uncovers, or one explored while it
   * was locked, would spend its unlock unseen.
   */
  private seesEscapeDoor(door: DrawnEscapeDoor): boolean {
    return door.facing !== undefined && door.sprite.visible && !this.fogHides(door.pos) && this.revealView().onCamera(door.pos);
  }

  /**
   * Draws the frame a door shows now, unless it draws it already, and stands it; on another sheet
   * than before (set into its wall once the floor's cells place it) its fade bounds are taken again.
   */
  private drawEscapeDoor(door: DrawnEscapeDoor, seen: boolean): void {
    // only a door set into its wall can owe the unlock (R39): a free-standing one (no back wall,
    // R8) has no unlock frames and shows its look as broadcast
    const shown: EscapeDoorShown =
      door.facing === undefined ? { state: door.look } : this.escapeDoorUnlocks.shown(door.entityId, door.look, seen, this.frameNow);
    const art = escapeDoorArt(shown, door.facing, (sheet) => this.art.has(sheet));
    const sheet = "placeholder" in art ? art.placeholder : art.sheet;
    const key = "placeholder" in art ? sheet : `${sheet}/${art.animation}/${art.index}`;
    if (key === door.drawn) return;
    const resheeted = door.sheet !== undefined && door.sheet !== sheet;
    door.drawn = key;
    door.sheet = sheet;
    if ("placeholder" in art) door.sprite.setTexture(art.placeholder).setOrigin(0.5, 0.5);
    // the frame itself, never played: the unlock is stepped by its own clock
    else showArtFrame(door.sprite, this.art, art.sheet, { animation: art.animation, index: art.index });
    this.standEscapeDoor(door);
    if (resheeted) this.occluders.retake(door.sprite);
  }

  private updateSwitches(switches: SwitchState[]): void {
    const activeEntityIds = new Set(switches.map((s) => s.entity_id));

    // 移除不存在的開關
    this.switches.forEach((switchObj, entityId) => {
      if (!activeEntityIds.has(entityId)) {
        switchObj.sprite.destroy();
        this.switches.delete(entityId);
      }
    });

    // 新增或更新開關 — the baked frame for its state (FS-2325V §C.4)
    switches.forEach((switchState) => {
      let switchObj = this.switches.get(switchState.entity_id);
      const pos = { x: switchState.position.x, y: switchState.position.y };

      if (!switchObj) {
        // 新增開關
        const sprite = this.add.sprite(0, 0, "switch_inactive");
        switchObj = { sprite, entityId: switchState.entity_id, pos };
        this.switches.set(switchState.entity_id, switchObj);
        this.poolInteractable(pos);
      } else {
        switchObj.pos = pos;
      }
      // 更新開關狀態
      const state = switchState.is_activated ? "active" : "inactive";
      showState(switchObj.sprite, this.art, "switch", state, `switch_${state}`);
      standAt(switchObj.sprite, switchObj.pos);
    });
  }

  /**
   * A chest's or sack's baked frame for its server state, or its placeholder texture; a locked
   * reliquary's under its tint, plain once it unlocks (FS-9TR4A §F R38); a hidden cache's, the
   * sack's under its own look (FS-0CQS4 §G R39).
   */
  private showContainerFrame(
    sprite: Phaser.GameObjects.Sprite,
    kind: Exclude<ContainerKind, "drop_pile">,
    container: Pick<ContainerState, "is_open" | "locked">,
  ): void {
    if (kind === "hidden_cache") {
      const look = hiddenCacheLook(container.is_open);
      showState(sprite, this.art, look.sheet, look.frame, look.placeholder);
      sprite.setTint(look.tint).setScale(look.scale);
      return;
    }
    if (kind === "sack") {
      const frame = sackFrame(container.is_open);
      showState(sprite, this.art, SACK.sheet, frame, SACK.placeholder[frame]);
      return;
    }
    const frame = chestFrame(container.is_open);
    showState(sprite, this.art, CHEST.sheet, frame, CHEST.placeholder[frame]);
    const tint = chestTint(container);
    if (tint === undefined) sprite.clearTint();
    else sprite.setTint(tint);
  }

  private updateWalls(walls: WallState[]): void {
    const activeEntityIds = new Set(walls.map((w) => w.entity_id));
    // rooms whose walls came or went: each is redrawn whole
    const changed = new Set<string>();

    // 移除不存在的牆壁
    this.walls.forEach((wall, entityId) => {
      if (!activeEntityIds.has(entityId)) {
        wall.pieces.forEach((piece) => piece.destroy());
        if (wall.houseId) changed.add(wall.houseId);
        else this.view?.invalidate();
        this.walls.delete(entityId);
      }
    });

    // 新增或更新牆壁 — baked pieces when the art is there (FS-2325V §C.2)
    const fresh = walls.filter((w) => !this.walls.has(w.entity_id));
    const look = this.currentFloorLook();
    if (this.art.has(`${look.walls.prefix}wall_back_plain_x`)) this.wallTop = BAKE.WALL_BACK * BAKE.VPX;
    fresh.forEach((w) => {
      if (!w.house_id) return;
      changed.add(w.house_id);
      this.walls.set(w.entity_id, { pieces: [], entityId: w.entity_id, houseId: w.house_id });
    });
    // a wall of no room is no building: it keeps the cut-away rules, its fade and its light
    const loose = fresh.filter((w) => !w.house_id);
    const baked =
      loose.length > 0
        ? addWalls(this, this.art, loose, look.seed, look.walls)
        : null;
    // where a wall stands, for the hide rule (FS-9PN7X §C.1) and its sconces' (owner's addition 1)
    const centreOf = (w: WallState) => ({ x: w.position.x + w.width / 2, y: w.position.y + w.height / 2 });
    if (baked) {
      this.occluders.add(baked.tall);
      const byId = new Map(loose.map((w) => [w.entity_id, w]));
      baked.lights.forEach(({ source, wallId }) => {
        const wall = byId.get(wallId);
        this.queueLight("sconce", source, wall ? { at: centreOf(wall) } : {});
      });
    }
    loose.forEach((wallState) => {
      const pieces: BuildingPart[] =
        baked?.byWall.get(wallState.entity_id) ??
        (baked
          ? []
          : addUprightBlock(
              this,
              wallState.position.x,
              wallState.position.y,
              wallState.width,
              wallState.height,
              PLACEHOLDER_STONE,
            ));
      this.walls.set(wallState.entity_id, { pieces, entityId: wallState.entity_id, pos: centreOf(wallState) });
    });
    // a hall wall drawn while the player is in a room takes the hide rule on the next frame
    if (loose.length > 0) this.view?.invalidate();
    const rooms = this.drawRooms(walls, changed);

    // 從牆壁反推建築範圍，按 house_id 分組建立屋頂 + 地板（只做一次）
    if (!this.serverBuildingsCreated && walls.length > 0) {
      this.serverBuildingsCreated = true;

      const houses = housesFrom(walls);
      // flagstone (or planks) under each house, painted into this floor's baked ground
      // (FS-2325V §C.1, FS-8RBQY §C.3), and the walls' shadows over it in the same step: those of
      // the walls known now, as the floors are, cast from the rooms and halls' walls just drawn
      // (FS-V8FT3 §F R29, Edge States)
      this.groundLayer?.paint(houses, { look: look.ground, seed: look.seed });
      if (hasWallArt(this.art, look.walls))
        this.groundLayer?.shade({ shapes: buildingWallShadows(rooms, baked), cuts: [] });

      houses.forEach((house, buildingIndex) => {
        const { x: minX, y: minY, width: bw, height: bh } = house;
        const maxY = minY + bh;

        // 地板 — only the placeholder floor needs one; baked ground has flagstone
        if (!this.groundLayer) {
          const floor = this.add.graphics();
          floor.fillStyle(palette.wallShade, 1);
          floor.fillRect(minX, minY, bw, bh);
          floor.lineStyle(1, palette.wallShade, 0.4);
          for (let tx = minX; tx < minX + bw; tx += 40) {
            floor.lineBetween(tx, minY, tx, maxY);
          }
          for (let ty = minY; ty < maxY; ty += 40) {
            floor.lineBetween(minX, ty, minX + bw, ty);
          }
          this.groundPlane?.surface.add(floor);
          this.houseFloors.push(floor);
        }

        // 屋頂 — baked slope and ridge pieces, each sorted by its own footprint
        // (FS-2325V §C.3); without art, the placeholder roof on a lifted plane. A world
        // theme without roofs (the tower's rooms) draws neither (FS-8RBQY §B.3, R1)
        // A roof never fades: the player behind it shows as a silhouette (FS-9PN7X §E.4)
        const baked = this.worldLook.roofs ? addRoof(this, this.art, house) : null;
        const roof = baked ?? (this.worldLook.roofs ? [this.placeholderRoof(house)] : []);
        if (baked) this.roofCover.push(...baked.map(coverOf));
        else if (roof.length > 0) this.roofCover.push(slabCover(roof[0] as BuildingPart, grown(house, ROOF_EAVE), WALL_HEIGHT));

        // 入口標示（門在下方）— a soft amber glow on the ground at the threshold (FS-KYPQ9 §H.1)
        const doorMarker =
          this.fx &&
          new EntranceMarker(this.fx, `entrance:server_building_${buildingIndex}`, {
            x: minX + bw / 2,
            y: maxY + 5,
          });

        const wallGroup = this.physics.add.staticGroup();
        const door = this.add.graphics();
        door.setDepth(51);
        const doorCollider = this.add.rectangle(0, 0, 0, 0);
        doorCollider.setVisible(false);

        const building: Building = {
          id: house.id,
          x: minX,
          y: minY,
          width: bw,
          height: bh,
          doorSide: "bottom",
          wallGroup,
          roof,
          doorMarker,
          door,
          doorCollider,
          isOpen: true,
        };
        this.buildings.push(building);
      });
      // the roofs hide and cover with the rooms (FS-9PN7X §C.1, §E.1)
      this.buildingView().invalidate();
    }
  }

  /**
   * The rooms' view, made with the first floor's walls and kept for the run (FS-9PN7X): the
   * blackout as tall as the walls drawn (§D.2), read on each change, so walls baked after it still
   * count; the doors and roofs as cover beside the rooms' own; the halls' scenery hidden by
   * footprint; and the lights following the player's room.
   */
  private buildingView(): BuildingView {
    this.view ??= new BuildingView(this, {
      blackout: { wallTop: () => this.wallTop, reach: (this.mapWidth + this.mapHeight) * 2 },
      cover: () => this.coverBesideRooms(),
      scenery: () => this.sceneryByFootprint(),
      occupants: () => this.occupants(),
      onShow: () => this.showLights(),
    });
    return this.view;
  }

  /**
   * Draws each room whose walls came or went in both its looks (ADR-0036, FS-9PN7X §B.2–§B.3), in
   * the floor's wall sheets: masonry exterior fronts and back posts, the stone cap of a type that
   * has one (a roofed theme keeps its roof instead), placeholders without art (§B.7). A room's
   * parts are torn down whole and redrawn from its walls as they stand now; none of them fades
   * (§E.4). Its walls' lights are the room's own, lit only from inside (§D.6). A room's gap holds
   * its server door (`updateDoors`), so it draws no door of its own, only the head over it.
   * Returns the rooms drawn.
   */
  private drawRooms(walls: readonly WallState[], changed: ReadonlySet<string>): BuiltBuilding[] {
    const drawn: BuiltBuilding[] = [];
    if (changed.size === 0) return drawn;
    const look = this.currentFloorLook();
    const view = this.buildingView();
    for (const id of changed) {
      this.forgetRoomLights(id);
      const own = walls.filter((w) => w.house_id === id);
      if (own.length === 0) {
        view.remove(id);
        continue;
      }
      const [built] = addBuildings(this, this.art, own, look.seed, { sheets: look.walls });
      built.lights.forEach(({ source }) => this.queueLight("sconce", source, { room: id }));
      view.set(built);
      drawn.push(built);
    }
    return drawn;
  }

  /**
   * A redrawn room's wall lights go with its old walls (FS-9PN7X §D.6): off the light-map, out of
   * the room's lights and the floor's stamped count, and out of the queue, so the new walls' lights
   * are counted once against `FIXED_LIGHT_CAP`. Lights merely standing in the room stay.
   */
  private forgetRoomLights(room: string): void {
    const gone = this.roomLights.filter((l) => l.room === room && l.hung);
    for (const { source } of gone) this.lightMap?.remove(source);
    this.roomLights = this.roomLights.filter((l) => !gone.includes(l));
    this.stampedLights -= gone.length;
    this.pendingLights = this.pendingLights.filter((l) => l.light.room !== room);
  }

  /** The pre-art roof: a flat slab on a plane lifted to the wall tops. */
  private placeholderRoof(house: {
    x: number;
    y: number;
    width: number;
    height: number;
  }): Phaser.GameObjects.Container {
    const { x, y, width, height } = house;
    // sorted by the house's centre: over a player behind the house, under one in front
    const roofPlane = addWorldPlane(this, WALL_HEIGHT);
    roofPlane.root.setDepth(worldDepth(x + width / 2, y + height / 2));
    const roof = this.add.graphics();
    roof.fillStyle(palette.wallShade, 0.97);
    const eave = grown(house, ROOF_EAVE);
    roof.fillRect(eave.x, eave.y, eave.width, eave.height);
    roof.lineStyle(2, palette.wall, 1);
    roof.strokeRect(eave.x, eave.y, eave.width, eave.height);
    roofPlane.surface.add(roof);
    return roofPlane.root;
  }

  private updateDoors(doors: DoorState[]): void {
    const activeEntityIds = new Set(doors.map((d) => d.entity_id));

    // 移除不存在的門
    this.serverDoors.forEach((door, entityId) => {
      if (!activeEntityIds.has(entityId)) {
        door.sprite?.destroy();
        door.slab?.plane.root.destroy();
        this.serverDoors.delete(entityId);
        this.view?.invalidate();
      }
    });

    // 新增或更新門
    doors.forEach((doorState) => {
      let door = this.serverDoors.get(doorState.entity_id);
      // DoorState carries only is_open, so a shut door shows its unlocked frame: the
      // baked "locked" frame has no server state to drive it (FS-2325V §0, §C.4).
      const sheet = doorState.width >= doorState.height ? "door_x" : "door_y";
      const frame = doorState.is_open ? "open" : "unlocked";

      if (!door) {
        const pos = {
          x: doorState.position.x + doorState.width / 2,
          y: doorState.position.y + doorState.height / 2,
        };
        // a door in a room's wall is part of the room: it takes the silhouette, not the fade, and
        // from outside it shows its own state, open or shut (FS-9PN7X §B.5 amended 2026-11-03, §E.4)
        const inRoom = this.buildings.some((b) => insideHouse(pos, b));
        door = { entityId: doorState.entity_id, isOpen: doorState.is_open, pos, inRoom };
        if (this.art.available) {
          const at = worldToScreen(pos.x, pos.y);
          door.sprite = artSprite(this, this.art, at.x, at.y, sheet, { animation: frame });
          // sorted like the wall it stands in: by the back corner of its footprint
          door.sprite.setDepth(worldDepth(doorState.position.x, doorState.position.y, 1));
          if (!inRoom) this.occluders.add([door.sprite]);
        } else {
          door.slab = this.placeholderDoor(doorState, pos);
        }
        if (inRoom) this.view?.invalidate();
        this.serverDoors.set(doorState.entity_id, door);
      } else if (door.isOpen !== doorState.is_open) {
        door.isOpen = doorState.is_open;
        if (door.sprite) showState(door.sprite, this.art, sheet, frame);
        if (door.slab)
          this.tweens.add({
            targets: door.slab.rect,
            rotation: doorState.is_open ? Math.PI / 2 : 0,
            duration: 300,
            ease: "Power2",
          });
      }
    });
  }

  /**
   * The pre-art door: a slab keeping its world-coordinate rectangle and hinge
   * rotation, on a plane (lifted to the wall tops) that carries the projection.
   */
  private placeholderDoor(
    doorState: DoorState,
    pos: Point,
  ): { rect: Phaser.GameObjects.Rectangle; plane: WorldPlane } {
    const plane = addWorldPlane(this, WALL_HEIGHT);
    plane.root.setDepth(worldDepth(pos.x, pos.y));
    const rect = this.add.rectangle(
      doorState.position.x,
      doorState.position.y + doorState.height / 2,
      doorState.width,
      doorState.height,
      palette.wallLight,
    );
    rect.setOrigin(0, 0.5);
    rect.setStrokeStyle(2, palette.wallLight);
    if (doorState.is_open) rect.setRotation(Math.PI / 2);
    plane.surface.add(rect);
    return { rect, plane };
  }

  private getNearbyDoor(): { entityId: string } | null {
    const me = this.playerPos;
    if (!this.player || !me) return null;
    const interactDistance = 60;

    // world positions: the player's and the closed door's centre
    for (const [entityId, door] of this.serverDoors) {
      const distance = Phaser.Math.Distance.Between(me.x, me.y, door.pos.x, door.pos.y);
      if (distance < interactDistance) {
        return { entityId };
      }
    }
    return null;
  }

  private toggleChest(entityId: string): void {
    // 發送互動請求到後端
    socketManager.sendMessage(ActionType.Interact, {
      entity_id: entityId,
    });

    this.reaching = undefined;
    // 如果是關閉跳窗
    if (this.containerView.entityId === entityId) {
      this.containerView.close();
      return;
    }
    const container = this.lastGameState?.containers?.find(
      (c) => c.entity_id === entityId,
    );
    // a shut container may yet be refused (a guarded chest): its coffer waits for the state that
    // shows it open, so nothing opens only to close again (FS-KE075 §J R60)
    if (!container?.is_open) {
      this.reaching = entityId;
      this.reachSeen = reachMade();
      return;
    }
    // 開啟跳窗, wearing the face for its kind (FS-1D6BX §Requirements 15)
    this.openContainerView(entityId, placedKind(container));
    if (holdsPlunder(container)) this.containerView.setItems(container.items, container.currency);
  }

  /**
   * Opens the container view on `entityId`, its baseline the player's position in the last state
   * seen: the one held at the press, or the one that shows a reached container open (FS-1D6BX
   * R27, M2).
   */
  private openContainerView(entityId: string, kind: ContainerKind): void {
    this.containerView.open(entityId, kind);
    this.viewBaseline.open(this.lastGameState?.current_player?.position);
  }

  /**
   * E at the tome or the altar (FS-3103M §I R25): the altar asks first while the party carries the
   * tome; otherwise the interact goes at once, and the server answers (R13, R16).
   */
  private reachSummoning(target: SummoningTarget): void {
    if (target.kind === "altar" && this.lastGameState?.tome_carried === true) {
      // the UI scene's menu slot asks; its Burn comes back as `burn` (FS-TQZ5J § Change: Merge with main)
      this.ui.confirmBurn(target.entityId);
      return;
    }
    socketManager.sendMessage(ActionType.Interact, { entity_id: target.entityId });
  }

  /** The server refused the reach (guarded, or out of reach): no coffer will open for it. */
  private chestRefused(): void {
    this.reaching = undefined;
  }

  private interactWithSwitch(entityId: string): void {
    console.log("Interacting with switch:", entityId);
    // 發送互動請求到後端
    socketManager.sendMessage(ActionType.Interact, {
      entity_id: entityId,
    });
  }

  private interactWithEscapeDoor(entityId: string): void {
    console.log("Interacting with escape door:", entityId);
    // 發送互動請求到後端
    socketManager.sendMessage(ActionType.Interact, {
      entity_id: entityId,
    });
  }

  private checkChestDistance(): void {
    const me = this.playerPos;
    if (!this.player || !me) return;
    const openFor = this.containerView.entityId;
    if (!openFor) return;

    // the coffer vanished from the server's state, or the pile was emptied: nothing left to show
    const chest = this.chests.get(openFor);
    if (!chest) {
      this.containerView.close();
      return;
    }

    const distance = Phaser.Math.Distance.Between(me.x, me.y, chest.pos.x, chest.pos.y);

    const interactDistance = 60;
    if (distance > interactDistance) {
      // Just close popup locally, let backend state control chest visual
      this.containerView.close();
    }
  }

  /**
   * What E does for the nearest in reach of a seal piece or the shut gate, the hallowed altar, the
   * Altar of Transferring Light (Send home: its pick, FS-544VP §E R28), the
   * wandering merchant (his wares panel, FS-9JV5K §F R21), an encounter NPC, the cage key and the shut
   * cage (FS-4EC7Z §G R29, R31) and a chest (FS-5FZ4J §J R52), as
   * containers are reached; nothing with none in reach. A tie goes to the seal, then the altar.
   */
  private nearestReach(): (() => void) | null {
    const me = this.playerPos;
    if (!this.player || !me) return null;
    const sealed = this.seal.reach(me);
    const respite = this.respites.reach(me);
    const merchant = this.merchant.reach(me);
    const npc = this.encounters.reach(me);
    const cage = this.cages.reach(me);
    const chest = this.getNearbyChest();
    const reaches: { distance: number; act: () => void }[] = [];
    if (sealed) reaches.push({ distance: sealed.distance, act: () => socketManager.sendMessage(ActionType.Interact, { entity_id: sealed.target.entityId }) });
    if (respite) {
      const { kind, entityId } = respite.target;
      const act = kind === "transfer_altar" ? () => this.openPick(entityId) : () => socketManager.sendMessage(ActionType.Interact, { entity_id: entityId });
      reaches.push({ distance: respite.distance, act });
    }
    if (merchant) reaches.push({ distance: merchant.distance, act: () => this.openWares() });
    // an encounter NPC to talk to, the cage key to take, the shut cage to open (FS-4EC7Z §G R29, R31)
    for (const r of [npc, cage])
      if (r) reaches.push({ distance: r.distance, act: () => socketManager.sendMessage(ActionType.Interact, { entity_id: r.target.entityId }) });
    if (chest) reaches.push({ distance: chest.distance, act: () => this.toggleChest(chest.entityId) });
    let best: (typeof reaches)[number] | undefined;
    for (const r of reaches) if (!best || r.distance < best.distance) best = r;
    return best?.act ?? null;
  }

  /** The nearest container (a chest, a sack, a hidden cache, a pile) within the interact distance of the player, and how far it stands. */
  private getNearbyChest(): { entityId: string; distance: number } | null {
    const me = this.playerPos;
    if (!this.player || !me) return null;
    const interactDistance = 60;
    let best: { entityId: string; distance: number } | null = null;
    for (const [entityId, chest] of this.chests) {
      const distance = Phaser.Math.Distance.Between(me.x, me.y, chest.pos.x, chest.pos.y);
      if (distance < interactDistance && (!best || distance < best.distance)) best = { entityId, distance };
    }
    return best;
  }

  private getNearbySwitch(): { entityId: string } | null {
    const me = this.playerPos;
    if (!this.player || !me) return null;
    const interactDistance = 60;

    for (const [entityId, switchObj] of this.switches) {
      const distance = Phaser.Math.Distance.Between(me.x, me.y, switchObj.pos.x, switchObj.pos.y);
      if (distance < interactDistance) {
        return { entityId };
      }
    }
    return null;
  }

  private getNearbyEscapeDoor(): { entityId: string } | null {
    const me = this.playerPos;
    if (!this.player || !me) return null;
    const interactDistance = 60;

    for (const [entityId, escapeDoor] of this.escapeDoors) {
      const distance = Phaser.Math.Distance.Between(me.x, me.y, escapeDoor.pos.x, escapeDoor.pos.y);
      if (distance < interactDistance) {
        return { entityId };
      }
    }
    return null;
  }

  private createPlayer(
    x: number,
    y: number,
    className?: string,
    username?: string,
    specialization?: string,
    looks: WireFigure = {},
  ): void {
    const activeChar = useGameStore.getState().getActiveCharacter();
    const effectiveClass = (activeChar?.className || className || "warrior").toLowerCase();
    const displayName = activeChar?.name || username || "Hero";

    this.playerTexturePrefix = "player_" + effectiveClass;
    this.playerPos = { x, y };
    this.playerFacing = "se";
    this.walkPhase = 0;
    this.player = this.physics.add.sprite(0, 0, this.facingTexture(this.playerTexturePrefix, this.playerFacing));
    // No world-bounds clamp: the sprite lives in screen space (the projection),
    // and the server is authoritative for where a player may stand.
    standAt(this.player, this.playerPos, 1);
    const at = worldToScreen(x, y);

    // The class's baked sheet, stood on its footprint by the sheet's anchor
    // (FS-2325V §E.5); the placeholder texture only when the sheet is missing. Its spec look,
    // preloaded with the run, else its base until the look is in (FS-1J1CB R20, R21).
    // Layered in the state's race, gender and appearance where its look is (FS-4X983 R21, R22).
    const { race, gender, appearance } = looks;
    const look = this.looks?.look({ class: effectiveClass, specialization, race, gender, appearance }) ?? effectiveClass;
    this.playerAnim = new CharacterAnimator(this.art, look, this.playerFacing);
    const head = addHeadSprite(this, this.player);
    this.heads.set(OWN_BODY, head);
    if (this.playerAnim.baked) {
      this.playerAnim.dress(this.player, 1, head);
      keepBodySize(this.player, this.playerAnim.artScale);
    }
    // set circular physics body to match backend collision (radius 20), offset for 60x60 texture
    else this.player.body?.setCircle(20, 10, 10);
    this.settleDustOnDeath(this.player, "self", () => this.playerPos);

    // create legs overlay that will follow player; a baked sheet walks on its own legs
    this.playerLegs = this.add.graphics();
    this.playerLegs.setDepth(worldDepth(x, y, 2));
    if (!this.playerAnim.baked)
      this.drawLegs(this.playerLegs, at.x, at.y, this.playerFacing, 0, false, palette.hudLabel);

    // username label above player
    const base = markerBase(this.player, this.playerAnim.crown, false, this.playerAnim.artScale) ?? at.y;
    const nameStyle = {
      fontFamily: CANVAS_FONT.body,
      color: toCss(palette.markerSelf),
      stroke: toCss(palette.markerStroke),
      strokeThickness: 3,
      align: "center",
    };
    this.playerNameText = this.add.text(at.x, base - NAME_GAP, displayName, { ...nameStyle, fontSize: "11px" });
    this.playerNameText.setOrigin(0.5, 1);
    this.playerNameText.setDepth(MARKER_DEPTH.name);
    // its words come with each state (handleGameStateUpdate)
    this.playerTitle = new NameplateTitle(this, nameStyle);

    // 玩家與所有建築牆壁/門碰撞
    this.buildings.forEach((building) => {
      this.physics.add.collider(this.player!, building.wallGroup);
      this.physics.add.collider(this.player!, building.doorCollider);
    });

    // 相機跟隨玩家
    followWith(this.cameras.main, this.player);
  }

  /**
   * The run's player bodies, as its spec looks re-dress them (FS-1J1CB R21): the own body under
   * {@link OWN_BODY}, every other by its player id. A re-dressed body keeps its arcade body's size.
   */
  private lookBodies(): LookBodies {
    return {
      body: (id) => {
        const head = this.heads.get(id);
        if (id === OWN_BODY)
          return this.player && this.playerAnim ? { anim: this.playerAnim, sprite: this.player, head } : undefined;
        const sprite = this.otherPlayers.get(id);
        const anim = this.otherPlayersAnim.get(id);
        return sprite && anim ? { anim, sprite, head } : undefined;
      },
      wear: (id, anim) => {
        const sprite = id === OWN_BODY ? this.player : this.otherPlayers.get(id);
        if (!sprite) return;
        if (id === OWN_BODY) this.playerAnim = anim;
        else this.otherPlayersAnim.set(id, anim);
        keepBodySize(sprite, anim.artScale);
      },
    };
  }

  /** The game's one pointer (FS-KYPQ9 § Change: The pressed hand). */
  private pointerLook?: PointerLook;

  /**
   * The baked cursors (FS-KYPQ9 §H.2): the bone hand by default, pressed under a held left button,
   * the strike-mark over a rival. Each hotspot is its manifest anchor scaled with the image, so the
   * click point is unchanged; with no manifest or sheet the browser's `default`/`crosshair` applies.
   */
  private setupCustomCursor(): void {
    this.pointerLook = ensurePointerLook(this, this.art);
    this.pointerLook?.base("hand");
  }

  create(): void {
    // the world stands closer than the logical view, its HUD on a camera of its own at the logical
    // view; first, so whatever is laid out for the world camera sees its zoom (FS-ZAJMH § Change:
    // Closer world camera)
    zoomWorldView(this);
    // an arrival is dark before anything of the floor is made: the world's fade-in opens on the
    // dark, and the card comes with the first broadcast's floor (FS-PQ2TW R11, R13)
    if (this.arrival) this.arrivalCard.dark();
    // the UI scene comes up over this world, and sleeps when it stops; the player's actions reach
    // its interface sounds from here on (FS-TQZ5J R3, R9, R12)
    this.ui = reportWorld(this, "run", this.worldSide());
    // the cast bar stands on the feet the frame draws (FS-X2CMM R43)
    this.stopCastBar?.();
    this.stopCastBar = afterFrameSetUp(this.cameras.main, (scroll) => this.drawCastBar(scroll));
    // the reveal key's outlines, round what this frame draws (FS-0CQS4 R35, R36)
    this.stopReveal?.();
    this.stopReveal = afterFrameSetUp(this.cameras.main, () => this.drawReveal());
    // Connect via SocketManager
    this.connectToServer();
    this.mountGameplaySounds();
    // the chat window is the UI scene's, built as the run is reported; the run's end and an open chest
    // turn it away in the run's blockers (FS-WJGFJ §C; FS-TQZ5J § Change: Batch 6, R125, R126)
    // T and the party panel are the UI scene's (FS-TQZ5J § Change: Phase 2: the party, R36)
    // party invites are the UI scene's: hidden only once the run has ended, stacked clear of its chat
    // window (FS-NCC9J R24; FS-TQZ5J § Change: Phase 2: the party, R38; § Change: Batch 6, R132)

    this.cameras.main.setBackgroundColor(palette.mapEdge);

    // Baked art, or placeholders for whatever is missing (FS-2325V "Edge States").
    this.art = registerArt(this, this.artGroups);
    // the baked cursors, cropped from the atlas just registered
    this.setupCustomCursor();
    this.occluders = new Occluders();
    const onDemand = onDemandArt(this, this.art);
    this.onDemand = onDemand;
    this.monsters = new MonsterRoster(
      phaserMonsterStage(this),
      this.art,
      this.monsterTargeting,
      this.monsterEffects,
      // the encounters' group answers both its NPCs and its hostile humans, whichever asks first
      { fetch: (group, landed) => (group === ENCOUNTER_ART.group ? this.fetchEncounterArt() : onDemand.fetch(group, landed)) },
    );
    this.hounds = new HoundSet(phaserHoundStage(this, TRAIL_BED_DEPTH), this.art);
    this.poolArt = new FloorPoolArt(onDemand, (group) => this.monsters?.redress(group));
    this.looks = new SpecLooks(this.art, onDemand, this.lookBodies(), this.artGroups);

    // the floor is sized by its map (FS-KE075 §H.42): one held already sizes it here, as the
    // run always was; otherwise the map, when it comes
    const held = this.heldFloorMap();
    if (held) this.fitFloor(held);

    // buildings are now created from server wall data in updateWalls()

    // 寶箱由後端同步，不在這裡創建

    this.bindKeys();

    this.bindRunInput();

    // 顯示座標 UI
    this.createUI();

    // torch-lit barrow atmosphere — pure decoration, no game state
    this.createAtmosphere();

    // the HUD back to its anchors whenever the logical view changes (FS-ZAJMH R12, R13)
    relayoutOn(this, () => this.relayoutHud());

    this.enterMusic();
    this.openHeldMessages();
  }

  /**
   * The tower's music rises as the run is entered; resetRun tells it the run was left (FS-28DDG
   * § Change: The tower's music on every floor of a run, W4, W7).
   */
  private enterMusic(): void {
    this.music ??= new WorldMusic(sceneMusicStage(this, worldTrack("run")), browserMusicStore);
    this.music.enter();
  }

  /**
   * Which of the run's windows are open now, as its report to the UI bridge reads them (FS-TQZ5J R9;
   * FS-WDM0X S8): a run has no letter panel; Inventory and Character are the UI scene's (§ Change:
   * Phase 3, R55).
   */
  private windows(): WorldWindows {
    return { letter: false };
  }

  /**
   * The gameplay effects' player (FS-AND39 R13, R16): on the interface effects' stage and the same kept
   * level, for the world's own plays. The coffer opens and the gear moves are the UI scene's, which plays
   * them (FS-TQZ5J § Change: Merge with main, 2026-11-14).
   */
  private mountGameplaySounds(): void {
    this.gameplaySounds = new GameplaySounds(sceneUiSoundStage(this), browserSfxStore);
  }

  /**
   * What the run reports with its name (FS-TQZ5J R9, R11): its windows as they are when read, no
   * dialogue, and its answers to the UI scene's requests. The corner row's presses come as these
   * (R14; FS-3EBCA R6–R8): Menu the menu's path, Inventory and Character I's and C's but not while the
   * menu is open, Party T's under its own refusals. The overlay's panels stop above the row, so it
   * answers while they are open (FS-3EBCA R11).
   */
  private worldSide(): WorldSide {
    return {
      windows: () => this.windows(),
      // the run's part of who owns Enter and Esc: its end or an open chest (FS-WJGFJ R27; FS-TQZ5J
      // § Change: Batch 6, R126); the menu and the gear overlay are the UI scene's own
      blockers: () => ({
        dialogue: false,
        party: this.refusesParty(),
        popups: this.runEnded,
        chat: this.runEnded || this.containerView.isOpen,
        // a tutorial card waits for the floor's arrival card to leave (FS-PG5A4 R19)
        tutorial: this.arrivalCard.up,
        // the quest notices wait for it too (FS-VHYYH R57, owner 2026-12-11)
        arrival: this.arrivalCard.up,
      }),
      facts: () => this.facts(),
      // its invites stack above the UI scene's chat window (FS-NCC9J R24; FS-TQZ5J § Change: Batch 6, R132)
      invitesAboveChat: true,
      // the quest tracker stands under the column's last line (FS-VHYYH §G, owner 2026-12-11)
      topRightBottom: () => this.topRightBottom,
      // the menu opens over no window (FS-3EBCA R17), the gear overlay and the party panel the UI
      // scene's, shut as it opens; it, and a gear panel opening, end a hold, and closing it does not
      // resume one (FS-JTNPR req 15; FS-TQZ5J § Change: Phase 3, R53)
      heardUi: (ui, was) => {
        // the destroy confirm opening lets go of a hold as the menu's does, and closes nothing (FS-DQ0VV R19)
        if ((ui.menuOpen && !was.menuOpen) || gearOpened(ui, was) || confirmOpened(ui, was)) this.cancelAim();
        // an armed page lives while the book is open and nothing opens over it: the book closing (by
        // its ×, Esc, K, or stepping aside for another window) or the menu opening disarms (FS-X2CMM R41)
        if (!ui.book || (ui.menuOpen && !was.menuOpen) || gearOpened(ui, was)) this.combat.disarm();
        // the menu opens over no window: the wares panel and the pick shut, silently (FS-3EBCA R17)
        if (ui.menuOpen && !was.menuOpen) {
          this.closeWares();
          this.closePick();
        }
        // the reveal key lets go as the menu or the destroy confirm opens or chat takes the keyboard (FS-0CQS4
        // R37; FS-DQ0VV R19)
        if ((ui.menuOpen && !was.menuOpen) || (ui.typing && !was.typing) || confirmOpened(ui, was)) this.letGoReveal();
      },
      answer: answering({
        // the gear overlay's wear and take off, sent as the run has always sent them (§ Change: Phase 3, R54)
        equip: (item) => socketManager.sendMessage(ActionType.Equip, { item_entity_id: item }),
        unequip: (item) => socketManager.sendMessage(ActionType.Unequip, { item_entity_id: item }),
        // Burn tome?'s Burn: the one interact for the altar (FS-3103M R25)
        burn: (altar) => socketManager.sendMessage(ActionType.Interact, { entity_id: altar }),
        // the wares panel's Buy: one purchase at a time, Paying… until its reply (FS-9JV5K §F R23)
        buy: (ware) => this.buyWare(ware),
        // the pick's Send: one interact on its altar naming the find, and the pick down (FS-544VP §E R29)
        send: (item) => this.sendHome(item),
        // the gear overlay's Drink on a bagged antidote or Restoring Draught (FS-9JV5K §F R24; §Change D6)
        drink: (item) => this.drink(item),
        // the destroy confirm's Destroy on a bag item: one destroy_item, no gear sound; the gear holds it faint
        // until a state without it or the reply below (FS-DQ0VV R25, R31)
        destroy: (item) => socketManager.sendMessage(ActionType.DestroyItem, { item_entity_id: item }),
        // a dread lore line started on the UI scene: this camera trembles, as it did under the run's own
        // lines (FS-XWHZP R10; FS-TQZ5J § Change: Merge with main, 2026-11-14)
        tremor: (durationMs, intensity) => tremble(this.cameras.main, durationMs, intensity),
        // a take from the open satchel: the view has hidden it and marked its loot pending; tell the
        // server, and hold it in the bag optimistically; it sounds as it is sent (FS-AND39 R7); a full
        // bag's take never reaches here
        take: (item) => {
          const { action, payload } = lootMessage(item);
          socketManager.sendMessage(action, payload);
          this.gameplaySounds?.play("item_pickup");
          this.ui.gear({ kind: "taken", item });
        },
        // a take of a container's held gold or gem: the view has hidden its slot and marked it pending;
        // the pouch, the notice and a gem's sound follow on the currency_plunder it sends back (FS-T60CR
        // §F R27–R29a)
        takeCurrency: (entityId, part) => {
          const { action, payload } = takeCurrencyMessage(entityId, part);
          socketManager.sendMessage(action, payload);
        },
        // Leave the barrow is the card's own path (FS-QPDKN req 13): one send, one pending flag
        // the record's Close: its one sound played here, then the close (FS-QPDKN § Change: The party
        // death flow and the spectate switcher, R153)
        close: { record: () => this.recordClosePressed(), wares: () => this.closeWares(), pick: () => this.closePick() },
        leaveRun: () => this.leaveTheBarrow(),
        fall: () => this.fallWhereYouStand(),
        // the OPTIONS Music row, applied to the tower's music at once (§ Change: The tower's music, W6)
        musicLevel: (level) => this.music?.setLevel(level),
        // the class book asks, the run casts (FS-X2CMM R40, R44a; ADR-0085 Decision 1): a ready page arms
        // or casts at once; Esc's first step while one is armed disarms it, nothing else
        page: (page) => this.pressPage(page),
        disarm: () => void this.combat.disarm(),
      }),
    };
  }

  /**
   * What the run's ESC menu reads (FS-TQZ5J R9, R16; FS-9K8EZ req 2–6): the player's state, the
   * run's end, and a Leave or a Fall unanswered.
   */
  private facts(): WorldFacts {
    return {
      ...NO_FACTS,
      resolved: this.menuState().resolved,
      ended: this.runEnded,
      leavePending: this.leavePending,
      fallPending: this.fallPending,
      armed: this.combat.armed,
    };
  }

  /**
   * Whether the UI scene owns the screen: its menu slot filled (FS-TQZ5J R10), the menu, OPTIONS or the
   * Fall confirm, or the destroy confirm open (FS-DQ0VV R18), which own the keys and the pointer.
   */
  private get uiOwnsScreen(): boolean {
    return screenOwned(this.ui.ui);
  }

  /**
   * The run's part of T's and the Party icon's refusal (FS-R82NV R28; FS-3EBCA R8), as its report's
   * blocker: the run's end or an open container owns the screen. The menu is the UI scene's own; the
   * inventory and the character panel do not refuse it, the party panel opening over them (FS-R82NV
   * § Change C8; FS-TQZ5J § Change: Phase 2: the party, R38).
   */
  private refusesParty(): boolean {
    return this.runEnded || !!this.containerView?.isOpen;
  }

  /** What the server sent while the run loaded, to the listeners create has made, in order. */
  private openHeldMessages(): void {
    this.held?.replay(this.oneShots ?? {});
  }

  /**
   * The logical view changed (FS-ZAJMH R13): every widget that keeps to the right or the centre
   * goes back to its anchor, the open ones included, their state untouched. The bars, the chat
   * window and the party frames keep to the left and the bottom, which a width change does not move,
   * and the level bar is the UI scene's (FS-77DVN §A.4); the gear overlay follows Phaser's resize itself; a passing notice
   * is gone in moments and stays where it was said.
   */
  /**
   * The world speaking inside the Spire (FS-XWHZP): every Spire world message is a lore line, written by
   * `loreCopy.ts`; interface messages stay HUD notices (R20). Said through the UI bridge as plain data and
   * drawn by the UI scene over its panels (FS-TQZ5J § Change: Merge with main, the owner's 2026-11-14
   * call); they go as this world leaves, and a floor change takes them down (R15).
   */
  private sayLore(line: LoreLine): void {
    this.ui.lore({ world: "run", kind: "say", line });
  }

  private relayoutHud(): void {
    this.placeTopRightColumn();
    this.arrivalCard.relayout();
    this.targetFrame?.relayout();
    // the text moved above, rasterised at the render scale of now (FS-ZAJMH R5)
    crispen([
      ...(this.targetFrame?.texts() ?? []),
      this.escapedCountText,
      this.floorText,
      this.positionReadout,
    ]);
    // the bottom-centre row, built again about the new centre
    this.row.names = "";
    this.syncRow();
    if (this.resolvedCard && this.resolvedCardView) {
      const view = this.resolvedCardView;
      this.resolvedCard.destroy();
      this.resolvedCard = undefined;
      this.leaveButton = undefined;
      this.showResolvedCard(view);
    }
    // the switcher over the row's new place (FS-QPDKN § Change: The party death flow and the spectate
    // switcher, R166)
    if (this.watchedPlayerId !== undefined && this.lastGameState) this.followWatched(this.lastGameState);
  }

  /**
   * The run's keys and pointer, bound once per create. Every binding checks the menu first: while
   * it is open the keyboard and the pointer are its (FS-9K8EZ req 5), and closing it resumes them.
   */
  private bindRunInput(): void {
    // E 鍵互動（門、寶箱、開關、逃脫門）
    this.input.keyboard?.on("keydown-E", () => {
      // When the UI scene's inventory is open, E is its: it equips or unequips the hovered item
      // (FS-TQZ5J § Change: Phase 3, R56)
      if (this.uiOwnsScreen || this.ui.ui.inventory) return;

      // 檢查後端門
      const nearbyDoor = this.getNearbyDoor();
      if (nearbyDoor) {
        socketManager.sendMessage(ActionType.Interact, {
          entity_id: nearbyDoor.entityId,
        });
        return;
      }
      // 檢查開關
      const nearbySwitch = this.getNearbySwitch();
      if (nearbySwitch) {
        this.interactWithSwitch(nearbySwitch.entityId);
        return;
      }
      // 檢查逃脫門
      const nearbyEscapeDoor = this.getNearbyEscapeDoor();
      if (nearbyEscapeDoor) {
        this.interactWithEscapeDoor(nearbyEscapeDoor.entityId);
        return;
      }
      // Stairs up or down: the server decides whether the party has gathered (FS-F6F88 req 17–18,
      // FS-2A6D8 §G R37)
      const me = this.player ? this.playerPos : undefined;
      const nearbyStairs = me ? (this.stairs.nearby(me) ?? this.stairsDown.nearby(me)) : null;
      if (nearbyStairs) {
        socketManager.sendMessage(ActionType.Interact, { entity_id: nearbyStairs });
        return;
      }
      // the tome to take, or the altar to burn it at (FS-3103M §I R25, R27)
      const summoned = this.player && this.playerPos ? this.summoning.nearby(this.playerPos) : null;
      if (summoned) {
        this.reachSummoning(summoned);
        return;
      }
      // a draught on the floor, drunk by interacting with it (FS-X2CMM R27, R47)
      const draught = this.playerPos ? this.bookEffects.nearbyDraught(this.playerPos) : null;
      if (draught) {
        socketManager.sendMessage(ActionType.Interact, { entity_id: draught });
        return;
      }
      // the nearest in reach of a seal piece to work or the shut gate (refused or opened with the
      // key), the hallowed altar to Pray at (never the fountain), and a chest (FS-5FZ4J §J R52)
      const reach = this.nearestReach();
      if (reach) {
        reach();
        return;
      }
      // the way out, last: the one irreversible E in a run never takes one meant for loot (FS-R82P4 §E R19)
      const wayOut = this.player && this.playerPos ? this.wayOut.nearby(this.playerPos) : null;
      if (wayOut) socketManager.sendMessage(ActionType.Interact, { entity_id: wayOut });
    });

    // I, B, C, F and Q are the UI scene's, with the gear overlay and the satchel they open, take from
    // and close; H too, with the controls panel (FS-TQZ5J § Change: Phase 3, R56)

    // M steps the minimap through its modes (FS-1SEF0 §A.2; FS-SRA9J §E.19's key). An event, never
    // an added key: nothing is captured, so the letter types in any field and a stop has nothing
    // of it to hand back (`handBackKeyboard`). While chat has focus the field stops every key
    // before Phaser's window listener and the keyboard is off; the check stands in case either moves.
    this.input.keyboard?.on("keydown-M", (event?: KeyboardEvent) => {
      if (this.uiOwnsScreen || event?.repeat || this.ui.ui.typing) return;
      this.cycleMinimap();
    });

    // 1 drinks a health potion (FS-P9G8R R27, R28). An event, never a JustDown poll: the menu polls
    // the same key each frame for its rows, and a second poll would steal its press.
    this.input.keyboard?.on(`keydown-${RUN_ACTIONS.drinkPotion.key}`, (event?: KeyboardEvent) => {
      if (this.uiOwnsScreen || event?.repeat) return;
      this.drinkPotion();
    });

    // Space rolls (FS-7P736 R13): an event, never an added key, so nothing captures Space and chat types it
    bindRollKey(this.input.keyboard, () => this.roll());

    // 3 casts the tree ability (FS-04EEA R35, R36), an event as 1 is; held back while the UI scene's menu
    // reads it as its third row, chat types or a gear panel is open. Letting go casts an archer's Arrow Rain
    // aim, or only cancels it while the key is held back (R38)
    bindTreeAbilityKey(this.input.keyboard, () => this.ui.ui, (repeat) => this.castTreeAbility(repeat), {
      release: () => this.releaseTreeAbility(),
      cancel: () => this.cancelAim(),
    });

    // Left Alt held outlines what can be used (FS-0CQS4 §F R31): events, never an added key; a press while
    // the menu holds the keys or chat types shows nothing. It changes nothing else about input (R36)
    this.revealKey.bind(this.input.keyboard, () => !this.uiOwnsScreen && !this.ui.ui.typing);
    this.game?.events.on(Phaser.Core.Events.BLUR, this.letGoReveal, this);
    this.game?.events.on(Phaser.Core.Events.HIDDEN, this.letGoReveal, this);

    this.input.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      const at = viewport.toLogical(pointer);
      // the map mode icon lit under the pointer, unless a panel or a UI piece lies over it (FS-56CKV
      // §Change: Map mode icon, D7; FS-TQZ5J § Change: Phase 2: the party, R41)
      if (this.ui.overUi) this.dungeon?.modeIcon?.pointerOut();
      else this.dungeon?.modeIcon?.pointerMove(at.x, at.y);
      // the name of the map mark under it (FS-310T5 §D R24)
      this.hudPointer = at;
      this.hoverMapMark();
    });
    this.input.on("gameout", () => {
      this.dungeon?.modeIcon?.pointerOut();
      this.hudPointer = undefined;
      this.hoverMapMark();
    });

    // Disable browser right-click menu for equipment panel context menus

    // 技能攻擊控制 (Left-Click Primary Attack // Right-Click Class Ability, priced by the server)
    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      // the menu's hit areas take their own clicks; nothing else answers one (FS-9K8EZ req 5)
      if (this.uiOwnsScreen) return;
      // an archer drawing a Shadow Shot answers no other click (FS-JTNPR req 16)
      if (this.combat.aiming) return;
      // a press on the chat window, the corner row or a window is the UI scene's and never reaches the run
      // (FS-TQZ5J R7, R15; § Change: Phase 3, R59; § Change: Batch 6, R129); one on the chat window during
      // a held world press, which Phaser hands on to the run, the UI scene claims (R129)
      if (this.ui.pressClaimed(pointer)) return;
      // the HUD is laid out in logical units; Phaser's pointer.x/y are backing px (FS-ZAJMH R15)
      const at = viewport.toLogical(pointer);
      // a press on the map mode icon is M's, never an attack or a cast (FS-56CKV §Change: Map mode icon, D6);
      // one on the open satchel is the UI scene's, a loot, and never reaches the run (FS-2325V §D.2;
      // FS-TQZ5J § Change: Phase 3, R59)
      if (this.dungeon?.modeIcon?.pointerDown(at.x, at.y, pointer.button === 0)) return;
      if (!this.player || !this.playerPos) return;
      // out of the delve: the server refuses it anyway (FS-77AB6 req 17)
      if (resolved(this.lastGameState?.current_player)) return;
      // an armed page (FS-X2CMM R41): the left-click is its cast on a valid target, or nothing; the right
      // disarms; neither attacks nor casts the class ability
      const leftButton = pointer.leftButtonDown() || pointer.button === 0;
      const rightButton = pointer.rightButtonDown() || pointer.button === 2;
      if (this.combat.armed) {
        if (leftButton) this.combat.castArmed(this.aimScene(screenToWorld(pointer.worldX, pointer.worldY)));
        else if (rightButton) this.combat.disarm();
        return;
      }

      const currentClass = this.ownClass();

      // The pointer is over the projection; the server wants the world point under
      // it. `target` and `me` are world positions (FS-2325V §0.2, §A.5).
      const target = screenToWorld(pointer.worldX, pointer.worldY);

      // 左鍵發射一般攻擊 // 右鍵觸發職業專屬技能: the archer's right-press starts the Shadow Shot
      // hold and the merc's sends parry, inside PlayerCombat (FS-JTNPR req 8, FS-MAMHR §G.35)
      if (leftButton) {
        this.combat.cast("primary", currentClass, this.playerPos, target);
      } else if (rightButton) {
        this.combat.cast("special", currentClass, this.playerPos, target);
      }
    });

    // Shadow Shot (FS-JTNPR req 14, 15): letting go of the right button fires or cancels the hold;
    // a release off the canvas, or the window losing focus, never fires
    this.input.on("pointerup", (pointer: Phaser.Input.Pointer) => {
      if (pointer.button === 2) this.releaseAim(pointer);
    });
    this.input.on("pointerupoutside", (pointer: Phaser.Input.Pointer) => {
      if (pointer.button === 2) this.cancelAim();
    });
    this.game?.events.on(Phaser.Core.Events.BLUR, this.cancelAim, this);
    this.game?.events.on(Phaser.Core.Events.HIDDEN, this.cancelAim, this);

    // 放開移動鍵時停止
    this.input.keyboard?.on("keyup", (event: KeyboardEvent) => {
      // the stride was stopped as the menu opened, or a hold began; the keys are theirs until they end
      if (this.uiOwnsScreen || this.combat.aiming) return;
      const movementKeys = [
        "KeyW",
        "KeyA",
        "KeyS",
        "KeyD",
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
      ];

      if (movementKeys.includes(event.code)) {
        const anyMovementKeyDown =
          this.wasd.up.isDown ||
          this.wasd.down.isDown ||
          this.wasd.left.isDown ||
          this.wasd.right.isDown;

        if (!anyMovementKeyDown) {
          socketManager.sendMessage("move", { vx: 0, vy: 0 });
        }
      }
    });
  }

  /** The class this player's clicks answer for, lower-cased; a warrior when none is chosen. */
  private ownClass(): string {
    const activeChar = useGameStore.getState().getActiveCharacter();
    return (activeChar?.className || "warrior").toLowerCase();
  }

  /**
   * The Shadow Shot hold, drawn once a frame from where the archer is drawn (FS-JTNPR req 10, 11), and an
   * Arrow Rain aim's circle at the cursor now (FS-04EEA R38).
   */
  private aimFrame(): void {
    if (!this.playerPos) return;
    if (this.combat.rainAiming) this.combat.aimFrame(this.playerPos, this.cursorWorld());
    else if (this.combat.aiming) this.combat.aimFrame(this.playerPos);
  }

  /**
   * The hold as drawn: the archer's idle clip turned to the cursor, and the line from the bow
   * toward it, faint until a release would fire; umbra for a Shadow Ranger, vellum otherwise
   * (FS-1J1CB §F R42). Local only (ADR-0030).
   */
  private drawAim(from: Point, ready: boolean, shadow: boolean): void {
    const toward = this.cursorWorld();
    this.playerAnim?.holdAim({ x: toward.x - from.x, y: toward.y - from.y });
    this.kit.aim(from, toward, ready, shadow);
  }

  /** The world point under the cursor now, wherever the camera has moved since it last moved. */
  private cursorWorld(): { x: number; y: number } {
    // Phaser types the result as `Vector2 | object`; with no output given it is a Vector2
    const screen = this.input.activePointer.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
    return screenToWorld(screen.x, screen.y);
  }

  /**
   * The right button let go (FS-JTNPR req 13, 14, 18): a ready, affordable hold fires one
   * `shadow_shot` at the world point under the pointer; any other release ends it with nothing.
   */
  private releaseAim(pointer: Phaser.Input.Pointer): void {
    // a hold never outlives the run: once the run has ended, letting go only cancels
    if (this.runEnded) {
      this.cancelAim();
      return;
    }
    this.combat.releaseAim(this.playerPos, screenToWorld(pointer.worldX, pointer.worldY));
  }

  /**
   * Key 3 let go (FS-04EEA R38): an archer's Arrow Rain aim casts at the circle under the cursor while this
   * player is still in play and the run not over; otherwise it only ends, with nothing sent.
   */
  private releaseTreeAbility(): void {
    if (!this.player || !this.playerPos || this.runEnded || resolved(this.lastGameState?.current_player)) {
      this.cancelAim();
      return;
    }
    this.combat.releaseTreeAbility(this.ownClass(), this.playerPos, this.cursorWorld());
  }

  /**
   * Ends a hold, or an Arrow Rain aim, with nothing sent and no cooldown started (FS-JTNPR req 15, FS-04EEA
   * R38): death, a floor change, the menu or equipment panel, a release off the canvas, the window losing focus.
   */
  private cancelAim(): void {
    this.combat.cancelAim();
  }

  /**
   * A ready page pressed in the class book (FS-X2CMM R40, R44a): armed, or cast at once, while this player is
   * in play, the run not over and the menu shut; otherwise nothing.
   */
  private pressPage(page: PageId): void {
    if (this.uiOwnsScreen || this.runEnded || !this.player || !this.playerPos) return;
    if (resolved(this.lastGameState?.current_player)) return;
    this.combat.pressPage(page, this.playerPos);
  }

  /**
   * The bodies an armed page may snap to, from this state (FS-X2CMM R41, §C R15): the player and every living,
   * un-escaped teammate, by the id the server knows them by. Built once a state, not once a frame: each `at` is
   * the drawn position the frames move in place, so the reticle follows the bodies between states.
   */
  private seeAimAllies(state: ClientGameState): void {
    const me = state.current_player;
    const allies: AimBody[] = me ? [{ id: me.id, at: this.playerPos ?? me.position, self: true }] : [];
    for (const other of state.other_players ?? []) {
      if (!resolved(other)) allies.push({ id: other.id, at: this.otherPlayersPos.get(other.id) ?? other.position });
    }
    this.aimAllies = allies;
  }

  /**
   * The run as an armed page reads it (FS-X2CMM R41): the player's drawn feet, the world point `cursor`, the
   * floor's cell, the living, un-escaped delvers where they are drawn (the player among them, by the id the
   * server knows them by, §C R15), the last state's interactables, each named by what it is (the armed page
   * picks the kinds it targets, §J R50, R52), and the walkable floor. The interactables are named only when
   * an armed interactable page reads them, and once per state (`AimCandidates`).
   */
  private aimScene(cursor: Point): AimScene {
    const from = this.playerPos ?? this.lastGameState?.current_player?.position ?? cursor;
    const grid = this.dungeon?.grid;
    const cell = grid?.cell ?? DUNGEON_CELL;
    const candidates = this.aimCandidates;
    const state = this.lastGameState;
    return {
      from,
      cursor,
      cell,
      allies: this.aimAllies,
      get interactables() {
        return candidates.of(state, cell);
      },
      walkable: grid
        ? (p) => {
            const { cx, cy } = grid.cellOf(p);
            return grid.walkable(cx, cy);
          }
        : undefined,
    };
  }

  /** Lets go of the reveal key (FS-0CQS4 R37): its outlines go now, and come back only on a fresh press. */
  private letGoReveal(): void {
    this.revealKey.clear();
    this.reveal.hide();
  }

  /**
   * The reveal key's outlines this frame (FS-0CQS4 §F R33–R36): while Left Alt is held, round what the
   * scene draws for every interactable of the latest state in view, else none. Presentation only: it
   * sends nothing, and works on what the scene draws whether the player is in play, dead or watching.
   */
  private drawReveal(): void {
    const state = this.lastGameState;
    if (!this.revealKey.held || !state) {
      this.reveal.hide();
      return;
    }
    const cell = this.dungeon?.grid.cell ?? DUNGEON_CELL;
    const shown = inView(revealTargets(state, cell), this.revealView(), cell);
    this.reveal.show(shown.map((t) => this.revealShape(t, cell)));
  }

  /**
   * In view (FS-0CQS4 R34): on the camera and, on a floor whose map carries regions, in a region the
   * exploration holds visible (`inView` reads a barrier's off the cells round it); on a floor of
   * buildings, on the camera.
   */
  private revealView(): RevealView {
    const dungeon = this.dungeon;
    const fog = !!dungeon?.fog;
    // built once a floor and its fog, and read live: the Left Alt card asks every frame (FS-PG5A4 R31)
    if (this.inViewOf && this.inViewOf.dungeon === dungeon && this.inViewOf.fog === fog) return this.inViewOf.view;
    const projected = { x: 0, y: 0 };
    const onCamera = (at: Point) => {
      const { scrollX, scrollY, displayWidth, displayHeight } = this.cameras.main;
      const p = worldToScreenInto(at.x, at.y, projected);
      return p.x >= scrollX && p.x <= scrollX + displayWidth && p.y >= scrollY && p.y <= scrollY + displayHeight;
    };
    // a floor's map re-sent swaps its grid and carries its exploration over: both read as they are now
    const view: RevealView = !dungeon || !fog
      ? { onCamera }
      : {
          onCamera,
          regions: {
            get grid() {
              return dungeon.grid;
            },
            visible: (region) => dungeon.seen.state(region) === "visible",
          },
        };
    this.inViewOf = { dungeon, fog, view };
    return view;
  }

  /**
   * Asks for the Left Alt card (FS-PG5A4 §E R31) on every frame a chest or a detected trap is in view by the
   * reveal key's own rule: the UI scene's gate refuses every card until the account's seen cards are read
   * and keeps none it refused (R17), then admits it once per account (R16). Judged once the floor's
   * arrival card has played, while the player is in play: never dead, spectating or escaped, nor once the
   * run has ended.
   */
  private askRevealCard(): void {
    const state = this.lastGameState;
    if (!state || this.runEnded || this.arrivalCard.up || !this.present()) return;
    const cell = this.dungeon?.grid.cell ?? DUNGEON_CELL;
    if (this.revealCard.due(state, this.revealView(), cell)) this.ui.tutorialDue("reveal_key");
  }

  /** What one revealed target is outlined round (R35): the sprites drawn for it, a barrier's cells, else a ring. */
  private revealShape(target: RevealTarget, cell: number): RevealShape {
    if (target.cells) return { cells: target.cells, cell };
    const sprites = this.revealSprites(target);
    return sprites.length > 0 ? { sprites: sprites as unknown as RevealSprite[] } : { ring: target.at };
  }

  /** The sprites this scene drew for `target`, by its kind and id; none for one drawn without a sprite (a draught). */
  private revealSprites(target: RevealTarget): Phaser.GameObjects.Sprite[] {
    const one = (sprite: Phaser.GameObjects.Sprite | undefined) => (sprite ? [sprite] : []);
    const { id } = target;
    switch (target.kind) {
      case "container":
        return one(this.chests.get(id)?.sprite);
      case "door":
        return one(this.serverDoors.get(id)?.sprite);
      case "switch":
        return one(this.switches.get(id)?.sprite);
      case "escape_door":
        return one(this.escapeDoors.get(id)?.sprite);
      case "stairs":
        return [...this.stairs.drawnFor(id), ...this.stairsDown.drawnFor(id)];
      case "seal_piece":
        return this.seal.drawnFor(id);
      case "tome":
      case "altar":
        return this.summoning.drawnFor(id);
      case "hallowed_altar":
      case "transfer_altar":
        return this.respites.drawnFor(id);
      case "merchant":
        return this.merchant.current()?.entity_id === id ? this.merchant.placed().map((p) => p.sprite) : [];
      case "encounter_npc":
        return one(this.encounters.drawn(id)?.body);
      case "cage":
      case "cage_key":
        return this.cages.drawnFor(id);
      case "way_out":
        return this.lastGameState?.way_out?.entity_id === id ? this.wayOut.placed().map((p) => p.sprite) : [];
      // a barrier is outlined round its cells; a draught's flask is drawn, not a sprite
      case "barrier":
      case "draught":
        return [];
    }
  }

  /**
   * The cast bar this frame (FS-X2CMM R43), once the main camera is set up for it: under the player's drawn
   * feet, in logical px (the camera is zoomed by the render scale from origin 0, so a world point stands at
   * its projection less the scroll).
   */
  private drawCastBar(scroll: Point): void {
    if (!this.playerPos) return;
    const feet = worldToScreen(this.playerPos.x, this.playerPos.y);
    this.castBar.frame({ x: feet.x - scroll.x, y: feet.y - scroll.y }, this.time.now);
  }

  /** No line left behind, and the archer's facing let go to its idle (FS-JTNPR req 15). */
  private endAimDrawing(): void {
    this.kit.endAim();
    this.playerAnim?.holdAim(undefined);
  }

  private connectToServer(): void {
    // Connect if not already connected
    if (!socketManager.isConnected()) {
      // back to whichever server this player is on: after a handoff that is the
      // run's host, not the one they started on (FS-K2HKP §Requirements 29)
      socketManager.reconnect();
      GameStateLogger.logConnectionStatus(
        "Connecting to game server...",
        toCss(palette.torchCore),
      );
    } else {
      GameStateLogger.logConnectionStatus(
        "Already connected to server",
        toCss(palette.safe),
      );
    }

    // Subscribe to connection status changes
    this.connectionStatusUnsubscribe = socketManager.onConnectionStatusChange((status) => {
      switch (status) {
        case "connected":
          GameStateLogger.logConnectionStatus(
            "Connected successfully!",
            toCss(palette.safe),
          );
          break;
        case "connecting":
          break;
        case "disconnected":
          GameStateLogger.logConnectionStatus(
            "Disconnected from server",
            toCss(palette.damageBright),
          );
          break;
        case "error":
          GameStateLogger.logError("WebSocket connection error");
          break;
      }
    });

    // Subscribe to game state updates
    this.gameStateUnsubscribe = socketManager.onGameStateUpdate(
      (state: ClientGameState) => {
        this.handleGameStateUpdate(state);
      },
    );
    this.subscribeFloorMap();

    // The exit door unlocked: the switch's own line, in the client's words (FS-XWHZP R16, R19);
    // the switch's broadcast flip says the same, and the lines show it once (R14)
    const doorUnlocked = () => this.sayLore(loreForEvent({ kind: "exit_door_unlocked" }));
    socketManager.on("exit_door_unlocked", doorUnlocked);

    // Listen for interact responses (success/error messages)
    // A floor change that goes through sends no reply: the next broadcast says so (FS-F6F88 req 28, FS-2A6D8 §G R38)
    socketManager.on("interact", (payload: InteractReply) => {
      console.log("Interact response:", payload);
      // a refused reach opens no coffer (FS-KE075 §J R60); the empty frame after a reply refuses nothing
      if (!payload.success && (payload.reason || payload.message)) this.chestRefused();
      // the world's reply as one lore line, in the client's words where it has a reason (FS-XWHZP R16-R18), the
      // seal's and the cage's included, named by the last state's seal; never a HUD notice (FS-310T5 §A R1-R3)
      const line = loreForReply(payload, { seal: this.lastGameState?.seal, sealReplies: this.sealReplies });
      if (line) this.sayLore(line);
    });

    // A page refused by the world it works on (Pick the Lock's open cage, Strike a Deal's group that will
    // not follow, is sworn to another or finds too many following, Take a Contract's: FS-X2CMM §J R55-R57,
    // the reasons in `ENCOUNTER_REPLY_REASONS`) is answered on the cast's
    // reply with its reason, in the client's words (FS-4EC7Z §F R27); a page the book itself refuses is
    // answered with nothing (FS-X2CMM §A R4)
    socketManager.on("cast_skill", (reply: InteractReply) => {
      const notice = encounterReplyNotice(reply);
      if (notice) this.showNotification(notice.text, NOTICE_BACKING[notice.tone]);
    });

    // A refused equip (FS-BDA7X req 32, 45): the server's words, as a refusal. The next state puts
    // the item back where the server holds it.
    socketManager.on("equip", (reply: EquipReply) => {
      const refusal = equipRefusal(reply);
      if (refusal) this.showNotification(refusal, NOTICE_BACKING.refused);
    });

    // a purchase answered (FS-9JV5K §F R23) and an antidote or draught drunk or refused (R24, D6)
    socketManager.on("buy", (reply: BuyReply) => this.waresAnswered(reply));
    socketManager.on("use_item", (reply: UseItemReply) => this.itemUsed(reply));
    // a destroy answered (FS-DQ0VV R31): to the gear, for the item the reply names, which draws a refused
    // item as before, with no notice; a reply naming no item answers none (amended 2026-12-02, review S1)
    socketManager.on(ActionType.DestroyItem, (reply: DestroyItemReply | undefined) => {
      const item = reply?.item_entity_id;
      if (item) this.ui.gear({ kind: "destroyAnswered", item, success: reply.success === true });
    });

    // a currency take, one to each sharer on the floor (FS-T60CR §F R27, R28): its notice in the
    // client's words, a gem's with its icon's glint and its own find; gold plays nothing new, and a
    // share of no gold and no gem says nothing
    socketManager.on("currency_plunder", (take: CurrencyPlunder) => {
      const notice = currencyLine(take);
      if (!notice) return;
      this.showNotification(notice.text, NOTICE_BACKING.done, notice.gem);
      if (notice.gem) this.gameplaySounds?.play(GEM_FIND[notice.gem].effect);
    });

    // end_game: the run is over. No card (FS-GV8WN R24); interaction locks
    const endGame = () => this.endRun();
    socketManager.on("end_game", endGame);

    // settlement: this player settled (FS-GV8WN R19, R20); the record shows it
    const settlement = (payload: SettlementPayload) => this.showSettlement(payload);
    socketManager.on("settlement", settlement);
    // the server's one-shots, held while the run loaded (FS-C4JWH Edge States)
    this.oneShots = { exit_door_unlocked: doorUnlocked, end_game: endGame, settlement };

    // A refused leave_run (FS-QPDKN req 14, edge state "Leaving"): the button can be pressed
    // again. The server's refusals come in two shapes; both land here.
    socketManager.onError("leave_run", () => this.leaveRefused());
    // A refused forfeit_run (FS-9K8EZ req 4): Fall can be pressed again, and the server's words pass by.
    socketManager.onError("forfeit_run", (info) => this.fallRefused(info));
    socketManager.on("leave_run", (reply: { success?: boolean }) => {
      if (reply?.success === false) this.leaveRefused();
    });

    // Reset the logger for new session
    GameStateLogger.reset();
  }

  /** Whether a broadcast is this run's to draw: started without a session, everything is. */
  private acceptsFrame(state: Pick<ClientGameState, "session_id">): boolean {
    return this.sessionID === undefined || state.session_id === this.sessionID;
  }

  /**
   * The player is out of the barrow: their sprite, legs and name go, once, with the escape
   * played where they stood when `withEscape` (a body that was seen in play).
   */
  private hideOwnBody(withEscape: boolean): void {
    if (!this.player || !this.playerPos || !this.player.visible) return;
    if (withEscape && this.fx) playEscape(this.fx, "self", { x: this.playerPos.x, y: this.playerPos.y });
    this.player.setVisible(false);
    this.playerLegs?.setVisible(false);
    this.playerNameText?.setVisible(false);
    this.playerTitle?.setVisible(false);
  }

  private handleGameStateUpdate(state: ClientGameState): void {
    if (!this.acceptsFrame(state)) return;
    const held = this.heldFloorMap(state.session_id);
    // a late frame, from before the floor change the held map or the last frame came with, whatever its
    // floor (FS-KE075 §H.41, FS-2A6D8 §G R38)
    if (lateFrame(held, state) || lateFrame(this.lastStamp, state)) return;
    this.lastGameState = state;
    // a drunk antidote or draught gone from the bag: the drink is answered (FS-9JV5K §F R24, D6)
    this.drinking.see(state.current_player?.inventory ?? []);

    // The party changed floor, up or down (FS-F6F88 req 28, 32; FS-2A6D8 §G R38): the old floor goes
    // before this broadcast builds the new one, so nothing waits on the transition, which only plays
    // over the result.
    const changed = floorChanged(this.lastStamp, state);
    // an arrival's first floor, at the first broadcast that names one (FS-PQ2TW R2, R13)
    const arrived = this.arrival && this.lastStamp === undefined && state.floor !== undefined;
    if (state.floor !== undefined) this.lastStamp = { floor: state.floor, floor_change: state.floor_change };
    if (changed) this.leaveFloor();
    // the floor's variant art: its pool's fetched, the last floor's evicted once its monsters are gone
    this.seePoolArt(state);
    // the floor's band, seed and colour, from its first broadcast: a reconnect builds it directly
    if (!this.floorLook) this.resolveFloorLook(state.floor);
    // the floor is built from its map alone; without one its entities apply and it waits, asking
    // after a second (FS-KE075 §H.41, §H.43)
    const floorMap = held && sameFloorChange(held, state) ? held : undefined;
    if (this.mapWait.due(state.floor, !!floorMap, this.time.now)) socketManager.sendMessage("request_floor_map", {});

    // Update current player position from server
    if (state.current_player) {
      const pos = state.current_player.position;

      // 第一次收到位置，建立玩家
      const firstSeen = !this.player;
      if (firstSeen) {
        this.createPlayer(
          pos.x,
          pos.y,
          state.current_player.class,
          state.current_player.username,
          state.current_player.specialization,
          state.current_player,
        );
      }
      // its spec look: fetched if the read did not carry it, and worn once in (FS-1J1CB R19, R22)
      this.looks?.see(OWN_BODY, state.current_player);
      this.auras?.see(OWN_BODY, state.current_player);
      // the title under the own name, from this state (FS-E1ZDG §K.41)
      this.playerTitle?.show(state.current_player);
      // escaped, and still sent their own state until the run ends (FS-QPDKN req 24): the body
      // stays hidden; the escape plays only for a body seen in play, not on a reconnect's rebuild
      if (state.current_player.escape === true) this.hideOwnBody(!firstSeen);

      // 設定目標位置，在 update() 中平滑移動; a jump, a Blink, is placed there at once (FS-04EEA R41), and the
      // Blink just sent lands there (R44)
      if (this.playerPos && placeOnJump(this.playerPos, this.targetPosition, pos)) this.kit.landed(pos, this.time.now);
      this.targetPosition = { x: pos.x, y: pos.y };
      // the server's answer to a predicted roll, and whether its own roll still runs (FS-7P736 R14)
      this.rolled.hear(state.current_player);

      this.showProgress(state.current_player);

      // 同步玩家背包與裝備, and the overlay's stats panel, from this state (FS-HRH2J R24, R30): the UI
      // scene's (FS-TQZ5J § Change: Phase 3, R52); the party's carried keys with them, a key cell each
      // in every member's bag (FS-310T5 §B R9, R15)
      const { inventory, equipment } = state.current_player;
      this.ui.gear({
        kind: "seen",
        carried: { inventory, equipment, keys: carriedKeys(state) },
        character: state.current_player,
      });

      // 本身受傷變紅閃爍提示
      const health = healthIn(state.current_player);
      if (health) {
        // part of the way toward oxblood and back (FS-KYPQ9 §G.1), and the wound's thud (FS-AND39 R3)
        if (this.ownHealth && health.current < this.ownHealth.current) {
          if (this.player) this.hits?.play(this.player);
          this.gameplaySounds?.play("hit_player");
        }
        // a hit closes the container view, and only that: judged before this state's containers
        // are read, so a view this state opens for a reach stays (FS-1D6BX R19, R24, E4)
        if (costHealth(this.ownHealth, health) && this.containerView?.isOpen) this.containerView.close();
        this.ownHealth = health;
      }
      // a move closes it too, whatever moved the body: the state's position, never the drawn one,
      // judged before this state's containers are read like the hit (FS-1D6BX R26, R28, M1, M3)
      if (this.containerView?.isOpen && this.viewBaseline.observe(pos)) this.containerView.close();
    } else {
      // current_player is null — player has escaped
      this.hideOwnBody(true);
    }

    // a potion drunk: fewer worn and more health in this one state (FS-KZC92 R34)
    if (this.drinks.see(state.current_player)) this.shimmers?.playGranted(HEAL_LOOK, this.playerAnim?.crown);

    // the merc's own stance, parries and armed riposte: never a teammate's (FS-MAMHR §G.34–§G.38)
    this.kit.sync(state.current_player, this.time.now);

    // Update other players on screen
    this.updateOtherPlayers(state.other_players || [], state.world_type);

    // Monsters and corpses: the broadcast is the whole truth (FS-77AB6 req 32, 36), plated or not
    // as the floor's marker mode says (FS-48CTQ §A.1); a drop in the last-hit monster's health may
    // be the player's own hit (§C.6)
    this.markers = markerMode("run", state.floor, this.markerModes);
    this.monsters?.setMarkerMode(this.markers);
    this.monsters?.sync(state.monsters ?? []);
    this.lastHit.observe(state.monsters ?? [], this.time.now);

    // The floor itself, from its map, once (FS-KE075 §H.43): the tower's outer wall, which stands on
    // no server state (FS-8RBQY §B.5), then the walls
    const building = !!floorMap && this.builtFloor !== floorMap.floor;
    if (floorMap) this.standFloor(floorMap);

    // Update doors from server
    this.updateDoors(state.doors || []);

    // Update containers from server
    this.updateContainers(state.containers || []);
    // an open container has opened its view: what is still reached for is kept or given up
    // (FS-MQYEX R26). Walking out of reach ends a reach the server never answered (FS-KE075 §J R60)
    this.settleReach(state);
    // the player's own timed open, over the containers just drawn (FS-MQYEX R22)
    this.showTimedOpen(state);
    // the player's own book cast, counted by the server (FS-X2CMM R43); never while watching a teammate
    this.castBar.hear(this.watchedPlayerId === undefined ? state.current_player?.book?.casting : undefined, this.time.now);

    // Update escape doors from server
    this.updateEscapeDoors(state.escape_doors || []);
    // the way out at the fallen top boss while the broadcast sends it, gone once it does not (FS-R82P4 §E R18, R23)
    this.wayOut.sync(state);

    // Update switches from server
    this.updateSwitches(state.switches || []);

    // Stairs up: the broadcast is the whole truth, empty on the top floor (FS-F6F88 req 27); and down,
    // empty on the run's first floor (FS-2A6D8 §G R36)
    this.stairs.sync(state.stairs ?? []);
    this.stairsDown.sync(state.stairs_down ?? []);
    // the tome while it lies here, the altar on its floor (FS-3103M §I R27)
    this.summoning.sync(state);
    // a sealed floor's pieces, gate and pits, over its cell grid; its lines and the Braziers window
    // (FS-5FZ4J §J R51, R53): an arrival's first floor says its seal, a return's says nothing
    this.showSeal(state, arrived);
    // its detected traps, and the player's own poison said (FS-5FZ4J §J R51, R53)
    this.showHazards(state);
    // its encounter NPCs, the cage and key, their lines, and the player's contract (FS-4EC7Z §G)
    this.showEncounters(state);
    this.updateFloorIndicator(state);

    // Run dressing, once the floor's static entities are known (FS-8RBQY §C.4–§C.5); then every
    // fixed light built this broadcast goes through the floor's budget, once (§C.6)
    if (floorMap) this.buildDressing(state);
    this.stampLights(state.floor);
    // the class book's witchlights, runes and draughts, and every body's book states, for every viewer
    // (FS-X2CMM §I R47): the broadcast is the whole truth
    this.bookEffects.sync(state.book_effects, this.time.now);
    // and the archers' hounds, which run, bite and fall (FS-X2CMM §I R47)
    this.hounds?.sync(state.book_effects);
    this.syncBookStates(state);
    // every delver the state shows rolling is drawn rolling, the own body too when no press predicted it (FS-7P736 R15)
    this.syncRolls(state);
    this.seeAimAllies(state);
    // what the party has explored of a dungeon floor, from this broadcast (FS-SRA9J §B)
    this.explore(state);

    // Update projectiles from server (fireballs)
    this.updateProjectiles(state.projectiles || [], state);

    // Burning trails: the whole truth each tick, the key absent when none burn (FS-4R9M9 R56)
    this.trails.sync(state.trails ?? []);

    // 檢測狀態變化並顯示通知（避免重複）
    this.checkEscapeDoorStateChanges(state);
    this.checkWayOutOpened(state);
    this.checkPlayerEscapedState(state);
    this.checkBurnHeard(state);
    this.checkWallShifted(state);
    this.checkSentHome(state);

    this.yieldMenu(state);
    // out of the delve, a hold ends the moment the client sees it (FS-JTNPR req 15)
    if (this.menuState(state).resolved) {
      this.cancelAim();
      // and an armed page disarms (FS-X2CMM R41: death or leaving the run)
      this.combat.disarm();
    }
    this.syncResolvedView(state);
    this.showOwnHud();
    // the party frames are the UI scene's: this state's players, as plain data (FS-R82NV R34, R35;
    // FS-TQZ5J § Change: Phase 2: the party, R38)
    this.ui.partySeen(state);

    // Update escaped count HUD
    if (this.escapedCountText) {
      const count = state.escaped_count ?? 0;
      this.escapedCountText.setText(`Escaped: ${count}`);
    }

    if (changed) this.settlePlayers();
    if (changed || arrived) this.playFloorCard(state);
    if (building) this.arrivalCard.built();
  }

  /** This run's floor map as the store holds it, or none: another run's is not ours to build. */
  private heldFloorMap(sessionId = this.sessionID): FloorMap | undefined {
    const map = useGameStore.getState().floorMap;
    if (!map) return undefined;
    return sessionId === undefined || map.session_id === sessionId ? map : undefined;
  }

  /** Where the run stands, for the floor's variant art (FS-C8VM7 §G R42-R43). */
  private seePoolArt(state: ClientGameState | undefined): void {
    const monsters = state?.monsters ?? [];
    this.poolArt?.see(this.heldFloorMap(state?.session_id), state?.floor, monsters.map((m) => m.archetype));
  }

  /** Builds the floor the moment its map comes, if its snapshot came first (FS-KE075 §H.41). */
  private subscribeFloorMap(): void {
    this.floorMapUnsubscribe?.();
    this.floorMapUnsubscribe = useGameStore.subscribe((now, before) => {
      if (now.floorMap !== before.floorMap) this.onFloorMap();
    });
  }

  /**
   * A map that came after its floor's snapshot: the floor is built from it with the last
   * snapshot's entities, as a first snapshot would have built it, and a climb's veil lifts.
   */
  private onFloorMap(): void {
    // a climb's map, before its floor's first snapshot: its pool's art starts at once (ADR-0081)
    this.seePoolArt(this.lastGameState);
    const state = this.lastGameState;
    if (!state) return;
    const map = this.heldFloorMap(state.session_id);
    if (!map || !sameFloorChange(map, state)) return;
    if (this.builtFloor === map.floor) {
      // the floor map re-sent for the floor built: its cells drawn again, what is explored kept (FS-5FZ4J §J R56)
      if (this.redrawsFloor(map)) {
        this.redrawDungeon(map as FloorMap & DungeonMap);
        // the barriers and the secret doors' cracks laid again over the new cells and wall faces
        const dungeon = this.dungeon;
        if (dungeon) this.seal.sync(state, dungeon.grid, dungeon.faces);
        this.explore(state);
      }
      return;
    }
    this.standFloor(map);
    this.buildDressing(state);
    this.stampLights(state.floor);
    this.explore(state);
    this.arrivalCard.built();
  }

  /**
   * The floor's size, its outer wall and its walls, from its map (FS-KE075 §H.42–§H.43); a dungeon
   * floor's map re-sent with other cells (a secret door opened) draws its cells again (FS-5FZ4J §J R56).
   */
  private standFloor(map: FloorMap): void {
    if (this.redrawsFloor(map)) {
      this.redrawDungeon(map as FloorMap & DungeonMap);
      return;
    }
    this.fitFloor(map);
    this.buildPerimeter();
    this.buildWalls(map);
  }

  /**
   * Whether `map` is the built dungeon floor's own map re-sent with other regions (FS-5FZ4J §I R50,
   * §J R56): a secret door opened, its hidden room and the door's cells now in it. The same regions
   * again (a reconnect's map asked for anew) draw nothing again.
   */
  private redrawsFloor(map: FloorMap): boolean {
    const dungeon = this.dungeon;
    if (!dungeon || this.builtFloor !== map.floor || dungeon.floor !== map.floor || !isDungeon(map)) return false;
    return !sameRegions(dungeon.grid.regions, map.regions);
  }

  /**
   * The built dungeon floor drawn again from its map re-sent (FS-5FZ4J §J R56): its region grid, the
   * ground under its cells, its walls and their flames, the fog and the minimap, all from the new
   * cells, with every region already explored kept and the opened room unexplored until seen. What
   * stands on the floor (its fixtures, dressing and lights) stays where it is; the dressing is shown
   * by the new chunks and gated by the new fog. Its chunks are made again with the ground, walls and
   * fog they show, so none of the old cells' pieces is left in them.
   */
  private redrawDungeon(map: FloorMap & DungeonMap): void {
    const dungeon = this.dungeon!;
    // the old cells' walls, their flames, and what was laid over them
    this.walls.forEach((wall) => wall.pieces.forEach((piece) => piece.destroy()));
    this.walls.clear();
    this.occluders.prune();
    dungeon.lights.remove(dungeon.wallLights ?? []);
    this.dropFog();
    dungeon.minimap?.destroy();
    dungeon.modeIcon?.destroy();
    dungeon.mapName?.destroy();
    dungeon.markTip?.destroy();
    dungeon.minimap = dungeon.modeIcon = dungeon.mapName = dungeon.markTip = undefined;
    // the new cells, the party's exploration carried onto them
    const grid = new RegionGrid(map);
    dungeon.grid = grid;
    dungeon.seen = Exploration.carried(grid, dungeon.seen);
    const view = dungeon.chunks.view;
    dungeon.chunks = new ChunkVisibility(dungeon.chunks.grid);
    // the ground under the new cells (its refit paints it), then the walls, fog and minimap on them
    this.fitFloor(map);
    this.floorWalls = map.walls;
    this.buildDungeonWalls(map.walls);
    for (const dressed of dungeon.dressed) this.standDressing(dungeon, dressed);
    // every light keeps its chunk; the region it lights is the new grid's
    dungeon.lights.reRegion((at) => regionAt(grid, at));
    this.stampLights(map.floor);
    if (view) dungeon.chunks.update(view);
    this.lightNearChunks();
  }

  /** The floor's walls, from its map, once per floor (FS-KE075 §H.43). */
  private buildWalls(map: FloorMap): void {
    if (this.builtFloor === map.floor) return;
    this.builtFloor = map.floor;
    this.floorWalls = map.walls;
    if (this.dungeon) this.buildDungeonWalls(map.walls);
    else this.updateWalls(map.walls);
  }

  /**
   * A dungeon map's floor, once per floor (FS-KE075 §H.44–§H.45): its cells, and the ground's
   * chunks that what stands on it is shown and hidden by. A floor of buildings has none.
   */
  private enterDungeon(map: FloorMap): void {
    if (this.dungeon?.floor === map.floor && isDungeon(map)) return;
    // another floor's dungeon (a reconnect that sized the scene by the store's older map) goes,
    // so a floor of buildings is never built through it
    this.dropDungeon();
    if (!isDungeon(map)) return;
    const ground = new ChunkGrid(projectedBounds(map.width, map.height, GROUND_MARGIN), DUNGEON_CHUNK);
    const grid = new RegionGrid(map);
    this.dungeon = {
      floor: map.floor,
      grid,
      chunks: new ChunkVisibility(ground),
      lights: new FloorLights<LightSource>(
        (screen) => ground.indexAt(screen),
        (at) => regionAt(grid, at),
        { add: (source) => this.lightMap?.add(source), remove: (source) => this.lightMap?.remove(source) },
      ),
      // a floor come back to as it was explored; one never visited from nothing (FS-2A6D8 §G R39)
      seen: this.keptFloors.enter(map.session_id, map.floor, grid),
      dressed: [],
      quiet: new Set(map.quiet_rooms ?? []),
    };
  }

  /**
   * The dungeon the scene holds goes: its chunks, and the fog and minimap with their floor. Its
   * exploration is kept only by a floor change (`leaveFloor`, FS-2A6D8 §G R39).
   */
  private dropDungeon(): void {
    this.dungeon?.chunks.clear();
    this.dropFog();
    this.dungeon?.minimap?.destroy();
    this.dungeon?.modeIcon?.destroy();
    this.dungeon?.mapName?.destroy();
    this.dungeon?.markTip?.destroy();
    this.dungeon = undefined;
    this.placeTopRightColumn();
  }

  /**
   * The floor's fog put up, and with it the light-map's lifted ambient, at once: the fog carries
   * the floor's dark while it stands (FS-SRA9J §Change: Lighter fog and lit regions, F7, F8;
   * ADR-0090 Decision 2). With `dropFog` the only way the fog comes and goes, so the ambient is
   * `FOG_FLOOR_AMBIENT` exactly while a fog stands.
   */
  private standFog(dungeon: DungeonFloor, fog: Fog): void {
    dungeon.fog = fog;
    this.lightMap?.setAmbient(FOG_FLOOR_AMBIENT);
  }

  /**
   * The floor's fog, if it stood, taken down with its lifted ambient, the floor's own back at once
   * (F8; FS-8RBQY §Change: A colour per floor, P8). On a climb that is the old floor's for an
   * instant: the next floor's is set when its look is resolved, in the same broadcast.
   */
  private dropFog(): void {
    const dungeon = this.dungeon;
    if (!dungeon?.fog) return;
    this.lightMap?.setAmbient(this.floorAmbient());
    dungeon.fog.destroy();
    dungeon.fog = undefined;
  }

  /**
   * A dungeon floor's walls (FS-XK2B6 §A–§D, FS-KE075 §H.47): the map's wall cells in masonry,
   * drawn on their wall edges, the sides they share with the walkable cells they face
   * (`wallPlan`), each piece at its edge's height, the full pieces and posts fading over the
   * player like any occluder; a light only on a back edge facing a room. No building is drawn, no
   * blackout and no roof: every piece stands in its ground chunk, shown only near the camera
   * (§H.45). The ground takes the floor's look and seed, and, under baked walls, the walls'
   * shadows, painted flat into it where it lies (FS-V8FT3 §E): a wall sprite fading over the
   * player leaves its shadow as it is.
   */
  private buildDungeonWalls(walls: readonly WallState[]): void {
    const dungeon = this.dungeon!;
    const look = this.currentFloorLook();
    this.groundLayer?.paint([], { look: look.ground, seed: look.seed });
    const thickness = thicknessPx(look.walls);
    const plan = wallPlan(walls, dungeon.grid, thickness);
    const planned = dungeonWalls(plan, dungeon.grid, look.seed, look.walls);
    // the walls take the floor's colour, as its ground does (FS-8RBQY §Change: A colour per floor, P9)
    const tint = look.ground.tint;
    const baked = addWallPieces(this, this.art, planned, look.seed, look.walls, tint);
    // what a secret door's cracks are laid over, and the flames a rebuild takes away (FS-5FZ4J §J R51, R56)
    dungeon.faces = planned.pieces;
    dungeon.wallLights = new Set(baked?.lights.map(({ source }) => source));
    // placeholder walls never had a shadow (FS-V8FT3 Out of Scope)
    if (baked) this.groundLayer?.shade(dungeonShadows(planned, thickness, dungeon.grid));
    // the fog of war over the floor, its walls' pieces under its gate (FS-SRA9J §C.11, §C.13), its
    // slabs and posts standing where the plan draws them (FS-XK2B6 §F)
    const back = baked ? BAKE.WALL_BACK * BAKE.VPX : WALL_HEIGHT;
    const fog = new Fog(
      this,
      dungeon.grid,
      dungeon.chunks,
      () => ({ back, front: (back * BAKE.WALL_FRONT) / BAKE.WALL_BACK }),
      wallLayout(dungeon.grid, plan),
    );
    this.standFog(dungeon, fog);
    const stand = (part: Phaser.GameObjects.Sprite | Phaser.GameObjects.Graphics, at: Point) =>
      dungeon.chunks.add(fog.gate(part, at, tint), worldToScreen(at.x, at.y));
    if (baked) {
      this.occluders.add(baked.tall);
      for (const { sprite, at } of baked.standing) stand(sprite, at);
      baked.lights.forEach(({ source, at }) => this.queueLight("sconce", source, { at }));
    }
    const blocks = new Map<string, BuildingPart[]>();
    if (!baked) {
      // no art: a placeholder block on each piece's and post's footprint, as thick as the material
      // and as tall as the plan makes it, sorted as the baked piece or post is (ADR-0074)
      const block = (wallId: string, at: Point, w: number, h: number, height: WallHeight, depth: number) => {
        const tall = height === "back" ? WALL_HEIGHT : (WALL_HEIGHT * BAKE.WALL_FRONT) / BAKE.WALL_BACK;
        const own = blocks.get(wallId) ?? [];
        blocks.set(wallId, own);
        for (const g of addUprightBlock(this, at.x - w / 2, at.y - h / 2, w, h, PLACEHOLDER_STONE, tall)) {
          own.push(g.setDepth(depth));
          stand(g, at);
        }
      };
      for (const p of planned.pieces) {
        const [w, h] = p.axis === "x" ? [WORLD_PX_PER_TILE, thickness] : [thickness, WORLD_PX_PER_TILE];
        block(p.wallId, p.at, w, h, p.height, worldDepth(p.depthAt.x, p.depthAt.y));
      }
      for (const post of planned.posts)
        block(post.wallId, post.at, thickness, thickness, post.height, worldDepth(post.at.x, post.at.y, 1));
    }
    for (const w of walls) {
      const own = baked?.byWall.get(w.entity_id) ?? blocks.get(w.entity_id) ?? [];
      this.walls.set(w.entity_id, { pieces: own, entityId: w.entity_id });
    }
    // every region unexplored until the party is placed in it, this same broadcast (§B.6), or on a floor
    // come back to, explored as it was left (FS-2A6D8 §G R39)
    fog.show((id) => dungeon.seen.state(id));
    // the floor's minimap, drawn from the same exploration (§E.23); as the overlay, held against
    // the screen from the main camera's frames (FS-1SEF0 §C.19)
    dungeon.minimap = new Minimap(
      {
        graphics: () => this.add.graphics(),
        canvasImage: (...image) => canvasImage(this, ...image),
        frames: (listener) => afterFrameSetUp(this.cameras.main, listener),
      },
      dungeon.grid,
      () => viewport.renderScale,
    );
    dungeon.minimap.setMode(this.minimapMode);
    // its map mode icon over it: a press is M's, under M's guards (FS-56CKV §Change: Map mode icon)
    const iconStage: ModeIconStage = { graphics: () => this.add.graphics(), text: (words, style) => this.add.text(0, 0, words, style) };
    dungeon.modeIcon = new MinimapModeIcon(iconStage, {
      press: () => this.cycleMinimap(),
      // the player typing in the UI scene's chat (FS-TQZ5J § Change: Batch 6, R127)
      blocked: () => this.uiOwnsScreen || !!this.ui.ui.typing,
    });
    // a hovered mark's name beside it (FS-310T5 §D R24), on the icon hint's stage
    dungeon.markTip = new MinimapTip({ graphics: () => this.add.graphics(), text: (words, style) => this.add.text(0, 0, words, style) });
    // the floor's name on it, the floor card's title (FS-56CKV §Change: Map name, E1)
    if (this.builtFloor !== undefined) {
      const top = this.lastGameState ? isTopFloor(this.lastGameState) : false;
      dungeon.mapName = new MinimapName(iconStage, minimapPlaceName({ world: "run", floor: this.builtFloor, top }));
    }
    this.placeTopRightColumn();
  }

  /**
   * The top-right column from its anchor (FS-56CKV §B, superseding FS-SRA9J §E.20 in part): the
   * minimap at the top when one is shown, the floor indicator under it, the escaped count under
   * that; where no minimap is shown, or the floor indicator has no label or the map name already
   * names the floor (§Change: Map name, E9), the rest closes up. The dev readout goes with it: in
   * the map's bottom-right, normal or enlarged, under the column's last line in the overlay and with
   * no map (§C.18; §Change: Map name, E8; §Change: The enlarged map keeps its labels inside, F2). The minimap, normal or
   * enlarged, stands in the very corner; with the overlay up the map mode icon takes the corner and
   * the column starts under its row, and with no minimap the column starts in the corner (FS-T3DWX
   * §Change: The top-right HUD fills the button's spot). The map mode icon goes with the map, or
   * in the corner with the overlay up (§Change: Map mode icon); the map name with them (§Change:
   * Map name, E3–E5).
   */
  private placeTopRightColumn(): void {
    const minimap = this.dungeon?.minimap;
    const floor = this.floorText;
    // said once: the floor line goes while the map name names its floor (§Change: Map name, E9)
    const named = this.dungeon?.mapName ? this.dungeon.floor : undefined;
    floor?.setVisible(showsFloorLine(this.shownFloor, named));
    const column = topRightColumn({
      view: viewport,
      minimap: cornerMinimap(minimap),
      floorHeight: floor?.visible ? floor.height : null,
      escapedHeight: this.escapedCountText?.height ?? 0,
    });
    if (column.minimap) minimap?.place(column.minimap);
    this.dungeon?.modeIcon?.place(column.modeIcon);
    this.dungeon?.mapName?.place(column.name);
    floor?.setX(column.floor.x).setY(column.floor.y);
    this.escapedCountText?.setX(column.escaped.x).setY(column.escaped.y);
    // in the map's bottom-right, normal or enlarged, else under the column (E8, F2)
    const readout = positionReadoutPlace({ minimap: column.minimap, column: { right: column.escaped.x, bottom: column.bottom } });
    this.readoutPlace = readout;
    this.positionReadout?.setOrigin(readout.origin.x, readout.origin.y).setPosition(readout.x, readout.y);
    this.showReadout();
    // where the column ends now, the dev readout under it included: the quest tracker stands under it
    // (FS-VHYYH §G, owner 2026-12-11)
    const readoutUnder = !column.minimap && this.positionReadout?.visible ? readout.y + this.positionReadout.height : 0;
    this.topRightBottom = Math.max(column.bottom, readoutUnder);
    // the map moved, or changed mode: the mark under the pointer asked again (FS-310T5 §D R24)
    this.hoverMapMark();
  }

  /**
   * The run map's mark under the pointer named beside the map (FS-310T5 §D R24): in the normal and
   * enlarged modes (the minimap gives none in the overlay), unless the map mode icon's hit area,
   * which wins, a UI piece or the menu lies under the pointer. Asked again on each move, each
   * broadcast and each re-layout, so the tip goes as the pointer leaves the mark or the canvas, the
   * mark drops off or the mode changes; it goes with the minimap.
   */
  private hoverMapMark(): void {
    const dungeon = this.dungeon;
    const tip = dungeon?.markTip;
    if (!tip) return;
    const at = this.hudPointer;
    const free = at && !this.ui.overUi && !this.uiOwnsScreen && !dungeon.modeIcon?.covers(at.x, at.y);
    tip.show(free ? (dungeon.minimap?.markAt(at.x, at.y) ?? null) : null, viewport);
  }

  /** The readout shown unless its plate meets what stands at the top centre now (as the name's E7; F4). */
  private showReadout(): void {
    const text = this.positionReadout;
    if (!text || !this.readoutPlace) return;
    const shown = !readoutGivesWay(positionReadoutBox(this.readoutPlace, text), this.readoutCovers);
    if (shown !== text.visible) text.setVisible(shown);
  }

  /**
   * M (FS-1SEF0 §A.2, superseding FS-SRA9J §E.19 in part): the minimap's next mode, kept in this
   * browser for this floor, the next and the next run. Only where a minimap is up (§A.3): elsewhere
   * the key changes nothing it cannot show.
   */
  private cycleMinimap(): void {
    const minimap = this.dungeon?.minimap;
    if (!minimap) return;
    this.minimapMode = nextMinimapMode(this.minimapMode);
    rememberMinimapMode(this.minimapStore, this.minimapMode);
    minimap.setMode(this.minimapMode);
    this.placeTopRightColumn();
    // only M and the icon step it, both the player's (FS-WDM0X S7)
    this.ui.play("map_mode_switch");
  }

  /**
   * The map overlay on the figure the camera follows (FS-1SEF0 §C.14, §C.19): the player, or the
   * teammate a resolved player watches. A move of its layers, never a redraw; each frame, after
   * the figures have moved. Its dots are the party's living, in-play members where their figures
   * were just drawn, the focus among them, so each dot lies on its figure. In a panel mode the
   * minimap only notes these.
   */
  private followMapOverlay(): void {
    const minimap = this.dungeon?.minimap;
    if (!minimap) return;
    const watched = this.watchedPlayerId === undefined ? undefined : this.otherPlayersPos.get(this.watchedPlayerId);
    const focus = watched ?? this.playerPos;
    if (!focus) return;
    const state = this.lastGameState;
    const me = state?.current_player;
    minimap.follow(
      { x: focus.x, y: focus.y },
      this.partyDots(
        me && { ...me, position: this.playerPos ?? me.position },
        state?.other_players?.map((m) => ({ ...m, position: this.otherPlayersPos.get(m.id) ?? m.position })),
      ),
    );
  }

  /**
   * The party's living, in-play dots, the self's apart: this client's player, or, while they watch a teammate,
   * the watched teammate, as that teammate's own minimap draws them (the owner, 2026-11-14), the rest allies.
   */
  private partyDots<M extends { id: string; position: Point; current_health?: number; escape?: boolean }>(
    me: M | null | undefined,
    others: readonly M[] | null | undefined,
  ): { self?: Point; allies: Point[] } {
    const id = this.watchedPlayerId;
    const watched = id === undefined ? undefined : others?.find((m) => m.id === id);
    if (!watched) {
      const [self] = partyPositions({ current_player: me });
      return { self, allies: partyPositions({ other_players: others }) };
    }
    // the player among the watched teammate's allies, as that teammate is told them, while still in play
    const [self] = partyPositions({ current_player: watched });
    const rest = [...(me ? [me] : []), ...(others ?? []).filter((m) => m !== watched)];
    return { self, allies: partyPositions({ other_players: rest }) };
  }

  /**
   * The minimap from this broadcast (FS-SRA9J §E.22–§E.24): the regions explored and visible, the
   * switch, escape door and stairs in them, the floor's found objects (FS-310T5 §C R16), and the
   * living, in-play members' dots, this client's player apart; a dead or escaped player watching
   * keeps it, their own dot gone. Each layer redraws only on a change.
   */
  private showMinimap(state: ClientGameState): void {
    const dungeon = this.dungeon;
    const minimap = dungeon?.minimap;
    if (!minimap) return;
    const fixtures: MinimapFixture[] = [
      ...[...this.switches.values()].map(({ pos }) => ({ kind: "switch" as const, at: pos })),
      ...[...this.escapeDoors.values()].map(({ pos }) => ({ kind: "escape-door" as const, at: pos })),
      // the way out with the escape door's marker (FS-R82P4 §E R20), named apart for its hover
      ...this.wayOut.placed().map(({ pos }) => ({ kind: "escape-door" as const, object: "way_out", at: pos })),
      ...[...this.stairs.placed()].map(({ pos }) => ({ kind: "stairs" as const, at: pos })),
      // the stairs down beside them, a glyph of their own (FS-2A6D8 §G R37)
      ...[...this.stairsDown.placed()].map(({ pos }) => ({ kind: "stairs-down" as const, at: pos })),
      // traps, seal pieces, barriers (a secret door the Cutthroats' tip revealed told while shut,
      // FS-4EC7Z §G R35), fonts, the tome and altar, cages, keys and caches (FS-310T5 §C R16, R17)
      ...minimapMarks(state, dungeon.grid.cell),
    ];
    // a shut gate draws as a wall stroke (FS-5FZ4J §J R56)
    minimap.show((id) => dungeon.seen.state(id), fixtures, this.seal.shutGates());
    minimap.party(this.partyDots(state.current_player, state.other_players));
    // a mark no longer sent takes its name with it (FS-310T5 §D R24)
    this.hoverMapMark();
  }

  /**
   * The party's exploration of a dungeon floor from this broadcast's living positions
   * (FS-SRA9J §B) and its witchlights (FS-X2CMM R48), and, when a region's state changed, the fog and the floor's lights redrawn
   * for it (§C.12, §C.13); then the minimap from it (§E.23). Nothing before the floor's walls
   * stand, nor on a floor of buildings.
   */
  private explore(state: ClientGameState): void {
    const dungeon = this.dungeon;
    if (!dungeon?.fog) return;
    // a witchlight lifts the fog in its cells as a delver would, for every viewer (FS-X2CMM R48)
    if (dungeon.seen.see(partyPositions(state), litPoints(state.book_effects))) {
      dungeon.fog.show((id) => dungeon.seen.state(id));
      this.lightNearChunks();
    }
    this.showMinimap(state);
  }

  /**
   * Whether the fog hides a fixed object at world point `at` (FS-SRA9J §C.14): it stands in an
   * unexplored region of a dungeon floor. Hidden, not only covered, since its markers and hover
   * would stand over the fog.
   */
  private unexplored(at: Point): boolean {
    const dungeon = this.dungeon;
    if (!dungeon?.fog) return false;
    const region = regionAt(dungeon.grid, at);
    return region !== 0 && dungeon.seen.state(region) === "unexplored";
  }

  /**
   * Whether the fog hides a monster or drop pile at world point `at` (FS-SRA9J §D.15, §D.16): on
   * a dungeon floor, it is neither in a visible region nor within 400 px of a living, in-play
   * member. Never before the floor's fog is up (§Edge "Floor map not yet in").
   */
  private fogHides(at: Point): boolean {
    const dungeon = this.dungeon;
    return !!dungeon?.fog && !dungeon.seen.shows(at);
  }

  /**
   * Shows what stands in the ground chunks near the camera and hides the rest, and puts the fixed
   * lights near it on the light-map (FS-KE075 §H.45): only when the camera crosses a chunk edge.
   * Nothing on a floor of buildings.
   */
  private showNearChunks(): void {
    if (this.dungeon?.chunks.update(viewRect(this.cameras.main))) this.lightNearChunks();
  }

  /**
   * A dungeon floor's fixed lights near the camera on the light-map, the rest off it: never more
   * than {@link FIXED_LIGHT_CAP} at once, dropped in the floor's order (FS-8RBQY §C.6). A dungeon
   * floor has no rooms to light from inside, so each is lit wherever it is in view.
   */
  private lightNearChunks(): void {
    const dungeon = this.dungeon;
    if (!dungeon) return;
    // a light in a region that is not visible is off (FS-SRA9J §C.12); one in no region stays lit
    dungeon.lights.light(
      (chunk) => dungeon.chunks.shown(chunk),
      (region) => dungeon.seen.state(region) === "visible",
    );
    this.stampedLights = dungeon.lights.lit.size;
  }

  /**
   * Sizes the run to its floor (FS-KE075 §H.42): the camera and the (vestigial, collision-free)
   * physics world in projected space, the map a diamond clamped by its bounding box plus a margin
   * of dark (FS-2325V §A.3, §A.7), and the ground under it. Only a change of size refits; a new
   * floor of the same size keeps the ground, but not the walls' shadows of the floor left (FS-V8FT3
   * Edge States, "A new floor"), so its paint lays none of them under the new floor's.
   */
  private fitFloor(map: FloorMap): void {
    this.enterDungeon(map);
    const { width, height, floor } = map;
    const cells = this.dungeon?.grid;
    const before = this.fittedTo;
    if (before?.width === width && before.height === height && before.cells === cells) {
      if (before.floor !== floor) {
        this.groundLayer?.unshade();
        this.fittedTo = { ...before, floor };
      }
      return;
    }
    this.fittedTo = { width, height, cells, floor };
    this.mapWidth = width;
    this.mapHeight = height;
    const bounds = projectedBounds(width, height, CAMERA_MARGIN);
    this.physics.world.setBounds(bounds.x, bounds.y, bounds.width, bounds.height);
    boundCamera(this.cameras.main, bounds);
    // a dungeon's void is the darkest ink: the camera's background, painted over by nothing
    // (FS-KE075 §H.44)
    if (cells || before?.cells) this.cameras.main.setBackgroundColor(cells ? palette.inkDeep : palette.mapEdge);
    if (before) this.dropGround();
    if (!this.groundLayer && !this.groundPlane) this.createGround();
  }

  /**
   * The map floor, as a diamond on the projection: the world theme's baked ground when the
   * manifest has it, the placeholder floor otherwise (FS-2325V §C.1, FS-8RBQY §B.1).
   */
  private createGround(): void {
    const look = this.worldLook.ground;
    const dungeon = this.dungeon;
    // the floor's own look and seed, once its first broadcast named them: the ground's first paint
    // is then the floor's, and the walls' build asks for nothing new (FS-KE075 §H.44)
    const own = this.floorLook && this.currentFloorLook();
    // in chunks of at most 2048 px, which a floor of buildings fits in one of; a dungeon floor's
    // smaller, and only under its walkable cells (FS-KE075 §H.44, FS-XK2B6 §E)
    this.groundLayer = GroundLayer.available(this.art, "run", look)
      ? new GroundLayer(this, this.art, {
          width: this.mapWidth,
          height: this.mapHeight,
          kind: "run",
          look,
          chunk: dungeon ? DUNGEON_CHUNK : CHUNK_MAX,
          where: dungeon && ((at) => dungeon.grid.hasGround(at)),
          floor: own ? { look: own.ground, seed: own.seed } : undefined,
        })
      : undefined;
    if (!this.groundLayer) this.createMapBackground();
    // each chunk of the ground shown only near the camera, as what stands on it is (§H.45)
    for (const chunk of this.groundLayer?.chunks ?? [])
      dungeon?.chunks.add(chunk, { x: chunk.rect.x + chunk.rect.width / 2, y: chunk.rect.y + chunk.rect.height / 2 });
  }

  /** The ground of another size goes, for the floor's own (FS-KE075 §H.42). */
  private dropGround(): void {
    this.groundLayer?.destroy();
    this.groundLayer = undefined;
    if (this.groundPlane) {
      this.outsideObjects = this.outsideObjects.filter((obj) => !this.groundPlane!.surface.exists(obj));
      this.groundPlane.root.destroy();
      this.groundPlane = undefined;
    }
  }

  /**
   * Tears down everything built for the floor the party has left (FS-F6F88 req 33): walls, roofs,
   * the perimeter wall, house floors and flagstone, entrance markers, occluders, wall lights, and every entity drawn
   * from the old floor's state. The maps are emptied as well as their objects destroyed, because a
   * cleared entity id may come back on the new floor and must be built fresh there. The switch's
   * and escape door's memory goes too: the new floor's first broadcast is their baseline (FS-XWHZP R23).
   */
  private leaveFloor(): void {
    // a hold drawn on the old floor never fires on the new one (FS-JTNPR req 15), nor an armed page (FS-X2CMM R41)
    this.cancelAim();
    this.combat.disarm();
    // the reveal key lets go, its outlines with the old floor; the new one needs a fresh press (FS-0CQS4 R37)
    this.letGoReveal();
    this.reveal.clear();
    // a rain falls with its floor, and a Blink waiting to land lands nowhere (FS-04EEA R44, R45)
    this.kit.leaveFloor();
    // the old floor's lore lines go with it; the floor card speaks for the new one (FS-XWHZP R15)
    this.ui.lore({ world: "run", kind: "clear" });
    // the next floor is built from its own map (FS-KE075 §H.43), a dungeon's chunks and lights
    // with it (§H.45); the floor left's exploration is kept for a return (FS-2A6D8 §G R39)
    this.builtFloor = undefined;
    if (this.dungeon) this.keptFloors.keep(this.dungeon.floor, this.dungeon.seen);
    this.dropDungeon();
    this.floorWalls = [];
    this.walls.forEach((wall) => wall.pieces.forEach((piece) => piece.destroy()));
    this.walls.clear();
    // each room in both its looks, cap and all (FS-9PN7X §B), and the blackout: the new floor
    // starts with the player outside every room until the inside test says otherwise, the dark
    // drawn afresh around the new floor's room (§D.8); the silhouette waits for its rooms
    this.view?.clear();
    // the outer wall goes with its floor; its slit lights go with the light-map's fixed sources
    this.perimeter?.forEach((piece) => piece.destroy());
    this.perimeter = undefined;
    // the band's dressing goes too; the next floor resolves its own band, seed and light budget
    this.dressing?.forEach((piece) => piece.destroy());
    this.dressing = undefined;
    this.dressingAt = [];
    this.floorLook = undefined;
    this.pendingLights = [];
    this.stampedLights = 0;
    this.pooledContainers = new Set();

    this.buildings.forEach((building) => {
      building.roof.forEach((part) => part.destroy());
      // hiding the glow releases its effect; the new floor's marker plays afresh
      building.doorMarker?.setVisible(false);
      building.door.destroy();
      building.doorCollider.destroy();
      building.wallGroup.destroy(true);
    });
    this.buildings = [];
    this.roomLights = [];
    this.hallLights = [];
    this.roofCover = [];
    this.houseFloors.forEach((floor) => floor.destroy());
    this.houseFloors = [];
    // the ground keeps the old floor's paint until the next floor's build paints its own (the veil
    // is up meanwhile, FS-F6F88 §32): painting it bare here was a third paint for nothing
    this.serverBuildingsCreated = false;

    this.serverDoors.forEach((door) => {
      door.sprite?.destroy();
      door.slab?.plane.root.destroy();
    });
    this.serverDoors.clear();
    for (const drawn of [this.chests, this.escapeDoors, this.switches]) {
      drawn.forEach(({ sprite }) => sprite.destroy());
      drawn.clear();
    }
    this.stairs.clear();
    this.stairsDown.clear();
    this.summoning.clear();
    // the seal's pieces and barriers, their flames first; the watch keeps the floor left, so the
    // next floor's seal is said on arrival (FS-5FZ4J §J R53)
    this.seal.clear();
    this.respites.clear();
    // the Altar of Transferring Light goes with its floor, its pick with it (FS-544VP §E R29)
    this.closePick();
    // the way out goes with its floor (FS-R82P4 §E R23)
    this.wayOut.clear();
    // the merchant goes with his floor, his panel with him; a purchase in flight still answers (FS-9JV5K §B R12)
    this.merchant.clear();
    this.closeWares();
    // the encounters go with their floor, their lines with them; an ally never climbs (FS-4EC7Z §C R12)
    this.encounters.clear();
    this.cages.clear();
    this.npcLines.clear();
    this.sealLights.clear();
    this.sealWindow.reset();
    this.winchWindow.reset();
    this.traps.clear();
    // the old floor's projectiles land nowhere: no impact, body, trail or light (FS-KYPQ9 §B.9)
    this.projectiles?.clear();
    this.trails.clear();
    // the old floor's witchlights, runes and draughts go with it (FS-X2CMM §Edge "Floor change")
    this.bookEffects.clear();
    // a hound does not climb (FS-X2CMM §Edge "Floor change")
    this.hounds?.clear();
    this.monsters?.sync([]);
    this.lastHit.clear();
    this.bosses.clear();

    this.occluders.clear();
    this.lightMap?.clear();
    if (this.containerView?.entityId) this.containerView.close();
    this.reaching = undefined;
    // an unlock played stays played for the run; one half played is not finished (FS-36KZS §G R39)
    this.escapeDoorUnlocks.leaveFloor();

    this.previousEscapeDoorOpened = undefined;
    this.previousSwitchActivated = undefined;
    this.previousWayOut = undefined;
    this.previousAltar = undefined;
    this.previousSentHome = undefined;
    this.previousShutWalls = undefined;
  }

  /**
   * Sets every player down where the server put them on the new floor, rather than easing them
   * across the map from where they stood on the old one.
   */
  private settlePlayers(): void {
    // a roll ends with the floor (FS-7P736 R11): the body stands where the server put it, drawn upright
    this.rolled.clear();
    this.rollDraws.clear();
    if (this.playerPos && this.targetPosition) {
      this.playerPos.x = this.targetPosition.x;
      this.playerPos.y = this.targetPosition.y;
    }
    this.otherPlayersTargets.forEach((target, playerId) => {
      const pos = this.otherPlayersPos.get(playerId);
      if (!pos) return;
      pos.x = target.x;
      pos.y = target.y;
    });
  }

  /**
   * The floor's card, on a climb (FS-F6F88 req 32) or on an arrival (FS-PQ2TW R2), played through
   * the shared arrival card: the view drops to dark over the floor, or stays in the arrival's dark,
   * and comes back up with the floor's words, held dark until the floor is built from its map
   * (FS-KE075 §H.41).
   */
  private playFloorCard(state: ClientGameState): void {
    if (state.floor === undefined) return;
    this.arrivalCard.play(placeCard({ world: "run", floor: state.floor, top: isTopFloor(state) }), {
      built: this.builtFloor === state.floor,
    });
  }

  /**
   * "Floor N" from the broadcast, redrawn only when it changes; hidden without floors, and while the
   * map name names the floor (`placeTopRightColumn`, FS-56CKV §Change: Map name, E9).
   */
  private updateFloorIndicator(state: ClientGameState): void {
    if (!this.floorText || state.floor === this.shownFloor) return;
    this.shownFloor = state.floor;
    this.floorText.setText(floorLabel(state) ?? "");
    this.placeTopRightColumn();
  }

  /**
   * Projectiles off `state.projectiles` (FS-KYPQ9 §E.2, §E.3, §F.2–§F.4): first sight launches,
   * each tick moves, an id gone from state lands (hit or max range alike). Rivals' too. A bolt is
   * drawn by the archer it was likely loosed by, own or other, from the same state (FS-1J1CB §F R41).
   */
  private updateProjectiles(
    projectiles: ProjectileState[],
    state: Pick<ClientGameState, "current_player" | "other_players">,
  ): void {
    const players = [state.current_player, ...(state.other_players ?? [])].filter((p) => !!p);
    this.projectiles?.sync(projectiles, players);
  }

  /**
   * When a character's baked death clip completes, dust settles at its feet (FS-KYPQ9 §G.2), once
   * per death: a corpse turning replays the clip. The listener lives on the sprite and goes with
   * it; a placeholder plays no clip, so no dust.
   */
  private settleDustOnDeath(
    sprite: Phaser.GameObjects.Sprite,
    owner: string,
    feet: () => Point | undefined,
  ): void {
    sprite.on(
      Phaser.Animations.Events.ANIMATION_COMPLETE,
      (animation: Phaser.Animations.Animation) => {
        const at = feet();
        if (this.fx && at)
          this.deathDust.clipComplete(this.fx, owner, sprite, animation.key, { x: at.x, y: at.y });
      },
    );
  }

  /**
   * The charge, world positions in (FS-KYPQ9 §D.2): a dust burst at the start, then dust kicked
   * at the drawn feet while the server carries the warrior over several ticks, ended after
   * {@link CHARGE_MS}. A new charge ends the last one first.
   */
  private playWarriorDashEffect(
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
  ): void {
    if (!this.fx) return;
    this.charge?.end();
    const charge = playCharge(
      this.fx,
      "self",
      { x: startX, y: startY },
      { x: targetX, y: targetY },
    );
    this.charge = charge;
    this.time.delayedCall(CHARGE_MS, () => {
      charge.end();
      if (this.charge === charge) this.charge = undefined;
    });
  }

  /**
   * The slash, world positions in (FS-KYPQ9 §D.1): the warrior's `CastSkill` slash and the rival
   * click's `Attack` both play it.
   */
  private playWarriorSlashEffect(
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
  ): void {
    if (this.fx) playSlash(this.fx, "self", { x: startX, y: startY }, { x: targetX, y: targetY });
  }

  /**
   * Where the player's own markers stack from this frame ({@link markerBase}), or null over
   * their baked corpse.
   */
  private ownMarkerBase(): number | null {
    if (!this.player) return null;
    // over the body as it stands, never as a roll tumbles it (FS-7P736 R15)
    return markerBase(
      this.tumble.standing(this.player),
      this.playerAnim?.crown,
      isDead(this.lastGameState?.current_player),
      this.playerAnim?.artScale,
    );
  }

  private updateOtherPlayers(
    otherPlayersData: PlayerState[],
    worldType: ClientGameState["world_type"],
  ): void {
    // Track which players are still in the game
    const activePlayerIds = new Set(otherPlayersData.map((p) => p.id));

    // Remove players who left
    this.otherPlayers.forEach((sprite, playerId) => {
      if (!activePlayerIds.has(playerId)) {
        // the rival's own effects go with them; a quiet column marks where (FS-KYPQ9 §B.9, §G.3)
        const leftFrom = this.otherPlayersPos.get(playerId);
        this.fx?.release(playerId);
        if (leftFrom && this.fx) playEscape(this.fx, playerId, { x: leftFrom.x, y: leftFrom.y });
        sprite.destroy();
        this.otherPlayers.delete(playerId);
        this.otherPlayersTargets.delete(playerId);
        this.otherPlayersPos.delete(playerId);

        // remove legs too
        const legs = this.otherPlayersLegs.get(playerId);
        if (legs) {
          legs.destroy();
          this.otherPlayersLegs.delete(playerId);
        }
        this.otherPlayersFacing.delete(playerId);
        this.otherPlayersWalkPhase.delete(playerId);
        this.otherPlayersAnim.delete(playerId);
        this.heads.delete(playerId);
        this.looks?.forget(playerId);
        this.auras?.forget(playerId);

        // remove name text
        const nameText = this.otherPlayersNameTexts.get(playerId);
        if (nameText) {
          nameText.destroy();
          this.otherPlayersNameTexts.delete(playerId);
        }
        this.otherPlayersTitles.get(playerId)?.destroy();
        this.otherPlayersTitles.delete(playerId);
        // remove their health bar
        this.teammateHealthBars.get(playerId)?.graphics.destroy();
        this.teammateHealthBars.delete(playerId);
      }
    });

    // Update or create other players
    otherPlayersData.forEach((playerData) => {
      let sprite = this.otherPlayers.get(playerData.id);
      const cls = playerData.class || "warrior";
      this.otherPlayersClass.set(playerData.id, cls);

      if (!sprite) {
        // Create new sprite for this player, at the projection of their position
        const pos = { x: playerData.position.x, y: playerData.position.y };
        this.otherPlayersPos.set(playerData.id, pos);
        sprite = this.physics.add.sprite(0, 0, this.facingTexture("other_" + cls, "se"));
        standAt(sprite, pos, 1);

        // Rivals wear their class's sheet, untinted: the name plate tells them apart
        // (FS-2325V §E.3). The placeholder rival texture only when the sheet is missing. A spec
        // look once it is in, the base class's sheet until then (FS-1J1CB R16, R21).
        const anim = new CharacterAnimator(this.art, this.looks?.look({ ...playerData, class: cls }) ?? cls);
        this.otherPlayersAnim.set(playerData.id, anim);
        // a layered figure's head over the body, one object (FS-4X983 R19, R20)
        const head = addHeadSprite(this, sprite);
        this.heads.set(playerData.id, head);
        if (anim.baked) {
          anim.dress(sprite, 1, head);
          keepBodySize(sprite, anim.artScale);
        } else if (sprite.body) {
          (sprite.body as Phaser.Physics.Arcade.Body).setCircle(20, 10, 10);
        }
        this.settleDustOnDeath(sprite, playerData.id, () => this.otherPlayersPos.get(playerData.id));

        // Their pointer target is the ground they stand on, not their sprite's bounds
        // (FS-2325V §C.6): the server's collision radius around their world position.
        // Another player is an ally (FS-77AB6 req 40): no strike-mark, no click-to-attack.
        // Nothing listens to it now, but it stays: removing it would change which object a
        // click over them lands on.
        sprite.setInteractive({
          hitArea: {},
          hitAreaCallback: footprintHitArea(
            () => this.otherPlayersPos.get(playerData.id) ?? pos,
            PLAYER_RADIUS,
          ),
        });

        this.otherPlayers.set(playerData.id, sprite);

        // create legs for this other player
        const legs = this.add.graphics();
        legs.setDepth(worldDepth(pos.x, pos.y, 2));
        this.otherPlayersLegs.set(playerData.id, legs);
        this.otherPlayersFacing.set(playerData.id, "se");
        this.otherPlayersWalkPhase.set(playerData.id, 0);
        if (!anim.baked) this.drawLegs(legs, sprite.x, sprite.y, "se", 0, false, palette.hudLabel);

        // their name, always over their head in the ally channel (FS-77AB6 req 40, FS-CH21F R13)
        const nameStyle = {
          fontFamily: CANVAS_FONT.body,
          color: toCss(palette.markerAlly),
          stroke: toCss(palette.markerStroke),
          strokeThickness: 3,
          align: "center",
        };
        const nameText = this.add.text(
          sprite.x,
          (markerBase(sprite, anim.crown, false, anim.artScale) ?? sprite.y) - NAME_GAP,
          playerData.username || "Unknown",
          { ...nameStyle, fontSize: "11px" },
        );
        nameText.setOrigin(0.5, 1);
        nameText.setDepth(MARKER_DEPTH.name);
        this.otherPlayersNameTexts.set(playerData.id, nameText);
        this.otherPlayersTitles.set(playerData.id, new NameplateTitle(this, nameStyle));
      }
      // the title under their name, from this state (FS-E1ZDG §K.41), and their spec look:
      // fetched the first time it is seen, worn once in (FS-1J1CB R19, R21, R22)
      this.otherPlayersTitles.get(playerData.id)?.show(playerData);
      this.looks?.see(playerData.id, { ...playerData, class: cls });
      this.auras?.see(playerData.id, { ...playerData, class: cls });

      // 設定目標位置，在 update() 中平滑移動; a jump, a Blink, is placed there at once (FS-04EEA R41)
      const drawnAt = this.otherPlayersPos.get(playerData.id);
      if (drawnAt) placeOnJump(drawnAt, this.otherPlayersTargets.get(playerData.id), playerData.position);
      this.otherPlayersTargets.set(playerData.id, {
        x: playerData.position.x,
        y: playerData.position.y,
      });

      // 其他玩家受傷變紅閃爍提示
      const prevHp = this.otherPlayersPrevHp.get(playerData.id);
      const curHp = playerData.current_health;
      if (prevHp !== undefined && curHp !== undefined && curHp < prevHp) {
        // part of the way toward oxblood and back; the tint dies with the sprite (FS-KYPQ9 §G.1)
        this.hits?.play(sprite);
      }
      if (curHp !== undefined) {
        this.otherPlayersPrevHp.set(playerData.id, curHp);
      }

      // their overhead health bar, while switched on: none over a corpse, an escaped
      // teammate, or in the hub
      if (this.showTeammateBars) {
        let bar = this.teammateHealthBars.get(playerData.id);
        if (!bar) {
          const graphics = this.add.graphics();
          graphics.setDepth(MARKER_DEPTH.bar);
          bar = { graphics, fill: null, poisoned: false };
          this.teammateHealthBars.set(playerData.id, bar);
        }
        bar.fill = teammateHealthFill(worldType, playerData);
        // the poison tint while they are poisoned (FS-5FZ4J §J R55)
        bar.poisoned = playerData.poisoned_for !== undefined;
      }
      this.markTeammate(playerData.id);
    });
  }

  /**
   * The tower's outer wall around the play area, with the cold light of its arrow slits stamped
   * once (FS-8RBQY §B.5–§B.6). Only for a world theme that has one, once per floor, and never
   * without its art: a missing perimeter sheet leaves the wall out (§B.8).
   */
  private buildPerimeter(): void {
    // a dungeon floor's shell walls are its edge: no outer wall (FS-KE075 §H.47)
    if (!this.worldLook.perimeter || this.perimeter || this.dungeon) return;
    const tint = this.currentFloorLook().ground.tint;
    const built = addPerimeter(this, this.art, this.mapWidth, this.mapHeight, tint);
    this.perimeter = built?.sprites ?? [];
    built?.lights.forEach((light) => this.queueLight("slit", light));
    // it stands outside every room: hidden from inside one (FS-9PN7X §C.1)
    this.view?.invalidate();
  }
  /** This floor's look, or floor 1's before any broadcast has named the floor. */
  private currentFloorLook(): FloorLook {
    return this.floorLook ?? this.resolveFloorLook();
  }

  /**
   * The floor's look resolved, and its colour's ambient on the light-map at once, unless its fog
   * stands, which keeps the lifted one (FS-8RBQY §Change: A colour per floor, P7, P8). No fade: a
   * climb or a reconnect shows the floor's colour from its first broadcast.
   */
  private resolveFloorLook(floor?: number): FloorLook {
    const look = (this.floorLook = floorLook(this.worldLook, floor));
    if (!this.dungeon?.fog) this.lightMap?.setAmbient(look.ambient);
    return look;
  }

  /** The floor's own ambient, while no fog stands: the world theme's until its look is resolved. */
  private floorAmbient(): number {
    return this.floorLook?.ambient ?? this.worldLook.ambient;
  }

  /**
   * The way out (FS-R82P4 §E R18): drawn as the escape door is, in its own look, and an occluder like
   * it, in its own pool among the floor's fixed lights; the pool goes when it does (R23).
   */
  private addWayOut(look: WayOutLook, at: Point): Phaser.GameObjects.Sprite {
    const sprite = this.add.sprite(0, 0, look.placeholder);
    showState(sprite, this.art, look.sheet, look.frame, look.placeholder);
    sprite.setTint(look.tint);
    standAt(sprite, at);
    this.occluders.add([sprite]);
    this.lightWayOut(at);
    sprite.once("destroy", () => this.unlightWayOut());
    return sprite;
  }

  /**
   * The way out's pool at `at`, queued as a `way_out` fixed light, which the budget never drops: on a
   * dungeon floor among its chunked lights, on a floor of buildings among the halls' (the fallback floor).
   */
  private lightWayOut(at: Point): void {
    this.unlightWayOut();
    const pool = wayOutLight(worldToScreen(at.x, at.y), tileHash(Math.round(at.x), Math.round(at.y), 37));
    this.wayOutPool = pool;
    this.queueLight("way_out", pool, { at });
  }

  /** The way out's pool off the floor. */
  private unlightWayOut(): void {
    const pool = this.wayOutPool;
    if (!pool) return;
    this.wayOutPool = undefined;
    this.unlightFixed(pool);
  }

  /**
   * A fixed light queued with {@link queueLight} taken off the floor: out of the queue, then off a
   * dungeon floor's chunked lights, or off a floor of buildings' stamped halls and rooms, and off the
   * light-map. A light never stamped is only dropped from the queue.
   */
  private unlightFixed(source: LightSource): void {
    this.pendingLights = this.pendingLights.filter((l) => l.light.source !== source);
    const dungeon = this.dungeon;
    if (dungeon) {
      dungeon.lights.remove([source]);
      this.lightNearChunks();
      return;
    }
    const stamped = this.hallLights.some((l) => l.source === source) || this.roomLights.some((l) => l.source === source);
    if (!stamped) return;
    this.hallLights = this.hallLights.filter((l) => l.source !== source);
    this.roomLights = this.roomLights.filter((l) => l.source !== source);
    this.lightMap?.remove(source);
    this.stampedLights--;
  }

  /**
   * The stairs up (FS-8RBQY §E): the baked spiral at the server position, sorted by its footprint
   * like any prop, fading over a player behind it, in its own warm pool. Without its sheet, the
   * code-drawn `stairs_up` placeholder, with no pool.
   */
  private addStairs(at: Point): Phaser.GameObjects.Sprite {
    if (!this.art?.has("stairs_spiral")) {
      const sprite = this.add.sprite(0, 0, "stairs_up");
      standAt(sprite, at);
      return sprite;
    }
    const { sprite, light } = addProp(this, this.art, "stairs_spiral", at);
    this.occluders.add([sprite]);
    if (light) this.queueLight("stairs", { ...light, intensity: STAIRS_POOL_INTENSITY }, { at });
    return sprite;
  }

  /**
   * The stairs down (FS-2A6D8 §G R36, §H R42–R43): the baked stairwell at the server position,
   * sorted by its footprint like any prop, in its own warm pool through the floor's light budget
   * (the stairs' kind, never dropped). Low, so never an occluder. Without its sheet, the code-drawn
   * `stairs_down` placeholder, with no pool.
   */
  private addStairsDown(at: Point): Phaser.GameObjects.Sprite {
    if (!this.art?.has("stairs_down")) {
      const sprite = this.add.sprite(0, 0, "stairs_down");
      standAt(sprite, at);
      return sprite;
    }
    const { sprite, light } = addProp(this, this.art, "stairs_down", at);
    if (light) this.queueLight("stairs", { ...light, intensity: STAIRS_POOL_INTENSITY }, { at });
    return sprite;
  }

  /**
   * The tome or the altar (FS-3103M §I R27): its baked frame at the server position, sorted by its
   * footprint as props are. No pool of its own: the tome is hidden, and comes and goes with the
   * interest cut.
   */
  private addSummoning(look: SummoningLook, at: Point): Phaser.GameObjects.Sprite {
    return addProp(this, this.art, look.sheet, at, { animation: look.frame }).sprite;
  }

  /**
   * The wandering merchant's body (FS-9JV5K §F R21): his sheet's idle at his position, sorted by his
   * footprint as a body is, under his stand-in's wash until his own sheet lands; his nameplate,
   * "Wandering Merchant" in the function-NPC ink over his head; and his soft lantern among the
   * floor's fixed lights. Both go when his body does.
   */
  private addMerchant(look: MerchantLook, at: Point): Phaser.GameObjects.Sprite {
    const body = this.add.sprite(0, 0, placeholderTexture("warrior", "down"));
    const name = this.add
      .text(0, 0, "Wandering Merchant", {
        fontFamily: CANVAS_FONT.body,
        fontSize: "12px",
        color: toCss(palette.markerFunction),
        stroke: toCss(palette.markerStroke),
        strokeThickness: 3,
      })
      .setOrigin(0.5, 1)
      .setDepth(MARKER_DEPTH.name);
    const parts: MerchantParts = { name };
    this.merchantParts.set(body, parts);
    this.dressMerchant(body, look);
    this.standMerchant(body, at);
    body.once("destroy", () => {
      name.destroy();
      this.unlightMerchant(parts);
      this.merchantParts.delete(body);
    });
    return body;
  }

  /** His body in `look`: its idle facing the viewer, under the stand-in's wash or none. */
  private dressMerchant(body: Phaser.GameObjects.Sprite, look: MerchantLook): void {
    const anim = new CharacterAnimator(this.art, { sheet: look.sheet }, "se");
    const parts = this.merchantParts.get(body);
    if (parts) parts.anim = anim;
    if (anim.baked) {
      anim.dress(body);
      // he never walks: standing still, his idle is what the animator chooses
      anim.show(body, anim.step({ x: 0, y: 0 }, 0, 0, false));
    }
    if (look.tint === undefined) body.clearTint();
    else body.setTint(look.tint);
    this.placeMerchantName(body);
    this.lightMerchant(body);
  }

  /** His body stood at `at`, his nameplate over his head, his lantern over him. */
  private standMerchant(body: Phaser.GameObjects.Sprite, at: Point): void {
    const parts = this.merchantParts.get(body);
    if (parts) parts.at = at;
    standAt(body, at, 1);
    this.placeMerchantName(body);
    this.lightMerchant(body);
  }

  /**
   * His lantern among the floor's fixed lights, hung at its lit glass by his sheet's crown (R21), hung
   * again as his own sheet lands or he is stood elsewhere.
   */
  private lightMerchant(body: Phaser.GameObjects.Sprite): void {
    const parts = this.merchantParts.get(body);
    const dungeon = this.dungeon;
    if (!parts?.at || !dungeon) return;
    this.unlightMerchant(parts);
    const { at } = parts;
    // the crown is screen px at his drawn size (manifest `crown`), and he stands at size 1
    parts.lantern = merchantLantern(worldToScreen(at.x, at.y), tileHash(Math.round(at.x), Math.round(at.y), 31), parts.anim?.crown);
    dungeon.lights.add("merchant_lantern", parts.lantern, at);
    this.lightNearChunks();
  }

  /** His lantern off the floor's lights, if it is lit. */
  private unlightMerchant(parts: MerchantParts): void {
    if (!parts.lantern) return;
    this.dungeon?.lights.remove([parts.lantern]);
    parts.lantern = undefined;
    this.lightNearChunks();
  }

  /** His nameplate over his sheet's head (its `crown`), as a player's name stands. */
  private placeMerchantName(body: Phaser.GameObjects.Sprite): void {
    const parts = this.merchantParts.get(body);
    if (!parts) return;
    const base = markerBase(body, parts.anim?.crown, false, parts.anim?.artScale ?? 1) ?? body.y;
    parts.name.setPosition(body.x, base - NAME_GAP);
  }

  /**
   * E on the merchant (FS-9JV5K §F R21, R22): his wares panel, on the UI scene, with what he lists
   * now. Never offered to a player out of the delve (Edge States: a spectating player).
   */
  private openWares(): void {
    const merchant = this.merchant.current();
    if (!merchant || this.runEnded || resolved(this.lastGameState?.current_player)) return;
    this.showWares(this.trade.open(merchant));
  }

  /**
   * Each broadcast while the panel is open: what is in reach and in play handed to the trade, whose
   * {@link WaresTrade.follow} says whether the panel shows again or shuts (R22).
   */
  private keepWares(state: ClientGameState): void {
    const me = this.playerPos;
    const inReach = me !== undefined && this.merchant.reach(me) !== null;
    const next = this.trade.follow(this.merchant.current(), inReach, !resolved(state.current_player));
    if (next?.kind === "show") this.showWares(next.wares);
    else if (next?.kind === "close") this.closeWares();
  }

  /** The panel's data to the UI scene, only when it changed. */
  private showWares(wares: ShownWares): void {
    const key = JSON.stringify(wares);
    if (key === this.shownWaresKey) return;
    this.shownWaresKey = key;
    this.ui.wares({ kind: "show", wares });
  }

  /** The wares panel shut, by the player, the menu, his leaving or the run's end: the UI scene takes it down. */
  private closeWares(): void {
    if (!this.trade.openFor) return;
    this.trade.close();
    this.shownWaresKey = "";
    this.ui.wares({ kind: "close" });
  }

  /**
   * E on the Altar of Transferring Light, Send home (FS-544VP §E R28): its pick, on the UI scene, of
   * the finds in the bag now, sending nothing; or, opening nothing, the line for a sending already spent
   * or no find to send. Never offered to a player out of the delve (Edge States).
   */
  private openPick(altarId: string): void {
    const me = this.lastGameState?.current_player;
    if (this.runEnded || resolved(me)) return;
    const opened = this.altarPick.open(altarId, me);
    if (opened.kind === "refused") return this.sayLore(loreForPick(opened.reason));
    this.showPick(opened.pick);
  }

  /**
   * Each broadcast while the pick is open: the altar, the player and whether it stands in their reach
   * and they in play, handed to the pick, whose {@link AltarPick.follow} says whether it shows again or
   * shuts (R29).
   */
  private keepPick(state: ClientGameState): void {
    const open = this.altarPick.openFor;
    if (!open) return;
    const me = this.playerPos;
    const inReach = me !== undefined && this.respites.inReach(open, me);
    const next = this.altarPick.follow(state.transfer_altar, state.current_player, inReach, !resolved(state.current_player));
    if (next?.kind === "show") this.showPick(next.pick);
    else if (next?.kind === "close") this.closePick();
  }

  /** The pick's data to the UI scene, only when it changed. */
  private showPick(pick: ShownPick): void {
    const key = JSON.stringify(pick);
    if (key === this.shownPickKey) return;
    this.shownPickKey = key;
    this.ui.pick({ kind: "show", pick });
  }

  /** The pick shut, by the player, the menu, leaving its reach, the floor's change or the run's end: the UI scene takes it down. */
  private closePick(): void {
    if (!this.altarPick.openFor) return;
    this.altarPick.close();
    this.takeDownPick();
  }

  /** The UI scene told to take the pick down, the run's side already shut. */
  private takeDownPick(): void {
    this.shownPickKey = "";
    this.ui.pick({ kind: "close" });
  }

  /** Send on a find (R29): the one `interact` on the pick's altar naming it, and the pick down; nothing for one it does not list. */
  private sendHome(item: string): void {
    const payload = this.altarPick.send(item);
    if (!payload) return;
    socketManager.sendMessage(ActionType.Interact, payload);
    this.takeDownPick();
  }

  /** Buy on a ware (R23): the `buy` sent, the row Paying… until its reply; nothing while one is in flight. */
  private buyWare(ware: string): void {
    const payload = this.trade.buy(ware);
    if (!payload) return;
    socketManager.sendMessage(ActionType.Buy, payload);
    const merchant = this.merchant.current();
    if (merchant) this.showWares(this.trade.view(merchant));
  }

  /**
   * The `buy` reply (R23): Paying… ends; a success's notice, a refusal's line on the open panel (or a
   * notice once it is shut), and the purse line reads the wallet again.
   */
  private waresAnswered(reply: BuyReply): void {
    const { notice } = this.trade.answer(reply ?? { success: false });
    if (notice) this.showNotification(notice.text, NOTICE_BACKING[notice.tone]);
    this.ui.wares({ kind: "answered" });
    const merchant = this.merchant.current();
    if (this.trade.openFor && merchant) this.showWares(this.trade.view(merchant));
  }

  /**
   * The gear's Drink on a bag antidote (R24) or Restoring Draught (§Change: The Restoring Draught D6):
   * its `use_item`, unless one is still to be answered. What it is drunk as is read from the last
   * state's bag; one not in it is the antidote's, which the server refuses `not_in_bag` anyway.
   */
  private drink(item: string): void {
    const held = this.lastGameState?.current_player?.inventory?.find((i) => i.entity_id === item);
    if (this.drinking.press(item, (held && bagDrink(held)) ?? "antidote"))
      socketManager.sendMessage(ActionType.UseItem, { item_entity_id: item });
  }

  /**
   * The `use_item` reply (R24, D6): a refusal in its words, nothing spent; a success plays the potion
   * shimmer and clears nothing else. An antidote's is in the poison tint's colours (the state's
   * `poisoned_for` going clears the tint); a draught's in the drinker's resource colour, from the
   * pool's kind on the wire (the state's `resource` carries the refill).
   */
  private itemUsed(reply: UseItemReply): void {
    const refusal = drinkRefusal(reply ?? { success: false });
    if (refusal) {
      this.drinking.refused();
      return this.showNotification(refusal, NOTICE_BACKING.refused);
    }
    const look =
      this.drinking.drunk() === "restoring_draught"
        ? restoreLook(this.lastGameState?.current_player?.resource?.kind)
        : ANTIDOTE_LOOK;
    this.shimmers?.playGranted(look, this.playerAnim?.crown);
  }

  /**
   * A sealed floor's seal from this broadcast (FS-5FZ4J §J R51, R53): its pieces, gate and pits,
   * once the floor's cell grid stands; its events as lore lines (FS-310T5 §A R1), the seal named on `arrival`'s
   * first broadcast as on a climb's; the Braziers window's countdown, or else a winch window's
   * (FS-9TR4A §F R42), handed to the HUD only on a change.
   */
  private showSeal(state: ClientGameState, arrival: boolean): void {
    const dungeon = this.dungeon;
    // a secret door's cracks over the wall pieces of its face (FS-5FZ4J §J R51)
    if (dungeon) this.seal.sync(state, dungeon.grid, dungeon.faces);
    // the floor's fountain and the hallowed altar, its candles among the floor's lights (FS-5FZ4J §J R51), and the
    // Altar of Transferring Light, its held light among them (FS-544VP §E R26)
    if (dungeon) this.respites.sync(state);
    // the wandering merchant, his lantern among the floor's lights, and his panel kept to him (FS-9JV5K §F R21, R22)
    if (dungeon) this.merchant.sync(state);
    this.keepWares(state);
    // the pick kept to the Altar of Transferring Light, its reach and the bag (FS-544VP §E R29)
    this.keepPick(state);
    // after a climb's clear, so a new floor's seal line shows (FS-310T5 §A R8)
    for (const line of this.sealWatch.see(state, arrival)) this.sayLore(line);
    // one shared countdown: the Braziers' while it runs, the winch's otherwise
    const seal = this.sealWindow.see(state.seal);
    const winch = this.winchWindow.see(state.barriers);
    if (seal.changed || winch.changed) this.ui.hud({ world: "run", kind: "window", window: seal.view ?? winch.view });
  }

  /**
   * A seal piece or a barrier cell (FS-5FZ4J §J R51): its baked frame at its spot, sorted by its
   * footprint as props are, or laid in the ground band under every body (a pit, a bridge, a plate).
   * A gate piece fades over a player behind it, as the walls do; a seal brazier keeps its flame
   * for when it is lit.
   */
  private addSealPiece(look: SealLook, at: Point, band: SealBand, layer: number): Phaser.GameObjects.Sprite {
    const { sprite, light } = addProp(this, this.art, look.sheet, at, { animation: look.frame, layer });
    // a challenge room's piece is another's look under its cast (FS-9TR4A §F R38), a wall clue the mural's smaller (FS-0CQS4 §G R42)
    if (look.tint !== undefined) sprite.setTint(look.tint);
    if (look.scale !== undefined) sprite.setScale(look.scale);
    if (band === "ground") {
      sprite.setDepth(SEAL_GROUND_DEPTH);
      this.sealGround.add(sprite);
    }
    if (look.occludes) this.occluders.add([sprite]);
    if (light) {
      this.sealLights.set(sprite, light);
      // the flame is held only while its piece is: a piece gone (a key taken) leaves no entry
      sprite.once("destroy", () => this.sealLights.delete(sprite));
    }
    return sprite;
  }

  private standSealPiece(sprite: Phaser.GameObjects.Sprite, at: Point, layer: number): void {
    if (!this.sealGround.has(sprite)) {
      standAt(sprite, at, layer);
      return;
    }
    const s = worldToScreen(at.x, at.y);
    sprite.setPosition(s.x, s.y);
  }

  /**
   * A seal brazier's flame lit or put out (I-5FZ4J-8: its sheet's light burns only while it is
   * lit), or the hallowed altar's candles (only while it is dormant): one of the floor's fixed
   * lights, by its chunk and region, under the floor's cap.
   */
  private glowSealPiece(sprite: Phaser.GameObjects.Sprite, at: Point, on: boolean, kind: FixedLightKind): void {
    if (kind === "transfer_altar") this.holdTransferLight(sprite, at);
    const source = this.sealLights.get(sprite);
    const dungeon = this.dungeon;
    if (!source || !dungeon) return;
    dungeon.lights.remove([source]);
    if (on) dungeon.lights.add(kind, source, at);
    this.lightNearChunks();
  }

  /**
   * The Altar of Transferring Light's held light (FS-544VP §E R26): its pool in transferLight, held
   * once per sprite in place of any light its sheet declares (its stand-in borrows the hallowed
   * altar's sheet, whose candlelight it never burns), so the stand-in and the baked altar light alike.
   */
  private holdTransferLight(sprite: Phaser.GameObjects.Sprite, at: Point): void {
    const held = this.sealLights.get(sprite);
    if (held && this.transferLights.has(held)) return;
    const light = transferAltarLight(worldToScreen(at.x, at.y), tileHash(Math.round(at.x), Math.round(at.y), 17));
    this.transferLights.add(light);
    this.sealLights.set(sprite, light);
    // a sheet that declared no light registered no forgetting of its own
    if (!held) sprite.once("destroy", () => this.sealLights.delete(sprite));
  }

  /**
   * A secret door's cracks over one wall piece of its face (FS-5FZ4J §J R51; I-5FZ4J-8: a decal at
   * the piece's own spot): sorted just over the piece, and fading with it over the player when it is
   * a full-height back piece, as the walls do.
   */
  private addSealDecal(look: SealLook, at: Point, depthAt: Point): Phaser.GameObjects.Sprite {
    const { sprite } = addProp(this, this.art, look.sheet, at, { animation: look.frame });
    sprite.setDepth(worldDepth(depthAt.x, depthAt.y, 2));
    if (look.occludes) this.occluders.add([sprite]);
    return sprite;
  }

  /**
   * A trap's spring (FS-5FZ4J §J R51): its sprung frame, or a gas vent's puff, at full strength;
   * a puff settles back to the vent's faint armed frame once its clip has played.
   */
  private springTrap(sprite: Phaser.GameObjects.Sprite, look: SealLook, settle?: { look: SealLook; alpha: number }): void {
    sprite.setAlpha(1);
    showState(sprite, this.art, look.sheet, look.frame);
    if (!settle) return;
    sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
      if (!sprite.active) return;
      showState(sprite, this.art, settle.look.sheet, settle.look.frame);
      sprite.setAlpha(settle.alpha);
    });
  }

  /**
   * A floor's encounters from this broadcast (FS-4EC7Z §G): its encounter NPCs and their over-head
   * lines, the cage and its key, their events as lore lines (the cage key taken, the pilgrims lost; FS-310T5 §A R1);
   * and the player's own contract (R34): its end said as a notice, its heading line and Contract
   * Settled's status mark handed to the UI scene (it rides `statusMarks`). A taker who died still hears
   * it lost; while they watch a teammate nothing of it is said.
   */
  private showEncounters(state: ClientGameState): void {
    this.encounters.sync(state);
    this.cages.sync(state);
    this.npcLines.sync(state.encounter_npcs ?? [], this.time.now);
    for (const line of this.encounterWatch.see(state)) this.sayLore(line);
    for (const line of this.challengeWatch.see(state)) this.sayLore(line);
    const me = this.watchedPlayerId === undefined ? state.current_player : null;
    for (const notice of this.contractWatch.see(me ? me.contract : null)) this.showNotification(notice.text, NOTICE_BACKING[notice.tone]);
    const line = contractLine(me?.contract);
    if (line !== this.shownContractLine) {
      this.shownContractLine = line;
      this.ui.hud({ world: "run", kind: "contract", line });
    }
  }

  /** One frame of the encounter NPCs: eased and played, and their lines over their heads (FS-4EC7Z §G R29, R30). */
  private stepEncounters(time: number): void {
    this.encounters.step();
    this.npcLines.step(time, (id) => {
      const drawn = this.encounters.drawn(id);
      return drawn && { at: this.encounterBodies.head(drawn.body), shown: drawn.body.visible };
    });
  }

  /** The encounters' group (ADR-0071), once a scene; landed, its NPCs and its hostile humans wear their own looks. */
  private fetchEncounterArt(): void {
    this.onDemand?.fetch(ENCOUNTER_ART.group, () => {
      this.encounters.landed();
      this.monsters?.redress(ENCOUNTER_ART.group);
    });
  }

  /**
   * A floor's hazards from this broadcast (FS-5FZ4J §J R51, R53): its detected traps over its cell
   * grid, and the player's own statuses said as lore lines against the previous broadcast (FS-310T5 §A R1).
   */
  private showHazards(state: ClientGameState): void {
    this.traps.sync(state.traps, this.dungeon?.grid);
    const me = this.watchedPlayerId === undefined ? state.current_player : null;
    for (const line of this.statusWatch.see(me)) this.sayLore(line);
  }

  /**
   * Strews the floor's run dressing once (FS-8RBQY §C.4–§C.5), kept out of everything its
   * broadcast puts on the floor. Never interactive, never in physics; a brazier's flame joins the
   * floor's fixed lights. Nothing for a theme without dressing or without its art.
   */
  private buildDressing(state: ClientGameState): void {
    if (this.dressing) return;
    const look = this.currentFloorLook();
    const dungeon = this.dungeon;
    // a dungeon floor's from its map and what every snapshot carries, never its containers, which
    // interest cuts: so every member strews the same (FS-KE075 §H.47)
    const seen = dungeon ? { ...state, containers: [] } : state;
    const statics = dressingStatics({ ...seen, walls: this.floorWalls }, this.mapWidth, this.mapHeight);
    // a dungeon floor's in its rooms only, at the same density per room area (FS-KE075 §H.47)
    const plan = !look.dressing
      ? []
      : dungeon
        ? planRoomDressing(look.dressing, look.seed, statics, dressingRooms(dungeon.grid, dungeon.quiet))
        : planDressing(look.dressing, look.seed, statics);
    // piece by piece, so each sprite and flame keeps where it stands (FS-9PN7X §C.2, §D.6)
    this.dressing = [];
    for (const piece of plan) {
      const built = addDressing(this, this.art, [piece]);
      this.dressing.push(...built.sprites);
      // on a dungeon floor no room hides it: it is shown by its ground chunk instead (§H.45),
      // unless it has given way to a container
      if (dungeon) {
        const dressed: DressedPiece = { piece, sprites: built.sprites, lights: built.lights, gone: false };
        dungeon.dressed.push(dressed);
        this.standDressing(dungeon, dressed);
      } else this.dressingAt.push(...built.sprites.map((sprite) => ({ sprite, pos: piece.at })));
      this.occluders.add(built.tall);
      built.lights.forEach((light) => this.queueLight("brazier", light, { at: piece.at }));
    }
    for (const c of state.containers ?? []) if (placedKind(c) !== "drop_pile") this.giveWay(c.position);
  }

  /**
   * A dungeon floor's dressing piece shown by its ground chunk and gated by the floor's fog
   * (FS-KE075 §H.45, FS-SRA9J §C.14), hidden for good once it has given way to a container.
   */
  private standDressing(dungeon: DungeonFloor, dressed: DressedPiece): void {
    const at = dressed.piece.at;
    for (const sprite of dressed.sprites) {
      const part = {
        setVisible: (visible: boolean) => sprite.setVisible(visible && !dressed.gone),
        setTint: (tint: number) => sprite.setTint(tint),
        clearTint: () => sprite.clearTint(),
      };
      dungeon.chunks.add(dungeon.fog?.gate(part, at) ?? part, worldToScreen(at.x, at.y));
    }
  }

  /**
   * A dungeon floor's dressing gives way to a container seen standing by it (FS-KE075 §H.47): its
   * sprites hidden for the rest of the floor, its flame taken off the floor's lights. A container
   * never moves, so every member who sees it ends with the same dressing.
   */
  private giveWay(at: Point): void {
    const dungeon = this.dungeon;
    if (!dungeon) return;
    for (const dressed of dungeon.dressed) {
      if (dressed.gone || !dressingStandsBy(dressed.piece, at)) continue;
      dressed.gone = true;
      for (const sprite of dressed.sprites) sprite.setVisible(false);
      this.dressing = this.dressing?.filter((sprite) => !dressed.sprites.includes(sprite));
      const flames = new Set(dressed.lights);
      this.pendingLights = this.pendingLights.filter((l) => !flames.has(l.light.source));
      dungeon.lights.remove(flames);
      this.stampedLights = dungeon.lights.lit.size;
    }
  }

  /**
   * A faint amber pool under a chest, sack or switch, so it reads as itself under the tower's dark
   * ambient (FS-8RBQY §B.7), budgeted like any fixed light. Only for a theme that wants one, and
   * only over baked art: the placeholder textures carry their own amber.
   */
  private poolInteractable(at: Point): void {
    if (!this.worldLook.interactablePools || !this.art?.available) return;
    const s = worldToScreen(at.x, at.y);
    const seed = tileHash(Math.round(at.x), Math.round(at.y), 23);
    this.queueLight("interactable", interactablePool({ x: s.x, y: s.y - 12 }, seed), { at });
  }

  /**
   * Holds a fixed light for the floor's budget; nothing reaches the light-map until `stampLights`.
   * `where` names the building it belongs to, or the world point it stands on (FS-9PN7X §D.6).
   */
  private queueLight(kind: FixedLightKind, source: LightSource, where: LightRoom = {}): void {
    this.pendingLights.push({ kind, at: { x: source.x, y: source.y }, light: { source, ...where } });
  }

  /**
   * Stamps the fixed lights waiting since the last broadcast, within the floor's budget of
   * {@link FIXED_LIGHT_CAP}: slits drop first, then braziers, then sconces, and the stairs pool
   * never (FS-8RBQY §C.6). Once per floor build in practice: the light-map is never rebuilt.
   * Not before `floor` is built from its map: a light queued from a snapshot that came first (a
   * container's pool) waits for the floor's chunks and fog, or its buildings (FS-KE075 §H.41).
   */
  private stampLights(floor: number | undefined): void {
    if (this.pendingLights.length === 0 || this.builtFloor === undefined || this.builtFloor !== floor) return;
    const dungeon = this.dungeon;
    if (dungeon) {
      // a dungeon floor's every fixed light waits in its chunk; those near the camera are lit
      // within the cap (FS-KE075 §H.45)
      // the region each lights: where it stands, or the nearest walkable cell to the wall it hangs on
      for (const l of this.pendingLights) dungeon.lights.add(l.kind, l.light.source, l.light.at);
      this.pendingLights = [];
      this.lightNearChunks();
      return;
    }
    const kept = budgetLights(this.pendingLights, FIXED_LIGHT_CAP - this.stampedLights);
    for (const { light: { source, room, at } } of kept) {
      // a light standing in a building is that building's, by the same inside test (§A.2)
      const own = room ?? (at && buildingAt(at, this.buildings)?.id);
      if (!own) {
        this.addHallLight(source, at);
        continue;
      }
      this.roomLights.push({ room: own, source, intensity: source.intensity, hung: room !== undefined });
      // its flame's halo, like its pool, is in sight only from inside
      this.lightMap?.add(source, () => this.view?.building?.id === own);
    }
    this.stampedLights += kept.length;
    this.pendingLights = [];
    this.showLights();
  }

  /**
   * A light of the halls, at a footprint or (a perimeter slit) at none: its pool and halo go dark
   * while the player is in a room it is not in, and come back in the halls, as the hub's street
   * lights do (the owner's addition 1: inside a building, everything outside goes dark).
   */
  private addHallLight(source: LightSource, at?: Point): void {
    this.hallLights.push({ source, intensity: source.intensity, at });
    this.lightMap?.add(source, () => this.inSight(at));
  }

  /** Whether what stands at `at` (or, at none, outside every room) is in the player's sight. */
  private inSight(at?: Point): boolean {
    return at ? !this.view?.hidden(at) : !this.view?.building;
  }

  /**
   * The fixed lights for the player's room (FS-9PN7X §D.6): each building's own lights are lit only
   * while the player is inside it, as the hub's interiors are, and every light outside the player's
   * room goes dark (the owner's addition 1). The pool goes dark and the halo's gate closes.
   */
  private showLights(): void {
    const inside = this.view?.building?.id;
    for (const l of this.roomLights) l.source.intensity = l.room === inside ? l.intensity : 0;
    for (const l of this.hallLights) l.source.intensity = this.inSight(l.at) ? l.intensity : 0;
  }

  /**
   * The map floor. The map is a diamond on the projection: its floor keeps its
   * world-coordinate drawing on a plane that carries the projection, and the
   * corners beyond the diamond are the camera's dark background (FS-2325V §A.7).
   * The old out-of-map hull decoration is gone with the corners it filled.
   */
  private createMapBackground(): void {
    // neutral dark stone, flagged on the world grid: the floor without its baked art (FS-8RBQY §B.8)
    const stone = this.add.graphics();
    stone.fillStyle(palette.fallbackStone, 1);
    stone.lineStyle(1, palette.fallbackStoneJoint, 1);
    const grid = this.dungeon?.grid;
    if (grid) {
      // a dungeon floor's under its walkable cells only: a wall cell and the void stay the
      // background's darkest ink (FS-KE075 §H.44, FS-XK2B6 §E)
      const c = grid.cell;
      for (let cy = 0; cy < grid.rows; cy++)
        for (let cx = 0; cx < grid.cols; cx++) {
          if (!grid.hasGround({ x: (cx + 0.5) * c, y: (cy + 0.5) * c })) continue;
          stone.fillRect(cx * c, cy * c, c, c);
          for (let t = 0; t <= c; t += WORLD_PX_PER_TILE) {
            stone.lineBetween(cx * c + t, cy * c, cx * c + t, (cy + 1) * c);
            stone.lineBetween(cx * c, cy * c + t, (cx + 1) * c, cy * c + t);
          }
        }
    } else {
      stone.fillRect(0, 0, this.mapWidth, this.mapHeight);
      for (let x = 0; x <= this.mapWidth; x += WORLD_PX_PER_TILE) stone.lineBetween(x, 0, x, this.mapHeight);
      for (let y = 0; y <= this.mapHeight; y += WORLD_PX_PER_TILE) stone.lineBetween(0, y, this.mapWidth, y);
    }

    const plane = addWorldPlane(this);
    plane.root.setDepth(-1);
    plane.surface.add(stone);
    this.groundPlane = plane;
    this.outsideObjects.push(stone);
  }

  /**
   * Whether the player stands in the world: drawn, alive, and not watching a teammate. While they
   * do not (dead, escaped, spectating) no building is theirs (edge state: player gone).
   */
  private present(): boolean {
    return !!this.player?.visible && !this.watchedPlayerId && !isDead(this.lastGameState?.current_player);
  }

  /**
   * The teammate a resolved player watches, drawn: their sprite and drawn position. The view is theirs while
   * one is (the owner, 「觀看時應該會跟被觀看的人一模壹樣的視野狀態」, 2026-11-14; FS-QPDKN § Change: The party
   * death flow and the spectate switcher): their room, their torch, their occluders' fade. None before WATCH,
   * or before their figure is drawn.
   */
  private watchedFigure(): { sprite: Phaser.Physics.Arcade.Sprite; at: Point } | undefined {
    const id = this.watchedPlayerId;
    if (id === undefined) return undefined;
    const sprite = this.otherPlayers.get(id);
    const at = this.otherPlayersPos.get(id);
    return sprite && at ? { sprite, at } : undefined;
  }

  /**
   * Where the inside test is taken (FS-9PN7X §A.2): the player's drawn position; while they watch a
   * teammate, the watched teammate's, into their room as out of it (the owner, 2026-11-14). None before
   * the player is drawn, or once they have escaped or while they lie dead and watch nobody (edge state:
   * player gone). With none, no building is the player's: the blackout is off and only the hide rule's
   * indoors half applies.
   */
  private eye(): Point | undefined {
    return this.present() ? this.playerPos : this.watchedFigure()?.at;
  }

  /**
   * Who to silhouette behind a room (§E.2: the player only): the player while they stand in the world,
   * the watched teammate while they watch one, as that teammate's own view does.
   */
  private figure(): Figure | undefined {
    const self = this.present() ? this.player : this.watchedFigure()?.sprite;
    if (!self) return undefined;
    // a layered figure is silhouetted whole (FS-4X983 R20)
    const head = this.heads.get(self === this.player ? OWN_BODY : (this.watchedPlayerId ?? ""));
    return { body: self, ...(head?.visible ? { head } : {}), bounds: self.getBounds(), depth: self.depth };
  }

  /** The building the player stands in, by the one inside test (FS-9PN7X §A.2); none outside. */
  private get currentBuilding(): Building | undefined {
    const id = this.view?.building?.id;
    return id === undefined ? undefined : this.buildings.find((b) => b.id === id);
  }

  /** Whether a roof still on (a house the player is not inside) stands over this world point. */
  private underRoof(at: Point): boolean {
    if (!this.worldLook.roofs) return false;
    const mine = this.currentBuilding;
    return this.buildings.some((b) => b !== mine && insideHouse(at, b));
  }

  /**
   * Which building the player stands in, and what that changes, all in the frame the inside test
   * does (FS-9PN7X §A.4): the building swaps to its interior look, the lights follow it, and
   * everything outside it goes dark (§D), in every world theme; the silhouette while a room covers
   * the player (§E). Then the doors and the one hide rule for the frame (§C).
   */
  private checkBuildingStatus(): void {
    this.view?.locate(this.eye());
    this.showDoors();
    this.hideWhatIsElsewhere();
    // an escape door seen this frame, unlocked, plays its unlock (FS-36KZS §G R39)
    this.showEscapeDoors();
    // the hide rule is the frame's last word on the bodies: the heads follow them once, then the
    // blackout and the silhouette copy both as they stand this frame (FS-4X983 R20)
    this.followHeads();
    this.view?.draw(this.figure());
  }

  /**
   * What hides by footprint with the player's room (FS-9PN7X §C.1): the halls' walls, an exterior
   * house's roof (lifted over its own house, outside every other), and the outer wall, which stands
   * outside every room. Hidden, not left to the blackout, since tall pieces just outside the room
   * reach up into its hole.
   */
  private sceneryByFootprint(): Scenery[] {
    const scenery: Scenery[] = this.buildings.map(({ roof }) => ({ parts: roof }));
    this.walls.forEach(({ pieces, pos }) => {
      if (pos) scenery.push({ parts: pieces, at: pos });
    });
    if (this.perimeter) scenery.push({ parts: this.perimeter });
    return scenery;
  }

  /**
   * Whatever stands on the floor besides the rooms' walls, for the blackout's mask (FS-9PN7X §D):
   * the player and teammates, body and legs; monsters; containers and drop piles, the escape door,
   * switches, stairs and run dressing; the doors in the rooms' walls; projectiles and world
   * effects. Plates and bars stand over the dark, so none are here. A trail is a line on the
   * floor, already inside the floor's px, so it is not either.
   */
  private *occupants(): Iterable<Occupant> {
    // a layered figure's head with its body (FS-4X983 R20)
    const withHead = (id: string, parts: Stamp[]): Stamp[] => {
      const head = this.heads.get(id);
      return head ? [...parts, head] : parts;
    };
    if (this.player && this.playerPos) {
      const parts: Stamp[] = [this.player];
      if (this.playerLegs) parts.push(this.playerLegs);
      yield { parts: withHead(OWN_BODY, parts), at: this.playerPos };
    }
    for (const [id, sprite] of this.otherPlayers) {
      const at = this.otherPlayersPos.get(id);
      const legs = this.otherPlayersLegs.get(id);
      if (at) yield { parts: withHead(id, legs ? [sprite, legs] : [sprite]), at };
    }
    // the roster's and the runtime's objects are this scene's Phaser objects: its stage made them
    for (const m of this.monsters?.standing() ?? []) yield m as unknown as Occupant;
    for (const h of this.hounds?.standing() ?? []) yield h as unknown as Occupant;
    for (const { sprite, pos } of [
      ...this.chests.values(),
      ...this.escapeDoors.values(),
      ...this.switches.values(),
      ...this.stairs.placed(),
      ...this.stairsDown.placed(),
      ...this.summoning.placed(),
      ...this.seal.placed(),
      ...this.respites.placed(),
      ...this.wayOut.placed(),
      ...this.merchant.placed(),
      ...this.encounters.placed(),
      ...this.cages.placed(),
      ...this.traps.placed(),
      ...this.dressingAt,
    ])
      yield { parts: [sprite], at: pos };
    for (const { sprite, slab, pos } of this.serverDoors.values())
      yield { parts: [...(sprite ? [sprite] : []), ...(slab ? [slab.plane.root] : [])], at: pos };
    yield* this.projectiles?.standing() ?? [];
    for (const fx of this.fx?.standing() ?? []) yield fx as unknown as Occupant;
  }

  /**
   * What covers the player from outside beside the rooms' own pieces (FS-9PN7X §E.1): each room
   * door, open or shut, and an exterior house's roof.
   */
  private coverBesideRooms(): Cover[] {
    const cover = [...this.roofCover];
    this.serverDoors.forEach(({ sprite, inRoom }) => {
      if (inRoom && sprite) cover.push(coverOf(sprite));
    });
    return cover;
  }

  /**
   * The doors for where the player is, each frame, since a door opens and shuts on its own
   * (FS-9PN7X §B.5 amended 2026-11-03, §C.1): from the halls every door shows its own state, open
   * or shut; inside a room, its own doors show their frames (a door in a wall two rooms share is in
   * both) and every other door hides.
   */
  private showDoors(): void {
    const mine = this.view?.building;
    this.serverDoors.forEach((door) => {
      const shown = mine ? insideHouse(door.pos, mine) : true;
      door.sprite?.setVisible(shown);
      door.slab?.plane.root.setVisible(shown);
    });
  }

  /**
   * The one hide rule (FS-9PN7X §C.1): whatever stands in a building the player is not in, or out
   * of the building the player is in, is hidden, read each frame from where it is drawn. Monsters,
   * teammates (the party too, §C.4), containers and drop piles, the escape door and switch,
   * stairs, run dressing, projectiles, burning trails and world effects. The plates and bars over
   * monsters and teammates stand over the blackout, so they are hidden here, never left to it
   * (§C.2). The player is never hidden: their building is picked by the same rule (§C.3).
   *
   * On a dungeon floor the fog hides too (FS-SRA9J): monsters and drop piles by its monster rule
   * (§D.15, §D.16), a hidden monster no target (§D.17); everything else that stands in an
   * unexplored region (§C.8, §C.14). Teammates never (§D.18).
   */
  private hideWhatIsElsewhere(): void {
    const hiddenAt = (at: Point) => this.view?.hidden(at) ?? false;
    /** Out of sight: elsewhere by the blackout's rule, or in an unexplored region. */
    const unseen = (at: Point) => hiddenAt(at) || this.unexplored(at);

    this.otherPlayers.forEach((sprite, playerId) => {
      const pos = this.otherPlayersPos.get(playerId);
      if (!pos) return;
      const shown = !hiddenAt(pos);
      sprite.setVisible(shown);
      this.otherPlayersLegs.get(playerId)?.setVisible(shown);
      this.teammateHealthBars.get(playerId)?.graphics.setVisible(shown);
      // shown, the name keeps what the hover said this frame
      if (!shown) {
        this.otherPlayersNameTexts.get(playerId)?.setVisible(false);
        this.otherPlayersTitles.get(playerId)?.setVisible(false);
      }
    });
    this.monsters?.hideWhere((at) => hiddenAt(at) || this.fogHides(at));
    // a hound is a body that moves, hidden as a monster is (FS-X2CMM R47)
    this.hounds?.hideWhere((at) => hiddenAt(at) || this.fogHides(at));

    for (const { sprite, pos, pile } of this.chests.values())
      sprite.setVisible(!hiddenAt(pos) && !(pile ? this.fogHides(pos) : this.unexplored(pos)));
    const placed = [
      ...this.escapeDoors.values(),
      ...this.switches.values(),
      ...this.stairs.placed(),
      ...this.stairsDown.placed(),
      ...this.summoning.placed(),
      ...this.seal.placed(),
      ...this.respites.placed(),
      ...this.wayOut.placed(),
      ...this.merchant.placed(),
      ...this.cages.placed(),
      ...this.traps.placed(),
      ...this.dressingAt,
    ];
    for (const { sprite, pos } of placed) sprite.setVisible(!unseen(pos));
    // encounter NPCs are bodies that move, hidden as monsters are, their plates with them (FS-4EC7Z §G R29)
    for (const { sprite, pos } of this.encounters.placed()) {
      sprite.setVisible(!hiddenAt(pos) && !this.fogHides(pos));
      this.encounterBodies.show(sprite);
    }
    // the merchant's nameplate over the dark goes with his body, never left to the blackout (§C.2)
    for (const { sprite } of this.merchant.placed()) this.merchantParts.get(sprite)?.name.setVisible(sprite.visible);
    for (const { bed, glow, trail } of this.trails.placed()) {
      // a trail is a line on the floor: hidden once neither end is in sight
      const shown = !unseen(trail.from) || !unseen(trail.to);
      bed.setVisible(shown);
      glow.setVisible(shown);
    }
    this.projectiles?.hideWhere(unseen);
    this.fx?.hideWhere(unseen);
    // the book's world effects lie where they were set down, hidden as a fixed thing is (FS-X2CMM R47)
    this.bookEffects.hideWhere(unseen);
  }

  private createUI(): void {
    // the minimap's mode this browser kept, for this run's floors (FS-1SEF0 §A.4)
    this.minimapMode = readMinimapMode(this.minimapStore);
    this.dungeon?.minimap?.setMode(this.minimapMode);
    // a developer aid, left out of production builds
    if (showsPositionReadout()) this.createPositionReadout();

    // Escaped players count (top-right), last in the column (FS-56CKV §B.9)
    const corner = anchorAt(TOP_RIGHT_EDGE);
    this.escapedCountText = this.add.text(
      corner.x,
      corner.y,
      "Escaped: 0",
      {
        fontFamily: CANVAS_FONT.body,
        fontSize: TOP_RIGHT_LINE.fontSize,
        color: toCss(palette.frameBright),
        backgroundColor: toCss(palette.hudPanel),
        padding: { ...TOP_RIGHT_LINE.padding },
      },
    );
    this.escapedCountText.setOrigin(1, 0); // right-aligned
    this.escapedCountText.setScrollFactor(0);
    this.escapedCountText.setDepth(1000);

    // The party's floor (FS-F6F88 req 29): neutral HUD, under the minimap (FS-56CKV §B.9)
    this.floorText = this.add.text(
      corner.x,
      corner.y,
      "",
      {
        fontFamily: CANVAS_FONT.body,
        fontSize: TOP_RIGHT_LINE.fontSize,
        color: toCss(palette.hudText),
        backgroundColor: toCss(palette.hudPanel),
        padding: { ...TOP_RIGHT_LINE.padding },
      },
    );
    this.floorText.setOrigin(1, 0);
    this.floorText.setScrollFactor(0);
    this.floorText.setDepth(1000);
    this.floorText.setVisible(false);
    this.placeTopRightColumn();

    // The target frame (FS-48CTQ §C, §E.14): top centre, hidden until a frame floor names a monster
    this.targetFrame = new TargetFrame(
      {
        text: (content, style) => this.add.text(0, 0, content, style),
        graphics: () => this.add.graphics(),
      },
      () => viewport.centerX,
      () => viewport.renderScale,
    );
  }

  /**
   * The target frame, once a frame (FS-48CTQ §C.5): the hovered monster, else an engaged boss
   * (§D.10, read against the run's players, this client's among them), else the last-hit one, of
   * those shown and living; nothing on an `overhead` floor. Hidden while the floor veil holds the top
   * centre (§E.16); no longer while spectating (FS-QPDKN § Change: The party death flow and the spectate
   * switcher, R164). Run after the frame's hide rule, which says what
   * is shown.
   */
  private updateTargetFrame(deltaMs: number): void {
    if (!this.targetFrame) return;
    let target = null;
    if (this.markers === "frame" && this.monsters) {
      const shown = this.monsters.targetable();
      const { current_player, other_players = [] } = this.lastGameState ?? {};
      const members = current_player ? [current_player, ...other_players] : other_players;
      target = pickTarget({
        shown,
        hovered: this.monsters.hoveredId,
        engagedBoss: this.bosses.observe(this.lastGameState?.monsters ?? [], members, shown),
        lastHit: this.lastHit.current(this.time.now),
      });
    }
    // nothing holds the top centre while spectating any more: the switcher stands over the bottom row
    // (FS-QPDKN § Change: The party death flow and the spectate switcher, R164)
    const covered = this.arrivalCard.up;
    this.targetFrame.update(deltaMs, target, covered);
    // the map name and the readout give way to the frame where they meet (FS-56CKV §Change: Map
    // name, E7); inside the map, normal or enlarged, it never reaches them today (F4)
    const covers = [this.targetFrame.shownRect()];
    this.dungeon?.mapName?.giveWay(covers);
    this.readoutCovers = covers;
    this.showReadout();
  }

  /**
   * The dev position readout (FS-56CKV §C): the player's x/y, refreshed every frame; small and dim
   * with no backing, over the minimap's layers. `placeTopRightColumn` stands it, with the column.
   */
  private createPositionReadout(): void {
    const posText = this.add.text(0, 0, "", {
      fontFamily: CANVAS_FONT.body,
      fontSize: POSITION_READOUT.fontSize,
      color: toCss(POSITION_READOUT.colour),
      backgroundColor: rgba(POSITION_READOUT.plate, POSITION_READOUT.plateAlpha),
      padding: { ...POSITION_READOUT.padding },
    });
    posText.setScrollFactor(0);
    posText.setDepth(POSITION_READOUT.depth);
    this.positionReadout = posText;

    // 每幀更新座標 — scene events outlive a shutdown, so the listener goes with it
    const showPosition = () => {
      if (!this.player) {
        posText.setText("Awaiting the deep...");
        return;
      }
      const pos = this.playerPos ?? { x: 0, y: 0 };
      const at = `X: ${Math.round(pos.x)} Y: ${Math.round(pos.y)}`;
      // a tower floor is all indoors, so it says neither (FS-8RBQY §B.3)
      if (!this.worldLook.indoorLabel) posText.setText(at);
      else posText.setText(`${at} | ${this.currentBuilding ? "Indoor" : "Outdoor"}`);
    };
    this.events.on("update", showPosition);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off("update", showPosition));
  }

  /**
   * Every layered figure's head onto its body (FS-4X983 R19, R20), once the frame has done all it
   * does to the bodies: the clip, the lift, the tumble, a hit's flash, the hide rule. Once a frame,
   * from {@link checkBuildingStatus}, before the building view copies them: so the head is drawn,
   * stamped and silhouetted exactly as its body is.
   */
  private followHeads(): void {
    if (this.player && this.playerAnim?.baked) {
      const head = this.heads.get(OWN_BODY);
      if (head) this.playerAnim.follow(this.player, head);
    }
    for (const [id, sprite] of this.otherPlayers) {
      const anim = this.otherPlayersAnim.get(id);
      const head = this.heads.get(id);
      if (anim?.baked && head) anim.follow(sprite, head);
    }
  }

  /**
   * The run's lighting (FS-2325V §C.7–§C.10): the light-map, lit by the barrow's
   * dark ambient, every declared light source in view and the player's torch; the
   * static vignette and dust above it. Presentation only: it reads and writes no
   * game state, and removing it changes nothing about how the game plays.
   */
  private createAtmosphere(): void {
    this.lightMap = new LightMap(this, this.dungeon?.fog ? FOG_FLOOR_AMBIENT : this.floorAmbient());
    buildAtmosphere(this);
    // world effects over the baked fx sheets, lighting through the light-map (FS-KYPQ9 §B, §C)
    this.fx = new EffectsRuntime(this, this.art, this.lightMap);
    this.stunTells = new StunTells(this.fx);
    this.hits = new HitFeedback(this);
    this.shimmers = new ShimmerFx(this, this.art, this.lightMap);
    this.auras = new Auras(this, this.art, { reducedMotion: prefersReducedMotion() });
    this.projectiles = new ProjectileFlights(this, this.art, this.fx, projectileFlightOf);
  }

  /**
   * A notification said in passing, at the top centre on its tone's backing (a colour value), held a
   * moment then faded. The UI scene draws it, over the interface, and takes it down as the run leaves
   * (FS-TQZ5J A2 R33, R34). One naming a gem carries its glinting icon (FS-T60CR §F R28).
   */
  private showNotification(message: string, backing: number, gem?: Gem): void {
    this.ui.notice(gem ? { text: message, look: { world: "run", backing }, gem } : { text: message, look: { world: "run", backing } });
  }

  /**
   * This player's level and experience bar, and the cue when the level rises (FS-BDA7X req 42,
   * 43). The level also feeds the item views' "Requires level N" hints (req 45).
   */
  private showProgress(player: PlayerState): void {
    const progress = progressOf(player);
    this.characterLevel = progress?.level;
    this.ui.gear({ kind: "level", level: this.characterLevel });
    if (!progress) return;
    // the UI scene's, at the top of the run's top-left stack (FS-TQZ5J § Change: Batch 5, R68, R69)
    this.ui.hud({ world: "run", kind: "progress", progress });
  }

  /**
   * This player's Health and class resource bars (FS-8AY7S req 20–25) and the ability bar (FS-Q18Q3 §E, §G,
   * R40), on every state and as the ability's lockout or hold starts or ends: up while they are in the
   * delve, held as they were once they are out of it, every square greyed (FS-QPDKN § Change: The party
   * death flow and the spectate switcher, R168; FS-Q18Q3 R30), and never before their first state.
   */
  private showOwnHud(): void {
    const state = this.lastGameState;
    if (!state) return;
    // out of the delve they stay, held as the state that showed it drew them (R168): the player's own,
    // whoever they watch
    const own = runOwnHud(state, this.heldHud, {
      world: "run",
      lockedOut: this.combat.lockedOut,
      aiming: this.combat.aiming,
    });
    if (!this.heldHud && state.current_player && resolved(state.current_player)) this.heldHud = own;
    // the UI scene's: the bars under the level bar, the ability bar over it (FS-TQZ5J § Change: Batch 5,
    // R68, R69; FS-Q18Q3 R41)
    this.ui.hud({ world: "run", kind: "bars", bars: own.bars });
    this.ui.hud({ world: "run", kind: "bar", bar: own.bar });
    // the Blessing's mark beside the own health bar, while it holds (FS-5FZ4J §J R55)
    this.ui.hud({ world: "run", kind: "statusMarks", marks: statusMarks(state) });
    // the roll cooldown pip beside the ability bar, swept from roll_cooldown (FS-7P736 R16)
    this.ui.hud({ world: "run", kind: "roll", roll: rollPipView(state) });
    // the controls badge stands while the bar is live, so it goes at a death though the bar is held
    // (FS-84N1G R4; FS-Q18Q3 R42): told on each change
    const live = own.bar !== null && this.heldHud === undefined;
    if (live === this.barLive) return;
    this.barLive = live;
    this.ui.abilityBar(live);
  }

  /**
   * Whether this player's movement keys send `move`: not once they are out of the delve
   * (FS-77AB6 req 17), and not while they watch through a teammate's eyes (FS-QPDKN §Edge
   * States "Spectating": the camera target is not the player), and not once the run has ended: its
   * end moves the player's record to the town, so a stride sent after it walks the town body
   * (reported 2026-11-12).
   */
  private canSendMove(): boolean {
    return (
      !this.uiOwnsScreen &&
      !this.runEnded &&
      !resolved(this.lastGameState?.current_player) &&
      this.watchedPlayerId === undefined
    );
  }

  /**
   * What a resolved player sees (FS-QPDKN req 1–6, 11): the card while a teammate is still in
   * the delve and Watch has not been pressed; the watched player's view once it has. State keeps
   * rendering behind both. Once `end_game` has arrived, neither again.
   */
  private syncResolvedView(state: ClientGameState): void {
    if (this.runEnded) return;
    // an escaped player may leave the run, whether they watch or not (FS-GV8WN R25); once seen
    // escaped they stay so, even when the broadcast stops sending their own state
    if (state.current_player?.escape === true) this.canLeave = true;
    if (resolved(state.current_player) && state.current_player?.escape !== true) this.fell = true;
    this.syncRow();
    if (this.watchedPlayerId !== undefined) {
      this.followWatched(state);
      return;
    }
    const view = resolvedView(state);
    // in play again (a reconnect's first state), or nobody left to watch: the end is coming
    if (!view) this.takeDownCard();
    else if (view.kind === "escaped") this.offerWatch();
    // the record first: the card stands only while the record is not up, so its first close brings it
    // (FS-QPDKN § Change: The party death flow and the spectate switcher, R151, R152); with no record yet,
    // at once (R155)
    else if (!this.resolvedCard && !this.record?.open) {
      this.showResolvedCard(view);
      this.endPopsUp();
    }
  }

  /** The dead player's card, or the escaped player's Watch button: whichever is up goes down. */
  private takeDownCard(): void {
    this.canWatch = false;
    this.syncRow();
    if (!this.resolvedCard) return;
    this.resolvedCard.destroy();
    this.resolvedCard = undefined;
    // the card's leave button went down with it
    this.leaveButton = undefined;
  }

  /**
   * The escaped player's view while a teammate is still in play (req 3, amended 2026-11-02): no
   * card, a Watch the delve button in the bottom-centre row, in the HUD band. The camera stays on
   * their own (hidden) body until it is pressed (req 4). As it is first offered, the moved windows
   * step aside, silently, so their grounds take no press meant for WATCH or LEAVE, as at the end's
   * popup (FS-TQZ5J § Change: Phase 3, R58), and the party panel, shut in the party store as R47 shuts it
   * at the end, outside any player action, so silently (FS-84N1G R21); `dialog_open` waits for the end.
   */
  private offerWatch(): void {
    if (this.resolvedKind !== "escaped") {
      usePartyStore.getState().closePanel();
      this.ui.endPopped();
    }
    this.resolvedKind = "escaped";
    this.canWatch = true;
    this.syncRow();
  }

  /**
   * The card, the switcher and the card's leave button go down together, the row by `syncRow`: `end_game`
   * (req 6, 12) carries the last word.
   */
  private takeDownResolvedView(): void {
    this.takeDownCard();
    this.switcher?.piece.destroy();
    this.switcher = undefined;
    this.leaveButton?.destroy();
    this.leaveButton = undefined;
    this.resolvedKind = undefined;
  }

  /**
   * The resolved player's card (req 1–5): a dark vellum panel with a brass hairline over the
   * run view, its copy by how they resolved, and the buttons under it. No backdrop: the delve
   * goes on behind it, visibly. The camera stays where it is until a button says otherwise.
   */
  private showResolvedCard(card: Extract<ResolvedView, { kind: "dead" }>): void {
    const cardW = 420;
    const cardH = 200;
    const panel = this.add.graphics();
    panel.fillStyle(palette.ink, 0.92);
    panel.fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 10);
    panel.lineStyle(1, palette.frame, 0.6);
    panel.strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 10);

    const title = this.add
      .text(0, -62, card.title, {
        fontFamily: CANVAS_FONT.body,
        fontSize: "26px",
        color: toCss(palette.hudText),
        letterSpacing: 2,
      })
      .setOrigin(0.5);
    const body = this.add
      .text(0, -22, card.body, {
        fontFamily: CANVAS_FONT.body,
        fontSize: "14px",
        color: toCss(palette.hudLabel),
        align: "center",
        wordWrap: { width: cardW - 48 },
      })
      .setOrigin(0.5);

    // one row of buttons, centred: Watch and Leave (req 2)
    const buttons: ButtonSpec[] = [this.watchSpec, this.leaveSpec];
    // centred on the card, the row's gap apart (FS-TQZ5J § Change: Batch 6, R124)
    const widths = buttons.map((button) => this.buttonWidth(button));
    const lefts = centredLefts(widths, 0);
    const made = buttons.map((button, i) => this.cardButton(button, lefts[i] + widths[i] / 2, widths[i]));

    this.resolvedKind = card.kind;
    this.resolvedCardView = card;
    this.resolvedCard = this.add
      .container(viewport.centerX, viewport.centerY, [panel, title, body, ...made.flatMap((b) => b.parts)])
      .setScrollFactor(0)
      .setDepth(RESOLVED_CARD_DEPTH);
    // hit areas live outside containers so pointer events work reliably; they go with the card
    const hits = made.map((b) => b.hit);
    this.resolvedCard.once("destroy", () => hits.forEach((hit) => hit.destroy()));
    const leaveAt = buttons.indexOf(this.leaveSpec);
    this.leaveButton = leaveAt < 0 ? undefined : made[leaveAt];
    this.leaveButton?.setEnabled(!this.leavePending);
  }

  /**
   * A card button: its face and label for the card's container, and its hit area for the scene.
   * Buttons sit in one row under the card's copy, this one centred `x` across from the card's centre.
   */
  private cardButton(button: ButtonSpec, x: number, width: number): WorldButton {
    const y = 50;
    return this.worldButton(button, { x, y }, { x: viewport.centerX, y: viewport.centerY }, RESOLVED_CARD_DEPTH + 1, width);
  }

  /** A button's width: its label's as drawn, plus its padding each side (FS-TQZ5J § Change: Batch 6, R122). */
  private buttonWidth(button: ButtonSpec): number {
    const probe = this.add.text(0, 0, button.label, this.buttonLabelStyle());
    const width = buttonWidth(probe.width);
    probe.destroy();
    return width;
  }

  private buttonLabelStyle(): Phaser.Types.GameObjects.Text.TextStyle {
    return { fontFamily: CANVAS_FONT.body, color: toCss(palette.ink), ...BUTTON_LABEL };
  }

  /**
   * A button in the world's amber (it can be acted on), bright on hover, dimmed while it cannot be
   * pressed: its face and label at `at`, drawn relative to `origin` (the container they will go
   * in, or the screen), and its hit area at the same place on the screen, at `hitDepth`.
   */
  private worldButton(
    button: ButtonSpec,
    at: { x: number; y: number },
    origin: { x: number; y: number },
    hitDepth: number,
    width: number,
  ): WorldButton {
    const face = this.add.graphics();
    let enabled = true;
    const paint = (fill: number) => {
      face.clear();
      face.fillStyle(fill, 1);
      face.fillRoundedRect(at.x - width / 2, at.y - BUTTON_H / 2, width, BUTTON_H, 6);
    };
    const rest = () => paint(enabled ? palette.interactable : palette.hudLabel);
    rest();
    const label = this.add.text(at.x, at.y, button.label, this.buttonLabelStyle()).setOrigin(0.5);
    const hit = this.add
      .rectangle(origin.x + at.x, origin.y + at.y, width, BUTTON_H, palette.inkDeep, 0)
      .setInteractive()
      .setScrollFactor(0)
      .setDepth(hitDepth)
      .setName(button.name);
    // the menus' sounds, on the UI scene's one player (FS-WDM0X § Pass 2b E4–E6)
    hit.on("pointerover", () => {
      if (!enabled) return;
      paint(palette.interactableBright);
      this.ui.play("menu_hover");
    });
    hit.on("pointerout", rest);
    hit.on("pointerdown", () => {
      if (!enabled) return this.ui.play("menu_error");
      // before the press acts, which may let a held town in and stop this scene (E5)
      this.ui.play(button.sound?.() ?? "menu_click");
      button.onPress();
    });
    return {
      parts: [face, label],
      hit,
      setEnabled: (on: boolean) => {
        enabled = on;
        // dimmed, it still takes its press, to say no (E6, as the party's P7); live or dimmed it has
        // no cursor of its own, so none is left over it when it dims under the pointer: the bone
        // hand stays (FS-KYPQ9 § Change: Every hover keeps the bone hand)
        rest();
      },
      destroy: () => {
        face.destroy();
        label.destroy();
        hit.destroy();
      },
    };
  }

  /**
   * Key 3's tree-ability cast at the world point under the cursor (FS-04EEA R36, R37): only while this player
   * is in play, neither resolved nor spectating, and the run not over; the combat judges the rest.
   */
  private castTreeAbility(repeat: boolean): void {
    if (!this.player || !this.playerPos || this.runEnded) return;
    if (resolved(this.lastGameState?.current_player)) return;
    this.combat.treeAbility(this.ownClass(), this.playerPos, this.cursorWorld(), repeat);
  }

  /**
   * One `drink_potion` (FS-P9G8R R27): the server picks the slot and heals, and the next state
   * shows both. Nothing is sent when there is nothing to drink or the player is out of the delve,
   * since the server would refuse it, and nothing is predicted here (R30).
   */
  private drinkPotion(): void {
    const me = this.lastGameState?.current_player;
    if (resolved(me) || healthPotionCount(me?.equipment) === 0) return;
    socketManager.sendMessage(ActionType.DrinkPotion, {});
  }

  /**
   * Leave the barrow (req 13, 14; FS-GV8WN R25 for the escaped): one `leave_run`, then nothing until
   * the server answers. The answer is a `world_entered(hub)`, applied as any other, or a refusal that
   * hands the button back.
   * The hub a Leave asks for is the player's choice, so an open settlement record does not hold it
   * (FS-GV8WN R23); once the run has ended, Leave only lets in a hub already held.
   */
  private leaveTheBarrow(): void {
    if (this.leavePending) return;
    // A held hub let in is the leave done: it goes through switchWorld, whose stop is synchronous,
    // so this scene has stopped (resetRun, runEnded false) by the time the release returns, and
    // nothing of it may be read or set after. Otherwise, once the run has ended there is nothing
    // to ask the server for.
    if (this.resultHold.release() || this.runEnded) return;
    this.leavePending = true;
    this.dimLeave();
    socketManager.sendMessage(ActionType.LeaveRun, {});
  }

  /**
   * The server refused the `leave_run` (req 14). Once the run has ended the player is already on
   * the way home: nothing to do (edge state "Leaving"). Otherwise the button comes back, and an
   * open record holds the town again.
   */
  private leaveRefused(): void {
    if (this.runEnded) return;
    this.leavePending = false;
    this.dimLeave();
    this.holdBehindRecord();
  }

  /** Whichever Leave stands, the dead player's or the row's, dimmed exactly while a leave is pending. */
  private dimLeave(): void {
    this.leaveButton?.setEnabled(!this.leavePending);
    this.row.leave?.setEnabled(!this.leavePending);
  }

  /**
   * The stride the movement keys ask for, -1, 0 or 1 on each axis: what `move` sends, and the way a roll
   * goes (FS-7P736 R13). The keys are the menu's while it is open (FS-9K8EZ req 5), and read as released
   * while an archer draws a Shadow Shot (FS-JTNPR req 9).
   */
  private heldStride(): { vx: number; vy: number } {
    if (this.uiOwnsScreen || this.combat.aiming) return { vx: 0, vy: 0 };
    const down = (a: Phaser.Input.Keyboard.Key, b: Phaser.Input.Keyboard.Key) => a.isDown || b.isDown;
    const vx = down(this.cursors.left, this.wasd.left) ? -1 : down(this.cursors.right, this.wasd.right) ? 1 : 0;
    const vy = down(this.cursors.up, this.wasd.up) ? -1 : down(this.cursors.down, this.wasd.down) ? 1 : 0;
    return { vx, vy };
  }

  /**
   * Space (FS-7P736 R13, R14): a roll the client judges allowed goes up as `roll`, the held keys' way else
   * the facing, and is started on the own body at once, swept as the server sweeps it against the floor's
   * rock, its edge and the shut doors. The cooldown is the wire's alone. Nothing while an archer draws a
   * Shadow Shot (the keys are the hold's) or after the run's end.
   */
  private roll(): void {
    const me = this.lastGameState?.current_player;
    const now = this.time.now;
    const gate = { spectating: this.watchedPlayerId !== undefined, predicting: this.rolled.inFlight(now), ui: this.ui.ui };
    if (this.runEnded || this.combat.aiming || !this.playerPos || !this.targetPosition || !rollAllowed(me, gate)) return;
    const facing = this.playerAnim?.baked ? this.playerAnim.facing : this.playerFacing;
    const dir = rollDirection(this.heldStride(), facing);
    socketManager.sendMessage(ActionType.Roll, dir);
    const length = Math.hypot(dir.dir_x, dir.dir_y);
    const unit = { x: dir.dir_x / length, y: dir.dir_y / length };
    // swept from where the server last put the body, the roll's real start; drawn from where it is drawn
    const end = rollReach(this.targetPosition, unit, this.dungeon?.grid, this.shutDoors());
    const reach = Math.hypot(end.x - this.targetPosition.x, end.y - this.targetPosition.y);
    this.rolled.start(this.playerPos, unit, reach, now);
    // drawn rolling at once, with the scuff where the drawn body pushes off (R15)
    if (this.rollDraws.start(OWN_BODY, unit, now) && this.fx) playRollDust(this.fx, OWN_BODY, this.playerPos, unit);
  }

  /** The floor's shut doors as the roll's sweep stops at them (FS-7P736 R4), from the latest state. */
  private shutDoors(): RollBlocker[] {
    return (this.lastGameState?.doors ?? [])
      .filter((d) => !d.is_open)
      .map((d) => ({ x: d.position.x, y: d.position.y, width: d.width, height: d.height }));
  }

  /**
   * The stride the keys ask for, sent each frame it is non-zero; none from a player out of the
   * delve (FS-77AB6 req 17). While the menu is open the keys are its (FS-9K8EZ req 5): a stride
   * it interrupts is stopped once, and nothing more goes until it closes. The run's end stops a
   * stride the same way, for good: the stop walks no further than the town body the run's last
   * strides may already be walking ({@link canSendMove}).
   */
  private sendMovementIntent(vx: number, vy: number): void {
    // an archer drawing a Shadow Shot stands still the same way (FS-JTNPR req 9)
    if (this.uiOwnsScreen || this.combat.aiming || this.runEnded) {
      if (this.striding) socketManager.sendMessage(ActionType.Move, { vx: 0, vy: 0 });
      this.striding = false;
      return;
    }
    const moving = (vx !== 0 || vy !== 0) && this.canSendMove();
    if (moving) socketManager.sendMessage(ActionType.Move, { vx, vy });
    this.striding = moving;
  }

  /**
   * The player's state as the menu reads it (FS-9K8EZ req 2), from the last state unless one is
   * given. A player the server no longer lists is out of the delve. Dead and escaped are one
   * state here: both may leave (FS-GV8WN R16).
   */
  private menuState(state = this.lastGameState): MenuState {
    const me = state?.current_player;
    return { resolved: me === null || resolved(me) };
  }

  /**
   * Fall (req 3, 4): one `forfeit_run`, then nothing until the server answers. The answer is the
   * next state with this player at 0 health, seen through FS-QPDKN's card as any death, or a
   * refusal that hands Fall back. The confirm stays up, Fall dimmed, until either.
   */
  private fallWhereYouStand(): void {
    if (this.fallPending || this.menuState().resolved) return;
    this.fallPending = true;
    socketManager.sendMessage(ActionType.ForfeitRun, {});
  }

  /** The server refused the `forfeit_run` (req 4): Fall again, and the reason in passing. */
  private fallRefused(info: { message?: string }): void {
    this.fallPending = false;
    // Fall comes back on the confirm (FS-TQZ5J R9)
    this.ui.changed();
    if (this.runEnded) return;
    this.sayLore(loreForFall(info.message));
  }

  /**
   * The menu yields to what the server says (req 6): a state in which the player's rows would
   * be wrong (newly dead, newly out) takes the menu and its confirm down, so the card that
   * follows is never covered; the UI scene's menu hears the state at once (FS-TQZ5J R9, R20). A
   * death seen is a `forfeit_run` answered.
   */
  private yieldMenu(state: ClientGameState): void {
    if (this.menuState(state).resolved) this.fallPending = false;
    this.ui.changed();
  }

  /** A button fixed to the screen at `at`, in a HUD depth band: its hit area just over its face. */
  private hudButton(button: ButtonSpec, at: { x: number; y: number }, depth: number, width: number): WorldButton {
    const made = this.worldButton(button, at, { x: 0, y: 0 }, depth + 1, width);
    made.parts.forEach((part) => part.setScrollFactor(0).setDepth(depth));
    return made;
  }

  /**
   * Watch the delve (req 7): the card goes down and the camera takes a teammate still in play.
   * With nobody left there is nothing to watch; the end is on its way.
   */
  private startWatching(): void {
    if (!this.lastGameState || this.watchedPlayerId !== undefined) return;
    const first = nextWatched(watchable(this.lastGameState));
    if (first === undefined) return;
    this.takeDownCard();
    this.watchedPlayerId = first;
    // the spectate controls: the row lower down, LEAVE in it, and the switcher over it (FS-QPDKN § Change:
    // The party death flow and the spectate switcher, R157–R159)
    this.syncRow();
    this.followWatched(this.lastGameState);
  }

  /**
   * Tab and ► (req 8), ◄ with `step` -1 (FS-QPDKN § Change: The party death flow and the spectate switcher,
   * R160): the next or the previous teammate still in play, round. Nothing while the card is up.
   */
  private cycleWatched(step: 1 | -1): void {
    if (this.watchedPlayerId === undefined || !this.lastGameState) return;
    const next = nextWatched(watchable(this.lastGameState), this.watchedPlayerId, step);
    if (next === undefined) return;
    this.watchedPlayerId = next;
    this.followWatched(this.lastGameState);
  }

  /**
   * The camera on the watched player and the HUD naming them (req 9); on to another teammate
   * in play once they resolve (req 11). With nobody left the camera stays where it is: the run
   * ends on the server's next tick.
   */
  private followWatched(state: ClientGameState): void {
    const inPlay = watchable(state);
    const current = inPlay.find((w) => w.id === this.watchedPlayerId);
    const watched = current ?? inPlay.find((w) => w.id === nextWatched(inPlay, this.watchedPlayerId));
    if (!watched) return;
    this.watchedPlayerId = watched.id;
    // followWith snaps the camera onto its target each time it is called, so it is called
    // once per sprite: on a new watched player, or on theirs appearing after a tick without it
    const sprite = this.otherPlayers.get(watched.id);
    if (sprite && sprite !== this.followedSprite) {
      followWith(this.cameras.main, sprite);
      this.followedSprite = sprite;
    }
    this.showSwitcher(watched.username, inPlay.length > 1);
  }

  /**
   * The switcher, "◄ <name> ►" (req 9; FS-QPDKN § Change: The party death flow and the spectate
   * switcher, R159–R163), over the spectate row, off the open chat window; its arrows live only with more than
   * one teammate in play. Drawn again only when its name, its arrows or its place change.
   */
  private showSwitcher(name: string, canSwitch: boolean): void {
    const key = [name, canSwitch, this.row.names, viewport.width, viewport.height].join("|");
    if (this.switcher?.key === key) return;
    this.switcher?.piece.destroy();
    const span = this.row.span;
    const piece = new SpectateSwitcher(this, {
      name,
      canSwitch,
      place: (labelWidth) => switcherRect(labelWidth, span, viewport),
      previous: () => this.cycleWatched(-1),
      next: () => this.cycleWatched(1),
      play: (effect) => this.ui.play(effect),
    });
    this.switcher = { piece, key };
  }

  /**
   * The switch thrown and the escape door opened, as hope lines (FS-XWHZP R16, R22, R23): each on
   * its flag turning on against this floor's previous broadcast; the first is the baseline. Each
   * stands on its own: the run's switch lies on a floor below its one escape door (FS-36KZS §A R1,
   * §F R36).
   */
  private checkEscapeDoorStateChanges(state: ClientGameState): void {
    const switchData = state.switches?.[0];
    if (switchData) {
      const thrown = switchData.is_activated === true;
      if (turnedOn(this.previousSwitchActivated, thrown)) this.sayLore(loreForEvent({ kind: "switch_thrown" }));
      this.previousSwitchActivated = thrown;
    }

    const escapeDoor = state.escape_doors?.[0];
    if (!escapeDoor) return;
    const open = escapeDoor.is_open === true;
    if (turnedOn(this.previousEscapeDoorOpened, open)) this.sayLore(loreForEvent({ kind: "door_opened" }));
    this.previousEscapeDoorOpened = open;
  }

  /**
   * The way out opening where the top boss fell (FS-R82P4 §E R21): a hope lore line when `way_out`
   * is sent against this floor's previous broadcast without it; the first is the baseline.
   */
  private checkWayOutOpened(state: ClientGameState): void {
    const open = state.way_out !== undefined;
    if (turnedOn(this.previousWayOut, open)) this.sayLore(loreForEvent({ kind: "way_out_opened" }));
    this.previousWayOut = open;
  }

  /**
   * The burn heard by everyone on the floor (FS-3103M R26 as amended by A1): the hell line, a dread
   * lore line, when the altar turns burned against this floor's previous broadcast; the first is
   * the baseline.
   */
  private checkBurnHeard(state: ClientGameState): void {
    if (burnHeard(this.previousAltar, state.altar)) this.sayLore(loreForEvent({ kind: "burn_heard" }));
    this.previousAltar = state.altar ? { burned: state.altar.burned } : undefined;
  }

  /**
   * A mystery wall shifted open (FS-36KZS §F R35): one lore line when a wall this floor's previous
   * broadcast listed shut is listed open, however many members worked it; the first is the baseline.
   */
  private checkWallShifted(state: ClientGameState): void {
    if (wallShifted(this.previousShutWalls, state.barriers)) this.sayLore(loreForEvent({ kind: "wall_shifted" }));
    this.previousShutWalls = shutWalls(state.barriers);
  }

  /**
   * The player's own find sent home (FS-544VP §E R31): the hope line once, as their `sent_home` turns
   * true against this floor's previous broadcast; the first is the baseline, so a reconnect that finds it
   * so says nothing. A broadcast without the player forgets it.
   */
  private checkSentHome(state: ClientGameState): void {
    const me = state.current_player;
    const sent = me ? me.sent_home === true : undefined;
    if (sent !== undefined && turnedOn(this.previousSentHome, sent)) this.sayLore(loreForEvent({ kind: "sent_home" }));
    this.previousSentHome = sent;
  }

  /**
   * Each player walking out of the dark, said once a run as a hope line, the player themself as
   * "you" (FS-XWHZP R16, R24); those already out on the first broadcast are never said (R23).
   */
  private checkPlayerEscapedState(state: ClientGameState): void {
    const me = state.current_player;
    const players = [...(me ? [me] : []), ...(state.other_players ?? [])];
    const { said, escaped } = newlyEscaped(this.escapedPlayers, players);
    this.escapedPlayers = said;
    for (const { id, name } of escaped)
      this.sayLore(loreForEvent({ kind: "escaped", name, self: id === me?.id }));
  }

  destroy(): void {
    // Clean up subscriptions when scene is destroyed
    if (this.gameStateUnsubscribe) {
      this.gameStateUnsubscribe();
      GameStateLogger.logConnectionStatus(
        "Scene shutting down",
        toCss(palette.hudLabel),
      );
    }

    // the next broadcast is a baseline again (FS-XWHZP R23; FS-5FZ4J §I R48)
    this.previousEscapeDoorOpened = undefined;
    this.previousSwitchActivated = undefined;
    this.previousWayOut = undefined;
    this.previousAltar = undefined;
    this.previousSentHome = undefined;
    this.previousShutWalls = undefined;
    this.escapedPlayers = undefined;
    this.sealWatch.reset();
    this.statusWatch.reset();
    this.encounterWatch.reset();
    this.challengeWatch.reset();
    this.contractWatch.reset();
  }

  /**
   * Restamp the light-map and ease the occluders, once per frame. The player's
   * torch rides on the player's drawn position; once they have escaped or died
   * there is no light to carry, and the pool fades out. While they watch a
   * teammate the torch and the occluders' fade ride on the watched teammate's
   * drawn position instead, as their own view does (the owner, 2026-11-14), and
   * jump to the next on a switch, with no fade between.
   */
  private updateLighting(time: number, delta: number): void {
    const watched = this.watchedFigure();
    const self = this.watchedPlayerId !== undefined ? watched?.sprite : this.player?.visible ? this.player : undefined;
    // the torch rides on the figure as drawn (the iso projection), never on the world position: the
    // owner's repro (2026-11-15) had it land far off the watched teammate at their world x/y
    const at = self ? { x: self.x, y: self.y } : null;
    this.lightMap?.carry(at);
    this.showNearChunks();
    this.lightMap?.update(time);
    this.occluders.update(self ? { bounds: self.getBounds(), depth: self.depth } : null, delta);
  }

  update(time: number, delta: number): void {
    this.frameNow = time;
    // the book's world effects, and their pools, where their looks hang them this frame (FS-X2CMM R47)
    this.bookEffects.frame(time);
    this.updateLighting(time, delta);
    this.monsters?.update(delta);
    this.hounds?.update(delta);
    this.stunTells?.show(this.monsters?.stunned() ?? []);
    this.stepEncounters(time);
    // skip all input/movement if player has escaped
    if (this.player && !this.player.visible) {
      // still update other players smoothly, and keep hiding what stands in the rooms
      this.updateOtherPlayersSmooth(time, delta);
      this.followMapOverlay();
      this.checkBuildingStatus();
      this.updateTargetFrame(delta);
      return;
    }

    // the Left Alt card, the first time a chest or a detected trap stands in view (FS-PG5A4 R31)
    this.askRevealCard();

    // handle movement
    const { vx, vy } = this.heldStride();

    // update player facing and legs: the placeholder rig (a baked sheet plays below)
    if (this.player && this.playerLegs && !this.playerAnim?.baked) {
      const isMoving = vx !== 0 || vy !== 0;
      // an archer drawing a Shadow Shot stands turned to the cursor instead (FS-JTNPR req 10)
      const cursor = this.combat.aiming && this.playerPos ? this.cursorWorld() : undefined;
      const turn = cursor && this.playerPos
        ? { x: cursor.x - this.playerPos.x, y: cursor.y - this.playerPos.y }
        : isMoving ? { x: vx, y: vy } : undefined;
      if (turn) {
        // 8-way facing from the world velocity the player is asking for; the
        // input itself is sent unchanged below (ADR-0020 §4)
        const newFacing = facingFrom(turn.x, turn.y, this.playerFacing);
        if (newFacing !== this.playerFacing) {
          this.playerFacing = newFacing;
          this.player.setTexture(this.facingTexture(this.playerTexturePrefix, newFacing));
        }
      }
      if (isMoving) this.walkPhase += 0.3;
      this.drawLegs(
        this.playerLegs,
        this.player.x,
        this.player.y,
        this.playerFacing,
        this.walkPhase,
        isMoving,
        palette.hudLabel,
      );
    }

    // update player name position; none over a baked corpse
    const ownBase = this.ownMarkerBase();
    if (this.player && this.playerNameText) {
      if (ownBase !== null) this.playerNameText.setPosition(this.tumble.standing(this.player).x, ownBase - NAME_GAP);
      this.playerNameText.setVisible(this.player.visible && ownBase !== null);
      // the title stands where the name was just put, the name over it; none over a corpse
      if (ownBase !== null) this.playerTitle?.stand(this.playerNameText);
      else this.playerTitle?.setVisible(false);
    }

    this.sendMovementIntent(vx, vy);

    // 平滑移動到目標位置 (lerp)
    const lerpFactor = 0.3; // 0-1，越大越快到達目標

    // eased in world space, then drawn at the projection; a predicted roll draws the body where it says
    // (FS-7P736 R14), and the ease takes it back to the server once the roll lets go
    if (this.player && this.playerPos && this.targetPosition) {
      const rolling = this.rolled.at(this.time.now);
      this.playerPos.x = rolling ? rolling.x : Phaser.Math.Linear(this.playerPos.x, this.targetPosition.x, lerpFactor);
      this.playerPos.y = rolling ? rolling.y : Phaser.Math.Linear(this.playerPos.y, this.targetPosition.y, lerpFactor);
      standAt(this.player, this.playerPos, 1);
      // afloat draws the body raised a little over its feet (FS-X2CMM R47)
      this.player.y -= this.bookStates.lift(OWN_BODY, time, this.playerAnim?.crown);
      this.playerLegs?.setDepth(worldDepth(this.playerPos.x, this.playerPos.y, 2));
      // the charge's dust is kicked where the body is drawn, never where it is predicted to land
      this.charge?.follow(this.playerPos);
      // the stance never roots the merc: the tell and the flash ride on the body (FS-MAMHR §C.13)
      this.kit.follow(this.playerPos, this.time.now);
      // the heal shimmer is carried with the body (FS-KZC92 R23)
      this.shimmers?.follow(this.playerPos);
    }

    // an archer's hold follows the body just drawn and the cursor now (FS-JTNPR req 10, 11)
    this.aimFrame();

    // the baked sheet plays what the player is doing, read off the position just drawn
    const ownRoll = this.rollDraws.at(OWN_BODY, this.time.now);
    if (this.player && this.playerPos && this.playerAnim?.baked) {
      const dead = isDead(this.lastGameState?.current_player);
      if (!dead) this.deathDust.alive(this.player);
      // the merc's guard clip holds while his stance does (FS-MAMHR §G.35)
      this.playerAnim.guard(this.kit.guarding, this.time.now);
      // rolling plays the class's baked roll, else its stride under the tumble below (FS-7P736 R15)
      this.playerAnim.roll(ownRoll?.dir, this.time.now);
      this.playerAnim.show(this.player, this.playerAnim.step(this.playerPos, time, delta, dead));
    }
    // the in-code tumble over a sheet with no baked roll, the placeholder's too, so the roll never waits
    // on art (R15), over the body just stood; once the roll is over it stands upright on its own scale again
    if (this.player && this.playerPos && this.targetPosition) {
      const tumbling = ownRoll && !this.playerAnim?.rolls && !isDead(this.lastGameState?.current_player);
      this.tumble.apply(this.player, tumbling ? ownRoll : null, tumbleMiddle(!!this.playerAnim?.baked, this.playerAnim?.crown));
    }

    this.updateOtherPlayersSmooth(time, delta);
    // a pushed stone block slides on toward its cell (FS-5FZ4J §J R51)
    this.seal.step(delta);
    // an armed page's reticle, on the bodies just drawn and the cursor now (FS-X2CMM R41)
    if (this.combat.armed && this.playerPos) this.combat.pageFrame(this.aimScene(this.cursorWorld()));
    // the map overlay on the figure just drawn (FS-1SEF0 §C.14)
    this.followMapOverlay();

    // 檢查是否進入/離開建築
    this.checkBuildingStatus();
    // after the hide rule, so an aura hides in the frame its body does (FS-1J1CB R35)
    this.followAuras(time);
    // and the book's states, likewise (FS-X2CMM R47)
    this.followBookStates(time);
    this.updateTargetFrame(delta);

    // the open bar fills on between states (FS-MQYEX R22)
    this.drawTimedOpen();

    // 檢查寶箱距離，太遠自動關閉. A reach that waits on the server is judged by the states (FS-MQYEX R26)
    if (this.containerView.isOpen) {
      this.checkChestDistance();
    }
  }

  /**
   * Every body's aura on its drawn feet (FS-1J1CB R35): hidden with its body (the blackout, an
   * escape), stopped from the death clip until the body rises.
   */
  private followAuras(time: number): void {
    const auras = this.auras;
    if (!auras) return;
    if (this.player && this.playerPos) {
      const alive = this.player.visible && !isDead(this.lastGameState?.current_player);
      auras.follow(OWN_BODY, alive ? this.playerPos : null, this.playerAnim?.crown, time);
    }
    for (const [playerId, sprite] of this.otherPlayers) {
      const pos = this.otherPlayersPos.get(playerId);
      const alive = sprite.visible && (this.otherPlayersPrevHp.get(playerId) ?? 1) > 0;
      auras.follow(playerId, alive && pos ? pos : null, this.otherPlayersAnim.get(playerId)?.crown, time);
    }
  }

  /**
   * Every body's book states from this state (FS-X2CMM §I R47): the player's own and each teammate's, on
   * `current_player` and `other_players` alike; a body gone from the state loses its marks.
   */
  private syncBookStates(state: ClientGameState): void {
    const me = state.current_player;
    const bodies: (readonly [string, BookTimedState[] | undefined])[] = (state.other_players ?? []).map(
      (p) => [p.id, p.book_states] as const,
    );
    if (me) bodies.push([OWN_BODY, me.book_states]);
    this.bookStates.sync(bodies, this.time.now);
  }

  /**
   * Every body's roll from this state (FS-7P736 R15): a delver first shown rolling is drawn rolling from
   * now, with a dust scuff where its drawn body starts; the own body's press has already started its own.
   */
  private syncRolls(state: ClientGameState): void {
    const me = state.current_player;
    const bodies: (readonly [string, RollState | undefined])[] = (state.other_players ?? []).map(
      (p) => [p.id, p.roll] as const,
    );
    if (me) bodies.push([OWN_BODY, me.roll]);
    for (const { id, dir } of this.rollDraws.sync(bodies, this.time.now)) {
      const at = id === OWN_BODY ? this.playerPos : this.otherPlayersPos.get(id);
      if (at && this.fx) playRollDust(this.fx, id, at, dir);
    }
  }

  /**
   * Every body's book states on its drawn feet (FS-X2CMM R47), hidden with its body (the blackout, an
   * escape) and from the death clip, as its aura is.
   */
  private followBookStates(time: number): void {
    if (this.player && this.playerPos) {
      const alive = this.player.visible && !isDead(this.lastGameState?.current_player);
      this.bookStates.follow(OWN_BODY, alive ? this.playerPos : null, this.playerAnim?.crown, time);
    }
    for (const [playerId, sprite] of this.otherPlayers) {
      const pos = this.otherPlayersPos.get(playerId);
      const alive = sprite.visible && (this.otherPlayersPrevHp.get(playerId) ?? 1) > 0;
      this.bookStates.follow(playerId, alive && pos ? pos : null, this.otherPlayersAnim.get(playerId)?.crown, time);
    }
  }

  private updateOtherPlayersSmooth(time: number, delta: number): void {
    const lerpFactor = 0.3;
    this.otherPlayers.forEach((sprite, playerId) => {
      const target = this.otherPlayersTargets.get(playerId);
      const pos = this.otherPlayersPos.get(playerId);
      if (target && pos) {
        const prevX = pos.x;
        const prevY = pos.y;

        // eased in world space, then drawn at the projection
        pos.x = Phaser.Math.Linear(pos.x, target.x, lerpFactor);
        pos.y = Phaser.Math.Linear(pos.y, target.y, lerpFactor);
        standAt(sprite, pos, 1);
        // afloat draws the body raised a little over its feet (FS-X2CMM R47)
        sprite.y -= this.bookStates.lift(playerId, time, this.otherPlayersAnim.get(playerId)?.crown);

        // A rival on a baked sheet walks, idles and dies in it, off the position just
        // drawn. Their attacks are not known to this client, so they never swing.
        const anim = this.otherPlayersAnim.get(playerId);
        const dead = (this.otherPlayersPrevHp.get(playerId) ?? 1) <= 0;
        if (!dead) this.deathDust.alive(sprite);
        // a rolling delver is drawn rolling from `other_players[].roll` (FS-7P736 R15): the class's baked
        // roll, else its stride under the in-code tumble, the placeholder's too
        const rolling = this.rollDraws.at(playerId, this.time.now);
        anim?.roll(rolling?.dir, this.time.now);
        if (anim?.baked) anim.show(sprite, anim.step(pos, time, delta, dead));
        this.tumble.apply(sprite, rolling && !anim?.rolls && !dead ? rolling : null, tumbleMiddle(!!anim?.baked, anim?.crown));

        // update facing and legs for other players: the placeholder rig
        const legs = this.otherPlayersLegs.get(playerId);
        if (legs && !anim?.baked) {
          const deltaX = target.x - prevX;
          const deltaY = target.y - prevY;
          const length = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
          const isMoving = length > 0.5;
          legs.setDepth(worldDepth(pos.x, pos.y, 2));

          if (isMoving) {
            const prevFacing = this.otherPlayersFacing.get(playerId) || "se";
            const newFacing = facingFrom(deltaX, deltaY, prevFacing);
            if (newFacing !== prevFacing) {
              this.otherPlayersFacing.set(playerId, newFacing);
              const cls = this.otherPlayersClass.get(playerId) || "warrior";
              sprite.setTexture(this.facingTexture("other_" + cls, newFacing));
            }
            const phase = (this.otherPlayersWalkPhase.get(playerId) || 0) + 0.3;
            this.otherPlayersWalkPhase.set(playerId, phase);
          }

          const facing = this.otherPlayersFacing.get(playerId) || "se";
          const phase = this.otherPlayersWalkPhase.get(playerId) || 0;
          this.drawLegs(
            legs,
            sprite.x,
            sprite.y,
            facing,
            phase,
            isMoving,
            palette.hudLabel,
          );
        }

        this.markTeammate(playerId);
      }
    });
  }

  /**
   * Another player's markers where their figure now stands: their name, always (FS-CH21F R13),
   * at the marker base, or over their health bar (FS-8AY7S req 27) when that is switched on.
   * Neither over a baked corpse.
   */
  private markTeammate(playerId: string): void {
    const sprite = this.otherPlayers.get(playerId);
    if (!sprite) return;
    const dead = (this.otherPlayersPrevHp.get(playerId) ?? 1) <= 0;
    const anim = this.otherPlayersAnim.get(playerId);
    // over the body as it stands, never as a roll tumbles it (FS-7P736 R15)
    const stood = this.tumble.standing(sprite);
    const base = markerBase(stood, anim?.crown, dead, anim?.artScale);
    // the switch alone decides, not whether a bar happens to be in the map
    const bar = this.showTeammateBars ? this.teammateHealthBars.get(playerId) : undefined;
    const barTop = bar ? this.drawTeammateBar(bar, stood.x, base) : null;

    const nameText = this.otherPlayersNameTexts.get(playerId);
    if (nameText) {
      if (barTop !== null) nameText.setPosition(stood.x, barTop - 1 - NAME_OVER_BAR_GAP);
      else if (base !== null) nameText.setPosition(stood.x, base - NAME_GAP);
      nameText.setVisible(base !== null);
      // the title stands where the name was just put, the name over it (FS-E1ZDG §K.41)
      const title = this.otherPlayersTitles.get(playerId);
      if (barTop !== null || base !== null) title?.stand(nameText);
      else title?.setVisible(false);
    }
  }

  /**
   * One teammate's health bar over `base` (their marker base), the one overhead bar teammates and
   * allies share (`paintTeammateBar`). Returns the bar's top, or null when none is drawn.
   */
  private drawTeammateBar(bar: TeammateBar, x: number, base: number | null): number | null {
    const g = bar.graphics;
    g.clear();
    if (base === null || bar.fill === null) return null;
    const top = teammateBarTop(base);
    paintTeammateBar(g, bar.fill, { poisoned: bar.poisoned, at: { x: Math.round(x - TEAMMATE_BAR.width / 2), y: top } });
    return top;
  }

  // private connectWebSocket(): void {
  //   this.socket = new WebSocket("ws://localhost:5668/game/ws");

  //   this.socket.onopen = () => {
  //     console.log("WebSocket connected");
  //     this.updateStatus("WebSocket Connected", toCss(palette.safe));
  //   };

  //   this.socket.onerror = (error) => {
  //     console.error("WebSocket error:", error);
  //     this.updateStatus("WebSocket Error", toCss(palette.damageBright));
  //   };

  //   this.socket.onclose = () => {
  //     console.log("WebSocket disconnected");
  //     this.updateStatus("WebSocket Disconnected", toCss(palette.torchCore));
  //   };

  //   this.socket.onmessage = (event) => {
  //     try {
  //       const data = JSON.parse(event.data);
  //       console.log("Received server message:", data);
  //     } catch (e) {
  //       console.error("Failed to parse message:", e);
  //     }
  //   };
  // }
  // websocket send message
  // sendMessage<T extends keyof ActionMap>(
  //   action: T,
  //   payload: ActionMap[T],
  // ): void {
  //   if (this.socket && this.socket.readyState === WebSocket.OPEN) {
  //     const message: ClientMessage<T> = {
  //       action,
  //       payload,
  //       seq: ++this.seq,
  //     };
  //     this.socket.send(JSON.stringify(message));
  //   }
  // }
}
