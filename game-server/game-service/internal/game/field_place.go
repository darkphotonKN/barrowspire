package game

import (
	"log/slog"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

// FieldID is a field's stable id, sent as `field` in its world_entered.
// FS-X2F2H §Requirements 2.
type FieldID string

const (
	// FieldGentleMeadows is the easy field east of the hub.
	FieldGentleMeadows FieldID = "gentle_meadows"
	// FieldForlornFen is the hand-laid swamp west of the hub (FS-T1V3G).
	FieldForlornFen FieldID = "forlorn_fen"
	// FieldWayfarersRoad is the open country east of the Meadows, its roads
	// forking north and south (FS-W7RM2).
	FieldWayfarersRoad FieldID = "wayfarers_road"
	// FieldAshmarSands is the roadless desert south of the Road (FS-RSRDG).
	FieldAshmarSands FieldID = "ashmar_sands"
	// FieldTombVeiledQueen is the Tomb of the Veiled Queen's one level,
	// through the Sands' west door (FS-RSRDG §B R10).
	FieldTombVeiledQueen FieldID = "tomb_veiled_queen"
	// FieldTombScribePriest1 is the Tomb of the Scribe-Priest's upper level,
	// through the Sands' east door (FS-RSRDG §B R10).
	FieldTombScribePriest1 FieldID = "tomb_scribe_priest_1"
	// FieldTombScribePriest2 is its lower level, down the upper's stairs,
	// where Ombrel the Scribe-Priest lies.
	FieldTombScribePriest2 FieldID = "tomb_scribe_priest_2"
	// FieldTombNineKings1 is the Tomb of the Nine Kings' upper level, through
	// the Sands' far south door (FS-RSRDG §B R10).
	FieldTombNineKings1 FieldID = "tomb_nine_kings_1"
	// FieldTombNineKings2 is its lower level, down the upper's stairs, where
	// Hakar, First of the Nine, lies.
	FieldTombNineKings2 FieldID = "tomb_nine_kings_2"
	// FieldAinVeshan is the oasis town in a hollow off the Sands' far
	// south-east (FS-R1SG7).
	FieldAinVeshan FieldID = "ain_veshan"
	// FieldDevTestRoom is the dev-only room, built only when it is on (FS-BDRTJ).
	FieldDevTestRoom FieldID = "dev_test_room"
	// FieldDevCellar1 is the dev cellar's first floor, through the dev test
	// room's door; built only when the room is on (FS-JMQ16 §B R13, D22).
	FieldDevCellar1 FieldID = "dev_cellar_1"
	// FieldDevCellar2 is the dev cellar's second floor, down cellar 1's stairs.
	FieldDevCellar2 FieldID = "dev_cellar_2"
)

// FieldPoint is a point on a field's map.
type FieldPoint struct {
	X, Y float64
}

// FieldObstacle is a keep-out area on a field's map, walled so nothing walks or
// shoots through it. Dressing names what the client dresses it as (a pond, a
// hedgerow, a den); none leaves it to the client's size rule (FS-X2F2H §Change:
// A sprawling Meadows R73).
type FieldObstacle struct {
	X, Y, W, H float64
	Dressing   components.WallDressing
}

// FieldLayout is what stands on a field's ground: its keep-out areas, the
// points its monsters spawn at, its camps, patrols, boss points and dormant
// slots (FS-THHST §A R1), where its chests stand, its lore objects, its
// field residents (at most MaxFieldResidents, FS-R1SG7 §D R19), its huts,
// each a town building walled with the hub's own cut (FS-6J5F3 §C R19), its
// roads (FS-W7RM2 §C R9) and its ground patches (FS-R1SG7 §C R11), ground
// paint the server never blocks on nor sends, and its dressing (FS-RSRDG §A
// R9), likewise never blocking nor sent. A
// standard spawn point's elites follow its place's StandardElites; an elite
// spawn point always holds an elite (FS-3QHQZ §Requirements 16–17).
// The Meadows has no chests; the Fen's stand where its layout places them
// by hand (FS-T1V3G §A R9–R10).
type FieldLayout struct {
	Obstacles        []FieldObstacle
	SpawnPoints      []FieldPoint
	EliteSpawnPoints []FieldPoint
	Camps            []FieldCamp
	Patrols          []FieldPatrol
	Bosses           []FieldBoss
	Dormant          []FieldDormant
	Chests           []FieldPoint
	// PersonalContainers are the containers each character loots for
	// themselves (FS-RSRDG §Change: Tomb loot 2026-12-06 TL1–TL3).
	PersonalContainers []FieldPersonalContainer
	LoreObjects        []FieldLoreObject
	Residents          []FixedResident
	Buildings          []townBuilding
	Roads              []FieldRoad
	Ground             []FieldGroundPatch
	Dressing           []FieldDressing
}

/**
* FieldGroundPatch is a rect of a field's ground painted with a Look (FS-R1SG7
* §C R11): a town's paved plaza, a tilled plot. To the server it is ground
* paint, as a road is: it never blocks, is never an entity and is never sent;
* the client paints it from the zone's golden.
**/
type FieldGroundPatch struct {
	X, Y, W, H float64
	Look       FieldGroundLook
}

// FieldGroundLook names what a ground patch is painted as.
type FieldGroundLook string

// The ground patch looks (FS-R1SG7 §C R11).
const (
	// FieldGroundPaving is paving stones: Ain Veshan's plaza.
	FieldGroundPaving FieldGroundLook = "paving"
	// FieldGroundTilled is a tilled, irrigated plot.
	FieldGroundTilled FieldGroundLook = "tilled"
)

/**
* FieldPersonalContainer is a container laid in a field that each character
* loots for themselves (FS-RSRDG §Change: Tomb loot 2026-12-06 TL1–TL3): its
* Name, stable across boots and unique in its field, keys every lockout on it
* (ADR-0119); At where it stands; Kind its look and its roll's row.
**/
type FieldPersonalContainer struct {
	Name string
	At   FieldPoint
	Kind components.ContainerKind
}

// FieldRoadWidth is a field road's width across: two of the client's road
// half-widths (FS-W7RM2 §C R9).
const FieldRoadWidth = 160

/**
* FieldRoad is a road on a field's ground, a polyline of world points
* FieldRoadWidth wide (FS-W7RM2 §C R9). To the server it is ground paint: it
* never blocks and is never sent; the client draws it from the zone's golden
* (R14). A road meets another where its end is one of the other's points.
**/
type FieldRoad struct {
	Name   string
	Points []FieldPoint
}

/**
* FieldCamp is a camp laid in a field (FS-THHST §A, §B R7): a centre and 2–4
* member spots, each one monster's home. Its members pull as one and respawn
* as one, RespawnDelay seconds after the last of them dies (none means
* FieldCampRespawnDelay), each rolled from its own creature table or, with
* none, the place's, in its own band (MinLevel to MaxLevel) or, with none, the
* place's, under the place's StandardElites (R3; FS-X2F2H §Change: A sprawling
* Meadows R76, W2), except where a spot names its own creature or elite rule
* (FieldCampSpot). The fire or den round the centre is the client's dressing,
* not a server object.
**/
type FieldCamp struct {
	Centre             FieldPoint
	Spots              []FieldCampSpot
	Creatures          []FieldCreature
	MinLevel, MaxLevel int
	RespawnDelay       float64 // s
	// TetherRadius is how far from its centre a member may be drawn before
	// the camp resets (FS-THHST §B R10, §C); none means FieldCampTetherRadius.
	TetherRadius float64 // px
}

/**
* FieldPatrol is a patrol laid in a field (FS-THHST §D R16): one monster
* walking a route of 2–4 points in order as a closed loop, standing Pause
* seconds at each (none means FieldPatrolPause). It spawns and respawns on the
* route's first point on the place's respawn delay, as a spawn point, rolled
* from its own creature table or, with none, the place's (§A R3, R4).
**/
type FieldPatrol struct {
	Route     []FieldPoint
	Pause     float64 // s
	Creatures []FieldCreature
}

/**
* FieldBoss is a boss point laid in a field (FS-THHST §F R24): one named boss,
* never elite, of its Creature at its fixed Level, homed on At and tethered
* to its Chamber. It stands again on At RespawnDelay seconds after it dies
* (none means FieldBossRespawnDelay), waiting while a player is near At (§A
* R4). Its stats are its sheet's champion promotion, then the place's stat
* factor (R25). A zone's layout test rejects one with no Name or Creature.
**/
type FieldBoss struct {
	At           FieldPoint
	Creature     components.MonsterArchetype
	Name         string
	Level        int
	Chamber      FieldChamber
	RespawnDelay float64 // s
}

/**
* FieldDormant is a dormant slot laid in a field (FS-THHST §E R18): a Prop of
* its kind standing on At, a monster lying unseen in it until a player in play
* comes within WakeRadius of At (none means FieldDormantWakeRadius), rolled
* then from its own creature table or, with none, the place's (§A R3). Once
* that monster dies the slot is occupied again the place's respawn delay
* later, waiting while a player is near At (§A R4, §E R21). Name is how the
* wake seam calls it (§E R20); a zone's layout test rejects a slot with no
* name or one another slot of its layout has.
**/
type FieldDormant struct {
	Name       string
	Prop       components.DormantPropKind
	At         FieldPoint
	WakeRadius float64 // px
	Creatures  []FieldCreature
}

// FieldChamber is a field boss's chamber, its tether (FS-THHST §F R27): a
// centre, nil meaning the boss point itself (so (0,0) is a centre like any
// other), and a radius, none meaning FieldBossChamberRadius.
type FieldChamber struct {
	Centre *FieldPoint
	Radius float64 // px
}

/**
* FieldCampSpot is one member's spot in a camp: where it stands and wanders
* round. Archetype, where it names one, is the creature it stands at every
* spawn and respawn, in place of a roll from the camp's or the place's table;
* Elite, where it names one, is its elite rule in place of the place's
* StandardElites. A spot naming neither rolls as FS-THHST §A R3 says (FS-W7RM2
* §D R16). Its level is its camp's band either way.
**/
type FieldCampSpot struct {
	At        FieldPoint
	Archetype components.MonsterArchetype
	Elite     *FieldElite
}

// FieldElite is a spawn point's elite rule: how the monsters it rolls, at each
// spawn and each respawn, come elite.
type FieldElite int

const (
	// FieldEliteRolled is elite at the Spire's floor-1 chance, read live
	// (FS-X2F2H §Requirements 28): the Meadows' points and the Fen's
	// standard points (FS-T1V3G §B R13). The zero value.
	FieldEliteRolled FieldElite = iota
	// FieldEliteAlways is always elite: the Fen's elite points, one per
	// lurker pool (FS-T1V3G §A R9, §B R13).
	FieldEliteAlways
	// FieldEliteNever is never elite: a bandit camp's members but its brute
	// (FS-W7RM2 §D R16).
	FieldEliteNever
)

// eliteRule is the rule as a camp spot names it (FieldCampSpot.Elite): its
// own, so no two spots share one.
func eliteRule(rule FieldElite) *FieldElite {
	return &rule
}

// LayoutProvider builds a field's layout for one channel. The Meadows hands
// back a fixed, hand-laid one; a generated field (FS-3QHQZ) builds its own per
// channel, and may fail. FS-X2F2H §Requirements 3.
type LayoutProvider interface {
	Layout() (FieldLayout, error)
}

// FieldCreature is one row of a field's creature table: what may spawn, and
// how often against the table's other rows (a row with no weight counts as 1).
type FieldCreature struct {
	Archetype components.MonsterArchetype
	Weight    float64
}

/**
* FieldGate is one gate standing in a field world: the road home, a road to
* another field, a door into an interior world or the stairs down to its next
* floor (FS-JMQ16 §A R1, D3). All four are the same thing:
*
*   - At and Range: where it stands, and how close a body must be to take it
*     (the one "at a gate" rule, AtGate).
*   - Destination: the world it leads to, GateDestinationHub for the road home
*     or FieldGateTo(id) for another field world. Sent to the client as the
*     gate's `destination`.
*   - Arrival: where a player coming INTO this world through this gate's pair
*     is set down, in this gate's own world, outside its Range so arriving
*     never takes it straight back (D18). Crossing from A to B sets the player
*     down at the Arrival of B's gate to A, so every field-to-field gate has a
*     gate back; CheckFieldGates refuses a pod whose gates break that.
**/
type FieldGate struct {
	At          FieldPoint
	Range       float64
	Destination components.GateDestination
	Arrival     FieldPoint
}

// FieldGateTo is the destination of a gate into the field world id.
func FieldGateTo(id FieldID) components.GateDestination {
	return components.GateDestination(id)
}

/**
* FieldPlace is a field as data: everything a channel of it is built from.
* FS-X2F2H §Requirements 3.
*
* Gates are every gate standing in it, at most one to each destination (FS-JMQ16
* §A R1). A field entered from the hub has one to GateDestinationHub, the road
* home, whose Arrival is where an entrant from the hub is set down. HubGate is
* the hub's gate the field hangs off: the gate a player walks into in the hub to
* enter it, and the one whose arrival point they come home to. A field with no
* road home leaves it empty.
*
* Origin is where a place with no road home is reached from on foot (FS-W7RM2
* §C R12): the point its placement tests flood from, and where a body is set
* down if one ever came in with no gate to arrive by. A place with a road home
* leaves it unset (the map's corner, never walkable ground) and is reached
* from that gate's arrival.
**/
type FieldPlace struct {
	ID            FieldID
	Width, Height float64
	Layout        LayoutProvider
	Gates         []FieldGate
	HubGate       components.GateDestination
	Origin        FieldPoint

	Creatures []FieldCreature
	// EliteCreatures is what its elite spawn points roll from, at every spawn
	// and respawn; none means Creatures, as the Meadows' do (FS-T1V3G §B R12)
	EliteCreatures     []FieldCreature
	MinLevel, MaxLevel int
	StatFactor         float64
	DropFactor         float64

	// RespawnDelay is how long, in seconds, a spawn point stays empty after its
	// monster dies (FS-X2F2H §Requirements 27). ElitePrefixes names its elites;
	// none means FieldElitePrefixes. StandardElites is the elite rule of its
	// layout's standard spawn points; its elite spawn points are always elite.
	RespawnDelay   float64
	ElitePrefixes  []string
	StandardElites FieldElite

	// ChestRestockDelay is how long, in seconds, after a chest's first open it
	// restocks (FS-3QHQZ §Requirements 19); none means its chests never do. A
	// place with no chests leaves it unset.
	ChestRestockDelay float64
}

// FieldPlaces are the fields this pod builds a channel of at boot: the Meadows,
// the Fen, the Wayfarers' Road, the Greywold Barrens, the Ashmar Sands,
// Castle Varnhold's four floors (the Great Hall, the Galleries, the Royal
// Quarters and the Keep), the Tomb of the Veiled Queen, the Tomb of the
// Scribe-Priest's and the Tomb of the Nine Kings' two levels each, and Ain
// Veshan, all hand-laid. FS-X2F2H §Requirements 4,
// FS-T1V3G §A R1, FS-W7RM2 §A R3, FS-94CK3 §A R1, FS-RSRDG §A R1, §B R10,
// FS-R1SG7 §A R3.
func FieldPlaces() []FieldPlace {
	return []FieldPlace{
		GentleMeadows(), ForlornFen(), WayfarersRoad(), GreywoldBarrens(), AshmarSands(),
		VarnholdHall(), VarnholdGalleries(), VarnholdQuarters(), VarnholdKeep(),
		TombVeiledQueen(), TombScribePriest1(), TombScribePriest2(), TombNineKings1(), TombNineKings2(),
		AinVeshan(),
	}
}

// GateTo is the place's gate to destination; not ok for a destination it has
// no gate to.
func (p FieldPlace) GateTo(destination components.GateDestination) (FieldGate, bool) {
	for _, gate := range p.Gates {
		if gate.Destination == destination {
			return gate, true
		}
	}
	return FieldGate{}, false
}

// homeArrival is where an entrant from the hub is set down, and so their way
// in (FS-JMQ16 §D R18): the road home's arrival point. A place with no road
// home (an interior, FS-JMQ16 §E; the Wayfarers' Road, FS-W7RM2 §B R5) is
// never entered from the hub; it falls back to its first gate's arrival, and
// to its named origin only when it has no gate at all, so a body is never set
// down at the map's corner nor away from every gate.
func (p FieldPlace) homeArrival() FieldPoint {
	if home, ok := p.GateTo(components.GateDestinationHub); ok {
		return home.Arrival
	}
	if len(p.Gates) > 0 {
		return p.Gates[0].Arrival
	}
	return p.Origin
}

// FieldBounds is a field world of the place's size.
func FieldBounds(place FieldPlace) WorldBounds {
	return WorldBounds{Type: types.WorldTypeField, Width: place.Width, Height: place.Height}
}

/**
* FieldVisit is one player's stay in a field, from entry to whichever way out
* removes their body first. It is what settles (FS-X2F2H §F): ID is minted per
* entry and is the settlement's session_id, never the channel's own id, because
* character-service keys XP grants on it (R13, R42). Level and Experience are
* where the character finished, for the hub to seat them at (R16).
**/
type FieldVisit struct {
	ID          uuid.UUID
	Field       FieldID
	MemberID    uuid.UUID
	CharacterID uuid.UUID
	Username    string
	EnteredAt   time.Time
	LeftAt      time.Time

	Level      int
	Experience int64
	// ExperienceGained is what this visit's kills earned, from zero at entry
	// (FS-X2F2H §Requirements 13, 30): the settlement's experience_gained.
	ExperienceGained int
	// Deaths is how many times the player fell on this visit (FS-X2F2H
	// §Requirements 22), for the settlement to read.
	Deaths int

	// Equipment and Satchel are what the body wore and carried as the visit
	// ended: loadout items with their stored instance, items picked up here
	// with none (FS-X2F2H §Requirements 38, 41).
	Equipment types.ExtractedEquipment
	Satchel   []*types.ExtractedItem
	// ConsumedItemIDs are the checked-out items destroyed on this visit, for
	// items-service to delete under the visit's fence rather than release.
	// Nothing is drunk in a field. FS-DQ0VV §F R36 (owner override 2026-12-02).
	ConsumedItemIDs []uuid.UUID
}

/**
* InitialFieldMapObjects builds a channel of the place: its gates, the
* layout's keep-out areas and huts, its chests, its lore objects and its residents, if any. A field has no
* floors, stairs, escape or match-progress entity, so the end rule never ends
* it (FS-X2F2H §Requirements 5, 6). Called once, as the channel is built, before
* anyone can be seated in it.
**/
func (s *Session) InitialFieldMapObjects(place FieldPlace, layout FieldLayout) {
	// every spawn point holds its monster before the tick can see the points
	// (FS-X2F2H §Requirements 26)
	population := newFieldPopulation(s.EntityManager, place, layout, s.spawnRand)
	population.fill()

	s.mu.Lock()
	s.place = &place
	s.fieldLayout = layout
	s.fieldPopulation = population
	s.chestRestockDelay = place.ChestRestockDelay
	s.mu.Unlock()
	// a boss's call wakes its chamber's dormant slots through the population
	// (FS-RSRDG §D R26); only the tick reads the AI, and nobody is seated yet
	s.monsterAISystem.Court = population

	// every gate and every wall are recorded as occupied, as the floor build
	// records what it places, so nothing placed later lands on them, and
	// every gate is indexed for the at-gate query (FS-3QHQZ §Requirements 13,
	// FS-JMQ16 §A R5)
	for _, gate := range place.Gates {
		s.indexGate(CreateFieldGateEntity(s.EntityManager, gate))
		s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas,
			centredArea(gate.At.X, gate.At.Y, gate.Range, gate.Range))
	}

	for _, obstacle := range layout.Obstacles {
		CreateWallEntity(s.EntityManager, WallConfig{X: obstacle.X, Y: obstacle.Y, Width: obstacle.W, Height: obstacle.H, Dressing: obstacle.Dressing}, uuid.New())
		s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas, PlaceArea{X: obstacle.X, Y: obstacle.Y, W: obstacle.W, H: obstacle.H})
	}

	// each hut walled as the town walls its buildings, one house id, its door
	// gap open; walking through it changes no world (FS-6J5F3 §C R19, R20, R24)
	for _, building := range layout.Buildings {
		for _, wall := range s.addHubBuilding(building) {
			s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas, PlaceArea{X: wall.X, Y: wall.Y, W: wall.Width, H: wall.Height})
		}
	}

	// each chest closed and empty, rolled when first opened (FS-3QHQZ
	// §Requirements 19); each chest point a sack at SackShare (FS-1D6BX
	// §Requirements 3)
	for _, at := range layout.Chests {
		kind := spawnedContainerKind(s.containerKindRand)
		CreateContainerEntity(s.EntityManager, ContainerConfig{X: at.X, Y: at.Y, Kind: kind}, nil)
		s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas,
			centredArea(at.X, at.Y, constants.ContainerWidthRadius, constants.ContainerHeightRadius))
	}

	// each personal container shut, looted by each character for themselves
	// (FS-RSRDG §Change: Tomb loot 2026-12-06 TL2, TL3)
	s.standPersonalContainers(layout.PersonalContainers)

	s.standLoreObjects(layout.LoreObjects)
	s.standResidents(layout.Residents)

	if place.ID == FieldDevTestRoom {
		s.buildDevTestRoom()
	}

	slog.Info("Field channel built",
		"session_id", s.ID,
		"field", place.ID,
		"obstacles", len(layout.Obstacles),
		"buildings", len(layout.Buildings),
		"spawn_points", len(layout.SpawnPoints),
		"elite_spawn_points", len(layout.EliteSpawnPoints),
		"camps", len(layout.Camps),
		"patrols", len(layout.Patrols),
		"bosses", len(layout.Bosses),
		"dormant", len(layout.Dormant),
		"chests", len(layout.Chests),
		"lore_objects", len(layout.LoreObjects),
		"residents", len(layout.Residents),
	)
}

// FieldID is the field this world is a channel of; empty for the hub and a run.
func (s *Session) FieldID() FieldID {
	s.mu.RLock()
	defer s.mu.RUnlock()

	if s.place == nil {
		return ""
	}
	return s.place.ID
}

// FieldPlace is the place this world is a channel of; not ok for the hub and a run.
func (s *Session) FieldPlace() (FieldPlace, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	if s.place == nil {
		return FieldPlace{}, false
	}
	return *s.place, true
}
