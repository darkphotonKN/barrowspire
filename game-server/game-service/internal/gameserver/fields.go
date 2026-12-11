package gameserver

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/darkphotonKN/barrowspire-server/common/api/proto/items"
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/messaging"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
)

/**
* Field worlds on this pod (FS-X2F2H, ADR-0030): one channel of each registered
* place, built at boot beside the hub and never shut down. A player walks in
* from a hub gate and back out through the field's entrance by a local world
* switch on the one connection. Fields never touch the matchmaker, the queue's
* write paths, the handoff or Redis: the queue is only read, to refuse a queued
* member (D4).
**/

// VisitSettler takes a field journey that has ended, exactly once per journey,
// and writes it to the match-end outbox (FS-X2F2H §F R39, ADR-0031; FS-JMQ16 §C
// R15, ADR-0114). The game service is the one in production.
type VisitSettler interface {
	PublishFieldVisit(ctx context.Context, journey game.FieldJourney) error
}

// logVisitSettler is the settlement of a server built without a publisher: it
// logs the journey and publishes nothing.
type logVisitSettler struct{}

func (logVisitSettler) PublishFieldVisit(_ context.Context, journey game.FieldJourney) error {
	slog.Info("Field journey settled with no publisher, nothing written",
		"journey_id", journey.ID, "field", journey.Field, "member_id", journey.MemberID,
		"character_id", journey.CharacterID, "entered_at", journey.EnteredAt, "left_at", journey.LeftAt)
	return nil
}

// fieldReadTimeout bounds each queue and loadout read an entry waits on, the
// arrival path's loadout bound.
const fieldReadTimeout = 3 * time.Second

// visitSettleTimeout bounds a visit's outbox write.
const visitSettleTimeout = 2 * time.Second

// Why a field would not take or let go of a player, each with the stable reason
// the client switches on. FS-X2F2H §Requirements 10, 14.
var (
	errEnterFieldNotInHub    = errors.New("not_in_hub")
	errEnterFieldNoCharacter = errors.New("no_character")
	errEnterFieldUnknown     = errors.New("unknown_field")
	errEnterFieldNotAtGate   = errors.New("not_at_gate")
	errEnterFieldQueued      = errors.New("queued")

	// unreadable gear refuses entry anywhere it would be worn: a field, and
	// the Spire's find_game and start_solo. Fail closed.
	errNoLoadout = errors.New("loadout_unavailable")

	// a second enter_field while the member's first is still in flight; it
	// answers as the stale enter it is, not_in_hub
	errFieldEntryInFlight = errors.New("field entry already in flight")

	errLeaveFieldNotInField = errors.New("not_in_field")
	errLeaveFieldNotAtGate  = errors.New("not_at_gate")
	errLeaveFieldFallen     = errors.New("fallen")

	// a leave_field naming a world this one has no gate to (FS-JMQ16 §B R7)
	errUnknownGate = errors.New("unknown_gate")
)

// fieldRefusals are the words a refused field action carries beside its
// reason, for any client that does not write its own. FS-X2F2H §Requirements 60.
var fieldRefusals = map[error]string{
	errEnterFieldNotInHub:    "You are not in the hub.",
	errEnterFieldNoCharacter: "Enter the hub with a character first.",
	errEnterFieldUnknown:     "That road leads nowhere yet.",
	errEnterFieldNotAtGate:   "Walk to the gate first.",
	errEnterFieldQueued:      "Leave the queue first.",
	errNoLoadout:             "Your gear could not be fetched. Try again shortly.",
	errLeaveFieldNotInField:  "You are not in the fields.",
	errLeaveFieldNotAtGate:   "Walk to the road home first.",
	errLeaveFieldFallen:      "You have fallen. You will rise where you came in.",
	errUnknownGate:           "That way is shut.",
}

// fieldRefusal is a refused field action's reason and words.
func fieldRefusal(err error) (reason, message string) {
	for sentinel, words := range fieldRefusals {
		if errors.Is(err, sentinel) {
			return sentinel.Error(), words
		}
	}
	return errEnterFieldNotInHub.Error(), fieldRefusals[errEnterFieldNotInHub]
}

// Option adjusts how a Server boots.
type Option func(*bootOptions)

// bootOptions are how a pod boots: where its field visits settle, and the
// rest of its wiring.
type bootOptions struct {
	visitSettler VisitSettler
	// what the chat relay stamps lines with (FS-WJGFJ R3); the wall clock and
	// fresh uuids unless a test fixes them
	chatNow   func() time.Time
	chatNewID func() uuid.UUID
	// the Redis side of chat; nil on a pod built without one, which then refuses world chat as
	// closed (FS-5SH4G; code review 2026-10-31)
	chatBus chatBus
	// the party registry's clock, and the ticks it sweeps on: the wall clock and a
	// one-second ticker unless a test turns them by hand (FS-R82NV R14)
	partyNow   func() time.Time
	partyTicks <-chan time.Time
	// the party cap, PARTY_SIZE in production (FS-R82NV §Change: Party cap 3, match size its own setting S1)
	partySize int
	// where parties live; nil refuses every party change unavailable (FS-NCC9J R1, R8)
	partyStore partyStore
	// where this pod's hub is written into the presence index; nil writes nothing (FS-R82NV R7)
	presence presenceStore
	// where each pod's hub occupancy is published and read; nil publishes nothing, and travel
	// checks no pod's room (FS-JEAVX R19, FS-NCC9J R18)
	hubOccupancy hubOccupancyStore
	// the Redis side of the pod inbox; nil, and this pod reaches no other (FS-R82NV R9)
	inboxBus inboxBus
	// whether another pod still heartbeats; nil, and a connection is never redirected
	// (FS-MCYWK R4, R6)
	podLiveness podLiveness
	// the `mail:arrived` subscription; nil, and no mail_arrived is ever sent (FS-1GZGD R42)
	mailBus mailArrivalBus
	// whether this pod builds the dev test room; the zero value is off (FS-BDRTJ R1)
	devTestRoom bool
	// what every run's purchases are paid from; nil, and every buy is refused
	// wallet_unavailable (FS-9JV5K §B R7, ADR-0093)
	wallet game.WalletDebiter
	// what a paid passive reset is charged from and refunded to; nil, and a
	// reset with a price is refused (FS-8RZ51 §Change: A reset at the
	// Confessor U13, U18)
	resetPurse ResetPurse
	// where every field's personal containers claim their lockouts; nil, and
	// every open of one is refused loot_unavailable (ADR-0119)
	lootLockouts game.LootLockouts
	// the process's one fact outlet every run and field publishes to; nil, and
	// no world publishes a fact (FS-VHYYH §B R10, ADR-0122)
	factOutlet *facts.Outlet
	// the quest module; nil, and quest commands answer try_again and no
	// quest list is sent (FS-VHYYH §C, §D)
	quests Quests
}

// newBootOptions are the defaults with opts applied: visits settled to the log
// alone, and chat stamped by the wall clock.
func newBootOptions(opts ...Option) bootOptions {
	boot := bootOptions{visitSettler: logVisitSettler{}, chatNow: time.Now, chatNewID: uuid.New, partyNow: time.Now, partySize: defaultPartySize}
	for _, opt := range opts {
		opt(&boot)
	}
	return boot
}

// WithVisitSettler settles every ended field visit through settler, the
// match-end outbox write in production. FS-X2F2H §F R39.
func WithVisitSettler(settler VisitSettler) Option {
	return func(o *bootOptions) { o.visitSettler = settler }
}

// WithWallet has every run pay its purchases from wallet, wallet-service's
// debit in production. FS-9JV5K §B R7, ADR-0093.
func WithWallet(wallet game.WalletDebiter) Option {
	return func(o *bootOptions) { o.wallet = wallet }
}

// WithLootLockouts has every field claim and read its personal containers'
// lockouts in locks, the pod's Redis in production. ADR-0119; FS-RSRDG
// §Change: Tomb loot 2026-12-06 TL5–TL7.
func WithLootLockouts(locks game.LootLockouts) Option {
	return func(o *bootOptions) { o.lootLockouts = locks }
}

// WithFactOutlet has every run and field publish its facts to outlet, the
// process's one fact outlet, built at startup for its consumers to subscribe
// to. FS-VHYYH §B R10, ADR-0122.
func WithFactOutlet(outlet *facts.Outlet) Option {
	return func(o *bootOptions) { o.factOutlet = outlet }
}

// WithResetPurse has a passive reset with a price charged from purse and
// refunded to it, wallet-service's debit and credit in production. FS-8RZ51
// §Change: A reset at the Confessor U9, U18.
func WithResetPurse(purse ResetPurse) Option {
	return func(o *bootOptions) { o.resetPurse = purse }
}

// WithDevTestRoom builds the dev test room and its hub gate when on. main decides
// on from ENVIRONMENT. FS-BDRTJ §Requirements 1, 3.
func WithDevTestRoom(on bool) Option {
	return func(o *bootOptions) { o.devTestRoom = on }
}

// laidOutField is a field place with the layout of the one channel this pod
// builds of it.
type laidOutField struct {
	place  game.FieldPlace
	layout game.FieldLayout
}

/**
* layOutFields lays out every field this pod builds, before anything is
* started. Every field is hand-laid, so nothing is generated at boot and no
* seed is drawn (FS-T1V3G §F R37); a field that cannot be laid out is still an
* error, and the pod fails to start rather than serve a broken one.
**/
func layOutFields(boot bootOptions) ([]laidOutField, error) {
	places := game.FieldPlaces()
	if boot.devTestRoom {
		// the room's door leads down to the cellars: built with it, never
		// without (FS-JMQ16 §B R13, §E R22)
		places = append(places, game.DevTestRoom())
		places = append(places, game.DevCellars()...)
	}
	return layOutPlaces(places)
}

// layOutPlaces checks that the places' gates join up, then lays out each place.
// A broken gate graph, or a place that cannot be laid out, is an error naming
// it, and nothing is laid out. FS-JMQ16 §A R4, D19.
func layOutPlaces(places []game.FieldPlace) ([]laidOutField, error) {
	if err := game.CheckFieldGates(places); err != nil {
		return nil, fmt.Errorf("check field gates: %w", err)
	}

	fields := make([]laidOutField, 0, len(places))
	for _, place := range places {
		layout, err := place.Layout.Layout()
		if err != nil {
			return nil, fmt.Errorf("lay out field %s: %w", place.ID, err)
		}
		fields = append(fields, laidOutField{place: place, layout: layout})
	}
	return fields, nil
}

/**
* createFieldSessions builds one channel of every laid-out field, each before
* anyone can connect, and never shuts one down. FS-X2F2H §Requirements 4, 5.
**/
func (s *Server) createFieldSessions(fields []laidOutField) {
	for _, laidOut := range fields {
		place := laidOut.place

		entityManager := ecs.NewEntityManager()
		field := game.NewSession(s, messaging.NewMessageSender(s), s.newStateSerializer(entityManager), entityManager, s.eventEmitter, s.itemsClient, game.FieldBounds(place))
		field.InitialFieldMapObjects(place, laidOut.layout)
		// a field's Recall pulls only the caster's party, as the pod names it (ADR-0118)
		field.UseParties(s.partyMembership)
		// its personal containers' lockouts live in the pod's store (ADR-0119)
		if s.lootLockouts != nil {
			field.UseLootLockouts(s.ctx, s.lootLockouts)
		}
		// its kills are stated to the process's fact outlet (ADR-0122)
		field.UseFacts(s.factOutlet)

		s.mu.Lock()
		s.sessions[field.ID] = field
		s.fields[place.ID] = field.ID
		s.mu.Unlock()

		slog.Info("Field world initiated", "field", place.ID, "session_id", field.ID)
	}
}

// FieldSession is this pod's channel of the field, if it builds one.
func (s *Server) FieldSession(id game.FieldID) (*game.Session, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	sessionID, registered := s.fields[id]
	if !registered {
		return nil, false
	}
	field, exists := s.sessions[sessionID]
	return field, exists
}

/**
* EnterField walks the member on conn from the hub into this pod's channel of
* the field, validated in the order FS-X2F2H §Requirements 10 states. The queue
* is read and the gear checked out here, before the field's lock is taken
* (R12), so the caller runs it off the message hub's loop. Accepted: a fresh body at the
* place's arrival point, the hub body gone, the record naming the field (R11).
**/
func (s *Server) EnterField(ctx context.Context, conn *websocket.Conn, fieldID string) (*game.Session, error) {
	player, exists := s.GetPlayerFromConn(conn)
	if !exists {
		return nil, fmt.Errorf("enter field: %w: %w", errEnterFieldNotInHub, errPlayerNotFound)
	}

	// one entry at a time per member, taken before the hub check: a second
	// enter while one is in flight is a stale enter, and once the first is
	// done the record no longer names the hub. Either way it is refused before
	// its checkout, which would reclaim the first visit's live gear under a
	// visit that never opens (FS-18Z5F §C R13, R14).
	if !s.beginFieldEntry(player.ID) {
		return nil, fmt.Errorf("enter field: %w: %w", errEnterFieldNotInHub, errFieldEntryInFlight)
	}
	defer s.endFieldEntry(player.ID)

	hub, exists := s.HubSession()
	if !exists {
		return nil, fmt.Errorf("enter field: %w: %w", errEnterFieldNotInHub, errHubMissing)
	}
	if world, _ := s.currentWorldOf(player.ID); world != hub.ID || !hub.HasPlayer(player.ID) {
		return nil, fmt.Errorf("enter field from %s: %w", world, errEnterFieldNotInHub)
	}

	character := s.characterOf(player)
	if character.ID == uuid.Nil {
		return nil, fmt.Errorf("enter field: %w", errEnterFieldNoCharacter)
	}

	field, exists := s.FieldSession(game.FieldID(fieldID))
	if !exists {
		return nil, fmt.Errorf("enter field %q: %w", fieldID, errEnterFieldUnknown)
	}
	place, _ := field.FieldPlace()

	if !hub.AtGate(player.ID, place.HubGate) {
		return nil, fmt.Errorf("enter field %s: %w", place.ID, errEnterFieldNotAtGate)
	}

	// Each read below gets its own bound: one that stalls out its time must not
	// leave the next none.

	// an unreadable queue is not a queue they are in, as start_solo treats it (D4)
	queueCtx, cancelQueue := context.WithTimeout(ctx, fieldReadTimeout)
	queued, err := s.IsQueued(queueCtx, player.ID)
	cancelQueue()
	if err != nil {
		slog.Warn("Could not read queue entry on enter_field, treating as not queued", "player_id", player.ID, "error", err)
	}
	if queued {
		return nil, fmt.Errorf("enter field %s: %w", place.ID, errEnterFieldQueued)
	}

	// the journey id is minted first: the gear is checked out under it, after
	// the pre-checks above and before the field's lock, so a slow items-service
	// delays only this entry (FS-18Z5F §C R13, R14, R16; FS-JMQ16 §C R14)
	journeyID := uuid.New()
	var gear *items.CheckOutRunGearResponse
	if place.ID == game.FieldDevTestRoom {
		// no items-service call: real gear stays behind, and only this copy of
		// the character is max level (FS-BDRTJ R8, R9)
		character, gear = game.DevTestRoomSeat(character)
	} else {
		checkoutCtx, cancelCheckout := context.WithTimeout(ctx, fieldReadTimeout)
		gear, err = s.setupHandoffConnectingPlayer(checkoutCtx, player.ID, character, journeyID, s.tokenOf(player))
		cancelCheckout()
		if err != nil {
			return nil, fmt.Errorf("enter field %s: %w: %w", place.ID, errNoLoadout, err)
		}
	}

	journey, err := field.SeatVisitor(player.ID, character, journeyID, gear)
	if errors.Is(err, game.ErrAlreadyHere) {
		return nil, fmt.Errorf("enter field %s: %w: %w", place.ID, errEnterFieldNotInHub, err)
	}
	if errors.Is(err, game.ErrNoLoadout) {
		return nil, fmt.Errorf("enter field %s: %w: %w", place.ID, errNoLoadout, err)
	}
	if err != nil {
		return nil, fmt.Errorf("enter field %s: %w", place.ID, err)
	}

	// The hub body goes before the record moves. If the record left the hub
	// meanwhile (leave_hub, a normal close), or conn dropped and its member is
	// held for a reconnect, this visit never began and is ended now: a reconnect
	// finds the record in the hub, never the field, and finds its body there too,
	// put back at the gate it stood at (R17, D7).
	hub.RemovePlayer(player.ID.String())
	if !s.moveRecordOnConn(conn, player.ID, hub.ID, field.ID) {
		s.endVisit(ctx, field, player.ID)
		s.reseatAtHubGate(hub, player, place.HubGate)
		return nil, fmt.Errorf("enter field %s: record left the hub or the connection dropped: %w", place.ID, errEnterFieldNotInHub)
	}

	slog.Info("Walked into a field", "player_id", player.ID, "field", place.ID, "journey_id", journey.ID)

	return field, nil
}

// beginFieldEntry marks the member's field entry in flight. Reports false,
// marking nothing, when one already is.
func (s *Server) beginFieldEntry(playerID uuid.UUID) bool {
	s.mu.Lock()
	defer s.mu.Unlock()

	if _, inFlight := s.fieldEntries[playerID]; inFlight {
		return false
	}
	s.fieldEntries[playerID] = struct{}{}
	return true
}

// endFieldEntry clears the member's field entry once it has decided.
func (s *Server) endFieldEntry(playerID uuid.UUID) {
	s.mu.Lock()
	defer s.mu.Unlock()

	delete(s.fieldEntries, playerID)
}

/**
* LeaveField walks the member out of the field their record names through its
* entrance gate, home to the hub at the matching hub gate's arrival point.
* Refused away from the entrance and while fallen. FS-X2F2H §Requirements 14, 15.
**/
func (s *Server) LeaveField(ctx context.Context, player *types.Player) (*game.Session, error) {
	world, _ := s.currentWorldOf(player.ID)
	field, exists := s.GetGameSession(world)
	if !exists || field.WorldType() != types.WorldTypeField {
		return nil, fmt.Errorf("leave field: %w", errLeaveFieldNotInField)
	}

	journey, err := field.LeaveThroughEntrance(player.ID)
	switch {
	case errors.Is(err, game.ErrNotAtGate):
		return nil, fmt.Errorf("leave field %s: %w", field.ID, errLeaveFieldNotAtGate)
	case errors.Is(err, game.ErrFallen):
		return nil, fmt.Errorf("leave field %s: %w", field.ID, errLeaveFieldFallen)
	case err != nil:
		// another way out took the body first
		return nil, fmt.Errorf("leave field %s: %w: %w", field.ID, errLeaveFieldNotInField, err)
	}

	return s.comeHome(ctx, field.ID, field, journey)
}

// crossing is a body taken out of one field world through its gate to the
// next, not yet set down there. FS-JMQ16 §B R8.
type crossing struct {
	from, to *game.Session
	carried  game.CarriedBody
}

/**
* CrossGate walks the member on conn through the gate of the field their record
* names to the field world to, carrying their body as it is: no items-service
* call and no settlement (FS-JMQ16 §B R7–R10, ADR-0114). Refused, in order,
* not_in_field, unknown_gate, not_at_gate and fallen. Accepted: the body in to
* at its gate back's arrival point, the record naming to.
**/
func (s *Server) CrossGate(ctx context.Context, conn *websocket.Conn, player *types.Player, to string) (*game.Session, error) {
	c, err := s.takeAcross(player, to)
	if err != nil {
		return nil, err
	}
	return s.setDownAcross(ctx, conn, c)
}

// takeAcross is CrossGate's first half: the refusals, and the body taken out of
// the field the record names.
func (s *Server) takeAcross(player *types.Player, to string) (crossing, error) {
	world, _ := s.currentWorldOf(player.ID)
	from, exists := s.GetGameSession(world)
	if !exists || from.WorldType() != types.WorldTypeField {
		return crossing{}, fmt.Errorf("cross to %q: %w", to, errLeaveFieldNotInField)
	}
	dest, exists := s.FieldSession(game.FieldID(to))
	if !exists || dest == from {
		return crossing{}, fmt.Errorf("cross from %s to %q: %w", from.ID, to, errUnknownGate)
	}

	carried, err := from.TakeBodyThrough(player.ID, game.FieldGateTo(game.FieldID(to)))
	switch {
	case errors.Is(err, game.ErrUnknownGate):
		return crossing{}, fmt.Errorf("cross from %s to %q: %w", from.ID, to, errUnknownGate)
	case errors.Is(err, game.ErrNotAtGate):
		return crossing{}, fmt.Errorf("cross from %s to %q: %w", from.ID, to, errEnterFieldNotAtGate)
	case errors.Is(err, game.ErrFallen):
		return crossing{}, fmt.Errorf("cross from %s to %q: %w", from.ID, to, errLeaveFieldFallen)
	case err != nil:
		// another way out took the body first
		return crossing{}, fmt.Errorf("cross from %s to %q: %w: %w", from.ID, to, errLeaveFieldNotInField, err)
	}
	return crossing{from: from, to: dest, carried: carried}, nil
}

/**
* setDownAcross is CrossGate's second half: the body set down in the next
* world, then the record moved, only while conn is still the member's live
* connection. A crossing never fails half-way (R10): if the record can no
* longer move (conn dropped, or leave_hub or enter_hub moved it first), the
* crossing ends the journey where the body now is and settles it, and brings
* the member home if the record still names the world they crossed from. The
* way out that raced it found no body there and did nothing, so the journey
* settles once.
**/
func (s *Server) setDownAcross(ctx context.Context, conn *websocket.Conn, c crossing) (*game.Session, error) {
	journey := c.to.AdoptBody(c.carried, c.from.FieldID())
	if s.moveRecordOnConn(conn, journey.MemberID, c.from.ID, c.to.ID) {
		slog.Info("Crossed into a field", "player_id", journey.MemberID, "from", c.from.FieldID(), "field", journey.Field, "journey_id", journey.ID)
		return c.to, nil
	}

	ended, ok := c.to.EndVisit(journey.MemberID)
	if !ok {
		return nil, fmt.Errorf("cross to %s: the carried body is gone: %w", c.to.ID, errLeaveFieldNotInField)
	}
	if _, err := s.comeHome(ctx, c.from.ID, c.to, ended); err != nil {
		slog.Info("A crossing whose move was refused settled its journey", "player_id", journey.MemberID, "journey_id", journey.ID, "reason", err)
	}
	return nil, fmt.Errorf("cross to %s: record moved or the connection dropped: %w", c.to.ID, errLeaveFieldNotInField)
}

/**
* comeHome brings a member whose journey just ended in endedIn back to the hub:
* the journey settles, the character takes what it earned (R16), and the hub
* seats them at the hub gate they come home to (homeGate), past the occupancy
* cap, since coming home is not arriving (R15). The record moves only if it
* still names recordIn, the field world it named as the journey ended (endedIn's
* own, but for a crossing that could not move it): if another way out moved it
* first (enter_hub seated them already, leave_hub left for the roster, a normal
* close forgot them), that one decided where they are, and a body seated here
* for nobody is taken back out.
**/
func (s *Server) comeHome(ctx context.Context, recordIn uuid.UUID, endedIn *game.Session, journey game.FieldJourney) (*game.Session, error) {
	s.settleVisit(ctx, journey)

	// the body is already gone, so a member with no home to come to is in no
	// field either: that is the reason leave_field answers
	hub, exists := s.HubSession()
	if !exists {
		return nil, fmt.Errorf("come home: %w: %w", errLeaveFieldNotInField, errHubMissing)
	}
	player, onRecord := s.PlayerByID(journey.MemberID)
	if !onRecord {
		return nil, fmt.Errorf("come home: %w: %w", errLeaveFieldNotInField, errPlayerNotFound)
	}

	s.seatAtHubGate(hub, player, homeGate(endedIn, journey))

	moved, world := s.moveRecord(player.ID, recordIn, hub.ID)
	if !moved {
		if world != hub.ID {
			hub.RemovePlayer(player.ID.String())
		}
		return nil, fmt.Errorf("come home: record names %s: %w", world, errLeaveFieldNotInField)
	}

	return hub, nil
}

// homeGate is the hub gate a member whose journey ended in field comes home
// to: the one field hangs off, else, from a field with no road home, the one
// the journey left the hub by (FS-JMQ16 §C R17, D20). Empty with neither, and
// they are seated at the hub's spawn.
func homeGate(field *game.Session, journey game.FieldJourney) components.GateDestination {
	if place, ok := field.FieldPlace(); ok && place.HubGate != "" {
		return place.HubGate
	}
	return journey.HubGate
}

// seatAtHubGate seats the member's hub body at gate's arrival point, or at the
// hub's spawn if the hub has no such gate. Past the occupancy cap: whoever is
// seated here is coming home, not arriving (R15).
func (s *Server) seatAtHubGate(hub *game.Session, player *types.Player, gate components.GateDestination) {
	x, y, ok := hub.GateArrival(gate)
	if !ok {
		x, y = constants.HubSpawnX, constants.HubSpawnY
	}
	hub.AddPlayerAt(player.ID, s.characterOf(player), s.tokenOf(player), x, y)
}

// reseatAtHubGate puts back the hub body an entry took out before its move was
// refused, while the record still names the hub. The body goes in first and
// the record is read after, as comeHome does: a record that left the hub in
// between (the grace ran out, leave_hub, a normal close) takes the body back
// out, so no body is left seated here for nobody. FS-X2F2H §Requirements 17.
func (s *Server) reseatAtHubGate(hub *game.Session, player *types.Player, gate components.GateDestination) {
	s.seatAtHubGate(hub, player, gate)
	if world, _ := s.currentWorldOf(player.ID); world != hub.ID {
		hub.RemovePlayer(player.ID.String())
	}
}

/**
* endVisit ends the member's journey in field by whatever way out is calling,
* and settles it if this call is the one that ended it. Hands it back, and
* whether it was. FS-X2F2H §Requirements 49; FS-JMQ16 §C R15.
**/
func (s *Server) endVisit(ctx context.Context, field *game.Session, memberID uuid.UUID) (game.FieldJourney, bool) {
	journey, ended := field.EndVisit(memberID)
	if !ended {
		return game.FieldJourney{}, false
	}
	s.settleVisit(ctx, journey)
	return journey, true
}

/**
* settleVisit writes an ended journey to the match-end outbox and keeps what it
* earned on the record, so the hub shows it without waiting for
* character-service. FS-X2F2H §Requirements 16, 38, 39; FS-JMQ16 §C R15.
*
* The write is one local transaction, bounded so a stalled database cannot hold
* the message hub's loop (leave_field runs on it), and detached from the
* caller's cancellation so a closing connection does not abort it. A journey
* that fails to write is lost, as a pod crash loses it (R50): nothing was at
* risk, and the record keeps the level and experience it had before the
* journey, since the next load would not show what the journey earned.
**/
func (s *Server) settleVisit(ctx context.Context, journey game.FieldJourney) {
	// a journey begun in the dev test room never settles, wherever it ends: no
	// outbox write, no XP, no items, no run progress. This is what keeps test
	// gear out of every inventory, and a level 20 body's level off the record.
	// FS-BDRTJ R10, the ADR-0031 exception; FS-JMQ16 §C R16, D21.
	if journey.BeganInDevRoom {
		return
	}

	writeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), visitSettleTimeout)
	defer cancel()

	// TODO(owner): this write still runs on the message hub's loop for
	// leave_field; settlement moves off it with the leave_field / hub-loop rework.
	if err := s.visitSettler.PublishFieldVisit(writeCtx, journey); err != nil {
		slog.Error("Could not settle a field journey, it is lost and the record keeps its pre-journey progress",
			"journey_id", journey.ID, "field", journey.Field, "member_id", journey.MemberID,
			"character_id", journey.CharacterID, "level", journey.Level, "experience", journey.Experience, "error", err)
		return
	}

	s.ApplyRunProgress([]types.RunProgress{{
		MemberID:    journey.MemberID,
		CharacterID: journey.CharacterID,
		Seated:      true,
		Level:       journey.Level,
		Experience:  journey.Experience,
	}})
}

/**
* homeFromField brings a member whose connection dropped in a field home to the
* hub: the journey settles at once and they wait out the reconnect grace in the
* hub, so a reconnect is announced the hub (FS-X2F2H §Requirements 17, D7). A
* member in no field, or whose body another way out or a crossing already took,
* is left alone: a crossing that took it settles it (FS-JMQ16 §B R10).
**/
func (s *Server) homeFromField(ctx context.Context, playerID uuid.UUID) {
	world, onRecord := s.currentWorldOf(playerID)
	if !onRecord {
		return
	}
	field, exists := s.GetGameSession(world)
	if !exists || field.WorldType() != types.WorldTypeField {
		return
	}

	journey, ended := field.EndVisit(playerID)
	if !ended {
		return
	}
	if _, err := s.comeHome(ctx, field.ID, field, journey); err != nil {
		slog.Warn("A member dropped in a field did not come home", "player_id", playerID, "error", err)
	}
}

/**
* leaveFieldForRoster is leave_hub from a field (FS-X2F2H §Requirements 18): the
* journey settles, the body goes, and the record names no world. Reports whether
* the record named a field.
**/
func (s *Server) leaveFieldForRoster(ctx context.Context, player *types.Player) bool {
	world, _ := s.currentWorldOf(player.ID)
	field, exists := s.GetGameSession(world)
	if !exists || field.WorldType() != types.WorldTypeField {
		return false
	}

	s.endVisit(ctx, field, player.ID)
	if moved, now := s.moveRecord(player.ID, field.ID, uuid.Nil); !moved {
		// another way out brought them home first: leave from there
		hub, inHub := s.HubSession()
		if inHub && now == hub.ID {
			hub.RemovePlayer(player.ID.String())
			s.moveRecord(player.ID, hub.ID, uuid.Nil)
		}
	}
	return true
}

/**
* moveRecord points every record of the member from one world to another, only
* if the record still names from. Reports whether it moved, and the world the
* record names now (uuid.Nil off record). Connection state is left alone: a
* member dropped mid-move stays under their reconnect grace.
**/
func (s *Server) moveRecord(playerID, from, to uuid.UUID) (bool, uuid.UUID) {
	s.mu.Lock()
	defer s.mu.Unlock()

	return s.moveRecordLocked(playerID, from, to)
}

/**
* moveRecordOnConn is moveRecord for a move the member asked for on conn, made
* off the message hub's loop: it moves only while conn is still the member's
* live connection. A member whose conn dropped (held for a reconnect, or back
* on another connection) is left where the record names, so a move decided
* before the drop never lands after it. Reports whether it moved.
* FS-X2F2H §Requirements 17.
**/
func (s *Server) moveRecordOnConn(conn *websocket.Conn, playerID, from, to uuid.UUID) bool {
	s.mu.Lock()
	defer s.mu.Unlock()

	if mapped, live := s.connToPlayer[conn]; !live || mapped.ID != playerID {
		return false
	}
	moved, _ := s.moveRecordLocked(playerID, from, to)
	return moved
}

// moveRecordLocked is moveRecord's move. Callers must hold the write lock.
func (s *Server) moveRecordLocked(playerID, from, to uuid.UUID) (bool, uuid.UUID) {
	record, onRecord := s.players[playerID]
	if !onRecord {
		return false, uuid.Nil
	}
	if record.CurrentGameSessionId != from {
		return false, record.CurrentGameSessionId
	}

	for _, rec := range s.everyRecordOf(record) {
		rec.CurrentGameSessionId = to
	}
	return true, to
}

// characterOf is the character in play on the member's record, read under the
// lock it is written under.
func (s *Server) characterOf(player *types.Player) types.CharacterInPlay {
	s.mu.RLock()
	defer s.mu.RUnlock()

	return player.Character
}
