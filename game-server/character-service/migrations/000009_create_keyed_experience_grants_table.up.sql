-- One row per keyed experience grant outside a run (FS-VHYYH §F R42): the key
-- that makes a re-sent grant a no-op, as experience_grants keys a run's grant
-- by its session. grant_key is the caller's idempotency key, e.g. the one a
-- quest turn-in derives from the character, the quest and the completion
-- (ADR-0123); it is unique per character, not globally. Amount is the delta
-- added to characters.exp when the row was recorded. A soft-deleted character
-- keeps its rows; the cascade only fires on a hard delete.
CREATE TABLE IF NOT EXISTS keyed_experience_grants (
    character_id UUID        NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    grant_key    TEXT        NOT NULL CHECK (char_length(grant_key) BETWEEN 1 AND 255),
    amount       BIGINT      NOT NULL CHECK (amount > 0),
    granted_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (character_id, grant_key)
);
