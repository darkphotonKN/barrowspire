-- FS-VHYYH §F R45, ADR-0124: owed gold is no longer retried as a credit at the
-- character's next seat; it is sent to the member's mailbox in a letter whose
-- gold carries the gold's own credit key. A gold row moves from owed to mailed
-- in the same transaction that writes the letter request to the outbox, and
-- never back. A mailed reward is not owed: the quest is done once nothing is
-- owed, mailed gold counting as settled. Experience is never mailed.
ALTER TABLE quest_owed_rewards DROP CONSTRAINT quest_owed_rewards_status_check;
ALTER TABLE quest_owed_rewards
    ADD CONSTRAINT quest_owed_rewards_status_check
        CHECK (status IN ('owed', 'landed', 'given_up', 'mailed')),
    ADD CONSTRAINT quest_owed_rewards_mailed_is_gold
        CHECK (status <> 'mailed' OR kind = 'gold');
