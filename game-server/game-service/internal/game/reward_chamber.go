package game

import (
	"log/slog"
	"math/rand/v2"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
)

/**
* Reward chambers (FS-36KZS §E R30-R32). On some floors 2..top-1 the floor
* build asks the generator for a reward chamber, a mystery chamber holding the
* wandering merchant or a better chest behind its wall. The roll is additive:
* drawn on a stream of its own, from the floor's generation seed and depth, so
* it draws nothing from the floor's other streams; and the chamber is added to
* the floor once it is planned, so the floor's planned set stands: it sits in
* a room that rolled its contents as it would have without it, and moves no
* seal, respite, encounter or challenge. What is laid after the chamber may
* stand elsewhere: a merchant reward draws the spawn source for his tome
* offer, and the chamber's front is kept clear (§C R24).
**/

// The reward chamber's roll (R31): the share of floors 2..top-1 asking for
// one, and the share of those holding the merchant rather than the better
// chest.
const (
	RewardChamberFloorChance   = 0.25
	RewardChamberMerchantShare = 0.5
	// the roll's own stream, apart from the session's spawn source, the room
	// contents' and the hidden caches': the roll draws nothing from them, and
	// runs after planning, so the floor's planned set stands (R32)
	rewardChamberStream = 0x52455744 // "REWD"
)

// rewardUse is what a floor's reward chamber holds, by the roll.
type rewardUse int

const (
	// rewardNone: the floor has no reward chamber
	rewardNone rewardUse = iota
	// rewardMerchant: the wandering merchant and his stock (FS-9JV5K)
	rewardMerchant
	// rewardChest: a better chest (FS-5FZ4J §F R39)
	rewardChest
)

/**
* rewardChamberFor is what the reward chamber of the floor at depth, built from
* seed, holds: none on floor 1 and the top; else asked at the tuning's chance,
* the merchant at its share, the chest whenever the floor drew its own merchant
* (floorMerchant: the draw, not his placement). Its draws come from a source
* of seed and depth alone, both always drawn, so the same pair always rolls the
* same (R31-R32).
**/
func rewardChamberFor(seed uint64, depth int, top, floorMerchant bool, tuning floorTuning) rewardUse {
	if depth <= firstFloor || top {
		return rewardNone
	}
	rng := rand.New(rand.NewPCG(seed^rewardChamberStream, uint64(depth)))
	asked, merchant := rng.Float64() < tuning.rewardChamberFloorChance, rng.Float64() < tuning.rewardChamberMerchantShare
	switch {
	case !asked:
		return rewardNone
	case merchant && !floorMerchant:
		return rewardMerchant
	default:
		return rewardChest
	}
}

// rewardChamberIn is layout's reward chamber, false with none: the generator
// carves one only when a room can take it (FS-36KZS §B R13).
func rewardChamberIn(layout levelgen.DungeonLayout) (levelgen.Chamber, bool) {
	for _, ch := range layout.Chambers {
		if !ch.Owed {
			return ch, true
		}
	}
	return levelgen.Chamber{}, false
}

/**
* addRewardChamber gives the planned floor d the reward chamber its roll asks
* for (R30-R32). d's layout was generated and planned without one; the
* generator is asked again, on the same seed, with the ask: the same layout,
* on the same attempt, with the chamber carved last (§B R14). It is taken only
* when that attempt matches and the plan leaves its wall clear
* (rewardChamberBlocked), so every plan of the floor stands as it would
* without it. A floor whose generator found no room for one, came back on
* another attempt, or whose plan blocks it, has none, logged at debug; the
* roll is not retried (§B R13).
**/
func (s *Session) addRewardChamber(d *dungeonFloor, params levelgen.DungeonParams, depth int, reward rewardUse) {
	if reward == rewardNone {
		return
	}
	seed := d.layout.Seed
	params.RewardChamber = true
	full, err := s.generateDungeon(params, seed)
	if err != nil {
		slog.Warn("Reward chamber not carved: the layout did not generate again",
			"sessionID", s.ID, "floor", depth, "seed", seed, "error", err)
		return
	}
	ch, ok := rewardChamberIn(full)
	switch {
	case !ok:
		slog.Debug("Dungeon floor asked for a reward chamber has no room for one",
			"sessionID", s.ID, "floor", depth, "seed", seed)
		return
	// the same attempt is the same build, the chamber carved last on its own
	// stream (§B R14); another attempt is another floor than the one planned
	case full.Attempt != d.layout.Attempt || len(full.Regions) != len(d.layout.Regions)+1:
		slog.Debug("Reward chamber left out: the layout came back other than planned",
			"sessionID", s.ID, "floor", depth, "seed", seed, "attempt", full.Attempt, "planned", d.layout.Attempt)
		return
	}
	if s.rewardChamberBlocked(d, ch) {
		slog.Debug("Dungeon floor's reward chamber left out: the floor's plan blocks its wall",
			"sessionID", s.ID, "floor", depth, "seed", seed, "host", ch.Host)
		return
	}
	d.layout, d.region, d.reward = full, full.Grid(), reward
	for _, c := range chamberFront(ch) {
		d.doorway[c.Y*full.Cols+c.X] = true
	}
}

// rewardChamberBlocked is whether d's plan blocks ch's mystery wall: a held
// spot on its front (FS-36KZS §C R24), or the floor's pit-ringed dais in its
// host room, whose pits would cut the wall off (daisFits skips a host room).
func (s *Session) rewardChamberBlocked(d *dungeonFloor, ch levelgen.Chamber) bool {
	for _, c := range chamberFront(ch) {
		if s.IsAreaOccupied(d.rectArea(levelgen.CellRect{X: c.X, Y: c.Y, W: 1, H: 1})) {
			return true
		}
	}
	return slices.ContainsFunc(d.challenges, func(c *challengePlan) bool {
		return c.kind == components.ChallengeDais && c.room == ch.Host
	})
}

/**
* layRewardChamber stands what the floor's reward chamber holds (R30): a
* better chest, or the merchant with FS-9JV5K's stock, the tome offer
* included, on the chamber's back-row middle cell, or where a search over the
* chamber finds room when that cell does not fit. The floor build calls it
* before the mystery walls, which conceal it. A floor with none lays nothing.
**/
func (s *Session) layRewardChamber(depth int, d *dungeonFloor) {
	ch, ok := rewardChamberIn(d.layout)
	if !ok || d.reward == rewardNone {
		return
	}
	rw, rh := constants.ContainerWidthRadius, constants.ContainerHeightRadius
	at, ok := s.chamberSpot(d, ch, rw, rh)
	if !ok {
		slog.Warn("Reward chamber holds nothing: no spot fits", "sessionID", s.ID, "floor", depth, "reward", d.reward)
		return
	}
	s.holdFixture(at, rw, rh)
	if d.reward == rewardMerchant {
		s.standMerchant(depth, at)
		return
	}
	s.layBetterChest(at)
}

// chamberSpot is where a fixture of half-size (rw, rh) stands in ch: its
// back-row middle cell's centre, else the first spot a search over the
// chamber finds, clear of its padding and what is placed (FS-36KZS §E R30).
func (s *Session) chamberSpot(d *dungeonFloor, ch levelgen.Chamber, rw, rh float64) (point, bool) {
	rw, rh = rw+containerPadding, rh+containerPadding
	need := footing{doorways: offDoorways, free: s.isFree}
	if at := d.cellCentre(chamberBack(ch)); d.fits(at.x, at.y, ch.Region, rw, rh, need) {
		return at, true
	}
	x, y, ok := d.search(ch.Region, rw, rh, need)
	return point{x, y}, ok
}

// chamberBack is ch's back-row middle cell: the middle of the row farthest
// from its wall row (FS-36KZS §D R27).
func chamberBack(ch levelgen.Chamber) components.Cell {
	c, row := ch.Cells, ch.WallRow
	back := components.Cell{X: c.X + c.W/2, Y: c.Y + c.H/2}
	switch {
	case row.H == 1 && row.Y == c.Y:
		back.Y = c.Y + c.H - 1
	case row.H == 1:
		back.Y = c.Y
	case row.X == c.X:
		back.X = c.X + c.W - 1
	default:
		back.X = c.X
	}
	return back
}
