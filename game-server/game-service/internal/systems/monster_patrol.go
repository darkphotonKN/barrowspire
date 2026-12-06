package systems

import (
	"math"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
)

// patrols reports whether a monster walks a patrol's route rather than
// wandering round home (FS-THHST §D R16).
func patrols(monster *components.MonsterComponent) bool {
	return len(monster.Patrol.Points) > 0
}

/*
nextPatrolPoint is a patrol's next destination as wander's walk asks for one:
the point it heads for, the loop moving on past it. The point is its home
while it heads there, so home for a patrol is always a point of its route. A
point it stalls short of, a body in the way, is given up for the next, as a
wanderer gives up a blocked spot (FS-THHST Edge States "Patrol route crossing
a camp or a post").
*/
func nextPatrolPoint(monster *components.MonsterComponent) (float64, float64) {
	patrol := &monster.Patrol
	p := patrol.Points[patrol.Next%len(patrol.Points)]
	patrol.Next = (patrol.Next + 1) % len(patrol.Points)
	monster.HomeX, monster.HomeY = p.X, p.Y
	return p.X, p.Y
}

// patrolPace is a patrol's walk: its own pause at each point, a wanderer's
// patience with a blocked one.
func patrolPace(monster *components.MonsterComponent) pace {
	return pace{pause: monster.Patrol.Pause, stall: constants.MonsterStallSeconds}
}

/*
rejoin sets a patrol whose hunt has just ended to walk next to the route
point nearest where it stands, straight there, and on round the loop from it
(FS-THHST §D R17). A monster with no patrol is left to wander home.
*/
func rejoin(monster *components.MonsterComponent, at *components.TransformComponent) {
	if !patrols(monster) {
		return
	}
	nearest, best := 0, math.Inf(1)
	for i, p := range monster.Patrol.Points {
		if d := math.Hypot(p.X-at.X, p.Y-at.Y); d < best {
			nearest, best = i, d
		}
	}
	monster.Patrol.Next = nearest
	monster.Wander = components.Wandering{}
}
