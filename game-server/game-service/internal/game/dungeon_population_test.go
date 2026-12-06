package game

import (
	"slices"
	"strings"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// floor1Builds is how many floor-1 builds the population's property tests
// run (FS-KE075 §Acceptance Criteria: "Across 1,000 floor-1 builds").
const floor1Builds = 1000

// delverPoints is where each seated delver stands.
func delverPoints(t *testing.T, s *Session, ids []uuid.UUID) []point {
	t.Helper()
	var at []point
	for _, id := range ids {
		tr := transformOf(t, delverEntity(t, s, id))
		at = append(at, point{tr.X, tr.Y})
	}
	return at
}

// Floor 1 holds 15–25 monsters besides a demon, none in the start room and
// none within 350 px of a delver. FS-KE075 §C R18–19, FS-5FZ4J §D R21.
func TestDungeonPopulation_TotalAndStartRoom(t *testing.T) {
	for seed := uint64(1); seed <= floor1Builds; seed++ {
		s, ids := dungeonRun(t, seed, 4, 0)
		require.NotNil(t, s.dungeon, "seed %d: floor 1 is a dungeon floor", seed)
		d := s.dungeon
		delvers := delverPoints(t, s, ids)

		standard := standardMonstersIn(s)
		assert.GreaterOrEqual(t, len(standard), DungeonMonstersMin, "seed %d: too few monsters", seed)
		assert.LessOrEqual(t, len(standard), DungeonMonstersMax, "seed %d: too many monsters", seed)

		for _, m := range monstersIn(s) {
			at := transformOf(t, m)
			assert.NotEqual(t, d.layout.Roles.Start, roomOf(d, at.X, at.Y), "seed %d: a monster in the start room", seed)
			for _, p := range delvers {
				assert.GreaterOrEqual(t, dist(at.X, at.Y, p.x, p.y), MonsterDelverExclusion, "seed %d: a monster by a delver", seed)
			}
		}
	}
}

// With one treasure room a floor, its 2–3 guards and the top-up still reach
// the floor's minimum; seed 383 ended at 7 when the room held one guard or
// two. FS-KX24C §D R16a, Edge State "One treasure room, and the floor total".
func TestDungeonPopulation_OneTreasureRoomStillReachesTheMinimum(t *testing.T) {
	s, _ := dungeonRun(t, 383, 4, 0)
	require.NotNil(t, s.dungeon)
	require.Len(t, s.dungeon.layout.Roles.Treasure, 1)

	assert.GreaterOrEqual(t, len(standardMonstersIn(s)), DungeonMonstersMin)
}

// A portcullis vault takes its own room out of the population, a room that
// held monsters without it; its winch room stays ordinary, and the widened
// top-up reaches past the monsters and quiet rooms, so the floor still
// reaches its minimum. Seed 52's floor 1 ended at 6 with one monsters room
// and no quiet room to turn; seed 655's floor 1 is such a vault floor since
// the run's escape plan (FS-36KZS §A) took its draw ahead of every floor's,
// the only one in seeds 1-3000. FS-9TR4A §A R3, R12; FS-KE075 §Change: The
// top-up reaches the minimum on any room mix R1-R2.
func TestDungeonPopulation_AVaultFloorStillReachesTheMinimum(t *testing.T) {
	s, _ := dungeonRun(t, 655, 4, 0)
	require.NotNil(t, s.dungeon)
	require.NotNil(t, soleChallenge(s.dungeon), "seed 655's floor 1 draws a challenge room")
	require.Equal(t, components.ChallengeVault, soleChallenge(s.dungeon).kind)
	monstersRooms, quietToTurn := plannedMonstersAndQuietRooms(s, s.dungeon)
	require.Equal(t, 1, monstersRooms, "seed 655's floor 1 has one monsters room")
	require.Zero(t, quietToTurn, "seed 655's floor 1 has no quiet room to turn")

	assert.GreaterOrEqual(t, len(standardMonstersIn(s)), DungeonMonstersMin)
}

// plannedMonstersAndQuietRooms is, on floor 1's contents as planned, before
// the population turned any room, how many ordinary monsters rooms the
// population fills (no hall, the start, a treasure room or a quiet one) and
// how many rolled quiet rooms the top-up may turn after them.
func plannedMonstersAndQuietRooms(s *Session, d *dungeonFloor) (monsters, quiet int) {
	p := *d
	p.contents = nil
	p.planContents(firstFloor)
	quietRooms := s.quietRooms(&p)
	for room := range p.layout.Rooms {
		if room != p.layout.Roles.Start && !quietRooms[room] && !slices.Contains(p.layout.Roles.Treasure, room) &&
			p.content(room) == contentMonsters && !p.isHall(room) {
			monsters++
		}
	}
	return monsters, len(p.topUpRooms(topUpTier{contentQuiet, false}))
}

// floor2Builds is how many seeds the floor-2 total sweeps: the sweep that
// found 8 floors short before the top-up was widened (FS-KE075 §Change: The
// top-up reaches the minimum on any room mix, Acceptance Criteria).
const floor2Builds = 300

// Floor 2 holds DungeonMonstersMin or more on every seed, on the natural
// challenge draw and with a reliquary, a vault or a dais forced wherever one
// fits: seeds 42, 92, 100, 118, 196, 225, 228 and 249 ended short with 4
// delvers when the top-up reached monsters and quiet rooms only, and seed
// 118, and 228 with a reliquary, until halls that rolled no pack took it
// last. FS-KE075 §Change: The top-up reaches the minimum on any room mix
// R1-R2, R5; FS-9TR4A R3.
func TestDungeonPopulation_EveryFloor2ReachesTheMinimum(t *testing.T) {
	for _, tt := range floor2Sweeps {
		t.Run(tt.name, func(t *testing.T) {
			for seed := uint64(1); seed <= floor2Builds; seed++ {
				s, _ := dungeonRun(t, seed, 4, 0, tt.opts...)
				require.NoError(t, s.stepFloor(components.StairsUp), "seed %d", seed)
				if s.dungeon == nil {
					continue
				}
				assert.GreaterOrEqual(t, len(standardMonstersIn(s)), DungeonMonstersMin, "seed %d: floor 2 short of its minimum", seed)
			}
		})
	}
}

// floor2Sweeps is the floor-2 sweeps: the natural challenge draw, and a
// reliquary, a vault and a dais forced wherever one fits.
var floor2Sweeps = []struct {
	name string
	opts []sessionOption
}{
	{"natural draw", nil},
	{"reliquary forced", []sessionOption{forcedChallenge(components.ChallengeReliquary)}},
	{"vault forced", []sessionOption{forcedChallenge(components.ChallengeVault)}},
	{"dais forced", []sessionOption{forcedChallenge(components.ChallengeDais)}},
}

// A top-up into a trap room, a trap hall's included, stands beside its trap,
// never on it, on every floor the build lays: traps lie only in corridors and
// rooms that rolled a trap, and a trap room's only standard monsters are its
// top-up's, so no standard monster in a room stands over a trap. Seed 42's
// floor 2, and 116 and 266 with a reliquary, stood one on a trap when the
// build left the population's traps unset. FS-KE075 §Change: The top-up
// reaches the minimum on any room mix R3, Edge States "A trap room or a
// container room that takes a monster".
func TestDungeonPopulation_EveryFloor2TopUpStandsOffItsTraps(t *testing.T) {
	for _, tt := range floor2Sweeps {
		t.Run(tt.name, func(t *testing.T) {
			for seed := uint64(1); seed <= floor2Builds; seed++ {
				s, _ := dungeonRun(t, seed, 4, 0, tt.opts...)
				require.NoError(t, s.stepFloor(components.StairsUp), "seed %d", seed)
				d := s.dungeon
				if d == nil {
					continue
				}
				traps := trapAreas(s.EntityManager.GetAllEntities(), d.layout.CellSize)
				for _, m := range standardMonstersIn(s) {
					at := transformOf(t, m)
					if roomOf(d, at.X, at.Y) < 0 {
						continue
					}
					for _, trap := range traps {
						assert.False(t, trap.overlapsBody(at.X, at.Y, constants.PlayerRadius),
							"seed %d: a monster in room %d on a trap", seed, roomOf(d, at.X, at.Y))
					}
				}
			}
		})
	}
}

// floor1Monster is one monster of a floor-1 build, where it stands and as what.
type floor1Monster struct {
	monster *components.MonsterComponent
	at      point
	// room is the room index it stands in, -1 off every room
	room int
	// region is the region it stands in
	region int
}

// floor1Monsters is every monster of a built floor 1.
func floor1Monsters(t *testing.T, s *Session) []floor1Monster {
	t.Helper()
	var out []floor1Monster
	for _, m := range monstersIn(s) {
		tr := transformOf(t, m)
		out = append(out, floor1Monster{
			monster: monsterOf(m),
			at:      point{tr.X, tr.Y},
			room:    roomOf(s.dungeon, tr.X, tr.Y),
			region:  s.dungeon.regionAt(tr.X, tr.Y),
		})
	}
	return out
}

// packHalls is the rooms of s's floor that hold a hall pack: halls that are
// neither the start nor a treasure room and rolled monsters (FS-KE075
// §Change: Room variety R79). A quiet hall the top-up turned is named a
// monsters room but holds its singles, no pack (FS-KE075 §Change: The top-up
// reaches the minimum on any room mix R1, R4), so the rolls are read as
// planned.
func packHalls(t *testing.T, s *Session) map[int]bool {
	t.Helper()
	return packHallsAt(s.dungeon, currentFloor(t, s).Depth)
}

// packHallsAt is packHalls for d built as floor depth.
func packHallsAt(d *dungeonFloor, depth int) map[int]bool {
	planned := *d
	planned.contents = nil
	planned.planContents(depth)
	halls := map[int]bool{}
	for room := range d.layout.Rooms {
		if d.isHall(room) && room != d.layout.Roles.Start && !slices.Contains(d.layout.Roles.Treasure, room) &&
			planned.content(room) == contentMonsters {
			halls[room] = true
		}
	}
	return halls
}

// Every hall that is not the start or a treasure room holds one troll, floor
// 1's only brute, and up to 3 of its fodder, each within 160 px of the troll:
// 1-3 as rolled, fewer where the floor total trimmed the pack, never its troll
// (FS-5FZ4J §D R21). On floor 1 the first of them is a Bone Archer, its ranged
// member, rolled for level and elite as the fodder it replaces, and the last a
// trim takes. FS-KE075 §C R18; FS-B4SG9 §B R16, §Edge States "Elite hall
// archer"; FS-C8VM7 §C R22-R23.
func TestDungeonPopulation_EveryHallHoldsATrollPack(t *testing.T) {
	halls, eliteArchers, whole := 0, 0, 0
	for seed := uint64(1); seed <= floor1Builds; seed++ {
		s, _ := dungeonRun(t, seed, 4, 0, forcedSeal(components.SealLeverOrder))
		d := s.dungeon
		monsters := floor1Monsters(t, s)
		packs := packHalls(t, s)

		for room := range d.layout.Rooms {
			if !packs[room] {
				continue
			}
			halls++
			var trolls, ghouls, archers []point
			for _, m := range monsters {
				if m.room != room || m.monster.Boss {
					continue
				}
				switch m.monster.Archetype {
				case components.MonsterArchetypeTroll:
					trolls = append(trolls, m.at)
				case components.MonsterArchetypeGhoul, components.MonsterArchetypeBarrowThrall, components.MonsterArchetypeSpireWraith:
					ghouls = append(ghouls, m.at)
				case components.MonsterArchetypeBoneArcher:
					archers = append(archers, m.at)
					if m.monster.Elite {
						eliteArchers++
						assert.True(t, strings.HasSuffix(m.monster.Name, " Bone Archer"), "seed %d room %d: %q", seed, room, m.monster.Name)
					}
				default:
					assert.Failf(t, "a hall pack is a troll, a Bone Archer and fodder", "seed %d room %d: %s", seed, room, m.monster.Archetype)
				}
			}
			require.Len(t, trolls, 1, "seed %d room %d: a hall holds one troll", seed, room)
			if len(ghouls)+len(archers) > 0 {
				assert.Len(t, archers, HallPackBoneArchers, "seed %d room %d: a floor-1 hall pack holds one Bone Archer", seed, room)
			}
			// the archer takes a ghoul's place: the pack's size is unchanged
			if len(ghouls)+len(archers) >= HallPackFodderMin {
				whole++
			}
			assert.LessOrEqual(t, len(ghouls)+len(archers), HallPackFodderMax, "seed %d room %d", seed, room)
			for _, g := range append(ghouls, archers...) {
				assert.LessOrEqual(t, dist(g.x, g.y, trolls[0].x, trolls[0].y), HallPackRadius,
					"seed %d room %d: a ghoul strayed from its troll", seed, room)
			}
		}
	}
	require.NotZero(t, halls, "the builds hold halls to check")
	assert.NotZero(t, whole, "packs the total leaves alone keep their rolled size")
	assert.NotZero(t, eliteArchers, "a hall's archer is promoted at the floor's elite chance")
}

// windowsOnly is keep-outs over the whole map but two square windows of side
// w, on one row from top, their left edges at left and right: only a body
// centred in a window may stand. Each holds one monster (its diagonal is under
// MonsterSpacing), and any point of one is within HallPackRadius of any point
// of the other.
func windowsOnly(width, height, left, right, top, w float64) []PlaceArea {
	r := constants.PlayerRadius
	return []PlaceArea{
		{X: -r, Y: -r, W: left, H: height + 2*r},                             // left of the first
		{X: left + w + r, Y: -r, W: right - left - w - 2*r, H: height + 2*r}, // between them
		{X: right + w + r, Y: -r, W: width, H: height + 2*r},                 // right of the second
		{X: -r, Y: -r, W: width + 2*r, H: top},                               // above
		{X: -r, Y: top + w + r, W: width + 2*r, H: height},                   // below
	}
}

// A hall pack that fits only its troll and one other member keeps the Bone
// Archer: the archer is the first of the pack's ghouls, on every dungeon floor.
// FS-B4SG9 §B R14, R16.
func TestHallPack_AShortPackKeepsItsArcher(t *testing.T) {
	tests := []struct {
		name  string
		depth int
		want  components.MonsterArchetype
	}{
		{"floor 1 keeps its archer", firstFloor, components.MonsterArchetypeBoneArcher},
		{"floor 2 keeps its archer", firstFloor + 1, components.MonsterArchetypeBoneArcher},
		{"the top floor keeps its archer", MasterSpireHeight, components.MonsterArchetypeBoneArcher},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			short, trollOnly := 0, 0
			for seed := uint64(1); seed <= 60; seed++ {
				s, _ := dungeonRun(t, seed, 1, 0)
				d := s.dungeon
				hall := -1
				packs := packHalls(t, s)
				for room := range d.layout.Rooms {
					if packs[room] {
						hall = room
						break
					}
				}
				if hall == -1 {
					continue
				}
				c := d.roomCentre(hall)
				const w = 40.0
				area := spawnArea{
					width: s.mapWidth, height: s.mapHeight,
					keepOut: windowsOnly(s.mapWidth, s.mapHeight, c.x-70, c.x+30, c.y-w/2, w),
				}
				p := &dungeonPopulation{session: s.ID, floor: d, area: &area, rng: seededSpawns(seed), pool: tier1Pool(), level: 1, depth: tt.depth}

				p.hallPack(hall)

				require.NotEmpty(t, p.spawns, "seed %d: the troll stands", seed)
				require.LessOrEqual(t, len(p.spawns), 2, "seed %d: the windows hold two", seed)
				assert.Equal(t, components.MonsterArchetypeTroll, p.spawns[0].monster.Archetype, "seed %d", seed)
				if len(p.spawns) == 1 {
					trollOnly++
					continue
				}
				short++
				assert.Equal(t, tt.want, p.spawns[1].monster.Archetype, "seed %d: the member a short pack keeps", seed)
				assert.Equal(t, spawnHallPack, p.spawns[1].role, "seed %d", seed)
			}
			require.NotZero(t, short, "the seeds hold short packs to check")
			t.Logf("short packs %d, troll alone %d", short, trollOnly)
		})
	}
}

// ordinaryRoom is whether room holds rolled singles: not the start, a
// treasure room or one of packs, the halls that hold a pack, and not a
// corridor (-1).
func ordinaryRoom(d *dungeonFloor, packs map[int]bool, room int) bool {
	return room != -1 && room != d.layout.Roles.Start && !slices.Contains(d.layout.Roles.Treasure, room) && !packs[room]
}

// On floor 1, about 1 in 4 of the ordinary rooms' fodder rolls, top-ups
// included, are Bone Archers, the pool's ranged member; the brute share
// stands and the three fodder share the rest evenly. FS-B4SG9 §B R15;
// FS-C8VM7 §C R21-R22. Twice the usual builds: with 15-25 monsters a floor
// (FS-5FZ4J §D R21) one thousand hold too few ordinary-room rolls for a 0.02
// band on a third.
func TestDungeonPopulation_Floor1RoomGhoulsAreBoneArchersAtTheirShare(t *testing.T) {
	counts := map[components.MonsterArchetype]int{}
	all := 0
	for seed := uint64(1); seed <= 2*floor1Builds; seed++ {
		s, _ := dungeonRun(t, seed, 4, 0)
		packs := packHalls(t, s)
		for _, m := range floor1Monsters(t, s) {
			if m.monster.Boss || !ordinaryRoom(s.dungeon, packs, m.room) {
				continue
			}
			counts[m.monster.Archetype]++
			all++
		}
	}

	fodderRolls := float64(all - counts[components.MonsterArchetypeTroll])
	require.Positive(t, fodderRolls)
	assert.InDelta(t, BoneArcherRoomShare, float64(counts[components.MonsterArchetypeBoneArcher])/fodderRolls, 0.02, "the archers' share of fodder rolls")
	assert.InDelta(t, bruteShare(firstFloor), float64(counts[components.MonsterArchetypeTroll])/float64(all), 0.02, "the brute share")
	fodder := fodderRolls - float64(counts[components.MonsterArchetypeBoneArcher])
	for _, a := range []components.MonsterArchetype{components.MonsterArchetypeGhoul, components.MonsterArchetypeBarrowThrall, components.MonsterArchetypeSpireWraith} {
		assert.InDelta(t, 1.0/3, float64(counts[a])/fodder, 0.02, "%s's share of the fodder", a)
	}
	for archetype := range counts {
		assert.Contains(t, []components.MonsterArchetype{
			components.MonsterArchetypeTroll, components.MonsterArchetypeGhoul, components.MonsterArchetypeBoneArcher,
			components.MonsterArchetypeBarrowThrall, components.MonsterArchetypeSpireWraith,
		}, archetype, "nothing else stands in an ordinary room")
	}
}

// On floor 1 a Bone Archer stands only in an ordinary room or a hall's pack:
// never in a corridor, never among a treasure room's guards. FS-B4SG9 §B R17.
func TestDungeonPopulation_NoBoneArcherInACorridorOrAmongTreasureGuards(t *testing.T) {
	archers := 0
	for seed := uint64(1); seed <= floor1Builds; seed++ {
		s, _ := dungeonRun(t, seed, 4, 0)
		d := s.dungeon
		for _, m := range floor1Monsters(t, s) {
			if m.monster.Archetype != components.MonsterArchetypeBoneArcher {
				continue
			}
			archers++
			assert.NotEqual(t, -1, m.room, "seed %d: a Bone Archer in a corridor", seed)
			assert.NotContains(t, d.layout.Roles.Treasure, m.room, "seed %d: a Bone Archer guards a treasure room", seed)
			assert.False(t, m.monster.Boss, "seed %d", seed)
		}
	}
	require.NotZero(t, archers, "floor 1 holds Bone Archers to check")
}

// spireFloor is a run whose Spire is a Master Spire, so its top floor is in a
// sweep too, with depth just built, one delver of level 2 standing far from
// the start.
func spireFloor(t *testing.T, seed uint64, depth int) *Session {
	t.Helper()
	s := rosterOnRun(t, seed, delverAt{level: 2, x: 100, y: 100})
	currentFloor(t, s).Count = MasterSpireHeight
	s.buildFloor(depth, nil)
	return s
}

// roleOf is an archetype's role on the roster; empty for a boss.
func roleOf(archetype components.MonsterArchetype) monsterRole {
	entry, _ := variantOf(archetype)
	if entry.Family == nil {
		return ""
	}
	return entry.Family.Role
}

// Every floor above the first, the top floor included, fills its archer slots
// as floor 1 does, with its pool's ranged members: about 1 in 4 of the
// ordinary rooms' fodder rolls, the first member of every hall pack, none in a
// corridor or among a treasure room's guards, and none at all on a floor whose
// pool has no ranged member; the floor's brute share stands, and every
// monster is of the floor's pool. FS-B4SG9 §B R14–R17; FS-C8VM7 §C R21-R23.
func TestBuildFloor_BoneArchersOnEveryDungeonFloorAsOnFloor1(t *testing.T) {
	// a sealed floor's ordinary rooms hold few monsters (FS-5FZ4J §D R21):
	// enough seeds that the brute share is measured to its tolerance
	const seeds = 600
	fodderRolls, rangedRolls, packs, unranged := 0, 0, 0, 0
	for depth := firstFloor + 1; depth <= MasterSpireHeight; depth++ {
		brutes, rolled := 0, 0
		for seed := uint64(1); seed <= seeds; seed++ {
			s := spireFloor(t, seed, depth)
			d := s.dungeon
			require.NotNil(t, d, "depth %d seed %d: a Spire floor is a dungeon", depth, seed)
			pool := s.floorPool
			hasRanged := len(pool.of(roleRanged)) > 0
			if !hasRanged {
				unranged++
			}

			hallMembers := map[int]map[monsterRole]int{}
			packRooms := packHallsAt(d, depth)
			for _, m := range floor1Monsters(t, s) {
				if m.monster.Boss {
					continue
				}
				assert.Contains(t, pool.archetypes(), m.monster.Archetype, "depth %d seed %d: a monster of the pool", depth, seed)
				role := roleOf(m.monster.Archetype)
				ranged := role == roleRanged
				assert.False(t, ranged && !hasRanged, "depth %d seed %d: ranged with none in the pool", depth, seed)
				switch {
				case m.room == -1:
					assert.False(t, ranged, "depth %d seed %d: a ranged monster in a corridor", depth, seed)
				case slices.Contains(d.layout.Roles.Treasure, m.room):
					assert.False(t, ranged, "depth %d seed %d: a ranged monster guards a treasure room", depth, seed)
				case packRooms[m.room]:
					if hallMembers[m.room] == nil {
						hallMembers[m.room] = map[monsterRole]int{}
					}
					hallMembers[m.room][role]++
				default:
					rolled++
					switch role {
					case roleBrute:
						brutes++
					case roleRanged:
						rangedRolls++
						fodderRolls++
					default:
						fodderRolls++
					}
				}
			}

			for room, members := range hallMembers {
				slots := members[roleFodder] + members[roleRanged]
				if members[roleBrute] != 1 || slots == 0 {
					continue
				}
				packs++
				want := 0
				if hasRanged {
					want = HallPackBoneArchers
				}
				assert.Equal(t, want, members[roleRanged], "depth %d seed %d room %d: a hall pack's archer slot", depth, seed, room)
				assert.LessOrEqual(t, slots, HallPackFodderMax, "depth %d seed %d room %d: the pack's size is unchanged", depth, seed, room)
			}
		}
		require.Positive(t, rolled, "depth %d", depth)
		assert.InDelta(t, bruteShare(depth), float64(brutes)/float64(rolled), 0.03, "depth %d: the floor's brute share", depth)
	}

	require.NotZero(t, packs, "the floors hold hall packs to check")
	require.NotZero(t, unranged, "some floors drew no ranged member")
	require.Positive(t, fodderRolls)
	t.Logf("fodder rolls %d, ranged %d", fodderRolls, rangedRolls)
	assert.Less(t, float64(rangedRolls)/float64(fodderRolls), BoneArcherRoomShare, "pools without a ranged member pull the share under its figure")
}

// A floor of buildings a failed generation leaves holds no Bone Archer, floor
// 1 or any floor above: it never reaches the dungeon population. FS-B4SG9 §B
// R14, §Edge States "A floor of buildings, any depth".
func TestBuildFloor_NoBoneArcherOnAFloorOfBuildings(t *testing.T) {
	for _, depth := range []int{firstFloor, firstFloor + 1, MasterSpireHeight} {
		for seed := uint64(1); seed <= 40; seed++ {
			s := rosterOnRun(t, seed, delverAt{level: 2, x: 100, y: 100})
			currentFloor(t, s).Count = MasterSpireHeight
			failGeneration(s)
			s.buildFloor(depth, nil)
			require.Nil(t, s.dungeon, "depth %d seed %d: the floor fell back to buildings", depth, seed)
			require.NotEmpty(t, monstersIn(s), "depth %d seed %d", depth, seed)
			for _, m := range monstersIn(s) {
				assert.NotEqual(t, roleRanged, roleOf(monsterOf(m).Archetype), "fallback depth %d seed %d", depth, seed)
			}
		}
	}
}

// The floor's one treasure room is held by a pack of 2–3 monsters, every one
// an elite, each pack size about as often. FS-KE075 §C R18, FS-KX24C §D R16a.
func TestDungeonPopulation_TreasureGuardsAreElite(t *testing.T) {
	sizes := map[int]int{}
	for seed := uint64(1); seed <= floor1Builds; seed++ {
		s, _ := dungeonRun(t, seed, 4, 0)
		monsters := floor1Monsters(t, s)

		for _, room := range s.dungeon.layout.Roles.Treasure {
			guards := 0
			for _, m := range monsters {
				if m.room != room || m.monster.Boss {
					continue
				}
				guards++
				assert.True(t, m.monster.Elite, "seed %d room %d: every treasure guard is elite", seed, room)
			}
			assert.GreaterOrEqual(t, guards, TreasureGuardPackMin, "seed %d room %d: a treasure room is held by a pack", seed, room)
			assert.LessOrEqual(t, guards, TreasureGuardPackMax, "seed %d room %d", seed, room)
			sizes[guards]++
		}
	}
	assert.InDelta(t, 0.5, float64(sizes[2])/float64(sizes[2]+sizes[3]), 0.05, "a pack of 2 or 3 about as often")
}

// A treasure guard draws through the same roll as any rolled monster, so on
// floor 1 the troll stands guard at the brute share and the three fodder
// share the rest evenly; never the ranged member. FS-C8VM7 §C R21, R23.
func TestDungeonPopulation_TreasureGuardsRollTheSpiresMix(t *testing.T) {
	counts := map[components.MonsterArchetype]int{}
	for seed := uint64(1); seed <= 300; seed++ {
		s, _ := dungeonRun(t, seed, 4, 0)
		monsters := floor1Monsters(t, s)
		for _, room := range s.dungeon.layout.Roles.Treasure {
			for _, m := range monsters {
				if m.room == room && !m.monster.Boss {
					counts[m.monster.Archetype]++
				}
			}
		}
	}

	assert.Zero(t, counts[components.MonsterArchetypeBoneArcher])
	fodder := float64(counts[components.MonsterArchetypeGhoul] + counts[components.MonsterArchetypeBarrowThrall] + counts[components.MonsterArchetypeSpireWraith])
	require.Positive(t, fodder)
	assert.InDelta(t, 1.0/3, float64(counts[components.MonsterArchetypeBarrowThrall])/fodder, 0.05)
	assert.InDelta(t, 1.0/3, float64(counts[components.MonsterArchetypeSpireWraith])/fodder, 0.05)
}

// The corridors hold 3–5 monsters in all, never two in one segment. Fewer
// only where holding the floor's total trimmed past every ordinary room's
// monster into the corridors. FS-KE075 §C R18 (values FS-C8VM7 §I R49).
func TestDungeonPopulation_CorridorsHoldTheirCountOnePerSegment(t *testing.T) {
	for seed := uint64(1); seed <= floor1Builds; seed++ {
		s, _ := dungeonRun(t, seed, 4, 0)
		d := s.dungeon

		segments := map[int]int{}
		for _, m := range floor1Monsters(t, s) {
			if m.region != 0 && d.layout.Regions[m.region-1].Kind == levelgen.RegionCorridor {
				segments[m.region]++
			}
		}
		total := 0
		for segment, n := range segments {
			assert.Equal(t, 1, n, "seed %d: segment %d holds more than one monster", seed, segment)
			total += n
		}
		assert.LessOrEqual(t, total, CorridorMonstersMax, "seed %d", seed)
		if total < CorridorMonstersMin {
			assert.Len(t, standardMonstersIn(s), DungeonMonstersMax, "seed %d: corridors short of their count only when the total is trimmed", seed)
			// an ordinary room gives up its second before a corridor gives up
			// any, and keeps its one (FS-KE075 §Change: Room variety R79, R83)
			held := map[int]int{}
			packs := packHalls(t, s)
			for _, m := range floor1Monsters(t, s) {
				ordinary := m.room >= 0 && m.room != d.layout.Roles.Start &&
					!slices.Contains(d.layout.Roles.Treasure, m.room) && !packs[m.room]
				if ordinary && !m.monster.Boss {
					held[m.room]++
				}
			}
			for room, n := range held {
				assert.Equal(t, 1, n, "seed %d room %d: corridors trimmed before an ordinary room's second", seed, room)
			}
		}
	}
}

// Every monster stands wholly on one region's walkable cells, off every
// doorway, clear of containers and interactables, and ≥ 60 px from every
// other monster. FS-KE075 §C R20.
func TestDungeonPopulation_OffDoorwaysClearAndApart(t *testing.T) {
	r := constants.PlayerRadius
	for seed := uint64(1); seed <= floor1Builds; seed++ {
		s, _ := dungeonRun(t, seed, 4, 0)
		d := s.dungeon
		keepOut := mapKeepOut(s.EntityManager.GetAllEntities())
		monsters := floor1Monsters(t, s)

		for i, m := range monsters {
			require.NotZero(t, m.region, "seed %d: monster %d stands on rock", seed, i)
			assert.True(t, d.stands(centredArea(m.at.x, m.at.y, r, r), m.region, offDoorways),
				"seed %d: monster %d is not wholly on its region off the doorways", seed, i)
			for _, area := range keepOut {
				assert.False(t, area.overlapsBody(m.at.x, m.at.y, r),
					"seed %d: monster %d overlaps %+v", seed, i, area)
			}
			for _, o := range monsters[i+1:] {
				assert.GreaterOrEqual(t, dist(m.at.x, m.at.y, o.at.x, o.at.y), MonsterSpacing, "seed %d", seed)
			}
		}
	}
}

// Every monster that is not a treasure guard keeps the floor's elite chance,
// and the rolled ones, in ordinary rooms and corridors, the floor's brute
// share, floor 1's brute being the troll. FS-KE075 §C R19; FS-C8VM7 §C R21.
func TestDungeonPopulation_EliteChanceAndTrollShareUnchanged(t *testing.T) {
	var standard, elites, rolled, trolls int
	for seed := uint64(1); seed <= floor1Builds; seed++ {
		s, _ := dungeonRun(t, seed, 4, 0)
		d := s.dungeon
		packs := packHalls(t, s)
		for _, m := range floor1Monsters(t, s) {
			if m.monster.Boss || slices.Contains(d.layout.Roles.Treasure, m.room) {
				continue
			}
			standard++
			if m.monster.Elite {
				elites++
			}
			if m.room == -1 || !packs[m.room] {
				rolled++
				if m.monster.Archetype == components.MonsterArchetypeTroll {
					trolls++
				}
			}
		}
	}
	assert.InDelta(t, eliteChance(firstFloor), float64(elites)/float64(standard), 0.006)
	assert.InDelta(t, bruteShare(firstFloor), float64(trolls)/float64(rolled), 0.015)
}

// A demon goes in the room farthest from the start by walking distance, never
// the start room. FS-KE075 §C R19.
func TestPlaceDungeonDemon_TheFarthestRoom(t *testing.T) {
	for seed := uint64(1); seed <= 100; seed++ {
		s, _ := dungeonRun(t, seed, 4, 0)
		d := s.dungeon
		entities := s.EntityManager.GetAllEntities()
		area := spawnArea{
			width: s.mapWidth, height: s.mapHeight,
			keepOut: mapKeepOut(entities),
			delvers: inPlayPositions(delversOf(entities)),
		}
		for _, m := range monstersIn(s) {
			at := transformOf(t, m)
			area.placed = append(area.placed, point{at.X, at.Y})
		}

		s.placeDungeonDemon(d, &area, MonsterConfig{Archetype: components.MonsterArchetypeDemon, Level: 3, Boss: true}, firstFloor, demonRolled)

		var demon *floor1Monster
		for _, m := range floor1Monsters(t, s) {
			if m.monster.Archetype == components.MonsterArchetypeDemon { // the green one: a floor may hold a blood demon too (FS-VHGE7)
				demon = &m
			}
		}
		require.NotNil(t, demon, "seed %d: the demon was placed", seed)
		require.NotEqual(t, -1, demon.room, "seed %d: the demon stands in a room", seed)
		assert.NotEqual(t, d.layout.Roles.Start, demon.room, "seed %d", seed)
		farthest := 0
		for room, rm := range d.layout.Rooms {
			if room != d.layout.Roles.Start {
				farthest = max(farthest, rm.Distance)
			}
		}
		assert.Equal(t, farthest, d.layout.Rooms[demon.room].Distance, "seed %d: the demon is in the farthest room", seed)
	}
}

// A floor's demon is never placed in a challenge room: on a floor whose
// farthest room is one, it takes the farthest room that is not. With a
// reliquary forced, floor 1 of seeds 59, 157, 347 and 388 has its challenge
// room the farthest from the start. FS-9TR4A §A R12, Edge States
// "The farthest room is a challenge room".
func TestPlaceDungeonDemon_NeverTheChallengeRoom(t *testing.T) {
	for _, seed := range []uint64{59, 157, 347, 388} {
		s, _ := dungeonRun(t, seed, 4, 0, forcedChallenge(components.ChallengeReliquary))
		d := s.dungeon
		require.NotNil(t, soleChallenge(d), "seed %d: a reliquary is laid", seed)
		challenge := soleChallenge(d).room
		farthest := func(skip func(room int) bool) int {
			best := -1
			for room, rm := range d.layout.Rooms {
				if room != d.layout.Roles.Start && !d.isHidden(room) && !skip(room) && (best < 0 || rm.Distance > d.layout.Rooms[best].Distance) {
					best = room
				}
			}
			return best
		}
		require.Equal(t, challenge, farthest(func(int) bool { return false }), "seed %d: the challenge room is the farthest", seed)
		area := populationArea(t, s)

		room, ok := s.placeDungeonDemon(d, &area, MonsterConfig{Archetype: components.MonsterArchetypeDemon, Level: 3, Boss: true}, firstFloor, demonRolled)

		require.True(t, ok, "seed %d: the demon was placed", seed)
		assert.NotEqual(t, challenge, room, "seed %d: the demon in the challenge room", seed)
		next := farthest(func(room int) bool { return room == challenge })
		assert.Equal(t, d.layout.Rooms[next].Distance, d.layout.Rooms[room].Distance, "seed %d: the farthest room that is not a challenge room", seed)
	}
}

// roomsAt is a floor of rooms at these walking distances, room 0 the start.
func roomsAt(distances ...int) *dungeonFloor {
	layout := levelgen.DungeonLayout{Roles: levelgen.Roles{Start: 0}}
	for i, distance := range distances {
		layout.Rooms = append(layout.Rooms, levelgen.Room{Region: i + 1, Distance: distance})
	}
	return &dungeonFloor{layout: layout}
}

// The blood demon searches from the second-farthest room on down, never the
// start room or the demon's: literally the second-farthest, whether or not
// the demon took the farthest. FS-VHGE7 §A R10; §Edge States "Green demon
// skipped", "Dungeon with only two rooms".
func TestBloodDemonRooms_FromTheSecondFarthestSkippingStartAndDemon(t *testing.T) {
	tests := []struct {
		name      string
		floor     *dungeonFloor
		demonRoom int
		want      []int
	}{
		{"the demon in the farthest", roomsAt(0, 10, 7, 4), 1, []int{2, 3}},
		{"the demon fell back to the second-farthest", roomsAt(0, 10, 7, 4), 2, []int{3}},
		{"no demon still starts at the second-farthest", roomsAt(0, 10, 7, 4), -1, []int{2, 3}},
		{"farthest first by distance, not by index", roomsAt(0, 4, 10, 7), 2, []int{3, 1}},
		{"only two rooms leaves the start, which is excluded", roomsAt(0, 6), 1, nil},
		{"only two rooms and no demon", roomsAt(0, 6), -1, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			assert.Equal(t, tt.want, tt.floor.bloodDemonRooms(tt.demonRoom))
		})
	}
}

// populationArea is the spawn area of a built floor as population leaves it:
// its keep-outs, its delvers, and every monster already placed.
func populationArea(t *testing.T, s *Session) spawnArea {
	t.Helper()
	entities := s.EntityManager.GetAllEntities()
	area := spawnArea{
		width: s.mapWidth, height: s.mapHeight,
		keepOut: mapKeepOut(entities),
		delvers: inPlayPositions(delversOf(entities)),
	}
	for _, m := range monstersIn(s) {
		at := transformOf(t, m)
		area.placed = append(area.placed, point{at.X, at.Y})
	}
	return area
}

// On a dungeon floor the blood demon never shares the demon's room or the
// start room, and takes the first room of its search with a valid spot.
// FS-VHGE7 §A R10; §Edge States "Both demons on one floor".
func TestPlaceDungeonBloodDemon_NeverSharesTheDemonsRoom(t *testing.T) {
	forceBloodDemon(t, 0) // the built floor brings none of its own
	for seed := uint64(1); seed <= 100; seed++ {
		s, ids := dungeonRun(t, seed, 4, 0, forcedSeal(components.SealLeverOrder))
		d := s.dungeon
		area := populationArea(t, s)

		demonRoom, placed := s.placeDungeonDemon(d, &area, MonsterConfig{Archetype: components.MonsterArchetypeDemon, Level: 3, Boss: true}, firstFloor, demonRolled)
		require.True(t, placed, "seed %d", seed)
		s.placeDungeonBloodDemon(d, &area, MonsterConfig{Archetype: components.MonsterArchetypeBloodDemon, Level: 4, Boss: true}, firstFloor, demonRoom)

		var green, blood []floor1Monster
		for _, m := range floor1Monsters(t, s) {
			switch m.monster.Archetype {
			case components.MonsterArchetypeDemon:
				green = append(green, m)
			case components.MonsterArchetypeBloodDemon:
				blood = append(blood, m)
			}
		}
		require.NotEmpty(t, green, "seed %d", seed)
		require.Len(t, blood, 1, "seed %d: the blood demon was placed", seed)
		greenRooms := []int{}
		for _, g := range green {
			greenRooms = append(greenRooms, g.room)
		}
		assert.Contains(t, greenRooms, demonRoom, "seed %d: placeDungeonDemon reports the room it used", seed)

		at := blood[0]
		assert.NotEqual(t, d.layout.Roles.Start, at.room, "seed %d", seed)
		assert.NotEqual(t, demonRoom, at.room, "seed %d", seed)
		assert.Equal(t, d.bloodDemonRooms(demonRoom)[0], at.room, "seed %d: the first room of its search", seed)
		for _, p := range delverPoints(t, s, ids) {
			assert.GreaterOrEqual(t, dist(at.at.x, at.at.y, p.x, p.y), MonsterDelverExclusion, "seed %d", seed)
		}
	}
}

// A blood demon with no room to stand in is absent and a warning is logged,
// never an error. FS-VHGE7 §A R10; §Edge States "No spot for the blood demon".
func TestPlaceDungeonBloodDemon_NoValidRoomIsSkippedWithAWarning(t *testing.T) {
	forceBloodDemon(t, 0)
	s, _ := dungeonRun(t, 3, 4, 0)
	area := populationArea(t, s)
	// nowhere on the floor is open ground
	area.keepOut = append(area.keepOut, PlaceArea{X: 0, Y: 0, W: s.mapWidth, H: s.mapHeight})
	logs := capturedLog(t)

	s.placeDungeonBloodDemon(s.dungeon, &area, MonsterConfig{Archetype: components.MonsterArchetypeBloodDemon, Level: 4, Boss: true}, firstFloor, -1)

	for _, m := range monstersIn(s) {
		assert.NotEqual(t, components.MonsterArchetypeBloodDemon, monsterOf(m).Archetype)
	}
	assert.Contains(t, logs.String(), `"level":"WARN"`)
	assert.Contains(t, logs.String(), "blood_demon")
	assert.NotContains(t, logs.String(), `"level":"ERROR"`)
}

// A dungeon floor that rolls its blood demon stands it outside the start room
// and the demon's room, clear of every delver and of the spots kept for those
// still connecting. FS-VHGE7 §A R8, R10; §Edge States "Party still connecting".
func TestPopulateMonsters_DungeonFloorPlacesARolledBloodDemon(t *testing.T) {
	forceBloodDemon(t, 1)
	for seed := uint64(1); seed <= 30; seed++ {
		s, _ := dungeonRun(t, seed, 2, 2)
		d := s.dungeon
		keptClear := s.arrivalSlotPositions()

		var blood []floor1Monster
		demonRooms := map[int]bool{}
		for _, m := range floor1Monsters(t, s) {
			switch m.monster.Archetype {
			case components.MonsterArchetypeBloodDemon:
				blood = append(blood, m)
			case components.MonsterArchetypeDemon:
				demonRooms[m.room] = true
			}
		}
		require.Len(t, blood, 1, "seed %d", seed)
		at := blood[0]
		assert.True(t, at.monster.Boss)
		assert.False(t, at.monster.Elite)
		assert.NotEqual(t, d.layout.Roles.Start, at.room, "seed %d", seed)
		assert.False(t, demonRooms[at.room], "seed %d: the blood demon shares the demon's room", seed)
		for _, p := range keptClear {
			assert.GreaterOrEqual(t, dist(at.at.x, at.at.y, p.x, p.y), MonsterDelverExclusion, "seed %d", seed)
		}
	}
}

// The floor's population is FS-KE075 §Change: Room variety R82-R83's tune of
// FS-C8VM7 §I R49 and FS-5FZ4J §D R21: 8-18 a floor, hall packs of a brute and
// 0-1, top-ups to 2, corridors 1-3; the one treasure room always a pack of
// 2-3 elites (FS-KX24C §D R16a, superseding R83's one elite or two at 25%).
func TestDungeonPopulation_ThinnerFloorsTune(t *testing.T) {
	assert.Equal(t, []int{8, 18}, []int{DungeonMonstersMin, DungeonMonstersMax})
	assert.Equal(t, []int{0, 1}, []int{HallPackFodderMin, HallPackFodderMax})
	assert.Equal(t, []int{1, 2, 2}, []int{RoomMonstersMin, RoomMonstersMax, RoomMonstersTopUpMax})
	assert.Equal(t, []int{1, 3}, []int{CorridorMonstersMin, CorridorMonstersMax})
	assert.Equal(t, 1.0, TreasureGuardPackShare)
	assert.Equal(t, []int{2, 3}, []int{TreasureGuardPackMin, TreasureGuardPackMax})
}

// topUpFloor is a hand-built floor for the top-up: the start room, a vault's
// challenge room, one monsters, quiet, trap and container room, each a
// rectangle of its own, and four halls, one that rolled quiet, one a trap,
// one a container and one a pack; every other room is claimed, and so is each
// room named in absent. The trap room holds a trap on its centre cell. It
// reports the population, empty but for short corridor monsters to leave it
// short of the minimum, and the rooms by name.
func topUpFloor(t *testing.T, short int, absent ...string) (*dungeonPopulation, map[string]int) {
	t.Helper()
	s, d := handBuiltFloor(t, 7)
	s.spawnRand = seededSpawns(7)
	rooms := map[string]int{"start": d.layout.Roles.Start}
	names := []string{"challenge", "monsters", "quiet", "trap", "container"}
	halls := []string{"quiet hall", "trap hall", "container hall", "pack hall"}
	d.contents = make([]roomContent, len(d.layout.Rooms))
	for room := range d.layout.Rooms {
		d.contents[room] = contentClaimed
		switch {
		case room == rooms["start"]:
			d.contents[room] = contentRole
		case d.isHall(room):
			if len(halls) > 0 {
				rooms[halls[0]] = room
				halls = halls[1:]
			}
		case len(names) > 0 && d.layout.Rooms[room].Shape == levelgen.ShapeRectangle:
			rooms[names[0]] = room
			names = names[1:]
		}
	}
	require.Empty(t, names, "seed 7's floor has rooms enough")
	require.Empty(t, halls, "seed 7's floor has halls enough")
	d.challenges = []*challengePlan{{kind: components.ChallengeVault, challengeSite: challengeSite{room: rooms["challenge"], helper: -1}}}
	d.contents[rooms["challenge"]] = contentRole
	for name, c := range map[string]roomContent{
		"monsters": contentMonsters, "quiet": contentQuiet, "trap": contentTrap, "container": contentContainer,
		"quiet hall": contentQuiet, "trap hall": contentTrap, "container hall": contentContainer, "pack hall": contentMonsters,
	} {
		if !slices.Contains(absent, name) {
			d.contents[rooms[name]] = c
		}
	}

	centre := d.roomCentre(rooms["trap"])
	cell := components.Cell{X: int(centre.x / d.layout.CellSize), Y: int(centre.y / d.layout.CellSize)}
	at := d.cellCentre(cell)
	CreateTrapEntity(s.EntityManager, TrapConfig{Kind: components.TrapKinds[0], Cell: cell, X: at.x, Y: at.y})

	area := &spawnArea{width: s.mapWidth, height: s.mapHeight, keepOut: mapKeepOut(s.EntityManager.GetAllEntities())}
	p := s.newDungeonPopulation(d, area, s.floorPoolFor(1, 1), 1, 1)
	for range DungeonMonstersMin - short {
		p.spawns = append(p.spawns, dungeonSpawn{role: spawnCorridor, room: -1})
	}
	return p, rooms
}

// A floor short of its minimum fills its monsters rooms to 2, then a quiet
// room, then a trap room, then a container room, each to 2 before the next,
// and never places in the start room or a challenge room; a trap room keeps
// its trap and its name, the monster beside it, and a turned quiet room is
// named a monsters room. Only with every room of those kinds full does a hall
// that rolled quiet, then one that rolled a trap, then one that rolled a
// container take singles, 2 at most, named by the same rules; a hall that
// rolled a pack never does. With every eligible room full it stops short.
// FS-KE075 §Change: The top-up reaches the minimum on any room mix R1-R4,
// Edge States "Every eligible room is full".
func TestHoldTotal_TopUpPrefersMonstersQuietTrapThenContainerRooms(t *testing.T) {
	nonHalls := []string{"quiet", "trap", "container"}
	tests := []struct {
		name   string
		short  int
		absent []string
		want   map[string]int
	}{
		{"a small shortfall stays in the monsters room", 2, nil, map[string]int{"monsters": 2}},
		{"then the quiet room", 4, nil, map[string]int{"monsters": 2, "quiet": 2}},
		{"then the trap room", 5, nil, map[string]int{"monsters": 2, "quiet": 2, "trap": 1}},
		{"then the container room", 7, nil, map[string]int{"monsters": 2, "quiet": 2, "trap": 2, "container": 1}},
		{"the halls only once every other room is full", 8, []string{"container"},
			map[string]int{"monsters": 2, "quiet": 2, "trap": 2, "quiet hall": 2}},
		{"a quiet hall, then a trap hall, then a container hall", 7, nonHalls,
			map[string]int{"monsters": 2, "quiet hall": 2, "trap hall": 2, "container hall": 1}},
		{"every eligible room full stops short", 8, append(nonHalls, "container hall"),
			map[string]int{"monsters": 2, "quiet hall": 2, "trap hall": 2}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			p, rooms := topUpFloor(t, tt.short, tt.absent...)

			p.holdTotal([]int{rooms["monsters"]})

			for name, room := range rooms {
				assert.Equal(t, tt.want[name], p.inRoom(room), "the %s room", name)
			}
			for _, spawn := range p.spawns {
				for _, trap := range p.traps {
					assert.False(t, trap.overlapsBody(spawn.monster.X, spawn.monster.Y, constants.PlayerRadius), "a monster on the trap")
				}
			}
			d := p.floor
			for _, name := range []string{"trap", "trap hall"} {
				if !slices.Contains(tt.absent, name) {
					assert.Equal(t, contentTrap, d.content(rooms[name]), "the %s keeps its name", name)
				}
			}
			for _, name := range []string{"container", "container hall"} {
				if !slices.Contains(tt.absent, name) {
					assert.Equal(t, contentContainer, d.content(rooms[name]), "the %s keeps its name", name)
				}
			}
			for _, name := range []string{"quiet", "quiet hall"} {
				if tt.want[name] > 0 {
					assert.Equal(t, contentMonsters, d.content(rooms[name]), "the %s with a monster is quiet no more", name)
				}
			}
			assert.Equal(t, contentMonsters, d.content(rooms["pack hall"]), "a pack hall keeps its pack")
		})
	}
}

// No ordinary room holds more than a top-up allows. FS-KE075 §C R18.
func TestDungeonPopulation_OrdinaryRoomsHoldAtMostTheTopUpCap(t *testing.T) {
	for seed := uint64(1); seed <= floor1Builds; seed++ {
		s, _ := dungeonRun(t, seed, 4, 0)
		d := s.dungeon
		packs := packHalls(t, s)
		inRoom := map[int]int{}
		for _, m := range floor1Monsters(t, s) {
			if m.room < 0 || m.monster.Boss || m.room == d.layout.Roles.Start ||
				slices.Contains(d.layout.Roles.Treasure, m.room) || packs[m.room] {
				continue
			}
			inRoom[m.room]++
		}
		for room, n := range inRoom {
			assert.LessOrEqual(t, n, RoomMonstersTopUpMax, "seed %d room %d", seed, room)
		}
	}
}

// Past the ordinary rooms and corridors, the floor total trims hall packs'
// fodder, then treasure-guard packs, room by room from the farthest from the
// start, the last placed first, down to one a room: a pack keeps its leader
// and a treasure room a guard. FS-5FZ4J §D R21.
func TestTrimPack_FarthestRoomFirstDownToOneEach(t *testing.T) {
	d := &dungeonFloor{layout: levelgen.DungeonLayout{Rooms: []levelgen.Room{{Distance: 5}, {Distance: 20}, {Distance: 10}}}}
	spawn := func(name string, role spawnRole, room int) dungeonSpawn {
		return dungeonSpawn{monster: MonsterConfig{Name: name}, role: role, room: room}
	}
	p := &dungeonPopulation{floor: d, spawns: []dungeonSpawn{
		spawn("near leader", spawnHallPack, 0), spawn("near archer", spawnHallPack, 0), spawn("near ghoul", spawnHallPack, 0),
		spawn("far leader", spawnHallPack, 1), spawn("far archer", spawnHallPack, 1),
		spawn("far guard", spawnTreasureGuard, 1),
		spawn("mid guard 1", spawnTreasureGuard, 2), spawn("mid guard 2", spawnTreasureGuard, 2), spawn("mid guard 3", spawnTreasureGuard, 2),
	}}
	names := func() []string {
		var out []string
		for _, s := range p.spawns {
			out = append(out, s.monster.Name)
		}
		return out
	}

	require.True(t, p.trimPack(spawnHallPack))
	assert.NotContains(t, names(), "far archer", "the farthest room's pack goes first")
	require.True(t, p.trimPack(spawnHallPack))
	assert.Contains(t, names(), "near archer", "the archer slot is the last a pack loses")
	require.True(t, p.trimPack(spawnHallPack))
	assert.False(t, p.trimPack(spawnHallPack), "every hall is down to its leader")
	for range 2 {
		require.True(t, p.trimPack(spawnTreasureGuard))
	}
	assert.False(t, p.trimPack(spawnTreasureGuard), "every treasure room is down to one guard")

	assert.Equal(t, []string{"near leader", "far leader", "far guard", "mid guard 1"}, names())
}
