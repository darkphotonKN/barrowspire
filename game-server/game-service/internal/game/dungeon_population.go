package game

import (
	"log/slog"
	"math"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/google/uuid"
)

/**
* A dungeon floor's monsters are distributed by room and role (FS-KE075 §C
* R18–20, ADR-0061 Decision 7): none in the start room, a pack of 2–3 elite
* guards in the floor's one treasure room (FS-KX24C §D R16–R16a), and, in
* each room that rolled monsters (§Change: Room variety
* R79), a hall's pack or one or two rolled monsters, a few more along the
* corridors, the floor's total held to
* [DungeonMonstersMin, DungeonMonstersMax]. Every monster is a variant of the
* floor's pool (FS-C8VM7 §C); levels and elite chance are the floor's own
* (rollMonster); only the treasure guards are always elite. On every dungeon
* floor, the pool's ranged members take some fodder's places in the ordinary
* rooms and one in each hall pack (FS-B4SG9 §B, FS-C8VM7 §C R22).
*
* Every monster stands on walkable cells of its region, off doorways, by the
* same spacing and delver exclusion as on any floor (spawnArea.valid).
**/

// spawnRole is what a dungeon monster was placed as. It decides the order the
// floor total trims in: ordinary rooms, corridors, then a hall pack's fodder
// (never its leader), then treasure guards down to one a room.
type spawnRole int

const (
	spawnHallPack spawnRole = iota
	spawnTreasureGuard
	spawnRoom
	spawnCorridor
)

// dungeonSpawn is one monster placed on a dungeon floor, not created yet.
type dungeonSpawn struct {
	monster MonsterConfig
	role    spawnRole
	// room is the room index it stands in; -1 in a corridor
	room int
}

// dungeonPopulation is one dungeon floor's population while it is being
// placed: the floor, the spawn area every placement checks, the rolls'
// inputs and what is placed so far.
type dungeonPopulation struct {
	// session is the run's id, for the logs
	session uuid.UUID
	floor   *dungeonFloor
	area    *spawnArea
	rng     populationRand
	// pool is the floor's variants, every monster's (FS-C8VM7 §C R19)
	pool  floorPool
	level int
	depth int
	// traps is each laid trap's cell: a top-up into a trap room stands
	// beside its trap, never on it (FS-KE075 §Change: The top-up reaches the
	// minimum on any room mix R3)
	traps  []PlaceArea
	spawns []dungeonSpawn
}

/**
* populateDungeon places a dungeon floor's monsters, by room and role, then
* creates them. Halls and treasure rooms come first, so their packs find room
* before the rolled monsters crowd the floor; the total is then held to its
* bounds, and only then is anything created. area.placed ends holding exactly
* the monsters created, so the demon after keeps clear of them. A quiet room,
* a Weighted Plates room, holds none (FS-5FZ4J §C R17). A chest in a
* room of guards then waits on them (FS-KE075 §J). Dark Warriors past the
* floor's cap are recast once the total is held (FS-C8VM7 §C R24).
**/
func (s *Session) populateDungeon(d *dungeonFloor, area *spawnArea, pool floorPool, level, depth int) {
	p := s.newDungeonPopulation(d, area, pool, level, depth)
	roles := d.layout.Roles

	quiet := s.quietRooms(d)
	var ordinary []int
	for room := range d.layout.Rooms {
		switch {
		case room == roles.Start, quiet[room]:
		case slices.Contains(roles.Treasure, room):
			p.treasureGuards(room)
		// only a room that rolled monsters holds rolled ones (FS-KE075
		// §Change: Room variety R79)
		case d.content(room) != contentMonsters:
		case d.isHall(room):
			p.hallPack(room)
		default:
			ordinary = append(ordinary, room)
		}
	}
	for _, room := range ordinary {
		n := RoomMonstersMin + p.rng.IntN(RoomMonstersMax-RoomMonstersMin+1)
		for range n {
			p.single(room)
		}
	}
	p.corridors()
	p.holdTotal(ordinary)
	p.capDarkWarriors()
	s.endgame.settle(p.rng, pool, depth, p.monsters())

	area.placed = area.placed[:0]
	// each room's guards, by entity id, for the chests that wait on them (§J)
	guards := map[int][]uuid.UUID{}
	for _, spawn := range p.spawns {
		monster := CreateMonsterEntity(s.EntityManager, spawn.monster)
		area.placed = append(area.placed, point{spawn.monster.X, spawn.monster.Y})
		if spawn.role.guardsRoom() {
			guards[spawn.room] = append(guards[spawn.room], monster.ID)
		}
	}
	s.guardChests(d, guards)
	slog.Debug("Dungeon floor populated", "sessionID", s.ID, "floor", depth, "monsters", len(p.spawns))
}

// newDungeonPopulation is floor d's population, nothing placed yet, drawing
// from the session's spawn source, with every trap the floor has laid, so a
// top-up into a trap room keeps off them (FS-KE075 §Change: The top-up
// reaches the minimum on any room mix R3).
func (s *Session) newDungeonPopulation(d *dungeonFloor, area *spawnArea, pool floorPool, level, depth int) *dungeonPopulation {
	return &dungeonPopulation{
		session: s.ID, floor: d, area: area, rng: s.spawnRand, pool: pool, level: level, depth: depth,
		traps: trapAreas(s.EntityManager.GetAllEntities(), d.layout.CellSize),
	}
}

// topUpTier is one kind of room the top-up reaches past the monsters rooms:
// rooms that rolled content, halls or not.
type topUpTier struct {
	content roomContent
	hall    bool
}

// topUpTiers is the order the top-up reaches them in: quiet, trap and
// container rooms, then, last, halls that rolled the same, in the same order
// (FS-KE075 §Change: The top-up reaches the minimum on any room mix R1-R2). A
// hall that rolled a pack is in no tier.
var topUpTiers = []topUpTier{
	{contentQuiet, false}, {contentTrap, false}, {contentContainer, false},
	{contentQuiet, true}, {contentTrap, true}, {contentContainer, true},
}

// topUpRooms is the rooms of tier the top-up may place in: never the start
// room or a challenge room (FS-KE075 §Change: The top-up reaches the minimum
// on any room mix R1). Role and claimed rooms, the reliquary's key room among
// them, roll no kind the top-up reaches.
func (d *dungeonFloor) topUpRooms(tier topUpTier) []int {
	return slices.DeleteFunc(d.roomsHolding(tier.content), func(room int) bool {
		return room == d.layout.Roles.Start || d.isChallengeRoom(room) || d.isHall(room) != tier.hall
	})
}

// isHall is whether room is big enough to hold a pack: at least
// HallMinWidth × HallMinHeight cells.
func (d *dungeonFloor) isHall(room int) bool {
	r := d.layout.Rooms[room].Rect
	return r.W >= HallMinWidth && r.H >= HallMinHeight
}

/**
* hallPack places a hall's pack: a brute of the pool leading members drawn from
* its fodder, each within HallPackRadius of the leader (FS-C8VM7 §C R23). It
* tries a few leader spots and keeps the first that fits the whole pack, else
* the one that fitted the most; a member that fits nowhere is skipped and the
* floor total tops up (FS-KE075 §Edge States "A pack does not fit in its
* hall"). Members are placed in order, so the first, the archer slots a ranged
* member of the pool fills, are the last a short pack loses (FS-B4SG9 §B R16,
* FS-C8VM7 §C R22).
**/
func (p *dungeonPopulation) hallPack(room int) {
	region := p.floor.roomRegion(room)
	leader, ok := p.pool.brute(p.rng)
	if !ok {
		leader, _ = p.pool.fodder(p.rng)
	}
	head := p.rollAs(leader.rollLook(p.rng), eliteChance(p.depth))
	followers := make([]MonsterConfig, HallPackFodderMin+p.rng.IntN(HallPackFodderMax-HallPackFodderMin+1))
	for i := range followers {
		member, _ := p.pool.fodder(p.rng)
		if i < HallPackBoneArchers {
			if archer, ok := p.pool.ranged(p.rng); ok {
				member = archer
			}
		}
		followers[i] = p.rollAs(member.rollLook(p.rng), eliteChance(p.depth))
	}

	var best []point
	for range HallPackBruteTries {
		at := p.packAround(region, len(followers))
		if len(at) > len(best) {
			best = at
		}
		if len(best) == 1+len(followers) {
			break
		}
	}
	if len(best) == 0 {
		slog.Warn("Hall pack skipped: no spot for its leader", "sessionID", p.session, "room", room)
		return
	}
	if len(best) < 1+len(followers) {
		slog.Warn("Hall pack short: not every follower fitted",
			"sessionID", p.session, "room", room, "followers", len(best)-1, "rolled", len(followers))
	}

	members := append([]MonsterConfig{head}, followers...)
	for i, at := range best {
		p.add(members[i], at, spawnHallPack, room)
	}
}

// packAround draws one leader spot in region and as many of n followers
// around it as fit, returning their points, the leader's first; none when the
// leader finds no spot. It places nothing: the area is left as it was found.
func (p *dungeonPopulation) packAround(region, n int) []point {
	mark := len(p.area.placed)
	defer func() { p.area.placed = p.area.placed[:mark] }()

	tx, ty, ok := p.area.placeOnRegion(p.rng, p.floor, region, p.area.valid)
	if !ok {
		return nil
	}
	at := []point{{tx, ty}}
	p.area.placed = append(p.area.placed, at[0])

	nearTroll := func(x, y float64) bool {
		return math.Hypot(x-tx, y-ty) <= HallPackRadius && p.area.valid(x, y)
	}
	for range n {
		x, y, ok := p.area.placeOnRegion(p.rng, p.floor, region, nearTroll)
		if !ok {
			continue
		}
		at = append(at, point{x, y})
		p.area.placed = append(p.area.placed, point{x, y})
	}
	return at
}

// treasureGuards places a treasure room's guards: one elite, or at
// TreasureGuardPackShare a pack of [TreasureGuardPackMin,
// TreasureGuardPackMax] elites, each a rolled monster of the pool
// (FS-C8VM7 §C R23). On Spire dungeon floors the share is 1, so the one
// treasure room is always held by a pack of 2–3 (FS-KX24C §D R16a).
func (p *dungeonPopulation) treasureGuards(room int) {
	n := 1
	if p.rng.Float64() < TreasureGuardPackShare {
		n = TreasureGuardPackMin + p.rng.IntN(TreasureGuardPackMax-TreasureGuardPackMin+1)
	}
	for range n {
		// Float64 is below 1, so every guard is promoted
		guard := p.rollAs(rollArchetype(p.rng, p.pool, p.depth), 1)
		if !p.placeIn(p.floor.roomRegion(room), guard, spawnTreasureGuard, room) {
			slog.Warn("Treasure guard skipped: no valid spawn point", "sessionID", p.session, "room", room)
		}
	}
}

/**
* single places one rolled monster in room; false when it found no spot. A
* roll that comes up fodder is a ranged member of the pool instead at
* BoneArcherRoomShare, on a draw of its own, on every dungeon floor; with no
* ranged member in the pool no draw is made (FS-B4SG9 §B R14–R15,
* FS-C8VM7 §C R22).
**/
func (p *dungeonPopulation) single(room int) bool {
	variant := p.pool.rolled(p.rng, p.depth)
	if p.pool.isFodder(variant) && len(p.pool.of(roleRanged)) > 0 && p.rng.Float64() < BoneArcherRoomShare {
		variant, _ = p.pool.ranged(p.rng)
	}
	monster := p.rollAs(variant.rollLook(p.rng), eliteChance(p.depth))
	fits := p.area.valid
	// a trap room's top-up stands beside its trap, never on it (FS-KE075
	// §Change: The top-up reaches the minimum on any room mix R3)
	if p.floor.content(room) == contentTrap {
		fits = p.offTraps
	}
	x, y, ok := p.area.placeOnRegion(p.rng, p.floor, p.floor.roomRegion(room), fits)
	if !ok {
		return false
	}
	p.add(monster, point{x, y}, spawnRoom, room)
	return true
}

// offTraps is a valid spot whose body overlaps no trap's cell.
func (p *dungeonPopulation) offTraps(x, y float64) bool {
	if !p.area.valid(x, y) {
		return false
	}
	return !slices.ContainsFunc(p.traps, func(trap PlaceArea) bool { return trap.overlapsBody(x, y, constants.PlayerRadius) })
}

// corridors places the corridors' rolled monsters, one per segment at most,
// in segments drawn at random until the count is placed or none are left. A
// secret shortcut's passage is no segment of theirs: it stands shut under its
// barrier (FS-0CQS4 §E R27); nor is a mystery chamber, behind its wall
// (FS-36KZS §C R24).
func (p *dungeonPopulation) corridors() {
	var segments []int
	for _, region := range p.floor.layout.Regions {
		if region.Kind == levelgen.RegionCorridor && !p.floor.isPassageRegion(region.ID) && !p.floor.isChamberRegion(region.ID) {
			segments = append(segments, region.ID)
		}
	}
	shuffle(p.rng, segments)

	want := CorridorMonstersMin + p.rng.IntN(CorridorMonstersMax-CorridorMonstersMin+1)
	placed := 0
	for _, segment := range segments {
		if placed == want {
			break
		}
		if p.placeIn(segment, rollMonster(p.rng, p.pool, p.level, p.depth), spawnCorridor, -1) {
			placed++
		}
	}
	if placed < want {
		slog.Warn("Corridors hold fewer monsters than rolled", "sessionID", p.session, "placed", placed, "rolled", want)
	}
}

/**
* holdTotal holds the floor's monsters to [DungeonMonstersMin,
* DungeonMonstersMax] (FS-KE075 §C R18, FS-5FZ4J §D R21): below, single rolled
* monsters go to random monsters rooms, none past RoomMonstersTopUpMax; once
* those are full, a room of the next kind the top-up reaches, a rolled quiet
* room, then a trap room, then a container room, and last a hall that rolled
* quiet, a trap or a container, in that order, is drawn and takes one, and is
* filled the same way before the next is drawn (§Change: Room variety R83,
* §Change: The top-up reaches the minimum on any room mix R1-R4). A hall that
* rolled a pack takes none. A quiet room a monster stands in is named quiet no
* more; a trap or container room keeps its name. Above, monsters are removed
* from ordinary rooms holding two, down to one each (R79), then corridors,
* then hall packs' fodder, then treasure-guard packs, the last two room by
* room from the one farthest from the start. A hall keeps its pack's leader and a treasure room
* one guard, so every guarded chest keeps a guard.
**/
func (p *dungeonPopulation) holdTotal(ordinary []int) {
	// the rooms a top-up may still go to: the monsters rooms first, then,
	// each kind listed only once the kinds before it are spent, so a floor
	// already at its minimum draws as it did
	room := slices.Clone(ordinary)
	next := topUpTiers
	var turnable []int
	for len(p.spawns) < DungeonMonstersMin {
		if len(room) == 0 {
			for len(turnable) == 0 && len(next) > 0 {
				turnable = p.floor.topUpRooms(next[0])
				next = next[1:]
			}
			if len(turnable) == 0 {
				break
			}
			j := p.rng.IntN(len(turnable))
			turn := turnable[j]
			turnable = slices.Delete(turnable, j, j+1)
			// a quiet room turns only once a monster stands in it, so an
			// empty room is never named anything but quiet
			if p.single(turn) {
				if p.floor.content(turn) == contentQuiet {
					p.floor.contents[turn] = contentMonsters
				}
				room = append(room, turn)
			}
			continue
		}
		i := p.rng.IntN(len(room))
		if p.inRoom(room[i]) >= RoomMonstersTopUpMax || !p.single(room[i]) {
			room = slices.Delete(room, i, i+1)
		}
	}
	if len(p.spawns) < DungeonMonstersMin {
		slog.Warn("Dungeon floor holds fewer monsters than its minimum",
			"sessionID", p.session, "monsters", len(p.spawns), "min", DungeonMonstersMin)
	}

	// a monsters room keeps one (R79): a room holding two gives one up first
	for len(p.spawns) > DungeonMonstersMax {
		if !p.trimDoubled() {
			break
		}
	}
	for len(p.spawns) > DungeonMonstersMax {
		if !p.trimCorridor() {
			break
		}
	}
	for _, role := range []spawnRole{spawnHallPack, spawnTreasureGuard} {
		for len(p.spawns) > DungeonMonstersMax {
			if !p.trimPack(role) {
				break
			}
		}
	}
	if len(p.spawns) > DungeonMonstersMax {
		slog.Warn("Dungeon floor holds more monsters than its maximum",
			"sessionID", p.session, "monsters", len(p.spawns), "max", DungeonMonstersMax)
	}
}

// capDarkWarriors holds the floor's Dark Warriors to its cap once its total
// stands, recasting the excess in place (FS-C8VM7 §C R24).
func (p *dungeonPopulation) capDarkWarriors() {
	p.pool.capDarkWarriors(p.rng, p.monsters())
}

// monsters points at every monster placed so far, for a pass that changes
// them in place.
func (p *dungeonPopulation) monsters() []*MonsterConfig {
	monsters := make([]*MonsterConfig, len(p.spawns))
	for i := range p.spawns {
		monsters[i] = &p.spawns[i].monster
	}
	return monsters
}

// trimCorridor removes one random corridor monster; false when there is none.
func (p *dungeonPopulation) trimCorridor() bool {
	var of []int
	for i, spawn := range p.spawns {
		if spawn.role == spawnCorridor {
			of = append(of, i)
		}
	}
	if len(of) == 0 {
		return false
	}
	i := of[p.rng.IntN(len(of))]
	p.spawns = slices.Delete(p.spawns, i, i+1)
	return true
}

// trimDoubled removes one rolled monster, drawn, from the ordinary rooms
// holding more than one; false when each holds one at most.
func (p *dungeonPopulation) trimDoubled() bool {
	var of []int
	for i, spawn := range p.spawns {
		if spawn.role == spawnRoom && p.inRoom(spawn.room) > 1 {
			of = append(of, i)
		}
	}
	if len(of) == 0 {
		return false
	}
	i := of[p.rng.IntN(len(of))]
	p.spawns = slices.Delete(p.spawns, i, i+1)
	return true
}

/**
* trimPack removes the last-placed monster of role from the room farthest from
* the start that still holds more than one of them (the lower room index on a
* tie); false when every room is down to one. A pack's leader is placed first,
* so it is never the one removed, and the archer slots, placed next, go last.
**/
func (p *dungeonPopulation) trimPack(role spawnRole) bool {
	held := map[int]int{}
	for _, spawn := range p.spawns {
		if spawn.role == role {
			held[spawn.room]++
		}
	}
	room := -1
	for r, n := range held {
		if n < 2 {
			continue
		}
		far, best := p.floor.layout.Rooms[r].Distance, -1
		if room >= 0 {
			best = p.floor.layout.Rooms[room].Distance
		}
		if far > best || (far == best && r < room) {
			room = r
		}
	}
	if room < 0 {
		return false
	}
	for i := len(p.spawns) - 1; i >= 0; i-- {
		if p.spawns[i].role == role && p.spawns[i].room == room {
			p.spawns = slices.Delete(p.spawns, i, i+1)
			return true
		}
	}
	return false
}

// inRoom is how many monsters are placed in room.
func (p *dungeonPopulation) inRoom(room int) int {
	n := 0
	for _, spawn := range p.spawns {
		if spawn.room == room {
			n++
		}
	}
	return n
}

// placeIn places monster on region at a valid spot; false when it found none.
func (p *dungeonPopulation) placeIn(region int, monster MonsterConfig, role spawnRole, room int) bool {
	x, y, ok := p.area.placeOnRegion(p.rng, p.floor, region, p.area.valid)
	if !ok {
		return false
	}
	p.add(monster, point{x, y}, role, room)
	return true
}

// add records monster at at, holding its spot for every placement after.
func (p *dungeonPopulation) add(monster MonsterConfig, at point, role spawnRole, room int) {
	monster.X, monster.Y = at.x, at.y
	p.spawns = append(p.spawns, dungeonSpawn{monster: monster, role: role, room: room})
	p.area.placed = append(p.area.placed, at)
}

// rollAs is a monster of archetype rolled as on any floor: its level, and at
// elite chance its promotion.
func (p *dungeonPopulation) rollAs(archetype components.MonsterArchetype, elite float64) MonsterConfig {
	return rollAs(p.rng, archetype, p.level, p.depth, elite)
}

// demonOdds is how a floor came by its demon: on its rare roll, or guaranteed
// on the top floor.
type demonOdds int

const (
	demonRolled demonOdds = iota
	demonGuaranteed
)

// demonOddsOf is the top floor's guaranteed demon, any other floor's rolled one.
func demonOddsOf(topFloor bool) demonOdds {
	if topFloor {
		return demonGuaranteed
	}
	return demonRolled
}

/**
* placeDungeonDemon stands a dungeon floor's demon in the room farthest from
* the start, by walking distance, that has a valid spot, never the start room
* (FS-KE075 §C R19), a hidden room (FS-5FZ4J §F R39) nor the challenge room
* (FS-9TR4A §A R12). A guaranteed demon finding none tries again with the
* delver exclusion relaxed, as placeDemon does. It reports the room it used,
* -1 and false when skipped, so the blood demon can keep out of it
* (FS-VHGE7 §A R10).
**/
func (s *Session) placeDungeonDemon(d *dungeonFloor, area *spawnArea, demon MonsterConfig, floor int, odds demonOdds) (int, bool) {
	// never a hidden room nor the challenge room, which hold no monster
	// (FS-5FZ4J §F R39, FS-9TR4A §A R12)
	rooms := slices.DeleteFunc(d.roomsFarthestFirst(), func(room int) bool {
		return room == d.layout.Roles.Start || d.isHidden(room) || d.isChallengeRoom(room)
	})

	fits := []func(x, y float64) bool{area.valid}
	if odds == demonGuaranteed {
		fits = append(fits, area.open)
	}
	for _, fit := range fits {
		if room, ok := s.placeInRooms(d, area, demon, rooms, fit); ok {
			return room, true
		}
	}
	if odds == demonGuaranteed {
		slog.Error("Guaranteed boss skipped: no valid spawn point on the dungeon floor even relaxed",
			"sessionID", s.ID, "floor", floor, "archetype", demon.Archetype)
		return -1, false
	}
	slog.Warn("Demon skipped: no valid spawn point on the dungeon floor", "sessionID", s.ID, "floor", floor)
	return -1, false
}

/**
* placeDungeonBloodDemon stands a dungeon floor's blood demon in the first room
* of its search (bloodDemonRooms), never a quiet room (FS-5FZ4J §C R17), with
* a valid spot. It is never guaranteed, so
* there is no relaxed pass: with no room it is skipped with a warning.
* demonRoom is the room the demon stands in, -1 with none. FS-VHGE7 §A R10.
**/
func (s *Session) placeDungeonBloodDemon(d *dungeonFloor, area *spawnArea, blood MonsterConfig, floor, demonRoom int) {
	quiet := s.quietRooms(d)
	rooms := slices.DeleteFunc(d.bloodDemonRooms(demonRoom), func(room int) bool { return quiet[room] })
	if _, ok := s.placeInRooms(d, area, blood, rooms, area.valid); !ok {
		slog.Warn("Blood demon skipped: no valid spawn point on the dungeon floor",
			"sessionID", s.ID, "floor", floor, "archetype", blood.Archetype)
	}
}

// placeInRooms creates monster in the first of rooms with a spot fit accepts,
// and reports which room that was.
func (s *Session) placeInRooms(d *dungeonFloor, area *spawnArea, monster MonsterConfig, rooms []int, fit func(x, y float64) bool) (int, bool) {
	for _, room := range rooms {
		if x, y, ok := area.placeOnRegion(s.spawnRand, d, d.roomRegion(room), fit); ok {
			monster.X, monster.Y = x, y
			CreateMonsterEntity(s.EntityManager, monster)
			area.placed = append(area.placed, point{x, y})
			return room, true
		}
	}
	return -1, false
}

// roomsFarthestFirst is every room of the floor, the start included, farthest
// from the start first by walking distance; ties keep their room order.
func (d *dungeonFloor) roomsFarthestFirst() []int {
	rooms := make([]int, len(d.layout.Rooms))
	for room := range rooms {
		rooms[room] = room
	}
	slices.SortStableFunc(rooms, func(a, b int) int { return d.layout.Rooms[b].Distance - d.layout.Rooms[a].Distance })
	return rooms
}

/**
* bloodDemonRooms is where a blood demon searches, in order: from the
* second-farthest room on down, never the start room, demonRoom (-1 for no
* demon) nor the challenge room (FS-9TR4A §A R12). It starts at the second-farthest whether or not the demon took the
* farthest, so a floor of two rooms has nowhere for it. FS-VHGE7 §A R10.
**/
func (d *dungeonFloor) bloodDemonRooms(demonRoom int) []int {
	ordered := d.roomsFarthestFirst()
	if len(ordered) < 2 {
		return nil
	}
	var rooms []int
	for _, room := range ordered[1:] {
		if room != d.layout.Roles.Start && room != demonRoom && !d.isChallengeRoom(room) {
			rooms = append(rooms, room)
		}
	}
	return rooms
}

// placeOnRegion draws points from region's cells until one holds a body wholly
// on the region, off its doorways, and fits accepts it, a bounded number of
// times: positive sampling (FS-KE075 §B R16, §C R20).
func (a *spawnArea) placeOnRegion(rng populationRand, d *dungeonFloor, region int, fits func(x, y float64) bool) (x, y float64, ok bool) {
	r := constants.PlayerRadius
	for range MonsterPlacementAttempts {
		x, y = d.draw(rng, region)
		if d.stands(centredArea(x, y, r, r), region, offDoorways) && fits(x, y) {
			return x, y, true
		}
	}
	return 0, 0, false
}

// trapAreas is each laid trap's cell, of cellSize px.
func trapAreas(entities []*ecs.Entity, cellSize float64) []PlaceArea {
	var areas []PlaceArea
	for _, entity := range entities {
		tc, isTrap := entity.GetComponent(ecs.ComponentTypeTrap)
		if !isTrap {
			continue
		}
		cell := tc.(*components.TrapComponent).Cell
		areas = append(areas, PlaceArea{X: float64(cell.X) * cellSize, Y: float64(cell.Y) * cellSize, W: cellSize, H: cellSize})
	}
	return areas
}
