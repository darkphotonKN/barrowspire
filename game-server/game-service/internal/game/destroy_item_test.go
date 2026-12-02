package game

import (
	"context"
	"errors"
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-DQ0VV §E R32–R35, §F R36; §Acceptance Criteria "Run: destroy_item …".
// I-DQ0VV-2. Field worlds destroy too, by the owner's override of R36
// (2026-12-02): a visit's settlement carries the destroyed ids.

// checkedOutHelm is a piece of gear brought into the run from the
// character's bag: it has an item_instances row, and is safe.
func checkedOutHelm() types.ItemConfig {
	instanceID := uuid.New()
	return types.ItemConfig{
		TemplateID: uuid.New(), ItemType: types.ItemTypeArmor, ArmorSlot: types.ArmorSlotHead,
		Name: "Barrow Helm", Safe: true, InstanceID: &instanceID,
	}
}

// destroyOnTick queues the delver's destroy_item as the message loop does and
// runs the tick that applies it.
func destroyOnTick(s *Session, playerID, itemID uuid.UUID) {
	s.queueIntent(func() { s.destroyItem(playerID, itemID) })
	tick(s)
}

// A checked-out item destroyed in a run leaves the bag on that tick, and the
// escape that follows names its instance among the consumed ids, so
// items-service deletes it. FS-DQ0VV §E R32–R33.
func TestRun_DestroyItem_CheckedOutThenEscape_SettlesItsInstanceAsConsumed(t *testing.T) {
	s, emitter, _ := settlingRun(t)
	playerID, delver := seatedDelver(t, s, "warrior", 300, 300)
	seatedDelver(t, s, "mage", 600, 300)
	helm := checkedOutHelm()
	itemID := carried(t, s, delver.ID, helm)

	destroyOnTick(s, playerID, itemID)
	require.Empty(t, inventory(t, s, delver.ID).ItemIDs, "the bag is empty")

	s.handlePlayerEscape(playerID)

	require.Len(t, emitter.settlements, 1)
	assert.Equal(t, []uuid.UUID{*helm.InstanceID}, emitter.settlements[0].Player.ConsumedItemIDs)
	assert.Empty(t, emitter.settlements[0].Player.Inventory, "and it is not carried out")
}

// destroyRun is a run with one seated delver whose replies are recorded.
func destroyRun(t *testing.T) (*Session, uuid.UUID, *ecs.Entity, *recordingSender) {
	t.Helper()
	s := coopRun(t)
	sender := &recordingSender{}
	s.sender = sender
	playerID, delver := seatedDelver(t, s, "warrior", 500, 500)
	return s, playerID, delver, sender
}

// A destroy is replied { success: true, item_entity_id } on its own action,
// the entity is gone and out of the bag, and the state the delver is sent next
// does not list it. The reply names the item, so the client clears that
// pending destroy and no other. FS-DQ0VV §E R31–R32 (amended 2026-12-02,
// review S1); AC "destroy_item removes the item from the bag in the next
// state".
func TestRun_DestroyItem_RemovesItAndRepliesSuccess(t *testing.T) {
	s, playerID, delver, sender := destroyRun(t)
	itemID := carried(t, s, delver.ID, checkedOutHelm())

	destroyOnTick(s, playerID, itemID)

	assert.False(t, itemExists(s, itemID), "the entity is gone")
	assert.NotContains(t, inventory(t, s, delver.ID).ItemIDs, itemID, "and out of the bag")
	sent := sender.to(playerID)
	require.NotEmpty(t, sent)
	assert.Equal(t, string(constants.ActionDestroyItem), sent[len(sent)-1].Action)
	assert.Equal(t, map[string]interface{}{"success": true, "item_entity_id": itemID.String()}, sent[len(sent)-1].Payload)
}

// A find from the run has no row: destroyed, it leaves the bag and nothing is
// recorded, so nothing reaches items-service. FS-DQ0VV §E R34.
func TestRun_DestroyItem_AFind_RecordsNothing(t *testing.T) {
	s, playerID, delver, sender := destroyRun(t)
	findID := carried(t, s, delver.ID, types.ItemConfig{TemplateID: uuid.New(), ItemType: types.ItemTypeRing, Name: "Tin Ring"})

	destroyOnTick(s, playerID, findID)

	assert.False(t, itemExists(s, findID))
	assert.NotContains(t, inventory(t, s, delver.ID).ItemIDs, findID)
	assert.False(t, delver.HasComponent(ecs.ComponentTypePotion), "nothing is recorded as consumed")
	assert.Equal(t, true, lastReply(t, sender, playerID)["success"])
}

// A refused destroy replies { success: false, reason, item_entity_id } on its
// own action to the actor and changes nothing: the bag, the item and the
// consumed record are as they were. FS-DQ0VV §E R32; R31 (amended 2026-12-02,
// review S1).
func TestRun_DestroyItem_Refusals_ReplyTheReasonAndChangeNothing(t *testing.T) {
	hubWorld := func(t *testing.T) *Session {
		return newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, HubBounds())
	}
	bagged := func(t *testing.T, s *Session, delver *ecs.Entity) uuid.UUID {
		return carried(t, s, delver.ID, checkedOutHelm())
	}
	tests := []struct {
		name   string
		world  func(t *testing.T) *Session
		reason string
		setup  func(t *testing.T, s *Session, delver *ecs.Entity) uuid.UUID
	}{
		{"in the hub", hubWorld, RefusalNotInRun, bagged},
		{"escaped", coopRun, RefusalNotInRun, func(t *testing.T, s *Session, delver *ecs.Entity) uuid.UUID {
			markEscaped(t, delver)
			return bagged(t, s, delver)
		}},
		{"fallen", coopRun, RefusalNotInRun, func(t *testing.T, s *Session, delver *ecs.Entity) uuid.UUID {
			kill(t, delver)
			return bagged(t, s, delver)
		}},
		{"left behind", coopRun, RefusalNotInRun, func(t *testing.T, s *Session, delver *ecs.Entity) uuid.UUID {
			pc, _ := delver.GetComponent(ecs.ComponentTypePlayer)
			pc.(*components.PlayerComponent).LeftBehind = true
			return bagged(t, s, delver)
		}},
		{"an id that is no entity", coopRun, RefusalItemNotFound, func(t *testing.T, s *Session, delver *ecs.Entity) uuid.UUID {
			return uuid.New()
		}},
		{"an item on the ground", coopRun, RefusalItemNotFound, func(t *testing.T, s *Session, delver *ecs.Entity) uuid.UUID {
			return s.AddItem(checkedOutHelm())
		}},
		{"a worn item", coopRun, RefusalItemNotFound, func(t *testing.T, s *Session, delver *ecs.Entity) uuid.UUID {
			helm := s.AddItem(checkedOutHelm())
			equipmentOf(t, s, delver.ID).HeadSlot = &helm
			return helm
		}},
		{"another delver's item", coopRun, RefusalItemNotFound, func(t *testing.T, s *Session, delver *ecs.Entity) uuid.UUID {
			_, other := seatedDelver(t, s, "mage", 700, 500)
			return carried(t, s, other.ID, checkedOutHelm())
		}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := tt.world(t)
			sender := &recordingSender{}
			s.sender = sender
			playerID, delver := seatedDelver(t, s, "warrior", 500, 500)
			item := tt.setup(t, s, delver)
			bagBefore := slices.Clone(inventory(t, s, delver.ID).ItemIDs)
			existed := itemExists(s, item)

			s.queueIntent(func() { s.destroyItem(playerID, item) })
			s.applyIntents()

			sent := sender.to(playerID)
			require.NotEmpty(t, sent, "the actor is told")
			assert.Equal(t, string(constants.ActionDestroyItem), sent[len(sent)-1].Action)
			assert.Equal(t, false, sent[len(sent)-1].Payload["success"])
			assert.Equal(t, tt.reason, sent[len(sent)-1].Payload["reason"])
			assert.Equal(t, item.String(), sent[len(sent)-1].Payload["item_entity_id"], "naming the item")
			assert.NotEmpty(t, sent[len(sent)-1].Payload["message"])
			assert.Equal(t, bagBefore, inventory(t, s, delver.ID).ItemIDs, "the bag is as it was")
			assert.Equal(t, existed, itemExists(s, item), "the item is as it was")
			assert.False(t, delver.HasComponent(ecs.ComponentTypePotion), "nothing is recorded")
		})
	}
}

// A destroy that fails for a reason no refusal names is still answered, as a
// generic refusal naming the item, so the client's pending destroy never
// hangs on a lost reply. FS-DQ0VV §E R31 (amended 2026-12-02, review S1).
func TestDestroyRefusalOf_AnUnnamedError_IsAGenericRefusal(t *testing.T) {
	tests := []struct {
		name   string
		err    error
		reason string
	}{
		{"out of play", systems.ErrUseOutOfPlay, RefusalNotInRun},
		{"not in the bag", systems.ErrUseNotInBag, RefusalItemNotFound},
		{"anything else", errors.New("the bag component is broken"), RefusalDestroyFailed},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			refusal := destroyRefusalOf(tt.err)
			assert.Equal(t, tt.reason, refusal.reason)
			assert.NotEmpty(t, refusal.message)
		})
	}
}

// A second destroy of the same item finds it gone: item_not_found, and the
// instance is recorded once. FS-DQ0VV §E R32 ("already destroyed").
func TestRun_DestroyItem_Repeated_ItemNotFoundRecordedOnce(t *testing.T) {
	s, playerID, delver, sender := destroyRun(t)
	helm := checkedOutHelm()
	itemID := carried(t, s, delver.ID, helm)

	destroyOnTick(s, playerID, itemID)
	destroyOnTick(s, playerID, itemID)

	reply := lastReply(t, sender, playerID)
	assert.Equal(t, false, reply["success"])
	assert.Equal(t, RefusalItemNotFound, reply["reason"])
	assert.Equal(t, []uuid.UUID{*helm.InstanceID}, consumedIDsOf(potionOf(t, delver)))
}

// The settlement record lists a destroyed checked-out item under lost as
// destroyed, while a drunk potion stays consumed; a destroyed find is not
// listed at all. FS-DQ0VV §E R34–R35.
func TestSettlementRecord_DestroyedCheckedOutItem_LostAsDestroyed(t *testing.T) {
	s, _, _ := settlingRun(t)
	sender := &recordingSender{}
	s.sender = sender
	playerID, delver := seatedDelver(t, s, "warrior", 300, 300)
	seatedDelver(t, s, "mage", 600, 300)
	delver.AddComponent(&components.PotionComponent{
		Consumed: []components.ConsumedItem{{InstanceID: uuid.New(), Item: components.ItemComponent{Name: "Greater Heal Potion", ItemType: types.ItemTypeConsumable}}},
	})
	helmID := carried(t, s, delver.ID, checkedOutHelm())
	findID := carried(t, s, delver.ID, types.ItemConfig{TemplateID: uuid.New(), ItemType: types.ItemTypeRing, Name: "Tin Ring"})

	destroyOnTick(s, playerID, helmID)
	destroyOnTick(s, playerID, findID)
	s.handlePlayerEscape(playerID)

	messages := settlementMessages(sender, playerID)
	require.Len(t, messages, 1)
	assert.Equal(t, map[string]string{
		"Greater Heal Potion": types.SettlementLostConsumed,
		"Barrow Helm":         types.SettlementLostDestroyed,
	}, lostReasons(t, messages[0]))
	assert.Empty(t, carriedNames(t, messages[0]), "neither is carried out")
}

// settledConsumed is the consumed ids of the member's own settlement, failing
// when they were not settled exactly once.
func settledConsumed(t *testing.T, emitter *settlementsEmitter, playerID uuid.UUID) []uuid.UUID {
	t.Helper()
	var found []*types.RawSettlement
	for _, settlement := range emitter.settlements {
		if settlement.Player.MemberID == playerID.String() {
			found = append(found, settlement)
		}
	}
	require.Len(t, found, 1, "the member is settled once")
	return found[0].Player.ConsumedItemIDs
}

// A destroyed checked-out item reaches items-service among the member's
// consumed ids whichever way their run ends, so it is deleted and never comes
// home; the bag snapshot never carries it. FS-DQ0VV §E R33; AC "… for escape,
// death, death by choice, disconnect removal, per-player settlement and the
// run's end sweep".
func TestRun_DestroyItem_EveryOutcome_SettlesItsInstanceAsConsumed(t *testing.T) {
	tests := []struct {
		name string
		end  func(t *testing.T, s *Session, playerID uuid.UUID, delver *ecs.Entity)
	}{
		{"escape", func(t *testing.T, s *Session, playerID uuid.UUID, _ *ecs.Entity) {
			s.handlePlayerEscape(playerID)
		}},
		{"death", func(t *testing.T, s *Session, _ uuid.UUID, delver *ecs.Entity) {
			kill(t, delver)
			tick(s)
		}},
		{"death by choice", func(t *testing.T, s *Session, playerID uuid.UUID, _ *ecs.Entity) {
			require.NoError(t, s.Fall(playerID))
			tick(s)
		}},
		{"removal on disconnect", func(t *testing.T, s *Session, playerID uuid.UUID, _ *ecs.Entity) {
			s.RemovePlayer(playerID.String())
		}},
		{"removal on disconnect while the run ticks", func(t *testing.T, s *Session, playerID uuid.UUID, _ *ecs.Entity) {
			s.isRunning = true // a tick runs: the removal is settled on it as a death
			s.RemovePlayer(playerID.String())
			tick(s)
			assert.NotContains(t, s.GetPlayerIDs(), playerID, "the body went on the tick")
		}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s, emitter, _ := settlingRun(t)
			playerID, delver := seatedDelver(t, s, "warrior", 300, 300)
			seatedDelver(t, s, "mage", 600, 300)
			helm := checkedOutHelm()
			destroyOnTick(s, playerID, carried(t, s, delver.ID, helm))

			tt.end(t, s, playerID, delver)

			assert.Equal(t, []uuid.UUID{*helm.InstanceID}, settledConsumed(t, emitter, playerID))
		})
	}
}

// In a party, each member's destroy settles with their own settlement, the
// moment they resolve, never with the rest: the one who escapes first takes
// only their own destroyed item, the one who falls later only theirs.
// FS-DQ0VV §E R33; user story 32.
func TestRun_DestroyItem_PartyMembers_EachSettlesTheirOwn(t *testing.T) {
	s, emitter, _ := settlingRun(t)
	firstID, first := seatedDelver(t, s, "warrior", 300, 300)
	secondID, second := seatedDelver(t, s, "mage", 600, 300)
	seatedDelver(t, s, "archer", 900, 300)
	firstHelm, secondHelm := checkedOutHelm(), checkedOutHelm()
	destroyOnTick(s, firstID, carried(t, s, first.ID, firstHelm))
	destroyOnTick(s, secondID, carried(t, s, second.ID, secondHelm))

	s.handlePlayerEscape(firstID)
	require.Equal(t, []string{firstID.String()}, emitter.settledMembers(), "the first settles alone")
	assert.Equal(t, []uuid.UUID{*firstHelm.InstanceID}, settledConsumed(t, emitter, firstID))

	kill(t, second)
	tick(s)
	assert.Equal(t, []uuid.UUID{*secondHelm.InstanceID}, settledConsumed(t, emitter, secondID))
}

// A member the run's end settles (never settled on resolve) has their
// destroyed item swept with them, among their consumed ids, the bag snapshot
// without it. FS-DQ0VV §E R33; FS-GV8WN §E R14.
func TestRun_DestroyItem_RunEndSweep_SettlesItsInstanceAsConsumed(t *testing.T) {
	s, emitter, _ := settlingRun(t)
	playerID, delver := seatedDelver(t, s, "warrior", 300, 300)
	helm := checkedOutHelm()
	destroyOnTick(s, playerID, carried(t, s, delver.ID, helm))
	markEscaped(t, delver) // resolved without its own settlement
	tick(s)

	s.endSession()

	require.Empty(t, emitter.settlements, "nobody was settled on resolve")
	require.Len(t, emitter.ends, 1)
	require.Len(t, emitter.ends[0].Players, 1)
	swept := emitter.ends[0].Players[0]
	assert.Equal(t, playerID.String(), swept.MemberID)
	assert.Equal(t, []uuid.UUID{*helm.InstanceID}, swept.ConsumedItemIDs)
	assert.Empty(t, swept.Inventory, "the destroyed item is not carried out")
}

// Through the real publisher, a destroyed checked-out item is in the
// items-extracted event's consumed_item_ids for its member, settled on their
// own fall or swept at the run's end; a destroyed find sends nothing.
// FS-DQ0VV §E R33–R34; FS-P9G8R R17–R20 (items-service deletes them).
func TestRun_DestroyItem_ReachesItemsServiceInConsumedItemIDs(t *testing.T) {
	s := coopRun(t)
	outbox := &capturingOutbox{}
	s.sessionCloser = &homeReturner{run: s}
	s.eventEmitter = NewService(committingTxDB(t), outbox, noWake{}, testRetry(t), nil)
	s.sender = &recordingSender{}

	fallenID, fallen := seatedDelver(t, s, "warrior", 300, 300)
	sweptID, swept := seatedDelver(t, s, "mage", 600, 300)
	finderID, finder := seatedDelver(t, s, "archer", 900, 300)
	fallensHelm, sweptsHelm := checkedOutHelm(), checkedOutHelm()
	destroyOnTick(s, fallenID, carried(t, s, fallen.ID, fallensHelm))
	destroyOnTick(s, sweptID, carried(t, s, swept.ID, sweptsHelm))
	destroyOnTick(s, finderID, carried(t, s, finder.ID, types.ItemConfig{TemplateID: uuid.New(), ItemType: types.ItemTypeRing, Name: "Tin Ring"}))

	kill(t, fallen)
	tick(s)
	markEscaped(t, swept)
	markEscaped(t, finder)
	tick(s)
	require.Len(t, s.endSessionCh, 1, "the party has resolved")
	<-s.endSessionCh
	s.endSession()
	drainSettlements(t, s)

	consumed := map[string][]string{}
	for _, event := range outbox.everyItemsExtracted(t) {
		for _, items := range event.GetPlayerItems() {
			consumed[items.GetMemberId()] = items.GetConsumedItemIds()
		}
	}
	require.Len(t, consumed, 3, "one entry per delver")
	assert.Equal(t, []string{fallensHelm.InstanceID.String()}, consumed[fallenID.String()], "settled on the fall")
	assert.Equal(t, []string{sweptsHelm.InstanceID.String()}, consumed[sweptID.String()], "swept at the run's end")
	assert.Empty(t, consumed[finderID.String()], "a find has no row to delete")
}

// fieldVisitorWithHelm seats a visitor in a field whose checked-out helm, too
// high for them to wear, is in their bag; it returns the member, their body,
// the helm's entity id and its stored instance id.
func fieldVisitorWithHelm(t *testing.T) (*Session, uuid.UUID, *ecs.Entity, uuid.UUID, string) {
	t.Helper()
	field := builtField(t)
	field.sender = &recordingSender{}
	gear := fieldGear()
	memberID := uuid.New()
	_, err := field.SeatVisitor(memberID, fieldWren, uuid.New(), gear)
	require.NoError(t, err)
	body := delverEntity(t, field, memberID)
	bag := inventory(t, field, body.ID).ItemIDs
	require.Len(t, bag, 1, "the helm too high to wear is carried")
	return field, memberID, body, bag[0], gear.GetLoadout().GetHead().GetId()
}

// In a field a checked-out item destroyed leaves the bag and the visit's
// settlement carries its instance among the consumed ids, so items-service
// deletes it rather than release it; a find just goes. Owner override of
// FS-DQ0VV §F R36 (2026-12-02).
func TestField_DestroyItem_VisitSettlementCarriesItsInstance(t *testing.T) {
	field, memberID, body, helmID, helmInstance := fieldVisitorWithHelm(t)
	pickUpInField(t, field, memberID, "Boar Tusk")
	tuskID := inventory(t, field, body.ID).ItemIDs[1]

	destroyOnTick(field, memberID, helmID)
	destroyOnTick(field, memberID, tuskID)

	assert.Equal(t, true, lastReply(t, field.sender.(*recordingSender), memberID)["success"])
	assert.Empty(t, inventory(t, field, body.ID).ItemIDs, "both left the bag")
	visit, ended := field.EndVisit(memberID)
	require.True(t, ended)
	assert.Equal(t, []uuid.UUID{uuid.MustParse(helmInstance)}, visit.ConsumedItemIDs, "the helm only: a find has no row")
	assert.Empty(t, visit.Satchel, "nothing is carried home")
}

// A field death does not end the visit: the destroyed item stays recorded
// through the fall and the respawn, and the visit's end still carries it.
// Owner override of FS-DQ0VV §F R36.
func TestField_DestroyItem_ThenDeathAndRespawn_StillSettled(t *testing.T) {
	field, memberID, body, helmID, helmInstance := fieldVisitorWithHelm(t)
	destroyOnTick(field, memberID, helmID)

	kill(t, body)
	ticks(field, int((FieldPlayerRespawnDelay+1)*constants.GameFrameRate))
	require.True(t, systems.InPlay(delverEntity(t, field, memberID)), "risen at the entrance")

	visit, ended := field.EndVisit(memberID)
	require.True(t, ended)
	assert.Equal(t, []uuid.UUID{uuid.MustParse(helmInstance)}, visit.ConsumedItemIDs)
}

// A fallen visitor waiting to rise is out of play: their destroy is refused
// not_in_run and changes nothing. FS-DQ0VV §E R32.
func TestField_DestroyItem_WhileFallen_RefusedNotInRun(t *testing.T) {
	field, memberID, body, helmID, _ := fieldVisitorWithHelm(t)
	kill(t, body)

	field.queueIntent(func() { field.destroyItem(memberID, helmID) })
	field.applyIntents()

	reply := lastReply(t, field.sender.(*recordingSender), memberID)
	assert.Equal(t, RefusalNotInRun, reply["reason"])
	assert.Contains(t, inventory(t, field, body.ID).ItemIDs, helmID)
}

// A visit's settlement sends its consumed ids in the items.extracted, for
// items-service to delete under the visit's fence. Owner override of FS-DQ0VV
// §F R36.
func TestPublishFieldVisit_SendsTheVisitsConsumedIDs(t *testing.T) {
	outbox := &capturingOutbox{}
	svc := NewService(committingTxDB(t), outbox, noWake{}, testRetry(t), nil)
	visit := endedVisit()
	destroyed := uuid.New()
	visit.ConsumedItemIDs = []uuid.UUID{destroyed}

	require.NoError(t, svc.PublishFieldVisit(context.Background(), visit))

	items := outbox.itemsExtracted(t).GetPlayerItems()
	require.Len(t, items, 1)
	assert.Equal(t, []string{destroyed.String()}, items[0].GetConsumedItemIds())
}
