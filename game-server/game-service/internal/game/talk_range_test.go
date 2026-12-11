package game

import (
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §C R21 (accept within talk range of the quest giver in the same
// world). I-VHYYH-4.

// wardenAt is where the hub's map stands the Warden.
func wardenAt(t *testing.T) (x, y float64) {
	t.Helper()
	for _, npc := range hubNPCs {
		if npc.ID == "warden" {
			return npc.X, npc.Y
		}
	}
	t.Fatal("the hub has no warden")
	return 0, 0
}

// Talk range is the NPC's own: the body in this world no further from it
// than NPCInteractRange, as the tick last measured both.
func TestInTalkRange_MeasuresTheBodyAgainstTheNPCsRange(t *testing.T) {
	x, y := wardenAt(t)
	cases := []struct {
		name   string
		dx, dy float64
		npc    string
		want   bool
	}{
		{"beside the warden", 10, 0, "warden", true},
		{"at exactly talk range", 0, constants.NPCInteractRange, "warden", true},
		{"one px beyond it", 0, constants.NPCInteractRange + 1, "warden", false},
		{"by the warden, asking for the confessor", 10, 0, "confessor", false},
		{"an NPC no world has", 10, 0, "nobody", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			hub := builtHub()
			playerID := standAt(t, hub, x+tc.dx, y+tc.dy)

			assert.Equal(t, tc.want, hub.InTalkRange(playerID, tc.npc))
		})
	}
}

// The notice board is talked to as any NPC is: within the NPC talk range of
// where it stands, and not beyond. FS-S7HGK §A R2.
func TestInTalkRange_NoticeBoard_ReachedWithinTalkRange(t *testing.T) {
	x, y := 1125.0, 555.0
	cases := []struct {
		name   string
		dx, dy float64
		want   bool
	}{
		{"beside the board", 10, 0, true},
		{"at exactly talk range", 0, constants.NPCInteractRange, true},
		{"one px beyond it", 0, constants.NPCInteractRange + 1, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			hub := builtHub()
			playerID := standAt(t, hub, x+tc.dx, y+tc.dy)

			assert.Equal(t, tc.want, hub.InTalkRange(playerID, "notice_board"))
		})
	}
}

// A player with no body in this world is in reach of none of its NPCs; a run
// holds no NPC a quest names.
func TestInTalkRange_NoBodyHere_False(t *testing.T) {
	x, y := wardenAt(t)

	t.Run("unknown to the hub", func(t *testing.T) {
		assert.False(t, builtHub().InTalkRange(uuid.New(), "warden"))
	})
	t.Run("left the hub", func(t *testing.T) {
		hub := builtHub()
		playerID := standAt(t, hub, x, y)
		hub.RemovePlayer(playerID.String())
		assert.False(t, hub.InTalkRange(playerID, "warden"))
	})
	t.Run("in a run", func(t *testing.T) {
		run := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, RunBounds())
		playerID := standAt(t, run, x, y)
		assert.False(t, run.InTalkRange(playerID, "warden"))
	})
}

// The query never waits on the world's lock: it runs off the loop, beside a
// seat that may hold it.
func TestInTalkRange_DoesNotWaitOnTheWorldsLock(t *testing.T) {
	x, y := wardenAt(t)
	hub := builtHub()
	playerID := standAt(t, hub, x, y)

	hub.mu.Lock()
	defer hub.mu.Unlock()

	answered := make(chan bool, 1)
	go func() { answered <- hub.InTalkRange(playerID, "warden") }()
	select {
	case in := <-answered:
		assert.True(t, in)
	case <-time.After(time.Second):
		t.Fatal("InTalkRange waited on the world's lock")
	}
}

// NPCs standing still publish nothing new: the tick rebuilds what InTalkRange
// reads only when an NPC moved, so a hub of still NPCs allocates nothing per
// tick; one that moves is measured where it now stands.
func TestRecordNPCs_RebuiltOnlyWhenAnNPCMoves(t *testing.T) {
	x, y := wardenAt(t)
	hub := builtHub()
	playerID := standAt(t, hub, x+10, y)
	entities := hub.EntityManager.GetAllEntities()
	hub.recordNPCs(entities)
	before := hub.npcsAt.Load()
	require.NotNil(t, before)

	hub.recordNPCs(entities)
	assert.Same(t, before, hub.npcsAt.Load(), "nothing moved: nothing rebuilt")

	var warden *components.TransformComponent
	for _, entity := range entities {
		if id, _, ok := npcPositionOf(entity); ok && id == "warden" {
			transform, _ := entity.GetComponent(ecs.ComponentTypeTransform)
			warden = transform.(*components.TransformComponent)
		}
	}
	require.NotNil(t, warden)
	warden.X += 2 * constants.NPCInteractRange
	hub.recordNPCs(entities)

	assert.NotSame(t, before, hub.npcsAt.Load(), "the warden moved: rebuilt")
	assert.False(t, hub.InTalkRange(playerID, "warden"), "measured where the warden now stands")
	assert.Equal(t, len(*before), len(*hub.npcsAt.Load()), "every NPC still recorded")
}
