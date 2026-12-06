package game

import (
	"maps"
	"math"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-X2CMM §A R1–R8, §B, §C R13–R15, §E R30, §K R59. I-X2CMM-1.

// placeDelverAt adds a delver of the class at the level and stands them at (x, y).
func placeDelverAt(t *testing.T, s *Session, class string, level int, x, y float64) (uuid.UUID, *ecs.Entity) {
	t.Helper()

	playerID := uuid.New()
	entity, ok := s.EntityManager.GetEntity(s.AddPlayer(playerID, types.CharacterInPlay{Name: "Delver", Class: class, Level: level}, ""))
	require.True(t, ok)
	tc, _ := entity.GetComponent(ecs.ComponentTypeTransform)
	transform := tc.(*components.TransformComponent)
	transform.X, transform.Y = x, y

	return playerID, entity
}

func castPageSkill(s *Session, playerID uuid.UUID, page string) error {
	return s.castSkill(playerID, types.PlayerCastSkillPayload{SkillID: page})
}

func bookOf(t *testing.T, delver *ecs.Entity) *components.BookComponent {
	t.Helper()
	bc, ok := delver.GetComponent(ecs.ComponentTypeBook)
	require.True(t, ok, "every delver carries a book")
	return bc.(*components.BookComponent)
}

func hardenedLeft(t *testing.T, delver *ecs.Entity) (float64, bool) {
	t.Helper()
	left, on := bookOf(t, delver).States[components.BookStateHardened]
	return left, on
}

// A level-9 warrior in a run casts Hardened: 45 stamina paid, the 90 s book
// cooldown started, hardened set for 10 s and gone after. FS-X2CMM §A R5, §E R30.
func TestCastSkill_HardenedForALevel9WarriorInARun(t *testing.T) {
	s := unstartedRun(t)
	warrior, entity := placeDelverAt(t, s, "warrior", 9, 500, 500)

	require.NoError(t, castPageSkill(s, warrior, "hardened"))

	assert.Equal(t, 55, currentResource(entity))
	cooldown := bookOf(t, entity).Cooldowns[components.PageHardened]
	assert.Equal(t, components.BookCooldown{Remaining: 90, Total: 90}, cooldown)
	left, on := hardenedLeft(t, entity)
	require.True(t, on)
	assert.Equal(t, 10.0, left)

	tickFor(s, 9.9)
	_, on = hardenedLeft(t, entity)
	assert.True(t, on, "still hardened before 10 s")
	assert.Greater(t, bookOf(t, entity).Cooldowns[components.PageHardened].Remaining, 80.0)

	tickFor(s, 0.2)
	_, on = hardenedLeft(t, entity)
	assert.False(t, on, "hardened ends after 10 s")
}

// A page cast that fails any gate is refused with nothing spent: no cost, no
// cooldown, no state. FS-X2CMM §A R4, §K R59.
func TestCastSkill_BookAbilityRefusedWithNothingSpent(t *testing.T) {
	tests := []struct {
		name  string
		world func(t *testing.T) *Session
		class string
		level int
		page  string
		ready func(t *testing.T, s *Session, delver *ecs.Entity)
	}{
		{name: "level 8", world: unstartedRun, class: "warrior", level: 8, page: "hardened"},
		{name: "in the hub", world: unstartedHub, class: "warrior", level: 9, page: "hardened"},
		{name: "on cooldown", world: unstartedRun, class: "warrior", level: 9, page: "hardened",
			ready: func(t *testing.T, _ *Session, d *ecs.Entity) {
				bookOf(t, d).Cooldowns[components.PageHardened] = components.BookCooldown{Remaining: 5, Total: 90}
			}},
		{name: "short of stamina", world: unstartedRun, class: "warrior", level: 9, page: "hardened",
			ready: func(_ *testing.T, _ *Session, d *ecs.Entity) { setResource(d, 29) }},
		{name: "pinned", world: unstartedRun, class: "warrior", level: 9, page: "hardened",
			ready: func(_ *testing.T, _ *Session, d *ecs.Entity) {
				d.AddComponent(&components.AttackPinComponent{Remaining: 0.2})
			}},
		{name: "dead", world: unstartedRun, class: "warrior", level: 9, page: "hardened",
			ready: func(t *testing.T, _ *Session, d *ecs.Entity) { hurt(t, d, 0, 150) }},
		{name: "a mage casting hardened", world: unstartedRun, class: "mage", level: 20, page: "hardened"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := tt.world(t)
			playerID, delver := placeDelverAt(t, s, tt.class, tt.level, 500, 500)
			if tt.ready != nil {
				tt.ready(t, s, delver)
			}
			before := currentResource(delver)
			cooldownsBefore := maps.Clone(bookOf(t, delver).Cooldowns)

			assert.NoError(t, castPageSkill(s, playerID, tt.page), "no message back")

			assert.Equal(t, before, currentResource(delver), "no cost")
			assert.Equal(t, cooldownsBefore, bookOf(t, delver).Cooldowns, "no cooldown")
			assert.Empty(t, bookOf(t, delver).States, "no effect")
		})
	}
}

// A field is no town: a level-9 warrior there casts Hardened as in a run, its
// cost paid, its cooldown started and hardened set. ADR-0118.
func TestCastSkill_HardenedInAField(t *testing.T) {
	s := unstartedField(t)
	warrior, entity := placeDelverAt(t, s, "warrior", 9, 500, 500)
	before := currentResource(entity)

	require.NoError(t, castPageSkill(s, warrior, "hardened"))
	tick(s)

	_, on := hardenedLeft(t, entity)
	assert.True(t, on, "hardened in a field")
	assert.Less(t, currentResource(entity), before, "its cost paid")
	assert.Greater(t, bookOf(t, entity).Cooldowns[components.PageHardened].Remaining, 80.0, "its cooldown started")
}

// In a field a Recall by a mage the pod names in no party is refused with
// nothing spent, and the mage is told why: a field holds strangers, and
// Recall pulls only the caster's party there. ADR-0118.
func TestCastSkill_RecallInAFieldByAMageInNoPartyRefusedAndToldWhy(t *testing.T) {
	s := unstartedField(t)
	sender := &recordingSender{}
	s.sender = sender
	mage, mageBody := placeDelverAt(t, s, "mage", 17, 500, 500)
	_, stranger := placeDelverAt(t, s, "warrior", 9, 1500, 500)
	s.UseParties(partyOf{})
	before := currentResource(mageBody)

	require.NoError(t, castPageSkill(s, mage, "recall"))
	tickFor(s, 4)

	assert.Equal(t, before, currentResource(mageBody), "no cost")
	assert.False(t, bookOf(t, mageBody).Spent[components.PageRecall], "the use unspent")
	assert.Nil(t, bookOf(t, mageBody).Casting, "no cast begun")
	assert.Equal(t, 1500.0, transformOf(t, stranger).X, "the stranger stays where they stood")
	sent := sender.to(mage)
	require.NotEmpty(t, sent, "told why")
	reply := sent[0]
	assert.Equal(t, string(constants.ActionCastSkill), reply.Action)
	assert.Equal(t, false, reply.Payload["success"])
	assert.Equal(t, RefusalRecallNoParty, reply.Payload["reason"])
	assert.NotEmpty(t, reply.Payload["message"])
}

// In a field a Recall pulls the mage's party alone: after its cast the party
// mate stands within 2 cells of the mage, and a stranger in the same field
// stays where they stood. ADR-0118.
func TestCastSkill_RecallInAFieldPullsThePartyNeverAStranger(t *testing.T) {
	s := unstartedField(t)
	mage, mageBody := placeDelverAt(t, s, "mage", 17, 500, 500)
	mate, mateBody := placeDelverAt(t, s, "warrior", 9, 1500, 500)
	_, stranger := placeDelverAt(t, s, "warrior", 9, 500, 1500)
	party := uuid.New()
	s.UseParties(partyOf{mage: party, mate: party})

	require.NoError(t, castPageSkill(s, mage, "recall"))
	tickFor(s, 4)

	assert.True(t, bookOf(t, mageBody).Spent[components.PageRecall], "the use spent")
	at := transformOf(t, mateBody)
	assert.LessOrEqual(t, math.Hypot(at.X-500, at.Y-500), 2*s.bookCellSize()+1e-6, "the party mate pulled to the mage")
	assert.Equal(t, 500.0, transformOf(t, stranger).X, "the stranger stays")
	assert.Equal(t, 1500.0, transformOf(t, stranger).Y, "the stranger stays")
}

// The no-party Recall refusal is Recall's own, judged after the book's gates:
// a warrior, a mage under Recall's level, one whose floor's use is spent and
// one already casting hear nothing about a party, in a field as anywhere: the
// book refused them first. FS-X2CMM §Change: Owner review 2026-12-06 OR3.
func TestCastSkill_RecallInAFieldRefusedByTheBookFirstTellsNothingOfAParty(t *testing.T) {
	tests := []struct {
		name  string
		class string
		level int
		ready func(t *testing.T, d *ecs.Entity)
	}{
		{name: "a warrior", class: "warrior", level: 20},
		{name: "a mage under level 17", class: "mage", level: 16},
		{name: "a mage whose floor's use is spent", class: "mage", level: 17,
			ready: func(t *testing.T, d *ecs.Entity) { bookOf(t, d).Spent[components.PageRecall] = true }},
		{name: "a mage already casting", class: "mage", level: 17,
			ready: func(t *testing.T, d *ecs.Entity) {
				bookOf(t, d).Casting = &components.BookCasting{Page: components.PageLevitate, Total: 1.5}
			}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := unstartedField(t)
			sender := &recordingSender{}
			s.sender = sender
			caster, body := placeDelverAt(t, s, tt.class, tt.level, 500, 500)
			s.UseParties(partyOf{})
			if tt.ready != nil {
				tt.ready(t, body)
			}

			require.NoError(t, castPageSkill(s, caster, "recall"))

			assert.Empty(t, sender.to(caster), "the book's refusal sends nothing")
		})
	}
}

// Levitate in a field lands on the mage or a party member, never on a
// stranger: an ally target outside a run is a party member as the session
// knows it. FS-X2CMM §Change: Owner review 2026-12-06 OR5.
func TestCastSkill_LevitateInAFieldLandsOnThePartyNeverAStranger(t *testing.T) {
	tests := []struct {
		name   string
		target string
		lands  bool
	}{
		{name: "the mage", target: "mage", lands: true},
		{name: "a party member", target: "mate", lands: true},
		{name: "a stranger", target: "stranger", lands: false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := unstartedField(t)
			mage, mageBody := placeDelverAt(t, s, "mage", 9, 500, 500)
			mate, mateBody := placeDelverAt(t, s, "warrior", 9, 600, 500)
			stranger, strangerBody := placeDelverAt(t, s, "warrior", 9, 500, 600)
			party := uuid.New()
			s.UseParties(partyOf{mage: party, mate: party})
			ids := map[string]uuid.UUID{"mage": mage, "mate": mate, "stranger": stranger}
			bodies := map[string]*ecs.Entity{"mage": mageBody, "mate": mateBody, "stranger": strangerBody}
			before := currentResource(mageBody)

			require.NoError(t, s.castSkill(mage, types.PlayerCastSkillPayload{SkillID: "levitate", TargetID: ids[tt.target].String()}))
			tickFor(s, 2)

			_, afloat := bookOf(t, bodies[tt.target]).States[components.BookStateAfloat]
			assert.Equal(t, tt.lands, afloat, "afloat")
			if !tt.lands {
				assert.Equal(t, before, currentResource(mageBody), "nothing spent")
			}
		})
	}
}

// A book cooldown is the table's whatever the worn attack speed, and the cast
// starts no pin: the warrior may swing on the same tick. FS-X2CMM §A R6.
func TestCastSkill_HardenedIgnoresAttackSpeedAndStartsNoPin(t *testing.T) {
	s := unstartedRun(t)
	warrior, entity := placeDelverAt(t, s, "warrior", 9, 500, 500)
	entity.AddComponent(&components.GearBonusComponent{AttackSpeedPercent: 50})

	require.NoError(t, castPageSkill(s, warrior, "hardened"))

	assert.Equal(t, components.BookCooldown{Remaining: 90, Total: 90}, bookOf(t, entity).Cooldowns[components.PageHardened])
	assert.False(t, entity.HasComponent(ecs.ComponentTypeAttackPin), "a book ability starts no pin")
}

// Page ids are their own cast_skill ids, never an attack kind. FS-X2CMM §A R2.
func TestCastSkill_PageIDsAreNeverAttackKinds(t *testing.T) {
	for _, id := range systems.AllPageIDs() {
		_, isAttack := systems.SkillAttackKind(string(id))
		assert.False(t, isAttack, id)
	}
}

// Each class config names its book in book order; every page of the table is
// in exactly its own class's book. FS-X2CMM §A R1, §B R9–R12.
func TestClasses_EachNamesItsBookInBookOrder(t *testing.T) {
	want := map[string][]components.PageID{
		"mage":      {"witchlight", "far_hand", "levitate", "binding_glyph", "recall"},
		"archer":    {"trackers_eye", "brew", "call_the_hound"},
		"mercenary": {"pick_the_lock", "strike_a_deal", "take_a_contract"},
		"warrior":   {"heave", "hardened", "long_night"},
	}
	seen := 0
	for class, pages := range want {
		assert.Equal(t, pages, Classes[class].Book, class)
		for _, id := range pages {
			page, ok := systems.BookPageOf(string(id))
			require.True(t, ok, id)
			assert.Equal(t, class, page.Class, id)
			seen++
		}
	}
	assert.Len(t, systems.AllPageIDs(), seen, "the table holds the 14 pages and no others")
}

// A fresh run seats a fresh book: cooldowns are per run. FS-X2CMM §A R8.
func TestAddPlayer_SeatsAFreshBookEveryRun(t *testing.T) {
	first := unstartedRun(t)
	warrior := uuid.New()
	seat := types.CharacterInPlay{Name: "Wren", Class: "warrior", Level: 9}
	body, _ := first.EntityManager.GetEntity(first.AddPlayer(warrior, seat, ""))
	require.NoError(t, castPageSkill(first, warrior, "hardened"))
	require.NotEmpty(t, bookOf(t, body).Cooldowns)

	second := unstartedRun(t)
	again, _ := second.EntityManager.GetEntity(second.AddPlayer(warrior, seat, ""))
	assert.Empty(t, bookOf(t, again).Cooldowns, "every page ready")
	assert.Equal(t, Classes["warrior"].Book, bookOf(t, again).Pages)
}

// Climbing makes a once-per-floor page ready and keeps a once-per-delve page
// spent and every book cooldown running. FS-X2CMM §A R8.
func TestSettlePartyOnNewFloor_ResetsOncePerFloorPagesOnly(t *testing.T) {
	s := unstartedRun(t)
	_, delver := placeDelverAt(t, s, "mage", 20, 500, 500)
	book := bookOf(t, delver)
	// recall is once per floor; take_a_contract once per delve: the reset
	// reads each page's limit from the table, not from what is offered
	book.Spent[components.PageRecall] = true
	book.Spent[components.PageTakeAContract] = true
	book.Cooldowns[components.PageWitchlight] = components.BookCooldown{Remaining: 30, Total: 45}

	s.settlePartyOnNewFloor(s.EntityManager.GetAllEntities(), 2, true)

	assert.False(t, book.Spent[components.PageRecall], "once per floor is ready again")
	assert.True(t, book.Spent[components.PageTakeAContract], "once per delve stays spent")
	assert.Equal(t, 30.0, book.Cooldowns[components.PageWitchlight].Remaining, "book cooldowns run across floors")
}

// A return to a kept floor ends a cast in progress, as a new floor does, with
// the body where it stood: no move, so no cast break can have ended it.
// FS-X2CMM §D R18, FS-2A6D8 §E R26.
func TestSettlePartyOnNewFloor_EndsACastOnEveryArrival(t *testing.T) {
	for _, firstArrival := range []bool{true, false} {
		s := unstartedRun(t)
		_, delver := placeDelverAt(t, s, "mage", 20, 500, 500)
		book := bookOf(t, delver)
		book.Casting = &components.BookCasting{Page: components.PageWitchlight, Total: 1, FromX: 500, FromY: 500, HealthBeforeCombat: 100}

		s.settlePartyOnNewFloor(s.EntityManager.GetAllEntities(), 2, firstArrival)

		assert.Nil(t, book.Casting, "first arrival %v: the cast ended", firstArrival)
		at := transformOf(t, delver)
		assert.Equal(t, [2]float64{500, 500}, [2]float64{at.X, at.Y}, "first arrival %v: the body unmoved", firstArrival)
	}
}

func setResource(delver *ecs.Entity, current int) {
	rc, _ := delver.GetComponent(ecs.ComponentTypeResource)
	rc.(*components.ResourceComponent).Current = current
}

func unstartedHub(t *testing.T) *Session {
	t.Helper()
	return newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, HubBounds())
}

func unstartedField(t *testing.T) *Session {
	t.Helper()
	return newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(GentleMeadows()))
}
