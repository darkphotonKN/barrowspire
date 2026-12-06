package serializer

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// onFloor stands the run-level entity on a floor of the run: one built on a
// cell grid of cellSize px (a dungeon floor, ADR-0061), or on none (0).
func onFloor(em *ecs.EntityManager, depth int, cellSize float64) {
	runLevel := em.CreateEntity()
	floor := components.NewFloorComponent(depth, 3)
	floor.CellSize = cellSize
	runLevel.AddComponent(floor)
}

// addDelver stands a delver at (x, y) with health hp; 0 lies dead.
func addDelver(em *ecs.EntityManager, id uuid.UUID, x, y float64, hp int) *ecs.Entity {
	e := em.CreateEntity()
	e.AddComponent(components.NewPlayerComponent(id, "mage", "delver", false))
	e.AddComponent(components.NewTransformComponent(x, y))
	e.AddComponent(components.NewVelocityComponent(0, 0, 200))
	e.AddComponent(components.NewItemIDListComponent(nil))
	health := components.NewHealthComponent(hp, 100)
	health.IsEliminated = hp <= 0
	e.AddComponent(health)
	return e
}

// addContainer stands a container of kind at (x, y), open or shut.
func addContainer(em *ecs.EntityManager, kind components.ContainerKind, x, y float64, open bool) *ecs.Entity {
	e := em.CreateEntity()
	container := components.NewContainerComponent(uuid.New())
	container.Kind = kind
	e.AddComponent(container)
	e.AddComponent(components.NewTransformComponent(x, y))
	e.AddComponent(components.NewOpenableComponent(open))
	e.AddComponent(components.NewItemIDListComponent(nil))
	return e
}

// addFixedInteractables stands a door, the switch, the escape door and stairs
// at (x, y): what a floor always shows, however far.
func addFixedInteractables(em *ecs.EntityManager, x, y float64) {
	door := em.CreateEntity()
	door.AddComponent(components.NewDoorComponent(40, 10))
	door.AddComponent(components.NewTransformComponent(x, y))

	sw := em.CreateEntity()
	sw.AddComponent(components.NewSwitchComponent(1))
	sw.AddComponent(components.NewTransformComponent(x, y))

	exit := em.CreateEntity()
	exit.AddComponent(components.NewEscapeDoorComponent())
	exit.AddComponent(components.NewTransformComponent(x, y))

	stairs := em.CreateEntity()
	stairs.AddComponent(components.NewStairsComponent(components.StairsUp))
	stairs.AddComponent(components.NewTransformComponent(x, y))
}

func monsterIDs(state *types.ClientGameState) []uuid.UUID {
	ids := make([]uuid.UUID, 0, len(state.Monsters))
	for _, m := range state.Monsters {
		ids = append(ids, m.EntityID)
	}
	return ids
}

func containerIDs(state *types.ClientGameState) []uuid.UUID {
	ids := make([]uuid.UUID, 0, len(state.Containers))
	for _, c := range state.Containers {
		ids = append(ids, c.EntityID)
	}
	return ids
}

// On a dungeon floor a recipient is sent the monsters (corpses included), drop
// piles and containers whose centre lies within 1600 px of its body, and every
// player, door, switch, escape door and stairs however far. FS-KE075 §G R36,
// ADR-0060 Decision 4.
func TestFormatStateToClientState_DungeonFloor_CutsDynamicEntitiesToTheInterestRadius(t *testing.T) {
	em := ecs.NewEntityManager()
	onFloor(em, 1, 80)
	me, far := uuid.New(), uuid.New()
	addDelver(em, me, 2000, 2000, 100)
	addDelver(em, far, 5600, 3700, 100)

	near := addMonster(em, "Troll", 2000+1599, 2000, 207, 207)
	corpse := addMonster(em, "Troll", 2000, 2000-1599, 0, 207)
	atEdge := addMonster(em, "Troll", 2000+960, 2000+1280, 207, 207) // exactly 1600
	beyond := addMonster(em, "Troll", 2000+1601, 2000, 207, 207)
	chest := addContainer(em, components.ContainerKindChest, 2000-1599, 2000, true)
	pile := addContainer(em, components.ContainerKindDropPile, 2000, 2000+1601, true)
	sack := addContainer(em, components.ContainerKindSack, 2000+1601, 2000+10, false)
	addFixedInteractables(em, 5700, 3800)

	s := NewStateSerializer(em, nil)
	backendState, err := s.SerializeBackendState(context.Background(), uuid.New(), types.WorldTypeRun, em.GetAllEntities())
	require.NoError(t, err)
	state := s.FormatStateToClientState(backendState, me)

	assert.ElementsMatch(t, []uuid.UUID{near.ID, corpse.ID, atEdge.ID}, monsterIDs(state))
	assert.NotContains(t, monsterIDs(state), beyond.ID)
	assert.ElementsMatch(t, []uuid.UUID{chest.ID}, containerIDs(state))
	assert.NotContains(t, containerIDs(state), pile.ID)
	assert.NotContains(t, containerIDs(state), sack.ID)

	require.Len(t, state.OtherPlayers, 1, "a teammate is always sent")
	assert.Equal(t, far, state.OtherPlayers[0].ID)
	assert.Len(t, state.Doors, 1)
	assert.Len(t, state.Switch, 1)
	assert.Len(t, state.EscapeDoor, 1)
	require.NotNil(t, state.Stairs)
	assert.Len(t, *state.Stairs, 1)

	// the far teammate is cut by its own centre: what lies by it, not by me
	theirs := s.FormatStateToClientState(backendState, far)
	assert.Empty(t, monsterIDs(theirs))
	assert.Empty(t, containerIDs(theirs))
}

// The way out rides `way_out` to every recipient, living, dead and escaped,
// however far, and its key is absent before it opens and once the pooled state
// is reset; the escape doors carry none of it. FS-R82P4 §D R17.
func TestFormatStateToClientState_WayOut_SentToEveryRecipientOnceOpen(t *testing.T) {
	em := ecs.NewEntityManager()
	onFloor(em, 3, 80)
	living, dead, escaped := uuid.New(), uuid.New(), uuid.New()
	addDelver(em, living, 2000, 2000, 100)
	addDelver(em, dead, 2100, 2000, 0)
	gone := addDelver(em, escaped, 2200, 2000, 100)
	pc, _ := gone.GetComponent(ecs.ComponentTypePlayer)
	pc.(*components.PlayerComponent).Escape = true
	addFixedInteractables(em, 2300, 2300)
	s := NewStateSerializer(em, nil)

	before, err := s.SerializeBackendState(context.Background(), uuid.New(), types.WorldTypeRun, em.GetAllEntities())
	require.NoError(t, err)
	raw, err := json.Marshal(s.FormatStateToClientState(before, living))
	require.NoError(t, err)
	assert.NotContains(t, string(raw), `"way_out"`, "absent until it opens")

	wayOut := em.CreateEntity()
	wayOut.AddComponent(components.NewWayOutComponent())
	wayOut.AddComponent(components.NewTransformComponent(7000, 2000)) // beyond any interest radius
	open, err := s.SerializeBackendState(context.Background(), uuid.New(), types.WorldTypeRun, em.GetAllEntities())
	require.NoError(t, err)
	for _, recipient := range []uuid.UUID{living, dead, escaped} {
		state := s.FormatStateToClientState(open, recipient)
		require.NotNil(t, state.WayOut, "recipient %s", recipient)
		assert.Equal(t, wayOut.ID, state.WayOut.EntityID)
		assert.Equal(t, types.Position{X: 7000, Y: 2000}, *state.WayOut.Position)
		assert.Len(t, state.EscapeDoor, 1, "the escape door is its own")
	}
	raw, err = json.Marshal(s.FormatStateToClientState(open, living))
	require.NoError(t, err)
	assert.Contains(t, string(raw), `"way_out":{"entity_id":"`+wayOut.ID.String()+`","position":{"x":7000,"y":2000}}`)

	em.RemoveEntity(wayOut.ID)
	after, err := s.SerializeBackendState(context.Background(), uuid.New(), types.WorldTypeRun, em.GetAllEntities())
	require.NoError(t, err)
	assert.Nil(t, s.FormatStateToClientState(after, living).WayOut, "a reset state holds none")
}

// A recipient with no living body here (dead, escaped, left behind) is cut by
// every living, in-play member's body, so a spectator sees what the watched
// teammate sees; with no member alive nothing is cut. FS-KE075 §G R37.
func TestFormatStateToClientState_DungeonFloor_CentresOfARecipientWithoutABody(t *testing.T) {
	type at struct{ x, y float64 }
	byA, byB, byMe := at{2500 + 100, 0}, at{5000, 3000 - 100}, at{0 + 50, 0 + 50}
	dead := func(_ *components.PlayerComponent, h *components.HealthComponent) {
		h.CurrentHealth, h.IsEliminated = 0, true
	}

	tests := []struct {
		name     string
		resolve  func(*components.PlayerComponent, *components.HealthComponent)
		hpA, hpB int
		wantNear []at
	}{
		{"dead, two living members: the union of theirs", dead, 100, 100, []at{byA, byB}},
		{"escaped, one living member: theirs alone",
			func(p *components.PlayerComponent, _ *components.HealthComponent) { p.Escape = true },
			100, 0, []at{byA}},
		{"left behind, one living member: theirs alone",
			func(p *components.PlayerComponent, h *components.HealthComponent) {
				p.LeftBehind = true
				dead(p, h)
			},
			0, 100, []at{byB}},
		{"dead and no member alive: nothing is cut", dead, 0, 0, []at{byA, byB, byMe}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			em := ecs.NewEntityManager()
			onFloor(em, 1, 80)
			me := uuid.New()
			mine := addDelver(em, me, 0, 0, 100)
			pc, _ := mine.GetComponent(ecs.ComponentTypePlayer)
			hc, _ := mine.GetComponent(ecs.ComponentTypeHealth)
			tt.resolve(pc.(*components.PlayerComponent), hc.(*components.HealthComponent))
			addDelver(em, uuid.New(), 2500, 0, tt.hpA)
			addDelver(em, uuid.New(), 5000, 3000, tt.hpB)

			monsterAt := map[uuid.UUID]at{}
			for _, p := range []at{byA, byB, byMe} {
				monsterAt[addMonster(em, "Troll", p.x, p.y, 207, 207).ID] = p
			}

			s := NewStateSerializer(em, nil)
			backendState, err := s.SerializeBackendState(context.Background(), uuid.New(), types.WorldTypeRun, em.GetAllEntities())
			require.NoError(t, err)
			state := s.FormatStateToClientState(backendState, me)

			got := make([]at, 0)
			for _, id := range monsterIDs(state) {
				got = append(got, monsterAt[id])
			}
			assert.ElementsMatch(t, tt.wantNear, got)
		})
	}
}

// A floor with no cell grid (floors 2–3 today) is never cut, and nor is the
// hub: every entity goes to every recipient as before. FS-KE075 §G R39,
// ADR-0060 Decision 4; FS-JMQ16 §G R29 (a field is cut, below).
func TestFormatStateToClientState_NoCellGrid_NothingIsCut(t *testing.T) {
	tests := []struct {
		name  string
		world types.WorldType
		floor bool
	}{
		{"a run's floor 2", types.WorldTypeRun, true},
		{"the hub", types.WorldTypeHub, false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			em := ecs.NewEntityManager()
			if tt.floor {
				onFloor(em, 2, 0)
			}
			me := uuid.New()
			addDelver(em, me, 0, 0, 100)
			far := addMonster(em, "Troll", 5000, 3000, 207, 207)
			chest := addContainer(em, components.ContainerKindChest, 5000, 3000, false)

			s := NewStateSerializer(em, nil)
			backendState, err := s.SerializeBackendState(context.Background(), uuid.New(), tt.world, em.GetAllEntities())
			require.NoError(t, err)
			state := s.FormatStateToClientState(backendState, me)

			assert.Equal(t, []uuid.UUID{far.ID}, monsterIDs(state))
			assert.Equal(t, []uuid.UUID{chest.ID}, containerIDs(state))
		})
	}
}

// addNPC stands a resident named name at (x, y).
func addNPC(em *ecs.EntityManager, name string, x, y float64) *ecs.Entity {
	e := em.CreateEntity()
	e.AddComponent(components.NewNPCComponent(name, components.NPCFunctionStoryteller))
	e.AddComponent(components.NewTransformComponent(x, y))
	return e
}

// addLorePiece stands a lore object, a shrine, at (x, y).
func addLorePiece(em *ecs.EntityManager, x, y float64) *ecs.Entity {
	e := em.CreateEntity()
	e.AddComponent(&components.LorePieceComponent{Kind: components.LoreShrine})
	e.AddComponent(components.NewTransformComponent(x, y))
	return e
}

// addGate stands a gate at (x, y).
func addGate(em *ecs.EntityManager, x, y float64) *ecs.Entity {
	e := em.CreateEntity()
	e.AddComponent(components.NewGateComponent(components.GateDestinationFen, &components.GateArrival{X: x, Y: y}))
	e.AddComponent(components.NewTransformComponent(x, y))
	e.AddComponent(components.NewInteractableComponent(80))
	return e
}

// addDormantProp stands a dormant slot's prop, a sarcophagus, at (x, y).
func addDormantProp(em *ecs.EntityManager, x, y float64, occupied bool) *ecs.Entity {
	e := em.CreateEntity()
	e.AddComponent(&components.DormantPropComponent{Prop: components.DormantPropSarcophagus, Occupied: occupied})
	e.AddComponent(components.NewTransformComponent(x, y))
	return e
}

func idsOf[T any](list []T, id func(T) uuid.UUID) []uuid.UUID {
	ids := make([]uuid.UUID, 0, len(list))
	for _, e := range list {
		ids = append(ids, id(e))
	}
	return ids
}

// In a field each recipient is sent the monsters, containers, NPCs, lore
// objects and dormant props within 1600 px of its body in play, else of any body in play; with
// nobody in play nothing is cut. Every player and gate is sent wherever it
// stands. FS-JMQ16 §G R27, R29, D14, D23; FS-THHST §E′ R23.
func TestFormatStateToClientState_Field_CutsMonstersContainersNPCsAndLoreToTheInterestRadius(t *testing.T) {
	tests := []struct {
		name     string
		myHP     int
		wantNear bool // only the near ones sent; false: all sent
	}{
		{"my body in play: cut by it", 100, true},
		{"every body fallen: nothing is cut", 0, false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			em := ecs.NewEntityManager()
			me, other := uuid.New(), uuid.New()
			addDelver(em, me, 2000, 2000, tt.myHP)
			addDelver(em, other, 6000, 2000, 0)

			nearMonster := addMonster(em, "Boar", 2000+1500, 2000, 40, 40)
			farMonster := addMonster(em, "Boar", 2000+1700, 2000, 40, 40)
			nearPile := addContainer(em, components.ContainerKindDropPile, 2000, 2000+1500, true)
			farPile := addContainer(em, components.ContainerKindDropPile, 2000, 2000+1700, true)
			nearNPC := addNPC(em, "Mosswick", 2000-1500, 2000)
			farNPC := addNPC(em, "Mosswick", 2000-1700, 2000)
			nearLore := addLorePiece(em, 2000, 2000-1500)
			farLore := addLorePiece(em, 2000, 2000-1700)
			nearProp := addDormantProp(em, 2000+1000, 2000+1000, true)
			farProp := addDormantProp(em, 2000+1300, 2000+1300, true)
			farGate := addGate(em, 6000, 6000)

			s := NewStateSerializer(em, nil)
			backendState, err := s.SerializeBackendState(context.Background(), uuid.New(), types.WorldTypeField, em.GetAllEntities())
			require.NoError(t, err)
			state := s.FormatStateToClientState(backendState, me)

			wantMonsters := []uuid.UUID{nearMonster.ID, farMonster.ID}
			wantContainers := []uuid.UUID{nearPile.ID, farPile.ID}
			wantNPCs := []uuid.UUID{nearNPC.ID, farNPC.ID}
			wantLore := []uuid.UUID{nearLore.ID, farLore.ID}
			wantProps := []uuid.UUID{nearProp.ID, farProp.ID}
			if tt.wantNear {
				wantMonsters, wantContainers, wantNPCs, wantLore = wantMonsters[:1], wantContainers[:1], wantNPCs[:1], wantLore[:1]
				wantProps = wantProps[:1]
			}
			assert.ElementsMatch(t, wantMonsters, monsterIDs(state))
			assert.ElementsMatch(t, wantContainers, containerIDs(state))
			assert.ElementsMatch(t, wantNPCs, idsOf(state.NPCs, func(n *types.NPCState) uuid.UUID { return n.EntityID }))
			assert.ElementsMatch(t, wantLore, idsOf(state.SealPieces, func(p *types.SealPieceState) uuid.UUID { return p.EntityID }))
			assert.ElementsMatch(t, wantProps, idsOf(state.DormantProps, func(p *types.DormantPropState) uuid.UUID { return p.EntityID }))

			require.Len(t, state.OtherPlayers, 1, "every player is sent")
			assert.Equal(t, other, state.OtherPlayers[0].ID)
			assert.Equal(t, []uuid.UUID{farGate.ID}, idsOf(state.Gates, func(g *types.GateState) uuid.UUID { return g.EntityID }), "every gate is sent")
		})
	}
}

// A seated character's race, gender and appearance ride its player entry:
// its own current_player and every other_players entry, in every world. The
// race bonus never does: it is already in the body's attributes. FS-KHVYR §E
// R23–R24.
func TestFormatStateToClientState_EveryPlayerEntryCarriesTheRace(t *testing.T) {
	for _, world := range everyWorld {
		t.Run(string(world), func(t *testing.T) {
			w := newPartyWorld()
			player := playerOf(t, w.em, w.wren)
			player.Race, player.Gender = "orc", "female"
			player.Appearance = types.Appearance{Hairstyle: 2, HairColour: 3, SkinShade: 2}
			want := map[string]any{"hairstyle": float64(2), "hair_colour": float64(3), "skin_shade": float64(2)}

			raw, own := wireFor(t, w.em, world, w.wren)
			me := own["current_player"].(map[string]any)
			assert.Equal(t, "orc", me["race"])
			assert.Equal(t, "female", me["gender"])
			assert.Equal(t, want, me["appearance"])
			assert.NotContains(t, raw, "race_bonus")

			for viewer, id := range map[string]uuid.UUID{"party member": w.mage, "stranger": w.stranger} {
				others := w.frameFor(t, world, id)
				require.Contains(t, others, w.wren, viewer)
				assert.Equal(t, "orc", others[w.wren]["race"], viewer)
				assert.Equal(t, "female", others[w.wren]["gender"], viewer)
				assert.Equal(t, want, others[w.wren]["appearance"], viewer)
			}
		})
	}
}

// A character in play with no race (built before races, on a pod on the old
// code) sends none of the three, never empty or null; a raced one with all
// picks at 0 still sends its appearance. FS-KHVYR §E R23, Edge States.
func TestFormatStateToClientState_NoRaceSendsNoneOfTheThree(t *testing.T) {
	w := newPartyWorld()
	raced := playerOf(t, w.em, w.mage)
	raced.Race, raced.Gender = "human", "male"

	_, own := wireFor(t, w.em, types.WorldTypeHub, w.wren)
	me := own["current_player"].(map[string]any)
	seenByMage := w.frameFor(t, types.WorldTypeHub, w.mage)[w.wren]
	for _, field := range []string{"race", "gender", "appearance"} {
		assert.NotContains(t, me, field)
		assert.NotContains(t, seenByMage, field)
	}

	others := w.frameFor(t, types.WorldTypeHub, w.wren)
	assert.Equal(t, map[string]any{"hairstyle": float64(0), "hair_colour": float64(0), "skin_shade": float64(0)}, others[w.mage]["appearance"])
}

func playerOf(t *testing.T, em *ecs.EntityManager, memberID uuid.UUID) *components.PlayerComponent {
	t.Helper()
	pc, _ := delverOf(t, em, memberID).GetComponent(ecs.ComponentTypePlayer)
	return pc.(*components.PlayerComponent)
}

// A field with dormant slots carries each prop as `dormant_props`: its entity,
// kind, point and whether it is occupied. The hub, a run and a field with
// none leave the key out. A woken monster's `rise` is its action on the
// wire. FS-THHST §E′ R22, R23; AC "the state broadcast carries rise ... and
// dormant_props". I-THHST-4.
func TestFormatStateToClientState_DormantPropsAndTheRise(t *testing.T) {
	tests := []struct {
		name      string
		worldType types.WorldType
		props     bool
	}{
		{"a field with dormant slots", types.WorldTypeField, true},
		{"a field with none", types.WorldTypeField, false},
		{"the hub", types.WorldTypeHub, false},
		{"a run", types.WorldTypeRun, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			em := ecs.NewEntityManager()
			me := uuid.New()
			addDelver(em, me, 500, 500, 100)
			risen := addMonster(em, "Troll", 700, 500, 40, 40)
			monster, _ := risen.GetComponent(ecs.ComponentTypeEnemy)
			monster.(*components.MonsterComponent).Action = components.MonsterActionRise
			var shut, opened *ecs.Entity
			if tt.props {
				shut = addDormantProp(em, 600, 600, true)
				opened = addDormantProp(em, 700, 500, false)
			}

			s := NewStateSerializer(em, nil)
			backendState, err := s.SerializeBackendState(context.Background(), uuid.New(), tt.worldType, em.GetAllEntities())
			require.NoError(t, err)
			sent, err := json.Marshal(s.FormatStateToClientState(backendState, me))
			require.NoError(t, err)
			var wire struct {
				Monsters     []struct{ Action string } `json:"monsters"`
				DormantProps *[]map[string]any         `json:"dormant_props"`
			}
			require.NoError(t, json.Unmarshal(sent, &wire))

			require.Len(t, wire.Monsters, 1)
			assert.Equal(t, "rise", wire.Monsters[0].Action)
			if !tt.props {
				assert.Nil(t, wire.DormantProps, "the key is absent")
				return
			}
			require.NotNil(t, wire.DormantProps)
			assert.ElementsMatch(t, []map[string]any{
				{"entity_id": shut.ID.String(), "prop": "sarcophagus", "position": map[string]any{"x": 600.0, "y": 600.0}, "occupied": true},
				{"entity_id": opened.ID.String(), "prop": "sarcophagus", "position": map[string]any{"x": 700.0, "y": 500.0}, "occupied": false},
			}, *wire.DormantProps)
		})
	}
}

// A personal container is the recipient's own (FS-RSRDG §Change: Tomb loot
// 2026-12-06 TL3, TL5): a member with their own copy of one is sent the copy
// in place of the shut container; every other recipient is sent the shut
// container and never anyone's copy. Neither the copy's owner nor its
// container's name rides the wire.
func TestFormatStateToClientState_PersonalContainersAreTheRecipientsOwn(t *testing.T) {
	em := ecs.NewEntityManager()
	owner, other := uuid.New(), uuid.New()
	containerID := uuid.New()
	place := func(c *components.ContainerComponent, open bool) *ecs.Entity {
		e := em.CreateEntity()
		e.AddComponent(c)
		e.AddComponent(components.NewTransformComponent(300, 300))
		e.AddComponent(&components.OpenableComponent{IsOpen: open, HasBeenOpened: open})
		e.AddComponent(components.NewItemIDListComponent(nil))
		return e
	}
	shared := place(&components.ContainerComponent{ContainerID: containerID, Kind: components.ContainerKindUrn, Personal: "west_chamber_urn"}, false)
	own := place(&components.ContainerComponent{ContainerID: containerID, Kind: components.ContainerKindUrn, Personal: "west_chamber_urn", OwnCopyOf: owner, LockedFor: 60}, true)
	chest := place(components.NewContainerComponent(uuid.New()), false)

	serializer := NewStateSerializer(em, nil)
	backend, err := serializer.SerializeBackendState(context.Background(), uuid.New(), types.WorldTypeField, em.GetAllEntities())
	require.NoError(t, err)

	sent := func(player uuid.UUID) map[uuid.UUID]bool {
		ids := map[uuid.UUID]bool{}
		for _, c := range serializer.FormatStateToClientState(backend, player).Containers {
			ids[c.EntityID] = true
		}
		return ids
	}
	assert.Equal(t, map[uuid.UUID]bool{own.ID: true, chest.ID: true}, sent(owner))
	assert.Equal(t, map[uuid.UUID]bool{shared.ID: true, chest.ID: true}, sent(other))
	assert.Len(t, backend.Containers, 3, "the shared state is left whole")

	raw, err := json.Marshal(serializer.FormatStateToClientState(backend, owner).Containers)
	require.NoError(t, err)
	assert.NotContains(t, string(raw), owner.String())
	assert.NotContains(t, string(raw), "west_chamber_urn")
	assert.Contains(t, string(raw), `"kind":"urn"`)
}
