package game

import (
	"math"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-29KSH § Change: A resident stops while a player talks to them, R42–R47.
// I-VHYYH-19.

// besideNPC is how far from a resident a talker stands in these tests: inside
// talk range, outside the resident's body, so no push moves either of them.
const besideNPC = 50.0

// npcNamed is the world's NPC entity with the NPC id.
func npcNamed(t *testing.T, s *Session, npcID string) *ecs.Entity {
	t.Helper()
	for _, entity := range s.EntityManager.GetAllEntities() {
		npc, isNPC := entity.GetComponent(ecs.ComponentTypeNPC)
		if isNPC && npc.(*components.NPCComponent).ID == npcID {
			return entity
		}
	}
	t.Fatalf("no NPC %q in this world", npcID)
	return nil
}

func npcComponent(t *testing.T, s *Session, npcID string) *components.NPCComponent {
	t.Helper()
	npc, _ := npcNamed(t, s, npcID).GetComponent(ecs.ComponentTypeNPC)
	return npc.(*components.NPCComponent)
}

// residentAt is where the resident stands now.
func residentAt(t *testing.T, s *Session, npcID string) components.TransformComponent {
	t.Helper()
	return *transformOf(t, npcNamed(t, s, npcID))
}

// hubWithTalkerBesideCottar is the hub with Wren standing beside the Cottar,
// a wandering resident, measured by a tick.
func hubWithTalkerBesideCottar(t *testing.T) (*Session, uuid.UUID) {
	t.Helper()
	hub := builtHub()
	x, y := npcStands(t, hub, "cottar")
	wren := talkerAt(t, hub, runWren, x+besideNPC, y)
	return hub, wren
}

// A conversation opened beside a wandering resident stops them on the tick:
// they stand where they are however long it runs, and walk on once it
// closes. R43, R45 (closed).
func TestNPCConversation_OpenStopsTheResident_CloseLetsThemWalkOn(t *testing.T) {
	hub, wren := hubWithTalkerBesideCottar(t)
	// Wren stands besideNPC wherever the Cottar has walked since
	at := residentAt(t, hub, "cottar")
	moveBody(t, hub, wren, at.X+besideNPC, at.Y)

	hub.openConversation(wren, "cottar")
	tick(hub)
	stood := residentAt(t, hub, "cottar")
	ticks(hub, 150) // five seconds: past any pause, so a free resident would walk

	assert.True(t, npcComponent(t, hub, "cottar").Listening)
	assert.Equal(t, stood.X, residentAt(t, hub, "cottar").X, "a resident in conversation stands")
	assert.Equal(t, stood.Y, residentAt(t, hub, "cottar").Y, "a resident in conversation stands")

	hub.closeConversation(wren, "cottar")
	ticks(hub, 150)

	assert.False(t, npcComponent(t, hub, "cottar").Listening)
	after := residentAt(t, hub, "cottar")
	assert.False(t, after.X == stood.X && after.Y == stood.Y, "let go, the resident walks on")
}

// The resident turns to the player who opened a conversation with them last,
// and back to the one before when that one closes; free, they face nowhere
// in particular. R46, R47.
func TestNPCConversation_FacesTheLatestTalker(t *testing.T) {
	hub, wren := hubWithTalkerBesideCottar(t)
	at := residentAt(t, hub, "cottar")
	moveBody(t, hub, wren, at.X+besideNPC, at.Y)
	kaelen, _ := seatCharacter(t, hub, runKaelen)
	moveBody(t, hub, kaelen, at.X, at.Y+besideNPC)
	npc := npcComponent(t, hub, "cottar")

	hub.openConversation(wren, "cottar")
	tick(hub)
	assert.InDelta(t, 1.0, npc.FacingX, 0.01, "towards Wren, east")
	assert.InDelta(t, 0.0, npc.FacingY, 0.01)

	hub.openConversation(kaelen, "cottar")
	tick(hub)
	assert.InDelta(t, 0.0, npc.FacingX, 0.01, "towards Kaelen, the later, south")
	assert.InDelta(t, 1.0, npc.FacingY, 0.01)

	hub.closeConversation(kaelen, "cottar")
	tick(hub)
	assert.True(t, npc.Listening, "Wren is still talking")
	assert.InDelta(t, 1.0, npc.FacingX, 0.01, "back to Wren")

	hub.closeConversation(wren, "cottar")
	tick(hub)
	assert.False(t, npc.Listening)
	assert.Zero(t, npc.FacingX)
	assert.Zero(t, npc.FacingY)
}

// Several players may hold the same resident, each on their own: the
// resident stands until the last of them closes. R46.
func TestNPCConversation_SeveralTalkers_StandsUntilTheLastCloses(t *testing.T) {
	hub, wren := hubWithTalkerBesideCottar(t)
	at := residentAt(t, hub, "cottar")
	moveBody(t, hub, wren, at.X+besideNPC, at.Y)
	kaelen, _ := seatCharacter(t, hub, runKaelen)
	moveBody(t, hub, kaelen, at.X-besideNPC, at.Y)
	npc := npcComponent(t, hub, "cottar")

	hub.openConversation(wren, "cottar")
	hub.openConversation(kaelen, "cottar")
	tick(hub)
	hub.closeConversation(wren, "cottar")
	tick(hub)
	assert.True(t, npc.Listening, "Kaelen is still talking")

	hub.closeConversation(wren, "cottar") // a second close of the same is nothing
	tick(hub)
	assert.True(t, npc.Listening)

	hub.closeConversation(kaelen, "cottar")
	tick(hub)
	assert.False(t, npc.Listening)
}

// A talker who leaves the world, a disconnect among the ways, lets the
// resident go on the next tick, with no close. R45.
func TestNPCConversation_TalkerLeavesTheWorld_Released(t *testing.T) {
	hub, wren := hubWithTalkerBesideCottar(t)
	at := residentAt(t, hub, "cottar")
	moveBody(t, hub, wren, at.X+besideNPC, at.Y)
	hub.openConversation(wren, "cottar")
	tick(hub)
	require.True(t, npcComponent(t, hub, "cottar").Listening)

	hub.RemovePlayer(wren.String())
	tick(hub)

	assert.False(t, npcComponent(t, hub, "cottar").Listening)
}

// A talker who stands beyond talk range plus the margin lets the resident go;
// one still inside it keeps them. R44, R45.
func TestNPCConversation_TalkerOutOfReach_Released(t *testing.T) {
	hub, wren := hubWithTalkerBesideCottar(t)
	at := residentAt(t, hub, "cottar")
	moveBody(t, hub, wren, at.X+besideNPC, at.Y)
	hub.openConversation(wren, "cottar")
	tick(hub)
	npc := npcComponent(t, hub, "cottar")
	reach := constants.NPCInteractRange + constants.NPCConversationReachMargin

	moveBody(t, hub, wren, at.X+reach-1, at.Y)
	tick(hub)
	assert.True(t, npc.Listening, "inside talk range and the margin")

	moveBody(t, hub, wren, at.X+reach+1, at.Y)
	tick(hub)
	assert.False(t, npc.Listening, "past it")

	moveBody(t, hub, wren, at.X+besideNPC, at.Y)
	tick(hub)
	assert.False(t, npc.Listening, "walking back does not open it again: only an open does")
}

// A conversation never closed lets the resident go once it has held them the
// cap; an open of the same conversation again counts the cap afresh. R45.
func TestNPCConversation_NeverClosed_ReleasedAtTheCap(t *testing.T) {
	hub, wren := hubWithTalkerBesideCottar(t)
	at := residentAt(t, hub, "cottar")
	moveBody(t, hub, wren, at.X+besideNPC, at.Y)
	npc := npcComponent(t, hub, "cottar")
	hub.openConversation(wren, "cottar")

	hub.holdListeners(constants.NPCConversationCapSeconds, hub.EntityManager.GetAllEntities())
	assert.True(t, npc.Listening, "held for the cap exactly")

	hub.openConversation(wren, "cottar")
	hub.holdListeners(constants.NPCConversationCapSeconds-1, hub.EntityManager.GetAllEntities())
	assert.True(t, npc.Listening, "opened again: the cap counts afresh")

	hub.holdListeners(2, hub.EntityManager.GetAllEntities())
	assert.False(t, npc.Listening, "past the cap")
}

// An open the world cannot hold is ignored: an NPC id it does not have, none
// at all, a function NPC or a fixed resident (who never walk), a wandering
// resident out of reach, and a member with no body here. Nobody stops. R44.
func TestNPCConversation_OpenItCannotHold_Ignored(t *testing.T) {
	hub := builtHub()
	cottarX, cottarY := npcStands(t, hub, "cottar")
	wardenX, wardenY := npcStands(t, hub, "warden")
	alewifeX, alewifeY := npcStands(t, hub, "alewife")
	byWarden := talkerAt(t, hub, runWren, wardenX+besideNPC, wardenY)
	byAlewife := talkerAt(t, hub, runIlsa, alewifeX+besideNPC, alewifeY)
	far := talkerAt(t, hub, runKaelen, cottarX, cottarY+constants.NPCInteractRange+constants.NPCConversationReachMargin+40)

	hub.openConversation(byWarden, "nobody")
	hub.openConversation(byWarden, "")
	hub.openConversation(byWarden, "warden")
	hub.openConversation(byAlewife, "alewife")
	hub.openConversation(far, "cottar")
	hub.openConversation(uuid.New(), "cottar")
	tick(hub)

	for _, entity := range hub.EntityManager.GetAllEntities() {
		if npc, isNPC := entity.GetComponent(ecs.ComponentTypeNPC); isNPC {
			assert.False(t, npc.(*components.NPCComponent).Listening, "%s", npc.(*components.NPCComponent).ID)
		}
	}
	assert.Empty(t, hub.conversations)
}

// A player holds one conversation at a time: opening one with another
// resident ends the first. R44.
func TestNPCConversation_OpenAnother_EndsTheFirst(t *testing.T) {
	hub, wren := hubWithTalkerBesideCottar(t)
	at := residentAt(t, hub, "cottar")
	// the Herbwife stands besideNPC the Cottar for the test, both in Wren's reach
	herbwife := transformOf(t, npcNamed(t, hub, "herbwife"))
	herbwife.X, herbwife.Y = at.X, at.Y+2*besideNPC
	moveBody(t, hub, wren, at.X+besideNPC, at.Y+besideNPC)

	hub.openConversation(wren, "cottar")
	tick(hub)
	hub.openConversation(wren, "herbwife")
	tick(hub)

	assert.False(t, npcComponent(t, hub, "cottar").Listening)
	assert.True(t, npcComponent(t, hub, "herbwife").Listening)
}

// A close naming a conversation that was never opened ends nothing, and a
// close from another player ends only their own. R42, R46.
func TestNPCConversation_CloseOfAnotherOrNone_EndsNothing(t *testing.T) {
	hub, wren := hubWithTalkerBesideCottar(t)
	at := residentAt(t, hub, "cottar")
	moveBody(t, hub, wren, at.X+besideNPC, at.Y)
	hub.openConversation(wren, "cottar")

	hub.closeConversation(uuid.New(), "cottar")
	hub.closeConversation(wren, "herbwife")
	hub.closeConversation(wren, "nobody")
	tick(hub)

	assert.True(t, npcComponent(t, hub, "cottar").Listening)
}

// The way a listening resident turns is a unit vector towards the talker.
func TestNPCConversation_FacingIsAUnitVector(t *testing.T) {
	hub, wren := hubWithTalkerBesideCottar(t)
	at := residentAt(t, hub, "cottar")
	moveBody(t, hub, wren, at.X+30, at.Y+40)
	hub.openConversation(wren, "cottar")
	tick(hub)

	npc := npcComponent(t, hub, "cottar")
	assert.InDelta(t, 1.0, math.Hypot(npc.FacingX, npc.FacingY), 1e-9)
	assert.InDelta(t, 0.6, npc.FacingX, 1e-9)
	assert.InDelta(t, 0.8, npc.FacingY, 1e-9)
}
