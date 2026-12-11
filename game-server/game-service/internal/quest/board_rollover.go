package quest

import (
	"log/slog"
	"time"
)

/*
	The rollover push (FS-S7HGK §D R15): at each board rollover every member
	seated on this pod with a loaded tracker is sent their own quest list,
	drawn with the new period's posting, so the board's mark and an open card
	change without a relog. Run waits on a timer to the next rollover by the
	module's clock, an hour at most at a time; the push runs on Run's
	goroutine, off every world loop and the message hub's loop.
*/

// rolloverStep is the longest one rollover timer waits. A timer counts on the
// monotonic clock, so a forward step of the wall clock or a host's suspend
// leaves it late; each step re-reads the clock, so the push is late by at
// most one step.
const rolloverStep = time.Hour

// armRollover arms the timer to the start of the board period after the one
// the clock reads now, or for rolloverStep when that is further off, and
// answers it with that period's number.
func (m *Module) armRollover() (<-chan time.Time, int) {
	now := m.now()
	next := m.periods.number(now) + 1
	return m.rolloverAfter(min(m.periods.start(next).Sub(now), rolloverStep)), next
}

// rolledOver is the rollover timer firing for period next: once the clock
// reads that period, every seat is sent its list; a timer that fired early,
// or a step short of the rollover, sends nothing. Either way the timer is
// armed again, for the rest of the wait or for the period after.
func (m *Module) rolledOver(next int) (<-chan time.Time, int) {
	if m.periods.number(m.now()) >= next {
		m.pushLists()
	}
	return m.armRollover()
}

// pushLists sends every member seated here with a loaded tracker their quest
// list (R15). A seat with no tracker, loading or failed (FS-VHYYH R37), is
// sent nothing: its next seat sends one. sendList reads the level without
// waiting on a world's loop and its send never blocks.
func (m *Module) pushLists() {
	seated := m.seats.loaded()
	for _, s := range seated {
		m.sendList(s.memberID, s.tracker)
	}
	slog.Info("Board rolled over: quest lists sent", "period", m.periods.number(m.now()), "seats", len(seated))
}
