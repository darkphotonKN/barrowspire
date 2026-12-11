package config

import (
	"fmt"

	grpccharacter "github.com/darkphotonKN/barrowspire-server/game-service/grpc/character"
	grpcitems "github.com/darkphotonKN/barrowspire-server/game-service/grpc/items"
	grpcwallet "github.com/darkphotonKN/barrowspire-server/game-service/grpc/wallet"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/gameserver"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/quest"
)

// The quest module and the game server meet only here: each answers the
// interface the other owns (FS-VHYYH §B R18, ADR-0122 Decision 3).
var (
	_ gameserver.Quests = (*quest.Module)(nil)
	_ quest.Game        = (*gameserver.Server)(nil)
	_ quest.Messenger   = (*gameserver.Server)(nil)
	_ facts.Subscriber  = (*quest.Module)(nil)

	// a turn-in's rewards are paid through the services' own clients
	// (FS-VHYYH §F R39, R42)
	_ quest.Bag         = (*grpcitems.Client)(nil)
	_ quest.Purse       = (*grpcwallet.Client)(nil)
	_ quest.Progression = (*grpccharacter.Client)(nil)
)

/**
* questItemTemplates are the item templates a quest may grant: every items
* database holds them under these fixed ids, made by items-service's own
* migrations (000032 the Antidote, 000033 the Restoring Draught, 000034 the
* Superior and Grand Heal Potions). game-service learns the rest of the
* catalogue only when a world is built, from items-service, and does not wait
* on it to start, so a quest naming any other template is refused at startup
* (FS-VHYYH §A R6). Another template becomes grantable by fixing its id in an
* items-service migration and adding it here.
**/
var questItemTemplates = map[string]string{
	"aa900000-0000-0000-0000-000000000001": "Antidote",
	"aa900000-0000-0000-0000-000000000002": "Restoring Draught",
	"aa900000-0000-0000-0000-000000000003": "Superior Heal Potion",
	"aa900000-0000-0000-0000-000000000004": "Grand Heal Potion",
}

// loadQuestCatalogue reads and validates the quest definitions against what
// the game knows (questKnown). An error names every faulty file and its fault;
// game-service refuses to start on it (FS-VHYYH §A R6).
func loadQuestCatalogue() (*quest.Catalogue, error) {
	known, err := questKnown()
	if err != nil {
		return nil, err
	}
	return quest.Load(known)
}

// questKnown is what a quest definition may name: the NPC ids the hub and the
// fields place, the monster archetypes, the places a monster dies (the Spire
// and every field), the grantable item templates and the bag's capacity.
func questKnown() (quest.Known, error) {
	npcs, err := game.NPCIDs()
	if err != nil {
		return quest.Known{}, fmt.Errorf("NPC ids for the quest definitions: %w", err)
	}
	var archetypes []string
	for _, archetype := range game.Archetypes() {
		archetypes = append(archetypes, string(archetype))
	}
	places := []string{facts.PlaceSpire}
	for _, place := range game.FieldPlaces() {
		places = append(places, string(place.ID))
	}
	return quest.Known{
		NPCs:          npcs,
		Archetypes:    archetypes,
		Places:        places,
		ItemTemplates: questItemTemplates,
		BagCapacity:   game.BagCapacity,
	}, nil
}
