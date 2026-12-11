package facts

import (
	"sync"
	"sync/atomic"
)

// Subscriber is a consumer of facts.
//
// ConsumeFact is called synchronously on the publishing world's own loop
// (ADR-0122 Decision 6): it must not block, wait on I/O or take a lock a world
// may hold. Every world publishes to the one outlet from its own goroutine, so
// ConsumeFact may be called concurrently from different worlds and must be
// safe for that. A fact's Attributes map is shared with every subscriber and
// must not be changed.
type Subscriber interface {
	ConsumeFact(fact Fact)
}

// SubscriberFunc is a function as a Subscriber.
type SubscriberFunc func(fact Fact)

func (f SubscriberFunc) ConsumeFact(fact Fact) { f(fact) }

// Outlet is the one fact outlet of the process (ADR-0122 Decision 2): every
// world publishes every kind of fact to it, and a consumer subscribes once and
// receives them all.
//
// Publish never blocks on the outlet itself: it reads the subscriber list
// without a lock and hands the fact to each subscriber in turn on the
// caller's goroutine. Many worlds may publish at once. Subscribe at startup,
// before the worlds run; a subscriber added later receives only the facts
// published after it.
type Outlet struct {
	// writeMu serialises Subscribe; subscribers is replaced whole, never
	// changed in place, so Publish reads it without one
	writeMu     sync.Mutex
	subscribers atomic.Pointer[[]Subscriber]
}

func NewOutlet() *Outlet {
	return &Outlet{}
}

// Subscribe adds a consumer of every fact published from now on.
func (o *Outlet) Subscribe(subscriber Subscriber) {
	o.writeMu.Lock()
	defer o.writeMu.Unlock()

	var next []Subscriber
	if current := o.subscribers.Load(); current != nil {
		next = append(next, *current...)
	}
	next = append(next, subscriber)
	o.subscribers.Store(&next)
}

// Publish hands the fact to every subscriber, in the order they subscribed,
// before it returns.
func (o *Outlet) Publish(fact Fact) {
	subscribers := o.subscribers.Load()
	if subscribers == nil {
		return
	}
	for _, subscriber := range *subscribers {
		subscriber.ConsumeFact(fact)
	}
}
