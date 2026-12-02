-- One row per reset of a character's passive tree (FS-8RZ51 §Change: A reset
-- at the Confessor U6): the key that makes a re-sent reset a no-op, as
-- experience_grants keys a run's grant. reset_id is the caller's UUID, carried
-- through the debit, the reset and any refund. cleared says whether the reset
-- removed ranks; a reset of nothing is still recorded, so its id can never be
-- replayed into a later wipe (U8). A soft-deleted character keeps its rows; the
-- cascade only fires on a hard delete.
CREATE TABLE IF NOT EXISTS passive_resets (
    character_id UUID        NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    reset_id     UUID        NOT NULL,
    cleared      BOOLEAN     NOT NULL,
    reset_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (character_id, reset_id)
);
