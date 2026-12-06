package game

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

/*
	Personal containers (FS-RSRDG §Change: Tomb loot 2026-12-06; ADR-0119): a
	tomb's burial urns and open sarcophagus that each character loots for
	themselves. One shut container stands where the layout lays it, sent to
	every player and never opened itself. A member who opens it claims their
	character's lockout in the lockout store, off the tick; claimed, they are
	given their own copy of it, open and holding their own roll, sent to them
	alone in its place; refused, an empty open copy stands for the time left,
	so it draws spent to them. A copy goes when its lockout ends on the field's
	clock or its member's body leaves the world, with whatever it still holds.

	The store alone decides an open (ADR-0119 Decision 3): a copy only draws
	the state, a reach for a spent copy asks the store again, and lootClaims
	only keeps a second click from asking again while one claim is in flight.
	Everything here but the store's calls runs on the tick: a reach is a
	queued intent, an answer comes back as one. A copy is placed, and a way
	out drops a body's copies, under the world's lock.
*/

// LootLockouts is the lockout store as a personal container's open uses it
// (ADR-0119): Claim takes the character's lockout on the container in the
// field for ttl, atomically, or answers the time left on the one running;
// Left reads the character's lockouts on the containers given, in order, zero
// where none runs. An error decides nothing.
type LootLockouts interface {
	Claim(ctx context.Context, character uuid.UUID, field, container string, ttl time.Duration) (claimed bool, left time.Duration, err error)
	Left(ctx context.Context, character uuid.UUID, field string, containers []string) ([]time.Duration, error)
}

// The refusal reasons of a personal container's open (TL5, TL6).
const (
	// RefusalLootSpent is an open inside the character's lockout.
	RefusalLootSpent = "loot_spent"
	// RefusalLootUnavailable is an open the lockout store could not answer.
	RefusalLootUnavailable = "loot_unavailable"
)

// ErrLootUnavailable is an open of a personal container with no lockout store
// to claim it in (TL6).
var ErrLootUnavailable = errors.New("no loot lock store")

// lootLockoutTimeout bounds each call to the lockout store (ADR-0119 Decision 5).
const lootLockoutTimeout = 2 * time.Second

/**
* UseLootLockouts has the world claim and read its personal containers'
* lockouts in lockouts, each call on ctx, the host's lifetime context: a host
* shutting down cancels a claim in flight, which then claims nothing it can
* settle (ADR-0119 Decision 4). The host sets it as it builds a field;
* without one, every personal container's open is refused loot_unavailable.
**/
func (s *Session) UseLootLockouts(ctx context.Context, lockouts LootLockouts) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.lootLockouts = lockouts
	s.lootLockoutsCtx = ctx
}

// lootClaim is a member's claim in flight on one personal container.
type lootClaim struct {
	member   uuid.UUID
	personal string
}

// standPersonalContainers stands each personal container the layout lays:
// shut and empty, its footprint occupied as a chest's is. Called once, as the
// channel is built.
func (s *Session) standPersonalContainers(laid []FieldPersonalContainer) {
	names := make([]string, 0, len(laid))
	for _, p := range laid {
		c := CreateContainerEntity(s.EntityManager, ContainerConfig{X: p.At.X, Y: p.At.Y, Kind: p.Kind}, nil)
		containerComponentOf(c).Personal = p.Name
		s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas,
			centredArea(p.At.X, p.At.Y, constants.ContainerWidthRadius, constants.ContainerHeightRadius))
		names = append(names, p.Name)
	}
	s.mu.Lock()
	s.personalNames = names
	s.mu.Unlock()
}

// containerComponentOf is the entity's container component; nil when it has none.
func containerComponentOf(e *ecs.Entity) *components.ContainerComponent {
	cc, ok := e.GetComponent(ecs.ComponentTypeContainer)
	if !ok {
		return nil
	}
	c, _ := cc.(*components.ContainerComponent)
	return c
}

// sharedPersonal is the personal container's name when the entity is the
// shut one every player sees; empty for a copy and every other container.
func sharedPersonal(e *ecs.Entity) string {
	if c := containerComponentOf(e); c != nil && c.OwnCopyOf == uuid.Nil {
		return c.Personal
	}
	return ""
}

/**
* personalReached is the shut personal container a member's reach for target
* opens: target itself when it is one, the one it copies when it is the
* member's own spent copy (open, holding nothing), so the store, never the
* copy's countdown, says whether the lockout still runs (ADR-0119 Decision 3);
* none for anything else, a copy still holding their roll among them.
**/
func (s *Session) personalReached(memberID uuid.UUID, target *ecs.Entity) *ecs.Entity {
	if sharedPersonal(target) != "" {
		return target
	}
	c := containerComponentOf(target)
	if c == nil || c.OwnCopyOf != memberID || len(itemIDsOf(target)) > 0 {
		return nil
	}
	return s.sharedPersonalNamed(c.Personal)
}

// itemIDsOf is what the container holds.
func itemIDsOf(e *ecs.Entity) []uuid.UUID {
	if lc, ok := e.GetComponent(ecs.ComponentTypeItemIDList); ok {
		return lc.(*components.ItemIDListComponent).ItemIDs
	}
	return nil
}

// lootLockout is how long an open of a personal container of the kind locks
// its character out of it (TL5).
func lootLockout(kind components.ContainerKind) time.Duration {
	if kind == components.ContainerKindSarcophagus {
		return SarcophagusLootLockout
	}
	return UrnLootLockout
}

/**
* openPersonal is the member's reach for the shut personal container, on the
* tick (TL3, TL5, TL6): nothing more while a claim of theirs on it is in
* flight or their copy of it still holds their roll; refused loot_unavailable
* with no store; else a claim of their character's lockout is sent to the
* store off the tick, its answer settled on a later tick
* (settlePersonalClaim).
**/
func (s *Session) openPersonal(memberID uuid.UUID, shared *ecs.Entity) error {
	name := sharedPersonal(shared)
	claim := lootClaim{member: memberID, personal: name}
	if _, inFlight := s.lootClaims[claim]; inFlight {
		return nil
	}
	if own := s.ownCopy(memberID, name); own != nil && len(itemIDsOf(own)) > 0 {
		return nil
	}

	s.mu.RLock()
	lockouts, ctx, place := s.lootLockouts, s.lootLockoutsCtx, s.place
	s.mu.RUnlock()
	character, seated := s.characterOfMember(memberID)
	if lockouts == nil || place == nil || !seated {
		s.sendRefusalToPlayer(memberID, string(constants.ActionInteract), "it will not open now", RefusalLootUnavailable, nil)
		return ErrLootUnavailable
	}

	if s.lootClaims == nil {
		s.lootClaims = map[lootClaim]struct{}{}
	}
	s.lootClaims[claim] = struct{}{}
	field, sharedID, ttl := string(place.ID), shared.ID, lootLockout(containerComponentOf(shared).Kind)
	go func() {
		callCtx, cancel := context.WithTimeout(ctx, lootLockoutTimeout)
		defer cancel()
		claimed, left, err := lockouts.Claim(callCtx, character, field, name, ttl)
		s.queueIntent(func() {
			s.settlePersonalClaim(claim, character, sharedID, ttl, claimed, left, err)
		})
	}()
	return nil
}

/**
* settlePersonalClaim applies a claim's answer on the tick: the claim is no
* longer in flight; a store that failed refuses loot_unavailable; a claim
* taken gives the member their own copy holding their own roll for the
* lockout; one refused gives them an empty copy for the time left, and
* loot_spent. Only a body still here as the character that claimed is given
* anything: a body gone keeps the lockout and is given nothing, its roll let
* go (TL5, TL6, TL8). The seat is checked and the copy placed under the
* world's lock, as every way out takes the body and its copies under it, so a
* copy is never placed for a body already gone.
**/
func (s *Session) settlePersonalClaim(claim lootClaim, character, sharedID uuid.UUID, ttl time.Duration, claimed bool, left time.Duration, err error) {
	delete(s.lootClaims, claim)
	shared, laid := s.EntityManager.GetEntity(sharedID)
	if !laid {
		return
	}
	if err != nil {
		if _, here := s.characterOfMember(claim.member); here {
			slog.Warn("Personal loot claim failed, nothing rolled", "session_id", s.ID,
				"member_id", claim.member, "container", claim.personal, "error", err)
			s.sendRefusalToPlayer(claim.member, string(constants.ActionInteract), "it will not open now", RefusalLootUnavailable, nil)
		}
		return
	}

	lockout := left
	var items []uuid.UUID
	if claimed {
		lockout, items = ttl, s.rollPersonal(claim, containerComponentOf(shared).Kind)
	}

	s.mu.Lock()
	seatedAs, seated := s.seatedCharacterLocked(claim.member)
	if !seated || seatedAs != character {
		s.mu.Unlock()
		for _, id := range items {
			s.EntityManager.RemoveEntity(id)
		}
		if claimed {
			slog.Info("A personal loot lockout was claimed by a body that has since left", "session_id", s.ID,
				"member_id", claim.member, "container", claim.personal)
		}
		return
	}
	s.placeOwnCopyLocked(claim.member, shared, lockout, items)
	s.mu.Unlock()

	if !claimed {
		s.sendRefusalToPlayer(claim.member, string(constants.ActionInteract), "you have emptied it already", RefusalLootSpent, nil)
	}
}

// rollPersonal is a claimed personal container's roll, the field chest's for
// its kind at the place's band and drop factor (TL3, TL4). A roll that fails
// is logged and rolls nothing: the lockout stands with nothing in it.
func (s *Session) rollPersonal(claim lootClaim, kind components.ContainerKind) []uuid.UUID {
	place, ok := s.FieldPlace()
	if !ok {
		return nil
	}
	plunder, err := s.fieldChestRoll(s.chestRand, kind, place)
	if err != nil {
		slog.Error("Personal loot roll failed, the lockout stands with nothing in it", "session_id", s.ID,
			"member_id", claim.member, "container", claim.personal, "error", err)
	}
	return plunder.Items
}

/**
* placeOwnCopyLocked stands the member's own copy of the shared personal
* container on its spot, open, holding items, for lockout, replacing one
* already standing. The copy is whole before the world holds it. Callers hold
* the world's lock.
**/
func (s *Session) placeOwnCopyLocked(memberID uuid.UUID, shared *ecs.Entity, lockout time.Duration, items []uuid.UUID) {
	from := containerComponentOf(shared)
	if old := s.ownCopy(memberID, from.Personal); old != nil {
		s.removeOwnCopy(old)
	}
	at, _ := shared.GetComponent(ecs.ComponentTypeTransform)
	where := at.(*components.TransformComponent)
	c := ecs.NewEntity()
	c.AddComponent(&components.ContainerComponent{
		ContainerID: from.ContainerID, Kind: from.Kind,
		Personal: from.Personal, OwnCopyOf: memberID, LockedFor: lockout.Seconds(),
	})
	c.AddComponent(components.NewTransformComponent(where.X, where.Y))
	c.AddComponent(&components.OpenableComponent{IsOpen: true, HasBeenOpened: true})
	c.AddComponent(components.NewItemIDListComponent(items))
	s.EntityManager.AdoptEntity(c)
}

// ownCopyOfOther is whether the container is someone else's own copy of a
// personal container: never the member's to take from (TL3).
func ownCopyOfOther(container *ecs.Entity, memberID uuid.UUID) bool {
	c := containerComponentOf(container)
	return c != nil && c.OwnCopyOf != uuid.Nil && c.OwnCopyOf != memberID
}

// ownCopy is the member's own copy of the personal container named name; nil
// when they have none.
func (s *Session) ownCopy(memberID uuid.UUID, name string) *ecs.Entity {
	for _, e := range s.EntityManager.GetAllEntities() {
		if c := containerComponentOf(e); c != nil && c.OwnCopyOf == memberID && c.Personal == name {
			return e
		}
	}
	return nil
}

// removeOwnCopy takes the copy out of the world with whatever it still holds.
func (s *Session) removeOwnCopy(copy *ecs.Entity) {
	for _, itemID := range itemIDsOf(copy) {
		s.EntityManager.RemoveEntity(itemID)
	}
	s.EntityManager.RemoveEntity(copy.ID)
}

// dropOwnCopies takes every copy the member has out of the world, with what
// each still holds: their body is leaving it (TL8). A world with no personal
// containers has none to look for. Callers may hold the world's lock.
func (s *Session) dropOwnCopies(memberID uuid.UUID) {
	if len(s.personalNames) == 0 {
		return
	}
	for _, e := range s.EntityManager.GetAllEntities() {
		if c := containerComponentOf(e); c != nil && c.OwnCopyOf == memberID {
			s.removeOwnCopy(e)
		}
	}
}

// expireOwnCopies counts every copy's lockout down by deltaTime on the
// field's tick and takes out each whose lockout has ended (TL5, TL8).
func (s *Session) expireOwnCopies(deltaTime float64, entities []*ecs.Entity) {
	for _, e := range entities {
		c := containerComponentOf(e)
		if c == nil || c.OwnCopyOf == uuid.Nil {
			continue
		}
		c.LockedFor -= deltaTime
		if c.LockedFor <= 0 {
			s.removeOwnCopy(e)
		}
	}
}

/**
* readLootLockoutsLocked reads the arriving member's character's lockouts on this
* field's personal containers off the tick, and on a later tick stands an
* empty copy of each still locked for the time left, so it draws spent to them
* (TL7). A read that fails draws nothing: an open asks the store. Callers hold
* the world's lock.
**/
func (s *Session) readLootLockoutsLocked(memberID, character uuid.UUID) {
	lockouts, ctx, names := s.lootLockouts, s.lootLockoutsCtx, s.personalNames
	if lockouts == nil || s.place == nil || len(names) == 0 {
		return
	}
	field := string(s.place.ID)
	go func() {
		callCtx, cancel := context.WithTimeout(ctx, lootLockoutTimeout)
		defer cancel()
		left, err := lockouts.Left(callCtx, character, field, names)
		if err != nil {
			slog.Warn("Reading an arrival's loot lockouts failed, drawing none", "session_id", s.ID,
				"member_id", memberID, "field", field, "error", err)
			return
		}
		s.queueIntent(func() { s.standSpentCopies(memberID, character, names, left) })
	}()
}

// standSpentCopies stands an empty copy of each named personal container with
// time left on it, for the member still here as the character read, where
// they have no copy and no claim in flight already. The seat is checked and
// each copy placed under the world's lock (settlePersonalClaim).
func (s *Session) standSpentCopies(memberID, character uuid.UUID, names []string, left []time.Duration) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if seatedAs, seated := s.seatedCharacterLocked(memberID); !seated || seatedAs != character {
		return
	}
	for i, name := range names {
		if i >= len(left) || left[i] <= 0 || s.ownCopy(memberID, name) != nil {
			continue
		}
		if _, inFlight := s.lootClaims[lootClaim{member: memberID, personal: name}]; inFlight {
			continue
		}
		if shared := s.sharedPersonalNamed(name); shared != nil {
			s.placeOwnCopyLocked(memberID, shared, left[i], nil)
		}
	}
}

// sharedPersonalNamed is the shut personal container named name; nil when
// none stands.
func (s *Session) sharedPersonalNamed(name string) *ecs.Entity {
	for _, e := range s.EntityManager.GetAllEntities() {
		if sharedPersonal(e) == name {
			return e
		}
	}
	return nil
}

// characterOfMember is the character the member's body here is seated as.
func (s *Session) characterOfMember(memberID uuid.UUID) (uuid.UUID, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	character, seated := s.seatedCharacterLocked(memberID)
	return character, seated && character != uuid.Nil
}
