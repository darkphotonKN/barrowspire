package gameserver

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/darkphotonKN/barrowspire-server/common/progression"
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
)

/*
	Quests as the game reaches them (FS-VHYYH §C R21–R26, §D R28, ADR-0121).

	The quest module lives in its own package, which nothing here imports
	(ADR-0122 Decision 3): the game asks it through Quests, an interface this
	package owns, and answers it through the exported methods below
	(CharacterLevel, NPCInReach, SendToMember), whose method set the module's
	own interfaces ask for. The startup wiring joins the two.
*/

// Quests is what the game asks of the quest module.
type Quests interface {
	// Seated tells it a member was seated in a world as characterID; it
	// returns at once, loading and sending the quest list off the caller's
	// goroutine (R28, R32, R37), then paying what the character is still
	// owed (R45) as the member whose credential ctx carries outgoing: the
	// connection's (ADR-0079). ctx is never waited on.
	Seated(ctx context.Context, memberID, characterID uuid.UUID)
	// Released tells it the member has gone from this pod; it saves their
	// unsaved progress off the caller's goroutine (R34).
	Released(memberID uuid.UUID)
	// HandingOff tells it the member is being handed to another pod, so it
	// saves their unsaved progress now, off the caller's goroutine (R34).
	HandingOff(memberID uuid.UUID)
	// Accept, Abandon and TurnIn are the quest commands, as the connection's
	// player (ADR-0079); a refusal carries its words and reason
	// (questRefusal). They wait on the database, and a turn-in on other
	// services, as the member whose credential ctx carries outgoing: never
	// called on a loop.
	Accept(ctx context.Context, memberID, characterID uuid.UUID, questID string) error
	Abandon(ctx context.Context, memberID, characterID uuid.UUID, questID string) error
	TurnIn(ctx context.Context, memberID, characterID uuid.UUID, questID string) error
}

// WithQuests reaches the quest module through quests; nil, and every quest
// command answers try_again and no quest list is sent.
func WithQuests(quests Quests) Option {
	return func(o *bootOptions) { o.quests = quests }
}

// questRefusal is a quest command refused, as the quest module's refusals
// read: the words and reason the player is answered in (R25).
type questRefusal interface {
	error
	QuestRefusal() (words, reason string)
}

// questCommandTimeout bounds one quest command, the wait on the database
// included; it runs off the message hub's loop (R26).
const questCommandTimeout = 5 * time.Second

// What a quest command is answered when the quest module cannot be asked.
const (
	questTryAgainWords  = "Quests could not be reached. Try again."
	questTryAgainReason = "try_again"
)

// errQuestsUnavailable is a pod built without a quest module.
var errQuestsUnavailable = errors.New("no quest module on this pod")

// questRefusalOf is what a refused quest command says, and why: the module's
// own words and reason, or, for anything else, try again.
func questRefusalOf(err error) (words, reason string) {
	var refused questRefusal
	if errors.As(err, &refused) {
		return refused.QuestRefusal()
	}
	return questTryAgainWords, questTryAgainReason
}

// AcceptQuest is accept_quest as the player on conn sends it: their member id
// and the character in play on their record (ADR-0079).
func (s *Server) AcceptQuest(ctx context.Context, conn *websocket.Conn, questID string) error {
	return s.questCommand(ctx, conn, questID, Quests.Accept)
}

// AbandonQuest is abandon_quest as the player on conn sends it.
func (s *Server) AbandonQuest(ctx context.Context, conn *websocket.Conn, questID string) error {
	return s.questCommand(ctx, conn, questID, Quests.Abandon)
}

// TurnInQuest is turn_in_quest as the player on conn sends it (FS-VHYYH §C
// R24): its reward calls are made as them, with their connection's token.
func (s *Server) TurnInQuest(ctx context.Context, conn *websocket.Conn, questID string) error {
	return s.questCommand(ctx, conn, questID, Quests.TurnIn)
}

func (s *Server) questCommand(ctx context.Context, conn *websocket.Conn, questID string,
	command func(Quests, context.Context, uuid.UUID, uuid.UUID, string) error) error {
	player, ok := s.GetPlayerFromConn(conn)
	if !ok {
		return errPlayerNotFound
	}
	if s.quests == nil {
		return errQuestsUnavailable
	}
	// the command acts as the connection's player: any call it makes to
	// another service carries their token (ADR-0079)
	return command(s.quests, asMember(ctx, s.tokenOf(player)), player.ID, s.characterOf(player).ID, questID)
}

/**
* CharacterLevel is the level of the member's character in play, read from
* their record, when that character is characterID: what the quest module
* checks a minimum level against. False off record or as another character.
**/
func (s *Server) CharacterLevel(memberID, characterID uuid.UUID) (int, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	player, onRecord := s.players[memberID]
	if !onRecord || player.Character.ID != characterID {
		return 0, false
	}
	return player.Character.Level, true
}

// NPCInReach reports whether the NPC npcID stands within talk range of the
// member's body in the world their record names (FS-VHYYH §C R21). Read
// without waiting on that world's loop or lock.
func (s *Server) NPCInReach(memberID uuid.UUID, npcID string) bool {
	world, onRecord := s.currentWorldOf(memberID)
	if !onRecord {
		return false
	}
	session, exists := s.GetGameSession(world)
	if !exists {
		return false
	}
	return session.InTalkRange(memberID, npcID)
}

/**
* ExperienceGranted takes a quest's experience, landed at character-service
* for the member's character, onto their records and their live body, so the
* level shown is the new one without a reseat (FS-VHYYH §F R46). added is
* what the grant added, 0 for a key granted before; after is what
* character-service holds now. Each record playing characterID adds added and
* is never below after, as a run's progress lands on a record
* (ApplyRunProgress); the body in the world their record names does the same,
* levelling as a kill's experience does. A field body holds its visit's kills
* on top, which its journey settles later as experience gained, so nothing is
* counted twice. Never waits on a world's loop.
**/
func (s *Server) ExperienceGranted(memberID, characterID uuid.UUID, added int64, after types.ExperienceGrant) {
	s.mu.Lock()
	if stored, exists := s.players[memberID]; exists {
		for _, record := range s.everyRecordOf(stored) {
			if record.Character.ID != characterID {
				continue
			}
			record.Character.Experience = max(record.Character.Experience+added, after.Experience)
			record.Character.Level = max(record.Character.Level, after.Level, int(progression.LevelFor(record.Character.Experience)))
		}
	}
	s.mu.Unlock()

	// the world's own lock, never under the server's
	world, onRecord := s.currentWorldOf(memberID)
	if !onRecord {
		return
	}
	if session, exists := s.GetGameSession(world); exists {
		session.GainExperience(memberID, characterID, added, after.Experience)
	}
}

// SendToMember sends the member's live connection one message.
func (s *Server) SendToMember(memberID uuid.UUID, action string, payload map[string]interface{}) error {
	return s.sender.SendMessageToPlayer(memberID, types.Message{Action: action, Payload: payload})
}

// questsSeated tells the quest module the member was seated, as the
// character on their record, with their connection's token: what it pays
// their owed rewards with (FS-VHYYH §F R45, ADR-0079). Never waits.
func (s *Server) questsSeated(memberID uuid.UUID) {
	if s.quests == nil {
		return
	}
	s.mu.RLock()
	player, onRecord := s.players[memberID]
	var characterID uuid.UUID
	var token types.BearerToken
	if onRecord {
		characterID = player.Character.ID
		token = player.Token
	}
	s.mu.RUnlock()

	if characterID != uuid.Nil {
		s.quests.Seated(asMember(context.Background(), token), memberID, characterID)
	}
}

// questsHandingOff tells the quest module the member is being handed to
// another pod. Never waits.
func (s *Server) questsHandingOff(memberID uuid.UUID) {
	if s.quests != nil {
		s.quests.HandingOff(memberID)
	}
}

// questsReleased tells the quest module the member has gone off record.
func (s *Server) questsReleased(memberID uuid.UUID) {
	if s.quests != nil {
		s.quests.Released(memberID)
	}
}

/**
* seatAnnounced is told of every message queued for a member: a world_entered
* is the one message every seat sends, into the hub, a field or a run, and
* back (FS-29KSH §Requirements 15), so each one is a seat the quest module is
* told of, and the quest list follows it (FS-VHYYH §D R28). The two seats
* written straight to a connection's writer before it is mapped, a handoff's
* arrival and a reconnect's announcement, are told at the connect instead.
*
* A world_handoff is the member being sent to another pod, to a run or a
* party's hub: the quest module saves their progress at once, so the pod they
* arrive at loads it (FS-VHYYH §E R34).
**/
func (s *Server) seatAnnounced(memberID uuid.UUID, msg interface{}) {
	message, ok := msg.(types.Message)
	if !ok {
		return
	}
	switch message.Action {
	case string(constants.ActionWorldEntered):
		s.questsSeated(memberID)
	case string(constants.ActionWorldHandoff):
		s.questsHandingOff(memberID)
	}
}

// questCommand answers one accept_quest, abandon_quest or turn_in_quest off the loop:
// nothing when it lands, since the quest list it sends says so; a refusal
// with its reason on the action otherwise (R25, R26).
func (h *messageHub) questCommand(clientPackage types.ClientPackage) {
	conn := clientPackage.Conn
	action := constants.Action(clientPackage.Message.Action)
	questID, _ := clientPackage.Message.Payload["quest_id"].(string)

	ctx, cancel := context.WithTimeout(context.Background(), questCommandTimeout)
	defer cancel()

	var err error
	switch action {
	case constants.ActionAcceptQuest:
		err = h.sessionManager.AcceptQuest(ctx, conn, questID)
	case constants.ActionAbandonQuest:
		err = h.sessionManager.AbandonQuest(ctx, conn, questID)
	case constants.ActionTurnInQuest:
		err = h.sessionManager.TurnInQuest(ctx, conn, questID)
	default:
		err = fmt.Errorf("not a quest command: %s", action)
	}

	switch {
	case err == nil:
	case errors.Is(err, errPlayerNotFound):
		slog.Debug("Quest command from a connection with no player", "action", action)
	default:
		if errors.Is(err, errQuestsUnavailable) {
			slog.Warn("Quest command on a pod with no quest module", "action", action)
		}
		words, reason := questRefusalOf(err)
		h.refuseQuestOf(conn, action, questID, words, reason)
	}
}

/**
* refuseQuestOf answers a refused quest command with its words and reason and
* the quest id it answers, so the client matches it to the card that sent it:
* { action, error, payload: { quest_id, message, reason } } (R25).
**/
func (h *messageHub) refuseQuestOf(conn *websocket.Conn, action constants.Action, questID, why, reason string) {
	if sendErr := h.sender.SendMessageToConn(conn, types.Message{
		Action:  string(action),
		Payload: map[string]interface{}{"quest_id": questID, "message": why, "reason": reason},
		Error:   &why,
	}); sendErr != nil {
		slog.Warn("Could not deliver a refusal", "action", action, "reason", reason, "error", sendErr)
	}
}
