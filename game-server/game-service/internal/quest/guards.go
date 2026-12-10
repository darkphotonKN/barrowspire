package quest

import (
	"context"
	"sync"

	"github.com/google/uuid"
)

// memberGuards runs a member's quest work one at a time on this pod
// (FS-VHYYH §C R26): their commands, and the load at their seat. A command
// that finds the guard held is not queued but refused busy; a load waits for
// it, so a command never acts on a tracker a load is about to replace. The
// zero value is ready to use.
type memberGuards struct {
	mu   sync.Mutex
	held map[uuid.UUID]*memberGuard
}

// memberGuard is one member's guard: a token of one, and how many hold or
// wait for it, so it is dropped when none do.
type memberGuard struct {
	token chan struct{}
	users int
}

// try takes the member's guard if it is free; false, holding nothing, if not.
func (g *memberGuards) try(memberID uuid.UUID) (release func(), ok bool) {
	guard := g.join(memberID)
	select {
	case guard.token <- struct{}{}:
		return g.releaser(memberID, guard), true
	default:
		g.leave(memberID, guard)
		return nil, false
	}
}

// hold waits for the member's guard within ctx. A wait cut short answers
// ctx's error and holds nothing.
func (g *memberGuards) hold(ctx context.Context, memberID uuid.UUID) (release func(), err error) {
	guard := g.join(memberID)
	select {
	case guard.token <- struct{}{}:
		return g.releaser(memberID, guard), nil
	case <-ctx.Done():
		g.leave(memberID, guard)
		return nil, ctx.Err()
	}
}

// busy reports whether the member's guard is held.
func (g *memberGuards) busy(memberID uuid.UUID) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	guard, exists := g.held[memberID]
	return exists && len(guard.token) == 1
}

func (g *memberGuards) join(memberID uuid.UUID) *memberGuard {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.held == nil {
		g.held = make(map[uuid.UUID]*memberGuard)
	}
	guard, exists := g.held[memberID]
	if !exists {
		guard = &memberGuard{token: make(chan struct{}, 1)}
		g.held[memberID] = guard
	}
	guard.users++
	return guard
}

func (g *memberGuards) releaser(memberID uuid.UUID, guard *memberGuard) func() {
	return func() {
		<-guard.token
		g.leave(memberID, guard)
	}
}

// leave forgets one user of guard, and the guard once nothing holds or waits
// for it.
func (g *memberGuards) leave(memberID uuid.UUID, guard *memberGuard) {
	g.mu.Lock()
	defer g.mu.Unlock()
	guard.users--
	if guard.users == 0 {
		delete(g.held, memberID)
	}
}
