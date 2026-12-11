package quest

import (
	"context"
	"log/slog"
	"sync"
	"time"
)

/*
	The rollover push (FS-S7HGK §D R15, §Change X10, X15): at each daily and
	each weekly board rollover every member seated on this pod with a loaded
	tracker has their ended board quests withdrawn and is then sent their own
	quest list, drawn with the new periods' postings, so the board's mark, an
	open card and the quest log change without a relog. Monday 00:00 UTC+8 is
	both rollovers at once: one push, one list.

	Run waits on a timer to the nearer of the next daily and weekly rollover
	by the module's clock, an hour at most at a time. The push runs on a
	goroutine of its own, off Run's, every world loop and the message hub's
	loop: Run goes on saving while it runs.

	Each seat is pushed under its member's guard (FS-VHYYH R26), as a seat's
	load is: the tracker's unsaved progress saved, its ended board quests
	withdrawn when the save held (withdrawEnded), then the list; the push
	reads the periods first, its rollover already past. A seat whose guard is free is pushed at once, one after another; one
	whose guard a command or a load holds is waited for, on a goroutine of its
	own, for rolloverPushTimeout at most, so no member holds up another. A
	seat still busy at the bound is skipped: its next seat or the next push
	withdraws, and the work that held the guard sent its own list. The push carries no
	member's credential: a withdrawal writes only to the database and the
	outbox, and the list goes through the messenger.
*/

// rolloverStep is the longest one rollover timer waits. A timer counts on the
// monotonic clock, so a forward step of the wall clock or a host's suspend
// leaves it late; each step re-reads the clock, so the push is late by at
// most one step.
const rolloverStep = time.Hour

// rolloverPushTimeout bounds the push of one seat, the wait for the member's
// guard included. A command or a load holds the guard loadTimeout at most, so
// a guard held at the rollover is waited for rather than refused.
const rolloverPushTimeout = loadTimeout

// armRollover arms the timer to the nearer of the next daily and the next
// weekly rollover, or for rolloverStep when both are further off, and
// answers the number of each cadence's next period.
func (m *Module) armRollover() (<-chan time.Time, boardPeriodsNow) {
	now := m.now()
	next := boardPeriodsNow{daily: m.periods.number(now) + 1, weekly: m.weeklyPeriods.number(now) + 1}
	wait := min(m.periods.start(next.daily).Sub(now), m.weeklyPeriods.start(next.weekly).Sub(now), rolloverStep)
	return m.rolloverAfter(wait), next
}

// rolledOver is the rollover timer firing for the next periods: once the
// clock reads either cadence's, the push starts on pushes, within ctx; a
// timer that fired early, or a step short of both rollovers, pushes nothing.
// Either way the timer is armed again, for the rest of the wait or for the
// rollover after.
func (m *Module) rolledOver(ctx context.Context, pushes *sync.WaitGroup, next boardPeriodsNow) (<-chan time.Time, boardPeriodsNow) {
	if now := m.periodsNow(); now.daily >= next.daily || now.weekly >= next.weekly {
		pushes.Add(1)
		go func() {
			defer pushes.Done()
			m.pushLists(ctx)
		}()
	}
	return m.armRollover()
}

// pushLists withdraws and sends, within ctx, for every member seated here
// with a loaded tracker (X15). A seat with no tracker, loading or failed
// (FS-VHYYH R37), is skipped: its next seat does both. Returns once every
// seat is pushed or given up.
func (m *Module) pushLists(ctx context.Context) {
	seated := m.seats.loaded()
	var waiting sync.WaitGroup
	for _, s := range seated {
		if release, free := m.guards.try(s.memberID); free {
			m.pushSeat(ctx, s, release)
			continue
		}
		waiting.Add(1)
		go func() {
			defer waiting.Done()
			m.pushSeat(ctx, s, nil)
		}()
	}
	waiting.Wait()
	periods := m.periodsNow()
	slog.Info("Board rolled over: quest lists pushed", "daily_period", periods.daily, "weekly_period", periods.weekly, "seats", len(seated))
}

// pushSeat is one seat's push, within ctx and m.pushTimeout, under the
// member's guard: release when the caller holds it, else waited for. A seat
// changed since it was read (released, or seated again as another
// character) is left to its own load. As load does: the unsaved progress
// saved, the ended board quests withdrawn only when the save held (X10),
// then the list; the periods are read first.
func (m *Module) pushSeat(ctx context.Context, s seatedTracker, release func()) {
	ctx, cancel := context.WithTimeout(ctx, m.pushTimeout)
	defer cancel()
	t := s.tracker
	if release == nil {
		var err error
		if release, err = m.guards.hold(ctx, s.memberID); err != nil {
			slog.Warn("Rollover push skipped a seat whose guard stayed held: withdrawn at the next seat or push",
				"member_id", s.memberID, "character_id", t.characterID, "error", err)
			return
		}
	}
	defer release()
	if current, still := m.seats.trackerOf(s.memberID, t.characterID); !still || current != t {
		return
	}

	periods := m.periodsNow()
	saved := m.saveWithin(ctx, t) == nil
	if failed := m.saveDeparted(ctx, t.characterID); len(failed) > 0 {
		saved = false
	}
	if saved {
		m.withdrawEnded(ctx, s.memberID, t, periods)
	}
	m.sendList(s.memberID, t)
}
