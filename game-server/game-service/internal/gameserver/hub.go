package gameserver

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/matchmaker"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/messaging"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/partystore"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
)

/**
* Core concurrent message orchestrator.
**/

type messageHub struct {
	sessionManager SessionManager
	sessions       map[string]*game.Session
	sender         *messaging.MessageSender

	// this pod's identity: a matched player on podID and connected here is
	// local, anyone else is handed off to the run at podAddr
	podID     string
	podAddr   string
	announcer HandoffAnnouncer

	// chat lines are stamped and relayed here, on the loop, never by a world
	// (FS-WJGFJ R11)
	chat chatRelayer

	// this pod's parties, formed and kept on the loop (FS-R82NV R2)
	party partyKeeper
	// this pod's hub in the presence index, sampled on the loop (FS-R82NV R7)
	presence presenceTicker
	// work finished off the loop and handed back to it: a party call's outcome, a lookup's answer
	jobs loopJobs

	// when each connection's request_floor_map was last answered, on the loop
	// alone (FS-KE075 §F R33)
	floorMapAnswers floorMapAnswers

	// mail arrivals off Redis, passed on to HUB-world players on this loop; nil on a hub built
	// without one, which then waits on no arrivals (FS-1GZGD R42, R43)
	mail mailArrivalRelayer

	// renewals limits renew_token per connection; read on the loop only.
	renewals *renewLimiter
}

// mailArrivalRelayer is what the hub needs from the mail-arrival relay: the arrivals off the bus,
// and their delivery on this loop.
type mailArrivalRelayer interface {
	inbound() <-chan mailArrival
	deliver(arrival mailArrival)
}

// mailInbound is the relay's queue, or nil, which a select never receives from.
func (h *messageHub) mailInbound() <-chan mailArrival {
	if h.mail == nil {
		return nil
	}
	return h.mail.inbound()
}

// presenceTicker is what the hub needs from the presence keeper: a sample each tick, and
// everyone unseated as the pod goes.
type presenceTicker interface {
	tick()
	leaveAll(ctx context.Context)
}

// partyKeeper is what the hub needs from the party registry: each party action in,
// answered on the loop.
type partyKeeper interface {
	invite(ctx context.Context, inviter *types.Player, conn *websocket.Conn, payload map[string]interface{})
	accept(ctx context.Context, accepter *types.Player, conn *websocket.Conn, payload map[string]interface{})
	decline(ctx context.Context, decliner *types.Player, conn *websocket.Conn, payload map[string]interface{})
	leave(ctx context.Context, leaver *types.Player, conn *websocket.Conn)
	create(ctx context.Context, creator *types.Player, conn *websocket.Conn)
	kick(ctx context.Context, leader *types.Player, conn *websocket.Conn, payload map[string]interface{})
	transfer(ctx context.Context, leader *types.Player, conn *websocket.Conn, payload map[string]interface{})
	travel(ctx context.Context, traveller *types.Player, conn *websocket.Conn)
	// whether the party cache knows the player as a party member: read on the loop, no Redis call
	// (FS-BJNYC R1)
	inParty(playerID uuid.UUID) bool
	// a character switch (FS-NCC9J §Change: Changing character leaves the party): who the cache
	// holds the player as, whether their party's run under way here refuses it, and, once another
	// character is seated, the player out of their party as party_leave would take them
	cachedMember(playerID uuid.UUID) (partystore.Member, bool)
	switchLocked(ctx context.Context, playerID uuid.UUID) bool
	switched(ctx context.Context, playerID uuid.UUID, conn *websocket.Conn, character types.CharacterInPlay, byRecord bool)
	// a random match about to start here: every matched player, local and on other pods, makes one
	// matched party first, off the loop; formed is handed the outcome back on the loop, and answers
	// with the run it created, if any (FS-988SM R3, R3a, R8, R9)
	formMatched(ctx context.Context, locals, remotes []*types.Player, formed func(matchedOutcome) matchedRun)
	// a letter to a player on podID whose match, hosted here, was cancelled (FS-988SM R8a)
	sendMatchFailed(podID string, playerID uuid.UUID)
	// the leader taking the party down from gate, and a member's answer to its ready check
	// (FS-BJNYC R3–R13; FS-JKGJF R23, R24)
	enter(ctx context.Context, leader *types.Player, conn *websocket.Conn, gate entryGate)
	ready(ctx context.Context, member *types.Player, conn *websocket.Conn, payload map[string]interface{})
	// the registry's clock ticks, swept on this loop like everything else it holds
	ticks() <-chan time.Time
	tick(ctx context.Context)
	// the registry stops taking actions as the pod goes; parties live on in Redis (ADR-0037)
	close()
	// letters from other pods, handled on the loop (R9)
	letters() <-chan letter
	receive(l letter)
}

// chatRelayer is what the hub needs from chat: a player's line in, delivered or refused; and
// the lines that arrive off the bus, delivered on this loop (FS-5SH4G R9).
type chatRelayer interface {
	relay(ctx context.Context, sender *types.Player, conn *websocket.Conn, payload map[string]interface{})
	inbound() <-chan types.Message
	deliver(line types.Message)
}

// handoffAnnounceTimeout bounds each announce to another pod, so a slow redis
// holds up only the announcing goroutine and only for this long per pod.
const handoffAnnounceTimeout = 2 * time.Second

// unansweredWorldActions are the world actions never answered, an unroutable
// one included: one whose member has no world to judge it is dropped without
// a word, as the world would drop it.
var unansweredWorldActions = map[constants.Action]bool{
	// a talk report (FS-VHYYH §B R14)
	constants.ActionTalkToNPC: true,
	// a dialogue card opened or closed (FS-29KSH § Change: A resident stops
	// while a player talks to them, R42)
	constants.ActionNPCConversation: true,
}

type SessionManager interface {
	CreateGameSession(players *types.ResolvedMatchedPlayers) *game.Session
	GetGameSession(id uuid.UUID) (*game.Session, bool)
	GetServerChan() chan types.ClientPackage
	AddPlayer(*types.Player) error
	RemovePlayerFromQueue(*types.Player) error
	IsQueued(ctx context.Context, playerID uuid.UUID) (bool, error)
	LeaveRun(player *types.Player) (*game.Session, error)
	ForfeitRun(player *types.Player) error
	DrinkPotion(player *types.Player)
	LeaveHub(ctx context.Context, player *types.Player) error
	GetPlayerFromConn(conn *websocket.Conn) (*types.Player, bool)
	// enter_hub: admit is told the resolved character before it is seated, and may refuse it
	EnterHubAdmitting(ctx context.Context, conn *websocket.Conn, characterID string, admit func(types.CharacterInPlay) error) (*game.Session, error)
	PlayerByID(playerID uuid.UUID) (*types.Player, bool)
	JoinHub(conn *websocket.Conn, character types.CharacterInPlay) (*game.Session, error)
	GetMatchedChan(ctx context.Context) chan matchmaker.MatchStart
	GetQueueStatusChan(ctx context.Context) chan matchmaker.QueueStatus
	GetHandoffChan(ctx context.Context) chan matchmaker.MatchStart
	AtSpireGate(playerID uuid.UUID) bool
	// the endgame test run (FS-BDRTJ §Change: Endgame test run): known only
	// with the dev test room on, entered at its own gate
	EndgameRunOn() bool
	AtEndgameRunGate(playerID uuid.UUID) bool
	CreateEndgameRun(player *types.Player) *game.Session
	// the room trial (FS-JKGJF): known only with the dev test room on,
	// entered at its own gate
	RoomTrialOn() bool
	AtRoomTrialGate(playerID uuid.UUID) bool
	CreateRoomTrial(players []*types.Player) *game.Session
	InTown(playerID uuid.UUID) bool
	GetConnFromPlayer(playerID uuid.UUID) (*websocket.Conn, bool)
	CheckLoadout(ctx context.Context, player *types.Player) error
	EnterField(ctx context.Context, conn *websocket.Conn, fieldID string) (*game.Session, error)
	LeaveField(ctx context.Context, player *types.Player) (*game.Session, error)
	// CrossGate walks the member on conn through their field's gate to another
	// field, carrying their body. FS-JMQ16 §B R6–R10.
	CrossGate(ctx context.Context, conn *websocket.Conn, player *types.Player, to string) (*game.Session, error)
	RenewToken(ctx context.Context, conn *websocket.Conn, token string) error
	// spend_passive_point, as the connection's player (FS-8RZ51 R16–R20)
	SpendPassivePoint(ctx context.Context, conn *websocket.Conn, nodeID string, rank int) error
	// reset_passive_tree, as the connection's player (FS-8RZ51 §Change: A
	// reset at the Confessor U21–U28)
	ResetPassiveTree(ctx context.Context, conn *websocket.Conn, resetID uuid.UUID, price int64) error
	// MemberSeated is told a member was seated in a world, once its
	// world_entered is queued; MemberHandingOff, that a member was sent
	// world_handoff to another pod (FS-VHYYH §D R28, §E R34)
	MemberSeated(memberID uuid.UUID)
	MemberHandingOff(memberID uuid.UUID)
	// accept_quest, abandon_quest and turn_in_quest, as the connection's
	// player (FS-VHYYH §C R21, R22, R24, R26)
	AcceptQuest(ctx context.Context, conn *websocket.Conn, questID string) error
	AbandonQuest(ctx context.Context, conn *websocket.Conn, questID string) error
	TurnInQuest(ctx context.Context, conn *websocket.Conn, questID string) error
}

// Routing failures. The world a message belongs to is server-held state, so
// each of these means the server's own record is missing or stale. None of
// them mean the client said something wrong.
var (
	errPlayerNotFound     = errors.New("no player registered for this connection")
	errPlayerNotInSession = errors.New("player is not in a game session")
	errSessionNotFound    = errors.New("game session no longer exists")
	errHubMissing         = errors.New("hub world does not exist")
)

// Entry refusals. Each one reaches the menu as a reason the delver can act on.
// FS-BDA7X §Requirements 6.
var (
	errNoCharacter           = errors.New("no character id to enter with")
	errCharactersUnavailable = errors.New("character service unavailable")

	// the queue entry holds the character the run is built from, so it cannot
	// change while queued. FS-K2HKP §Requirements 7a.
	errCharacterSwitchWhileQueued = errors.New("character switch while queued")
	// the player's party is in its run on this pod (FS-NCC9J §Change: Changing character leaves
	// the party, C12)
	errCharacterSwitchPartyInRun = errors.New("character switch while the party's run is under way")
)

// characterResolveTimeout bounds how long entry waits on character-service
// before refusing with a retryable reason.
const characterResolveTimeout = 3 * time.Second

// queueReadTimeout bounds how long a solo start waits to learn whether the
// member is queued; it runs on the hub's loop, so it must be short.
const queueReadTimeout = 2 * time.Second

// Solo start refusals, in the words the delver can act on. FS-NSV3D §Requirements 9.
const (
	startSoloNoCharacter = "Enter the hub with a character first."
	startSoloQueued      = "Leave the queue first."
)

// partyEntersTogether refuses find_game and start_solo from a party member: a
// party goes down the Spire together, never through the queue nor alone.
// FS-BJNYC §Requirements 1, 2.
const partyEntersTogether = "Your party enters together."

// awayFromSpireGate refuses find_game and start_solo from anyone not standing
// at the Spire's door: the Spire is entered there, not from across the hub.
// FS-0XMCP §Requirements 12.
const awayFromSpireGate = "Walk to the Spire's door first."

// unknownAction refuses an action the hub does not handle, and the endgame
// test run's start while its dev gate is off, so the two read the same.
// FS-BDRTJ §Change: Endgame test run, R18.
const unknownAction = "Unknown action"

// awayFromGate refuses start_dev_endgame_run from anyone not at its gate.
// FS-BDRTJ §Change: Endgame test run, R22.
const awayFromGate = "Walk to the gate first."

// leaveRunRefusal is what a refused leave_run says, by why the run would not
// let the member go. FS-QPDKN §Requirements 14.
func leaveRunRefusal(err error) string {
	switch {
	case errors.Is(err, game.ErrStillInPlay):
		return "You are still in the delve."
	default:
		return "You are not in a delve."
	}
}

// forfeitRunRefusal is what a refused forfeit_run says. FS-9K8EZ §Requirements 12.
func forfeitRunRefusal(err error) string {
	if errors.Is(err, game.ErrAlreadyResolved) {
		return "You are already out of the delve."
	}
	return "You are not in a delve."
}

// leaveHubRefusal is what a refused leave_hub says. FS-G4VMQ §Requirements 24.
func leaveHubRefusal(err error) string {
	switch {
	case errors.Is(err, errLeaveHubQueued):
		return "Leave the queue first."
	case errors.Is(err, errLeaveHubInRun):
		return "You are in a delve."
	default:
		return "You are not in the hub."
	}
}

// refuse answers an action with why it was not done: the same words on the
// error and in the payload, so the client shows one message whichever it reads.
func (h *messageHub) refuse(conn *websocket.Conn, action string, why string) {
	if err := h.sender.SendMessageToConn(conn, refusal(action, why)); err != nil {
		slog.Warn("Could not deliver a refusal", "action", action, "error", err)
	}
}

// refusal is how a refused action is answered: why in error, and in payload.message.
func refusal(action string, why string) types.Message {
	return types.Message{
		Action:  action,
		Payload: map[string]interface{}{"message": why},
		Error:   &why,
	}
}

// enterHubRefusal is what the menu shows for a refused entry. The detail stays
// in the log; a stranger's client gets only what it can act on.
func enterHubRefusal(err error) string {
	switch {
	case errors.Is(err, game.ErrWorldFull):
		return "The hub is full. Try again shortly."
	case errors.Is(err, errNoCharacter):
		return "Choose a character to enter with."
	case errors.Is(err, types.ErrCharacterNotFound):
		return "That character could not be found. Choose another."
	case errors.Is(err, errCharactersUnavailable):
		return "Characters are unavailable right now. Try again shortly."
	case errors.Is(err, game.ErrCharacterSwitchMidRun), errors.Is(err, errCharacterSwitchPartyInRun):
		return "You cannot change character during a delve."
	case errors.Is(err, errCharacterSwitchWhileQueued):
		return "Leave the queue before changing character."
	default:
		return "Could not enter"
	}
}

// enterHub resolves the character a client enters with and seats it. It runs
// off the message hub's loop: it waits on character-service, and every other
// connection's messages pass through that loop.
func (h *messageHub) enterHub(loopCtx context.Context, clientPackage types.ClientPackage, from characterSwitch) {
	ctx, cancel := context.WithTimeout(context.Background(), characterResolveTimeout)
	defer cancel()

	characterID, _ := clientPackage.Message.Payload["characterId"].(string)

	// told the character once it is resolved, before it is seated: another character while their
	// party's run is under way here is refused, as party_leave is there (FS-NCC9J §Change:
	// Changing character leaves the party, C12)
	var entering types.CharacterInPlay
	admit := func(character types.CharacterInPlay) error {
		entering = character
		if from.locked && from.to(character) == switchYes {
			return errCharacterSwitchPartyInRun
		}
		return nil
	}

	var reply types.Message
	hub, err := h.sessionManager.EnterHubAdmitting(ctx, clientPackage.Conn, characterID, admit)
	if err == nil {
		// another character seated, or one the loop could not judge: the party record decides,
		// on the loop (C7, C10, C13)
		if verdict := from.to(entering); verdict != switchNo {
			playerID := from.player.ID
			h.jobs.post(loopCtx, func() {
				h.party.switched(loopCtx, playerID, clientPackage.Conn, entering, verdict == switchYes)
			})
		}
	}
	if err != nil {
		slog.Warn("Could not place player in the hub", "error", err)

		clientErr := enterHubRefusal(err)
		reply = types.Message{
			Action:  clientPackage.Message.Action,
			Payload: map[string]interface{}{"message": clientErr},
			Error:   &clientErr,
		}
	} else {
		reply = worldEnteredMessage(hub)
	}

	if err := h.sender.SendMessageToConn(clientPackage.Conn, reply); err != nil {
		slog.Warn("Could not answer enter_hub", "error", err)
	}
	if err == nil {
		h.seated(clientPackage.Conn)
	}
}

// seated tells the seat of the member on conn, once its world_entered is
// queued (Server.MemberSeated).
func (h *messageHub) seated(conn *websocket.Conn) {
	if player, ok := h.sessionManager.GetPlayerFromConn(conn); ok {
		h.sessionManager.MemberSeated(player.ID)
	}
}

// characterSwitch is what enter_hub needs to know, read on the loop, to tell a character switch:
// the player and the character on their record, the name and class their party holds for them
// when this pod's cache holds the party, and whether their party's run, under way here, holds
// them to it. FS-NCC9J §Change: Changing character leaves the party, C7, C12, C13.
type characterSwitch struct {
	player  types.Player
	member  partystore.Member
	inParty bool
	locked  bool
}

// characterSwitchOf reads, on the loop, who asks in on clientPackage's connection and as whom.
func (h *messageHub) characterSwitchOf(ctx context.Context, clientPackage types.ClientPackage) characterSwitch {
	player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
	if !exists {
		return characterSwitch{}
	}
	member, inParty := h.party.cachedMember(player.ID)
	return characterSwitch{player: *player, member: member, inParty: inParty, locked: h.party.switchLocked(ctx, player.ID)}
}

// to reports whether entering as character changes character. The party's record of them decides
// when the cache holds it: the character it holds stays, another is a switch (C10, C13); else the
// player's record: another character than the one on it is a switch (C7). A player with neither
// is not known until their party is read from Redis.
func (c characterSwitch) to(character types.CharacterInPlay) switchVerdict {
	if c.inParty {
		if sameCharacter(c.member, character) {
			return switchNo
		}
		return switchYes
	}
	current := c.player.Character.ID
	if current == uuid.Nil {
		return switchUnknown
	}
	if character.ID == current {
		return switchNo
	}
	return switchYes
}

// worldEnteredMessage tells a client which world it is now in. Every transition
// uses this one message, so the client has a single place to switch scenes.
// FS-29KSH §Requirements 15. A field's also names the field, so the client
// picks its look without inferring it, and carries every wall of it: a
// field's walls ride each arrival, never a state, so they reach the scene the
// switch starts (FS-X2F2H §Requirements 2; FS-JMQ16 §G R30d, D27). Hub and run
// messages are unchanged.
func worldEnteredMessage(session *game.Session) types.Message {
	payload := map[string]interface{}{
		"session_id": session.ID.String(),
		"world_type": string(session.WorldType()),
	}
	if walls, ok := session.FieldWalls(); ok {
		payload["field"] = string(session.FieldID())
		payload["walls"] = walls
	}

	return types.Message{
		Action:  string(constants.ActionWorldEntered),
		Payload: payload,
	}
}

// worldEntryMessages is what a client is sent on entering session, in order:
// world_entered, then, for a run, its current floor's map, so the map always
// follows the world it belongs to on the one queue (FS-KE075 §F R32). The hub
// sends its walls per tick and a field in its world_entered; neither has a map.
func worldEntryMessages(session *game.Session) []types.Message {
	messages := []types.Message{worldEnteredMessage(session)}
	if floorMap, ok := session.FloorMapMessage(); ok {
		messages = append(messages, floorMap)
	}
	return messages
}

// sendWorldEntry sends conn what entering session takes, stopping at the first
// message the queue refuses.
func (h *messageHub) sendWorldEntry(conn *websocket.Conn, session *game.Session) error {
	for _, message := range worldEntryMessages(session) {
		if err := h.sender.SendMessageToConn(conn, message); err != nil {
			return err
		}
	}
	return nil
}

// refuseField answers a refused field action with its words and the stable
// reason the client switches on. FS-X2F2H §Requirements 10, 14, 60.
func (h *messageHub) refuseField(conn *websocket.Conn, action string, err error) {
	reason, why := fieldRefusal(err)
	h.refuseWithReason(conn, action, why, reason)
}

// refuseWithReason answers a refused action with its words, on the error and
// in the payload, and the stable reason the client switches on beside them:
// { action, error, payload: { message, reason } }.
func (h *messageHub) refuseWithReason(conn *websocket.Conn, action, why, reason string) {
	if sendErr := h.sender.SendMessageToConn(conn, types.Message{
		Action:  action,
		Payload: map[string]interface{}{"message": why, "reason": reason},
		Error:   &why,
	}); sendErr != nil {
		slog.Warn("Could not deliver a refusal", "action", action, "reason", reason, "error", sendErr)
	}
}

// enterField walks a hub member into a field. It runs off the message hub's
// loop: it waits on the queue and items-service, each read
// bounded on its own by EnterField. FS-X2F2H §Requirements 9–13.
func (h *messageHub) enterField(ctx context.Context, clientPackage types.ClientPackage) {
	fieldID, _ := clientPackage.Message.Payload["field"].(string)

	field, err := h.sessionManager.EnterField(ctx, clientPackage.Conn, fieldID)
	if err != nil {
		slog.Warn("Refusing enter_field", "field", fieldID, "error", err)
		h.refuseField(clientPackage.Conn, clientPackage.Message.Action, err)
		return
	}

	if err := h.sender.SendMessageToConn(clientPackage.Conn, worldEnteredMessage(field)); err != nil {
		slog.Warn("Could not tell a player they are in the field", "error", err)
	}
	h.seated(clientPackage.Conn)
}

// runDoor is a way into a run of one from the hub: where it stands, what a
// member away from it is told, how its run is built, and what a party member's
// press there is.
type runDoor struct {
	at    func(playerID uuid.UUID) bool
	away  string
	build func(player *types.Player) *game.Session
	// a party member's press at the door, handed to party entry; nil refuses
	// them partyEntersTogether (FS-BJNYC R2; FS-JKGJF R23)
	party func(ctx context.Context, player *types.Player, conn *websocket.Conn)
}

// spireDoor is start_solo's: the Spire's door and an ordinary run.
// FS-NSV3D §Requirements 8; FS-0XMCP §Requirements 12.
func (h *messageHub) spireDoor() runDoor {
	return runDoor{
		at:   h.sessionManager.AtSpireGate,
		away: awayFromSpireGate,
		build: func(player *types.Player) *game.Session {
			return h.sessionManager.CreateGameSession(&types.ResolvedMatchedPlayers{LocalPlayers: []*types.Player{player}})
		},
	}
}

// endgameRunDoor is start_dev_endgame_run's: its dev gate and the endgame test
// run. FS-BDRTJ §Change: Endgame test run, R22.
func (h *messageHub) endgameRunDoor() runDoor {
	return runDoor{
		at:    h.sessionManager.AtEndgameRunGate,
		away:  awayFromGate,
		build: h.sessionManager.CreateEndgameRun,
	}
}

// roomTrialDoor is start_dev_room_trial's: its dev gate and the room trial,
// a party member's press there party entry's with the trial's gate in place of
// the Spire's door. FS-JKGJF §A R5; §Change: Every variant in the trial, R23.
func (h *messageHub) roomTrialDoor() runDoor {
	return runDoor{
		at:   h.sessionManager.AtRoomTrialGate,
		away: awayFromGate,
		build: func(player *types.Player) *game.Session {
			return h.sessionManager.CreateRoomTrial([]*types.Player{player})
		},
		party: func(ctx context.Context, player *types.Player, conn *websocket.Conn) {
			h.party.enter(ctx, player, conn, roomTrialEntry)
		},
	}
}

/**
* startRunOfOne runs start_solo's guards, in its order, for a run of one
* through door: no character, already in a run (resumed), in a party (refused,
* or party entry's at a door that takes a party), away from the door,
* unreadable gear (read off the loop), queued (read through the queue, never
* written). Then the run is built and the member told world_entered.
* FS-NSV3D §Requirements 8–12; FS-BDRTJ R22; FS-JKGJF R23.
**/
func (h *messageHub) startRunOfOne(ctx context.Context, clientPackage types.ClientPackage, door runDoor) {
	action := clientPackage.Message.Action
	player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
	if !exists {
		slog.Debug("Run of one asked for from a connection with no player", "action", action)
		return
	}

	if player.Character.ID == uuid.Nil {
		slog.Warn("Refusing a run of one: no character in play", "action", action, "player_id", player.ID)
		h.refuse(clientPackage.Conn, action, startSoloNoCharacter)
		return
	}

	// already delving: the run they are in is the answer
	if err := h.handlePlayerExistingGame(player, clientPackage); err == nil {
		return
	}

	// a party member, a party of one included, enters with the party: where
	// the door takes a party, party entry answers the press (FS-JKGJF R23);
	// elsewhere they are refused, a party entering by party_enter, two or more
	// strong (a lone leader leaves first). find_game's place, on the party
	// cache. FS-BJNYC §Requirements 2.
	if h.party.inParty(player.ID) {
		if door.party != nil {
			door.party(ctx, player, clientPackage.Conn)
			return
		}
		slog.Debug("Refusing a run of one: in a party", "action", action, "player_id", player.ID)
		h.refuse(clientPackage.Conn, action, partyEntersTogether)
		return
	}

	// FS-0XMCP §Requirements 12
	if !door.at(player.ID) {
		slog.Debug("Refusing a run of one: not at its gate", "action", action, "player_id", player.ID)
		h.refuse(clientPackage.Conn, action, door.away)
		return
	}

	// gear is read off the loop; the message comes back checked
	if !clientPackage.LoadoutChecked {
		go h.checkGear(ctx, player, clientPackage)
		return
	}

	// a queued member's character belongs to the queue entry until they
	// leave it (FS-K2HKP R7a); an unreadable queue is not a queue they
	// are in, as enter_hub already treats it
	queueCtx, cancel := context.WithTimeout(ctx, queueReadTimeout)
	queued, err := h.sessionManager.IsQueued(queueCtx, player.ID)
	cancel()
	if err != nil {
		slog.Warn("Could not read queue entry for a run of one, treating as not queued",
			"action", action, "player_id", player.ID, "error", err)
	}
	if queued {
		h.refuse(clientPackage.Conn, action, startSoloQueued)
		return
	}

	session := door.build(player)
	slog.Info("Run of one started", "action", action, "session_id", session.ID, "player_id", player.ID)
	if err := h.sendWorldEntry(clientPackage.Conn, session); err != nil {
		slog.Warn("Could not tell the delver their run started", "action", action, "player_id", player.ID, "error", err)
	}
	h.sessionManager.MemberSeated(player.ID)
}

// checkGear reads a Spire entrant's gear off the message hub's loop, bounded as
// a field entry's read is. Unreadable gear is refused with loadout_unavailable,
// as a field refuses it: a run seated on unread gear would settle the stored
// loadout as empty, so entry fails closed. Readable gear sends the message
// back into the hub's inbound channel marked checked, so the loop runs every
// guard again on its own state and decides there.
func (h *messageHub) checkGear(ctx context.Context, player *types.Player, clientPackage types.ClientPackage) {
	readCtx, cancel := context.WithTimeout(ctx, fieldReadTimeout)
	defer cancel()
	err := h.sessionManager.CheckLoadout(readCtx, player)
	if err != nil {
		slog.Warn("Refusing Spire entry: gear unreadable",
			"action", clientPackage.Message.Action, "player_id", player.ID, "error", err)
		h.refuseField(clientPackage.Conn, clientPackage.Message.Action, err)
		return
	}

	clientPackage.LoadoutChecked = true
	select {
	case h.sessionManager.GetServerChan() <- clientPackage:
	case <-ctx.Done():
	}
}

// resolveGameSession answers who sent a connection's message and which world it
// belongs to, both from the server's own record of the player. It deliberately
// takes no payload: a client cannot address a world it is not in (FS-29KSH
// §Requirements 16), nor act as a player it is not (§Change: The acting player
// is the connection's, R37; ADR-0079).
func (h *messageHub) resolveGameSession(conn *websocket.Conn) (*types.Player, *game.Session, error) {
	player, exists := h.sessionManager.GetPlayerFromConn(conn)
	if !exists {
		return nil, nil, errPlayerNotFound
	}

	if player.CurrentGameSessionId == uuid.Nil {
		return nil, nil, fmt.Errorf("%w: %s", errPlayerNotInSession, player.Username)
	}

	session, exists := h.sessionManager.GetGameSession(player.CurrentGameSessionId)
	if !exists {
		return nil, nil, fmt.Errorf("%w: %s", errSessionNotFound, player.CurrentGameSessionId)
	}

	return player, session, nil
}

func NewMessageHub(sessionManager SessionManager, sender *messaging.MessageSender, podID, podAddr string, announcer HandoffAnnouncer, chat chatRelayer, party partyKeeper, presence presenceTicker, jobs loopJobs, mail mailArrivalRelayer) *messageHub {
	return &messageHub{
		sessionManager: sessionManager,
		sessions:       make(map[string]*game.Session),
		sender:         sender,
		podID:          podID,
		podAddr:        podAddr,
		announcer:      announcer,
		chat:           chat,
		party:          party,
		presence:       presence,
		jobs:           jobs,
		mail:           mail,
		renewals:       newRenewLimiter(renewTokenInterval),
	}
}

/**
* Core goroutine hub to handle all incoming messages and orchestrate them
* to other parts of game.
**/
func (h *messageHub) Run(ctx context.Context) {
	slog.Info("Initializing message hub.")

	// the pod's shutdown signal, heard once: parties end on it, routing does not
	shuttingDown := ctx.Done()

	for {
		select {
		case clientPackage := <-h.sessionManager.GetServerChan():
			if constants.Action(clientPackage.Message.Action) == constants.ActionChat {
				// a chat line's text is never logged (FS-WJGFJ R14, ADR-0033)
				slog.Debug("incoming chat line")
			} else if constants.Action(clientPackage.Message.Action) == constants.ActionRenewToken {
				// the token is a credential and is never logged (FS-ZPX58 R32)
				slog.Debug("incoming renew_token")
			} else {
				slog.Info("incoming message.", "message", clientPackage.Message)
			}

			// handle message based on action
			var gameActions map[constants.Action]bool = map[constants.Action]bool{
				constants.ActionMove:      true,
				constants.ActionAttack:    true,
				constants.ActionInteract:  true,
				constants.ActionEquip:     true,
				constants.ActionUnequip:   true,
				constants.ActionCastSkill: true,
				constants.ActionUseItem:   true, // FS-9JV5K §D R17; the run refuses it elsewhere
				constants.ActionBuy:       true, // FS-9JV5K §B R5; only a run has a merchant
				constants.ActionRoll:      true, // FS-7P736 §A R1; the run refuses it elsewhere

				// FS-DQ0VV §E R32; runs and fields destroy, the hub refuses it not_in_run
				constants.ActionDestroyItem: true,

				// FS-VHYYH §B R14; judged by the member's world, never answered
				constants.ActionTalkToNPC: true,

				// FS-29KSH § Change: A resident stops while a player talks to
				// them, R42; judged by the member's world, never answered
				constants.ActionNPCConversation: true,
			}

			messageAction := constants.Action(clientPackage.Message.Action)

			// --- GAME RELATED ACTIONS ---
			// any message sent from the client after a game session is initialized
			// will be propogated from the message hub to corresponding server.

			if gameActions[messageAction] {
				player, session, err := h.resolveGameSession(clientPackage.Conn)

				if err != nil && unansweredWorldActions[messageAction] {
					slog.Debug("World action dropped: no world to judge it", "action", messageAction, "error", err)
					continue
				}
				if err != nil {
					// Detail stays server-side. The client no longer supplies a
					// session id and must not be handed one back in an error
					// (FS-29KSH §Requirements 16).
					slog.Warn("Could not route game action",
						"action", clientPackage.Message.Action,
						"error", err,
					)

					h.refuse(clientPackage.Conn, clientPackage.Message.Action, "You are not in a game session")
					continue
				}

				// propogate message to corresponding game, as the connection's
				// player: the world acts for whoever the hub stamps here, never for
				// a player_id in the payload. FS-29KSH §Change: The acting player
				// is the connection's, R37; ADR-0079.
				clientPackage.PlayerID = player.ID
				session.MessageCh <- clientPackage
				continue
			}

			// --- MENU RELATED ACTIONS ---
			// These actions will be actions for before game initialization happens
			switch messageAction {

			case constants.ActionEnterHub:
				// The request names the character by id; who it is comes from
				// character-service, never the payload. FS-BDA7X §Requirements 5.
				// Whether it changes character, and whether the party lock holds
				// that, is read here on the loop (FS-NCC9J §Change: Changing
				// character leaves the party, C7).
				go h.enterHub(ctx, clientPackage, h.characterSwitchOf(ctx, clientPackage))

			case constants.ActionFindGame:
				slog.Debug("ActionFindGame")
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)

				// player doesn't exist at all in the server, skip them
				if !exists {
					slog.Debug("Player doesn't exist in session.")
					continue
				}

				// The run seats the character in play from the player's record;
				// find_game names no character, and a player who has not
				// entered with one is never queued as a guessed one.
				// FS-BDA7X §Requirements 6–7.
				if player.Character.ID == uuid.Nil {
					slog.Warn("Refusing find_game: no character in play", "player_id", player.ID)

					h.refuse(clientPackage.Conn, clientPackage.Message.Action, startSoloNoCharacter)
					continue
				}

				// -- player already exists in an old game --
				err := h.handlePlayerExistingGame(player, clientPackage)

				// no error, so player exists, skip queue
				if err == nil {
					slog.Debug("player exists already, skipping queue",
						"player_id", player.ID,
						"player_username", player.Username,
					)
					continue
				}

				// a party enters together, never through the queue; the party
				// cache answers, on this loop. FS-BJNYC §Requirements 1.
				if h.party.inParty(player.ID) {
					slog.Debug("Refusing find_game: in a party", "player_id", player.ID)
					h.refuse(clientPackage.Conn, clientPackage.Message.Action, partyEntersTogether)
					continue
				}

				// the Spire is entered at its door; the queue below is untouched.
				// FS-0XMCP §Requirements 12, 14.
				if !h.sessionManager.AtSpireGate(player.ID) {
					slog.Debug("Refusing find_game: not at the Spire gate", "player_id", player.ID)
					h.refuse(clientPackage.Conn, clientPackage.Message.Action, awayFromSpireGate)
					continue
				}

				// gear is read off the loop; the message comes back checked
				if !clientPackage.LoadoutChecked {
					go h.checkGear(ctx, player, clientPackage)
					continue
				}

				// -- queue up player --
				err = h.sessionManager.AddPlayer(player)
				if err != nil {
					queueErr := err.Error()
					message := "Error occured when attempting to queue player"

					if errors.Is(err, matchmaker.ErrPlayerAlreadyQueued) {
						// TODO: tell the client they are already queued
						continue
					}

					if err := h.sender.SendMessageToConn(clientPackage.Conn, types.Message{
						Action: clientPackage.Message.Action,
						Payload: map[string]interface{}{
							"message":   message,
							"player_id": player.ID.String(),
							"username":  player.Username,
						},
						Error: &queueErr,
					}); err != nil {
						slog.Warn("Could not answer find_game", "player_id", player.ID, "error", err)
					}
					continue
				}

				slog.Info("Player added to matchmaking queue", "player username", player.Username)

				if err := h.sender.SendMessageToConn(clientPackage.Conn, types.Message{
					Action: clientPackage.Message.Action,
					Payload: map[string]interface{}{
						"message":   "Successfully joined matchmaking queue",
						"player_id": player.ID.String(),
						"username":  player.Username,
					},
				}); err != nil {
					slog.Warn("Could not answer find_game", "player_id", player.ID, "error", err)
				}

			// A run of one, built at once: no queue, no matchmaker, no handoff.
			// The guards are find_game's, and a member already in a run is
			// resumed as find_game resumes them. FS-NSV3D §Requirements 8–12.
			case constants.ActionStartSolo:
				h.startRunOfOne(ctx, clientPackage, h.spireDoor())

			// The endgame test run: start_solo's guards at its own dev gate, on
			// its fixed plan; unknown unless the dev test room is on.
			// FS-BDRTJ §Change: Endgame test run, R18, R22, R23.
			case constants.ActionStartDevEndgameRun:
				if !h.sessionManager.EndgameRunOn() {
					h.refuse(clientPackage.Conn, clientPackage.Message.Action, unknownAction)
					continue
				}
				h.startRunOfOne(ctx, clientPackage, h.endgameRunDoor())

			// The room trial: start_solo's guards at its own dev gate, on its
			// fixed floor; unknown unless the dev test room is on.
			// FS-JKGJF §A R5, R6.
			case constants.ActionStartDevRoomTrial:
				if !h.sessionManager.RoomTrialOn() {
					h.refuse(clientPackage.Conn, clientPackage.Message.Action, unknownAction)
					continue
				}
				h.startRunOfOne(ctx, clientPackage, h.roomTrialDoor())

			// A dead delver leaving the run for the hub before it ends; the run
			// keeps their body for its settlement. FS-QPDKN §Requirements 13, 14.
			case constants.ActionLeaveRun:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Debug("leave_run from a connection with no player")
					continue
				}

				hub, err := h.sessionManager.LeaveRun(player)
				if err != nil {
					slog.Warn("Refusing leave_run", "player_id", player.ID, "error", err)
					h.refuse(clientPackage.Conn, clientPackage.Message.Action, leaveRunRefusal(err))
					continue
				}

				slog.Info("Delver left the run early", "player_id", player.ID)
				if err := h.sender.SendMessageToConn(clientPackage.Conn, worldEnteredMessage(hub)); err != nil {
					slog.Warn("Could not tell the leaver they are home", "player_id", player.ID, "error", err)
				}
				h.sessionManager.MemberSeated(player.ID)

			// A hub member at a field gate walking into this pod's channel of
			// the field; off the loop, since it reads the queue and the loadout.
			// FS-X2F2H §Requirements 9–13.
			case constants.ActionEnterField:
				go h.enterField(ctx, clientPackage)

			// A client in a run whose floor's map never arrived asking again;
			// answered at most once a second, ignored outside a run. FS-KE075 §F R33.
			case constants.ActionRequestFloorMap:
				h.answerFloorMap(clientPackage.Conn, time.Now())

			// A player at a field's gate taking it: with no to, or to the hub,
			// walking home beside leave_run (FS-X2F2H §Requirements 14–16);
			// to another field, crossing into it carrying their body, which
			// reads nothing and settles nothing (FS-JMQ16 §B R6–R9, ADR-0114).
			case constants.ActionLeaveField:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Debug("leave_field from a connection with no player")
					continue
				}

				if to, _ := clientPackage.Message.Payload["to"].(string); to != "" && to != string(components.GateDestinationHub) {
					field, err := h.sessionManager.CrossGate(ctx, clientPackage.Conn, player, to)
					if err != nil {
						slog.Warn("Refusing leave_field", "player_id", player.ID, "to", to, "error", err)
						h.refuseField(clientPackage.Conn, clientPackage.Message.Action, err)
						continue
					}
					if err := h.sender.SendMessageToConn(clientPackage.Conn, worldEnteredMessage(field)); err != nil {
						slog.Warn("Could not tell a player they crossed into a field", "player_id", player.ID, "error", err)
					}
					h.sessionManager.MemberSeated(player.ID)
					continue
				}

				hub, err := h.sessionManager.LeaveField(ctx, player)
				if err != nil {
					slog.Warn("Refusing leave_field", "player_id", player.ID, "error", err)
					h.refuseField(clientPackage.Conn, clientPackage.Message.Action, err)
					continue
				}

				slog.Info("Walked home from a field", "player_id", player.ID)
				if err := h.sender.SendMessageToConn(clientPackage.Conn, worldEnteredMessage(hub)); err != nil {
					slog.Warn("Could not tell a player they are home", "player_id", player.ID, "error", err)
				}
				h.sessionManager.MemberSeated(player.ID)

			// A delver in play dying where they stand: health to zero, and the
			// death takes its ordinary course. Nothing is sent on success; the
			// next state shows it. FS-9K8EZ §Requirements 9–12.
			case constants.ActionForfeitRun:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Debug("forfeit_run from a connection with no player")
					continue
				}

				if err := h.sessionManager.ForfeitRun(player); err != nil {
					slog.Warn("Refusing forfeit_run", "player_id", player.ID, "error", err)
					h.refuse(clientPackage.Conn, clientPackage.Message.Action, forfeitRunRefusal(err))
					continue
				}

				slog.Info("Delver fell where they stood", "player_id", player.ID)

			// A delver drinking a health potion. Who drinks is the connection's
			// player, never the payload's player_id; the run decides the rest
			// on its tick, and nothing is sent either way: the next state shows
			// it. FS-P9G8R §Requirements 2–4, 6.
			case constants.ActionDrinkPotion:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Debug("drink_potion from a connection with no player")
					continue
				}

				h.sessionManager.DrinkPotion(player)

			// A hub member leaving for the roster: body gone, record in no world,
			// so a refresh lands on the roster. FS-G4VMQ §Requirements 23–24.
			// Their party keeps them: the roster is not the switch, choosing
			// another character there is. FS-NCC9J §Change: Changing character
			// leaves the party, C8.
			case constants.ActionLeaveHub:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Debug("leave_hub from a connection with no player")
					continue
				}

				queueCtx, cancel := context.WithTimeout(ctx, queueReadTimeout)
				err := h.sessionManager.LeaveHub(queueCtx, player)
				cancel()
				if err != nil {
					slog.Warn("Refusing leave_hub", "player_id", player.ID, "error", err)
					h.refuse(clientPackage.Conn, clientPackage.Message.Action, leaveHubRefusal(err))
					continue
				}

				slog.Info("Delver left the hub for the roster", "player_id", player.ID)
				if err := h.sender.SendMessageToConn(clientPackage.Conn, types.Message{
					Action: string(constants.ActionWorldLeft),
				}); err != nil {
					slog.Warn("Could not tell a member they left the hub", "player_id", player.ID, "error", err)
				}

			// A renewed access token for the connection's own member: held in
			// place of the one they connected with, in whatever world they are.
			// At most one per second per connection reaches auth-service; the
			// check runs off the loop. FS-ZPX58 R27-R31.
			case constants.ActionRenewToken:
				if !h.renewals.allow(clientPackage.Conn, time.Now()) {
					h.refuse(clientPackage.Conn, clientPackage.Message.Action, renewTokenTooSoon)
					continue
				}
				go h.renewToken(clientPackage)

			// A passive point spent in town, by the connection's player, never a
			// player in the payload; off the loop, since it reads the queue and
			// waits on character-service. Nothing is sent when it lands: the
			// next state shows it. FS-8RZ51 §D R16–R22; ADR-0079.
			case constants.ActionSpendPassivePoint:
				go h.spendPassivePoint(clientPackage)

			// The whole passive tree unlearned at the Confessor, by the
			// connection's player; off the loop, since it reads the queue and
			// waits on character-service. Nothing is sent when it lands: the
			// next state shows it. FS-8RZ51 §Change: A reset at the Confessor
			// U21–U27; ADR-0079.
			case constants.ActionResetPassiveTree:
				go h.resetPassiveTree(clientPackage)

			// A quest accepted at its giver, abandoned from anywhere or turned
			// in at its turn-in NPC, by the connection's player; off the loop,
			// since it waits on the database and a turn-in on the services
			// paying its rewards. The quest list answers one that lands; a
			// refusal answers on the action. FS-VHYYH §C R21, R22, R24–R26;
			// ADR-0079.
			case constants.ActionAcceptQuest, constants.ActionAbandonQuest, constants.ActionTurnInQuest:
				go h.questCommand(clientPackage)

			// A chat line: stamped and relayed on the loop to everyone seated on
			// this pod; never forwarded to a world. FS-WJGFJ §Requirements B9–B11.
			case constants.ActionChat:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Debug("chat from a connection with no player")
					continue
				}
				h.chat.relay(ctx, player, clientPackage.Conn, clientPackage.Message.Payload)

			// A party invite by name: a player with no party becomes the leader of
			// a new one. FS-R82NV §Requirements 4, 11–14.
			case constants.ActionPartyInvite:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Debug("party_invite from a connection with no player")
					continue
				}
				h.party.invite(ctx, player, clientPackage.Conn, clientPackage.Message.Payload)

			// The target accepting an invite: on the party pod itself, added at
			// once. FS-R82NV §Requirements 16, 17.
			case constants.ActionPartyAccept:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Debug("party_accept from a connection with no player")
					continue
				}
				h.party.accept(ctx, player, clientPackage.Conn, clientPackage.Message.Payload)

			// A party-less player in the hub creating a party of one, with no
			// invite. FS-R82NV §Requirements 4a.
			case constants.ActionPartyCreate:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Debug("party_create from a connection with no player")
					continue
				}
				h.party.create(ctx, player, clientPackage.Conn)

			// A member leaving their party; they stay where they stand.
			// FS-R82NV §Requirements 20, 22.
			case constants.ActionPartyLeave:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Debug("party_leave from a connection with no player")
					continue
				}
				h.party.leave(ctx, player, clientPackage.Conn)

			// The leader removing a member, who stays where they stand.
			// FS-R82NV §Requirements 19.
			case constants.ActionPartyKick:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Debug("party_kick from a connection with no player")
					continue
				}
				h.party.kick(ctx, player, clientPackage.Conn, clientPackage.Message.Payload)

			// The leader handing the lead to a member. FS-R82NV §Requirements 19.
			case constants.ActionPartyTransfer:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Debug("party_transfer from a connection with no player")
					continue
				}
				h.party.transfer(ctx, player, clientPackage.Conn, clientPackage.Message.Payload)

			// A member asking to be taken to their leader's village. FS-NCC9J §Requirements 18.
			case constants.ActionPartyTravel:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Debug("party_travel from a connection with no player")
					continue
				}
				h.party.travel(ctx, player, clientPackage.Conn)

			// The leader at the Spire's door taking the whole party down. A leader
			// with no character, or already in a run, is answered as start_solo
			// answers them; the rest is the party's. FS-BJNYC §Requirements 3–6.
			case constants.ActionPartyEnter:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Debug("party_enter from a connection with no player")
					continue
				}
				if player.Character.ID == uuid.Nil {
					slog.Warn("Refusing party_enter: no character in play", "player_id", player.ID)
					h.refuse(clientPackage.Conn, clientPackage.Message.Action, startSoloNoCharacter)
					continue
				}
				if err := h.handlePlayerExistingGame(player, clientPackage); err == nil {
					continue
				}
				h.party.enter(ctx, player, clientPackage.Conn, spireEntry)

			// A member answering their party's ready check. FS-BJNYC §Requirements 9.
			case constants.ActionPartyReady:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Debug("party_ready from a connection with no player")
					continue
				}
				h.party.ready(ctx, player, clientPackage.Conn, clientPackage.Message.Payload)

			// The target declining an invite. FS-R82NV §Requirements 15.
			case constants.ActionPartyDecline:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Debug("party_decline from a connection with no player")
					continue
				}
				h.party.decline(ctx, player, clientPackage.Conn, clientPackage.Message.Payload)

			case constants.ActionLeaveQueue:
				player, exists := h.sessionManager.GetPlayerFromConn(clientPackage.Conn)
				if !exists {
					slog.Error("Player not found for connection on leave_queue")
					continue
				}

				slog.Debug("Player leaving game queue",
					"player_id", player.ID,
				)

				// removal can retry for a while, so it runs off the hub loop; the reply
				// waits for it, so "left" is only ever said once it is true.
				// FS-K2HKP §Requirements 7.
				go func(conn *websocket.Conn, player *types.Player, action string) {
					if err := h.sessionManager.RemovePlayerFromQueue(player); err != nil {
						slog.Error("failed to remove player from queue", "player_id", player.ID, "err", err)

						h.refuse(conn, action, "Could not leave the queue, please try again.")
						return
					}

					if err := h.sender.SendMessageToConn(conn, types.Message{
						Action: action,
						Payload: map[string]interface{}{
							"message":   "Successfully left the queue",
							"player_id": player.ID.String(),
						},
					}); err != nil {
						slog.Warn("Could not tell a member they left the queue", "player_id", player.ID, "error", err)
					}
				}(clientPackage.Conn, player, clientPackage.Message.Action)

			default:
				h.refuse(clientPackage.Conn, clientPackage.Message.Action, unknownAction)
			}

		case matched := <-h.sessionManager.GetMatchedChan(ctx):
			// The matchmaker deals in ids only: its queue lives in Redis, which
			// holds no names or classes. The full record is this server's own
			matchedPlayers := h.resolveMatchedPlayers(matched)
			if len(matchedPlayers.LocalPlayers) == 0 {
				slog.Warn("Match had no players connected to this server, no run started")
				continue
			}

			slog.Info("Received matched players, forming their party before the run...",
				"matched_players", matchedPlayers)

			// every matched player, those still on other pods too, makes one party first, off the
			// loop; only once it answers is the run created, back on the loop, or the match
			// cancelled and nobody moved. FS-988SM §Requirements 3, 3a, 8, 9.
			h.party.formMatched(ctx, matchedPlayers.LocalPlayers, matchedPlayers.HandoffPlayers, func(outcome matchedOutcome) matchedRun {
				if outcome.cancelled {
					h.cancelMatch(matched, outcome.inParty)
					return matchedRun{}
				}
				return h.startMatchedRun(ctx, matched, matchedPlayers)
			})

		case status := <-h.sessionManager.GetQueueStatusChan(ctx):
			fmt.Printf("Queue status update: %d/%d\n", status.Current, status.Total)
			playerIDs := make([]uuid.UUID, len(status.Players))
			for i, player := range status.Players {
				playerIDs[i] = player.ID
			}
			if err := h.sender.BroadcastToPlayerList(playerIDs,
				types.Message{
					Action: "queue_status",
					Payload: map[string]any{
						"current": status.Current,
						"total":   status.Total,
					},
				}); err != nil {
				// a snapshot is stale by the next tick anyway
				slog.Debug("queue_status not delivered to every queued player", "error", err)
			}

		// handoff takes match ready players that shouldn't connect to this pod to reconnect
		case handoff := <-h.sessionManager.GetHandoffChan(ctx):
			slog.Debug("handoff received", "handoff", handoff)
			h.sendWorldHandoff(handoff)

		// a chat line off the bus: delivered here, so the writer queues are touched from
		// one goroutine as for area lines (FS-5SH4G R7, R9)
		case line := <-h.chat.inbound():
			h.chat.deliver(line)

		// a mail arrival off the bus: mail_arrived to HUB-world players, sent from this loop as a
		// chat line is (FS-1GZGD R43)
		case arrival := <-h.mailInbound():
			h.mail.deliver(arrival)

		// the party registry's clock: the party cache is kept here (FS-NCC9J R4, R6)
		case <-h.party.ticks():
			h.party.tick(ctx)
			h.presence.tick()

		// work finished off the loop: a party call's outcome, a lookup answered, a letter that
		// could not be sent
		case job := <-h.jobs:
			job()

		// a letter from another pod's party (FS-R82NV R9)
		case l := <-h.party.letters():
			h.party.receive(l)

		// the pod is shutting down: the registry stops taking party actions, and the
		// parties live on in Redis (ADR-0037). The loop keeps routing through the drain,
		// since the connections' readers still send to it and runs are still in play.
		case <-shuttingDown:
			h.party.close()
			h.presence.leaveAll(ctx)
			shuttingDown = nil
		}

	}
}

/**
* Splits a match by pod. A player on this pod and connected here is local, and
* resolves to this server's full record. A player on another pod is handed off,
* carrying the character they queued with. A player on this pod with no record
* here disconnected after being popped, and is dropped.
* FS-K2HKP §Requirements 19–20.
**/

func (h *messageHub) resolveMatchedPlayers(match matchmaker.MatchStart) *types.ResolvedMatchedPlayers {
	players := make([]*types.Player, 0)
	handoffPlayers := make([]*types.Player, 0)

	for _, matchedPlayer := range match.Players {
		// on another pod: seated once they reconnect here, built from the
		// character they queued with
		if matchedPlayer.Pod != h.podID {
			handoffPlayers = append(handoffPlayers, &types.Player{
				ID:        matchedPlayer.ID,
				Character: matchedPlayer.Character,
			})
			continue
		}

		player, exists := h.sessionManager.PlayerByID(matchedPlayer.ID)
		if !exists {
			// queued here but gone since, nobody to move in or hand off
			slog.Warn("Matched player on this pod is not connected, dropped from the run",
				"player_id", matchedPlayer.ID, "pod_id", h.podID)
			continue
		}

		players = append(players, player)
	}

	return &types.ResolvedMatchedPlayers{
		LocalPlayers:   players,
		HandoffPlayers: handoffPlayers,
	}
}

// matchFailedRefusal is what every player of a cancelled match is refused find_game with.
// FS-988SM §Requirements 8a.
const matchFailedRefusal = "The match failed. Queue again."

/**
* Creates the run of a match, sends its local players in, and tells the other
* pods to send theirs over. Called on the loop, once the match's party has
* answered (FS-988SM R3a); returns the run, and the local players left out of
* it.
*
* The party took a Redis round trip: a local player resolved before it is sent
* in only if their record is still here and names the town. One whose record
* went, or who entered a solo run or a field meanwhile, is left out, so the
* party drops them as one leaving the run (FS-988SM R4, Edge States). One who
* only dropped is inside their reconnect grace: they go in disconnected, and the
* run's grace applies to them (R7, R18). With none left, no run starts and the
* match fails for everyone (R8a).
**/
func (h *messageHub) startMatchedRun(ctx context.Context, matched matchmaker.MatchStart, matchedPlayers *types.ResolvedMatchedPlayers) matchedRun {
	present, gone := h.stillInTown(matchedPlayers.LocalPlayers)
	if len(present) == 0 {
		slog.Warn("Every local matched player left the town before the run, no run started", "players", len(gone))
		h.failMatch(matched)
		return matchedRun{left: gone}
	}
	matchedPlayers = &types.ResolvedMatchedPlayers{LocalPlayers: present, HandoffPlayers: matchedPlayers.HandoffPlayers}

	session := h.sessionManager.CreateGameSession(matchedPlayers)
	playerIDs := make([]uuid.UUID, len(matchedPlayers.LocalPlayers))

	// broadcast to local players
	for i, player := range matchedPlayers.LocalPlayers {
		playerIDs[i] = player.ID
	}
	// game_found was this message under an older name, from when a run
	// was the only world anyone could enter. FS-29KSH §Requirements 15.
	for _, message := range worldEntryMessages(session) {
		if err := h.sender.BroadcastToPlayerList(playerIDs, message); err != nil {
			slog.Warn("Run entry not delivered to every matched player", "session_id", session.ID, "action", message.Action, "error", err)
		}
	}
	for _, playerID := range playerIDs {
		h.sessionManager.MemberSeated(playerID)
	}

	// only now that the run exists are the other pods told to send their
	// players over. Off the loop, so a slow redis never stalls it.
	// FS-K2HKP §Requirements 20.
	go h.announceHandoffs(ctx, session.ID, h.handoffsByPod(matched))

	return matchedRun{id: session.ID, left: gone}
}

/**
* Splits a match's local players, resolved before its party's Redis round trip,
* into those whose records still stand here in town, connected or inside their
* reconnect grace, and the ids of those who are not. FS-988SM §Requirements 4, 7.
**/
func (h *messageHub) stillInTown(locals []*types.Player) ([]*types.Player, []uuid.UUID) {
	present := make([]*types.Player, 0, len(locals))
	var gone []uuid.UUID

	for _, resolved := range locals {
		player, exists := h.sessionManager.PlayerByID(resolved.ID)
		if !exists || !h.sessionManager.InTown(resolved.ID) {
			slog.Warn("Matched player left the town before the run, dropped from it", "player_id", resolved.ID)
			gone = append(gone, resolved.ID)
			continue
		}
		present = append(present, player)
	}

	return present, gone
}

/**
* Cancels a match a player already in a party was found in: no run, nobody
* moves, and everyone is told it failed. FS-988SM §Requirements 8, 8a.
**/
func (h *messageHub) cancelMatch(match matchmaker.MatchStart, inParty []uuid.UUID) {
	for _, id := range inParty {
		slog.Warn("Match cancelled: a matched player is already in a party", "player_id", id)
	}
	h.failMatch(match)
}

/**
* Tells every player of a match that will not start that it failed: those here
* by the find_game refusal, each on another pod by a letter to that pod, which
* refuses them the same way. Nobody is queued again: they queue themselves.
* FS-988SM §Requirements 8a.
**/
func (h *messageHub) failMatch(match matchmaker.MatchStart) {
	for _, player := range match.Players {
		if player.Pod != h.podID {
			h.party.sendMatchFailed(player.Pod, player.ID)
			continue
		}
		conn, here := h.sessionManager.GetConnFromPlayer(player.ID)
		if !here {
			slog.Debug("match failed refusal dropped: player not here", "player_id", player.ID)
			continue
		}
		h.refuse(conn, string(constants.ActionFindGame), matchFailedRefusal)
	}
}

/**
* Groups a match's players on other pods by their pod, so each pod is told
* about its own players only. The host's own players are never in it.
**/
func (h *messageHub) handoffsByPod(match matchmaker.MatchStart) map[string][]matchmaker.MatchStartPlayer {
	byPod := make(map[string][]matchmaker.MatchStartPlayer)

	for _, player := range match.Players {
		if player.Pod == h.podID {
			continue
		}
		byPod[player.Pod] = append(byPod[player.Pod], player)
	}

	return byPod
}

/**
* Publishes one handoff step per other pod for a run this pod just created.
*
* A failed announce is logged and the next pod is still told: nothing is
* undone, the seats of a pod that never heard simply lapse after 15s.
* FS-K2HKP §Requirements 20, 25.
**/
func (h *messageHub) announceHandoffs(ctx context.Context, sessionID uuid.UUID, byPod map[string][]matchmaker.MatchStartPlayer) {
	for podID, players := range byPod {
		announceCtx, cancel := context.WithTimeout(ctx, handoffAnnounceTimeout)
		err := h.announcer.Announce(announceCtx, matchmaker.MatchStart{
			PodID:     podID,
			Step:      matchmaker.MatchStepHandoff,
			SessionID: sessionID,
			HostAddr:  h.podAddr,
			Players:   players,
		})
		cancel()

		if err != nil {
			slog.Warn("Could not announce handoff, its seats lapse",
				"session_id", sessionID, "pod_id", podID, "players", len(players), "err", err)
			continue
		}
	}
}

/**
* Tells each listed player connected here to reconnect to the run's host.
*
* A listed player not connected here is skipped by the sender; their seat
* lapses. The HUB world and the queue are left alone: the player leaves the HUB
* through the ordinary disconnect once their old socket closes.
* FS-K2HKP §Requirements 21, 23.
**/
func (h *messageHub) sendWorldHandoff(handoff matchmaker.MatchStart) {
	if handoff.HostAddr == "" || handoff.SessionID == uuid.Nil {
		slog.Error("handoff step without host addr or session id, dropped",
			"session_id", handoff.SessionID, "host_addr", handoff.HostAddr, "players", len(handoff.Players))
		return
	}

	playerIDs := make([]uuid.UUID, 0, len(handoff.Players))
	for _, player := range handoff.Players {
		playerIDs = append(playerIDs, player.ID)
	}

	err := h.sender.BroadcastToPlayerList(playerIDs, types.Message{
		Action: string(constants.ActionWorldHandoff),
		Payload: map[string]interface{}{
			"addr":       handoff.HostAddr,
			"session_id": handoff.SessionID.String(),
		},
	})
	if err != nil {
		slog.Debug("world_handoff not delivered to every listed player",
			"session_id", handoff.SessionID, "err", err)
	}
	for _, playerID := range playerIDs {
		h.sessionManager.MemberHandingOff(playerID)
	}
}

/**
* Checks if a player exists in a game and handles the responses to the client if they
* exist, or throws an error if they dont.
**/
func (h *messageHub) handlePlayerExistingGame(player *types.Player, clientPackage types.ClientPackage) error {
	if player.CurrentGameSessionId != uuid.Nil {
		slog.Warn("Attempting to find a game when player already in an old session. Attempting to resume.")

		// find the session with their current game sessionId
		session, exists := h.sessionManager.GetGameSession(player.CurrentGameSessionId)

		// Standing in the hub is not being in a game. This check predates the hub,
		// when a run was the only session anyone could be in. Once the hub existed,
		// every delver looked like they had a run in progress, and asking to descend
		// resumed them into the world they were already standing in instead of
		// queuing them.
		if exists && session.WorldType() == types.WorldTypeHub {
			slog.Debug("Player is in the hub, which is not a game to resume", "player_id", player.ID)
			return commonconstants.ErrGameDoesntExist
		}

		if !exists {
			slog.Error("When attempting to resume game for player detected that game session doesn't exist anymore", "playerId", player.ID, "sessionId", player.CurrentGameSessionId)
			// clear the non-existing session
			player.CurrentGameSessionId = uuid.Nil
			return commonconstants.ErrGameDoesntExist
		}

		// game found, tells frontend to resume, player should be already receiving game state at this point
		slog.Debug("Resuamble session found", "sessionId", session.ID)

		slog.Info("Player already in session, sending world_entered",
			"player_id", player.ID,
			"current_game_session_id", player.CurrentGameSessionId)

		if err := h.sendWorldEntry(clientPackage.Conn, session); err != nil {
			slog.Warn("Could not tell a member which run to resume", "player_id", player.ID, "error", err)
		}
		// a seat as every world_entered is: the same character keeps its
		// tracker, and the quest list is sent again (FS-VHYYH R28)
		h.sessionManager.MemberSeated(player.ID)

		// return no error if player exists in a game
		return nil
	}

	slog.Debug("Player doesn't exist in any game.")
	return commonconstants.ErrGameDoesntExist
}
