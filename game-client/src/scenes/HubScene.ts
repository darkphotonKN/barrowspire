import * as Phaser from "phaser";
import { createAtmosphere } from "@/utils/atmosphere";
import { ActionType } from "@/assets/types/client";
import { useGameStore } from "@/stores/gameStore";
import { isLeader, usePartyStore, type PartyNoticePayload, type PartyUpdatePayload } from "@/stores/partyStore";
import { useAuthStore } from "@/stores/authStore";
import { CANVAS_FONT, palette, rgba, shade, toCss } from "@/utils/canvasPalette";
import { socketManager } from "@/utils/class/SocketManager";
import {
  ClientGameState,
  GateState,
  NPCState,
  PlayerState,
  PublicPlayerState,
  Position,
  WallState,
} from "@/types/gameState";
import { fieldRefusalCopy, spireRefusalCopy } from "./fieldRefusals";
import {
  DEV_GATE_LABELS,
  FIELD_IDS,
  FIELD_NAMES,
  fieldOf,
  gateAt,
  gateEdges,
  gatesInThisBuild,
  signpostOf,
  devRunOf,
  DEV_RUN_ACTION_LIST,
  type DevDestination,
  type DevRunAction,
  type FieldDestination,
} from "./hubGates";
import { BARROW_HEX } from "@/utils/theme";
import { letterPanelState, type LetterPanelState } from "@/stores/letterPanelState";
import { PARTY_ENTER_REFUSALS, partyEnterDoorText } from "@/ui/partyNotice";
import { hudLine } from "@/ui/uiSceneNotices";
import { progressOf } from "@/ui/progress";
import {
  ensureCharacterTextures,
  ensureVillagerTexture,
  placeholderTexture,
  drawPlayerLegs,
} from "@/utils/characterTextures";
import {
  WALL_HEIGHT,
  addUprightBlock,
  addWorldPlane,
  facingFrom,
  nearestScreenFacing,
  projectedBounds,
  standAt,
  worldDepth,
  worldToScreen,
  type Facing8,
  type Point,
} from "@/render/iso";
import { addHeadSprite, cachedArt, onDemandArt, preloadArt, registerArt } from "@/render/art/phaser";
import { SCENE_ART, type SceneGroups } from "@/render/art/sceneArt";
import { placeOnJump } from "@/render/jump";
import { SpecLooks, containedBodies, withOwnLook } from "@/render/art/specLooks";
import { Auras } from "@/render/effects/aura";
import { prefersReducedMotion } from "@/render/effects/mist";
import { drawTorchBar } from "@/ui/torchBar";
import type { ArtLibrary } from "@/render/art/library";
import { CharacterAnimator } from "@/render/art/character";
import { folkLook } from "@/render/art/hubFolk";
import { AMBIENT, LightMap, type LightSource } from "@/render/lighting";
import { ensurePointerLook } from "@/render/cursors";
// the effects module has no barrel: its runtime and smoke are imported by path
import { EffectsRuntime } from "@/render/effects/runtime";
import { ChimneySmoke } from "@/render/effects/smoke";
import { townLines, type TownLines } from "./townLines";
import { POINTS_RETURNED, confessorCard, confessorPriceCard, type OwnPassives } from "./confessorCards";
import { RESET_PASSIVE_TREE, passiveResetCommands, type ResetHeard } from "@/ui/passiveResetCommands";
import { v4 as uuid } from "uuid";
import { FORGE_OFFER } from "@/ui/forge";
import {
  MARKER_DEPTH,
  NPC_NAME_PX,
  NameplateTitle,
  isFunctionNPC,
  markerBase,
  sigilPoints,
} from "@/render/markers";
import {
  BAKE,
  BuildingView,
  GroundLayer,
  Occluders,
  PLACEHOLDER_STONE,
  addBuildings,
  addGables,
  addProp,
  addRoof,
  addWalls,
  coverOf,
  doorGaps,
  hasWallArt,
  showState,
  housesFrom,
  insideHouse,
  slabCover,
  tileHash,
  worldSeed,
  type BuiltBuilding,
  type BuiltWalls,
  type Cover,
  type Figure,
  type Occupant,
  type Stamp,
  type Visible,
  type House,
  type Scenery,
} from "@/render/world";
import {
  HUB_APRONS,
  HUB_BEYOND_EDGE,
  HUB_BEYOND_EDGE_FENCES,
  HUB_CAMERA_MARGIN,
  HUB_CARTS,
  HUB_CRATES,
  HUB_DRESSING,
  HUB_FENCES,
  HUB_GATE_DRESSING,
  HUB_HEARTH,
  HUB_PATHS,
  HUB_SIZE,
  HUB_SPIRE_FACADE,
  HUB_STALLS,
  HUB_WASHING_LINE,
  HUB_WELL,
  fenceSegments,
  type PropSpot,
} from "@/render/world/hubKeepOut";
import {
  HUB_GRAVEYARD,
  HUB_GRAVEYARD_WALL,
  HUB_WAYSIDE_CROSS,
  type GraveyardPiece,
} from "@/render/world/hubGraveyard";
import {
  HUB_INDOOR_DRESSING,
  furnishingOf,
  isChapel,
  isInn,
  partitionInside,
  placeholderWarning,
  residentFacing,
  splitBellTower,
  BELL_TOWER_SHEET,
  HUB_BELL_TOWER_AT,
  HUB_BELL_TOWER_SORT,
  splitFurnishings,
  townHouseLook,
  type RoofSet,
} from "@/render/world/hubInteriors";
import { OUTDOOR_GROUND, type GroundLook } from "@/render/world/ground";
import { planChimney } from "@/render/world/roofs";
import { CHEST, chestFrame, paintChest, type ChestFrame } from "@/render/world/chest";
import {
  HUB_STASH_CHEST,
  STASH_CHEST_TINT,
  STASH_NAME,
  paintStashPlate,
  stashPlate,
} from "@/render/world/hubStash";
import { nearestInReach } from "./hubReach";
import { onSceneEnd, releaseCaptures, type SceneEnd } from "./sceneEnd";
import {
  NO_FACTS,
  NO_UI,
  answering,
  reportWorld,
  screenOwned,
  type DialogueSound,
  type DialogueSpeaker,
  type WorldBlockers,
  type WorldFacts,
  type WorldSide,
  type WorldUi,
  type WorldWindows,
} from "@/ui/uiBridge";
import { holdOneShots, type HeldMessages, type OneShotHandlers } from "./heldMessages";

/**
 * What the server sends the hub once, unasked: the queue's progress and handoff, the ready check
 * and the party's notices (game-service party.go, party_entry.go). Replies to the hub's own asks
 * cannot come before create, which sends them.
 */
const HUB_ONE_SHOTS = ["queue_status", "world_handoff", "world_handoff_failed", "party_ready_check", "party_notice"];
import {
  INTERIOR_PARTITION,
  MASONRY_WALLS,
  trimCrop,
  type WallSheets,
} from "@/render/world/walls";
import { buildingWallShadows, shadowsWithin, type GroundShadows } from "@/render/world/wallShadows";
import { afterFrameSetUp, boundCamera, crispen, followWith, relayoutOn, viewport, zoomWorldView } from "@/render/viewport";
import type { MinimapStage } from "@/ui/minimap";
import { browserMinimapStore, type MinimapModeStore } from "@/ui/minimapMode";
import type { ModeIconStage } from "@/ui/minimapModeIcon";
import { canvasImage } from "@/ui/paintKit";
import { TownPlan } from "@/ui/townMap";
import { WorldMinimapController, bindMinimapKey, bindMinimapPointer } from "@/ui/worldMinimapController";
import { ArrivalCard, cardLeaves } from "@/ui/arrivalCard";
import { minimapPlaceName } from "@/ui/minimapName";
import { placeCard } from "@/ui/placeCard";
import { preloadMusic, sceneMusicStage } from "@/audio/worldMusic";
import { TOWN_TRACKS, TownMusic, townMusic, type TownPlace } from "@/audio/townMusic";
import { browserMusicStore } from "@/audio/musicSetting";

/** Moves a world position a step toward its target. */
function easeToward(pos: Point, target: Point): void {
  pos.x = Phaser.Math.Linear(pos.x, target.x, POSITION_LERP);
  pos.y = Phaser.Math.Linear(pos.y, target.y, POSITION_LERP);
}

/** Screen px of dark beyond the projected diamond the camera may show at the map edge. */
const CAMERA_MARGIN = HUB_CAMERA_MARGIN;
/**
 * Screen px from a player's marker base (`markerBase`: a baked head, or the preview's frame top)
 * to the middle of their name label: a 60 px preview centred on the footprint keeps its label at
 * -34, where it always was.
 */
const NAME_GAP = 4;
/** Screen px between a function NPC's sigil and the top of its name (FS-MRZH7 req 4). */
const SIGIL_GAP = 3;
/**
 * Screen px from the stash chest's footprint to the middle of its nameplate: just over the baked
 * chest's lid (FS-VPD8Y R33).
 */
const STASH_NAME_LIFT = 58;
/**
 * What lies flat on a floor (a rug, the stash chest's plate): over the ground and its trails, under
 * the world band, so nothing standing on it is drawn under it.
 */
const FLOOR_DECAL_DEPTH = 1;
/** The stash chest's plate sits on the floor. */
const STASH_PLATE_DEPTH = FLOOR_DECAL_DEPTH;
/** World px tall: a furnishing's placeholder block, low enough to read as furniture, not a wall. */
const FURNISHING_PLACEHOLDER_HEIGHT = 8;
/**
 * World px tall: the Inn's partition's placeholder block without art, low like the baked masonry
 * it stands for, so the camera sees over it into either hall; taller than furniture.
 */
const PARTITION_PLACEHOLDER_HEIGHT = 12;
/**
 * World px tall: the bell tower's placeholder block on a client without its sheet, well over a
 * wall's so it reads as a tower (FS-R4MYX T10).
 */
const BELL_TOWER_PLACEHOLDER_HEIGHT = 120;
/** How hard sprites chase the server's position each frame. Matches the run scene. */
const POSITION_LERP = 0.3;
/** Stride advance per server tick, matching the run scene. */
const WALK_STEP = 0.3;
/**
 * Scenery, at fixed points like everything else in the hub. None of it blocks —
 * see drawScenery — so it lives here rather than in the world.
 */
const HEARTH = HUB_HEARTH;
/** How far a roof overhangs the walls it rests on. */
const ROOF_EAVE = 10;
/** A chimney over the roof piece it stands on (layer 2), on the same footprint. */
const CHIMNEY_LAYER = 3;
/** A town wall's placeholder block without art: dark timber, as the pre-art town was drawn. */
const TIMBER_PLACEHOLDER = {
  top: BARROW_HEX.barrowDeep,
  south: shade(BARROW_HEX.barrowDeep, 0.3),
  east: shade(BARROW_HEX.barrowDeep, 0.5),
  edge: { width: 2, color: BARROW_HEX.barrowBrown, alpha: 0.8 },
};
/*
 * The well, market stalls, carts, crates, fences and the new dressing stand at the fixed spots in
 * render/world/hubKeepOut.ts, every one clear of the walking ground (FS-KYPQ9 §A.3–§A.5).
 */
/**
 * Lamp posts along the paths: the hub's lit places after dusk (FS-2325V §C.7). The last moved off
 * the east road's drop (FS-0XMCP R19), from (1390, 650).
 */
const LAMP_POSTS: [number, number][] = [
  [930, 490],
  [1090, 490],
  [690, 650],
  [1420, 640],
];
/** Trodden ground, joining the spawn to the people worth walking to, and on to the gates. */
const PATHS = HUB_PATHS;
/**
 * Trees and bushes. Off the gates' approaches (FS-0XMCP R19, K8): trees moved from (500, 360) and
 * (1500, 330), bushes from (640, 700), (1320, 560) and (1000, 300).
 */
const TREES: [number, number][] = [
  [430, 300], [470, 330], [1420, 260], [1500, 280], [1470, 205],
  [180, 820], [260, 880], [1900, 600], [1900, 780], [560, 900],
  [700, 760], [1180, 880],
];
const GRASS: [number, number][] = [
  [560, 520], [640, 740], [820, 480], [880, 820], [1120, 500],
  [1240, 700], [1310, 565], [760, 600], [980, 880], [1400, 780],
  [160, 600], [1880, 480], [520, 780], [1160, 420], [900, 660],
];
/**
 * Daylight over the road east (FS-0XMCP R18): the ground beyond the Meadows gate is lighter, a
 * pale steady pool on the light-map where the road leaves the hub. Not amber: nothing to act on.
 */
const MEADOWS_DAYLIGHT = { at: { x: 2120, y: 365 }, radius: 320, intensity: 0.5 } as const;
/**
 * Trees past the edge darken toward pitch with depth (FS-0XMCP R18, "into the dark"): the tint
 * reaches its darkest, `most`, `over` world px past the edge.
 */
const EDGE_DUSK = { over: 330, most: 0.75 } as const;

/** The baked trees the hub's tree spots choose between, by a hash of the spot. */
const TREE_SHEETS = ["tree_oak", "tree_pine", "tree_oak_autumn"];
/** Seeds the hub's scenery variant picks, so every client plants the same trees. */
const SCENERY_SEED = 0x5343_4e31;

/** How close a player stands to talk. Matches the server's NPCInteractRange. */
const NPC_TALK_RANGE = 80;

/** Screen px between the queue panel and its Leave button. */
const LEAVE_GAP = 8;
/** The queue panel's top edge: centred at the top, above the notice band (moved off the chat window). */
const QUEUE_Y = 20;

/**
 * The queue panel's words: the HUD's type with no ground of its own, an outline in the darkest
 * ramp token keeping them legible over the town (moved to the top centre 2026-10-31).
 */
function queueLine(colour: number): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: CANVAS_FONT.body,
    fontSize: "14px",
    color: toCss(colour),
    stroke: toCss(BARROW_HEX.pitch),
    strokeThickness: 3,
  };
}

export { hubMenuChoices, type HubMenuChoice } from "./hubMenu";

/** What the hub knows that a dialogue reads: at opening, and live while it is up. */
interface HubState {
  queued: boolean;
  /** Where the player stands in a party (FS-BJNYC R20, R21); a party of just its leader is led. */
  party: PartyStanding;
  /** The ranks held and the reset's price, as the last state said them (FS-8RZ51 § Change: A reset at the Confessor, U32). */
  passives: OwnPassives;
}

/** In no party, a member who does not lead it, or its leader. */
type PartyStanding = "none" | "member" | "leader";

/** Where this player stands in `party`, as the server keys its members (the socket's member id). */
function partyStanding(party: PartyUpdatePayload | null): PartyStanding {
  if (party === null) return "none";
  return isLeader(party, useAuthStore.getState().memberInfo?.id) ? "leader" : "member";
}

/** The replies a dialogue's choices wait on, read live each time a choice is drawn or pressed. */
interface Pending {
  /** A start_solo is awaiting its answer (FS-NSV3D §Requirements 2). */
  soloPending: boolean;
  /** A party_enter is awaiting its answer (FS-BJNYC R21). */
  enterPending: boolean;
  /** A find_game is awaiting its answer (FS-BJNYC R21). */
  queuePending: boolean;
  /**
   * [Yes] on the Confessor's price card cannot be pressed: its reset awaits its answer, or was refused
   * for a reason a retry would not change (FS-8RZ51 § Change: A reset at the Confessor, U34).
   */
  resetHeld: boolean;
}

/** One choice in an NPC's dialogue (FS-NSV3D §Requirements 3). */
export interface DialogueChoice {
  id: string;
  label: string;
  /** Amber for a thing the player can do, the cancel register for closing the box. */
  register: "actionable" | "cancel";
  /** What picking it does; without one, picking it only closes the dialogue. */
  act?: (scene: HubScene) => void;
  /** The dialogue stays up after the pick: a reply is being waited for. */
  stays?: boolean;
  /** Whether it can be picked now, read each time the dialogue is shown or a choice picked; omitted means always. */
  enabled?: (pending: Pending) => boolean;
  /** Picking it turns the page: the same speaker goes on with this, instead of the box closing. */
  next?: (scene: HubScene) => Dialogue;
  /** How it sounds as it is picked, where not its register's (FS-WDM0X § Change: Menu, dialog and notice sounds, M15). */
  sound?: DialogueSound;
}

/** What an NPC says and offers: a line and its choices, any number of them. */
export interface Dialogue {
  /** Who they are, under their name on the card. Residents have none. */
  role?: string;
  line: string;
  choices: DialogueChoice[];
}

/** Who speaks when the player steps up to the Spire gate: the place, not a keeper. */
const SPIRE_DOOR = "The Spire's door";

/** The door's opening line, the same for everyone whatever their party (FS-BJNYC R20). */
const DOOR_LINE = "The Spire's door stands open. Few return whole,\nand fewer return twice.";

/**
 * What the Spire's door offers, from the hub's state as the panel opens (FS-NSV3D §Requirements
 * 1, 2, 4; FS-0XMCP §Requirements 8, 9; FS-BJNYC R20–R22): alone, with the party, with randoms,
 * or not yet. While the player is already queued there is nothing to offer but the fact, so the
 * panel says so and closes; the corner panel carries the count. The door is a place, not a keeper,
 * so its card carries no role.
 *
 * Alone, Party, Randoms, Not yet, one order for everyone; a player in a party (a member, the leader
 * or a party of just the leader) is not offered Randoms (FS-BJNYC §Change: Plainer door choices,
 * P1–P3). Otherwise the server decides, and a choice that does not apply is refused in words
 * (`refusal`, said in place of the opening line; R22). E and Enter press the first. Each way in
 * keeps the door up until it is answered and is held back only while its own send is unanswered.
 */
export function delveChoices(state: Pick<HubState, "queued" | "party">, refusal?: string): Dialogue {
  if (state.queued) {
    return {
      line: "The delve is gathering. Wait, or leave the queue.",
      choices: [{ id: "dismiss", label: "I'll wait", register: "cancel" }],
    };
  }
  const enter: DialogueChoice = {
    id: "enter",
    label: "Challenge the Spire with Party",
    register: "actionable",
    act: (scene) => scene.enterAsParty(),
    stays: true,
    enabled: ({ enterPending }) => !enterPending,
    // a yes that sends the player on (FS-WDM0X § Change M12)
    sound: "confirm",
  };
  const solo: DialogueChoice = {
    id: "solo",
    label: "Challenge the Spire Alone",
    register: "actionable",
    act: (scene) => scene.startSolo(),
    stays: true,
    enabled: ({ soloPending }) => !soloPending,
    sound: "confirm",
  };
  // the match size is not on the wire: "[Two Player]" holds while MATCH_SIZE is 2 (P5)
  const queue: DialogueChoice = {
    id: "queue",
    label: "Challenge the Spire with Randoms [Two Player]",
    register: "actionable",
    act: (scene) => scene.joinQueue(),
    stays: true,
    enabled: ({ queuePending }) => !queuePending,
    sound: "confirm",
  };
  const dismiss: DialogueChoice = { id: "dismiss", label: "Not yet", register: "cancel" };
  return {
    line: refusal ?? DOOR_LINE,
    // a party enters as a party, so it is not offered the random queue (P3)
    choices: state.party === "none" ? [solo, enter, queue, dismiss] : [solo, enter, dismiss],
  };
}

/**
 * What a resident says when spoken to. They open nothing — the point is that a
 * player never has to wonder whether an NPC is broken.
 */
const RESIDENT_LINES = [
  "The Spire took my brother's whole company.\nWe do not speak of it.",
  "Torches burn shorter down there. Mind that.",
  "You have the look of one who is going anyway.",
  "Quiet season. Fewer coming back to spend.",
];

/**
 * A wandering resident's line, stable per resident so they do not change their mind each time.
 * A resident has nothing to offer, so they offer no choice: two options that both close the box
 * is a decision the player does not have.
 */
function residentLine(npc: NPCState): Dialogue {
  const sum = [...npc.entity_id].reduce((total, c) => total + c.charCodeAt(0), 0);
  return {
    line: RESIDENT_LINES[sum % RESIDENT_LINES.length],
    // it only closes the box, so it sounds as a cancel (FS-WDM0X § Change M15)
    choices: [{ id: "leave", label: "Leave", register: "actionable", sound: "cancel" }],
  };
}

/**
 * How the Spire came, as the Elder tells it (FS-0XMCP §Requirements 24): the morning it stood
 * there, that the town cannot learn what it is by watching, and that it needs people to go in,
 * ending at its door so a newcomer who asks him first still finds the way in.
 */
export const ELDER_TALE = [
  "One grey morning a tower stood on the old barrow field.\nIt has taken the bold and the curious since. Few came back.",
  "We are farmers and tinkers here. Watching it teaches us nothing.\nSomeone has to go in and learn what it is.",
  "The town needs heroes now, and you have the look of one.\nIts door stands at the north of town. Go when you are ready.",
];

/**
 * One passage of a telling, the Elder's way: *Go on* turns to the next, *Farewell* ends it, and
 * the last offers only *Farewell*. No memory: every telling starts at the first passage. The
 * Elder and the town folk (FS-B0H2D R27) tell theirs alike; none of them offers the queue, queued
 * or not; the Spire's door does that. A teller with an offer (`TOWN_OFFERS`) makes it first on
 * every passage, so E and Enter pick it and *Go on* turns the page by its press (FS-3R0CV R1, R3).
 */
function telling(lines: TownLines, passage = 0, offer?: DialogueChoice): Dialogue {
  const { role, passages } = lines;
  const farewell: DialogueChoice = { id: "farewell", label: "Farewell", register: "cancel" };
  const last = passage >= passages.length - 1;
  const ends: DialogueChoice[] = last
    ? [farewell]
    : [
        { id: "on", label: "Go on", register: "actionable", next: () => telling(lines, passage + 1, offer) },
        farewell,
      ];
  return {
    role,
    line: passages[Math.min(passage, passages.length - 1)],
    choices: offer ? [offer, ...ends] : ends,
  };
}

/**
 * What a fixed resident offers beside their telling, keyed by the exact name the server gives them,
 * as their lines are (`TOWN_LINES`): nothing is added to `NPCState` (FS-3R0CV R2). A resident with
 * no entry keeps their card as it was. Adding an offer is adding to this table.
 */
const TOWN_OFFERS: Readonly<Record<string, DialogueChoice>> = {
  // the Smith's forge, the gear overlay's forge mode (FS-3R0CV R1, R4); its pick's sound is the
  // press's one sound (R3)
  Smith: { id: "forge", label: FORGE_OFFER, register: "actionable", act: (scene) => scene.openForge() },
};

/**
 * What each function NPC says and offers, from the hub's state as they are spoken to.
 *
 * The dialogue itself is one shape — a line and a row of choices — so adding an NPC, or a
 * choice, is adding to this table, not another branch in the scene. An NPC missing from
 * it is an ambient resident, who has a line and nothing to offer.
 */
const NPC_DIALOGUE: Record<string, (state: HubState) => Dialogue> = {
  storyteller: () => telling({ role: "Speaker for the town", passages: ELDER_TALE }),
  // He opens nothing now: the player's gear is theirs to open anywhere (FS-HRH2J R45).
  storekeeper: () => ({
    role: "Keeper of the stores",
    line: "The stores are bare. What steel there is, you carry.\nMind it well; the barrow keeps what it takes.",
    choices: [{ id: "farewell", label: "Farewell", register: "cancel" }],
  }),
  // his reset, in place of his telling (FS-8RZ51 § Change: A reset at the Confessor, U31)
  confessor: ({ passives }) => confessorCard(passives),
};

/**
 * The dialogue the town has open (FS-TQZ5J A2 R29): who speaks, cut once as it opens, and what they
 * say and offer. The UI scene draws it from the data the town shows of it; the choices' doings stay here.
 */
interface OpenDialogue {
  /** Who was spoken to: a turned page cuts their bust again, as a fresh card always has. */
  who: Speaker;
  speaker: DialogueSpeaker;
  dialogue: Dialogue;
}

/**
 * Who speaks: their name, the figure the player walked up to, if they are one, and whether it is the
 * Spire's door, whose panel walking out of the gate closes and which holds no movement (FS-0XMCP R8–R10;
 * FS-TQZ5J § Change: A conversation holds the player still, R143). Kept with the card, so every redraw
 * and turned page of it says so itself.
 */
interface Speaker {
  name: string;
  entityId?: NPCState["entity_id"];
  door?: true;
}

/**
 * One player as the scene sees them.
 *
 * The pieces are kept together because they live and die together: a player who
 * leaves takes their sprite, their legs and their stride with them, and keeping
 * that as one entry means removal cannot half-happen.
 */
interface PlayerView {
  /** The body, drawn at the projection of `pos`. */
  sprite: Phaser.GameObjects.Container;
  /**
   * Name plate: a marker, drawn above the light-map and vignette (FS-2325V §C.9), so it is
   * placed over the head each frame rather than riding in the depth-sorted container.
   */
  name: Phaser.GameObjects.Text;
  /** The title line under the name (FS-E1ZDG §K.41), stood with it; none before the pick. */
  title: NameplateTitle;
  /** Drawn separately so the legs sit beneath the body. */
  legs: Phaser.GameObjects.Graphics;
  /** Where the server last said they are (world position). */
  target: Point;
  /** The eased world position the sprite is drawn at; eases toward `target`. */
  pos: Point;
  /** One of eight world directions (FS-2325V §A.6). */
  facing: Facing8;
  walkPhase: number;
  moving: boolean;
  /**
   * The class's baked sheet (FS-2325V §E.4). When it is not `baked`, the placeholder texture,
   * facing swaps and drawn legs above stand in.
   */
  anim: CharacterAnimator;
}

/** One of the hub's residents or function NPCs, as drawn. */
interface NPCView {
  state: NPCState;
  sprite: Phaser.GameObjects.Container;
  /** A marker above the lighting (FS-2325V §C.9), placed over the head each frame. */
  name: Phaser.GameObjects.Text;
  /** A function NPC's sigil over the name (FS-MRZH7 req 4); ambient NPCs carry none. */
  sigil?: Phaser.GameObjects.Graphics;
  target: Point;
  /** Eased world position, as for players. */
  pos: Point;
  facing: Facing8;
  /**
   * Their baked sheet (FS-2325V §G), played like a player's. When it is not `baked`, the
   * placeholder textures below stand in.
   */
  anim: CharacterAnimator;
  /** The placeholder villager texture, which turns by swapping facings; unset otherwise. */
  texture?: string;
}

/**
 * What stands inside one house (FS-B0H2D R19–R22), shown only while its roof is lifted: its
 * furnishings and indoor dressing, and its hearth's or forge's light with the light's own
 * intensity, restored when the roof lifts.
 */
interface Interior {
  house: House;
  parts: (Stamp & Visible)[];
  lights: { source: LightSource; intensity: number }[];
}

/**
 * The hub: the shared world players occupy between runs.
 *
 * Server-authoritative like a run — this renders broadcast state and sends
 * intents, never simulating. The map is larger than the viewport, so the camera
 * follows the player.
 *
 * Bare in this slice: buildings arrive with I-29KSH-3, NPCs with I-29KSH-6 and I-29KSH-8.
 */
export class HubScene extends Phaser.Scene {
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: Record<"up" | "down" | "left" | "right", Phaser.Input.Keyboard.Key>;

  /** Everything the scene knows about one player, keyed by entity id. */
  private views = new Map<string, PlayerView>();
  private selfEntityID: string | null = null;
  /** The sprite the camera is latched onto, so it is latched once per sprite, not per tick. */
  private followedSprite?: unknown;

  /** Drawn once: the hub's buildings are fixed and never change. */
  private structuresDrawn = false;
  /** Drawn once, after the buildings arrive so it can avoid them. */
  private scenery?: Phaser.GameObjects.Graphics;
  /** The fire's flicker, so it reads as burning rather than painted. */
  private hearth?: Phaser.GameObjects.Graphics;
  /**
   * The hub's residents and its function NPCs, keyed by entity id.
   *
   * Residents walk, so each keeps a target the sprite eases toward — the same
   * treatment players get. Function NPCs never move, so their target simply
   * never changes.
   */
  private npcs = new Map<string, NPCView>();
  /**
   * Whose dialogue is open, if any: the UI scene draws its card and hands back the choice picked
   * (FS-TQZ5J A2 R29, R30); the town shows it again whenever what can be picked changes under it (a
   * solo start sent, or refused).
   */
  private dialogue?: OpenDialogue;
  /**
   * The gate the player stands in, by their last server-reported position and the state's gates
   * (FS-0XMCP §Requirements 10, 22): the enter and leave edges are read against it.
   */
  private atGate?: GateState;
  /** The name of the field gate the player stands in, over its signpost (FS-0XMCP §Requirements 21). */
  private fieldSign?: Phaser.GameObjects.Text;
  /** Each dev gate's plain label, while the state has that gate (FS-BDRTJ R5, R20). */
  private devGateLabels = new Map<DevDestination, Phaser.GameObjects.Text>();
  /**
   * The field-gate seam (FS-0XMCP §Requirements 21): called once each time the player steps into
   * a field gate, with the field it leads to; never while lingering, never for the Spire's gate.
   * Asks the server to walk the player into that field (FS-X2F2H §Requirements 9, 11).
   */
  onFieldGate: (destination: FieldDestination) => void = (destination) => this.enterField(destination);
  /** An enter_field has been sent and its reply has not come (FS-X2F2H §Requirements 11, 57). */
  private enteringField = false;
  /**
   * The dev runs asked for whose reply has not come: start_dev_endgame_run (FS-BDRTJ R21),
   * start_dev_room_trial (FS-JKGJF §A R4; from a party member, party entry's ready check or refusal
   * answers it too, R26).
   */
  private devRunsPending = new Set<DevRunAction>();
  /** 1, 2, 3: the UI scene's menu's while it is open and its dialogue card's while one is shown; read and dropped here then. */
  private choiceKeys: Phaser.Input.Keyboard.Key[] = [];
  private confirmKey?: Phaser.Input.Keyboard.Key;
  private interactKey?: Phaser.Input.Keyboard.Key;
  /** Shown while queued, wherever the player walks. */
  private queuePanel?: Phaser.GameObjects.Text;
  /** Beside the panel while queued: the way out of the queue (FS-G4VMQ §Requirements 15). */
  private leaveButton?: Phaser.GameObjects.Text;
  /**
   * Whether this client is in the queue (FS-G4VMQ §Requirements 11): set by a find_game reply or
   * any queue_status, cleared when the server says the player is out or the join failed.
   */
  private queued = false;
  /** A leave_queue has been sent and its reply has not come (§Requirements 12). */
  private leavePending = false;
  /** A start_solo has been sent and its reply has not come (FS-NSV3D §Requirements 2). */
  private soloPending = false;
  /**
   * The Confessor's reset (FS-8RZ51 § Change: A reset at the Confessor, U33–U35): his price card's
   * reset id, the one send of [Yes] and its wait, on the scene's clock.
   */
  private reset = passiveResetCommands(socketManager, {
    mint: uuid,
    later: (ms, fire) => {
      const timer = this.time.delayedCall(ms, fire);
      return () => timer?.remove(false);
    },
  });
  /** The own ranks held and the reset's price, from the last state (U23, U32). */
  private passives: OwnPassives = { held: false };
  /**
   * A party_enter has been sent and nothing has answered it yet: no ready check, no run, no
   * refusal (FS-BJNYC R21).
   */
  private enterPending = false;
  /**
   * A find_game has been sent from the door and nothing has answered it yet: neither the queue
   * taking the player nor a refusal (FS-BJNYC R21).
   */
  private queuePending = false;
  /** A leave_hub has been sent and its reply has not come (FS-G4VMQ §Requirements 25). */
  private leavingHub = false;
  /**
   * The letter panel's open state (FS-1GZGD R40): only the town has one. While the panel is open it
   * owns the keys, as the ESC menu does. The envelope and the panel are the UI scene's; their open state
   * is the mailbox store's, read here (FS-TQZ5J § Change: Batch 4: the mailbox, R101, R103).
   */
  private mailbox?: LetterPanelState;
  /**
   * The town's minimap at the top of the top-right column (FS-P0HSP): built with the first state
   * that carries the town's walls, from the stage create wires; gone with the visit.
   */
  private minimap?: WorldMinimapController;
  /** The town's map, built again only when its walls, gates or marked NPCs change (FS-P0HSP §C.20). */
  private readonly townPlan = new TownPlan(HUB_SIZE);
  /** What the town's minimap draws with: the scene's graphics, its canvas images and the camera's frames. */
  private minimapStage?: MinimapStage;
  /** The map mode icon's own stage, its glyph and hint (FS-56CKV §Change: Map mode icon): the scene's graphics and text. */
  private modeIconStage?: ModeIconStage;
  /** Where this browser keeps the minimap's mode, the run's key (FS-1SEF0 §A.4; FS-P0HSP §F.32). */
  private readonly minimapStore: MinimapModeStore = browserMinimapStore;
  /** Baked art (FS-2325V §B.6); an empty library draws placeholders. */
  private art!: ArtLibrary;
  /**
   * The town's groups and its own player's spec look, decided at preload (FS-1J1CB R20); the same
   * set registered in create.
   */
  private artGroups: SceneGroups = SCENE_ART.HubScene;
  /** The player bodies' spec looks, fetched as the state carries them (FS-1J1CB §C R19, R21). */
  private looks?: SpecLooks;
  /** The Spellwardens' wards and the Shadow Rangers' glooms, one per body (FS-1J1CB §E). */
  private auras?: Auras;
  /** Baked ground, when the manifest has it; otherwise the placeholder floor. */
  private groundLayer?: GroundLayer;
  /** FS-2325V §C.7: carries the player's torch, replacing the overlay pool. */
  private lightMap?: LightMap;
  /** World effects over the baked fx sheets (FS-KYPQ9 §B): the chimneys' smoke. */
  private fx?: EffectsRuntime;
  private occluders = new Occluders();
  /**
   * Each house's roof, hidden while the player stands inside it (FS-2325V §C.3), in the roof set
   * its look names (`set`). `baked` is false for the placeholder roof drawn without roof art,
   * which carries no chimney.
   */
  private roofs: {
    house: House;
    set: RoofSet;
    baked: boolean;
    parts: { setVisible(visible: boolean): unknown }[];
  }[] = [];
  /**
   * The town's buildings as the player sees them from where they stand (ADR-0036, FS-9PN7X): each
   * in both its looks, what covers the player, their silhouette and the indoor blackout. Made with
   * the houses, once per visit.
   */
  private view?: BuildingView;
  /** A building's own wall flames, lit only while the player is inside it (§D.6). */
  private buildingLights: { house: House; source: LightSource; intensity: number }[] = [];
  /** Walls of no building: drawn and faded as they always were (§E.4), hidden by footprint. */
  private looseWalls: Scenery[] = [];
  /**
   * Roof, gable and chimney pieces, and a placeholder roof, as cover: the buildings' tops, which
   * cover the player from outside like their walls (§E.1).
   */
  private roofCover: Cover[] = [];
  /**
   * The street: every scenery object with the footprint it stands on, hidden while the player is
   * in a building it is not in (§C.1, the owner's addition: by footprint, not by screen overlap).
   */
  private outdoors: Scenery[] = [];
  /** The street's lights (lamps, the brazier, the Spire's door, daylight east), dark from indoors. */
  private outdoorLights: { source: LightSource; intensity: number; at: Point }[] = [];
  /** The stash chest's plate and sigil: a function marker, shown by `markerShown` (FS-9PN7X §C.5). */
  private stashMarks: { setVisible(visible: boolean): unknown }[] = [];
  /** Each house's room, shown only under a lifted roof (FS-B0H2D R20). */
  private interiors: Interior[] = [];
  /**
   * The stash chest (FS-VPD8Y R31–33): its sprite, the frame it shows (open while this player's
   * stash is), and its marker. Drawn with the town, once per visit.
   */
  private stashChest?: { sprite: Phaser.GameObjects.Sprite; frame: ChestFrame };
  /** Says, once per rect, that a furnishing has no mirror entry and stands as a placeholder (R19). */
  private warnUnmirrored = placeholderWarning();
  private unsubscribeQueue?: () => void;

  private unsubscribeState?: () => void;
  /**
   * The last move this visit sent, which the town body walks; none yet at a start. The body may be
   * walking already: the server routes a move by the player's record, which the world left moves
   * to the town before the client hears of it, so that world's last frames (a run's stride, the
   * key held as the player died) walk the town body. The first frame sends whatever the keys say.
   */
  private lastSent?: { vx: number; vy: number };

  /**
   * Whether this start is an arrival (FS-PQ2TW R5–R8): decided once, at the world switch, and
   * handed over in the start data. A start with no verdict is no arrival. An arrival plays the
   * town's card from `create`; a return plays nothing. Walking into a town building is no world
   * switch (ADR-0015) and so never an arrival.
   */
  private arrival = false;
  /**
   * The town's arrival card (FS-PQ2TW R37): the shared piece's, told once the town's first state
   * is drawn, and leaves as the card's one switch says, ash (FS-PQ2TW §Change: Ash R53). It lets
   * its own card go at a scene end.
   */
  private readonly arrivalCard = new ArrivalCard(this, cardLeaves(this, () => this.art));
  /** The server's one-shots, held from init until create is done (FS-C4JWH Edge States). */
  private held?: HeldMessages;
  private oneShots?: OneShotHandlers;
  /**
   * The town's music (FS-28DDG R20): made with the first visit, and kept with this scene instance,
   * which is this game's, across its stops, as the fade-out outlives the stop (R3). The village's
   * on the street, the chapel's and the Inn's indoors (§ Change: The chapel's and the Inn's music).
   */
  private music?: TownMusic;
  /**
   * What the player's actions that can open or close a window, and the minimap's step, run through:
   * the game's UI bridge, to the UI scene's interface sounds (FS-TQZ5J R12, R22; FS-WDM0X S9). Its
   * game's, from create on, before anything that hears a player; until then, and in a game lent no
   * bridge, each action runs as it is. Nothing the game does on its own comes through here (S4).
   */
  private ui: WorldUi = NO_UI;
  /** Cancels the music's end listener of a start that has not reached create; create's own takes over. */
  private cancelLoadingEnd?: () => void;

  constructor() {
    super({ key: "HubScene" });
  }

  /**
   * The server's one-shots are held from here: the folk may download before create subscribes to
   * them (FS-C4JWH Edge States). Handed over at the end of create ({@link openHeldMessages}).
   * The start data says whether this start is an arrival (FS-PQ2TW R8).
   */
  init(data?: { arrival?: boolean }): void {
    this.arrival = data?.arrival ?? false;
    this.held = holdOneShots(this, socketManager, HUB_ONE_SHOTS);
    // a stop before create has no release: a sound kept for this load falls silent and is freed
    // all the same, and a destroyed game took it (FS-28DDG R13, R21)
    this.cancelLoadingEnd = onSceneEnd(this, (end) => this.music?.leave(end));
    // what the body walks is not known at a start: the first frame says (reported 2026-11-12)
    this.lastSent = undefined;
  }

  preload(): void {
    // baked world and prop art (FS-2325V §B.6), and the townsfolk (FS-C4JWH §A R4); the player's
    // own spec look with them, from the character read, by the town itself (FS-1J1CB R20)
    this.artGroups = withOwnLook(SCENE_ART.HubScene, useGameStore.getState().getActiveCharacter(), cachedArt(this));
    preloadArt(this, this.artGroups, {
      bar: () => drawTorchBar(this),
      fadeIn: true,
    });
    // the town's music, the chapel's and the Inn's with it, beside its art, so the torch bar counts
    // them; each skipped while still cached (FS-28DDG R12, R13; § Change: The chapel's and the Inn's music, M3)
    for (const track of Object.values(TOWN_TRACKS)) preloadMusic(this, track);
  }

  create(): void {
    // the world stands closer than the logical view, its HUD on a camera of its own at the logical
    // view; first, so whatever is laid out for the world camera sees its zoom (FS-ZAJMH § Change:
    // Closer world camera)
    zoomWorldView(this);
    // an arrival is dark before anything of the town is made: the world's fade-in opens on the
    // dark, and the town's name, known now, comes after its dark hold (FS-PQ2TW R11, R13)
    if (this.arrival) this.arrivalCard.play(placeCard({ world: "hub" }), { built: false });
    // the UI scene comes up over this world, and sleeps when it stops; the player's actions reach
    // its interface sounds from here on (FS-TQZ5J R3, R9, R12)
    this.ui = reportWorld(this, "hub", this.worldSide());
    // Clamped in projected space: the camera sees the diamond, and the dark beyond
    // its corners is the background colour. FS-2325V §A.3, §A.7.
    const bounds = projectedBounds(HUB_SIZE.width, HUB_SIZE.height, CAMERA_MARGIN);
    boundCamera(this.cameras.main, bounds);
    this.cameras.main.setBackgroundColor(BARROW_HEX.pitch);

    ensureCharacterTextures(this);
    this.art = registerArt(this, this.artGroups);
    this.looks = new SpecLooks(this.art, onDemandArt(this, this.art), containedBodies(this.views), this.artGroups);
    this.auras = new Auras(this, this.art, { reducedMotion: prefersReducedMotion() });
    this.occluders = new Occluders();
    // The run's hand, so hub and run share one pointer (FS-KYPQ9 §H.3), pressed under a held left
    // button (§ Change: The pressed hand); the browser's `default` without its sheet. Nothing
    // hostile here, so no strike-mark.
    ensurePointerLook(this, this.art)?.base("hand");

    // Baked ground with dirt paths when the manifest has it (FS-2325V §C.1), running on past
    // the edge at the gates and fading into the dark there (FS-0XMCP R18).
    this.groundLayer = GroundLayer.available(this.art, "hub")
      ? new GroundLayer(this, this.art, {
          width: HUB_SIZE.width,
          height: HUB_SIZE.height,
          kind: "hub",
          paths: PATHS.map(([x, y, width, height]) => ({ x, y, width, height })),
          aprons: HUB_APRONS,
          look: this.townGround(),
        })
      : undefined;
    if (!this.groundLayer) this.drawGround();
    this.bindInput();
    this.bindMinimapKey();
    this.bindMinimapPointer();

    // Lit like a run, in warm dusk rather than barrow dark (FS-2325V §C.8): the
    // light-map with the player's torch, then the vignette and dust above it.
    const lightMap = new LightMap(this, AMBIENT.hub);
    this.lightMap = lightMap;
    createAtmosphere(this);
    // under the light-map like everything in the world (FS-KYPQ9 §A.6, §B.8)
    this.fx = new EffectsRuntime(this, this.art, lightMap);

    this.unsubscribeState = socketManager.onGameStateUpdate((state) =>
      this.renderState(state),
    );

    this.listenForQueue();
    // the chat window is the UI scene's, built as the town is reported: it reads the town's part of who
    // owns Enter and Esc in its blockers, and keeps a half-typed line while the letter panel, opened by a
    // press, holds the keys (FS-1GZGD R40; FS-TQZ5J § Change: Batch 6, R125, R126)
    // T and the party panel, the invite prompts and the ready check are the UI scene's: it asks the
    // town to close its letter panel as the panel opens, and reads the town's refusal and its popups'
    // covers in its report (FS-TQZ5J § Change: Phase 2: the party, R36, R38, R39)
    // the mailbox's envelope and letter panel are the UI scene's, built as the town is reported; the
    // town reads the letter panel's open state from the mailbox store (FS-TQZ5J § Change: Batch 4, R101, R103)
    this.mailbox = letterPanelState();

    // the town's minimap, built with the first state that carries the walls (FS-P0HSP §A.1); as
    // the overlay, held against the screen from the main camera's frames (FS-1SEF0 §C.19)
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

    // the HUD back to its anchors whenever the logical view changes (FS-ZAJMH R12, R13)
    relayoutOn(this, () => this.relayoutHud());

    this.enterMusic();
    this.listenForEnd();
    this.openHeldMessages();
  }

  /**
   * What the town reports with its name (FS-TQZ5J R9, R11): its windows and its dialogue as they are
   * when read, and its answers to the UI scene's requests. The corner row's presses come as these
   * (R14): Menu the menu's path, Inventory and Character I's and C's, Party T's, each under its own
   * refusals; the Mailbox's slot is the town's envelope.
   */
  private worldSide(): WorldSide {
    return {
      windows: () => this.windows(),
      blockers: () => this.blockers(),
      facts: () => this.facts(),
      // the menu opens over no window (FS-3EBCA R17): the letter panel goes; the gear overlay and the
      // party panel are the UI scene's, shut as its menu opens
      heardUi: (ui, was) => {
        if (ui.menuOpen && !was.menuOpen) this.closeLetter();
      },
      answer: answering({
        // one Esc step each (FS-TQZ5J R17): the dialogue's Esc is its dismiss; the party panel and the
        // gear overlay are the UI scene's own (§ Change: Phase 2, R39; § Change: Phase 3, R55), and a
        // panel of theirs opening asks the letter panel to close (FS-3EBCA R16)
        close: {
          letter: () => this.mailbox?.close(),
          dialogue: () => this.dismissDialogue(),
        },
        // a row of the dialogue card, picked by the pointer or its key (FS-TQZ5J A2 R30)
        pickDialogue: (id) => this.pickDialogue(id),
        leaveQueue: () => this.leaveQueue(),
        changeCharacter: () => this.changeCharacter(),
        // the OPTIONS Music row, applied to the town's music at once (FS-TQZ5J R19)
        musicLevel: (level) => this.music?.setLevel(level),
      }),
    };
  }

  /** What the town's ESC menu reads (FS-TQZ5J R9, R16): the queue it offers a way out of, and a Change character unanswered. */
  private facts(): WorldFacts {
    return { ...NO_FACTS, queued: this.queued, leaving: this.leavingHub };
  }

  /**
   * Whether the UI scene owns the screen: its menu slot filled (FS-TQZ5J R10), the ESC menu or OPTIONS, the
   * destroy confirm open (FS-DQ0VV R18), or a tutorial card standing (FS-PG5A4 R10). Every guard that read
   * the town's own menu reads this.
   */
  private get uiOwnsScreen(): boolean {
    return screenOwned(this.ui.ui);
  }

  /** The open card is the Spire door's panel, as the card itself says (its speaker). */
  private get doorOpen(): boolean {
    return this.dialogue?.who.door === true;
  }

  /**
   * What keeps the town's screen now (FS-TQZ5J R9): its NPC dialogue, open; and the town's part of the
   * party panel's refusal, its dialogue (FS-R82NV R28; FS-3EBCA R8): the menu is the UI scene's own, and
   * neither the inventory nor the character panel refuses it (it opens over them, § Change C8), nor
   * the letter panel (it closes as the panel opens, § Change C9); and what hides the invite prompts
   * and the ready check, `coversPopups` (§ Change: Phase 2: the party, R38); the town's part of the gear
   * overlay's refusal, its dialogue: the menu is the UI scene's own (§ Change: Phase 3, R55).
   */
  private blockers(): WorldBlockers {
    return {
      dialogue: !!this.dialogue,
      party: !!this.dialogue,
      popups: this.coversPopups(),
      gear: !!this.dialogue,
      // the town's part of who owns Enter and Esc: a dialogue or the letter panel (FS-WJGFJ R27; FS-TQZ5J
      // § Change: Batch 6, R126); the menu and the gear overlay are the UI scene's own
      chat: !!this.dialogue || !!this.mailbox?.isOpen(),
      // a tutorial card waits for the town's arrival card to leave (FS-PG5A4 R19)
      tutorial: this.arrivalCard.up,
    };
  }

  /**
   * Which of the town's windows are open now, as its report to the UI bridge reads them (FS-TQZ5J R9;
   * FS-WDM0X S8): the letter panel. Inventory and Character are the UI scene's (§ Change: Phase 3, R55).
   */
  private windows(): WorldWindows {
    return { letter: this.mailbox?.isOpen() ?? false };
  }

  /** Whether the UI scene's gear overlay is open now, either panel (§ Change: Phase 3, R53). */
  private get gearOpen(): boolean {
    return !!(this.ui.ui.inventory || this.ui.ui.character);
  }

  /**
   * Whether the gear overlay is open in stash mode, as the UI scene's gear reports it (FS-VPD8Y R34);
   * absent before its first report, which reads as closed.
   */
  private get stashOpen(): boolean {
    return !!this.ui.ui.stash;
  }

  /** Whether the gear overlay is open in forge mode, as the UI scene's gear reports it (FS-3R0CV R17). */
  private get forgeOpen(): boolean {
    return !!this.ui.ui.forge;
  }

  /** The town's music rises as the hub is entered; release() tells it the hub was left (FS-28DDG R2). */
  private enterMusic(): void {
    this.music ??= townMusic((track) => sceneMusicStage(this, track), browserMusicStore);
    this.music.enter(this.musicPlace);
  }

  /**
   * Where the player stands, as the town's music hears it: the chapel, the Inn, or anywhere else,
   * the street and every other house (§ Change: The chapel's and the Inn's music, M1).
   */
  private get musicPlace(): TownPlace {
    const house = this.playerBuilding;
    if (house && isChapel(house)) return "chapel";
    if (house && isInn(house)) return "inn";
    return "street";
  }

  /** A window opening closes the letter panel first (FS-3EBCA R16). */
  private closeLetter(): void {
    if (this.mailbox?.isOpen()) this.mailbox.close();
  }

  /** What the server sent while the hub loaded, to the listeners create has made, in order. */
  private openHeldMessages(): void {
    this.held?.replay(this.oneShots ?? {});
  }

  /** A stop, or the game's destroy while in the hub (the page unmounts), which skips SHUTDOWN. */
  private listenForEnd(): void {
    this.cancelLoadingEnd?.();
    this.cancelLoadingEnd = undefined;
    onSceneEnd(this, (end) => this.release(end));
  }

  /**
   * The logical view changed (FS-ZAJMH R13): what keeps to the right or the centre goes back to
   * its anchor, open panels included, their state untouched. The chat window and the party frames
   * keep to the left, which a width change does not move; the gear overlay follows Phaser's
   * resize itself.
   */
  private relayoutHud(): void {
    this.arrivalCard.relayout();
    this.minimap?.place();
    if (this.queuePanel?.active) {
      this.queuePanel.setX(viewport.centerX);
      if (this.leaveButton?.visible) this.showLeaveButton();
      // moved, not made again: rasterised at the render scale of now (FS-ZAJMH R5)
      crispen([this.queuePanel, this.leaveButton]);
    }
  }

  /**
   * What the queue tells this client, from asking in to being moved out, what it is told back,
   * and the hub's answer to leaving it. Released as one in release(), so no visit's listener
   * outlives it.
   */
  private listenForQueue(): void {
    // Queue progress follows the player rather than pinning them to a popup:
    // they keep walking while they wait, so the panel has to be visible from
    // anywhere. FS-29KSH §Requirements 25, 27.
    const queueStatus = (payload: { current?: number; total?: number }) =>
      this.showQueueProgress(payload?.current ?? 0, payload?.total ?? 0);
    socketManager.on("queue_status", queueStatus);
    // The reply to joinQueue's find_game: a refusal goes to its own error listener below, so
    // hearing it here at all means the server took the entry (FS-G4VMQ §Requirements 11). The door
    // waited for it with its panel up; the queue's own panel takes over (FS-BJNYC R21).
    socketManager.on(ActionType.Find_Game, () => {
      this.queued = true;
      this.queuePending = false;
      if (this.doorOpen) this.closeDialogue();
    });
    // A match on another server: the move happens behind this panel, and the
    // host's world_entered switches the scene. A refused move leaves the player
    // here, so say so. FS-K2HKP §Requirements 29, 31.
    const handoff = () => {
      this.showQueueProgressText("Joining the delve…");
      // too late to leave: the player is being moved (FS-G4VMQ §Requirements 16)
      this.leaveButton?.setVisible(false);
    };
    socketManager.on("world_handoff", handoff);
    const handoffFailed = () => {
      // the seat is released and the entry is gone (FS-K2HKP §Requirements 25)
      this.leftQueue();
      this.showQueueProgressText("The delve could not be joined.");
    };
    socketManager.on("world_handoff_failed", handoffFailed);
    // The reply is the truth: the server answers only once the entry is removed (FS-K2HKP
    // §Requirements 7), so the panel comes down on its word and never on the press. A refusal
    // keeps everything and says why, so the player can ask again. FS-G4VMQ §Requirements 13, 14, 17.
    // A reply after the handoff already failed finds nothing to leave and changes nothing.
    socketManager.on(ActionType.LeaveQueue, () => {
      if (!this.queued) return;
      this.queueGone();
    });
    socketManager.onError(ActionType.LeaveQueue, (info) => {
      if (!this.leavePending) return;
      this.leavePending = false;
      this.notice(info.message ?? "Could not leave the queue, please try again.");
    });
    // A solo start the server would not give: the choice comes back and the door says why in its
    // own panel, or in passing once the door has closed (FS-NSV3D §Requirements 5; FS-BJNYC R22).
    // Success needs no listener: it is the world_entered that switches the scene (§Requirements 6).
    socketManager.onError(ActionType.StartSolo, (info) => {
      if (!this.soloPending) return;
      this.soloPending = false;
      this.refused(spireRefusalCopy(info.reason, info.message, "The way is shut for now. Ask again."));
    });
    // A find_game the server would not take (a party member, unreadable gear, or away from the
    // door): the player is not queued and stays where they stand, told why by the door they asked,
    // or in passing (FS-BJNYC R22). One arriving while queued is a random match called off: the
    // match already took the player out, so the queue comes down with the words (FS-988SM R8a, R24).
    socketManager.onError(ActionType.Find_Game, (info) => {
      const words = spireRefusalCopy(info.reason, info.message, "The delve will not gather for you yet. Ask again.");
      if (this.queued) {
        this.queueGone();
        return this.refused(words);
      }
      if (!this.queuePending) return this.notice(words);
      this.queuePending = false;
      this.refused(words);
    });
    // Leaving for the roster (FS-G4VMQ §Requirements 25): the body goes with the server's word,
    // not the press, so the scene switches on world_left. A refusal (queued, or no longer here)
    // gives the row back and says why in passing; the player stays where they stand.
    socketManager.on("world_left", () => {
      if (!this.leavingHub) return;
      this.leavingHub = false;
      // the roster cannot answer an invite, so its prompts go here; the party stays, and the roster
      // marks its character (FS-NCC9J §Change: Changing character leaves the party, C8, C9). An
      // invite left open lapses in its minute, or is spent if they come back as another (C2)
      usePartyStore.getState().forgetInvites();
      this.scene.start("MainMenuScene");
    });
    socketManager.onError(ActionType.LeaveHub, (info) => {
      if (!this.leavingHub) return;
      this.leavingHub = false;
      // Change character comes back on the menu (FS-TQZ5J R9)
      this.ui.changed();
      this.notice(info.message ?? "The hub will not let you go yet. Ask again.");
    });
    // A field that would not take the player (FS-X2F2H §Requirements 10, 60): they stay where
    // they stand, told why in the client's words, and the next step into the gate asks again.
    // Success needs no listener: world_entered switches the scene.
    socketManager.onError(ActionType.EnterField, (info) => {
      if (!this.enteringField) return;
      this.enteringField = false;
      this.notice(fieldRefusalCopy(ActionType.EnterField, info.reason));
    });
    // A dev run (the endgame test run, the room trial) refused in start_solo's words (FS-BDRTJ
    // R21, R22; FS-JKGJF §A R5, R7): said in passing, as a refused field entry is, and the next
    // step into the gate asks again. Success needs no listener: world_entered switches the scene,
    // as it does for start_solo.
    for (const action of DEV_RUN_ACTION_LIST) {
      socketManager.onError(action, (info) => {
        if (!this.devRunsPending.delete(action)) return;
        this.notice(spireRefusalCopy(info.reason, info.message, "The way is shut for now. Ask again."));
      });
    }
    // The Confessor's reset refused, every refusal claimed so none reaches the fatal handler, or given
    // up after its wait (FS-8RZ51 § Change: A reset at the Confessor, U34, U35). Success needs no
    // listener: the next state shows it.
    this.reset.listen((heard) => this.resetAnswered(heard));
    // A party_enter is answered by the ready check opening (I-BJNYC-5 draws it), by the run's
    // world_entered switching the scene, or by a refusal: the choice comes back on any of them.
    // A refusal is also said by the open door in its own words (FS-BJNYC R21, R22); the chat's line
    // for it is the party store's, as for every party notice, and is not this listener's.
    // A party member's start_dev_room_trial is answered by party entry too, so the same two end the
    // trial gate's wait, and the next step in asks again (FS-JKGJF §Change: Every variant in the
    // trial, R26).
    const readyCheck = () => {
      this.devRunsPending.delete(ActionType.StartDevRoomTrial);
      this.enterAnswered();
    };
    socketManager.on("party_ready_check", readyCheck);
    const partyNotice = (notice: PartyNoticePayload) => {
      if (!PARTY_ENTER_REFUSALS.has(notice?.code)) return;
      this.devRunsPending.delete(ActionType.StartDevRoomTrial);
      if (!this.enterPending) return;
      this.enterAnswered();
      const words = partyEnterDoorText(notice);
      if (words !== null && this.doorOpen) this.openDoor(words);
    };
    socketManager.on("party_notice", partyNotice);
    // the server's one-shots, held while the hub loaded (FS-C4JWH Edge States)
    this.oneShots = {
      queue_status: queueStatus,
      world_handoff: handoff,
      world_handoff_failed: handoffFailed,
      party_ready_check: readyCheck,
      party_notice: partyNotice,
    };
    // The door is drawn for the player's place in the party; a place changed while it stands open
    // (handed the lead, the lead handed on, out of the party) draws it again in the new order, on
    // its opening line: a refusal said for the old place no longer holds (FS-BJNYC R20).
    const unsubscribeParty = usePartyStore.subscribe((state, prev) => {
      if (this.doorOpen && partyStanding(state.party) !== partyStanding(prev.party)) this.openDoor();
    });
    this.unsubscribeQueue = () => {
      unsubscribeParty();
      socketManager.off("party_ready_check");
      socketManager.off("party_notice");
      socketManager.off("queue_status");
      socketManager.off(ActionType.Find_Game);
      socketManager.offError(ActionType.Find_Game);
      socketManager.off("world_handoff");
      socketManager.off("world_handoff_failed");
      socketManager.off(ActionType.LeaveQueue);
      socketManager.offError(ActionType.LeaveQueue);
      socketManager.offError(ActionType.StartSolo);
      socketManager.offError(RESET_PASSIVE_TREE);
      socketManager.off("world_left");
      socketManager.offError(ActionType.LeaveHub);
      socketManager.offError(ActionType.EnterField);
      for (const action of DEV_RUN_ACTION_LIST) socketManager.offError(action);
    };
  }

  /**
   * Everything one visit made is let go here. Phaser reuses the scene instance for the next
   * visit, and a reference to something the last visit's display list destroyed draws nothing
   * (commit 0a35e36): forget it, and make it again only while it is `.active`. On the game's
   * destroy the scene's plugins are already gone and are asked nothing (`SceneEnd`).
   */
  private release(end: SceneEnd): void {
    // the music falls away on the game's step, past this stop; a destroyed game took it (FS-28DDG R3, R21)
    this.music?.leave(end);
    this.unsubscribeState?.();
    this.unsubscribeQueue?.();
    this.held = undefined;
    this.oneShots = undefined;
    this.views.clear();
    this.auras?.clear();
    this.auras = undefined;
    this.npcs.clear();
    this.closeDialogue();
    // no reset card or wait outlives the visit (FS-8RZ51 § Change: A reset at the Confessor, Edge States: disconnect)
    this.reset.forget();
    this.passives = { held: false };
    // the chimneys' smoke, puffs still burning out too: none outlives this scene instance
    this.fx?.clearAll();
    this.fx = undefined;
    // the scene clock stops with the scene, so the flicker goes with it
    this.hearth = undefined;
    this.structuresDrawn = false;
    this.scenery = undefined;
    this.lightMap = undefined;
    this.groundLayer = undefined;
    this.minimap?.destroy();
    this.minimap = undefined;
    this.minimapStage = undefined;
    this.modeIconStage = undefined;
    // leaving the town closes the panel and stops mail_arrived fetching (FS-1GZGD Edge States): the
    // UI scene's mailbox goes as the town leaves (FS-TQZ5J § Change: Batch 4, R110)
    this.mailbox = undefined;
    this.queuePanel = undefined;
    this.leaveButton = undefined;
    this.queued = false;
    // the next visit rebuilds every sprite; the camera must latch onto the new body
    // whatever its entity id, so neither survives the visit
    this.selfEntityID = null;
    this.followedSprite = undefined;
    // the next visit steps into whatever gate it starts in
    this.atGate = undefined;
    this.dropFieldSign();
    this.dropDevGateLabels();
    this.leavePending = false;
    this.soloPending = false;
    this.enterPending = false;
    this.queuePending = false;
    this.leavingHub = false;
    this.enteringField = false;
    this.devRunsPending.clear();
    this.roofs = [];
    // the display list destroyed its buildings and Graphics; the next visit makes its own
    this.view?.destroy();
    this.view = undefined;
    this.buildingLights = [];
    this.looseWalls = [];
    this.roofCover = [];
    this.outdoors = [];
    this.outdoorLights = [];
    this.stashMarks = [];
    this.interiors = [];
    this.stashChest = undefined;
    // a destroyed game took its input manager, the cursor and the captures with it
    if (end === "shutdown") this.handBackInput();
  }

  /** What the visit left on the game's input, which Phaser keeps across stops (`SceneEnd`). */
  private handBackInput(): void {
    // the hand stays: the menus the hub hands over wear it too (FS-KYPQ9 § Change: The pressed
    // hand, and the hand on the menus, P7)
    releaseCaptures(this.input.keyboard, [
      ...Object.values(this.cursors ?? {}),
      ...Object.values(this.wasd ?? {}),
      this.interactKey,
      this.confirmKey,
      ...this.choiceKeys,
    ]);
  }

  update(time: number, delta: number): void {
    this.sendMovementIntent();
    this.easeTowardServerPositions(time, delta);
    this.followMapOverlay();
    this.keepMapNameClear();
    this.offerConversation();
    this.updateBuildings();
    this.music?.moveTo(this.musicPlace);
    this.hideWhoIsElsewhere();
    this.followAuras(time);
    this.showStashChest();
    this.carryTheTorch(time, delta);
  }

  /** The stash chest stands open while this player's stash is (FS-VPD8Y R32, v1 pick). */
  private showStashChest(): void {
    const chest = this.stashChest;
    if (!chest) return;
    const frame = chestFrame(this.stashOpen);
    if (frame === chest.frame) return;
    chest.frame = frame;
    showState(chest.sprite, this.art, CHEST.sheet, frame, CHEST.placeholder[frame]);
  }

  /**
   * Restamps the light-map with the player's torch on the player's drawn
   * position, and eases whatever stands over them (FS-2325V §C.5, §C.7).
   */
  private carryTheTorch(time: number, delta: number): void {
    const self = this.selfEntityID ? this.views.get(this.selfEntityID) : undefined;
    const body = self?.sprite.getByName("body") as Phaser.GameObjects.Sprite | null | undefined;

    this.lightMap?.carry(self ? { x: self.sprite.x, y: self.sprite.y } : null);
    this.lightMap?.update(time);
    this.occluders.update(
      self && body ? { bounds: body.getBounds(), depth: self.sprite.depth } : null,
      delta,
    );
  }

  /**
   * The town's buildings for where the player stands, each frame (FS-9PN7X §A–§E): the run's
   * inside test, on world positions (FS-2325V §C.3). Stepping in snaps that house to its interior
   * look, roof lifted (§B.6), its room shown and lit (FS-B0H2D R20, R22), and everything outside
   * it goes: hidden by footprint (§C.1) and dark (§D). Out on the street every house is closed
   * again, and a house that covers the player shows them through it as a silhouette (§E).
   */
  private updateBuildings(): void {
    const self = this.selfEntityID ? this.views.get(this.selfEntityID) : undefined;
    const body = self?.sprite.getByName("body") as Phaser.GameObjects.Sprite | null | undefined;
    // a layered figure is silhouetted whole (FS-4X983 R20)
    const head = self?.sprite.getByName("head") as Phaser.GameObjects.Sprite | null | undefined;
    const figure: Figure | undefined =
      self && body
        ? { body, ...(head?.visible ? { head } : {}), bounds: body.getBounds(), depth: self.sprite.depth }
        : undefined;
    this.view?.update(self?.pos, figure);
  }

  /** The house the player stands in, if any. */
  private get playerBuilding(): House | undefined {
    return this.view?.building;
  }

  /**
   * What hides by footprint with the player's house (§C.1): the roofs, only ever seen from the
   * street (their own house's is lifted, every other is outside it); walls of no house; and the
   * street's scenery, so nothing tall just outside (a lamp, a barrel, a tree) stands in front of
   * the room or above it.
   */
  private sceneryByFootprint(): Scenery[] {
    return [...this.roofs.map(({ parts }) => ({ parts })), ...this.looseWalls, ...this.outdoors];
  }

  /**
   * Whatever stands in the town besides the walls, for the blackout's mask (FS-9PN7X §D): every
   * player and NPC, body and legs, from their eased position (their plates stand over the dark),
   * and each house's furnishings, dressing and stash chest, standing in that house.
   */
  private *occupants(): Iterable<Occupant> {
    for (const view of this.views.values()) yield { parts: [view.sprite, view.legs], at: view.pos };
    for (const npc of this.npcs.values()) yield { parts: [npc.sprite], at: npc.pos };
    for (const { house, parts } of this.interiors)
      yield { parts, at: { x: house.x + house.width / 2, y: house.y + house.height / 2 } };
  }

  /**
   * The street's lights while the player is indoors (§C.1, the owner's addition): a lamp whose
   * footprint is outside their house goes dark, pool and halo. Back on the street, all are lit.
   */
  private showOutdoorLights(): void {
    for (const light of this.outdoorLights)
      light.source.intensity = this.view?.hidden(light.at) ? 0 : light.intensity;
  }

  /**
   * Each house's furnishings and indoor dressing show only while its roof is lifted, and its
   * hearth or forge lights only then (FS-B0H2D R20, R22): the pool goes dark under the roof, and
   * the flame's halo is gated by the light-map's under-roof test besides.
   */
  private showInteriors(): void {
    for (const { house, parts, lights } of this.interiors) {
      const open = house.id === this.playerBuilding?.id;
      parts.forEach((p) => p.setVisible(open));
      lights.forEach((l) => (l.source.intensity = open ? l.intensity : 0));
    }
    // the house's own wall flames too (FS-9PN7X §D.6): from outside the room is closed
    for (const l of this.buildingLights)
      l.source.intensity = l.house.id === this.playerBuilding?.id ? l.intensity : 0;
  }

  /**
   * The one hide rule (FS-9PN7X §C.1): whoever stands in a house the player is not in, or out of
   * the house the player is in, is hidden, body, legs and name plate, read each frame from their
   * eased world position. NPCs and other players alike, the party too (§C.4). The plates stand
   * over the blackout, so they are hidden here, never left to it (§C.2). A function NPC's plate
   * and sigil, and the stash chest's, stay over a closed house so the street can find the shop,
   * but go with everything else while the player is in another house (§C.5). The player is never
   * hidden (§C.3).
   */
  private hideWhoIsElsewhere(): void {
    const hidden = (at: Point) => this.view?.hidden(at) ?? false;
    const markerShown = (at: Point) => this.view?.markerShown(at) ?? true;
    for (const npc of this.npcs.values()) {
      const shown = !hidden(npc.pos);
      const marked = shown || (isFunctionNPC(npc.state) && markerShown(npc.pos));
      npc.sprite.setVisible(shown);
      npc.name.setVisible(marked);
      npc.sigil?.setVisible(marked);
    }
    // the player's own house is picked by the same rule, so the rule never hides the player
    for (const view of this.views.values()) {
      const shown = !hidden(view.pos);
      view.sprite.setVisible(shown);
      view.name.setVisible(shown);
      view.title.setVisible(shown);
      view.legs.setVisible(shown);
    }
    const stash = markerShown(HUB_STASH_CHEST.at);
    this.stashMarks.forEach((m) => m.setVisible(stash));
  }

  /**
   * Every body's aura on its drawn feet, read after the hide rule so it hides with its body in the
   * frame the body does (FS-1J1CB R35). The town has no deaths.
   */
  private followAuras(time: number): void {
    if (!this.auras) return;
    for (const [id, view] of this.views)
      this.auras.follow(id, view.sprite.visible ? view.pos : null, view.anim.crown, time);
  }

  /**
   * Opens a dialogue when the player presses to talk: the Spire door's panel inside the Spire
   * gate (FS-0XMCP §Requirements 10), otherwise whoever stands close enough. Joining the queue
   * still takes a choice, never a collision. FS-29KSH §Requirements 24.
   */
  private offerConversation(): void {
    if (!this.interactKey) return;

    // The menu owns the keyboard while it is open (FS-G4VMQ §Requirements 5), and so does the
    // letter panel (FS-1GZGD R40): a press to talk is read and dropped, so it does not open a
    // dialogue the moment either closes. Enter and 1–3 are the UI scene's menu's while it is open
    // (FS-TQZ5J R18): read and dropped here too, so a press made under the menu never answers a
    // dialogue opened later.
    if (this.uiOwnsScreen || this.mailbox?.isOpen()) {
      Phaser.Input.Keyboard.JustDown(this.interactKey);
      if (this.uiOwnsScreen) this.dropMenuKeys();
      return;
    }

    // While a dialogue is open the same keys answer it, so a player never has to reach for the
    // mouse to finish what the keyboard started: E, Enter and 1–3 are its card's, read by the UI
    // scene, and its Esc the UI scene's step (FS-TQZ5J A2 R31, R17). The town's own are read and
    // dropped, so a key is never acted on by both.
    if (this.dialogue) {
      this.dropDialogueKeys();
      return;
    }

    if (!Phaser.Input.Keyboard.JustDown(this.interactKey)) return;

    // E over the open overlay wears or takes off what is hovered, and talks to no one (FS-HRH2J R10):
    // the UI scene's, while its inventory is open (FS-TQZ5J § Change: Phase 3, R56)
    if (this.ui.ui.inventory) return;

    // E inside the gate reopens a panel dismissed there
    if (this.atGate?.destination === "spire") {
      this.greetAtDoor();
      return;
    }

    const self = this.selfEntityID ? this.views.get(this.selfEntityID) : undefined;
    if (!self) return;

    // The nearest in range answers, so in a crowded room it is the one the player stepped up to
    // (FS-B0H2D R28); the stash chest is one of them, and a nearer NPC wins (FS-VPD8Y R34). The
    // chest is offered only from inside its store, never through the wall (FS-B0H2D R14).
    const reachable: { at: Point; who: NPCState | "stash" }[] = [
      ...[...this.npcs.values()].map(({ state, pos }) => ({ at: pos, who: state })),
      ...(this.inStashStore(self.pos) ? [{ at: HUB_STASH_CHEST.at, who: "stash" as const }] : []),
    ];
    const nearest = nearestInReach(self.pos, reachable, NPC_TALK_RANGE);
    // one press, one sound: the UI scene's gear plays the chest's lid, `stash_open`, as the press's sound in
    // place of the window rule's inventory_open (FS-WDM0X S2 as amended 2026-11-14; FS-AND39 R6)
    if (nearest === "stash") this.ui.act(() => this.ui.gear({ kind: "openStash" }));
    else if (nearest) this.openDialogue(nearest);
  }

  /**
   * Whether `pos` stands in the house that holds the stash chest: the scene's inside test on the
   * town's drawn houses. False before the walls are drawn.
   */
  private inStashStore(pos: Point): boolean {
    const store = this.roofs.find((r) => insideHouse(HUB_STASH_CHEST.at, r.house))?.house;
    return !!store && insideHouse(pos, store);
  }

  /**
   * The server ticks at 30Hz and the screen redraws at 60. Applying broadcast
   * positions directly makes every player — including your own — teleport twice
   * per three frames, which reads as juddering, and the camera chasing a target
   * that jumps is worse still. So sprites ease toward the last known position
   * instead, the same way the run scene does.
   */
  private easeTowardServerPositions(time: number, delta: number): void {
    // Easing happens in world space; the projection is applied only to draw.
    for (const npc of this.npcs.values()) {
      easeToward(npc.pos, npc.target);
      standAt(npc.sprite, npc.pos, 1);
      // folk idle and walk on their own legs, read off the position just drawn
      const body = npc.sprite.getByName("body") as Phaser.GameObjects.Sprite | null;
      if (npc.anim.baked && body) npc.anim.show(body, npc.anim.step(npc.pos, time, delta, false));
      this.placeMarker(npc.sprite, npc.name, npc.anim, npc.sigil);
    }

    for (const view of this.views.values()) {
      const { sprite, pos, target } = view;

      easeToward(pos, target);
      standAt(sprite, pos, 1);
      this.placeName(view);

      // A baked sheet walks and idles on its own legs, read off the position just
      // drawn; the hub has no attacks and no deaths.
      if (view.anim.baked) {
        const body = sprite.getByName("body") as Phaser.GameObjects.Sprite | null;
        // a layered figure's head on the body's frame (FS-4X983 R19)
        const head = (sprite.getByName("head") as Phaser.GameObjects.Sprite | null) ?? undefined;
        if (body) view.anim.show(body, view.anim.step(pos, time, delta, false), head);
        continue;
      }

      // Legs follow the eased sprite rather than the raw server position, and
      // sit just beneath the body on the same footprint.
      view.legs.setDepth(worldDepth(pos.x, pos.y, 0));
      drawPlayerLegs(
        view.legs,
        sprite.x,
        sprite.y,
        nearestScreenFacing(view.facing),
        view.walkPhase,
        view.moving,
        BARROW_HEX.ink,
      );
    }
  }

  /**
   * The floor and the map edge. The edge is drawn, not simulated: the server
   * clamps movement to the world's bounds, so there are no wall entities here.
   */
  private drawGround(): void {
    // Drawn in world coordinates on a plane that carries the projection, so the
    // map is the diamond and the camera background fills the corners around it.
    const plane = addWorldPlane(this);
    plane.root.setDepth(0);

    const ground = this.add.graphics();
    ground.fillStyle(BARROW_HEX.charcoal, 1);
    ground.fillRect(0, 0, HUB_SIZE.width, HUB_SIZE.height);

    ground.lineStyle(4, BARROW_HEX.brass, 0.4);
    ground.strokeRect(0, 0, HUB_SIZE.width, HUB_SIZE.height);
    plane.surface.add(ground);
  }

  /**
   * Trees, grass and a fire, the lamp posts that light the paths, and the town's
   * props and dressing.
   *
   * Baked props where the manifest has them (FS-2325V §C.1, §C.5, §C.7): trees,
   * bushes, a brazier on the hearth and lamp posts, the brazier and the lamps
   * declaring their light. The market stalls, carts, well, crates and fences are
   * baked too (FS-KYPQ9 §A.2) and keep their placeholder drawing only for when
   * their sheet is missing; the dressing (FS-KYPQ9 §A.5) has no placeholder. Each
   * house's roof gets its chimney and smoke here too (FS-KYPQ9 §A.6).
   *
   * All client-side and none of it blocks: anything a player can walk into is a
   * building, and buildings are server entities so that collision and shape come
   * from one source. Scenery has no such obligation, so it costs the broadcast
   * nothing.
   *
   * The fire is ember, not amber. On the canvas amber means *interactable*, and
   * a player cannot do anything with this one — an amber thing you cannot act on
   * is a defect (docs/design-guideline.md).
   */
  private drawScenery(walls: WallState[]): void {
    if (this.scenery || walls.length === 0) return;

    // Buildings are server entities and scenery is not, so the two are separate
    // lists of fixed coordinates with nothing but a person comparing them. A
    // tree grew inside a wall twice before this; now the scene simply declines
    // to draw anything standing in one.
    // Buildings are wider than their walls: the roof overhangs by ROOF_EAVE on
    // every side, and a prop clearing the wall by five pixels still ends up
    // sliced by the eave. The guard clears what a building *looks* like: its
    // whole footprint, not only its walls, since a room's floor is now open
    // ground a prop could otherwise stand on (FS-B0H2D: indoor dressing is its
    // own list, drawn with the interior).
    const footprints = [
      ...walls.map((w) => ({ x: w.position.x, y: w.position.y, width: w.width, height: w.height })),
      ...housesFrom(walls),
    ];
    const blocked = (x: number, y: number, radius: number) =>
      footprints.some(
        (f) =>
          x + radius >= f.x - ROOF_EAVE &&
          x - radius <= f.x + f.width + ROOF_EAVE &&
          y + radius >= f.y - ROOF_EAVE &&
          y - radius <= f.y + f.height + ROOF_EAVE,
      );

    // trodden paths lie on the ground, under everything else; baked ground lays
    // them as dirt tiles already
    const ground = addWorldPlane(this);
    ground.root.setDepth(2);
    const scenery = this.add.graphics();
    ground.surface.add(scenery);
    for (const [x, y, w, h] of this.groundLayer ? [] : PATHS) {
      scenery.fillStyle(BARROW_HEX.barrowBrown, 0.22);
      scenery.fillRect(x, y, w, h);
    }

    const baked = this.art.available;
    /** A baked prop on a footprint; tall ones fade over the player, lit ones light. */
    const place = (
      sheet: string,
      at: Point,
      index: number,
      tall: boolean,
      query: { animation?: string; layer?: number } = {},
    ) => {
      const { sprite, light } = addProp(this, this.art, sheet, at, { index, ...query });
      if (tall) this.occluders.add([sprite]);
      this.outdoors.push({ parts: [sprite], at });
      if (light) this.addOutdoorLight(light, at);
      return sprite;
    };
    const placeSpot = (s: PropSpot) =>
      place(s.sheet, s.at, s.index ?? 0, !!s.tall, { animation: s.animation });
    /** A one-tile piece cut short at its far end (a fence's or a low wall's last): only `keep` shows. */
    const trim = (sprite: Phaser.GameObjects.Sprite, name: string, axis: "x" | "y", keep: number) => {
      const sheet = this.art.sheet(name);
      if (keep >= 1 || !sheet) return;
      const crop = trimCrop(axis, keep, { width: sheet.frameWidth, anchorX: sheet.anchor.x });
      sprite.setCrop(crop.x, 0, crop.width, sheet.frameHeight);
    };
    // Dressing with no placeholder draws nothing without its sheet (FS-KYPQ9 §A.9). The sheets
    // missing are gathered and said once, in one warning, after the scenery is laid.
    const unbaked: string[] = [];
    const skip = (sheet: string) => {
      if (!unbaked.includes(sheet)) unbaked.push(sheet);
    };

    for (const [x, y] of LAMP_POSTS) {
      if (baked && !blocked(x, y, 12)) place("lamp_post", { x, y }, 0, true);
    }

    for (const [x, y] of GRASS) {
      if (blocked(x, y, 22)) continue;
      if (baked) {
        place("bush", { x, y }, tileHash(x, y, SCENERY_SEED), false);
        continue;
      }

      // A tuft, not three strokes: blades of varied height leaning slightly
      // apart, with a darker back rank so it reads as depth rather than a comb.
      const blades: [number, number, number, number][] = [
        [-14, 0, 4, 11], [-8, -3, 4, 16], [-2, -5, 5, 19],
        [4, -2, 4, 15], [10, 1, 4, 10], [15, -1, 3, 12],
      ];

      const tuft = this.propAt(x, y);
      tuft.fillStyle(BARROW_HEX.arcaneDeep, 0.55);
      for (const [dx, dy, w, h] of blades) {
        tuft.fillRect(x + dx, y + dy, w, h);
      }

      // the front rank, lighter, shorter, offset
      tuft.fillStyle(BARROW_HEX.arcane, 0.4);
      for (const [dx, dy, w, h] of blades) {
        tuft.fillRect(x + dx + 2, y + dy + 4, w - 1, h - 5);
      }
    }

    for (const [x, y] of TREES) {
      if (blocked(x, y - 10, 46)) continue;
      if (baked) {
        const pick = tileHash(x, y, SCENERY_SEED);
        place(TREE_SHEETS[pick % TREE_SHEETS.length], { x, y: y + 34 }, pick >>> 4, true);
        continue;
      }
      const prop = this.propAt(x, y + 34);

      // roots flaring into the ground, so the trunk sits in the earth rather
      // than on top of it
      prop.fillStyle(BARROW_HEX.pitch, 0.35);
      prop.fillEllipse(x, y + 34, 44, 12);

      prop.fillStyle(BARROW_HEX.barrowDeep, 1);
      prop.fillRect(x - 8, y, 16, 34);
      prop.fillRect(x - 13, y + 26, 26, 8);
      // the shaded side of the bark
      prop.fillStyle(BARROW_HEX.pitch, 0.4);
      prop.fillRect(x + 2, y, 6, 34);
      // two boughs leaving the trunk
      prop.fillStyle(BARROW_HEX.barrowDeep, 1);
      prop.fillRect(x - 18, y - 2, 12, 5);
      prop.fillRect(x + 7, y - 8, 12, 5);

      // the crown, built from overlapping masses rather than one disc
      prop.fillStyle(BARROW_HEX.arcaneDeep, 1);
      prop.fillCircle(x, y - 14, 32);
      prop.fillCircle(x - 22, y - 4, 22);
      prop.fillCircle(x + 21, y - 7, 21);
      prop.fillCircle(x - 6, y - 36, 22);
      prop.fillCircle(x + 14, y - 30, 18);

      // light catching the upper left, the way the torch pool falls
      prop.fillStyle(BARROW_HEX.arcane, 0.45);
      prop.fillCircle(x - 12, y - 26, 16);
      prop.fillCircle(x - 2, y - 38, 10);
      prop.fillStyle(BARROW_HEX.arcane, 0.25);
      prop.fillCircle(x + 10, y - 18, 12);

      // a few gaps, so the mass is not solid
      prop.fillStyle(BARROW_HEX.pitch, 0.3);
      prop.fillCircle(x + 6, y - 6, 6);
      prop.fillCircle(x - 18, y - 18, 5);
    }

    // the hub's runs, then the two flanking the east road past the edge (FS-0XMCP R18)
    for (const run of [...HUB_FENCES, ...HUB_BEYOND_EDGE_FENCES]) {
      const { x, y } = run.at;
      const length = run.length;
      const horizontal = run.axis === "x";
      // Baked: one-tile post-and-rail segments cut along the run as walls are cut
      // into pieces, the last trimmed, a stouter post at each end (FS-KYPQ9 §A.2).
      // A run stands only if every segment and both end posts clear the buildings: a run
      // whose ends clear a house can still cross it in the middle.
      const { segments, posts } = fenceSegments(run);
      if ([...segments.map((s) => s.at), ...posts].some((p) => blocked(p.x, p.y, run.r))) continue;
      if (this.art.has(segments[0].sheet) && this.art.has("fence_post")) {
        for (const seg of segments) {
          const sprite = place(seg.sheet, seg.at, 0, false);
          sprite.setDepth(worldDepth(seg.depthAt.x, seg.depthAt.y));
          trim(sprite, seg.sheet, seg.axis, seg.keep);
        }
        for (const at of posts) place("fence_post", at, 0, false, { layer: 1 });
        continue;
      }

      // A fence runs along a world axis, which is a diagonal on screen, so each
      // post is projected on its own and the rails join the projected ends.
      const end = horizontal ? worldToScreen(x + length, y) : worldToScreen(x, y + length);
      const start = worldToScreen(x, y);
      const fence = this.add.graphics();
      const mid = { x: horizontal ? x + length / 2 : x, y: horizontal ? y : y + length / 2 };
      fence.setDepth(worldDepth(mid.x, mid.y));
      this.outdoors.push({ parts: [fence], at: mid });
      fence.fillStyle(BARROW_HEX.barrowDeep, 1);

      const postCount = Math.floor(length / 36);
      for (let i = 0; i <= postCount; i++) {
        const post = worldToScreen(horizontal ? x + i * 36 : x, horizontal ? y : y + i * 36);
        fence.fillRect(post.x, post.y - 16, 5, 22);
      }

      // the rails between them
      if (horizontal) {
        fence.lineStyle(3, BARROW_HEX.barrowBrown, 1);
        fence.lineBetween(start.x, start.y - 11, end.x, end.y - 11);
        fence.lineBetween(start.x, start.y - 3, end.x, end.y - 3);
      }
    }

    // A restyled prop (FS-KYPQ9 §A.2): baked at its spot, its old drawing without the sheet,
    // nothing at all inside a building.
    const restyled = (spot: PropSpot, placeholder: () => void) => {
      if (blocked(spot.at.x, spot.at.y, spot.r)) return;
      if (this.art.has(spot.sheet)) placeSpot(spot);
      else placeholder();
    };

    for (const spot of HUB_CRATES) restyled(spot, () => {
      const { x, y } = spot.at;
      const prop = this.propAt(x, y);
      prop.fillStyle(BARROW_HEX.barrowDeep, 1);
      prop.fillRect(x - 11, y - 11, 22, 22);
      prop.lineStyle(2, BARROW_HEX.barrowBrown, 0.9);
      prop.strokeRect(x - 11, y - 11, 22, 22);
      prop.lineBetween(x - 11, y - 11, x + 11, y + 11);
    });

    for (const spot of HUB_CARTS) restyled(spot, () => {
      const { x, y } = spot.at;
      const prop = this.propAt(x, y + 11);
      prop.fillStyle(BARROW_HEX.barrowDeep, 1);
      prop.fillRect(x - 24, y - 10, 48, 20);
      prop.fillStyle(BARROW_HEX.barrowBrown, 1);
      prop.fillRect(x - 24, y - 14, 48, 5);
      // wheels
      prop.fillStyle(BARROW_HEX.pitch, 1);
      prop.fillCircle(x - 14, y + 11, 7);
      prop.fillCircle(x + 14, y + 11, 7);
      prop.fillStyle(BARROW_HEX.barrowBrown, 1);
      prop.fillCircle(x - 14, y + 11, 3);
      prop.fillCircle(x + 14, y + 11, 3);
      // the shaft
      prop.fillRect(x + 22, y - 2, 20, 4);
    });

    restyled(HUB_WELL, () => {
      const { x: wx, y: wy } = HUB_WELL.at;
      const well = this.propAt(wx, wy);
      well.fillStyle(BARROW_HEX.slate, 1);
      well.fillCircle(wx, wy, 20);
      well.fillStyle(BARROW_HEX.pitch, 1);
      well.fillCircle(wx, wy, 13);
      // posts and a roof over it
      well.fillStyle(BARROW_HEX.barrowDeep, 1);
      well.fillRect(wx - 20, wy - 34, 5, 30);
      well.fillRect(wx + 15, wy - 34, 5, 30);
      well.fillStyle(BARROW_HEX.barrowBrown, 1);
      well.fillRect(wx - 26, wy - 40, 52, 8);
    });

    // The awnings are the one place a little colour is honest — a market is
    // meant to catch the eye — so they alternate rather than all matching. The
    // baked stall carries the same three as its variants, picked by index.
    const awnings = [BARROW_HEX.oxblood, BARROW_HEX.arcaneDeep, BARROW_HEX.barrowBrown];

    HUB_STALLS.forEach((spot, i) => restyled(spot, () => {
      const { x: sx, y: sy } = spot.at;
      const stall = this.propAt(sx, sy + 8);

      stall.fillStyle(BARROW_HEX.barrowDeep, 1);
      stall.fillRect(sx - 32, sy - 6, 64, 14);
      stall.fillRect(sx - 30, sy - 30, 4, 26);
      stall.fillRect(sx + 26, sy - 30, 4, 26);

      // goods on the counter
      stall.fillStyle(BARROW_HEX.vellumFaint, 0.7);
      stall.fillRect(sx - 24, sy - 12, 9, 7);
      stall.fillRect(sx - 6, sy - 11, 7, 6);
      stall.fillRect(sx + 12, sy - 13, 10, 8);

      stall.fillStyle(awnings[i % awnings.length], 0.85);
      stall.fillRect(sx - 36, sy - 36, 72, 9);
      stall.fillStyle(BARROW_HEX.vellumFaint, 0.5);
      stall.fillRect(sx - 36, sy - 30, 72, 3);
    }));

    // New dressing (FS-KYPQ9 §A.5): baked only, decoration only. Nothing here is
    // interactive, has a hit area or a body; placement keeps it off the walking
    // ground (hubKeepOut.ts), and blocked() still has the last word.
    const dress = (spot: PropSpot): boolean => {
      if (blocked(spot.at.x, spot.at.y, spot.r)) return false;
      if (!this.art.has(spot.sheet)) {
        skip(spot.sheet);
        return false;
      }
      placeSpot(spot);
      return true;
    };
    for (const spot of HUB_DRESSING) dress(spot);

    // The graveyard and the wayside cross (FS-R4MYX R27–R29, R41, T17–T20), dressing like the
    // rest: a piece lying on another sorts over it, and the low wall is laid as a fence is, by tile,
    // its last cut short.
    const lay = (piece: GraveyardPiece): Phaser.GameObjects.Sprite | null => {
      if (blocked(piece.at.x, piece.at.y, piece.r)) return null;
      if (!this.art.has(piece.sheet)) {
        skip(piece.sheet);
        return null;
      }
      const sprite = placeSpot(piece);
      if (piece.depthAt)
        sprite.setDepth(worldDepth(piece.depthAt.x, piece.depthAt.y, piece.layer ?? 0));
      return sprite;
    };
    for (const piece of [...HUB_GRAVEYARD, HUB_WAYSIDE_CROSS]) lay(piece);
    for (const piece of HUB_GRAVEYARD_WALL) {
      const sprite = lay(piece);
      if (sprite) trim(sprite, piece.sheet, piece.animation, piece.keep);
    }

    // The washing line hangs between its two posts and sorts by the span's
    // midpoint, so it goes up only where both posts stood.
    const { posts: linePosts, line } = HUB_WASHING_LINE;
    const postsStood = linePosts.map(dress).every(Boolean);
    if (postsStood && this.art.has(line.sheet)) placeSpot(line);
    else if (postsStood) skip(line.sheet);

    this.dressTheGates(dress, skip);
    this.raiseChimneys(skip);
    if (unbaked.length > 0)
      console.warn(
        `hub: no art for ${unbaked.map((s) => `"${s}"`).join(", ")}; that dressing is not drawn`,
      );

    this.scenery = scenery;

    // The hearth: a baked brazier whose flame is a light source, or without art
    // the fire ring with a flickering ember flame.
    if (baked) {
      place("brazier", { x: HEARTH[0], y: HEARTH[1] }, 0, true);
      // scenery drawn while the player is indoors takes the rule on the next frame
      this.view?.invalidate();
      return;
    }

    // the fire ring, which does not move
    const ring = this.propAt(HEARTH[0], HEARTH[1]);
    ring.fillStyle(BARROW_HEX.slate, 1);
    ring.fillCircle(HEARTH[0], HEARTH[1], 26);
    ring.fillStyle(BARROW_HEX.pitch, 1);
    ring.fillCircle(HEARTH[0], HEARTH[1], 19);
    ring.fillStyle(BARROW_HEX.barrowDeep, 1);
    ring.fillRect(HEARTH[0] - 16, HEARTH[1] - 3, 32, 6);
    ring.fillRect(HEARTH[0] - 3, HEARTH[1] - 16, 6, 32);

    // the flame stands in the ring, drawn just above it
    this.hearth = this.propAt(HEARTH[0], HEARTH[1], 1);
    this.time.addEvent({ delay: 90, loop: true, callback: () => this.flicker() });
    this.view?.invalidate();
  }

  /**
   * The gates' dressing (FS-0XMCP R15–R18): signposts and the first trees inside the hub, the
   * forest past the west edge, the Spire's entrance past the north edge, and daylight on the road
   * east. Baked only and decoration only, like the rest of the dressing: nothing past the edge
   * needs collision, since the server's clamp keeps everyone inside the map.
   *
   * The facade sorts behind everything in the hub: it stands wholly north of the map's edge, where
   * nobody walks, so anything a player can stand by is nearer the viewer. Its door's light is the
   * amber cue on the Spire gate.
   */
  private dressTheGates(dress: (spot: PropSpot) => boolean, skip: (sheet: string) => void): void {
    for (const spot of HUB_GATE_DRESSING) dress(spot);
    // past the edge the trees go darker the deeper they stand, into the dark beyond the map
    for (const spot of HUB_BEYOND_EDGE) {
      if (!this.art.has(spot.sheet)) {
        skip(spot.sheet);
        continue;
      }
      const { sprite } = addProp(this, this.art, spot.sheet, spot.at, { index: spot.index });
      const past = Math.max(-spot.at.x, spot.at.x - HUB_SIZE.width, -spot.at.y, spot.at.y - HUB_SIZE.height, 0);
      sprite.setTint(shade(BARROW_HEX.vellum, Math.min(EDGE_DUSK.most, past / EDGE_DUSK.over)));
      if (spot.tall) this.occluders.add([sprite]);
      this.outdoors.push({ parts: [sprite], at: spot.at });
    }

    const facade = HUB_SPIRE_FACADE;
    if (this.art.has(facade.sheet)) {
      const { sprite, light } = addProp(this, this.art, facade.sheet, facade.at);
      sprite.setDepth(worldDepth(-HUB_SIZE.width, 0));
      this.outdoors.push({ parts: [sprite], at: facade.at });
      if (light) this.addOutdoorLight(light, facade.at);
    } else skip(facade.sheet);

    const day = worldToScreen(MEADOWS_DAYLIGHT.at.x, MEADOWS_DAYLIGHT.at.y);
    this.addOutdoorLight(
      {
        x: day.x,
        y: day.y,
        radius: MEADOWS_DAYLIGHT.radius,
        color: BARROW_HEX.vellum,
        intensity: MEADOWS_DAYLIGHT.intensity,
        flicker: 0,
        seed: 0,
      },
      MEADOWS_DAYLIGHT.at,
    );
  }

  /**
   * One chimney on each house's roof, with its smoke (FS-KYPQ9 §A.6). A chimney is part of the
   * drawn roof, not a ground prop, so it is the one placement that skips `blocked()` and the
   * keep-out rule: it stands on the roof at the house's `planChimney` spot, sorts with that
   * roof's pieces, never fades and covers the player like them (FS-9PN7X §E.4), and joins the
   * roof's parts, so it hides whenever the roof does, its smoke with it. Without the `chimney` sheet there is neither
   * chimney nor smoke; without `fx_smoke` the chimney stands and the runtime draws no smoke. A
   * house under the placeholder roof (no roof art) gets neither.
   */
  private raiseChimneys(skip: (sheet: string) => void): void {
    if (!this.art.has("chimney")) {
      skip("chimney");
      return;
    }
    for (const roof of this.roofs) {
      // the chimney stands on baked slope pieces; over a placeholder roof it would float
      if (!roof.baked) continue;
      // a roof whose look has no chimney (the chapel's: no hearth to vent, FS-R4MYX R23)
      if (!roof.set.chimney) continue;
      const spot = planChimney(roof.house, SCENERY_SEED);
      const { sprite } = addProp(this, this.art, "chimney", spot.at, { layer: CHIMNEY_LAYER });
      sprite.y -= spot.lift;
      // part of the roof: it never fades, it covers the player (FS-9PN7X §E.4)
      this.roofCover.push(coverOf(sprite));
      const parts: { setVisible(visible: boolean): unknown }[] = [sprite];
      if (this.fx)
        parts.push(new ChimneySmoke(this.fx, `chimney:${roof.house.id}`, spot.at, spot.top));
      roof.parts.push(...parts);
      // the roof's new parts and cover take the player's house on the next frame
      this.view?.invalidate();
    }
  }

  /**
   * A street light at a footprint: its pool and halo go dark while the player is in a house it
   * is not in (§C.1, the owner's addition), and come back on the street.
   */
  private addOutdoorLight(source: LightSource, at: Point): void {
    this.outdoorLights.push({ source, intensity: source.intensity, at });
    this.lightMap?.add(source, () => !this.view?.hidden(at));
  }

  /**
   * A graphics for one upright prop whose art is written in absolute world-offset
   * style. The art point `(x, footY)`, where the prop meets the ground, lands on
   * that footprint's projection, and the rest of the art keeps its screen offsets
   * around it, unskewed. Sorted by the same footprint.
   */
  private propAt(x: number, footY: number, layer = 0): Phaser.GameObjects.Graphics {
    const s = worldToScreen(x, footY);
    const g = this.add.graphics();
    g.setPosition(s.x - x, s.y - footY);
    g.setDepth(worldDepth(x, footY, layer));
    this.outdoors.push({ parts: [g], at: { x, y: footY } });
    return g;
  }

  /** Redraws the flame at a slightly different size each beat. */
  private flicker(): void {
    const fire = this.hearth;
    if (!fire?.scene) return;

    const [x, y] = HEARTH;
    const sway = Math.random() * 5;

    fire.clear();
    fire.fillStyle(BARROW_HEX.ember, 0.85);
    fire.fillCircle(x, y - 6 - sway * 0.4, 11 + sway * 0.5);
    fire.fillStyle(BARROW_HEX.amberBright, 0.7);
    fire.fillCircle(x, y - 9 - sway * 0.6, 6 + sway * 0.3);
  }

  private bindInput(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) return;

    this.cursors = keyboard.createCursorKeys();
    this.interactKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    this.confirmKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER);
    this.choiceKeys = [
      Phaser.Input.Keyboard.KeyCodes.ONE,
      Phaser.Input.Keyboard.KeyCodes.TWO,
      Phaser.Input.Keyboard.KeyCodes.THREE,
    ].map((code) => keyboard.addKey(code));
    this.wasd = {
      up: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      down: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      left: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      right: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
    };
  }

  /**
   * Sends velocity only when it changes, rather than every frame, and always on a visit's first
   * frame, a stop included ({@link lastSent}). While the menu, the letter panel, an NPC's card, the
   * stash or the forge is open the keys are theirs (FS-G4VMQ §Requirements 5, FS-1GZGD R40, FS-TQZ5J
   * § Change: A conversation holds the player still, R141, FS-VPD8Y § Change: Opening the stash holds
   * the player still, R45, FS-3R0CV R17): they read as released, so a stride any of them interrupted is stopped once (the
   * server holds the last velocity) and nothing more is sent until it closes, the keys held then
   * walking on at once (FS-TQZ5J R142, R147; FS-VPD8Y R47, R49). The Spire door's panel holds
   * nothing: it opens on walking into the gate and closes on walking out (FS-TQZ5J R143), and the
   * plain overlay (I, B or the Inventory icon) still walks (FS-VPD8Y R46, FS-HRH2J R7).
   */
  private sendMovementIntent(): void {
    if (!this.cursors || !this.wasd) return;

    const talking = !!this.dialogue && !this.doorOpen;
    const owned = this.uiOwnsScreen || !!this.mailbox?.isOpen() || talking || this.stashOpen || this.forgeOpen;
    const held = (k: Phaser.Input.Keyboard.Key) => !owned && k.isDown;
    const left = held(this.cursors.left) || held(this.wasd.left);
    const right = held(this.cursors.right) || held(this.wasd.right);
    const up = held(this.cursors.up) || held(this.wasd.up);
    const down = held(this.cursors.down) || held(this.wasd.down);

    const vx = (right ? 1 : 0) - (left ? 1 : 0);
    const vy = (down ? 1 : 0) - (up ? 1 : 0);

    if (vx === this.lastSent?.vx && vy === this.lastSent?.vy) return;

    this.lastSent = { vx, vy };
    socketManager.sendMessage(ActionType.Move, { vx, vy });
  }

  private renderState(state: ClientGameState): void {
    if (state.world_type && state.world_type !== "hub") return;

    const gates = gatesInThisBuild(state.gates ?? [], process.env.NODE_ENV);
    const present = new Set<string>();

    if (state.current_player) {
      this.placePlayer(state.current_player, true);
      present.add(state.current_player.entity_id);

      // the overlay's stats panel, from the hub's own state (FS-HRH2J R24, R30): the UI scene's (§ Change: Phase 3, R52)
      this.ui.gear({ kind: "seen", character: state.current_player });
      this.ui.gear({ kind: "level", level: state.current_player.level });

      // the level and experience bar (FS-BDA7X req 42), top-left, clear of the queue panel at the bottom:
      // the UI scene's, from the first state that carries a level (FS-TQZ5J § Change: Batch 5, R68)
      const progress = progressOf(state.current_player);
      if (progress) this.ui.hud({ world: "hub", kind: "progress", progress });

      this.selfEntityID = state.current_player.entity_id;
      const self = this.views.get(this.selfEntityID);
      if (self) this.keepCameraOn(self.sprite);

      this.followGates(state.current_player.position, gates);
      this.seePassives(state.current_player);

      // the welcome, the first time the account's character stands in the town (FS-PG5A4 R34): asked on
      // every state the player stands in, the UI scene's gate keeping it to once per account and holding it
      // until the account's seen cards are read (R16, R17)
      this.ui.tutorialDue("welcome");
    }
    this.labelDevGates(gates);

    this.renderStructures(state.walls ?? []);
    // Scenery waits for the buildings so it can refuse to stand inside one.
    this.drawScenery(state.walls ?? []);
    this.renderNPCs(state.npcs ?? []);

    for (const other of state.other_players ?? []) {
      this.placePlayer(other, false);
      present.add(other.entity_id);
    }
    // the party frames are the UI scene's: this state's players, as plain data (FS-R82NV R34, R35;
    // FS-TQZ5J § Change: Phase 2: the party, R38)
    this.ui.partySeen(state);
    this.showTownMap(state, gates);

    // anyone who left the hub since the last tick
    for (const [entityID, view] of this.views) {
      if (present.has(entityID)) continue;

      view.sprite.destroy();
      view.name.destroy();
      view.title.destroy();
      view.legs.destroy();
      this.views.delete(entityID);
      this.looks?.forget(entityID);
      this.auras?.forget(entityID);
    }
    // the town is drawn: an arrival's dark lifts off it (FS-PQ2TW R12)
    this.arrivalCard.built();
  }

  /**
   * The town's minimap from this state (FS-P0HSP §A–§C, §E): built with the first state that
   * carries the town's walls; its map and marks (this build's gates, the function NPCs, the stash)
   * redrawn only when they change (a state without walls keeps what it shows), the party's dots on
   * every state.
   */
  private showTownMap(state: ClientGameState, gates: readonly GateState[]): void {
    const walls = state.walls ?? [];
    if (!this.minimap) {
      if (!this.minimapStage || walls.length === 0) return;
      this.minimap = new WorldMinimapController({
        stage: this.minimapStage,
        world: HUB_SIZE,
        store: this.minimapStore,
        renderScale: () => viewport.renderScale,
        // a press on its map mode icon is M's, under M's guards (FS-56CKV §Change: Map mode icon, D6)
        icon: this.modeIconStage && { stage: this.modeIconStage, blocked: () => this.minimapKeysOwned() },
        // the town's name on it, as its arrival card titles it (FS-56CKV §Change: Map name, E1)
        name: minimapPlaceName({ world: "hub" }),
        // only M and the icon step it, both the player's (FS-WDM0X S7)
        stepped: () => this.ui.play("map_mode_switch"),
      });
    }
    if (walls.length > 0) this.minimap.show(this.townPlan.of({ walls, gates, npcs: state.npcs ?? [] }));
    this.minimap.party(state, usePartyStore.getState().party?.members.map((m) => m.player_id) ?? []);
  }

  /**
   * M (FS-P0HSP §F.31, §F.33): the run's three modes on the town's minimap, kept in this browser on
   * the run's one key. Not while chat is typing or the menu, a dialogue card or the letter panel
   * owns the keys; the rest of M's guards are the minimap's own.
   */
  private bindMinimapKey(): void {
    bindMinimapKey(this.input.keyboard ?? undefined, () => this.minimapKeysOwned(), () => this.minimap);
  }

  /** M's guards in the town (FS-P0HSP §F.33): chat typing, or the menu, a dialogue card or the letter panel owning the keys. */
  private minimapKeysOwned(): boolean {
    // the player typing in the UI scene's chat (FS-TQZ5J § Change: Batch 6, R127)
    return !!this.ui.ui.typing || this.uiOwnsScreen || !!this.dialogue || !!this.mailbox?.isOpen();
  }

  /**
   * The map mode icon's pointer (FS-56CKV §Change: Map mode icon, D5–D7): lit under it, a press on
   * it M's. The letter panel open is one of M's guards already. A press on the UI scene's pieces (the
   * corner row, the party panel, the gear overlay) never reaches the town, and a move over one gives way
   * to it (FS-TQZ5J R7, § Change: Phase 2: the party, R40, R41; § Change: Phase 3, R59).
   */
  private bindMinimapPointer(): void {
    bindMinimapPointer(
      this.input,
      () => this.minimap,
      () => this.ui.overUi,
    );
  }

  /**
   * The map name gives way to the queue line and its Leave button at the top centre where they
   * meet (FS-56CKV §Change: Map name, E7); inside the map, normal or enlarged, they leave it
   * shown today (§Change: The enlarged map keeps its labels inside, F4).
   */
  private keepMapNameClear(): void {
    const shown = (line?: Phaser.GameObjects.Text) => (line?.active && line.visible ? line.getBounds() : null);
    this.minimap?.giveWay([shown(this.queuePanel), shown(this.leaveButton)]);
  }

  /** The map overlay on the player (FS-P0HSP §F.31): each frame, after the figures have eased. */
  private followMapOverlay(): void {
    const self = this.selfEntityID ? this.views.get(this.selfEntityID) : undefined;
    this.minimap?.follow(self?.pos, (id) => this.views.get(id)?.pos);
  }

  /**
   * The Spire gate's trigger (FS-0XMCP §Requirements 8, 10, 22), run on each hub state with the
   * player's server-reported position and the server's gates, so the panel opens only where the
   * server agrees the player is at the door. Stepping in opens the door's panel once, unless the
   * Esc menu or another dialogue is up (that step is spent: E or stepping out and in opens it
   * after). Stepping out closes the door's panel and nothing else; a start_solo already sent is
   * still answered as before.
   *
   * A field gate (FS-0XMCP §Requirements 21) names its field over its signpost while the player
   * stands in it and raises {@link onFieldGate} once on stepping in, and that is all: no dialogue
   * and no message, so the movement clamp keeps the player at the edge.
   *
   * The endgame test run's gate (FS-BDRTJ R21) and the room trial's (FS-JKGJF §A R4) are no field
   * gates: stepping in starts the run.
   */
  private followGates(pos: Position, gates: readonly GateState[]): void {
    const now = gateAt(pos, gates);
    const { entered, left } = gateEdges(this.atGate, now);
    this.atGate = now;

    if (left?.destination === "spire" && this.doorOpen) this.closeDialogue();
    if (fieldOf(left)) this.dropFieldSign();

    if (entered?.destination === "spire" && !this.uiOwnsScreen && !this.dialogue) this.greetAtDoor();
    const field = fieldOf(entered);
    if (entered && field) {
      // the dev test room's gate has its own label, and signpostOf would pick the Forest's post
      if (field !== "dev_test_room") this.showFieldSign(entered, field);
      this.onFieldGate(field);
    }
    const run = devRunOf(entered);
    if (run) this.startDevRun(run);
  }

  /** Each dev gate's plain label, at its gate for as long as the state has it (FS-BDRTJ R5, R20). */
  private labelDevGates(gates: readonly GateState[]): void {
    for (const [destination, words] of Object.entries(DEV_GATE_LABELS) as [DevDestination, string][]) {
      const gate = gates.find((g) => g.destination === destination);
      if (!gate) {
        this.devGateLabels.get(destination)?.destroy();
        this.devGateLabels.delete(destination);
        continue;
      }
      if (this.devGateLabels.has(destination)) continue;
      const foot = worldToScreen(gate.position.x, gate.position.y);
      this.devGateLabels.set(destination, this.gateName(foot.x, foot.y, words));
    }
  }

  private dropDevGateLabels(): void {
    for (const label of this.devGateLabels.values()) label.destroy();
    this.devGateLabels.clear();
  }

  /**
   * Into a dev run, the endgame test run (FS-BDRTJ R21) or the room trial (FS-JKGJF §A R4): its one
   * message, and nothing more until the server has answered it, by world_entered or a refusal, as
   * start_solo is. Not while the Esc menu or a dialogue is up, as a field gate's walk-in is not;
   * that step is spent.
   */
  private startDevRun(action: DevRunAction): void {
    if (this.uiOwnsScreen || this.dialogue || this.devRunsPending.has(action)) return;
    this.devRunsPending.add(action);
    socketManager.sendMessage(action, {});
  }

  private gateName(x: number, y: number, words: string): Phaser.GameObjects.Text {
    return this.add
      .text(x, y, words, {
        fontFamily: CANVAS_FONT.body,
        fontSize: "14px",
        color: toCss(palette.markerGate),
      })
      .setOrigin(0.5)
      .setDepth(MARKER_DEPTH.name);
  }

  /**
   * The field's name over the gate's signpost: a marker, so it draws above the light-map and
   * vignette (FS-2325V §C.9), amber for a place the player can walk into. The signpost is found
   * near the server's gate; with no baked signpost the name stands over the gate's spot.
   */
  private showFieldSign(gate: GateState, field: FieldDestination): void {
    this.dropFieldSign();
    const at = signpostOf(gate, HUB_GATE_DRESSING);
    const foot = worldToScreen(at.x, at.y);
    const sheet = this.art?.sheet("signpost");
    const rise = sheet ? sheet.frameHeight * sheet.anchor.y : 0;
    this.fieldSign = this.gateName(foot.x, foot.y - rise - NAME_GAP, FIELD_NAMES[field]);
  }

  private dropFieldSign(): void {
    this.fieldSign?.destroy();
    this.fieldSign = undefined;
  }

  /**
   * Out through a field gate (FS-X2F2H §Requirements 9, 11): one enter_field, and nothing more
   * until the server has answered it, by world_entered or a refusal. Not while the Esc menu or a
   * dialogue is up, as the Spire's door does not open over them; that step is spent, and stepping
   * out and back in asks. A gate whose field this pod does not build yet sends nothing.
   */
  private enterField(destination: FieldDestination): void {
    const field = FIELD_IDS[destination];
    if (!field || this.uiOwnsScreen || this.dialogue || this.enteringField) return;
    this.enteringField = true;
    socketManager.sendMessage(ActionType.EnterField, { field });
  }

  /**
   * The Spire door's panel: today's delve choices, the door speaking (FS-0XMCP §Requirements 8, 9),
   * on its opening line or, drawn again over itself, saying why a choice was refused (FS-BJNYC R22).
   */
  private openDoor(refusal?: string): void {
    this.closeDialogue();
    this.showDialogue({ name: SPIRE_DOOR, door: true }, delveChoices(this.hubState(), refusal));
  }

  /**
   * The door's panel opened at the player's hand (E in the gate, or stepping into it), with
   * `dialog_open`; the game's own redraws of it (a refusal, a party standing changed) open it with
   * no sound (FS-WDM0X § Change M11).
   */
  private greetAtDoor(): void {
    this.openDoor();
    this.ui.play("dialog_open");
  }

  /**
   * A start_solo or find_game refused: said by the door the player pressed it at, every choice still
   * offered, or in passing once the door has closed (FS-BJNYC R22).
   */
  private refused(words: string): void {
    if (this.doorOpen) this.openDoor(words);
    else this.notice(words);
  }

  /** What a dialogue reads, as it stands now: the party is read afresh at each opening (FS-BJNYC R20). */
  private hubState(): HubState {
    return { queued: this.queued, party: partyStanding(usePartyStore.getState().party), passives: this.ownPassives() };
  }

  /** The own ranks held and the reset's price, as the last state said them (FS-8RZ51 § Change: A reset at the Confessor, U32). */
  ownPassives(): OwnPassives {
    return this.passives;
  }

  /**
   * The own passives of a state (U23, U32), and the Confessor's reset waiting on them (U34): a state
   * with no rank held is the reset landed. His price card closes and the notice says so. The active
   * character's specialization, none now, the socket has already taken from the state (U36).
   *
   * A landed reset took its price, so the game's store is told, and the town's gear, watching it, reads
   * its purse line again, open or closed (§ Change: Reset price by points spent, P16). Only here: a
   * refusal, a lapsed wait and an empty state no reset waited on say nothing.
   */
  private seePassives(player: PlayerState): void {
    const ranks = player.passive_ranks;
    this.passives = {
      held: Object.keys(ranks ?? {}).length > 0,
      ...(player.passive_reset_price !== undefined ? { price: player.passive_reset_price } : {}),
    };
    if (!this.reset.seen(ranks)) return;
    if (this.reset.offered() !== undefined) this.closeDialogue();
    this.notice(POINTS_RETURNED);
    useGameStore.getState().resetLanded();
  }

  /**
   * [Unlearn my path] on the Confessor's card (U33): his price card at the price the state says now, a
   * new reset id minted as it opens. The price is the points held, as the server counts them (§ Change:
   * Reset price by points spent, P14), and the card keeps it though a later state's moves (P15).
   */
  offerReset(): Dialogue {
    const price = this.passives.price ?? 0;
    this.reset.offer(price);
    return confessorPriceCard(price);
  }

  /** [Yes] on his price card (U34): the reset sent once; the card stays up while it waits. */
  confirmReset(): void {
    this.reset.confirm();
  }

  /**
   * How a waiting reset ended without the state (U34). The open card's send refused: his price card is
   * drawn again with the server's words. Given up after 10 s: the card closes with nothing said. An
   * older card's send answered (the player said [No] and opened the card again): the open card is not
   * redrawn, only shown again with its [Yes] read afresh; with no price card up its words, if any, are
   * said in passing.
   */
  private resetAnswered(heard: ResetHeard): void {
    const price = this.reset.offered();
    const open = this.dialogue;
    switch (heard.kind) {
      case "lapsed":
        if (price !== undefined) this.closeDialogue();
        return;
      case "refused":
        if (price !== undefined && open) this.showDialogue(open.who, confessorPriceCard(price, heard.words));
        else this.notice(heard.words);
        return;
      case "older":
        if (price !== undefined) this.sendDialogue();
        else if (heard.words) this.notice(heard.words);
        return;
    }
  }

  /**
   * Turns a player to face where they are going, and advances their stride.
   *
   * The character textures have no walk frames — one static image per class per
   * facing — so the stride is animated by drawing legs, the same as in a run.
   */
  private updateAppearance(view: PlayerView, player: PublicPlayerState): void {
    // a baked sheet is turned and strided each frame instead (easeTowardServerPositions)
    if (view.anim.baked) return;
    const { vx, vy } = player.direction ?? { vx: 0, vy: 0 };

    view.moving = vx !== 0 || vy !== 0;
    view.walkPhase = view.moving ? view.walkPhase + WALK_STEP : 0;

    // Eight world directions; the placeholder textures show the nearest of their four.
    const facing = facingFrom(vx, vy, view.facing);
    if (facing === view.facing) return;

    view.facing = facing;
    const body = view.sprite.getByName("body") as Phaser.GameObjects.Sprite | null;
    body?.setTexture(placeholderTexture(player.class, nearestScreenFacing(facing)));
  }

  private showQueueProgress(current: number, total: number): void {
    // queue_status only ever reaches a queued player (FS-G4VMQ §Requirements 11)
    this.queued = true;
    this.showQueueProgressText(`Gathering the delve  ${current}/${total}`);
    this.showLeaveButton();
  }

  /**
   * The *Leave* button beside the queue panel (FS-G4VMQ §Requirements 15): the panel's twin in
   * amber, since it is the one thing on the panel the player can act on. Same lifecycle as the
   * panel: made beside it, reused only while it is still on screen, down when the queue is left.
   */
  private showLeaveButton(): void {
    const panel = this.queuePanel;
    if (!panel) return;
    // the panel is centred on x: its right edge is half its width past it
    const x = panel.x + panel.width / 2 + LEAVE_GAP;
    const y = panel.y + panel.height / 2;

    if (this.leaveButton?.active) {
      this.leaveButton.setPosition(x, y).setVisible(true);
      return;
    }

    // amber: the one thing on the panel the player can act on
    // see-through like the chat window's panel, not a solid block (asked 2026-10-31)
    const button = this.add
      .text(x, y, "Leave", { ...hudLine(BARROW_HEX.amber), backgroundColor: rgba(palette.chatPanel, 0.85) })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(1000)
      .setInteractive();
    // a press under the gear overlay is its ground's, and never reaches the town (FS-TQZ5J § Change: Phase 3, R59)
    button.on("pointerup", () => this.leaveQueue());
    // the hand stays; brightening to vellum is the hover cue, as on a dialogue option
    button.on("pointerover", () => button.setColor(toCss(BARROW_HEX.vellum)));
    button.on("pointerout", () => button.setColor(toCss(BARROW_HEX.amber)));
    this.leaveButton = button;
  }

  /**
   * Whether an overlay covers the town's party popups (the invite prompt and the ready check): the
   * menu, the gear overlay or the letter panel, each drawn over them. The popups hide under it and
   * their countdowns run on (FS-R82NV R32, FS-BJNYC R23, FS-1GZGD R40). The popups are the UI scene's,
   * which reads it in the town's report (FS-TQZ5J § Change: Phase 2: the party, R38).
   */
  private coversPopups(): boolean {
    return this.uiOwnsScreen || this.gearOpen || !!this.mailbox?.isOpen();
  }

  /** The queue is behind the player: no entry, nothing pending, no way out to offer. */
  private leftQueue(): void {
    this.queued = false;
    this.leavePending = false;
    this.leaveButton?.destroy();
    this.leaveButton = undefined;
  }

  /**
   * The server says the player is out of the queue (left it, or their match was called off): the
   * panel, its Leave and the menu's way out all come down.
   */
  private queueGone(): void {
    this.leftQueue();
    this.queuePanel?.destroy();
    this.queuePanel = undefined;
    // the menu's way out of the queue comes down with it (FS-TQZ5J R20)
    this.ui.changed();
  }

  /**
   * One path out of the queue for the menu choice and the panel button (FS-G4VMQ §Requirements
   * 12): one leave_queue, and nothing more until the server has answered it.
   */
  private leaveQueue(): void {
    if (!this.queued || this.leavePending) return;
    this.leavePending = true;
    socketManager.sendMessage(ActionType.LeaveQueue, {});
  }

  /**
   * A line the hub says in passing, in the neutral HUD register: the player cannot act on it,
   * and it goes on its own. The UI scene draws it, over the interface, and takes it down as the
   * town leaves (FS-TQZ5J A2 R33, R34).
   */
  private notice(text: string): void {
    this.ui.notice({ text, look: { world: "hub" } });
  }

  private showQueueProgressText(text: string): void {
    // a panel from an earlier visit was destroyed with that visit's scene
    if (this.queuePanel?.active) {
      this.queuePanel.setText(text);
      return;
    }

    // vellum, not amber: the player cannot act on it (FS-KYPQ9 §I). Top centre, clear of the chat
    // window at the bottom left (FS-WJGFJ), and on no ground of its own.
    this.queuePanel = this.add
      .text(viewport.centerX, QUEUE_Y, text, queueLine(BARROW_HEX.vellum))
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(1000);
  }

  /**
   * The town's ground: the outdoor look, each house on the floor its look names (the Inn's planks),
   * flagstone under it until that sheet is baked, never bare grass.
   */
  private townGround(): GroundLook {
    const art = this.art;
    const floorFor = (house: House) => {
      const { floor } = townHouseLook(house);
      return floor && art.has(floor) ? floor : undefined;
    };
    return { ...OUTDOOR_GROUND, floorFor };
  }

  /**
   * Draws the hub's buildings.
   *
   * They are server entities, so the collision a player feels and the shape they
   * see come from one source — an invisible wall is worse than no wall. Fixed,
   * so this runs once rather than every tick. A furnishing is a wall too, but it
   * is drawn as furniture, never as wall pieces (FS-B0H2D R19); the Inn's partition is a
   * wall of its own, drawn as low interior masonry inside the building, never as one of its
   * cut-away outer walls.
   *
   * Each house is drawn in both its looks and shows its exterior (ADR-0036, FS-9PN7X §B): four
   * full-height timber walls, a drawn door in its door gap, shut from outside and open from inside
   * (the hub sends no DoorState: the door is only drawn, §B.5 amended 2026-11-03),
   * a roof and gables that never fade (§E.4); placeholder blocks without art (§B.7). A wall of no
   * house is drawn and faded as it always was.
   *
   * The chapel's bell tower is one wall under a house id of its own, and no house (FS-R4MYX T10):
   * its wall is taken out before the houses are built, so it gets no roof, floor, door, exterior,
   * interior or inside test, and is not drawn as loose wall pieces either (`drawBellTower`).
   */
  private renderStructures(broadcast: WallState[]): void {
    if (this.structuresDrawn || broadcast.length === 0) return;

    const { tower, rest: all } = splitBellTower(broadcast);
    if (tower) this.drawBellTower(tower);
    const houses = housesFrom(all);
    const { building: walls, partitions, furnishings } = splitFurnishings(all);
    const seed = worldSeed("hub");
    const loose = this.drawLooseWalls(walls.filter((w) => !w.house_id), seed);

    // each house's look, read once: its walls' sheets and its roof set (a drawn building's house is
    // one of these, by id)
    const looks = new Map(houses.map((house) => [house.id, townHouseLook(house)]));
    const lookOf = (house: House) => looks.get(house.id)!;
    // each house's walls in the sheets its look names (the Inn's and the chapel's carry no light of their own),
    // and with the kinds it fixes, if any (the chapel's windows, FS-R4MYX W1)
    const bySheets = new Map<WallSheets, WallState[]>();
    for (const house of houses) {
      const { sheets } = lookOf(house);
      bySheets.set(sheets, [...(bySheets.get(sheets) ?? []), ...walls.filter((w) => w.house_id === house.id)]);
    }
    const fixedOf = (house: House) => lookOf(house).fixed;
    const drawn = [...bySheets].map(([sheets, own]) => ({
      sheets,
      buildings: addBuildings(this, this.art, own, seed, { doors: doorGaps, style: TIMBER_PLACEHOLDER, sheets, fixedOf }),
    }));
    const buildings = drawn.flatMap((d) => d.buildings);
    for (const { house, lights } of buildings)
      for (const { source } of lights) {
        // a house's wall flames are its own: lit, halo and all, only from inside (§D.6)
        this.buildingLights.push({ house, source, intensity: source.intensity });
        this.lightMap?.add(source, () => this.playerBuilding?.id === house.id);
      }

    // Walls carry the building they belong to, so the footprints can be
    // reassembled here rather than being a second list to keep in step with the
    // server's. Flagstone goes under each, and a roof on top: baked slope and
    // ridge pieces sorted by their own footprints (FS-2325V §C.3) closed at both
    // ends by gables (ADR-0036), or without art a placeholder roof on a plane
    // lifted to the wall tops. Either covers the player from outside (§E.1).
    for (const house of houses) {
      // in the roof set its look names: the chapel's slate, or the town's (FS-R4MYX R23)
      const set = lookOf(house).roof;
      const { prefix } = set;
      const roof = addRoof(this, this.art, house, prefix);
      const own = walls.find((w) => w.house_id === house.id);
      const gables = own ? addGables(this, this.art, house, Math.min(own.width, own.height), prefix, set.plainGables) : [];
      const top = [...(roof ?? []), ...gables];
      this.roofCover.push(...top.map(coverOf));
      if (roof) {
        this.roofs.push({ house, set, baked: true, parts: top });
        continue;
      }
      const slab = this.placeholderRoof(house);
      const eave = { x: house.x - ROOF_EAVE, y: house.y - ROOF_EAVE, width: house.width + ROOF_EAVE * 2, height: house.height + ROOF_EAVE * 2 };
      this.roofCover.push(slabCover(slab, eave, WALL_HEIGHT));
      this.roofs.push({ house, set, baked: false, parts: [slab, ...gables] });
    }
    const interiors = new Map<House, Interior>(houses.map((house) => [house, { house, parts: [], lights: [] }]));
    const trimmed = partitions.flatMap((wall) => {
      const house = houses.find((h) => h.id === wall.house_id);
      return house ? [{ house, wall: partitionInside(wall, house) }] : [];
    });
    const partition = this.partition(trimmed, seed, interiors);
    // the houses' floors, and the walls' shadows over them in the same step, from the walls as
    // they were just drawn (FS-V8FT3 §F)
    this.groundLayer?.paint(houses);
    this.groundLayer?.shade(this.wallShadows(loose, drawn, partition, trimmed));
    this.furnish(houses, furnishings, interiors);
    // the dark outside whichever house the player stands in, as tall as the walls drawn (FS-9PN7X §D.2)
    const baked = this.art.available && this.art.has("wall_back_plain_x");
    const wallTop = baked ? BAKE.WALL_BACK * BAKE.VPX : WALL_HEIGHT;
    this.view = new BuildingView(this, {
      blackout: { wallTop: () => wallTop, reach: (HUB_SIZE.width + HUB_SIZE.height) * 2 },
      cover: () => this.roofCover,
      scenery: () => this.sceneryByFootprint(),
      occupants: () => this.occupants(),
      // the rooms under the roofs, their lights and the street's lamps follow the player's house
      onShow: () => {
        this.showInteriors();
        this.showOutdoorLights();
      },
    });
    for (const building of buildings) this.view.set(building);
    // what the player's house changes, should they stand in one already
    this.updateBuildings();

    // One flag covers both: the walls and their roofs are drawn together.
    this.structuresDrawn = true;
  }

  /**
   * The chapel's bell tower on its wall's rect (FS-R4MYX T10–T15): one baked prop on the rect's
   * centre, or without its sheet a placeholder block, never nothing, since it is solid.
   *
   * It sorts by its own point (`HUB_BELL_TOWER_SORT`): behind the chapel's west end, in front of
   * whoever stands north or west of it. It is a piece of the chapel's exterior: it covers the
   * player as the roofs do, so they show through it as the silhouette, and it never joins the
   * occluders that fade (T12). It takes no part in the roof's lift; standing outside every
   * building, it hides by footprint with the street while the player is in one (T13). It carries
   * no light (T15).
   */
  private drawBellTower(wall: WallState): void {
    const { x, y } = wall.position;
    if (!this.art.has(BELL_TOWER_SHEET)) {
      const parts = addUprightBlock(this, x, y, wall.width, wall.height, PLACEHOLDER_STONE, BELL_TOWER_PLACEHOLDER_HEIGHT);
      this.outdoors.push({ parts, at: HUB_BELL_TOWER_AT });
      return;
    }
    const { sprite } = addProp(this, this.art, BELL_TOWER_SHEET, HUB_BELL_TOWER_AT);
    sprite.setDepth(worldDepth(HUB_BELL_TOWER_SORT.x, HUB_BELL_TOWER_SORT.y));
    this.roofCover.push(coverOf(sprite));
    this.outdoors.push({ parts: [sprite], at: HUB_BELL_TOWER_AT });
  }

  /**
   * Walls belonging to no house, as baked pieces or placeholder blocks: they keep the occluder
   * fade (FS-9PN7X §E.4) and hide by footprint while the player is indoors (§C.1). The baked
   * pieces as drawn, or null for none or for placeholders.
   */
  private drawLooseWalls(walls: WallState[], seed: number): BuiltWalls | null {
    if (walls.length === 0) return null;
    const at = (w: WallState) => ({ x: w.position.x + w.width / 2, y: w.position.y + w.height / 2 });
    const baked = addWalls(this, this.art, walls, seed);
    if (baked) {
      this.occluders.add(baked.tall);
      baked.lights.forEach(({ source }) => this.lightMap?.add(source));
      for (const w of walls) this.looseWalls.push({ parts: baked.byWall.get(w.entity_id) ?? [], at: at(w) });
      return baked;
    }
    for (const w of walls) {
      const parts = addUprightBlock(this, w.position.x, w.position.y, w.width, w.height, TIMBER_PLACEHOLDER);
      this.looseWalls.push({ parts, at: at(w) });
    }
    return null;
  }

  /**
   * The rooms under the roofs (FS-B0H2D R19–R22): each furnishing as its baked prop on its rect,
   * or a low placeholder block on that rect when the mirror has no entry for it or its sheet is
   * missing (never invisible), then the indoor dressing, skipped where its sheet is missing. Each
   * piece joins its house's interior (a partition's already stands in it), which shows only while
   * that roof is lifted; a hearth's, candelabra's, lantern's or forge's light joins it too.
   * Decoration only: collision is the server's.
   */
  private furnish(houses: House[], furnishings: WallState[], interiors: Map<House, Interior>): void {
    const prop = (
      house: House,
      spot: { sheet: string; at: Point; index?: number; animation?: string; tall?: boolean; flat?: boolean },
    ) => {
      const room = interiors.get(house)!;
      const { sprite, light } = addProp(this, this.art, spot.sheet, spot.at, {
        index: spot.index,
        animation: spot.animation,
      });
      // a rug lies on the boards, under everyone and everything standing on it
      if (spot.flat) sprite.setDepth(FLOOR_DECAL_DEPTH);
      room.parts.push(sprite);
      if (spot.tall) this.occluders.add([sprite]);
      if (light) {
        room.lights.push({ source: light, intensity: light.intensity });
        // the flame's halo, like a back wall's flame, is in sight only under a lifted roof
        this.lightMap?.add(light, () => this.playerBuilding?.id === house.id);
      }
    };

    for (const wall of furnishings) {
      const house = houses.find((h) => h.id === wall.house_id);
      if (!house) continue;
      const look = furnishingOf(wall);
      if (look && this.art.has(look.sheet)) {
        const { x, y, width, height } = look.rect;
        prop(house, { ...look, at: { x: x + width / 2, y: y + height / 2 } });
        continue;
      }
      if (!look) this.warnUnmirrored(wall);
      const block = addUprightBlock(
        this,
        wall.position.x,
        wall.position.y,
        wall.width,
        wall.height,
        {
          top: BARROW_HEX.barrowBrown,
          south: shade(BARROW_HEX.barrowBrown, 0.3),
          east: shade(BARROW_HEX.barrowBrown, 0.5),
          edge: { width: 1, color: BARROW_HEX.barrowDeep, alpha: 0.8 },
        },
        FURNISHING_PLACEHOLDER_HEIGHT,
      );
      interiors.get(house)!.parts.push(...block);
    }

    const unbaked: string[] = [];
    for (const spot of HUB_INDOOR_DRESSING) {
      const house = houses.find((h) => insideHouse(spot.at, h));
      if (!house) continue;
      if (!this.art.has(spot.sheet)) {
        if (!unbaked.includes(spot.sheet)) unbaked.push(spot.sheet);
        continue;
      }
      prop(house, spot);
    }
    if (unbaked.length > 0 && this.art.available)
      console.warn(
        `hub: no art for ${unbaked.map((s) => `"${s}"`).join(", ")}; that indoor dressing is not drawn`,
      );

    const store = houses.find((h) => insideHouse(HUB_STASH_CHEST.at, h));
    if (store) interiors.get(store)!.parts.push(...this.placeStashChest());

    this.interiors = [...interiors.values()];
    this.showInteriors();
  }

  /**
   * The walls' shadows the hub's ground carries (FS-V8FT3 §F), cast from the walls as they were
   * drawn, of those drawn baked only: placeholder walls never had one. A wall of no house as drawn,
   * full height (R28); each house by the look each side of its outline is seen in, in its look's
   * sheets (R26, R27); a partition as drawn, low, inside its house (R25). The hub's ground lies
   * everywhere, so nothing is cut from them.
   */
  private wallShadows(
    loose: BuiltWalls | null,
    drawn: readonly { sheets: WallSheets; buildings: readonly BuiltBuilding[] }[],
    partition: BuiltWalls | null,
    partitions: readonly { house: House; wall: WallState }[],
  ): GroundShadows {
    const baked = drawn.filter(({ sheets }) => hasWallArt(this.art, sheets)).flatMap((d) => d.buildings);
    const shapes = buildingWallShadows(baked, loose);
    if (partition)
      for (const house of new Set(partitions.map((p) => p.house))) {
        const own = new Set(partitions.filter((p) => p.house === house).map((p) => p.wall.entity_id));
        const { pieces, posts } = partition.plan;
        const plan = { pieces: pieces.filter((p) => own.has(p.wallId)), posts: posts.filter((p) => own.has(p.wallId)) };
        shapes.push(...shadowsWithin(plan, partition.thickness, house));
      }
    return { shapes, cuts: [] };
  }

  /**
   * A house's partition (the Inn's, between its great hall and taproom) as interior masonry: each
   * segment trimmed to inside the walls (`partitionInside`), cut in the tower's low masonry pieces
   * with posts at both jambs of its door gap and no light, or without that art a low stone
   * placeholder block. Never a building wall: it has no exterior look, and joins its house's
   * interior, hidden under the roof. The baked pieces as drawn, or null for none or for
   * placeholders.
   */
  private partition(
    inside: readonly { house: House; wall: WallState }[],
    seed: number,
    interiors: Map<House, Interior>,
  ): BuiltWalls | null {
    if (inside.length === 0) return null;
    const baked = addWalls(this, this.art, inside.map((p) => p.wall), seed, MASONRY_WALLS, INTERIOR_PARTITION);
    for (const { house, wall } of inside) {
      const interior = interiors.get(house)!;
      if (baked) {
        interior.parts.push(...(baked.byWall.get(wall.entity_id) ?? []));
        continue;
      }
      const { x, y } = wall.position;
      interior.parts.push(...addUprightBlock(this, x, y, wall.width, wall.height, PLACEHOLDER_STONE, PARTITION_PLACEHOLDER_HEIGHT));
    }
    return baked;
  }

  /**
   * The stash chest in the Quartermaster's store (FS-VPD8Y R31–33): the run chest's sheet (its
   * placeholder without art) under a slight tint, on a trimmed plate, both shown only under the
   * store's lifted roof; and an amber "Stash" function marker, which, like the Quartermaster's
   * own (FS-B0H2D R21), stays in sight over the roof. Walk-through: nothing here collides.
   * Returns the parts that hide with the room.
   */
  private placeStashChest(): (Stamp & Visible)[] {
    const { at } = HUB_STASH_CHEST;
    if (!this.art.has(CHEST.sheet)) this.ensureChestPlaceholders();

    const plane = addWorldPlane(this);
    plane.root.setDepth(STASH_PLATE_DEPTH);
    const plate = this.add.graphics();
    plane.surface.add(plate);
    paintStashPlate(plate, stashPlate(HUB_STASH_CHEST));

    const frame = chestFrame(false);
    const sprite = this.add.sprite(0, 0, CHEST.placeholder[frame]);
    showState(sprite, this.art, CHEST.sheet, frame, CHEST.placeholder[frame]);
    standAt(sprite, at);
    sprite.setTint(STASH_CHEST_TINT);
    this.stashChest = { sprite, frame };

    const s = worldToScreen(at.x, at.y);
    const name = this.add
      .text(s.x, s.y - STASH_NAME_LIFT, STASH_NAME, {
        fontFamily: CANVAS_FONT.body,
        fontSize: `${NPC_NAME_PX.function}px`,
        color: toCss(palette.markerFunction),
      })
      .setOrigin(0.5)
      .setDepth(MARKER_DEPTH.name);
    const sigil = this.drawSigil().setPosition(name.x, name.y - name.height / 2 - SIGIL_GAP);
    this.stashMarks = [name, sigil];

    return [plane.root, sprite];
  }

  /** The run's chest placeholders, should the baked chest sheet be missing, made once. */
  private ensureChestPlaceholders(): void {
    for (const frame of ["closed", "open"] as const) {
      if (this.textures.exists(CHEST.placeholder[frame])) continue;
      const g = this.make.graphics({});
      paintChest(g, frame);
      g.generateTexture(CHEST.placeholder[frame], CHEST.width, CHEST.height);
      g.destroy();
    }
  }

  /** The pre-art roof: two shaded slopes on a plane lifted to the wall tops. */
  private placeholderRoof(house: House): Phaser.GameObjects.Container {
    const roofPlane = addWorldPlane(this, WALL_HEIGHT);
    // sorted by the centre of its footprint: over a player behind the house, under one in front
    roofPlane.root.setDepth(worldDepth(house.x + house.width / 2, house.y + house.height / 2));
    const roof = this.add.graphics();
    roofPlane.surface.add(roof);
    this.roofOver(roof, { x: house.x, y: house.y, w: house.width, h: house.height });
    return roofPlane.root;
  }

  /**
   * Puts a roof on a footprint.
   *
   * Seen from above, a pitched roof is two slopes meeting at a ridge, so it is
   * drawn as two shaded halves either side of a line — lit on the side the torch
   * pool falls from — with the eaves overhanging the walls they sit on.
   */
  private roofOver(
    g: Phaser.GameObjects.Graphics,
    { x, y, w, h }: { x: number; y: number; w: number; h: number },
  ): void {
    const eave = ROOF_EAVE;
    const left = x - eave;
    const top = y - eave;
    const width = w + eave * 2;
    const height = h + eave * 2;

    // the ridge runs along the longer side
    const alongX = width >= height;
    const ridge = alongX ? top + height / 2 : left + width / 2;

    g.fillStyle(BARROW_HEX.barrowBrown, 1);
    g.fillRect(left, top, width, height);

    // the far slope, in shadow
    g.fillStyle(BARROW_HEX.pitch, 0.28);
    if (alongX) {
      g.fillRect(left, ridge, width, height / 2);
    } else {
      g.fillRect(ridge, top, width / 2, height);
    }

    // thatch: courses running with the pitch, not across it
    g.lineStyle(1, BARROW_HEX.pitch, 0.2);
    const step = 7;
    if (alongX) {
      for (let ly = top + step; ly < top + height; ly += step) {
        g.lineBetween(left, ly, left + width, ly);
      }
    } else {
      for (let lx = left + step; lx < left + width; lx += step) {
        g.lineBetween(lx, top, lx, top + height);
      }
    }

    // the ridge beam, and the eave line all round
    g.lineStyle(3, BARROW_HEX.barrowDeep, 1);
    if (alongX) {
      g.lineBetween(left, ridge, left + width, ridge);
    } else {
      g.lineBetween(ridge, top, ridge, top + height);
    }

    g.lineStyle(2, BARROW_HEX.barrowDeep, 0.9);
    g.strokeRect(left, top, width, height);
  }

  /** Draws the hub's residents and function NPCs, once each; update() moves them after. */
  private renderNPCs(npcs: NPCState[]): void {
    for (const npc of npcs) {
      const existing = this.npcs.get(npc.entity_id);

      if (existing) {
        existing.target = { x: npc.position.x, y: npc.position.y };
        if (!existing.anim.baked) this.turnPlaceholderNPC(existing);
        continue;
      }

      // Everyone is a baked character on the players' rig (FS-2325V §G): residents in their
      // build and palette, function NPCs as themselves, whose role reads from the silhouette.
      // Only with no sheet at all do the placeholders stand in: a villager texture, or the
      // player silhouette tinted brass.
      const isFunction = isFunctionNPC(npc);
      // a fixed resident never moves, so they face their work by name (FS-B0H2D R25); everyone
      // else starts facing the viewer and turns as they walk
      const facing = residentFacing(npc.name) ?? "se";
      const anim = new CharacterAnimator(this.art, folkLook(npc, this.art), facing);
      const texture =
        anim.baked || isFunction
          ? undefined
          : ensureVillagerTexture(this, npc.appearance ?? "green_trousers");

      const body = texture
        ? this.add.sprite(0, 0, `${texture}_${nearestScreenFacing(facing)}`)
        : this.add.sprite(0, 0, placeholderTexture("warrior", "down"));
      if (anim.baked) anim.dress(body);
      // the placeholder's brass tint is the body, not a marker, so it stays (FS-MRZH7 req 6)
      else if (isFunction) body.setTint(BARROW_HEX.brassBright);
      body.setName("body");

      // amber, a step larger and under a sigil for those the player deals with for real;
      // vellum for the folk (FS-MRZH7 req 2, 5, 7)
      const name = this.add
        .text(0, 0, npc.name, {
          fontFamily: CANVAS_FONT.body,
          fontSize: `${isFunction ? NPC_NAME_PX.function : NPC_NAME_PX.ambient}px`,
          color: toCss(isFunction ? palette.markerFunction : palette.markerHub),
        })
        .setOrigin(0.5)
        .setDepth(MARKER_DEPTH.name);
      const sigil = isFunction ? this.drawSigil() : undefined;

      const pos = { x: npc.position.x, y: npc.position.y };
      const sprite = this.add.container(0, 0, [body]);
      standAt(sprite, pos, 1);
      this.placeMarker(sprite, name, anim, sigil);

      this.npcs.set(npc.entity_id, {
        state: npc,
        sprite,
        name,
        sigil,
        target: { ...pos },
        pos,
        facing,
        anim,
        texture,
      });
    }
  }

  /**
   * A placeholder villager faces the way they are walking, worked out from where the server
   * has moved them since the last tick (world positions).
   */
  private turnPlaceholderNPC(npc: NPCView): void {
    const facing = facingFrom(
      npc.target.x - npc.pos.x,
      npc.target.y - npc.pos.y,
      npc.facing,
    );
    if (facing === npc.facing || !npc.texture) return;
    npc.facing = facing;
    const body = npc.sprite.getByName("body") as Phaser.GameObjects.Sprite | null;
    body?.setTexture(`${npc.texture}_${nearestScreenFacing(facing)}`);
  }

  /**
   * A line of who they are, and a row of choices. Not a dialogue tree: no branching, no
   * memory of what was said. FS-29KSH §Requirements 24, §Out of Scope.
   *
   * Built from the hub's state as it opens and not rebuilt while it is up (FS-NSV3D §Edge
   * States): a queue that changes underneath it shows on the next open. The keys keep their
   * meaning whatever the row holds: E and Enter confirm the first actionable choice, ESC
   * dismisses; with nothing to confirm, every key dismisses.
   */
  private openDialogue(npc: NPCState): void {
    // A function NPC is themselves whatever their name; the town folk tell their own (FS-B0H2D
    // R27); anyone else has a resident's line.
    const lines = townLines(npc.name);
    const dialogue =
      NPC_DIALOGUE[npc.function]?.(this.hubState()) ??
      (lines ? telling(lines, 0, TOWN_OFFERS[npc.name]) : residentLine(npc));
    this.showDialogue({ name: npc.name, entityId: npc.entity_id }, dialogue);
    // the player's E opened it (FS-WDM0X § Change M11)
    this.ui.play("dialog_open");
  }

  /**
   * Opens a dialogue: who speaks (with their bust when they are a figure; the Spire's door is not),
   * their line, and a row of choices, shown to the UI scene as data (FS-TQZ5J A2 R29), which draws the
   * card and hands back the choice picked (`pickDialogue`). A choice with `next` turns the page: the
   * same speaker goes on in a fresh card.
   */
  private showDialogue(speaker: Speaker, dialogue: Dialogue): void {
    // The bust is cut from whatever frame they are showing, so it is the same figure the
    // player just walked up to, baked or placeholder; read once, as the card opens.
    const body = (speaker.entityId ? this.npcs.get(speaker.entityId)?.sprite?.getByName("body") : undefined) as
      | Phaser.GameObjects.Sprite
      | null
      | undefined;
    this.dialogue = {
      who: speaker,
      speaker: {
        name: speaker.name,
        ...(dialogue.role ? { role: dialogue.role } : {}),
        ...(body ? { portrait: { texture: body.texture.key, frame: body.frame.name } } : {}),
      },
      dialogue,
    };
    this.sendDialogue();
  }

  /**
   * The open dialogue to the UI scene, whole, as plain data (FS-TQZ5J A2 R29): sent as it opens and
   * again whenever what can be picked changes under it, each choice's `enabled` read now.
   */
  private sendDialogue(): void {
    const open = this.dialogue;
    if (!open) return;
    this.ui.showDialogue({
      speaker: open.speaker,
      text: open.dialogue.line,
      options: open.dialogue.choices.map((choice) => ({
        id: choice.id,
        label: choice.label,
        register: choice.register,
        enabled: this.canPick(choice),
        ...(choice.sound ? { sound: choice.sound } : {}),
      })),
    });
  }

  /** Whether a choice can be picked now: its replies awaited, read live (FS-NSV3D, FS-BJNYC R21). */
  private canPick(choice: DialogueChoice): boolean {
    return (
      choice.enabled?.({
        soloPending: this.soloPending,
        enterPending: this.enterPending,
        queuePending: this.queuePending,
        resetHeld: !this.reset.canConfirm(),
      }) ?? true
    );
  }

  /**
   * The UI scene's word that a choice was picked, by the pointer or its key (FS-TQZ5J A2 R30), acted
   * on as the pick always was: nothing while it cannot be picked; a page turned; or done, the card
   * closing first unless it stays up for a reply, then shown again with what can be picked now. An id
   * not on the dialogue open now is ignored. The keys that picked it are spent here too, so the town's
   * own E, read after the UI scene's this frame, does not talk again.
   */
  private pickDialogue(id: string): void {
    const open = this.dialogue;
    const choice = open?.dialogue.choices.find((c) => c.id === id);
    this.dropDialogueKeys();
    if (!open || !choice || !this.canPick(choice)) return;
    if (choice.next) {
      this.closeDialogue();
      this.showDialogue(open.who, choice.next(this));
      return;
    }
    if (!choice.stays) this.closeDialogue();
    choice.act?.(this);
    // what was picked may have changed what can be picked
    if (choice.stays) this.sendDialogue();
  }

  /**
   * The UI scene's close of the dialogue: Esc's step (FS-TQZ5J R17), or E or Enter on a card with
   * nothing to confirm (A2 R31). Its keys are spent with it, so the town's own E, read after the UI
   * scene's this frame, does not talk again.
   */
  private dismissDialogue(): void {
    this.dropDialogueKeys();
    this.closeDialogue();
  }

  /**
   * Takes the open dialogue down, its card with it (FS-TQZ5J A2 R29); nothing open, nothing sent. The
   * Confessor's price card takes its reset id with it (FS-8RZ51 § Change: A reset at the Confessor, U33).
   */
  private closeDialogue(): void {
    const open = this.dialogue;
    this.dialogue = undefined;
    this.reset.withdraw();
    if (open) this.ui.closeDialogue();
  }

  /** E, Enter and 1–3, its card's while a dialogue is open (FS-TQZ5J A2 R31): read and dropped, so none answers the town too. */
  private dropDialogueKeys(): void {
    if (this.interactKey) Phaser.Input.Keyboard.JustDown(this.interactKey);
    this.dropMenuKeys();
  }

  /** Enter and 1–3, the UI scene's menu's while it is open (FS-TQZ5J R18): read and dropped, so none lingers. */
  private dropMenuKeys(): void {
    if (this.confirmKey) Phaser.Input.Keyboard.JustDown(this.confirmKey);
    this.choiceKeys.forEach((k) => Phaser.Input.Keyboard.JustDown(k));
  }

  /**
   * The camera on the player's own body. Latched by sprite, not by entity id: a scene restart
   * (back from a run, re-entering the hub) rebuilds every sprite under the same id, and
   * followWith snaps the camera each time it is called, so it is called once per sprite.
   */
  private keepCameraOn(sprite: Phaser.GameObjects.Container): void {
    if (sprite === this.followedSprite) return;
    followWith(this.cameras.main, sprite);
    this.followedSprite = sprite;
  }

  /**
   * Out of the hub for the main menu, whose roster and DELVE re-enter it as whoever is picked
   * (FS-G4VMQ §Requirements 6–9, 25). One leave_hub, and nothing more until the server has
   * answered it: world_left switches the scene, a refusal keeps the player here.
   */
  private changeCharacter(): void {
    if (this.leavingHub) return;
    this.leavingHub = true;
    socketManager.sendMessage(ActionType.LeaveHub, {});
  }

  /**
   * Down alone, without the queue (FS-NSV3D §Requirements 2): one start_solo, and nothing more
   * until the server has answered it, by world_entered or a refusal.
   */
  startSolo(): void {
    if (this.soloPending) return;
    this.soloPending = true;
    socketManager.sendMessage(ActionType.StartSolo, {});
  }

  /**
   * The leader taking the whole party down (FS-BJNYC R21): one party_enter, and nothing more until
   * something answers it, by a ready check, the run, or a refusal.
   */
  enterAsParty(): void {
    if (this.enterPending) return;
    this.enterPending = true;
    socketManager.sendMessage(ActionType.PartyEnter, {});
  }

  /**
   * The Smith's forge, picked on his card (FS-3R0CV R1, R4): the UI scene's gear opens in forge mode,
   * inside the pick's act, so the pick's sound is the press's one (R3). Nothing is sent.
   */
  openForge(): void {
    this.ui.act(() => this.ui.gear({ kind: "openForge" }));
  }

  /** Something answered the party_enter: the choice comes back (FS-BJNYC R21). */
  private enterAnswered(): void {
    if (!this.enterPending) return;
    this.enterPending = false;
    this.sendDialogue();
  }

  /**
   * Joining is the player's decision; the queue itself is unchanged. One find_game, and nothing
   * more until the server has answered it, by taking the player or a refusal (FS-BJNYC R21).
   */
  joinQueue(): void {
    if (this.queuePending) return;
    this.queuePending = true;
    const character = useGameStore.getState().getActiveCharacter();
    const chosenClass = (character?.className ?? "warrior").toLowerCase();

    socketManager.sendMessage(ActionType.Find_Game, {
      class: chosenClass,
      className: chosenClass,
      characterName: character?.name ?? "",
      username: character?.name ?? "",
    });
  }

  /** A player's name plate over their head ({@link markerBase}), their title under it; the hub has no corpses. */
  private placeName(view: PlayerView): void {
    this.placeMarker(view.sprite, view.name, view.anim);
    view.title.stand(view.name);
  }

  /** A name plate over whoever stands in `sprite`: a baked head (`crown`), or the frame's top. */
  /**
   * A function NPC's sigil (FS-MRZH7 req 4): an amber lozenge outlined in the marker stroke,
   * drawn around its own foot so placing it is a single setPosition.
   */
  private drawSigil(): Phaser.GameObjects.Graphics {
    const points = sigilPoints(0, 0);
    return this.add
      .graphics()
      .fillStyle(palette.markerFunction, 1)
      .fillPoints(points as Phaser.Math.Vector2[], true)
      .lineStyle(1.5, palette.markerStroke, 1)
      .strokePoints(points as Phaser.Math.Vector2[], true)
      .setDepth(MARKER_DEPTH.name);
  }

  private placeMarker(
    sprite: Phaser.GameObjects.Container,
    name: Phaser.GameObjects.Text,
    figure: Pick<CharacterAnimator, "crown" | "artScale">,
    sigil?: Phaser.GameObjects.Graphics,
  ): void {
    const body = sprite.getByName("body") as Phaser.GameObjects.Sprite | null;
    if (!body) return;
    const base = markerBase(
      {
        y: sprite.y + body.y,
        displayOriginY: body.displayOriginY,
        scaleY: body.scaleY,
      },
      figure.crown,
      false,
      figure.artScale,
    );
    name.setPosition(sprite.x + body.x, (base ?? sprite.y) - NAME_GAP);
    // over the name, not the crown, so a placeholder with no measured head is marked the same
    sigil?.setPosition(name.x, name.y - name.height / 2 - SIGIL_GAP);
  }

  private placePlayer(player: PublicPlayerState, isSelf: boolean): void {
    const existing = this.views.get(player.entity_id);

    // Existing players ease toward the target in update(); only a player seen
    // for the first time is placed outright, so it does not slide in from the
    // origin.
    if (existing) {
      // a body that jumps is placed there at once, never glided, as in every world (FS-04EEA R41)
      placeOnJump(existing.pos, existing.target, player.position);
      existing.target = { x: player.position.x, y: player.position.y };
      this.updateAppearance(existing, player);
      // a pick in town shows from the next state (FS-E1ZDG §B R8), and its look once in (FS-1J1CB R22)
      existing.title.show(player);
      this.looks?.see(player.entity_id, player);
      // its aura with it, starting from the next frame once it carries one (FS-1J1CB R35)
      this.auras?.see(player.entity_id, player);
      return;
    }

    // The same sprites the character-select screen previews, so the character a
    // player picked is the character they see.
    const body = this.add.sprite(0, 0, placeholderTexture(player.class, "down"));
    body.setName("body");

    // The class's baked sheet, stood on its footprint by the sheet's anchor
    // (FS-2325V §E.5), others untinted as rivals are in a run (§E.3); the preview
    // texture, others dimmed, only when the sheet is missing. A spec look once it is in, its base
    // class's sheet until then (FS-1J1CB R16, R21).
    const anim = new CharacterAnimator(this.art, this.looks?.look(player) ?? player.class);
    if (anim.baked) anim.dress(body);
    else if (!isSelf) body.setTint(BARROW_HEX.vellumDark);

    // a marker above the lighting, placed by placeName: a 60 px preview keeps it where it
    // always was, a baked sheet puts it just over the head
    const nameStyle = { fontFamily: "var(--font-body), serif", color: toCss(palette.markerHub) };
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

    // Beneath the body, so a stride reads as legs under a cloak.
    const legs = this.add.graphics();
    legs.setDepth(worldDepth(pos.x, pos.y, 0));

    const view: PlayerView = {
      sprite,
      name,
      title,
      legs,
      target: { ...pos },
      pos,
      // faces the viewer, which the "down" texture shows
      facing: "se",
      walkPhase: 0,
      moving: false,
      anim,
    };
    this.placeName(view);
    this.views.set(player.entity_id, view);
    this.looks?.see(player.entity_id, player);
    this.auras?.see(player.entity_id, player);
  }
}
