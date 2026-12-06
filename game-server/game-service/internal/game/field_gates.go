package game

import (
	"errors"
	"fmt"
	"math"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
)

// Why a pod's field gates do not make a graph a player can walk. FS-JMQ16 §A R4, D19.
var (
	// ErrGateNowhere is a gate whose destination is neither the hub nor
	// another field world this pod builds.
	ErrGateNowhere = errors.New("leads to no world this pod builds")
	// ErrGateNoWayBack is a field-to-field gate whose destination has no gate
	// back: a player crossing it would have nowhere to be set down (D18).
	ErrGateNoWayBack = errors.New("has no gate back in its destination")
	// ErrGateArrivalInRange is a gate whose arrival point lies within its own
	// range: arriving would take it straight back.
	ErrGateArrivalInRange = errors.New("has its arrival point inside its own range")
	// ErrGateTwoToOneDestination is a second gate in one world to a
	// destination another gate there already leads to.
	ErrGateTwoToOneDestination = errors.New("is a second gate in its world to one destination")
)

/**
* CheckFieldGates refuses a set of field places whose gates do not join up
* (FS-JMQ16 §A R4, D19): every gate leads to the hub or to another of these
* places, every field-to-field gate has a gate back, every arrival point lies
* outside its own gate's range (as AtGate measures it), and no world has two
* gates to one destination. Run over every place a pod builds, at boot, before
* any channel is built; the first broken gate found is the error, naming its
* field and gate.
**/
func CheckFieldGates(places []FieldPlace) error {
	built := make(map[FieldID]FieldPlace, len(places))
	for _, place := range places {
		built[place.ID] = place
	}

	for _, place := range places {
		seen := make(map[components.GateDestination]bool, len(place.Gates))
		for _, gate := range place.Gates {
			if err := checkFieldGate(place, gate, seen, built); err != nil {
				return fmt.Errorf("field %s gate to %s at (%g, %g): %w", place.ID, gate.Destination, gate.At.X, gate.At.Y, err)
			}
			seen[gate.Destination] = true
		}
	}
	return nil
}

// checkFieldGate is CheckFieldGates' rule for one gate of place, given the
// destinations its earlier gates lead to and every place the pod builds.
func checkFieldGate(place FieldPlace, gate FieldGate, seen map[components.GateDestination]bool, built map[FieldID]FieldPlace) error {
	if seen[gate.Destination] {
		return ErrGateTwoToOneDestination
	}
	if math.Hypot(gate.Arrival.X-gate.At.X, gate.Arrival.Y-gate.At.Y) <= gate.Range {
		return ErrGateArrivalInRange
	}
	if gate.Destination == components.GateDestinationHub {
		return nil
	}

	destination, isBuilt := built[FieldID(gate.Destination)]
	if !isBuilt || destination.ID == place.ID {
		return ErrGateNowhere
	}
	if _, hasWayBack := destination.GateTo(FieldGateTo(place.ID)); !hasWayBack {
		return ErrGateNoWayBack
	}
	return nil
}
