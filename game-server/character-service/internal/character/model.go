package character

import (
	"time"

	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/google/uuid"
)

// Character is a member's character (FS-BDA7X R1–R2). PlayerID is the owning
// member; Exp is total experience and never decreases.
type Character struct {
	ID        uuid.UUID  `db:"id"`
	PlayerID  uuid.UUID  `db:"player_id"`
	ClassID   string     `db:"class_id"`
	Name      string     `db:"name"`
	Level     int32      `db:"level"`
	Exp       int64      `db:"exp"`
	CreatedAt time.Time  `db:"created_at"`
	UpdatedAt time.Time  `db:"updated_at"`
	DeletedAt *time.Time `db:"deleted_at"`
	// RaceID, Gender and Appearance are the creator's choices, fixed at the
	// create (FS-KHVYR R8, R12).
	RaceID     string     `db:"race_id"`
	Gender     string     `db:"gender"`
	Appearance Appearance `db:"appearance"`
	// RaceBonus is the race row's four bonuses, joined in on every read
	// (FS-KHVYR R13); it is never stored on the character.
	RaceBonus Attributes `db:"race_bonus"`
	// PassiveRanks is the passive tree nodes held at rank 1 or more (FS-8RZ51
	// R14), read from passive_ranks beside the row.
	PassiveRanks passivetree.Ranks `db:"-"`
	// Specialization is the spec id the held tier-6 node grants, empty
	// before the pick (FS-E1ZDG R4). The service derives it on every read;
	// it is never stored.
	Specialization string `db:"-"`
}

// Race is one playable race of the catalogue (FS-KHVYR R1–R4): its slug id,
// display name, the creator card's lore, the starting attribute bonus, and how
// many hairstyles, hair colours and skin shades it offers. The races table is
// the one source of all of it.
type Race struct {
	ID          string
	Name        string
	Lore        string
	Bonus       Attributes
	Hairstyles  int32
	HairColours int32
	SkinShades  int32
}

// Attributes is a flat set of the four attribute points; a race bonus is never
// negative (FS-KHVYR R3).
type Attributes struct {
	Strength     int32 `db:"strength"`
	Agility      int32 `db:"agility"`
	Intelligence int32 `db:"intelligence"`
	Vitality     int32 `db:"vitality"`
}

// Appearance is a character's three picks, each a 0-based index into its
// race's range: 0 <= Hairstyle < Race.Hairstyles, and so on (FS-KHVYR R8).
type Appearance struct {
	Hairstyle  int32 `db:"hairstyle"`
	HairColour int32 `db:"hair_colour"`
	SkinShade  int32 `db:"skin_shade"`
}

// The two genders, on every class, with no stat effect (FS-KHVYR R9).
const (
	GenderMale   = "male"
	GenderFemale = "female"
)

// CharacterCreate is what a member supplies to create a character: the class,
// the name, and the race, gender and appearance chosen in the creator.
type CharacterCreate struct {
	MemberID   uuid.UUID
	Name       string
	Class      string
	Race       string
	Gender     string
	Appearance Appearance
}

// ExperienceGrant is what one run earned one member's character, applied once:
// it is keyed by the run's session and the character. FS-BDA7X §Requirements
// 25–27.
type ExperienceGrant struct {
	SessionID   uuid.UUID
	CharacterID uuid.UUID
	MemberID    uuid.UUID
	Amount      int64
}

// KeyedExperienceGrant is experience given to a member's character outside a
// run, applied once per Key and character (FS-VHYYH §F R42). Key is the
// caller's idempotency key, e.g. the one a quest turn-in derives from the
// character, the quest and the completion (ADR-0123); a run's grant is
// ExperienceGrant, keyed by its session.
type KeyedExperienceGrant struct {
	Key         string
	CharacterID uuid.UUID
	MemberID    uuid.UUID
	Amount      int64
}

// KeyedExperienceResult is a keyed grant's answer: whether it added the
// amount now (false for a key already recorded for the character, which adds
// nothing), and the character's level and total experience after it.
type KeyedExperienceResult struct {
	Applied bool
	Level   int32
	Exp     int64
}

// PassiveSpend is a member taking one rank of a passive tree node for one of
// their characters. Rank is the target, the rank held plus one, and is the
// idempotency key: a target already held is a no-op (ADR-0083).
type PassiveSpend struct {
	MemberID    uuid.UUID
	CharacterID uuid.UUID
	NodeID      string
	Rank        int
}

// PassiveSpendResult is a spend's answer: whether it wrote the rank, and every
// rank the character holds after it.
type PassiveSpendResult struct {
	Applied bool
	Ranks   passivetree.Ranks
}

// PassiveReset is a member unlearning the whole passive tree of one of their
// characters (FS-8RZ51 §Change: A reset at the Confessor U3). ResetID is the
// caller's UUID and the idempotency key: a reset id already recorded for the
// character is a no-op (U6–U7).
type PassiveReset struct {
	MemberID    uuid.UUID
	CharacterID uuid.UUID
	ResetID     uuid.UUID
}

// PassiveResetResult is a reset's answer: whether it was recorded now
// (Applied false for a known reset id), whether it removed any rank (Cleared;
// for a known reset id, as recorded then), and every rank the character holds
// after it: none for an applied reset, what is held now for a known one.
type PassiveResetResult struct {
	Applied bool
	Cleared bool
	Ranks   passivetree.Ranks
}

type CreateCharacterEvent struct {
	ID        string    `json:"id" db:"id"`
	Name      string    `json:"name" db:"name"`
	CreatedAt time.Time `json:"created_at" db:"created_at"`
	UpdatedAt time.Time `json:"updated_at" db:"updated_at"`
}
