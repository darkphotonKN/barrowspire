package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §A R7, story 30. I-VHYYH-2.

// placedNPCs is every NPC standing in em: the NPC component of each entity
// that carries one.
func placedNPCs(em *ecs.EntityManager) []*components.NPCComponent {
	var npcs []*components.NPCComponent
	for _, entity := range em.GetAllEntities() {
		if c, ok := entity.GetComponent(ecs.ComponentTypeNPC); ok {
			npcs = append(npcs, c.(*components.NPCComponent))
		}
	}
	return npcs
}

// placedNPCsByWorld is every world's placed NPCs: the hub's and each field's,
// as a channel of it is built.
func placedNPCsByWorld(t *testing.T) map[string][]*components.NPCComponent {
	t.Helper()
	worlds := map[string][]*components.NPCComponent{"hub": placedNPCs(builtHub().EntityManager)}
	for _, place := range FieldPlaces() {
		layout, err := place.Layout.Layout()
		require.NoError(t, err, "field %s lays out", place.ID)
		field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
		field.InitialFieldMapObjects(place, layout)
		worlds[string(place.ID)] = placedNPCs(field.EntityManager)
	}
	return worlds
}

// Every NPC placed in the hub or a field carries a non-empty NPC id, unique
// within its world.
func TestPlacedNPCs_EveryWorld_EachHasAUniqueNonEmptyID(t *testing.T) {
	for world, npcs := range placedNPCsByWorld(t) {
		t.Run(world, func(t *testing.T) {
			seen := map[string]string{}
			for _, npc := range npcs {
				assert.NotEmpty(t, npc.ID, "%s has an NPC id", npc.Name)
				if other, dup := seen[npc.ID]; dup {
					t.Errorf("%s and %s share the NPC id %q", other, npc.Name, npc.ID)
				}
				seen[npc.ID] = npc.Name
			}
		})
	}
}

// The ids are frozen map data: each NPC the worlds place keeps the id the
// quest definitions name it by. The Warden is the Elder, the hub's
// storyteller (FS-0XMCP §Requirements 23); the Confessor keeps the chapel.
func TestPlacedNPCs_EveryWorld_HaveTheirFrozenIDs(t *testing.T) {
	want := map[string]map[string]string{
		"hub": {
			"warden": "Elder", "quartermaster": "Quartermaster",
			"cottar": "Cottar", "herbwife": "Herbwife", "woodcutter": "Woodcutter", "bellringer": "Bellringer",
			"alewife": "Alewife", "drover": "Drover", "gravedigger": "Gravedigger", "pilgrim": "Pilgrim",
			"smith": "Smith", "confessor": "Confessor", "penitent": "Penitent", "chandler": "Chandler",
			"goodwife": "Goodwife", "ploughman": "Ploughman", "keener": "Keener", "widower": "Widower",
			"veteran": "Veteran", "notice_board": "Notice Board",
		},
		string(FieldGentleMeadows):   {"old_mosswick": "Old Mosswick"},
		string(FieldForlornFen):      {"mother_silt": "Mother Silt"},
		string(FieldWayfarersRoad):   {"brother_wend": "Brother Wend"},
		string(FieldGreywoldBarrens): {"gatewarden": "Gatewarden"},
		string(FieldAshmarSands):     {"ishra": "Ishra"},
		string(FieldAinVeshan): {
			"tamsa": "Tamsa", "kemmat": "Kemmat", "ferrand": "Master Ferrand", "yessa": "Old Yessa", "nim": "Nim",
		},
	}

	for world, npcs := range placedNPCsByWorld(t) {
		t.Run(world, func(t *testing.T) {
			got := map[string]string{}
			for _, npc := range npcs {
				got[npc.ID] = npc.Name
			}
			if want[world] == nil {
				assert.Empty(t, got, "%s places no NPC", world)
				return
			}
			assert.Equal(t, want[world], got)
		})
	}
}

// The quest samples name the Warden and the Confessor by id: each stands in
// the hub under it, keeping the function the game gives them.
func TestPlacedNPCs_Hub_WardenAndConfessorKeepTheirFunctions(t *testing.T) {
	byID := map[string]*components.NPCComponent{}
	for _, npc := range placedNPCs(builtHub().EntityManager) {
		byID[npc.ID] = npc
	}

	require.Contains(t, byID, "warden")
	assert.Equal(t, components.NPCFunctionStoryteller, byID["warden"].Function, "the Warden is the storyteller")
	require.Contains(t, byID, "confessor")
	assert.Equal(t, components.NPCFunctionConfessor, byID["confessor"].Function)
}

// An NPC's id is the map data's literal, not its display name's: a renamed NPC
// keeps its id, whichever kind of NPC it is.
func TestCreateNPCEntities_RenamedNPC_KeepsItsID(t *testing.T) {
	em := ecs.NewEntityManager()
	entities := map[string]*ecs.Entity{
		"function NPC":   CreateFunctionNPCEntity(em, hubNPC{ID: "warden", Name: "Grey Elder", Function: components.NPCFunctionStoryteller}),
		"resident":       CreateResidentEntity(em, hubResident{ID: "cottar", Name: "Old Cottar"}),
		"fixed resident": CreateFixedResidentEntity(em, FixedResident{ID: "smith", Name: "Master Smith"}),
	}
	want := map[string]string{"function NPC": "warden", "resident": "cottar", "fixed resident": "smith"}

	for kind, entity := range entities {
		t.Run(kind, func(t *testing.T) {
			c, ok := entity.GetComponent(ecs.ComponentTypeNPC)
			require.True(t, ok)
			assert.Equal(t, want[kind], c.(*components.NPCComponent).ID)
		})
	}
}

// NPCIDs, the set the startup wiring validates quest definitions against, is
// exactly the ids the hub and the fields place: one more or one fewer and a
// definition is refused or passed wrongly (FS-VHYYH §A R6). I-VHYYH-3.
func TestNPCIDs_EveryWorld_AreTheIDsTheWorldsPlace(t *testing.T) {
	placed := map[string]bool{}
	for _, npcs := range placedNPCsByWorld(t) {
		for _, npc := range npcs {
			placed[npc.ID] = true
		}
	}

	ids, err := NPCIDs()
	require.NoError(t, err)

	got := map[string]bool{}
	for _, id := range ids {
		assert.False(t, got[id], "%q is listed once", id)
		got[id] = true
	}
	assert.Equal(t, placed, got)
}

// The notice board is an NPC the hub places, so NPCIDs lists it and a quest
// definition may name it as its quest giver. FS-S7HGK §A R2.
func TestNPCIDs_Hub_ListsTheNoticeBoard(t *testing.T) {
	ids, err := NPCIDs()
	require.NoError(t, err)

	assert.Contains(t, ids, "notice_board")
}
