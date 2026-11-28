package character

import (
	"time"

	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/character"
)

// CharacterCreate is the create-character request: writable fields only
// (FS-BDA7X §API surface). No member field — identity is the token's.
//
// Every field is required (no omitempty), the appearance's three members too
// (FS-KHVYR R16). Their VALIDITY — the class set, the 1–32 name rule,
// uniqueness, whether the race exists, the gender is one of the two and each
// pick is in its race's range — is character-service's to decide (ADR-0001
// §6–§8), so none carries a constraint here; the edge checks shape only.
type CharacterCreate struct {
	Name       string     `json:"name" doc:"Character name. Validity (1-32 characters after trimming, unique) is decided by character-service."`
	Class      string     `json:"class" doc:"warrior, mage, archer or mercenary (decided by character-service)."`
	Race       string     `json:"race" doc:"A race id from the race catalogue (decided by character-service)."`
	Gender     string     `json:"gender" doc:"male or female (decided by character-service)."`
	Appearance Appearance `json:"appearance" doc:"The three appearance picks; each range is decided by character-service from the race."`
}

// Appearance is a character's three picks, each a 0-based index into its
// race's range (FS-KHVYR R8). Request and response alike; the range is
// character-service's rule, so no bound is published here.
type Appearance struct {
	Hairstyle  int32 `json:"hairstyle" doc:"0-based hairstyle; the range is the race's hairstyles."`
	HairColour int32 `json:"hairColour" doc:"0-based hair colour; the range is the race's hairColours."`
	SkinShade  int32 `json:"skinShade" doc:"0-based skin shade; the range is the race's skinShades."`
}

// Character is one of the signed-in member's characters. No member / owner
// field: a character is only ever served to its owner.
//
// No omitempty except nextLevelAt and specialization: level 1 and 0
// experience are real values and must stay on the wire; nextLevelAt is ABSENT
// at the cap, and specialization before the pick, by contract.
type Character struct {
	ID          string    `json:"id" format:"uuid" doc:"Character id."`
	Name        string    `json:"name" doc:"Character name."`
	Class       string    `json:"class" doc:"warrior, mage, archer or mercenary."`
	Level       int32     `json:"level" minimum:"1" maximum:"20" doc:"Current level."`
	Experience  int64     `json:"experience" minimum:"0" doc:"Total experience, monotonic."`
	LevelFloor  int64     `json:"levelFloor" minimum:"0" doc:"Total experience at which the current level began."`
	NextLevelAt *int64    `json:"nextLevelAt,omitempty" doc:"Total experience for the next level; absent at the level cap."`
	CreatedAt   time.Time `json:"createdAt" doc:"Creation time."`
	// Specialization is read-only: derived by character-service from the
	// held tier-6 passive node (FS-E1ZDG R4), ABSENT before the pick.
	Specialization *string `json:"specialization,omitempty" enum:"guardian,berserker,spellwarden,pyromancer,hunter,shadow_ranger,duelist,sellsword" doc:"The character's specialization, derived from its tier-6 passive node; absent before the pick. Read-only."`
	// Race, Gender and Appearance are the creator's choices, fixed at the
	// create and always present. The race bonus stays off the public read:
	// the catalogue is its one public home (FS-KHVYR R17).
	Race       string     `json:"race" doc:"The race id."`
	Gender     string     `json:"gender" enum:"male,female" doc:"male or female."`
	Appearance Appearance `json:"appearance" doc:"The three appearance picks."`
}

// CharacterList is the signed-in member's live characters, oldest first.
type CharacterList struct {
	// No omitempty, and never nil: a member with no characters gets [].
	Characters []Character `json:"characters" nullable:"false" doc:"Live characters, oldest first. Empty for a member with none."`
}

// RaceList is the race catalogue in character-service's order (FS-KHVYR R7).
type RaceList struct {
	// No omitempty, and never nil.
	Races []Race `json:"races" nullable:"false" doc:"Every race, in catalogue order. No paging."`
}

// Race is one playable race, read-only. The gateway passes it through and
// decides nothing about it (FS-KHVYR R15). No omitempty: a zero bonus and
// every count stay on the wire.
type Race struct {
	ID          string     `json:"id" doc:"The race id, a slug such as human, orc, dusk_elf or erfanthan."`
	Name        string     `json:"name" doc:"Display name."`
	Lore        string     `json:"lore" doc:"The creator card's text."`
	Bonus       Attributes `json:"bonus" doc:"The starting attribute bonus the race adds to the class base."`
	Hairstyles  int32      `json:"hairstyles" minimum:"1" doc:"How many hairstyles the race offers."`
	HairColours int32      `json:"hairColours" minimum:"1" doc:"How many hair colours the race offers."`
	SkinShades  int32      `json:"skinShades" minimum:"1" doc:"How many skin shades the race offers."`
}

// Attributes is a flat set of the four attribute points, read-only.
type Attributes struct {
	Strength     int32 `json:"strength" minimum:"0" doc:"Strength points."`
	Agility      int32 `json:"agility" minimum:"0" doc:"Agility points."`
	Intelligence int32 `json:"intelligence" minimum:"0" doc:"Intelligence points."`
	Vitality     int32 `json:"vitality" minimum:"0" doc:"Vitality points."`
}

func raceListFromProto(res *pb.ListRacesResponse) RaceList {
	list := RaceList{Races: make([]Race, 0, len(res.GetRaces()))}
	for _, r := range res.GetRaces() {
		b := r.GetBonus()
		list.Races = append(list.Races, Race{
			ID:   r.GetId(),
			Name: r.GetName(),
			Lore: r.GetLore(),
			Bonus: Attributes{
				Strength:     b.GetStrength(),
				Agility:      b.GetAgility(),
				Intelligence: b.GetIntelligence(),
				Vitality:     b.GetVitality(),
			},
			Hairstyles:  r.GetHairstyles(),
			HairColours: r.GetHairColours(),
			SkinShades:  r.GetSkinShades(),
		})
	}
	return list
}

func characterFromProto(c *pb.Character) Character {
	return Character{
		ID:             c.GetId(),
		Name:           c.GetName(),
		Class:          c.GetClass(),
		Level:          c.GetLevel(),
		Experience:     c.GetExperience(),
		LevelFloor:     c.GetLevelFloor(),
		NextLevelAt:    c.NextLevelAt,
		CreatedAt:      c.GetCreatedAt().AsTime(),
		Specialization: c.Specialization,
		Race:           c.GetRace(),
		Gender:         c.GetGender(),
		Appearance: Appearance{
			Hairstyle:  c.GetAppearance().GetHairstyle(),
			HairColour: c.GetAppearance().GetHairColour(),
			SkinShade:  c.GetAppearance().GetSkinShade(),
		},
	}
}

func characterListFromProto(res *pb.ListCharactersResponse) CharacterList {
	list := CharacterList{Characters: make([]Character, 0, len(res.GetCharacters()))}
	for _, c := range res.GetCharacters() {
		list.Characters = append(list.Characters, characterFromProto(c))
	}
	return list
}
