-- FS-PG5A4 §D R25-R27, ADR-0111. The tutorial cards a member has seen.
--
-- One row per member and card: the primary key is what makes a mark
-- idempotent (INSERT ... ON CONFLICT DO NOTHING keeps the first seen_at), and
-- two racing marks for one card leave one row. card_id is opaque here: the
-- service checks its shape only, never against a list, so a new card is a
-- client change alone. The rows go with their member.
CREATE TABLE member_tutorial_cards (
    member_id UUID        NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    card_id   TEXT        NOT NULL,
    seen_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (member_id, card_id)
);
