package quest

import (
	"context"
	"errors"
	"slices"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-S7HGK §D R15; user story 16. I-S7HGK-5.

// fakeTimers stands in for the module's rollover timer: each timer Run arms
// is handed to the test, which fires it when it likes.
type fakeTimers struct {
	armed chan armedTimer
}

// armedTimer is one timer Run armed: how long it asked to wait, and the
// channel the test fires it on.
type armedTimer struct {
	wait time.Duration
	fire chan time.Time
}

func (f *fakeTimers) after(wait time.Duration) <-chan time.Time {
	fire := make(chan time.Time, 1)
	f.armed <- armedTimer{wait: wait, fire: fire}
	return fire
}

// await is the next timer Run arms.
func (f *fakeTimers) await(t *testing.T) armedTimer {
	t.Helper()
	select {
	case timer := <-f.armed:
		return timer
	case <-time.After(time.Second):
		t.Fatal("no rollover timer armed")
		return armedTimer{}
	}
}

// rolloverRig is a board rig whose rollover timer the test fires.
type rolloverRig struct {
	*boardRig
	timers *fakeTimers
}

func newRolloverRig(t *testing.T) *rolloverRig {
	t.Helper()
	return rolloverRigOf(newBoardRig(t))
}

// rolloverRigOf is board with its rollover timer handed to the test.
func rolloverRigOf(board *boardRig) *rolloverRig {
	timers := &fakeTimers{armed: make(chan armedTimer, 8)}
	board.module.rolloverAfter = timers.after
	return &rolloverRig{boardRig: board, timers: timers}
}

// cross moves the clock on by the timer's wait and fires it.
func (r *rolloverRig) cross(timer armedTimer) {
	r.clock.advance(timer.wait)
	timer.fire <- r.clock.now()
}

// crossRollover fires each timer Run arms, the clock moved on by its wait,
// until the clock reads the next board period.
func (r *rolloverRig) crossRollover(t *testing.T) {
	t.Helper()
	r.crossUntilNext(t, r.module.periods)
}

// crossUntilNext fires each timer Run arms, the clock moved on by its wait,
// until the clock reads the next period of periods.
func (r *rolloverRig) crossUntilNext(t *testing.T, periods boardPeriods) {
	t.Helper()
	next := periods.number(r.clock.now()) + 1
	for periods.number(r.clock.now()) < next {
		r.cross(r.timers.await(t))
	}
}

// seatUnloaded seats a second member, as a character at level 1, whose load
// fails: a seat with no tracker (FS-VHYYH R37).
func (r *rolloverRig) seatUnloaded(t *testing.T) uuid.UUID {
	t.Helper()
	memberID, characterID := uuid.New(), uuid.New()
	r.game.mu.Lock()
	r.game.level[characterID] = 1
	r.game.mu.Unlock()
	loads := func() int {
		r.store.mu.Lock()
		defer r.store.mu.Unlock()
		return r.store.loads
	}
	before := loads()
	r.store.mu.Lock()
	r.store.loadErr = assert.AnError
	r.store.mu.Unlock()
	r.module.Seated(seatCtx(), memberID, characterID)
	require.Eventually(t, func() bool { return loads() > before && !r.module.guards.busy(memberID) }, time.Second, time.Millisecond)
	r.store.mu.Lock()
	r.store.loadErr = nil
	r.store.mu.Unlock()
	_, loaded := r.module.seats.trackerOf(memberID, characterID)
	require.False(t, loaded, "the seat has no tracker")
	return memberID
}

// availableIn is the quest list's available ids in period n: the warden's
// and the confessor's open quests and the character's posting of n.
func (r *rolloverRig) availableIn(n int) []string {
	return append([]string{"chapel", "first"}, r.module.catalogue.posting(CadenceDaily, n, r.character, 1).quests...)
}

// The RED of the issue: crossing the rollover, the seated member with a
// tracker is sent one quest list carrying the new period's posting; the
// seat without one is sent nothing (R15).
func TestRun_Rollover_EachSeatWithATrackerSentItsNewList(t *testing.T) {
	rig := newRolloverRig(t)
	rig.seat(t)
	rig.seatUnloaded(t)
	rig.run(t)

	rig.crossRollover(t)

	list := rig.awaitList(t)
	assert.ElementsMatch(t, rig.availableIn(rig.period+1), list.Available)
	assert.True(t, rig.messenger.quiet(), "one list, and none to the seat with no tracker")
}

// The timer re-arms for the rollover after: two rollovers, two lists, each
// with its own period's posting (R15).
func TestRun_TwoRollovers_TwoLists(t *testing.T) {
	rig := newRolloverRig(t)
	rig.seat(t)
	rig.run(t)
	rig.crossRollover(t)
	assert.ElementsMatch(t, rig.availableIn(rig.period+1), rig.awaitList(t).Available)

	rig.crossRollover(t)

	assert.ElementsMatch(t, rig.availableIn(rig.period+2), rig.awaitList(t).Available)
	assert.True(t, rig.messenger.quiet())
}

// A timer that fires before the clock reaches the rollover sends nothing,
// the old period's posting being the one the clock reads, and is armed again
// for the rest of the wait (R15: judged by the pod's clock).
func TestRun_TimerBeforeTheRollover_NothingSentAndRearmedForTheRest(t *testing.T) {
	rig := newRolloverRig(t)
	rig.seat(t)
	rig.run(t)
	first := rig.timers.await(t)

	rig.clock.advance(12*time.Hour - time.Second)
	first.fire <- rig.clock.now()

	rest := rig.timers.await(t)
	assert.Equal(t, time.Second, rest.wait)
	assert.True(t, rig.messenger.quiet(), "no list before the rollover")
	rig.cross(rest)
	assert.ElementsMatch(t, rig.availableIn(rig.period+1), rig.awaitList(t).Available)
}

// The wait to the rollover, noon to midnight, is armed an hour at a time: a
// timer on the monotonic clock is late by a forward step of the wall clock
// or a host's suspend, by at most one step. A step's fire before the
// rollover sends nothing and arms the next (R15: judged by the pod's clock).
func TestRun_WaitLongerThanAnHour_ArmedAnHourAtATimeSendingNothingBefore(t *testing.T) {
	rig := newRolloverRig(t)
	rig.seat(t)
	rig.run(t)

	first := rig.timers.await(t)
	assert.Equal(t, time.Hour, first.wait, "noon to midnight in UTC+8, capped at an hour")
	rig.cross(first)

	second := rig.timers.await(t)
	assert.Equal(t, time.Hour, second.wait, "eleven hours left, capped at an hour")
	assert.True(t, rig.messenger.quiet(), "no list before the rollover")
}

// The wall clock steps past the rollover while a step is armed: the step's
// fire sends the new period's list, not a day late (R15).
func TestRun_WallClockStepsPastTheRollover_ListSentAtTheNextStep(t *testing.T) {
	rig := newRolloverRig(t)
	rig.seat(t)
	rig.run(t)
	first := rig.timers.await(t)

	rig.clock.advance(13 * time.Hour)
	first.fire <- rig.clock.now()

	assert.ElementsMatch(t, rig.availableIn(rig.period+1), rig.awaitList(t).Available)
	assert.Equal(t, time.Hour, rig.timers.await(t).wait, "the next rollover, a step away")
}

// Run stops on its context's end with a rollover armed, and saves on its
// interval as before (R34, R15).
func TestRun_RolloverArmed_StillSavesAndStopsOnShutdown(t *testing.T) {
	rig := newRolloverRig(t)
	rig.module.catalogue = killQuests()
	rig.module.saveEvery = 20 * time.Millisecond
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	ctx, cancel := context.WithCancel(context.Background())
	stopped := make(chan struct{})
	go func() {
		rig.module.Run(ctx)
		close(stopped)
	}()
	rig.timers.await(t)

	rig.countBones(t, 2)
	rig.awaitStored(t, "bones", []int{2}, "saved at the interval")

	cancel()
	select {
	case <-stopped:
	case <-time.After(time.Second):
		t.Fatal("Run went on after shutdown")
	}
}

// A period starts at the rollover: its start's number is the period, a
// second before it the one before (R9).
func TestPeriodStart_EachPeriod_StartsAtTheRollover(t *testing.T) {
	n := defaultBoardPeriods.number(time.Date(2026, 12, 11, 12, 0, 0, 0, taipei))

	start := defaultBoardPeriods.start(n + 1)

	assert.True(t, start.Equal(time.Date(2026, 12, 12, 0, 0, 0, 0, taipei)), "midnight in UTC+8, got %s", start)
	assert.Equal(t, n+1, defaultBoardPeriods.number(start))
	assert.Equal(t, n, defaultBoardPeriods.number(start.Add(-time.Second)))
}

// A command's quest list and the rollover push race: the rollover lands
// right after the command reads the clock. The list queued last must carry
// the new period's posting, or the client keeps the old board until another
// list goes out (R15). The posting is read under the tracker's lock, so the
// later of the two to take it reads the later period.
func TestSendList_RolloverRightAfterItReadsTheClock_LastListCarriesTheNewPeriod(t *testing.T) {
	rig := newRolloverRig(t)
	rig.seat(t)
	tracker, loaded := rig.module.seats.trackerOf(rig.member, rig.character)
	require.True(t, loaded)
	// the first period after this one whose posting differs, so the two
	// lists tell the periods apart
	later := rig.period + 1
	for slices.Equal(slices.Sorted(slices.Values(rig.availableIn(later))), slices.Sorted(slices.Values(rig.availableIn(rig.period)))) {
		later++
	}
	rolled := make(chan struct{})
	var fired atomic.Bool
	rig.module.now = func() time.Time {
		at := rig.clock.now()
		if !fired.CompareAndSwap(false, true) {
			return at
		}
		rollover := func() {
			rig.clock.advance(time.Duration(later-rig.period) * 24 * time.Hour)
			rig.module.pushLists(context.Background())
			close(rolled)
		}
		if tracker.mu.TryLock() {
			// the clock was read with the tracker free: the push takes
			// the lock before the command does
			tracker.mu.Unlock()
			rollover()
			return at
		}
		// the clock was read under the tracker's lock: the push takes it
		// as soon as the command lets go
		go rollover()
		return at
	}

	rig.module.sendList(rig.member, tracker)

	select {
	case <-rolled:
	case <-time.After(time.Second):
		t.Fatal("the rollover push never ran")
	}
	rig.awaitList(t)
	last := rig.awaitList(t)
	assert.ElementsMatch(t, rig.availableIn(later), last.Available, "the last list carries the new period's posting")
	assert.True(t, rig.messenger.quiet())
}

// ---- withdrawal at the rollover push: FS-S7HGK §Change X10, X15; ADR-0128
// Decision 2. I-S7HGK-13 ----

// newWeeklyRolloverRig is the weekly rig, Friday 2026-12-11 noon UTC+8 in
// weekly period week, with its rollover timer handed to the test.
func newWeeklyRolloverRig(t *testing.T) (*rolloverRig, int) {
	t.Helper()
	board, week := newWeeklyRig(t)
	return rolloverRigOf(board), week
}

// letterIDOf is the withdrawal letter's id of the completion (X11).
func (r *rolloverRig) letterIDOf(questID string, completion int) string {
	c := Completion{CharacterID: r.character, QuestID: questID, Number: completion}
	return uuid.NewSHA1(withdrawalLetterNamespace, []byte(rewardKeyOf(c))).String()
}

// letterIDs are the ids of every withdrawal letter written.
func (r *rolloverRig) letterIDs(t *testing.T) []string {
	t.Helper()
	ids := []string{}
	for _, letter := range r.store.withdrawalLetters(t) {
		ids = append(ids, letter.GetEventId())
	}
	return ids
}

// The RED of the issue: crossing the daily rollover, the seated member's
// ended daily quest, ready, is withdrawn with one letter, and they are sent
// one list without it; their weekly quest of this week is untouched, and the
// seat with no tracker is sent nothing (X9, X10, X15).
func TestRun_DailyRollover_EndedDailyQuestWithdrawnThenOneList(t *testing.T) {
	rig, week := newWeeklyRolloverRig(t)
	rig.storedIn(StateReady, rig.posted[1], rig.period, 1)
	thisWeek := rig.storedIn(StateInProgress, weeklyQuest, week, 0)
	rig.seat(t)
	rig.seatUnloaded(t)
	rig.run(t)

	rig.crossRollover(t)

	list := rig.awaitList(t)
	assert.Equal(t, []string{weeklyQuest}, heldIDs(list))
	assert.True(t, rig.messenger.quiet(), "one list, and none to the seat with no tracker")
	assert.Equal(t, map[string]StoredQuest{weeklyQuest: thisWeek}, rig.store.snapshot(rig.character))
	assert.Equal(t, []string{rig.letterIDOf(rig.posted[1], rig.period)}, rig.letterIDs(t), "one letter, the ready quest's")
	assert.Equal(t, week, rig.module.weeklyPeriods.number(rig.clock.now()), "the same week")
}

// The weekly rollover alone, its tunables moved off the daily one (Friday
// 18:00 UTC+8): the push fires at it, withdrawing the weekly quest and
// leaving the day's (X2's tunables, X15).
func TestRun_WeeklyRolloverAlone_WeeklyQuestWithdrawn(t *testing.T) {
	rig, _ := newWeeklyRolloverRig(t)
	rig.module.weeklyPeriods = boardPeriods{rollover: 42 * time.Hour, zone: 8 * time.Hour, length: 7 * 24 * time.Hour}
	week := rig.module.weeklyPeriods.number(rig.clock.now())
	today := rig.storedIn(StateInProgress, rig.posted[0], rig.period, 0)
	rig.storedIn(StateInProgress, weeklyQuest, week, 0)
	rig.seat(t)
	rig.run(t)

	rig.crossUntilNext(t, rig.module.weeklyPeriods)

	require.Equal(t, rig.period, rig.module.periods.number(rig.clock.now()), "no daily rollover crossed")
	assert.Equal(t, []string{rig.posted[0]}, heldIDs(rig.awaitList(t)))
	assert.True(t, rig.messenger.quiet())
	assert.Equal(t, map[string]StoredQuest{rig.posted[0]: today}, rig.store.snapshot(rig.character))
}

// Monday 00:00 UTC+8 is both rollovers at once: one push, the daily and the
// weekly quest withdrawn together, each ready one its own letter, and one
// list (X15).
func TestRun_MondayRollover_DailyAndWeeklyWithdrawnInOnePush(t *testing.T) {
	rig, week := newWeeklyRolloverRig(t)
	rig.clock.advance(48 * time.Hour) // Sunday noon
	sunday := rig.module.periods.number(rig.clock.now())
	rig.storedIn(StateReady, "wolves", sunday, 1)
	rig.storedIn(StateReady, weeklyQuest, week, 1)
	rig.seat(t)
	rig.run(t)

	rig.crossRollover(t)

	require.Equal(t, week+1, rig.module.weeklyPeriods.number(rig.clock.now()), "a weekly rollover too")
	assert.Empty(t, heldIDs(rig.awaitList(t)))
	assert.True(t, rig.messenger.quiet(), "one list")
	assert.Empty(t, rig.store.snapshot(rig.character))
	assert.ElementsMatch(t, []string{rig.letterIDOf("wolves", sunday), rig.letterIDOf(weeklyQuest, week)}, rig.letterIDs(t))
}

// A member whose guard a command holds at the rollover is waited for, not
// refused: Run goes on meanwhile (its next timer armed), and once the guard
// is let go the quest is withdrawn and the list sent (X10, X15).
func TestRun_GuardHeldAtTheRollover_WaitedForWhileRunGoesOn(t *testing.T) {
	rig := newRolloverRig(t)
	rig.storedIn(StateInProgress, rig.posted[0], rig.period, 0)
	rig.seat(t)
	rig.run(t)
	release, free := rig.module.guards.try(rig.member)
	require.True(t, free)

	rig.crossRollover(t)

	rig.timers.await(t) // Run armed the next timer: not held up by the member
	assert.True(t, rig.messenger.quiet(), "nothing sent while the guard is held")
	assert.Contains(t, rig.store.snapshot(rig.character), rig.posted[0], "nothing withdrawn while the guard is held")
	release()
	assert.Empty(t, heldIDs(rig.awaitList(t)))
	assert.Empty(t, rig.store.snapshot(rig.character))
}

// A guard held past the push's bound: that member is skipped, nothing
// withdrawn or sent; their next seat does both (X10; Edge States "Seated on
// a pod whose tracker failed to load at the rollover").
func TestRun_GuardHeldPastTheBound_SkippedUntilTheNextSeat(t *testing.T) {
	rig := newRolloverRig(t)
	rig.module.pushTimeout = 20 * time.Millisecond
	rig.storedIn(StateInProgress, rig.posted[0], rig.period, 0)
	rig.seat(t)
	rig.run(t)
	release, free := rig.module.guards.try(rig.member)
	require.True(t, free)

	rig.crossRollover(t)
	assert.True(t, rig.messenger.quiet())
	release()

	assert.True(t, rig.messenger.quiet(), "skipped: no list once the guard is let go")
	assert.Contains(t, rig.store.snapshot(rig.character), rig.posted[0])
	assert.Empty(t, heldIDs(rig.seat(t)), "the next seat withdraws")
	assert.Empty(t, rig.store.snapshot(rig.character))
}

// A tracker whose unsaved progress cannot be saved at the push is sent its
// list but not withdrawn: neither its unsaved quest nor its saved one. The
// next push saves and withdraws, so the quest made ready before the
// rollover is paid by letter (X10; Acceptance Criteria "A tracker whose
// unsaved progress cannot be saved").
func TestRun_SaveFailsAtThePush_ListSentNothingWithdrawnUntilTheNextPush(t *testing.T) {
	rig := newRolloverRig(t)
	rig.storedIn(StateInProgress, rig.posted[1], rig.period, 0)
	rig.seat(t)
	rig.run(t)
	require.NoError(t, rig.accept(rig.posted[0]))
	rig.awaitList(t)
	rig.store.setSaveErr(errors.New("database down"))
	rig.module.ConsumeFact(rig.factFor(rig.posted[0]))
	progress, ok := rig.messenger.await()
	require.True(t, ok)
	require.Equal(t, string(StateReady), progress.payload["state"], "made ready before the rollover, not saved")

	rig.crossRollover(t)

	assert.ElementsMatch(t, []string{rig.posted[0], rig.posted[1]}, heldIDs(rig.awaitList(t)), "the list is still sent")
	stored := rig.store.snapshot(rig.character)
	assert.Contains(t, stored, rig.posted[0])
	assert.Contains(t, stored, rig.posted[1], "the saved quest of the same tracker is not withdrawn either")
	assert.Empty(t, rig.store.withdrawalLetters(t))

	rig.store.setSaveErr(nil)
	rig.crossRollover(t)

	assert.Empty(t, heldIDs(rig.awaitList(t)))
	assert.Empty(t, rig.store.snapshot(rig.character))
	assert.Equal(t, []string{rig.letterIDOf(rig.posted[0], rig.period)}, rig.letterIDs(t), "the quest made ready before the rollover is paid")
}

// Run stops on its context's end while a push waits on a member's guard,
// the push cut short with it, so Flush runs after every push has stopped
// (R34).
func TestRun_ShutdownWhileAPushWaits_StopsAndThePushWithIt(t *testing.T) {
	rig := newRolloverRig(t)
	rig.seat(t)
	release, free := rig.module.guards.try(rig.member)
	require.True(t, free)
	defer release()
	ctx, cancel := context.WithCancel(context.Background())
	stopped := make(chan struct{})
	go func() {
		rig.module.Run(ctx)
		close(stopped)
	}()
	rig.crossRollover(t)
	rig.timers.await(t)

	cancel()

	select {
	case <-stopped:
	case <-time.After(time.Second):
		t.Fatal("Run went on after shutdown")
	}
	assert.True(t, rig.messenger.quiet(), "the cut-short push sent nothing")
}
