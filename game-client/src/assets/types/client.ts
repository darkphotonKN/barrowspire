import type { ChatChannel } from "@/stores/chatStore";
import type { ItemState, WallState } from "@/types/gameState";
import type { ItemSnapshot } from "@/chat/itemLinks";
/**
 * Outgoing payloads carry only their own fields. None names its sender or its world: the server
 * takes both from its record of the connection's player (FS-29KSH §Requirements 16, §Change: The
 * acting player is the connection's R40; ADR-0079). A field naming another player is a target.
 */

export interface MovePayload {
  vx: number;
  vy: number;
}

export interface AttackPayload {
  enemy_entity_id: string;
}

export interface PickupPayload {
  itemId: string;
}

/** Using an item in the player's bag (FS-9JV5K §D R17): an antidote drunk, by its entity id. */
export interface UseItemPayload {
  item_entity_id: string;
}

/** Destroying an item in the player's bag for good (FS-DQ0VV §E R32), by its entity id. */
export interface DestroyItemPayload {
  item_entity_id: string;
}

/**
 * The `destroy_item` reply, sent only to the actor and naming the item it answers (FS-DQ0VV §E R31–R32,
 * §API surface, amended 2026-12-02, review S1): `not_in_run` in the hub or out of play,
 * `item_not_found` for an entity not in the bag, `destroy_failed` for any other failure.
 */
export type DestroyItemReply =
  | { success: true; item_entity_id: string }
  | {
      success: false;
      reason: "not_in_run" | "item_not_found" | "destroy_failed";
      item_entity_id: string;
      message?: string;
    };

/** Buying a ware from the wandering merchant (FS-9JV5K §B R5): who sells it and which. */
export interface BuyPayload {
  merchant_id: string;
  ware: string;
}

/** A chat line as the client sends it; the pod stamps everything else (FS-WJGFJ R2). */
export interface ChatPayload {
  channel: ChatChannel;
  /** A whisper's target, the character name as typed; on whisper only (FS-KCQ06 R1). */
  target?: string;
  text: string;
  /**
   * The line's item snapshots, one per paired item link, in text order; left out when the line
   * links nothing (FS-KBA4Q R14, R24).
   */
  items?: ItemSnapshot[];
}

export interface FindGamePayload {
  class?: string;
  className?: string;
  characterName?: string;
  username?: string;
  cancel?: boolean;
}

export interface InteractPayload {
  entity_id: string;
  /** A take of that part of the container's held currency, in place of its interact (FS-T60CR §B R8). */
  currency?: "gold" | "gem";
  /**
   * The bag item, by its entity id, offered to send home at the Altar of Transferring Light
   * (FS-544VP §B R10, §D R23); absent on every other interact.
   */
  item_id?: string;
}

export interface EquipPayload {
  item_entity_id: string;
}

export interface UnequipPayload {
  item_entity_id: string;
}

export interface CastSkillPayload {
  skill_id: string;
  target_x: number;
  target_y: number;
  /**
   * The entity a class book page names (FS-X2CMM §F R35): a teammate's `other_players[].id`, or this
   * player's own `current_player.id`, for an ally page; an interactable's entity id for one of those.
   */
  target_id?: string;
}

/**
 * A dodge roll (FS-7P736 R2, R13): the direction the client chose, the held movement keys' (as `move`
 * sends them) else the delver's facing. The server normalises it and judges everything else.
 */
export interface RollPayload {
  dir_x: number;
  dir_y: number;
}

// ====== 動作類型對應 Payload ======

/**
 * Asking to enter the hub. Connecting opens the socket; entering is a separate
 * step taken after a character is chosen, and the chosen character travels with
 * the request — the server keeps no memory of a menu selection.
 */
export interface EnterHubPayload {
  /**
   * The server record the player enters as (FS-BDA7X req 5, 41). Once the server seats by it,
   * the class and name below are ignored; they stay until then so either server reads the entry.
   */
  characterId: string;
  class: string;
  className: string;
  characterName: string;
  username: string;
}

export interface ActionMap {
  enter_hub: EnterHubPayload;
  move: MovePayload;
  attack: AttackPayload;
  pickup: PickupPayload;
  /** A player in the run using a bag item (FS-9JV5K §D R17); answered by a `use_item` reply. */
  use_item: UseItemPayload;
  /** A player destroying a bag item (FS-DQ0VV §E R32); answered by a `destroy_item` reply. */
  destroy_item: DestroyItemPayload;
  /** A player in the run buying a ware (FS-9JV5K §B R5); answered by a `buy` reply. */
  buy: BuyPayload;
  chat: ChatPayload;
  find_game: FindGamePayload;
  interact: InteractPayload;
  equip: EquipPayload;
  unequip: UnequipPayload;
  cast_skill: CastSkillPayload;
  /** A delver in play in a run rolling (FS-7P736 R1, R13): refused silently, as an unaffordable cast. */
  roll: RollPayload;
  /** A dead player leaving the run for the hub (FS-QPDKN req 13): no payload. */
  leave_run: Record<string, never>;
  /** A queued player cancelling (FS-G4VMQ req 18): no payload. */
  leave_queue: Record<string, never>;
  /** A hub player leaving for the roster (FS-G4VMQ req 23, 25): no payload; `world_left` answers. */
  leave_hub: Record<string, never>;
  /** A player descending alone, without the queue (FS-NSV3D req 7): no payload. */
  start_solo: Record<string, never>;
  /** A dev walking into the endgame test run's gate (FS-BDRTJ §Change: Endgame test run, R21): no payload. */
  start_dev_endgame_run: Record<string, never>;
  /** A dev walking into the room trial's gate (FS-JKGJF §A R4): no payload. */
  start_dev_room_trial: Record<string, never>;
  /** A player in play choosing to fall where they stand (FS-9K8EZ req 7): no payload. */
  forfeit_run: Record<string, never>;
  /** A run whose floor's map never came asking for it again (FS-KE075 §F.33): no payload. */
  request_floor_map: Record<string, never>;
  /** A hub player walking into a field gate (FS-X2F2H req 9). */
  enter_field: { field: FieldId };
  /**
   * A field player walking into a gate (FS-X2F2H req 14; FS-JMQ16 D5, §H R31): `to` is the gate's
   * destination, a field id for a crossing; absent or `hub` is the road home.
   */
  leave_field: { to?: string };
  /** A player in the delve drinking a health potion (FS-P9G8R R27): no payload; the server picks the slot. */
  drink_potion: Record<string, never>;
  /** The renewed access token, for the server to hold in place of the one it connected with (FS-ZPX58 R27). */
  renew_token: { token: string };
  /** A player in no party standing up a party of one, as its leader (FS-R82NV R4a): no payload. */
  party_create: Record<string, never>;
  /** Inviting a player to this player's party, by character name or id (FS-R82NV R12). */
  party_invite: { name: string };
  /**
   * The leader removing a member (FS-R82NV R19), named by `target_id`: the member kicked, never
   * the sender. The server reads `target_id`; no payload names its sender (ADR-0079).
   */
  party_kick: { target_id: string };
  /** The leader handing leadership to a member (FS-R82NV R19); `target_id` as for a kick. */
  party_transfer: { target_id: string };
  /** Leaving the party (FS-R82NV R20): no payload. */
  party_leave: Record<string, never>;
  /** Answering a `party_invite` yes (FS-R82NV R16), by the invite's id. */
  party_accept: { invite_id: string };
  /** Answering a `party_invite` no (FS-R82NV R15), by the invite's id. */
  party_decline: { invite_id: string };
  /** A member asking to be taken to the town of the leader's server (FS-NCC9J R18, R28): no payload. */
  party_travel: Record<string, never>;
  /**
   * The leader at the Spire's door taking the whole party down (FS-BJNYC R3, R21): no payload.
   * Answered by a `party_ready_check`, the run itself, or a `party_notice` saying why not.
   */
  party_enter: Record<string, never>;
  /**
   * A member answering the open ready check (FS-BJNYC R9, R24). The server records it if they are
   * waiting on that check, and ignores it otherwise; the leader sends none.
   */
  party_ready: { check_id: string; accept: boolean };
  /**
   * Spending one passive point in town (FS-8RZ51 R16): `rank` is the target rank, so a retry is the
   * same message. Nothing answers a success (the next state shows it); a refusal is an error reply.
   */
  spend_passive_point: { node_id: string; rank: number };
  /**
   * Unlearning the whole passive tree at the Confessor (FS-8RZ51 § Change: A reset at the Confessor,
   * U21): `reset_id` is the UUID the price card minted, re-sent with every [Yes] of that card, and
   * `price` the gold the card showed. Nothing answers a success (the next state shows it); a refusal
   * is an error reply carrying `ResetPassiveTreeRefusal` (U25).
   */
  reset_passive_tree: { reset_id: string; price: number };
  /**
   * Accepting a quest at its quest giver (FS-VHYYH R21). Nothing answers a success on the action: the
   * quest list that follows is the answer (R28). A refusal is an error reply carrying `QuestRefusal`.
   */
  accept_quest: { quest_id: string };
  /** Abandoning a held quest, from anywhere (FS-VHYYH R22); answered as `accept_quest` is. */
  abandon_quest: { quest_id: string };
  /** Turning in a quest ready to turn in at its turn-in NPC (FS-VHYYH R24); answered as `accept_quest` is. */
  turn_in_quest: { quest_id: string };
  /**
   * The player opened an NPC's dialogue card, in the hub or a field (FS-VHYYH R56): the talk a quest's
   * objective may count (R14), by the NPC's stable NPC id. Nothing ever answers it.
   */
  talk_to_npc: { npc_id: string };
  /**
   * An NPC's dialogue card opened (`open` true) or closed (false), by the NPC's stable NPC id (FS-29KSH §
   * Change: A resident stops while a player talks to them, R42, R48): a wandering resident stands while a
   * player talks to them. Not the talk a quest counts (`talk_to_npc`). Nothing ever answers it.
   */
  npc_conversation: { npc_id: string; open: boolean };
}

/**
 * A `reset_passive_tree` refusal's payload (FS-8RZ51 § Change: A reset at the Confessor, U25, U34):
 * the server's words, U25's reason code, and the reset id it answers, so the client knows which price
 * card it is for. A request too broken to read an id from is answered with an empty `reset_id`.
 */
export interface ResetPassiveTreeRefusal {
  message: string;
  reason: string;
  reset_id: string;
}

/** Why a quest command was refused (FS-VHYYH R25): switched on, never shown; the words are the server's. */
export type QuestRefusalReason =
  | "unknown_quest"
  | "not_available"
  | "not_here"
  | "log_full"
  | "not_held"
  | "not_ready"
  | "bag_full"
  | "try_again"
  | "busy";

/**
 * A quest command's refusal payload (FS-VHYYH R25), on the command's own action: the quest it
 * answers, the server's words, and the reason.
 */
export interface QuestRefusal {
  quest_id: string;
  message: string;
  reason: QuestRefusalReason;
}

export const ActionType = {
  EnterHub: "enter_hub",
  Move: "move",
  Attack: "attack",
  Pickup: "pickup",
  UseItem: "use_item",
  DestroyItem: "destroy_item",
  Buy: "buy",
  Chat: "chat",
  Find_Game: "find_game",
  Interact: "interact",
  Equip: "equip",
  Unequip: "unequip",
  CastSkill: "cast_skill",
  Roll: "roll",
  LeaveRun: "leave_run",
  LeaveQueue: "leave_queue",
  LeaveHub: "leave_hub",
  StartSolo: "start_solo",
  StartDevEndgameRun: "start_dev_endgame_run",
  StartDevRoomTrial: "start_dev_room_trial",
  ForfeitRun: "forfeit_run",
  EnterField: "enter_field",
  LeaveField: "leave_field",
  DrinkPotion: "drink_potion",
  PartyCreate: "party_create",
  PartyInvite: "party_invite",
  PartyKick: "party_kick",
  PartyTransfer: "party_transfer",
  PartyLeave: "party_leave",
  PartyAccept: "party_accept",
  PartyDecline: "party_decline",
  PartyTravel: "party_travel",
  PartyEnter: "party_enter",
  PartyReady: "party_ready",
  SpendPassivePoint: "spend_passive_point",
  ResetPassiveTree: "reset_passive_tree",
  AcceptQuest: "accept_quest",
  AbandonQuest: "abandon_quest",
  TurnInQuest: "turn_in_quest",
  TalkToNpc: "talk_to_npc",
  NpcConversation: "npc_conversation",
} as const;

export type ActionType = (typeof ActionType)[keyof typeof ActionType];

// ====== Client → Server 訊息（泛型版）======

export interface ClientMessage<T extends keyof ActionMap> {
  action: T;
  payload: ActionMap[T];
  seq: number;
}

// ====== 或是用 Union Type（更直接）======

export type ClientAction =
  | { action: "move"; payload: MovePayload; seq: number }
  | { action: "attack"; payload: AttackPayload; seq: number }
  | { action: "pickup"; payload: PickupPayload; seq: number }
  | { action: "use_item"; payload: UseItemPayload; seq: number }
  | { action: "destroy_item"; payload: DestroyItemPayload; seq: number }
  | { action: "buy"; payload: BuyPayload; seq: number }
  | { action: "chat"; payload: ChatPayload; seq: number }
  | { action: "cast_skill"; payload: CastSkillPayload; seq: number }
  | { action: "roll"; payload: RollPayload; seq: number };

// ====== Server → Client ======

/**
 * Which kind of world a session runs. Mirrors types.WorldType on the server.
 */
export const WorldType = {
  Hub: "hub",
  Run: "run",
  /** A field world, shared like the hub, with no queue (FS-X2F2H §Requirements 1, 55). */
  Field: "field",
} as const;

export type WorldType = (typeof WorldType)[keyof typeof WorldType];

/** A field world's stable id, sent as `field` in its world_entered (FS-X2F2H §Requirements 2). */
export type FieldId =
  | "gentle_meadows"
  | "forlorn_fen"
  // the open country east of the Meadows (FS-W7RM2 §A R1)
  | "wayfarers_road"
  // the roadless desert south of the Road (FS-RSRDG §A R1)
  | "ashmar_sands"
  // the forbidden oasis town in the Sands' far south-east, reached through a hidden cleft (FS-R1SG7 §A R1)
  | "ain_veshan"
  // the bleak north round Castle Varnhold, north of the Road (FS-94CK3 §A)
  | "greywold_barrens"
  // Castle Varnhold's four floors, interiors entered from the Barrens (FS-94CK3 §A, §F)
  | "varnhold_hall"
  | "varnhold_galleries"
  | "varnhold_quarters"
  | "varnhold_keep"
  // the Ashmar Sands' three tombs, five interior levels entered from the Sands (FS-RSRDG §B R10)
  | "tomb_veiled_queen"
  | "tomb_scribe_priest_1"
  | "tomb_scribe_priest_2"
  | "tomb_nine_kings_1"
  | "tomb_nine_kings_2"
  | "dev_test_room"
  // the dev cellar under the dev test room, two interiors a production build never receives (FS-JMQ16 §H R37)
  | "dev_cellar_1"
  | "dev_cellar_2";

/**
 * The one message that tells the client which world it is now in. It arrives on
 * every transition — into the hub, into a run, and back — so the client has a
 * single place to switch scenes rather than inferring the world from the shape
 * of a state broadcast.
 */
export interface WorldEnteredPayload {
  session_id: string;
  world_type: WorldType;
  /** Which field, for a field world only (FS-X2F2H §Requirements 2). */
  field?: FieldId;
  /**
   * Every wall of the field, whole, for a field world only: a field's walls ride each arrival, never
   * a state (FS-JMQ16 §G R30d, R30f). The store keeps them for the field scene (§H R35b).
   */
  walls?: WallState[];
}

/**
 * The player's next world is on another server: connect to `addr`. For a run, the run with
 * `session_id` (FS-K2HKP §Requirements 21, 29); for a travel to the party leader's town, `hub`
 * and no session: the client enters that server's hub as its character (FS-NCC9J R18, R20). The
 * host's world_entered follows once they are seated.
 */
export interface WorldHandoffPayload {
  addr: string;
  session_id?: string;
  hub?: boolean;
  /** A landing pod sending the client back to the pod still holding the player (FS-MCYWK C14). */
  reconnect?: boolean;
}

/** How a player left active play, as their settlement names it (FS-GV8WN R19). */
export type SettlementOutcome = "escaped" | "died";

/** `pending` once written, `confirmed` once items-service has applied it (FS-GV8WN R19, R20). */
export type SettlementStatus = "pending" | "confirmed";

/**
 * An item the player carried out: the WS item shape, `found` when it is a find from this run,
 * `sent_home` when it is the find they sent to the stash at an altar (FS-544VP §D R24), on any
 * outcome, a death included. Both omitted when false.
 */
export interface SettlementCarriedItem extends ItemState {
  found?: boolean;
  sent_home?: boolean;
}

/**
 * An item the player lost: the WS item shape, with why. `unsafe` is a find lost on death,
 * `consumed` one used up in the run (a drunk potion), `destroyed` a checked-out item the player
 * destroyed from the bag (FS-DQ0VV §E R35).
 */
export interface SettlementLostItem extends ItemState {
  reason: "unsafe" | "consumed" | "destroyed";
}

/**
 * `settlement`, sent only to the player who settled, the moment they resolve (FS-GV8WN R19), and
 * again with `status: confirmed` and the same content once it is applied (R20). Built from the
 * settlement snapshot, not from what items-service stored.
 */
export interface SettlementPayload {
  /** The run it settles: a late confirmation of an earlier run is not this run's (R20). */
  run_id?: string;
  outcome: SettlementOutcome;
  carried: SettlementCarriedItem[];
  lost: SettlementLostItem[];
  experience_gained: number;
  level_before: number;
  level_after: number;
  kills: number;
  seconds_in_run: number;
  status: SettlementStatus;
}

/** A held quest's state as the server sends it (FS-VHYYH R19, R28); a done quest is never sent. */
export type QuestState = "in_progress" | "ready_to_turn_in" | "paying_out";

/** One held quest on the quest list: its state and each objective's progress, in definition order. */
export interface HeldQuestPayload {
  quest_id: string;
  state: QuestState;
  progress: number[];
}

/**
 * `quest_list` (FS-VHYYH R28): the character's whole quest list, sent at every seat and after every
 * quest command that changed something. Every list is in quest id order and never null; `cap` is the
 * most quests a character may hold (R21). `board_done` (FS-S7HGK R16) is the ids of the board quests
 * done in the current board period, for the notice board's done rows; a server without the notice
 * board sends none, read as none done. `board_rollovers` (FS-S7HGK §Change X16) is the next daily and
 * weekly rollover moment, for the time left alone; a server without it, or one sent malformed, is none.
 */
export interface QuestListPayload {
  held: HeldQuestPayload[];
  available: string[];
  board_done?: string[];
  board_rollovers?: BoardRollovers;
  cap: number;
}

/**
 * The start of the next daily and the next weekly board period, in unix ms, by the server's clock as it built
 * the list (FS-S7HGK §Change X16): what the client counts down to, never a period it judges (X19).
 */
export interface BoardRollovers {
  daily: number;
  weekly: number;
}

/**
 * `quest_progress` (FS-VHYYH R29): one objective of a held quest advanced, on the tick it happened.
 * `objective` is the 0-based index in definition order, `progress` its new count, `state` the
 * quest's state after it.
 */
export interface QuestProgressPayload {
  quest_id: string;
  objective: number;
  progress: number;
  state: QuestState;
}

/** One item a turn-in gave, by template: the client names it from the golden (FS-VHYYH R59). */
export interface QuestRewardedItem {
  template_id: string;
  quantity: number;
}

/**
 * `quest_rewarded` (FS-VHYYH R47): what a turn-in gave, sent after the quest list when it reaches
 * paying out or done, and again when owed rewards land at a later seat. `given` is what landed in this
 * step only; `mailed` is the gold this step sent to the mailbox instead of paying it (ADR-0124), absent
 * from a server that predates it; `paying_out` means more is still owed.
 */
export interface QuestRewardedPayload {
  quest_id: string;
  state: "done" | "paying_out";
  given: { gold: number; experience: number; items: QuestRewardedItem[] };
  mailed?: { gold: number };
  /**
   * Whether this is the turn-in itself, not owed rewards paid at a later seat: the quest complete banner
   * shows for the turn-in alone (FS-VHYYH R57; owner, 2026-12-11, at the browser check). A server before
   * it says nothing, taken as not.
   */
  at_turn_in?: boolean;
}
