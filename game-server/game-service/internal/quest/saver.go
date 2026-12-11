package quest

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"github.com/google/uuid"
)

/*
	Saving (FS-VHYYH §E R34, R35): progress counted on a loop is written back
	off every loop, by the module's saver (Run), and by the seat's load:

	- periodically, every SaveInterval, each tracker with unsaved progress;
	- at once when an objective is met: ConsumeFact wakes the saver without
	  waiting (a token of one, never blocking);
	- before a character leaves a world: the next seat's load saves the
	  tracker it keeps before it reads, and merges what it reads into that
	  same tracker, so a count landing between the two is kept too;
	- when the member is handed to another pod: the saver is woken;
	- when the member is released, or seated as another character: the
	  tracker leaves the seats and is departed, saved by the saver until it
	  lands, or given up departedGiveUp after its first failed save;
	- at shutdown: Flush, within its caller's deadline, after Run's passes
	  have stopped with Run's context.

	Every save goes through Store.Save, which only ever raises progress and
	moves a state forward, and only touches rows that exist: a stale tracker
	cannot undo a newer save, and a save cannot bring back an abandoned quest.
*/

// SaveInterval is how often unsaved progress is saved (R34). A tunable.
const SaveInterval = 5 * time.Second

// saveTimeout bounds one save of one tracker, the wait for its write token
// included.
const saveTimeout = 5 * time.Second

// departedGiveUp is how long a departed tracker whose saves keep failing is
// tried, from its first failed save, before it is given up and its unsaved
// progress logged as lost. Time, not passes: a pass is also woken by every
// objective met, handoff and departure, so a count of passes could run out
// in seconds of a database outage.
const departedGiveUp = 60 * time.Second

// saver is the module's saving state: the wake token and the departed
// trackers. Its lock guards departed and is held only to read or change it.
type saver struct {
	wake chan struct{}
	// now is the clock a departed tracker's failures are timed by
	now func() time.Time

	mu sync.Mutex
	// departed are trackers no longer seated whose progress is not yet
	// saved, with when a save of them first failed: zero while none has
	departed map[*tracker]time.Time
}

func newSaver() saver {
	return saver{wake: make(chan struct{}, 1), now: time.Now, departed: map[*tracker]time.Time{}}
}

// signal wakes the saver for a pass, without waiting: a pass already asked
// for covers this one.
func (s *saver) signal() {
	select {
	case s.wake <- struct{}{}:
	default:
	}
}

// depart hands the saver a tracker no longer seated, and wakes it.
func (s *saver) depart(t *tracker) {
	s.mu.Lock()
	if _, already := s.departed[t]; !already {
		s.departed[t] = time.Time{}
	}
	s.mu.Unlock()
	s.signal()
}

// departedTrackers is every departed tracker, or only characterID's when it
// is not nil.
func (s *saver) departedTrackers(characterID uuid.UUID) []*tracker {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []*tracker
	for t := range s.departed {
		if characterID == uuid.Nil || t.characterID == characterID {
			out = append(out, t)
		}
	}
	return out
}

// settleDeparted forgets a departed tracker once nothing of it is left to
// save; after a failed save it notes when its saves began failing, and gives
// it up once they have failed for departedGiveUp. A tracker already
// forgotten, by a pass or a Flush that saved it beside this one, stays
// forgotten.
func (s *saver) settleDeparted(t *tracker, saveErr error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	failingSince, still := s.departed[t]
	if !still {
		return
	}
	if saveErr == nil {
		if !t.hasUnsaved() {
			delete(s.departed, t)
		}
		return
	}
	at := s.now()
	if failingSince.IsZero() {
		s.departed[t] = at
		return
	}
	if failing := at.Sub(failingSince); failing >= departedGiveUp {
		delete(s.departed, t)
		slog.Error("Quest progress of a departed character given up unsaved",
			"character_id", t.characterID, "failing_for", failing, "error", saveErr)
	}
}

/**
* Run is the saver: until ctx ends, every SaveInterval and whenever it is
* woken, it saves every seated tracker with unsaved progress and every
* departed one. A pass runs within ctx, so shutdown stops it, its saves cut
* short and left unsaved, before Flush saves what is left. At each daily and
* weekly board rollover it also starts the push, which withdraws every seat's
* ended board quests and sends its fresh quest list (FS-S7HGK §D R15, §Change
* X15, board_rollover.go), on a goroutine of its own; Run returns once the
* pushes it started, cut short by ctx too, have stopped. Started once at
* startup; off every loop.
**/
func (m *Module) Run(ctx context.Context) {
	ticker := time.NewTicker(m.saveEvery)
	defer ticker.Stop()
	var pushes sync.WaitGroup
	defer pushes.Wait()
	rollover, next := m.armRollover()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		case <-m.saving.wake:
		case <-rollover:
			rollover, next = m.rolledOver(ctx, &pushes, next)
			continue
		}
		_ = m.saveAll(ctx)
	}
}

/**
* Flush saves every tracker with unsaved progress, seated or departed, within
* ctx: the shutdown's last save. Answers every save that failed.
**/
func (m *Module) Flush(ctx context.Context) error {
	return m.saveAll(ctx)
}

// saveAll is one saver pass. Each tracker's save is bounded by saveTimeout
// and by ctx; once ctx ends no other save is begun.
func (m *Module) saveAll(ctx context.Context) error {
	var errs []error
	for _, t := range m.seats.trackers() {
		if ctx.Err() != nil {
			return errors.Join(append(errs, ctx.Err())...)
		}
		if !t.hasUnsaved() {
			continue
		}
		if err := m.saveWithin(ctx, t); err != nil {
			errs = append(errs, err)
		}
	}
	errs = append(errs, m.saveDeparted(ctx, uuid.Nil)...)
	return errors.Join(errs...)
}

// saveDeparted saves the departed trackers, or only characterID's when it
// is not nil, and forgets each one saved.
func (m *Module) saveDeparted(ctx context.Context, characterID uuid.UUID) []error {
	var errs []error
	for _, t := range m.saving.departedTrackers(characterID) {
		if ctx.Err() != nil {
			// cut short, not failed: no failure noted against it
			return append(errs, ctx.Err())
		}
		err := m.saveWithin(ctx, t)
		m.saving.settleDeparted(t, err)
		if err != nil {
			errs = append(errs, err)
		}
	}
	return errs
}

// saveWithin is save bounded by saveTimeout, logging a failure.
func (m *Module) saveWithin(ctx context.Context, t *tracker) error {
	ctx, cancel := context.WithTimeout(ctx, saveTimeout)
	defer cancel()
	err := m.save(ctx, t)
	if err != nil {
		slog.Warn("Quest progress not saved", "character_id", t.characterID, "error", err)
	}
	return err
}

// save writes the tracker's unsaved progress, under its write token; what a
// failed write carried stays unsaved, for the next pass.
func (m *Module) save(ctx context.Context, t *tracker) error {
	release, err := t.holdWrites(ctx)
	if err != nil {
		return fmt.Errorf("wait to save quest progress of %s: %w", t.characterID, err)
	}
	defer release()

	saves := t.takeUnsaved()
	if len(saves) == 0 {
		return nil
	}
	if err := m.store.Save(ctx, t.characterID, saves); err != nil {
		t.restoreUnsaved(saves)
		return err
	}
	return nil
}
