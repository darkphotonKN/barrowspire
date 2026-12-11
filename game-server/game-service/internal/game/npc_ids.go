package game

import (
	"fmt"
	"slices"
)

/**
* NPCIDs is every NPC id the hub and the fields place, each once, sorted: the
* hub's function NPCs, residents and fixed residents, and each field place's
* residents as its layout lays them. It reads map data and builds no world.
* The startup wiring validates quest definitions against it (FS-VHYYH §A R6,
* R7); an error is a field whose layout cannot be laid, which would stop its
* world being built too.
**/
func NPCIDs() ([]string, error) {
	var ids []string
	for _, npc := range hubNPCs {
		ids = append(ids, npc.ID)
	}
	for _, resident := range hubResidents {
		ids = append(ids, resident.ID)
	}
	for _, resident := range hubFixedResidents {
		ids = append(ids, resident.ID)
	}
	for _, place := range FieldPlaces() {
		layout, err := place.Layout.Layout()
		if err != nil {
			return nil, fmt.Errorf("lay out field %s: %w", place.ID, err)
		}
		for _, resident := range layout.Residents {
			ids = append(ids, resident.ID)
		}
	}
	slices.Sort(ids)
	return slices.Compact(ids), nil
}
