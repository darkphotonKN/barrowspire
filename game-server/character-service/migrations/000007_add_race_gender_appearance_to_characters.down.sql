-- Dropping a column drops its foreign key and CHECK with it.
ALTER TABLE characters
    DROP COLUMN IF EXISTS race_id,
    DROP COLUMN IF EXISTS gender,
    DROP COLUMN IF EXISTS hairstyle,
    DROP COLUMN IF EXISTS hair_colour,
    DROP COLUMN IF EXISTS skin_shade;
