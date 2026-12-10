package character

import (
	"context"
	"errors"
	"fmt"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	commonhelpers "github.com/darkphotonKN/barrowspire-server/common/utils"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
)

type repository struct {
	db *sqlx.DB
}

func NewRepository(db *sqlx.DB) *repository {
	return &repository{db: db}
}

// wrapDBErr is the repo boundary translation point: it delegates to the shared
// WrapDBErr helper, which converts infrastructure errors into domain sentinels
// (unique violation -> ErrDuplicateResource, no rows -> ErrNotFound) and wraps
// anything else with the repo name + operation for context.
func wrapDBErr(op string, err error) error {
	return commonhelpers.WrapDBErr("character repo", op, err)
}

// characterColumns reads a character row as c joined to its race row as r, so
// every read carries the race bonus (FS-KHVYR R13). The aliases fill the
// nested Appearance and RaceBonus. Use it with characterFrom, or over a CTE
// aliased c that returns a characters row.
const characterColumns = `c.id, c.player_id, c.class_id, c.name, c.level, c.exp, c.created_at, c.updated_at, c.deleted_at,
	c.race_id, c.gender,
	c.hairstyle AS "appearance.hairstyle", c.hair_colour AS "appearance.hair_colour", c.skin_shade AS "appearance.skin_shade",
	r.strength_bonus AS "race_bonus.strength", r.agility_bonus AS "race_bonus.agility",
	r.intelligence_bonus AS "race_bonus.intelligence", r.vitality_bonus AS "race_bonus.vitality"`

// joinRace joins a character row aliased c to its race row as r.
const joinRace = `JOIN races r ON r.id = c.race_id`

// characterFrom is a character row with its race row.
const characterFrom = `characters c ` + joinRace

// raceFKey is the foreign key from characters.race_id to races (migration
// 000007).
const raceFKey = "characters_race_id_fkey"

// foreignKeyViolation is Postgres's SQLSTATE for a foreign-key violation.
const foreignKeyViolation = "23503"

// Create inserts a live character with its race, gender and appearance; level,
// experience and timestamps take the column defaults (level 1, 0 XP). A live
// name taken in any case is ErrDuplicateResource (idx_characters_name on
// lower(name)); a race no row has is ErrUnknownRace (the races foreign key).
func (r *repository) Create(ctx context.Context, c *Character) (*Character, error) {
	query := `
		WITH c AS (
			INSERT INTO characters (id, player_id, class_id, name, race_id, gender, hairstyle, hair_colour, skin_shade)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
			RETURNING *
		)
		SELECT ` + characterColumns + `
		FROM c ` + joinRace

	var created Character
	err := r.db.QueryRowxContext(ctx, query,
		c.ID, c.PlayerID, c.ClassID, c.Name,
		c.RaceID, c.Gender, c.Appearance.Hairstyle, c.Appearance.HairColour, c.Appearance.SkinShade,
	).StructScan(&created)
	if isRaceFKeyViolation(err) {
		return nil, fmt.Errorf("create character race %q: %w", c.RaceID, ErrUnknownRace)
	}
	if err != nil {
		return nil, wrapDBErr("create character", err)
	}
	// a new character holds no ranks
	created.PassiveRanks = passivetree.Ranks{}
	return &created, nil
}

// ListByPlayer returns the member's live characters, oldest first, each with
// its held passive ranks. The ranks of every listed character are one query.
func (r *repository) ListByPlayer(ctx context.Context, playerID uuid.UUID) ([]*Character, error) {
	query := `
		SELECT ` + characterColumns + `
		FROM ` + characterFrom + `
		WHERE c.player_id = $1 AND c.deleted_at IS NULL
		ORDER BY c.created_at, c.id`

	characters := []*Character{}
	if err := r.db.SelectContext(ctx, &characters, query, playerID); err != nil {
		return nil, wrapDBErr("list characters by player", err)
	}
	if len(characters) == 0 {
		return characters, nil
	}

	ranksQuery := `
		SELECT pr.character_id, pr.node_id, pr.rank
		FROM passive_ranks pr
		JOIN characters c ON c.id = pr.character_id
		WHERE c.player_id = $1 AND c.deleted_at IS NULL`
	rows := []passiveRank{}
	if err := r.db.SelectContext(ctx, &rows, ranksQuery, playerID); err != nil {
		return nil, wrapDBErr("list passive ranks by player", err)
	}
	byCharacter := make(map[uuid.UUID]passivetree.Ranks, len(characters))
	for _, c := range characters {
		c.PassiveRanks = passivetree.Ranks{}
		byCharacter[c.ID] = c.PassiveRanks
	}
	for _, row := range rows {
		// a character created between the two reads is not listed; skip its rows
		if ranks, ok := byCharacter[row.CharacterID]; ok {
			ranks[row.NodeID] = row.Rank
		}
	}
	return characters, nil
}

// GetByPlayer reads one of the member's live characters with its held passive
// ranks. Another member's, a deleted, and an unknown character are all
// ErrNotFound.
func (r *repository) GetByPlayer(ctx context.Context, playerID, id uuid.UUID) (*Character, error) {
	query := `
		SELECT ` + characterColumns + `
		FROM ` + characterFrom + `
		WHERE c.id = $1 AND c.player_id = $2 AND c.deleted_at IS NULL`

	var c Character
	if err := r.db.GetContext(ctx, &c, query, id, playerID); err != nil {
		return nil, wrapDBErr("get character by player", err)
	}
	ranks, err := passiveRanksOf(ctx, r.db, c.ID)
	if err != nil {
		return nil, err
	}
	c.PassiveRanks = ranks
	return &c, nil
}

// SoftDelete marks one of the member's live characters deleted. Another
// member's, an already-deleted, and an unknown character are all ErrNotFound.
func (r *repository) SoftDelete(ctx context.Context, playerID, id uuid.UUID) error {
	query := `
		UPDATE characters
		SET deleted_at = NOW(), updated_at = NOW()
		WHERE id = $1 AND player_id = $2 AND deleted_at IS NULL`

	res, err := r.db.ExecContext(ctx, query, id, playerID)
	if err != nil {
		return wrapDBErr("soft delete character", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return wrapDBErr("soft delete character rows affected", err)
	}
	if n == 0 {
		return fmt.Errorf("soft delete character %s: %w", id, commonconstants.ErrNotFound)
	}
	return nil
}

// ApplyKeyedExperienceGrant records a keyed grant and applies it to the
// member's live character in one transaction (FS-VHYYH §F R42). The character
// row is locked first, with the lock the run grant and the passive spend
// take, so every experience grant of one character serialises; then the grant
// is recorded under its (character_id, grant_key) key, and only a newly
// recorded grant runs apply and writes the level and experience back. A known
// key writes nothing and answers Applied false with the level and experience
// read under the lock.
//
// A character that is not the member's live one is ErrNotFound, with nothing
// recorded or changed, whether or not the key is known.
func (r *repository) ApplyKeyedExperienceGrant(ctx context.Context, grant KeyedExperienceGrant, apply func(*Character)) (*KeyedExperienceResult, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, wrapDBErr("begin keyed experience grant", err)
	}
	// a no-op once committed
	defer func() { _ = tx.Rollback() }()

	var c Character
	lockQuery := `
		SELECT ` + characterColumns + `
		FROM ` + characterFrom + `
		WHERE c.id = $1 AND c.player_id = $2 AND c.deleted_at IS NULL
		FOR UPDATE OF c`
	if err := tx.GetContext(ctx, &c, lockQuery, grant.CharacterID, grant.MemberID); err != nil {
		return nil, wrapDBErr("lock character for keyed experience grant", err)
	}

	recordQuery := `
		INSERT INTO keyed_experience_grants (character_id, grant_key, amount)
		VALUES ($1, $2, $3)
		ON CONFLICT (character_id, grant_key) DO NOTHING`
	res, err := tx.ExecContext(ctx, recordQuery, grant.CharacterID, grant.Key, grant.Amount)
	if err != nil {
		return nil, wrapDBErr("record keyed experience grant", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return nil, wrapDBErr("record keyed experience grant rows affected", err)
	}
	if n == 0 {
		// a known key: nothing added, what the character holds now answered
		return &KeyedExperienceResult{Applied: false, Level: c.Level, Exp: c.Exp}, nil
	}

	apply(&c)

	updateQuery := `
		UPDATE characters
		SET level = $2, exp = $3, updated_at = NOW()
		WHERE id = $1
		RETURNING level, exp`
	var after struct {
		Level int32 `db:"level"`
		Exp   int64 `db:"exp"`
	}
	if err := tx.QueryRowxContext(ctx, updateQuery, c.ID, c.Level, c.Exp).StructScan(&after); err != nil {
		return nil, wrapDBErr("apply keyed experience grant", err)
	}

	if err := tx.Commit(); err != nil {
		return nil, wrapDBErr("commit keyed experience grant", err)
	}
	return &KeyedExperienceResult{Applied: true, Level: after.Level, Exp: after.Exp}, nil
}

// ApplyExperienceGrant records the grant and applies it to the member's live
// character in one transaction. The character row is locked first, so grants
// for one character serialise; then the grant is recorded under its
// (session_id, character_id) key, and only a newly recorded grant runs apply
// and writes the character's level and experience back.
//
// A character that is not the member's live one is ErrNotFound and a grant
// already recorded is ErrAlreadyProcessed; neither records or changes anything.
func (r *repository) ApplyExperienceGrant(ctx context.Context, grant ExperienceGrant, apply func(*Character)) (*Character, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, wrapDBErr("begin experience grant", err)
	}
	// a no-op once committed
	defer func() { _ = tx.Rollback() }()

	var c Character
	lockQuery := `
		SELECT ` + characterColumns + `
		FROM ` + characterFrom + `
		WHERE c.id = $1 AND c.player_id = $2 AND c.deleted_at IS NULL
		FOR UPDATE OF c`
	if err := tx.GetContext(ctx, &c, lockQuery, grant.CharacterID, grant.MemberID); err != nil {
		return nil, wrapDBErr("lock character for experience grant", err)
	}

	recordQuery := `
		INSERT INTO experience_grants (session_id, character_id, amount)
		VALUES ($1, $2, $3)
		ON CONFLICT (session_id, character_id) DO NOTHING`
	res, err := tx.ExecContext(ctx, recordQuery, grant.SessionID, grant.CharacterID, grant.Amount)
	if err != nil {
		return nil, wrapDBErr("record experience grant", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return nil, wrapDBErr("record experience grant rows affected", err)
	}
	if n == 0 {
		return nil, fmt.Errorf("experience grant %s/%s: %w", grant.SessionID, grant.CharacterID, commonconstants.ErrAlreadyProcessed)
	}

	apply(&c)

	updateQuery := `
		WITH c AS (
			UPDATE characters
			SET level = $2, exp = $3, updated_at = NOW()
			WHERE id = $1
			RETURNING *
		)
		SELECT ` + characterColumns + `
		FROM c ` + joinRace
	var updated Character
	if err := tx.QueryRowxContext(ctx, updateQuery, c.ID, c.Level, c.Exp).StructScan(&updated); err != nil {
		return nil, wrapDBErr("apply experience grant", err)
	}

	if err := tx.Commit(); err != nil {
		return nil, wrapDBErr("commit experience grant", err)
	}
	return &updated, nil
}

// SpendPassivePoint decides and writes one passive spend in one transaction.
// The member's live character row is locked first, so spends of one character
// serialise (FS-8RZ51 R13); its ranks are read after the lock, so decide sees
// every spend committed before it. Only when decide answers true is the
// spend's rank written. decide's error comes back as is, and the transaction
// rolls back with nothing written.
func (r *repository) SpendPassivePoint(ctx context.Context, spend PassiveSpend, decide func(*Character) (bool, error)) (*Character, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, wrapDBErr("begin passive spend", err)
	}
	// a no-op once committed
	defer func() { _ = tx.Rollback() }()

	var c Character
	lockQuery := `
		SELECT ` + characterColumns + `
		FROM ` + characterFrom + `
		WHERE c.id = $1 AND c.player_id = $2 AND c.deleted_at IS NULL
		FOR UPDATE OF c`
	if err := tx.GetContext(ctx, &c, lockQuery, spend.CharacterID, spend.MemberID); err != nil {
		return nil, wrapDBErr("lock character for passive spend", err)
	}
	ranks, err := passiveRanksOf(ctx, tx, c.ID)
	if err != nil {
		return nil, err
	}
	c.PassiveRanks = ranks

	write, err := decide(&c)
	if err != nil {
		return nil, err
	}
	if !write {
		return &c, nil
	}

	upsertQuery := `
		INSERT INTO passive_ranks (character_id, node_id, rank)
		VALUES ($1, $2, $3)
		ON CONFLICT (character_id, node_id) DO UPDATE
		SET rank = EXCLUDED.rank, updated_at = NOW()`
	if _, err := tx.ExecContext(ctx, upsertQuery, c.ID, spend.NodeID, spend.Rank); err != nil {
		return nil, wrapDBErr("write passive rank", err)
	}
	if err := tx.Commit(); err != nil {
		return nil, wrapDBErr("commit passive spend", err)
	}
	c.PassiveRanks[spend.NodeID] = spend.Rank
	return &c, nil
}

// ResetPassiveRanks resets one character's passive tree in one transaction
// (FS-8RZ51 §Change: A reset at the Confessor U4). The member's live character
// row is locked with the lock SpendPassivePoint takes, so a spend and a reset
// of one character are decided one after the other, each on what the other
// left. The reset id is recorded in passive_resets (U6), with whether ranks
// were held, and only a newly recorded id deletes every passive_ranks row of
// the character. A known id deletes nothing and answers Applied false with the
// ranks held now and the Cleared it was recorded with (U7); a reset of nothing
// is still recorded (U8).
func (r *repository) ResetPassiveRanks(ctx context.Context, reset PassiveReset) (*PassiveResetResult, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, wrapDBErr("begin passive reset", err)
	}
	// a no-op once committed
	defer func() { _ = tx.Rollback() }()

	if err := lockLiveCharacter(ctx, tx, reset.MemberID, reset.CharacterID); err != nil {
		return nil, wrapDBErr("lock character for passive reset", err)
	}
	held, err := passiveRanksOf(ctx, tx, reset.CharacterID)
	if err != nil {
		return nil, err
	}

	recordQuery := `
		INSERT INTO passive_resets (character_id, reset_id, cleared)
		VALUES ($1, $2, $3)
		ON CONFLICT (character_id, reset_id) DO NOTHING`
	res, err := tx.ExecContext(ctx, recordQuery, reset.CharacterID, reset.ResetID, len(held) > 0)
	if err != nil {
		return nil, wrapDBErr("record passive reset", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return nil, wrapDBErr("record passive reset rows affected", err)
	}
	if n == 0 {
		// a known reset id: nothing deleted, the ranks held now answered with
		// the cleared it was recorded with, so a re-send can tell a reset of
		// nothing from one that cleared ranks (U7, amended 2026-12-02)
		var cleared bool
		clearedQuery := `SELECT cleared FROM passive_resets WHERE character_id = $1 AND reset_id = $2`
		if err := tx.GetContext(ctx, &cleared, clearedQuery, reset.CharacterID, reset.ResetID); err != nil {
			return nil, wrapDBErr("read recorded passive reset", err)
		}
		return &PassiveResetResult{Applied: false, Cleared: cleared, Ranks: held}, nil
	}

	deleteQuery := `DELETE FROM passive_ranks WHERE character_id = $1`
	if _, err := tx.ExecContext(ctx, deleteQuery, reset.CharacterID); err != nil {
		return nil, wrapDBErr("delete passive ranks", err)
	}
	if err := tx.Commit(); err != nil {
		return nil, wrapDBErr("commit passive reset", err)
	}
	return &PassiveResetResult{Applied: true, Cleared: len(held) > 0, Ranks: passivetree.Ranks{}}, nil
}

// lockLiveCharacter takes the row lock on the member's live character, the
// characters row SpendPassivePoint and ApplyExperienceGrant lock. No such row
// is sql.ErrNoRows.
func lockLiveCharacter(ctx context.Context, tx *sqlx.Tx, memberID, characterID uuid.UUID) error {
	lockQuery := `
		SELECT id
		FROM characters
		WHERE id = $1 AND player_id = $2 AND deleted_at IS NULL
		FOR UPDATE`
	var id uuid.UUID
	return tx.GetContext(ctx, &id, lockQuery, characterID, memberID)
}

// raceRow is one races row.
type raceRow struct {
	ID                string `db:"id"`
	Name              string `db:"name"`
	Lore              string `db:"lore"`
	StrengthBonus     int32  `db:"strength_bonus"`
	AgilityBonus      int32  `db:"agility_bonus"`
	IntelligenceBonus int32  `db:"intelligence_bonus"`
	VitalityBonus     int32  `db:"vitality_bonus"`
	Hairstyles        int32  `db:"hairstyles"`
	HairColours       int32  `db:"hair_colours"`
	SkinShades        int32  `db:"skin_shades"`
}

const raceColumns = `id, name, lore,
	strength_bonus, agility_bonus, intelligence_bonus, vitality_bonus,
	hairstyles, hair_colours, skin_shades`

// toRace is the row as the catalogue's Race.
func (row raceRow) toRace() *Race {
	return &Race{
		ID:   row.ID,
		Name: row.Name,
		Lore: row.Lore,
		Bonus: Attributes{
			Strength:     row.StrengthBonus,
			Agility:      row.AgilityBonus,
			Intelligence: row.IntelligenceBonus,
			Vitality:     row.VitalityBonus,
		},
		Hairstyles:  row.Hairstyles,
		HairColours: row.HairColours,
		SkinShades:  row.SkinShades,
	}
}

// ListRaces reads the race catalogue in position order (FS-KHVYR R7).
func (r *repository) ListRaces(ctx context.Context) ([]*Race, error) {
	query := `SELECT ` + raceColumns + ` FROM races ORDER BY position`

	rows := []raceRow{}
	if err := r.db.SelectContext(ctx, &rows, query); err != nil {
		return nil, wrapDBErr("list races", err)
	}
	races := make([]*Race, 0, len(rows))
	for _, row := range rows {
		races = append(races, row.toRace())
	}
	return races, nil
}

// GetRace reads one race, the create's check (FS-KHVYR R11). An id no row has
// is ErrNotFound.
func (r *repository) GetRace(ctx context.Context, id string) (*Race, error) {
	query := `SELECT ` + raceColumns + ` FROM races WHERE id = $1`

	var row raceRow
	if err := r.db.GetContext(ctx, &row, query, id); err != nil {
		return nil, wrapDBErr("get race", err)
	}
	return row.toRace(), nil
}

// isRaceFKeyViolation reports whether err is the races foreign key refusing a
// characters row.
func isRaceFKeyViolation(err error) bool {
	var pqErr *pq.Error
	return errors.As(err, &pqErr) && pqErr.Code == foreignKeyViolation && pqErr.Constraint == raceFKey
}

// passiveRank is one passive_ranks row.
type passiveRank struct {
	CharacterID uuid.UUID `db:"character_id"`
	NodeID      string    `db:"node_id"`
	Rank        int       `db:"rank"`
}

// passiveRanksOf reads one character's held ranks; none is an empty Ranks.
func passiveRanksOf(ctx context.Context, q sqlx.QueryerContext, characterID uuid.UUID) (passivetree.Ranks, error) {
	query := `
		SELECT character_id, node_id, rank
		FROM passive_ranks
		WHERE character_id = $1`
	rows := []passiveRank{}
	if err := sqlx.SelectContext(ctx, q, &rows, query, characterID); err != nil {
		return nil, wrapDBErr("read passive ranks", err)
	}
	ranks := passivetree.Ranks{}
	for _, row := range rows {
		ranks[row.NodeID] = row.Rank
	}
	return ranks, nil
}
