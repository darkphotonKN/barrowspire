package game

import (
	"log/slog"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
)

/*
	Empty fields sleep (FS-JMQ16 §F, ADR-0115). A field world with no player
	body in it stays built but does not step: no AI, movement, combat or timers,
	and nothing is sent. A fallen body is a body, so a field whose players are
	all fallen stays awake and they rise. On the first tick a body is in it the
	field wakes: the wall time it slept is credited once to its timers, then the
	tick steps and broadcasts as any other, so the arriving player's first state
	is the caught-up world. The hub and runs never sleep.
*/

/**
* fieldSleep is a field world's sleep: whether it is asleep, since when, on the
* clock it reads wall time from (time.Now; a test moves its own). Touched by
* the world's tick alone.
**/
type fieldSleep struct {
	now    func() time.Time
	asleep bool
	since  time.Time
}

func newFieldSleep(now func() time.Time) *fieldSleep {
	return &fieldSleep{now: now}
}

// doze notes the field asleep from now, and reports whether it has only just
// fallen asleep; a field already asleep keeps the time it fell asleep.
func (f *fieldSleep) doze() bool {
	if f.asleep {
		return false
	}
	f.asleep, f.since = true, f.now()
	return true
}

// wake wakes a sleeping field and hands back the wall time it slept; a field
// already awake reports false.
func (f *fieldSleep) wake() (time.Duration, bool) {
	if !f.asleep {
		return 0, false
	}
	f.asleep = false
	return max(f.now().Sub(f.since), 0), true
}

/**
* sleepsThisTick is the field's sleep gate, at the top of each tick (R23–R26).
* An empty field sleeps through the tick: it steps nothing and sends nothing,
* and only runs the client actions already queued, which find no body here and
* are answered now rather than whenever someone next walks in. A field with a
* body in it that was asleep wakes: its timers are caught up by the time it
* slept before the tick steps. The hub and a run never sleep.
**/
func (s *Session) sleepsThisTick() bool {
	if s.sleep == nil {
		return false
	}

	s.mu.RLock()
	empty := len(s.playerIDToEntitiesID) == 0
	s.mu.RUnlock()

	if empty {
		if s.sleep.doze() {
			slog.Debug("Field asleep", "field", s.FieldID(), "session_id", s.ID)
		}
		s.applyIntents()
		return true
	}

	if slept, woke := s.sleep.wake(); woke {
		s.catchUpFieldClocks(slept.Seconds(), s.EntityManager.GetAllEntities())
		slog.Debug("Field awake", "field", s.FieldID(), "session_id", s.ID, "slept", slept)
	}
	return false
}

/**
* catchUpFieldClocks credits the time a field slept to every timer it holds,
* at once (R24, D13): its corpses' lifetimes, then its field clocks (spawn
* points, camps, patrols, bosses and dormant slots, piles, chests, the dev
* test room), by the same code the tick runs them with. A timer that fell due while it slept
* fills now, a spawn point under the delver-exclusion rule against the bodies
* in entities, so one beside the arrival waits as at any time. It is
* bookkeeping, not a tick: no AI, movement or combat runs.
**/
func (s *Session) catchUpFieldClocks(slept float64, entities []*ecs.Entity) {
	s.monsterDeathSystem.Update(slept, entities)
	s.advanceFieldClocks(slept, entities)
}

/**
* advanceFieldClocks runs a world's timers by deltaTime: its spawn points
* refill, its piles open to anyone and go, its opened chests fill again and the
* dev test room's chests and enemies come back. The tick runs it after each
* step's deaths; a waking field runs it once with the time it slept. Each is a
* no-op in a world that has none of it.
**/
func (s *Session) advanceFieldClocks(deltaTime float64, entities []*ecs.Entity) {
	// a field's spawn points see their monsters fall and refill
	s.refillSpawnPoints(deltaTime, entities)
	// a field's piles open to anyone, then go (FS-X2F2H §Requirements 33–34)
	s.ageFieldDropPiles(deltaTime, entities)
	// a field's opened chests fill again (FS-3QHQZ §Requirements 19)
	s.restockFieldChests(deltaTime, entities)
	// a personal container's own copies go as their lockouts end (FS-RSRDG
	// §Change: Tomb loot 2026-12-06 TL5, TL8)
	s.expireOwnCopies(deltaTime, entities)
	// the dev test room's chests and enemies come back (FS-BDRTJ R13, R16)
	s.tickDevTestRoom(deltaTime)
}
