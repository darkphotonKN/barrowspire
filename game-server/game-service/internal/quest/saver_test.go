package quest

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §E R34, R35; §C R22. I-VHYYH-5.

// storedProgress is the stored progress of a quest; nil for no row.
func (r *questRig) storedProgress(questID string) []int {
	row, ok := r.store.row(r.character, questID)
	if !ok {
		return nil
	}
	return row.Progress
}

// awaitStored waits until the quest's stored progress is want.
func (r *questRig) awaitStored(t *testing.T, questID string, want []int, why string) {
	t.Helper()
	require.Eventually(t, func() bool { return assert.ObjectsAreEqual(want, r.storedProgress(questID)) }, time.Second, time.Millisecond, why)
}

// countBones counts n bone archer kills and drains their messages.
func (r *questRig) countBones(t *testing.T, n int) {
	t.Helper()
	for range n {
		r.module.ConsumeFact(r.kill("bone_archer"))
		r.awaitProgress(t)
	}
}

// Unsaved progress is saved within the interval, with no objective met
// (R34).
func TestRun_Periodic_SavesWithinTheInterval(t *testing.T) {
	rig := newQuestRig(t)
	rig.module.catalogue = killQuests()
	rig.module.saveEvery = 20 * time.Millisecond
	rig.run(t)
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)

	rig.countBones(t, 2)

	rig.awaitStored(t, "bones", []int{2}, "saved at the interval")
}

// A save that fails leaves the progress unsaved, and the next pass saves it.
func TestRun_SaveFails_SavedByALaterPass(t *testing.T) {
	rig := newQuestRig(t)
	rig.module.catalogue = killQuests()
	rig.module.saveEvery = 20 * time.Millisecond
	rig.store.saveErr = assert.AnError
	rig.run(t)
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	rig.countBones(t, 1)
	require.Eventually(t, func() bool {
		rig.store.mu.Lock()
		defer rig.store.mu.Unlock()
		return rig.store.saves >= 2
	}, time.Second, time.Millisecond)

	rig.store.mu.Lock()
	rig.store.saveErr = nil
	rig.store.mu.Unlock()

	rig.awaitStored(t, "bones", []int{1}, "saved once the store answers")
}

// A released member's unsaved progress is saved, though their tracker is
// gone from the seats (R34).
func TestReleased_UnsavedProgress_Saved(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	rig.countBones(t, 3)

	rig.module.Released(rig.member)

	rig.awaitStored(t, "bones", []int{3}, "saved after the release")
	assert.Empty(t, rig.module.saving.departedTrackers(uuid.Nil), "forgotten once saved")
}

// A member being handed to another pod has their progress saved at once,
// and the second pod loads what the first counted (R34).
func TestHandingOff_SavedAndTheNextPodLoadsIt(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	rig.countBones(t, 4)

	rig.module.HandingOff(rig.member)
	rig.awaitStored(t, "bones", []int{4}, "saved at the handoff")

	otherPod := NewModule(killQuests(), rig.store, Payers{})
	otherMessenger := &fakeMessenger{messages: make(chan sent, 8)}
	otherPod.Bind(rig.game, otherMessenger)
	otherPod.Seated(seatCtx(), rig.member, rig.character)
	message, ok := otherMessenger.await()
	require.True(t, ok)
	assert.Equal(t, []HeldQuest{{QuestID: "bones", State: StateInProgress, Progress: []int{4}}}, listOf(t, message.payload).Held)
}

// A seat reload after counts not yet saved keeps them, even when the save
// before the load fails (R34).
func TestSeated_UnsavedCountsBeforeTheSeat_Kept(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	rig.countBones(t, 3)
	rig.store.saveErr = assert.AnError

	list := rig.seat(t)

	assert.Equal(t, []HeldQuest{{QuestID: "bones", State: StateInProgress, Progress: []int{3}}}, list.Held)
	assert.Equal(t, []int{0}, rig.storedProgress("bones"), "the save failed")

	rig.store.mu.Lock()
	rig.store.saveErr = nil
	rig.store.mu.Unlock()
	require.NoError(t, rig.module.Flush(context.Background()))
	assert.Equal(t, []int{3}, rig.storedProgress("bones"), "still unsaved, saved by the next pass")
}

// A count landing between the seat's save and its read is kept: the read is
// merged into the tracker that counted it (R34).
func TestSeated_CountWhileLoading_Kept(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	var once sync.Once
	rig.store.onLoad = func() { once.Do(func() { rig.module.ConsumeFact(rig.kill("bone_archer")) }) }

	rig.module.Seated(seatCtx(), rig.member, rig.character)

	assert.Equal(t, progressMessage{QuestID: "bones", Objective: 0, Progress: 1, State: "in_progress"}, rig.awaitProgress(t))
	list := rig.awaitList(t)
	rig.awaitIdle(t)
	assert.Equal(t, []HeldQuest{{QuestID: "bones", State: StateInProgress, Progress: []int{1}}}, list.Held)
	require.NoError(t, rig.module.Flush(context.Background()))
	assert.Equal(t, []int{1}, rig.storedProgress("bones"))
}

// A tracker loaded behind another pod's saves takes the higher progress and
// the later state, and its own save lowers nothing (R35).
func TestSeated_StoredAheadOfTheTracker_HigherKept(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "pair", 1, 0)
	rig.seat(t)
	rig.module.ConsumeFact(rig.kill("ghoul"))
	rig.awaitProgress(t)
	rig.awaitProgress(t)
	// another pod saved further meanwhile
	rig.stored(StateInProgress, "pair", 0, 4)

	list := rig.seat(t)

	assert.Equal(t, []HeldQuest{{QuestID: "pair", State: StateInProgress, Progress: []int{2, 4}}}, list.Held)
	require.NoError(t, rig.module.Flush(context.Background()))
	assert.Equal(t, []int{2, 4}, rig.storedProgress("pair"))
}

// A seat as another character saves the first one's progress.
func TestSeated_AnotherCharacter_FirstOnesProgressSaved(t *testing.T) {
	rig := newKillRig(t)
	first := rig.character
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	rig.countBones(t, 2)

	second := uuid.New()
	rig.game.level[second] = 1
	rig.character = second
	rig.seat(t)

	require.Eventually(t, func() bool {
		row, _ := rig.store.row(first, "bones")
		return assert.ObjectsAreEqual([]int{2}, row.Progress)
	}, time.Second, time.Millisecond)
}

// A seat whose load fails still has the progress its tracker counted saved,
// and counts nothing more (R37).
func TestSeated_LoadFails_KeptTrackerStillSaved(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	rig.countBones(t, 2)
	rig.store.loadErr = assert.AnError

	rig.seatSettled(t)

	assert.Equal(t, []int{2}, rig.storedProgress("bones"))
	rig.module.ConsumeFact(rig.kill("bone_archer"))
	assert.True(t, rig.messenger.quiet(), "no tracker, nothing counted")
}

// Flush saves every unsaved tracker within its caller's deadline, and
// answers a failure (the shutdown's save).
func TestFlush_SavesEverythingUnsaved(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	rig.countBones(t, 1)

	rig.store.saveErr = assert.AnError
	assert.Error(t, rig.module.Flush(context.Background()))

	rig.store.saveErr = nil
	assert.NoError(t, rig.module.Flush(context.Background()))
	assert.Equal(t, []int{1}, rig.storedProgress("bones"))
}

// A save never brings back an abandoned quest: abandon drops its unsaved
// progress, and the save that follows writes nothing (R22, R35).
func TestAbandon_UnsavedProgress_SaveDoesNotBringItBack(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	rig.countBones(t, 5)

	require.NoError(t, rig.abandon("bones"))
	require.NoError(t, rig.module.Flush(context.Background()))

	assert.Nil(t, rig.storedProgress("bones"))
}

// A save in flight when the quest is abandoned and accepted again lands
// before them, never over the new acceptance: the commands wait for it, and
// the quest starts again from 0 (R21, R22, R35).
func TestAbandonThenAccept_WhileASaveIsInFlight_NewAcceptanceAtZero(t *testing.T) {
	rig := newKillRig(t)
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	rig.countBones(t, 5)
	rig.store.saveHold = make(chan struct{})

	flushed := make(chan error, 1)
	go func() { flushed <- rig.module.Flush(context.Background()) }()
	require.Eventually(t, func() bool { return !rig.module.seats.byMemberTracker(rig.member).hasUnsaved() }, time.Second, time.Millisecond,
		"the save has taken the progress")
	abandoned := make(chan error, 1)
	go func() { abandoned <- rig.abandon("bones") }()
	select {
	case err := <-abandoned:
		t.Fatalf("abandon did not wait for the save: %v", err)
	case <-time.After(50 * time.Millisecond):
	}

	close(rig.store.saveHold)
	require.NoError(t, <-flushed)
	require.NoError(t, <-abandoned)
	rig.awaitList(t)
	require.NoError(t, rig.accept("bones"))
	require.NoError(t, rig.module.Flush(context.Background()))

	assert.Equal(t, []int{0}, rig.storedProgress("bones"))
}

// A stale tracker, one departed whose save failed, saving after the quest
// was abandoned and accepted again from another seat (another pod), leaves
// the new acceptance at 0: a save raises a row only under the acceptance it
// counted for (R35).
func TestSave_StaleTrackerAfterAbandonAndAcceptAgain_NewAcceptanceUnraised(t *testing.T) {
	rig := newKillRig(t)
	rig.store.put(StoredQuest{CharacterID: rig.character, MemberID: rig.member, QuestID: "bones", State: StateInProgress, Progress: []int{0}, Completion: 1, AcceptanceID: uuid.New()})
	rig.seat(t)
	rig.countBones(t, 5)
	rig.store.saveErr = assert.AnError
	rig.module.Released(rig.member)
	require.Error(t, rig.module.Flush(context.Background()), "the departed tracker is not saved")

	// abandoned and accepted again elsewhere
	again := StoredQuest{CharacterID: rig.character, MemberID: rig.member, QuestID: "bones", State: StateInProgress, Progress: []int{0}, Completion: 1, AcceptanceID: uuid.New()}
	rig.store.mu.Lock()
	delete(rig.store.rows[rig.character], "bones")
	rig.store.saveErr = nil
	rig.store.mu.Unlock()
	rig.store.put(again)

	require.NoError(t, rig.module.Flush(context.Background()))

	assert.Equal(t, []int{0}, rig.storedProgress("bones"), "the old acceptance's count is not saved over the new one")
	assert.Empty(t, rig.module.saving.departedTrackers(uuid.Nil), "nothing of it is left to save")
}

// A seat that finds the quest stored under another acceptance takes it as
// stored: what this tracker counted for the old one is dropped, never merged
// into the new (R35).
func TestSeated_StoredUnderAnotherAcceptance_TakenAsStored(t *testing.T) {
	rig := newKillRig(t)
	rig.store.put(StoredQuest{CharacterID: rig.character, MemberID: rig.member, QuestID: "bones", State: StateInProgress, Progress: []int{0}, Completion: 1, AcceptanceID: uuid.New()})
	rig.seat(t)
	rig.countBones(t, 5)
	rig.store.saveErr = assert.AnError
	rig.store.put(StoredQuest{CharacterID: rig.character, MemberID: rig.member, QuestID: "bones", State: StateInProgress, Progress: []int{1}, Completion: 1, AcceptanceID: uuid.New()})

	list := rig.seat(t)

	assert.Equal(t, []HeldQuest{{QuestID: "bones", State: StateInProgress, Progress: []int{1}}}, list.Held)
	assert.False(t, rig.module.seats.byMemberTracker(rig.member).hasUnsaved())
}

// Many worlds counting for the member at once, beside accept and abandon and
// a running saver: no race (run with -race), no progress past the count,
// and what is saved is what was counted.
func TestConsumeFact_ManyWorldsAtOnceWithCommands_Consistent(t *testing.T) {
	rig := newQuestRig(t)
	rig.module.catalogue = killQuests()
	rig.module.saveEvery = time.Millisecond
	rig.messenger.messages = make(chan sent, 1<<16)
	rig.run(t)
	rig.stored(StateInProgress, "pair", 0, 0)
	rig.seat(t)

	const worlds, perWorld = 8, 50
	var wg sync.WaitGroup
	for range worlds {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for range perWorld {
				rig.module.ConsumeFact(rig.kill("ghoul"))
				rig.module.ConsumeFact(facts.Fact{Kind: facts.KindMonsterKilled, MemberID: rig.member, CharacterID: rig.character,
					Attributes: map[string]string{facts.AttrMonster: "bone_archer"}, Count: 1})
			}
		}()
	}
	wg.Add(1)
	go func() {
		defer wg.Done()
		for range 20 {
			_ = rig.accept("bones")
			_ = rig.abandon("bones")
		}
	}()
	wg.Wait()

	require.NoError(t, rig.module.Flush(context.Background()))
	progress, state := rig.heldProgress(t, "pair")
	assert.Equal(t, []int{2, 5}, progress)
	assert.Equal(t, StateReady, state)
	assert.Equal(t, []int{2, 5}, rig.storedProgress("pair"))
	row, _ := rig.store.row(rig.character, "pair")
	assert.Equal(t, StateReady, row.State)
	if held, ok := rig.module.seats.byMemberTracker(rig.member).stateOf("bones"); ok {
		assert.Equal(t, held.progress, rig.storedProgress("bones"), "a held bones quest is stored as counted")
	} else {
		assert.Nil(t, rig.storedProgress("bones"), "an abandoned one is not stored")
	}
}

// A departed tracker whose saves keep failing is given up by how long they
// have failed, departedGiveUp, never by how many passes tried: passes are
// woken by events too, and many in a few seconds of a database outage give
// nothing up.
func TestSaver_DepartedSavesFailing_GivenUpAfterTheTimeNotThePasses(t *testing.T) {
	rig := newQuestRig(t)
	rig.module.catalogue = killQuests()
	now := time.Unix(1_000_000, 0)
	rig.module.saving.now = func() time.Time { return now }
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	rig.countBones(t, 2)
	rig.store.saveErr = assert.AnError
	rig.module.Released(rig.member)

	for range 50 {
		require.Error(t, rig.module.Flush(context.Background()))
	}
	now = now.Add(departedGiveUp - time.Second)
	require.Error(t, rig.module.Flush(context.Background()))
	require.Len(t, rig.module.saving.departedTrackers(uuid.Nil), 1, "still tried: many passes, not yet the time")

	now = now.Add(time.Second)
	require.Error(t, rig.module.Flush(context.Background()))
	assert.Empty(t, rig.module.saving.departedTrackers(uuid.Nil), "given up once its saves have failed for departedGiveUp")
}

// A departed tracker whose save fails and then lands is forgotten, saved.
func TestSaver_DepartedSaveFailsThenLands_Saved(t *testing.T) {
	rig := newQuestRig(t)
	rig.module.catalogue = killQuests()
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	rig.countBones(t, 2)
	rig.store.saveErr = assert.AnError
	rig.module.Released(rig.member)
	require.Error(t, rig.module.Flush(context.Background()))

	rig.store.mu.Lock()
	rig.store.saveErr = nil
	rig.store.mu.Unlock()
	require.NoError(t, rig.module.Flush(context.Background()))

	assert.Equal(t, []int{2}, rig.storedProgress("bones"))
	assert.Empty(t, rig.module.saving.departedTrackers(uuid.Nil))
}

// Run's passes run within its context: shutdown stops a pass waiting on a
// save at once, rather than when the save times out, so Flush is next (R34).
func TestRun_Shutdown_StopsAPassInFlight(t *testing.T) {
	rig := newQuestRig(t)
	rig.module.catalogue = killQuests()
	rig.module.saveEvery = time.Hour
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	rig.store.saveHold = make(chan struct{})
	defer close(rig.store.saveHold)
	ctx, cancel := context.WithCancel(context.Background())
	stopped := make(chan struct{})
	go func() {
		rig.module.Run(ctx)
		close(stopped)
	}()
	rig.countBones(t, 1)
	rig.module.saving.signal()
	tracker := rig.module.seats.byMemberTracker(rig.member)
	require.Eventually(t, func() bool { return !tracker.hasUnsaved() }, time.Second, time.Millisecond, "a pass is saving")

	cancel()

	select {
	case <-stopped:
	case <-time.After(time.Second):
		t.Fatal("the pass went on after shutdown")
	}
	assert.True(t, tracker.hasUnsaved(), "what the stopped save carried is left for Flush")
}

// A failed save settled after another pass or a Flush saved and forgot the
// same departed tracker does not bring it back.
func TestSaver_FailureSettledAfterTheTrackerWasForgotten_StaysForgotten(t *testing.T) {
	s := newSaver()
	t1 := newTracker(uuid.New(), nil)
	s.depart(t1)

	s.settleDeparted(t1, nil)
	s.settleDeparted(t1, assert.AnError)

	assert.Empty(t, s.departedTrackers(uuid.Nil))
}
