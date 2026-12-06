package game

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-RSRDG §Change: Tomb loot 2026-12-06 TL2–TL8; ADR-0119.

// memoryLootLockouts is the lockout store in memory, as Redis keeps it: a claim
// takes a free key for its ttl, else answers what is left on it; err fails
// every call; claims counts the claims asked.
type memoryLootLockouts struct {
	mu     sync.Mutex
	held   map[string]time.Duration
	err    error
	claims int
}

func lootLockoutKey(character uuid.UUID, field, container string) string {
	return character.String() + ":" + field + ":" + container
}

func (m *memoryLootLockouts) Claim(_ context.Context, character uuid.UUID, field, container string, ttl time.Duration) (bool, time.Duration, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.claims++
	if m.err != nil {
		return false, 0, m.err
	}
	if m.held == nil {
		m.held = map[string]time.Duration{}
	}
	key := lootLockoutKey(character, field, container)
	if left, ok := m.held[key]; ok {
		return false, left, nil
	}
	m.held[key] = ttl
	return true, 0, nil
}

func (m *memoryLootLockouts) Left(_ context.Context, character uuid.UUID, field string, containers []string) ([]time.Duration, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.err != nil {
		return nil, m.err
	}
	left := make([]time.Duration, len(containers))
	for i, c := range containers {
		left[i] = m.held[lootLockoutKey(character, field, c)]
	}
	return left, nil
}

func (m *memoryLootLockouts) claimCount() int {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.claims
}

// lootTomb is the Veiled Queen's level built with its personal containers,
// rolling from a pool any level allows, every draw f (0: one item, kept, and
// a potion), its lockouts kept in locks, every message recorded.
func lootTomb(t *testing.T, locks LootLockouts) (*Session, *recordingSender) {
	t.Helper()
	place := TombVeiledQueen()
	tomb := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	tomb.InitialFieldMapObjects(place, mustLayout(t, place))
	pool := dropSession()
	tomb.itemPool, tomb.lootRarities = pool.itemPool, pool.lootRarities
	tomb.chestRand = fixedRand{f: 0}
	sent := &recordingSender{}
	tomb.sender = sent
	if locks != nil {
		tomb.UseLootLockouts(context.Background(), locks)
	}
	return tomb, sent
}

// personalNamed is the one shut personal container every player sees, named name.
func personalNamed(t *testing.T, s *Session, name string) *ecs.Entity {
	t.Helper()
	for _, c := range containers(s) {
		if cc := containerComponentOf(c); cc.Personal == name && cc.OwnCopyOf == uuid.Nil {
			return c
		}
	}
	require.FailNow(t, "no personal container named "+name)
	return nil
}

// ownCopies is every member's own copy of a personal container standing.
func ownCopies(s *Session) []*ecs.Entity {
	var copies []*ecs.Entity
	for _, c := range containers(s) {
		if containerComponentOf(c).OwnCopyOf != uuid.Nil {
			copies = append(copies, c)
		}
	}
	return copies
}

// ownCopyOf is the member's own copy of the personal container named name,
// nil when they have none.
func ownCopyOf(s *Session, member uuid.UUID, name string) *ecs.Entity {
	for _, c := range ownCopies(s) {
		if cc := containerComponentOf(c); cc.OwnCopyOf == member && cc.Personal == name {
			return c
		}
	}
	return nil
}

func itemsIn(e *ecs.Entity) []uuid.UUID {
	lc, _ := e.GetComponent(ecs.ComponentTypeItemIDList)
	return lc.(*components.ItemIDListComponent).ItemIDs
}

// seatBeside seats a fresh member as a fresh character beside the container.
func seatBeside(t *testing.T, s *Session, c *ecs.Entity) uuid.UUID {
	t.Helper()
	at := transformOf(t, c)
	member := uuid.New()
	s.AddPlayerAt(member, types.CharacterInPlay{ID: uuid.New(), Name: "Wren", Class: "warrior", Level: 16}, "", at.X+10, at.Y)
	return member
}

// settled applies the world's intents until done holds: a claim's answer
// comes back off the tick.
func settled(t *testing.T, s *Session, done func() bool) {
	t.Helper()
	require.Eventually(t, func() bool {
		s.applyIntents()
		return done()
	}, time.Second, time.Millisecond)
}

// Every level's personal containers stand shut and empty where the layout
// lays them, each named and of its kind, and never restock.
func TestPersonalContainers_StandShutWhereLaid(t *testing.T) {
	tomb, _ := lootTomb(t, nil)
	layout := mustLayout(t, TombVeiledQueen())
	require.NotEmpty(t, layout.PersonalContainers)

	for _, want := range layout.PersonalContainers {
		c := personalNamed(t, tomb, want.Name)
		assert.Equal(t, want.Kind, containerComponentOf(c).Kind)
		at := transformOf(t, c)
		assert.Equal(t, want.At, FieldPoint{X: at.X, Y: at.Y})
		oc, _ := c.GetComponent(ecs.ComponentTypeOpenable)
		assert.False(t, oc.(*components.OpenableComponent).IsOpen)
		assert.Empty(t, itemsIn(c))
		assert.False(t, restocks(want.Kind))
	}
}

// An open claims the opener's character's lockout for the kind's duration and
// gives them their own copy, open, holding their own roll and standing for the
// lockout; the container every player sees stays shut and empty, and another
// member cannot take from the copy. TL3, TL5.
func TestOpenPersonal_ClaimsAndRollsAnOwnCopy(t *testing.T) {
	locks := &memoryLootLockouts{}
	tomb, _ := lootTomb(t, locks)
	sarcophagus := personalNamed(t, tomb, "west_chamber_sarcophagus")
	member := seatBeside(t, tomb, sarcophagus)
	other := seatBeside(t, tomb, sarcophagus)

	require.NoError(t, tomb.handleInteract(member, sarcophagus.ID))
	settled(t, tomb, func() bool { return ownCopyOf(tomb, member, "west_chamber_sarcophagus") != nil })

	own := ownCopyOf(tomb, member, "west_chamber_sarcophagus")
	oc, _ := own.GetComponent(ecs.ComponentTypeOpenable)
	assert.True(t, oc.(*components.OpenableComponent).IsOpen)
	assert.NotEmpty(t, itemsIn(own), "their own roll")
	assert.Equal(t, SarcophagusLootLockout.Seconds(), containerComponentOf(own).LockedFor)
	assert.Equal(t, containerComponentOf(sarcophagus).ContainerID, containerComponentOf(own).ContainerID, "the same container, theirs")
	assert.Equal(t, components.ContainerKindSarcophagus, containerComponentOf(own).Kind)

	so, _ := sarcophagus.GetComponent(ecs.ComponentTypeOpenable)
	assert.False(t, so.(*components.OpenableComponent).IsOpen, "shut to everyone else")
	assert.Empty(t, itemsIn(sarcophagus))
	assert.Equal(t, []time.Duration{SarcophagusLootLockout}, mustLeft(t, locks, tomb, member, "west_chamber_sarcophagus"))

	body, _ := tomb.delverBody(other)
	at := transformOf(t, body)
	err := tomb.pickUpItem(body, at, itemsIn(own)[0])
	assert.ErrorIs(t, err, ErrNotYourLoot, "another member cannot take from it")
}

// mustLeft is the member's character's lockouts on the named containers.
func mustLeft(t *testing.T, locks LootLockouts, s *Session, member uuid.UUID, names ...string) []time.Duration {
	t.Helper()
	body, ok := s.delverBody(member)
	require.True(t, ok)
	pc, _ := body.GetComponent(ecs.ComponentTypePlayer)
	left, err := locks.Left(context.Background(), pc.(*components.PlayerComponent).CharacterID, string(FieldTombVeiledQueen), names)
	require.NoError(t, err)
	return left
}

// A second open inside the lockout, here or after the copy has gone (another
// channel, a return), is refused loot_spent, rolls nothing, and leaves the
// member an empty, open copy standing for the time left. An urn locks for its
// own duration. TL5.
func TestOpenPersonal_InsideTheLockout_RefusedSpent(t *testing.T) {
	locks := &memoryLootLockouts{}
	tomb, sent := lootTomb(t, locks)
	urn := personalNamed(t, tomb, "west_chamber_urn")
	member := seatBeside(t, tomb, urn)

	require.NoError(t, tomb.handleInteract(member, urn.ID))
	settled(t, tomb, func() bool { return ownCopyOf(tomb, member, "west_chamber_urn") != nil })
	assert.Equal(t, UrnLootLockout.Seconds(), containerComponentOf(ownCopyOf(tomb, member, "west_chamber_urn")).LockedFor)

	// the copy gone as if the body had come back from another channel
	tomb.dropOwnCopies(member)
	locks.held[lootLockoutKey(characterOf(t, tomb, member), string(FieldTombVeiledQueen), "west_chamber_urn")] = 4 * time.Minute

	require.NoError(t, tomb.handleInteract(member, urn.ID))
	settled(t, tomb, func() bool { return ownCopyOf(tomb, member, "west_chamber_urn") != nil })

	spent := ownCopyOf(tomb, member, "west_chamber_urn")
	assert.Empty(t, itemsIn(spent), "nothing rolled")
	oc, _ := spent.GetComponent(ecs.ComponentTypeOpenable)
	assert.True(t, oc.(*components.OpenableComponent).IsOpen, "drawn spent")
	assert.Equal(t, (4 * time.Minute).Seconds(), containerComponentOf(spent).LockedFor)
	assert.Contains(t, refusalsTo(sent, member), RefusalLootSpent)
}

func characterOf(t *testing.T, s *Session, member uuid.UUID) uuid.UUID {
	t.Helper()
	body, ok := s.delverBody(member)
	require.True(t, ok)
	pc, _ := body.GetComponent(ecs.ComponentTypePlayer)
	return pc.(*components.PlayerComponent).CharacterID
}

// A store that fails the claim, or none at all, refuses loot_unavailable and
// rolls nothing; a click while a claim is in flight asks no second claim, and
// one on their own copy asks none. TL6.
func TestOpenPersonal_FailsClosed(t *testing.T) {
	t.Run("store fails", func(t *testing.T) {
		locks := &memoryLootLockouts{err: errors.New("redis away")}
		tomb, sent := lootTomb(t, locks)
		urn := personalNamed(t, tomb, "west_chamber_urn")
		member := seatBeside(t, tomb, urn)

		require.NoError(t, tomb.handleInteract(member, urn.ID))
		settled(t, tomb, func() bool { return len(refusalsTo(sent, member)) > 0 })
		assert.Equal(t, []string{RefusalLootUnavailable}, refusalsTo(sent, member))
		assert.Empty(t, ownCopies(tomb))
	})
	t.Run("no store", func(t *testing.T) {
		tomb, sent := lootTomb(t, nil)
		urn := personalNamed(t, tomb, "west_chamber_urn")
		member := seatBeside(t, tomb, urn)

		assert.ErrorIs(t, tomb.handleInteract(member, urn.ID), ErrLootUnavailable)
		assert.Equal(t, []string{RefusalLootUnavailable}, refusalsTo(sent, member))
		assert.Empty(t, ownCopies(tomb))
	})
	t.Run("in flight", func(t *testing.T) {
		locks := &memoryLootLockouts{}
		tomb, _ := lootTomb(t, locks)
		urn := personalNamed(t, tomb, "west_chamber_urn")
		member := seatBeside(t, tomb, urn)

		require.NoError(t, tomb.handleInteract(member, urn.ID))
		require.NoError(t, tomb.handleInteract(member, urn.ID))
		settled(t, tomb, func() bool { return ownCopyOf(tomb, member, "west_chamber_urn") != nil })
		require.NoError(t, tomb.handleInteract(member, urn.ID))
		require.NoError(t, tomb.handleInteract(member, ownCopyOf(tomb, member, "west_chamber_urn").ID))
		tomb.applyIntents()
		assert.Equal(t, 1, locks.claimCount())
		assert.Len(t, ownCopies(tomb), 1)
	})
}

// A body arriving with running lockouts sees those containers spent for the
// time left, and nothing for the rest. TL7.
func TestSeatVisitor_ReadsRunningLockouts(t *testing.T) {
	locks := &memoryLootLockouts{}
	tomb, _ := lootTomb(t, locks)
	member := uuid.New()
	character := types.CharacterInPlay{ID: uuid.New(), Name: "Wren", Class: "warrior", Level: 16}
	locks.held = map[string]time.Duration{lootLockoutKey(character.ID, string(FieldTombVeiledQueen), "middle_chamber_urn"): 3 * time.Minute}

	_, err := tomb.SeatVisitor(member, character, uuid.New(), fieldGear())
	require.NoError(t, err)
	settled(t, tomb, func() bool { return ownCopyOf(tomb, member, "middle_chamber_urn") != nil })

	spent := ownCopyOf(tomb, member, "middle_chamber_urn")
	assert.Empty(t, itemsIn(spent))
	assert.Equal(t, (3 * time.Minute).Seconds(), containerComponentOf(spent).LockedFor)
	assert.Len(t, ownCopies(tomb), 1, "no copy where no lockout runs")
}

// An own copy goes, with what it still holds, when its lockout ends on the
// field's clock or its member's body leaves the world; another member's copy
// stays. TL5, TL8.
func TestOwnCopies_GoWithTheLockoutOrTheBody(t *testing.T) {
	locks := &memoryLootLockouts{}
	tomb, _ := lootTomb(t, locks)
	sarcophagus := personalNamed(t, tomb, "west_chamber_sarcophagus")
	stays, leaves := seatBeside(t, tomb, sarcophagus), seatBeside(t, tomb, sarcophagus)
	for _, m := range []uuid.UUID{stays, leaves} {
		require.NoError(t, tomb.handleInteract(m, sarcophagus.ID))
	}
	settled(t, tomb, func() bool { return len(ownCopies(tomb)) == 2 })
	held := itemsIn(ownCopyOf(tomb, leaves, "west_chamber_sarcophagus"))
	require.NotEmpty(t, held)

	tomb.RemovePlayer(leaves.String())
	assert.Nil(t, ownCopyOf(tomb, leaves, "west_chamber_sarcophagus"), "gone with the body")
	for _, id := range held {
		_, exists := tomb.EntityManager.GetEntity(id)
		assert.False(t, exists, "its untaken items with it")
	}
	require.NotNil(t, ownCopyOf(tomb, stays, "west_chamber_sarcophagus"))

	tomb.advanceFieldClocks(SarcophagusLootLockout.Seconds()-1, tomb.EntityManager.GetAllEntities())
	require.NotNil(t, ownCopyOf(tomb, stays, "west_chamber_sarcophagus"), "still locked")
	tomb.advanceFieldClocks(1, tomb.EntityManager.GetAllEntities())
	assert.Nil(t, ownCopyOf(tomb, stays, "west_chamber_sarcophagus"), "the lockout ended")
}

// The urn's row leans on potions and steps nothing up; the sarcophagus's
// rolls more, a rarity step up, as the better chest does. TL4.
func TestPersonalContainerRolls(t *testing.T) {
	urn, sarcophagus := containerRollFor(components.ContainerKindUrn), containerRollFor(components.ContainerKindSarcophagus)
	assert.Equal(t, []ItemCountWeight{{Count: 0, Weight: 70}, {Count: 1, Weight: 30}}, urn.ItemCounts)
	assert.Equal(t, 0.50, urn.PotionChance)
	assert.Zero(t, urn.RaritySteps)
	assert.Equal(t, []ItemCountWeight{{Count: 1, Weight: 70}, {Count: 2, Weight: 30}}, sarcophagus.ItemCounts)
	assert.Equal(t, BetterChestRaritySteps, sarcophagus.RaritySteps)
	assert.Equal(t, 0.25, sarcophagus.PotionChance)
	assert.Equal(t, 15*time.Minute, UrnLootLockout)
	assert.Equal(t, 30*time.Minute, SarcophagusLootLockout)
}

// A reach for a spent copy asks the store again, so its countdown never
// outlasts the lockout's say: still held, refused again for the time left;
// lapsed, rolled afresh. A copy still holding the roll asks nothing. ADR-0119
// Decision 3; TL5.
func TestOpenPersonal_ASpentCopyAsksTheStoreAgain(t *testing.T) {
	locks := &memoryLootLockouts{}
	tomb, sent := lootTomb(t, locks)
	urn := personalNamed(t, tomb, "west_chamber_urn")
	member := seatBeside(t, tomb, urn)
	key := lootLockoutKey(characterOf(t, tomb, member), string(FieldTombVeiledQueen), "west_chamber_urn")
	locks.held = map[string]time.Duration{key: 2 * time.Minute}

	require.NoError(t, tomb.handleInteract(member, urn.ID))
	settled(t, tomb, func() bool { return ownCopyOf(tomb, member, "west_chamber_urn") != nil })
	spent := ownCopyOf(tomb, member, "west_chamber_urn")

	locks.mu.Lock()
	locks.held[key] = time.Minute
	locks.mu.Unlock()
	require.NoError(t, tomb.handleInteract(member, spent.ID))
	settled(t, tomb, func() bool { return locks.claimCount() == 2 && len(tomb.lootClaims) == 0 })
	again := ownCopyOf(tomb, member, "west_chamber_urn")
	assert.Equal(t, time.Minute.Seconds(), containerComponentOf(again).LockedFor, "the store's time left, not the copy's")
	assert.Equal(t, []string{RefusalLootSpent, RefusalLootSpent}, refusalsTo(sent, member))

	locks.mu.Lock()
	delete(locks.held, key)
	locks.mu.Unlock()
	require.NoError(t, tomb.handleInteract(member, again.ID))
	settled(t, tomb, func() bool { return locks.claimCount() == 3 && len(tomb.lootClaims) == 0 })
	rolled := ownCopyOf(tomb, member, "west_chamber_urn")
	assert.NotEmpty(t, itemsIn(rolled), "rolled afresh")
	assert.Equal(t, UrnLootLockout.Seconds(), containerComponentOf(rolled).LockedFor)

	require.NoError(t, tomb.handleInteract(member, rolled.ID))
	tomb.applyIntents()
	assert.Equal(t, 3, locks.claimCount(), "a copy holding the roll asks nothing")
}

// A claim answered after its body left gives nothing: no copy is placed, its
// roll is let go, and the lockout stands. TL8; Edge States "Opening, then
// crossing a gate before the claim answers".
func TestSettlePersonalClaim_BodyGone_GivesNothing(t *testing.T) {
	locks := &memoryLootLockouts{}
	tomb, _ := lootTomb(t, locks)
	sarcophagus := personalNamed(t, tomb, "west_chamber_sarcophagus")
	member := seatBeside(t, tomb, sarcophagus)
	character := characterOf(t, tomb, member)
	before := len(tomb.EntityManager.GetAllEntities())

	require.NoError(t, tomb.handleInteract(member, sarcophagus.ID))
	tomb.RemovePlayer(member.String())
	settled(t, tomb, func() bool { return locks.claimCount() == 1 && len(tomb.lootClaims) == 0 })

	assert.Empty(t, ownCopies(tomb))
	assert.Len(t, tomb.EntityManager.GetAllEntities(), before-1, "only the body went; no roll was left behind")
	left, err := locks.Left(context.Background(), character, string(FieldTombVeiledQueen), []string{"west_chamber_sarcophagus"})
	require.NoError(t, err)
	assert.Equal(t, []time.Duration{SarcophagusLootLockout}, left, "the lockout stands")
}

// A body carried in across a gate (the Sands' door, a tomb's stairs) reads its
// character's lockouts as one entering from the hub does. TL7.
func TestAdoptBody_ReadsRunningLockouts(t *testing.T) {
	locks := &memoryLootLockouts{}
	tomb, _ := lootTomb(t, locks)
	from, _ := lootTomb(t, nil)
	member, character := uuid.New(), uuid.New()
	from.AddPlayerAt(member, types.CharacterInPlay{ID: character, Name: "Wren", Class: "warrior", Level: 16}, "", 300, 300)
	body, ok := from.delverBody(member)
	require.True(t, ok)
	locks.held = map[string]time.Duration{lootLockoutKey(character, string(FieldTombVeiledQueen), "west_chamber_sarcophagus"): 5 * time.Minute}

	tomb.AdoptBody(CarriedBody{journey: FieldJourney{FieldVisit: FieldVisit{MemberID: member, CharacterID: character}}, body: body}, FieldAshmarSands)
	settled(t, tomb, func() bool { return ownCopyOf(tomb, member, "west_chamber_sarcophagus") != nil })

	assert.Equal(t, (5 * time.Minute).Seconds(), containerComponentOf(ownCopyOf(tomb, member, "west_chamber_sarcophagus")).LockedFor)
	assert.Len(t, ownCopies(tomb), 1)
}
