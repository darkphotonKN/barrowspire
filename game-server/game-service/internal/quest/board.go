package quest

import (
	"cmp"
	"hash/fnv"
	"slices"
	"strconv"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/google/uuid"
)

/*
	The notice board's rotation (FS-S7HGK §C R9, R10; ADR-0127 Decision 1):
	which board quests each character is posted in each board period. Read
	from the clock, the character's id and level, and the definitions alone:
	the same on every pod and after every restart, with nothing stored and
	nothing scheduled.
*/

// boardPeriods are the board period's tunables (R9, R29). Retuning them
// renumbers the periods; a retune must keep every new number above every one
// already used (ADR-0127).
type boardPeriods struct {
	// rollover is the time of day, in the zone, a period starts at
	rollover time.Duration
	// zone is the zone's offset from UTC
	zone time.Duration
	// length is how long one period lasts
	length time.Duration
}

// defaultBoardPeriods roll over at 00:00 UTC+8 (Taiwan time), one a day.
var defaultBoardPeriods = boardPeriods{rollover: 0, zone: 8 * time.Hour, length: 24 * time.Hour}

// postedCount is how many board quests a character's posting holds (R9).
const postedCount = 3

// number is the period number of the moment at: floor((unix seconds + zone
// offset − rollover hour) / period length) (R9).
func (p boardPeriods) number(at time.Time) int {
	seconds := at.Unix() + int64((p.zone-p.rollover)/time.Second)
	length := int64(p.length / time.Second)
	n := seconds / length
	if seconds%length < 0 {
		n--
	}
	return int(n)
}

// start is the moment period n begins, its rollover: number's inverse, so
// number(start(n)) is n.
func (p boardPeriods) start(n int) time.Time {
	seconds := int64(n)*int64(p.length/time.Second) - int64((p.zone-p.rollover)/time.Second)
	return time.Unix(seconds, 0)
}

// commission is a board quest's commission kind (R10): what it asks, read
// from its first objective, only to keep a day's posting varied. Never
// stored, never sent.
type commission string

const (
	commissionDelivery commission = "delivery"
	commissionCollect  commission = "collect"
	commissionKill     commission = "kill"
	commissionErrand   commission = "errand"
	commissionClimb    commission = "climb"
	commissionWager    commission = "wager"
)

// commissionKind is def's commission kind, read from its first objective: a
// delivery or a collection by the item it carries, otherwise by its fact
// kind.
func commissionKind(def Definition) commission {
	first := def.Objectives[0]
	switch {
	case first.Delivers != "":
		return commissionDelivery
	case first.Collects != "":
		return commissionCollect
	}
	switch first.Kind {
	case facts.KindMonsterKilled:
		return commissionKill
	case facts.KindNPCTalked:
		return commissionErrand
	case facts.KindFloorPassed:
		return commissionClimb
	default:
		return commissionWager
	}
}

// boardPosting is one character's posting in one board period (R9): the
// period's number and the board quests posted, in the draw's order.
type boardPosting struct {
	period int
	quests []string
}

// holds reports whether questID is posted.
func (p boardPosting) holds(questID string) bool {
	return slices.Contains(p.quests, questID)
}

/**
* posting is the character's posting in period n at level (R9, R10): the
* board quests whose level range holds the level, ordered by the 64-bit
* FNV-1a hash of "<n>:<character id>:<quest id>", lowest first, ties by id;
* walked taking each of a commission kind not yet taken until postedCount are
* taken, then filled from those passed over in the same order. With fewer
* eligible than the count, all are posted. A pure function of n, the
* character, the level and the pool.
**/
func (c *Catalogue) posting(n int, characterID uuid.UUID, level int) boardPosting {
	type drawn struct {
		def  Definition
		hash uint64
	}
	prefix := strconv.Itoa(n) + ":" + characterID.String() + ":"
	var eligible []drawn
	for _, def := range c.ordered {
		if !def.IsBoardQuest() || !def.Prerequisites.holdsLevel(level) {
			continue
		}
		h := fnv.New64a()
		_, _ = h.Write([]byte(prefix + def.ID))
		eligible = append(eligible, drawn{def: def, hash: h.Sum64()})
	}
	slices.SortFunc(eligible, func(a, b drawn) int {
		return cmp.Or(cmp.Compare(a.hash, b.hash), cmp.Compare(a.def.ID, b.def.ID))
	})

	posted := boardPosting{period: n, quests: []string{}}
	taken := map[commission]bool{}
	var passed []string
	for _, e := range eligible {
		if len(posted.quests) == postedCount {
			break
		}
		kind := commissionKind(e.def)
		if taken[kind] {
			passed = append(passed, e.def.ID)
			continue
		}
		taken[kind] = true
		posted.quests = append(posted.quests, e.def.ID)
	}
	for _, id := range passed {
		if len(posted.quests) == postedCount {
			break
		}
		posted.quests = append(posted.quests, id)
	}
	return posted
}
