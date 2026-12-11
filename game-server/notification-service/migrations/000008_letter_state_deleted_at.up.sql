-- Delete letters (FS-1GZGD §Change: Delete letters, L10): a member deletes a
-- letter for themselves only, by marking their letter state row. NULL means
-- not deleted; no read or write ever clears it (no undo). The letters row,
-- the sent-by audit and every other member's state stay.
ALTER TABLE letter_states ADD COLUMN deleted_at TIMESTAMPTZ NULL;
