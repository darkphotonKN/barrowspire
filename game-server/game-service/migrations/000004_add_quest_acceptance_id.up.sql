-- FS-VHYYH §E R35: which acceptance of a quest a row is. An abandon deletes the
-- row and an accept again inserts a new one under the same (character, quest),
-- so progress alone cannot tell a tracker that counted the old acceptance from
-- one counting the new. Every accept draws a new id, the tracker keeps the one
-- it loaded or stored, and a save raises a row only under the same id: a stale
-- tracker (a departed one whose save failed, or one on another pod) never
-- raises a quest that was abandoned and accepted again. Rows stored before this
-- migration each get an id of their own.
ALTER TABLE quest_states ADD COLUMN acceptance_id UUID NOT NULL DEFAULT gen_random_uuid();
