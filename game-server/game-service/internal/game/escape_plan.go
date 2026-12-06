package game

import (
	"math/rand"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
)

/**
* The hidden escape (FS-36KZS §A, §D). A run has one escape door and one
* switch, on two different floors, each in its floor's owed mystery chamber.
* Where they stand is the run's escape plan, rolled once with the run's height
* and kept on the run-level entity beside the tome and hallowed-altar plans.
* Pulling the switch unlocks the door for the run's life: the door's lock is
* the plan's, set whenever the party arrives on the door's floor, built fresh
* or kept (lockEscapeDoorFromPlan).
**/

// rollEscapePlan draws the escape plan of a run beginning on first of height
// floors: the door's floor uniform from the floor above first (floor 2 at the
// least) to the top, the switch's uniform from first to the floor below the
// door's. A run whose first floor is its top has none (R2-R4).
func rollEscapePlan(rng populationRand, first, height int) (doorFloor, switchFloor int, ok bool) {
	if first >= height {
		return 0, 0, false
	}
	lowest := max(firstFloor+1, first+1)
	doorFloor = lowest + rng.IntN(height-lowest+1)
	switchFloor = first + rng.IntN(doorFloor-first)
	return doorFloor, switchFloor, true
}

// setEscapePlan puts the run's escape door on doorFloor and its switch on
// switchFloor, on the run-level entity beside the floor (R1). Without a
// run-level entity there is nothing to hold it.
func (s *Session) setEscapePlan(doorFloor, switchFloor int) {
	if runLevel, ok := runLevelEntity(s.EntityManager.GetAllEntities()); ok {
		runLevel.AddComponent(&components.EscapePlanComponent{DoorFloor: doorFloor, SwitchFloor: switchFloor})
	}
}

// escapePlan is the run's escape plan; false when it has none (a run whose
// first floor is its top, a world without floors).
func (s *Session) escapePlan() (*components.EscapePlanComponent, bool) {
	runLevel, ok := runLevelEntity(s.EntityManager.GetAllEntities())
	if !ok {
		return nil, false
	}
	pc, ok := runLevel.GetComponent(ecs.ComponentTypeEscapePlan)
	if !ok {
		return nil, false
	}
	return pc.(*components.EscapePlanComponent), true
}

// owedUse is what a floor owes by the escape plan: what stands in its owed
// mystery chamber, or in the open on a floor of buildings.
type owedUse int

const (
	// owedNone: the floor holds neither the escape door nor the switch
	owedNone owedUse = iota
	// owedEscapeDoor: the run's escape door
	owedEscapeDoor
	// owedSwitch: the switch that unlocks it
	owedSwitch
)

// owedAt is what the floor at depth owes: the escape door on the plan's door
// floor, the switch on its switch floor, nothing elsewhere or without a plan
// (§D R26).
func (s *Session) owedAt(depth int) owedUse {
	plan, ok := s.escapePlan()
	switch {
	case !ok:
		return owedNone
	case depth == plan.DoorFloor:
		return owedEscapeDoor
	case depth == plan.SwitchFloor:
		return owedSwitch
	}
	return owedNone
}

// owedChamberIn is layout's owed mystery chamber, false with none: the
// generator carves one only when asked, first of the chambers (§B R14).
func owedChamberIn(layout levelgen.DungeonLayout) (levelgen.Chamber, bool) {
	for _, ch := range layout.Chambers {
		if ch.Owed {
			return ch, true
		}
	}
	return levelgen.Chamber{}, false
}

// layOwed stands what the floor owes at at: the escape door, its lock the
// plan's (R6), or the switch. owedNone lays nothing.
func (s *Session) layOwed(owed owedUse, at point) {
	switch owed {
	case owedEscapeDoor:
		CreateEscapeDoorEntity(s.EntityManager, EscapeConfig{X: at.x, Y: at.y})
		s.lockEscapeDoorFromPlan()
	case owedSwitch:
		CreateSwitchEntity(s.EntityManager, SwitchConfig{X: at.x, Y: at.y, SwitchID: 1})
	}
}

// openGroundSpot is a spot on a floor of buildings for the escape door or the
// switch, anywhere a container would fit inside the map, drawn from the
// unseeded source as the floor's buildings are.
func (s *Session) openGroundSpot() point {
	return point{
		x: constants.ContainerWidthRadius + rand.Float64()*(s.mapWidth-2*constants.ContainerWidthRadius),
		y: constants.ContainerHeightRadius + rand.Float64()*(s.mapHeight-2*constants.ContainerHeightRadius),
	}
}

/**
* lockEscapeDoorFromPlan sets the lock of the escape door on the floor in play
* from the run's escape plan: locked unless the switch was pulled (R6). The
* floor build calls it when it lays the door, and a kept floor's restore on
* every arrival, both before the floor's first state is sent, so a party that
* climbed past an unfound switch, went down, pulled it and came back finds the
* door unlocked. A run with no plan leaves its doors as laid.
**/
func (s *Session) lockEscapeDoorFromPlan() {
	if plan, ok := s.escapePlan(); ok {
		s.lockEscapeDoors(!plan.Pulled)
	}
}

// pullEscapeSwitch is the switch's pull (R5): it marks the plan pulled and
// unlocks the escape door on the floor in play, if one stands there. false,
// changing nothing, once the plan is pulled already. A run with no plan (a
// test world) only unlocks.
func (s *Session) pullEscapeSwitch() bool {
	if plan, ok := s.escapePlan(); ok {
		if plan.Pulled {
			return false
		}
		plan.Pulled = true
	}
	s.lockEscapeDoors(false)
	return true
}

// lockEscapeDoors locks or unlocks every escape door on the floor in play but
// a room trial's door home, which keeps its own lock (FS-JKGJF R30).
func (s *Session) lockEscapeDoors(locked bool) {
	for _, entity := range s.EntityManager.GetAllEntities() {
		dc, ok := entity.GetComponent(ecs.ComponentTypeEscapeDoor)
		if !ok || dc.(*components.EscapeDoorComponent).Home {
			continue
		}
		if lc, ok := entity.GetComponent(ecs.ComponentTypeLockable); ok {
			lc.(*components.LockableComponents).IsLocked = locked
		}
	}
}
