-- The race catalogue (FS-KHVYR §A R3-R5): the one source of the races, their
-- starting bonuses, their lore and how many hairstyles, hair colours and skin
-- shades each offers. Read in position order (R7). Retuning a bonus or a count
-- is a data change here; a count is never lowered without remapping the picks.
CREATE TABLE IF NOT EXISTS races (
    id                 VARCHAR(32) PRIMARY KEY,
    name               TEXT        NOT NULL,
    lore               TEXT        NOT NULL,
    strength_bonus     SMALLINT    NOT NULL DEFAULT 0 CHECK (strength_bonus >= 0),
    agility_bonus      SMALLINT    NOT NULL DEFAULT 0 CHECK (agility_bonus >= 0),
    intelligence_bonus SMALLINT    NOT NULL DEFAULT 0 CHECK (intelligence_bonus >= 0),
    vitality_bonus     SMALLINT    NOT NULL DEFAULT 0 CHECK (vitality_bonus >= 0),
    hairstyles         SMALLINT    NOT NULL CHECK (hairstyles > 0),
    hair_colours       SMALLINT    NOT NULL CHECK (hair_colours > 0),
    skin_shades        SMALLINT    NOT NULL CHECK (skin_shades > 0),
    position           SMALLINT    NOT NULL UNIQUE
);

INSERT INTO races (id, name, lore, strength_bonus, agility_bonus, intelligence_bonus, vitality_bonus, hairstyles, hair_colours, skin_shades, position) VALUES
    ('human', 'Human',
     'The barrow-folk. They farmed the old field for a hundred years and buried their dead in it, and when the Spire rose on it one morning, they were the first to go in. Best at nothing, and so good enough at everything.',
     1, 1, 1, 1, 3, 4, 3, 1),
    ('orc', 'Orc',
     'Clan-reavers out of the burnt hills, who came for the Spire the way they come for anything: it was there, and it was guarded. They count a life by its scars and a death by who saw it.',
     3, 0, 0, 2, 3, 4, 3, 2),
    ('dusk_elf', 'Dusk Elf',
     'High-born of a court that keeps only twilight. They watched the barrow field long before men ploughed it, and they alone had a name for the Spire before it rose. They will not say it aloud.',
     0, 2, 3, 0, 3, 4, 3, 3),
    ('erfanthan', 'Erfanthan',
     'They came up out of the deep places the week the Spire stood, grey as its stone and as cold, and asked the way to its door. They say they have come to fight for the Spire. No one has asked them which side.',
     0, 3, 0, 2, 3, 4, 3, 4);
