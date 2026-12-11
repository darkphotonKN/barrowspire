package quest

import (
	"context"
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
	board := newBoardRig(t)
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
	next := r.module.periods.number(r.clock.now()) + 1
	for r.module.periods.number(r.clock.now()) < next {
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
			rig.module.pushLists()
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
