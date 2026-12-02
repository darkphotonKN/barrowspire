package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-T60CR §A R1, R4–R5; §B R8 (chests, sacks and drop piles), R10, R12. I-T60CR-3, I-T60CR-5.

// pouchOf is the body's run currency, all 0 when it holds none yet.
func pouchOf(t *testing.T, body *ecs.Entity) components.RunCurrency {
	t.Helper()
	return heldRunCurrency(body)
}

// fillPouch gives the body the run currency given.
func fillPouch(body *ecs.Entity, counts components.RunCurrency) {
	rc := components.NewRunCurrencyComponent()
	rc.Add(counts)
	body.AddComponent(rc)
}

// heldOpen holds the plunder's currency on the container through the seam
// and stands it open, as its first open leaves it.
func heldOpen(t *testing.T, s *Session, containerID uuid.UUID, p Plunder) *ecs.Entity {
	t.Helper()
	container, ok := s.EntityManager.GetEntity(containerID)
	require.True(t, ok)
	s.holdRunCurrency(p, plunderSource{ContainerID: containerID})
	openable(t, container).IsOpen = true
	return container
}

// takeAll is the member's take of the container's gold, then its gem.
func takeAll(t *testing.T, s *Session, member, containerID uuid.UUID) {
	t.Helper()
	require.NoError(t, s.takeCurrency(member, containerID, types.CurrencyPartGold))
	require.NoError(t, s.takeCurrency(member, containerID, types.CurrencyPartGem))
}

// listedCurrency is the currency the container's state lists to the member;
// nil when it lists none.
func listedCurrency(t *testing.T, s *Session, member, containerID uuid.UUID) *types.ContainerCurrency {
	t.Helper()
	for _, c := range runState(t, s, member).Containers {
		if c.EntityID == containerID {
			return c.Currency
		}
	}
	require.Failf(t, "container not sent", "%s", containerID)
	return nil
}

// A container's gold taken goes whole into its taker's pouch and its gem
// taken into the taker's count for it, when the taker is in no party;
// nobody else's changes. R8, R10.
func TestTakeCurrency_AContainersCurrencyGoesToItsTaker(t *testing.T) {
	tests := []struct {
		name    string
		plunder Plunder
		want    components.RunCurrency
	}{
		{"gold", Plunder{Gold: 30}, components.RunCurrency{Gold: 30}},
		{"gold and a diamond", Plunder{Gold: 4, Gem: GemDiamond}, components.RunCurrency{Gold: 4, Diamonds: 1}},
		{"a fulgurite alone", Plunder{Gem: GemFulgurite}, components.RunCurrency{Fulgurite: 1}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s, _ := containerSession(t, 500, 500)
			takerID, taker := placeDelver(t, s, "warrior", 510, 500)
			_, other := placeDelver(t, s, "mage", 520, 500)
			chest := s.AddContainer(505, 500, components.ContainerKindChest)
			heldOpen(t, s, chest, tt.plunder)

			if tt.plunder.Gold > 0 {
				require.NoError(t, s.takeCurrency(takerID, chest, types.CurrencyPartGold))
			}
			if tt.plunder.Gem != GemNone {
				require.NoError(t, s.takeCurrency(takerID, chest, types.CurrencyPartGem))
			}

			assert.Equal(t, tt.want, pouchOf(t, taker))
			assert.Equal(t, components.RunCurrency{}, pouchOf(t, other), "a teammate's pouch is unchanged")
		})
	}
}

// partyOf is a fixed party view: player id → party id.
type partyOf map[uuid.UUID]uuid.UUID

func (p partyOf) Snapshot() map[uuid.UUID]uuid.UUID { return p }

// plunderSent is the currency_plunder payloads sent to a member, in order,
// as they go on the wire.
func plunderSent(sent *recordingSender, member uuid.UUID) []map[string]interface{} {
	var got []map[string]interface{}
	for _, m := range sent.to(member) {
		if m.Action == string(constants.ActionCurrencyPlunder) {
			got = append(got, m.Payload)
		}
	}
	return got
}

// partyRun is a run of three delvers in one party, named Ash, Birch and
// Cinder, and a chest beside them; every message sent is recorded. The run
// reads its parties from the view returned.
func partyRun(t *testing.T) (*Session, *recordingSender, partyOf, [3]uuid.UUID, [3]*ecs.Entity, uuid.UUID) {
	t.Helper()
	s, _ := containerSession(t, 0, 0)
	sent := &recordingSender{}
	s.sender = sent
	var members [3]uuid.UUID
	var bodies [3]*ecs.Entity
	party := uuid.New()
	view := partyOf{}
	for i, class := range []string{"warrior", "mage", "rogue"} {
		members[i], bodies[i] = placeDelver(t, s, class, 510+float64(i)*10, 500)
		view[members[i]] = party
		pc, _ := bodies[i].GetComponent(ecs.ComponentTypePlayer)
		pc.(*components.PlayerComponent).Username = []string{"Ash", "Birch", "Cinder"}[i]
	}
	s.UseParties(view)
	return s, sent, view, members, bodies, s.AddContainer(505, 500, components.ContainerKindChest)
}

// A take's gold is split across the taker's party in play on the floor: each
// gets floor(gold / n) and the taker the remainder, and each is told their
// own share, yours only on the taker's. Gold smaller than the party still
// tells every sharer, with 0. FS-T60CR §B R9, R11.
func TestTakeCurrency_GoldIsSplitAcrossThePartyInPlay(t *testing.T) {
	tests := []struct {
		name string
		gold int
		want [3]int
	}{
		{"31 gold in a party of three", 31, [3]int{11, 10, 10}},
		{"2 gold in a party of three", 2, [3]int{2, 0, 0}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s, sent, view, members, bodies, chest := partyRun(t)
			// a delver in another party shares nothing and hears nothing
			stranger, strangerBody := placeDelver(t, s, "warrior", 560, 500)
			view[stranger] = uuid.New()
			heldOpen(t, s, chest, Plunder{Gold: tt.gold})

			require.NoError(t, s.takeCurrency(members[0], chest, types.CurrencyPartGold))

			for i := range members {
				assert.Equal(t, components.RunCurrency{Gold: tt.want[i]}, pouchOf(t, bodies[i]), "member %d's pouch", i)
				assert.Equal(t, []map[string]interface{}{{"taker": "Ash", "gold": tt.want[i], "yours": i == 0}},
					plunderSent(sent, members[i]), "member %d's message", i)
			}
			assert.Equal(t, components.RunCurrency{}, pouchOf(t, strangerBody))
			assert.Empty(t, plunderSent(sent, stranger))
		})
	}
}

// A party member dead, escaped or left behind is no sharer: no share, no
// message, not in the divisor. One in a disconnect grace still stands on the
// floor, so they share. FS-T60CR §B R9.
func TestTakeCurrency_OnlyThePartyInPlayShares(t *testing.T) {
	tests := []struct {
		name   string
		absent func(body *ecs.Entity)
		want   [3]int
	}{
		{"a dead member", func(body *ecs.Entity) {
			hc, _ := body.GetComponent(ecs.ComponentTypeHealth)
			hc.(*components.HealthComponent).CurrentHealth = 0
		}, [3]int{15, 15, 0}},
		{"an escaped member", func(body *ecs.Entity) {
			pc, _ := body.GetComponent(ecs.ComponentTypePlayer)
			pc.(*components.PlayerComponent).Escape = true
		}, [3]int{15, 15, 0}},
		{"a member left behind", func(body *ecs.Entity) {
			pc, _ := body.GetComponent(ecs.ComponentTypePlayer)
			pc.(*components.PlayerComponent).LeftBehind = true
		}, [3]int{15, 15, 0}},
		// the grace is the host's: the body is untouched and in play
		{"a member in a disconnect grace", func(*ecs.Entity) {}, [3]int{10, 10, 10}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s, sent, _, members, bodies, chest := partyRun(t)
			tt.absent(bodies[2])
			heldOpen(t, s, chest, Plunder{Gold: 30})

			require.NoError(t, s.takeCurrency(members[0], chest, types.CurrencyPartGold))

			for i := range members {
				assert.Equal(t, components.RunCurrency{Gold: tt.want[i]}, pouchOf(t, bodies[i]), "member %d's pouch", i)
			}
			if tt.want[2] == 0 {
				assert.Empty(t, plunderSent(sent, members[2]), "no sharer, no message")
			} else {
				assert.Len(t, plunderSent(sent, members[2]), 1)
			}
		})
	}
}

// Gold and a gem in one source are two takes, each its own click, and either
// may come first: the one taken leaves the other listed. A gem goes whole to
// whoever takes it, and every party member in play is told it by name, with
// no gold; the gold's take tells each their share. FS-T60CR §B R8, R10–R11.
func TestTakeCurrency_GoldAndAGemAreTwoTakes(t *testing.T) {
	t.Run("the gold first", func(t *testing.T) {
		s, sent, _, members, bodies, chest := partyRun(t)
		heldOpen(t, s, chest, Plunder{Gold: 4, Gem: GemFulgurite})

		require.NoError(t, s.takeCurrency(members[0], chest, types.CurrencyPartGold))
		assert.Equal(t, &types.ContainerCurrency{Gem: "fulgurite"}, listedCurrency(t, s, members[0], chest), "the gem stays listed")
		require.NoError(t, s.takeCurrency(members[1], chest, types.CurrencyPartGem))

		assert.Nil(t, listedCurrency(t, s, members[0], chest), "the key goes")
		for i, want := range []components.RunCurrency{{Gold: 2}, {Gold: 1, Fulgurite: 1}, {Gold: 1}} {
			assert.Equal(t, want, pouchOf(t, bodies[i]), "member %d's pouch", i)
			assert.Equal(t, []map[string]interface{}{
				{"taker": "Ash", "gold": want.Gold, "yours": i == 0},
				{"taker": "Birch", "gold": 0, "gem": "fulgurite", "yours": i == 1},
			}, plunderSent(sent, members[i]), "member %d's messages", i)
		}
	})
	t.Run("the gem first", func(t *testing.T) {
		s, _, _, members, bodies, chest := partyRun(t)
		heldOpen(t, s, chest, Plunder{Gold: 3, Gem: GemDiamond})

		require.NoError(t, s.takeCurrency(members[2], chest, types.CurrencyPartGem))
		assert.Equal(t, &types.ContainerCurrency{Gold: 3}, listedCurrency(t, s, members[0], chest), "the gold stays listed")
		require.NoError(t, s.takeCurrency(members[2], chest, types.CurrencyPartGold))

		for i, want := range []components.RunCurrency{{Gold: 1}, {Gold: 1}, {Gold: 1, Diamonds: 1}} {
			assert.Equal(t, want, pouchOf(t, bodies[i]), "member %d's pouch", i)
		}
	})
}

// A take is refused, and changes no pouch and tells no one, when the
// container is out of reach, shut, or no longer (or never) holds the part
// taken. A full bag does not refuse it: currency takes no slot. FS-T60CR §B R8,
// R11.
func TestTakeCurrency_RefusedChangesNoPouch(t *testing.T) {
	tests := []struct {
		name    string
		setUp   func(t *testing.T, s *Session, chest *ecs.Entity, taker *ecs.Entity)
		part    types.CurrencyPart
		wantErr error
	}{
		{"out of reach", func(t *testing.T, _ *Session, _ *ecs.Entity, taker *ecs.Entity) {
			transformOf(t, taker).X += 3 * constants.DefaultInteractableRange
		}, types.CurrencyPartGold, ErrOutOfRange},
		{"a shut container", func(t *testing.T, _ *Session, chest *ecs.Entity, _ *ecs.Entity) {
			openable(t, chest).IsOpen = false
		}, types.CurrencyPartGold, ErrContainerClosed},
		{"gold already taken", func(t *testing.T, s *Session, chest *ecs.Entity, _ *ecs.Entity) {
			containerOf(t, chest).Held.Gold = 0
		}, types.CurrencyPartGold, ErrCurrencyNotHeld},
		{"a gem never held", func(t *testing.T, s *Session, chest *ecs.Entity, _ *ecs.Entity) {
			containerOf(t, chest).Held.Diamonds = 0
		}, types.CurrencyPartGem, ErrCurrencyNotHeld},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s, sent, _, members, bodies, chestID := partyRun(t)
			chest := heldOpen(t, s, chestID, Plunder{Gold: 9, Gem: GemDiamond})
			tt.setUp(t, s, chest, bodies[0])
			before := containerOf(t, chest).Held

			err := s.takeCurrency(members[0], chestID, tt.part)

			require.ErrorIs(t, err, tt.wantErr)
			assert.Equal(t, before, containerOf(t, chest).Held, "the container keeps what it held")
			for i := range members {
				assert.Equal(t, components.RunCurrency{}, pouchOf(t, bodies[i]), "member %d's pouch", i)
				assert.Empty(t, plunderSent(sent, members[i]), "member %d is told nothing", i)
			}
		})
	}
	t.Run("a full bag takes it", func(t *testing.T) {
		s, player := containerSession(t, 500, 500)
		body := delverEntity(t, s, player)
		fillBag(t, s, body.ID, BagCapacity)
		chest := s.AddContainer(505, 500, components.ContainerKindChest)
		heldOpen(t, s, chest, Plunder{Gold: 5, Gem: GemDiamond})

		takeAll(t, s, player, chest)

		assert.Equal(t, components.RunCurrency{Gold: 5, Diamonds: 1}, pouchOf(t, body))
	})
}

// A take from out of reach is refused too_far to the taker alone. FS-310T5 §F R28.
func TestTakeCurrency_OutOfReachRepliesTooFar(t *testing.T) {
	s, sent, _, members, bodies, chestID := partyRun(t)
	heldOpen(t, s, chestID, Plunder{Gold: 9})
	transformOf(t, bodies[0]).X += 3 * constants.DefaultInteractableRange

	require.ErrorIs(t, s.takeCurrency(members[0], chestID, types.CurrencyPartGold), ErrOutOfRange)

	replies := sent.to(members[0])
	require.NotEmpty(t, replies)
	assert.Equal(t, string(constants.ActionInteract), replies[len(replies)-1].Action)
	assert.Equal(t, RefusalTooFar, replies[len(replies)-1].Payload["reason"])
}

// A take of nothing tells no one. FS-T60CR §B R11.
func TestTakeCurrency_NoCurrencyTellsNoOne(t *testing.T) {
	s, sent, _, members, _, chest := partyRun(t)
	heldOpen(t, s, chest, Plunder{Items: []uuid.UUID{uuid.New()}})

	assert.ErrorIs(t, s.takeCurrency(members[0], chest, types.CurrencyPartGold), ErrCurrencyNotHeld)

	for _, member := range members {
		assert.Empty(t, plunderSent(sent, member))
	}
}

// A run's chest opened through its timed open takes nothing: on the first
// draw at 0 a floor-1 chest holds its least gold and a diamond, listed in its
// state until taken. The opener's take of the gold adds it to their pouch,
// once, and the gem stays until taken; a reopening holds nothing more. R8.
func TestOpenContainer_AChestHoldsItsCurrencyForATake(t *testing.T) {
	s, player, chest := worldWithShutChest(t, RunBounds())
	s.chestRand = fixedRand{f: 0}
	delver := delverEntity(t, s, player)

	require.NoError(t, openThrough(t, s, player, chest.ID))
	held := components.RunCurrency{Gold: ChestCurrency.Gold.Min, Diamonds: 1}
	require.Equal(t, components.RunCurrency{}, pouchOf(t, delver), "the open takes nothing")
	require.Equal(t, held, containerOf(t, chest).Held)
	assert.Equal(t, &types.ContainerCurrency{Gold: ChestCurrency.Gold.Min, Gem: "diamond"}, listedCurrency(t, s, player, chest.ID))

	require.NoError(t, s.takeCurrency(player, chest.ID, types.CurrencyPartGold))
	assert.Equal(t, components.RunCurrency{Gold: ChestCurrency.Gold.Min}, pouchOf(t, delver))
	assert.ErrorIs(t, s.takeCurrency(player, chest.ID, types.CurrencyPartGold), ErrCurrencyNotHeld, "a second take")
	assert.Equal(t, components.RunCurrency{Gold: ChestCurrency.Gold.Min}, pouchOf(t, delver), "adds nothing")

	require.NoError(t, s.openContainer(chest, openable(t, chest)))
	assert.Equal(t, components.RunCurrency{Diamonds: 1}, containerOf(t, chest).Held, "reopening holds nothing more")
}

// A field's chest never holds a run currency and its take is refused, and the
// seam holds no currency outside a run. R12.
func TestRunCurrency_AFieldNeverChangesIt(t *testing.T) {
	t.Run("a field chest opened", func(t *testing.T) {
		forest, _, _ := builtForest(t, forestSeed)
		pool := dropSession()
		forest.itemPool, forest.lootRarities = pool.itemPool, pool.lootRarities
		forest.chestRand = fixedRand{f: 0}
		chest, player := firstChest(t, forest)

		require.NoError(t, forest.handleInteract(player, chest.ID))

		require.True(t, openable(t, chest).HasBeenOpened)
		assert.Equal(t, components.RunCurrency{}, containerOf(t, chest).Held)
		assert.ErrorIs(t, forest.takeCurrency(player, chest.ID, types.CurrencyPartGold), ErrCurrencyNotHeld)
		assert.Equal(t, components.RunCurrency{}, pouchOf(t, delverEntity(t, forest, player)))
	})
	for _, bounds := range []WorldBounds{HubBounds(), {Type: types.WorldTypeField, Width: 1000, Height: 1000}} {
		t.Run("the seam in "+string(bounds.Type), func(t *testing.T) {
			s, _, chest := worldWithShutChest(t, bounds)

			s.holdRunCurrency(Plunder{Gold: 9, Gem: GemDiamond}, plunderSource{ContainerID: chest.ID})

			assert.Equal(t, components.RunCurrency{}, containerOf(t, chest).Held)
		})
	}
}

// pileHeld is the run currency a drop pile holds for a take.
func pileHeld(t *testing.T, pile *ecs.Entity) components.RunCurrency {
	t.Helper()
	return containerOf(t, pile).Held
}

// A kill's currency has no taker: the seam holds it on the pile the kill
// laid, or lays an itemless one where the monster fell, and nobody's pouch
// changes. A plunder with neither gold nor a gem is no call at all. FS-T60CR
// §B R8; FS-KX24C §E R20.
func TestHoldRunCurrency_AKillsCurrencyIsHeldOnItsPile(t *testing.T) {
	killer := uuid.New()
	t.Run("currency alone lays an itemless pile", func(t *testing.T) {
		s, _ := containerSession(t, 500, 500)

		s.holdRunCurrency(Plunder{Gold: 3, Gem: GemDiamond}, plunderSource{X: 5, Y: 6, KillerMemberID: killer})

		piles := allDropPiles(s)
		require.Len(t, piles, 1)
		tc, _ := piles[0].GetComponent(ecs.ComponentTypeTransform)
		assert.Equal(t, [2]float64{5, 6}, [2]float64{tc.(*components.TransformComponent).X, tc.(*components.TransformComponent).Y})
		assert.Empty(t, pileItemIDs(t, piles[0]))
		assert.Equal(t, components.RunCurrency{Gold: 3, Diamonds: 1}, pileHeld(t, piles[0]))
		for _, e := range s.EntityManager.GetAllEntities() {
			assert.Equal(t, components.RunCurrency{}, pouchOf(t, e))
		}
	})
	t.Run("the kill's own pile holds it", func(t *testing.T) {
		s, _ := containerSession(t, 500, 500)
		pile := CreateDropPileEntity(s.EntityManager, 5, 6, []uuid.UUID{uuid.New()})

		s.holdRunCurrency(Plunder{Gold: 7}, plunderSource{ContainerID: pile.ID, X: 5, Y: 6, KillerMemberID: killer})

		assert.Len(t, allDropPiles(s), 1, "no second pile")
		assert.Equal(t, components.RunCurrency{Gold: 7}, pileHeld(t, pile))
	})
	t.Run("outside a run no pile holds it", func(t *testing.T) {
		for _, bounds := range []WorldBounds{HubBounds(), {Type: types.WorldTypeField, Width: 1000, Height: 1000}} {
			s, _, _ := worldWithShutChest(t, bounds)
			pile := CreateDropPileEntity(s.EntityManager, 5, 6, []uuid.UUID{uuid.New()})

			s.holdRunCurrency(Plunder{Gold: 7}, plunderSource{X: 5, Y: 6})
			s.holdRunCurrency(Plunder{Gold: 7}, plunderSource{ContainerID: pile.ID, X: 5, Y: 6})

			assert.Len(t, allDropPiles(s), 1, "no pile laid in "+string(bounds.Type))
			assert.Equal(t, components.RunCurrency{}, pileHeld(t, pile))
		}
	})
	t.Run("items alone are no call", func(t *testing.T) {
		s, _ := containerSession(t, 500, 500)
		log := debugLog(t)

		s.holdRunCurrency(Plunder{Items: []uuid.UUID{uuid.New()}}, plunderSource{})

		assert.Empty(t, allDropPiles(s))
		assert.Empty(t, log.String())
	})
}

// A kill's pile holds its currency through its open, and it is the first
// delver to take it who gets it, once, through the same split and message as
// a chest's: the delver who opened the pile has no claim. A pile holding
// currency alone stays, listed, until it is taken. FS-T60CR §B R8–R11.
func TestTakeCurrency_ADropPilesCurrencyGoesToItsFirstTaker(t *testing.T) {
	t.Run("a solo delver", func(t *testing.T) {
		s, player := containerSession(t, 500, 500)
		delver := delverEntity(t, s, player)
		s.holdRunCurrency(Plunder{Gold: 6}, plunderSource{X: 505, Y: 500})
		pile := allDropPiles(s)[0]

		require.NoError(t, s.handleInteract(player, pile.ID))
		ticks(s, 3)
		require.Equal(t, components.RunCurrency{}, pouchOf(t, delver), "the open takes nothing")
		require.Len(t, allDropPiles(s), 1, "the pile stays")
		require.Equal(t, &types.ContainerCurrency{Gold: 6}, listedCurrency(t, s, player, pile.ID))

		require.NoError(t, s.takeCurrency(player, pile.ID, types.CurrencyPartGold))
		assert.ErrorIs(t, s.takeCurrency(player, pile.ID, types.CurrencyPartGold), ErrCurrencyNotHeld)
		assert.Equal(t, components.RunCurrency{Gold: 6}, pouchOf(t, delver), "taken once")
		assert.Nil(t, listedCurrency(t, s, player, pile.ID))
	})
	t.Run("a party of three", func(t *testing.T) {
		s, sent, _, members, bodies, _ := partyRun(t)
		s.holdRunCurrency(Plunder{Gold: 31, Gem: GemDiamond}, plunderSource{X: 515, Y: 500})
		pile := allDropPiles(s)[0]

		require.NoError(t, s.handleInteract(members[0], pile.ID))
		require.NoError(t, s.takeCurrency(members[1], pile.ID, types.CurrencyPartGold))
		require.NoError(t, s.takeCurrency(members[2], pile.ID, types.CurrencyPartGem))
		assert.ErrorIs(t, s.takeCurrency(members[0], pile.ID, types.CurrencyPartGold), ErrCurrencyNotHeld, "the opener has no claim")

		for i, want := range []components.RunCurrency{{Gold: 10}, {Gold: 11}, {Gold: 10, Diamonds: 1}} {
			assert.Equal(t, want, pouchOf(t, bodies[i]), "member %d's pouch", i)
			assert.Equal(t, []map[string]interface{}{
				{"taker": "Birch", "gold": want.Gold, "yours": i == 1},
				{"taker": "Cinder", "gold": 0, "gem": "diamond", "yours": i == 2},
			}, plunderSent(sent, members[i]), "member %d is told each take once", i)
		}
	})
}

// An interact naming a container and a currency part is a take, routed on
// the tick: the gold lands in the pouch once, a second click on it is
// refused quietly, and the container is not opened or touched otherwise.
// FS-T60CR §B R8.
func TestSession_AnInteractNamingCurrencyIsATake(t *testing.T) {
	s, player := containerSession(t, 500, 500)
	delver := delverEntity(t, s, player)
	s.holdRunCurrency(Plunder{Gold: 8}, plunderSource{X: 505, Y: 500})
	pile := allDropPiles(s)[0]
	take := func() types.ClientPackage {
		return clientMessage(constants.ActionInteract, player, map[string]interface{}{"entity_id": pile.ID.String(), "currency": "gold"})
	}
	log := debugLog(t)

	runConcurrently(t, s, []types.ClientPackage{take(), take()})

	assert.Equal(t, components.RunCurrency{Gold: 8}, pouchOf(t, delver))
	assert.NotContains(t, log.String(), "level=ERROR", "the second take is refused quietly")
}

// A delver settled as a death loses their whole run currency: nothing of it
// lands in a container or a pile or with a teammate, on the tick they fall or
// when removed in play (a grace run out, a forfeit). An escape leaves it in
// place for banking (§C). R4–R5.
func TestSettle_ADeathLosesTheRunCurrencyAnEscapeKeepsIt(t *testing.T) {
	full := components.RunCurrency{Gold: 40, Diamonds: 2, Fulgurite: 1}
	t.Run("a fall", func(t *testing.T) {
		s, _, _ := settlingRun(t)
		fallen, body := seatedDelver(t, s, "warrior", 300, 300)
		_, mate := seatedDelver(t, s, "mage", 600, 300)
		fillPouch(body, full)
		fillPouch(mate, components.RunCurrency{Gold: 5})
		before := len(containers(s))

		s.settleDeath(fallen)

		assert.Equal(t, components.RunCurrency{}, pouchOf(t, body))
		assert.Equal(t, components.RunCurrency{Gold: 5}, pouchOf(t, mate), "no teammate gains it")
		assert.Len(t, containers(s), before, "nothing of it is dropped")
	})
	t.Run("removed in play", func(t *testing.T) {
		s, emitter, _ := settlingRun(t)
		dropped, body := seatedDelver(t, s, "warrior", 300, 300)
		_, mate := seatedDelver(t, s, "mage", 600, 300)
		fillPouch(body, full)
		before := len(containers(s))
		s.isRunning = true

		s.RemovePlayer(dropped.String())
		tick(s)

		require.Equal(t, []string{dropped.String()}, emitter.settledMembers())
		assert.Equal(t, components.RunCurrency{}, pouchOf(t, body))
		assert.Equal(t, components.RunCurrency{}, pouchOf(t, mate))
		assert.Len(t, containers(s), before, "nothing of it is dropped")
	})
	t.Run("an escape", func(t *testing.T) {
		s, _, _ := settlingRun(t)
		escapee, body := seatedDelver(t, s, "warrior", 300, 300)
		seatedDelver(t, s, "mage", 600, 300)
		fillPouch(body, full)

		s.handlePlayerEscape(escapee)

		assert.Equal(t, full, pouchOf(t, body))
	})
}

// An escape's settlement carries the run currency as it stands at the
// settlement, after the merchant's take from the pouch; a death's carries
// none, whether it falls on the tick or is removed with no tick running, and
// a leave after the escape settles nothing more. FS-T60CR §A R4–R5, §C R13,
// R15, I-T60CR-6.
func TestSettle_OnlyAnEscapeCarriesTheRunCurrencyToBanking(t *testing.T) {
	full := components.RunCurrency{Gold: 40, Diamonds: 1}
	t.Run("an escape, after a merchant's take", func(t *testing.T) {
		s, emitter, _ := settlingRun(t)
		escapee, body := seatedDelver(t, s, "warrior", 300, 300)
		seatedDelver(t, s, "mage", 600, 300)
		fillPouch(body, components.RunCurrency{Gold: 55, Diamonds: 1})
		require.Equal(t, 15, runCurrencyOf(body).TakeGold(15))

		s.handlePlayerEscape(escapee)
		s.RemovePlayer(escapee.String())

		require.Len(t, emitter.settlements, 1, "the leave after it settles nothing more")
		assert.Equal(t, full, emitter.settlements[0].Player.RunCurrency)
	})
	t.Run("a fall", func(t *testing.T) {
		s, emitter, _ := settlingRun(t)
		fallen, body := seatedDelver(t, s, "warrior", 300, 300)
		seatedDelver(t, s, "mage", 600, 300)
		fillPouch(body, full)

		s.settleDeath(fallen)

		require.Len(t, emitter.settlements, 1)
		assert.True(t, emitter.settlements[0].Player.RunCurrency.IsZero())
	})
	t.Run("removed with no tick running", func(t *testing.T) {
		s, emitter, _ := settlingRun(t)
		dropped, body := seatedDelver(t, s, "warrior", 300, 300)
		seatedDelver(t, s, "mage", 600, 300)
		fillPouch(body, full)

		s.RemovePlayer(dropped.String())

		require.Len(t, emitter.settlements, 1)
		assert.True(t, emitter.settlements[0].Player.RunCurrency.IsZero())
	})
}

// The run's end carries the run currency of each escaped body it settles, and
// none for a body still in play or dead. FS-T60CR §A R5, §C R13.
func TestRawMatchState_OnlyEscapedBodiesCarryTheirRunCurrency(t *testing.T) {
	s, _, _ := settlingRun(t)
	escapee, escaped := seatedDelver(t, s, "warrior", 300, 300)
	_, inPlay := seatedDelver(t, s, "mage", 600, 300)
	fillPouch(escaped, components.RunCurrency{Gold: 7, Fulgurite: 1})
	fillPouch(inPlay, components.RunCurrency{Gold: 9})
	pc, _ := escaped.GetComponent(ecs.ComponentTypePlayer)
	pc.(*components.PlayerComponent).Escape = true

	state := s.getRawMatchState(nil)

	byMember := map[string]types.RunCurrency{}
	for _, p := range state.Players {
		byMember[p.MemberID] = p.RunCurrency
	}
	require.Len(t, byMember, 2)
	assert.Equal(t, components.RunCurrency{Gold: 7, Fulgurite: 1}, byMember[escapee.String()])
	assert.True(t, byMember[s.playerEntityIDToPlayerID[inPlay.ID].String()].IsZero())
}
