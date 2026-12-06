package game

import (
	"errors"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
)

/**
* The Ashmar Sands' tombs (FS-RSRDG §B): interior worlds (ADR-0113), each
* level a fixed layout hand-laid from the tomb kit (field_stamps.go), entered
* by its mastaba's door in the Sands. Every level shares one frame, 1 800 ×
* 1 400, the mummy alone inside, a 0.75 drop factor and a 240 s respawn
* (tombLevel); each level adds only its own placements.
**/

// levelBand is a level's monster levels, inclusive: named, so a Min and a
// Max cannot trade places unseen (R10).
type levelBand struct{ Min, Max int }

// tombLevel is the frame every tomb level shares (R10, R15): its id, band,
// stamps, gates and way in are its own.
func tombLevel(id FieldID, band levelBand, stamps stampedLayout, gates []FieldGate, origin FieldPoint) FieldPlace {
	return FieldPlace{
		ID:     id,
		Width:  constants.TombMapWidth,
		Height: constants.TombMapHeight,
		Layout: stamps,
		Gates:  gates,
		Origin: origin,

		Creatures:  []FieldCreature{{Archetype: components.MonsterArchetypeMummy}},
		MinLevel:   band.Min,
		MaxLevel:   band.Max,
		StatFactor: FieldStatFactor,
		DropFactor: TombDropFactor,

		RespawnDelay:   TombRespawnDelay,
		ElitePrefixes:  TombElitePrefixes,
		StandardElites: FieldEliteRolled,

		ChestRestockDelay: TombChestRestockDelay,
	}
}

// tombStamper collects the errors of the kit's stamps as a level places
// them, so the level is one list and one joined error.
type tombStamper struct{ errs []error }

func (s *tombStamper) stamp(stamp FieldStamp, err error) FieldStamp {
	s.errs = append(s.errs, err)
	return stamp
}

func (s *tombStamper) err() error { return errors.Join(s.errs...) }

/**
* TombVeiledQueen is the Tomb of the Veiled Queen's one level, west in the
* Sands (R10–R17): the entrance hall south-west, a burial chamber north of it
* with two side chambers beyond, the middle and east burial chambers along
* the south, and the king's chamber north-east, where Sethra the Veiled lies
* with her court. The way from the hall to her passes the middle and east
* chambers. Levels 16–17 at the field stat factor, elites rolled on its
* awake points and always on its two elite points, named from the tombs'
* prefixes. Its reachability origin is the hall's arrival (R13).
**/
func TombVeiledQueen() FieldPlace {
	return tombLevel(FieldTombVeiledQueen, levelBand{Min: TombVeiledQueenMinLevel, Max: TombVeiledQueenMaxLevel}, tombVeiledQueenStamps,
		[]FieldGate{
			// paired with the Sands' west door, at the Veiled Queen's mastaba (§A R4)
			{At: EntranceHallDoor(tombVeiledQueenHall), Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldAshmarSands), Arrival: EntranceHallArrival(tombVeiledQueenHall)},
		},
		EntranceHallArrival(tombVeiledQueenHall))
}

// The Veiled Queen's rooms, each a stamp's origin: its floor's centre.
var (
	tombVeiledQueenHall  = FieldPoint{X: 260, Y: 1160}
	tombVeiledQueenKings = FieldPoint{X: 1360, Y: 340}
)

// placedBurial is a burial chamber as a level places it.
type placedBurial struct {
	At      FieldPoint
	Chamber BurialChamber
}

// tombVeiledQueenBurials are the level's three burial chambers: the west one
// off the hall's north door, then the middle and east ones on the way to the
// king, the jars in the east.
var tombVeiledQueenBurials = []placedBurial{
	{At: FieldPoint{X: 260, Y: 560}, Chamber: BurialChamber{
		Name: "west_chamber", Size: TombChamberSmall, Sarcophagi: 2,
		PersonalUrn: true, PersonalSarcophagus: true,
		Openings: []TombOpening{{Side: TombSouth}, {Side: TombNorth}, {Side: TombEast}},
	}},
	{At: FieldPoint{X: 850, Y: 1100}, Chamber: BurialChamber{
		Name: "middle_chamber", Size: TombChamberSmall, Sarcophagi: 3,
		PersonalUrn: true,
		Openings:    []TombOpening{{Side: TombWest}, {Side: TombEast}, {Side: TombNorth}},
	}},
	{At: FieldPoint{X: 1480, Y: 1080}, Chamber: BurialChamber{
		Name: "east_chamber", Size: TombChamberLarge, Sarcophagi: 3, JarsLore: "tomb_queen_jars",
		Openings: []TombOpening{{Side: TombWest, Along: 20}, {Side: TombNorth}},
	}},
}

/**
* tombVeiledQueenStamps is the level as placed stamps: its rooms, each
* corridor laid from one room's outer wall face to the next's, its awake
* points in corridors and at chamber mouths, its elite points at the east
* chamber's mouth to the king, every one more than TombArrivalExclusion from
* the hall's arrival. A stamp that cannot stand as asked is an error, and the
* pod fails to boot rather than serve the level.
**/
func tombVeiledQueenStamps() ([]PlacedStamp, error) {
	var kit tombStamper
	stamp := kit.stamp

	placed := []PlacedStamp{
		{Stamp: stamp(StampEntranceHall("tomb_queen_mural", TombOpening{Side: TombNorth}, TombOpening{Side: TombEast, Along: -60})), At: tombVeiledQueenHall},
		// north from the hall to the west chamber, and its two side chambers
		{Stamp: stamp(StampTombCorridor(TombNorth, 200)), At: FieldPoint{X: 260, Y: 960}},
		{Stamp: stamp(StampTombCorridor(TombNorth, 40)), At: FieldPoint{X: 260, Y: 360}},
		{Stamp: stamp(StampSideChamber(TombOpening{Side: TombSouth})), At: FieldPoint{X: 260, Y: 170}},
		{Stamp: stamp(StampTombCorridor(TombEast, 40)), At: FieldPoint{X: 510, Y: 560}},
		{Stamp: stamp(StampSideChamber(TombOpening{Side: TombWest}, TombOpening{Side: TombNorth})), At: FieldPoint{X: 720, Y: 560}},
		{Stamp: stamp(StampTombCorridor(TombNorth, 90)), At: FieldPoint{X: 720, Y: 410}},
		{Stamp: stamp(StampSideChamber(TombOpening{Side: TombSouth})), At: FieldPoint{X: 720, Y: 170}},
		// east from the hall along the south to the king
		{Stamp: stamp(StampTombCorridor(TombEast, 100)), At: FieldPoint{X: 500, Y: 1100}},
		{Stamp: stamp(StampCollapsedPassage(TombNorth, 160)), At: FieldPoint{X: 850, Y: 900}},
		{Stamp: stamp(StampTombCorridor(TombEast, 60)), At: FieldPoint{X: 1100, Y: 1100}},
		{Stamp: stamp(StampTombCorridor(TombNorth, 160)), At: FieldPoint{X: 1480, Y: 820}},
		{Stamp: stamp(StampKingsChamber(KingsChamber{
			Name: "kings_chamber",
			King: FieldBoss{
				Creature: components.MonsterArchetypeMummyKing, Name: "Sethra the Veiled",
				Level: TombKingLevel, RespawnDelay: TombKingRespawnDelay,
			},
			Sarcophagi: 4,
			Openings:   []TombOpening{{Side: TombSouth, Along: 120}},
		})), At: tombVeiledQueenKings},
		{Stamp: FieldStamp{Name: "posts", Piece: FieldLayout{
			SpawnPoints: []FieldPoint{
				{X: 260, Y: 430}, {X: 850, Y: 990}, {X: 1130, Y: 1100}, {X: 1480, Y: 740},
			},
			EliteSpawnPoints: []FieldPoint{{X: 1420, Y: 900}, {X: 1540, Y: 900}},
		}}},
	}
	placed = append(placed, burialStamps(&kit, tombVeiledQueenBurials)...)
	return placed, kit.err()
}

// burialStamps is a level's burial chambers as placed stamps.
func burialStamps(kit *tombStamper, burials []placedBurial) []PlacedStamp {
	placed := make([]PlacedStamp, 0, len(burials))
	for _, burial := range burials {
		placed = append(placed, PlacedStamp{Stamp: kit.stamp(StampBurialChamber(burial.Chamber)), At: burial.At})
	}
	return placed
}

/**
* TombScribePriest1 is the Tomb of the Scribe-Priest's upper level, east in
* the Sands (R10–R17): the entrance hall south-east, a side chamber north of
* it, the south burial chamber west of the hall with a side chamber beyond,
* the north burial chamber above that with the scribe's alcove north of it,
* and the stair landing west, its stairs down to the lower level. The way
* from the hall to the stairs passes both burial chambers, its elite points
* in the last corridor. Levels 16–17. Its gates: the hall's door back to the
* Sands, then the stairs down, whose arrival, beside them on the landing, is
* where a body coming up is set down. Its reachability origin is the hall's
* arrival (R13).
**/
func TombScribePriest1() FieldPlace {
	return tombLevel(FieldTombScribePriest1, levelBand{Min: TombScribePriest1MinLevel, Max: TombScribePriest1MaxLevel}, tombScribePriest1Stamps,
		[]FieldGate{
			// paired with the Sands' east door, at the Scribe-Priest's mastaba (§A R4)
			{At: EntranceHallDoor(tombScribePriest1Hall), Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldAshmarSands), Arrival: EntranceHallArrival(tombScribePriest1Hall)},
			// the stairs down, paired with the lower landing's stairs up (R12)
			{At: StairLandingStairs(tombScribePriest1Landing), Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldTombScribePriest2), Arrival: StairLandingArrival(tombScribePriest1Landing)},
		},
		EntranceHallArrival(tombScribePriest1Hall))
}

// The upper level's way in and its stair landing, each a stamp's origin.
var (
	tombScribePriest1Hall    = FieldPoint{X: 1500, Y: 1180}
	tombScribePriest1Landing = FieldPoint{X: 290, Y: 560}
)

// tombScribePriest1Burials are the upper level's two burial chambers, both on
// the way from the hall to the stairs: the south one west of the hall, the
// north one above it.
var tombScribePriest1Burials = []placedBurial{
	{At: FieldPoint{X: 900, Y: 1180}, Chamber: BurialChamber{
		Name: "south_chamber", Size: TombChamberSmall, Sarcophagi: 3,
		PersonalUrn: true, PersonalSarcophagus: true,
		Openings: []TombOpening{{Side: TombEast}, {Side: TombWest}, {Side: TombNorth}},
	}},
	{At: FieldPoint{X: 900, Y: 560}, Chamber: BurialChamber{
		Name: "north_chamber", Size: TombChamberSmall, Sarcophagi: 4,
		PersonalUrn: true,
		Openings:    []TombOpening{{Side: TombSouth}, {Side: TombNorth}, {Side: TombWest}},
	}},
}

// tombScribePriest1Stamps is the upper level as placed stamps: its rooms
// joined wall face to wall face, the scribe's tablet in the alcove north of
// the north chamber, its awake points in corridors and at the north
// chamber's west mouth, its elite points in the corridor to the stairs.
func tombScribePriest1Stamps() ([]PlacedStamp, error) {
	var kit tombStamper
	stamp := kit.stamp

	placed := []PlacedStamp{
		{Stamp: stamp(StampEntranceHall("tomb_scribe_mural", TombOpening{Side: TombWest}, TombOpening{Side: TombNorth})), At: tombScribePriest1Hall},
		{Stamp: stamp(StampTombCorridor(TombNorth, 60)), At: FieldPoint{X: 1500, Y: 980}},
		{Stamp: stamp(StampSideChamber(TombOpening{Side: TombSouth})), At: FieldPoint{X: 1500, Y: 770}},
		// west from the hall to the south chamber, and the side chamber beyond
		{Stamp: stamp(StampTombCorridor(TombWest, 110)), At: FieldPoint{X: 1260, Y: 1180}},
		{Stamp: stamp(StampTombCorridor(TombWest, 100)), At: FieldPoint{X: 650, Y: 1180}},
		{Stamp: stamp(StampSideChamber(TombOpening{Side: TombEast})), At: FieldPoint{X: 380, Y: 1180}},
		// north to the north chamber, and the scribe's alcove above it
		{Stamp: stamp(StampTombCorridor(TombNorth, 220)), At: FieldPoint{X: 900, Y: 980}},
		{Stamp: stamp(StampTombCorridor(TombNorth, 60)), At: FieldPoint{X: 900, Y: 360}},
		{Stamp: stamp(StampSideChamber(TombOpening{Side: TombSouth})), At: FieldPoint{X: 900, Y: 150}},
		{Stamp: StampTombLore("tomb_scribe_tablet"), At: FieldPoint{X: 830, Y: 100}},
		// west to the stairs down
		{Stamp: stamp(StampTombCorridor(TombWest, 170)), At: FieldPoint{X: 650, Y: 560}},
		{Stamp: stamp(StampStairLanding(TombOpening{Side: TombEast})), At: tombScribePriest1Landing},
		{Stamp: FieldStamp{Name: "posts", Piece: FieldLayout{
			SpawnPoints: []FieldPoint{
				{X: 900, Y: 900}, {X: 600, Y: 1180}, {X: 900, Y: 330}, {X: 720, Y: 560},
			},
			EliteSpawnPoints: []FieldPoint{{X: 560, Y: 520}, {X: 560, Y: 600}},
		}}},
	}
	placed = append(placed, burialStamps(&kit, tombScribePriest1Burials)...)
	return placed, kit.err()
}

/**
* TombScribePriest2 is the Tomb of the Scribe-Priest's lower level (R10–R17):
* the stair landing south-west, its stairs back up; the south burial chamber
* east of it, then the east burial chamber, then north up the last corridor,
* past the warning on its wall, to the king's chamber north-east, where
* Ombrel the Scribe-Priest lies with his court. Two side chambers north of
* the south chamber; the west burial chamber north of the landing with the
* ink alcove beyond. Levels 17–18. Its one gate the stairs up, arriving on
* the landing: its way in, where a body fallen here rises, and its
* reachability origin (R12, R13).
**/
func TombScribePriest2() FieldPlace {
	return tombLevel(FieldTombScribePriest2, levelBand{Min: TombScribePriest2MinLevel, Max: TombScribePriest2MaxLevel}, tombScribePriest2Stamps,
		[]FieldGate{
			// the stairs up, paired with the upper level's stairs down (R12)
			{At: StairLandingStairs(tombScribePriest2Landing), Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldTombScribePriest1), Arrival: StairLandingArrival(tombScribePriest2Landing)},
		},
		StairLandingArrival(tombScribePriest2Landing))
}

// The lower level's way in, its stair landing, and its king's chamber, each a
// stamp's origin.
var (
	tombScribePriest2Landing = FieldPoint{X: 260, Y: 1180}
	tombScribePriest2Kings   = FieldPoint{X: 1340, Y: 360}
)

// tombScribePriest2Burials are the lower level's three burial chambers: the
// south and east ones on the way from the landing to the king, the west one
// off the landing.
var tombScribePriest2Burials = []placedBurial{
	{At: FieldPoint{X: 850, Y: 1180}, Chamber: BurialChamber{
		Name: "south_chamber", Size: TombChamberSmall, Sarcophagi: 3,
		PersonalUrn: true,
		Openings:    []TombOpening{{Side: TombWest}, {Side: TombEast}, {Side: TombNorth, Along: -100}},
	}},
	{At: FieldPoint{X: 1480, Y: 1120}, Chamber: BurialChamber{
		Name: "east_chamber", Size: TombChamberLarge, Sarcophagi: 3,
		PersonalUrn: true, PersonalSarcophagus: true,
		Openings: []TombOpening{{Side: TombWest, Along: 60}, {Side: TombNorth}},
	}},
	{At: FieldPoint{X: 260, Y: 750}, Chamber: BurialChamber{
		Name: "west_chamber", Size: TombChamberSmall, Sarcophagi: 2,
		Openings: []TombOpening{{Side: TombSouth}, {Side: TombNorth}},
	}},
}

// tombScribePriest2Stamps is the lower level as placed stamps: its rooms
// joined wall face to wall face, the ink bowl in the alcove past the west
// chamber, the warning on the last corridor's wall by the king's chamber,
// its awake points in corridors and at the east chamber's north mouth, its
// elite points in the corridor to the king.
func tombScribePriest2Stamps() ([]PlacedStamp, error) {
	var kit tombStamper
	stamp := kit.stamp

	placed := []PlacedStamp{
		{Stamp: stamp(StampStairLanding(TombOpening{Side: TombEast}, TombOpening{Side: TombNorth})), At: tombScribePriest2Landing},
		// east from the landing past the south and east chambers, north to the king
		{Stamp: stamp(StampTombCorridor(TombEast, 150)), At: FieldPoint{X: 450, Y: 1180}},
		{Stamp: stamp(StampTombCorridor(TombEast, 60)), At: FieldPoint{X: 1100, Y: 1180}},
		{Stamp: stamp(StampTombCorridor(TombNorth, 180)), At: FieldPoint{X: 1480, Y: 860}},
		{Stamp: StampTombLore("tomb_scribe_warning", FieldDressing{At: FieldPoint{X: 30}, Look: FieldDressingGlyphPanel}), At: FieldPoint{X: 1520, Y: 715}},
		{Stamp: stamp(StampKingsChamber(KingsChamber{
			Name: "kings_chamber",
			King: FieldBoss{
				Creature: components.MonsterArchetypeMummyKing, Name: "Ombrel the Scribe-Priest",
				Level: TombKingLevel, RespawnDelay: TombKingRespawnDelay,
			},
			Sarcophagi: 5,
			Openings:   []TombOpening{{Side: TombSouth, Along: 140}},
		})), At: tombScribePriest2Kings},
		// north of the south chamber, two side chambers
		{Stamp: stamp(StampTombCorridor(TombNorth, 60)), At: FieldPoint{X: 750, Y: 980}},
		{Stamp: stamp(StampSideChamber(TombOpening{Side: TombSouth}, TombOpening{Side: TombNorth})), At: FieldPoint{X: 750, Y: 770}},
		{Stamp: stamp(StampTombCorridor(TombNorth, 60)), At: FieldPoint{X: 750, Y: 620}},
		{Stamp: stamp(StampSideChamber(TombOpening{Side: TombSouth})), At: FieldPoint{X: 750, Y: 410}},
		// north of the landing, the west chamber and the ink alcove
		{Stamp: stamp(StampTombCorridor(TombNorth, 60)), At: FieldPoint{X: 260, Y: 1010}},
		{Stamp: stamp(StampTombCorridor(TombNorth, 60)), At: FieldPoint{X: 260, Y: 550}},
		{Stamp: stamp(StampSideChamber(TombOpening{Side: TombSouth})), At: FieldPoint{X: 260, Y: 340}},
		{Stamp: StampTombLore("tomb_scribe_ink"), At: FieldPoint{X: 190, Y: 290}},
		{Stamp: FieldStamp{Name: "posts", Piece: FieldLayout{
			SpawnPoints: []FieldPoint{
				{X: 1130, Y: 1180}, {X: 750, Y: 950}, {X: 260, Y: 520}, {X: 1480, Y: 940},
			},
			EliteSpawnPoints: []FieldPoint{{X: 1445, Y: 800}, {X: 1515, Y: 800}},
		}}},
	}
	placed = append(placed, burialStamps(&kit, tombScribePriest2Burials)...)
	return placed, kit.err()
}

/**
* TombNineKings1 is the Tomb of the Nine Kings' upper level, far south in the
* Sands (R10–R17): the entrance hall south-middle, its relief of the nine
* thrones on the north wall, and north of it the passage someone brought
* down, its rubble read; so the way runs west instead, to the south burial
* chamber, north to the north burial chamber, then east past a side chamber
* to the stair landing, its stairs down to the lower level. Side chambers
* east of the hall and north of the middle one. Its elite points hold the
* last corridor to the stairs. Levels 18–19. Its gates: the hall's door back
* to the Sands, then the stairs down, whose arrival, beside them on the
* landing, is where a body coming up is set down. Its reachability origin is
* the hall's arrival (R13).
**/
func TombNineKings1() FieldPlace {
	return tombLevel(FieldTombNineKings1, levelBand{Min: TombNineKings1MinLevel, Max: TombNineKings1MaxLevel}, tombNineKings1Stamps,
		[]FieldGate{
			// paired with the Sands' far south door, at the Nine Kings' mastaba (§A R4)
			{At: EntranceHallDoor(tombNineKings1Hall), Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldAshmarSands), Arrival: EntranceHallArrival(tombNineKings1Hall)},
			// the stairs down, paired with the lower landing's stairs up (R12)
			{At: StairLandingStairs(tombNineKings1Landing), Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldTombNineKings2), Arrival: StairLandingArrival(tombNineKings1Landing)},
		},
		EntranceHallArrival(tombNineKings1Hall))
}

// The upper level's way in and its stair landing, each a stamp's origin.
var (
	tombNineKings1Hall    = FieldPoint{X: 900, Y: 1180}
	tombNineKings1Landing = FieldPoint{X: 1500, Y: 580}
)

// tombNineKings1Burials are the upper level's two burial chambers, both on
// the way from the hall to the stairs: the south one west of the hall, the
// large north one above it.
var tombNineKings1Burials = []placedBurial{
	{At: FieldPoint{X: 340, Y: 1180}, Chamber: BurialChamber{
		Name: "south_chamber", Size: TombChamberSmall, Sarcophagi: 3,
		PersonalUrn: true, PersonalSarcophagus: true,
		Openings: []TombOpening{{Side: TombEast}, {Side: TombNorth}},
	}},
	{At: FieldPoint{X: 340, Y: 580}, Chamber: BurialChamber{
		Name: "north_chamber", Size: TombChamberLarge, Sarcophagi: 4,
		PersonalUrn: true,
		Openings:    []TombOpening{{Side: TombSouth}, {Side: TombEast}},
	}},
}

// tombNineKings1Stamps is the upper level as placed stamps: its rooms joined
// wall face to wall face, the collapse read before its rubble, its awake
// points in corridors and side chambers, its elite points in the corridor to
// the stairs.
func tombNineKings1Stamps() ([]PlacedStamp, error) {
	var kit tombStamper
	stamp := kit.stamp

	placed := []PlacedStamp{
		{Stamp: stamp(StampEntranceHall("tomb_nine_thrones", TombOpening{Side: TombWest}, TombOpening{Side: TombNorth}, TombOpening{Side: TombEast})), At: tombNineKings1Hall},
		// north of the hall, the way brought down on purpose
		{Stamp: stamp(StampCollapsedPassage(TombNorth, 160)), At: FieldPoint{X: 900, Y: 980}},
		{Stamp: StampTombLore("tomb_nine_collapse"), At: FieldPoint{X: 900, Y: 910}},
		// east of the hall, a side chamber
		{Stamp: stamp(StampTombCorridor(TombEast, 90)), At: FieldPoint{X: 1140, Y: 1180}},
		{Stamp: stamp(StampSideChamber(TombOpening{Side: TombWest})), At: FieldPoint{X: 1400, Y: 1180}},
		// west to the south chamber, north to the north chamber
		{Stamp: stamp(StampTombCorridor(TombWest, 70)), At: FieldPoint{X: 660, Y: 1180}},
		{Stamp: stamp(StampTombCorridor(TombNorth, 140)), At: FieldPoint{X: 340, Y: 980}},
		// east past the middle side chamber, the one north of it, to the stairs down
		{Stamp: stamp(StampTombCorridor(TombEast, 155)), At: FieldPoint{X: 660, Y: 580}},
		{Stamp: stamp(StampSideChamber(TombOpening{Side: TombWest}, TombOpening{Side: TombEast}, TombOpening{Side: TombNorth})), At: FieldPoint{X: 985, Y: 580}},
		{Stamp: stamp(StampTombCorridor(TombNorth, 80)), At: FieldPoint{X: 985, Y: 430}},
		{Stamp: stamp(StampSideChamber(TombOpening{Side: TombSouth})), At: FieldPoint{X: 985, Y: 200}},
		{Stamp: stamp(StampTombCorridor(TombEast, 155)), At: FieldPoint{X: 1155, Y: 580}},
		{Stamp: stamp(StampStairLanding(TombOpening{Side: TombWest})), At: tombNineKings1Landing},
		{Stamp: FieldStamp{Name: "posts", Piece: FieldLayout{
			SpawnPoints: []FieldPoint{
				{X: 340, Y: 910}, {X: 740, Y: 580}, {X: 985, Y: 390}, {X: 1350, Y: 1200},
			},
			EliteSpawnPoints: []FieldPoint{{X: 1230, Y: 545}, {X: 1230, Y: 615}},
		}}},
	}
	placed = append(placed, burialStamps(&kit, tombNineKings1Burials)...)
	return placed, kit.err()
}

/**
* TombNineKings2 is the Tomb of the Nine Kings' lower level (R10–R17): the
* stair landing north-west, its stairs back up, a side chamber below it; east
* to the north burial chamber, a side chamber beyond it; south down the
* corridor, past the oath on its wall, to the south-east burial chamber, a
* side chamber beyond that; then west, past the elite points, into the king's
* chamber south-west, where Hakar, First of the Nine, lies with his court,
* the stele of his dais before him. Levels 18–19. Its one gate the stairs up,
* arriving on the landing: its way in, where a body fallen here rises, and
* its reachability origin (R12, R13).
**/
func TombNineKings2() FieldPlace {
	return tombLevel(FieldTombNineKings2, levelBand{Min: TombNineKings2MinLevel, Max: TombNineKings2MaxLevel}, tombNineKings2Stamps,
		[]FieldGate{
			// the stairs up, paired with the upper level's stairs down (R12)
			{At: StairLandingStairs(tombNineKings2Landing), Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldTombNineKings1), Arrival: StairLandingArrival(tombNineKings2Landing)},
		},
		StairLandingArrival(tombNineKings2Landing))
}

// The lower level's way in, its stair landing, and its king's chamber, each a
// stamp's origin.
var (
	tombNineKings2Landing = FieldPoint{X: 300, Y: 200}
	tombNineKings2Kings   = FieldPoint{X: 430, Y: 1050}
)

// tombNineKings2Burials are the lower level's two burial chambers, both on
// the way from the landing to the king: the large north one, then the
// south-east one.
var tombNineKings2Burials = []placedBurial{
	{At: FieldPoint{X: 1100, Y: 340}, Chamber: BurialChamber{
		Name: "north_chamber", Size: TombChamberLarge, Sarcophagi: 4,
		PersonalUrn: true, PersonalSarcophagus: true,
		Openings: []TombOpening{{Side: TombWest, Along: -140}, {Side: TombSouth}, {Side: TombEast}},
	}},
	{At: FieldPoint{X: 1180, Y: 1050}, Chamber: BurialChamber{
		Name: "south_chamber", Size: TombChamberSmall, Sarcophagi: 3,
		PersonalUrn: true,
		Openings:    []TombOpening{{Side: TombNorth, Along: -80}, {Side: TombWest}, {Side: TombEast}},
	}},
}

// tombNineKings2Stamps is the lower level as placed stamps: its rooms joined
// wall face to wall face, the oath on the south corridor's wall, the dais
// stele before Hakar, its awake points in corridors, a side chamber and the
// south chamber's mouth, its elite points in the corridor to the king.
func tombNineKings2Stamps() ([]PlacedStamp, error) {
	var kit tombStamper
	stamp := kit.stamp

	placed := []PlacedStamp{
		{Stamp: stamp(StampStairLanding(TombOpening{Side: TombEast}, TombOpening{Side: TombSouth})), At: tombNineKings2Landing},
		{Stamp: stamp(StampTombCorridor(TombSouth, 20)), At: FieldPoint{X: 300, Y: 370}},
		{Stamp: stamp(StampSideChamber(TombOpening{Side: TombNorth})), At: FieldPoint{X: 300, Y: 540}},
		// east from the landing to the north chamber, and the side chamber beyond
		{Stamp: stamp(StampTombCorridor(TombEast, 290)), At: FieldPoint{X: 490, Y: 200}},
		{Stamp: stamp(StampTombCorridor(TombEast, 30)), At: FieldPoint{X: 1420, Y: 340}},
		{Stamp: stamp(StampSideChamber(TombOpening{Side: TombWest})), At: FieldPoint{X: 1620, Y: 340}},
		// south to the south chamber, past the oath, and the side chamber beyond
		{Stamp: stamp(StampTombCorridor(TombSouth, 250)), At: FieldPoint{X: 1100, Y: 600}},
		{Stamp: StampTombLore("tomb_nine_oath", FieldDressing{At: FieldPoint{X: 30}, Look: FieldDressingGlyphPanel}), At: FieldPoint{X: 1140, Y: 720}},
		{Stamp: stamp(StampTombCorridor(TombEast, 25)), At: FieldPoint{X: 1430, Y: 1050}},
		{Stamp: stamp(StampSideChamber(TombOpening{Side: TombWest})), At: FieldPoint{X: 1625, Y: 1050}},
		// west to the king
		{Stamp: stamp(StampTombCorridor(TombWest, 100)), At: FieldPoint{X: 930, Y: 1050}},
		{Stamp: stamp(StampKingsChamber(KingsChamber{
			Name: "kings_chamber",
			King: FieldBoss{
				Creature: components.MonsterArchetypeMummyKing, Name: "Hakar, First of the Nine",
				Level: TombKingLevel, RespawnDelay: TombKingRespawnDelay,
			},
			Sarcophagi: 5,
			Openings:   []TombOpening{{Side: TombEast}},
		})), At: tombNineKings2Kings},
		{Stamp: StampTombLore("tomb_nine_dais"), At: FieldPoint{X: 360, Y: 890}},
		{Stamp: FieldStamp{Name: "posts", Piece: FieldLayout{
			SpawnPoints: []FieldPoint{
				{X: 720, Y: 200}, {X: 1100, Y: 680}, {X: 1000, Y: 1050}, {X: 1560, Y: 380},
			},
			EliteSpawnPoints: []FieldPoint{{X: 880, Y: 1015}, {X: 880, Y: 1085}},
		}}},
	}
	placed = append(placed, burialStamps(&kit, tombNineKings2Burials)...)
	return placed, kit.err()
}

// stampedLayout hands back a hand-laid map from its stamps, laid fresh on
// every call, so no channel shares the map data with another or with a
// caller; a stamp that cannot stand as asked is the error the pod fails to
// boot on. castleFloorLayout's pattern, for a map that is placed stamps
// rather than one plan.
type stampedLayout func() ([]PlacedStamp, error)

func (l stampedLayout) Layout() (FieldLayout, error) {
	placed, err := l()
	if err != nil {
		return FieldLayout{}, err
	}
	return LayStamps(placed), nil
}
