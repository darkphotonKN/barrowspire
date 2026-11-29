package game

import (
	"math/rand/v2"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
)

/**
* Room contents (FS-KE075 §Change: Room variety R77-R81): what each room of a
* dungeon floor holds, given once the floor's seals, respites and encounter
* are planned. A role room keeps its role and a claimed decision room its own
* draw's piece; every other room is ordinary and rolls quiet, monsters or a
* decision, a trap or a chest or sack. The population, the containers and the
* traps each read it.
**/

// roomContent is what a room of a dungeon floor holds.
type roomContent int

const (
	// contentRole: the start, stairs, switch, escape door, treasure, respite
	// and hidden rooms, each holding what its role puts there
	contentRole roomContent = iota
	// contentClaimed: a room a seal's piece, the encounter or the encounter's
	// key on the ground stands in, holding that and nothing rolled
	contentClaimed
	// contentQuiet: dressing and light only
	contentQuiet
	// contentMonsters: one or two rolled monsters, or a hall's pack
	contentMonsters
	// contentTrap: a trap at least, when the floor's count allows
	contentTrap
	// contentContainer: one sack, never a chest (FS-KX24C §D R17)
	contentContainer
)

// The ordinary room's roll (R77): quiet, monsters, else a decision, which is a
// trap or else a chest or sack.
const (
	RoomQuietShare    = 0.30
	RoomMonstersShare = 0.40
	DecisionTrapShare = 0.40
	// the roll's own stream, apart from the session's spawn source, so the
	// rolls after it draw as they did
	roomContentsStream = 0x524f4f4d
)

/**
* planContents gives every room of d its contents on a stream of the layout's
* seed and depth (R77). Role and claimed rooms first; each other room then
* rolls in room order. The floor build calls it once its seals, respites and
* encounter are planned, before anything reads a room's contents.
**/
func (d *dungeonFloor) planContents(depth int) {
	rng := rand.New(rand.NewPCG(d.layout.Seed^roomContentsStream, uint64(depth)))
	d.contents = make([]roomContent, len(d.layout.Rooms))
	for room := range d.layout.Rooms {
		switch {
		case d.challengeClaims(room):
			// a challenge's rooms were ordinary ones: each still draws its
			// roll, dropped, so every room after it rolls as it would on the
			// floor without one (FS-9TR4A §A R2-R3); the vault's winch room
			// is none of them and rolls as any
			rollRoomContent(rng)
			d.contents[room] = contentClaimed
			if d.isChallengeRoom(room) {
				d.contents[room] = contentRole
			}
		case d.isRoleRoom(room):
			d.contents[room] = contentRole
		case d.isClaimed(room):
			d.contents[room] = contentClaimed
		default:
			d.contents[room] = rollRoomContent(rng)
		}
	}
}

// rollRoomContent is one ordinary room's roll (R77).
func rollRoomContent(rng *rand.Rand) roomContent {
	switch roll := rng.Float64(); {
	case roll < RoomQuietShare:
		return contentQuiet
	case roll < RoomQuietShare+RoomMonstersShare:
		return contentMonsters
	case rng.Float64() < DecisionTrapShare:
		return contentTrap
	default:
		return contentContainer
	}
}

// isRoleRoom is whether room holds a role: the start, stairs, switch, escape
// door, a treasure room, a respite's, a hidden room or a challenge room
// (FS-9TR4A §A R3).
func (d *dungeonFloor) isRoleRoom(room int) bool {
	roles := d.layout.Roles
	switch {
	case room == roles.Start, room == roles.Stairs, slices.Contains(roles.Treasure, room):
		return true
	case roles.HasEscapeDoor() && (room == roles.Switch || room == roles.EscapeDoor):
		return true
	case d.isRespite(room), d.isChallengeRoom(room):
		return true
	}
	return slices.ContainsFunc(d.layout.Hidden, func(h levelgen.BarredRoom) bool { return h.Room == room })
}

// isClaimed is whether a seal's piece, the encounter, a cage key lying on
// the ground or a challenge's claimed helper piece, the reliquary's key, was
// planned in room (FS-9TR4A §A R3). The vault's winch room is not one.
func (d *dungeonFloor) isClaimed(room int) bool {
	if d.challengeClaims(room) && !d.isChallengeRoom(room) {
		return true
	}
	if e := d.encounter; e != nil {
		if e.room == room || (!e.key.onElite && e.key.at != (point{}) && d.roomAt(e.key.at.x, e.key.at.y) == room) {
			return true
		}
	}
	for _, plan := range d.seals {
		for _, piece := range plan.pieces {
			if d.roomAt(piece.at.x, piece.at.y) == room {
				return true
			}
		}
	}
	return false
}

// content is what room holds, as planContents gave it. A floor whose contents
// were never planned is a build out of order: it fails loudly.
func (d *dungeonFloor) content(room int) roomContent {
	if d.contents == nil {
		panic("dungeon floor read before its room contents were planned")
	}
	return d.contents[room]
}

// roomsHolding is the rooms whose contents are c, in room order.
func (d *dungeonFloor) roomsHolding(c roomContent) []int {
	var rooms []int
	for room := range d.layout.Rooms {
		if d.content(room) == c {
			rooms = append(rooms, room)
		}
	}
	return rooms
}

// quietRegions is the region ids of the rooms that rolled quiet, for the floor
// map (R84); empty, never nil, when no room did, so the wire carries [].
func (d *dungeonFloor) quietRegions() []int {
	out := []int{}
	for _, room := range d.roomsHolding(contentQuiet) {
		out = append(out, d.roomRegion(room))
	}
	return out
}
