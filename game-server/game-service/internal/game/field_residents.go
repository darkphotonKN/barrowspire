package game

import "github.com/darkphotonKN/barrowspire-server/game-service/common/constants"

// MaxFieldResidents is the most field residents one field world lays: Ain
// Veshan's five fit under it, every other field lays its one. A tuning value
// from here on. FS-R1SG7 §D R19 (supersedes FS-6J5F3 §B R13's one).
const MaxFieldResidents = 8

// standResidents creates each field resident as the town's fixed resident is
// created: function "", no wander region, no velocity, the NPC talk range;
// npcs[] carries them as it carries the town's. Its point is recorded as
// occupied, so nothing placed later lands on it. FS-6J5F3 §B R11.
func (s *Session) standResidents(residents []FixedResident) {
	for _, resident := range residents {
		CreateFixedResidentEntity(s.EntityManager, resident)
		s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas,
			centredArea(resident.X, resident.Y, constants.PlayerRadius, constants.PlayerRadius))
	}
}
