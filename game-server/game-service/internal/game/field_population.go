package game

import (
	"errors"
	"fmt"
	"log/slog"
	"math"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

/**
* fieldPopulation is a field channel's monsters: one per spawn point, each
* point refilled its place's delay after its monster dies (FS-X2F2H
* §Requirements 26–27); one per patrol, which is a spawn point on its route's
* first point whose monster walks the route (FS-THHST §D R16); one per boss
* point, a spawn point holding its named boss on its own long delay (FS-THHST
* §F R24); its camps, each standing all its members again its delay after
* the last of them dies (FS-THHST §B R9); and its dormant slots, each a prop
* whose monster rises when a player comes near and lies in it again its
* place's delay after it dies (FS-THHST §E R18–R21). It is fed by the
* place alone (its layout, creature table, band and factor), so every field,
* the Meadows and FS-3QHQZ's Forest alike, populates through it, and every
* placement's timer runs on its one clock (FS-THHST §A R2).
*
* Built and filled as the channel is built, then touched by the world's tick
* alone.
**/
type fieldPopulation struct {
	em      *ecs.EntityManager
	place   FieldPlace
	rng     populationRand
	spawns  []fieldSpawn
	camps   []fieldCamp
	dormant []fieldDormant
}

// fieldSpawn is one one-monster placement: where it stands, its elite rule,
// its own creature table (none: the place's), the route its monster walks
// (nil but for a patrol), the boss it holds in place of a roll (nil but for a
// boss point), the living monster it holds (uuid.Nil once that one has died),
// and how long until it rolls the next.
type fieldSpawn struct {
	at        FieldPoint
	elite     FieldElite
	creatures []FieldCreature
	patrol    *components.Patrol
	boss      *FieldBoss
	monster   uuid.UUID
	refillIn  float64 // s
}

// fieldCamp is one camp (FS-THHST §B): what it was laid as, the tag its
// members carry, the living monster on each spot (uuid.Nil once that one has
// died), and how long, once all are dead, until it stands them all again.
type fieldCamp struct {
	FieldCamp
	tag       uuid.UUID
	members   []uuid.UUID
	respawnIn float64 // s
}

/**
* fieldDormant is one dormant slot (FS-THHST §E): what it was laid as, its
* prop's entity, whose Occupied is the slot's own (set while its monster lies
* unwoken, and no monster exists for it then), the monster it woke (uuid.Nil
* while none stands), and, while neither, how long until it is occupied
* again. A slot whose prop has gone from the world is stopped for good.
**/
type fieldDormant struct {
	FieldDormant
	prop    uuid.UUID
	monster uuid.UUID
	rearmIn float64 // s
	stopped bool
}

// newFieldPopulation is the layout's spawn points, standard ones first under
// the place's rule, then its elite ones, always elite and rolled from the
// place's EliteCreatures when it names any, then its patrols under
// the place's rule, then its boss points; then its camps, each tagged as its
// own; then its dormant slots, each prop standing occupied from here on.
func newFieldPopulation(em *ecs.EntityManager, place FieldPlace, layout FieldLayout, rng populationRand) *fieldPopulation {
	spawns := make([]fieldSpawn, 0, len(layout.SpawnPoints)+len(layout.EliteSpawnPoints)+len(layout.Patrols)+len(layout.Bosses))
	for _, at := range layout.SpawnPoints {
		spawns = append(spawns, fieldSpawn{at: at, elite: place.StandardElites})
	}
	for _, at := range layout.EliteSpawnPoints {
		spawns = append(spawns, fieldSpawn{at: at, elite: FieldEliteAlways, creatures: place.EliteCreatures})
	}
	for _, patrol := range layout.Patrols {
		spawns = append(spawns, patrolSpawn(place, patrol))
	}
	for _, boss := range layout.Bosses {
		spawns = append(spawns, fieldSpawn{at: boss.At, boss: &boss})
	}

	camps := make([]fieldCamp, 0, len(layout.Camps))
	for _, camp := range layout.Camps {
		camps = append(camps, fieldCamp{FieldCamp: camp, tag: uuid.New(), members: make([]uuid.UUID, len(camp.Spots))})
	}

	dormant := make([]fieldDormant, 0, len(layout.Dormant))
	for _, slot := range layout.Dormant {
		entity := CreateDormantPropEntity(em, slot.Prop, slot.At.X, slot.At.Y)
		dormant = append(dormant, fieldDormant{FieldDormant: slot, prop: entity.ID})
	}
	return &fieldPopulation{em: em, place: place, rng: rng, spawns: spawns, camps: camps, dormant: dormant}
}

// fill stands a freshly rolled monster on every spawn point and every camp
// spot: the field at boot, before anyone can be in it. R26; FS-THHST R2.
func (p *fieldPopulation) fill() {
	for i := range p.spawns {
		p.refill(&p.spawns[i])
	}
	for i := range p.camps {
		p.standCamp(&p.camps[i])
	}
}

/**
* update is the spawn points' share of a tick. A point whose monster died this
* tick starts its delay; a point whose delay has run out rolls a new monster,
* unless a player in play stands within MonsterDelverExclusion of it, in which
* case it waits and tries again each FieldRespawnRetry (R27, D26). A point never
* holds two: it rolls only once its last monster is dead, and a corpse clears
* (MonsterCorpseLifetime) long before the delay runs out.
*
* Its camps and dormant slots run after its points, each by its own rule
* (campDue, tickDormant), against the bodies in play measured once a tick.
*
* deltaTime may be a waking field's whole sleep, credited at once (FS-JMQ16
* §F R24): every point and camp that fell due while it slept fills now, under
* the same exclusion rule against the bodies now there.
**/
func (p *fieldPopulation) update(deltaTime float64, entities []*ecs.Entity) {
	var players []inPlayBody
	measured := false
	inPlay := func() []inPlayBody {
		if !measured {
			players = inPlayBodies(entities)
			measured = true
		}
		return players
	}

	for i := range p.spawns {
		spawn := &p.spawns[i]

		if spawn.monster != uuid.Nil {
			if p.alive(spawn.monster) {
				continue
			}
			spawn.monster = uuid.Nil
			spawn.refillIn = p.spawnDelay(spawn)
			continue
		}

		spawn.refillIn -= deltaTime
		if spawn.refillIn > 0 {
			continue
		}

		if withinAny(spawn.at, inPlay(), MonsterDelverExclusion) {
			spawn.refillIn = FieldRespawnRetry
			continue
		}

		p.refill(spawn)
	}

	for i := range p.camps {
		camp := &p.camps[i]
		if !p.campDue(camp, deltaTime) {
			continue
		}

		if withinAny(camp.Centre, inPlay(), MonsterDelverExclusion) {
			camp.respawnIn = FieldRespawnRetry
			continue
		}

		p.standCamp(camp)
	}

	for i := range p.dormant {
		p.tickDormant(&p.dormant[i], deltaTime, inPlay)
	}
}

/**
* tickDormant is one dormant slot's share of a tick (FS-THHST §E R19, R21). A
* slot whose risen monster died this tick starts the place's delay; one whose
* delay has run out is occupied again, unless a player in play stands within
* MonsterDelverExclusion of its prop, then it waits and tries again each
* FieldRespawnRetry (§A R4). An occupied slot wakes on the nearest player in
* play within its wake radius, a fallen one never counting. A risen monster
* that lives keeps its slot open, however far it wanders. A slot whose prop
* is gone does nothing.
**/
func (p *fieldPopulation) tickDormant(slot *fieldDormant, deltaTime float64, inPlay func() []inPlayBody) {
	prop, ok := p.dormantProp(slot)
	if !ok {
		return
	}

	switch {
	case slot.monster != uuid.Nil:
		if p.alive(slot.monster) {
			return
		}
		slot.monster = uuid.Nil
		slot.rearmIn = p.respawnDelay()

	case prop.Occupied:
		if waker, ok := nearestWithin(slot.At, inPlay(), dormantWakeRadius(slot)); ok {
			p.rise(slot, prop, waker)
		}

	default:
		slot.rearmIn -= deltaTime
		if slot.rearmIn > 0 {
			return
		}
		if withinAny(slot.At, inPlay(), MonsterDelverExclusion) {
			slot.rearmIn = FieldRespawnRetry
			return
		}
		prop.Occupied = true
	}
}

/**
* dormantProp is the slot's prop, looked up in the world. Not ok once it is
* gone: the slot stops then, and says so the first time it is found gone.
**/
func (p *fieldPopulation) dormantProp(slot *fieldDormant) (*components.DormantPropComponent, bool) {
	if slot.stopped {
		return nil, false
	}
	if entity, ok := p.em.GetEntity(slot.prop); ok {
		if dc, ok := entity.GetComponent(ecs.ComponentTypeDormantProp); ok {
			return dc.(*components.DormantPropComponent), true
		}
	}

	slot.stopped = true
	slog.Error("Field dormant slot stopped: its prop is gone",
		"field", p.place.ID, "slot", slot.Name, "x", slot.At.X, "y", slot.At.Y)
	return nil, false
}

/**
* wakeDormant wakes the dormant slots of these names on waker, with the same
* rise an approach starts (FS-THHST §E R20): the seam a boss's signature move
* calls its chamber's dead through. A slot not occupied, its monster up or not
* yet back, is skipped, as is a stopped one. A name the layout lays no slot
* by is an error (ErrUnknownDormantSlot, naming each), returned once every
* slot named is woken.
**/
func (p *fieldPopulation) wakeDormant(names []string, waker uuid.UUID) error {
	var unknown []error
	for _, name := range names {
		i := slices.IndexFunc(p.dormant, func(slot fieldDormant) bool { return slot.Name == name })
		if i < 0 {
			unknown = append(unknown, fmt.Errorf("%w: %q", ErrUnknownDormantSlot, name))
			continue
		}
		slot := &p.dormant[i]
		if prop, ok := p.dormantProp(slot); ok && prop.Occupied {
			p.rise(slot, prop, waker)
		}
	}
	return errors.Join(unknown...)
}

/**
* WakeCourt is the wake seam as a boss's call reaches it (FS-RSRDG §D R26-R27;
* systems.Court): every dormant slot standing within the chamber of the boss
* point whose monster king is, by name, wakes on waker, an unoccupied one
* skipped. A king no boss point holds, or a name the seam does not know, is
* logged, the rest of the call landing.
**/
func (p *fieldPopulation) WakeCourt(king, waker uuid.UUID) {
	i := slices.IndexFunc(p.spawns, func(spawn fieldSpawn) bool { return spawn.boss != nil && spawn.monster == king })
	if i < 0 {
		slog.Error("Field wake call from no boss point's monster: nothing woken", "field", p.place.ID, "monster", king)
		return
	}
	boss := p.spawns[i].boss
	if err := p.wakeDormant(p.court(boss), waker); err != nil {
		slog.Error("Field wake call named a slot the layout lays none by", "field", p.place.ID, "boss", boss.Name, "error", err)
	}
}

// court is the names of the dormant slots standing within the boss's chamber.
func (p *fieldPopulation) court(boss *FieldBoss) []string {
	chamber := bossChamber(boss)
	var names []string
	for _, slot := range p.dormant {
		if math.Hypot(slot.At.X-chamber.X, slot.At.Y-chamber.Y) <= chamber.Radius {
			names = append(names, slot.Name)
		}
	}
	return names
}

/**
* rise wakes an occupied slot on waker (FS-THHST §E R19): a monster rolled
* from the slot's table or, with none, the place's, under the place's band
* and elite rule (§A R3), stands on the prop, homed there, rising; the slot
* is no longer occupied. A creature with no stat sheet stands nothing: the
* slot is left open and is occupied again after the place's delay, loudly.
**/
func (p *fieldPopulation) rise(slot *fieldDormant, prop *components.DormantPropComponent, waker uuid.UUID) {
	prop.Occupied = false

	monster := p.roll(slot.Creatures, p.place.StandardElites)
	if _, known := monsterSheets[monster.Archetype]; !known {
		slog.Error("Field dormant slot woke nothing: no sheet for its creature",
			"field", p.place.ID, "archetype", monster.Archetype, "x", slot.At.X, "y", slot.At.Y)
		slot.rearmIn = p.respawnDelay()
		return
	}

	monster.X, monster.Y = slot.At.X, slot.At.Y
	entity := CreateMonsterEntity(p.em, monster)
	mc, _ := entity.GetComponent(ecs.ComponentTypeEnemy)
	risen := mc.(*components.MonsterComponent)
	risen.Action = components.MonsterActionRise
	risen.RiseRemaining = FieldRiseDuration
	risen.Waker = waker
	slot.monster = entity.ID
}

// dormantWakeRadius is the slot's own wake radius, or the default where it
// names none.
func dormantWakeRadius(slot *fieldDormant) float64 {
	if slot.WakeRadius > 0 {
		return slot.WakeRadius
	}
	return FieldDormantWakeRadius
}

/**
* campDue is whether the camp's respawn is due this tick (FS-THHST §B R9). A
* member that died is let go and its spot stays empty; the tick the last of
* them dies starts the camp's delay, which then counts down with every
* member dead. A half-cleared camp is never due.
**/
func (p *fieldPopulation) campDue(camp *fieldCamp, deltaTime float64) bool {
	standing := false
	for i, id := range camp.members {
		if id == uuid.Nil {
			continue
		}
		if p.alive(id) {
			return false
		}
		camp.members[i] = uuid.Nil
		standing = true
	}
	if standing {
		// the last of them fell this tick
		camp.respawnIn = p.campRespawnDelay(camp)
		return false
	}

	camp.respawnIn -= deltaTime
	return camp.respawnIn <= 0
}

/**
* patrolSpawn is a patrol as a spawn point (FS-THHST §D R16): on its route's
* first point, its anchor for the respawn wait (§A R4), under the place's
* elite rule and delay, rolling from its own table when it names one (§A R3),
* its monster walking the route at its pause or the default.
**/
func patrolSpawn(place FieldPlace, patrol FieldPatrol) fieldSpawn {
	route := components.Patrol{Points: make([]components.PatrolPoint, len(patrol.Route)), Pause: patrol.Pause}
	for i, at := range patrol.Route {
		route.Points[i] = components.PatrolPoint{X: at.X, Y: at.Y}
	}
	if route.Pause <= 0 {
		route.Pause = FieldPatrolPause
	}
	return fieldSpawn{at: patrol.Route[0], elite: place.StandardElites, creatures: patrol.Creatures, patrol: &route}
}

/**
* refill stands a freshly rolled monster on the point, walking the point's
* route if it has one, or the point's boss in its chamber. A creature with no
* stat sheet is never spawned as a sheetless monster: the point stays empty
* and tries again after its delay, loudly.
**/
func (p *fieldPopulation) refill(spawn *fieldSpawn) {
	monster := p.next(spawn)
	if _, known := monsterSheets[monster.Archetype]; !known {
		slog.Error("Field spawn point left empty: no sheet for its creature",
			"field", p.place.ID, "archetype", monster.Archetype, "x", spawn.at.X, "y", spawn.at.Y)
		spawn.refillIn = p.spawnDelay(spawn)
		return
	}

	monster.X, monster.Y = spawn.at.X, spawn.at.Y
	entity := CreateMonsterEntity(p.em, monster)
	mc, _ := entity.GetComponent(ecs.ComponentTypeEnemy)
	placed := mc.(*components.MonsterComponent)
	if spawn.patrol != nil {
		// a copy: each monster its own place on the loop, from its first point
		placed.Patrol = *spawn.patrol
	}
	if spawn.boss != nil {
		// a tether of one: its group is itself (FS-THHST §C R11, §F R27)
		placed.Tether = bossChamber(spawn.boss)
	}
	spawn.monster = entity.ID
}

// next is what the point holds next: its boss, or a roll from its own table
// or, with none, the place's, under its elite rule.
func (p *fieldPopulation) next(spawn *fieldSpawn) MonsterConfig {
	if spawn.boss != nil {
		return bossMonster(p.place, spawn.boss)
	}
	return p.roll(spawn.creatures, spawn.elite)
}

// roll is a monster from creatures or, with none, the place's table, in the
// place's band, under rule (FS-THHST §A R3).
func (p *fieldPopulation) roll(creatures []FieldCreature, rule FieldElite) MonsterConfig {
	place := p.place
	if len(creatures) > 0 {
		place.Creatures = creatures
	}
	return rollFieldSpawn(p.rng, place, rule)
}

/**
* bossMonster is a boss point's boss (FS-THHST §F R24–R25): its creature,
* name and level as the point lays them, a boss and never an elite, its stats
* the champion promotion of its sheet at its level, then the place's stat
* factor. It is a champion in the Spire's sense, so its kill pays the Demon's
* base at the boss multiplier, as a champion's does (FS-C8VM7 §D R31).
* Nothing is drawn.
**/
func bossMonster(place FieldPlace, boss *FieldBoss) MonsterConfig {
	return MonsterConfig{
		Archetype:  boss.Creature,
		Level:      boss.Level,
		Name:       boss.Name,
		Boss:       true,
		Champion:   true,
		StatFactor: place.StatFactor,
	}
}

// bossChamber is a boss's tether: its chamber's centre, or its point where
// it names none, at its chamber's radius or the default.
func bossChamber(boss *FieldBoss) components.Tether {
	tether := components.Tether{X: boss.At.X, Y: boss.At.Y, Radius: boss.Chamber.Radius}
	if centre := boss.Chamber.Centre; centre != nil {
		tether.X, tether.Y = centre.X, centre.Y
	}
	if tether.Radius <= 0 {
		tether.Radius = FieldBossChamberRadius
	}
	return tether
}

/**
* standCamp stands a freshly rolled monster on every spot of the camp at once,
* each tagged with the camp and tethered to its centre (FS-THHST §C R11):
* the spot's own creature or a roll from the camp's table or, with none, the
* place's, in the camp's band or, with none, the place's, under the spot's
* elite rule or, with none, the place's (FS-THHST §A R3; FS-X2F2H §Change: A
* sprawling Meadows R76; FS-W7RM2 §D R16). A creature with no stat sheet
* stands none of them: the camp stays empty and tries again after its delay,
* loudly, as refill does for a spawn point.
**/
func (p *fieldPopulation) standCamp(camp *fieldCamp) {
	place := p.place
	if len(camp.Creatures) > 0 {
		place.Creatures = camp.Creatures
	}
	if camp.MinLevel > 0 {
		place.MinLevel, place.MaxLevel = camp.MinLevel, camp.MaxLevel
	}

	rolled := make([]MonsterConfig, len(camp.Spots))
	for i, spot := range camp.Spots {
		monster := rollFieldSpawn(p.rng, spotPlace(place, spot), spotElite(place, spot))
		if _, known := monsterSheets[monster.Archetype]; !known {
			slog.Error("Field camp left empty: no sheet for its creature",
				"field", p.place.ID, "archetype", monster.Archetype, "x", camp.Centre.X, "y", camp.Centre.Y)
			camp.respawnIn = p.campRespawnDelay(camp)
			return
		}
		monster.X, monster.Y = spot.At.X, spot.At.Y
		rolled[i] = monster
	}

	tether := components.Tether{X: camp.Centre.X, Y: camp.Centre.Y, Radius: campTetherRadius(camp)}
	for i, monster := range rolled {
		entity := CreateMonsterEntity(p.em, monster)
		mc, _ := entity.GetComponent(ecs.ComponentTypeEnemy)
		member := mc.(*components.MonsterComponent)
		member.Camp, member.Tether = camp.tag, tether
		camp.members[i] = entity.ID
	}
}

// spotPlace is the place a camp spot rolls from: its own creature alone where
// it names one, else the camp's place as it is.
func spotPlace(place FieldPlace, spot FieldCampSpot) FieldPlace {
	if spot.Archetype != "" {
		place.Creatures = []FieldCreature{{Archetype: spot.Archetype}}
	}
	return place
}

// spotElite is a camp spot's elite rule: its own where it names one, else the
// place's.
func spotElite(place FieldPlace, spot FieldCampSpot) FieldElite {
	if spot.Elite != nil {
		return *spot.Elite
	}
	return place.StandardElites
}

// campTetherRadius is the camp's own tether radius, or the camp default where
// it names none.
func campTetherRadius(camp *fieldCamp) float64 {
	if camp.TetherRadius > 0 {
		return camp.TetherRadius
	}
	return FieldCampTetherRadius
}

// campRespawnDelay is the camp's own delay, or the camp default where it names
// none.
func (p *fieldPopulation) campRespawnDelay(camp *fieldCamp) float64 {
	if camp.RespawnDelay > 0 {
		return camp.RespawnDelay
	}
	return FieldCampRespawnDelay
}

// spawnDelay is how long the point stays empty after its monster dies: a boss
// point's own delay or the boss default, else the place's.
func (p *fieldPopulation) spawnDelay(spawn *fieldSpawn) float64 {
	if spawn.boss == nil {
		return p.respawnDelay()
	}
	if spawn.boss.RespawnDelay > 0 {
		return spawn.boss.RespawnDelay
	}
	return FieldBossRespawnDelay
}

// respawnDelay is the place's delay, or the field default where it names none.
func (p *fieldPopulation) respawnDelay() float64 {
	if p.place.RespawnDelay > 0 {
		return p.place.RespawnDelay
	}
	return FieldRespawnDelay
}

// alive is whether the monster is still standing: in the world and not lying dead.
func (p *fieldPopulation) alive(id uuid.UUID) bool {
	entity, ok := p.em.GetEntity(id)
	if !ok {
		return false
	}
	mc, ok := entity.GetComponent(ecs.ComponentTypeEnemy)
	return ok && mc.(*components.MonsterComponent).Action != components.MonsterActionDead
}

// withinAny is whether any of the bodies stands closer than r to at.
func withinAny(at FieldPoint, bodies []inPlayBody, r float64) bool {
	for _, b := range bodies {
		if math.Hypot(at.X-b.transform.X, at.Y-b.transform.Y) < r {
			return true
		}
	}
	return false
}

// nearestWithin is the body standing nearest at, no farther than r; not ok
// with none. A tie goes to either.
func nearestWithin(at FieldPoint, bodies []inPlayBody, r float64) (uuid.UUID, bool) {
	best, bestDistance := uuid.Nil, math.Inf(1)
	for _, b := range bodies {
		if d := math.Hypot(at.X-b.transform.X, at.Y-b.transform.Y); d <= r && d < bestDistance {
			best, bestDistance = b.id, d
		}
	}
	return best, best != uuid.Nil
}

// refillSpawnPoints runs a field channel's spawn points on its tick; the hub and
// a run have none.
func (s *Session) refillSpawnPoints(deltaTime float64, entities []*ecs.Entity) {
	s.mu.RLock()
	population := s.fieldPopulation
	s.mu.RUnlock()

	if population != nil {
		population.update(deltaTime, entities)
	}
}

// rollFieldMonster rolls what one of the place's standard spawn points holds
// next, under the place's standard elite rule.
func rollFieldMonster(rng populationRand, place FieldPlace) MonsterConfig {
	return rollFieldSpawn(rng, place, place.StandardElites)
}

/**
* rollFieldSpawn rolls what a field's spawn point holds next (FS-X2F2H
* §Requirements 28, FS-3QHQZ §Requirements 17): the archetype from the place's
* creature table, the level uniform in its band, and whether it is an elite by
* the point's rule: at the Spire's floor-1 chance read live, never, or always.
* Who is in the field does not matter: a field is not party-scaled. The place's
* stat factor rides along to the one place it is applied (monsterStats.scaled),
* and an elite's multipliers go on top of it there.
*
* Draws, in order: the creature, the level, the elite roll (a rolled point
* only), the prefix (an elite only), the look (a bandit only, FS-W7RM2 §D R15).
**/
func rollFieldSpawn(rng populationRand, place FieldPlace, rule FieldElite) MonsterConfig {
	archetype := pickCreature(rng, place.Creatures)

	monster := MonsterConfig{
		Archetype:  archetype,
		Level:      place.MinLevel + rng.IntN(max(place.MaxLevel-place.MinLevel+1, 1)),
		StatFactor: place.StatFactor,
	}

	if fieldElite(rng, rule) {
		prefixes := place.ElitePrefixes
		if len(prefixes) == 0 {
			prefixes = FieldElitePrefixes
		}
		monster.Elite = true
		monster.Name = prefixes[rng.IntN(len(prefixes))] + " " + monsterSheets[archetype].Name
	}
	monster.Look = fieldLook(rng, archetype)

	return monster
}

// fieldElite is whether a point's roll comes elite under its rule. Only a
// rolled point draws.
func fieldElite(rng populationRand, rule FieldElite) bool {
	switch rule {
	case FieldEliteAlways:
		return true
	case FieldEliteNever:
		return false
	}
	return rng.Float64() < eliteChance(1)
}

// pickCreature draws one archetype from a creature table by weight; a row with
// no weight counts as 1. One draw, even for a table of one.
func pickCreature(rng populationRand, table []FieldCreature) components.MonsterArchetype {
	if len(table) == 0 {
		return ""
	}

	weight := func(c FieldCreature) float64 {
		if c.Weight <= 0 {
			return 1
		}
		return c.Weight
	}

	total := 0.0
	for _, creature := range table {
		total += weight(creature)
	}

	x := rng.Float64() * total
	for _, creature := range table {
		if x < weight(creature) {
			return creature.Archetype
		}
		x -= weight(creature)
	}
	return table[len(table)-1].Archetype
}
