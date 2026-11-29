-- Lossy: every banked diamond and fulgurite is dropped with its column.
ALTER TABLE accounts
    DROP COLUMN IF EXISTS fulgurite,
    DROP COLUMN IF EXISTS diamonds;
