package quest

import (
	"sync"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-JSMBB §B R10–R14; Edge States (several quests or objectives collecting
// from one kill, in order, a kill at turn-in). I-JSMBB-2.

const meadows = "gentle_meadows"

// collectQuests are the quests the collect roll is tried on, every one from
// the warden: five hides; two tusks; a hunt for both from one boar; five
// hides and a wolf; and steps: a ghoul, then three hides.
func collectQuests() *Catalogue {
	hide := QuestItem{ID: "boar_hide", Name: "Boar Hide", Description: "A boar's hide.", Icon: "hide"}
	tusk := QuestItem{ID: "tusk", Name: "Boar Tusk", Description: "A boar's tusk.", Icon: "generic"}
	collect := func(item QuestItem, count int) Objective {
		return Objective{
			Kind: facts.KindMonsterKilled, Filter: map[string]string{facts.AttrMonster: "boar", facts.AttrPlace: meadows},
			Count: count, Label: item.Name, Collects: item.ID, Chance: 0.6, Source: "Dropped by boars in the Gentle Meadows.",
		}
	}
	kill := func(monster string, count int) Objective {
		return Objective{Kind: facts.KindMonsterKilled, Filter: map[string]string{facts.AttrMonster: monster}, Count: count, Label: "Kill"}
	}
	quest := func(id string, items []QuestItem, objectives ...Objective) Definition {
		return Definition{ID: id, Name: id, Giver: "warden", TurnIn: "warden", Objectives: objectives, QuestItems: items}
	}
	steps := quest("hide_steps", []QuestItem{hide}, kill("ghoul", 1), collect(hide, 3))
	steps.InOrder = true
	return newCatalogue([]Definition{
		quest("hides", []QuestItem{hide}, collect(hide, 5)),
		quest("tusks", []QuestItem{tusk}, collect(tusk, 2)),
		quest("hunt", []QuestItem{hide, tusk}, collect(hide, 5), collect(tusk, 2)),
		quest("hides_and_wolf", []QuestItem{hide}, collect(hide, 5), kill("wolf", 1)),
		steps,
	})
}

// scriptedRoll is a collect roll that answers its rolls in turn, the last
// again once they run out, and counts how many were taken.
type scriptedRoll struct {
	mu    sync.Mutex
	rolls []float64
	taken int
}

func (s *scriptedRoll) roll() float64 {
	s.mu.Lock()
	defer s.mu.Unlock()
	next := s.rolls[min(s.taken, len(s.rolls)-1)]
	s.taken++
	return next
}

func (s *scriptedRoll) count() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.taken
}

const (
	hit  = 0.0
	miss = 0.99
)

// newCollectRig is a quest rig over collectQuests whose collect roll answers
// rolls, in turn; its saver saves only when asked.
func newCollectRig(t *testing.T, rolls ...float64) (*questRig, *scriptedRoll) {
	t.Helper()
	rig := newQuestRig(t)
	rig.module.catalogue = collectQuests()
	rig.module.saveEvery = time.Hour
	script := &scriptedRoll{rolls: rolls}
	rig.module.collectRoll = script.roll
	rig.run(t)
	return rig, script
}

// boar is a boar killed in the Gentle Meadows, credited to the member and
// character.
func boar(memberID, characterID uuid.UUID) facts.Fact {
	return facts.Fact{Kind: facts.KindMonsterKilled, MemberID: memberID, CharacterID: characterID, Count: 1, Attributes: map[string]string{
		facts.AttrMonster: "boar", facts.AttrElite: "false", facts.AttrBoss: "false",
		facts.AttrChampion: "false", facts.AttrTopBoss: "false", facts.AttrPlace: meadows,
	}}
}

// The RED of the issue: a matching kill whose roll hits raises the collecting
// objective by one and sends its progress (R10, R13).
func TestConsumeFact_CollectRollHits_RaisedByOneAndSent(t *testing.T) {
	rig, script := newCollectRig(t, hit)
	rig.stored(StateInProgress, "hides", 0)
	rig.seat(t)

	rig.module.ConsumeFact(boar(rig.member, rig.character))

	assert.Equal(t, 1, script.count())
	progress, state := rig.heldProgress(t, "hides")
	assert.Equal(t, []int{1}, progress)
	assert.Equal(t, StateInProgress, state)
	assert.Equal(t, progressMessage{QuestID: "hides", Objective: 0, Progress: 1, State: "in_progress"}, rig.awaitProgress(t))
}

// A miss counts nothing, sends nothing and leaves nothing to save (R10).
func TestConsumeFact_CollectRollMisses_NothingMovesNothingSent(t *testing.T) {
	rig, script := newCollectRig(t, miss)
	rig.stored(StateInProgress, "hides", 2)
	rig.seat(t)

	rig.module.ConsumeFact(boar(rig.member, rig.character))

	assert.Equal(t, 1, script.count())
	progress, _ := rig.heldProgress(t, "hides")
	assert.Equal(t, []int{2}, progress)
	assert.True(t, rig.messenger.quiet())
	tracker, _ := rig.module.seats.trackerOf(rig.member, rig.character)
	tracker.mu.Lock()
	defer tracker.mu.Unlock()
	assert.NotContains(t, tracker.unsaved, "hides", "a miss leaves nothing to save")
}

// A roll hits when it falls below the collect chance: at the chance it
// misses, so a chance of 1 always hits and a roll is in [0, 1).
func TestConsumeFact_CollectRollAtTheChance_Misses(t *testing.T) {
	cases := []struct {
		roll float64
		want int
	}{
		{0.5999, 1},
		{0.6, 0},
		{0.61, 0},
	}
	for _, tc := range cases {
		rig, _ := newCollectRig(t, tc.roll)
		rig.stored(StateInProgress, "hides", 0)
		rig.seat(t)

		rig.module.ConsumeFact(boar(rig.member, rig.character))

		progress, _ := rig.heldProgress(t, "hides")
		assert.Equal(t, []int{tc.want}, progress, "roll %v", tc.roll)
	}
}

// A kill fact of count 3 rolls three times, each hit one more; the objective
// is sent once, at what the hits made it (R10).
func TestConsumeFact_CollectFactOfCountThree_RollsThreeTimes(t *testing.T) {
	rig, script := newCollectRig(t, hit, miss, hit)
	rig.stored(StateInProgress, "hides", 0)
	rig.seat(t)
	fact := boar(rig.member, rig.character)
	fact.Count = 3

	rig.module.ConsumeFact(fact)

	assert.Equal(t, 3, script.count())
	progress, _ := rig.heldProgress(t, "hides")
	assert.Equal(t, []int{2}, progress)
	assert.Equal(t, progressMessage{QuestID: "hides", Objective: 0, Progress: 2, State: "in_progress"}, rig.awaitProgress(t))
	assert.True(t, rig.messenger.quiet())
}

// Hits stop at the count: the roll that meets the objective is its last, the
// quest is ready to turn in and saved at once (R10, R13; FS-VHYYH R15, R34).
func TestConsumeFact_CollectHitMeetsTheCount_NoMoreRollsReadyAndSavedAtOnce(t *testing.T) {
	rig, script := newCollectRig(t, hit)
	rig.stored(StateInProgress, "hides", 4)
	rig.seat(t)
	fact := boar(rig.member, rig.character)
	fact.Count = 3

	rig.module.ConsumeFact(fact)

	assert.Equal(t, 1, script.count(), "a met objective takes no roll")
	progress, state := rig.heldProgress(t, "hides")
	assert.Equal(t, []int{5}, progress)
	assert.Equal(t, StateReady, state)
	assert.Equal(t, progressMessage{QuestID: "hides", Objective: 0, Progress: 5, State: "ready_to_turn_in"}, rig.awaitProgress(t))
	require.Eventually(t, func() bool {
		row, _ := rig.store.row(rig.character, "hides")
		return row.State == StateReady
	}, time.Second, time.Millisecond, "saved at once")
}

// Which collecting objectives take a roll (R10; Edge States): never a met
// one, nor one of a quest not in progress, nor a later step of a quest done
// in order; each that matches rolls apart, in one quest or several; a kill in
// another place rolls nothing.
func TestConsumeFact_CollectRolls_OnlyUnmetMatchingCurrentObjectives(t *testing.T) {
	type held struct {
		state    State
		quest    string
		progress []int
	}
	cases := []struct {
		name  string
		held  []held
		place string
		rolls int
		want  map[string][]int
	}{
		{
			name:  "a met collecting objective takes no roll; the quest's other one still counts",
			held:  []held{{StateInProgress, "hunt", []int{5, 0}}},
			rolls: 1,
			want:  map[string][]int{"hunt": {5, 1}},
		},
		{
			name:  "two collecting objectives of one quest each roll",
			held:  []held{{StateInProgress, "hunt", []int{0, 0}}},
			rolls: 2,
			want:  map[string][]int{"hunt": {1, 1}},
		},
		{
			name:  "collecting objectives of several quests each roll",
			held:  []held{{StateInProgress, "hides", []int{0}}, {StateInProgress, "tusks", []int{0}}},
			rolls: 2,
			want:  map[string][]int{"hides": {1}, "tusks": {1}},
		},
		{
			name:  "in order: a collecting step not yet current takes no roll",
			held:  []held{{StateInProgress, "hide_steps", []int{0, 0}}},
			rolls: 0,
			want:  map[string][]int{"hide_steps": {0, 0}},
		},
		{
			name:  "in order: the current collecting step rolls",
			held:  []held{{StateInProgress, "hide_steps", []int{1, 0}}},
			rolls: 1,
			want:  map[string][]int{"hide_steps": {1, 1}},
		},
		{
			name:  "a quest ready to turn in takes no roll",
			held:  []held{{StateReady, "hides", []int{5}}},
			rolls: 0,
			want:  map[string][]int{"hides": {5}},
		},
		{
			name:  "a boar killed on the Wayfarers' Road rolls nothing",
			held:  []held{{StateInProgress, "hides", []int{0}}},
			place: "wayfarers_road",
			rolls: 0,
			want:  map[string][]int{"hides": {0}},
		},
		{
			name:  "a boar killed in the Spire rolls nothing",
			held:  []held{{StateInProgress, "hides", []int{0}}},
			place: facts.PlaceSpire,
			rolls: 0,
			want:  map[string][]int{"hides": {0}},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rig, script := newCollectRig(t, hit)
			for _, h := range tc.held {
				rig.stored(h.state, h.quest, h.progress...)
			}
			rig.seat(t)
			fact := boar(rig.member, rig.character)
			if tc.place != "" {
				fact.Attributes[facts.AttrPlace] = tc.place
			}

			rig.module.ConsumeFact(fact)

			assert.Equal(t, tc.rolls, script.count(), "rolls taken")
			for quest, want := range tc.want {
				progress, _ := rig.heldProgress(t, quest)
				assert.Equal(t, want, progress, quest)
			}
		})
	}
}

// A kill objective that collects nothing never rolls: it counts the fact's
// count as before, beside a collecting objective of the same quest.
func TestConsumeFact_NonCollectingObjective_NeverRolls(t *testing.T) {
	rig, script := newCollectRig(t, miss)
	rig.stored(StateInProgress, "hides_and_wolf", 0, 0)
	rig.seat(t)
	wolf := boar(rig.member, rig.character)
	wolf.Attributes[facts.AttrMonster] = "wolf"

	rig.module.ConsumeFact(wolf)

	assert.Equal(t, 0, script.count())
	progress, _ := rig.heldProgress(t, "hides_and_wolf")
	assert.Equal(t, []int{0, 1}, progress)
}

// seatAnother seats a second member, as a second character holding questID
// in progress at progress, in the rig's module, and drains their quest list.
func (r *questRig) seatAnother(t *testing.T, questID string, progress ...int) (memberID, characterID uuid.UUID) {
	t.Helper()
	memberID, characterID = uuid.New(), uuid.New()
	r.game.mu.Lock()
	r.game.level[characterID] = 1
	r.game.mu.Unlock()
	r.store.put(StoredQuest{CharacterID: characterID, MemberID: memberID, QuestID: questID, State: StateInProgress, Progress: progress, Completion: 1})
	r.module.Seated(seatCtx(), memberID, characterID)
	message, ok := r.messenger.await()
	require.True(t, ok)
	require.Equal(t, memberID, message.memberID)
	require.Equal(t, string(constants.ActionQuestList), message.action)
	require.Eventually(t, func() bool { return !r.module.guards.busy(memberID) }, time.Second, time.Millisecond)
	return memberID, characterID
}

// The roll is each credited character's own (R11): a run kill is credited to
// both delvers holding the quest, one fact each, and each rolls apart: one's
// hit is not the other's. A field kill is credited to the killer alone
// (game's TestKillFacts_Field_OnlyTheKillerGetsAFact), so only the killer
// rolls.
func TestConsumeFact_CollectRoll_EachCreditedCharacterRollsApart(t *testing.T) {
	t.Run("a run kill credited to two", func(t *testing.T) {
		rig, script := newCollectRig(t, hit, miss)
		rig.stored(StateInProgress, "hides", 0)
		rig.seat(t)
		other, otherCharacter := rig.seatAnother(t, "hides", 0)

		rig.module.ConsumeFact(boar(rig.member, rig.character))
		rig.module.ConsumeFact(boar(other, otherCharacter))

		assert.Equal(t, 2, script.count())
		progress, _ := rig.heldProgress(t, "hides")
		assert.Equal(t, []int{1}, progress, "the first rolled a hit")
		tracker, ok := rig.module.seats.trackerOf(other, otherCharacter)
		require.True(t, ok)
		held, _ := tracker.stateOf("hides")
		assert.Equal(t, []int{0}, held.progress, "the second rolled a miss of their own")
		message, ok := rig.messenger.await()
		require.True(t, ok)
		assert.Equal(t, rig.member, message.memberID, "only the one who hit is sent progress")
		assert.True(t, rig.messenger.quiet())
	})
	t.Run("a field kill credited to the killer alone", func(t *testing.T) {
		rig, script := newCollectRig(t, hit)
		rig.stored(StateInProgress, "hides", 0)
		rig.seat(t)
		other, otherCharacter := rig.seatAnother(t, "hides", 0)

		rig.module.ConsumeFact(boar(rig.member, rig.character))

		assert.Equal(t, 1, script.count())
		tracker, ok := rig.module.seats.trackerOf(other, otherCharacter)
		require.True(t, ok)
		held, _ := tracker.stateOf("hides")
		assert.Equal(t, []int{0}, held.progress)
	})
}

// A turn-in with fewer collected than the count is refused not_ready, and
// nothing is given: it is judged on the server's progress alone (R14).
func TestTurnIn_FewerCollectedThanTheCount_RefusedNotReady(t *testing.T) {
	rig, _ := newCollectRig(t, hit)
	rig.stored(StateInProgress, "hides", 4)
	rig.seat(t)

	assert.Equal(t, ReasonNotReady, reasonOf(rig.turnIn("hides")))
	grants, credits, experience := rig.payers.calls()
	assert.Empty(t, grants)
	assert.Empty(t, credits)
	assert.Empty(t, experience)
	assert.Equal(t, StateInProgress, rig.storedState("hides"))
}

// The module's own collect roll answers in [0, 1) and is safe to call from
// several world loops at once (run under -race).
func TestNewModule_CollectRoll_InRangeAndSafeAcrossLoops(t *testing.T) {
	module := NewModule(collectQuests(), newFakeStore(), Payers{})
	require.NotNil(t, module.collectRoll)
	var wg sync.WaitGroup
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for range 1000 {
				roll := module.collectRoll()
				if roll < 0 || roll >= 1 {
					t.Errorf("roll %v outside [0, 1)", roll)
					return
				}
			}
		}()
	}
	wg.Wait()
}
