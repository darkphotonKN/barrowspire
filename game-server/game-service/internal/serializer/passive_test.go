package serializer

import (
	"context"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-8RZ51 §E R23. I-8RZ51-3.

var everyWorld = []types.WorldType{types.WorldTypeHub, types.WorldTypeField, types.WorldTypeRun}

// seatRanked seats a warrior of level holding ranks.
func seatRanked(em *ecs.EntityManager, memberID uuid.UUID, level int, ranks passivetree.Ranks) *components.StatsComponent {
	delver := seatWithResource(em, memberID, "warrior", stamina(100, 100), components.AttackDash)
	stats := components.NewStatsComponent(1, 1, 1, 1)
	stats.Level = level
	delver.AddComponent(stats)
	delver.AddComponent(components.NewPassiveRanksComponent(ranks))
	return stats
}

// current_player carries the ranks held and the points left to spend, in
// every world.
func TestFormatStateToClientState_CurrentPlayerCarriesTheTree(t *testing.T) {
	for _, world := range everyWorld {
		t.Run(string(world), func(t *testing.T) {
			em := ecs.NewEntityManager()
			wren := uuid.New()
			seatRanked(em, wren, 6, passivetree.Ranks{"warrior.r1": 1, "warrior.r2": 1, "warrior.ua1": 1})

			_, frame := wireFor(t, em, world, wren)
			me := frame["current_player"].(map[string]any)

			assert.Equal(t, map[string]any{"warrior.r1": float64(1), "warrior.r2": float64(1), "warrior.ua1": float64(1)}, me["passive_ranks"])
			assert.Equal(t, float64(2), me["passive_points"], "level 6 earns 5, 3 held")
		})
	}
}

// None held is an empty object, never null or absent; a level-1 character has
// no point.
func TestFormatStateToClientState_NoRanksHeldIsAnEmptyObject(t *testing.T) {
	em := ecs.NewEntityManager()
	wren := uuid.New()
	seatRanked(em, wren, 1, nil)

	raw, frame := wireFor(t, em, types.WorldTypeHub, wren)
	me := frame["current_player"].(map[string]any)

	assert.Contains(t, raw, `"passive_ranks":{}`)
	assert.Equal(t, float64(0), me["passive_points"])
}

// The points follow the body's current level, so a level-up shows in the
// next frame.
func TestFormatStateToClientState_PassivePointsFollowTheCurrentLevel(t *testing.T) {
	em := ecs.NewEntityManager()
	wren := uuid.New()
	stats := seatRanked(em, wren, 5, passivetree.Ranks{"warrior.r1": 1})

	_, frame := wireFor(t, em, types.WorldTypeRun, wren)
	require.Equal(t, float64(3), frame["current_player"].(map[string]any)["passive_points"])

	stats.Level = 6
	_, frame = wireFor(t, em, types.WorldTypeRun, wren)
	assert.Equal(t, float64(4), frame["current_player"].(map[string]any)["passive_points"])
}

// Own frame only (ADR-0064): no other_players entry carries the tree, a party
// member's included.
func TestFormatStateToClientState_TheTreeIsTheOwnersAlone(t *testing.T) {
	w := newPartyWorld()
	for _, id := range []uuid.UUID{w.wren, w.mage, w.merc, w.stranger, w.solo} {
		e := delverOf(t, w.em, id)
		e.AddComponent(components.NewPassiveRanksComponent(passivetree.Ranks{"warrior.r1": 1}))
	}
	for _, world := range everyWorld {
		others := w.frameFor(t, world, w.wren)
		require.NotEmpty(t, others)
		for id, other := range others {
			assert.NotContains(t, other, "passive_ranks", "%s: %s", world, id)
			assert.NotContains(t, other, "passive_points", "%s: %s", world, id)
		}
	}
}

func delverOf(t *testing.T, em *ecs.EntityManager, memberID uuid.UUID) *ecs.Entity {
	t.Helper()
	for _, e := range em.GetAllEntities() {
		if pc, ok := e.GetComponent(ecs.ComponentTypePlayer); ok && pc.(*components.PlayerComponent).MemberID == memberID {
			return e
		}
	}
	t.Fatalf("no body for %s", memberID)
	return nil
}

// A kicker that lowers the ability's cost lowers ability_cost with it: Bull
// Rush on the warrior's dash, Wide Volley on the mage's triple fireball.
// FS-8RZ51 §F R29.
func TestFormatStateToClientState_AbilityCostIsTheLoweredCost(t *testing.T) {
	tests := []struct {
		name    string
		class   string
		pool    components.ResourceComponent
		ability components.AttackKind
		ranks   passivetree.Ranks
		want    float64
	}{
		{"Bull Rush at 2", "warrior", stamina(100, 100), components.AttackDash, passivetree.Ranks{"warrior.t5b": 2}, 34},
		{"Wide Volley at 3", "mage", mana(150, 150), components.AttackTripleFireball, passivetree.Ranks{"mage.t5a": 3}, 19},
		{"none held", "mage", mana(150, 150), components.AttackTripleFireball, nil, 25},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			em := ecs.NewEntityManager()
			wren := uuid.New()
			delver := seatWithResource(em, wren, tt.class, tt.pool, tt.ability)
			delver.AddComponent(components.NewPassiveRanksComponent(tt.ranks))
			systems.ApplyPassiveBonus(delver)

			_, frame := wireFor(t, em, types.WorldTypeRun, wren)
			resource := frame["current_player"].(map[string]any)["resource"].(map[string]any)
			assert.Equal(t, tt.want, resource["ability_cost"])
		})
	}
}

// FS-8RZ51 §Change: A reset at the Confessor U23; §Change: Reset price by
// points spent P5: in the HUB world current_player carries
// passive_reset_price, ResetPrice of the passive_ranks in the same frame;
// absent in a field and a run, and never on other_players.
func TestFormatStateToClientState_TheResetPriceIsTheHubsAlone(t *testing.T) {
	held := passivetree.Ranks{"warrior.r1": 1, "warrior.r2": 1, "warrior.ua1": 1}
	for _, world := range everyWorld {
		t.Run(string(world), func(t *testing.T) {
			em := ecs.NewEntityManager()
			wren := uuid.New()
			seatRanked(em, wren, 12, held)

			_, frame := wireFor(t, em, world, wren)
			me := frame["current_player"].(map[string]any)

			if world == types.WorldTypeHub {
				assert.Equal(t, float64(3), me["passive_reset_price"])
				assert.Equal(t, float64(passivetree.ResetPrice(held)), me["passive_reset_price"])
				assert.Len(t, me["passive_ranks"], 3, "the ranks it is the price of")
			} else {
				assert.NotContains(t, me, "passive_reset_price")
			}
		})
	}

	w := newPartyWorld()
	others := w.frameFor(t, types.WorldTypeHub, w.wren)
	require.NotEmpty(t, others)
	for id, other := range others {
		assert.NotContains(t, other, "passive_reset_price", "%s", id)
	}
}

// P3, P5: the price is the points held and nothing else. With no rank held
// it is 0, present all the same; two delvers of different levels holding the
// same ranks are shown the same price; a specialization is one point.
func TestFormatStateToClientState_TheResetPriceFollowsThePointsNotTheLevel(t *testing.T) {
	sevenWithASpecialization := passivetree.Ranks{
		"warrior.r1": 1, "warrior.r2": 1, "warrior.ua1": 1, "warrior.t2a": 3, "warrior.t6b": 1,
	}
	tests := []struct {
		name  string
		level int
		held  passivetree.Ranks
		want  float64
	}{
		{"none held", 12, nil, 0},
		{"seven points at level 20", 20, sevenWithASpecialization, 7},
		{"the same ranks at level 9", 9, sevenWithASpecialization, 7},
		{"unknown ids alone", 12, passivetree.Ranks{"warrior.t1a": 2}, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			em := ecs.NewEntityManager()
			wren := uuid.New()
			seatRanked(em, wren, tt.level, tt.held)

			_, frame := wireFor(t, em, types.WorldTypeHub, wren)
			me := frame["current_player"].(map[string]any)

			require.Contains(t, me, "passive_reset_price")
			assert.Equal(t, tt.want, me["passive_reset_price"])
		})
	}
}

// N2 (amended 2026-12-02, review; P4): the price on the wire is the injected
// price function's, for the body's ranks, the one the reset is checked with.
func TestFormatStateToClientState_TheResetPriceIsTheInjectedPrice(t *testing.T) {
	em := ecs.NewEntityManager()
	wren := uuid.New()
	seatRanked(em, wren, 12, passivetree.Ranks{"warrior.r1": 1, "warrior.r2": 1})
	s := NewStateSerializer(em, nil).PricingResets(func(held passivetree.Ranks) int64 { return int64(len(held)) * 30 })

	backendState, err := s.SerializeBackendState(context.Background(), uuid.New(), types.WorldTypeHub, em.GetAllEntities())
	require.NoError(t, err)

	state := s.FormatStateToClientState(backendState, wren)
	require.NotNil(t, state.CurrentPlayer)
	require.NotNil(t, state.CurrentPlayer.PassiveState)
	require.NotNil(t, state.CurrentPlayer.ResetPrice)
	assert.Equal(t, int64(60), *state.CurrentPlayer.ResetPrice)
}
