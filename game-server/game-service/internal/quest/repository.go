package quest

import (
	"context"
	"errors"
	"fmt"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	commonoutbox "github.com/darkphotonKN/barrowspire-server/common/outbox"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
)

// Repository keeps quest state in game-service's database, in the
// quest_states and quest_owed_rewards tables only this package reads and
// writes (FS-VHYYH §E R36, ADR-0121), and writes the letter requests for
// owed gold to game-service's outbox, in the transaction that marks the gold
// mailed (ADR-0124). The only SQL of the quest module.
type Repository struct {
	db     *sqlx.DB
	outbox outboxWriter
}

// outboxWriter records an event in the outbox inside a caller's transaction.
type outboxWriter interface {
	CreateOutboxTx(ctx context.Context, tx *sqlx.Tx, params commonoutbox.OutboxParams) error
}

// NewRepository is the quest repository over db, writing its letter
// requests to the outbox in the same database, which game-service's outbox
// worker relays.
func NewRepository(db *sqlx.DB) *Repository {
	return &Repository{db: db, outbox: commonoutbox.NewRepo(db)}
}

// questRow is one quest_states row as it is read.
type questRow struct {
	CharacterID uuid.UUID     `db:"character_id"`
	QuestID     string        `db:"quest_id"`
	MemberID    uuid.UUID     `db:"member_id"`
	State       string        `db:"state"`
	Progress    pq.Int64Array `db:"progress"`
	Completion  int           `db:"completion"`
	Acceptance  uuid.UUID     `db:"acceptance_id"`
	Attempted   bool          `db:"reward_attempted"`
}

// Load is every quest state the character has, done ones included, in quest
// id order.
func (r *Repository) Load(ctx context.Context, characterID uuid.UUID) ([]StoredQuest, error) {
	var rows []questRow
	err := r.db.SelectContext(ctx, &rows, `
		SELECT character_id, quest_id, member_id, state, progress, completion, acceptance_id,
			reward_attempted_at IS NOT NULL AS reward_attempted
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
			AcceptanceID: row.Acceptance, RewardAttempted: row.Attempted,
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
		INSERT INTO quest_states (character_id, quest_id, member_id, state, progress, completion, acceptance_id)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		ON CONFLICT (character_id, quest_id) DO NOTHING`,
		quest.CharacterID, quest.QuestID, quest.MemberID, string(quest.State), progress, quest.Completion, quest.AcceptanceID)
	if err != nil {
		return false, fmt.Errorf("accept quest %s for %s: %w", quest.QuestID, quest.CharacterID, err)
	}
	return affectedOne(result)
}

/**
* AcceptAgain turns the character's done row of a board quest into quest, a
* fresh instance, in one conditional write (FS-S7HGK §C R11, ADR-0127
* Decision 3): its state, progress, completion number and acceptance id are
* quest's, it is accepted now, and no reward of it has been attempted
* (ADR-0129). It applies only while the row is still
* done under completion number doneUnder, the one the tracker read; stored
* false, writing nothing, otherwise. Two accepts racing for one done row, on
* two pods, are serialised by the row's lock: the second finds it no longer
* done and writes nothing. The earlier completion's owed-reward rows stay
* under their own completion number.
**/
func (r *Repository) AcceptAgain(ctx context.Context, quest StoredQuest, doneUnder int) (bool, error) {
	progress := make(pq.Int64Array, len(quest.Progress))
	for i, p := range quest.Progress {
		progress[i] = int64(p)
	}
	result, err := r.db.ExecContext(ctx, `
		UPDATE quest_states
		SET member_id = $3, state = $4, progress = $5, completion = $6, acceptance_id = $7,
			accepted_at = CURRENT_TIMESTAMP, reward_attempted_at = NULL, updated_at = CURRENT_TIMESTAMP
		WHERE character_id = $1 AND quest_id = $2 AND state = $8 AND completion = $9`,
		quest.CharacterID, quest.QuestID, quest.MemberID, string(quest.State), progress, quest.Completion, quest.AcceptanceID,
		string(StateDone), doneUnder)
	if err != nil {
		return false, fmt.Errorf("accept quest %s again over completion %d for %s: %w", quest.QuestID, doneUnder, quest.CharacterID, err)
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

/**
* Save writes the character's progress of each quest (R34, R35). Each
* objective's stored progress becomes the higher of the stored and the saved,
* and the stored state moves from in progress to ready to turn in when the
* saved one is ready, never back: a save from a stale tracker, on this pod or
* another, changes nothing a newer one wrote. Only rows that exist under the
* acceptance the progress was counted for are touched, so a quest abandoned
* meanwhile stays abandoned, and one accepted again stays where its new
* acceptance is.
**/
func (r *Repository) Save(ctx context.Context, characterID uuid.UUID, quests []SavedProgress) error {
	for _, quest := range quests {
		progress := make(pq.Int64Array, len(quest.Progress))
		for i, p := range quest.Progress {
			progress[i] = int64(p)
		}
		_, err := r.db.ExecContext(ctx, `
			UPDATE quest_states
			SET progress = ARRAY(
					SELECT GREATEST(COALESCE(merged.stored, 0), COALESCE(merged.saved, 0))
					FROM unnest(quest_states.progress, $3::INTEGER[]) WITH ORDINALITY AS merged(stored, saved, objective)
					ORDER BY merged.objective),
				state = CASE
					WHEN $4::BOOLEAN AND quest_states.state = $5::VARCHAR THEN $6::VARCHAR
					ELSE quest_states.state
				END,
				updated_at = CURRENT_TIMESTAMP
			WHERE character_id = $1 AND quest_id = $2 AND acceptance_id = $7`,
			characterID, quest.QuestID, progress,
			quest.State == StateReady, string(StateInProgress), string(StateReady), quest.AcceptanceID)
		if err != nil {
			return fmt.Errorf("save quest %s for %s: %w", quest.QuestID, characterID, err)
		}
	}
	return nil
}

/**
* BeginPayout moves the completion's quest from ready to turn in to paying
* out, storing owed as its owed rewards, in one transaction (R41); to done,
* storing nothing, when nothing is owed. began false, writing nothing, when
* the quest is not stored ready to turn in under that completion number: a
* turn-in repeated, or racing one on another pod, never stores its rewards
* twice.
**/
func (r *Repository) BeginPayout(ctx context.Context, c Completion, owed []OwedReward) (bool, error) {
	next := StatePayingOut
	if len(owed) == 0 {
		next = StateDone
	}
	var began bool
	err := r.inTx(ctx, func(tx *sqlx.Tx) error {
		result, err := tx.ExecContext(ctx, `
			UPDATE quest_states
			SET state = $4, updated_at = CURRENT_TIMESTAMP
			WHERE character_id = $1 AND quest_id = $2 AND completion = $3 AND state = $5`,
			c.CharacterID, c.QuestID, c.Number, string(next), string(StateReady))
		if err != nil {
			return err
		}
		if began, err = affectedOne(result); err != nil || !began {
			return err
		}
		for _, reward := range owed {
			if _, err := tx.ExecContext(ctx, `
				INSERT INTO quest_owed_rewards (character_id, quest_id, completion, kind, amount)
				VALUES ($1, $2, $3, $4, $5)`,
				c.CharacterID, c.QuestID, c.Number, string(reward.Kind), reward.Amount); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return false, fmt.Errorf("begin paying out quest %s completion %d for %s: %w", c.QuestID, c.Number, c.CharacterID, err)
	}
	return began, nil
}

/**
* SettleReward records the completion's owed reward of kind as landed or given
* up, and, when none of the completion's rewards is left owed, moves its quest
* from paying out to done, in one transaction (R43). A reward already settled
* stays as it was. done reports whether the quest is done after.
*
* The quest's row is locked first, so two settles of one completion, on two
* pods, run one after the other: the later always sees the earlier's reward
* settled, and the last one settled always finds nothing owed.
**/
func (r *Repository) SettleReward(ctx context.Context, c Completion, kind RewardKind, outcome RewardOutcome) (bool, error) {
	var state string
	err := r.inTx(ctx, func(tx *sqlx.Tx) error {
		if err := tx.GetContext(ctx, &state, `
			SELECT state FROM quest_states
			WHERE character_id = $1 AND quest_id = $2
			FOR UPDATE`, c.CharacterID, c.QuestID); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `
			UPDATE quest_owed_rewards
			SET status = $5, updated_at = CURRENT_TIMESTAMP
			WHERE character_id = $1 AND quest_id = $2 AND completion = $3 AND kind = $4 AND status = 'owed'`,
			c.CharacterID, c.QuestID, c.Number, string(kind), string(outcome)); err != nil {
			return err
		}
		after, err := finishIfNothingOwed(ctx, tx, c)
		state = after
		return err
	})
	if err != nil {
		return false, fmt.Errorf("settle %s of quest %s completion %d for %s as %s: %w", kind, c.QuestID, c.Number, c.CharacterID, outcome, err)
	}
	return State(state) == StateDone, nil
}

/**
* MailGold marks the completion's owed gold mailed and writes letter to the
* outbox as a mail.letter.requested under its own id, in one transaction
* (ADR-0124); when none of the completion's rewards is left owed, the quest
* moves from paying out to done in it too. mailed false, writing nothing,
* when the gold is not owed: landed, given up, mailed already, or a quest of
* another completion. done reports whether the quest is done after.
*
* The quest's row is locked first, as SettleReward locks it, so a mail and a
* settle of one completion run one after the other.
**/
func (r *Repository) MailGold(ctx context.Context, c Completion, letter MailboxLetterRequest) (mailed, done bool, err error) {
	err = r.inTx(ctx, func(tx *sqlx.Tx) error {
		var state string
		if err := tx.GetContext(ctx, &state, `
			SELECT state FROM quest_states
			WHERE character_id = $1 AND quest_id = $2
			FOR UPDATE`, c.CharacterID, c.QuestID); err != nil {
			return err
		}
		result, err := tx.ExecContext(ctx, `
			UPDATE quest_owed_rewards
			SET status = 'mailed', updated_at = CURRENT_TIMESTAMP
			WHERE character_id = $1 AND quest_id = $2 AND completion = $3 AND kind = $4 AND status = 'owed'`,
			c.CharacterID, c.QuestID, c.Number, string(RewardGold))
		if err != nil {
			return err
		}
		if mailed, err = affectedOne(result); err != nil || !mailed {
			return err
		}
		if err := r.outbox.CreateOutboxTx(ctx, tx, commonoutbox.OutboxParams{
			ID:         letter.ID,
			RoutingKey: commonconstants.MailLetterRequestedEvent,
			Exchange:   commonconstants.MailboxEventsExchange,
			Payload:    letter.Payload,
		}); err != nil {
			return err
		}
		after, err := finishIfNothingOwed(ctx, tx, c)
		done = State(after) == StateDone
		return err
	})
	if err != nil {
		return false, false, fmt.Errorf("mail the gold of quest %s completion %d for %s: %w", c.QuestID, c.Number, c.CharacterID, err)
	}
	return mailed, done, nil
}

// WithdrawInProgress deletes the completion's quest, a board quest whose
// period has ended, while it is in progress under that completion number
// (FS-S7HGK §Change X9, X11): its progress, and so its quest items, go with
// it. withdrawn false, changing nothing, when the row has moved: made ready,
// abandoned, or taken again.
func (r *Repository) WithdrawInProgress(ctx context.Context, c Completion) (bool, error) {
	result, err := r.db.ExecContext(ctx, `
		DELETE FROM quest_states
		WHERE character_id = $1 AND quest_id = $2 AND completion = $3 AND state = $4`,
		c.CharacterID, c.QuestID, c.Number, string(StateInProgress))
	if err != nil {
		return false, fmt.Errorf("withdraw quest %s completion %d in progress for %s: %w", c.QuestID, c.Number, c.CharacterID, err)
	}
	return affectedOne(result)
}

/**
* MarkRewardAttempted marks the completion's quest as one whose reward a
* turn-in is about to call for, while it is ready to turn in under that
* completion number (ADR-0129); a mark already there is kept. marked false,
* writing nothing, when the row has moved: withdrawn, paying out, abandoned,
* or taken again. A turn-in calls no service before it is marked.
*
* The update takes the row's lock, as WithdrawReady's delete does: of a mark
* and a withdrawal racing for one ready row, on two pods, exactly one applies.
**/
func (r *Repository) MarkRewardAttempted(ctx context.Context, c Completion) (bool, error) {
	result, err := r.db.ExecContext(ctx, `
		UPDATE quest_states
		SET reward_attempted_at = COALESCE(reward_attempted_at, CURRENT_TIMESTAMP), updated_at = CURRENT_TIMESTAMP
		WHERE character_id = $1 AND quest_id = $2 AND completion = $3 AND state = $4`,
		c.CharacterID, c.QuestID, c.Number, string(StateReady))
	if err != nil {
		return false, fmt.Errorf("mark the reward of quest %s completion %d attempted for %s: %w", c.QuestID, c.Number, c.CharacterID, err)
	}
	return affectedOne(result)
}

/**
* WithdrawReady deletes the completion's quest, a board quest whose period
* has ended, while it is ready to turn in under that completion number and
* no turn-in has attempted its reward, and writes letter, its whole reward,
* to the outbox as a mail.letter.requested under the letter's own id, in one
* transaction (FS-S7HGK §Change X9, X11; ADR-0128 Decision 3, ADR-0129). A
* nil letter, a quest with nothing to enclose, deletes alone. withdrawn
* false, writing nothing, when the row has moved: a turn-in marked it or
* began and it is paying out, abandoned, or taken again.
*
* The delete takes the row's lock, as BeginPayout's and MarkRewardAttempted's
* updates do, and each re-reads the row once the other commits: of a
* withdrawal and a turn-in racing for one ready row, on two pods, exactly one
* applies. Its earlier
* completions' owed-reward rows go with the row (ON DELETE CASCADE), as an
* abandon's do.
**/
func (r *Repository) WithdrawReady(ctx context.Context, c Completion, letter *MailboxLetterRequest) (withdrawn bool, err error) {
	err = r.inTx(ctx, func(tx *sqlx.Tx) error {
		result, err := tx.ExecContext(ctx, `
			DELETE FROM quest_states
			WHERE character_id = $1 AND quest_id = $2 AND completion = $3 AND state = $4
			  AND reward_attempted_at IS NULL`,
			c.CharacterID, c.QuestID, c.Number, string(StateReady))
		if err != nil {
			return err
		}
		if withdrawn, err = affectedOne(result); err != nil || !withdrawn || letter == nil {
			return err
		}
		return r.outbox.CreateOutboxTx(ctx, tx, commonoutbox.OutboxParams{
			ID:         letter.ID,
			RoutingKey: commonconstants.MailLetterRequestedEvent,
			Exchange:   commonconstants.MailboxEventsExchange,
			Payload:    letter.Payload,
		})
	})
	if err != nil {
		return false, fmt.Errorf("withdraw quest %s completion %d ready for %s: %w", c.QuestID, c.Number, c.CharacterID, err)
	}
	return withdrawn, nil
}

// finishIfNothingOwed moves the completion's quest from paying out to done
// when none of its rewards is left owed (landed, given up and mailed are all
// settled), in tx, and answers the quest's state after. Only the row stored
// under that completion number moves: a board quest taken again since is
// another instance, with rewards of its own (FS-S7HGK §C R11).
func finishIfNothingOwed(ctx context.Context, tx *sqlx.Tx, c Completion) (string, error) {
	var state string
	err := tx.GetContext(ctx, &state, `
		UPDATE quest_states
		SET state = CASE
				WHEN state = $4::VARCHAR AND completion = $3 AND NOT EXISTS (
					SELECT 1 FROM quest_owed_rewards owed
					WHERE owed.character_id = $1 AND owed.quest_id = $2 AND owed.completion = $3
					  AND owed.status = 'owed')
				THEN $5::VARCHAR
				ELSE state
			END,
			updated_at = CURRENT_TIMESTAMP
		WHERE character_id = $1 AND quest_id = $2
		RETURNING state`,
		c.CharacterID, c.QuestID, c.Number, string(StatePayingOut), string(StateDone))
	return state, err
}

// inTx runs do in one transaction, committed when it answers nil and rolled
// back otherwise.
func (r *Repository) inTx(ctx context.Context, do func(tx *sqlx.Tx) error) error {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin: %w", err)
	}
	if err := do(tx); err != nil {
		return errors.Join(err, tx.Rollback())
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit: %w", err)
	}
	return nil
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

// owedRewardRow is one owed reward as OwedRewards reads it.
type owedRewardRow struct {
	QuestID    string `db:"quest_id"`
	Completion int    `db:"completion"`
	Kind       string `db:"kind"`
	Amount     int64  `db:"amount"`
}

/**
* OwedRewards is every reward still owed of each of the character's quests
* paying out, under the completion stored with its quest, in quest id order
* and, within one, kind order (R45). A reward landed or given up is not owed;
* a quest done, or of another completion, owes nothing.
**/
func (r *Repository) OwedRewards(ctx context.Context, characterID uuid.UUID) ([]OwedQuest, error) {
	var rows []owedRewardRow
	err := r.db.SelectContext(ctx, &rows, `
		SELECT owed.quest_id, owed.completion, owed.kind, owed.amount
		FROM quest_owed_rewards owed
		JOIN quest_states quest
		  ON quest.character_id = owed.character_id AND quest.quest_id = owed.quest_id
		 AND quest.completion = owed.completion
		WHERE owed.character_id = $1 AND owed.status = 'owed' AND quest.state = $2
		ORDER BY owed.quest_id, owed.completion, owed.kind`, characterID, string(StatePayingOut))
	if err != nil {
		return nil, fmt.Errorf("read owed quest rewards of %s: %w", characterID, err)
	}

	var quests []OwedQuest
	for _, row := range rows {
		c := Completion{CharacterID: characterID, QuestID: row.QuestID, Number: row.Completion}
		if n := len(quests); n == 0 || quests[n-1].Completion != c {
			quests = append(quests, OwedQuest{Completion: c})
		}
		last := &quests[len(quests)-1]
		last.Rewards = append(last.Rewards, OwedReward{Kind: RewardKind(row.Kind), Amount: row.Amount})
	}
	return quests, nil
}
