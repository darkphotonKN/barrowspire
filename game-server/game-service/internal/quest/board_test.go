package quest

import (
	"fmt"
	"hash/fnv"
	"slices"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-S7HGK §C R9, R10; ADR-0127 Decision 1. I-S7HGK-3.

// taipei is UTC+8, the zone the board's periods roll over in.
var taipei = time.FixedZone("UTC+8", 8*60*60)

// The RED of the issue: the last second before midnight in UTC+8 and
// midnight itself are a period apart, and the number is R9's formula.
func TestPeriodNumber_AtMidnightUTC8_NextPeriod(t *testing.T) {
	before := time.Date(2026, 12, 11, 23, 59, 59, 0, taipei)
	midnight := time.Date(2026, 12, 12, 0, 0, 0, 0, taipei)

	assert.Equal(t, defaultBoardPeriods.number(before)+1, defaultBoardPeriods.number(midnight))
	// the days from the epoch to 2026-12-12, counted in UTC+8
	days := int(time.Date(2026, 12, 12, 0, 0, 0, 0, time.UTC).Unix() / (24 * 60 * 60))
	assert.Equal(t, days, defaultBoardPeriods.number(midnight))
	assert.Equal(t, days, defaultBoardPeriods.number(time.Date(2026, 12, 12, 23, 59, 59, 0, taipei)), "the whole day is one period")
}

// The hour, the zone and the length are tunables: each moves the boundary.
func TestPeriodNumber_Tunables_MoveTheBoundary(t *testing.T) {
	cases := []struct {
		name     string
		periods  boardPeriods
		boundary time.Time
	}{
		{name: "rollover at 06:00", periods: boardPeriods{rollover: 6 * time.Hour, zone: 8 * time.Hour, length: 24 * time.Hour}, boundary: time.Date(2026, 12, 12, 6, 0, 0, 0, taipei)},
		{name: "zone UTC", periods: boardPeriods{zone: 0, length: 24 * time.Hour}, boundary: time.Date(2026, 12, 12, 0, 0, 0, 0, time.UTC)},
		{name: "twelve hours long", periods: boardPeriods{zone: 8 * time.Hour, length: 12 * time.Hour}, boundary: time.Date(2026, 12, 12, 12, 0, 0, 0, taipei)},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			assert.Equal(t, tc.periods.number(tc.boundary.Add(-time.Second))+1, tc.periods.number(tc.boundary))
			assert.Equal(t, tc.periods.number(tc.boundary), tc.periods.number(tc.boundary.Add(tc.periods.length-time.Second)))
		})
	}
	assert.Equal(t, defaultBoardPeriods.number(time.Date(2026, 12, 12, 5, 0, 0, 0, taipei)), defaultBoardPeriods.number(time.Date(2026, 12, 12, 6, 0, 0, 0, taipei)),
		"06:00 is no boundary at the default rollover")
}

// A period number before the epoch is still the floor (R9).
func TestPeriodNumber_BeforeTheEpoch_Floor(t *testing.T) {
	assert.Equal(t, -1, defaultBoardPeriods.number(time.Date(1969, 12, 31, 23, 0, 0, 0, taipei)))
	assert.Equal(t, 0, defaultBoardPeriods.number(time.Date(1970, 1, 1, 0, 0, 0, 0, taipei)))
}

// A commission kind is read from the first objective alone (R10).
func TestCommissionKind_FirstObjective_KindOfWork(t *testing.T) {
	cases := []struct {
		name  string
		first Objective
		want  commission
	}{
		{name: "delivers an item", first: Objective{Kind: facts.KindNPCTalked, Delivers: "letter"}, want: commissionDelivery},
		{name: "collects an item", first: Objective{Kind: facts.KindMonsterKilled, Collects: "tusk"}, want: commissionCollect},
		{name: "monster killed", first: Objective{Kind: facts.KindMonsterKilled}, want: commissionKill},
		{name: "npc talked", first: Objective{Kind: facts.KindNPCTalked}, want: commissionErrand},
		{name: "floor passed", first: Objective{Kind: facts.KindFloorPassed}, want: commissionClimb},
		{name: "run escaped", first: Objective{Kind: facts.KindRunEscaped}, want: commissionWager},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			def := Definition{Objectives: []Objective{tc.first, {Kind: facts.KindRunEscaped}}}
			assert.Equal(t, tc.want, commissionKind(def))
		})
	}
}

// boardQuest is a board quest of a kind (the first objective's) held to a
// level range.
func boardQuest(id string, kind facts.Kind, minLevel, maxLevel int) Definition {
	return Definition{ID: id, Name: id, Giver: noticeBoard, TurnIn: noticeBoard,
		Prerequisites: Prerequisites{MinLevel: minLevel, MaxLevel: maxLevel},
		Objectives:    []Objective{{Kind: kind, Filter: map[string]string{}, Count: 1, Label: id}}}
}

// boardPool is a pool of two tiers, four kinds in the first, and a quest
// that is no board quest.
func boardPool() []Definition {
	return []Definition{
		boardQuest("wolves", facts.KindMonsterKilled, 1, 4),
		boardQuest("errand", facts.KindNPCTalked, 1, 4),
		boardQuest("first_floor", facts.KindFloorPassed, 1, 4),
		boardQuest("wager", facts.KindRunEscaped, 1, 4),
		boardQuest("marked_one", facts.KindMonsterKilled, 5, 0),
		boardQuest("second_floor", facts.KindFloorPassed, 5, 0),
		{ID: "warden_task", Name: "x", Giver: "warden", TurnIn: "warden", Objectives: []Objective{{Kind: facts.KindRunEscaped, Count: 1}}},
	}
}

// drawOrder is R10's order, computed here on its own: the FNV-1a hash of
// "<n>:<character id>:<quest id>", lowest first, ties by id.
func drawOrder(n int, characterID uuid.UUID, ids []string) []string {
	hashOf := func(id string) uint64 {
		h := fnv.New64a()
		_, _ = fmt.Fprintf(h, "%d:%s:%s", n, characterID, id)
		return h.Sum64()
	}
	out := slices.Clone(ids)
	slices.SortFunc(out, func(a, b string) int {
		if ha, hb := hashOf(a), hashOf(b); ha != hb {
			if ha < hb {
				return -1
			}
			return 1
		}
		if a < b {
			return -1
		}
		return 1
	})
	return out
}

// A posting is at most the posted count, of board quests whose level range
// holds the level alone.
func TestPosting_ByLevel_AtMostThreeEligibleBoardQuests(t *testing.T) {
	catalogue := newCatalogue(boardPool())
	tierOne := []string{"errand", "first_floor", "wager", "wolves"}
	tierTwo := []string{"marked_one", "second_floor"}
	for n := 20000; n < 20030; n++ {
		character := uuid.New()

		low := catalogue.posting(CadenceDaily, n, character, 1).quests
		assert.Len(t, low, postedCount)
		for _, id := range low {
			assert.Contains(t, tierOne, id, "level 1 gets tier one alone")
		}
		assert.ElementsMatch(t, tierTwo, catalogue.posting(CadenceDaily, n, character, 5).quests, "fewer than the count eligible: all of them")
		assert.Equal(t, n, catalogue.posting(CadenceDaily, n, character, 5).period)
	}
	assert.Empty(t, newCatalogue(boardPool()[6:]).posting(CadenceDaily, 20000, uuid.New(), 1).quests, "no board quest, no posting")
}

// The posting is R10's hash order, walked: with every quest of its own kind,
// the first three in that order.
func TestPosting_EveryKindDifferent_FirstThreeByTheHash(t *testing.T) {
	catalogue := newCatalogue(boardPool())
	character := uuid.New()
	want := drawOrder(20000, character, []string{"errand", "first_floor", "wager", "wolves"})[:3]

	assert.Equal(t, want, catalogue.posting(CadenceDaily, 20000, character, 1).quests)
}

// The same period, character, level and pool draw the same posting, however
// the catalogue was built.
func TestPosting_SameInputs_SamePosting(t *testing.T) {
	character := uuid.New()
	reversed := boardPool()
	slices.Reverse(reversed)

	first := newCatalogue(boardPool()).posting(CadenceDaily, 20000, character, 2)
	assert.Equal(t, first, newCatalogue(boardPool()).posting(CadenceDaily, 20000, character, 2))
	assert.Equal(t, first, newCatalogue(reversed).posting(CadenceDaily, 20000, character, 2))
}

// Two characters of one level in one period are, in general, posted
// different notices; so is one character on different days.
func TestPosting_OtherCharactersOrPeriods_DifferInGeneral(t *testing.T) {
	catalogue := newCatalogue(boardPool())
	byCharacter := map[string]bool{}
	byPeriod := map[string]bool{}
	character := uuid.New()
	for i := range 40 {
		byCharacter[fmt.Sprint(catalogue.posting(CadenceDaily, 20000, uuid.New(), 1).quests)] = true
		byPeriod[fmt.Sprint(catalogue.posting(CadenceDaily, 20000+i, character, 1).quests)] = true
	}
	assert.Greater(t, len(byCharacter), 1)
	assert.Greater(t, len(byPeriod), 1)
}

// No two of one commission kind while another kind is eligible; filled from
// those passed over, in the hash's order, only when it must be.
func TestPosting_KindsRepeat_NoTwoOfAKindUnlessItMust(t *testing.T) {
	threeKinds := newCatalogue([]Definition{
		boardQuest("wolves", facts.KindMonsterKilled, 0, 0),
		boardQuest("boars", facts.KindMonsterKilled, 0, 0),
		boardQuest("rats", facts.KindMonsterKilled, 0, 0),
		boardQuest("errand", facts.KindNPCTalked, 0, 0),
		boardQuest("wager", facts.KindRunEscaped, 0, 0),
	})
	twoKinds := newCatalogue([]Definition{
		boardQuest("wolves", facts.KindMonsterKilled, 0, 0),
		boardQuest("boars", facts.KindMonsterKilled, 0, 0),
		boardQuest("rats", facts.KindMonsterKilled, 0, 0),
		boardQuest("errand", facts.KindNPCTalked, 0, 0),
	})
	kills := []string{"boars", "rats", "wolves"}
	for n := 20000; n < 20050; n++ {
		character := uuid.New()

		assert.ElementsMatch(t, []string{"errand", "wager", drawOrder(n, character, kills)[0]}, threeKinds.posting(CadenceDaily, n, character, 1).quests,
			"one of each kind: the first kill in the hash's order")

		got := twoKinds.posting(CadenceDaily, n, character, 1).quests
		kill := drawOrder(n, character, kills)
		assert.ElementsMatch(t, []string{"errand", kill[0], kill[1]}, got, "the errand, then the kills in the hash's order")
	}
}

// availableTo reads the posting for a board quest alone: posted with no
// state, or done under an earlier period, available; not posted, held, or
// done under this period, not (R9). Any other quest done is never available
// again (FS-VHYYH R27).
func TestAvailableTo_BoardQuest_PostedWithNoStateOrDoneBefore(t *testing.T) {
	wolves := boardQuest("wolves", facts.KindMonsterKilled, 1, 4)
	warden := Definition{ID: "warden_task"}
	posted := boardPosting{period: 20000, quests: []string{"wolves"}}
	state := func(s State, completion int) map[string]questState {
		return map[string]questState{"wolves": {state: s, completion: completion}, "warden_task": {state: s, completion: completion}}
	}

	assert.True(t, availableTo(wolves, nil, 1, posted))
	assert.False(t, availableTo(wolves, nil, 1, boardPosting{period: 20000}), "not posted")
	assert.False(t, availableTo(wolves, state(StateInProgress, 19999), 1, posted), "held, from an earlier period")
	assert.False(t, availableTo(wolves, state(StatePayingOut, 19999), 1, posted), "paying out, from an earlier period")
	assert.False(t, availableTo(wolves, state(StateDone, 20000), 1, posted), "done this period")
	assert.True(t, availableTo(wolves, state(StateDone, 19999), 1, posted), "done in an earlier period")
	assert.False(t, availableTo(wolves, state(StateDone, 19999), 1, boardPosting{period: 20000}), "done before, not posted")
	assert.True(t, availableTo(warden, nil, 1, boardPosting{}), "a quest that is no board quest needs no posting")
	assert.False(t, availableTo(warden, state(StateDone, 1), 1, posted), "a done quest that is no board quest, never again")
	require.False(t, warden.IsBoardQuest())
}

// ---- cadence and weekly periods: FS-S7HGK §Change X1–X4, ADR-0128
// Decision 6. I-S7HGK-11 ----

// The RED of the issue: a weekly period starts at Monday 00:00 UTC+8;
// 2026-12-14 (a Monday) is weekly period 2971, one second earlier 2970, and
// the whole week is one period (X2).
func TestWeeklyPeriodNumber_AtMondayMidnightUTC8_NextPeriod(t *testing.T) {
	monday := time.Date(2026, 12, 14, 0, 0, 0, 0, taipei)
	require.Equal(t, time.Monday, monday.Weekday())

	assert.Equal(t, 2971, defaultWeeklyPeriods.number(monday))
	assert.Equal(t, 2970, defaultWeeklyPeriods.number(monday.Add(-time.Second)))
	assert.Equal(t, 2971, defaultWeeklyPeriods.number(time.Date(2026, 12, 20, 23, 59, 59, 0, taipei)), "the whole week is one period")
	assert.Equal(t, 2972, defaultWeeklyPeriods.number(time.Date(2026, 12, 21, 0, 0, 0, 0, taipei)))
	assert.Equal(t, monday.Unix(), defaultWeeklyPeriods.start(2971).Unix(), "start is number's inverse")
}

// The weekly offset, zone and length are tunables: each moves the boundary
// (X2).
func TestWeeklyPeriodNumber_Tunables_MoveTheBoundary(t *testing.T) {
	week := 7 * 24 * time.Hour
	cases := []struct {
		name     string
		periods  boardPeriods
		boundary time.Time
	}{
		{name: "rollover on Tuesday", periods: boardPeriods{rollover: 120 * time.Hour, zone: 8 * time.Hour, length: week}, boundary: time.Date(2026, 12, 15, 0, 0, 0, 0, taipei)},
		{name: "zone UTC", periods: boardPeriods{rollover: 96 * time.Hour, length: week}, boundary: time.Date(2026, 12, 14, 0, 0, 0, 0, time.UTC)},
		{name: "two weeks long", periods: boardPeriods{rollover: 96 * time.Hour, zone: 8 * time.Hour, length: 2 * week}, boundary: time.Date(2026, 12, 21, 0, 0, 0, 0, taipei)},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			assert.Equal(t, tc.periods.number(tc.boundary.Add(-time.Second))+1, tc.periods.number(tc.boundary))
			assert.Equal(t, tc.periods.number(tc.boundary), tc.periods.number(tc.boundary.Add(tc.periods.length-time.Second)))
		})
	}
}

// Each cadence posts its own count: three a day, one a week (X2).
func TestPostingSize_PerCadence_ThreeDailyOneWeekly(t *testing.T) {
	assert.Equal(t, 3, CadenceDaily.postingSize())
	assert.Equal(t, 1, CadenceWeekly.postingSize())
}

// weeklyBoardQuest is a weekly board quest of a kind held to a level range.
func weeklyBoardQuest(id string, kind facts.Kind, minLevel, maxLevel int) Definition {
	def := boardQuest(id, kind, minLevel, maxLevel)
	def.Cadence = CadenceWeekly
	return def
}

// mixedPool is boardPool's daily quests with a tier of weekly ones beside
// them, of four kinds, and one of the second tier.
func mixedPool() []Definition {
	return append(boardPool(),
		weeklyBoardQuest("weekly_wolves", facts.KindMonsterKilled, 1, 4),
		weeklyBoardQuest("weekly_errand", facts.KindNPCTalked, 1, 4),
		weeklyBoardQuest("weekly_climb", facts.KindFloorPassed, 1, 4),
		weeklyBoardQuest("weekly_wager", facts.KindRunEscaped, 1, 4),
		weeklyBoardQuest("weekly_marked", facts.KindMonsterKilled, 5, 0),
	)
}

// The daily posting draws the daily quests alone and the weekly posting the
// weekly ones alone, each at most its own count, each the same for the same
// period, character, level and pool (X3).
func TestPosting_MixedPool_EachCadenceDrawsItsOwnQuests(t *testing.T) {
	catalogue := newCatalogue(mixedPool())
	weekly := map[string]bool{}
	for _, def := range mixedPool() {
		weekly[def.ID] = def.Cadence == CadenceWeekly
	}
	reversed := mixedPool()
	slices.Reverse(reversed)

	for n := 2960; n < 3000; n++ {
		character := uuid.New()
		daily := catalogue.posting(CadenceDaily, n, character, 1)
		week := catalogue.posting(CadenceWeekly, n, character, 1)

		assert.Len(t, daily.quests, 3)
		assert.Len(t, week.quests, 1)
		for _, id := range daily.quests {
			assert.False(t, weekly[id], "a weekly quest in the daily posting: %s", id)
		}
		for _, id := range week.quests {
			assert.True(t, weekly[id], "a daily quest in the weekly posting: %s", id)
		}
		assert.Equal(t, n, week.period)
		assert.Equal(t, week, catalogue.posting(CadenceWeekly, n, character, 1), "the same across calls")
		assert.Equal(t, week, newCatalogue(reversed).posting(CadenceWeekly, n, character, 1), "the same across catalogues")
		assert.Equal(t, daily, newCatalogue(reversed).posting(CadenceDaily, n, character, 1))
		assert.Equal(t, drawOrder(n, character, []string{"weekly_climb", "weekly_errand", "weekly_wager", "weekly_wolves"})[:1], week.quests,
			"R10's hash with the weekly period number, the first in its order")
	}
	assert.Equal(t, []string{"weekly_marked"}, catalogue.posting(CadenceWeekly, 2971, uuid.New(), 5).quests, "the level range holds for the weekly pool too")
	assert.Empty(t, newCatalogue(boardPool()).posting(CadenceWeekly, 2971, uuid.New(), 1).quests, "no weekly quest, no weekly posting")
}

// A board quest with no cadence written is daily (X1): the fixtures above,
// and every shipped board quest, are drawn daily.
func TestBoardCadence_Unwritten_Daily(t *testing.T) {
	assert.Equal(t, CadenceDaily, boardQuest("wolves", facts.KindMonsterKilled, 1, 4).boardCadence())
	assert.Equal(t, CadenceWeekly, weeklyBoardQuest("wolves", facts.KindMonsterKilled, 1, 4).boardCadence())
}
