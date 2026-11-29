package game

import (
	"errors"
	"fmt"
	"log/slog"
	"math/rand/v2"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

/**
* Challenge rooms (FS-9TR4A): some floors hold one optional room with a
* reward chest in it, never on the way up. The floor build draws it once its
* seals, respites and encounter are planned and before the room contents roll
* (§A R3), on a stream of its own (§A R2): on a hit, one kind among those
* that fit, picked uniformly. The challenge room is then a role room, which
* rolls nothing; the reliquary's key room is a claimed one, which rolls
* nothing either, while the vault's winch room stays ordinary, only its
* winch's spot held (amended 2026-11-29). Each kind is two
* functions: its fit, which picks its rooms, and its lay, which stands it in
* rooms it is given and needs no draw, so the room trial (FS-JKGJF) calls it
* directly (§A R9). The floor's challenge record is a list of plans: a Spire
* floor draws one at most, and only the room trial lays several, each kind
* once and each in rooms of its own (R11, owner 2026-11-29).
**/

// ReliquaryForceDuration is the seconds a force of a locked reliquary takes
// (R17): a timing, so it does not scale with pace (ADR-0099).
const ReliquaryForceDuration = 6.0

// ErrReliquaryOpen refuses opening a reliquary no longer locked: its key
// unlocked it, or it was forced or picked open.
var ErrReliquaryOpen = errors.New("the reliquary is already open")

// RefusalReliquaryOpen is a refused Pick the Lock's reason for a reliquary no
// longer locked: its key unlocked it during the 4 s cast. §B R18, §E R37.
const RefusalReliquaryOpen = "reliquary_open"

// challengeSite is the rooms a challenge kind is laid in: the challenge room,
// and its helper room (the reliquary's key room, the vault's winch room), -1
// with none (the dais).
type challengeSite struct {
	room   int
	helper int
}

// challengePlan is one challenge room of the floor's: its kind and rooms, as
// the draw chose them, then, once laid, where its key lies and its entity's
// state. A kind's lay writes it whole.
type challengePlan struct {
	kind components.ChallengeKind
	challengeSite
	// key is where the reliquary's key was laid (§B R15)
	key point
	// state is the challenge entity's, nil until laid
	state *components.ChallengeComponent
}

// claims is whether the challenge takes room out of the floor's ordinary
// rooms: its own room, and its helper room unless the kind leaves that
// ordinary (the vault's winch room); false with no challenge.
func (c *challengePlan) claims(room int) bool {
	if c == nil {
		return false
	}
	return room == c.room || (room == c.helper && !helperOrdinary(c.kind))
}

// holds is whether room is one of the plan's rooms, its own or its helper,
// ordinary or not: a room no other challenge may be laid in (R11).
func (c *challengePlan) holds(room int) bool {
	return room == c.room || (c.helper >= 0 && room == c.helper)
}

// helperOrdinary is whether kind leaves its helper room an ordinary one,
// rolling and peopled as any with only its piece's spot held: the vault's
// winch room (amended 2026-11-29). The reliquary's key room is claimed.
func helperOrdinary(kind components.ChallengeKind) bool {
	return kind == components.ChallengeVault
}

// challengeBuild is one challenge kind's fit and lay (§A R4, R9).
type challengeBuild struct {
	kind components.ChallengeKind
	// fits picks the kind's rooms on d, its draws from rng; false when the
	// layout holds none that fit
	fits func(s *Session, d *dungeonFloor, rng populationRand) (challengeSite, bool)
	// lay stands the kind in site's rooms, laying nothing on an error
	lay func(s *Session, d *dungeonFloor, site challengeSite) error
}

// challengeKinds is every built kind, in the order the draw lists them.
var challengeKinds = []challengeBuild{
	{
		kind: components.ChallengeReliquary,
		fits: func(_ *Session, d *dungeonFloor, rng populationRand) (challengeSite, bool) {
			room, keyRoom, ok := d.reliquaryFits(rng)
			return challengeSite{room: room, helper: keyRoom}, ok
		},
		lay: func(s *Session, d *dungeonFloor, site challengeSite) error {
			return s.layReliquary(d, site.room, site.helper)
		},
	},
	{
		kind: components.ChallengeVault,
		// the vault's fit draws nothing: the kinds after it draw as before
		fits: func(s *Session, d *dungeonFloor, _ populationRand) (challengeSite, bool) {
			vault, winchRoom, ok := s.vaultFits(d)
			return challengeSite{room: vault.Room, helper: winchRoom}, ok
		},
		lay: func(s *Session, d *dungeonFloor, site challengeSite) error {
			vault, ok := d.spareRoom(site.room)
			if !ok {
				return fmt.Errorf("the vault's room %d is no spare dead end", site.room)
			}
			return s.layVault(d, vault, site.helper)
		},
	},
	{
		kind: components.ChallengeDais,
		// the dais's fit draws nothing either, and it has no helper room
		fits: func(_ *Session, d *dungeonFloor, _ populationRand) (challengeSite, bool) {
			dais, ok := d.daisFits()
			return challengeSite{room: dais.Room, helper: -1}, ok
		},
		lay: func(s *Session, d *dungeonFloor, site challengeSite) error {
			dais, ok := d.spareRoom(site.room)
			if !ok {
				return fmt.Errorf("the dais's room %d is no spare dead end", site.room)
			}
			return s.layDais(d, dais)
		},
	},
}

// challengeBuildOf is kind's build; false for a kind not built.
func challengeBuildOf(kind components.ChallengeKind) (challengeBuild, bool) {
	for _, b := range challengeKinds {
		if b.kind == kind {
			return b, true
		}
	}
	return challengeBuild{}, false
}

/**
* planChallenge draws the floor at depth's challenge room on its own stream
* (R1, R2): a floor with stairs draws challengeFloorChance, and on a hit one of
* the kinds that fit, uniformly. A forced kind takes the draw's place wherever
* it fits, and is logged where it does not (R8). It only chooses: the floor's
* layDungeon lays it. Run while the floor is planned, after its encounter and
* before its room contents (R3).
**/
func (s *Session) planChallenge(d *dungeonFloor, depth int) {
	if !s.hasStairs(depth) {
		return
	}
	rng := rand.New(rand.NewPCG(d.layout.Seed^challengeStream, uint64(depth)))
	drawn := rng.Float64() < s.tuning.challengeFloorChance

	if forced := s.tuning.forcedChallengeKind; forced != "" {
		build, built := challengeBuildOf(forced)
		if !built {
			slog.Warn("Forced challenge kind is not built: the floor holds none", "sessionID", s.ID, "floor", depth, "kind", forced)
			return
		}
		site, fits := build.fits(s, d, rng)
		if !fits {
			slog.Warn("Forced challenge kind does not fit: the floor holds none", "sessionID", s.ID, "floor", depth, "kind", forced)
			return
		}
		d.challenges = append(d.challenges, &challengePlan{kind: forced, challengeSite: site})
		return
	}
	if !drawn {
		return
	}

	var fitting []challengePlan
	for _, build := range challengeKinds {
		if site, ok := build.fits(s, d, rng); ok {
			fitting = append(fitting, challengePlan{kind: build.kind, challengeSite: site})
		}
	}
	if len(fitting) == 0 {
		slog.Debug("Challenge drawn but no kind fits: the floor holds none", "sessionID", s.ID, "floor", depth)
		return
	}
	plan := fitting[rng.IntN(len(fitting))]
	d.challenges = append(d.challenges, &plan)
}

// layChallenge lays the floor's planned challenge rooms, each by its kind's
// lay. One that cannot be laid leaves its rooms empty, loudly: they are still
// the challenge's, as the room contents planned them.
func (s *Session) layChallenge(d *dungeonFloor) {
	for _, plan := range d.challenges {
		if plan.state != nil {
			continue
		}
		build, _ := challengeBuildOf(plan.kind)
		if err := build.lay(s, d, plan.challengeSite); err != nil {
			slog.Warn("Challenge room holds nothing: it could not be laid", "sessionID", s.ID, "kind", plan.kind, "error", err)
		}
	}
}

// ordinaryRooms is d's rooms a challenge may be picked from (R4): no role
// room, no claimed room, not the start room and neither of a secret
// shortcut's two rooms (FS-0CQS4 §E R26), in room order.
func (d *dungeonFloor) ordinaryRooms() []int {
	shortcut := d.shortcutRooms()
	var rooms []int
	for room := range d.layout.Rooms {
		switch {
		case room == d.layout.Roles.Start, d.isRoleRoom(room), d.isClaimed(room):
		case len(shortcut) > 0 && (room == shortcut[0] || room == shortcut[1]):
		default:
			rooms = append(rooms, room)
		}
	}
	return rooms
}

// reliquaryFits picks the reliquary's rooms (R4): an ordinary room for the
// chest and another for its key, each drawn uniformly from rng; false with
// fewer than two.
func (d *dungeonFloor) reliquaryFits(rng populationRand) (room, keyRoom int, ok bool) {
	rooms := d.ordinaryRooms()
	if len(rooms) < 2 {
		return 0, 0, false
	}
	i := rng.IntN(len(rooms))
	room = rooms[i]
	rest := append(append([]int(nil), rooms[:i]...), rooms[i+1:]...)
	return room, rest[rng.IntN(len(rest))], true
}

/**
* layReliquary lays a locked reliquary in room and its key in keyRoom (R9,
* R13-R14): a better chest, laid by layBetterChest so it rolls the reward
* chest's row (R10), marked locked and carrying the ambush forcing it wakes
* (R17), at a fixture spot; the key at a fixture spot in keyRoom, in the open;
* and the challenge's floor entity. It needs no floor draw, no stream state
* and no room contents plan: its spots are drawn from a stream of the layout's
* seed and the rooms given. On a missing spot it lays nothing and errors.
**/
func (s *Session) layReliquary(d *dungeonFloor, room, keyRoom int) error {
	rooms := len(d.layout.Rooms)
	if room == keyRoom || room < 0 || keyRoom < 0 || room >= rooms || keyRoom >= rooms {
		return fmt.Errorf("a reliquary needs two rooms of the floor's %d, given %d and %d", rooms, room, keyRoom)
	}
	if err := d.challengeFree(components.ChallengeReliquary, room, keyRoom); err != nil {
		return err
	}
	rng := rand.New(rand.NewPCG(d.layout.Seed^challengeSpotStream, uint64(room)<<32|uint64(keyRoom)))
	rw, rh := constants.ContainerWidthRadius, constants.ContainerHeightRadius
	chestAt, ok := s.fixtureSpot(d, rng, room, rw, rh)
	if !ok {
		return fmt.Errorf("the reliquary's room %d has no spot off its doorways", room)
	}
	keyAt, ok := s.fixtureSpot(d, rng, keyRoom, rw, rh)
	if !ok {
		return fmt.Errorf("the reliquary key's room %d has no spot off its doorways", keyRoom)
	}
	s.holdFixture(chestAt, rw, rh)
	s.holdFixture(keyAt, rw, rh)

	chest := s.layBetterChest(chestAt)
	cc, _ := chest.GetComponent(ecs.ComponentTypeContainer)
	cc.(*components.ContainerComponent).Locked = true
	chest.AddComponent(&components.AmbushComponent{})

	state := &components.ChallengeComponent{Kind: components.ChallengeReliquary, Chest: chest.ID}
	challenge := s.EntityManager.CreateEntity()
	challenge.AddComponent(state)
	key := s.EntityManager.CreateEntity()
	key.AddComponent(&components.ChallengePieceComponent{Kind: components.ChallengePieceReliquaryKey, Challenge: challenge.ID, Cell: d.cellOf(keyAt)})
	key.AddComponent(components.NewTransformComponent(keyAt.x, keyAt.y))
	key.AddComponent(components.NewInteractableComponent(constants.DefaultInteractableRange))

	d.recordChallenge(&challengePlan{
		kind:          components.ChallengeReliquary,
		challengeSite: challengeSite{room: room, helper: keyRoom},
		key:           keyAt,
		state:         state,
	})
	// a floor already planned, the room trial's, reads its rooms as the
	// challenge's from now on
	if d.contents != nil {
		d.contents[room], d.contents[keyRoom] = contentRole, contentClaimed
	}
	slog.Debug("Locked reliquary laid", "sessionID", s.ID, "room", room, "key_room", keyRoom)
	return nil
}

// reliquaryKey is the floor's reliquary key's room and spot, for a clue to
// point at (R15); false on a floor without one, or once it is taken.
func (d *dungeonFloor) reliquaryKey() (room int, at point, ok bool) {
	c := d.challengePlanOf(components.ChallengeReliquary)
	if c == nil || c.state == nil || c.state.KeyCarried {
		return 0, point{}, false
	}
	return c.helper, c.key, true
}

// challengePlanOf is the floor's plan of kind, nil with none: a floor holds
// each kind once at most (R11).
func (d *dungeonFloor) challengePlanOf(kind components.ChallengeKind) *challengePlan {
	for _, c := range d.challenges {
		if c.kind == kind {
			return c
		}
	}
	return nil
}

// challengeFree refuses a lay of kind in rooms on a floor whose record already
// holds that kind, or a plan holding one of those rooms (R11): a second would
// take the first's bookkeeping (its rooms, its key) or stand in its rooms. A
// plan of kind the draw chose and not yet laid is the lay's own to fill.
func (d *dungeonFloor) challengeFree(kind components.ChallengeKind, rooms ...int) error {
	for _, c := range d.challenges {
		if c.kind == kind {
			if c.state == nil {
				continue
			}
			return fmt.Errorf("the floor already holds a %s in room %d", c.kind, c.room)
		}
		for _, room := range rooms {
			if c.holds(room) {
				return fmt.Errorf("room %d is already the %s's", room, c.kind)
			}
		}
	}
	return nil
}

// recordChallenge writes a laid plan into the floor's record: in place of the
// draw's plan of its kind, not yet laid, or added beside the others (R11).
func (d *dungeonFloor) recordChallenge(plan *challengePlan) {
	for i, c := range d.challenges {
		if c.kind == plan.kind && c.state == nil {
			d.challenges[i] = plan
			return
		}
	}
	d.challenges = append(d.challenges, plan)
}

// isChallengeRoom is whether room is one of the floor's challenge rooms
// itself, never a helper room: a reliquary's key room is claimed, a vault's
// winch room ordinary (R3, R15). Every plan is checked (R11).
func (d *dungeonFloor) isChallengeRoom(room int) bool {
	return slices.ContainsFunc(d.challenges, func(c *challengePlan) bool { return c.room == room })
}

// challengeClaims is whether any of the floor's challenges takes room out of
// its ordinary rooms (claims). Every plan is checked (R11).
func (d *dungeonFloor) challengeClaims(room int) bool {
	return slices.ContainsFunc(d.challenges, func(c *challengePlan) bool { return c.claims(room) })
}

// workChallengePiece answers an interact on a challenge piece in reach, by
// its kind.
func (s *Session) workChallengePiece(playerID uuid.UUID, body *components.TransformComponent, piece *ecs.Entity) error {
	if err := s.inReachOf(playerID, body, piece); err != nil {
		return err
	}
	pc, _ := piece.GetComponent(ecs.ComponentTypeChallengePiece)
	cp := pc.(*components.ChallengePieceComponent)
	switch cp.Kind {
	case components.ChallengePieceReliquaryKey:
		return s.takeReliquaryKey(playerID, piece, cp)
	case components.ChallengePieceWinch:
		return s.pullWinch(playerID, piece, cp)
	}
	return fmt.Errorf("challenge piece %s is of a kind not built, %q", piece.ID, cp.Kind)
}

// takeReliquaryKey takes the reliquary's key: it leaves the world and the
// party carries it, floor state kept when its taker dies. It wakes nothing.
// The state says so (reliquary_key_carried), not a reply. R14, §E R34.
func (s *Session) takeReliquaryKey(playerID uuid.UUID, key *ecs.Entity, piece *components.ChallengePieceComponent) error {
	challenge, ok := s.challengeState(piece.Challenge)
	if !ok {
		return fmt.Errorf("reliquary key %s names no challenge", key.ID)
	}
	s.EntityManager.RemoveEntity(key.ID)
	challenge.KeyCarried = true
	slog.Info("Reliquary key taken", "sessionID", s.ID, "player_id", playerID)
	return nil
}

/**
* reliquaryOpening is the timed interact a reach for a shut chest in reach
* starts: the delver's usual timed open for a chest under no lock. A locked
* reliquary unlocks, for good, while the party carries its key, and the
* interact goes on to the usual timed open in the same press (R16). Without
* the key, the reach starts a force of it, still locked (R17).
**/
func (s *Session) reliquaryOpening(playerID uuid.UUID, chest *ecs.Entity) (components.TimedTargetKind, float64) {
	cc, ok := chest.GetComponent(ecs.ComponentTypeContainer)
	if !ok || !cc.(*components.ContainerComponent).Locked {
		return components.TimedTargetOpen, TimedOpenDuration
	}
	if challenge, ok := s.challengeOfChest(chest.ID); ok && challenge.KeyCarried {
		cc.(*components.ContainerComponent).Locked = false
		slog.Info("Reliquary unlocked by its key", "sessionID", s.ID, "player_id", playerID)
		return components.TimedTargetOpen, TimedOpenDuration
	}
	return components.TimedTargetForce, ReliquaryForceDuration
}

/**
* completeForce is a force's end (R17): the reliquary unlocks and opens on
* this tick, exactly as a timed open's completion opens it, and its ambush
* wakes at the chest on the forcer, once in the floor's life. A chest no
* longer locked, unlocked or opened meanwhile, is left as it is: its force
* was ended then (systems.TimedOpenSystem), so this is never reached for one.
**/
func (s *Session) completeForce(chest *ecs.Entity, forcerID uuid.UUID) {
	cc, ok := chest.GetComponent(ecs.ComponentTypeContainer)
	if !ok || !cc.(*components.ContainerComponent).Locked {
		return
	}
	cc.(*components.ContainerComponent).Locked = false
	s.completeTimedContainerOpen(chest, forcerID)
	if forcer, ok := s.EntityManager.GetEntity(forcerID); ok {
		s.wakePieceAmbush(chest, forcer)
	}
	slog.Info("Reliquary forced open", "sessionID", s.ID, "forcer_entity_id", forcerID)
}

/**
* OpenReliquary is the open-reliquary entry point, the server side of Pick
* the Lock on a locked reliquary (R18): it unlocks the chest reliquaryID and
* opens it at once for opener, a member id, with no timed open and no ambush.
* A force running on it ends on the next tick, its chest no longer locked.
* Refused, the chest as it was: ErrEntityNotFound for no chest,
* ErrReliquaryOpen for one no longer locked. It checks no reach: the page that
* calls it does. Call it on the tick, as every world change is made.
**/
func (s *Session) OpenReliquary(reliquaryID, opener uuid.UUID) error {
	chest, ok := s.EntityManager.GetEntity(reliquaryID)
	if !ok {
		return ErrEntityNotFound
	}
	cc, isContainer := chest.GetComponent(ecs.ComponentTypeContainer)
	oc, isOpenable := chest.GetComponent(ecs.ComponentTypeOpenable)
	if !isContainer || !isOpenable {
		return ErrEntityNotFound
	}
	container, openable := cc.(*components.ContainerComponent), oc.(*components.OpenableComponent)
	if !container.Locked || openable.IsOpen {
		return ErrReliquaryOpen
	}
	s.mu.RLock()
	entityID := s.playerIDToEntitiesID[opener]
	s.mu.RUnlock()
	container.Locked = false
	if err := s.openContainer(chest, openable, entityID); err != nil {
		return err
	}
	slog.Info("Reliquary picked open", "sessionID", s.ID, "opener", opener)
	return nil
}

// challengeState is the state of the challenge entity id; false when it is
// none.
func (s *Session) challengeState(id uuid.UUID) (*components.ChallengeComponent, bool) {
	e, ok := s.EntityManager.GetEntity(id)
	if !ok {
		return nil, false
	}
	cc, ok := e.GetComponent(ecs.ComponentTypeChallenge)
	if !ok {
		return nil, false
	}
	return cc.(*components.ChallengeComponent), true
}

// challengeOfChest is the state of the challenge whose chest is chest; false
// when none's is.
func (s *Session) challengeOfChest(chest uuid.UUID) (*components.ChallengeComponent, bool) {
	for _, e := range s.EntityManager.GetAllEntities() {
		if cc, ok := e.GetComponent(ecs.ComponentTypeChallenge); ok && cc.(*components.ChallengeComponent).Chest == chest {
			return cc.(*components.ChallengeComponent), true
		}
	}
	return nil, false
}
