package game

import (
	"fmt"
	"hash/fnv"
	"math"
	"slices"
	"strings"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-9TR4A §A R1-R12, §B R13-R16. I-9TR4A-1.

// handBuiltFloor is a dungeon floor of the real generator's layout for seed
// in a run world, with nothing laid on it: no floor draw, no generateDungeonFloor
// or layDungeon, no room contents plan. The room trial builds its floor so.
func handBuiltFloor(t *testing.T, seed uint64) (*Session, *dungeonFloor) {
	t.Helper()
	s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, &countingItemsClient{}, RunBounds())
	layout, err := levelgen.GenerateDungeon(levelgen.DungeonFloor1Params, seed)
	require.NoError(t, err)
	return s, newDungeonFloor(layout)
}

// twoRoomsBesidesTheStart is two rooms of d, neither the start room.
func twoRoomsBesidesTheStart(d *dungeonFloor) (int, int) {
	var rooms []int
	for room := range d.layout.Rooms {
		if room != d.layout.Roles.Start {
			rooms = append(rooms, room)
		}
	}
	return rooms[0], rooms[len(rooms)-1]
}

// containerOf is e's container.
func containerOf(t *testing.T, e *ecs.Entity) *components.ContainerComponent {
	t.Helper()
	cc, ok := e.GetComponent(ecs.ComponentTypeContainer)
	require.True(t, ok, "a container")
	return cc.(*components.ContainerComponent)
}

// challengeOf is the floor's one challenge entity's state.
func challengeOf(t *testing.T, s *Session) *components.ChallengeComponent {
	t.Helper()
	cc, _ := onlyEntity(t, s, ecs.ComponentTypeChallenge).GetComponent(ecs.ComponentTypeChallenge)
	return cc.(*components.ChallengeComponent)
}

// challengeOfKind is the state of the floor's one challenge entity of kind,
// on a floor that may hold several kinds (the room trial's, R11).
func challengeOfKind(t *testing.T, s *Session, kind components.ChallengeKind) *components.ChallengeComponent {
	t.Helper()
	var found []*components.ChallengeComponent
	for _, e := range s.EntityManager.GetAllEntities() {
		if cc, ok := e.GetComponent(ecs.ComponentTypeChallenge); ok && cc.(*components.ChallengeComponent).Kind == kind {
			found = append(found, cc.(*components.ChallengeComponent))
		}
	}
	require.Len(t, found, 1, "one %s", kind)
	return found[0]
}

// challengePiece is the floor's one challenge piece of kind and its state.
func challengePiece(t *testing.T, s *Session, kind components.ChallengePieceKind) (*ecs.Entity, *components.ChallengePieceComponent) {
	t.Helper()
	var found []*ecs.Entity
	for _, e := range s.EntityManager.GetAllEntities() {
		if pc, ok := e.GetComponent(ecs.ComponentTypeChallengePiece); ok && pc.(*components.ChallengePieceComponent).Kind == kind {
			found = append(found, e)
		}
	}
	require.Len(t, found, 1, "one %s", kind)
	pc, _ := found[0].GetComponent(ecs.ComponentTypeChallengePiece)
	return found[0], pc.(*components.ChallengePieceComponent)
}

// R9, R13-R15: layReliquary on a hand-built floor lays a locked better chest,
// carrying its ambush, at a fixture spot in its room, and the key at one in
// the key room, with no floor draw. The floor then answers for both.
func TestLayReliquary_HandBuiltFloor_LaysALockedBetterChestAndItsKey(t *testing.T) {
	s, d := handBuiltFloor(t, 7)
	room, keyRoom := twoRoomsBesidesTheStart(d)

	require.NoError(t, s.layReliquary(d, room, keyRoom))

	chest := onlyEntity(t, s, ecs.ComponentTypeContainer)
	container := containerOf(t, chest)
	assert.Equal(t, components.ContainerKindChest, container.Kind)
	assert.True(t, container.Better, "a reward chest, laid by layBetterChest (R10)")
	assert.True(t, container.Locked)
	assert.True(t, chest.HasComponent(ecs.ComponentTypeAmbush), "forcing it wakes its ambush (R17)")
	at := transformOf(t, chest)
	assert.True(t, offDoorwaysIn(d, point{at.X, at.Y}, room), "the chest stands at a fixture spot in its room")

	key := onlyEntity(t, s, ecs.ComponentTypeChallengePiece)
	pc, _ := key.GetComponent(ecs.ComponentTypeChallengePiece)
	piece := pc.(*components.ChallengePieceComponent)
	assert.Equal(t, components.ChallengePieceReliquaryKey, piece.Kind)
	keyAt := transformOf(t, key)
	assert.True(t, offDoorwaysIn(d, point{keyAt.X, keyAt.Y}, keyRoom), "the key stands at a fixture spot in the key room")
	assert.Equal(t, d.cellOf(point{keyAt.X, keyAt.Y}), piece.Cell)

	challenge := challengeOf(t, s)
	assert.Equal(t, components.ChallengeReliquary, challenge.Kind)
	assert.Equal(t, chest.ID, challenge.Chest)
	assert.False(t, challenge.KeyCarried)
	assert.Equal(t, onlyEntity(t, s, ecs.ComponentTypeChallenge).ID, piece.Challenge)

	gotRoom, gotAt, ok := d.reliquaryKey()
	require.True(t, ok, "the key lies")
	assert.Equal(t, keyRoom, gotRoom)
	assert.Equal(t, point{keyAt.X, keyAt.Y}, gotAt)
	for r := range d.layout.Rooms {
		assert.Equal(t, r == room, d.isChallengeRoom(r), "room %d", r)
	}
}

// R9: a room with no spot lays nothing, and errors: no chest, no key, no
// challenge, and the floor answers none.
func TestLayReliquary_ARoomWithNoSpot_LaysNothing(t *testing.T) {
	for _, tight := range []string{"chest", "key"} {
		t.Run(tight, func(t *testing.T) {
			s, d := handBuiltFloor(t, 7)
			room, keyRoom := twoRoomsBesidesTheStart(d)
			full := room
			if tight == "key" {
				full = keyRoom
			}
			d = newDungeonFloor(tightened(d.layout, full, nil))

			assert.Error(t, s.layReliquary(d, room, keyRoom))

			for _, kind := range []ecs.ComponentType{ecs.ComponentTypeContainer, ecs.ComponentTypeChallengePiece, ecs.ComponentTypeChallenge} {
				assert.Empty(t, entityIDsWith(s, kind), "no %s", kind)
			}
			_, _, ok := d.reliquaryKey()
			assert.False(t, ok)
			assert.False(t, d.isChallengeRoom(room))
		})
	}
}

// R9, R11, Edge States (owner, 2026-11-29): a floor's challenge record holds
// a list of plans. On a floor holding a vault, a reliquary laid in rooms of its
// own is added, and every lookup answers for both. A lay on a room a plan
// holds (the vault's own or its winch room), or of a kind the floor already
// holds, errors and lays nothing, the plans standing as they were.
func TestLay_SeveralPlansOnAFloor_ARoomHeldOrAKindAgainIsRefused(t *testing.T) {
	vaultFloor := func(t *testing.T) (*Session, *dungeonFloor, levelgen.BarredRoom, int, []int) {
		t.Helper()
		s, d, vault, winchRoom := handBuiltVault(t)
		require.NoError(t, s.layVault(d, vault, winchRoom))
		free := slices.DeleteFunc(d.ordinaryRooms(), func(room int) bool { return room == winchRoom })
		require.GreaterOrEqual(t, len(free), 4, "rooms enough for two reliquaries")
		return s, d, vault, winchRoom, free
	}

	t.Run("a different kind in rooms of its own", func(t *testing.T) {
		s, d, vault, winchRoom, free := vaultFloor(t)

		require.NoError(t, s.layReliquary(d, free[0], free[1]))

		require.Len(t, d.challenges, 2, "both plans held")
		assert.Len(t, entityIDsWith(s, ecs.ComponentTypeChallenge), 2)
		for room := range d.layout.Rooms {
			assert.Equal(t, room == vault.Room || room == free[0], d.isChallengeRoom(room), "room %d", room)
		}
		keyRoom, _, ok := d.reliquaryKey()
		assert.True(t, ok, "the reliquary's key answers beside the vault")
		assert.Equal(t, free[1], keyRoom)
		assert.True(t, d.isClaimed(free[1]), "the key room is claimed")
		assert.False(t, d.isClaimed(winchRoom), "the winch room stays ordinary")
		assert.NotContains(t, d.ordinaryRooms(), free[0])
		assert.NotContains(t, d.ordinaryRooms(), vault.Room)
		assert.Equal(t, vault.Room, d.challengePlanOf(components.ChallengeVault).room)
		assert.Equal(t, free[0], d.challengePlanOf(components.ChallengeReliquary).room)
	})

	for _, tt := range []struct {
		name string
		// reliquary is a reliquary laid first, in two free rooms
		reliquary bool
		lay       func(s *Session, d *dungeonFloor, vault levelgen.BarredRoom, winchRoom int, free []int) error
	}{
		{"the vault's room", false, func(s *Session, d *dungeonFloor, vault levelgen.BarredRoom, _ int, free []int) error {
			return s.layReliquary(d, vault.Room, free[2])
		}},
		{"its winch room", false, func(s *Session, d *dungeonFloor, _ levelgen.BarredRoom, winchRoom int, free []int) error {
			return s.layReliquary(d, free[2], winchRoom)
		}},
		{"the vault again", false, func(s *Session, d *dungeonFloor, vault levelgen.BarredRoom, winchRoom int, _ []int) error {
			return s.layVault(d, vault, winchRoom)
		}},
		{"the reliquary's key room", true, func(s *Session, d *dungeonFloor, _ levelgen.BarredRoom, _ int, free []int) error {
			return s.layReliquary(d, free[2], free[1])
		}},
		{"a second reliquary", true, func(s *Session, d *dungeonFloor, _ levelgen.BarredRoom, _ int, free []int) error {
			return s.layReliquary(d, free[2], free[3])
		}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			s, d, vault, winchRoom, free := vaultFloor(t)
			if tt.reliquary {
				require.NoError(t, s.layReliquary(d, free[0], free[1]))
			}
			plans := slices.Clone(d.challenges)
			entities := len(s.EntityManager.GetAllEntities())

			assert.Error(t, tt.lay(s, d, vault, winchRoom, free))

			assert.Equal(t, plans, d.challenges, "the plans stand as they were")
			assert.Len(t, s.EntityManager.GetAllEntities(), entities, "nothing laid")
		})
	}
}

// forcedChallenge has every floor the world builds force kind wherever it
// fits; chance sets the draw's share, for the stream test.
func forcedChallenge(kind components.ChallengeKind) sessionOption {
	return withTuning(func(t *floorTuning) { t.forcedChallengeKind = kind })
}

// drawnChallenges sets the share of floors drawing a challenge room.
func drawnChallenges(chance float64) sessionOption {
	return withTuning(func(t *floorTuning) { t.challengeFloorChance = chance })
}

// climbFloors builds every floor of n seeded runs of testSpireHeight floors
// and calls f with each dungeon floor, and whether it is the top.
func climbFloors(t *testing.T, n int, f func(seed uint64, depth int, s *Session, d *dungeonFloor), opts ...sessionOption) {
	t.Helper()
	for seed := uint64(1); seed <= uint64(n); seed++ {
		s, _ := dungeonRun(t, seed, 1, 0, opts...)
		for depth := 1; depth <= testSpireHeight; depth++ {
			if depth > 1 {
				require.NoError(t, s.stepFloor(components.StairsUp))
			}
			if s.dungeon != nil {
				f(seed, depth, s, s.dungeon)
			}
		}
	}
}

// whatStandsIn counts the rolled monsters, containers and traps standing in
// each room of d at the build, by room; a hidden cache is a find in the wall,
// not a room's contents, and is not counted (isRolledContainer).
func whatStandsIn(s *Session, d *dungeonFloor) (monsters, containers, traps map[int]int) {
	monsters, containers, traps = map[int]int{}, map[int]int{}, map[int]int{}
	for _, e := range s.EntityManager.GetAllEntities() {
		tc, ok := e.GetComponent(ecs.ComponentTypeTransform)
		if !ok {
			continue
		}
		at := tc.(*components.TransformComponent)
		room := d.roomAt(at.X, at.Y)
		switch {
		case e.HasComponent(ecs.ComponentTypeEnemy):
			monsters[room]++
		case isRolledContainer(e):
			containers[room]++
		case e.HasComponent(ecs.ComponentTypeTrap):
			traps[room]++
		}
	}
	return monsters, containers, traps
}

// R1, R3, R6, R10-R12, R15: over many seeds, about ChallengeFloorChance of the
// floors below the top hold one challenge room, a locked reliquary, a
// portcullis vault or a pit-ringed dais, none the top floor; never two, never
// in the start room. Its room rolls nothing, holds its chest alone and no
// monster, the boss included, and no trap but a dais's own ledge spikes. The
// reliquary's key room holds its key and nothing rolled; the vault's winch
// room holds its winch and stays ordinary (amended 2026-11-29,
// TestVaultFloor_TheWinchRoomIsOrdinary_ItsSpotKeptClear); a dais has no
// helper room and no piece. Every kind is drawn, each one's share logged
// (I-9TR4A-4's census).
func TestChallengeDraw_AboutSixtyPercentOfTheFloorsBelowTheTop(t *testing.T) {
	below, held := 0, 0
	kinds := map[components.ChallengeKind]int{}
	climbFloors(t, 200, func(seed uint64, depth int, s *Session, d *dungeonFloor) {
		challenges := entityIDsWith(s, ecs.ComponentTypeChallenge)
		if depth == testSpireHeight {
			assert.Empty(t, challenges, "seed %d: the top floor holds none", seed)
			assert.Nil(t, soleChallenge(d), "seed %d", seed)
			return
		}
		below++
		require.LessOrEqual(t, len(challenges), 1, "seed %d floor %d: one at most", seed, depth)
		if len(challenges) == 0 {
			assert.Nil(t, soleChallenge(d), "seed %d floor %d", seed, depth)
			return
		}
		held++
		c := soleChallenge(d)
		require.NotNil(t, c)
		kinds[c.kind]++
		assert.NotEqual(t, d.layout.Roles.Start, c.room, "seed %d floor %d: never the start room", seed, depth)
		assert.Equal(t, contentRole, d.content(c.room), "seed %d floor %d", seed, depth)
		monsters, containers, traps := whatStandsIn(s, d)
		assert.Equal(t, 1, containers[c.room], "seed %d floor %d: the challenge's chest alone", seed, depth)
		assert.Zero(t, monsters[c.room], "seed %d floor %d: no monster in the challenge room", seed, depth)
		for room := range d.layout.Rooms {
			assert.Equal(t, room == c.room, d.isChallengeRoom(room), "seed %d floor %d room %d", seed, depth, room)
		}
		keyRoom, _, ok := d.reliquaryKey()
		assert.Equal(t, c.kind == components.ChallengeReliquary, ok, "seed %d floor %d: only a reliquary has a key", seed, depth)
		if c.kind == components.ChallengeDais {
			assert.Equal(t, -1, c.helper, "seed %d floor %d: a dais has no helper room", seed, depth)
			assert.Empty(t, entityIDsWith(s, ecs.ComponentTypeChallengePiece), "seed %d floor %d: nor a piece", seed, depth)
			assertOnlyTheDaisSpikes(t, s, d, fmt.Sprintf("seed %d floor %d", seed, depth))
			return
		}
		assert.Zero(t, traps[c.room], "seed %d floor %d: no trap in the challenge room", seed, depth)
		assert.NotEqual(t, c.room, c.helper, "seed %d floor %d: the piece stands in another room", seed, depth)
		claimed := c.kind == components.ChallengeReliquary
		assert.Equal(t, claimed, d.content(c.helper) == contentClaimed, "seed %d floor %d: only a key room is claimed", seed, depth)
		piece := transformOf(t, onlyEntity(t, s, ecs.ComponentTypeChallengePiece))
		assert.Equal(t, c.helper, d.roomAt(piece.X, piece.Y), "seed %d floor %d: the piece in its room", seed, depth)
		if claimed {
			assert.Zero(t, monsters[c.helper], "seed %d floor %d: no monster in the key room", seed, depth)
			assert.Zero(t, traps[c.helper], "seed %d floor %d: no trap in the key room", seed, depth)
			assert.Zero(t, containers[c.helper], "seed %d floor %d: nothing rolled in the key room", seed, depth)
		}
		if ok {
			assert.Equal(t, c.helper, keyRoom)
		}
	})
	require.Positive(t, below)
	assert.InDelta(t, ChallengeFloorChance, float64(held)/float64(below), 0.07, "%d of %d floors", held, below)
	for _, kind := range []components.ChallengeKind{components.ChallengeReliquary, components.ChallengeVault, components.ChallengeDais} {
		assert.Positive(t, kinds[kind], "%ss drawn: %v", kind, kinds)
		t.Logf("census: %s drawn on %d of %d floors below the top (%.1f%%), %.1f%% of the %d challenge rooms",
			kind, kinds[kind], below, 100*float64(kinds[kind])/float64(below), 100*float64(kinds[kind])/float64(held), held)
	}
}

// soleChallenge is a Spire floor's one challenge plan, nil with none: a Spire
// floor holds at most one (R1).
func soleChallenge(d *dungeonFloor) *challengePlan {
	switch len(d.challenges) {
	case 0:
		return nil
	case 1:
		return d.challenges[0]
	}
	panic(fmt.Sprintf("a Spire floor holds %d challenge plans", len(d.challenges)))
}

// R1, R11 (owner, 2026-11-29): the floor's challenge record became a list of
// plans, and a Spire floor's draw is unchanged by it. Over a seed sweep, with
// the draw as tuned and with each kind forced, every floor holds the challenge
// the one-plan record held: the same kind, rooms, key spot, chest and piece,
// fingerprinted on the one-plan code (I-JKGJF-4). Re-cut when the run's
// escape plan (FS-36KZS §A, I-36KZS-3) took its draw ahead of every floor's
// and its floors' owed chambers moved their layouts.
func TestChallengeDraw_APlanList_EverySpireFloorHoldsWhatOnePlanHeld(t *testing.T) {
	for _, tc := range []struct {
		name  string
		seeds int
		opts  []sessionOption
		want  string
	}{
		{"drawn", 200, nil, "ae1af0acac329326"},
		{"forced reliquary", 60, []sessionOption{forcedChallenge(components.ChallengeReliquary)}, "2a56b513b3a768d6"},
		{"forced vault", 60, []sessionOption{forcedChallenge(components.ChallengeVault)}, "cac0e59bc03fb720"},
		{"forced dais", 60, []sessionOption{forcedChallenge(components.ChallengeDais)}, "48edb0a29683f5f0"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h := fnv.New64a()
			add := func(format string, a ...any) { _, _ = fmt.Fprintf(h, format, a...) }
			climbFloors(t, tc.seeds, func(seed uint64, depth int, s *Session, d *dungeonFloor) {
				require.LessOrEqual(t, len(entityIDsWith(s, ecs.ComponentTypeChallenge)), 1, "seed %d floor %d: one at most", seed, depth)
				c := soleChallenge(d)
				if c == nil {
					add("%d/%d none;", seed, depth)
					return
				}
				add("%d/%d %s %d %d %v;", seed, depth, c.kind, c.room, c.helper, c.key)
				for _, id := range append(entityIDsWith(s, ecs.ComponentTypeChallengePiece), challengeOf(t, s).Chest) {
					e, ok := s.EntityManager.GetEntity(id)
					require.True(t, ok)
					at := transformOf(t, e)
					add("%.1f,%.1f;", at.X, at.Y)
				}
			}, tc.opts...)
			assert.Equal(t, tc.want, fmt.Sprintf("%x", h.Sum64()))
		})
	}
}

// assertOnlyTheDaisSpikes is the dais room's traps its own spike plates
// alone: each on its ledge, off the pits and past the apron.
func assertOnlyTheDaisSpikes(t *testing.T, s *Session, d *dungeonFloor, what string) {
	t.Helper()
	dais, ok := d.spareRoom(soleChallenge(d).room)
	require.True(t, ok, "%s: the dais is a spare dead end", what)
	f := chasmFrameOf(d.layout.Rooms[dais.Room].Rect, dais.Barrier)
	walk := daisWalk(f, shutPitCells(s))
	spikes := 0
	for _, e := range trapsOf(s) {
		trap := trapOf(e)
		if at := d.cellCentre(trap.Cell); d.roomAt(at.x, at.y) != dais.Room {
			continue
		}
		spikes++
		assert.Equal(t, components.TrapSpikePlate, trap.Kind, "%s: a dais trap is a spike plate", what)
		assert.Positive(t, walk[trap.Cell], "%s: on the ledge, past the apron: %v", what, trap.Cell)
	}
	assert.Positive(t, spikes, "%s: the ledge holds its spikes", what)
}

// The census of what fits (I-9TR4A-4, report only beyond some of each): with
// each kind forced, the share of the floors below the top where it fits and
// is laid, over a seed sweep. A dais needs a plain spare dead end 5 x 6 or
// more, which may be rare.
func TestChallengeCensus_HowOftenEachKindFits(t *testing.T) {
	for _, kind := range []components.ChallengeKind{components.ChallengeReliquary, components.ChallengeVault, components.ChallengeDais} {
		below, fits := 0, 0
		climbFloors(t, 100, func(_ uint64, depth int, s *Session, d *dungeonFloor) {
			if depth == testSpireHeight {
				return
			}
			below++
			if soleChallenge(d) != nil {
				require.Equal(t, kind, soleChallenge(d).kind)
				fits++
			}
		}, forcedChallenge(kind))
		require.Positive(t, below)
		assert.Positive(t, fits, "some floor fits a %s", kind)
		t.Logf("census: a %s fits %d of %d floors below the top (%.1f%%)", kind, fits, below, 100*float64(fits)/float64(below))
	}
}

// R12, amended 2026-11-29: a floor's demon and blood demon never stand in its
// challenge room; each takes the farthest room that is none. No demon stands
// below the top, so on seed 298's floor 2 the drawn vault is the blood
// demon's first pick, and so is the reliquary forced on seed 1381's: it stood
// behind the portcullis and by the chest before the skip. (Seeds re-picked
// when the run's escape plan, FS-36KZS §A, took its draw ahead of every
// floor's; 1381 is the first of seeds 1-3000 whose forced reliquary is a
// blood demon's first pick.)
func TestDungeonDemons_NeverInTheChallengeRoom(t *testing.T) {
	for _, tc := range []struct {
		seed uint64
		kind components.ChallengeKind
		opts []sessionOption
	}{
		{298, components.ChallengeVault, nil},
		{1381, components.ChallengeReliquary, []sessionOption{forcedChallenge(components.ChallengeReliquary)}},
	} {
		s, _ := dungeonRun(t, tc.seed, 1, 0, tc.opts...)
		require.NoError(t, s.stepFloor(components.StairsUp))
		d := s.dungeon
		require.NotNil(t, d, "seed %d: floor 2 is a dungeon floor", tc.seed)
		require.NotNil(t, soleChallenge(d), "seed %d: floor 2 holds a challenge room", tc.seed)
		require.Equal(t, tc.kind, soleChallenge(d).kind, "seed %d", tc.seed)
		require.True(t, challengeIsADemonsFirstPick(s, d),
			"seed %d: the challenge room is the demon's or the blood demon's first pick", tc.seed)

		bosses := 0
		for _, m := range monstersIn(s) {
			if !monsterOf(m).Boss {
				continue
			}
			bosses++
			at := transformOf(t, m)
			assert.False(t, d.isChallengeRoom(d.roomAt(at.X, at.Y)),
				"seed %d: the %s stands in the challenge room", tc.seed, monsterOf(m).Archetype)
		}
		assert.Positive(t, bosses, "seed %d: the floor has a demon to place", tc.seed)
	}
}

// challengeIsADemonsFirstPick is whether floor d's challenge room is the room
// a demon or blood demon standing on the floor would search first were the
// challenge room not skipped: the demon's farthest room that is neither the
// start nor hidden, or the blood demon's first from the second-farthest on
// that is neither the start, that demon's pick nor quiet. A branch counts
// only when its monster stands on the floor: below the top, no demon does.
func challengeIsADemonsFirstPick(s *Session, d *dungeonFloor) bool {
	hasDemon, hasBlood := false, false
	for _, m := range monstersIn(s) {
		switch mc := monsterOf(m); {
		case mc.Archetype == components.MonsterArchetypeBloodDemon:
			hasBlood = true
		case mc.Boss:
			hasDemon = true
		}
	}
	challenge := soleChallenge(d).room
	order := d.roomsFarthestFirst()
	demonPick := -1
	if hasDemon {
		for _, room := range order {
			if room != d.layout.Roles.Start && !d.isHidden(room) {
				demonPick = room
				break
			}
		}
		if demonPick == challenge {
			return true
		}
	}
	if !hasBlood || len(order) < 2 {
		return false
	}
	quiet := s.quietRooms(d)
	for _, room := range order[1:] {
		if room != d.layout.Roles.Start && room != demonPick && !quiet[room] {
			return room == challenge
		}
	}
	return false
}

// R2: the draw is on its own stream. The same seed with the draw on or off
// builds the same layout, and every room but the challenge's rolls the same.
func TestChallengeDraw_ItsOwnStream_TheOtherRoomsRollAsWithout(t *testing.T) {
	compared := 0
	for seed := uint64(1); seed <= 60; seed++ {
		off, _ := dungeonRun(t, seed, 1, 0, drawnChallenges(0))
		on, _ := dungeonRun(t, seed, 1, 0, forcedChallenge(components.ChallengeReliquary))
		if off.dungeon == nil || on.dungeon == nil {
			continue
		}
		require.Nil(t, soleChallenge(off.dungeon), "seed %d: the draw is off", seed)
		require.NotNil(t, soleChallenge(on.dungeon), "seed %d: forced", seed)
		require.Equal(t, off.dungeon.layout.Seed, on.dungeon.layout.Seed, "seed %d: the same layout", seed)
		compared++
		// the rolls as planned, before the population turned any room
		planned := func(d *dungeonFloor) *dungeonFloor {
			p := *d
			p.contents = nil
			p.planContents(firstFloor)
			return &p
		}
		offRolls, onRolls := planned(off.dungeon), planned(on.dungeon)
		for room := range on.dungeon.layout.Rooms {
			if soleChallenge(on.dungeon).claims(room) {
				continue
			}
			assert.Equal(t, offRolls.content(room), onRolls.content(room), "seed %d room %d", seed, room)
		}
	}
	require.Positive(t, compared)
}

// R8: a forced kind lays one on every floor below the top where it fits,
// whatever the draw's share.
func TestChallengeDraw_AForcedKindOnEveryFittingFloor(t *testing.T) {
	climbFloors(t, 30, func(seed uint64, depth int, s *Session, d *dungeonFloor) {
		if depth == testSpireHeight {
			assert.Empty(t, entityIDsWith(s, ecs.ComponentTypeChallenge), "seed %d: never the top floor", seed)
			return
		}
		require.Len(t, entityIDsWith(s, ecs.ComponentTypeChallenge), 1, "seed %d floor %d", seed, depth)
	}, forcedChallenge(components.ChallengeReliquary), drawnChallenges(0))
}

// R1, R8, Edge States: on a floor with fewer than two ordinary rooms nothing
// fits. A forced kind then leaves the floor without one, with a warning; a
// draw that hits leaves it without one, quietly.
func TestChallengeDraw_NoKindFits_TheFloorHoldsNone(t *testing.T) {
	for name, tune := range map[string]func(*floorTuning){
		"forced": func(t *floorTuning) { t.forcedChallengeKind = components.ChallengeReliquary },
		"drawn":  func(t *floorTuning) { t.challengeFloorChance = 1 },
	} {
		t.Run(name, func(t *testing.T) {
			log := capturedLog(t)
			s, d := handBuiltFloor(t, 7)
			tune(&s.tuning)
			// every room but the start is a treasure room: no ordinary room
			d.layout.Roles.Treasure = nil
			for room := range d.layout.Rooms {
				if room != d.layout.Roles.Start {
					d.layout.Roles.Treasure = append(d.layout.Roles.Treasure, room)
				}
			}

			s.planChallenge(d, 1)

			assert.Nil(t, soleChallenge(d))
			assert.Equal(t, name == "forced", strings.Contains(log.String(), `"level":"WARN"`), "a forced kind is warned of: %s", log)
		})
	}
}

// FS-0CQS4 §E R26: no challenge room or key room is a secret shortcut's room.
func TestChallengeDraw_NeverASecretShortcutsRoom(t *testing.T) {
	shortcuts := 0
	for seed := uint64(1); seed <= 60; seed++ {
		s, _ := dungeonRun(t, seed, 1, 0, askingShortcut(1), forcedChallenge(components.ChallengeReliquary))
		d := s.dungeon
		if d == nil || d.layout.Shortcut == nil || soleChallenge(d) == nil {
			continue
		}
		shortcuts++
		for _, room := range d.shortcutRooms() {
			assert.False(t, soleChallenge(d).claims(room), "seed %d room %d: a shortcut's room", seed, room)
		}
	}
	require.Positive(t, shortcuts, "some floor has a shortcut and a reliquary")
}

// reliquaryRun is floor 1 of a seeded run of delvers with a forced reliquary,
// every delver in the start room, each told what it is refused.
func reliquaryRun(t *testing.T, seed uint64, delvers int) (*Session, []uuid.UUID, []*ecs.Entity) {
	t.Helper()
	s, ids := dungeonRun(t, seed, delvers, 0, forcedChallenge(components.ChallengeReliquary))
	require.NotNil(t, s.dungeon, "seed %d: floor 1 is a dungeon floor", seed)
	require.NotNil(t, soleChallenge(s.dungeon), "seed %d: a reliquary fits", seed)
	s.sender = &recordingSender{}
	var bodies []*ecs.Entity
	for _, id := range ids {
		b := delverEntity(t, s, id)
		farFrom(t, s, b)
		bodies = append(bodies, b)
	}
	return s, ids, bodies
}

// theReliquary is the floor's locked reliquary's chest.
func theReliquary(t *testing.T, s *Session) *ecs.Entity {
	t.Helper()
	chest, ok := s.EntityManager.GetEntity(challengeOfKind(t, s, components.ChallengeReliquary).Chest)
	require.True(t, ok)
	return chest
}

// R14-R15, Edge States: an interact on the key in reach takes it: it leaves
// the world, the party carries it, and nothing wakes. The floor no longer
// points a clue at it, and the party still carries it after its taker dies.
func TestReliquaryKey_TakenItLeavesTheWorld_ThePartyCarriesIt(t *testing.T) {
	s, ids, bodies := reliquaryRun(t, 3, 2)
	key := onlyEntity(t, s, ecs.ComponentTypeChallengePiece)
	before := len(monstersInWorld(s.EntityManager))

	standAtFixture(t, bodies[0], key)
	require.NoError(t, s.handleInteract(ids[0], key.ID))

	_, still := s.EntityManager.GetEntity(key.ID)
	assert.False(t, still, "taken, it leaves the world")
	assert.True(t, challengeOf(t, s).KeyCarried, "the party carries it")
	assert.Len(t, monstersInWorld(s.EntityManager), before, "taking it wakes nothing")
	_, _, ok := s.dungeon.reliquaryKey()
	assert.False(t, ok, "no clue points at a taken key")

	kill(t, bodies[0])
	tick(s)
	assert.True(t, challengeOf(t, s).KeyCarried, "floor state: kept when its taker dies")
}

// R16: with the key carried, the interact unlocks the reliquary for good and
// starts the usual 1.5 s timed open in the same press, and the chest opens as
// a better chest.
func TestReliquary_TheKeyUnlocksIt_AndStartsTheUsualTimedOpen(t *testing.T) {
	s, ids, bodies := reliquaryRun(t, 3, 2)
	chest := theReliquary(t, s)
	standAtFixture(t, bodies[1], chest)

	key := onlyEntity(t, s, ecs.ComponentTypeChallengePiece)
	standAtFixture(t, bodies[0], key)
	require.NoError(t, s.handleInteract(ids[0], key.ID))

	// any delver of the party opens it with the key, the second one here,
	// through the usual timed open
	require.NoError(t, s.handleInteract(ids[1], chest.ID))
	assert.False(t, containerOf(t, chest).Locked, "unlocked for good, in the same press")
	open := timedOpenOf(bodies[1])
	require.NotNil(t, open, "the press starts a timed open")
	assert.Equal(t, chest.ID, open.TargetID)
	assert.Equal(t, components.TimedTargetOpen, open.TargetKind)
	assert.Equal(t, TimedOpenDuration, open.Duration)

	for range timedOpenTicks() + 1 {
		s.advanceTimedOpens(1.0/float64(constants.GameFrameRate), s.EntityManager.GetAllEntities(), nil)
	}
	openable, _ := chest.GetComponent(ecs.ComponentTypeOpenable)
	assert.True(t, openable.(*components.OpenableComponent).HasBeenOpened, "opened by the timed open")
	assert.True(t, containerOf(t, chest).Better, "a better chest")
	assert.False(t, containerOf(t, chest).Locked)
}

// advanceTimedOpensFor counts secs of ticks on the run's timed opens alone,
// the monsters left where they stand.
func advanceTimedOpensFor(s *Session, secs float64) {
	for range int(math.Round(secs * float64(constants.GameFrameRate))) {
		s.advanceTimedOpens(1.0/float64(constants.GameFrameRate), s.EntityManager.GetAllEntities(), nil)
	}
}

// forcing stands the delver at the reliquary and presses E on it with no key
// carried.
func forcing(t *testing.T, s *Session, id uuid.UUID, body, chest *ecs.Entity) {
	t.Helper()
	standAtFixture(t, body, chest)
	require.NoError(t, s.handleInteract(id, chest.ID))
}

// R17, §E R35: with no key carried, E on the locked reliquary starts a 6 s
// force. When it completes the chest unlocks and opens on that tick, and its
// ambush wakes once: a 2-4 pack hunting the forcer, never in the challenge
// room. A solo delver can force it, and a second interact on the opened chest
// wakes nothing more.
func TestReliquary_ForcedWithoutTheKey_OpensAndWakesItsAmbushOnce(t *testing.T) {
	s, ids, bodies := reliquaryRun(t, 3, 1)
	chest := theReliquary(t, s)
	before := monstersInWorld(s.EntityManager)

	forcing(t, s, ids[0], bodies[0], chest)

	force := timedOpenOf(bodies[0])
	require.NotNil(t, force, "the press starts a force")
	assert.Equal(t, chest.ID, force.TargetID)
	assert.Equal(t, components.TimedTargetForce, force.TargetKind)
	assert.Equal(t, ReliquaryForceDuration, force.Duration)
	assert.Equal(t, 6.0, ReliquaryForceDuration)
	assert.True(t, containerOf(t, chest).Locked, "still locked while it runs")

	advanceTimedOpensFor(s, ReliquaryForceDuration-0.1)
	assert.Empty(t, newMonsters(s, before), "nothing wakes before it completes")
	advanceTimedOpensFor(s, 0.2)

	openable, _ := chest.GetComponent(ecs.ComponentTypeOpenable)
	assert.True(t, openable.(*components.OpenableComponent).HasBeenOpened, "forced open")
	assert.False(t, containerOf(t, chest).Locked, "unlocked")
	assert.Nil(t, timedOpenOf(bodies[0]))
	pack := newMonsters(s, before)
	require.GreaterOrEqual(t, len(pack), AmbushSizeMin, "its ambush woke")
	assert.LessOrEqual(t, len(pack), AmbushSizeMax)
	for _, m := range pack {
		mc, _ := m.GetComponent(ecs.ComponentTypeEnemy)
		assert.Equal(t, bodies[0].ID, mc.(*components.MonsterComponent).LastAttacker, "hunting the forcer")
		at := transformOf(t, m)
		assert.False(t, s.dungeon.isChallengeRoom(s.dungeon.roomAt(at.X, at.Y)), "never in the challenge room")
	}

	woken := monstersInWorld(s.EntityManager)
	s.mu.Lock()
	clear(s.playerInteractedCache)
	s.mu.Unlock()
	require.NoError(t, s.handleInteract(ids[0], chest.ID))
	advanceTimedOpensFor(s, ReliquaryForceDuration+0.1)
	assert.Empty(t, newMonsters(s, woken), "it wakes once")
}

// R17, FS-MQYEX R6-R7: a force its delver steps out of, or is hit during,
// ends there: the chest stays locked and shut, and nothing wakes, then or
// after.
func TestReliquary_AForceEndedByAStepOrAHit_WakesNothing(t *testing.T) {
	for name, interrupt := range map[string]func(t *testing.T, body *ecs.Entity){
		"a step": func(t *testing.T, body *ecs.Entity) { transformOf(t, body).X++ },
		"a hit": func(t *testing.T, body *ecs.Entity) {
			hc, _ := body.GetComponent(ecs.ComponentTypeHealth)
			hc.(*components.HealthComponent).CurrentHealth--
		},
	} {
		t.Run(name, func(t *testing.T) {
			s, ids, bodies := reliquaryRun(t, 3, 1)
			chest := theReliquary(t, s)
			before := monstersInWorld(s.EntityManager)
			forcing(t, s, ids[0], bodies[0], chest)
			advanceTimedOpensFor(s, 3)

			interrupt(t, bodies[0])
			advanceTimedOpensFor(s, ReliquaryForceDuration)

			assert.Nil(t, timedOpenOf(bodies[0]), "the force ended")
			assert.True(t, containerOf(t, chest).Locked)
			openable, _ := chest.GetComponent(ecs.ComponentTypeOpenable)
			assert.False(t, openable.(*components.OpenableComponent).IsOpen)
			assert.Empty(t, newMonsters(s, before), "nothing wakes")
		})
	}
}

// Edge States, two forcers: two delvers forcing together complete it once,
// the first to finish for both, and one ambush wakes.
func TestReliquary_TwoForcers_OneCompletionOneAmbush(t *testing.T) {
	s, ids, bodies := reliquaryRun(t, 3, 2)
	chest := theReliquary(t, s)
	before := monstersInWorld(s.EntityManager)
	forcing(t, s, ids[0], bodies[0], chest)
	advanceTimedOpensFor(s, 1)
	forcing(t, s, ids[1], bodies[1], chest)
	transformOf(t, bodies[1]).X += 4 // beside the first
	force := timedOpenOf(bodies[1])
	require.NotNil(t, force)
	force.FromX = transformOf(t, bodies[1]).X

	advanceTimedOpensFor(s, ReliquaryForceDuration)

	assert.Nil(t, timedOpenOf(bodies[0]))
	assert.Nil(t, timedOpenOf(bodies[1]), "the first to finish ends the other's")
	pack := newMonsters(s, before)
	assert.GreaterOrEqual(t, len(pack), AmbushSizeMin)
	assert.LessOrEqual(t, len(pack), AmbushSizeMax, "one ambush")
}
