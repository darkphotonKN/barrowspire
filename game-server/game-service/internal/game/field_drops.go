package game

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

/*
	Field loot: a field's drops are derived from the Spire's, never copied
	(FS-X2F2H §D). A kill rolls the Spire row its creature drops as at the
	place's drop factor; a container keeps each item of the Spire's chest roll
	at that factor. A field pile is the killer's for FieldLootWindow, then
	anyone's, and is removed FieldDropPileLifetime after it lands.
*/

/**
* fieldDrops is a field world's drop consumer, where a run's monsterDrops
* stands: one roll per kill record, against the live Spire row the creature
* drops as, at that row's chance × the place's drop factor, read at roll time
* (FS-X2F2H §Requirements 31, D17, D23). What drops lands in a pile reserved
* for the killer (R33). No field kill rolls Fabled. It runs on the field's tick,
* like any KillConsumer.
**/
type fieldDrops struct {
	s *Session
	r lootRand // the chance, count and type rolls
}

func newFieldDrops(s *Session, r lootRand) *fieldDrops {
	return &fieldDrops{s: s, r: r}
}

func (f *fieldDrops) ConsumeKill(record systems.KillRecord) {
	place, ok := f.s.FieldPlace()
	if !ok {
		return
	}
	table, ok := fieldDropFor(record)
	if !ok {
		return
	}

	// its item and potion chances take the place's drop factor; a field rolls
	// no Fabled at any chance (FS-M8CSE §G R33), and its plunder never reaches
	// the currency seam (FS-KX24C §F R22)
	plunder := f.s.rollKillDrop(f.r, table, place.DropFactor, 0, record.Level)
	if len(plunder.Items) == 0 {
		return
	}

	CreateFieldDropPileEntity(f.s.EntityManager, record.X, record.Y, plunder.Items, record.KillerMemberID)
}

// fieldDropFor is the Spire row a field kill rolls, read now: the boss row for
// a field boss (FS-THHST §F R26), the elite row for any elite, else the row of
// the archetype the creature drops as.
func fieldDropFor(record systems.KillRecord) (MonsterDrop, bool) {
	if record.Boss {
		return BossMonsterDrop, true
	}
	if record.Elite {
		return EliteMonsterDrop, true
	}
	as, ok := FieldDropsAs[record.Archetype]
	if !ok {
		return MonsterDrop{}, false
	}
	table, ok := MonsterDrops[as]
	return table, ok
}

/**
* fieldContainerRoll is a field container's roll (FS-X2F2H §Requirements 32):
* the Spire's items and potion for the container's kind unchanged
* (rollContainerItems, its row and type split included) at the item level
* given, then each made item and potion kept with probability factor, the
* place's drop factor (FS-1D6BX §Requirements 7). What is not kept leaves the
* world. A field's plunder holds items only: never gold, never a gem, and it
* draws nothing for them (FS-KX24C §F R22).
**/
func (s *Session) fieldContainerRoll(r lootRand, kind components.ContainerKind, itemLevel int, factor float64) (Plunder, error) {
	rolled, err := s.rollContainerItems(r, kind, chestDropAt(itemLevel))
	if err != nil {
		return Plunder{}, err
	}

	kept, dropped := keepEach(r, rolled.Items, factor)
	for _, id := range dropped {
		s.EntityManager.RemoveEntity(id)
	}
	return Plunder{Items: kept}, nil
}

// keepEach keeps each id with probability factor, one roll per id, in order.
func keepEach(r lootRand, ids []uuid.UUID, factor float64) (kept, dropped []uuid.UUID) {
	for _, id := range ids {
		if r.Float64() < factor {
			kept = append(kept, id)
		} else {
			dropped = append(dropped, id)
		}
	}
	return kept, dropped
}

/**
* ageFieldDropPiles is a field's piles on its tick (FS-X2F2H §Requirements
* 33–34): each ages by deltaTime, its reservation ends once it has lain
* FieldLootWindow, and it is removed with whatever it holds once it has lain
* FieldDropPileLifetime, or at once when emptied. A run's piles are never
* touched. It runs on the tick, unlocked, as the kill consumers do.
**/
func (s *Session) ageFieldDropPiles(deltaTime float64, entities []*ecs.Entity) {
	if s.worldType != types.WorldTypeField {
		return
	}

	for _, entity := range entities {
		cc, ok := entity.GetComponent(ecs.ComponentTypeContainer)
		if !ok {
			continue
		}
		pile, ok := cc.(*components.ContainerComponent)
		if !ok || pile.Kind != components.ContainerKindDropPile {
			continue
		}

		pile.Age += deltaTime
		if pile.Age >= FieldLootWindow {
			pile.ReservedFor = uuid.Nil
		}

		var held []uuid.UUID
		if lc, ok := entity.GetComponent(ecs.ComponentTypeItemIDList); ok {
			held = lc.(*components.ItemIDListComponent).ItemIDs
		}
		// currency still held is content too, as on a run's pile (FS-T60CR
		// §B R8); a field never holds any (R12)
		if (len(held) > 0 || !pile.Held.IsZero()) && pile.Age < FieldDropPileLifetime {
			continue
		}

		for _, itemID := range held {
			s.EntityManager.RemoveEntity(itemID)
		}
		s.EntityManager.RemoveEntity(entity.ID)
	}
}

// reservedAgainst is whether the container is a pile still reserved for
// someone other than the member. Only a field pile is ever reserved.
// FS-X2F2H §Requirements 33.
func reservedAgainst(container *ecs.Entity, memberID uuid.UUID) bool {
	cc, ok := container.GetComponent(ecs.ComponentTypeContainer)
	if !ok {
		return false
	}
	pile, ok := cc.(*components.ContainerComponent)
	return ok && pile.ReservedFor != uuid.Nil && pile.ReservedFor != memberID
}
