package game

import (
	"sync"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §B R10–R12; ADR-0122 Decision 4, 6. I-VHYYH-1.

// factRecorder is a consumer of the fact outlet that keeps what it is handed.
type factRecorder struct {
	mu    sync.Mutex
	facts []facts.Fact
}

func (r *factRecorder) ConsumeFact(fact facts.Fact) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.facts = append(r.facts, fact)
}

func (r *factRecorder) got() []facts.Fact {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]facts.Fact(nil), r.facts...)
}

// recordFacts has the world publish to an outlet a recorder listens on.
func recordFacts(s *Session) *factRecorder {
	outlet := facts.NewOutlet()
	recorder := &factRecorder{}
	outlet.Subscribe(recorder)
	s.UseFacts(outlet)
	return recorder
}

// creditedTo is who each fact was credited to, member and character.
func creditedTo(got []facts.Fact) map[uuid.UUID]uuid.UUID {
	credited := make(map[uuid.UUID]uuid.UUID, len(got))
	for _, fact := range got {
		credited[fact.MemberID] = fact.CharacterID
	}
	return credited
}

var (
	runWren   = types.CharacterInPlay{ID: uuid.New(), Name: "Wren", Class: "warrior"}
	runKaelen = types.CharacterInPlay{ID: uuid.New(), Name: "Kaelen", Class: "mage"}
	runIlsa   = types.CharacterInPlay{ID: uuid.New(), Name: "Ilsa", Class: "archer"}
)

// In a run, a kill is credited to every delver in play, the killer no more
// than the rest; a delver dead, escaped or left behind is credited nothing.
// R12, stories 32–33.
func TestKillFacts_Run_EveryDelverInPlayGetsOneFact(t *testing.T) {
	tests := []struct {
		name    string
		resolve func(m member)
	}{
		{"dead", func(m member) { m.body.health.CurrentHealth = 0 }},
		{"escaped", func(m member) { m.body.player.Escape = true }},
		{"left behind", func(m member) { m.body.health.CurrentHealth = 0; m.body.player.LeftBehind = true }},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := unstartedRun(t)
			recorder := recordFacts(s)
			killer := seatMember(t, s, runWren)
			beside := seatMember(t, s, runKaelen)
			out := seatMember(t, s, runIlsa)
			tt.resolve(out)

			s.publishKills([]systems.KillRecord{ghoulKilledBy(killer.id)})

			got := recorder.got()
			require.Len(t, got, 2)
			assert.Equal(t, map[uuid.UUID]uuid.UUID{
				killer.id: runWren.ID,
				beside.id: runKaelen.ID,
			}, creditedTo(got), "each fact names the member and their character in play")
			for _, fact := range got {
				assert.Equal(t, facts.KindMonsterKilled, fact.Kind)
				assert.Equal(t, 1, fact.Count)
			}
		})
	}
}

// In a field, the killer alone is credited, fallen or not; a killer with no
// body here (they left before their projectile landed) is credited nothing.
// R12, after FS-X2F2H §Requirements 30.
func TestKillFacts_Field_OnlyTheKillerGetsAFact(t *testing.T) {
	t.Run("standing", func(t *testing.T) {
		field := builtField(t)
		recorder := recordFacts(field)
		killer := visitor(t, field, fieldWren)
		visitor(t, field, fieldKael)

		field.publishKills([]systems.KillRecord{boarKilledBy(killer, 2, false)})

		got := recorder.got()
		require.Len(t, got, 1)
		assert.Equal(t, killer, got[0].MemberID)
		assert.Equal(t, fieldWren.ID, got[0].CharacterID)
		assert.Equal(t, facts.KindMonsterKilled, got[0].Kind)
	})

	t.Run("fallen", func(t *testing.T) {
		field := builtField(t)
		recorder := recordFacts(field)
		killer := visitor(t, field, fieldWren)
		setHealth(t, delverEntity(t, field, killer), 0)

		field.publishKills([]systems.KillRecord{boarKilledBy(killer, 1, false)})

		assert.Len(t, recorder.got(), 1)
	})

	t.Run("left the field", func(t *testing.T) {
		field := builtField(t)
		recorder := recordFacts(field)
		killer := visitor(t, field, fieldWren)
		visitor(t, field, fieldKael)
		_, ended := field.EndVisit(killer)
		require.True(t, ended)

		field.publishKills([]systems.KillRecord{boarKilledBy(killer, 1, false)})

		assert.Empty(t, recorder.got())
	})
}

// A kill with no player killer, or one a hired ally made, is credited to no
// one, in a run or a field. R12, after FS-4EC7Z §C R11.
func TestKillFacts_NoPlayerKillerOrByAlly_PublishesNothing(t *testing.T) {
	byAlly := func(killer uuid.UUID) systems.KillRecord {
		record := ghoulKilledBy(killer)
		record.ByAlly = true
		return record
	}

	t.Run("run, no player killer", func(t *testing.T) {
		s := unstartedRun(t)
		recorder := recordFacts(s)
		seatMember(t, s, runWren)

		s.publishKills([]systems.KillRecord{ghoulKilledBy(uuid.Nil)})

		assert.Empty(t, recorder.got())
	})

	t.Run("run, by a hired ally", func(t *testing.T) {
		s := unstartedRun(t)
		recorder := recordFacts(s)
		hirer := seatMember(t, s, runWren)
		seatMember(t, s, runKaelen)

		s.publishKills([]systems.KillRecord{byAlly(hirer.id)})

		assert.Empty(t, recorder.got())
	})

	t.Run("field, no player killer", func(t *testing.T) {
		field := builtField(t)
		recorder := recordFacts(field)
		visitor(t, field, fieldWren)

		field.publishKills([]systems.KillRecord{boarKilledBy(uuid.Nil, 1, false)})

		assert.Empty(t, recorder.got())
	})

	t.Run("field, by a hired ally", func(t *testing.T) {
		field := builtField(t)
		recorder := recordFacts(field)
		hirer := visitor(t, field, fieldWren)

		field.publishKills([]systems.KillRecord{byAlly(hirer)})

		assert.Empty(t, recorder.got())
	})
}

// The fact's attributes are the kill record's: its archetype and its four
// flags; and a run's kill, on any floor, a boss's too, is in the Spire, on
// the floor it died on. R11.
func TestKillFacts_AttributesMatchTheKillRecord(t *testing.T) {
	tests := []struct {
		name   string
		record systems.KillRecord
		want   map[string]string
	}{
		{
			"a ghoul",
			systems.KillRecord{Archetype: components.MonsterArchetypeGhoul, Level: 1, Floor: 1},
			map[string]string{"monster": "ghoul", "elite": "false", "boss": "false", "champion": "false", "top_boss": "false", "place": "spire", "floor": "1"},
		},
		{
			"an elite troll",
			systems.KillRecord{Archetype: components.MonsterArchetypeTroll, Level: 3, Elite: true, Floor: 3},
			map[string]string{"monster": "troll", "elite": "true", "boss": "false", "champion": "false", "top_boss": "false", "place": "spire", "floor": "3"},
		},
		{
			"the top floor's champion, the run's top boss",
			systems.KillRecord{Archetype: components.MonsterArchetypeBloodDemon, Level: 9, Boss: true, Champion: true, TopBoss: true, Floor: 10},
			map[string]string{"monster": "blood_demon", "elite": "false", "boss": "true", "champion": "true", "top_boss": "true", "place": "spire", "floor": "10"},
		},
		{
			// credit is who, not how much: a kill worth no experience still
			// happened
			"an archetype worth no experience",
			systems.KillRecord{Archetype: "wisp", Level: 4, Floor: 2},
			map[string]string{"monster": "wisp", "elite": "false", "boss": "false", "champion": "false", "top_boss": "false", "place": "spire", "floor": "2"},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := unstartedRun(t)
			recorder := recordFacts(s)
			m := seatMember(t, s, runWren)
			tt.record.KillerMemberID = m.id

			s.publishKills([]systems.KillRecord{tt.record})

			got := recorder.got()
			require.Len(t, got, 1)
			assert.Equal(t, tt.want, got[0].Attributes)
		})
	}
}

// A field's kill is in that field: the fact names the field's id as its place,
// never the Spire, and no floor. R11 (owner, 2026-12-11, at the browser
// check).
func TestKillFacts_Field_PlaceIsTheFieldsID(t *testing.T) {
	field := builtField(t)
	recorder := recordFacts(field)
	killer := visitor(t, field, fieldWren)

	field.publishKills([]systems.KillRecord{boarKilledBy(killer, 2, false)})

	got := recorder.got()
	require.Len(t, got, 1)
	assert.Equal(t, string(FieldGentleMeadows), got[0].Attributes[facts.AttrPlace])
	assert.Equal(t, "boar", got[0].Attributes[facts.AttrMonster])
	assert.NotContains(t, got[0].Attributes, facts.AttrFloor)
}

// A world with no outlet publishes nothing and its other kill consumers are
// untouched. ADR-0122 Consequences.
func TestKillFacts_NoOutlet_KillStillAwardsExperience(t *testing.T) {
	s := unstartedRun(t)
	m := seatMember(t, s, runWren)

	assert.NotPanics(t, func() { s.publishKills([]systems.KillRecord{ghoulKilledBy(m.id)}) })
	assert.Equal(t, 10, m.body.stats.Experience)
}

// The consumer is called on the world's own loop: the fact is in hand by the
// time the tick's kills are published. ADR-0122 Decision 6.
func TestKillFacts_ConsumerRunsOnTheWorldsLoop(t *testing.T) {
	s := unstartedRun(t)
	outlet := facts.NewOutlet()
	var consumed int
	outlet.Subscribe(facts.SubscriberFunc(func(facts.Fact) { consumed++ }))
	s.UseFacts(outlet)
	m := seatMember(t, s, runWren)

	s.publishKills([]systems.KillRecord{ghoulKilledBy(m.id)})

	assert.Equal(t, 1, consumed)
}
