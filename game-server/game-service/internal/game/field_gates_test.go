package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-JMQ16 §A R4, D18, D19; Edge States "Arrival point inside its gate". I-JMQ16-1.

const (
	testFieldA FieldID = "test_field_a"
	testFieldB FieldID = "test_field_b"
)

// linkedPair is two test fields joined by a road each way: A hangs off the hub
// and leads on to B, B leads only back to A.
func linkedPair() []FieldPlace {
	return []FieldPlace{
		{
			ID: testFieldA, Width: 1000, Height: 600, Layout: devTestRoomLayout{},
			Gates: []FieldGate{
				{At: FieldPoint{X: 40, Y: 300}, Range: constants.FieldEntranceRange, Destination: components.GateDestinationHub, Arrival: FieldPoint{X: 180, Y: 300}},
				{At: FieldPoint{X: 960, Y: 300}, Range: constants.FieldEntranceRange, Destination: FieldGateTo(testFieldB), Arrival: FieldPoint{X: 820, Y: 300}},
			},
			HubGate: components.GateDestinationMeadows,
		},
		{
			ID: testFieldB, Width: 1000, Height: 600, Layout: devTestRoomLayout{},
			Gates: []FieldGate{
				{At: FieldPoint{X: 40, Y: 300}, Range: constants.FieldEntranceRange, Destination: FieldGateTo(testFieldA), Arrival: FieldPoint{X: 180, Y: 300}},
			},
		},
	}
}

// A linked pair, and every place a pod builds today, pass the check.
func TestCheckFieldGates_AcceptsAValidGraph(t *testing.T) {
	assert.NoError(t, CheckFieldGates(linkedPair()))

	shipped := append(append(FieldPlaces(), DevTestRoom()), DevCellars()...)
	assert.NoError(t, CheckFieldGates(shipped))
}

// Each broken shape is refused with an error naming the field and the gate.
func TestCheckFieldGates_RefusesABrokenGraph(t *testing.T) {
	tests := []struct {
		name    string
		breakIt func(places []FieldPlace) []FieldPlace
		want    error
		field   FieldID
		gateTo  string
	}{
		{
			name: "a field gate with no gate back",
			breakIt: func(places []FieldPlace) []FieldPlace {
				places[1].Gates = []FieldGate{{At: FieldPoint{X: 40, Y: 300}, Range: constants.FieldEntranceRange, Destination: components.GateDestinationHub, Arrival: FieldPoint{X: 180, Y: 300}}}
				return places
			},
			want: ErrGateNoWayBack, field: testFieldA, gateTo: string(testFieldB),
		},
		{
			name: "a destination this pod builds no world for",
			breakIt: func(places []FieldPlace) []FieldPlace {
				return places[:1]
			},
			want: ErrGateNowhere, field: testFieldA, gateTo: string(testFieldB),
		},
		{
			name: "a gate into its own world",
			breakIt: func(places []FieldPlace) []FieldPlace {
				places[1].Gates = append(places[1].Gates, FieldGate{At: FieldPoint{X: 960, Y: 300}, Range: constants.FieldEntranceRange, Destination: FieldGateTo(testFieldB), Arrival: FieldPoint{X: 820, Y: 300}})
				return places
			},
			want: ErrGateNowhere, field: testFieldB, gateTo: string(testFieldB),
		},
		{
			name: "an arrival point inside its own gate's range",
			breakIt: func(places []FieldPlace) []FieldPlace {
				places[1].Gates[0].Arrival = FieldPoint{X: 40 + constants.FieldEntranceRange, Y: 300}
				return places
			},
			want: ErrGateArrivalInRange, field: testFieldB, gateTo: string(testFieldA),
		},
		{
			name: "two gates in one world to one destination",
			breakIt: func(places []FieldPlace) []FieldPlace {
				places[0].Gates = append(places[0].Gates, FieldGate{At: FieldPoint{X: 500, Y: 40}, Range: constants.FieldEntranceRange, Destination: components.GateDestinationHub, Arrival: FieldPoint{X: 500, Y: 180}})
				return places
			},
			want: ErrGateTwoToOneDestination, field: testFieldA, gateTo: string(components.GateDestinationHub),
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := CheckFieldGates(tt.breakIt(linkedPair()))

			require.ErrorIs(t, err, tt.want)
			assert.Contains(t, err.Error(), string(tt.field), "the error names the field")
			assert.Contains(t, err.Error(), "gate to "+tt.gateTo, "the error names the gate")
		})
	}
}
