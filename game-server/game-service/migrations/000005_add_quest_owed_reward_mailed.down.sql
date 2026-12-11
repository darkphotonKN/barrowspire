-- Back to 000003's statuses. Gold already mailed has left the quest's hands as
-- surely as gold credited, so it reads as landed: never as owed, which would
-- credit it again beside the letter.
ALTER TABLE quest_owed_rewards DROP CONSTRAINT IF EXISTS quest_owed_rewards_mailed_is_gold;
ALTER TABLE quest_owed_rewards DROP CONSTRAINT IF EXISTS quest_owed_rewards_status_check;
UPDATE quest_owed_rewards SET status = 'landed', updated_at = CURRENT_TIMESTAMP WHERE status = 'mailed';
ALTER TABLE quest_owed_rewards
    ADD CONSTRAINT quest_owed_rewards_status_check
        CHECK (status IN ('owed', 'landed', 'given_up'));
