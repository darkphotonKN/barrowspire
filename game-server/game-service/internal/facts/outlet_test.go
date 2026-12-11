package facts

import (
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
)

// FS-VHYYH §B R10; ADR-0122 Decision 2, 6. I-VHYYH-1.

// recorder keeps every fact it is handed, safe to hand facts from several
// worlds at once.
type recorder struct {
	mu    sync.Mutex
	facts []Fact
}

func (r *recorder) ConsumeFact(fact Fact) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.facts = append(r.facts, fact)
}

func (r *recorder) got() []Fact {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]Fact(nil), r.facts...)
}

func killed(monster string) Fact {
	return Fact{
		Kind: KindMonsterKilled, MemberID: uuid.New(), CharacterID: uuid.New(),
		Attributes: map[string]string{AttrMonster: monster}, Count: 1,
	}
}

func TestOutlet_Publish_EverySubscriberGetsEveryFactInOrder(t *testing.T) {
	outlet := NewOutlet()
	first, second := &recorder{}, &recorder{}
	outlet.Subscribe(first)
	outlet.Subscribe(second)
	ghoul, troll := killed("ghoul"), killed("troll")
	talked := Fact{Kind: KindNPCTalked, MemberID: uuid.New(), CharacterID: uuid.New(), Attributes: map[string]string{AttrNPC: "warden"}, Count: 1}

	outlet.Publish(ghoul)
	outlet.Publish(troll)
	outlet.Publish(talked)

	want := []Fact{ghoul, troll, talked}
	assert.Equal(t, want, first.got(), "one subscription receives every kind")
	assert.Equal(t, want, second.got())
}

func TestOutlet_Publish_NoSubscriber_DoesNothing(t *testing.T) {
	assert.NotPanics(t, func() { NewOutlet().Publish(killed("ghoul")) })
}

// The consumer runs on the publisher's own goroutine: by the time Publish
// returns, it has been handed the fact (ADR-0122 Decision 6).
func TestOutlet_Publish_CallsSubscriberBeforeReturning(t *testing.T) {
	outlet := NewOutlet()
	var handed bool
	outlet.Subscribe(SubscriberFunc(func(Fact) { handed = true }))

	outlet.Publish(killed("ghoul"))

	assert.True(t, handed)
}

// Many worlds publish at once, each from its own loop, and a subscription
// arriving meanwhile takes nothing from them: run with -race.
func TestOutlet_Publish_FromManyWorldsAtOnce_LosesNothing(t *testing.T) {
	const worlds, perWorld = 8, 200
	outlet := NewOutlet()
	all := &recorder{}
	outlet.Subscribe(all)

	var wg sync.WaitGroup
	for range worlds {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for range perWorld {
				outlet.Publish(killed("ghoul"))
			}
		}()
	}
	late := &recorder{}
	outlet.Subscribe(late)
	wg.Wait()

	assert.Len(t, all.got(), worlds*perWorld)
	assert.LessOrEqual(t, len(late.got()), worlds*perWorld)
}

// The kinds and attribute names are the strings quest definitions are
// validated against (FS-VHYYH §B R11).
func TestKindsAndAttributes_AreTheSpecsNames(t *testing.T) {
	assert.Equal(t, Kind("monster_killed"), KindMonsterKilled)
	assert.Equal(t, Kind("run_escaped"), KindRunEscaped)
	assert.Equal(t, Kind("npc_talked"), KindNPCTalked)
	assert.Equal(t, Kind("floor_passed"), KindFloorPassed)

	assert.Equal(t, "monster", AttrMonster)
	assert.Equal(t, "elite", AttrElite)
	assert.Equal(t, "boss", AttrBoss)
	assert.Equal(t, "champion", AttrChampion)
	assert.Equal(t, "top_boss", AttrTopBoss)
	assert.Equal(t, "npc", AttrNPC)
	assert.Equal(t, "place", AttrPlace)
	assert.Equal(t, "spire", PlaceSpire)
	assert.Equal(t, "floor", AttrFloor)
}
