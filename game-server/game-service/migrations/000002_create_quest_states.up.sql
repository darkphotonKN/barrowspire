-- FS-VHYYH §C R19, §E R36, ADR-0121: each character's quest state, one row per
-- character and quest. Only the quest package (internal/quest) reads or writes
-- this table. A quest with no row has no state: never accepted, or abandoned.
CREATE TABLE quest_states (
    character_id UUID NOT NULL,
    quest_id VARCHAR(255) NOT NULL,

    -- the account the character belongs to, for the operator; quest state is
    -- the character's, never the account's (R19)
    member_id UUID NOT NULL,

    -- states only move forward: in_progress -> ready_to_turn_in -> paying_out
    -- -> done; abandon deletes the row instead (R22)
    state VARCHAR(32) NOT NULL
        CHECK (state IN ('in_progress', 'ready_to_turn_in', 'paying_out', 'done')),

    -- each objective's progress, in the definition's order. A save raises an
    -- element with GREATEST and never lowers one (R35)
    progress INTEGER[] NOT NULL,

    -- which time the character completes the quest: 1 while every quest is
    -- once-only; part of every reward key (R38, ADR-0123)
    completion INTEGER NOT NULL DEFAULT 1 CHECK (completion >= 1),

    accepted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (character_id, quest_id)
);
