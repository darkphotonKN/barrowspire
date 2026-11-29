package components

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

// MonsterArchetype is what kind of monster it is: picks its stat sheet, and on
// the client its sheet and size tier. FS-77AB6 §Requirements 19.
type MonsterArchetype string

const (
	MonsterArchetypeGhoul MonsterArchetype = "ghoul"
	MonsterArchetypeTroll MonsterArchetype = "troll"
	// the tower's own dead, in the Spire's rolled mix: new names on the Forest's
	// models, and never rolled in a field (FS-M8CSE §D R17, R21)
	MonsterArchetypeBarrowThrall MonsterArchetype = "barrow_thrall"
	MonsterArchetypeSpireWraith  MonsterArchetype = "spire_wraith"
	// the ghoul's skeleton holding a bow, the first ranged monster: it shoots
	// where every other archetype strikes (FS-B4SG9 §A R2)
	MonsterArchetypeBoneArcher MonsterArchetype = "bone_archer"
	// the bosses: never an elite, at most one of each a floor. The demon is
	// the green one; the blood demon the rarer red one (FS-VHGE7 §A R1)
	MonsterArchetypeDemon      MonsterArchetype = "demon"
	MonsterArchetypeBloodDemon MonsterArchetype = "blood_demon"
	// the boss of a Master Spire's top floor, never rolled anywhere else
	// (FS-M8CSE §E R24, R25)
	MonsterArchetypeDaagon MonsterArchetype = "daagon"
	// field wildlife: the Gentle Meadows' creature, never rolled in the Spire
	// (FS-X2F2H §Requirements 37)
	MonsterArchetypeBoar MonsterArchetype = "boar"
	// the Forlorn Forest's creatures: the zombie by default and the rare ghost,
	// never rolled in the Spire (FS-3QHQZ §Requirements 18)
	MonsterArchetypeZombie MonsterArchetype = "zombie"
	MonsterArchetypeGhost  MonsterArchetype = "ghost"
)

// The Spire's variants past each family's first (FS-C8VM7 §A R3): each its own
// sheet, named in snake case as on the wire. Which family, role and unlock tier
// each has is the roster's data (spireRoster), never read off the constant.
const (
	// the ghoul family
	MonsterArchetypeGhast   MonsterArchetype = "ghast"
	MonsterArchetypeRavener MonsterArchetype = "ravener"
	// the skeleton family, after the Bone Archer
	MonsterArchetypeAshenArcher MonsterArchetype = "ashen_archer"
	MonsterArchetypeWightArcher MonsterArchetype = "wight_archer"
	// the troll family
	MonsterArchetypeCaveTroll  MonsterArchetype = "cave_troll"
	MonsterArchetypeBloodTroll MonsterArchetype = "blood_troll"
	// the thrall family, after the Barrow Thrall
	MonsterArchetypePlagueThrall MonsterArchetype = "plague_thrall"
	MonsterArchetypeBlightborn   MonsterArchetype = "blightborn"
	// the ghost family, after the Spire Wraith
	MonsterArchetypeShade   MonsterArchetype = "shade"
	MonsterArchetypePhantom MonsterArchetype = "phantom"
	MonsterArchetypeBanshee MonsterArchetype = "banshee"
	// the goblin family: each variant a blade look and a blade + shield look,
	// two archetypes of one variant (FS-C8VM7 §A R8)
	MonsterArchetypeGoblin                MonsterArchetype = "goblin"
	MonsterArchetypeGoblinShield          MonsterArchetype = "goblin_shield"
	MonsterArchetypeGoblinCutthroat       MonsterArchetype = "goblin_cutthroat"
	MonsterArchetypeGoblinCutthroatShield MonsterArchetype = "goblin_cutthroat_shield"
	MonsterArchetypeGoblinReaver          MonsterArchetype = "goblin_reaver"
	MonsterArchetypeGoblinReaverShield    MonsterArchetype = "goblin_reaver_shield"
	MonsterArchetypeGoblinWarchief        MonsterArchetype = "goblin_warchief"
	MonsterArchetypeGoblinWarchiefShield  MonsterArchetype = "goblin_warchief_shield"
	// the ogre family
	MonsterArchetypeOgre       MonsterArchetype = "ogre"
	MonsterArchetypeOgreMauler MonsterArchetype = "ogre_mauler"
	MonsterArchetypeOgreTyrant MonsterArchetype = "ogre_tyrant"
	// the dark warrior family
	MonsterArchetypeDarkWarrior MonsterArchetype = "dark_warrior"
	MonsterArchetypeDarkReaper  MonsterArchetype = "dark_reaper"
)

// The hostile humans (FS-4EC7Z §F R24): a Cutthroat turned in the parley
// (§D R14), never rolled in a floor's pool. Its look on the wire is the
// Cutthroat it was.
const MonsterArchetypeCutthroat MonsterArchetype = "cutthroat"

// The contract's mark (FS-4EC7Z §E R17, §F R24): a champion-scaled human
// duelist in one of two looks, spawned by a contract, never rolled.
const MonsterArchetypeContractMark MonsterArchetype = "contract_mark"

// MonsterAction is what a monster is doing, as the state broadcast names it.
// `attack` covers the wind-up and the strike, a demon's slam included.
// FS-77AB6 §Requirements 32. `claw` is a demon's fire claw, from the tick it
// lands for its show window. FS-VHGE7 §B R24. `stunned` is every tick a stun
// runs, whatever it was doing; `dead` wins over it. FS-04EEA §C R17.
type MonsterAction string

const (
	MonsterActionIdle   MonsterAction = "idle"
	MonsterActionMove   MonsterAction = "move"
	MonsterActionAttack MonsterAction = "attack"
	MonsterActionClaw   MonsterAction = "claw"
	// MonsterActionAbility is a monster ability's wind-up (FS-C8VM7 §B R17)
	MonsterActionAbility MonsterAction = "ability"
	MonsterActionStunned MonsterAction = "stunned"
	MonsterActionDead    MonsterAction = "dead"
)

// MonsterComponent marks a run entity as a monster. It rides the declared
// ComponentTypeEnemy tag, the way the NPC tag carries a hub resident. Its health,
// damage, defense and speed live on the Health, Combat and Velocity components
// it is spawned with; this holds the rest of what it is. Pure data: every
// behavior lives in systems. FS-77AB6 §Requirements 18.
//
// A monster never carries a Player component: the floor clear, the rules and the
// elimination paths all key off that tag, and a monster is not a delver.
type MonsterComponent struct {
	Archetype MonsterArchetype
	// Level is fixed at spawn. Delvers levelling mid-run do not re-level it.
	Level int
	Elite bool
	Boss  bool
	// Champion marks a top floor's champion boss (FS-C8VM7 §D): a variant at a
	// boss's size whose kill pays the Demon's experience. In-process only.
	Champion bool
	// TopBoss marks the boss the run's top floor places in the demon's stead
	// (its champion, or Daa'gon): its fall opens the way out (FS-R82P4 §A
	// R1-R2). Set where it is made, never inferred from Champion, which a
	// contract mark carries too. In-process only.
	TopBoss bool
	// Name is server-authored, elite prefix included and level excluded: every
	// client shows the same one and adds the level itself.
	Name string
	// Look is its art variant within its archetype, for a hostile human (a
	// turned Cutthroat's is the one it wore, FS-4EC7Z §F R24); empty for
	// every archetype whose look is the archetype itself.
	Look string

	// Home is where it was spawned, the anchor it wanders around and leashes to.
	HomeX, HomeY float64

	// Action is what it is doing now.
	Action MonsterAction
	// FacingX, FacingY is the direction it faces; never zero.
	FacingX, FacingY float64

	// Target is the delver entity it is after, uuid.Nil while it has none.
	Target uuid.UUID
	// LastAttacker is the delver entity that last damaged it, uuid.Nil if none.
	// The CombatSystem sets it on every hit; the MonsterAISystem consumes it on
	// its next tick (retaliating if it has no target) and clears it, so an old
	// hit is never answered twice.
	LastAttacker uuid.UUID
	// Retaliating is set while its target is one it took up for hitting it from
	// beyond the leash radius and it has not yet closed inside that radius of
	// them: until it does, the leash does not apply to them.
	Retaliating bool
	// Taunted is set while a warrior's Long Night holds it on them: the leash
	// does not apply to them until the night ends (FS-X2CMM R31). The night
	// sets and clears it each tick (MonsterAISystem.taunt).
	Taunted bool

	// Wander is its walk around home while it has no target.
	Wander Wandering

	// Route is the path it follows on a dungeon floor; unused on any other.
	Route Route

	// The archetype's fixed timings and radii, copied from its sheet at spawn.
	// None of them scale with level.
	AttackInterval float64 // seconds between strikes
	WindUp         float64 // seconds from starting a strike to landing it
	AttackRange    float64 // px
	AggroRadius    float64 // px
	LeashRadius    float64 // px

	// The second move, copied from its sheet at spawn (FS-VHGE7 §B R15). With
	// Claw its wind-up strike is the slam, rationed by SlamCooldown, and it
	// claws on the swings between. Without it, none of these apply.
	Claw           bool
	SlamCooldown   float64 // seconds between slams
	SlamMultiplier float64 // the slam's damage over its level damage; 0 is 1
	ClawShowFor    float64 // seconds it reports `claw`, standing, from a claw landing

	// The shot, copied from its sheet at spawn (FS-B4SG9 §A R1). With a
	// ShotProjectileType it is a ranged monster and AttackRange is its shooting
	// range. Without one, none of these apply and it strikes in melee.
	ShotProjectileType string  // what the client draws, as "bone_arrow"
	ShotSpeed          float64 // px/s
	ShotRadius         float64 // px
	ShotMaxFlight      float64 // px

	// Ability is its monster ability, copied from its sheet at spawn; the zero
	// value for a monster with none (FS-C8VM7 §B R10).
	Ability MonsterAbility
	// AbilityCooldown is the seconds before its ability is ready again: 0 at
	// spawn, so it is ready then (R12).
	AbilityCooldown float64
	// AbilityPending is the ability it is winding up, fixed where it will land;
	// the zero value while none is (R13).
	AbilityPending PendingAbility

	// Timers, counting down in seconds.
	AttackCooldown        float64
	WindUpRemaining       float64
	SlamCooldownRemaining float64
	ClawShowRemaining     float64
	// StunRemaining is how long it stays stunned: it neither moves nor
	// strikes nor starts a wind-up until it runs out (FS-04EEA §C R13).
	StunRemaining float64
	// CorpseRemaining is how long a dead monster still lies before it is removed.
	CorpseRemaining float64

	// PoisonSeconds, copied from its sheet at spawn, is how long each of its
	// hits that costs health poisons for: its poison blades (FS-4EC7Z §E
	// R18). 0 for a monster whose hits do not poison.
	PoisonSeconds float64
	// Flight is its flight to a far room, a contract mark's at a quarter of
	// its health (FS-4EC7Z §E R18); the zero value while it does not flee.
	Flight Flight
}

/*
Flight is a monster's run to a point (FS-4EC7Z §E R18): while Fleeing it
walks there, by path on a dungeon floor, turning on no one and answering no
hit, until it is within reach of the point or Remaining runs out, and then it
has Arrived. Whoever set the flight takes the arrival up and clears it.
*/
type Flight struct {
	Fleeing   bool
	X, Y      float64
	Remaining float64
	Arrived   bool
}

func (m *MonsterComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypeEnemy
}

// Route is a monster's path over a dungeon floor's cell grid, to its target or
// to its wander destination (FS-KE075 §D, ADR-0062). Pure data: the
// MonsterAISystem searches and follows it.
type Route struct {
	// Cells are the path's cells, its start cell first and Goal last; empty
	// while it has no path to follow.
	Cells []int
	// Next is the index of the cell whose centre it steers for; len(Cells)
	// once the path is used up.
	Next int
	// Goal is the cell the path was searched to.
	Goal int
	// SearchIn is how long, in seconds, before it may search again: a search
	// sets it to the repath interval (FS-KE075 §D R24).
	SearchIn float64
}
