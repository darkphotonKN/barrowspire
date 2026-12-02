package game

import (
	"math"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// wayOutCell is the cell size of the hand-made dungeon floors below.
const wayOutCell = 32.0

// openDungeon is a cols by rows dungeon floor whose every cell is open ground
// but the blocked ones, given as (col, row).
func openDungeon(cols, rows int, blocked ...[2]int) *dungeonFloor {
	region := make([]int, cols*rows)
	for i := range region {
		region[i] = 1
	}
	for _, b := range blocked {
		region[b[1]*cols+b[0]] = 0
	}
	return &dungeonFloor{layout: levelgen.DungeonLayout{Cols: cols, Rows: rows, CellSize: wayOutCell}, region: region}
}

// topBossRecord is the kill record of a top floor's champion fallen at (x, y).
func topBossRecord(x, y float64) systems.KillRecord {
	return systems.KillRecord{
		MonsterEntityID: uuid.New(), Archetype: components.MonsterArchetypeGhoul, Level: 9,
		Boss: true, Champion: true, TopBoss: true, KillerMemberID: uuid.New(), X: x, Y: y, Floor: 3,
	}
}

// wayOuts is every way out in the world.
func wayOuts(s *Session) []*ecs.Entity {
	var out []*ecs.Entity
	for _, e := range s.EntityManager.GetAllEntities() {
		if e.HasComponent(ecs.ComponentTypeWayOut) {
			out = append(out, e)
		}
	}
	return out
}

func positionOf(t *testing.T, e *ecs.Entity) (float64, float64) {
	t.Helper()
	tc, ok := e.GetComponent(ecs.ComponentTypeTransform)
	require.True(t, ok)
	at := tc.(*components.TransformComponent)
	return at.X, at.Y
}

// fall is a fall point at the middle of cell (10, 10) of an openDungeon.
var fall = [2]float64{10.5 * wayOutCell, 10.5 * wayOutCell}

// The top boss's kill record, handed to a run's kill consumers on its tick,
// opens one way out WayOutOffset north of the fall on open ground; a second
// record for a marked boss opens no second. FS-R82P4 §A R3, R5, §B R7.
func TestWayOut_TopBossFall_OpensOneOnTheKillTick(t *testing.T) {
	s := coopRun(t)
	s.dungeon = openDungeon(21, 21)
	require.Empty(t, wayOuts(s), "none before the fall")

	s.publishKills([]systems.KillRecord{topBossRecord(fall[0], fall[1])})

	opened := wayOuts(s)
	require.Len(t, opened, 1)
	x, y := positionOf(t, opened[0])
	assert.InDelta(t, fall[0], x, 1e-9)
	assert.InDelta(t, fall[1]-WayOutOffset, y, 1e-9)

	s.publishKills([]systems.KillRecord{topBossRecord(fall[0], fall[1])})
	assert.Len(t, wayOuts(s), 1, "at most one a run")
}

// Only the top-boss mark opens a way out: a contract mark (a Champion too), a
// Blood Demon, an elite or a standard monster opens none. FS-R82P4 §A R1-R2.
func TestWayOut_OnlyTheMarkOpensIt(t *testing.T) {
	tests := []struct {
		name string
		edit func(r *systems.KillRecord)
	}{
		{"a contract mark", func(r *systems.KillRecord) { r.TopBoss = false }},
		{"a blood demon", func(r *systems.KillRecord) {
			r.TopBoss, r.Champion, r.Archetype = false, false, components.MonsterArchetypeBloodDemon
		}},
		{"an elite", func(r *systems.KillRecord) { r.TopBoss, r.Champion, r.Boss, r.Elite = false, false, false, true }},
		{"a standard monster", func(r *systems.KillRecord) { r.TopBoss, r.Champion, r.Boss = false, false, false }},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := coopRun(t)
			s.dungeon = openDungeon(21, 21)
			record := topBossRecord(fall[0], fall[1])
			tt.edit(&record)

			s.publishKills([]systems.KillRecord{record})

			assert.Empty(t, wayOuts(s))
		})
	}
}

// Whoever dealt the blow, it opens: a hired ally, a reflected hit, a delver who
// has since died (a kill record names its killer but never asks after them).
// FS-R82P4 §A R4.
func TestWayOut_OpensWhoeverDealtTheBlow(t *testing.T) {
	tests := []struct {
		name string
		edit func(r *systems.KillRecord)
	}{
		{"a hired ally", func(r *systems.KillRecord) { r.ByAlly = true }},
		{"no delver credited", func(r *systems.KillRecord) { r.KillerMemberID = uuid.Nil }},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := coopRun(t)
			s.dungeon = openDungeon(21, 21)
			record := topBossRecord(fall[0], fall[1])
			tt.edit(&record)

			s.publishKills([]systems.KillRecord{record})

			assert.Len(t, wayOuts(s), 1)
		})
	}
}

// It stands at the first walkable of N, NE, E, SE, S, SW, W, NW, WayOutOffset
// from the fall, else on the fall point; on a floor of buildings, clear of
// them and inside the map. FS-R82P4 §B R7.
func TestWayOut_StandsAtTheFirstWalkableCompassPoint(t *testing.T) {
	d := math.Sqrt2 / 2 * WayOutOffset
	// the cell each compass point of fall lands in, N first
	compassCells := [][2]int{{10, 7}, {12, 8}, {13, 10}, {12, 12}, {10, 13}, {8, 12}, {7, 10}, {8, 8}}

	tests := []struct {
		name   string
		build  func(s *Session)
		fx, fy float64
		wx, wy float64
	}{
		{"N open", func(s *Session) { s.dungeon = openDungeon(21, 21) }, fall[0], fall[1], fall[0], fall[1] - WayOutOffset},
		{"N blocked, NE open", func(s *Session) { s.dungeon = openDungeon(21, 21, compassCells[0]) },
			fall[0], fall[1], fall[0] + d, fall[1] - d},
		{"all eight blocked", func(s *Session) { s.dungeon = openDungeon(21, 21, compassCells...) },
			fall[0], fall[1], fall[0], fall[1]},
		{"buildings: N in a building, NE clear", func(s *Session) {
			s.dungeon = nil
			s.AddBuilding(900, 800, 150, 150, 20, runDoorWidth)
		}, 1000, 1000, 1000 + d, 1000 - d},
		{"buildings: N and NE off the map, E on it", func(s *Session) { s.dungeon = nil }, 10, 10, 10 + WayOutOffset, 10},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := coopRun(t)
			tt.build(s)

			s.publishKills([]systems.KillRecord{topBossRecord(tt.fx, tt.fy)})

			opened := wayOuts(s)
			require.Len(t, opened, 1)
			x, y := positionOf(t, opened[0])
			assert.InDelta(t, tt.wx, x, 1e-9)
			assert.InDelta(t, tt.wy, y, 1e-9)
		})
	}
}

// A living delver's interact in reach escapes them, settled as an escape,
// and leaves the escape door locked and shut and the way out standing for
// the next. FS-R82P4 §B R8, §C R10-R11.
func TestWayOut_InteractInReach_Escapes(t *testing.T) {
	s, emitter, _ := settlingRun(t)
	playerID, delver := seatedDelver(t, s, "warrior", 300, 300)
	seatedDelver(t, s, "mage", 900, 900)
	door := CreateEscapeDoorEntity(s.EntityManager, EscapeConfig{X: 1200, Y: 300})
	wayOut := CreateWayOutEntity(s.EntityManager, 330, 300)

	require.NoError(t, s.handleInteract(playerID, wayOut.ID))

	pc, _ := delver.GetComponent(ecs.ComponentTypePlayer)
	assert.True(t, pc.(*components.PlayerComponent).Escape)
	require.Equal(t, []string{playerID.String()}, emitter.settledMembers())
	assert.True(t, emitter.settlements[0].Player.Escape, "settled as an escape")

	lc, _ := door.GetComponent(ecs.ComponentTypeLockable)
	assert.True(t, lc.(*components.LockableComponents).IsLocked, "the escape door stays locked")
	oc, _ := door.GetComponent(ecs.ComponentTypeOpenable)
	assert.False(t, oc.(*components.OpenableComponent).IsOpen, "and shut")
	assert.Len(t, wayOuts(s), 1, "the way out stays")
}

// Out of reach is refused with the escape door's reply; a dead or escaped
// delver's interact is refused as out of play. FS-R82P4 §C R12-R13.
func TestWayOut_Refusals(t *testing.T) {
	t.Run("out of reach", func(t *testing.T) {
		s, _, _ := settlingRun(t)
		sender := s.sender.(*recordingSender)
		playerID, delver := seatedDelver(t, s, "warrior", 300, 300)
		wayOut := CreateWayOutEntity(s.EntityManager, 500, 300)

		err := s.handleInteract(playerID, wayOut.ID)

		assert.ErrorIs(t, err, ErrOutOfRange)
		sent := sender.to(playerID)
		require.NotEmpty(t, sent)
		assert.Equal(t, "too far away to interact", sent[len(sent)-1].Payload["message"])
		assert.Equal(t, RefusalTooFar, sent[len(sent)-1].Payload["reason"], "FS-310T5 §F R28")
		pc, _ := delver.GetComponent(ecs.ComponentTypePlayer)
		assert.False(t, pc.(*components.PlayerComponent).Escape)
	})
	for _, out := range []struct {
		name string
		mark func(*testing.T, *ecs.Entity)
	}{{"dead", kill}, {"escaped", markEscaped}} {
		t.Run(out.name, func(t *testing.T) {
			s, emitter, _ := settlingRun(t)
			playerID, delver := seatedDelver(t, s, "warrior", 300, 300)
			wayOut := CreateWayOutEntity(s.EntityManager, 330, 300)
			out.mark(t, delver)

			err := s.handleInteract(playerID, wayOut.ID)

			assert.ErrorIs(t, err, ErrDelverOutOfPlay)
			assert.Empty(t, emitter.settledMembers())
		})
	}
}

// Several delvers step through one after another with no per-target hold
// refusing the second. FS-R82P4 §C R15.
func TestWayOut_TwoDelversBothStepThrough(t *testing.T) {
	s, emitter, _ := settlingRun(t)
	first, _ := seatedDelver(t, s, "warrior", 300, 300)
	second, _ := seatedDelver(t, s, "mage", 360, 300)
	seatedDelver(t, s, "archer", 900, 900)
	wayOut := CreateWayOutEntity(s.EntityManager, 330, 300)

	require.NoError(t, s.handleInteract(first, wayOut.ID))
	require.NoError(t, s.handleInteract(second, wayOut.ID))

	assert.ElementsMatch(t, []string{first.String(), second.String()}, emitter.settledMembers())
}
