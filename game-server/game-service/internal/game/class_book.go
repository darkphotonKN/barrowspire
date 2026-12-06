package game

import (
	"log/slog"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

// The class books, each class's pages in book order (ClassConfig.Book). The
// pages themselves are systems' classBooks table. FS-X2CMM §A R1, §B R9–R12.
var (
	mageBook = []components.PageID{
		components.PageWitchlight, components.PageFarHand, components.PageLevitate,
		components.PageBindingGlyph, components.PageRecall,
	}
	archerBook = []components.PageID{
		components.PageTrackersEye, components.PageBrew, components.PageCallTheHound,
	}
	mercenaryBook = []components.PageID{
		components.PagePickTheLock, components.PageStrikeADeal, components.PageTakeAContract,
	}
	warriorBook = []components.PageID{
		components.PageHeave, components.PageHardened, components.PageLongNight,
	}
)

// castSkill takes a cast_skill on the tick: a page id goes to the class book,
// anything else to the attack rows. Page ids are never attack kinds.
// FS-X2CMM §A R2, §F R35.
func (s *Session) castSkill(playerID uuid.UUID, cast types.PlayerCastSkillPayload) error {
	// a rolling delver's ability or page is dropped, unanswered (FS-7P736 §A R8)
	if s.rolling(playerID) {
		return nil
	}
	if page, ok := systems.BookPageOf(cast.SkillID); ok {
		s.castPage(playerID, page, cast)
		return nil
	}
	return s.handleCastSkill(playerID, cast.SkillID, cast.TargetX, cast.TargetY)
}

// castPage judges and resolves a book ability. Every world but the town: a
// run and a field (ADR-0118). A refusal sends nothing back, but for an entry
// point's, whose reason is told (refusePage), and a Recall outside a run by a
// mage the session knows in no party, told too once the book's own gates pass:
// a field holds strangers, and Recall pulls only the caster's party there
// (SameParty). FS-X2CMM §A R4, §E R25.
func (s *Session) castPage(playerID uuid.UUID, page systems.BookPage, cast types.PlayerCastSkillPayload) {
	if s.worldType == types.WorldTypeHub {
		slog.Debug("Refusing a book ability in the town", "session_id", s.ID, "player_id", playerID, "page", page.ID)
		return
	}

	s.mu.RLock()
	entityID, here := s.playerIDToEntitiesID[playerID]
	s.mu.RUnlock()
	if !here {
		return
	}
	caster, ok := s.EntityManager.GetEntity(entityID)
	if !ok {
		return
	}

	err := systems.NewBookSystem(s.EntityManager).Cast(systems.BookCast{
		Caster:          caster,
		Page:            page,
		TargetX:         cast.TargetX,
		TargetY:         cast.TargetY,
		Target:          s.pageTarget(cast.TargetID),
		CellSize:        s.bookCellSize(),
		BookGround:      s.bookGround(),
		PageEntryPoints: s.pageEntryPoints(),
	})
	if err != nil {
		slog.Debug("Refusing a book ability", "session_id", s.ID, "player_id", playerID, "page", page.ID, "reason", err)
		s.refusePage(playerID, err)
	}
}

// pageTarget is the entity a cast names, nil when it names none in this world:
// an entity id, or a delver's player id (the "id" every player state carries),
// so an ally page names a teammate, or its caster, as the client knows them.
// FS-X2CMM §C R13, R15.
func (s *Session) pageTarget(targetID string) *ecs.Entity {
	if targetID == "" {
		return nil
	}
	id, err := uuid.Parse(targetID)
	if err != nil {
		return nil
	}
	if target, ok := s.EntityManager.GetEntity(id); ok {
		return target
	}
	s.mu.RLock()
	entityID, isDelver := s.playerIDToEntitiesID[id]
	s.mu.RUnlock()
	if !isDelver {
		return nil
	}
	target, ok := s.EntityManager.GetEntity(entityID)
	if !ok {
		return nil
	}
	return target
}

// bookCellSize is the floor's cell edge, the unit of a page's range; a floor
// with no cell grid measures in the dungeon's cell. FS-X2CMM §B R12.
func (s *Session) bookCellSize() float64 {
	if floor, ok := systems.CurrentFloor(s.EntityManager.GetAllEntities()); ok && floor.CellSize > 0 {
		return floor.CellSize
	}
	return levelgen.DungeonFloor1Params.CellSize
}

// markCasts notes the health each casting delver takes into the tick's
// combat, so a hit that costs any breaks the cast after it. Never in the
// town: no page is cast there. FS-X2CMM §D R18.
func (s *Session) markCasts(entities []*ecs.Entity) {
	if s.worldType == types.WorldTypeHub {
		return
	}
	systems.NewBookSystem(s.EntityManager).MarkHealth(entities)
}

// advanceCasts counts the world's casts in progress on the tick, after its
// movement and combat: each breaks, completes with its effect, or counts the
// tick. attackers is the bodies whose attack or cast went off in the tick's
// combat. Nothing is sent, the next state showing the cast gone or its effect,
// but for a completed page an entry point refused, whose caster is told why
// as at an instant page's cast (refusePage). FS-X2CMM §D R16–R18.
func (s *Session) advanceCasts(deltaTime float64, entities []*ecs.Entity, attackers []uuid.UUID) {
	if s.worldType == types.WorldTypeHub {
		return
	}
	for _, refused := range systems.NewBookSystem(s.EntityManager).AdvanceCasts(deltaTime, entities, attackers, s.bookGround(), s.pageEntryPoints()) {
		slog.Debug("Refusing a book ability at its cast's end", "session_id", s.ID, "player_id", refused.Member, "reason", refused.Err)
		s.refusePage(refused.Member, refused.Err)
	}
}

// bookGround is the run's floor as a page reads it: its ground, the walk's own
// ground a move over it lands on (as a blink's does), and the combat's end to
// a charge in flight; on a dungeon floor its cells, where a delver whose
// afloat ends over a pit is set down and over which Heave shoves a stone
// block. FS-X2CMM §C R14, §E R25, §J R51, R52.
func (s *Session) bookGround() systems.BookGround {
	ground := systems.BookGround{
		Walkable:  s.pageGround,
		Ground:    s.movementSystem,
		EndCharge: s.combatSystem.EndCharge,
	}
	// a nil grid is no footing, never a footing holding a nil grid
	if s.navGrid != nil {
		ground.Footing = s.navGrid
		ground.Cells = s.navGrid
	}
	return ground
}

// pageEntryPoints is the session as the pages' world entry points: the
// contract, the open cage, the open reliquary, the lifted portcullis, the
// hire and Far Hand's reach, each the page's own one-method port, and who
// counts as a caster's party. FS-X2CMM §J R50, R55–R57; FS-9TR4A §B R18,
// §C R24; ADR-0118.
func (s *Session) pageEntryPoints() systems.PageEntryPoints {
	return systems.PageEntryPoints{Contracts: s, Cages: s, Reliquaries: s, Portcullises: s, Hires: s, FarReach: s, Party: s}
}

// SameParty is whether a and b are of one party for a page: who a Recall
// pulls and who an ally page names. In a run, every delver in play, as it
// always was (FS-X2CMM §E R25, §C R15): a run's roster is its party. Anywhere
// else only members of one party as the pod's party membership last named
// it, so a stranger is never pulled nor named, and SameParty(p, p) is false
// for a player it names in no party (ADR-0118).
func (s *Session) SameParty(a, b *ecs.Entity) bool {
	if s.worldType == types.WorldTypeRun {
		return true
	}
	partyOf := s.partySnapshot()
	party, grouped := partyOf[delverOf(a).MemberID]
	if !grouped {
		return false
	}
	theirs, ok := partyOf[delverOf(b).MemberID]
	return ok && theirs == party
}

// partySnapshot is the pod's party membership as last published, player id
// to party id; empty without a party view.
func (s *Session) partySnapshot() map[uuid.UUID]uuid.UUID {
	if s.parties == nil {
		return nil
	}
	return s.parties.Snapshot()
}

// pageGround is whether a ground page's point is ground a body could stand
// on: a walkable cell of a dungeon floor, inside the bounds of a floor of
// buildings, and in neither case inside a wall. FS-X2CMM §C R14.
func (s *Session) pageGround(x, y float64) bool {
	s.mu.RLock()
	dungeon, width, height := s.dungeon, s.mapWidth, s.mapHeight
	s.mu.RUnlock()

	if dungeon != nil {
		if dungeon.regionAt(x, y) == 0 {
			return false
		}
	} else if x < 0 || y < 0 || x >= width || y >= height {
		return false
	}
	return !systems.PointInWall(s.EntityManager.GetAllEntities(), x, y)
}
