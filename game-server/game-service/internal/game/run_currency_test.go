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

// A container's gold goes whole into its taker's pouch and its gem into the
// taker's count for it, when the taker is in no party; nobody else's
// changes. R8, R10.
func TestTakeRunCurrency_AContainersCurrencyGoesToItsTaker(t *testing.T) {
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
			_, taker := placeDelver(t, s, "warrior", 510, 500)
			_, other := placeDelver(t, s, "mage", 520, 500)
			chest := s.AddContainer(505, 500, components.ContainerKindChest)

			s.takeRunCurrency(tt.plunder, plunderSource{ContainerID: chest, X: 505, Y: 500}, taker.ID)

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

// withoutPlunder is the messages less any currency_plunder: what a chest's
// completed open sends besides telling its take (FS-T60CR §B R11).
func withoutPlunder(msgs []types.Message) []types.Message {
	var rest []types.Message
	for _, m := range msgs {
		if m.Action != string(constants.ActionCurrencyPlunder) {
			rest = append(rest, m)
		}
	}
	return rest
}

// partyRun is a run of three delvers in one party, taker first, and a chest
// beside them; every message sent is recorded. The run reads its parties from
// the view returned.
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
	}
	pc, _ := bodies[0].GetComponent(ecs.ComponentTypePlayer)
	pc.(*components.PlayerComponent).Username = "Ash"
	s.UseParties(view)
	return s, sent, view, members, bodies, s.AddContainer(505, 500, components.ContainerKindChest)
}

// A take's gold is split across the taker's party in play on the floor: each
// gets floor(gold / n) and the taker the remainder, and each is told their
// own share, yours only on the taker's. Gold smaller than the party still
// tells every sharer, with 0. FS-T60CR §B R9, R11.
func TestTakeRunCurrency_GoldIsSplitAcrossThePartyInPlay(t *testing.T) {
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

			s.takeRunCurrency(Plunder{Gold: tt.gold}, plunderSource{ContainerID: chest}, bodies[0].ID)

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
func TestTakeRunCurrency_OnlyThePartyInPlayShares(t *testing.T) {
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

			s.takeRunCurrency(Plunder{Gold: 30}, plunderSource{ContainerID: chest}, bodies[0].ID)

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

// A gem goes whole to the taker; every party member in play is told it, by
// name, with their gold share. FS-T60CR §B R10–R11.
func TestTakeRunCurrency_AGemIsToldToThePartyAndKeptByTheTaker(t *testing.T) {
	s, sent, _, members, bodies, chest := partyRun(t)

	s.takeRunCurrency(Plunder{Gold: 4, Gem: GemFulgurite}, plunderSource{ContainerID: chest}, bodies[0].ID)

	assert.Equal(t, components.RunCurrency{Gold: 2, Fulgurite: 1}, pouchOf(t, bodies[0]))
	for i, want := range []int{2, 1, 1} {
		if i > 0 {
			assert.Equal(t, components.RunCurrency{Gold: want}, pouchOf(t, bodies[i]), "a teammate's gem count is unchanged")
		}
		assert.Equal(t, []map[string]interface{}{{"taker": "Ash", "gold": want, "gem": "fulgurite", "yours": i == 0}},
			plunderSent(sent, members[i]), "member %d's message", i)
	}
}

// A source with no currency tells no one. FS-T60CR §B R11.
func TestTakeRunCurrency_NoCurrencyTellsNoOne(t *testing.T) {
	s, sent, _, members, bodies, chest := partyRun(t)

	s.takeRunCurrency(Plunder{Items: []uuid.UUID{uuid.New()}}, plunderSource{ContainerID: chest}, bodies[0].ID)

	for _, member := range members {
		assert.Empty(t, plunderSent(sent, member))
	}
}

// A run's chest opened through its timed open pays its taker what it rolled,
// once: on the first draw at 0 a floor-1 chest holds its least gold and a
// diamond, and a later open of it collects nothing. R8.
func TestOpenContainer_AChestPaysItsTakerOnce(t *testing.T) {
	s, player, chest := worldWithShutChest(t, RunBounds())
	s.chestRand = fixedRand{f: 0}
	delver := delverEntity(t, s, player)

	require.NoError(t, openThrough(t, s, player, chest.ID))
	want := components.RunCurrency{Gold: ChestCurrency.Gold.Min, Diamonds: 1}
	require.Equal(t, want, pouchOf(t, delver))

	require.NoError(t, s.openContainer(chest, openable(t, chest), delver.ID))
	assert.Equal(t, want, pouchOf(t, delver), "reopening adds nothing")
}

// A field's chest never changes a run currency, and the seam refuses
// currency outside a run. R12.
func TestRunCurrency_AFieldNeverChangesIt(t *testing.T) {
	t.Run("a field chest opened", func(t *testing.T) {
		forest, _, _ := builtForest(t, forestSeed)
		pool := dropSession()
		forest.itemPool, forest.lootRarities = pool.itemPool, pool.lootRarities
		forest.chestRand = fixedRand{f: 0}
		chest, player := firstChest(t, forest)

		require.NoError(t, forest.handleInteract(player, chest.ID))

		require.True(t, openable(t, chest).HasBeenOpened)
		assert.Equal(t, components.RunCurrency{}, pouchOf(t, delverEntity(t, forest, player)))
	})
	for _, bounds := range []WorldBounds{HubBounds(), {Type: types.WorldTypeField, Width: 1000, Height: 1000}} {
		t.Run("the seam in "+string(bounds.Type), func(t *testing.T) {
			s, _, _ := worldWithShutChest(t, bounds)
			_, taker := placeDelver(t, s, "warrior", 510, 500)

			s.takeRunCurrency(Plunder{Gold: 9, Gem: GemDiamond}, plunderSource{ContainerID: uuid.New()}, taker.ID)

			assert.Equal(t, components.RunCurrency{}, pouchOf(t, taker))
		})
	}
}

// pileHeld is the run currency a drop pile holds for its first opener.
func pileHeld(t *testing.T, pile *ecs.Entity) components.RunCurrency {
	t.Helper()
	cc, ok := pile.GetComponent(ecs.ComponentTypeContainer)
	require.True(t, ok)
	return cc.(*components.ContainerComponent).Held
}

// A kill's currency has no taker until its pile is opened: the seam holds it
// on the pile the kill laid, or lays an itemless one where the monster fell,
// and nobody's pouch changes yet. A plunder with neither gold nor a gem is no
// call at all. FS-T60CR §B R8; FS-KX24C §E R20.
func TestTakeRunCurrency_AKillsCurrencyIsHeldOnItsPile(t *testing.T) {
	killer := uuid.New()
	t.Run("currency alone lays an itemless pile", func(t *testing.T) {
		s, _ := containerSession(t, 500, 500)

		s.takeRunCurrency(Plunder{Gold: 3, Gem: GemDiamond}, plunderSource{X: 5, Y: 6, KillerMemberID: killer}, uuid.Nil)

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

		s.takeRunCurrency(Plunder{Gold: 7}, plunderSource{ContainerID: pile.ID, X: 5, Y: 6, KillerMemberID: killer}, uuid.Nil)

		assert.Len(t, allDropPiles(s), 1, "no second pile")
		assert.Equal(t, components.RunCurrency{Gold: 7}, pileHeld(t, pile))
	})
	t.Run("outside a run no pile holds it", func(t *testing.T) {
		for _, bounds := range []WorldBounds{HubBounds(), {Type: types.WorldTypeField, Width: 1000, Height: 1000}} {
			s, _, _ := worldWithShutChest(t, bounds)
			pile := CreateDropPileEntity(s.EntityManager, 5, 6, []uuid.UUID{uuid.New()})

			s.takeRunCurrency(Plunder{Gold: 7}, plunderSource{X: 5, Y: 6}, uuid.Nil)
			s.takeRunCurrency(Plunder{Gold: 7}, plunderSource{ContainerID: pile.ID, X: 5, Y: 6}, uuid.Nil)

			assert.Len(t, allDropPiles(s), 1, "no pile laid in "+string(bounds.Type))
			assert.Equal(t, components.RunCurrency{}, pileHeld(t, pile))
		}
	})
	t.Run("items alone are no call", func(t *testing.T) {
		s, _ := containerSession(t, 500, 500)
		log := debugLog(t)

		s.takeRunCurrency(Plunder{Items: []uuid.UUID{uuid.New()}}, plunderSource{}, uuid.Nil)

		assert.Empty(t, allDropPiles(s))
		assert.Empty(t, log.String())
	})
}

// A kill's pile pays the first delver to open it, through the same split and
// message as a chest's take, and is an empty pile after: a second open, by
// anyone, collects nothing. FS-T60CR §B R8–R11.
func TestOpenContainer_ADropPilePaysItsFirstOpenerOnce(t *testing.T) {
	t.Run("a solo delver", func(t *testing.T) {
		s, player := containerSession(t, 500, 500)
		delver := delverEntity(t, s, player)
		s.takeRunCurrency(Plunder{Gold: 6}, plunderSource{X: 505, Y: 500}, uuid.Nil)
		pile := allDropPiles(s)[0]

		require.NoError(t, s.handleInteract(player, pile.ID))
		require.Equal(t, components.RunCurrency{Gold: 6}, pouchOf(t, delver))

		require.NoError(t, s.openContainer(pile, openable(t, pile), delver.ID))
		assert.Equal(t, components.RunCurrency{Gold: 6}, pouchOf(t, delver), "reopening adds nothing")
		assert.Equal(t, components.RunCurrency{}, pileHeld(t, pile))
	})
	t.Run("a party of three", func(t *testing.T) {
		s, sent, _, members, bodies, _ := partyRun(t)
		s.takeRunCurrency(Plunder{Gold: 31, Gem: GemDiamond}, plunderSource{X: 515, Y: 500}, uuid.Nil)
		pile := allDropPiles(s)[0]

		require.NoError(t, s.handleInteract(members[0], pile.ID))
		require.NoError(t, s.openContainer(pile, openable(t, pile), bodies[1].ID))

		for i, want := range []components.RunCurrency{{Gold: 11, Diamonds: 1}, {Gold: 10}, {Gold: 10}} {
			assert.Equal(t, want, pouchOf(t, bodies[i]), "member %d's pouch", i)
			assert.Equal(t, []map[string]interface{}{{"taker": "Ash", "gold": want.Gold, "gem": "diamond", "yours": i == 0}},
				plunderSent(sent, members[i]), "member %d is told once", i)
		}
	})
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
