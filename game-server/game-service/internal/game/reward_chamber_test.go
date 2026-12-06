package game

import (
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-36KZS §E R31-R32: floors 2..top-1 ask for a reward chamber at
// RewardChamberFloorChance, half of them holding the merchant and half the
// better chest; a floor that drew its own merchant always gets the chest;
// floor 1 and the top never ask. The roll is the seed's and the depth's
// alone, so the same pair always rolls the same.
func TestRewardChamberFor_TheRollOnItsOwnStream(t *testing.T) {
	tuning := defaultFloorTuning()
	const seeds, height = 4000, 8
	asked, merchants := 0, 0
	for seed := uint64(1); seed <= seeds; seed++ {
		for depth := firstFloor; depth <= height; depth++ {
			top := depth == height
			got := rewardChamberFor(seed, depth, top, false, tuning)
			assert.Equal(t, got, rewardChamberFor(seed, depth, top, false, tuning), "seed %d floor %d: the same roll", seed, depth)
			if depth == firstFloor || top {
				assert.Equal(t, rewardNone, got, "seed %d floor %d: floor 1 and the top never ask", seed, depth)
				continue
			}
			if got == rewardNone {
				continue
			}
			asked++
			if got == rewardMerchant {
				merchants++
			}
			assert.Equal(t, rewardChest, rewardChamberFor(seed, depth, top, true, tuning),
				"seed %d floor %d: a floor that drew its own merchant gets the chest", seed, depth)
		}
	}
	rolled := seeds * (height - 2)
	assert.InDelta(t, RewardChamberFloorChance, float64(asked)/float64(rolled), 0.02, "%d of %d floors ask", asked, rolled)
	assert.InDelta(t, RewardChamberMerchantShare, float64(merchants)/float64(asked), 0.03, "%d of %d hold the merchant", merchants, asked)
}

// rewardChambers has every floor 2..top-1 the world builds ask for a reward
// chamber at chance, holding the merchant at merchantShare.
func rewardChambers(chance, merchantShare float64) sessionOption {
	return withTuning(func(t *floorTuning) {
		t.rewardChamberFloorChance, t.rewardChamberMerchantShare = chance, merchantShare
	})
}

// owingChambers has every dungeon floor's generator also asked for an owed
// chamber, leaving the reward chamber's ask to the floor build.
func owingChambers(s *Session) {
	generate := s.generateDungeon
	s.generateDungeon = func(p levelgen.DungeonParams, seed uint64) (levelgen.DungeonLayout, error) {
		p.OwedChamber = true
		return generate(p, seed)
	}
}

// standingIn is the entities placed on region's cells, delvers and barriers
// aside.
func standingIn(s *Session, d *dungeonFloor, region int) []*ecs.Entity {
	var out []*ecs.Entity
	for _, e := range s.EntityManager.GetAllEntities() {
		tc, placed := e.GetComponent(ecs.ComponentTypeTransform)
		if !placed || e.HasComponent(ecs.ComponentTypePlayer) || e.HasComponent(ecs.ComponentTypeBarrier) {
			continue
		}
		if at := tc.(*components.TransformComponent); d.regionAt(at.X, at.Y) == region {
			out = append(out, e)
		}
	}
	return out
}

// isOwedFixture is whether e is what a floor owes by the escape plan: the
// escape door or the switch (FS-36KZS §D R26).
func isOwedFixture(e *ecs.Entity) bool {
	return e.HasComponent(ecs.ComponentTypeEscapeDoor) || e.HasComponent(ecs.ComponentTypeSwitch)
}

// onBackRowMiddle is whether at is the centre of ch's back-row middle cell:
// straight behind its wall row's middle cell, ChamberDepth-1 cells deeper
// (FS-36KZS §D R27).
func onBackRowMiddle(d *dungeonFloor, ch levelgen.Chamber, at point) bool {
	cell := d.cellOf(at)
	row := cellsOf(ch.WallRow)
	mid := row[len(row)/2]
	return d.cellCentre(cell) == at && d.regionAt(at.x, at.y) == ch.Region &&
		abs(cell.X-mid.X)+abs(cell.Y-mid.Y) == levelgen.ChamberDepth-1 && (cell.X == mid.X || cell.Y == mid.Y)
}

// concealedBy is the wall concealing e, uuid.Nil when nothing does.
func concealedBy(e *ecs.Entity) uuid.UUID {
	if cc, ok := e.GetComponent(ecs.ComponentTypeConcealed); ok {
		return cc.(*components.ConcealedComponent).By
	}
	return uuid.Nil
}

// mysteryWallOver is the mystery wall standing on ch's wall row.
func mysteryWallOver(t *testing.T, s *Session, ch levelgen.Chamber) *ecs.Entity {
	t.Helper()
	for _, wall := range barriersOfKind(s, components.BarrierMysteryWall) {
		if slices.Equal(doorCellsOf(wall), cellsOf(ch.WallRow)) {
			return wall
		}
	}
	require.Fail(t, "no mystery wall over the chamber's wall row")
	return nil
}

// FS-36KZS §E R30-R32, §B R12: a floor 2..top-1 asked for a reward chamber
// holding the chest lays a better chest on the chamber's back-row middle
// cell, concealed by its mystery wall, in a room other than the owed
// chamber's; floor 1 and the top hold none. A floor whose generator found no
// room for it holds none.
func TestRewardChamber_TheChest_ABetterChestConcealedOnItsBackRow(t *testing.T) {
	held := 0
	climbFloors(t, 12, func(seed uint64, depth int, s *Session, d *dungeonFloor) {
		reward, ok := rewardChamberIn(d.layout)
		if depth != 2 {
			assert.False(t, ok, "seed %d floor %d: floor 1 and the top never ask", seed, depth)
			return
		}
		if !ok {
			assert.Equal(t, rewardNone, d.reward, "seed %d: no room took it, it holds nothing", seed)
			return
		}
		held++
		require.Len(t, d.layout.Chambers, 2, "seed %d: the owed chamber and the reward chamber", seed)
		assert.NotEqual(t, d.layout.Chambers[0].Host, reward.Host, "seed %d: in different rooms", seed)
		inside := standingIn(s, d, reward.Region)
		require.Len(t, inside, 1, "seed %d: the chest alone", seed)
		chest := inside[0]
		assert.True(t, containerOf(t, chest).Better, "seed %d: a better chest", seed)
		assert.Equal(t, components.ContainerKindChest, containerOf(t, chest).Kind)
		at := transformOf(t, chest)
		assert.True(t, onBackRowMiddle(d, reward, point{at.X, at.Y}), "seed %d: on the back-row middle cell", seed)
		assert.Equal(t, mysteryWallOver(t, s, reward).ID, concealedBy(chest), "seed %d: concealed by its wall", seed)
		for _, e := range standingIn(s, d, d.layout.Chambers[0].Region) {
			assert.True(t, isOwedFixture(e), "seed %d: the owed chamber holds none of it, only what the floor owes", seed)
		}
	}, rewardChambers(1, 0), owingChambers)
	assert.Positive(t, held, "some floor 2 has a room for a reward chamber")
}

// FS-36KZS §E R32, §C R24: the roll is additive. The same seed's floor 2 with
// the roll forced on and forced off draws the same layout seed, and plans the
// same seals, fountain, merchant, encounter, challenge and room contents. With
// it on, nothing the build placed stands on the reward chamber's front: a
// floor whose plan holds it has none (§C R24).
func TestRewardChamber_Additive_TheFloorsOtherPlansAsWithout(t *testing.T) {
	compared := 0
	for seed := uint64(1); seed <= 60; seed++ {
		floor2 := func(opts ...sessionOption) *Session {
			s, _ := dungeonRun(t, seed, 1, 0, append(opts, withTuning(func(t *floorTuning) {
				t.merchantFloorChance, t.fountainFloorChance = 0.5, 0.5
			}))...)
			require.NoError(t, s.stepFloor(components.StairsUp))
			return s
		}
		withOn := floor2(rewardChambers(1, 0))
		off, on := floor2(rewardChambers(0, 0)).dungeon, withOn.dungeon
		if off == nil || on == nil {
			continue
		}
		require.Equal(t, off.layout.Seed, on.layout.Seed, "seed %d: the same layout seed", seed)
		reward, ok := rewardChamberIn(on.layout)
		if !ok {
			continue
		}
		compared++
		for _, c := range chamberFront(reward) {
			assert.False(t, withOn.IsAreaOccupied(on.rectArea(levelgen.CellRect{X: c.X, Y: c.Y, W: 1, H: 1})),
				"seed %d: nothing placed on the chamber's front cell %v", seed, c)
		}
		// the rolls as planned, before the population turned any room
		planned := func(d *dungeonFloor) []roomContent {
			p := *d
			p.contents = nil
			p.planContents(2)
			return p.contents
		}
		// a challenge's kind and rooms; its laid entities' ids are fresh
		type site struct {
			kind components.ChallengeKind
			challengeSite
		}
		sites := func(d *dungeonFloor) []site {
			var out []site
			for _, c := range d.challenges {
				out = append(out, site{c.kind, c.challengeSite})
			}
			return out
		}
		assert.Equal(t, off.seals, on.seals, "seed %d: seals", seed)
		assert.Equal(t, off.respites, on.respites, "seed %d: fountain and merchant", seed)
		assert.Equal(t, off.encounters, on.encounters, "seed %d: encounter", seed)
		assert.Equal(t, sites(off), sites(on), "seed %d: challenge", seed)
		assert.Equal(t, planned(off), planned(on), "seed %d: room contents", seed)
	}
	assert.Greater(t, compared, 40, "most floor 2s hold a reward chamber")
}

// FS-36KZS §E R30-R31, FS-9JV5K §A R3, §E R18: a reward chamber holding the
// merchant stands him on its back-row middle cell, concealed by its wall,
// with the wandering merchant's stock and the tome offer; on a floor that
// drew its own merchant the chamber holds a better chest instead, and the
// floor's one merchant stands in his respite room.
func TestRewardChamber_TheMerchant_HisStockBehindTheWall_OrTheChestBesideHim(t *testing.T) {
	tests := []struct {
		name          string
		floorMerchant float64
	}{
		{"no merchant drawn: the merchant behind the wall", 0},
		{"the floor drew its merchant: the chest behind the wall", 1},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			seen := 0
			for seed := uint64(1); seed <= 12 && seen < 3; seed++ {
				s, _ := dungeonRun(t, seed, 1, 0, rewardChambers(1, 1), withTuning(func(t *floorTuning) {
					t.merchantFloorChance, t.merchantTomeChance, t.hallowedAltarRunChance = tt.floorMerchant, 1, 0
				}))
				// a seeded run may have rolled a tome plan; none here, so he offers it
				if runLevel, ok := runLevelEntity(s.EntityManager.GetAllEntities()); ok {
					runLevel.RemoveComponent(ecs.ComponentTypeTomePlan)
				}
				stockMerchantCatalogue(s)
				currentFloor(t, s).Count = 4
				require.NoError(t, s.stepFloor(components.StairsUp))
				d := s.dungeon
				if d == nil {
					continue
				}
				reward, ok := rewardChamberIn(d.layout)
				if !ok {
					continue
				}
				seen++
				inside := standingIn(s, d, reward.Region)
				require.Len(t, inside, 1, "seed %d: one thing in the chamber", seed)
				held := inside[0]
				at := transformOf(t, held)
				assert.True(t, onBackRowMiddle(d, reward, point{at.X, at.Y}), "seed %d: on the back-row middle cell", seed)
				assert.Equal(t, mysteryWallOver(t, s, reward).ID, concealedBy(held), "seed %d: concealed by its wall", seed)
				require.Len(t, entityIDsWith(s, ecs.ComponentTypeMerchant), 1, "seed %d: one merchant on the floor", seed)
				mc, isMerchant := held.GetComponent(ecs.ComponentTypeMerchant)
				if tt.floorMerchant == 0 {
					require.True(t, isMerchant, "seed %d: the merchant", seed)
					assert.Equal(t, []components.WareKind{components.WareGreaterHealthPotion, components.WareSuperiorHealthPotion,
						components.WareAntidote, components.WareRestoringDraught, components.WareTomeOfFilth},
						wareKinds(mc.(*components.MerchantComponent).Wares), "seed %d: the wandering merchant's stock, the tome offered", seed)
					continue
				}
				assert.False(t, isMerchant, "seed %d: never a second merchant", seed)
				assert.True(t, containerOf(t, held).Better, "seed %d: a better chest", seed)
				r, planned := d.respiteAt(respiteMerchant)
				require.True(t, planned, "seed %d: the floor's merchant in his room", seed)
				e, _ := theMerchant(t, s)
				assert.Equal(t, r.room, d.roomAt(transformOf(t, e).X, transformOf(t, e).Y), "seed %d", seed)
			}
			require.Positive(t, seen, "some floor 2 has a room for a reward chamber")
		})
	}
}

// FS-36KZS §B R14, §E R32: the reward chamber is taken only from the same
// build as the planned floor, the same attempt with the chamber carved last.
// A generator whose layout with the ask comes back on another attempt is
// another floor than the one planned, so the floor holds no reward chamber.
func TestRewardChamber_AnotherAttempt_NoRewardChamber(t *testing.T) {
	asked := 0
	otherAttempt := func(s *Session) {
		generate := s.generateDungeon
		s.generateDungeon = func(p levelgen.DungeonParams, seed uint64) (levelgen.DungeonLayout, error) {
			l, err := generate(p, seed)
			if p.RewardChamber {
				asked++
				l.Attempt++
			}
			return l, err
		}
	}
	for seed := uint64(1); seed <= 12; seed++ {
		s, _ := dungeonRun(t, seed, 1, 0, rewardChambers(1, 0), otherAttempt)
		require.NoError(t, s.stepFloor(components.StairsUp))
		d := s.dungeon
		if d == nil {
			continue
		}
		_, ok := rewardChamberIn(d.layout)
		assert.False(t, ok, "seed %d: no reward chamber from another attempt", seed)
		assert.Equal(t, rewardNone, d.reward, "seed %d: it holds nothing", seed)
	}
	assert.Positive(t, asked, "some floor asked for a reward chamber")
}
