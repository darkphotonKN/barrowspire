package game

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// transferAltars has every dungeon floor 2..top the world builds hold the
// Altar of Transferring Light at chance.
func transferAltars(chance float64) sessionOption {
	return withTuning(func(t *floorTuning) { t.transferAltarFloorChance = chance })
}

// isAltarRoomContent is whether c is a roll the Altar of Transferring Light may
// stand in (FS-544VP §A R5): an ordinary room's quiet or container roll, never
// a monsters or trap room, a role or a claimed room's.
func isAltarRoomContent(c roomContent) bool {
	switch c {
	case contentQuiet, contentContainer:
		return true
	}
	return false
}

// altarRoomContent is room's content as the altar found it when it was laid:
// its content now, but for a quiet room the monster top-up, laid after the
// altar, turned to monsters (dungeonPopulation.holdTotal, FS-544VP §A R4),
// which reads as the quiet it was planned.
func altarRoomContent(d *dungeonFloor, depth, room int) roomContent {
	c := d.content(room)
	if c != contentMonsters {
		return c
	}
	planned := *d
	planned.planContents(depth)
	if planned.content(room) == contentQuiet {
		return contentQuiet
	}
	return c
}

// assertTransferAltarAlone checks the floor's one Altar of Transferring Light
// stands in a quiet or container room, off its doorways and a mystery chamber,
// over no other object, with no monster or trap on it (FS-544VP §A R5-R6).
func assertTransferAltarAlone(t *testing.T, s *Session, d *dungeonFloor, seed uint64, depth int) {
	t.Helper()
	assertPlacedAlone(t, s, ecs.ComponentTypeTransferAltar, seed)
	altar := onlyEntity(t, s, ecs.ComponentTypeTransferAltar)
	at := transformOf(t, altar)
	room := d.roomAt(at.X, at.Y)
	require.NotEqual(t, -1, room, "seed %d floor %d: in a room", seed, depth)
	assert.True(t, isAltarRoomContent(altarRoomContent(d, depth, room)), "seed %d floor %d: room %d is quiet or container, not %v", seed, depth, room, d.content(room))
	assert.False(t, d.isChamberRegion(d.regionAt(at.X, at.Y)), "seed %d floor %d: never in a mystery chamber", seed, depth)

	mine := paddedAt(t, altar, constants.ContainerWidthRadius, constants.ContainerHeightRadius)
	body := centredArea(at.X, at.Y, constants.ContainerWidthRadius, constants.ContainerHeightRadius)
	for _, e := range s.EntityManager.GetAllEntities() {
		if e.ID == altar.ID {
			continue
		}
		tc, ok := e.GetComponent(ecs.ComponentTypeTransform)
		if !ok {
			continue
		}
		other := tc.(*components.TransformComponent)
		switch {
		case e.HasComponent(ecs.ComponentTypeHallowedAltar), e.HasComponent(ecs.ComponentTypeFountain),
			e.HasComponent(ecs.ComponentTypeMerchant), e.HasComponent(ecs.ComponentTypeChallengePiece),
			e.HasComponent(ecs.ComponentTypeSealPiece), e.HasComponent(ecs.ComponentTypeLorePiece):
			assert.False(t, overlaps(mine, centredArea(other.X, other.Y, constants.ContainerWidthRadius, constants.ContainerHeightRadius)),
				"seed %d floor %d: overlaps an object at (%.0f, %.0f)", seed, depth, other.X, other.Y)
		case e.HasComponent(ecs.ComponentTypeEnemy):
			assert.False(t, overlaps(body, centredArea(other.X, other.Y, constants.PlayerRadius, constants.PlayerRadius)),
				"seed %d floor %d: a monster spawned on it", seed, depth)
		case e.HasComponent(ecs.ComponentTypeTrap):
			tc, _ := e.GetComponent(ecs.ComponentTypeTrap)
			cell, size := tc.(*components.TrapComponent).Cell, d.layout.CellSize
			assert.False(t, overlaps(body, PlaceArea{X: float64(cell.X) * size, Y: float64(cell.Y) * size, W: size, H: size}),
				"seed %d floor %d: a trap laid on it", seed, depth)
		}
	}
}

// FS-544VP §A R1-R6: with the chance at 1, every dungeon floor 2..top holds
// exactly one Altar of Transferring Light in an ordinary room, alone; floor 1
// holds none. With the chance at 0 no floor does.
func TestTransferAltar_ChanceOne_OneOnEveryFloorAboveTheFirst(t *testing.T) {
	climbFloors(t, 30, func(seed uint64, depth int, s *Session, d *dungeonFloor) {
		altars := entityIDsWith(s, ecs.ComponentTypeTransferAltar)
		if depth == firstFloor {
			assert.Empty(t, altars, "seed %d: never floor 1", seed)
			return
		}
		require.Len(t, altars, 1, "seed %d floor %d: one altar", seed, depth)
		assertTransferAltarAlone(t, s, d, seed, depth)
	}, transferAltars(1))

	climbFloors(t, 10, func(seed uint64, depth int, s *Session, _ *dungeonFloor) {
		assert.Empty(t, entityIDsWith(s, ecs.ComponentTypeTransferAltar), "seed %d floor %d: chance 0", seed, depth)
	}, transferAltars(0))
}

// placedEntities is every placed entity of s but the Altar of Transferring
// Light and the delvers, as its component types and position, sorted: entity
// ids are fresh on every build, so the placements are compared by what and
// where.
func placedEntities(s *Session) []string {
	var out []string
	for _, e := range s.EntityManager.GetAllEntities() {
		tc, ok := e.GetComponent(ecs.ComponentTypeTransform)
		if !ok || e.HasComponent(ecs.ComponentTypeTransferAltar) || e.HasComponent(ecs.ComponentTypePlayer) {
			continue
		}
		at := tc.(*components.TransformComponent)
		var kinds []string
		for _, c := range e.GetComponents() {
			kinds = append(kinds, string((*c).Type()))
		}
		slices.Sort(kinds)
		out = append(out, fmt.Sprintf("%v@(%.2f,%.2f)", kinds, at.X, at.Y))
	}
	slices.Sort(out)
	return out
}

// FS-544VP §A R2, R4: the altar is additive. The same seed's floors 2..top
// with the chance at 1 and at 0 draw the same layout and plan the same room
// contents, always; and place every other entity, the traps, monsters, hidden
// caches and wall clues laid after it among them, at the same position, short
// of a floor whose monster top-up draws onto the altar's spot and draws again
// (see layTransferAltar). A floor that differs seeds every floor after it
// differently, so a run is compared only up to its first difference.
func TestTransferAltar_ItsOwnStream_EveryOtherEntityStandsAsWithout(t *testing.T) {
	compared, same := 0, 0
	for seed := uint64(1); seed <= 100; seed++ {
		run := func(chance float64) *Session {
			s, _ := dungeonRun(t, seed, 1, 0, transferAltars(chance), withTuning(func(t *floorTuning) {
				t.merchantFloorChance, t.fountainFloorChance = 0.5, 0.5
			}))
			return s
		}
		on, off := run(1), run(0)
		for depth := firstFloor + 1; depth <= testSpireHeight; depth++ {
			require.NoError(t, on.stepFloor(components.StairsUp))
			require.NoError(t, off.stepFloor(components.StairsUp))
			if on.dungeon == nil || len(entityIDsWith(on, ecs.ComponentTypeTransferAltar)) == 0 {
				break
			}
			require.Equal(t, off.dungeon.layout.Seed, on.dungeon.layout.Seed, "seed %d floor %d: the same layout", seed, depth)
			planned := func(d *dungeonFloor) []roomContent {
				p := *d
				p.contents = nil
				p.planContents(depth)
				return p.contents
			}
			require.Equal(t, planned(off.dungeon), planned(on.dungeon), "seed %d floor %d: the same room contents", seed, depth)
			compared++
			if !slices.Equal(placedEntities(off), placedEntities(on)) {
				t.Logf("seed %d floor %d: another entity stands elsewhere", seed, depth)
				break
			}
			same++
		}
	}
	require.Greater(t, compared, 150, "most floors hold one at chance 1")
	assert.GreaterOrEqual(t, float64(same)/float64(compared), 0.97, "%d of %d floors place everything else as without", same, compared)
}

// FS-544VP §A R3: at the default chance about TransferAltarFloorChance of the
// floors 2..top hold the altar, never two on one floor, each in an ordinary
// room and alone.
func TestTransferAltar_DefaultChance_AboutOneFloorInFive(t *testing.T) {
	rolled, held := 0, 0
	climbFloors(t, 150, func(seed uint64, depth int, s *Session, d *dungeonFloor) {
		if depth == firstFloor {
			return
		}
		rolled++
		altars := entityIDsWith(s, ecs.ComponentTypeTransferAltar)
		require.LessOrEqual(t, len(altars), 1, "seed %d floor %d: never two", seed, depth)
		if len(altars) == 1 {
			held++
			assertTransferAltarAlone(t, s, d, seed, depth)
		}
	})
	assert.InDelta(t, TransferAltarFloorChance, float64(held)/float64(rolled), 0.06, "%d of %d floors", held, rolled)
}

// FS-544VP §A R3, §D R22: the state lists the altar whole, its id and where it
// stands, on its floor only; floor 1 and a floor fallen back to buildings list
// none.
func TestTransferAltar_OnTheWire_OnItsFloorOnly(t *testing.T) {
	s, ids := dungeonRun(t, 3, 1, 0, transferAltars(1))
	assert.Nil(t, runState(t, s, ids[0]).TransferAltar, "floor 1 holds none")

	require.NoError(t, s.stepFloor(components.StairsUp))
	altar := onlyEntity(t, s, ecs.ComponentTypeTransferAltar)
	at := transformOf(t, altar)
	listed := runState(t, s, ids[0]).TransferAltar
	require.NotNil(t, listed, "listed on its floor")
	assert.Equal(t, altar.ID, listed.EntityID)
	assert.Equal(t, at.X, listed.Position.X)
	assert.Equal(t, at.Y, listed.Position.Y)

	failGeneration(s)
	require.NoError(t, s.stepFloor(components.StairsUp))
	require.Nil(t, s.dungeon, "the floor fell back to buildings")
	assert.Empty(t, entityIDsWith(s, ecs.ComponentTypeTransferAltar), "a floor of buildings holds none")
	assert.Nil(t, runState(t, s, ids[0]).TransferAltar, "and lists none")
}

// altarHalfSize is the half size the floor's Altar of Transferring Light held
// when it was laid: its entry in what the build has held, centred on it.
func altarHalfSize(t *testing.T, s *Session) (rw, rh float64) {
	t.Helper()
	at := transformOf(t, onlyEntity(t, s, ecs.ComponentTypeTransferAltar))
	for _, a := range slices.Backward(s.objectOccupiedPlaceAreas) {
		if a.X+a.W/2 == at.X && a.Y+a.H/2 == at.Y {
			return a.W / 2, a.H / 2
		}
	}
	require.FailNow(t, "the altar held no area centred on it")
	return 0, 0
}

// hiddenCacheSpotBlockedBy is whether a hidden cache's spot at, in room, is
// passed over once blocker is held: hiddenCacheSpot drawn again on the same
// seed tries the cells in the same order, so it returns at unless blocker
// overlaps the footprint it tests there.
func hiddenCacheSpotBlockedBy(s *Session, d *dungeonFloor, room int, at point, blocker PlaceArea) bool {
	held := s.objectOccupiedPlaceAreas
	defer func() { s.objectOccupiedPlaceAreas = held }()
	s.objectOccupiedPlaceAreas = append(slices.Clip(held), blocker)
	got, ok := s.hiddenCacheSpot(rand.New(rand.NewPCG(1, 2)), d, room, nil)
	return !ok || got != at
}

// FS-544VP §A R4-R5: the altar keeps off every wall spot of its room by its
// own half size (layTransferAltar), which covers a hidden cache's or a wall
// clue's only while the two are the same. A sliver blocker just inside and
// just outside each of the altar's edges, beside a found hidden cache spot,
// measures the footprint hiddenCacheSpot tests: it must be the altar's, so a
// change to either size fails here.
func TestTransferAltar_HalfSize_IsAHiddenCacheSpots(t *testing.T) {
	const sliver = 0.01
	s, _ := dungeonRun(t, 3, 1, 0, transferAltars(1))
	require.NoError(t, s.stepFloor(components.StairsUp))
	d := s.dungeon
	require.NotNil(t, d, "floor 2 is a dungeon floor")
	rw, rh := altarHalfSize(t, s)

	probed := 0
	for room := range d.layout.Rooms {
		at, ok := s.hiddenCacheSpot(rand.New(rand.NewPCG(1, 2)), d, room, nil)
		if !ok {
			continue
		}
		probed++
		edges := []struct {
			name            string
			inside, outside PlaceArea
		}{
			{"right", PlaceArea{X: at.x + rw - 2*sliver, Y: at.y, W: sliver, H: sliver}, PlaceArea{X: at.x + rw + sliver, Y: at.y, W: sliver, H: sliver}},
			{"left", PlaceArea{X: at.x - rw + sliver, Y: at.y, W: sliver, H: sliver}, PlaceArea{X: at.x - rw - 2*sliver, Y: at.y, W: sliver, H: sliver}},
			{"bottom", PlaceArea{X: at.x, Y: at.y + rh - 2*sliver, W: sliver, H: sliver}, PlaceArea{X: at.x, Y: at.y + rh + sliver, W: sliver, H: sliver}},
			{"top", PlaceArea{X: at.x, Y: at.y - rh + sliver, W: sliver, H: sliver}, PlaceArea{X: at.x, Y: at.y - rh - 2*sliver, W: sliver, H: sliver}},
		}
		for _, e := range edges {
			assert.True(t, hiddenCacheSpotBlockedBy(s, d, room, at, e.inside), "room %d: a hidden cache's footprint reaches the altar's %s edge", room, e.name)
			assert.False(t, hiddenCacheSpotBlockedBy(s, d, room, at, e.outside), "room %d: a hidden cache's footprint stops at the altar's %s edge", room, e.name)
		}
	}
	require.Positive(t, probed, "some room holds a hidden cache spot")
}

// runFind is an unsafe find from the run: no item_instances row, not safe.
func runFind(name string) types.ItemConfig {
	return types.ItemConfig{TemplateID: uuid.New(), ItemType: types.ItemTypeWeapon, Name: name, AttackPower: 9, ItemLevel: 3}
}

// offeringRun is a run with an Altar of Transferring Light and delvers
// standing in its reach, a little apart, their replies recorded.
func offeringRun(t *testing.T, delvers int) (*Session, []uuid.UUID, *ecs.Entity, *recordingSender) {
	t.Helper()
	s := coopRun(t)
	sender := &recordingSender{}
	s.sender = sender
	altar := CreateTransferAltarEntity(s.EntityManager, 500, 500)
	ids := make([]uuid.UUID, delvers)
	for i := range ids {
		ids[i], _ = seatedDelver(t, s, "warrior", 500+constants.DefaultInteractableRange/2, 470+float64(i)*30)
	}
	return s, ids, altar, sender
}

// offer sends the delver's interact on the altar naming itemID, as the
// message loop does.
func offer(s *Session, playerID uuid.UUID, altar *ecs.Entity, itemID uuid.UUID) error {
	return s.interactOrTake(playerID, altar.ID, "", itemID)
}

// sentHomeOf is the body's sent-home record, nil when it has none.
func sentHomeOf(body *ecs.Entity) *components.SentHomeComponent {
	sc, ok := body.GetComponent(ecs.ComponentTypeSentHome)
	if !ok {
		return nil
	}
	return sc.(*components.SentHomeComponent)
}

// FS-544VP §B R12, R14, §D R22: an interact naming a bag find starts a 2 s
// offer; on its end the item is gone from the bag and the world, the body
// holds the record of it, and the state says sent_home.
func TestOffering_BagFind_SentHomeAfterTwoSeconds(t *testing.T) {
	s, ids, altar, _ := offeringRun(t, 1)
	body := delverEntity(t, s, ids[0])
	kept := carried(t, s, body.ID, runFind("Barrow Dagger"))
	sent := carried(t, s, body.ID, runFind("Barrow Blade"))

	require.NoError(t, offer(s, ids[0], altar, sent))
	require.NotNil(t, timedOpenOf(body))
	assert.Equal(t, components.TimedTargetOffer, timedOpenOf(body).TargetKind)
	assert.Equal(t, "offer", runState(t, s, ids[0]).CurrentPlayer.TimedOpen.TargetKind)
	ticks(s, int(OfferingDuration*30)-5)
	assert.Nil(t, sentHomeOf(body), "not before the 2 s")
	ticks(s, 7)

	assert.Equal(t, []uuid.UUID{kept}, inventory(t, s, body.ID).ItemIDs, "the bag is one shorter")
	_, stands := s.EntityManager.GetEntity(sent)
	assert.False(t, stands, "the item's entity is gone from the world")
	record := sentHomeOf(body)
	require.NotNil(t, record, "the body holds the sent-home record")
	require.Len(t, record.Items, 1)
	assert.Equal(t, "Barrow Blade", record.Items[0].Name)
	assert.Equal(t, 9, record.Items[0].AttackPower)
	assert.Equal(t, 3, record.Items[0].ItemLevel)
	assert.Nil(t, record.Items[0].InstanceID)
	assert.Nil(t, timedOpenOf(body), "the offering is over")
	state := runState(t, s, ids[0])
	assert.True(t, state.CurrentPlayer.SentHome)
	assert.Nil(t, state.CurrentPlayer.TimedOpen)
}

// FS-544VP §B R8, R9, R11: what may not be sent is refused not_sendable, a
// delver who has sent once already_sent at any altar, and out of reach or out
// of play as any interact is; a refusal starts nothing and changes nothing.
func TestOffering_Refusals_ChangeNothing(t *testing.T) {
	tests := []struct {
		name string
		// prepare returns the item the offering names
		prepare    func(t *testing.T, s *Session, ids []uuid.UUID, altar *ecs.Entity) uuid.UUID
		wantReason string
		wantErr    error
	}{
		{"no item named", func(t *testing.T, s *Session, ids []uuid.UUID, _ *ecs.Entity) uuid.UUID {
			carried(t, s, delverEntity(t, s, ids[0]).ID, runFind("Barrow Blade"))
			return uuid.Nil
		}, RefusalNotSendable, nil},
		{"a worn find", func(t *testing.T, s *Session, ids []uuid.UUID, _ *ecs.Entity) uuid.UUID {
			return wearing(t, s, delverEntity(t, s, ids[0]), func(e *components.EquipmentComponent, id *uuid.UUID) { e.WeaponSlot = id }, runFind("Barrow Blade"))
		}, RefusalNotSendable, nil},
		{"a safe item brought in", func(t *testing.T, s *Session, ids []uuid.UUID, _ *ecs.Entity) uuid.UUID {
			return carried(t, s, delverEntity(t, s, ids[0]).ID, checkedOutHelm())
		}, RefusalNotSendable, nil},
		{"another delver's find", func(t *testing.T, s *Session, ids []uuid.UUID, _ *ecs.Entity) uuid.UUID {
			return carried(t, s, delverEntity(t, s, ids[1]).ID, runFind("Barrow Blade"))
		}, RefusalNotSendable, nil},
		{"no item at all", func(t *testing.T, s *Session, ids []uuid.UUID, altar *ecs.Entity) uuid.UUID {
			return altar.ID
		}, RefusalNotSendable, nil},
		{"a second sending, at another altar", func(t *testing.T, s *Session, ids []uuid.UUID, _ *ecs.Entity) uuid.UUID {
			first := CreateTransferAltarEntity(s.EntityManager, 400, 500)
			standBy(t, s, ids[0], first)
			require.NoError(t, offer(s, ids[0], first, carried(t, s, delverEntity(t, s, ids[0]).ID, runFind("Barrow Dagger"))))
			ticks(s, int(OfferingDuration*30)+2)
			require.NotNil(t, sentHomeOf(delverEntity(t, s, ids[0])))
			body := transformOf(t, delverEntity(t, s, ids[0]))
			body.X, body.Y = 500+constants.DefaultInteractableRange/2, 470
			return carried(t, s, delverEntity(t, s, ids[0]).ID, runFind("Barrow Blade"))
		}, RefusalAlreadySent, nil},
		{"out of reach", func(t *testing.T, s *Session, ids []uuid.UUID, altar *ecs.Entity) uuid.UUID {
			standFar(t, s, ids[0], altar)
			return carried(t, s, delverEntity(t, s, ids[0]).ID, runFind("Barrow Blade"))
		}, RefusalTooFar, ErrOutOfRange},
		{"a dead delver", func(t *testing.T, s *Session, ids []uuid.UUID, _ *ecs.Entity) uuid.UUID {
			item := carried(t, s, delverEntity(t, s, ids[0]).ID, runFind("Barrow Blade"))
			healthComponentOf(delverEntity(t, s, ids[0])).CurrentHealth = 0
			tick(s)
			return item
		}, "", ErrDelverOutOfPlay},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s, ids, altar, sender := offeringRun(t, 2)
			itemID := tt.prepare(t, s, ids, altar)
			body := delverEntity(t, s, ids[0])
			bag := slices.Clone(inventory(t, s, body.ID).ItemIDs)
			record := sentHomeOf(body)
			told := len(sender.to(ids[0]))

			err := offer(s, ids[0], altar, itemID)

			if tt.wantErr != nil {
				require.ErrorIs(t, err, tt.wantErr)
			} else {
				require.NoError(t, err)
			}
			if tt.wantReason != "" {
				assert.Equal(t, tt.wantReason, lastReply(t, sender, ids[0])["reason"])
			} else {
				assert.Len(t, sender.to(ids[0]), told, "an out-of-play interact is not answered")
			}
			assert.Nil(t, timedOpenOf(body), "no offering starts")
			ticks(s, int(OfferingDuration*30)+2)
			assert.Equal(t, bag, inventory(t, s, body.ID).ItemIDs, "the bag is unchanged")
			assert.Equal(t, record, sentHomeOf(body), "the record is unchanged")
		})
	}
}

// FS-544VP §B R12, Edge States "Offering interrupted": moving cancels the
// offering; nothing is sent, the use is not spent, and the delver may offer
// again.
func TestOffering_MovingCancels_UseNotSpent(t *testing.T) {
	s, ids, altar, _ := offeringRun(t, 1)
	body := delverEntity(t, s, ids[0])
	find := carried(t, s, body.ID, runFind("Barrow Blade"))
	require.NoError(t, offer(s, ids[0], altar, find))
	tick(s)
	transformOf(t, body).Y += 3

	ticks(s, int(OfferingDuration*30)+2)
	assert.Nil(t, sentHomeOf(body), "nothing sent")
	assert.Equal(t, []uuid.UUID{find}, inventory(t, s, body.ID).ItemIDs)

	require.NoError(t, offer(s, ids[0], altar, find))
	ticks(s, int(OfferingDuration*30)+2)
	assert.NotNil(t, sentHomeOf(body), "the use was not spent: a second offering sends it")
	assert.Empty(t, inventory(t, s, body.ID).ItemIDs)
}

// FS-544VP §B R13: two delvers offering at one altar at once each complete,
// each sending their own find; FS-MQYEX R16's shared end does not apply.
func TestOffering_TwoDelversAtOneAltar_BothComplete(t *testing.T) {
	s, ids, altar, _ := offeringRun(t, 2)
	first, second := delverEntity(t, s, ids[0]), delverEntity(t, s, ids[1])
	require.NoError(t, offer(s, ids[0], altar, carried(t, s, first.ID, runFind("Barrow Blade"))))
	require.NoError(t, offer(s, ids[1], altar, carried(t, s, second.ID, runFind("Barrow Helm"))))

	ticks(s, int(OfferingDuration*30)+2)

	require.NotNil(t, sentHomeOf(first))
	require.NotNil(t, sentHomeOf(second))
	assert.Equal(t, "Barrow Blade", sentHomeOf(first).Items[0].Name)
	assert.Equal(t, "Barrow Helm", sentHomeOf(second).Items[0].Name)
	assert.Empty(t, inventory(t, s, first.ID).ItemIDs)
	assert.Empty(t, inventory(t, s, second.ID).ItemIDs)
}

// FS-544VP §B R14, Edge States "The item changes during the offering": an
// item equipped or destroyed before the offering ends is not sent, and the
// use is not spent.
func TestOffering_ItemChangesMidOffering_NothingSent(t *testing.T) {
	tests := []struct {
		name   string
		change func(s *Session, playerID uuid.UUID, body *ecs.Entity, itemID uuid.UUID) error
	}{
		{"equipped", func(s *Session, _ uuid.UUID, body *ecs.Entity, itemID uuid.UUID) error {
			return s.handleEquip(constants.ActionEquip, body.ID, itemID)
		}},
		{"destroyed", func(s *Session, playerID uuid.UUID, _ *ecs.Entity, itemID uuid.UUID) error {
			s.destroyItem(playerID, itemID)
			return nil
		}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s, ids, altar, _ := offeringRun(t, 1)
			body := delverEntity(t, s, ids[0])
			find := carried(t, s, body.ID, runFind("Barrow Blade"))
			require.NoError(t, offer(s, ids[0], altar, find))
			tick(s)
			require.NoError(t, tt.change(s, ids[0], body, find))
			require.NotContains(t, inventory(t, s, body.ID).ItemIDs, find)

			ticks(s, int(OfferingDuration*30)+2)

			assert.Nil(t, sentHomeOf(body), "nothing sent, the use not spent")
			assert.False(t, runState(t, s, ids[0]).CurrentPlayer.SentHome)
		})
	}
}

// FS-544VP §B R15, §D R22, Edge States "Kept floors": the record rides the
// body across a floor change and back to the altar's kept floor, where a
// second sending is still refused already_sent; a fresh state (a
// reconnect's) still says sent_home.
func TestOffering_RecordSurvivesFloorChangesAndReturn(t *testing.T) {
	s, ids := dungeonRun(t, 4, 1, 0)
	sender := &recordingSender{}
	s.sender = sender
	currentFloor(t, s).Count = 5
	require.NoError(t, s.stepFloor(components.StairsUp))
	for _, m := range monstersInWorld(s.EntityManager) {
		s.EntityManager.RemoveEntity(m.ID)
	}
	body := delverEntity(t, s, ids[0])
	at := transformOf(t, body)
	altar := CreateTransferAltarEntity(s.EntityManager, at.X-constants.DefaultInteractableRange/2, at.Y)
	require.NoError(t, offer(s, ids[0], altar, carried(t, s, body.ID, runFind("Barrow Blade"))))
	ticks(s, int(OfferingDuration*30)+2)
	require.NotNil(t, sentHomeOf(body))

	require.NoError(t, s.stepFloor(components.StairsUp))
	assert.NotNil(t, sentHomeOf(body), "kept across the floor change")
	assert.True(t, runState(t, s, ids[0]).CurrentPlayer.SentHome)

	require.NoError(t, s.stepFloor(components.StairsDown))
	kept, ok := s.EntityManager.GetEntity(altar.ID)
	require.True(t, ok, "the altar stands on its kept floor")
	standBy(t, s, ids[0], kept)
	require.NoError(t, offer(s, ids[0], kept, carried(t, s, body.ID, runFind("Barrow Helm"))))
	assert.Equal(t, RefusalAlreadySent, lastReply(t, sender, ids[0])["reason"])
	assert.True(t, runState(t, s, ids[0]).CurrentPlayer.SentHome)
}
