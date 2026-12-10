package game

import (
	"fmt"
	"math"
	"slices"
	"strings"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-W7RM2 §A R1–R4, §C R9–R14. I-W7RM2-1.

// The place's data: 6400 x 4000, levels 8–12 at the field stat factor, a
// 0.6 drop factor and a 90 s respawn, the boar its table, no chests, no hub
// gate, and a reachability origin at the west gate's arrival. R1–R4, R5,
// R12.
func TestWayfarersRoad_IsTheMidTierFieldEastOfTheMeadows(t *testing.T) {
	road := WayfarersRoad()

	assert.Equal(t, FieldID("wayfarers_road"), road.ID, "the id the client and the wire use")
	assert.Equal(t, FieldWayfarersRoad, road.ID)
	assert.Equal(t, constants.WayfarersRoadMapWidth, road.Width)
	assert.Equal(t, constants.WayfarersRoadMapHeight, road.Height)
	assert.Equal(t, 6400.0, road.Width)
	assert.Equal(t, 4000.0, road.Height)

	assert.Equal(t, 8, road.MinLevel)
	assert.Equal(t, 12, road.MaxLevel)
	assert.Equal(t, 0.75, road.StatFactor)
	assert.Equal(t, 0.6, road.DropFactor)
	assert.Equal(t, 90.0, road.RespawnDelay)
	assert.Equal(t, FieldElitePrefixes, road.ElitePrefixes)
	assert.Equal(t, FieldEliteRolled, road.StandardElites)
	assert.Equal(t, []FieldCreature{{Archetype: components.MonsterArchetypeBoar, Weight: 1}}, road.Creatures)
	assert.Zero(t, road.ChestRestockDelay)

	assert.Empty(t, road.HubGate, "the Road is never entered from the hub (R5)")
	assert.Equal(t, wayfarersRoadWestArrival, road.Origin, "reached from the west gate's arrival (R12)")
}

// The Road's first gate is the west gate, at the west road end on the
// mid-west edge, to Gentle Meadows: an arrival just inside it and beyond its
// range, on open ground, and no gate home to the hub. Every other gate comes
// after it, so a body with no way in stands at the west arrival. §B R5–R7;
// I-W7RM2-3.
func TestWayfarersRoad_TheWestGateLeadsToTheMeadows(t *testing.T) {
	road := WayfarersRoad()

	require.NotEmpty(t, road.Gates)
	west := road.Gates[0]
	assert.Equal(t, FieldGateTo(FieldGentleMeadows), west.Destination)
	assert.Equal(t, wayfarersRoadWestEnd, west.At, "at the west road end")
	assert.Less(t, west.At.X, road.Width*0.05, "on the west edge")
	assert.Equal(t, road.Height/2, west.At.Y, "at the edge's middle")
	assert.Equal(t, constants.FieldEntranceRange, west.Range)

	assert.Equal(t, wayfarersRoadWestArrival, west.Arrival)
	away := math.Hypot(west.Arrival.X-west.At.X, west.Arrival.Y-west.At.Y)
	assert.Greater(t, away, west.Range, "arriving is not standing at the gate")
	assert.Less(t, away, 2*west.Range, "but just inside it")
	assert.False(t, insideObstacle(wayfarersRoadLayoutOf(t), west.Arrival.X, west.Arrival.Y), "nobody arrives inside a tree")
	assert.Equal(t, west.Arrival, road.homeArrival(), "a body with no other way in stands at the west arrival")

	_, home := road.GateTo(components.GateDestinationHub)
	assert.False(t, home, "no gate home: a player goes home through the Meadows (R5)")
}

// The south gate stands at the south road end, to the Ashmar Sands, after the
// west gate: its arrival just inside it, beyond its range, on the road. §B
// R5–R7; I-RSRDG-3.
func TestWayfarersRoad_TheSouthGateLeadsToTheSands(t *testing.T) {
	road := WayfarersRoad()

	require.Len(t, road.Gates, 3, "the west, south and north gates (R5)")
	south := road.Gates[1]
	assert.Equal(t, FieldGateTo(FieldAshmarSands), south.Destination)
	assert.Equal(t, wayfarersRoadSouthEnd, south.At, "at the south road end")
	assert.Greater(t, south.At.Y, road.Height*0.95, "on the south edge")
	assert.Equal(t, constants.FieldEntranceRange, south.Range)

	assert.Equal(t, wayfarersRoadSouthArrival, south.Arrival)
	away := math.Hypot(south.Arrival.X-south.At.X, south.Arrival.Y-south.At.Y)
	assert.Greater(t, away, south.Range, "arriving is not standing at the gate")
	assert.Less(t, away, 2*south.Range, "but just inside it")
	assert.False(t, insideObstacle(wayfarersRoadLayoutOf(t), south.Arrival.X, south.Arrival.Y), "nobody arrives inside a tree")
}

// The north gate stands at the north road end, to the Greywold Barrens, after
// the west and south gates: its arrival just inside it, beyond its range, on
// the road and open ground. §B R5–R7; I-94CK3-6.
func TestWayfarersRoad_TheNorthGateLeadsToTheBarrens(t *testing.T) {
	road := WayfarersRoad()

	require.Len(t, road.Gates, 3, "the west, south and north gates (R5)")
	north := road.Gates[2]
	assert.Equal(t, FieldGateTo(FieldGreywoldBarrens), north.Destination)
	assert.Equal(t, wayfarersRoadNorthEnd, north.At, "at the north road end")
	assert.Less(t, north.At.Y, road.Height*0.05, "on the north edge")
	assert.Equal(t, constants.FieldEntranceRange, north.Range)

	assert.Equal(t, wayfarersRoadNorthArrival, north.Arrival)
	away := math.Hypot(north.Arrival.X-north.At.X, north.Arrival.Y-north.At.Y)
	assert.Greater(t, away, north.Range, "arriving is not standing at the gate")
	assert.Less(t, away, 2*north.Range, "but just inside it")
	assert.Less(t, roadDistance(wayfarersRoads, north.Arrival), 1.0, "on the north road")
	assert.False(t, insideObstacle(wayfarersRoadLayoutOf(t), north.Arrival.X, north.Arrival.Y), "nobody arrives inside a tree")
}

// wayfarersRoadLayoutOf is the Road's hand-laid layout, which never fails to build.
func wayfarersRoadLayoutOf(t *testing.T) FieldLayout {
	t.Helper()

	layout, err := WayfarersRoad().Layout.Layout()
	require.NoError(t, err, "a hand-laid layout always builds")
	return layout
}

// roadCorridor is how near a road's centre line nothing may stand: its
// half-width and 40 px. R12.
const roadCorridor = FieldRoadWidth/2 + 40

// roadDistance is how near the point comes to any road's centre line.
func roadDistance(roads []FieldRoad, at FieldPoint) float64 {
	nearest := math.Inf(1)
	for _, road := range roads {
		for i := 1; i < len(road.Points); i++ {
			a, b := road.Points[i-1], road.Points[i]
			nearest = min(nearest, segmentDistance(at, a, b))
		}
	}
	return nearest
}

// segmentDistance is how near the point comes to the segment from a to b.
func segmentDistance(p, a, b FieldPoint) float64 {
	dx, dy := b.X-a.X, b.Y-a.Y
	t := max(0, min(1, ((p.X-a.X)*dx+(p.Y-a.Y)*dy)/(dx*dx+dy*dy)))
	return math.Hypot(p.X-a.X-t*dx, p.Y-a.Y-t*dy)
}

// reservedSites is every reserved site by name: camps, dens, boar points and
// the waystation.
func reservedSites() map[string]FieldPoint {
	sites := map[string]FieldPoint{"the waystation": wayfarersRoadWaystation}
	for i, at := range wayfarersRoadCampSites {
		sites[fmt.Sprintf("camp %d", i+1)] = at
	}
	for i, at := range wayfarersRoadDenSites {
		sites[fmt.Sprintf("den %d", i+1)] = at
	}
	for i, at := range wayfarersRoadBoarGround {
		sites[fmt.Sprintf("boar point %d", i+1)] = at
	}
	return sites
}

// No keep-out and no reserved site stands in a road's corridor. R12.
func TestWayfarersRoad_KeepsTheRoadCorridorsClear(t *testing.T) {
	layout := wayfarersRoadLayoutOf(t)
	require.NotEmpty(t, layout.Roads, "the roads are in the layout data (R9)")
	for _, o := range layout.Obstacles {
		for _, road := range layout.Roads {
			for i := 1; i < len(road.Points); i++ {
				a, b := road.Points[i-1], road.Points[i]
				assert.GreaterOrEqual(t, obstacleBox(o).distanceToSegment(a.X, a.Y, b.X, b.Y), float64(roadCorridor),
					"keep-out %+v stands in the %s's corridor", o, road.Name)
			}
		}
	}
	for name, at := range reservedSites() {
		assert.GreaterOrEqual(t, roadDistance(layout.Roads, at), float64(roadCorridor), "%s stands in a road's corridor", name)
	}
	require.NotEmpty(t, standingPoints(layout), "the camps, dens and boars are laid")
	for _, at := range standingPoints(layout) {
		assert.GreaterOrEqual(t, roadDistance(layout.Roads, at), float64(roadCorridor), "a spawn or camp post at %+v stands in a road's corridor", at)
	}
}

// roadGraph is the road plan as a graph: its nodes every road end, its edges
// each road's stretch between two nodes on it, by index; at is the stretches
// meeting at each node.
type roadGraph struct {
	stretches [][2]FieldPoint
	at        map[FieldPoint][]int
}

func roadGraphOf(roads []FieldRoad) roadGraph {
	nodes := map[FieldPoint]bool{}
	for _, road := range roads {
		nodes[road.Points[0]], nodes[road.Points[len(road.Points)-1]] = true, true
	}
	g := roadGraph{at: map[FieldPoint][]int{}}
	for _, road := range roads {
		from := road.Points[0]
		for _, at := range road.Points[1:] {
			if nodes[at] {
				g.at[from] = append(g.at[from], len(g.stretches))
				g.at[at] = append(g.at[at], len(g.stretches))
				g.stretches = append(g.stretches, [2]FieldPoint{from, at})
				from = at
			}
		}
	}
	return g
}

// across is the node at the far end of stretch s from p, and which way the
// stretch is walked: +1 from its first end, -1 from its second.
func (g roadGraph) across(s int, p FieldPoint) (FieldPoint, int) {
	if g.stretches[s][0] == p {
		return g.stretches[s][1], 1
	}
	return g.stretches[s][0], -1
}

// joinOf is where a road end's lone stretch meets the network; a node that is
// no dead end is its own.
func (g roadGraph) joinOf(end FieldPoint) FieldPoint {
	if len(g.at[end]) != 1 {
		return end
	}
	join, _ := g.across(g.at[end][0], end)
	return join
}

// joined is every node the network reaches from start.
func (g roadGraph) joined(start FieldPoint) map[FieldPoint]bool {
	seen := map[FieldPoint]bool{start: true}
	for queue := []FieldPoint{start}; len(queue) > 0; queue = queue[1:] {
		for _, s := range g.at[queue[0]] {
			if next, _ := g.across(s, queue[0]); !seen[next] {
				seen[next] = true
				queue = append(queue, next)
			}
		}
	}
	return seen
}

/**
* routes counts the distinct routes from one road end to another: the most
* that share no stretch between the join the first end's road meets and the
* join the second's does (R9: the west road leads every route in, and the
* routes rejoin before the gate). A detour through another end's join comes
* into the last join by a stretch a route already counted takes, so it is
* never a route of its own. Max flow at one route per stretch, either way
* along it.
**/
func (g roadGraph) routes(from, to FieldPoint) int {
	if !g.joined(from)[to] {
		return 0
	}
	source, sink := g.joinOf(from), g.joinOf(to)
	if source == sink {
		return 1
	}
	flow := make([]int, len(g.stretches)) // +1 walked from its first end, -1 from its second
	for count := 0; ; count++ {
		came := map[FieldPoint]int{source: -1}
		for queue := []FieldPoint{source}; len(queue) > 0 && came[sink] == 0; queue = queue[1:] {
			for _, s := range g.at[queue[0]] {
				next, way := g.across(s, queue[0])
				if _, seen := came[next]; !seen && flow[s] != way {
					came[next] = s + 1
					queue = append(queue, next)
				}
			}
		}
		if came[sink] == 0 {
			return count
		}
		for at := sink; at != source; {
			s := came[at] - 1
			prev, _ := g.across(s, at)
			_, way := g.across(s, prev)
			flow[s] += way
			at = prev
		}
	}
}

// The roads run from edge to edge: the west road from the west edge's middle,
// the north road to the north edge, the south road to the south edge, each
// road end's gate spot and arrival point on its road. R6, R9.
func TestWayfarersRoad_RoadsRunToTheirEdges(t *testing.T) {
	road := WayfarersRoad()
	roads := wayfarersRoadLayoutOf(t).Roads
	ends := map[string]FieldPoint{}
	for _, r := range roads {
		ends[r.Name+" start"], ends[r.Name+" end"] = r.Points[0], r.Points[len(r.Points)-1]
	}
	assert.Equal(t, FieldPoint{X: 0, Y: road.Height / 2}, ends["west road start"])
	assert.Equal(t, 0.0, ends["north road end"].Y)
	assert.Equal(t, road.Height, ends["south road end"].Y)

	for _, at := range []FieldPoint{
		wayfarersRoadWestEnd, wayfarersRoadWestArrival, wayfarersRoadNorthEnd,
		wayfarersRoadNorthArrival, wayfarersRoadSouthEnd, wayfarersRoadSouthArrival,
	} {
		assert.Less(t, roadDistance(roads, at), FieldRoadWidth/2.0, "%+v lies on its road", at)
	}
}

// withoutRoad is the road plan less the named road.
func withoutRoad(roads []FieldRoad, name string) []FieldRoad {
	return slices.DeleteFunc(slices.Clone(roads), func(r FieldRoad) bool { return r.Name == name })
}

// From the west road end, at least two distinct routes reach the north road
// end and two the south, and every road joins the one network. Take away
// either route to an end and one is left: the count is of routes, not of
// detours through the other end's join. R9.
func TestWayfarersRoad_ForksIntoTwoRoutesNorthAndSouth(t *testing.T) {
	roads := wayfarersRoadLayoutOf(t).Roads
	west := roads[0].Points[0]
	north := FieldPoint{X: wayfarersRoadNorthEnd.X, Y: 0}
	south := FieldPoint{X: wayfarersRoadSouthEnd.X, Y: constants.WayfarersRoadMapHeight}
	routes := func(roads []FieldRoad, to FieldPoint) int { return roadGraphOf(roads).routes(west, to) }

	assert.GreaterOrEqual(t, routes(roads, north), 2, "routes to the north road end")
	assert.GreaterOrEqual(t, routes(roads, south), 2, "routes to the south road end")
	assert.Equal(t, 1, routes(withoutRoad(roads, "north-west road"), north), "the north-east road alone is one route north")
	assert.Equal(t, 1, routes(withoutRoad(roads, "ford road"), south), "the bridge road alone is one route south")

	joined := roadGraphOf(roads).joined(west)
	for _, road := range roads {
		assert.True(t, joined[road.Points[0]], "the %s joins the network", road.Name)
	}
}

// straightBend is the least a road turns at a point for the next stretch to
// count as a new run.
const straightBend = 10 * math.Pi / 180

// No road runs straight for more than 900 px: a turn of under 10° carries the
// run on. R9.
func TestWayfarersRoad_RoadsWind(t *testing.T) {
	for _, road := range wayfarersRoadLayoutOf(t).Roads {
		run := 0.0
		for i := 1; i < len(road.Points); i++ {
			a, b := road.Points[i-1], road.Points[i]
			heading := math.Atan2(b.Y-a.Y, b.X-a.X)
			if i > 1 {
				p := road.Points[i-2]
				turn := math.Abs(math.Remainder(heading-math.Atan2(a.Y-p.Y, a.X-p.X), 2*math.Pi))
				if turn >= straightBend {
					run = 0
				}
			}
			run += math.Hypot(b.X-a.X, b.Y-a.Y)
			assert.LessOrEqual(t, run, 900.0, "the %s runs straight to %+v", road.Name, b)
		}
	}
}

// floodCell is the Road's flood fill's grid, 40 px. R12.
const floodCell = 40.0

// Every road end's arrival, every reserved site and the ruined bridge's span
// are reachable on foot from the origin, by a 40 px flood fill; a camp, its
// centre its fire, by every one of its posts. R12.
func TestWayfarersRoad_EverySiteIsReachableFromTheWestRoadEnd(t *testing.T) {
	layout := wayfarersRoadLayoutOf(t)
	walkable := walkableFrom(WayfarersRoad(), layout, floodCell)
	require.NotEmpty(t, walkable, "the origin stands on open ground")

	targets := reservedSites()
	for name := range targets {
		if strings.HasPrefix(name, "camp") {
			delete(targets, name)
		}
	}
	for i, camp := range layout.Camps {
		for j, spot := range camp.Spots {
			targets[fmt.Sprintf("camp %d's post %d", i+1, j+1)] = spot.At
		}
	}
	targets["the north arrival"] = wayfarersRoadNorthArrival
	targets["the south arrival"] = wayfarersRoadSouthArrival
	targets["the ruined bridge's span"] = wayfarersRoadRuinedSpan
	for name, at := range targets {
		reached := slices.ContainsFunc(walkable, func(p point) bool { return math.Hypot(p.x-at.X, p.y-at.Y) <= floodCell })
		assert.True(t, reached, "%s at %+v is reachable from the west road end", name, at)
	}
}

// The keep-outs: at most 200, every one inside the map; the stream's rects
// carry `water`, each camp its `camp_fire` and 1–2 `tent`s, each den its
// `den`, and the trees and rocks no kind. R10, R13, R16, R18.
func TestWayfarersRoad_KeepOutsWithinTheBudget(t *testing.T) {
	road := WayfarersRoad()
	layout := wayfarersRoadLayoutOf(t)

	assert.LessOrEqual(t, len(layout.Obstacles), 200, "the keep-out budget")
	water := 0
	for _, o := range layout.Obstacles {
		assert.True(t, o.X >= 0 && o.Y >= 0 && o.X+o.W <= road.Width && o.Y+o.H <= road.Height, "keep-out %+v inside the map", o)
		switch o.Dressing {
		case components.WallDressingWater:
			water++
		case components.WallDressingNone, components.WallDressingCampFire, components.WallDressingTent, components.WallDressingDen:
		default:
			t.Errorf("keep-out %+v has a kind the Road does not lay", o)
		}
	}
	assert.Equal(t, len(LayStamps(wayfarersRoadStream).Obstacles), water, "the stream's rects, and only they, are water")
}

// Two layouts are equal and share nothing. R3.
func TestWayfarersRoad_HandsOutEqualUnsharedLayouts(t *testing.T) {
	first, second := wayfarersRoadLayoutOf(t), wayfarersRoadLayoutOf(t)
	require.Equal(t, first, second)

	first.Obstacles[0].X = -1
	first.Roads[0].Points[0].X = -1
	assert.Equal(t, second, wayfarersRoadLayoutOf(t), "the keep-outs and the road plan are handed out fresh")
}

// streamGaps are the stretches of the stream's line with no water: the rect between
// one water rect's foot and the next one's head, as wide as both.
func streamGaps(t *testing.T) []box {
	t.Helper()
	water := LayStamps(wayfarersRoadStream).Obstacles
	var gaps []box
	for i := 1; i < len(water); i++ {
		above, below := water[i-1], water[i]
		if below.Y > above.Y+above.H {
			x := min(above.X, below.X)
			gaps = append(gaps, box{X: x, Y: above.Y + above.H, W: max(above.X+above.W, below.X+below.W) - x, H: below.Y - above.Y - above.H})
		}
	}
	return gaps
}

// roadThrough is whether a road's centre line passes through the gap.
func roadThrough(roads []FieldRoad, gap box) bool {
	for _, road := range roads {
		for i := 1; i < len(road.Points); i++ {
			a, b := road.Points[i-1], road.Points[i]
			if gap.distanceToSegment(a.X, a.Y, b.X, b.Y) == 0 {
				return true
			}
		}
	}
	return false
}

// The stream runs from the north edge to the south edge through the eastern
// half, unbroken but for its gaps: one at each crossing, a road through it,
// and one for the ruined bridge's span beside the ford, which no road passes.
// R10, R11.
func TestWayfarersRoad_TheStreamIsGappedAtEveryCrossing(t *testing.T) {
	road := WayfarersRoad()
	roads := wayfarersRoadLayoutOf(t).Roads
	water := LayStamps(wayfarersRoadStream).Obstacles
	require.NotEmpty(t, water)
	assert.Equal(t, 0.0, water[0].Y, "from the north edge")
	assert.Equal(t, road.Height, water[len(water)-1].Y+water[len(water)-1].H, "to the south edge")
	for i, o := range water {
		assert.GreaterOrEqual(t, o.X, road.Width/2, "in the eastern half")
		if i > 0 {
			above := water[i-1]
			assert.Greater(t, min(o.X+o.W, above.X+above.W)-max(o.X, above.X), 2*constants.PlayerRadius,
				"rect %d follows on under the one before, gap or none", i)
		}
	}

	crossed := 0
	for _, gap := range streamGaps(t) {
		var crossings []FieldRoadCrossing
		for _, c := range wayfarersRoadCrossings {
			if gap.contains(c.At.X, c.At.Y) {
				crossings = append(crossings, c)
			}
		}
		if roadThrough(roads, gap) {
			crossed++
			assert.Len(t, crossings, 1, "the gap %+v a road passes through is a crossing", gap)
			assert.GreaterOrEqual(t, gap.H, float64(StreamCrossingGap), "the gap %+v is a crossing's width", gap)
			continue
		}
		assert.Empty(t, crossings, "the gap %+v no road passes is no crossing", gap)
		assert.True(t, gap.contains(wayfarersRoadRuinedSpan.X, wayfarersRoadRuinedSpan.Y), "the one roadless gap %+v holds the ruined bridge's span", gap)
		assert.Less(t, math.Hypot(wayfarersRoadRuinedSpan.X-wayfarersRoadFord.X, wayfarersRoadRuinedSpan.Y-wayfarersRoadFord.Y), 400.0, "beside the ford")
	}
	assert.Equal(t, len(wayfarersRoadCrossings), crossed, "every crossing is a gap a road passes through")
	for _, c := range wayfarersRoadCrossings {
		assert.Less(t, roadDistance(roads, c.At), 1.0, "the crossing at %+v is on a road", c.At)
	}
}

// The reserved ground meets the camps', dens', boars' and resident's
// distances, and every site stands on clear ground: no tree, rock or water
// within 250 px of a camp, 200 px of a den or the waystation, 80 px of a boar
// point. §B R8, §D R16–R19.
func TestWayfarersRoad_ReservesClearGroundForTheLaterSlices(t *testing.T) {
	assert.Len(t, wayfarersRoadCampSites, 7)
	assert.Len(t, wayfarersRoadDenSites, 4)
	assert.Len(t, wayfarersRoadBoarGround, 10)

	roads := wayfarersRoadLayoutOf(t).Roads
	arrivals := []FieldPoint{wayfarersRoadWestArrival, wayfarersRoadNorthArrival, wayfarersRoadSouthArrival}
	dist := func(a, b FieldPoint) float64 { return math.Hypot(a.X-b.X, a.Y-b.Y) }
	camps := slices.Concat(wayfarersRoadCampSites, wayfarersRoadDenSites)

	for i, camp := range wayfarersRoadCampSites {
		near := roadDistance(roads, camp)
		assert.True(t, near >= 250 && near <= 500, "camp %d stands %.0f px from a road", i+1, near)
	}
	for i, camp := range camps {
		for _, other := range camps[i+1:] {
			assert.GreaterOrEqual(t, dist(camp, other), 1100.0, "camps %+v and %+v", camp, other)
		}
		for _, at := range arrivals {
			assert.GreaterOrEqual(t, dist(camp, at), 600.0, "camp %+v by the arrival %+v", camp, at)
		}
		assert.GreaterOrEqual(t, dist(camp, wayfarersRoadWaystation), 840.0, "camp %+v by the waystation", camp)
	}
	for i, boar := range wayfarersRoadBoarGround {
		for _, other := range wayfarersRoadBoarGround[i+1:] {
			assert.GreaterOrEqual(t, dist(boar, other), 500.0, "boar points %+v and %+v", boar, other)
		}
		for _, camp := range camps {
			assert.GreaterOrEqual(t, dist(boar, camp), 600.0, "boar point %+v by the camp %+v", boar, camp)
		}
		for _, at := range arrivals {
			assert.GreaterOrEqual(t, dist(boar, at), 400.0, "boar point %+v by the arrival %+v", boar, at)
		}
		assert.GreaterOrEqual(t, dist(boar, wayfarersRoadWaystation), 700.0, "boar point %+v by the waystation", boar)
	}

	clearance := map[string]float64{"the waystation": 200}
	for name := range reservedSites() {
		switch {
		case strings.HasPrefix(name, "camp"):
			clearance[name] = 250
		case strings.HasPrefix(name, "den"):
			clearance[name] = 200
		case strings.HasPrefix(name, "boar"):
			clearance[name] = 80
		}
	}
	sites := reservedSites()
	for _, o := range LayStamps(slices.Concat(wayfarersRoadStream, wayfarersRoadCountry)).Obstacles {
		for name, at := range sites {
			assert.GreaterOrEqual(t, obstacleBox(o).distanceTo(at.X, at.Y), clearance[name], "keep-out %+v on %s's ground", o, name)
		}
	}
}

// FS-W7RM2 §B R8, §D R16–R18, R20. I-W7RM2-6.

// campsAndDens splits the layout's camps: the bandit camps, whose spots name
// their bandits, and the dens, which name the wolf.
func campsAndDens(layout FieldLayout) (camps, dens []FieldCamp) {
	for _, camp := range layout.Camps {
		if slices.Equal(camp.Creatures, []FieldCreature{{Archetype: components.MonsterArchetypeWolf}}) {
			dens = append(dens, camp)
			continue
		}
		camps = append(camps, camp)
	}
	return camps, dens
}

// keepOutsNear is the layout's keep-outs of the kind within r of at.
func keepOutsNear(layout FieldLayout, kind components.WallDressing, at FieldPoint, r float64) []FieldObstacle {
	var near []FieldObstacle
	for _, o := range layout.Obstacles {
		if o.Dressing == kind && obstacleBox(o).distanceTo(at.X, at.Y) < r {
			near = append(near, o)
		}
	}
	return near
}

// Seven camps on the seven reserved sites hold R16's make-up exactly, 21
// bandits and 3 brutes: the brute's spot always elite, every other spot never.
// Each camp is its fire and 1–2 tents, its posts within 140 px of the fire,
// its centre 250–500 px from the nearest road, its group respawn the camp
// default, 180 s, rolling in the Road's band. R16.
func TestWayfarersRoad_SevenBanditCamps(t *testing.T) {
	layout := wayfarersRoadLayoutOf(t)
	camps, _ := campsAndDens(layout)
	want := [][]components.MonsterArchetype{
		{banditCutthroat, banditArcher}, {banditCutthroat, banditArcher},
		{banditCutthroat, banditCutthroat, banditArcher}, {banditCutthroat, banditCutthroat, banditArcher},
		{banditCutthroat, banditArcher, banditBrute},
		{banditCutthroat, banditCutthroat, banditArcher, banditBrute},
		{banditCutthroat, banditArcher, banditArcher, banditBrute},
	}

	require.Len(t, camps, 7)
	bandits, brutes := 0, 0
	for i, camp := range camps {
		assert.Equal(t, wayfarersRoadCampSites[i], camp.Centre, "camp %d stands on its reserved site", i+1)
		assert.Empty(t, camp.Creatures, "camp %d's spots name its bandits", i+1)
		assert.Zero(t, camp.MinLevel, "camp %d rolls in the Road's band", i+1)
		assert.Zero(t, camp.MaxLevel)
		assert.Zero(t, camp.RespawnDelay, "the camp default")

		var members []components.MonsterArchetype
		for _, spot := range camp.Spots {
			members = append(members, spot.Archetype)
			require.NotNil(t, spot.Elite, "camp %d's %s names its elite rule", i+1, spot.Archetype)
			if spot.Archetype == banditBrute {
				brutes++
				assert.Equal(t, FieldEliteAlways, *spot.Elite, "the brute is always elite")
			} else {
				assert.Equal(t, FieldEliteNever, *spot.Elite, "camp %d's %s is never elite", i+1, spot.Archetype)
			}
			assert.LessOrEqual(t, math.Hypot(spot.At.X-camp.Centre.X, spot.At.Y-camp.Centre.Y), 140.0, "camp %d's post %+v round its fire", i+1, spot.At)
			assert.False(t, insideObstacle(layout, spot.At.X, spot.At.Y), "camp %d's post %+v on open ground", i+1, spot.At)
		}
		bandits += len(members)
		assert.Equal(t, want[i], members, "camp %d's make-up", i+1)

		fires := keepOutsNear(layout, components.WallDressingCampFire, camp.Centre, 1)
		require.Len(t, fires, 1, "camp %d has its fire on its centre", i+1)
		tents := keepOutsNear(layout, components.WallDressingTent, camp.Centre, 200)
		assert.True(t, len(tents) >= 1 && len(tents) <= 2, "camp %d has 1-2 tents, not %d", i+1, len(tents))

		near := roadDistance(layout.Roads, camp.Centre)
		assert.True(t, near >= 250 && near <= 500, "camp %d stands %.0f px from a road", i+1, near)
	}
	assert.Equal(t, 21, bandits)
	assert.Equal(t, 3, brutes)
	assert.Equal(t, 180.0, FieldCampRespawnDelay)
}

// Four dens on the four reserved den sites hold packs of 2–3 wolves, 10 in
// all, each den naming the wolf and no band of its own, so its wolves roll in
// the Road's 8–12, and respawning as a group at the camp default. Ten boars
// stand on the reserved boar points, loose spawn points at the place's elite
// rule and delay. R18.
func TestWayfarersRoad_FourWolfPacksAndTenBoars(t *testing.T) {
	road := WayfarersRoad()
	layout := wayfarersRoadLayoutOf(t)
	_, dens := campsAndDens(layout)

	require.Len(t, dens, 4)
	wolves := 0
	for i, den := range dens {
		assert.Equal(t, wayfarersRoadDenSites[i], den.Centre, "den %d stands on its reserved site", i+1)
		assert.Zero(t, den.MinLevel, "den %d has no band of its own", i+1)
		assert.Zero(t, den.MaxLevel)
		assert.Zero(t, den.RespawnDelay, "the camp default")
		assert.True(t, len(den.Spots) >= 2 && len(den.Spots) <= 3, "den %d holds %d wolves", i+1, len(den.Spots))
		wolves += len(den.Spots)
		assert.Len(t, keepOutsNear(layout, components.WallDressingDen, den.Centre, 200), 1, "den %d has its overhang", i+1)
	}
	assert.Equal(t, 10, wolves)

	assert.Equal(t, wayfarersRoadBoarGround, layout.SpawnPoints, "a boar on every reserved boar point")
	assert.Empty(t, layout.EliteSpawnPoints)
	assert.Equal(t, FieldEliteRolled, road.StandardElites)
	assert.Equal(t, WayfarersRoadRespawnDelay, road.RespawnDelay)
}

// The real placements keep their distances: camp and den centres at least
// 1100 px apart; no loose point within 600 px of a camp or den centre; no
// camp or den centre within 600 px, and no loose point within 400 px, of any
// arrival point or reserved road-end arrival; boars 500 px apart. §B R8, §D
// R17, R18.
func TestWayfarersRoad_CampsDensAndBoarsKeepTheirDistances(t *testing.T) {
	road := WayfarersRoad()
	layout := wayfarersRoadLayoutOf(t)
	dist := func(a, b FieldPoint) float64 { return math.Hypot(a.X-b.X, a.Y-b.Y) }
	arrivals := []FieldPoint{wayfarersRoadWestArrival, wayfarersRoadNorthArrival, wayfarersRoadSouthArrival}
	for _, gate := range road.Gates {
		arrivals = append(arrivals, gate.Arrival)
	}

	require.Len(t, layout.Camps, 11)
	for i, camp := range layout.Camps {
		for _, other := range layout.Camps[i+1:] {
			assert.GreaterOrEqual(t, dist(camp.Centre, other.Centre), 1100.0, "camps %+v and %+v", camp.Centre, other.Centre)
		}
		for _, at := range arrivals {
			assert.GreaterOrEqual(t, dist(camp.Centre, at), 600.0, "camp %+v by the arrival %+v", camp.Centre, at)
		}
		for _, boar := range layout.SpawnPoints {
			assert.GreaterOrEqual(t, dist(boar, camp.Centre), 600.0, "boar point %+v by the camp %+v", boar, camp.Centre)
		}
	}
	require.Len(t, layout.SpawnPoints, 10)
	for i, boar := range layout.SpawnPoints {
		for _, other := range layout.SpawnPoints[i+1:] {
			assert.GreaterOrEqual(t, dist(boar, other), 500.0, "boar points %+v and %+v", boar, other)
		}
		for _, at := range arrivals {
			assert.GreaterOrEqual(t, dist(boar, at), 400.0, "boar point %+v by the arrival %+v", boar, at)
		}
	}
	assert.Empty(t, campProblems(layout))
}

// builtRoad is a channel of the Road with its map, not started: the test is
// the only thing ticking it.
func builtRoad(t *testing.T) *Session {
	t.Helper()
	return builtFields(t, []FieldPlace{WayfarersRoad()})[0]
}

// assertRoadPopulation holds what stands on the Road: each bandit camp its
// spots' bandits, the brute elite and no campmate, each wearing a look from
// its list; each den its wolves; each loose point a boar; all in 8–12.
func assertRoadPopulation(t *testing.T, field *Session) {
	t.Helper()
	inBand := func(m *components.MonsterComponent, what string) {
		assert.True(t, m.Level >= WayfarersRoadMinLevel && m.Level <= WayfarersRoadMaxLevel, "%s at level %d", what, m.Level)
	}
	bandits, brutes, wolves := 0, 0, 0
	for i, camp := range field.fieldLayout.Camps {
		members := campMembers(t, field, i)
		require.Len(t, members, len(camp.Spots), "camp %d stands every spot", i+1)
		for j, m := range members {
			monster := monsterOf(m)
			inBand(monster, string(monster.Archetype))
			if i >= len(wayfarersRoadCamps) {
				wolves++
				assert.Equal(t, components.MonsterArchetypeWolf, monster.Archetype, "den %d", i+1-len(wayfarersRoadCamps))
				continue
			}
			bandits++
			assert.Equal(t, camp.Spots[j].Archetype, monster.Archetype, "camp %d spot %d", i+1, j+1)
			assert.Equal(t, monster.Archetype == banditBrute, monster.Elite, "camp %d's %s: the brute and only the brute elite", i+1, monster.Archetype)
			assert.Contains(t, BanditLooks[monster.Archetype], monster.Look)
			if monster.Archetype == banditBrute {
				brutes++
			}
		}
	}
	assert.Equal(t, 21, bandits)
	assert.Equal(t, 3, brutes)
	assert.Equal(t, 10, wolves)

	require.Len(t, field.fieldPopulation.spawns, 10)
	for i := range field.fieldPopulation.spawns {
		boar := monsterOf(spawnedAt(t, field, i))
		assert.Equal(t, components.MonsterArchetypeBoar, boar.Archetype)
		inBand(boar, "boar")
	}
}

// A built Road stands every camp, den and boar point at boot; killed, the
// boars stand again 90 s later and every camp and pack as one 180 s after its
// last member died, the same make-up, the brutes elite again and their
// campmates not. R16, R18; AC "across respawns".
func TestWayfarersRoad_StandsItsBanditsWolvesAndBoarsAcrossRespawns(t *testing.T) {
	field := builtRoad(t)
	pop := field.fieldPopulation
	entities := func() []*ecs.Entity { return field.EntityManager.GetAllEntities() }
	assertRoadPopulation(t, field)

	for i := range field.fieldLayout.Camps {
		for _, m := range campMembers(t, field, i) {
			slay(t, field, m)
		}
	}
	for i := range pop.spawns {
		slay(t, field, spawnedAt(t, field, i))
	}

	pop.update(WayfarersRoadRespawnDelay, entities())
	for i := range pop.spawns {
		spawnedAt(t, field, i) // a boar back on every point
	}
	for i := range field.fieldLayout.Camps {
		assert.Empty(t, campMembers(t, field, i), "camp %d not yet due", i+1)
	}

	pop.update(FieldCampRespawnDelay-WayfarersRoadRespawnDelay, entities())
	assertRoadPopulation(t, field)
}

// A bandit's kill on the Road is the field rules unchanged: the killing blow
// alone earns it, and its pile is the killer's for 30 s, then anyone's; the
// banditBrute, always elite, drops as EliteMonsterDrop. R20.
func TestWayfarersRoad_ABanditKillKeepsTheFieldRules(t *testing.T) {
	field := builtRoad(t)
	pool := dropSession()
	field.itemPool, field.lootRarities = pool.itemPool, pool.lootRarities
	killer := visitor(t, field, fieldWren)
	beside := visitor(t, field, fieldKael)

	members := campMembers(t, field, len(wayfarersRoadCamps)-1)
	b := monsterOf(members[len(members)-1])
	require.Equal(t, banditBrute, b.Archetype, "camp 7's last spot is its brute")
	at := field.place.homeArrival()
	record := killedAt(b.Archetype, killer, b.Level, b.Elite, at.X, at.Y)

	drop, ok := fieldDropFor(record)
	require.True(t, ok)
	assert.Equal(t, EliteMonsterDrop, drop, "the brute drops as an elite")

	want := killExperience(record)
	require.Positive(t, want)
	field.publishKills([]systems.KillRecord{record})
	assert.Equal(t, int(fieldWren.Experience)+want, experienceOf(t, field, killer), "the killing blow earns it")
	assert.Equal(t, int(fieldKael.Experience), experienceOf(t, field, beside), "beside the killer, nothing")

	before := map[uuid.UUID]bool{}
	for _, p := range dropPiles(field) {
		before[p.ID] = true
	}
	// the item chance hits, the potion chance misses
	newFieldDrops(field, &drawQueue{floats: []float64{0, 0.99}}).ConsumeKill(record)
	var landed []*ecs.Entity
	for _, p := range dropPiles(field) {
		if !before[p.ID] {
			landed = append(landed, p)
		}
	}
	require.Len(t, landed, 1)
	items := pileItemIDs(t, landed[0])
	require.NotEmpty(t, items)
	assert.Equal(t, killer, pileOf(t, landed[0]).ReservedFor)
	require.ErrorIs(t, pickUp(t, field, beside, items[0]), ErrLootReserved, "the killer's first")
	ageFieldPiles(field, FieldLootWindow)
	assert.NoError(t, pickUp(t, field, beside, items[0]), "anyone's after 30 s")
	assert.Equal(t, 30.0, FieldLootWindow)
}

// FS-W7RM2 §E R21–R22, §D R19. I-W7RM2-9.

// loreRoadReach is how far from a road a lore object stands so a traveller
// finds it: 200 px from the road's edge, its centre line less its half-width,
// which is how near the ruined bridge's span can stand to the ford road it
// stands beside (§E R21).
const loreRoadReach = 200 + FieldRoadWidth/2

// The Road's eleven lore objects, R21's keys in its table's order: each
// beside a road, within loreRoadReach of its centre line (200 px of its edge)
// but off its paint, but for the shrine, which stands at the waystation by
// Brother Wend; the signpost at the main fork, the ruined bridge on the
// broken span, and each road-end stone by the end it names. FS-6J5F3's
// placement tests hold each off the keep-outs and reachable from the origin.
// R21.
func TestWayfarersRoad_ElevenLoreObjectsBesideTheRoads(t *testing.T) {
	layout := wayfarersRoadLayoutOf(t)
	dist := func(a, b FieldPoint) float64 { return math.Hypot(a.X-b.X, a.Y-b.Y) }

	keys := make([]string, 0, len(layout.LoreObjects))
	at := map[string]FieldPoint{}
	for _, object := range layout.LoreObjects {
		keys = append(keys, object.Key)
		at[object.Key] = object.At
	}
	require.Equal(t, []string{
		"road_crossroads_sign", "road_milestone_worn", "road_milestone_tally", "road_wagon",
		"road_burned_caravan", "road_bridge", "road_shrine", "road_notice", "road_cairn",
		"road_stone_north", "road_stone_south",
	}, keys)

	for key, p := range at {
		if key == "road_shrine" {
			continue
		}
		near := roadDistance(layout.Roads, p)
		assert.LessOrEqual(t, near, float64(loreRoadReach), "%s stands %.0f px from a road's centre line", key, near)
		assert.Greater(t, near, float64(FieldRoadWidth/2), "%s stands beside the road, not on it", key)
	}
	assert.LessOrEqual(t, dist(at["road_shrine"], wayfarersRoadWaystation), 100.0, "the shrine at the waystation")
	assert.LessOrEqual(t, dist(at["road_crossroads_sign"], wayfarersRoadMainFork), 200.0, "the signpost at the main fork")
	assert.Equal(t, wayfarersRoadRuinedSpan, at["road_bridge"], "the ruined bridge on its broken span")
	assert.Less(t, dist(at["road_stone_north"], wayfarersRoadNorthEnd), 300.0, "the frost-split stone by the north gate")
	assert.Less(t, dist(at["road_stone_south"], wayfarersRoadSouthEnd), 300.0, "the sun-warm stone by the south gate")
}

// Brother Wend, the Road's one resident, keeps the shrine at the waystation
// by the main fork, his look the road pilgrim's and talk his only function;
// no spawn point and no camp post stands within 700 px of him, and the
// resident clearance is 450, over the bandit archer's sight plus the talk
// range (FS-6J5F3's placement test holds that over every field). §E R22,
// §D R19.
func TestWayfarersRoad_BrotherWendKeepsTheShrine(t *testing.T) {
	layout := wayfarersRoadLayoutOf(t)

	require.Equal(t, []FixedResident{
		{ID: "brother_wend", Name: "Brother Wend", Appearance: "road_pilgrim", X: wayfarersRoadWaystation.X, Y: wayfarersRoadWaystation.Y},
	}, layout.Residents)
	wend := FieldPoint{X: layout.Residents[0].X, Y: layout.Residents[0].Y}
	assert.Less(t, math.Hypot(wend.X-wayfarersRoadMainFork.X, wend.Y-wayfarersRoadMainFork.Y), 400.0, "near the main fork")

	require.NotEmpty(t, standingPoints(layout))
	for _, p := range standingPoints(layout) {
		assert.GreaterOrEqual(t, math.Hypot(p.X-wend.X, p.Y-wend.Y), 700.0, "a spawn or camp post at %+v by Brother Wend", p)
	}
	assert.Equal(t, 450.0, constants.ResidentSpawnClearance)
}
