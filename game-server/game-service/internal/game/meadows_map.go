package game

import (
	"fmt"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
)

/**
* GentleMeadows is the easy field: a sprawling, hand-laid open meadow east of
* the hub, entered from the hub's east road. FS-X2F2H §Requirements 51–53
* (D18, D19), grown by §Change: A sprawling Meadows R63–R72.
*
* The entrance is at the middle of the west edge, the road back to the hub and
* its only way there; the east gate at the middle of the east edge leads on to
* the Wayfarers' Road (§N R84, R85). A player arrives just inside either,
* beyond its range. The boar is its one
* creature at a spawn point, levels 1–2, at three quarters of the Spire's
* stats and a third of its drop chance; its three dens' wolves roll in their
* own band, 2–4 (R76).
**/
func GentleMeadows() FieldPlace {
	return FieldPlace{
		ID:     FieldGentleMeadows,
		Width:  constants.MeadowsMapWidth,
		Height: constants.MeadowsMapHeight,
		Layout: meadowsLayout{},
		Gates: []FieldGate{
			{At: meadowsWestGate, Range: constants.FieldEntranceRange, Destination: components.GateDestinationHub, Arrival: meadowsWestArrival},
			// paired with the Road's west gate (FS-W7RM2 §B R5): crossing sets a
			// player down at the Road's west arrival, coming back at this one's
			{At: meadowsEastGate, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldWayfarersRoad), Arrival: meadowsEastArrival},
		},
		HubGate: components.GateDestinationMeadows,

		Creatures:  []FieldCreature{{Archetype: components.MonsterArchetypeBoar, Weight: 1}},
		MinLevel:   MeadowsMinLevel,
		MaxLevel:   MeadowsMaxLevel,
		StatFactor: FieldStatFactor,
		DropFactor: MeadowsDropFactor,

		RespawnDelay:  FieldRespawnDelay,
		ElitePrefixes: FieldElitePrefixes,
	}
}

// The ways in, at the middle of the west and east edges, each arrival point
// just inside its gate, beyond its range (W6): the road home, and the east
// gate to the Wayfarers' Road (§N R84).
var (
	meadowsWestGate    = FieldPoint{X: 40, Y: constants.MeadowsMapHeight / 2}
	meadowsWestArrival = FieldPoint{X: 180, Y: constants.MeadowsMapHeight / 2}
	meadowsEastGate    = FieldPoint{X: constants.MeadowsMapWidth - 40, Y: constants.MeadowsMapHeight / 2}
	meadowsEastArrival = FieldPoint{X: constants.MeadowsMapWidth - 180, Y: constants.MeadowsMapHeight / 2}
)

// The reserved ground (W5): Old Mosswick's hut on the hermit's rise in the
// north, its door to the south on open ground (R81; I-6J5F3-3), and the three
// wolf dens, two in the north the wolves came down from and one in the
// south-east (R76, R78). No keep-out but a den's own stands within 200 px of
// a site, no boar point within 500 px of the hut or 400 px of a den.
var (
	meadowsHutSite  = FieldPoint{X: 1900, Y: 420}
	meadowsHutDoor  = FieldPoint{X: 1900, Y: 560}
	meadowsDenSites = []FieldPoint{{X: 700, Y: 400}, {X: 3100, Y: 500}, {X: 3000, Y: 2150}}
)

// meadowsHutSide is Old Mosswick's hut's side: as deep as the Quartermaster's
// store, so he stands out of talk range of every wall (FS-6J5F3 §E R32).
const meadowsHutSide = 240

// meadowsHut is Old Mosswick's hut, a town building centred on his site, its
// door gap in the south face opening onto meadowsHutDoor (FS-6J5F3 §C R19, §E
// R32; R81), on the hermit's rise in the north.
var meadowsHut = townBuilding{
	Name: "Old Mosswick's hut",
	X:    meadowsHutSite.X - meadowsHutSide/2, Y: meadowsHutSite.Y - meadowsHutSide/2,
	W: meadowsHutSide, H: meadowsHutSide,
}

// meadowsShrineRuin is the toppled shrine's heart, its fallen stones round it
// (R80).
var meadowsShrineRuin = FieldPoint{X: 800, Y: 1650}

/**
* meadowsStamps is the Meadows laid from stamps (R65, R66): sparse groves and
* rocks over the four quarters, the middle left open; three hedgerows along old
* field lines; one pond in the south; the shrine ruin in the south-west; a
* wolf den on each den site. None stands near either way in, the hut's site
* or the lore objects.
**/
var meadowsStamps = []PlacedStamp{
	// north-west
	{Stamp: StampGroveRound, At: FieldPoint{X: 250, Y: 750}},
	{Stamp: StampGroveWide, At: FieldPoint{X: 1150, Y: 180}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 1000, Y: 620}},
	{Stamp: StampGroveWide, At: FieldPoint{X: 1450, Y: 600}},
	{Stamp: StampRock, At: FieldPoint{X: 500, Y: 1000}},
	{Stamp: StampRock, At: FieldPoint{X: 1250, Y: 450}},
	{Stamp: StampRockPair, At: FieldPoint{X: 1600, Y: 1150}},
	// north-east
	{Stamp: StampGroveWide, At: FieldPoint{X: 2350, Y: 200}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 2300, Y: 800}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 3500, Y: 150}},
	{Stamp: StampGroveWide, At: FieldPoint{X: 3650, Y: 800}},
	{Stamp: StampGrovePair, At: FieldPoint{X: 2750, Y: 1100}},
	{Stamp: StampRock, At: FieldPoint{X: 2700, Y: 450}},
	{Stamp: StampRock, At: FieldPoint{X: 3400, Y: 950}},
	{Stamp: StampRock, At: FieldPoint{X: 2150, Y: 1150}},
	// south-west
	{Stamp: StampGroveWide, At: FieldPoint{X: 300, Y: 1900}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 600, Y: 2300}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 1050, Y: 2050}},
	{Stamp: StampGroveWide, At: FieldPoint{X: 1550, Y: 2350}},
	{Stamp: StampRock, At: FieldPoint{X: 550, Y: 1550}},
	{Stamp: StampRockPair, At: FieldPoint{X: 1100, Y: 1420}},
	{Stamp: StampRock, At: FieldPoint{X: 900, Y: 2480}},
	// south-east
	{Stamp: StampGroveWide, At: FieldPoint{X: 2200, Y: 2250}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 2900, Y: 1500}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 3400, Y: 1700}},
	{Stamp: StampGroveWide, At: FieldPoint{X: 3600, Y: 2300}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 2250, Y: 1450}},
	{Stamp: StampRock, At: FieldPoint{X: 3250, Y: 1300}},
	{Stamp: StampRockPair, At: FieldPoint{X: 2300, Y: 1880}},
	{Stamp: StampRock, At: FieldPoint{X: 3700, Y: 1950}},
	{Stamp: StampRock, At: FieldPoint{X: 2850, Y: 2450}},
	// hedgerows along old field lines: across the north middle, down the
	// east middle, down the south-west middle
	{Stamp: StampHedgerow(3, 280, true), At: FieldPoint{X: 1000, Y: 900}},
	{Stamp: StampHedgerow(3, 280, false), At: FieldPoint{X: 2600, Y: 1000}},
	{Stamp: StampHedgerow(3, 280, false), At: FieldPoint{X: 1400, Y: 1300}},
	// the pond and the shrine ruin
	{Stamp: StampPond, At: FieldPoint{X: 1700, Y: 1800}},
	{Stamp: StampShrineRuin, At: meadowsShrineRuin},
}

// meadowsDenPacks is each den's pack, by its site in meadowsDenSites: 3, 2 and
// 3 wolves, in the dens' own band (R76; W2, W3).
var meadowsDenPacks = []int{3, 2, 3}

// meadowsDens is the wolf dens placed on their sites; a pack the den stamp
// refuses is the layout's error, never a boot panic.
func meadowsDens() ([]PlacedStamp, error) {
	dens := make([]PlacedStamp, 0, len(meadowsDenPacks))
	for i, pack := range meadowsDenPacks {
		den, err := StampWolfDen(pack, MeadowsWolfMinLevel, MeadowsWolfMaxLevel)
		if err != nil {
			return nil, err
		}
		dens = append(dens, PlacedStamp{Stamp: den, At: meadowsDenSites[i]})
	}
	return dens, nil
}

// Where the Meadows' boars stand: spread over the open ground of all four
// quarters, none near either way in, the hut, a den or a lore object. One
// stands within 600 px of the west arrival, so a visitor meets the Meadows'
// creatures soon after coming in. R71; W3, W5.
var meadowsSpawnPoints = []FieldPoint{
	// north-west
	{X: 600, Y: 1100}, {X: 1000, Y: 1050}, {X: 1350, Y: 300}, {X: 1150, Y: 800},
	{X: 1800, Y: 1100}, {X: 300, Y: 650},
	// north-east
	{X: 2500, Y: 600}, {X: 3600, Y: 550}, {X: 2950, Y: 950}, {X: 3300, Y: 1100},
	{X: 2400, Y: 1100}, {X: 3800, Y: 400}, {X: 2700, Y: 150},
	// south-west
	{X: 650, Y: 1450}, {X: 300, Y: 1700}, {X: 750, Y: 2050}, {X: 1150, Y: 1700},
	{X: 1700, Y: 1450}, {X: 1650, Y: 2200}, {X: 300, Y: 2350}, {X: 1250, Y: 2300},
	// south-east
	{X: 2300, Y: 1700}, {X: 2200, Y: 2050}, {X: 2900, Y: 1250}, {X: 3350, Y: 1550},
	{X: 2800, Y: 1750}, {X: 3750, Y: 1750}, {X: 3500, Y: 2450}, {X: 2400, Y: 2450},
	{X: 3850, Y: 2000},
}

// The Meadows' lore objects: the toppled shrine at its ruin's heart, the
// shepherd's grave on the slight hill north of the pond, and the three
// boundary stones near the west, north and east edges, the east one beside the
// track to the east gate, north of it and out of its range. Their looks and
// lines are the client's (`fieldLore.ts`). FS-6J5F3 §E R34 with FS-X2F2H R79's
// keys and copy, placed by R80.
var meadowsLoreObjects = []FieldLoreObject{
	{Key: "meadows_toppled_shrine", At: meadowsShrineRuin},
	{Key: "meadows_shepherd_grave", At: FieldPoint{X: 1880, Y: 1640}},
	{Key: "meadows_boundary_stone_west", At: FieldPoint{X: 110, Y: 1050}},
	{Key: "meadows_boundary_stone_north", At: FieldPoint{X: 1550, Y: 90}},
	{Key: "meadows_boundary_stone_east", At: FieldPoint{X: 3740, Y: 1190}},
}

// The Meadows' one field resident: Old Mosswick the hermit, in the middle of
// his hut in the quiet north (meadowsHutSite), out of talk range of its walls;
// his look and lines are the client's, keyed by his name. FS-6J5F3 §E R33
// (FS-X2F2H R82).
var meadowsResidents = []FixedResident{
	{ID: "old_mosswick", Name: "Old Mosswick", Appearance: "hermit", X: meadowsHutSite.X, Y: meadowsHutSite.Y},
}

// meadowsLayout hands back the fixed map: its placed stamps and dens, then its own
// spawn points, lore objects, resident and hut. Copies, so no channel shares the
// map data with another or with a caller.
type meadowsLayout struct{}

func (meadowsLayout) Layout() (FieldLayout, error) {
	dens, err := meadowsDens()
	if err != nil {
		return FieldLayout{}, fmt.Errorf("gentle meadows: %w", err)
	}
	layout := LayStamps(slices.Concat(meadowsStamps, dens))
	layout.SpawnPoints = append(layout.SpawnPoints, meadowsSpawnPoints...)
	layout.LoreObjects = append(layout.LoreObjects, meadowsLoreObjects...)
	layout.Residents = append(layout.Residents, meadowsResidents...)
	layout.Buildings = append(layout.Buildings, meadowsHut)
	return layout, nil
}
