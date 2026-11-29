package systems

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-P9G8R §Change: Potion sizes S10, S11; §Acceptance Criteria (game-service).

// drinker is a delver at current of max health with item in Consumable1.
func drinker(em *ecs.EntityManager, current, max int, item *components.ItemComponent) *ecs.Entity {
	e := delver(em, 0, 0)
	e.AddComponent(components.NewHealthComponent(current, max))
	potion := em.CreateEntity()
	potion.AddComponent(item)
	e.AddComponent(components.NewEquipmentComponent(&components.EquipmentConfig{Consumable1: &potion.ID}))
	return e
}

func sizedPotion(healPercent int) *components.ItemComponent {
	item := components.NewItemComponent(uuid.New(), types.ItemTypeConsumable, "Heal Potion")
	item.HealingAmount = healPercent
	item.HealPercent = healPercent
	return item
}

// A drink heals round(MaxHealth × HealPercent / 100), at least 1, capped at
// the max. S11.
func TestPotionSystem_Drink_HealsAShareOfMaxHealth(t *testing.T) {
	tests := []struct {
		name              string
		current, max, pct int
		wantCurrent       int
	}{
		{"Lesser on a 115-max mage heals 12", 50, 115, 10, 62},
		{"Grand on a 613-max warrior heals 429", 100, 613, 70, 529},
		{"Superior caps at max", 400, 613, 50, 613},
		{"Lesser on max 4 heals at least 1", 1, 4, 10, 2},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			em := ecs.NewEntityManager()
			d := drinker(em, tt.current, tt.max, sizedPotion(tt.pct))

			require.NoError(t, NewPotionSystem(em).Drink(d))

			assert.Equal(t, tt.wantCurrent, health(d))
		})
	}
}

// A consumable with HealPercent 0 is not a health potion, whatever its
// healing_amount: the drink skips it for the next slot, or is refused. S10.
func TestPotionSystem_Drink_SkipsAConsumableWithNoHealPercent(t *testing.T) {
	em := ecs.NewEntityManager()
	flat := components.NewItemComponent(uuid.New(), types.ItemTypeConsumable, "Lesser Heal Potion")
	flat.HealingAmount = 10 // a catalogue-less template: heals by the old marker alone
	d := drinker(em, 50, 100, flat)

	assert.ErrorIs(t, NewPotionSystem(em).Drink(d), errNoHealthPotion, "alone, it is refused")

	next := em.CreateEntity()
	next.AddComponent(sizedPotion(30))
	ec, _ := d.GetComponent(ecs.ComponentTypeEquipment)
	ec.(*components.EquipmentComponent).Consumable2 = &next.ID

	require.NoError(t, NewPotionSystem(em).Drink(d))
	assert.Equal(t, 80, health(d), "slot 2's 30 % potion was drunk")
	assert.NotNil(t, ec.(*components.EquipmentComponent).Consumable1, "slot 1 is kept")
}
