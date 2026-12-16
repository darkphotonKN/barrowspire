package constants

type Action string
type ErrorCode string

const (
	// menu actions
	ActionQueue      Action = "queue"
	ActionFindGame   Action = "find_game"
	ActionLeaveQueue Action = "leave_queue"
	ActionLeaveGame  Action = "leave_game"
	// ActionStartSolo asks for a run of one, built at once without the queue.
	// FS-NSV3D §Requirements 8.
	ActionStartSolo Action = "start_solo"
	// ActionStartDevEndgameRun asks for the endgame test run, a run of one on a
	// fixed plan; known only with the dev test room on. FS-BDRTJ §Change:
	// Endgame test run, R21-R23.
	ActionStartDevEndgameRun Action = "start_dev_endgame_run"
	// ActionStartDevRoomTrial asks for the room trial, a run of one on one
	// fixed floor that never settles; known only with the dev test room on.
	// FS-JKGJF §A R4-R6.
	ActionStartDevRoomTrial Action = "start_dev_room_trial"
	// ActionLeaveRun is a dead delver leaving a run for the hub before it ends.
	// FS-QPDKN §Requirements 13.
	ActionLeaveRun Action = "leave_run"
	// ActionForfeitRun is a delver in play choosing to die where they stand.
	// FS-9K8EZ §Requirements 9.
	ActionForfeitRun Action = "forfeit_run"
	// ActionDrinkPotion is a delver in a run drinking a health potion from
	// their consumable slots; no payload of its own. FS-P9G8R §Requirements 2.
	ActionDrinkPotion Action = "drink_potion"
	// ActionLeaveHub is a hub member leaving for the roster: their body goes,
	// their record stays in no world. FS-G4VMQ §Requirements 23.
	ActionLeaveHub Action = "leave_hub"
	// ActionWorldLeft answers an accepted leave_hub: the member is in no world.
	ActionWorldLeft Action = "world_left"
	// ActionRenewToken hands the server the member's renewed access token, to
	// hold in place of the one they connected with; payload {token}. Handled on
	// the connection, in any world. FS-ZPX58 R27.
	ActionRenewToken Action = "renew_token"
	// ActionTokenRenewed answers an accepted renew_token. FS-ZPX58 R30.
	ActionTokenRenewed Action = "token_renewed"

	// ActionSpendPassivePoint is the connection's player taking one rank of a
	// passive tree node in town; payload { "node_id", "rank" }, rank the target.
	// Nothing answers a spend that lands; a refusal answers on this action.
	// FS-8RZ51 §D R16–R22.
	ActionSpendPassivePoint Action = "spend_passive_point"
	// ActionResetPassiveTree is the connection's player unlearning their
	// character's whole passive tree at the Confessor; payload { "reset_id",
	// "price" }, the id the client minted for the offer and the price it
	// showed. Nothing answers a reset that lands; a refusal answers on this
	// action with { message, reason }. FS-8RZ51 §Change: A reset at the
	// Confessor U21–U29.
	ActionResetPassiveTree Action = "reset_passive_tree"

	// ActionAcceptQuest is the connection's player accepting a quest at its
	// quest giver; payload { "quest_id" }. ActionAbandonQuest is them
	// abandoning a quest in progress or ready to turn in, from anywhere;
	// payload { "quest_id" }. Neither is answered when it lands but by the
	// quest list; a refusal answers on the action with { quest_id, message,
	// reason }. FS-VHYYH §C R21, R22, R25.
	ActionAcceptQuest  Action = "accept_quest"
	ActionAbandonQuest Action = "abandon_quest"
	// ActionTurnInQuest is the connection's player turning a ready quest in
	// at its turn-in NPC; payload { "quest_id" }. Refused on its action as
	// the other quest commands are (FS-VHYYH §C R24, R25).
	ActionTurnInQuest Action = "turn_in_quest"
	// ActionQuestRewarded is what a turn-in gave, sent after the quest list
	// when it reaches paying out or done: { "quest_id", "state":
	// "paying_out" | "done", "given": { "gold", "experience", "items": [{
	// "template_id", "quantity" }] } } (FS-VHYYH §F R47).
	ActionQuestRewarded Action = "quest_rewarded"
	// ActionQuestList is the character's quest list, sent to the connection
	// at every seat and after every quest command that changed something,
	// never in the tick snapshot: payload { "held": [{ "quest_id", "state",
	// "progress": [n, ...] }], "available": ["<quest id>", ...], "board_done":
	// ["<quest id>", ...], "cap" }. FS-S7HGK §D R16: board_done is the board
	// quests done in the current board period.
	// FS-VHYYH §D R28, R30, R31.
	ActionQuestList Action = "quest_list"
	// ActionQuestProgress is one objective of a held quest advanced by a
	// fact, sent to the connection on the tick it happened, never in the
	// tick snapshot: payload { "quest_id", "objective" (its 0-based index in
	// the definition's order), "progress" (the new count), "state" (the
	// quest's state after it: in_progress or ready_to_turn_in) }. FS-VHYYH
	// §D R29, R30.
	ActionQuestProgress Action = "quest_progress"
	// ActionTalkToNPC is the connection's player reporting that they opened
	// an NPC's dialogue; payload { "npc_id" }. Never answered, a report that
	// fails its checks included: the world it is routed to states npc_talked
	// when that NPC stands within talk range of the player's body there, and
	// drops it otherwise. FS-VHYYH §B R14, §G R56.
	ActionTalkToNPC Action = "talk_to_npc"
	// ActionNPCConversation is the connection's player saying that an NPC's
	// dialogue card opened (open true) or closed (open false); payload {
	// "npc_id", "open" }. Never answered, a message that fails its checks
	// included: a wandering resident with a player in conversation stands
	// still until the last one ends. Not the talk report above, which a quest
	// counts. FS-29KSH § Change: A resident stops while a player talks to
	// them, R42.
	ActionNPCConversation Action = "npc_conversation"

	// ActionEnterField is a hub member at a field gate asking to walk into
	// this pod's channel of that field; payload { "field": "<id>" }.
	// FS-X2F2H §Requirements 9.
	ActionEnterField Action = "enter_field"
	// ActionLeaveField is a player at a field's entrance gate asking to walk
	// back to the hub; no payload. FS-X2F2H §Requirements 14.
	ActionLeaveField Action = "leave_field"

	// ActionEnterHub is how a player asks to enter the hub, after picking a
	// character. Connecting opens the socket; entering is a separate step.
	ActionEnterHub Action = "enter_hub"

	// active game actions
	ActionMove      Action = "move"
	ActionInteract  Action = "interact"
	ActionAttack    Action = "attack"
	ActionPickup    Action = "pickup"
	ActionUseItem   Action = "use_item"
	ActionDropItem  Action = "drop_item"
	ActionEquip     Action = "equip"
	ActionUnequip   Action = "unequip"
	ActionCastSkill Action = "cast_skill"
	// ActionDestroyItem is a delver in a run or a field world destroying a bag
	// item for good;
	// payload { "item_entity_id" }, answered on this action with
	// { success: true } or { success: false, reason }. FS-DQ0VV §E R32.
	ActionDestroyItem Action = "destroy_item"
	// ActionBuy is a delver in a run buying a ware from the wandering
	// merchant; payload { "merchant_id", "ware" }, answered on this action with
	// { success, ware } or { success: false, reason }. FS-9JV5K §B R5.
	ActionBuy Action = "buy"
	// ActionRoll is a delver in a run rolling; payload { "dir_x", "dir_y" },
	// the heading, normalised on the server. Never answered: a refused roll
	// is silent. FS-7P736 §A R1–R2, R6.
	ActionRoll Action = "roll"
	// ActionChat is a chat line, inbound as { "channel", "text" } and outbound
	// as the pod-stamped line. Handled on the message hub, never by a world.
	// FS-WJGFJ §Requirements A2–A4, B11.
	ActionChat Action = "chat"
	// ActionChatNotice is a system line about chat to one player: a refusal or
	// a status, as { "code", "text" }. Never an error reply, so the client's
	// global error handler never sees it. FS-WJGFJ §Requirements A7.
	ActionChatNotice Action = "chat_notice"

	// ActionPartyInvite is a party invite: inbound from the inviter as
	// { "name" }, outbound to the target as the prompt. FS-R82NV §Requirements 12, 13.
	ActionPartyInvite Action = "party_invite"
	// ActionPartyNotice answers one player about their party, by code: a refusal or a
	// status, as { "code", "name"? }. The client owns the words. FS-R82NV §Requirements 12.
	ActionPartyNotice Action = "party_notice"
	// ActionPartyAccept is the target accepting an invite, as { "invite_id" }.
	// FS-R82NV §Requirements 16.
	ActionPartyAccept Action = "party_accept"
	// ActionPartyUpdate is the party as it now stands, sent to every member on
	// every change. FS-R82NV §Requirements 21.
	ActionPartyUpdate Action = "party_update"
	// ActionPartyDecline is the target declining an invite, as { "invite_id" }.
	// FS-R82NV §Requirements 15.
	ActionPartyDecline Action = "party_decline"
	// ActionPartyLeave is a member leaving their party, with no payload. FS-R82NV §Requirements 20.
	ActionPartyLeave Action = "party_leave"
	// ActionPartyCreate is a party-less player creating a party of one they lead, with no
	// payload. FS-R82NV §Requirements 4a.
	ActionPartyCreate Action = "party_create"
	// ActionPartyKick and ActionPartyTransfer are the leader's, as { "target_id" }: not R19's
	// player_id, which the client's socket overwrites with the sender's (I-R82NV-6 notes).
	// FS-R82NV §Requirements 19.
	ActionPartyKick     Action = "party_kick"
	ActionPartyTransfer Action = "party_transfer"
	// ActionPartyTravel is a member asking to be taken to the hub of the pod their leader stands
	// on, with no payload; answered by world_handoff { addr, hub: true } or a notice.
	// FS-NCC9J §Requirements 18.
	ActionPartyTravel Action = "party_travel"
	// ActionPartyEnter is the leader at the Spire's door asking to take the whole party down, with
	// no payload; answered by party_ready_check or a notice. FS-BJNYC §Requirements 3–6.
	ActionPartyEnter Action = "party_enter"
	// ActionPartyReady is a member answering an open ready check, as { "check_id", "accept" }.
	// FS-BJNYC §Requirements 9.
	ActionPartyReady Action = "party_ready"
	// ActionPartyReadyCheck is a ready check as it now stands, to every member of it, as
	// { "check_id", "leader_id", "expires_in_ms", "members": [{ "player_id", "name", "state" }],
	// "outcome", "reason"?, "names"? }. FS-BJNYC §Requirements 8.
	ActionPartyReadyCheck Action = "party_ready_check"

	// system actions
	ActionError   Action = "error"
	ActionSuccess Action = "success"
	ActionEndGame Action = "end_game"
	// ActionSettlement is a player's settlement record, sent to them alone the
	// moment they settle and again once it is applied (FS-GV8WN §G R19, R20)
	ActionSettlement     Action = "settlement"
	ActionHandoffConnect Action = "end_game"
	ActionReconnect      Action = "reconnected"

	// ActionWorldEntered tells a client which world it is now in. One message
	// for every transition, into the hub, into a run, and back again,, so the
	// client has a single place to switch scenes. FS-29KSH §Requirements 15.
	ActionWorldEntered Action = "world_entered"

	// ActionFloorMap is a run floor's static layout, sent once per floor: its
	// size and walls, and on a floor built on a cell grid its cell size and
	// regions. Sent after every world_entered for the run, on every floor change
	// and in answer to ActionRequestFloorMap. FS-KE075 §F Requirements 31–32.
	ActionFloorMap Action = "floor_map"
	// ActionRequestFloorMap is a client in a run asking again for its floor's
	// map, with no payload; answered at most once a second per connection and
	// ignored outside a run. FS-KE075 §F Requirement 33.
	ActionRequestFloorMap Action = "request_floor_map"

	// ActionCurrencyPlunder tells a delver in a run of a source's currency
	// taken, on the tick of the take: payload {taker, gold, gem?, yours}, the
	// recipient's own gold share. Server to client only. FS-T60CR §B R11.
	ActionCurrencyPlunder Action = "currency_plunder"

	// ActionWorldHandoff tells a client its run is hosted on another pod, and
	// where to reconnect to enter it. FS-K2HKP §Requirements 21.
	ActionWorldHandoff Action = "world_handoff"

	// ActionMailArrived tells a client in the HUB world that a mailbox letter may be waiting, as
	// an empty payload: the client then asks the gateway for its mailbox summary. Server to
	// client only; one sent by a client is an unknown action. FS-1GZGD R43, ADR-0045.
	ActionMailArrived Action = "mail_arrived"
)

// ChatChannel is which kind of talk a chat line belongs to. The five are the
// closed set; a later feature opens a channel, it never adds to the envelope.
// FS-WJGFJ §Requirements A1, D32. Vocabulary: game-service/CONTEXT.md § Chat.
type ChatChannel string

const (
	// ChatChannelArea is heard by every player seated on this pod (ADR-0032).
	ChatChannelArea ChatChannel = "area"
	// ChatChannelWorld is heard by every player on every pod. FS-5SH4G.
	ChatChannelWorld ChatChannel = "world"
	// ChatChannelWhisper is heard by one player, found by name on any pod. FS-KCQ06.
	ChatChannelWhisper ChatChannel = "whisper"
	// ChatChannelParty is heard by every member of the sender's party, on any pod. FS-XGW7H.
	ChatChannelParty ChatChannel = "party"
	// ChatChannelTrade: a reserved type with no behaviour yet.
	ChatChannelTrade ChatChannel = "trade"
)

// ChatNoticeCode is the stable reason on a chat_notice the client switches on.
type ChatNoticeCode string

const (
	// ChatNoticeNotInWorld: the sender is seated in no world. FS-WJGFJ R10.
	ChatNoticeNotInWorld ChatNoticeCode = "not_in_world"
	// ChatNoticeChannelClosed: the channel is not relayed yet, or is not one
	// of the five. FS-WJGFJ R8.
	ChatNoticeChannelClosed ChatNoticeCode = "channel_closed"
	// ChatNoticeTooLong: more than the line limit, in code points. FS-WJGFJ R5.
	ChatNoticeTooLong ChatNoticeCode = "too_long"
	// ChatNoticeTooFast: inside the speaker's flood window. FS-WJGFJ R6.
	ChatNoticeTooFast ChatNoticeCode = "too_fast"
	// ChatNoticeNoParty: a party line from a player their pod knows in no party. FS-XGW7H R3.
	ChatNoticeNoParty ChatNoticeCode = "no_party"
	// ChatNoticeNotOnline: a whisper's target has no presence entry, or could not be handed the
	// line. FS-KCQ06 R4, R9.
	ChatNoticeNotOnline ChatNoticeCode = "not_online"
	// ChatNoticeWhisperSelf: a whisper names the sender's own character. FS-KCQ06 R2.
	ChatNoticeWhisperSelf ChatNoticeCode = "whisper_self"
	// ChatNoticeBadItemLink: a line's item links are malformed, oversized, outside their closed
	// sets, or do not pair with its text; the whole line is refused. FS-KBA4Q R28.
	ChatNoticeBadItemLink ChatNoticeCode = "bad_item_link"
)

// PartyNoticeCode is the stable reason on a party_notice the client switches on.
type PartyNoticeCode string

const (
	// PartyNoticeSent: the invite reached the target's pod. FS-R82NV R13.
	PartyNoticeSent PartyNoticeCode = "sent"
	// PartyNoticeDeclined: the target declined the invite. FS-R82NV R15.
	PartyNoticeDeclined PartyNoticeCode = "declined"
	// PartyNoticeExpired: the invite went unanswered for its minute. FS-R82NV R14.
	PartyNoticeExpired PartyNoticeCode = "expired"
	// PartyNoticeDeliveryFailed: the invite could not reach the target. FS-R82NV R10.
	PartyNoticeDeliveryFailed PartyNoticeCode = "delivery_failed"
	// PartyNoticePartyGone: the invite's party has ended. FS-R82NV R16.
	PartyNoticePartyGone PartyNoticeCode = "party_gone"
	// PartyNoticeNotMember: the target (or the sender, for a leave) is not in the party.
	// FS-R82NV R19, R20.
	PartyNoticeNotMember PartyNoticeCode = "not_member"
	// PartyNoticeLocked: the party is inside an instance. FS-R82NV R19, R20; wired by FS-BJNYC.
	PartyNoticeLocked PartyNoticeCode = "locked"

	// Refusals of an invite (FS-R82NV R11, R12, R16), checked in this order:
	// the sender's own standing first, then R12's list.
	PartyNoticeNotInHub       PartyNoticeCode = "not_in_hub"
	PartyNoticeNotLeader      PartyNoticeCode = "not_leader"
	PartyNoticeQueued         PartyNoticeCode = "queued"
	PartyNoticePartyFull      PartyNoticeCode = "party_full"
	PartyNoticeSelf           PartyNoticeCode = "self"
	PartyNoticeNotFound       PartyNoticeCode = "not_found"
	PartyNoticeAlreadyInParty PartyNoticeCode = "already_in_party"
	PartyNoticePodFull        PartyNoticeCode = "pod_full"
	PartyNoticePending        PartyNoticeCode = "pending"
	// PartyNoticeInRun: the invite's target is in a run, so is never asked. FS-NCC9J R10.
	PartyNoticeInRun PartyNoticeCode = "in_run"

	// PartyNoticeUnavailable: Redis cannot be reached, so the party cannot change. FS-NCC9J R8.
	PartyNoticeUnavailable PartyNoticeCode = "unavailable"
	// PartyNoticeLeaderAway: the leader is away, so there is nobody to travel to. FS-NCC9J R18.
	PartyNoticeLeaderAway PartyNoticeCode = "leader_away"

	// Refusals of party_enter (FS-BJNYC R5), in order: not_member, not_leader, locked, too_few,
	// checking, not_at_gate, not_in_town, then unavailable.
	// PartyNoticeTooFew: the party is just its leader; it needs at least two to enter.
	PartyNoticeTooFew PartyNoticeCode = "too_few"
	// PartyNoticeChecking: the party already has a ready check open.
	PartyNoticeChecking PartyNoticeCode = "checking"
	// PartyNoticeNotAtGate: the leader is not standing at the Spire's door.
	PartyNoticeNotAtGate PartyNoticeCode = "not_at_gate"
	// PartyNoticeNotInTown: members not seated in the leader's pod's hub, as { "names" } in join
	// order.
	PartyNoticeNotInTown PartyNoticeCode = "not_in_town"
)

// ReadyCheckState is one member's answer on a party_ready_check. FS-BJNYC §Requirements 8.
type ReadyCheckState string

const (
	ReadyCheckWaiting  ReadyCheckState = "waiting"
	ReadyCheckAccepted ReadyCheckState = "accepted"
	ReadyCheckDeclined ReadyCheckState = "declined"
)

// ReadyCheckOutcome is where a party_ready_check stands. FS-BJNYC §Requirements 8.
type ReadyCheckOutcome string

const (
	ReadyCheckOpen      ReadyCheckOutcome = "open"
	ReadyCheckStarted   ReadyCheckOutcome = "started"
	ReadyCheckCancelled ReadyCheckOutcome = "cancelled"
)

// ReadyCheckReason is why a ready check was cancelled; the names it concerns go with it.
// FS-BJNYC §Requirements 10, 11.
type ReadyCheckReason string

const (
	// a member declined, named
	ReadyCheckReasonDeclined ReadyCheckReason = "declined"
	// 30 s passed; everyone still waiting is named
	ReadyCheckReasonTimeout ReadyCheckReason = "timeout"
	// a member left the town (a field, a run, travel, the roster), named
	ReadyCheckReasonLeft ReadyCheckReason = "left"
	// a member disconnected, named
	ReadyCheckReasonDisconnected ReadyCheckReason = "disconnected"
	// the party's membership or leader changed; no names
	ReadyCheckReasonChanged ReadyCheckReason = "changed"
	// gear unreadable (named), or Redis down or the run not built (no names)
	ReadyCheckReasonFailed ReadyCheckReason = "failed"
)

// PartyUpdateReason is why a party_update was sent. FS-R82NV §Requirements 21.
type PartyUpdateReason string

const (
	// PartyUpdateJoined: subject_id became a member.
	PartyUpdateJoined PartyUpdateReason = "joined"
	// PartyUpdateDissolved: the party ended with its pod's graceful shutdown. FS-R82NV R5.
	PartyUpdateDissolved PartyUpdateReason = "dissolved"
	// PartyUpdateLeft: subject_id left the party. FS-R82NV R20.
	PartyUpdateLeft PartyUpdateReason = "left"
	// PartyUpdateLeader: subject_id now leads the party. FS-R82NV R22.
	PartyUpdateLeader PartyUpdateReason = "leader"
	// PartyUpdateKicked: the leader removed subject_id. FS-R82NV R19.
	PartyUpdateKicked PartyUpdateReason = "kicked"
	// PartyUpdateSync: the party as Redis holds it, sent to subject_id as they are seated on a
	// pod. FS-NCC9J R6.
	PartyUpdateSync PartyUpdateReason = "sync"
	// PartyUpdateInvited: a slot is now reserved for subject_id, invited. FS-NCC9J R21.
	PartyUpdateInvited PartyUpdateReason = "invited"
	// PartyUpdateInviteEnded: subject_id's reserved slot is free again: they declined, joined
	// another party, or the invite was withdrawn. An expiry sends nothing (the client goes by
	// expires_at). FS-NCC9J R12, R21.
	PartyUpdateInviteEnded PartyUpdateReason = "invite_ended"
)

const (
	ErrorSessionNotFound     ErrorCode = "session_not_found"
	ErrorInvalidSessionID    ErrorCode = "invalid_session_id"
	ErrorPlayerNotFound      ErrorCode = "player_not_found"
	ErrorInvalidPayload      ErrorCode = "invalid_payload"
	ErrorInternalServerError ErrorCode = "internal_server_error"
)

// Server Memory Constants
const MaxMsgChanBuffer int = 30

// PaceScale is THE pace knob (the charter's PACE_SCALE): every travel speed in
// game-service is its full-pace figure times this, written where the speed is
// defined. Walks, monster and ally pace, the roster's step gain and every
// projectile follow it; wind-ups, intervals, cooldowns and reach never do.
// Turning it re-paces the client too: rewrite the pace golden it reads with
// `go test ./internal/systems -run TestPaceGolden -update`. FS-TAGWA R1-R9,
// ADR-0099.
const PaceScale float64 = 0.525

// Game Defaults
//
// DefaultSpeed is a delver's walk in every world, px/s: 200 at full pace.
const DefaultSpeed float64 = 200 * PaceScale
const DefaultInteractableRange float64 = 60

// The roll: RollDistance px (2 cells at 80 px) over RollDuration seconds, a
// straight line at one constant speed, then RollCooldown seconds before the
// next. RollDuration is a whole 16 ticks of GameFrameRate (8/15 s at 30 Hz), so
// the roll is 300 px/s, an even 10 px step every tick, and its delver is
// untouchable for all 16. None is paced, and nothing worn or cast stretches or
// shortens them. FS-7P736 §A R3, R5, R7.
const (
	RollDistance float64 = 160
	RollDuration float64 = 16 / float64(GameFrameRate)
	RollCooldown float64 = 3
)
const DefautMaxSessionPlayers = 2

// RunPlayerDamage is whether delvers can damage each other in a run. Off: runs
// are co-op. A world-build setting, never client-sent. FS-77AB6 §Requirements 12.
const RunPlayerDamage = false

// map setting
// The hub world is its own size, larger than a run's map and larger than the
// 1080x720 viewport, so it scrolls. FS-29KSH §Requirements 3. 1700 deep since
// the town grew south for the chapel and its graveyard, every older coordinate
// kept: the smallest multiple of 100 that holds the chapel at the owner's bigger
// size and the graveyard moved out from behind its roof (owner feedback F1, F3,
// F5). FS-R4MYX §Requirements 1. 2000 deep since the chapel moved to the far
// left with its bell tower and the graveyard to a strip along its south wall:
// the smallest multiple of 100 that holds them, and the most the hub may be
// (a layout needing more is an escalation). 2200 deep since the owner had the
// graveyard strip made twice as deep (y 1790-2170): the smallest multiple of
// 100 that leaves the 20 below the strip it had, every older coordinate kept.
// FS-R4MYX §Change: The chapel moves to the far left and gains a bell tower,
// T4 (amended, A5). The town golden carries both
// (mapSize), and the client's HUB_SIZE is held to it. FS-R4MYX §Requirements 22.
const HubMapWidth float64 = 2000
const HubMapHeight float64 = 2200

// The fixed point every player enters and returns to. FS-29KSH §Requirements 22.
const HubSpawnX float64 = 1000
const HubSpawnY float64 = 800

// HubMoveSpeedBonusPercent is the town bonus: a delver walks this much faster
// in the hub, and only there. Its own number, outside PaceScale and the base
// speeds, applied on top of everything else and past worn move speed's cap:
// base × (1 + gear) × (1 + this). Hub residents keep their amble. FS-TAGWA R16.
const HubMoveSpeedBonusPercent = 10

// How many delvers the hub holds at once.
//
// This is the door check, and distinct from the 50-player concurrency ceiling
// ADR-0015 rests on: raising that reopens an ADR, raising this does not
// (game-service/CONTEXT.md).
const HubOccupancyCap int = 40

// HubTravelMargin is how far past HubOccupancyCap a hub admits a member joining their party's
// leader there, by party_travel or any entry while the leader stands in that hub: one full party.
// FS-NCC9J §Requirements 18, 20 (amended).
const HubTravelMargin int = 4

// How fast a resident ambles (60 px/s at full pace), and how long they stand
// once they arrive.
const NPCWanderSpeed float64 = 60 * PaceScale
const NPCPauseSeconds float64 = 1.6

// How long a resident may fail to close on its destination before giving up on
// it. Without this a random walk wedges permanently in a corner.
const NPCStallSeconds float64 = 1.2

// How close a delver must stand to talk to an NPC.
const NPCInteractRange float64 = 80

// How far past an NPC's talk range a player may stand and still hold a
// wandering resident in conversation, px: slack for the client measuring its
// eased body, and for a push. Past it the conversation ends. FS-29KSH §
// Change: A resident stops while a player talks to them, R44, R45.
const NPCConversationReachMargin float64 = 24

// How long one conversation may hold a wandering resident without a close,
// seconds, from its open: a client that never says it closed lets them walk
// on after this. FS-29KSH § Change: A resident stops while a player talks to
// them, R45.
const NPCConversationCapSeconds float64 = 120

// How far every monster spawn in a field keeps from its field resident, in
// px: no less than the largest aggro radius among its creatures plus
// NPCInteractRange (the bandit archer's 360 + 80 on the Road today), so
// talking is safe; a layout test holds both. FS-6J5F3 §D R27, tuned by
// FS-W7RM2 §D R19.
const ResidentSpawnClearance float64 = 450

// How close a player must stand to a hub gate to be at it: the distance the
// Warden is spoken to from. FS-0XMCP §Requirements 4.
const GateRange float64 = 80

// Gentle Meadows is a sprawling open meadow, about twice the old map per axis,
// so it scrolls a good while before any edge. FS-X2F2H §Change: A sprawling
// Meadows R63.
const MeadowsMapWidth float64 = 4000
const MeadowsMapHeight float64 = 2600

// The Forlorn Fen, the hand-laid swamp west of the hub, about twice the roomier
// Forest's area. FS-T1V3G §A R3.
const FenMapWidth float64 = 4000
const FenMapHeight float64 = 3200

// The Wayfarers' Road is a large open country east of the Meadows, its roads
// forking north and south. FS-W7RM2 §A R2.
const WayfarersRoadMapWidth float64 = 6400
const WayfarersRoadMapHeight float64 = 4000

// The Greywold Barrens, the bleak north round Castle Varnhold, reached from the
// Wayfarers' Road. FS-94CK3 §C R15.
const GreywoldBarrensMapWidth float64 = 5600
const GreywoldBarrensMapHeight float64 = 4800

// The Ashmar Sands is a wide, roadless desert south of the Wayfarers' Road.
// FS-RSRDG §A R1.
const AshmarSandsMapWidth float64 = 6000
const AshmarSandsMapHeight float64 = 4800

// Ain Veshan is the oasis town in a hollow off the Ashmar Sands' far
// south-east. FS-R1SG7 §A R2.
const AinVeshanMapWidth float64 = 3200
const AinVeshanMapHeight float64 = 2400

// Every level of the Ashmar Sands' three tombs is an interior world of one
// size. FS-RSRDG §B R10.
const TombMapWidth float64 = 1800
const TombMapHeight float64 = 1400

// How close a player must stand to a field's entrance gate to walk back to the
// hub through it: the hub gates' own range. FS-X2F2H §Requirements 14.
const FieldEntranceRange float64 = GateRange

// How far from its spawn point a monster with no target wanders, in px, and how
// long it stands between destinations and may fail to close on one before
// giving it up. Starting values. FS-77AB6 §Requirements 26.
const MonsterHomeRadius float64 = 150
const MonsterPauseSeconds float64 = 1.6
const MonsterStallSeconds float64 = 1.2

// How long a tethered monster's walk home after a reset lasts at most, in
// seconds, before it is an ordinary monster again wherever it stands.
// Starting value. FS-THHST §C R14.
const MonsterReturnSeconds float64 = 8

const MapWidth float64 = 1440
const MapHeight float64 = 960
const PlayerRadius float64 = 20
const ContainerWidthRadius float64 = 20
const ContainerHeightRadius float64 = 16

// The stairs' footprint, centred on their position: what placement keeps clear
// of the floor's other objects. FS-F6F88 §Requirements 7.
const StairsWidthRadius float64 = 24
const StairsHeightRadius float64 = 24
const InitialPlayerX float64 = 720
const InitialPlayerY float64 = 480

// game loop
const GameFrameRate int = 30

// Item Pool Configuration
const ItemPoolSize int = 40 // Total number of item slots in the pool

// Item type ratios (must sum to 100)
const WeaponRatio int = 40     // 40% weapons
const ArmorRatio int = 35      // 35% armors
const ConsumableRatio int = 25 // 25% consumables

type ConnectState string

const (
	Connected    ConnectState = "connected"
	Disconnected ConnectState = "disconnected"
	Reconnecting ConnectState = "reconnecting"
)
