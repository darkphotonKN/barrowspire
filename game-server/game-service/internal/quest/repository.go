package quest

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
)

// Repository keeps quest state in game-service's database, in the
// quest_states table only this package reads and writes (FS-VHYYH §E R36,
// ADR-0121). The only SQL of the quest module.
type Repository struct {
	db *sqlx.DB
}

func NewRepository(db *sqlx.DB) *Repository {
	return &Repository{db: db}
}

// questRow is one quest_states row as it is read.
type questRow struct {
	CharacterID uuid.UUID     `db:"character_id"`
	QuestID     string        `db:"quest_id"`
	MemberID    uuid.UUID     `db:"member_id"`
	State       string        `db:"state"`
	Progress    pq.Int64Array `db:"progress"`
	Completion  int           `db:"completion"`
}

// Load is every quest state the character has, done ones included, in quest
// id order.
func (r *Repository) Load(ctx context.Context, characterID uuid.UUID) ([]StoredQuest, error) {
	var rows []questRow
	err := r.db.SelectContext(ctx, &rows, `
		SELECT character_id, quest_id, member_id, state, progress, completion
		FROM quest_states
		WHERE character_id = $1
		ORDER BY quest_id`, characterID)
	if err != nil {
		return nil, fmt.Errorf("load quest states of %s: %w", characterID, err)
	}

	quests := make([]StoredQuest, 0, len(rows))
	for _, row := range rows {
		progress := make([]int, len(row.Progress))
		for i, p := range row.Progress {
			progress[i] = int(p)
		}
		quests = append(quests, StoredQuest{
			CharacterID: row.CharacterID, MemberID: row.MemberID, QuestID: row.QuestID,
			State: State(row.State), Progress: progress, Completion: row.Completion,
		})
	}
	return quests, nil
}

// Accept stores quest as accepted; stored false, writing nothing, when the
// character already has a state for it, whatever that state (R20, R27).
func (r *Repository) Accept(ctx context.Context, quest StoredQuest) (bool, error) {
	progress := make(pq.Int64Array, len(quest.Progress))
	for i, p := range quest.Progress {
		progress[i] = int64(p)
	}
	result, err := r.db.ExecContext(ctx, `
		INSERT INTO quest_states (character_id, quest_id, member_id, state, progress, completion)
		VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (character_id, quest_id) DO NOTHING`,
		quest.CharacterID, quest.QuestID, quest.MemberID, string(quest.State), progress, quest.Completion)
	if err != nil {
		return false, fmt.Errorf("accept quest %s for %s: %w", quest.QuestID, quest.CharacterID, err)
	}
	return affectedOne(result)
}

// Abandon removes the character's quest when it is in progress or ready to
// turn in; removed false, changing nothing, otherwise (R22).
func (r *Repository) Abandon(ctx context.Context, characterID uuid.UUID, questID string) (bool, error) {
	result, err := r.db.ExecContext(ctx, `
		DELETE FROM quest_states
		WHERE character_id = $1 AND quest_id = $2
		  AND state IN ($3, $4)`, characterID, questID, string(StateInProgress), string(StateReady))
	if err != nil {
		return false, fmt.Errorf("abandon quest %s for %s: %w", questID, characterID, err)
	}
	return affectedOne(result)
}

// rowsAffecter is the part of sql.Result a write reads.
type rowsAffecter interface {
	RowsAffected() (int64, error)
}

func affectedOne(result rowsAffecter) (bool, error) {
	n, err := result.RowsAffected()
	if err != nil {
		return false, fmt.Errorf("rows affected: %w", err)
	}
	return n == 1, nil
}
