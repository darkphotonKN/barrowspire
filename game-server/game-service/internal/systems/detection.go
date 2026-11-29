package systems

import (
	"math"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
)

/*
DetectionSystem marks what the party has seen (FS-5FZ4J §F R38, §D R30): a
detectable thing, a secret door or a trap, is detected from the tick a body
whose kind Detects stands with its centre within Radius of one of its spots,
and stays detected for the floor's life. A sensed thing, a hidden cache, is
detected by Sensing instead: from farther by a sensing class, from nearer by
everyone else (FS-0CQS4 §B R6). The run is one party (ADR-0035), so one
delver's detection is every member's: the serializer sends a detected thing
to all of them and an undetected one to none. A trap that fires marks itself
detected; this system only adds detections, never takes one away.
*/
type DetectionSystem struct {
	Radius  float64
	Sensing Sensing
}

// Sensing is how near, in px, a delver must come to a sensed thing to detect
// it: within Reach for a delver of one of Classes, within Notice for any
// other. FS-0CQS4 §B R6.
type Sensing struct {
	Classes       []string
	Reach, Notice float64
}

// reachOf is how near a delver of class detects a sensed thing from.
func (s Sensing) reachOf(class string) float64 {
	if slices.Contains(s.Classes, class) {
		return s.Reach
	}
	return s.Notice
}

func NewDetectionSystem(radius float64, sensing Sensing) *DetectionSystem {
	return &DetectionSystem{Radius: radius, Sensing: sensing}
}

// seer is a detecting body's centre and its class.
type seer struct {
	at    *components.TransformComponent
	class string
}

// Update detects, this tick, every undetected thing a detecting body stands
// within reach of.
func (s *DetectionSystem) Update(entities []*ecs.Entity) {
	var seers []seer
	var unseen []*components.DetectableComponent
	for _, e := range entities {
		if dc, ok := e.GetComponent(ecs.ComponentTypeDetectable); ok && !dc.(*components.DetectableComponent).Detected {
			unseen = append(unseen, dc.(*components.DetectableComponent))
			continue
		}
		if !BodyKindOf(e).Detects() {
			continue
		}
		tc, ok := e.GetComponent(ecs.ComponentTypeTransform)
		if !ok {
			continue
		}
		pc, _ := e.GetComponent(ecs.ComponentTypePlayer)
		seers = append(seers, seer{at: tc.(*components.TransformComponent), class: pc.(*components.PlayerComponent).Class})
	}
	for _, d := range unseen {
		d.Detected = s.seen(d, seers)
	}
}

// seen is whether any seer stands within reach of one of d's spots: Radius,
// or the seer's sensing for a sensed thing.
func (s *DetectionSystem) seen(d *components.DetectableComponent, seers []seer) bool {
	for _, by := range seers {
		reach := s.Radius
		if d.Sensed {
			reach = s.Sensing.reachOf(by.class)
		}
		for _, spot := range d.Spots {
			if math.Hypot(by.at.X-spot.X, by.at.Y-spot.Y) <= reach {
				return true
			}
		}
	}
	return false
}
