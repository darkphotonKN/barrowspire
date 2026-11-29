package components

import (
	"sync"
	"testing"

	"github.com/stretchr/testify/assert"
)

// FS-T60CR §A R1, R4, R6. I-T60CR-3.

// A pouch starts empty, gains what is added, gives up at most what it holds
// to a take and has a take put back by a restore; gems are only ever added.
// A loss empties all three.
func TestRunCurrency_AddTakeRestoreLose(t *testing.T) {
	c := NewRunCurrencyComponent()
	assert.Equal(t, RunCurrency{}, c.Counts(), "all 0 at seating")

	c.Add(RunCurrency{Gold: 30, Diamonds: 1})
	c.Add(RunCurrency{Gold: 5, Fulgurite: 1})
	assert.Equal(t, RunCurrency{Gold: 35, Diamonds: 1, Fulgurite: 1}, c.Counts())

	assert.Equal(t, 20, c.TakeGold(20))
	assert.Equal(t, 15, c.TakeGold(40), "a take gets only what the pouch holds")
	assert.Equal(t, 0, c.TakeGold(1))
	assert.Equal(t, 0, c.TakeGold(-3), "a negative take takes nothing")
	c.RestoreGold(15)
	assert.Equal(t, RunCurrency{Gold: 15, Diamonds: 1, Fulgurite: 1}, c.Counts(), "gems are never taken")

	c.Add(RunCurrency{Gold: -9, Diamonds: -1})
	assert.Equal(t, RunCurrency{Gold: 15, Diamonds: 1, Fulgurite: 1}, c.Counts(), "a negative count adds nothing")

	c.Lose()
	assert.Equal(t, RunCurrency{}, c.Counts())
}

// The counts are safe from any goroutine: every add runs on the tick without
// the world's lock, a death's loss on the tick under it, the serializer reads
// without it, and the merchant's restore lands off the tick. Run under -race.
func TestRunCurrency_SafeAcrossGoroutines(t *testing.T) {
	c := NewRunCurrencyComponent()
	var wg sync.WaitGroup
	for range 50 {
		wg.Add(3)
		go func() { defer wg.Done(); c.Add(RunCurrency{Gold: 2, Diamonds: 1}) }()
		go func() { defer wg.Done(); c.RestoreGold(c.TakeGold(1)) }()
		go func() { defer wg.Done(); _ = c.Counts() }()
	}
	wg.Wait()
	assert.Equal(t, RunCurrency{Gold: 100, Diamonds: 50}, c.Counts())
}
