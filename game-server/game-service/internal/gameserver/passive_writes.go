package gameserver

import (
	"context"
	"sync"

	"github.com/google/uuid"
)

// memberGuards runs a member's passive writes, a spend and a reset, one at a
// time on this pod (FS-8RZ51 §Change: A reset at the Confessor U28; amends
// R20's merge). Each write holds its member's guard from reading the character
// in play to taking the answer, so the record applies answers in the order
// character-service committed them, and a spend's answer decided before a
// reset never puts its ranks back after it. Waiting for the guard counts
// against the waiter's own budget. The zero value is ready to use.
type memberGuards struct {
	mu   sync.Mutex
	held map[uuid.UUID]*memberGuard
}

// memberGuard is one member's guard: a token of one, and how many writes hold
// or wait for it, so it is dropped when none do.
type memberGuard struct {
	token chan struct{}
	users int
}

// hold waits for the member's guard, within ctx, and answers how to let it go.
// A wait cut short by ctx answers ctx's error and holds nothing.
func (g *memberGuards) hold(ctx context.Context, memberID uuid.UUID) (release func(), err error) {
	g.mu.Lock()
	if g.held == nil {
		g.held = make(map[uuid.UUID]*memberGuard)
	}
	guard, exists := g.held[memberID]
	if !exists {
		guard = &memberGuard{token: make(chan struct{}, 1)}
		g.held[memberID] = guard
	}
	guard.users++
	g.mu.Unlock()

	select {
	case guard.token <- struct{}{}:
		return func() {
			<-guard.token
			g.drop(memberID, guard)
		}, nil
	case <-ctx.Done():
		g.drop(memberID, guard)
		return nil, ctx.Err()
	}
}

// drop forgets a write on guard, and the guard itself once nothing holds or
// waits for it.
func (g *memberGuards) drop(memberID uuid.UUID, guard *memberGuard) {
	g.mu.Lock()
	defer g.mu.Unlock()
	guard.users--
	if guard.users == 0 {
		delete(g.held, memberID)
	}
}
