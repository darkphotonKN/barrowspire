/*
Package facts is the fact outlet: the one in-process place gameplay states that
something certainly happened, and the one place a consumer listens for it.
FS-VHYYH §B R10–R11; ADR-0122.

A feature publishes a fact where the thing is certain and knows nothing of who
listens. A fact never leaves the process: it is not an AMQP event and not a
message on the wire. The quest module is one consumer; nothing here knows of it.
*/
package facts

import "github.com/google/uuid"

// Kind is what happened. Quest definitions name it, and are validated against
// these constants at startup (ADR-0121), so a kind is never spelt by hand.
type Kind string

// The fact kinds (FS-VHYYH §B R11).
const (
	// KindMonsterKilled is a monster's death, one fact per character credited
	// with it. Attributes: AttrMonster, AttrElite, AttrBoss, AttrChampion,
	// AttrTopBoss, AttrPlace, and AttrFloor for a kill in a run.
	KindMonsterKilled Kind = "monster_killed"
	// KindRunEscaped is a delver's escape, once it is settled. No attributes.
	KindRunEscaped Kind = "run_escaped"
	// KindNPCTalked is a player talking to an NPC about a quest (its talk row on
	// the NPC's dialogue) within talk range. Attributes: AttrNPC.
	KindNPCTalked Kind = "npc_talked"
	// KindFloorPassed is a delver passing a floor of the Spire: climbing its
	// stairs up to a floor the run has not stood on, or stepping through the
	// top floor's way out. Attributes: AttrFloor, the floor passed (owner,
	// 2026-12-11, at the browser check).
	KindFloorPassed Kind = "floor_passed"
)

// The attribute names facts carry (FS-VHYYH §B R11).
const (
	// AttrMonster is the dead monster's archetype.
	AttrMonster = "monster"
	// AttrElite, AttrBoss, AttrChampion and AttrTopBoss are the kill record's
	// flags, "true" or "false".
	AttrElite    = "elite"
	AttrBoss     = "boss"
	AttrChampion = "champion"
	AttrTopBoss  = "top_boss"
	// AttrNPC is the NPC's stable id, never its display name.
	AttrNPC = "npc"
	// AttrPlace is where the monster died: PlaceSpire for any floor of a run,
	// or the field's id for a field (owner, 2026-12-11, at the browser check).
	AttrPlace = "place"
	// AttrFloor is a Spire floor's number, 1 the first, written in decimal: the
	// floor a run's kill was on, or the floor passed (owner, 2026-12-11, at the
	// browser check). A field's kill carries none.
	AttrFloor = "floor"
)

// PlaceSpire is AttrPlace's value for a kill in a run, on any of its floors,
// its bosses' included. A field's value is its own id, never this.
const PlaceSpire = "spire"

// Fact is one thing that certainly happened, credited to one member's
// character. Attribute values are strings, a flag "true" or "false", so an
// objective's filter is a plain equality on each named attribute.
type Fact struct {
	Kind        Kind
	MemberID    uuid.UUID
	CharacterID uuid.UUID
	Attributes  map[string]string
	// Count is how many times it happened; 1 for every fact of v1.
	Count int
}
