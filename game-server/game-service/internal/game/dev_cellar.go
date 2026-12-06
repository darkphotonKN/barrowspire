package game

import (
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
)

/*
	The dev cellar (FS-JMQ16 §B R13, §E R21–R22, D22): two dev-only interior
	worlds under the dev test room, where linked fields are proved before any
	zone exists to walk through. A door in the room leads down to cellar 1;
	cellar 1's stairs lead on to cellar 2. Built only with the room, so only
	when the pod boots with ENVIRONMENT development. A journey that crosses
	into them began in the room and never settles (D21).

	Each is an interior in nothing but its id: a field world like any other,
	with a few keep-outs, no creatures and no chests. Every gate stands clear of
	every keep-out, and the walk from each arrival point to the room's other
	gates is a straight line.
*/

// Each cellar's map. §E R22.
const (
	devCellarWidth  = 900
	devCellarHeight = 600
)

// devTestRoomCellarDoor is the room's door down to cellar 1, south of the
// room's arrival point and clear of its chests; a player coming up from the
// cellar is set down just north of it. 305 px from the road home.
var devTestRoomCellarDoor = FieldGate{
	At:          FieldPoint{X: 200, Y: 560},
	Range:       constants.FieldEntranceRange,
	Destination: FieldGateTo(FieldDevCellar1),
	Arrival:     FieldPoint{X: 200, Y: 440},
}

// devCellarLayout is a cellar's keep-outs, handed back as a copy so no channel
// shares the map data.
type devCellarLayout struct {
	obstacles []FieldObstacle
}

func (l devCellarLayout) Layout() (FieldLayout, error) {
	return FieldLayout{Obstacles: slices.Clone(l.obstacles)}, nil
}

/**
* DevCellars are the two cellar floors as places, built beside the dev test
* room (whose door leads to the first) and only with it:
*
*   - dev_cellar_1: the stairs up to the room in the west, the stairs down to
*     cellar 2 540 px east along the same line, a pillar either side of the
*     walk between them and a block behind the stairs down;
*   - dev_cellar_2: the stairs back up in the west, and a few blocks in the
*     dark beyond.
*
* FS-JMQ16 §B R13, §E R22.
**/
func DevCellars() []FieldPlace {
	return []FieldPlace{
		{
			ID:     FieldDevCellar1,
			Width:  devCellarWidth,
			Height: devCellarHeight,
			Layout: devCellarLayout{obstacles: []FieldObstacle{
				{X: 300, Y: 60, W: 80, H: 140},
				{X: 300, Y: 400, W: 80, H: 140},
				{X: 500, Y: 60, W: 60, H: 100},
				{X: 760, Y: 120, W: 100, H: 360},
			}},
			Gates: []FieldGate{
				{At: FieldPoint{X: 80, Y: 300}, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldDevTestRoom), Arrival: FieldPoint{X: 220, Y: 300}},
				{At: FieldPoint{X: 620, Y: 300}, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldDevCellar2), Arrival: FieldPoint{X: 480, Y: 300}},
			},
		},
		{
			ID:     FieldDevCellar2,
			Width:  devCellarWidth,
			Height: devCellarHeight,
			Layout: devCellarLayout{obstacles: []FieldObstacle{
				{X: 380, Y: 120, W: 120, H: 100},
				{X: 380, Y: 380, W: 120, H: 100},
				{X: 640, Y: 240, W: 120, H: 120},
				{X: 820, Y: 40, W: 60, H: 520},
			}},
			Gates: []FieldGate{
				{At: FieldPoint{X: 80, Y: 300}, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldDevCellar1), Arrival: FieldPoint{X: 220, Y: 300}},
			},
		},
	}
}
