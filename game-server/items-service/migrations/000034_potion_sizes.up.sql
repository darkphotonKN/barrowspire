-- FS-P9G8R §Change: Potion sizes S1-S6: a health potion heals a share of the
-- drinker's max health, set on its template, and comes in four sizes. Rarity
-- no longer touches a potion.
--
--   Lesser Heal Potion    10 %  stack 20   seed-dev's, keeps its id and name
--   Greater Heal Potion   30 %  stack 10   seed-dev's, keeps its id and name
--   Superior Heal Potion  50 %  stack 5    added here, fixed ids
--   Grand Heal Potion     70 %  stack 3    added here, fixed ids
--
-- Runs on any items database, seeded or not: Lesser and Greater are set by name
-- where seed-dev made them (a fresh database has neither; seed-dev sets their
-- heal percent itself after it creates them). Superior and Grand are added here,
-- as the antidote (000032) and the draught (000033) were, Normal by its fixed id
-- (000020). Every statement is idempotent by name and id: a second run adds and
-- rewrites nothing.

-- S1: the template's heal percent. An instance has none of its own.
ALTER TABLE consumables
    ADD COLUMN IF NOT EXISTS heal_percent INT NOT NULL DEFAULT 0
        CONSTRAINT consumables_heal_percent_check CHECK (heal_percent BETWEEN 0 AND 100);

-- S3: Superior and Grand, unless a template already has the name.
INSERT INTO consumables (id, rarity_id, healing_amount, mana_amount, buff_duration, max_stack_size, heal_percent, description)
SELECT v.id, 'f8700000-0000-0000-0000-000000000001', v.pct, 0, 0, v.stack, v.pct, v.description
  FROM (VALUES
    ('9a000000-0000-0000-0000-000000000003'::uuid, 'Superior Heal Potion', 50, 5,
     'A heavy crock of red cordial, sealed with wax and a barrow-ward''s mark.'),
    ('9a000000-0000-0000-0000-000000000004'::uuid, 'Grand Heal Potion', 70, 3,
     'A grave-gold flask found among the honoured dead. What is inside has not spoiled.')
  ) AS v(id, name, pct, stack, description)
 WHERE NOT EXISTS (SELECT 1 FROM item_templates t WHERE t.item_name = v.name)
ON CONFLICT (id) DO NOTHING;

INSERT INTO item_templates (id, item_name, rarity_id, item_type, item_id, icon_url, required_level, min_item_level)
SELECT v.id, v.name, 'f8700000-0000-0000-0000-000000000001', 'consumable', v.item_id, v.icon, 1, 1
  FROM (VALUES
    ('aa900000-0000-0000-0000-000000000003'::uuid, 'Superior Heal Potion',
     '9a000000-0000-0000-0000-000000000003'::uuid, '/icons/consumable/superior_heal_potion.png'),
    ('aa900000-0000-0000-0000-000000000004'::uuid, 'Grand Heal Potion',
     '9a000000-0000-0000-0000-000000000004'::uuid, '/icons/consumable/grand_heal_potion.png')
  ) AS v(id, name, item_id, icon)
 WHERE NOT EXISTS (SELECT 1 FROM item_templates t WHERE t.item_name = v.name)
   AND EXISTS (SELECT 1 FROM consumables c WHERE c.id = v.item_id)
ON CONFLICT (id) DO NOTHING;

-- S2-S4: every size's consumable row by its template's name: the percent, the
-- stack, and healing_amount equal to the percent (from here on it only marks
-- "this heals").
UPDATE consumables c
   SET heal_percent = s.pct, healing_amount = s.pct, max_stack_size = s.stack
  FROM item_templates t,
       (VALUES ('Lesser Heal Potion', 10, 20), ('Greater Heal Potion', 30, 10),
               ('Superior Heal Potion', 50, 5), ('Grand Heal Potion', 70, 3)) AS s(name, pct, stack)
 WHERE t.item_type = 'consumable' AND c.id = t.item_id AND t.item_name = s.name
   AND (c.heal_percent, c.healing_amount, c.max_stack_size) IS DISTINCT FROM (s.pct, s.pct, s.stack);

-- S4-S5: every existing instance of a size, wherever it sits (bag, stash,
-- loadout, listed), becomes that size: Normal, its template's name, item level
-- 1, required level 1, healing equal to the percent. Nothing is deleted or
-- re-ided; listing_id is not touched.
UPDATE item_instances i
   SET rarity_id = 'f8700000-0000-0000-0000-000000000001', name = t.item_name,
       item_level = 1, required_level = 1, healing_amount = c.heal_percent
  FROM item_templates t
  JOIN consumables c ON t.item_type = 'consumable' AND c.id = t.item_id
 WHERE i.template_id = t.id
   AND t.item_name IN ('Lesser Heal Potion', 'Greater Heal Potion', 'Superior Heal Potion', 'Grand Heal Potion')
   AND (i.rarity_id, i.name, i.item_level, i.required_level, i.healing_amount)
       IS DISTINCT FROM ('f8700000-0000-0000-0000-000000000001'::uuid, t.item_name, 1, 1, c.heal_percent);
