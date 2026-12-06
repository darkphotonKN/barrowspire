package game

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
)

/**
* Castle Varnhold's floors (FS-94CK3 §F): interior worlds (ADR-0113), each a
* castle floor plan composed from the kit (castle_kit.go) and stamped at the
* origin. Every floor shares one frame (R27): 2 400 × 1 800, the north-east
* stair against the north wall at (2 200, 100), the south-west one at
* (200, 1 320). Only knights stand inside (D11).
**/

// The castle's floors by their ids (FS-94CK3 §A R1, D19): the first, the
// Great Hall (§F R28), the second, the Galleries (§F R29), the third, the
// Royal Quarters (§F R30), and the fourth, the Keep (§F R31).
const (
	FieldVarnholdHall      FieldID = "varnhold_hall"
	FieldVarnholdGalleries FieldID = "varnhold_galleries"
	FieldVarnholdQuarters  FieldID = "varnhold_quarters"
	FieldVarnholdKeep      FieldID = "varnhold_keep"
)

// Every floor's frame (§F R27), px.
const (
	VarnholdFloorWidth  = 2400
	VarnholdFloorHeight = 1800
)

// The frame's gates (§F R27): the north-east stair and its landing, the
// south-west stair, and F1's entry door with its arrival, the way in from the
// Barrens. A stair's landing is its arrival on that floor, whichever way the
// stair runs there.
var (
	varnholdNorthEastStair   = FieldPoint{X: 2200, Y: 100}
	varnholdNorthEastLanding = FieldPoint{X: 2200, Y: 300}
	varnholdSouthWestStair   = FieldPoint{X: 200, Y: 1320}
	varnholdSouthWestLanding = FieldPoint{X: 200, Y: 1520}
	varnholdHallEntryDoor    = FieldPoint{X: 1200, Y: 1760}
	varnholdHallEntryArrival = FieldPoint{X: 1200, Y: 1580}
)

/**
* VarnholdHall is the first floor: the great hall in the middle under its
* pillars and high table, barracks west, the chapel and vestry east, kitchens
* and the north-east stair beyond the north corridor, and the entry landing
* south, through the gatehouse door from the Barrens (§A R3, §F R28). Levels
* 15–16 at the field stat factor, a 0.75 drop factor, a 240 s respawn, the
* undead knight alone, elite at the Spire's floor-1 chance on its posts and
* always on its two elite posts, named from Varnhold's prefixes (R32).
*
* Its north-east stair climbs to the Galleries, landing on their stair down
* (§A R4, §F R27). The entry door stays its first gate, so a body that came in
* by no gate is set down by the door. Its reachability origin is the entry
* arrival (§B R14).
**/
func VarnholdHall() FieldPlace {
	return FieldPlace{
		ID:     FieldVarnholdHall,
		Width:  VarnholdFloorWidth,
		Height: VarnholdFloorHeight,
		Layout: castleFloorLayout{name: "the Great Hall", plan: varnholdHallPlan},
		Gates: []FieldGate{
			{At: varnholdHallEntryDoor, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldGreywoldBarrens), Arrival: varnholdHallEntryArrival},
			{At: varnholdNorthEastStair, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldVarnholdGalleries), Arrival: varnholdNorthEastLanding},
		},
		Origin: varnholdHallEntryArrival,

		Creatures:  []FieldCreature{{Archetype: components.MonsterArchetypeUndeadKnight}},
		MinLevel:   VarnholdHallMinLevel,
		MaxLevel:   VarnholdHallMaxLevel,
		StatFactor: FieldStatFactor,
		DropFactor: VarnholdDropFactor,

		RespawnDelay:   VarnholdRespawnDelay,
		ElitePrefixes:  VarnholdElitePrefixes,
		StandardElites: FieldEliteRolled,

		ChestRestockDelay: VarnholdChestRestockDelay,
	}
}

/**
* varnholdHallPlan is F1 as §F R28 lays it, fresh per call. The chapel is a
* hall, not a room, because it stands the altar dais (coordinator ruling,
* 2026-12-06). The plain rooms (no lore, no chest) stand a piece or two
* fitted to them, a bench and a map table in the kitchens, a weapon rack and
* a bed in barracks B, a bench on the entry landing, an armour stand on the
* north corridor, and the plain cells a little wall decor, sparse, bare
* stretches between (§Change: Owner review 2026-12-06, OR8). Posts: two before the high
* table, two in barracks A, an elite in barracks B, one and an elite in the
* chapel, two in the kitchens; none in the stair hall, every point of which
* lies within 400 px of its landing. A knight patrols the north corridor
* (I-94CK3-12).
**/
func varnholdHallPlan() CastleFloorPlan {
	stair := varnholdNorthEastStair
	return CastleFloorPlan{
		Width: VarnholdFloorWidth, Height: VarnholdFloorHeight,
		Cells: []CastleCell{
			{
				Name: "kitchens", Kind: CastleCellRoom, X: 0, Y: 0, W: 1800, H: 520,
				Furnishings: []FieldObstacle{
					{X: 160, Y: 140, W: 120, H: 20, Dressing: components.WallDressingBench},
					{X: 1440, Y: 360, W: 96, H: 56, Dressing: components.WallDressingMapTable},
				},
				Posts: []FieldPoint{{X: 500, Y: 260}, {X: 1300, Y: 260}},
				Decor: []CastleDecor{{Kind: "lantern", At: FieldPoint{X: 1040, Y: 40}}},
			},
			{
				Name: "north-east stair hall", Kind: CastleCellStairHall, X: 1800, Y: 0, W: 600, H: 520, Stair: &stair,
				Decor: []CastleDecor{{Kind: "lantern", At: FieldPoint{X: 1920, Y: 40}}},
			},
			{
				Name: "north corridor", Kind: CastleCellCorridor, X: 0, Y: 520, W: 2400, H: 240,
				Route: []FieldPoint{{X: 300, Y: 640}, {X: 1700, Y: 640}},
				Furnishings: []FieldObstacle{
					{X: 1860, Y: 690, W: 40, H: 40, Dressing: components.WallDressingArmourStand},
				},
				Decor: []CastleDecor{
					{Kind: "portrait", At: FieldPoint{X: 400, Y: 560}},
					{Kind: "painting", At: FieldPoint{X: 1500, Y: 560}},
				},
			},
			{
				Name: "barracks A", Kind: CastleCellRoom, X: 0, Y: 760, W: 600, H: 520,
				Posts: []FieldPoint{{X: 160, Y: 920}, {X: 440, Y: 1160}},
				Lore:  []FieldLoreObject{{Key: "varnhold_muster_roll", At: FieldPoint{X: 120, Y: 1200}}},
			},
			{
				Name: "barracks B", Kind: CastleCellRoom, X: 0, Y: 1280, W: 600, H: 520,
				Furnishings: []FieldObstacle{
					{X: 20, Y: 1500, W: 20, H: 90, Dressing: components.WallDressingWeaponRack},
					{X: 80, Y: 1640, W: 64, H: 96, Dressing: components.WallDressingBed},
				},
				ElitePosts: []FieldPoint{{X: 300, Y: 1560}},
				Decor:      []CastleDecor{{Kind: "lantern", At: FieldPoint{X: 40, Y: 1440}}},
			},
			{
				Name: "great hall", Kind: CastleCellHall, X: 600, Y: 760, W: 1200, H: 720,
				Pillars: []FieldPoint{
					{X: 800, Y: 920}, {X: 1000, Y: 920}, {X: 1400, Y: 920}, {X: 1600, Y: 920},
					{X: 800, Y: 1320}, {X: 1000, Y: 1320}, {X: 1400, Y: 1320}, {X: 1600, Y: 1320},
				},
				Furnishings: []FieldObstacle{
					{X: 1000, Y: 820, W: 400, H: 60, Dressing: components.WallDressingHighTable},
					{X: 840, Y: 1100, W: 240, H: 60, Dressing: components.WallDressingLongTable},
					{X: 1320, Y: 1100, W: 240, H: 60, Dressing: components.WallDressingLongTable},
				},
				Posts: []FieldPoint{{X: 1120, Y: 980}, {X: 1280, Y: 980}},
				Lore:  []FieldLoreObject{{Key: "varnhold_high_table", At: FieldPoint{X: 1200, Y: 1130}}},
				Decor: []CastleDecor{
					{Kind: "banner", At: FieldPoint{X: 760, Y: 800}},
					{Kind: "banner", At: FieldPoint{X: 1640, Y: 800}},
					{Kind: "rug", At: FieldPoint{X: 1200, Y: 1280}},
				},
			},
			{
				Name: "chapel", Kind: CastleCellHall, X: 1800, Y: 760, W: 600, H: 640,
				Furnishings: []FieldObstacle{
					{X: 2280, Y: 1000, W: 60, H: 160, Dressing: components.WallDressingAltarDais},
				},
				Posts:      []FieldPoint{{X: 1960, Y: 1240}},
				ElitePosts: []FieldPoint{{X: 2160, Y: 1080}},
				Lore:       []FieldLoreObject{{Key: "varnhold_altar", At: FieldPoint{X: 2220, Y: 1080}}},
				Decor: []CastleDecor{
					{Kind: "candle_stand", At: FieldPoint{X: 2240, Y: 960}},
					{Kind: "candle_stand", At: FieldPoint{X: 2240, Y: 1200}},
				},
			},
			{
				Name: "vestry", Kind: CastleCellRoom, X: 1800, Y: 1400, W: 600, H: 400,
				Chest: &FieldPoint{X: 2280, Y: 1680},
				Decor: []CastleDecor{{Kind: "painting", At: FieldPoint{X: 2300, Y: 1440}}},
			},
			{
				Name: "guardroom", Kind: CastleCellRoom, X: 600, Y: 1480, W: 400, H: 320,
				Chest: &FieldPoint{X: 720, Y: 1700},
				Decor: []CastleDecor{{Kind: "lantern", At: FieldPoint{X: 680, Y: 1520}}},
			},
			{
				Name: "entry landing", Kind: CastleCellRoom, X: 1000, Y: 1480, W: 400, H: 320,
				Furnishings: []FieldObstacle{
					{X: 1340, Y: 1600, W: 20, H: 120, Dressing: components.WallDressingBench},
				},
				Decor: []CastleDecor{
					{Kind: "banner", At: FieldPoint{X: 1080, Y: 1520}},
					{Kind: "banner", At: FieldPoint{X: 1320, Y: 1520}},
				},
			},
			{Name: "store", Kind: CastleCellSealed, X: 1400, Y: 1480, W: 400, H: 320},
		},
		Doors: []CastleDoor{
			{A: "entry landing", B: "great hall", At: FieldPoint{X: 1200, Y: 1480}},
			{A: "entry landing", B: "guardroom", At: FieldPoint{X: 1000, Y: 1640}},
			{A: "great hall", B: "barracks A", At: FieldPoint{X: 600, Y: 1000}},
			{A: "barracks A", B: "barracks B", At: FieldPoint{X: 300, Y: 1280}},
			{A: "great hall", B: "chapel", At: FieldPoint{X: 1800, Y: 1000}},
			{A: "chapel", B: "vestry", At: FieldPoint{X: 2100, Y: 1400}},
			{A: "great hall", B: "north corridor", At: FieldPoint{X: 1200, Y: 760}},
			{A: "north corridor", B: "barracks A", At: FieldPoint{X: 300, Y: 760}},
			{A: "north corridor", B: "chapel", At: FieldPoint{X: 2100, Y: 760}},
			{A: "north corridor", B: "kitchens", At: FieldPoint{X: 900, Y: 520}},
			{A: "north corridor", B: "north-east stair hall", At: FieldPoint{X: 2100, Y: 520}},
		},
		Entries: []FieldPoint{varnholdHallEntryArrival},
	}
}

/**
* VarnholdGalleries is the second floor: the library in the middle among its
* bookcases and reading tables, the armoury and the strongroom east of it,
* and galleries round them on every side, the north-east stair down to the
* Great Hall and the south-west stair up to the Royal Quarters in the far
* corner (§F R29). Levels 16–17, every other number the Great Hall's (R32).
*
* Its north-east stair goes down to the Great Hall and its south-west stair
* up to the Royal Quarters, each landing on the other floor's stair (§A R4,
* §F R27). The stair down stays its first gate. Its reachability origin is
* the down-stair landing (§B R14).
**/
func VarnholdGalleries() FieldPlace {
	return FieldPlace{
		ID:     FieldVarnholdGalleries,
		Width:  VarnholdFloorWidth,
		Height: VarnholdFloorHeight,
		Layout: castleFloorLayout{name: "the Galleries", plan: varnholdGalleriesPlan},
		Gates: []FieldGate{
			{At: varnholdNorthEastStair, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldVarnholdHall), Arrival: varnholdNorthEastLanding},
			{At: varnholdSouthWestStair, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldVarnholdQuarters), Arrival: varnholdSouthWestLanding},
		},
		Origin: varnholdNorthEastLanding,

		Creatures:  []FieldCreature{{Archetype: components.MonsterArchetypeUndeadKnight}},
		MinLevel:   VarnholdGalleriesMinLevel,
		MaxLevel:   VarnholdGalleriesMaxLevel,
		StatFactor: FieldStatFactor,
		DropFactor: VarnholdDropFactor,

		RespawnDelay:   VarnholdRespawnDelay,
		ElitePrefixes:  VarnholdElitePrefixes,
		StandardElites: FieldEliteRolled,

		ChestRestockDelay: VarnholdChestRestockDelay,
	}
}

/**
* varnholdGalleriesPlan is F2 as §F R29 lays it, fresh per call, tuned onto
* the 40 px grid (R10, R33; coordinator ruling, 2026-12-06): the library's
* east edge and the armoury's and strongroom's west edge at x 1 520, not
* 1 500, and the armoury–strongroom edge at y 1 080, not 1 100. Every door
* stands where R29 puts it. The library stands four bookcases and two
* reading tables clear of its three doors. The west gallery stands an armour
* stand and a bench and the east gallery an armour stand, and the plain
* cells a little wall decor, sparse (§Change: Owner review 2026-12-06, OR8). Posts: three in the library (one
* elite), two in the armoury (one elite), one in the strongroom and two on
* the south gallery; none in either stair hall. A knight patrols each of the
* north and east galleries (I-94CK3-12).
**/
func varnholdGalleriesPlan() CastleFloorPlan {
	northEast, southWest := varnholdNorthEastStair, varnholdSouthWestStair
	return CastleFloorPlan{
		Width: VarnholdFloorWidth, Height: VarnholdFloorHeight,
		Cells: []CastleCell{
			{
				Name: "north gallery", Kind: CastleCellCorridor, X: 0, Y: 0, W: 2000, H: 320,
				Route: []FieldPoint{{X: 200, Y: 160}, {X: 1600, Y: 160}},
				Lore:  []FieldLoreObject{{Key: "varnhold_portraits", At: FieldPoint{X: 900, Y: 40}}},
			},
			{
				Name: "north-east stair hall", Kind: CastleCellStairHall, X: 2000, Y: 0, W: 400, H: 520, Stair: &northEast,
				Decor: []CastleDecor{{Kind: "lantern", At: FieldPoint{X: 2040, Y: 400}}},
			},
			{
				Name: "west gallery", Kind: CastleCellCorridor, X: 0, Y: 320, W: 400, H: 960,
				Furnishings: []FieldObstacle{
					{X: 40, Y: 520, W: 40, H: 40, Dressing: components.WallDressingArmourStand},
					{X: 40, Y: 1080, W: 20, H: 120, Dressing: components.WallDressingBench},
				},
				Decor: []CastleDecor{{Kind: "lantern", At: FieldPoint{X: 40, Y: 840}}},
			},
			{
				Name: "library", Kind: CastleCellHall, X: 400, Y: 320, W: 1120, H: 1160,
				Furnishings: []FieldObstacle{
					{X: 520, Y: 440, W: 200, H: 40, Dressing: components.WallDressingBookcase},
					{X: 1200, Y: 440, W: 200, H: 40, Dressing: components.WallDressingBookcase},
					{X: 520, Y: 1320, W: 200, H: 40, Dressing: components.WallDressingBookcase},
					{X: 1200, Y: 1320, W: 200, H: 40, Dressing: components.WallDressingBookcase},
					{X: 680, Y: 840, W: 160, H: 80, Dressing: components.WallDressingReadingTable},
					{X: 1080, Y: 840, W: 160, H: 80, Dressing: components.WallDressingReadingTable},
				},
				Posts:      []FieldPoint{{X: 760, Y: 640}, {X: 1160, Y: 640}},
				ElitePosts: []FieldPoint{{X: 960, Y: 1120}},
				Lore:       []FieldLoreObject{{Key: "varnhold_chronicle", At: FieldPoint{X: 960, Y: 880}}},
			},
			{
				Name: "armoury", Kind: CastleCellRoom, X: 1520, Y: 320, W: 480, H: 760,
				Posts:      []FieldPoint{{X: 1640, Y: 560}},
				ElitePosts: []FieldPoint{{X: 1880, Y: 880}},
				Chest:      &FieldPoint{X: 1600, Y: 1000},
				Lore:       []FieldLoreObject{{Key: "varnhold_bare_racks", At: FieldPoint{X: 1640, Y: 360}}},
				Decor: []CastleDecor{
					{Kind: "weapon_rack", At: FieldPoint{X: 1760, Y: 360}},
					{Kind: "armour_stand", At: FieldPoint{X: 1560, Y: 760}},
				},
			},
			{
				Name: "east gallery", Kind: CastleCellCorridor, X: 2000, Y: 520, W: 400, H: 1280,
				Route: []FieldPoint{{X: 2200, Y: 760}, {X: 2200, Y: 1600}},
				Furnishings: []FieldObstacle{
					{X: 2320, Y: 1100, W: 40, H: 40, Dressing: components.WallDressingArmourStand},
				},
				Decor: []CastleDecor{
					{Kind: "banner", At: FieldPoint{X: 2040, Y: 960}},
					{Kind: "painting", At: FieldPoint{X: 2040, Y: 1320}},
				},
			},
			{
				Name: "strongroom", Kind: CastleCellRoom, X: 1520, Y: 1080, W: 480, H: 400,
				Posts: []FieldPoint{{X: 1760, Y: 1240}},
				Chest: &FieldPoint{X: 1600, Y: 1160},
			},
			{
				Name: "south-west stair hall", Kind: CastleCellStairHall, X: 0, Y: 1280, W: 400, H: 520, Stair: &southWest,
				Decor: []CastleDecor{{Kind: "lantern", At: FieldPoint{X: 40, Y: 1640}}},
			},
			{
				Name: "south gallery", Kind: CastleCellCorridor, X: 400, Y: 1480, W: 1600, H: 320,
				Posts: []FieldPoint{{X: 900, Y: 1640}, {X: 1400, Y: 1640}},
				Decor: []CastleDecor{
					{Kind: "portrait", At: FieldPoint{X: 640, Y: 1520}},
					{Kind: "lantern", At: FieldPoint{X: 1240, Y: 1520}},
				},
			},
		},
		Doors: []CastleDoor{
			{A: "north-east stair hall", B: "north gallery", At: FieldPoint{X: 2000, Y: 160}},
			{A: "north-east stair hall", B: "east gallery", At: FieldPoint{X: 2200, Y: 520}},
			{A: "north gallery", B: "library", At: FieldPoint{X: 950, Y: 320}},
			{A: "north gallery", B: "west gallery", At: FieldPoint{X: 200, Y: 320}},
			{A: "library", B: "west gallery", At: FieldPoint{X: 400, Y: 900}},
			{A: "library", B: "south gallery", At: FieldPoint{X: 950, Y: 1480}},
			{A: "armoury", B: "east gallery", At: FieldPoint{X: 2000, Y: 700}},
			{A: "strongroom", B: "south gallery", At: FieldPoint{X: 1750, Y: 1480}},
			{A: "east gallery", B: "south gallery", At: FieldPoint{X: 2000, Y: 1640}},
			{A: "south gallery", B: "south-west stair hall", At: FieldPoint{X: 400, Y: 1640}},
		},
	}
}

/**
* VarnholdQuarters is the third floor: the royal bedchamber and the solar
* under the north corridor, the wardrobe, the study and the nursery south of
* the central corridor, a sealed closet beside the north-east stair hall, and
* the south-west stair hall in the far corner, the way up from the Galleries
* (§F R30). Levels 17–18, every other number the Great Hall's (R32).
*
* Its south-west stair goes down to the Galleries and its north-east stair up
* to the Keep, each landing on the other floor's stair (§A R4, §F R27). The
* stair down stays its first gate. Its reachability origin is the down-stair
* landing, where a body that came up rises (§A R5, §B R14).
**/
func VarnholdQuarters() FieldPlace {
	return FieldPlace{
		ID:     FieldVarnholdQuarters,
		Width:  VarnholdFloorWidth,
		Height: VarnholdFloorHeight,
		Layout: castleFloorLayout{name: "the Royal Quarters", plan: varnholdQuartersPlan},
		Gates: []FieldGate{
			{At: varnholdSouthWestStair, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldVarnholdGalleries), Arrival: varnholdSouthWestLanding},
			{At: varnholdNorthEastStair, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldVarnholdKeep), Arrival: varnholdNorthEastLanding},
		},
		Origin: varnholdSouthWestLanding,

		Creatures:  []FieldCreature{{Archetype: components.MonsterArchetypeUndeadKnight}},
		MinLevel:   VarnholdQuartersMinLevel,
		MaxLevel:   VarnholdQuartersMaxLevel,
		StatFactor: FieldStatFactor,
		DropFactor: VarnholdDropFactor,

		RespawnDelay:   VarnholdRespawnDelay,
		ElitePrefixes:  VarnholdElitePrefixes,
		StandardElites: FieldEliteRolled,

		ChestRestockDelay: VarnholdChestRestockDelay,
	}
}

/**
* varnholdQuartersPlan is F3 as §F R30 lays it, fresh per call, tuned onto
* the 40 px grid (R10, R33; coordinator ruling, 2026-12-06): the wardrobe's
* east edge and the study's west edge at x 1 120, not 1 100. Every door
* stands where R30 puts it; the closet has none. Posts: two in the
* bedchamber (one elite), one in the solar, two in the study (one elite), one
* in the wardrobe and two in the nursery; none in either stair hall. Chests in
* the bedchamber, the wardrobe and the study. A knight patrols each of the
* north and central corridors (I-94CK3-12). The corridors and stair halls
* hang a little wall decor, sparse; the west corridor stands an armour stand
* and a bench and the south corridor a bench (§Change: Owner review
* 2026-12-06, OR8).
**/
func varnholdQuartersPlan() CastleFloorPlan {
	northEast, southWest := varnholdNorthEastStair, varnholdSouthWestStair
	return CastleFloorPlan{
		Width: VarnholdFloorWidth, Height: VarnholdFloorHeight,
		Cells: []CastleCell{
			{
				Name: "north corridor", Kind: CastleCellCorridor, X: 0, Y: 0, W: 2000, H: 240,
				Route: []FieldPoint{{X: 300, Y: 120}, {X: 1800, Y: 120}},
				Decor: []CastleDecor{
					{Kind: "painting", At: FieldPoint{X: 560, Y: 40}},
					{Kind: "banner", At: FieldPoint{X: 1240, Y: 40}},
				},
			},
			{
				Name: "north-east stair hall", Kind: CastleCellStairHall, X: 2000, Y: 0, W: 400, H: 520, Stair: &northEast,
				Decor: []CastleDecor{{Kind: "lantern", At: FieldPoint{X: 2040, Y: 400}}},
			},
			{
				Name: "west corridor", Kind: CastleCellCorridor, X: 0, Y: 240, W: 400, H: 1040,
				Furnishings: []FieldObstacle{
					{X: 320, Y: 400, W: 40, H: 40, Dressing: components.WallDressingArmourStand},
					{X: 40, Y: 1120, W: 20, H: 120, Dressing: components.WallDressingBench},
				},
				Decor: []CastleDecor{
					{Kind: "portrait", At: FieldPoint{X: 40, Y: 560}},
					{Kind: "lantern", At: FieldPoint{X: 40, Y: 1040}},
				},
			},
			{
				Name: "royal bedchamber", Kind: CastleCellRoom, X: 400, Y: 240, W: 1000, H: 520,
				Posts:      []FieldPoint{{X: 640, Y: 480}},
				ElitePosts: []FieldPoint{{X: 1120, Y: 560}},
				Chest:      &FieldPoint{X: 1320, Y: 320},
				Lore:       []FieldLoreObject{{Key: "varnhold_letters", At: FieldPoint{X: 880, Y: 360}}},
				Decor:      []CastleDecor{{Kind: "portrait", At: FieldPoint{X: 520, Y: 280}}},
			},
			{
				Name: "solar", Kind: CastleCellRoom, X: 1400, Y: 240, W: 600, H: 520,
				Posts: []FieldPoint{{X: 1640, Y: 520}},
				Decor: []CastleDecor{{Kind: "keep_window", At: FieldPoint{X: 1880, Y: 280}}},
			},
			{Name: "closet", Kind: CastleCellSealed, X: 2000, Y: 520, W: 400, H: 240},
			{
				Name: "central corridor", Kind: CastleCellCorridor, X: 400, Y: 760, W: 2000, H: 240,
				Route: []FieldPoint{{X: 600, Y: 880}, {X: 1500, Y: 880}, {X: 2200, Y: 880}},
				Decor: []CastleDecor{
					{Kind: "painting", At: FieldPoint{X: 1100, Y: 800}},
					{Kind: "wall_plaque", At: FieldPoint{X: 2240, Y: 800}},
				},
			},
			{
				Name: "wardrobe", Kind: CastleCellRoom, X: 400, Y: 1000, W: 720, H: 560,
				Posts: []FieldPoint{{X: 840, Y: 1280}},
				Chest: &FieldPoint{X: 480, Y: 1480},
				Decor: []CastleDecor{{Kind: "armour_stand", At: FieldPoint{X: 1040, Y: 1480}}},
			},
			{
				Name: "study", Kind: CastleCellRoom, X: 1120, Y: 1000, W: 680, H: 560,
				Posts:      []FieldPoint{{X: 1280, Y: 1240}},
				ElitePosts: []FieldPoint{{X: 1640, Y: 1320}},
				Chest:      &FieldPoint{X: 1720, Y: 1080},
				Lore:       []FieldLoreObject{{Key: "varnhold_war_map", At: FieldPoint{X: 1440, Y: 1280}}},
			},
			{
				Name: "nursery", Kind: CastleCellRoom, X: 1800, Y: 1000, W: 600, H: 560,
				Posts: []FieldPoint{{X: 1960, Y: 1320}, {X: 2240, Y: 1320}},
				Lore:  []FieldLoreObject{{Key: "varnhold_cradle", At: FieldPoint{X: 2300, Y: 1100}}},
			},
			{
				Name: "south-west stair hall", Kind: CastleCellStairHall, X: 0, Y: 1280, W: 400, H: 520, Stair: &southWest,
				Decor: []CastleDecor{{Kind: "lantern", At: FieldPoint{X: 40, Y: 1640}}},
			},
			{
				Name: "south corridor", Kind: CastleCellCorridor, X: 400, Y: 1560, W: 2000, H: 240,
				Furnishings: []FieldObstacle{
					{X: 1000, Y: 1740, W: 120, H: 20, Dressing: components.WallDressingBench},
				},
				Decor: []CastleDecor{
					{Kind: "banner", At: FieldPoint{X: 800, Y: 1600}},
					{Kind: "lantern", At: FieldPoint{X: 1960, Y: 1600}},
				},
			},
		},
		Doors: []CastleDoor{
			{A: "south-west stair hall", B: "south corridor", At: FieldPoint{X: 400, Y: 1680}},
			{A: "west corridor", B: "north corridor", At: FieldPoint{X: 200, Y: 240}},
			{A: "west corridor", B: "central corridor", At: FieldPoint{X: 400, Y: 880}},
			{A: "north corridor", B: "north-east stair hall", At: FieldPoint{X: 2000, Y: 120}},
			{A: "north corridor", B: "royal bedchamber", At: FieldPoint{X: 900, Y: 240}},
			{A: "north corridor", B: "solar", At: FieldPoint{X: 1700, Y: 240}},
			{A: "central corridor", B: "royal bedchamber", At: FieldPoint{X: 700, Y: 760}},
			{A: "central corridor", B: "solar", At: FieldPoint{X: 1700, Y: 760}},
			{A: "central corridor", B: "wardrobe", At: FieldPoint{X: 750, Y: 1000}},
			{A: "central corridor", B: "study", At: FieldPoint{X: 1450, Y: 1000}},
			{A: "central corridor", B: "nursery", At: FieldPoint{X: 2100, Y: 1000}},
			{A: "south corridor", B: "study", At: FieldPoint{X: 1450, Y: 1560}},
		},
	}
}

/**
* VarnholdKeep is the fourth and top floor: the throne room in the middle
* under its two rows of pillars, the throne against its south wall, the north
* corridor before its great doors, the west corridor and the east guardroom
* down its sides, and the north-east stair hall, the way up from the Royal
* Quarters (§F R31). Levels 18–19, every other number the Great Hall's (R32).
*
* Its north-east stair goes down to the Royal Quarters, landing on their
* stair up (§A R4, §F R27); the top floor has no way up. Its reachability
* origin is the down-stair landing (§B R14).
**/
func VarnholdKeep() FieldPlace {
	return FieldPlace{
		ID:     FieldVarnholdKeep,
		Width:  VarnholdFloorWidth,
		Height: VarnholdFloorHeight,
		Layout: castleFloorLayout{name: "the Keep", plan: varnholdKeepPlan},
		Gates: []FieldGate{
			{At: varnholdNorthEastStair, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldVarnholdQuarters), Arrival: varnholdNorthEastLanding},
		},
		Origin: varnholdNorthEastLanding,

		Creatures:  []FieldCreature{{Archetype: components.MonsterArchetypeUndeadKnight}},
		MinLevel:   VarnholdKeepMinLevel,
		MaxLevel:   VarnholdKeepMaxLevel,
		StatFactor: FieldStatFactor,
		DropFactor: VarnholdDropFactor,

		RespawnDelay:   VarnholdRespawnDelay,
		ElitePrefixes:  VarnholdElitePrefixes,
		StandardElites: FieldEliteRolled,

		ChestRestockDelay: VarnholdChestRestockDelay,
	}
}

// Sir Corvane's boss point, on the throne dais before the throne, and his
// chamber's centre, the throne room's middle (FS-94CK3 §H R39).
var (
	varnholdKeepBossPoint     = FieldPoint{X: 1200, Y: 1560}
	varnholdKeepChamberCentre = FieldPoint{X: 1200, Y: 1100}
)

/**
* varnholdKeepPlan is F4 as §F R31 lays it, fresh per call; its cells and
* doors already stand on the 40 px grid (R10), so nothing is tuned. Posts:
* two on the north corridor outside the great doors, two on the west
* corridor, two in the east guardroom (one elite) and the throne room's three
* guards, ordinary posts on the floor's respawn, untethered and no camp: two
* flanking the dais and the elite inside the great doors (§H R44, D14). None
* in the stair hall. The chest is the east guardroom's. Sir Corvane waits on
* the throne room's boss point before the throne, the room his chamber (§H
* R39). A knight patrols the north corridor (I-94CK3-12).
**/
func varnholdKeepPlan() CastleFloorPlan {
	stair := varnholdNorthEastStair
	chamber := varnholdKeepChamberCentre
	return CastleFloorPlan{
		Width: VarnholdFloorWidth, Height: VarnholdFloorHeight,
		Cells: []CastleCell{
			{
				Name: "north corridor", Kind: CastleCellCorridor, X: 0, Y: 0, W: 2000, H: 400,
				Posts: []FieldPoint{{X: 1040, Y: 300}, {X: 1360, Y: 300}},
				Route: []FieldPoint{{X: 300, Y: 200}, {X: 1700, Y: 200}},
				Lore:  []FieldLoreObject{{Key: "varnhold_plaque", At: FieldPoint{X: 1200, Y: 40}}},
				Decor: []CastleDecor{
					{Kind: "keep_window", At: FieldPoint{X: 600, Y: 40}},
					{Kind: "keep_window", At: FieldPoint{X: 1600, Y: 40}},
				},
			},
			{
				Name: "north-east stair hall", Kind: CastleCellStairHall, X: 2000, Y: 0, W: 400, H: 520, Stair: &stair,
				Decor: []CastleDecor{{Kind: "lantern", At: FieldPoint{X: 2040, Y: 320}}},
			},
			{
				Name: "west corridor", Kind: CastleCellCorridor, X: 0, Y: 400, W: 400, H: 1400,
				Posts: []FieldPoint{{X: 200, Y: 800}, {X: 200, Y: 1280}},
				Lore:  []FieldLoreObject{{Key: "varnhold_window", At: FieldPoint{X: 40, Y: 1040}}},
			},
			{
				Name: "throne room", Kind: CastleCellHall, X: 400, Y: 400, W: 1600, H: 1400,
				Pillars: []FieldPoint{
					{X: 700, Y: 700}, {X: 700, Y: 950}, {X: 700, Y: 1200}, {X: 700, Y: 1450},
					{X: 1700, Y: 700}, {X: 1700, Y: 950}, {X: 1700, Y: 1200}, {X: 1700, Y: 1450},
				},
				Furnishings: []FieldObstacle{
					{X: 1160, Y: 1680, W: 80, H: 60, Dressing: components.WallDressingThrone},
				},
				Posts:      []FieldPoint{{X: 1000, Y: 1500}, {X: 1400, Y: 1500}},
				ElitePosts: []FieldPoint{{X: 1200, Y: 520}},
				Lore:       []FieldLoreObject{{Key: "varnhold_oath_book", At: FieldPoint{X: 1300, Y: 1660}}},
				Decor: []CastleDecor{
					{Kind: "banner", At: FieldPoint{X: 1080, Y: 1760}},
					{Kind: "banner", At: FieldPoint{X: 1320, Y: 1760}},
				},
				Boss: &FieldBoss{
					At: varnholdKeepBossPoint, Creature: components.MonsterArchetypeKnightLord,
					Name: "Sir Corvane the Oathbound", Level: VarnholdBossLevel,
					Chamber: FieldChamber{Centre: &chamber, Radius: VarnholdBossChamberRadius},
				},
			},
			{
				Name: "east guardroom", Kind: CastleCellRoom, X: 2000, Y: 520, W: 400, H: 1280,
				Posts:      []FieldPoint{{X: 2200, Y: 920}},
				ElitePosts: []FieldPoint{{X: 2200, Y: 1360}},
				Chest:      &FieldPoint{X: 2320, Y: 1720},
				Decor: []CastleDecor{
					{Kind: "weapon_rack", At: FieldPoint{X: 2360, Y: 760}},
					{Kind: "armour_stand", At: FieldPoint{X: 2360, Y: 1160}},
				},
			},
		},
		Doors: []CastleDoor{
			{A: "north-east stair hall", B: "north corridor", At: FieldPoint{X: 2000, Y: 120}},
			{A: "north-east stair hall", B: "east guardroom", At: FieldPoint{X: 2200, Y: 520}},
			{A: "north corridor", B: "west corridor", At: FieldPoint{X: 200, Y: 400}},
			{A: "north corridor", B: "throne room", At: FieldPoint{X: 1200, Y: 400}},
			{A: "west corridor", B: "throne room", At: FieldPoint{X: 400, Y: 1600}},
			{A: "east guardroom", B: "throne room", At: FieldPoint{X: 2000, Y: 1600}},
		},
	}
}

// castleFloorLayout hands back a castle floor: its plan, fresh per call, as
// one stamp laid at the origin, so no channel shares the map data with
// another or with a caller. A plan whose walls cannot be derived is an error,
// and the pod fails to boot rather than serve the floor.
type castleFloorLayout struct {
	name string
	plan func() CastleFloorPlan
}

func (l castleFloorLayout) Layout() (FieldLayout, error) {
	stamp, err := l.plan().Stamp(l.name)
	if err != nil {
		return FieldLayout{}, err
	}
	return LayStamps([]PlacedStamp{{Stamp: stamp}}), nil
}
