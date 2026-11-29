package game

import (
	"fmt"
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// contentFloors builds floor 1 and floor 2 of n seeded runs and calls f with
// each dungeon floor.
func contentFloors(t *testing.T, n int, f func(seed uint64, s *Session, d *dungeonFloor)) {
	t.Helper()
	for seed := uint64(1); seed <= uint64(n); seed++ {
		s, _ := dungeonRun(t, seed, 1, 0)
		for depth := 1; depth <= 2; depth++ {
			if depth == 2 {
				require.NoError(t, s.regenerateFloor())
			}
			if s.dungeon != nil {
				f(seed, s, s.dungeon)
			}
		}
	}
}

// FS-KE075 §Change: Room variety R77: role rooms and claimed rooms roll
// nothing; every other room rolls quiet, monsters, a trap or a chest or sack,
// near 30 / 40 / 30 and the decisions near 40 / 60.
func TestRoomContents_RolesClaimsAndTheRoll(t *testing.T) {
	counts := map[roomContent]int{}
	contentFloors(t, 120, func(seed uint64, s *Session, d *dungeonFloor) {
		roles := d.layout.Roles
		require.Len(t, d.contents, len(d.layout.Rooms), "seed %d: every room is given its contents", seed)
		for room := range d.layout.Rooms {
			c := d.content(room)
			counts[c]++
			isRole := room == roles.Start || room == roles.Stairs || slices.Contains(roles.Treasure, room) ||
				d.isRespite(room) || slices.ContainsFunc(d.layout.Hidden, func(h levelgen.BarredRoom) bool { return h.Room == room }) ||
				(roles.HasEscapeDoor() && (room == roles.Switch || room == roles.EscapeDoor))
			if isRole {
				assert.Equal(t, contentRole, c, "seed %d room %d: a role room", seed, room)
				continue
			}
			if d.encounter != nil && d.encounter.room == room {
				assert.Equal(t, contentClaimed, c, "seed %d room %d: the encounter's", seed, room)
			}
		}
	})
	ordinary := counts[contentQuiet] + counts[contentMonsters] + counts[contentTrap] + counts[contentContainer]
	require.Positive(t, ordinary)
	share := func(c roomContent) float64 { return float64(counts[c]) / float64(ordinary) }
	assert.InDelta(t, RoomQuietShare, share(contentQuiet), 0.04, "quiet")
	assert.InDelta(t, RoomMonstersShare, share(contentMonsters), 0.04, "monsters")
	decisions := float64(counts[contentTrap] + counts[contentContainer])
	assert.InDelta(t, DecisionTrapShare, float64(counts[contentTrap])/decisions, 0.06, "a trap among the decisions")
	assert.Positive(t, counts[contentClaimed], "seals and encounters claim rooms")
}

// R78-R81: at the build, no rolled monster stands in a room that did not roll
// monsters but a treasure room's guards and a top-up's; a monsters room holds
// 1-2, a hall 1-2; a container stands only in a treasure or chest-or-sack room,
// one each; a trap lies only in a trap room or a corridor, and a trap room
// holds one when the count allows. A trap or container room that is not a
// hall holds a top-up's monsters, at most 2, only once no room but a hall is
// still quiet; a hall that rolled a trap or a container, only once every room
// but a hall is full and no hall is still quiet (FS-KE075 §Change: The top-up
// reaches the minimum on any room mix R1-R3).
func TestRoomContents_ThePopulationContainersAndTrapsReadIt(t *testing.T) {
	contentFloors(t, 60, func(seed uint64, s *Session, d *dungeonFloor) {
		roles := d.layout.Roles
		if soleChallenge(d) != nil && soleChallenge(d).kind == components.ChallengeDais {
			assertOnlyTheDaisSpikes(t, s, d, fmt.Sprintf("seed %d", seed))
		}
		monsters, containers, traps := map[int]int{}, map[int]int{}, map[int]int{}
		corridorTraps := 0
		for _, e := range s.EntityManager.GetAllEntities() {
			tc, ok := e.GetComponent(ecs.ComponentTypeTransform)
			if !ok {
				continue
			}
			at := tc.(*components.TransformComponent)
			room := d.roomAt(at.X, at.Y)
			switch {
			case e.HasComponent(ecs.ComponentTypeEnemy) && !e.HasComponent(ecs.ComponentTypeAmbush) && !monsterOf(e).Boss && !monsterOf(e).Champion:
				monsters[room]++
			case isRolledContainer(e): // a hidden cache is no room's contents
				containers[room]++
			case e.HasComponent(ecs.ComponentTypeTrap) && isDaisSpike(s, e):
				// a dais's ledge spikes are on top of the floor's count
				// (FS-9TR4A §D R27), checked by assertOnlyTheDaisSpikes
			case e.HasComponent(ecs.ComponentTypeTrap):
				if room < 0 {
					corridorTraps++
				} else {
					traps[room]++
				}
			}
		}
		trapRooms := 0
		var bare []int
		// a trap or container room takes the top-up only past every quiet
		// room, and a hall's only once every room but a hall is full, and
		// past every quiet hall
		quietLeft := func(hall bool) bool {
			return slices.ContainsFunc(d.roomsHolding(contentQuiet), func(room int) bool { return d.isHall(room) == hall })
		}
		roomLeft := slices.ContainsFunc(append(d.roomsHolding(contentTrap), d.roomsHolding(contentContainer)...), func(room int) bool {
			return !d.isHall(room) && room != roles.Start && !d.isChallengeRoom(room) && monsters[room] < RoomMonstersTopUpMax
		})
		toppedUp := func(room int) {
			shut := quietLeft(false)
			if d.isHall(room) {
				shut = shut || roomLeft || quietLeft(true)
			}
			if shut {
				assert.Zero(t, monsters[room], "seed %d room %d (%d): no rolled monster", seed, room, d.content(room))
				return
			}
			assert.LessOrEqual(t, monsters[room], RoomMonstersTopUpMax, "seed %d room %d (%d): a top-up's", seed, room, d.content(room))
		}
		for room := range d.layout.Rooms {
			c := d.content(room)
			switch {
			case slices.Contains(roles.Treasure, room):
				assert.LessOrEqual(t, containers[room], 1, "seed %d room %d: a treasure room's chest", seed, room)
			case c == contentRole:
				// what its role puts there, a hidden room's chest among it
				assert.Zero(t, monsters[room], "seed %d room %d: a role room holds no rolled monster", seed, room)
			case c == contentMonsters:
				// one or two, a trim leaving one (R79); a hall's pack is a brute
				// and 0-1
				assert.GreaterOrEqual(t, monsters[room], 1, "seed %d room %d: a monsters room holds one at least", seed, room)
				assert.LessOrEqual(t, monsters[room], RoomMonstersTopUpMax, "seed %d room %d: a monsters room", seed, room)
				assert.Zero(t, containers[room], "seed %d room %d", seed, room)
			case c == contentContainer:
				toppedUp(room)
				assert.LessOrEqual(t, containers[room], 1, "seed %d room %d", seed, room)
			case c == contentTrap:
				toppedUp(room)
				assert.Zero(t, containers[room], "seed %d room %d (%d): no container", seed, room, c)
			default:
				assert.Zero(t, monsters[room], "seed %d room %d (%d): no rolled monster", seed, room, c)
				assert.Zero(t, containers[room], "seed %d room %d (%d): no container", seed, room, c)
			}
			if c == contentTrap {
				trapRooms++
				if traps[room] == 0 {
					bare = append(bare, room)
				}
			} else {
				assert.Zero(t, traps[room], "seed %d room %d (%d): no trap outside a trap room", seed, room, c)
			}
		}
		// a trap room is left bare only on the walk to the gate, its traps
		// owed to the half off it, or when the count ran out
		walk := d.gateWalkRegions()
		if trapRooms <= trapCount(currentFloor(t, s).Depth) {
			for _, room := range bare {
				assert.True(t, walk[d.roomRegion(room)], "seed %d room %d: a trap room off the walk holds a trap", seed, room)
			}
		}
	})
}

// R83, R84: a floor whose rolls leave it short turns rolled quiet rooms to
// monsters, a hall only last; the floor map names the rooms that are still
// quiet, and each holds nothing: no monster, container or trap stands in it.
func TestRoomContents_TheFloorMapNamesTheQuietRooms(t *testing.T) {
	turnedFloors := 0
	contentFloors(t, 200, func(seed uint64, s *Session, d *dungeonFloor) {
		// the rolls as planned, before the population turned any room
		planned := *d
		planned.contents = nil
		planned.planContents(currentFloor(t, s).Depth)

		msg := s.floorMap.Load()
		require.NotNil(t, msg)
		named, ok := msg.Payload["quiet_rooms"].([]int)
		require.True(t, ok, "seed %d: quiet_rooms on the floor map", seed)
		held := map[int]int{}
		for _, e := range s.EntityManager.GetAllEntities() {
			tc, ok := e.GetComponent(ecs.ComponentTypeTransform)
			// a hidden cache is a find in the wall, not a room's contents
			contents := e.HasComponent(ecs.ComponentTypeEnemy) && !monsterOf(e).Boss || isRolledContainer(e) || e.HasComponent(ecs.ComponentTypeTrap)
			if !ok || !contents {
				continue
			}
			at := tc.(*components.TransformComponent)
			held[d.regionAt(at.X, at.Y)]++
		}
		for _, region := range named {
			assert.Zero(t, held[region], "seed %d region %d: a named quiet room holds nothing", seed, region)
		}
		turned := false
		for room := range d.layout.Rooms {
			if planned.content(room) == contentQuiet && d.content(room) == contentMonsters {
				turned = true
				assert.NotContains(t, named, d.roomRegion(room), "seed %d room %d: turned, it is named quiet no more", seed, room)
				assert.Positive(t, held[d.roomRegion(room)], "seed %d room %d: a turned room holds its monster", seed, room)
				// a hall turns only last, once no room but a hall is still
				// quiet (FS-KE075 §Change: The top-up reaches the minimum on
				// any room mix R1-R2)
				if d.isHall(room) {
					assert.False(t, slices.ContainsFunc(d.roomsHolding(contentQuiet), func(r int) bool { return !d.isHall(r) }),
						"seed %d room %d: a hall turns only past every other quiet room", seed, room)
				}
			}
		}
		if turned {
			turnedFloors++
		}
	})
	require.Positive(t, turnedFloors, "some floor in the sweep turns a quiet room")
}
