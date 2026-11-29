package components

import (
	"sync"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
)

// RunCurrency is a delver's run currency as counts, the one shape the
// settlement carries to banking (FS-T60CR §A R1, §C R15).
type RunCurrency = types.RunCurrency

/**
* RunCurrencyComponent is a delver's run currency, held with their body for
* the run and persisted nowhere until banking (FS-T60CR §A R1, §C). Its counts
* carry their own lock, so it is safe from any goroutine: every add (a
* container's take, a kill's) runs on the tick without the world's lock, a
* death's loss on the tick under it, the state serializer's read on the tick
* without it, and the merchant's restore of a held share off the tick
* (FS-9JV5K §Change).
**/
type RunCurrencyComponent struct {
	mu     sync.Mutex
	counts RunCurrency
}

// NewRunCurrencyComponent is an empty pouch with no gems, as a delver is
// seated with. FS-T60CR §A R1.
func NewRunCurrencyComponent() *RunCurrencyComponent {
	return &RunCurrencyComponent{}
}

func (c *RunCurrencyComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypeRunCurrency
}

// Counts is the run currency as it stands.
func (c *RunCurrencyComponent) Counts() RunCurrency {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.counts
}

// Add puts gold into the pouch and gems into their counts. A negative count
// adds nothing, so no count ever falls below 0. FS-T60CR §B R8, R10.
func (c *RunCurrencyComponent) Add(more RunCurrency) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.counts.Gold += max(more.Gold, 0)
	c.counts.Diamonds += max(more.Diamonds, 0)
	c.counts.Fulgurite += max(more.Fulgurite, 0)
}

// TakeGold takes up to want gold from the pouch and returns what it took: all
// of want when the pouch holds it, else the whole pouch. Gems are never taken
// in a run. FS-T60CR §A R6, ADR-0104.
func (c *RunCurrencyComponent) TakeGold(want int) int {
	c.mu.Lock()
	defer c.mu.Unlock()
	taken := min(max(want, 0), c.counts.Gold)
	c.counts.Gold -= taken
	return taken
}

// RestoreGold puts back gold a take held, when what it paid for did not go
// through. FS-T60CR §A R6, FS-9JV5K §Change.
func (c *RunCurrencyComponent) RestoreGold(gold int) {
	c.Add(RunCurrency{Gold: gold})
}

// Lose empties the pouch and both gem counts: a death's loss, nothing of it
// dropped anywhere. FS-T60CR §A R4.
func (c *RunCurrencyComponent) Lose() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.counts = RunCurrency{}
}
