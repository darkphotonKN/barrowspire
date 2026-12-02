package passivetree_test

import (
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
)

// The reset price is level × the rate, and the rate is 0 today (FS-8RZ51
// §Change: A reset at the Confessor U1).
func TestResetPrice_LevelTimesTheRate(t *testing.T) {
	assert.Equal(t, int64(0), passivetree.ResetGoldPerLevel, "the rate")
	for _, level := range []int32{1, 10, 20} {
		assert.Equal(t, int64(level)*passivetree.ResetGoldPerLevel, passivetree.ResetPrice(level), "level %d", level)
	}
}
