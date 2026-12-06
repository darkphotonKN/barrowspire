package game

import (
	"errors"
	"fmt"
)

// The interact refusals' reasons that are no single feature's: sent beside the
// unchanged message, so the client writes its own line. FS-310T5 §F R28.
const (
	// RefusalTooFar answers a reach from beyond interact range (ErrOutOfRange).
	RefusalTooFar = "too_far"
	// RefusalDoorLocked answers the escape door before its switch is thrown.
	RefusalDoorLocked = "door_locked"
)

var (
	// Core game
	ErrOutOfRange                  = errors.New("target out of range")
	ErrEntityNotFound              = errors.New("entity not found")
	ErrComponentNotFound           = errors.New("component not found")
	ErrComponentCouldNotBeAsserted = errors.New("component assertion failed")
	ErrUnknownSkill                = errors.New("unknown skill")
	// ErrDelverOutOfPlay refuses a gameplay action from a delver who has died or
	// escaped. FS-77AB6 §Requirements 17.
	ErrDelverOutOfPlay = errors.New("delver is out of play")
	// ErrBelowRequiredLevel refuses equipping an item whose required level is
	// above the wearer's. FS-BDA7X §Requirements 32.
	ErrBelowRequiredLevel = errors.New("below the item's required level")
	// ErrCharacterSwitchMidRun refuses seating a member as another character in
	// a run they are already in: a run keeps the character it was entered with.
	// FS-BDA7X §Requirements 7.
	ErrCharacterSwitchMidRun = errors.New("cannot switch character mid-run")
	// ErrStillInPlay refuses an early leave by a delver who is still in the
	// delve: only a resolved one may go. FS-QPDKN §Requirements 14.
	ErrStillInPlay = errors.New("delver is still in play")
	// ErrAlreadyResolved refuses a chosen death by a delver already out of the
	// delve: dead, escaped or left behind. FS-9K8EZ §Requirements 12.
	ErrAlreadyResolved = errors.New("delver is already out of the delve")
	// ErrNotInThisWorld refuses acting on a member who has no body here.
	ErrNotInThisWorld = errors.New("member has no body in this world")
	// ErrItemNotCarried refuses equipping an item that is not in the delver's
	// own satchel: one lying in a pile or carried by someone else.
	ErrItemNotCarried = errors.New("item is not carried by the delver")
	// ErrItemNotWorn refuses unequipping an item the delver is not wearing.
	ErrItemNotWorn = errors.New("item is not worn by the delver")
	// ErrItemNotInContainer refuses picking up an item no container holds: one
	// a delver carries or wears, or one lying nowhere.
	ErrItemNotInContainer = errors.New("item lies in no container")
	// ErrContainerClosed refuses picking up an item from a closed container.
	ErrContainerClosed = errors.New("container is closed")
	// ErrItemNotEquippable refuses equipping an item no slot takes.
	ErrItemNotEquippable = errors.New("item fits no equipment slot")
	// ErrBagFull refuses a pickup or an unequip into a bag whose items and the
	// party's carried keys already come to BagCapacity. FS-HRH2J §Requirements
	// 32–34; FS-310T5 §F R30.
	ErrBagFull = errors.New("bag is full")
	// ErrCurrencyNotHeld refuses a take of currency the container no longer
	// holds, or never held: already taken, or none rolled. FS-T60CR §B R8.
	ErrCurrencyNotHeld = errors.New("container holds no such currency")

	// Floors
	ErrNoFloors = errors.New("this world has no floors")
	ErrTopFloor = errors.New("already on the top floor")
	// ErrNoSuchFloor refuses a floor change to a depth outside the run's
	// Spire, or to the floor the party already stands on. FS-2A6D8 §B.
	ErrNoSuchFloor = errors.New("no such floor to change to")
	// ErrPartyNotGathered refuses a climb while a living, non-escaped delver is
	// still away from the stairs. FS-F6F88 §Requirements 18.
	ErrPartyNotGathered = errors.New("party not gathered at the stairs")

	// Handoff seating
	// ErrNoSeat refuses seating a handoff arrival the run holds no seat for:
	// one it never expected, one already seated, or one whose seat was
	// released at the seat deadline. FS-K2HKP §Requirements 22-24.
	ErrNoSeat = errors.New("no seat for this player")
	// ErrCharacterNotSeatable refuses seating a handoff arrival whose
	// character has no class, or one no class config matches.
	ErrCharacterNotSeatable = errors.New("character cannot be seated")

	// Field visits (FS-X2F2H §B)
	// ErrNotAField refuses seating a visitor in a world that is not a field.
	ErrNotAField = errors.New("this world is not a field")
	// ErrAlreadyHere refuses seating a member who already has a body here.
	ErrAlreadyHere = errors.New("member already has a body in this world")
	// ErrNoLoadout refuses seating a visitor whose loadout was not read: a bare
	// body would clear the stored loadout when its visit settles (D27).
	ErrNoLoadout = errors.New("no loadout to seat the visitor with")
	// ErrNotAtGate refuses walking out of a field away from its entrance.
	ErrNotAtGate = errors.New("not at the entrance gate")
	// ErrFallen refuses walking out of a field while dead.
	ErrFallen = errors.New("fallen")
	// ErrUnknownGate refuses taking a gate this field world does not have
	// (FS-JMQ16 §B R7).
	ErrUnknownGate = errors.New("no gate there in this world")
	// ErrLootReserved refuses taking from a field drop pile still reserved for
	// someone else's kill. FS-X2F2H §Requirements 33.
	ErrLootReserved = errors.New("loot is reserved for its killer")
	// ErrNotYourLoot is a take from someone else's own copy of a personal
	// container (FS-RSRDG §Change: Tomb loot 2026-12-06 TL3).
	ErrNotYourLoot = errors.New("loot is another's own")
	// ErrUnknownDormantSlot refuses waking a dormant slot by a name its
	// field's layout does not lay. FS-THHST §E R20.
	ErrUnknownDormantSlot = errors.New("no dormant slot by that name")
	// ErrStampOutOfRange refuses a stamp asked for more or fewer of a part
	// than its shape has, rather than laying one it was not asked for.
	// FS-W7RM2 §C R10.
	ErrStampOutOfRange = errors.New("stamp part count out of range")
	// ErrCastlePlanInvalid refuses deriving a castle floor's walls from a plan
	// that cannot stand: two cells of one name, a door off its two cells'
	// shared edge or naming a cell the plan lacks, or a furnishing dressed as
	// anything but a furniture kind. FS-94CK3 §B R11.
	ErrCastlePlanInvalid = errors.New("castle floor plan invalid")
	// ErrContainerGuarded refuses opening a floor-1 chest while any monster its
	// room spawned as guards still stands. FS-KE075 §J Requirement 60.
	ErrContainerGuarded = errors.New("container is guarded")
	// ErrUndetected refuses an interact on what the party has not detected, a
	// secret door: answered as a target not found, since the client has no id
	// for it, and refused quietly. FS-5FZ4J §F R38.
	ErrUndetected = fmt.Errorf("target not detected: %w", ErrEntityNotFound)

	// queue
	ErrPlayerAlreadyInQueue = errors.New("player already in queue")
)
