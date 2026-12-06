package game

import (
	"math"
	"slices"
	"strings"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-RSRDG §B R10–R17, §A R4, §D R24, R25, §H.2. I-RSRDG-6, -7, -8.

// The Veiled Queen's one level: 1800 × 1400, levels 16–17 at the field stat
// factor, a 0.75 drop factor and a 240 s respawn, elites rolled and named
// from the tombs' list, the mummy alone its table, containers restocking at
// 600 s; its one gate the hall's door back to the Sands, arriving at the
// Veiled Queen's mastaba, and its reachability origin the hall's arrival.
// R10, R12, R13, R15.
func TestTombVeiledQueen_IsTheQueensOneLevel(t *testing.T) {
	tomb := TombVeiledQueen()

	assert.Equal(t, FieldID("tomb_veiled_queen"), tomb.ID, "the id the client and the wire use")
	assert.Equal(t, constants.TombMapWidth, tomb.Width)
	assert.Equal(t, constants.TombMapHeight, tomb.Height)
	assert.Equal(t, 1800.0, tomb.Width)
	assert.Equal(t, 1400.0, tomb.Height)

	assert.Equal(t, 16, tomb.MinLevel)
	assert.Equal(t, 17, tomb.MaxLevel)
	assert.Equal(t, FieldStatFactor, tomb.StatFactor)
	assert.Equal(t, 0.75, tomb.DropFactor)
	assert.Equal(t, 240.0, tomb.RespawnDelay)
	assert.Equal(t, 600.0, tomb.ChestRestockDelay)
	assert.Equal(t, FieldEliteRolled, tomb.StandardElites)
	assert.Equal(t, []string{"Gilded", "Ancient", "Hollow-eyed"}, tomb.ElitePrefixes)
	assert.Equal(t, []FieldCreature{{Archetype: components.MonsterArchetypeMummy}}, tomb.Creatures, "the mummy only (R14)")
	assert.Empty(t, tomb.EliteCreatures, "its elite points roll the same table")

	assert.Empty(t, tomb.HubGate, "never entered from the hub")
	hall := tombVeiledQueenHall
	assert.Equal(t, []FieldGate{{
		At: EntranceHallDoor(hall), Range: constants.FieldEntranceRange,
		Destination: FieldGateTo(FieldAshmarSands), Arrival: EntranceHallArrival(hall),
	}}, tomb.Gates, "the hall's door back to the Sands")
	assert.Equal(t, EntranceHallArrival(hall), tomb.Origin, "reached from the hall's arrival (R13)")
	assert.Equal(t, tomb.Origin, tomb.homeArrival())
}

// twoLevelTomb is a tomb of two levels joined by stairs as its tests read
// it: its levels, each one's id and band (R10), the upper's hall and landing, the
// lower's landing, and the Sands' door that leads to it (§A R4).
type twoLevelTomb struct {
	name                    string
	upper, lower            func() FieldPlace
	upperID, lowerID        FieldID
	upperBand, lowerBand    [2]int
	hall, upperLanding      FieldPoint
	lowerLanding, sandsDoor FieldPoint
}

// twoLevelTombs are the Sands' two tombs of two levels: the Scribe-Priest's
// through the east door, the Nine Kings' through the far south door.
var twoLevelTombs = []twoLevelTomb{
	{
		name: "scribe_priest", upper: TombScribePriest1, lower: TombScribePriest2,
		upperID: "tomb_scribe_priest_1", lowerID: "tomb_scribe_priest_2",
		upperBand: [2]int{16, 17}, lowerBand: [2]int{17, 18},
		hall: tombScribePriest1Hall, upperLanding: tombScribePriest1Landing,
		lowerLanding: tombScribePriest2Landing, sandsDoor: ashmarSandsTombs[1].Door,
	},
	{
		name: "nine_kings", upper: TombNineKings1, lower: TombNineKings2,
		upperID: "tomb_nine_kings_1", lowerID: "tomb_nine_kings_2",
		upperBand: [2]int{18, 19}, lowerBand: [2]int{18, 19},
		hall: tombNineKings1Hall, upperLanding: tombNineKings1Landing,
		lowerLanding: tombNineKings2Landing, sandsDoor: ashmarSandsTombs[2].Door,
	},
}

// Each two-level tomb shares the Veiled Queen's frame, its levels in their
// bands. The upper's gates: the hall's door back to the Sands, arriving in
// the hall, its way in; then the stairs down, arriving beside them on the
// landing. The lower's one gate: the stairs up, arriving on its landing, its
// way in. Neither is entered from the hub. R10, R12, R13.
func TestTwoLevelTombs_AreJoinedByStairs(t *testing.T) {
	frame := TombVeiledQueen()
	for _, tc := range twoLevelTombs {
		t.Run(tc.name, func(t *testing.T) {
			upper, lower := tc.upper(), tc.lower()
			for _, level := range []struct {
				place FieldPlace
				id    FieldID
				band  [2]int
			}{{upper, tc.upperID, tc.upperBand}, {lower, tc.lowerID, tc.lowerBand}} {
				tomb := level.place
				assert.Equal(t, level.id, tomb.ID, "the id the client and the wire use")
				assert.Equal(t, level.band, [2]int{tomb.MinLevel, tomb.MaxLevel}, "%s: its band", tomb.ID)
				assert.Empty(t, tomb.HubGate, "never entered from the hub")
				assert.Equal(t, tomb.Origin, tomb.homeArrival(), "%s: reached from its way in (R13)", tomb.ID)

				assert.Equal(t, []float64{frame.Width, frame.Height}, []float64{tomb.Width, tomb.Height}, "%s: the tombs' frame", tomb.ID)
				assert.Equal(t, frame.Creatures, tomb.Creatures, "%s: the mummy only", tomb.ID)
				assert.Equal(t, []float64{frame.StatFactor, frame.DropFactor, frame.RespawnDelay, frame.ChestRestockDelay},
					[]float64{tomb.StatFactor, tomb.DropFactor, tomb.RespawnDelay, tomb.ChestRestockDelay}, "%s: factors, respawn, restock", tomb.ID)
				assert.Equal(t, frame.StandardElites, tomb.StandardElites)
				assert.Equal(t, frame.ElitePrefixes, tomb.ElitePrefixes)
			}

			assert.Equal(t, []FieldGate{
				{At: EntranceHallDoor(tc.hall), Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldAshmarSands), Arrival: EntranceHallArrival(tc.hall)},
				{At: StairLandingStairs(tc.upperLanding), Range: constants.FieldEntranceRange, Destination: FieldGateTo(lower.ID), Arrival: StairLandingArrival(tc.upperLanding)},
			}, upper.Gates, "the hall's door, then the stairs down")
			assert.Equal(t, EntranceHallArrival(tc.hall), upper.Origin)

			assert.Equal(t, []FieldGate{
				{At: StairLandingStairs(tc.lowerLanding), Range: constants.FieldEntranceRange, Destination: FieldGateTo(upper.ID), Arrival: StairLandingArrival(tc.lowerLanding)},
			}, lower.Gates, "the stairs up")
			assert.Equal(t, StairLandingArrival(tc.lowerLanding), lower.Origin)
		})
	}
}

// The Nine Kings' upper level holds a collapsed passage, and its lore
// object tomb_nine_collapse is read before that passage's rubble. R11, §H.2.
func TestTombNineKings1_TheCollapseIsReadAtItsRubble(t *testing.T) {
	passages := tombStampsNamed(t, tombNineKings1Stamps, "collapsed passage")
	require.Len(t, passages, 1)
	var rubble []box
	for _, o := range LayStamps(passages).Obstacles {
		if o.Dressing == components.WallDressingRubble {
			rubble = append(rubble, obstacleBox(o))
		}
	}
	require.Len(t, rubble, 1)

	layout := mustLayout(t, TombNineKings1())
	i := slices.IndexFunc(layout.LoreObjects, func(lore FieldLoreObject) bool { return lore.Key == "tomb_nine_collapse" })
	require.GreaterOrEqual(t, i, 0)
	at := layout.LoreObjects[i].At
	assert.LessOrEqual(t, rubble[0].distanceTo(at.X, at.Y), constants.DefaultInteractableRange, "read before the rubble")
}

// The stele of the king's dais, tomb_nine_dais, stands in Hakar's chamber,
// below; no king lies above. R16, §H.2.
func TestTombNineKings2_TheDaisSteleStandsInHakarsChamber(t *testing.T) {
	layout := mustLayout(t, TombNineKings2())
	require.Len(t, layout.Bosses, 1)
	i := slices.IndexFunc(layout.LoreObjects, func(lore FieldLoreObject) bool { return lore.Key == "tomb_nine_dais" })
	require.GreaterOrEqual(t, i, 0)
	assert.True(t, inKingsChamber(layout.Bosses[0], layout.LoreObjects[i].At), "the dais stele in his chamber")
	assert.Empty(t, mustLayout(t, TombNineKings1()).Bosses, "no king above")
}

// tombLevelCase is one tomb level as its tests read it: its place, its
// stamps, its burial chambers, its two lore keys (§H.2), the king it holds
// (none on a level without one) and where its way leads from its way in, its
// king or its stairs down (R11).
type tombLevelCase struct {
	place   func() FieldPlace
	stamps  stampedLayout
	burials []placedBurial
	lore    []string
	king    string
	goal    func(FieldLayout) FieldPoint
}

// kingsPoint is a king's level's goal: its king's point.
func kingsPoint(layout FieldLayout) FieldPoint { return layout.Bosses[0].At }

// tombLevelCases are every tomb level this pod builds.
var tombLevelCases = []tombLevelCase{
	{
		place: TombVeiledQueen, stamps: tombVeiledQueenStamps, burials: tombVeiledQueenBurials,
		lore: []string{"tomb_queen_mural", "tomb_queen_jars"}, king: "Sethra the Veiled", goal: kingsPoint,
	},
	{
		place: TombScribePriest1, stamps: tombScribePriest1Stamps, burials: tombScribePriest1Burials,
		lore: []string{"tomb_scribe_mural", "tomb_scribe_tablet"},
		goal: func(FieldLayout) FieldPoint { return StairLandingStairs(tombScribePriest1Landing) },
	},
	{
		place: TombScribePriest2, stamps: tombScribePriest2Stamps, burials: tombScribePriest2Burials,
		lore: []string{"tomb_scribe_ink", "tomb_scribe_warning"}, king: "Ombrel the Scribe-Priest", goal: kingsPoint,
	},
	{
		place: TombNineKings1, stamps: tombNineKings1Stamps, burials: tombNineKings1Burials,
		lore: []string{"tomb_nine_thrones", "tomb_nine_collapse"},
		goal: func(FieldLayout) FieldPoint { return StairLandingStairs(tombNineKings1Landing) },
	},
	{
		place: TombNineKings2, stamps: tombNineKings2Stamps, burials: tombNineKings2Burials,
		lore: []string{"tomb_nine_oath", "tomb_nine_dais"}, king: "Hakar, First of the Nine", goal: kingsPoint,
	},
}

// forEachTombLevel runs test on every tomb level, named by its field id.
func forEachTombLevel(t *testing.T, test func(t *testing.T, level tombLevelCase)) {
	for _, level := range tombLevelCases {
		t.Run(string(level.place().ID), func(t *testing.T) { test(t, level) })
	}
}

// Fixed and laid from the tomb kit: two calls lay the same map, every entry
// from a placed stamp, and a caller changes nothing through what it was
// handed. R11.
func TestTombLevels_AreLaidFromTheKit(t *testing.T) {
	forEachTombLevel(t, func(t *testing.T, level tombLevelCase) {
		placed, err := level.stamps()
		require.NoError(t, err, "every stamp of the level builds")
		first := mustLayout(t, level.place())
		assert.Equal(t, LayStamps(placed), first, "every entry comes from a placed stamp")
		assert.Equal(t, first, mustLayout(t, level.place()), "two calls lay the same map")
		assert.Empty(t, first.Roads)

		first.Obstacles[0].X = -1
		first.Dormant[0].At.X = -1
		for _, boss := range first.Bosses {
			boss.Chamber.Centre.X = -1
		}
		assert.Equal(t, LayStamps(placed), mustLayout(t, level.place()), "the map data is not shared with a caller")
	})
}

// tombStampsNamed is the level's placed stamps named name.
func tombStampsNamed(t *testing.T, stamps stampedLayout, name string) []PlacedStamp {
	t.Helper()
	placed, err := stamps()
	require.NoError(t, err)
	var named []PlacedStamp
	for _, p := range placed {
		if p.Stamp.Name == name {
			named = append(named, p)
		}
	}
	return named
}

// Each level keeps its budgets: at most 120 keep-outs, every one inside the
// map and of a tomb kind; at most 60 dressing entries; at most 6 braziers,
// one in an entrance hall and in each burial chamber, two in a king's
// chamber, and none in a corridor, a side chamber or on a landing. R13, R17.
func TestTombLevels_KeepTheirBudgetsAndBraziers(t *testing.T) {
	assert.Equal(t, 120, TombLevelWallBudget)
	assert.Equal(t, 60, TombLevelDressingBudget)
	tombKinds := []components.WallDressing{
		components.WallDressingWall, components.WallDressingBrazier, components.WallDressingSarcophagus,
		components.WallDressingCanopic, components.WallDressingRubble,
	}

	forEachTombLevel(t, func(t *testing.T, level tombLevelCase) {
		tomb := level.place()
		layout := mustLayout(t, tomb)
		assert.LessOrEqual(t, len(layout.Obstacles), TombLevelWallBudget)
		assert.LessOrEqual(t, len(layout.Dressing), TombLevelDressingBudget)
		for _, o := range layout.Obstacles {
			assert.True(t, o.X >= 0 && o.Y >= 0 && o.X+o.W <= tomb.Width && o.Y+o.H <= tomb.Height, "keep-out %+v inside the map", o)
			assert.Contains(t, tombKinds, o.Dressing, "keep-out %+v of a tomb kind", o)
		}

		braziers := kindsOf(layout)[components.WallDressingBrazier]
		assert.LessOrEqual(t, braziers, TombLevelBrazierBudget)
		halls := len(tombStampsNamed(t, level.stamps, "entrance hall"))
		burials := len(tombStampsNamed(t, level.stamps, "burial chamber"))
		kings := len(tombStampsNamed(t, level.stamps, "king's chamber"))
		assert.Equal(t, halls+burials+2*kings, braziers, "one per hall and burial chamber, two in the king's")
		for _, name := range []string{"tomb corridor", "tomb corridor turn", "collapsed passage", "side chamber", "stair landing"} {
			for _, p := range tombStampsNamed(t, level.stamps, name) {
				assert.Zero(t, kindsOf(p.Stamp.Piece)[components.WallDressingBrazier], "no brazier in a %s", name)
			}
		}
	})
}

// Each level lays at most 3 urns and at most 4 gold heaps of dressing, and
// keeps its glyph panels and open sarcophagi: emptier, the structure as it
// was. FS-RSRDG §Change: Owner review 2026-12-06 OR3, OR4.
func TestTombLevels_LayAtMostThreeUrnsAndFourGoldHeaps(t *testing.T) {
	assert.Equal(t, 3, TombLevelUrnCap)
	assert.Equal(t, 4, TombLevelGoldCap)

	forEachTombLevel(t, func(t *testing.T, level tombLevelCase) {
		looks := map[FieldDressingLook]int{}
		for _, d := range mustLayout(t, level.place()).Dressing {
			looks[d.Look]++
		}
		assert.LessOrEqual(t, looks[FieldDressingUrn], TombLevelUrnCap, "urns")
		assert.LessOrEqual(t, looks[FieldDressingGold], TombLevelGoldCap, "gold heaps")
		assert.Positive(t, looks[FieldDressingGlyphPanel], "glyph panels stay")
		assert.Positive(t, looks[FieldDressingSarcophagusOpen], "open sarcophagi stay")
	})
}

// Each level makes two burial urns and one open sarcophagus personal, taken
// from its burial chambers' dressing and never added beside it: each laid in
// a burial chamber as a container of its kind, named from its chamber and
// apart from the rest, its dressing urns and urn containers together one per
// chamber as before, and the same for open sarcophagi. No dormant slot is one.
// FS-RSRDG §Change: Tomb loot 2026-12-06 TL1, TL2.
func TestTombLevels_MakeTwoUrnsAndASarcophagusPersonal(t *testing.T) {
	forEachTombLevel(t, func(t *testing.T, level tombLevelCase) {
		layout := mustLayout(t, level.place())
		kinds := map[components.ContainerKind]int{}
		names := map[string]bool{}
		for _, c := range layout.PersonalContainers {
			kinds[c.Kind]++
			assert.False(t, names[c.Name], "%s named once", c.Name)
			names[c.Name] = true
			suffix := "_" + string(c.Kind)
			require.True(t, strings.HasSuffix(c.Name, suffix), "%s is named for its kind", c.Name)
			chamber := strings.TrimSuffix(c.Name, suffix)
			i := slices.IndexFunc(level.burials, func(b placedBurial) bool { return b.Chamber.Name == chamber })
			require.GreaterOrEqual(t, i, 0, "%s stands in a burial chamber", c.Name)
			floor := burialChamberShape[level.burials[i].Chamber.Size].Floor
			at := level.burials[i].At
			assert.LessOrEqual(t, math.Abs(c.At.X-at.X), floor.X/2, "%s inside its chamber", c.Name)
			assert.LessOrEqual(t, math.Abs(c.At.Y-at.Y), floor.Y/2, "%s inside its chamber", c.Name)
			for _, slot := range layout.Dormant {
				assert.NotEqual(t, slot.At, c.At, "%s is no dormant slot", c.Name)
			}
		}
		assert.Equal(t, map[components.ContainerKind]int{components.ContainerKindUrn: 2, components.ContainerKindSarcophagus: 1}, kinds)

		looks := map[FieldDressingLook]int{}
		for _, d := range layout.Dressing {
			looks[d.Look]++
		}
		assert.Equal(t, len(level.burials), looks[FieldDressingUrn]+kinds[components.ContainerKindUrn], "urns, dressing or personal")
		assert.Equal(t, len(level.burials), looks[FieldDressingSarcophagusOpen]+kinds[components.ContainerKindSarcophagus], "open sarcophagi, dressing or personal")
	})
}

// inKingsChamber is whether at lies within the level's boss chamber.
func inKingsChamber(boss FieldBoss, at FieldPoint) bool {
	return math.Hypot(at.X-boss.Chamber.Centre.X, at.Y-boss.Chamber.Centre.Y) <= boss.Chamber.Radius
}

// Each level's population: 3–5 awake points, 1–2 always-elite points, 6–10
// dormant sarcophagi in its burial chambers and, on a king's level, its
// king's court of 4–6, at the default wake radius, each slot named apart;
// 3–4 container points; its two lore objects §H.2's; nothing spawning or
// lying dormant within 400 px of its way in. R14, R15, R17.
func TestTombLevels_PopulateTheirChambers(t *testing.T) {
	forEachTombLevel(t, func(t *testing.T, level tombLevelCase) {
		layout := mustLayout(t, level.place())
		if level.king == "" {
			assert.Empty(t, layout.Bosses, "no king on this level")
		} else {
			require.Len(t, layout.Bosses, 1)
		}

		assert.True(t, len(layout.SpawnPoints) >= 3 && len(layout.SpawnPoints) <= 5, "%d awake", len(layout.SpawnPoints))
		assert.True(t, len(layout.EliteSpawnPoints) >= 1 && len(layout.EliteSpawnPoints) <= 2, "%d elite", len(layout.EliteSpawnPoints))
		burial, court := 0, 0
		for _, slot := range layout.Dormant {
			assert.Equal(t, components.DormantPropSarcophagus, slot.Prop)
			assert.Zero(t, slot.WakeRadius, "the default 180 px")
			assert.Empty(t, slot.Creatures, "the mummy, the place's table")
			if len(layout.Bosses) > 0 && inKingsChamber(layout.Bosses[0], slot.At) {
				court++
			} else {
				burial++
			}
		}
		assert.True(t, burial >= 6 && burial <= 10, "%d sarcophagi in the burial chambers", burial)
		if level.king != "" {
			assert.True(t, court >= 4 && court <= 6, "%d in the king's court", court)
		}
		assert.Empty(t, dormantProblems(layout))
		assert.Empty(t, bossProblems(layout))
		assert.Empty(t, layout.Camps)
		assert.Empty(t, layout.Patrols)

		assert.True(t, len(layout.Chests) >= 3 && len(layout.Chests) <= 4, "%d containers", len(layout.Chests))
		var keys []string
		for _, lore := range layout.LoreObjects {
			keys = append(keys, lore.Key)
		}
		assert.ElementsMatch(t, level.lore, keys)

		wayIn := level.place().Origin
		spawns := append(append([]FieldPoint{}, layout.SpawnPoints...), layout.EliteSpawnPoints...)
		for _, boss := range layout.Bosses {
			spawns = append(spawns, boss.At)
		}
		for _, slot := range layout.Dormant {
			spawns = append(spawns, slot.At)
		}
		for _, at := range spawns {
			assert.GreaterOrEqual(t, math.Hypot(at.X-wayIn.X, at.Y-wayIn.Y), TombArrivalExclusion, "%+v by the way in", at)
			assert.False(t, insideObstacle(layout, at.X, at.Y), "%+v clear of every keep-out", at)
		}
	})
}

// Each king stands its king's chamber: a mummy-king named for its tomb at
// level 20 on a 15 min respawn, its chamber centred on the chamber stamp at
// 420 px, and the sarcophagi inside that radius are exactly the 4–6 its
// chamber stamp lays. R16; §D R25.
func TestTombLevels_EachKingsChamberHoldsExactlyItsCourt(t *testing.T) {
	forEachTombLevel(t, func(t *testing.T, level tombLevelCase) {
		if level.king == "" {
			t.Skip("no king on this level")
		}
		layout := mustLayout(t, level.place())
		require.Len(t, layout.Bosses, 1)
		king := layout.Bosses[0]

		assert.Equal(t, level.king, king.Name)
		assert.Equal(t, components.MonsterArchetypeMummyKing, king.Creature)
		assert.Equal(t, 20, king.Level)
		assert.Equal(t, 900.0, king.RespawnDelay, "15 min")
		chambers := tombStampsNamed(t, level.stamps, "king's chamber")
		require.Len(t, chambers, 1)
		require.NotNil(t, king.Chamber.Centre)
		assert.Equal(t, chambers[0].At, *king.Chamber.Centre, "centred on the chamber stamp")
		assert.Equal(t, 420.0, king.Chamber.Radius)

		var inside []string
		for _, slot := range layout.Dormant {
			if inKingsChamber(king, slot.At) {
				inside = append(inside, slot.Name)
			}
		}
		var court []string
		for _, slot := range chambers[0].Stamp.Piece.Dormant {
			court = append(court, slot.Name)
		}
		assert.Equal(t, court, inside, "the chamber's court, and no other sarcophagus")
	})
}

// From each level's way in, by the 40 px flood fill, a body walks to every
// gate and arrival point, container, lore object and dormant slot and its
// king's point; and nowhere it walks lies outside a placed room's or
// corridor's walls. R13.
func TestTombLevels_EverythingReachableFromTheWayIn(t *testing.T) {
	forEachTombLevel(t, func(t *testing.T, level tombLevelCase) {
		tomb := level.place()
		layout := mustLayout(t, tomb)
		walkable := walkableFrom(tomb, layout, floodCell)
		require.NotEmpty(t, walkable, "the way in stands on open floor")
		near := func(at FieldPoint, within float64) bool {
			return slices.ContainsFunc(walkable, func(p point) bool { return math.Hypot(p.x-at.X, p.y-at.Y) <= within })
		}

		for _, gate := range tomb.Gates {
			assert.True(t, near(gate.At, floodCell), "the gate to %s", gate.Destination)
			assert.True(t, near(gate.Arrival, floodCell), "its arrival")
		}
		points := slices.Clone(layout.Chests)
		for _, c := range layout.PersonalContainers {
			points = append(points, c.At)
		}
		for _, boss := range layout.Bosses {
			points = append(points, boss.At)
		}
		for _, at := range points {
			assert.True(t, near(at, floodCell), "%+v", at)
		}
		for _, slot := range layout.Dormant {
			assert.True(t, near(slot.At, floodCell), "the slot %s", slot.Name)
		}
		for _, lore := range layout.LoreObjects {
			assert.True(t, near(lore.At, constants.DefaultInteractableRange), "the lore object %s", lore.Key)
		}

		placed, err := level.stamps()
		require.NoError(t, err)
		var envelopes []box
		for _, p := range placed {
			piece := LayStamps([]PlacedStamp{p})
			if len(piece.Obstacles) == 0 {
				continue
			}
			envelope := obstacleBox(piece.Obstacles[0])
			for _, o := range piece.Obstacles[1:] {
				envelope = envelope.union(obstacleBox(o))
			}
			envelopes = append(envelopes, envelope)
		}
		for _, p := range walkable {
			assert.True(t, slices.ContainsFunc(envelopes, func(b box) bool { return b.contains(p.x, p.y) }), "walked out into the dark at %+v", p)
		}
	})
}

// The way from each level's way in to its king or its stairs down passes at
// least two burial chambers: seal one of them and the goal cannot be
// reached. R11.
func TestTombLevels_TheWayOnPassesTwoBurialChambers(t *testing.T) {
	forEachTombLevel(t, func(t *testing.T, level tombLevelCase) {
		tomb := level.place()
		layout := mustLayout(t, tomb)
		goal := level.goal(layout)
		reaches := func(layout FieldLayout) bool {
			return slices.ContainsFunc(walkableFrom(tomb, layout, floodCell), func(p point) bool {
				return math.Hypot(p.x-goal.X, p.y-goal.Y) <= floodCell
			})
		}
		require.True(t, reaches(layout))

		onTheWay := 0
		for _, burial := range level.burials {
			floor := burialChamberShape[burial.Chamber.Size].Floor
			sealed := layout
			sealed.Obstacles = append(slices.Clone(layout.Obstacles), FieldObstacle{
				X: burial.At.X - floor.X/2, Y: burial.At.Y - floor.Y/2, W: floor.X, H: floor.Y,
			})
			if !reaches(sealed) {
				onTheWay++
			}
		}
		assert.GreaterOrEqual(t, onTheWay, 2)
	})
}

// A built level holds a mummy on every awake and elite point in its band,
// each elite point's always elite and named from the tombs' prefixes;
// nothing stands in a sarcophagus until it wakes. R10, R14; §D R23, R24.
func TestTombLevels_BootedPopulation(t *testing.T) {
	forEachTombLevel(t, func(t *testing.T, level tombLevelCase) {
		place := level.place()
		layout := mustLayout(t, place)
		tomb := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
		tomb.InitialFieldMapObjects(place, layout)

		standard := len(layout.SpawnPoints)
		for i := range standard + len(layout.EliteSpawnPoints) {
			monster := monsterOf(spawnedAt(t, tomb, i))
			assert.Equal(t, components.MonsterArchetypeMummy, monster.Archetype, "point %d", i)
			assert.GreaterOrEqual(t, monster.Level, place.MinLevel)
			assert.LessOrEqual(t, monster.Level, place.MaxLevel)
			if i >= standard {
				assert.True(t, monster.Elite, "point %d: an elite point is always elite", i)
			}
			if monster.Elite {
				assert.True(t, slices.ContainsFunc(TombElitePrefixes, func(prefix string) bool {
					return monster.Name == prefix+" Mummy"
				}), "point %d named %q from the tombs' prefixes", i, monster.Name)
			}
		}
		assert.Len(t, dormantProps(tomb), len(layout.Dormant), "every sarcophagus stands, occupied")
		for _, monster := range monstersIn(tomb) {
			for _, slot := range layout.Dormant {
				x, y := positionOf(t, monster)
				assert.NotEqual(t, slot.At, FieldPoint{X: x, Y: y}, "nothing up out of %s", slot.Name)
			}
		}
	})
}

// A player walking up to a burial chamber's sarcophagus wakes a mummy that
// rises on it; killed, the sarcophagus is occupied again the tomb's 240 s
// later, never sooner. §D R24, through FS-THHST §E.
func TestTombVeiledQueen_ASarcophagusWakesAMummyAndReArms(t *testing.T) {
	place := TombVeiledQueen()
	layout := mustLayout(t, place)
	tomb := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	tomb.InitialFieldMapObjects(place, layout)
	pop := tomb.fieldPopulation
	entities := func() []*ecs.Entity { return tomb.EntityManager.GetAllEntities() }
	memberID := visitor(t, tomb, fieldWren)

	slot := 0
	for i, s := range layout.Dormant {
		if !strings.HasPrefix(s.Name, "kings_chamber") {
			slot = i
			break
		}
	}
	at := layout.Dormant[slot].At
	prop := dormantProps(tomb)[at]
	require.NotNil(t, prop)

	moveBody(t, tomb, memberID, at.X, at.Y+FieldDormantWakeRadius-20)
	pop.update(1.0/60, entities())
	risen := risenAt(t, tomb, slot)
	monster := monsterOf(risen)
	assert.Equal(t, components.MonsterArchetypeMummy, monster.Archetype)
	assert.Equal(t, components.MonsterActionRise, monster.Action)
	assert.Equal(t, at, FieldPoint{X: monster.HomeX, Y: monster.HomeY}, "its sarcophagus its home")
	assert.False(t, prop.Occupied)

	moveBody(t, tomb, memberID, place.Origin.X, place.Origin.Y)
	slay(t, tomb, risen)
	pop.update(TombRespawnDelay-1, entities())
	assert.False(t, prop.Occupied, "not yet: the tomb's delay is 240 s")
	pop.update(1+FieldRespawnRetry, entities())
	assert.True(t, prop.Occupied, "occupied again after 240 s")
}

// The Sands' door and the hall's are one pair: the very body crosses Sands →
// tomb to the hall's arrival and, fallen there, rises at it, its way in; it
// crosses back to the Veiled Queen's mastaba; the journey keeps its id and
// settles nothing on the way. R12; §A R4; FS-JMQ16 R4, §C.
func TestCrossing_TheSandsAndTheVeiledQueenAreOneDoorPair(t *testing.T) {
	require.NoError(t, CheckFieldGates(FieldPlaces()), "the pair passes the boot check (FS-JMQ16 R4)")
	built := builtFields(t, []FieldPlace{AshmarSands(), TombVeiledQueen()})
	sands, tomb := built[0], built[1]
	memberID := visitor(t, sands, fieldWren)
	entered := sands.journeys[memberID]
	body := delverEntity(t, sands, memberID)

	journey := cross(t, sands, tomb, memberID)
	assert.Same(t, body, delverEntity(t, tomb, memberID), "the very body crosses")
	assert.Equal(t, entered.ID, journey.ID, "a crossing keeps the journey")
	assertStandsAt(t, tomb, memberID, EntranceHallArrival(tombVeiledQueenHall), "set down inside the hall")
	door, _ := tomb.place.GateTo(FieldGateTo(FieldAshmarSands))
	assert.Greater(t, math.Hypot(door.Arrival.X-door.At.X, door.Arrival.Y-door.At.Y), door.Range, "outside the door's range")

	fallAndRise(t, tomb, memberID)
	assertStandsAt(t, tomb, memberID, EntranceHallArrival(tombVeiledQueenHall), "rises in the entrance hall, the way in")

	cross(t, tomb, sands, memberID)
	assertStandsAt(t, sands, memberID, MastabaArrival(ashmarSandsTombs[0].Door), "set down before the Veiled Queen's mastaba")
	_, inTomb := tomb.EndVisit(memberID)
	assert.False(t, inTomb, "nothing is left open in the tomb")
	ended, ok := sands.EndVisit(memberID)
	require.True(t, ok)
	assert.Equal(t, entered.ID, ended.ID, "the journey minted at entry ends, once")
}

// Each two-level tomb is two levels joined by stairs, entered by its Sands
// door: the very body walks Sands → upper → lower → upper → Sands, set down
// at each named arrival point, its journey kept and settled nowhere on the
// way; fallen below, it rises at the stair landing, the lower level's way in.
// R12; §A R4; FS-JMQ16 R4, §C.
func TestCrossing_TwoLevelTombsAreJoinedByStairs(t *testing.T) {
	require.NoError(t, CheckFieldGates(FieldPlaces()), "the door and stair pairs pass the boot check (FS-JMQ16 R4)")
	for _, tc := range twoLevelTombs {
		t.Run(tc.name, func(t *testing.T) {
			built := builtFields(t, []FieldPlace{AshmarSands(), tc.upper(), tc.lower()})
			sands, upper, lower := built[0], built[1], built[2]
			memberID := visitor(t, sands, fieldWren)
			entered := sands.journeys[memberID]
			body := delverEntity(t, sands, memberID)

			cross(t, sands, upper, memberID)
			assertStandsAt(t, upper, memberID, EntranceHallArrival(tc.hall), "set down inside the upper hall")
			journey := cross(t, upper, lower, memberID)
			assert.Same(t, body, delverEntity(t, lower, memberID), "the very body goes down")
			assert.Equal(t, entered.ID, journey.ID, "the stairs keep the journey")
			assertStandsAt(t, lower, memberID, StairLandingArrival(tc.lowerLanding), "set down on the lower stair landing")

			fallAndRise(t, lower, memberID)
			assertStandsAt(t, lower, memberID, StairLandingArrival(tc.lowerLanding), "rises on the stair landing, the way in")

			cross(t, lower, upper, memberID)
			assertStandsAt(t, upper, memberID, StairLandingArrival(tc.upperLanding), "set down beside the stairs down")
			cross(t, upper, sands, memberID)
			assertStandsAt(t, sands, memberID, MastabaArrival(tc.sandsDoor), "set down before its mastaba")

			for _, tomb := range []*Session{upper, lower} {
				_, open := tomb.EndVisit(memberID)
				assert.False(t, open, "nothing is left open in %s", tomb.place.ID)
			}
			ended, ok := sands.EndVisit(memberID)
			require.True(t, ok)
			assert.Equal(t, entered.ID, ended.ID, "the journey minted at entry ends, once")
		})
	}
}
