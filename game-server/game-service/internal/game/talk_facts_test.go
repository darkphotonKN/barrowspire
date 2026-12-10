package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
)

// FS-VHYYH §B R11, R14; §G R56. I-VHYYH-7.

// npcStands is where the world stands the NPC with the id.
func npcStands(t *testing.T, s *Session, npcID string) (float64, float64) {
	t.Helper()
	for _, entity := range s.EntityManager.GetAllEntities() {
		npc, isNPC := entity.GetComponent(ecs.ComponentTypeNPC)
		if !isNPC || npc.(*components.NPCComponent).ID != npcID {
			continue
		}
		at := transformOf(t, entity)
		return at.X, at.Y
	}
	t.Fatalf("no NPC %q in this world", npcID)
	return 0, 0
}

// talkerAt seats the member as the character standing at (x, y), measured
// by a tick as talk range reads it.
func talkerAt(t *testing.T, s *Session, character types.CharacterInPlay, x, y float64) uuid.UUID {
	t.Helper()
	memberID, body := seatCharacter(t, s, character)
	at := transformOf(t, body)
	at.X, at.Y = x, y
	tick(s)
	return memberID
}

// builtAshmarSands is the Ashmar Sands field with its map, not started; Ishra
// keeps its oasis.
func builtAshmarSands(t *testing.T) *Session {
	t.Helper()
	return builtFields(t, []FieldPlace{AshmarSands()})[0]
}

// A report of an NPC within talk range of the member's body is stated as
// npc_talked, naming the NPC, as the character the member is seated as, in
// the hub and in a field. R14, R56.
func TestReportTalk_InRange_PublishesNPCTalked(t *testing.T) {
	worlds := []struct {
		name  string
		build func(t *testing.T) *Session
		npc   string
	}{
		{"hub", func(*testing.T) *Session { return builtHub() }, "warden"},
		{"field", builtAshmarSands, "ishra"},
	}
	for _, world := range worlds {
		t.Run(world.name, func(t *testing.T) {
			s := world.build(t)
			recorder := recordFacts(s)
			x, y := npcStands(t, s, world.npc)
			member := talkerAt(t, s, runWren, x+10, y)

			s.reportTalk(member, world.npc)

			assert.Equal(t, []facts.Fact{{
				Kind:        facts.KindNPCTalked,
				MemberID:    member,
				CharacterID: runWren.ID,
				Attributes:  map[string]string{facts.AttrNPC: world.npc},
				Count:       1,
			}}, recorder.got())
		})
	}
}

// A report that fails a check is dropped: an NPC beyond talk range (the
// issue's RED, 81 units off), one that stands in another world, an id no
// world has, none at all, and a member with no body here. Nothing is
// stated. R14.
func TestReportTalk_FailsACheck_NothingPublished(t *testing.T) {
	hub := builtHub()
	recorder := recordFacts(hub)
	x, y := npcStands(t, hub, "warden")
	beside := talkerAt(t, hub, runWren, x+10, y)
	far := talkerAt(t, hub, runKaelen, x, y+constants.NPCInteractRange+1)

	hub.reportTalk(far, "warden")
	hub.reportTalk(beside, "ishra")
	hub.reportTalk(beside, "nobody")
	hub.reportTalk(beside, "")
	hub.reportTalk(uuid.New(), "warden")

	assert.Empty(t, recorder.got())
}

// Every report in range is stated, however often it is made: the objective's
// count caps it, in the quest module, not here. Edge States: a talk reported
// many times.
func TestReportTalk_ReportedManyTimes_EachStated(t *testing.T) {
	hub := builtHub()
	recorder := recordFacts(hub)
	x, y := npcStands(t, hub, "warden")
	member := talkerAt(t, hub, runWren, x+10, y)

	for range 3 {
		hub.reportTalk(member, "warden")
	}

	assert.Len(t, recorder.got(), 3)
}

// The consumer may call back into the world: the world's lock is not held
// while the fact is stated. ADR-0122 Decision 6.
func TestReportTalk_ConsumerRunsWithoutTheWorldsLock(t *testing.T) {
	hub := builtHub()
	outlet := facts.NewOutlet()
	var seatedAtFact []uuid.UUID
	outlet.Subscribe(facts.SubscriberFunc(func(facts.Fact) { seatedAtFact = hub.GetPlayerIDs() }))
	hub.UseFacts(outlet)
	x, y := npcStands(t, hub, "warden")
	member := talkerAt(t, hub, runWren, x+10, y)

	hub.reportTalk(member, "warden")

	assert.Equal(t, []uuid.UUID{member}, seatedAtFact)
}

// A world with no outlet states nothing and does not fail.
func TestReportTalk_NoOutlet_Nothing(t *testing.T) {
	hub := builtHub()
	x, y := npcStands(t, hub, "warden")
	member := talkerAt(t, hub, runWren, x+10, y)

	assert.NotPanics(t, func() { hub.reportTalk(member, "warden") })
}
