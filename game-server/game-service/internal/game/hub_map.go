package game

import (
	"fmt"
	"log/slog"

	"github.com/google/uuid"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
)

// hubNPC is a function NPC's fixed place in the hub.
//
// Their positions are map data, not something the world decides at runtime: a
// delver has to be able to tell someone where to stand.
type hubNPC struct {
	// ID is their stable NPC id, a frozen literal (FS-VHYYH §A R7).
	ID       string
	Name     string
	Function components.NPCFunction
	X, Y     float64
}

// The hub's function NPCs. The Elder stands near the spawn, so an arriving
// delver sees who is worth talking to without hunting the map; the Quartermaster
// keeps his store (FS-B0H2D §Requirements 8), his marker showing over its roof.
// The Elder's NPC id is `warden`: he is the Warden, once the Spirewarden, and
// the quests name him so (FS-0XMCP §Requirements 23; FS-VHYYH §H R61). The
// notice board is no person, but it is talked to as one and stands as one
// (FS-S7HGK §A R2).
var hubNPCs = []hubNPC{
	{
		ID:       "warden",
		Name:     "Elder",
		Function: components.NPCFunctionStoryteller,
		X:        constants.HubSpawnX + 140,
		Y:        constants.HubSpawnY - 120,
	},
	{
		ID:       "quartermaster",
		Name:     "Quartermaster",
		Function: components.NPCFunctionStorekeeper,
		// on the store's centre line, a step in from its door gap: more than talk
		// range from every one of its walls, so nobody outside talks to him
		// through one (FS-B0H2D §Requirements 14)
		X: 1280,
		Y: 270,
	},
	{
		ID:       "notice_board",
		Name:     "Notice Board",
		Function: components.NPCFunctionNoticeBoard,
		// the street corner south-west of the spawn, on the chapel side: west of
		// the chapel lane as it leaves the square (75 px off its west edge, so
		// off the walk to the chapel's east door) and south of the lane to the
		// dev test room's gate, the nearest lane at 146. Clear of every lane,
		// quarter and wall, and of the Elder. Moved by the owner, 2026-12-12,
		// from the grass corner south-west of the Quartermaster's store
		// (1125, 555) (FS-S7HGK §A R1)
		X: 885,
		Y: 960,
	},
}

// hubGate is a fixed place a player walks into to go somewhere.
//
// Map data like the NPCs and buildings: a gate is where it is on every pod and
// after every restart. FS-0XMCP §Requirements 1, 2.
type hubGate struct {
	Destination components.GateDestination
	X, Y        float64
	// Where a player coming back through it is set down; nil when nobody comes
	// back that way.
	Arrival *components.GateArrival
}

// The hub's gates: the Spire's door at the back (north), the trail west to the
// Forlorn Fen (FS-T1V3G §F R36), the road east to Gentle Meadows. Each field gate's arrival
// point lies just inside the hub, beyond the gate's range. FS-0XMCP
// §Requirements 2, 3.
//
// The Fen gate stands at y 580, not 400: the Inn's great hall is too deep
// for the old trail's lane to clear it, wherever on the north side it stands,
// so the trail leaves the town further south, past the Inn's front.
var hubGates = []hubGate{
	{Destination: components.GateDestinationSpire, X: 1000, Y: 50},
	{Destination: components.GateDestinationFen, X: 40, Y: 580, Arrival: &components.GateArrival{X: 180, Y: 580}},
	{Destination: components.GateDestinationMeadows, X: 1960, Y: 360, Arrival: &components.GateArrival{X: 1820, Y: 360}},
}

// townBuilding is one walk-in building's footprint, and which one it is: one of
// the hub's buildings (hubBuildings), or a hut in a field's layout
// (FieldLayout.Buildings, FS-6J5F3 §C R19). Both are walled by the one cut,
// addHubBuilding.
//
// Every one can be walked into: a gap in its door face and a room inside, in
// this same world (FS-B0H2D §Requirements 1, 9; FS-R4MYX §Requirements 6). The
// name says which room is which for a reader and for the tests; nothing at
// runtime reads it.
//
// What stands inside a building, its furnishings here and its fixed residents
// beside it, is placed in absolute world coordinates, not relative to the
// building: moving a building means moving each of them with it.
//
// What guards each differs. The hub's: the client mirrors their footprints,
// furnishings and hubFixedResidents by hand, and its door spurs follow each door
// gap by hand, all held to hubTown.golden.json by hub_town_golden_test.go
// (rewrite it with -update). A hut has no mirror: the client finds it from its
// walls alone (one house id on several walls), and field_layout_test.go holds
// every field's huts to FS-6J5F3 §D (R26, R28, R29) and to carrying no
// furnishing (§C R23), which the client could only draw as a placeholder.
type townBuilding struct {
	Name       string
	X, Y, W, H float64
	// The outer wall its street door is cut in; the zero value is south.
	DoorFace hubDoorFace
	// The wall dividing it into two halls; nil for an undivided building. Only
	// a south door goes with one (tested).
	Partition *hubPartition
	// What stands inside, in absolute world coordinates.
	Furnishings []hubFurnishing
}

// hubDoorFace is the outer wall a town building's street door is cut in. The
// hub's buildings use south and east, the two that face the camera in the iso
// view; a field's huts may use any face, so a town's doors can face its middle
// (FS-R1SG7 §C R13). Not the Inn's DoorOnEastFace, which says where along its
// south wall the Inn's door stands. FS-R4MYX §Requirements 6.
type hubDoorFace int

const (
	// hubDoorSouth is the default: a gap in the south wall, as a run house's.
	hubDoorSouth hubDoorFace = iota
	// hubDoorEast is a gap in the east wall, the south wall whole: the chapel's.
	hubDoorEast
	// hubDoorNorth is a gap in the north wall, the south wall whole.
	hubDoorNorth
	// hubDoorWest is a gap in the west wall, the south wall whole.
	hubDoorWest
)

// String is the face as the town golden names it.
func (f hubDoorFace) String() string {
	switch f {
	case hubDoorSouth:
		return "south"
	case hubDoorEast:
		return "east"
	case hubDoorNorth:
		return "north"
	case hubDoorWest:
		return "west"
	default:
		panic(unknownDoorFace(f))
	}
}

// unknownDoorFace is the panic for a face that is none of the four: the
// town's buildings are fixed map data, so one is a programming error, never a
// south door by default.
func unknownDoorFace(f hubDoorFace) string {
	return fmt.Sprintf("hub: unknown door face %d", int(f))
}

// hubPartition is a wall of a town building's own, running north to south
// right across it from its north edge to its south edge, cut around a centred
// door gap a run door wide, the south wall's cut turned on its side: two halls
// (the Inn's great hall and taproom), one house id, one roof. It reaches the footprint's edges end on, which is how
// the client tells it from the walls round the building (on the outline) and
// from a furnishing (clear of every edge). X is its west face.
type hubPartition struct {
	X float64
	// The building's street door stands against this wall's east face, its
	// west jamb flush with it, instead of centred in the south wall: for a
	// partition that a centred gap would have standing in it (ADR-0073).
	DoorOnEastFace bool
}

// hubFurnishing is a keep-out inside a town building that a piece of furniture
// stands on: the Inn's long table, hearth, counter and tables, the smithy's
// forge.
//
// A wall like the building's own, carrying its house id, so a delver collides
// with it exactly as with a wall and the client groups it with its building. It
// touches none of the building's outer edges, which is how the client tells it
// from one of them, and keeps 50 px clear of every wall and every other
// furnishing so the room stays walkable round it; the great hall's hearth alone
// stands flush against the north wall it is built into. The kind says which prop the
// client draws on it; it is map data only and never goes on the wire.
// FS-B0H2D §Requirements 10, 12.
type hubFurnishing struct {
	Kind       string
	X, Y, W, H float64
}

// The town's buildings, laid out by hand: the Quartermaster's store, the Inn,
// the smithy and the chapel.
//
// Fixed, not scattered: a run randomises its map because every run is new, but
// the hub is somewhere a delver returns to, and "in the Quartermaster's store"
// has to mean the same thing tomorrow. The store, the Inn and the smithy stand
// north of the trails to the Forest and the Meadows and clear of the walk to the
// Spire, the chapel in the far south-west, south of all three trails, so
// nothing walls off the way out of town: a lane 240 px wide runs from the spawn
// to every gate (tested in hub_map_test.go). Each door faces the town.
// FS-B0H2D §Requirements 2-6; FS-R4MYX §Requirements 2-5; §Change: The chapel
// moves to the far left and gains a bell tower, T1.
var hubBuildings = []townBuilding{
	// the largest, filling the north-west, west of the walk to the Spire and
	// above the Forest trail. A partition parts the great hall (west) from the
	// taproom (east), its door at the middle of the Inn's depth. The street door opens
	// into the taproom, 15 px east of centre (x 525 to 605): centred, a gap a
	// run door wide would have the partition standing in it (ADR-0073). The
	// counter runs north-south by its east wall, the
	// Alewife behind it, its two tables between the door and the bar. Through
	// the partition, the long table runs north-south down the great hall, five
	// places a side, the hearth built into the north wall at its head (R18)
	{Name: "Inn", X: 230, Y: 50, W: 640, H: 440, Partition: &hubPartition{X: 505, DoorOnEastFace: true}, Furnishings: []hubFurnishing{
		{Kind: "long_table", X: 352, Y: 175, W: 50, H: 240},
		{Kind: "hall_hearth", X: 300, Y: 70, W: 144, H: 48},
		{Kind: "counter", X: 715, Y: 190, W: 25, H: 140},
		{Kind: "table", X: 600, Y: 130, W: 30, H: 40},
		{Kind: "table", X: 600, Y: 300, W: 45, H: 40},
	}},
	// east of the walk to the Spire. 240 deep, not a run house's 200, so the
	// Quartermaster can stand out of talk range of every wall (R2, R14). No
	// furnishing: its shelves and crates are dressing (R12)
	{Name: "Quartermaster's store", X: 1130, Y: 150, W: 300, H: 240},
	// east of the store, above the road to the Meadows: the Inn took the
	// north-west. The forge stands against the back of the room, as near the
	// north wall as its clearance allows
	{Name: "Smithy", X: 1480, Y: 50, W: 300, H: 240, Furnishings: []hubFurnishing{
		{Kind: "forge", X: 1595, Y: 120, W: 70, H: 35},
	}},
	// in the map's south-west, the screen's far left, on the ground its
	// graveyard held and south of it: at y 1300 and no further north, so that
	// neither its roof nor its bell tower is drawn over the dev test room's
	// gate at (120, 900), its arrival or the walk between them (the client's
	// test, T3). Moved whole, by (-740, +200): everything inside keeps its
	// place relative to the north-west corner (T1). Its door
	// in its east wall, facing down-right on screen. The aisle runs west from
	// the door, 100 wide, between three pews a side, each pew's back to the
	// door, to the altar at the west end, with open floor between the altar and
	// the first pews where the Confessor stands. Every pew stands free, 50 px
	// clear all round (ADR-0070 Decision 5): 440 deep is the least that fits
	// pews 100 long so (20 + 50 + 100 + 100 + 100 + 50 + 20)
	{Name: "Chapel", X: 220, Y: 1300, W: 620, H: 440, DoorFace: hubDoorEast, Furnishings: []hubFurnishing{
		{Kind: "pew", X: 570, Y: 1370, W: 20, H: 100},
		{Kind: "pew", X: 640, Y: 1370, W: 20, H: 100},
		{Kind: "pew", X: 710, Y: 1370, W: 20, H: 100},
		{Kind: "pew", X: 570, Y: 1570, W: 20, H: 100},
		{Kind: "pew", X: 640, Y: 1570, W: 20, H: 100},
		{Kind: "pew", X: 710, Y: 1570, W: 20, H: 100},
		{Kind: "altar", X: 380, Y: 1480, W: 30, H: 80},
	}},
}

// hubSolid is a solid block of the town that is no building: one wall, with no
// door gap, no interior and nobody in it.
type hubSolid struct {
	X, Y, W, H float64
}

// The chapel's bell tower: a solid square against the chapel's west end,
// outside its footprint, its east face on the west wall's outer face and its
// centre on the ridge's line. Players walk round it; nobody goes in.
//
// Not a town building, so not in hubBuildings: the building rules (a door gap,
// ground in front of it, a room reached from it) do not apply. The town golden
// records its rect, and the client tells it by that rect. FS-R4MYX §Change: The
// chapel moves to the far left and gains a bell tower, T6-T8.
var hubBellTower = hubSolid{X: 80, Y: 1450, W: 140, H: 140}

const hubWallThickness = 20

// hubDoorWidth is a town building's door gap, in its door face and in its
// partition: a run house's door width. FS-MMA2H §Requirements 2.
const hubDoorWidth = runDoorWidth

// hubResident is an ambient NPC and the quarter they keep to.
//
// Kept few on purpose: the hub is the only world doing N per-player formats per
// tick, so every resident is paid for by everyone standing in it.
type hubResident struct {
	// ID is their stable NPC id, a frozen literal (FS-VHYYH §A R7).
	ID         string
	Name       string
	Appearance string
	Region     components.WanderRegion
}

// Their quarters sit in the open ground south of the Inn, the store and the
// smithy and far east of the chapel, wholly outside every building and in
// front of each on screen, so no roof is drawn over anyone in them (FS-R4MYX
// §Requirements 39, the client's test): a walk is a straight line between two
// points of a quarter,
// so no resident ever crosses a door gap into a room (FS-B0H2D §Requirements 7).
// They keep away from the spawn and the two function NPCs so nobody has to walk
// through a crowd to reach the Elder: each quarter keeps a function NPC's
// talk range plus a margin clear (FS-MRZH7 §Requirements 9). A quarter may
// cross a lane; a resident does not block a corridor 240 px wide. Both tested in
// hub_map_test.go.
var hubResidents = []hubResident{
	{ID: "cottar", Name: "Cottar", Appearance: "rust_trousers", Region: components.WanderRegion{X: 560, Y: 560, W: 180, H: 200}},
	{ID: "herbwife", Name: "Herbwife", Appearance: "green_skirt", Region: components.WanderRegion{X: 1260, Y: 540, W: 240, H: 220}},
	// in the open east field, where they moved when the chapel stood south of
	// the spawn; they stay there now it has moved west, no rule forcing a move
	// (FS-R4MYX §Requirements 5, 39; T2)
	{ID: "woodcutter", Name: "Woodcutter", Appearance: "slate_trousers", Region: components.WanderRegion{X: 1780, Y: 1000, W: 180, H: 160}},
	{ID: "bellringer", Name: "Bellringer", Appearance: "flax_skirt", Region: components.WanderRegion{X: 1780, Y: 1240, W: 180, H: 160}},
}

// FixedResident is an NPC who stands at one point: no quarter, no velocity,
// function "" (FS-B0H2D §Requirements 16), but for the Confessor (FS-8RZ51 §
// Change: A reset at the Confessor, U30). The town's are indoors, but for the
// mourners in the graveyard (FS-R4MYX §Requirements 16, 20); a field's are its
// field residents, laid in its layout (FS-6J5F3 §B R11).
type FixedResident struct {
	// ID is their stable NPC id, a frozen literal, unique within their world
	// and never derived from Name (FS-VHYYH §A R7).
	ID         string
	Name       string
	Appearance string
	X, Y       float64
	// What talking to them opens: none, but for the Confessor's reset.
	Function components.NPCFunction
}

// The people inside the town buildings, and the mourners outside the chapel.
// Names follow the town's role-names and are exact: the client keys each one's
// lines and facing by name. Each one indoors stands more than talk range from
// every wall of their building, so nobody outside talks to them through one,
// and within talk range of ground a delver can walk to from the door; the
// Alewife across her counter. FS-B0H2D §Requirements 13, 14, 17, 18; FS-R4MYX
// §Requirements 16, 17, 19, 20.
var hubFixedResidents = []FixedResident{
	// Inn, the taproom: behind the counter, on its far side from the door
	{ID: "alewife", Name: "Alewife", Appearance: "flax_skirt", X: 765, Y: 260},
	// Inn, the great hall: standing at the long table between its chairs, two
	// on its east side and one on its west, each more than talk range from the
	// partition so nobody in the taproom talks to them through it
	{ID: "drover", Name: "Drover", Appearance: "rust_trousers", X: 418, Y: 223},
	{ID: "gravedigger", Name: "Gravedigger", Appearance: "slate_trousers", X: 418, Y: 319},
	{ID: "pilgrim", Name: "Pilgrim", Appearance: "green_skirt", X: 336, Y: 271},
	// Smithy: between the door and the forge, facing north to the forge (the
	// client keeps the facing, FS-B0H2D §Requirements 25)
	{ID: "smith", Name: "Smith", Appearance: "rust_trousers", X: 1630, Y: 175},
	// Chapel: the Confessor in front of the dais, on the open floor between the
	// altar and the first pews at the head of the aisle, facing the east door
	// down it, in a bespoke look of his own (FS-R4MYX §Requirements 17, 18), the
	// one fixed resident who opens something: the reset (FS-8RZ51 § Change: A
	// reset at the Confessor, U30); each worshipper in the bay west of their
	// pew, near the aisle, facing the altar
	{ID: "confessor", Name: "Confessor", Appearance: "confessor", X: 465, Y: 1520, Function: components.NPCFunctionConfessor},
	{ID: "penitent", Name: "Penitent", Appearance: "rust_trousers", X: 615, Y: 1455},
	{ID: "chandler", Name: "Chandler", Appearance: "flax_skirt", X: 685, Y: 1455},
	{ID: "goodwife", Name: "Goodwife", Appearance: "green_skirt", X: 545, Y: 1585},
	{ID: "ploughman", Name: "Ploughman", Appearance: "slate_trousers", X: 615, Y: 1585},
	// Outdoors, the only fixed residents who are: the mourners at their graves
	// in the strip along the outside of the chapel's south wall, more than talk
	// range from it and from the bell tower. The server knows only their
	// points; the graves are the client's dressing (FS-R4MYX §Requirements 20;
	// T21)
	{ID: "keener", Name: "Keener", Appearance: "flax_skirt", X: 805, Y: 1940},
	{ID: "widower", Name: "Widower", Appearance: "slate_trousers", X: 800, Y: 2115},
	{ID: "veteran", Name: "Veteran", Appearance: "rust_trousers", X: 411, Y: 2025},
}

/**
* Places the hub's fixed residents.
*
* Deliberately NOT InitialMapObjects. A run's map is random buildings, doors,
* containers, switches, an escape door and a seeded item pool; the hub has its
* own fixed town buildings, open door gaps and none of the rest, and those entity
* kinds simply never exist here rather than being filtered out downstream
* (FS-B0H2D §Requirements 9). There are no boundary walls either — a world's
* edge is the MovementSystem clamp, the same as in a run. FS-29KSH
* §Requirements 7, 9.
**/
func (s *Session) InitialHubMapObjects() {
	for _, npc := range hubNPCs {
		CreateFunctionNPCEntity(s.EntityManager, npc)
	}

	for _, gate := range hubGates {
		s.indexGate(CreateGateEntity(s.EntityManager, gate))
	}

	for _, building := range hubBuildings {
		s.addHubBuilding(building)
	}

	s.addHubSolid(hubBellTower)

	for _, resident := range hubResidents {
		CreateResidentEntity(s.EntityManager, resident)
	}

	for _, resident := range hubFixedResidents {
		CreateFixedResidentEntity(s.EntityManager, resident)
	}

	slog.Info("Hub map built",
		"session_id", s.ID,
		"npcs", len(hubNPCs),
		"gates", len(hubGates),
		"buildings", len(hubBuildings),
		"residents", len(hubResidents),
		"fixed_residents", len(hubFixedResidents),
	)
}

// addHubBuilding walls a town building in, leaving a door gap in its door face,
// divides it with its partition, and stands its furnishings inside.
//
// The same cut AddBuilding makes for a run house, a run door wide, centred
// unless the building's partition takes it, but with nothing hung in it: a
// town building is a shop, so there is nothing to open, lock or sync, and the hub keeps no Door component at all. Every wall,
// partition and furnishings included, carries the building's house id, so the
// client rebuilds the footprint from the walls. It returns the walls it stood,
// for a field to record as occupied (FS-6J5F3 §C R20). FS-B0H2D §Requirements
// 9, 10, 12; FS-R4MYX §Requirements 6.
func (s *Session) addHubBuilding(building townBuilding) []WallConfig {
	houseID := uuid.New()

	walls := buildingWalls(building)
	for _, wall := range walls {
		CreateWallEntity(s.EntityManager, wall, houseID)
	}
	return walls
}

// buildingWalls is every wall a town building stands: its outer walls round
// its door gap, its partition and its furnishings.
func buildingWalls(building townBuilding) []WallConfig {
	walls := append(outerWalls(building), partitionWalls(building)...)

	for _, furnishing := range building.Furnishings {
		walls = append(walls, WallConfig{X: furnishing.X, Y: furnishing.Y, Width: furnishing.W, Height: furnishing.H})
	}
	return walls
}

// addHubSolid stands a solid block in the town: one wall under a house id of
// its own, shared with no other wall, as a field obstacle carries
// (field_place.go). Never a building's id, which would have the client grow
// that building's footprint to take the block in, and never uuid.Nil, which
// reaches the client as a non-empty string it would read as a house too.
// FS-R4MYX §Change: The chapel moves to the far left and gains a bell tower, T6.
func (s *Session) addHubSolid(solid hubSolid) {
	CreateWallEntity(s.EntityManager, WallConfig{X: solid.X, Y: solid.Y, Width: solid.W, Height: solid.H}, uuid.New())
}

// outerWalls is the five walls round a building: three of its walls whole,
// and the one in its door face cut in two either side of the door gap.
func outerWalls(building townBuilding) []WallConfig {
	gap := streetDoorGap(building)
	eastX := building.X + building.W - hubWallThickness
	southY := building.Y + building.H - hubWallThickness

	north := WallConfig{X: building.X, Y: building.Y, Width: building.W, Height: hubWallThickness}
	west := WallConfig{X: building.X, Y: building.Y, Width: hubWallThickness, Height: building.H}
	east := WallConfig{X: eastX, Y: building.Y, Width: hubWallThickness, Height: building.H}
	south := WallConfig{X: building.X, Y: southY, Width: building.W, Height: hubWallThickness}

	switch building.DoorFace {
	case hubDoorSouth:
		return append([]WallConfig{north, west, east}, acrossDoor(south, gap)...)
	case hubDoorEast:
		return append([]WallConfig{north, west, south}, alongDoor(east, gap)...)
	case hubDoorNorth:
		return append([]WallConfig{west, east, south}, acrossDoor(north, gap)...)
	case hubDoorWest:
		return append([]WallConfig{north, east, south}, alongDoor(west, gap)...)
	default:
		panic(unknownDoorFace(building.DoorFace))
	}
}

// acrossDoor is a north or south wall cut in two either side of its door gap.
func acrossDoor(wall, gap WallConfig) []WallConfig {
	pastDoor := gap.X + gap.Width
	return []WallConfig{
		{X: wall.X, Y: wall.Y, Width: gap.X - wall.X, Height: wall.Height},
		{X: pastDoor, Y: wall.Y, Width: wall.X + wall.Width - pastDoor, Height: wall.Height},
	}
}

// alongDoor is an east or west wall cut in two either side of its door gap.
func alongDoor(wall, gap WallConfig) []WallConfig {
	pastDoor := gap.Y + gap.Height
	return []WallConfig{
		{X: wall.X, Y: wall.Y, Width: wall.Width, Height: gap.Y - wall.Y},
		{X: wall.X, Y: pastDoor, Width: wall.Width, Height: wall.Y + wall.Height - pastDoor},
	}
}

// streetDoorGap is a building's street door as cut: the rect of its door face's
// wall left open between the two segments. A south door stands doorGapWest in
// from the west edge; a door in any other face is centred in its wall.
//
// The WallConfig it returns is the opening itself, never a wall to create:
// outerWalls walls either side of it, and the town golden records it as the
// door.
func streetDoorGap(building townBuilding) WallConfig {
	switch building.DoorFace {
	case hubDoorSouth:
		return WallConfig{
			X:      building.X + doorGapWest(building),
			Y:      building.Y + building.H - hubWallThickness,
			Width:  hubDoorWidth,
			Height: hubWallThickness,
		}
	case hubDoorEast:
		return WallConfig{
			X:      building.X + building.W - hubWallThickness,
			Y:      building.Y + (building.H-hubDoorWidth)/2,
			Width:  hubWallThickness,
			Height: hubDoorWidth,
		}
	case hubDoorNorth:
		return WallConfig{
			X:      building.X + (building.W-hubDoorWidth)/2,
			Y:      building.Y,
			Width:  hubDoorWidth,
			Height: hubWallThickness,
		}
	case hubDoorWest:
		return WallConfig{
			X:      building.X,
			Y:      building.Y + (building.H-hubDoorWidth)/2,
			Width:  hubWallThickness,
			Height: hubDoorWidth,
		}
	default:
		panic(unknownDoorFace(building.DoorFace))
	}
}

// doorGapWest is how far a south door gap stands from its building's west edge:
// centred in the south wall, unless its partition takes the door against its
// east face.
func doorGapWest(building townBuilding) float64 {
	if p := building.Partition; p != nil && p.DoorOnEastFace {
		return p.X + hubWallThickness - building.X
	}
	return (building.W - hubDoorWidth) / 2
}

// partitionWalls is a building's partition as walled: north edge to south edge,
// either side of a centred door gap, the same cut addHubBuilding makes in its
// door face's wall. None for an undivided building.
func partitionWalls(building townBuilding) []WallConfig {
	if building.Partition == nil {
		return nil
	}

	sideOfDoor := (building.H - hubDoorWidth) / 2
	x := building.Partition.X
	return []WallConfig{
		{X: x, Y: building.Y, Width: hubWallThickness, Height: sideOfDoor},
		{X: x, Y: building.Y + sideOfDoor + hubDoorWidth, Width: hubWallThickness, Height: sideOfDoor},
	}
}
