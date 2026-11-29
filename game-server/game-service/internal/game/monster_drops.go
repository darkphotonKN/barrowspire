package game

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

// monsterDrops is the kill consumer that rolls each kill record's plunder
// once and lays its items in a drop pile where the monster fell, its gold and
// gem going to the currency seam, which holds them on that pile (or on one of
// their own) for its first opener. FS-4R9M9 §Requirements 44–46; FS-KX24C §A
// R1, §E R19–R20. It runs on the run's tick (KillConsumer), so it changes the
// world without the session lock and never blocks. The killer's own state does
// not matter, the loot still lands, but for a blessed killer's better chance
// (FS-5FZ4J §G R44).
type monsterDrops struct {
	s *Session
	r lootRand // the chance, count and type rolls
}

func newMonsterDrops(s *Session, r lootRand) *monsterDrops {
	return &monsterDrops{s: s, r: r}
}

func (m *monsterDrops) ConsumeKill(record systems.KillRecord) {
	table, ok := monsterDropFor(record)
	if !ok {
		return
	}

	// its item and potion chances take the floor factor (FS-M8CSE §F R29), a
	// blessed killer's better chance (FS-5FZ4J §G R44) and the party bonus,
	// counted now (FS-KX24C §A R8, §C R13–R14)
	bonus := m.s.partyBonus()
	factor := floorFactor(record.Floor) * bonus
	if m.killerBlessed(record.KillerMemberID) {
		factor *= BlessingDropFactor
	}
	plunder := m.s.rollKillDrop(m.r, table, factor, fabledChanceFor(record), record.Level)
	// its gold and gem chances take none of them; the gold amount takes the
	// party bonus (FS-KX24C §A R6–R8, §C R14)
	plunder.Gold, plunder.Gem = rollCurrency(m.r, table.Currency, record.Floor, bonus)

	// a pile for an item or a potion (FS-KX24C §E R19); the seam holds the
	// currency on it, or lays one for currency alone (FS-T60CR §B R8)
	from := plunderSource{X: record.X, Y: record.Y, KillerMemberID: record.KillerMemberID}
	if len(plunder.Items) > 0 {
		from.ContainerID = CreateDropPileEntity(m.s.EntityManager, record.X, record.Y, plunder.Items).ID
	}
	m.s.takeRunCurrency(plunder, from, uuid.Nil)
}

// killerBlessed is whether the member credited with a kill carries the
// Blessing; a killer who died since has lost it.
func (m *monsterDrops) killerBlessed(memberID uuid.UUID) bool {
	if memberID == uuid.Nil {
		return false
	}
	for _, entity := range m.s.EntityManager.GetAllEntities() {
		pc, ok := entity.GetComponent(ecs.ComponentTypePlayer)
		if ok && pc.(*components.PlayerComponent).MemberID == memberID {
			return systems.Blessed(entity)
		}
	}
	return false
}

/**
* rollKillDrop rolls one kill's plunder against a drop table row: its items,
* then its potion, each at the row's chance times factor, capped at 1. factor
* is the floor factor (FS-M8CSE §F R29) times the Blessing (FS-5FZ4J §G R44)
* times the party bonus (FS-KX24C §C R14) for a run, the place's drop factor
* for a field (FS-X2F2H §Requirements 31).
* Item count, type split and rarity source are the row's, the item level the
* kill's, and each item tests fabledChance on its own (FS-M8CSE §G R31); the
* potion tests none. It makes the items and the potion; the plunder holds none
* when both rolls fail or nothing was eligible. FS-KX24C §A R1, R3, R5, R8.
*
* Draws, in order, from r: the item chance, when below 1; on a hit the count,
* when the row's range has more than one; then each item's type draw; then
* rollPotionBucket's (FS-KX24C §A R10).
**/
func (s *Session) rollKillDrop(r lootRand, table MonsterDrop, factor, fabledChance float64, level int) Plunder {
	items := s.rollKillItems(r, table, min(table.ItemChance*factor, 1), fabledChance, level)
	return Plunder{Items: append(items, s.rollPotionBucket(r, min(table.PotionChance*factor, 1))...)}
}

// rollKillItems is a kill's items bucket at the chance given: none on a miss,
// else the row's count, each item rolled as rollItemsBucket rolls it.
func (s *Session) rollKillItems(r lootRand, table MonsterDrop, chance, fabledChance float64, level int) []uuid.UUID {
	if chance < 1 && r.Float64() >= chance {
		return nil
	}

	n := table.MinItems
	if table.MaxItems > table.MinItems {
		n += r.IntN(table.MaxItems - table.MinItems + 1)
	}

	drop := lootDrop{ItemLevel: level, Source: table.Source, FabledChance: fabledChance}
	return s.rollItemsBucket(r, n, table.TypeSplit, drop)
}

// fabledChanceFor is a Spire kill's Fabled chance per item: Vorsk's own on any
// floor, Daa'gon's own, else any other boss's or an elite's on the floors that
// allow them, each times the floor factor; anything else rolls none.
// FS-M8CSE §G R32; FS-3103M §G R22.
func fabledChanceFor(record systems.KillRecord) float64 {
	var base float64
	switch {
	case record.Archetype == components.MonsterArchetypeDemon:
		base = VorskFabledChance
	case record.Archetype == components.MonsterArchetypeDaagon:
		base = DaagonFabledChance
	case record.Boss:
		if record.Floor >= BossFabledMinFloor {
			base = BossFabledChance
		}
	case record.Elite && record.Floor >= EliteFabledMinFloor:
		base = EliteFabledChance
	}
	return base * floorFactor(record.Floor)
}

// monsterDropFor is the drop table row a kill rolls: none for a contract's
// mark, whose reward is Contract Settled (FS-4EC7Z §E R19); Vorsk's own, else
// a top boss's (the top floor's champion, Daa'gon), else the boss's (a Blood
// Demon), else an elite's, else its archetype's. FS-3103M §G R21; FS-KX24C §B
// R11.
func monsterDropFor(record systems.KillRecord) (MonsterDrop, bool) {
	switch {
	case record.Archetype == components.MonsterArchetypeContractMark:
		return MonsterDrop{}, false
	case record.Archetype == components.MonsterArchetypeDemon:
		return VorskMonsterDrop, true
	case record.Boss && (record.Champion || record.Archetype == components.MonsterArchetypeDaagon):
		return TopBossMonsterDrop, true
	case record.Boss:
		return BossMonsterDrop, true
	case record.Elite:
		return EliteMonsterDrop, true
	}
	table, ok := MonsterDrops[record.Archetype]
	return table, ok
}

// pickItemType draws one item type by weight.
func pickItemType(r lootRand, split []ItemTypeWeight) types.ItemType {
	total := 0
	for _, w := range split {
		total += w.Weight
	}
	if total <= 0 {
		return ""
	}
	x := r.IntN(total)
	for _, w := range split {
		if x < w.Weight {
			return w.ItemType
		}
		x -= w.Weight
	}
	return split[len(split)-1].ItemType
}
