-- Non-trade balances (FS-T60CR §D R20-R21): diamonds and fulgurite sit beside
-- gold, credited only by the escape credit and never held, debited or listed.
-- Every existing account reads 0 of each; a negative count is refused here as
-- well as by the domain, so a bad write fails loudly instead of being banked.
ALTER TABLE accounts
    ADD COLUMN IF NOT EXISTS diamonds BIGINT NOT NULL DEFAULT 0
        CONSTRAINT accounts_diamonds_non_negative CHECK (diamonds >= 0),
    ADD COLUMN IF NOT EXISTS fulgurite BIGINT NOT NULL DEFAULT 0
        CONSTRAINT accounts_fulgurite_non_negative CHECK (fulgurite >= 0);
