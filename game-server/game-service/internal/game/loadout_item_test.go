package game

import (
	"bytes"
	"context"
	"log/slog"
	"testing"

	pbevents "github.com/darkphotonKN/barrowspire-server/common/api/proto/events"
	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/items"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/serializer"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// affixedLoadoutClient is the items service with one delver's loadout: a
// unique weapon and a ring, each with stored affixes, item level and required
// level.
type affixedLoadoutClient struct {
	countingItemsClient
	loadout *pb.GetLoadoutWithItemsResponse
}

func (c *affixedLoadoutClient) GetLoadoutWithItems(_ context.Context, _ *pb.GetLoadoutWithItemsRequest) (*pb.GetLoadoutWithItemsResponse, error) {
	return c.loadout, nil
}

func (c *affixedLoadoutClient) CheckOutRunGear(_ context.Context, _ *pb.CheckOutRunGearRequest) (*pb.CheckOutRunGearResponse, error) {
	return &pb.CheckOutRunGearResponse{Loadout: c.loadout}, nil
}

var (
	storedWeaponAffixes = []types.Affix{
		{Stat: types.AffixStrength, Tier: 2, Value: 5},
		{Stat: types.AffixCritChance, Tier: 1, Value: 3},
	}
	storedRingAffixes = []types.Affix{{Stat: types.AffixMaxHealth, Tier: 1, Value: 8}}
)

func pbAffixes(affixes []types.Affix) []*pb.Affix {
	out := make([]*pb.Affix, 0, len(affixes))
	for _, a := range affixes {
		out = append(out, &pb.Affix{Stat: a.Stat, Tier: int32(a.Tier), Value: int32(a.Value)})
	}
	return out
}

func eventAffixes(affixes []*pbevents.ItemAffix) []types.Affix {
	out := make([]types.Affix, 0, len(affixes))
	for _, a := range affixes {
		out = append(out, types.Affix{Stat: a.GetStat(), Tier: int(a.GetTier()), Value: int(a.GetValue())})
	}
	return out
}

func affixedLoadout() *pb.GetLoadoutWithItemsResponse {
	return &pb.GetLoadoutWithItemsResponse{
		Weapon: &pb.ItemInstance{
			Id: uuid.NewString(), TemplateId: uuid.NewString(), ItemType: "weapon",
			Name: "Gravewarden's Edge", AttackPower: 9, RarityId: "r-fabled",
			ItemLevel: 9, RequiredLevel: 6, Affixes: pbAffixes(storedWeaponAffixes),
			UniqueEffectCode: "life_on_kill", UniqueEffectText: "Heals you when you slay a foe.",
		},
		Ring_1: &pb.ItemInstance{
			Id: uuid.NewString(), TemplateId: uuid.NewString(), ItemType: "ring",
			Name: "Iron Band", RarityId: "r-normal",
			ItemLevel: 3, RequiredLevel: 1, Affixes: pbAffixes(storedRingAffixes),
		},
	}
}

// A loadout item with affixes is seated with its stored item level, affixes,
// required level and unique effect, shows them in world state, and is
// extracted with them unchanged. FS-4R9M9 §Requirements 20, 53, 54.
func TestLoadoutItem_WithAffixes_RoundTripsSeatStateAndExtraction(t *testing.T) {
	client := &affixedLoadoutClient{loadout: affixedLoadout()}
	em := ecs.NewEntityManager()
	s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, em, &mockEventEmitter{}, client, RunBounds())
	s.InitialSystems()

	// the server's order: the roster is seated before the world is built
	memberID := uuid.New()
	s.AddPlayer(memberID, types.CharacterInPlay{Name: "Wren", Class: "warrior", Level: 6}, "")
	s.InitialMapObjects(nil)
	eq, _ := delverEntity(t, s, memberID).GetComponent(ecs.ComponentTypeEquipment)
	equipment := eq.(*components.EquipmentComponent)
	require.NotNil(t, equipment.WeaponSlot, "the unique is worn at level 6")
	require.NotNil(t, equipment.Ring1Slot, "the ring is worn")

	// seated
	weapon := itemComponent(t, s, *equipment.WeaponSlot)
	assert.Equal(t, 9, weapon.ItemLevel)
	assert.Equal(t, 6, weapon.RequiredLevel)
	assert.Equal(t, storedWeaponAffixes, weapon.Affixes)
	assert.Equal(t, rarityFabled, weapon.RarityCode)
	assert.Equal(t, "life_on_kill", weapon.UniqueEffectCode)
	assert.Equal(t, "Heals you when you slay a foe.", weapon.UniqueEffectText)

	// shown in world state
	state, err := serializer.NewStateSerializer(em, nil).SerializeBackendState(context.Background(), s.ID, types.WorldTypeRun, em.GetAllEntities())
	require.NoError(t, err)
	me := state.Players[memberID]
	require.NotNil(t, me)
	require.NotNil(t, me.Equipment.Weapon)
	shown := me.Equipment.Weapon
	assert.Equal(t, rarityFabled, shown.Rarity)
	assert.Equal(t, 9, shown.ItemLevel)
	assert.Equal(t, 6, shown.RequiredLevel)
	assert.Equal(t, storedWeaponAffixes, shown.Affixes)
	assert.Equal(t, "Heals you when you slay a foe.", shown.UniqueEffect)
	require.NotNil(t, me.Equipment.Ring1, "a ring is shown in its slot")
	assert.Equal(t, storedRingAffixes, me.Equipment.Ring1.Affixes)
	assert.Equal(t, rarityNormal, me.Equipment.Ring1.Rarity)

	// extracted
	outbox := &capturingOutbox{}
	s.sessionCloser = &homeReturner{run: s}
	s.eventEmitter = NewService(committingTxDB(t), outbox, noWake{}, testRetry(t), nil)
	s.sender = &recordingSender{}
	s.endSessionCh = make(chan bool, 64)
	markEscaped(t, delverEntity(t, s, memberID))
	s.endSession()

	event := outbox.itemsExtracted(t)
	require.Len(t, event.PlayerItems, 1)
	out := event.PlayerItems[0].Equipment
	require.NotNil(t, out.GetWeapon())
	assert.Equal(t, int32(9), out.Weapon.ItemLevel)
	assert.Equal(t, int32(6), out.Weapon.RequiredLevel)
	assert.Equal(t, storedWeaponAffixes, eventAffixes(out.Weapon.Affixes))
	require.NotNil(t, out.GetRing_1())
	assert.Equal(t, int32(3), out.Ring_1.ItemLevel)
	assert.Equal(t, storedRingAffixes, eventAffixes(out.Ring_1.Affixes))
}

// An item found in a chest leaves the run with the item level, required
// level and affixes it rolled. FS-4R9M9 §Requirements 47, 49.
func TestExtraction_ChestItem_CarriesItsRoll(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	s := p.s
	outbox := &capturingOutbox{}
	s.sessionCloser = &homeReturner{run: s}
	s.eventEmitter = NewService(committingTxDB(t), outbox, noWake{}, testRetry(t), nil)
	s.sender = &recordingSender{}
	s.endSessionCh = make(chan bool, 64)

	found := itemComponent(t, s, p.pickedUpItemID)
	require.Equal(t, 1, found.ItemLevel, "a floor 1 chest of level 1 delvers rolls at 1")
	// a roll the extraction must carry exactly, whatever the dice gave
	found.ItemLevel = 7
	found.RequiredLevel = 6
	found.Affixes = []types.Affix{{Stat: types.AffixDefense, Tier: 2, Value: 3}}

	markEscaped(t, delverEntity(t, s, p.carrier))
	s.endSession()

	event := outbox.itemsExtracted(t)
	var satchel []*pbevents.Item
	for _, items := range event.PlayerItems {
		if items.MemberId == p.carrier.String() {
			satchel = items.Inventory
		}
	}
	require.Len(t, satchel, 1)
	assert.Equal(t, int32(7), satchel[0].ItemLevel)
	assert.Equal(t, int32(6), satchel[0].RequiredLevel)
	assert.Equal(t, found.Affixes, eventAffixes(satchel[0].Affixes))
}

// rarityProbeClient is the items service with one delver's loadout, recording
// each rarity load and whether it was given a deadline.
type rarityProbeClient struct {
	affixedLoadoutClient
	raritiesErr  error
	rarityLoads  int
	deadlineSeen bool
}

func (c *rarityProbeClient) ListItemRarities(ctx context.Context) (*pb.ListItemRaritiesResponse, error) {
	c.rarityLoads++
	_, c.deadlineSeen = ctx.Deadline()
	if c.raritiesErr != nil {
		return nil, c.raritiesErr
	}
	return pbRarities(), nil
}

// Rarities are loaded once, while the world is built and before its loop can
// run, under a deadline; seating and building floors never load them again.
// FS-4R9M9 §Requirements 22, 53.
func TestNewSession_LoadsRaritiesOnceAtBuild_WithADeadline(t *testing.T) {
	for name, bounds := range map[string]WorldBounds{"run": RunBounds(), "hub": HubBounds()} {
		t.Run(name, func(t *testing.T) {
			client := &rarityProbeClient{affixedLoadoutClient: affixedLoadoutClient{loadout: affixedLoadout()}}
			s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, client, bounds)

			assert.Equal(t, 1, client.rarityLoads, "loaded at build")
			assert.True(t, client.deadlineSeen, "the load has a deadline")
			assert.Len(t, s.lootRarities, len(pbRarities().ItemRarities))

			memberID := uuid.New()
			s.AddPlayer(memberID, types.CharacterInPlay{Name: "Wren", Class: "warrior", Level: 6}, "")
			s.AddPlayer(uuid.New(), types.CharacterInPlay{Name: "Ash", Class: "mage", Level: 6}, "")
			if bounds.Type == types.WorldTypeRun {
				s.InitialSystems()
				s.InitialMapObjects(nil)
			}
			assert.Equal(t, 1, client.rarityLoads, "never loaded again")

			eq, _ := delverEntity(t, s, memberID).GetComponent(ecs.ComponentTypeEquipment)
			weapon := eq.(*components.EquipmentComponent).WeaponSlot
			require.NotNil(t, weapon)
			assert.Equal(t, rarityFabled, itemComponent(t, s, *weapon).RarityCode)
		})
	}
}

// With rarities unavailable at build, delvers are seated with unlabelled items
// and nobody's seating retries the load. FS-4R9M9 §Requirements 22.
func TestAddPlayer_RaritiesUnavailableAtBuild_SeatsWithoutRetrying(t *testing.T) {
	client := &rarityProbeClient{
		affixedLoadoutClient: affixedLoadoutClient{loadout: affixedLoadout()},
		raritiesErr:          context.DeadlineExceeded,
	}
	s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, client, HubBounds())

	memberID := uuid.New()
	s.AddPlayer(memberID, types.CharacterInPlay{Name: "Wren", Class: "warrior", Level: 6}, "")
	s.AddPlayer(uuid.New(), types.CharacterInPlay{Name: "Ash", Class: "mage", Level: 6}, "")

	assert.Equal(t, 1, client.rarityLoads)
	assert.Empty(t, s.lootRarities)
	eq, _ := delverEntity(t, s, memberID).GetComponent(ecs.ComponentTypeEquipment)
	weapon := eq.(*components.EquipmentComponent).WeaponSlot
	require.NotNil(t, weapon)
	assert.Empty(t, itemComponent(t, s, *weapon).RarityCode)
}

// greaterPotionTemplate is the catalogue's Greater Heal Potion: 30 % of max
// health. FS-P9G8R §Change: Potion sizes S2.
func greaterPotionTemplate() *pb.ItemTemplate {
	return &pb.ItemTemplate{Id: uuid.NewString(), ItemName: "Greater Heal Potion", Rarity: templateRarity, ItemType: "consumable", HealingAmount: 30, HealPercent: 30}
}

// storedPotion is a stored instance of template: no heal percent of its own.
func storedPotion(templateID string) *pb.ItemInstance {
	return &pb.ItemInstance{Id: uuid.NewString(), TemplateId: templateID, ItemType: "consumable", Name: "Greater Heal Potion", HealingAmount: 30, RarityId: "r-normal"}
}

// A stored potion takes its heal percent from the session's catalogue by its
// template id; one whose template the catalogue lacks gets 0, logged at warn.
// FS-P9G8R §Change: Potion sizes S9; §Edge States "Template missing".
func TestLoadoutItemConfig_StoredPotion_TakesItsHealPercentFromTheCatalogue(t *testing.T) {
	var buf bytes.Buffer
	prev := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&buf, nil)))
	t.Cleanup(func() { slog.SetDefault(prev) })

	greater := greaterPotionTemplate()
	pool, err := buildLootPool([]*pb.ItemTemplate{greater})
	require.NoError(t, err)

	known := loadoutItemConfig(storedPotion(greater.Id), nil, pool)
	assert.Equal(t, 30, known.HealPercent)
	assert.Empty(t, buf.String(), "a known template logs nothing")

	missing := loadoutItemConfig(storedPotion(uuid.NewString()), nil, pool)
	assert.Zero(t, missing.HealPercent, "not a health potion on the server")
	assert.Contains(t, buf.String(), "level=WARN")
}

// catalogueLoadoutClient is the items service with one delver's loadout and a
// catalogue of its own.
type catalogueLoadoutClient struct {
	affixedLoadoutClient
	templates *pb.ListItemTemplatesResponse
}

func (c *catalogueLoadoutClient) ListItemTemplates(_ context.Context) (*pb.ListItemTemplatesResponse, error) {
	return c.templates, nil
}

// A stored loadout Greater potion, seated in the server's order (the roster
// before the world), heals 30 % of max health and is recorded consumed as
// before. FS-P9G8R §Change: Potion sizes S9, S11; §Acceptance Criteria.
func TestRun_Drink_StoredLoadoutGreaterPotionHealsThirtyPercent(t *testing.T) {
	greater := greaterPotionTemplate()
	potion := storedPotion(greater.Id)
	client := &catalogueLoadoutClient{
		affixedLoadoutClient: affixedLoadoutClient{loadout: &pb.GetLoadoutWithItemsResponse{Consumable_1: potion}},
		templates:            &pb.ListItemTemplatesResponse{Items: append(lootTemplates(true).Items, greater)},
	}
	s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, client, RunBounds())
	s.InitialSystems()

	memberID := uuid.New()
	s.AddPlayer(memberID, types.CharacterInPlay{Name: "Wren", Class: "warrior", Level: 1}, "")
	s.InitialMapObjects(nil)
	tick(s)
	delver := delverEntity(t, s, memberID)
	hurt(t, delver, 10, 200)

	s.Drink(memberID)
	tick(s)

	assert.Equal(t, 70, currentHealth(delver), "30 % of 200")
	assert.Equal(t, []uuid.UUID{uuid.MustParse(potion.Id)}, consumedIDsOf(potionOf(t, delver)))
}

// bagCatalogueClient is catalogueLoadoutClient with a bag checked out for the
// run beside the worn loadout.
type bagCatalogueClient struct {
	catalogueLoadoutClient
	bag []*pb.ItemInstance
}

func (c *bagCatalogueClient) CheckOutRunGear(_ context.Context, _ *pb.CheckOutRunGearRequest) (*pb.CheckOutRunGearResponse, error) {
	return &pb.CheckOutRunGearResponse{Loadout: c.loadout, Bag: c.bag}, nil
}

// A stored Greater potion in the bag, seated in the server's order (the roster
// before the world), is carried as the 30 % size, so it heals as one once worn.
// FS-P9G8R §Change: Potion sizes S9.
func TestAddPlayer_StoredBagGreaterPotionCarriesItsCataloguePercent(t *testing.T) {
	greater := greaterPotionTemplate()
	client := &bagCatalogueClient{
		catalogueLoadoutClient: catalogueLoadoutClient{
			affixedLoadoutClient: affixedLoadoutClient{loadout: &pb.GetLoadoutWithItemsResponse{}},
			templates:            &pb.ListItemTemplatesResponse{Items: append(lootTemplates(true).Items, greater)},
		},
		bag: []*pb.ItemInstance{storedPotion(greater.Id)},
	}
	s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, client, RunBounds())
	s.InitialSystems()

	memberID := uuid.New()
	s.AddPlayer(memberID, types.CharacterInPlay{Name: "Wren", Class: "warrior", Level: 1}, "")
	s.InitialMapObjects(nil)

	carried := inventory(t, s, delverEntity(t, s, memberID).ID).ItemIDs
	require.Len(t, carried, 1)
	assert.Equal(t, 30, itemComponent(t, s, carried[0]).HealPercent)
}

// A world that keeps no catalogue (the hub by design, or a world whose load
// came back empty or failed) has nothing to look a stored potion up in: the
// potion gets 0 and nothing warns, since no fetched catalogue lacks its
// template. FS-P9G8R §Change: Potion sizes S9; FS-B0H2D §Requirements 9.
func TestLoadoutItemConfig_NoCatalogue_StoredPotionGetsZeroWithoutWarning(t *testing.T) {
	logged := capturedLog(t)

	config := loadoutItemConfig(storedPotion(uuid.NewString()), nil, lootPool{})

	assert.Zero(t, config.HealPercent)
	assert.Empty(t, logged.String(), "no catalogue was fetched, so none lacks the template")
}

// A delver seated in the hub with a potion in a consumable slot is seated
// without a warning: the hub keeps no catalogue by design, so its seat looks
// nothing up. FS-P9G8R §Change: Potion sizes S9; FS-B0H2D §Requirements 9.
func TestAdmit_Hub_StoredPotionSeatsWithoutWarning(t *testing.T) {
	logged := capturedLog(t)

	client := &affixedLoadoutClient{loadout: &pb.GetLoadoutWithItemsResponse{Consumable_1: storedPotion(uuid.NewString())}}
	s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, client, HubBounds())
	s.InitialSystems()

	memberID := uuid.New()
	require.NoError(t, s.Admit(memberID, types.CharacterInPlay{Name: "Wren", Class: "warrior", Level: 1}, ""))

	require.NotNil(t, delverEntity(t, s, memberID))
	assert.NotContains(t, logged.String(), "is not in the session's catalogue")
}

// A run whose catalogue came back empty seats a stored bag potion without the
// missing-template warning: the world keeps no catalogue, which its build
// already logged. FS-P9G8R §Change: Potion sizes S9; §Edge States.
func TestAddPlayer_RunWithoutCatalogue_StoredBagPotionSeatsWithoutWarning(t *testing.T) {
	logged := capturedLog(t)

	client := &bagCatalogueClient{
		catalogueLoadoutClient: catalogueLoadoutClient{
			affixedLoadoutClient: affixedLoadoutClient{loadout: &pb.GetLoadoutWithItemsResponse{}},
			templates:            &pb.ListItemTemplatesResponse{},
		},
		bag: []*pb.ItemInstance{storedPotion(uuid.NewString())},
	}
	s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, client, RunBounds())
	s.InitialSystems()

	memberID := uuid.New()
	s.AddPlayer(memberID, types.CharacterInPlay{Name: "Wren", Class: "warrior", Level: 1}, "")

	require.Len(t, inventory(t, s, delverEntity(t, s, memberID).ID).ItemIDs, 1)
	assert.NotContains(t, logged.String(), "is not in the session's catalogue")
}
