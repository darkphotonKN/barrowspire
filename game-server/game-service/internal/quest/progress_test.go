package quest

import (
	"context"
	"encoding/json"
	"sync"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §B R15–R17; §C R23; §D R29; §E R32–R35, R37. I-VHYYH-5.

// killQuests are the quests counting is tried on, every one from the warden:
// ten bone archers; three elites; a boss and a top boss; two ghouls and five
// of anything at once; fifteen of anything in the Spire; floor 3's boss;
// floor 1 passed; one escape.
func killQuests() *Catalogue {
	kill := func(count int, filter map[string]string) Objective {
		return Objective{Kind: facts.KindMonsterKilled, Filter: filter, Count: count, Label: "Kill"}
	}
	quest := func(id string, objectives ...Objective) Definition {
		return Definition{ID: id, Name: id, Giver: "warden", TurnIn: "warden", Objectives: objectives}
	}
	return newCatalogue([]Definition{
		quest("bones", kill(10, map[string]string{facts.AttrMonster: "bone_archer"})),
		quest("elites", kill(3, map[string]string{facts.AttrElite: "true"})),
		quest("bosses", kill(1, map[string]string{facts.AttrBoss: "true"}), kill(1, map[string]string{facts.AttrTopBoss: "true"})),
		quest("pair", kill(2, map[string]string{facts.AttrMonster: "ghoul"}), kill(5, map[string]string{})),
		quest("spire", kill(15, map[string]string{facts.AttrPlace: facts.PlaceSpire})),
		quest("floor_boss", kill(1, map[string]string{facts.AttrBoss: "true", facts.AttrFloor: "3"})),
		quest("first_floor", Objective{Kind: facts.KindFloorPassed, Filter: map[string]string{facts.AttrFloor: "1"}, Count: 1, Label: "Pass"}),
		quest("escape", Objective{Kind: facts.KindRunEscaped, Filter: map[string]string{}, Count: 1, Label: "Escape"}),
		steps(),
	})
}

// steps is a quest done in order (owner, 2026-12-11, at the browser check):
// two ghouls, then a boss, then three of anything.
func steps() Definition {
	return Definition{ID: "steps", Name: "steps", Giver: "warden", TurnIn: "warden", InOrder: true, Objectives: []Objective{
		{Kind: facts.KindMonsterKilled, Filter: map[string]string{facts.AttrMonster: "ghoul"}, Count: 2, Label: "Ghouls"},
		{Kind: facts.KindMonsterKilled, Filter: map[string]string{facts.AttrBoss: "true"}, Count: 1, Label: "Boss"},
		{Kind: facts.KindMonsterKilled, Filter: map[string]string{}, Count: 3, Label: "Anything"},
	}}
}

// newKillRig is a quest rig over killQuests whose saver runs, saving only
// when asked: its periodic interval is longer than any test.
func newKillRig(t *testing.T) *questRig {
	t.Helper()
	rig := newQuestRig(t)
	rig.module.catalogue = killQuests()
	rig.module.saveEvery = time.Hour
	rig.run(t)
	return rig
}

// run runs the module's saver until the test ends.
func (r *questRig) run(t *testing.T) {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		defer close(done)
		r.module.Run(ctx)
	}()
	t.Cleanup(func() {
		cancel()
		<-done
	})
}

// kill is a monster_killed fact in a run, credited to the rig's member and
// character.
func (r *questRig) kill(monster string, flags ...string) facts.Fact {
	attributes := map[string]string{
		facts.AttrMonster: monster, facts.AttrElite: "false", facts.AttrBoss: "false",
		facts.AttrChampion: "false", facts.AttrTopBoss: "false", facts.AttrPlace: facts.PlaceSpire,
		facts.AttrFloor: "1",
	}
	for _, flag := range flags {
		attributes[flag] = "true"
	}
	return facts.Fact{Kind: facts.KindMonsterKilled, MemberID: r.member, CharacterID: r.character, Attributes: attributes, Count: 1}
}

// passed is a floor_passed fact for floor, credited to the rig's member and
// character.
func (r *questRig) passed(floor string) facts.Fact {
	return facts.Fact{Kind: facts.KindFloorPassed, MemberID: r.member, CharacterID: r.character, Attributes: map[string]string{facts.AttrFloor: floor}, Count: 1}
}

// progressOf is a quest_progress payload read back.
type progressMessage struct {
	QuestID   string
	Objective int
	Progress  int
	State     string
}

// awaitProgress is the next message sent, which must be a quest_progress.
func (r *questRig) awaitProgress(t *testing.T) progressMessage {
	t.Helper()
	message, ok := r.messenger.await()
	require.True(t, ok, "a quest_progress is sent")
	require.Equal(t, r.member, message.memberID)
	require.Equal(t, string(constants.ActionQuestProgress), message.action)
	return progressMessage{
		QuestID:   message.payload["quest_id"].(string),
		Objective: message.payload["objective"].(int),
		Progress:  message.payload["progress"].(int),
		State:     message.payload["state"].(string),
	}
}

// heldProgress is the tracker's progress and state of a quest.
func (r *questRig) heldProgress(t *testing.T, questID string) ([]int, State) {
	t.Helper()
	tracker, ok := r.module.seats.trackerOf(r.member, r.character)
	require.True(t, ok, "the member has a tracker")
	held, ok := tracker.stateOf(questID)
	require.True(t, ok, "the tracker holds %s", questID)
	return held.progress, held.state
}

// The RED of the issue: a held kill quest at 9 of 10, one matching fact: the
// quest is ready to turn in, the client is told on the consuming call, and
// it is saved at once, not at the interval (R15, R23, R29, R34).
func TestConsumeFact_MeetsTheLastObjective_ReadyToldAndSavedAtOnce(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "bones", 9)
	rig.seat(t)

	rig.module.ConsumeFact(rig.kill("bone_archer"))

	progress, state := rig.heldProgress(t, "bones")
	assert.Equal(t, []int{10}, progress)
	assert.Equal(t, StateReady, state)
	select {
	case message := <-rig.messenger.messages:
		assert.Equal(t, string(constants.ActionQuestProgress), message.action)
		assert.Equal(t, map[string]interface{}{"quest_id": "bones", "objective": 0, "progress": 10, "state": "ready_to_turn_in"}, message.payload)
	default:
		t.Fatal("quest_progress is sent before ConsumeFact returns")
	}
	require.Eventually(t, func() bool {
		row, _ := rig.store.row(rig.character, "bones")
		return row.State == StateReady
	}, time.Second, time.Millisecond, "saved at once")
	row, _ := rig.store.row(rig.character, "bones")
	assert.Equal(t, []int{10}, row.Progress)
}

// Which kills advance which objective (R15, R16): the kind must be the
// objective's and every filter attribute equal the fact's; a flag filter
// matches only kills carrying the flag.
func TestConsumeFact_Matching_OnlyKindAndEveryFilterAttribute(t *testing.T) {
	type held struct {
		quest    string
		progress []int
	}
	cases := []struct {
		name string
		held []held
		fact func(r *questRig) facts.Fact
		want map[string][]int
	}{
		{
			name: "the named monster advances",
			held: []held{{"bones", []int{0}}},
			fact: func(r *questRig) facts.Fact { return r.kill("bone_archer") },
			want: map[string][]int{"bones": {1}},
		},
		{
			name: "another monster advances nothing",
			held: []held{{"bones", []int{0}}},
			fact: func(r *questRig) facts.Fact { return r.kill("ghoul") },
			want: map[string][]int{"bones": {0}},
		},
		{
			name: "another kind advances nothing",
			held: []held{{"bones", []int{0}}, {"elites", []int{0}}},
			fact: func(r *questRig) facts.Fact {
				return facts.Fact{Kind: facts.KindRunEscaped, MemberID: r.member, CharacterID: r.character, Attributes: map[string]string{}, Count: 1}
			},
			want: map[string][]int{"bones": {0}, "elites": {0}},
		},
		{
			name: "an elite filter takes no ordinary kill",
			held: []held{{"elites", []int{0}}},
			fact: func(r *questRig) facts.Fact { return r.kill("ghoul") },
			want: map[string][]int{"elites": {0}},
		},
		{
			name: "an elite filter takes an elite of any monster",
			held: []held{{"elites", []int{0}}},
			fact: func(r *questRig) facts.Fact { return r.kill("ghoul", facts.AttrElite) },
			want: map[string][]int{"elites": {1}},
		},
		{
			name: "a champion is no elite",
			held: []held{{"elites", []int{0}}},
			fact: func(r *questRig) facts.Fact { return r.kill("ghoul", facts.AttrChampion) },
			want: map[string][]int{"elites": {0}},
		},
		{
			name: "a boss filter takes a boss, not as a top boss",
			held: []held{{"bosses", []int{0, 0}}},
			fact: func(r *questRig) facts.Fact { return r.kill("lich", facts.AttrBoss) },
			want: map[string][]int{"bosses": {1, 0}},
		},
		{
			name: "a top boss filter takes a top boss",
			held: []held{{"bosses", []int{0, 0}}},
			fact: func(r *questRig) facts.Fact { return r.kill("lich", facts.AttrTopBoss) },
			want: map[string][]int{"bosses": {0, 1}},
		},
		{
			name: "a kill that is both meets both",
			held: []held{{"bosses", []int{0, 0}}},
			fact: func(r *questRig) facts.Fact { return r.kill("lich", facts.AttrBoss, facts.AttrTopBoss) },
			want: map[string][]int{"bosses": {1, 1}},
		},
		{
			name: "an empty filter takes any kill, beside a filtered objective of the same quest",
			held: []held{{"pair", []int{0, 0}}},
			fact: func(r *questRig) facts.Fact { return r.kill("ghoul") },
			want: map[string][]int{"pair": {1, 1}},
		},
		{
			name: "a place filter takes any monster killed there",
			held: []held{{"spire", []int{0}}},
			fact: func(r *questRig) facts.Fact { return r.kill("troll", facts.AttrBoss) },
			want: map[string][]int{"spire": {1}},
		},
		{
			name: "a Spire filter takes no field kill",
			held: []held{{"spire", []int{0}}},
			fact: func(r *questRig) facts.Fact {
				fact := r.kill("boar")
				fact.Attributes[facts.AttrPlace] = "gentle_meadows"
				return fact
			},
			want: map[string][]int{"spire": {0}},
		},
		{
			name: "a floor filter takes its floor's boss",
			held: []held{{"floor_boss", []int{0}}},
			fact: func(r *questRig) facts.Fact {
				fact := r.kill("troll", facts.AttrBoss)
				fact.Attributes[facts.AttrFloor] = "3"
				return fact
			},
			want: map[string][]int{"floor_boss": {1}},
		},
		{
			name: "a floor filter takes no boss of another floor",
			held: []held{{"floor_boss", []int{0}}},
			fact: func(r *questRig) facts.Fact {
				fact := r.kill("troll", facts.AttrBoss)
				fact.Attributes[facts.AttrFloor] = "2"
				return fact
			},
			want: map[string][]int{"floor_boss": {0}},
		},
		{
			name: "a floor passed advances its floor's objective",
			held: []held{{"first_floor", []int{0}}},
			fact: func(r *questRig) facts.Fact { return r.passed("1") },
			want: map[string][]int{"first_floor": {1}},
		},
		{
			name: "another floor passed advances nothing",
			held: []held{{"first_floor", []int{0}}},
			fact: func(r *questRig) facts.Fact { return r.passed("2") },
			want: map[string][]int{"first_floor": {0}},
		},
		{
			name: "one kill counts toward every quest it matches",
			held: []held{{"bones", []int{4}}, {"pair", []int{0, 0}}},
			fact: func(r *questRig) facts.Fact { return r.kill("bone_archer") },
			want: map[string][]int{"bones": {5}, "pair": {0, 1}},
		},
		{
			name: "an escape advances an escape objective",
			held: []held{{"escape", []int{0}}},
			fact: func(r *questRig) facts.Fact {
				return facts.Fact{Kind: facts.KindRunEscaped, MemberID: r.member, CharacterID: r.character, Attributes: map[string]string{}, Count: 1}
			},
			want: map[string][]int{"escape": {1}},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rig := newKillRig(t)
			for _, h := range tc.held {
				rig.stored(StateInProgress, h.quest, h.progress...)
			}
			rig.seat(t)

			rig.module.ConsumeFact(tc.fact(rig))

			for quest, want := range tc.want {
				progress, _ := rig.heldProgress(t, quest)
				assert.Equal(t, want, progress, quest)
			}
		})
	}
}

// Progress stops at the count: a met objective takes no more, and a count
// larger than what is left fills it and no further (R15).
func TestConsumeFact_AtTheCount_StopsThere(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "pair", 2, 3)
	rig.stored(StateInProgress, "bones", 8)
	rig.seat(t)

	rig.module.ConsumeFact(rig.kill("ghoul"))
	progress, state := rig.heldProgress(t, "pair")
	assert.Equal(t, []int{2, 4}, progress, "the met ghoul objective stays at 2")
	assert.Equal(t, StateInProgress, state)
	assert.Equal(t, progressMessage{QuestID: "pair", Objective: 1, Progress: 4, State: "in_progress"}, rig.awaitProgress(t),
		"only the objective that moved is sent")

	five := rig.kill("bone_archer")
	five.Count = 5
	rig.module.ConsumeFact(five)
	progress, state = rig.heldProgress(t, "bones")
	assert.Equal(t, []int{10}, progress)
	assert.Equal(t, StateReady, state)
	assert.Equal(t, progressMessage{QuestID: "bones", Objective: 0, Progress: 10, State: "ready_to_turn_in"}, rig.awaitProgress(t))
}

// A quest's objectives all count at once, in no order; it is ready only when
// the last is met, whichever that is (R16, R23).
func TestConsumeFact_ObjectivesInAnyOrder_ReadyOnTheLast(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "bosses", 0, 0)
	rig.seat(t)

	rig.module.ConsumeFact(rig.kill("lich", facts.AttrTopBoss))
	assert.Equal(t, progressMessage{QuestID: "bosses", Objective: 1, Progress: 1, State: "in_progress"}, rig.awaitProgress(t))

	rig.module.ConsumeFact(rig.kill("lich", facts.AttrBoss))
	assert.Equal(t, progressMessage{QuestID: "bosses", Objective: 0, Progress: 1, State: "ready_to_turn_in"}, rig.awaitProgress(t))
	_, state := rig.heldProgress(t, "bosses")
	assert.Equal(t, StateReady, state)
}

// A quest done in order counts its first objective not yet met and no other:
// a later step's fact counts nothing until the steps before it are met, a
// fact that meets a step spills nothing into the next, and the quest is ready
// on the last step (owner, 2026-12-11, at the browser check).
func TestConsumeFact_InOrder_OnlyTheCurrentStepCounts(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "steps", 0, 0, 0)
	rig.seat(t)

	rig.module.ConsumeFact(rig.kill("lich", facts.AttrBoss))
	progress, _ := rig.heldProgress(t, "steps")
	assert.Equal(t, []int{0, 0, 0}, progress, "the boss is the second step: not yet")

	three := rig.kill("ghoul")
	three.Count = 3
	rig.module.ConsumeFact(three)
	assert.Equal(t, progressMessage{QuestID: "steps", Objective: 0, Progress: 2, State: "in_progress"}, rig.awaitProgress(t))
	progress, _ = rig.heldProgress(t, "steps")
	assert.Equal(t, []int{2, 0, 0}, progress, "the third ghoul spills into no later step")

	rig.module.ConsumeFact(rig.kill("ghoul", facts.AttrBoss))
	assert.Equal(t, progressMessage{QuestID: "steps", Objective: 1, Progress: 1, State: "in_progress"}, rig.awaitProgress(t))
	progress, _ = rig.heldProgress(t, "steps")
	assert.Equal(t, []int{2, 1, 0}, progress, "one boss meets the second step alone, not the third too")

	many := rig.kill("ghoul")
	many.Count = 3
	rig.module.ConsumeFact(many)
	assert.Equal(t, progressMessage{QuestID: "steps", Objective: 2, Progress: 3, State: "ready_to_turn_in"}, rig.awaitProgress(t))
}

// A quest ready, paying out or done counts nothing more, and is not sent.
func TestConsumeFact_QuestNotInProgress_NothingCounted(t *testing.T) {
	for _, state := range []State{StateReady, StatePayingOut, StateDone} {
		t.Run(string(state), func(t *testing.T) {
			rig := newKillRig(t)
			rig.stored(state, "pair", 2, 4)
			rig.seat(t)

			rig.module.ConsumeFact(rig.kill("ghoul"))

			progress, _ := rig.heldProgress(t, "pair")
			assert.Equal(t, []int{2, 4}, progress)
			assert.True(t, rig.messenger.quiet())
		})
	}
}

// A fact counts nothing for a member with no tracker here, for another
// character than the tracker's, toward a void quest, or with no count (R37,
// R9).
func TestConsumeFact_NoTrackerOrNotTheTrackersCharacter_NothingCounted(t *testing.T) {
	t.Run("never seated", func(t *testing.T) {
		rig := newKillRig(t)
		rig.stored(StateInProgress, "bones", 0)

		rig.module.ConsumeFact(rig.kill("bone_archer"))

		assert.True(t, rig.messenger.quiet())
	})
	t.Run("load failed", func(t *testing.T) {
		rig := newKillRig(t)
		rig.stored(StateInProgress, "bones", 0)
		rig.store.loadErr = assert.AnError
		rig.seatSettled(t)

		rig.module.ConsumeFact(rig.kill("bone_archer"))

		assert.True(t, rig.messenger.quiet())
		require.NoError(t, rig.module.Flush(context.Background()))
		row, _ := rig.store.row(rig.character, "bones")
		assert.Equal(t, []int{0}, row.Progress)
	})
	t.Run("another character", func(t *testing.T) {
		rig := newKillRig(t)
		rig.stored(StateInProgress, "bones", 0)
		rig.seat(t)
		fact := rig.kill("bone_archer")
		fact.CharacterID = uuid.New()

		rig.module.ConsumeFact(fact)

		progress, _ := rig.heldProgress(t, "bones")
		assert.Equal(t, []int{0}, progress)
		assert.True(t, rig.messenger.quiet())
	})
	t.Run("void quest", func(t *testing.T) {
		rig := newKillRig(t)
		rig.stored(StateInProgress, "removed_from_the_game", 0)
		rig.seat(t)

		rig.module.ConsumeFact(rig.kill("bone_archer"))

		assert.True(t, rig.messenger.quiet())
	})
	t.Run("no count", func(t *testing.T) {
		rig := newKillRig(t)
		rig.stored(StateInProgress, "bones", 0)
		rig.seat(t)
		fact := rig.kill("bone_archer")
		fact.Count = 0

		rig.module.ConsumeFact(fact)

		assert.True(t, rig.messenger.quiet())
	})
}

// An objective advanced short of its count is sent at once but not saved
// at once: it waits for the interval (R29, R34).
func TestConsumeFact_ObjectiveNotMet_SentNowSavedLater(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)

	rig.module.ConsumeFact(rig.kill("bone_archer"))

	assert.Equal(t, progressMessage{QuestID: "bones", Objective: 0, Progress: 1, State: "in_progress"}, rig.awaitProgress(t))
	time.Sleep(50 * time.Millisecond)
	row, _ := rig.store.row(rig.character, "bones")
	assert.Equal(t, []int{0}, row.Progress, "not saved before the interval")
}

// The quest_progress payload on the wire, as the client reads it (R29).
func TestAdvance_Payload_WireShape(t *testing.T) {
	encoded, err := json.Marshal(advance{questID: "thin_the_dead", objective: 0, progress: 7, state: StateInProgress}.payload())
	require.NoError(t, err)
	assert.JSONEq(t, `{"quest_id":"thin_the_dead","objective":0,"progress":7,"state":"in_progress"}`, string(encoded))
}

// Progress is kept when the delver dies (R17): a death is no fact and no
// release, and the seat home in the hub after it loads what was counted.
func TestSeated_HomeAfterADeath_ProgressKept(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	for range 3 {
		rig.module.ConsumeFact(rig.kill("bone_archer"))
		rig.awaitProgress(t)
	}

	// the delver dies; the run sends them home: a seat in the hub
	list := rig.seat(t)

	assert.Equal(t, []HeldQuest{{QuestID: "bones", State: StateInProgress, Progress: []int{3}}}, list.Held)
	row, _ := rig.store.row(rig.character, "bones")
	assert.Equal(t, []int{3}, row.Progress, "saved before the seat's load")
}

// Every quest_progress carries all four fields, its state always one the
// client accepts, whether the fact changed the state or not: the client
// drops one without them (R29).
func TestConsumeFact_EveryProgressMessage_CarriesAllFourFields(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "pair", 1, 3)
	rig.seat(t)

	rig.module.ConsumeFact(rig.kill("ghoul")) // both advance; ghoul met, quest still in progress
	rig.module.ConsumeFact(rig.kill("troll")) // the last objective met: ready

	for range 3 {
		message, ok := rig.messenger.await()
		require.True(t, ok)
		require.Equal(t, string(constants.ActionQuestProgress), message.action)
		assert.Len(t, message.payload, 4)
		assert.IsType(t, "", message.payload["quest_id"])
		assert.IsType(t, 0, message.payload["objective"])
		assert.IsType(t, 0, message.payload["progress"])
		assert.Contains(t, []string{"in_progress", "ready_to_turn_in", "paying_out"}, message.payload["state"])
	}
	assert.True(t, rig.messenger.quiet())
}

// gatedMessenger is fakeMessenger whose next quest_list send waits at a gate,
// as a push that is slow to queue would: entered closes when it is there.
type gatedMessenger struct {
	*fakeMessenger
	mu      sync.Mutex
	gate    chan struct{}
	entered chan struct{}
}

func (m *gatedMessenger) SendToMember(memberID uuid.UUID, action string, payload map[string]interface{}) error {
	m.mu.Lock()
	gate, entered := m.gate, m.entered
	if action == string(constants.ActionQuestList) {
		m.gate = nil
	}
	m.mu.Unlock()
	if gate != nil && action == string(constants.ActionQuestList) {
		close(entered)
		<-gate
	}
	return m.fakeMessenger.SendToMember(memberID, action, payload)
}

// A quest list built before an advance is never delivered after it: the list
// is queued under the tracker's lock, so an advance counted meanwhile waits
// and follows it (R28, R29). The client applies messages in order, so the
// last it sees is the newest.
func TestSendList_AdvanceWhileTheListIsQueued_ListFirst(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	gate := make(chan struct{})
	gated := &gatedMessenger{fakeMessenger: rig.messenger, gate: gate, entered: make(chan struct{})}
	rig.module.Bind(rig.game, gated)
	tracker := rig.module.seats.byMemberTracker(rig.member)

	listed := make(chan struct{})
	go func() {
		rig.module.sendList(rig.member, tracker)
		close(listed)
	}()
	<-gated.entered
	counted := make(chan struct{})
	go func() {
		rig.module.ConsumeFact(rig.kill("bone_archer"))
		close(counted)
	}()
	select {
	case <-counted:
		t.Fatal("the advance was counted and sent while the older list was still being queued")
	case <-time.After(50 * time.Millisecond):
	}

	close(gate)
	<-listed
	<-counted

	list := rig.awaitList(t)
	assert.Equal(t, []int{0}, list.Held[0].Progress, "the list from before the kill")
	progress := rig.awaitProgress(t)
	assert.Equal(t, 1, progress.Progress, "the advance after it")
}

// ---- counting stops at the rollover: FS-S7HGK §Change X7, X8; ADR-0128
// Decision 1. I-S7HGK-12 ----

// The RED of the issue: a held board quest whose board period has ended
// counts nothing, even before it is withdrawn; one of the current period
// counts, a weekly one of the current week counts through a daily rollover,
// and a quest that is no board quest counts whatever its completion number
// (X7, X8).
func TestCountLocked_BoardQuestOfAnEndedPeriod_CountsNothing(t *testing.T) {
	kill := func(id string) Definition { return boardQuest(id, facts.KindMonsterKilled, 1, 4) }
	weekly := func(id string) Definition { return weeklyBoardQuest(id, facts.KindMonsterKilled, 1, 4) }
	catalogue := newCatalogue([]Definition{
		kill("yesterday"), kill("today"), weekly("last_week"), weekly("this_week"),
		{ID: "warden_task", Name: "x", Giver: "warden", TurnIn: "warden", Objectives: []Objective{{Kind: facts.KindMonsterKilled, Filter: map[string]string{}, Count: 1, Label: "Kill"}}},
	})
	now := boardPeriodsNow{daily: 20434, weekly: 2970}
	held := func(id string, completion int) StoredQuest {
		return StoredQuest{QuestID: id, State: StateInProgress, Progress: []int{0}, Completion: completion, AcceptanceID: uuid.New()}
	}
	tr := newTracker(uuid.New(), []StoredQuest{
		held("yesterday", now.daily-1), held("today", now.daily),
		held("last_week", now.weekly-1), held("this_week", now.weekly),
		held("warden_task", 1),
	})

	tr.mu.Lock()
	advances, met := tr.countLocked(catalogue, facts.Fact{Kind: facts.KindMonsterKilled, Attributes: map[string]string{}, Count: 1}, nil, now)
	tr.mu.Unlock()

	advanced := []string{}
	for _, a := range advances {
		advanced = append(advanced, a.questID)
	}
	assert.Equal(t, []string{"this_week", "today", "warden_task"}, advanced)
	assert.True(t, met)
	yesterday, _ := tr.stateOf("yesterday")
	assert.Equal(t, []int{0}, yesterday.progress)
	assert.Equal(t, StateInProgress, yesterday.state)
}

// A kill after 00:00 counts for no quest of the ended period, judged by the
// module's clock when the fact is counted, with nothing withdrawn yet (X8).
func TestConsumeFact_AfterTheRollover_EndedBoardQuestNotAdvanced(t *testing.T) {
	rig := newBoardRig(t)
	rig.seat(t)
	quest := rig.posted[0]
	require.NoError(t, rig.accept(quest))
	rig.awaitList(t)
	def, _ := rig.module.catalogue.Definition(quest)

	rig.clock.advance(12 * time.Hour) // midnight UTC+8: the next daily period
	require.Equal(t, rig.period+1, rig.module.periods.number(rig.clock.now()))
	rig.module.ConsumeFact(facts.Fact{Kind: def.Objectives[0].Kind, MemberID: rig.member, CharacterID: rig.character, Attributes: map[string]string{}, Count: 1})

	assert.True(t, rig.messenger.quiet(), "no progress sent")
	held, _ := rig.module.seats.byMemberTracker(rig.member).stateOf(quest)
	assert.Equal(t, []int{0}, held.progress)
}

// The board periods a fact is judged by are read under the tracker's lock,
// as the count is (review, 2026-12-12): read before it, a rollover push could
// save the tracker between the read and the count, and a quest of the ended
// period would then count after its rollover, unsaved, past the push's
// withdrawal (X8, X10).
func TestConsumeFact_ReadsTheClockUnderTheTrackersLock(t *testing.T) {
	rig := newBoardRig(t)
	rig.seat(t)
	quest := rig.posted[0]
	require.NoError(t, rig.accept(quest))
	rig.awaitList(t)
	def, _ := rig.module.catalogue.Definition(quest)
	tracker := rig.module.seats.byMemberTracker(rig.member)
	var reads, free int
	rig.module.now = func() time.Time {
		reads++
		if tracker.mu.TryLock() {
			tracker.mu.Unlock()
			free++
		}
		return rig.clock.now()
	}

	rig.module.ConsumeFact(facts.Fact{Kind: def.Objectives[0].Kind, MemberID: rig.member, CharacterID: rig.character, Attributes: map[string]string{}, Count: 1})

	require.NotZero(t, reads, "the clock is read")
	assert.Zero(t, free, "never with the tracker free")
	_, ok := rig.messenger.await()
	assert.True(t, ok, "counted")
}
