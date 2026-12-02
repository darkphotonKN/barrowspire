package game

import (
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-HRH2J §D Requirements 31–39; Edge States "Bag exactly full", "Stale client
// state", "Over capacity at ship". I-HRH2J-1.

// fillBag puts n fresh items straight into the delver's bag.
func fillBag(t *testing.T, s *Session, playerEntityID uuid.UUID, n int) {
	t.Helper()
	for range n {
		carried(t, s, playerEntityID, pickupBread)
	}
}

// A pickup is taken while the bag has room and refused once its items and the
// party's carried keys come to BagCapacity or more: the container keeps the
// item at its place, the bag loses nothing, the item is free to take again,
// and no reply is sent. R33, R36, R37, R39; FS-310T5 §F R30.
func TestHandleInteract_BagCapacity(t *testing.T) {
	tests := []struct {
		name    string
		inBag   int
		carry   func(*Session)
		wantErr error
	}{
		{"room for one more", BagCapacity - 1, nil, nil},
		{"bag exactly full", BagCapacity, nil, ErrBagFull},
		{"bag already over capacity", BagCapacity + 1, nil, ErrBagFull},
		{"a carried key fills the last space", BagCapacity - 1, func(s *Session) { carryStairKey(s, false) }, ErrBagFull},
		{"room for one more beside a carried key", BagCapacity - 2, carryReliquaryKey, nil},
		{"three keys take three spaces", BagCapacity - 3, carryAllKeys, ErrBagFull},
		{"a broken seal's key takes none", BagCapacity - 1, func(s *Session) { carryStairKey(s, true) }, nil},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s, dispatcher := equipRun(t, nil)
			playerID, delver := placeDelver(t, s, "warrior", 500, 500)
			fillBag(t, s, delver.ID, tt.inBag)
			if tt.carry != nil {
				tt.carry(s)
			}
			bagBefore := slices.Clone(inventory(t, s, delver.ID).ItemIDs)
			before, target, after := s.AddItem(pickupBread), s.AddItem(pickupBread), s.AddItem(pickupBread)
			chestID := openChest(t, s, 530, 500, before, target, after)

			err := s.handleInteract(playerID, target)

			if tt.wantErr == nil {
				require.NoError(t, err)
				assert.Len(t, inventory(t, s, delver.ID).ItemIDs, tt.inBag+1)
				assert.Equal(t, target, inventory(t, s, delver.ID).ItemIDs[tt.inBag], "the item goes on the end")
				assert.Equal(t, []uuid.UUID{before, after}, itemList(t, s, chestID).ItemIDs, "the item left the chest")
				return
			}
			require.ErrorIs(t, err, tt.wantErr)
			assert.Equal(t, bagBefore, inventory(t, s, delver.ID).ItemIDs, "the bag keeps every item, nothing added")
			assert.Equal(t, []uuid.UUID{before, target, after}, itemList(t, s, chestID).ItemIDs, "the item stays at its place")
			_, held := s.containerInteractedCache[target]
			assert.False(t, held, "a refused pickup releases the item")
			assert.Empty(t, dispatcher.sent, "the refusal sends nothing")
		})
	}
}

// An unequip into a full bag is refused and the item stays worn; with room it
// comes off to the end of the bag. Equipping is never refused for capacity: a
// swap is net-zero and an equip into an empty slot shrinks the bag. R34, R35, R39.
func TestHandleEquip_BagCapacity(t *testing.T) {
	sword := types.ItemConfig{TemplateID: uuid.New(), ItemType: types.ItemTypeWeapon, Name: "Sword"}

	t.Run("unequip into a full bag is refused", func(t *testing.T) {
		s, dispatcher := equipRun(t, nil)
		playerEntityID := s.AddPlayer(uuid.New(), types.CharacterInPlay{Name: "Wren", Class: "warrior", Level: 3}, "")
		worn := carried(t, s, playerEntityID, sword)
		require.NoError(t, s.handleEquip(constants.ActionEquip, playerEntityID, worn))
		fillBag(t, s, playerEntityID, BagCapacity)
		bagBefore := slices.Clone(inventory(t, s, playerEntityID).ItemIDs)

		err := s.handleEquip(constants.ActionUnequip, playerEntityID, worn)

		require.ErrorIs(t, err, ErrBagFull)
		assert.Equal(t, []uuid.UUID{worn}, wornIDs(t, s, playerEntityID), "the item stays worn")
		assert.Equal(t, bagBefore, inventory(t, s, playerEntityID).ItemIDs, "the bag is unchanged")
		assert.Empty(t, dispatcher.sent, "the refusal sends nothing")
	})

	// FS-310T5 §F R30
	t.Run("unequip into a bag a carried key fills is refused", func(t *testing.T) {
		s, _ := equipRun(t, nil)
		playerEntityID := s.AddPlayer(uuid.New(), types.CharacterInPlay{Name: "Wren", Class: "warrior", Level: 3}, "")
		worn := carried(t, s, playerEntityID, sword)
		require.NoError(t, s.handleEquip(constants.ActionEquip, playerEntityID, worn))
		fillBag(t, s, playerEntityID, BagCapacity-1)
		carryCageKey(s)
		bagBefore := slices.Clone(inventory(t, s, playerEntityID).ItemIDs)

		err := s.handleEquip(constants.ActionUnequip, playerEntityID, worn)

		require.ErrorIs(t, err, ErrBagFull)
		assert.Equal(t, []uuid.UUID{worn}, wornIDs(t, s, playerEntityID), "the item stays worn")
		assert.Equal(t, bagBefore, inventory(t, s, playerEntityID).ItemIDs, "the bag is unchanged")
	})

	t.Run("unequip with room goes to the end of the bag", func(t *testing.T) {
		s, _ := equipRun(t, nil)
		playerEntityID := s.AddPlayer(uuid.New(), types.CharacterInPlay{Name: "Wren", Class: "warrior", Level: 3}, "")
		worn := carried(t, s, playerEntityID, sword)
		require.NoError(t, s.handleEquip(constants.ActionEquip, playerEntityID, worn))
		fillBag(t, s, playerEntityID, BagCapacity-1)

		require.NoError(t, s.handleEquip(constants.ActionUnequip, playerEntityID, worn))

		bag := inventory(t, s, playerEntityID).ItemIDs
		assert.Len(t, bag, BagCapacity)
		assert.Equal(t, worn, bag[len(bag)-1])
		assert.Empty(t, wornIDs(t, s, playerEntityID))
	})

	t.Run("equip swap at full is allowed", func(t *testing.T) {
		s, _ := equipRun(t, nil)
		playerEntityID := s.AddPlayer(uuid.New(), types.CharacterInPlay{Name: "Wren", Class: "warrior", Level: 3}, "")
		first := carried(t, s, playerEntityID, sword)
		require.NoError(t, s.handleEquip(constants.ActionEquip, playerEntityID, first))
		fillBag(t, s, playerEntityID, BagCapacity-1)
		second := carried(t, s, playerEntityID, sword)
		require.Len(t, inventory(t, s, playerEntityID).ItemIDs, BagCapacity)

		require.NoError(t, s.handleEquip(constants.ActionEquip, playerEntityID, second))

		bag := inventory(t, s, playerEntityID).ItemIDs
		assert.Len(t, bag, BagCapacity, "a swap is net-zero")
		assert.Equal(t, first, bag[len(bag)-1], "the swapped-out item goes on the end")
		assert.Equal(t, []uuid.UUID{second}, wornIDs(t, s, playerEntityID))
	})

	// FS-310T5 §F R30
	t.Run("equip swap at items and keys full is allowed", func(t *testing.T) {
		s, _ := equipRun(t, nil)
		playerEntityID := s.AddPlayer(uuid.New(), types.CharacterInPlay{Name: "Wren", Class: "warrior", Level: 3}, "")
		first := carried(t, s, playerEntityID, sword)
		require.NoError(t, s.handleEquip(constants.ActionEquip, playerEntityID, first))
		fillBag(t, s, playerEntityID, BagCapacity-2)
		second := carried(t, s, playerEntityID, sword)
		carryReliquaryKey(s)

		require.NoError(t, s.handleEquip(constants.ActionEquip, playerEntityID, second))

		assert.Len(t, inventory(t, s, playerEntityID).ItemIDs, BagCapacity-1, "a swap is net-zero")
		assert.Equal(t, []uuid.UUID{second}, wornIDs(t, s, playerEntityID))
	})

	t.Run("equip into an empty slot at full shrinks the bag", func(t *testing.T) {
		s, _ := equipRun(t, nil)
		playerEntityID := s.AddPlayer(uuid.New(), types.CharacterInPlay{Name: "Wren", Class: "warrior", Level: 3}, "")
		fillBag(t, s, playerEntityID, BagCapacity-1)
		item := carried(t, s, playerEntityID, sword)

		require.NoError(t, s.handleEquip(constants.ActionEquip, playerEntityID, item))

		assert.Len(t, inventory(t, s, playerEntityID).ItemIDs, BagCapacity-1)
		assert.Equal(t, []uuid.UUID{item}, wornIDs(t, s, playerEntityID))
	})
}

// A field pile's pickup is held to the same cap: at full the item stays in the
// pile. R33.
func TestFieldPile_BagFull_ItemStaysInThePile(t *testing.T) {
	field := lootedField(t)
	killer := visitor(t, field, fieldWren)
	pile, itemID := landPile(t, field, killer)
	body := delverEntity(t, field, killer)
	fillBag(t, field, body.ID, BagCapacity-len(inventory(t, field, body.ID).ItemIDs))
	bagBefore := slices.Clone(inventory(t, field, body.ID).ItemIDs)

	require.ErrorIs(t, pickUp(t, field, killer, itemID), ErrBagFull)

	assert.Equal(t, []uuid.UUID{itemID}, pileItemIDs(t, pile), "the item stays in the pile")
	assert.Equal(t, bagBefore, inventory(t, field, body.ID).ItemIDs, "the bag is unchanged")
}

// Taking a party key never reads the bag: with BagCapacity items in it each
// key is taken, the party carries it, and the bag, now over capacity, keeps
// every item. FS-310T5 §F R31; FS-HRH2J R36.
func TestTakeKey_FullBag_TakenAndEveryItemKept(t *testing.T) {
	tests := []struct {
		name string
		lay  func(t *testing.T) (s *Session, delver uuid.UUID, key uuid.UUID)
	}{
		{"the stair key", func(t *testing.T) (*Session, uuid.UUID, uuid.UUID) {
			k := newKeyRun(t, 7, 1)
			k.search(t, k.delvers[0])
			ticks(k.s, searchTicks)
			key, ok := stairKeyOf(k.s)
			require.True(t, ok)
			keyAt := transformOf(t, key)
			delver := transformOf(t, delverEntity(t, k.s, k.delvers[0]))
			delver.X, delver.Y = keyAt.X+20, keyAt.Y
			return k.s, k.delvers[0], key.ID
		}},
		{"the reliquary key", func(t *testing.T) (*Session, uuid.UUID, uuid.UUID) {
			s, ids, bodies := reliquaryRun(t, 3, 1)
			key := onlyEntity(t, s, ecs.ComponentTypeChallengePiece)
			standAtFixture(t, bodies[0], key)
			return s, ids[0], key.ID
		}},
		{"the cage key", func(t *testing.T) (*Session, uuid.UUID, uuid.UUID) {
			s, ids, bodies := captivesRun(t, 3, 1)
			key := keyOnTheGround(t, s)
			standAtFixture(t, bodies[0], key)
			ticks(s, 10)
			return s, ids[0], key.ID
		}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s, delver, key := tt.lay(t)
			body := delverEntity(t, s, delver)
			fillBag(t, s, body.ID, BagCapacity-len(inventory(t, s, body.ID).ItemIDs))
			bagBefore := slices.Clone(inventory(t, s, body.ID).ItemIDs)

			require.NoError(t, s.handleInteract(delver, key))

			_, lies := s.EntityManager.GetEntity(key)
			assert.False(t, lies, "the key is taken")
			assert.Equal(t, 1, s.carriedKeys(), "the party carries it")
			assert.Equal(t, bagBefore, inventory(t, s, body.ID).ItemIDs, "the bag keeps every item")
		})
	}
}
