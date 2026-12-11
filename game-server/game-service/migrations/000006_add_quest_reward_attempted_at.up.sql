-- FS-S7HGK §Change Edge States (review, 2026-12-12), ADR-0129: when a turn-in
-- first called another service for a ready quest's reward. Set once, by a
-- conditional write while the row is ready to turn in, before the item grant;
-- never cleared but by taking the quest again (AcceptAgain), when the row is a
-- new instance. A ready row with it set is never withdrawn at a rollover: a
-- reward call of unknown outcome may have landed, so the quest stays ready and
-- the player's next turn-in replays the same reward keys (ADR-0123). NULL is a
-- quest no turn-in has tried.
ALTER TABLE quest_states ADD COLUMN reward_attempted_at TIMESTAMPTZ;
