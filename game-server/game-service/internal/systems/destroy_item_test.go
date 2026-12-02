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

// FS-DQ0VV §E R32–R34. I-DQ0VV-2.

// bagHolder is a delver carrying item in their bag; it returns the delver and
// the item's entity id.
func bagHolder(em *ecs.EntityManager, item *components.ItemComponent) (*ecs.Entity, uuid.UUID) {
	d := delver(em, 0, 0)
	entity := em.CreateEntity()
	entity.AddComponent(item)
	d.AddComponent(components.NewItemIDListComponent([]uuid.UUID{entity.ID}))
	return d, entity.ID
}

// A checked-out item is recorded consumed and marked destroyed, its entity
// removed and its id out of the bag, in the one call; the bag's old slice,
// which a snapshot may hold, is untouched. FS-DQ0VV §E R32.
func TestPotionSystem_DestroyItem_CheckedOut_RecordedDestroyedAndOutOfTheBag(t *testing.T) {
	em := ecs.NewEntityManager()
	instanceID := uuid.New()
	helm := components.NewItemComponent(uuid.New(), types.ItemTypeArmor, "Barrow Helm")
	helm.InstanceID = &instanceID
	d, itemID := bagHolder(em, helm)
	lc, _ := d.GetComponent(ecs.ComponentTypeItemIDList)
	bag := lc.(*components.ItemIDListComponent)
	before := bag.ItemIDs

	require.NoError(t, NewPotionSystem(em).DestroyItem(d, itemID))

	pc, ok := d.GetComponent(ecs.ComponentTypePotion)
	require.True(t, ok, "the consumed record is on the body")
	consumed := pc.(*components.PotionComponent).Consumed
	require.Len(t, consumed, 1)
	assert.Equal(t, instanceID, consumed[0].InstanceID)
	assert.True(t, consumed[0].Destroyed, "marked destroyed, not used up")
	assert.Equal(t, "Barrow Helm", consumed[0].Item.Name, "a copy kept for the record")
	_, exists := em.GetEntity(itemID)
	assert.False(t, exists, "the entity is gone")
	assert.Empty(t, bag.ItemIDs, "the id left the bag")
	assert.Equal(t, []uuid.UUID{itemID}, before, "the old slice is untouched")
}

// A find has no row: it leaves the bag and nothing is recorded. FS-DQ0VV §E R34.
func TestPotionSystem_DestroyItem_Find_RecordsNothing(t *testing.T) {
	em := ecs.NewEntityManager()
	d, itemID := bagHolder(em, components.NewItemComponent(uuid.New(), types.ItemTypeRing, "Tin Ring"))

	require.NoError(t, NewPotionSystem(em).DestroyItem(d, itemID))

	assert.False(t, d.HasComponent(ecs.ComponentTypePotion))
	_, exists := em.GetEntity(itemID)
	assert.False(t, exists)
}

// A delver out of play, or an item not in the bag, is refused and nothing
// changes. FS-DQ0VV §E R32.
func TestPotionSystem_DestroyItem_Refusals(t *testing.T) {
	t.Run("out of play", func(t *testing.T) {
		em := ecs.NewEntityManager()
		d, itemID := bagHolder(em, components.NewItemComponent(uuid.New(), types.ItemTypeRing, "Tin Ring"))
		hc, _ := d.GetComponent(ecs.ComponentTypeHealth)
		hc.(*components.HealthComponent).CurrentHealth = 0

		assert.ErrorIs(t, NewPotionSystem(em).DestroyItem(d, itemID), ErrUseOutOfPlay)
		_, exists := em.GetEntity(itemID)
		assert.True(t, exists)
	})
	t.Run("not in the bag", func(t *testing.T) {
		em := ecs.NewEntityManager()
		d, _ := bagHolder(em, components.NewItemComponent(uuid.New(), types.ItemTypeRing, "Tin Ring"))
		loose := em.CreateEntity()
		loose.AddComponent(components.NewItemComponent(uuid.New(), types.ItemTypeRing, "Iron Band"))

		assert.ErrorIs(t, NewPotionSystem(em).DestroyItem(d, loose.ID), ErrUseNotInBag)
		_, exists := em.GetEntity(loose.ID)
		assert.True(t, exists)
	})
	t.Run("in the bag but no item entity", func(t *testing.T) {
		em := ecs.NewEntityManager()
		d := delver(em, 0, 0)
		ghost := uuid.New()
		d.AddComponent(components.NewItemIDListComponent([]uuid.UUID{ghost}))

		assert.ErrorIs(t, NewPotionSystem(em).DestroyItem(d, ghost), ErrUseNotInBag)
	})
}
