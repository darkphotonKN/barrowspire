package game

import (
	"math/rand/v2"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-0CQS4 §D R16-R22, §H R45. I-0CQS4-3; the reliquary key, I-0CQS4-4.

// wallCluesIn is the wall clues a frame lists among its seal pieces.
func wallCluesIn(state *types.ClientGameState) []*types.SealPieceState {
	var clues []*types.SealPieceState
	for _, p := range state.SealPieces {
		if p.Kind == string(components.LoreWallClue) {
			clues = append(clues, p)
		}
	}
	return clues
}

// towardOf is a wall_clue reply's toward.
func towardOf(t *testing.T, reply map[string]interface{}) (float64, float64) {
	t.Helper()
	toward, ok := reply["toward"].(map[string]float64)
	require.True(t, ok, "toward is sent: %v", reply["toward"])
	return toward["x"], toward["y"]
}

// layWallClue on a world with no dungeon floor stands one wall clue that
// every member's state carries as wall_clue with no detection, and that a
// delver in reach reads as wall_clue, its target kind and the unit vector to
// its target rounded to two places, the same on every read; out of reach the
// read is refused as any interact is. R19-R21, R45.
func TestLayWallClue_NoDungeonFloor_ReadsTowardItsTarget(t *testing.T) {
	tests := []struct {
		name         string
		target       point
		kind         components.ClueTarget
		wantX, wantY float64
	}{
		{"due east to a hidden cache", point{100, 0}, components.ClueHiddenCache, 1, 0},
		{"down and right to a hidden room", point{300, 400}, components.ClueHiddenRoom, 0.6, 0.8},
		{"a diagonal, rounded", point{-50, -50}, components.ClueHiddenCache, -0.71, -0.71},
		{"due north to the reliquary's key", point{0, -200}, components.ClueReliquaryKey, 0, -1},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s, sender := openGroundRun(t)
			delver, body := placeDelver(t, s, "warrior", 20, 0)
			clue := s.layWallClue(point{0, 0}, tt.target, tt.kind)

			got := wallCluesIn(runState(t, s, delver))
			require.Len(t, got, 1, "sent with no detection")
			assert.Equal(t, clue.ID, got[0].EntityID)
			assert.False(t, clue.HasComponent(ecs.ComponentTypeDetectable), "never detected or concealed")

			for read := range 2 {
				releaseInteraction(s, clue.ID, delver)
				require.NoError(t, s.handleInteract(delver, clue.ID), "read %d", read)
				reply := lastReply(t, sender, delver)
				assert.Equal(t, true, reply["success"])
				assert.Equal(t, ReasonWallClue, reply["reason"])
				assert.Equal(t, string(tt.kind), reply["target"])
				x, y := towardOf(t, reply)
				assert.InDelta(t, tt.wantX, x, 1e-9, "read %d", read)
				assert.InDelta(t, tt.wantY, y, 1e-9, "read %d", read)
			}

			releaseInteraction(s, clue.ID, delver)
			transformOf(t, body).X = 20 * cell
			assert.ErrorIs(t, s.handleInteract(delver, clue.ID), ErrOutOfRange, "out of reach")
		})
	}
}

// clueOf is a wall clue entity's lore piece, its target with it.
func clueOf(t *testing.T, e *ecs.Entity) *components.LorePieceComponent {
	t.Helper()
	lc, ok := e.GetComponent(ecs.ComponentTypeLorePiece)
	require.True(t, ok)
	return lc.(*components.LorePieceComponent)
}

// floorTarget is a real target's kind and the room holding it.
type floorTarget struct {
	kind components.ClueTarget
	room int
}

// floorClueTargets is every real target on d's floor a wall clue may point at,
// by its point: each hidden room's secret door's first cell centre, in the
// hidden room, each hidden cache's spot, in its room, and the reliquary's key
// where it lies, on a floor holding one.
func floorClueTargets(t *testing.T, s *Session, d *dungeonFloor) map[point]floorTarget {
	t.Helper()
	targets := map[point]floorTarget{}
	if room, at, ok := d.reliquaryKey(); ok {
		targets[at] = floorTarget{components.ClueReliquaryKey, room}
	}
	for _, h := range d.layout.Hidden {
		targets[d.cellCentre(components.Cell{X: h.Barrier.X, Y: h.Barrier.Y})] = floorTarget{components.ClueHiddenRoom, h.Room}
	}
	for _, cache := range hiddenCaches(s) {
		at := transformOf(t, cache)
		targets[point{at.X, at.Y}] = floorTarget{components.ClueHiddenCache, d.roomAt(at.X, at.Y)}
	}
	return targets
}

// eligibleClueRoom is whether a wall clue pointing at a target in targetRoom
// may stand in room: never a hidden, the stairs or a challenge room, nor the
// target's own room. R18.
func eligibleClueRoom(d *dungeonFloor, room, targetRoom int) bool {
	return room != d.layout.Roles.Stairs && !d.isHidden(room) && !d.isChallengeRoom(room) && room != targetRoom
}

// sqDist is the squared distance between a and b.
func sqDist(a, b point) float64 {
	dx, dy := a.x-b.x, a.y-b.y
	return dx*dx + dy*dy
}

// Over seeded floors, each lays at most 2 wall clues, some 2 and some 1 or
// more seen, each pointing at a real target of its kind on that floor, one
// clue a target; each stands on the centre of a room cell beside rock, off
// the doorways, in the eligible room whose centre cell is nearest its target,
// and is sent with no detection. R16-R19, R22.
func TestBuildFloor_LaysWallCluesAtRealTargets(t *testing.T) {
	counts := map[int]int{}
	climbFloors(t, 20, func(seed uint64, depth int, s *Session, d *dungeonFloor) {
		clues := loreOfKind(s, components.LoreWallClue)
		counts[len(clues)]++
		require.LessOrEqual(t, len(clues), WallCluesMax, "seed %d floor %d", seed, depth)
		targets := floorClueTargets(t, s, d)
		pointed := map[point]bool{}
		for _, clue := range clues {
			lore := clueOf(t, clue)
			target := point{lore.Target.X, lore.Target.Y}
			real, ok := targets[target]
			require.True(t, ok, "seed %d floor %d: a real target", seed, depth)
			assert.Equal(t, real.kind, lore.Points, "seed %d floor %d: of its kind", seed, depth)
			assert.False(t, pointed[target], "seed %d floor %d: one clue a target", seed, depth)
			pointed[target] = true
			assert.False(t, clue.HasComponent(ecs.ComponentTypeDetectable), "seed %d floor %d: no detection", seed, depth)

			at := transformOf(t, clue)
			c := d.cellOf(point{at.X, at.Y})
			assert.Equal(t, d.cellCentre(c), point{at.X, at.Y}, "seed %d floor %d: on its cell's centre", seed, depth)
			assert.Equal(t, c, lore.Cell)
			assert.True(t, besideRock(d, c), "seed %d floor %d: beside a wall", seed, depth)
			assert.False(t, d.doorway[c.Y*d.layout.Cols+c.X], "seed %d floor %d: off the doorways", seed, depth)

			room := d.roomAt(at.X, at.Y)
			require.GreaterOrEqual(t, room, 0, "seed %d floor %d: in a room", seed, depth)
			require.True(t, eligibleClueRoom(d, room, real.room), "seed %d floor %d: room %d is eligible", seed, depth, room)
			for other := range d.layout.Rooms {
				if eligibleClueRoom(d, other, real.room) {
					assert.LessOrEqual(t, sqDist(d.cellCentre(d.cellOf(d.roomCentre(room))), target),
						sqDist(d.cellCentre(d.cellOf(d.roomCentre(other))), target),
						"seed %d floor %d: room %d is nearer the target than room %d", seed, depth, other, room)
				}
			}
		}
	})
	assert.Positive(t, counts[WallCluesMax], "floors lay %d", WallCluesMax)
}

// keyClues is the wall clues standing on s's floor that point at the
// reliquary's key.
func keyClues(t *testing.T, s *Session) []*components.LorePieceComponent {
	t.Helper()
	var keys []*components.LorePieceComponent
	for _, clue := range loreOfKind(s, components.LoreWallClue) {
		if lore := clueOf(t, clue); lore.Points == components.ClueReliquaryKey {
			keys = append(keys, lore)
		}
	}
	return keys
}

// A hand-built floor holding a locked reliquary and two hidden caches, and no
// hidden room, lays exactly 2 wall clues, one of them pointing at the key
// where it lies, on every seed: the key is taken ahead of the shuffle. R16-R17.
func TestLayWallClues_AReliquaryAndTwoCaches_OneClueIsTheKeys(t *testing.T) {
	for seed := uint64(1); seed <= 8; seed++ {
		s, d := handBuiltFloor(t, seed)
		d.layout.Hidden = nil
		rng := rand.New(rand.NewPCG(seed, 1))
		room, keyRoom, ok := d.reliquaryFits(rng)
		require.True(t, ok, "seed %d: room for a reliquary", seed)
		require.NoError(t, s.layReliquary(d, room, keyRoom), "seed %d", seed)
		traps := trapCells(s.EntityManager.GetAllEntities())
		for _, cacheRoom := range d.hiddenCacheRooms() {
			if len(hiddenCaches(s)) == 2 {
				break
			}
			if at, ok := s.hiddenCacheSpot(rng, d, cacheRoom, traps); ok {
				s.layHiddenCache(at)
			}
		}
		require.Len(t, hiddenCaches(s), 2, "seed %d: two other targets", seed)

		s.layWallClues(firstFloor, d)

		assert.Len(t, loreOfKind(s, components.LoreWallClue), WallCluesMax, "seed %d", seed)
		keys := keyClues(t, s)
		require.Len(t, keys, 1, "seed %d: the key's clue among them", seed)
		_, at, _ := d.reliquaryKey()
		assert.Equal(t, components.Spot{X: at.x, Y: at.y}, keys[0].Target, "seed %d: pointing at the key", seed)
	}
}

// Over seeded floors that lay a reliquary, each floor has one wall clue
// pointing at the key; over seeded floors of the usual draw, a floor with no
// reliquary has none (the sweep above holds every clue to a real target).
// R16-R17; Edge States: no reliquary on the floor.
func TestBuildFloor_AReliquaryFloorsCluePointsAtItsKey(t *testing.T) {
	keyed := 0
	climbFloors(t, 20, func(seed uint64, depth int, s *Session, d *dungeonFloor) {
		if _, _, ok := d.reliquaryKey(); !ok {
			return
		}
		keyed++
		assert.Len(t, keyClues(t, s), 1, "seed %d floor %d: the key's clue", seed, depth)
	}, forcedChallenge(components.ChallengeReliquary))
	require.Positive(t, keyed, "the sweep lays reliquaries")

	climbFloors(t, 20, func(seed uint64, depth int, s *Session, d *dungeonFloor) {
		if _, _, ok := d.reliquaryKey(); !ok {
			assert.Empty(t, keyClues(t, s), "seed %d floor %d: no reliquary, no key clue", seed, depth)
		}
	})
}

// A dungeon floor with neither a hidden room nor a hidden cache lays no wall
// clue; neither does a floor of buildings. R17.
func TestBuildFloor_NoTargetLaysNoWallClue(t *testing.T) {
	s, _ := dungeonRun(t, 4, 1, 0)
	d := s.dungeon
	require.NotNil(t, d)
	_, _, reliquary := d.reliquaryKey()
	require.False(t, reliquary, "seed 4's floor 1 holds no reliquary key")
	for _, e := range append(hiddenCaches(s), loreOfKind(s, components.LoreWallClue)...) {
		s.EntityManager.RemoveEntity(e.ID)
	}
	d.layout.Hidden = nil
	s.layWallClues(firstFloor, d)
	assert.Empty(t, loreOfKind(s, components.LoreWallClue), "no target, no clue")

	failGeneration(s)
	require.NoError(t, s.stepFloor(components.StairsUp))
	require.Nil(t, s.dungeon)
	assert.Empty(t, loreOfKind(s, components.LoreWallClue), "a floor of buildings")
}
