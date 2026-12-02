package gameserver

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-8RZ51 §Change: A reset at the Confessor U28: one passive write of a
// member's at a time; another member's is never held up; a wait gives up with
// its own budget; nothing is kept once no write holds or waits.
func TestMemberGuards_OneWriteAtATimePerMember(t *testing.T) {
	var guards memberGuards
	wren, kaelen := uuid.New(), uuid.New()

	release, err := guards.hold(context.Background(), wren)
	require.NoError(t, err)

	other, err := guards.hold(context.Background(), kaelen)
	require.NoError(t, err, "another member's write is not held up")
	other()

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	_, err = guards.hold(ctx, wren)
	assert.ErrorIs(t, err, context.DeadlineExceeded, "the second write waits out its own budget")

	waited := make(chan struct{})
	go func() {
		next, err := guards.hold(context.Background(), wren)
		if err == nil {
			next()
		}
		close(waited)
	}()
	release()
	<-waited

	guards.mu.Lock()
	defer guards.mu.Unlock()
	assert.Empty(t, guards.held, "nothing kept once no write holds or waits")
}
