package passivetree_test

import (
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
)

// FS-8RZ51 §Change: Reset price by points spent P2, P3: the reset price is
// the points spent × the per-point rate, the rate is 1, and the level is no
// part of it.
func TestResetPrice_PointsSpentTimesTheRate(t *testing.T) {
	assert.Equal(t, int64(1), passivetree.ResetGoldPerPoint, "the rate")

	tests := []struct {
		name string
		held passivetree.Ranks
		want int64
	}{
		{"no ranks", nil, 0},
		{"none held", passivetree.Ranks{}, 0},
		{"one rank", w(map[string]int{"r1": 1}), 1},
		// r1, r2, ua1, m1, m2, the tree ability t3, m3
		{"seven ranks, the tree ability among them", w(toM3), 7},
		// toM4's nine and the specialization pick
		{"a specialization among them", w(toT6a), 10},
		{"a kicker at rank 3 is three points", w(with(toR2, "ua1", 1, "t2a", 3)), 6},
		{"unknown ids alone", passivetree.Ranks{"paladin.r1": 3, "warrior.t1a": 2}, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			assert.Equal(t, tt.want, passivetree.ResetPrice(tt.held))
		})
	}
}
