-- FS-VHYYH §F R41, R43, §E R36, ADR-0123: the quest rewards still owed on a
-- turn-in, stored with its quest's move to paying out, in one transaction,
-- after its items have landed. One row per reward kind of one completion of
-- one quest. Only the quest package (internal/quest) reads or writes this
-- table.
CREATE TABLE quest_owed_rewards (
    character_id UUID NOT NULL,
    quest_id VARCHAR(255) NOT NULL,

    -- which completion of the quest the reward is owed for: with the character
    -- and the quest, what every reward call's key is derived from (R38)
    completion INTEGER NOT NULL CHECK (completion >= 1),

    -- gold is credited through wallet-service, experience granted through
    -- character-service; items land before paying out and are never owed
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('gold', 'experience')),
    amount BIGINT NOT NULL CHECK (amount > 0),

    -- owed until its call answers applied or already applied (landed), or
    -- the character is gone for good (given_up); never back to owed (R43)
    status VARCHAR(16) NOT NULL DEFAULT 'owed'
        CHECK (status IN ('owed', 'landed', 'given_up')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (character_id, quest_id, completion, kind),
    FOREIGN KEY (character_id, quest_id) REFERENCES quest_states (character_id, quest_id) ON DELETE CASCADE
);

-- the rewards a character is still owed, read when they are next seated (R45)
CREATE INDEX idx_quest_owed_rewards_owed ON quest_owed_rewards (character_id) WHERE status = 'owed';
