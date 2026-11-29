-- A character's race, gender and appearance (FS-KHVYR §B R8-R10): the race
-- (a row of races), male or female, and three 0-based picks into the race's
-- ranges. The upper bound of each pick is the race's count, which a CHECK
-- cannot read; character-service holds it on the create (R11).
ALTER TABLE characters
    ADD COLUMN race_id     VARCHAR(32) CONSTRAINT characters_race_id_fkey REFERENCES races(id),
    ADD COLUMN gender      VARCHAR(16) CONSTRAINT characters_gender_check CHECK (gender IN ('male', 'female')),
    ADD COLUMN hairstyle   SMALLINT    CONSTRAINT characters_hairstyle_check CHECK (hairstyle >= 0),
    ADD COLUMN hair_colour SMALLINT    CONSTRAINT characters_hair_colour_check CHECK (hair_colour >= 0),
    ADD COLUMN skin_shade  SMALLINT    CONSTRAINT characters_skin_shade_check CHECK (skin_shade >= 0);

-- The backfill (R10): every row, live and soft-deleted, becomes a Human of
-- the gender its class has today with the picks that draw today's figure, so
-- nobody's character changes on ship day. updated_at is left alone: nothing
-- the member did changed. The indices follow FS-4X983's Human lists
-- (hairstyles: cropped, tied at the nape, long loose; hair colours: flax,
-- brown, dark, grey; skin shades: fair, today's tone, weathered brown).
UPDATE characters
SET race_id     = 'human',
    gender      = CASE class_id WHEN 'archer' THEN 'female' WHEN 'mage' THEN 'female' ELSE 'male' END,
    hairstyle   = CASE class_id WHEN 'mercenary' THEN 1 WHEN 'archer' THEN 1 WHEN 'mage' THEN 2 ELSE 0 END,
    hair_colour = 2,
    skin_shade  = 1;

-- No defaults: every create names its choices (R11).
ALTER TABLE characters
    ALTER COLUMN race_id     SET NOT NULL,
    ALTER COLUMN gender      SET NOT NULL,
    ALTER COLUMN hairstyle   SET NOT NULL,
    ALTER COLUMN hair_colour SET NOT NULL,
    ALTER COLUMN skin_shade  SET NOT NULL;
