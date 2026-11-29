package game

/**
* partyBonus is what a Spire roll made now multiplies a kill's item and potion
* chances and every gold amount by: 1 + PartyBonusPerMember for each delver in
* play on the floor past the first, at most PartyBonusMaxExtra of them, so 1.0
* solo, 1.2 for two, 1.4 for three. Counted at the roll (delversInPlay:
* alive, not escaped, not left behind); allies, captives and the hound are not
* delvers. Never a container's item count or potion chance, never a gem
* chance, never a field's roll. FS-KX24C §C R13–R15.
*
* It reads the entity manager as the kill consumer does, with no session lock,
* and draws nothing.
**/
func (s *Session) partyBonus() float64 {
	extra := min(PartyBonusMaxExtra, max(0, s.delversInPlay()-1))
	return 1 + PartyBonusPerMember*float64(extra)
}
