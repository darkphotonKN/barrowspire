-- Migration 034 down: the Superior and Grand templates, their consumable rows,
-- and consumables.heal_percent.
--
-- !! DESTRUCTIVE: every Superior and Grand instance is deleted with them (an
-- !! instance needs its template); loadout slots that held one are nulled by
-- !! ON DELETE SET NULL.
--
-- Not undone (S4-S5 of FS-P9G8R §Change: Potion sizes): the Lesser and Greater
-- templates keep healing 10 / 30 and stack 20 / 10, and their instances stay
-- Normal, named by their template, item level 1, required level 1, healing
-- equal to the old percent. The rarity, name and heal each had before the up
-- are gone.

DELETE FROM item_instances WHERE template_id IN ('aa900000-0000-0000-0000-000000000003', 'aa900000-0000-0000-0000-000000000004');
DELETE FROM item_templates WHERE id IN ('aa900000-0000-0000-0000-000000000003', 'aa900000-0000-0000-0000-000000000004');
DELETE FROM consumables WHERE id IN ('9a000000-0000-0000-0000-000000000003', '9a000000-0000-0000-0000-000000000004');

ALTER TABLE consumables DROP COLUMN IF EXISTS heal_percent;
