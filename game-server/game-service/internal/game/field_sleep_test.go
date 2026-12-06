package game

import (
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-JMQ16 §F R23–R26, D12, D13; Edge States "Sleeping field with a dropped
// pile", "A spawn point due on wake beside the arrival point", "Everyone in a
// field fallen". I-JMQ16-5.

// fakeClock is wall time moved by hand.
type fakeClock struct{ now time.Time }

func (c *fakeClock) Now() time.Time { return c.now }

// onFakeClock puts the world's sleep on a hand-moved clock and captures what
// its ticks broadcast.
func onFakeClock(s *Session) (*fakeClock, *capturingSerializer) {
	clock := &fakeClock{now: time.Unix(1_700_000_000, 0)}
	s.sleep.now = clock.Now
	capture := &capturingSerializer{}
	s.stateSerializer = capture
	s.sender = &recordingSender{}
	return clock, capture
}

// loopTick is one tick of the loop as manageGameLoop runs it: the wall clock
// moves on a frame, then the world advances under buildMu.
func loopTick(t *testing.T, s *Session, clock *fakeClock) {
	t.Helper()
	clock.now = clock.now.Add(time.Second / time.Duration(constants.GameFrameRate))
	s.buildMu.Lock()
	defer s.buildMu.Unlock()
	_, err := s.advanceTick(1.0 / float64(constants.GameFrameRate))
	require.NoError(t, err)
}

// sleepFor runs the empty world's loop across d of wall time: a few ticks, a
// long stretch with the loop starved, and a few more.
func sleepFor(t *testing.T, s *Session, clock *fakeClock, d time.Duration) {
	t.Helper()
	frame := time.Second / time.Duration(constants.GameFrameRate)
	for range 3 {
		loopTick(t, s, clock)
	}
	clock.now = clock.now.Add(d - 6*frame)
	for range 3 {
		loopTick(t, s, clock)
	}
}

func wallSeconds(s float64) time.Duration { return time.Duration(s * float64(time.Second)) }

// A field slept past a dead monster's respawn delay holds it again on the
// waking tick, and the arriving player's first state carries it; its corpse is
// long gone. R24, R25, AC "Sleep".
func TestFieldSleep_WakeFillsARespawnThatFellDueAsleep(t *testing.T) {
	field := builtField(t)
	clock, capture := onFakeClock(field)
	first := spawnedAt(t, field, 0)
	slay(t, field, first)

	sleepFor(t, field, clock, wallSeconds(FieldRespawnDelay+5))
	require.Empty(t, capture.sent, "asleep, nothing is sent")
	visitor(t, field, fieldWren)
	loopTick(t, field, clock)

	next := spawnedAt(t, field, 0)
	assert.NotEqual(t, first.ID, next.ID, "a new monster, rolled on waking")
	_, corpse := field.EntityManager.GetEntity(first.ID)
	assert.False(t, corpse, "the corpse cleared while it slept")
	require.Len(t, capture.sent, 1, "the waking tick broadcasts once")
	assert.Contains(t, capture.sent[0], next, "the first state carries the caught-up world")
}

// loopTickFor runs the loop for d of wall time, a tick a frame.
func loopTickFor(t *testing.T, s *Session, clock *fakeClock, d time.Duration) {
	t.Helper()
	for range int(d / (time.Second / time.Duration(constants.GameFrameRate))) {
		loopTick(t, s, clock)
	}
}

// An empty field steps nothing and sends nothing: its monsters stand where they
// stood, a dead monster's countdown and a pile's age hold still. A field is
// asleep from boot until someone walks in. R23, AC "Sleep".
func TestFieldSleep_EmptyFieldStepsNothingAndSendsNothing(t *testing.T) {
	field := lootedField(t)
	clock, capture := onFakeClock(field)
	killer := visitor(t, field, fieldWren)
	pile, _ := landPile(t, field, killer)
	slay(t, field, spawnedAt(t, field, 0))
	countdown := field.fieldPopulation.spawns[0].refillIn
	age := pileOf(t, pile).Age
	_, left := field.EndVisit(killer)
	require.True(t, left)

	where := map[uuid.UUID]components.TransformComponent{}
	for _, m := range monstersIn(field) {
		where[m.ID] = *transformOf(t, m)
	}

	loopTickFor(t, field, clock, wallSeconds(FieldRespawnDelay+FieldDropPileLifetime))

	assert.Empty(t, capture.sent, "nothing is broadcast")
	assert.Equal(t, countdown, field.fieldPopulation.spawns[0].refillIn, "the spawn countdown holds still")
	assert.Equal(t, age, pileOf(t, pile).Age, "the pile does not age")
	assert.Len(t, monstersIn(field), len(where), "no monster comes or goes")
	for _, m := range monstersIn(field) {
		assert.Equal(t, where[m.ID], *transformOf(t, m), "monster %s stands where it stood", m.ID)
	}
}

// A field slept for less than a dead monster's delay does not hold it on
// waking; it fills when the rest of the delay runs out in waking time. R24.
func TestFieldSleep_ShortSleepLeavesTheRestOfTheDelayToRun(t *testing.T) {
	field := builtField(t)
	clock, _ := onFakeClock(field)
	slay(t, field, spawnedAt(t, field, 0))

	asleep := 20.0
	sleepFor(t, field, clock, wallSeconds(asleep))
	visitor(t, field, fieldWren)
	loopTick(t, field, clock)
	assert.Equal(t, uuid.Nil, field.fieldPopulation.spawns[0].monster, "not due on waking")

	loopTickFor(t, field, clock, wallSeconds(FieldRespawnDelay-asleep-0.5))
	assert.Equal(t, uuid.Nil, field.fieldPopulation.spawns[0].monster, "not due yet")
	loopTickFor(t, field, clock, wallSeconds(1))
	assert.NotEqual(t, uuid.Nil, field.fieldPopulation.spawns[0].monster, "filled once the rest of the delay ran out")
}

// A pile's clocks are wall time: slept past the killer-first window it is
// anyone's on the waking tick, and slept past its lifetime it is gone before
// anyone sees it. R24, Edge State "Sleeping field with a dropped pile".
func TestFieldSleep_WakeCatchesUpAPilesWindowAndLifetime(t *testing.T) {
	field := lootedField(t)
	clock, capture := onFakeClock(field)
	killer := visitor(t, field, fieldWren)
	pile, _ := landPile(t, field, killer)
	field.EndVisit(killer)

	sleepFor(t, field, clock, wallSeconds(FieldLootWindow+1))
	other := visitor(t, field, fieldKael)
	loopTick(t, field, clock)
	assert.Equal(t, uuid.Nil, pileOf(t, pile).ReservedFor, "past the window: anyone's")

	field.EndVisit(other)
	sleepFor(t, field, clock, wallSeconds(FieldDropPileLifetime))
	visitor(t, field, fieldKael)
	loopTick(t, field, clock)
	_, still := field.EntityManager.GetEntity(pile.ID)
	assert.False(t, still, "past its lifetime: gone on the waking tick")
	assert.NotContains(t, capture.sent[len(capture.sent)-1], pile, "never sent once it is past its lifetime")
}

// An opened chest slept past its restock delay is closed and empty on the
// waking tick; asleep, it holds still. R24.
func TestFieldSleep_WakeRestocksAChestThatFellDueAsleep(t *testing.T) {
	fen := lootedFen(t, twoItems(0))
	clock, _ := onFakeClock(fen)
	chest, player := firstChest(t, fen)
	require.NoError(t, fen.handleInteract(player, chest.ID))
	require.NotEmpty(t, chestHolds(t, chest))
	releaseInteraction(fen, chest.ID, player)
	fen.RemovePlayer(player.String())

	sleepFor(t, fen, clock, wallSeconds(FenChestRestockDelay+1))
	assert.True(t, openable(t, chest).IsOpen, "asleep, the chest holds still")

	at := transformOf(t, chest)
	seatAt(fen, FieldPoint{X: at.X, Y: at.Y})
	loopTick(t, fen, clock)
	assert.False(t, openable(t, chest).HasBeenOpened, "restocked on waking: the next open rolls afresh")
	assert.Empty(t, chestHolds(t, chest))
}

// A spawn point that falls due on waking beside the arriving body waits for
// the delver-exclusion radius, as at any time. R24, Edge State "A spawn point
// due on wake beside the arrival point".
func TestFieldSleep_DueOnWakeBesideTheArrivalWaits(t *testing.T) {
	field := builtField(t)
	clock, _ := onFakeClock(field)
	at := field.fieldLayout.SpawnPoints[0]
	slay(t, field, spawnedAt(t, field, 0))

	sleepFor(t, field, clock, wallSeconds(FieldRespawnDelay+5))
	memberID := visitor(t, field, fieldWren)
	moveBody(t, field, memberID, at.X+MonsterDelverExclusion-1, at.Y)
	loopTick(t, field, clock)
	assert.Equal(t, uuid.Nil, field.fieldPopulation.spawns[0].monster, "waits while the arrival stands near")

	moveBody(t, field, memberID, at.X+MonsterDelverExclusion+200, at.Y)
	loopTickFor(t, field, clock, wallSeconds(FieldRespawnRetry+0.1))
	assert.NotEqual(t, uuid.Nil, field.fieldPopulation.spawns[0].monster, "filled once the player moved off")
}

// A fallen body is a body: a field whose players are all fallen stays awake,
// so they rise. Edge State "Everyone in a field fallen".
func TestFieldSleep_AllFallenStaysAwake(t *testing.T) {
	field := builtField(t)
	clock, capture := onFakeClock(field)
	memberID := visitor(t, field, fieldWren)
	setHealth(t, delverEntity(t, field, memberID), 0)
	loopTick(t, field, clock)
	require.False(t, systems.InPlay(delverEntity(t, field, memberID)), "fallen")

	loopTickFor(t, field, clock, wallSeconds(1))
	assert.False(t, field.sleep.asleep)
	assert.Len(t, capture.sent, 1+constants.GameFrameRate, "every tick steps and sends")
}

// The hub and a run never sleep: with nobody in them they tick and send as
// before. R23, AC "The hub and runs tick as before".
func TestFieldSleep_HubAndRunNeverSleep(t *testing.T) {
	for name, bounds := range map[string]WorldBounds{"hub": HubBounds(), "run": RunBounds()} {
		t.Run(name, func(t *testing.T) {
			s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, bounds)
			assert.Nil(t, s.sleep)
			capture := &capturingSerializer{}
			s.stateSerializer = capture

			for range 10 {
				_, err := s.advanceTick(1.0 / float64(constants.GameFrameRate))
				require.NoError(t, err)
			}
			assert.Len(t, capture.sent, 10, "a broadcast every tick")
		})
	}
}
