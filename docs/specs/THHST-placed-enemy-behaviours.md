# FS-THHST: Placed-enemy behaviours

> Status: work-order · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Field worlds" (camps that fight as one · patrol routes · dormant monsters that wake when approached · field bosses) → this FS; `game-client/SPECIFICATION.md` "### Field worlds": no line yet (wanted, see *Promotion notes*) · Builds on: [FS-X2F2H](X2F2H-field-worlds-and-gentle-meadows.md) §D (spawn points R26–R27, D26 respawn wait, R29 stats, R30 kill credit, R31 derived drops, R33 killer-first window), [FS-77AB6](77AB6-monsters-and-combat.md) §Requirements 26 (monster AI: aggro, leash, wander), [FS-C8VM7](C8VM7-tiered-enemy-roster-and-floor-pools.md) §D (the champion promotion), [FS-48CTQ](48CTQ-monster-target-frame.md) §D.10–11 (the boss frame and its engagement latch), [FS-BDRTJ](BDRTJ-dev-test-room.md) (the dev test room this FS adds a yard to) · Sits beside: [FS-JMQ16](JMQ16-linked-field-worlds-and-interiors.md) (gates, empty fields sleep, field state by nearness) · Related ADRs: [ADR-0030](../adr/0030-field-worlds-are-per-replica-channels-entered-by-a-local-world-switch.md) (field channels per pod), [ADR-0115](../adr/0115-an-empty-field-channel-stays-built-but-does-not-tick.md) (an empty field does not tick), [ADR-0117](../adr/0117-new-field-zones-are-hand-laid-from-reusable-stamps-and-re-tinted-kits-not-generated.md) (placements are hand-laid stamp data) · Consumers: FS-W7RM2 (bandit camps, wolf packs), FS-94CK3 (knight patrols, the knight-lord), FS-RSRDG (dormant mummies, the mummy-king), X2F2H `## Change: A sprawling Meadows` (wolf dens), FS-T1V3G · Vocabulary: [`game-service/CONTEXT.md`](../../game-server/game-service/CONTEXT.md) *Camp*, *Patrol route*, *Dormant monster*, *Field boss*, *Spawn point*, *Stamp*

> Promoted `--from-thread` on 2026-12-05 from the draft's scoping notes under the approved
> areas-development charter. Provenance: **[user]** the owner's call; **[agent, accepted]**
> proposed in the scoping session and accepted; **[charter default]** decided under the charter
> ("make all decisions from here on yourself"); **[write-a-spec default]** a gap neither settled,
> filled here at acceptance-criteria level as the smaller v1. Numbers are starting values
> (`Tunes FS-THHST`). Code citations are against the working tree at `d9ffb76c`. **All agent lane,
> game-server included [user].**
>
> **Amended 2026-12-06 [charter cleanup, records only]:** R3 points at the two later additions to
> a camp's roll (a camp's own band, a spot's own creature and elite rule); R12's "lost its target"
> and the two-players edge state are made exact as built. See "Amendment 2026-12-06" at the end of
> Requirements.

## Summary

Field enemies stop being one monster per spawn point idling where it stood. A zone can now lay
out **camps** of 2–4 monsters round a fire or a den that fight as one and come back together, a
few **patrols** walking a short fixed loop, **dormant monsters** lying unseen in a sarcophagus
until a player walks up and they rise, and **field bosses**: named, boss-sized, plated, on a long
respawn. The stance is the owner's: "we're not doing Diablo or Path of Exile, we don't want to be
swarmed" **[user]**. Fights are placed and deliberate, respawns are on fixed timers tuned for few
players. This FS is the mechanism only. The zone FSs lay out the actual camps, routes,
sarcophagi and bosses, and bring the art and the bosses' signature moves. Every mechanism here
can be tried in the dev test room's new placed-enemy yard and covered by Go tests over a test
place, without any new zone.

## Bounds

- Agents build both lanes under this FS. No HTTP endpoint, no RPC, no DB migration. The wire
  change is additive WebSocket state only: one new monster action and one new list of dormant
  props in a field's state (R22, R23). No new client→server action.
- Never touch `internal/matchmaker`, `internal/match_queue`, `.claude/skills` or generated code.
- Runs and the hub are untouched. A monster with no camp, tether, patrol or rise behaves exactly
  as today: every existing monster AI and field population test passes unchanged.

## Requirements

### §A Placements (shared)

1. **Placements are layout data.** A field's layout (`FieldLayout`, `field_place.go`) may list,
   beside its spawn points, elite spawn points and chests: **camps**, **patrols**, **dormant
   slots** and **boss points**. Each is hand-laid data a zone's stamps produce (ADR-0117). A place
   with none of them builds and behaves exactly as today. **[agent, accepted]**
2. **One population owns them all.** The field's population (`fieldPopulation`,
   `field_population.go`) fills every placement at boot, as it fills spawn points (X2F2H R26), and
   runs their respawn on the field's tick. Their timers are the population's clock, so whatever
   FS-JMQ16 / ADR-0115 does to a sleeping field's spawn points it does to these too, with no
   second rule here. **[write-a-spec default]**
3. **What a placement rolls.** A camp, a patrol and a dormant slot may name their own creature
   table; with none they roll from the place's (`FieldPlace.Creatures`). Level is uniform in the
   place's band and the elite rule is the place's `StandardElites`, both rolled per monster as
   X2F2H R28 rolls a spawn point's, at every spawn and respawn (`rollFieldSpawn`). A boss point
   names its creature, name and level outright (R24). **[write-a-spec default]**
   *Records 2026-12-06:* two later FSs added to what a camp rolls, each keeping this rule as the
   default when unset. A camp may name its own level band (FS-X2F2H `## Change: A sprawling
   Meadows` W2, R76: a den's wolves roll 2–4; unset, the place's band). A camp's member spot may
   name its creature and its elite rule (FS-W7RM2 §D R16; see the `## Change: Camp spots name
   their creature → FS-W7RM2` stub below).
4. **The respawn wait holds for every placement** (X2F2H D26). A placement due to respawn waits,
   retrying each `FieldRespawnRetry`, while a player in play stands within
   `MonsterDelverExclusion` of its **anchor**: a camp's centre, a patrol's first route point, a
   dormant slot's prop, a boss point. **[charter default; anchor per kind: write-a-spec default]**
5. **A placement never doubles.** Like a spawn point, it rolls again only once every monster it
   last placed is dead (or, for a dormant slot, once its risen monster is dead).
6. **Kill credit and loot are X2F2H's, unchanged** (D12, D13): the killing blow alone earns the
   XP and owns the pile for 30 s; this holds for camp members, patrols, risen monsters and
   bosses. Trade-off noted (harsh on groups; revisit with party loot, FS-V780R). **[charter
   default]**

### §B Camps

7. **A camp** is a centre point and 2–4 member spots, each member spot one monster's home. The
   fire, den or bedrolls are client dressing from the zone's stamp, not a server object. A layout
   with a camp of fewer than 2 or more than 4 spots fails its layout test, not the boot.
   **[user: 2–4 round a fire; validation: write-a-spec default]**
8. **The camp pulls as one.** On the tick any living member takes up a target (by aggro radius,
   by being hit, or by being pulled), every other living member of its camp that has no target
   takes up the same one, as if that player had hit it: at any distance, exempt from the
   ordinary leash until it has closed inside its leash radius of them once (the existing
   `Retaliating` rule, `monster_ai.go` `target`). A member already hunting someone else keeps its
   target. **[user: camp aggros together; mechanism: write-a-spec default]**
9. **The camp respawns as one.** When the last member dies, the camp waits its respawn delay
   (**180 s** default, `FieldCampRespawnDelay`; a camp may name its own), then stands a freshly
   rolled monster on every member spot at once. Members killed earlier stay dead until then, so
   a half-cleared camp stays half-cleared. **[charter default: 180 s after the last dies]**
10. **The camp is tethered** to its centre (§C), at **600 px** by default (a camp may name its
    own). **[write-a-spec default]**

### §C Tethered reset (camps and bosses)

11. **A tether** is an anchor and a radius on a monster: a camp member's is its camp's centre and
    the camp's radius; a boss's is its chamber (R24). Patrols, dormant slots and ordinary spawn
    points have none.
12. **When a tethered group resets.** A group (a whole camp, or a boss alone) resets on the tick
    that either: any living member stands farther than the tether radius from the anchor; or
    every living member has lost its target (the target fell, left the world, or was leashed off)
    while any member stands away from its home (beyond `MonsterHomeRadius`). *Clarified
    2026-12-06:* "lost its target" means a group that took a target since it last spawned or reset
    and now has none; a group that never engaged (members wandering at their posts) does not reset
    by this arm. The first covers a
    pull across the leash; the second covers a wipe and an ordinary leash, so a tethered monster
    never limps home hurt for a second pull. **[draft edge case: pulled across the leash resets
    the whole camp; the lost-target arm: write-a-spec default]**
13. **A reset** is, for every living member of the group at once: its target, retaliation and
    any wind-up or pending ability dropped; its health set to full; and it **returns**.
    **[draft: a boss heals on reset; camps heal too: write-a-spec default]**
14. **Returning.** A returning monster walks home at its move speed and, until it stands within
    `MonsterHomeRadius` of its home or 8 s pass, takes no damage, acquires nobody by aggro and
    answers no hit (a hit on it lands for nothing and leaves no `LastAttacker`). Then it is an
    ordinary monster at its post again. A stun is not applied to a returning monster.
    **[write-a-spec default: without this, a reset monster flickers on its tether edge, or is
    killed for free on its walk home]**
15. **Untethered monsters are unchanged.** The ordinary leash (77AB6 R26) still applies to every
    monster, tethered or not; only a tethered group adds R12–R14.

### §D Patrol routes

16. **A patrol** is one monster and a route of 2–4 points walked in order as a closed loop
    (last back to first), pausing **2 s** at each point (a patrol may name its own pause). It
    walks at its sheet's move speed with the same steering wandering uses (straight in a field:
    no grid), in place of wandering round home. It spawns and respawns at its first point, on the
    place's respawn delay (`FieldPlace.RespawnDelay` / `FieldRespawnDelay`), as a spawn point.
    **[user: posts plus a few patrols, 2–4 points with pauses; pause and delay: write-a-spec
    default]**
17. **On aggro and leash.** A patrol aggros, chases and fights as any monster. When it has no
    target again it walks to the route point nearest where it stands and resumes the loop from
    there. A patrol is never tethered and never part of a camp. **[user]**

### §E Dormant monsters

18. **A dormant slot** is a prop (its kind, `sarcophagus` first) at a point, a wake radius
    (**180 px** default) and a creature table (R3). The prop is a server entity built with the
    field and never removed: it is dressing, not a wall (bodies pass over it), not interactable,
    not targetable. While the slot is **occupied**, no monster exists for it: nothing to see,
    target or hit, nothing on the wire but the prop. **[agent, accepted; 180 px: charter default;
    prop not a wall: write-a-spec default]**
19. **The wake.** On the tick a player in play (never a fallen one) comes within the wake radius
    of an occupied slot, the slot rolls its monster, stands it on the prop's point and marks the
    slot unoccupied. The monster **rises** for **1.2 s**: it does not move, turn or attack, its
    action is `rise` (R22), and it can be hit, damaged and killed. When the rise ends it hunts the
    player who woke it (the nearest in play inside the wake radius on the wake tick) as if hit by
    them, unless it was hit during the rise, then it hunts its last attacker. **[agent, accepted;
    1.2 s and can't attack while rising: charter default; who it hunts: write-a-spec default]**
20. **Woken by code.** The population exposes one seam to wake a set of dormant slots on a
    waker, with the same rise. FS-RSRDG's mummy-king uses it to wake its chamber's sarcophagi at
    half health; nothing in this FS calls it outside tests. A slot already unoccupied is skipped.
    **[draft: mummy-king wakes its chamber; seam: write-a-spec default]**
21. **After the wake.** The risen monster is an ordinary post monster with the prop as its home:
    it wanders round it and leashes as any monster, and stays awake if it leashes back without
    dying. When it dies, the slot waits the place's respawn delay and the R4 wait, then is
    occupied again, with no monster, until the next wake. **[draft: dormant again on respawn;
    stays awake on leash and the delay: write-a-spec default]**

### §E′ Wire (game-service → game-client)

22. **`rise`** joins the monster actions on the state broadcast (`MonsterAction`,
    `components/monster.go`; `MonsterAction` union, `game-client/src/types/gameState.ts`). A dead
    monster still shows `dead` over it.
23. **Dormant props** ride a field's state as a list `dormant_props`, each
    `{ entity_id, prop, position, occupied }`; absent in the hub, a run and a field with none.
    It is sent like the field's other objects (every tick today; by nearness once FS-JMQ16's
    culling lands, which treats it as it treats containers). **[write-a-spec default: the prop's
    placement lives once, on the server, so the client never mirrors a zone's slot table]**

### §F Field bosses

24. **A boss point** names its creature, its display name, a fixed level, a chamber (centre and
    radius, **600 px** default) and a respawn delay (**15 min** default,
    `FieldBossRespawnDelay`). It holds one monster with `Boss: true`, never elite. The boss's
    home is the point. **[user: named boss, fixed point, long respawn; 15 min: charter default;
    level fixed per point and chamber default: write-a-spec default]**
25. **Its stats are derived, never copied** (X2F2H R29, R31). Its sheet at its level takes the
    Spire's champion promotion (`monsterStats.champion`, `champion.go`: the Demon sheet's HP and
    damage at that level, its own mitigation × `ChampionMitigationMultiplier`), then the place's
    stat factor, in the one place stats are made (`CreateMonsterEntity`). Retuning the champion
    rule or a place's factor retunes every field boss. **[draft: "the Spire's boss multipliers";
    the champion rule as those multipliers: write-a-spec default]**
26. **Its loot and XP are the Spire's boss rows** (X2F2H R31). A boss kill rolls `BossMonsterDrop`
    read live at the place's drop factor (`fieldDropFor`, `field_drops.go`, gains a boss case
    before its archetype case); like every field kill it rolls no Fabled and its plunder holds no
    gold or gems (FS-M8CSE §G R33, FS-KX24C §F R22). Its XP is the kill formula with
    `BossExperienceMultiplier`, through the existing `record.Boss` case (`kill_experience.go`).
    **[user: the boss drop row; field rules from code]**
27. **Its chamber is its tether** (§C). Pulled out, or with every player fallen or gone, it
    resets: full health, returning home. **[draft: a boss leashes to its chamber and heals on
    reset]**
28. **On the wire it is a boss** (`boss: true`, its name, its level), drawn at boss size as the
    client already draws any `boss` monster (`ownLook`, `render/creatures/monsters.ts`).
    **[existing]**
29. **Signature moves are zone content.** A boss's move is its sheet's (a monster ability,
    FS-C8VM7 §B) or its zone FS's own work; this FS adds no boss phase. **[user]**

### §G Client

30. **A dormant prop is drawn** where `dormant_props` places it: a placeholder sarcophagus built
    in code (a stone box from the paint kit, `palette` tokens only), lid shut while `occupied`,
    lid pushed aside while not. The zone FSs replace the look (art built in code, never sourced).
    It is depth-sorted with the field's other props and is not a pointer target.
    **[write-a-spec default: placeholder look; zone FSs bring the art]**
31. **The rise is drawn.** A monster whose action is `rise` is drawn on the prop's point rising
    out of it over the rise: it starts low and faint and comes up to full over 1.2 s, with a small
    puff of dust at the start; its nameplate shows from the first frame. A monster first seen
    already past its rise is drawn normally. Reduced motion: no dust, the fade only.
    **[write-a-spec default: placeholder rise]**
32. **A field boss is plated.** In a field, an engaged boss shows the boss target frame (name,
    level, health bar, boss style) as a run does (FS-48CTQ §D.10–11), latched by the same
    engagement rule (`BossEngagement`, `render/creatures/targetPick.ts`) with the field's players
    as the members. It lets go when the boss dies, leaves the state, or is back at full health
    beyond the latch range of every player, which a reset (R13) brings about. The dev test room's
    Demon boss shows it today with no server change. **[user: a boss nameplate; reuse: write-a-spec
    default]**
33. **The client decides none of it.** Camps, routes, tethers, wakes and resets are server rules;
    the client draws the actions and positions the state carries. No camp, route or tether data
    reaches the client.

### §H The dev test room's placed-enemy yard

34. **A yard east of the room.** The dev test room (FS-BDRTJ) grows east from 900 × 600 to
    **1800 × 600**; everything in its west half (its gate, arrival, chests and three still
    enemies, BDRTJ R6–R16) stays where it is and as it is. The east half is a yard laid out with
    this FS's placements, through the room's layout and the field population like any zone, so
    it exercises the real code path. **[write-a-spec default: the owner asked that each mechanism
    be testable without the new zones]**
35. **What the yard holds**, at level 20 so the room's max-level body meets a fair fight, with
    short dev delays so each is retried by feel:
    - a camp of 3 ghouls round a centre, respawn 10 s, tether 600 px;
    - one troll patrol on a 4-point loop;
    - two dormant slots, a ghoul and a zombie, each in a sarcophagus, re-armed 10 s after death;
    - one field boss, a troll named "Gorrath the Unburied" (working name), chamber 400 px, respawn
      20 s.
    Its monsters keep their Velocity (unlike the west half's three) and so move and fight. The
    room's `DropFactor` stays 0, so nothing drops; its visits still never settle (BDRTJ).
    **[write-a-spec default]**

### Amendment 2026-12-06: records catch up with the run [charter cleanup]

Records only; no behaviour changes and no new decision.

- **R3 pointers:** FS-X2F2H's change (W2, R76) gave a camp its own band and FS-W7RM2 §D R16 gave a
  camp's spot its own creature and elite rule; both leave R3 as the unset default. Found by the
  I-X2F2H-13 and I-W7RM2-6 reviews (the game-service *Camp* entry is corrected with it).
- **R12:** I-THHST-2's review found "lost its target" unclear for a group that never engaged; the
  build keeps an engaged mark so only a group that had a target resets by the lost-target arm, and
  the coordinator kept it (2026-12-05).
- **Two players, one camp:** I-THHST-1 found the tick visits monsters in no fixed order, so "first
  in tick order" names an arbitrary winner; the edge state now says so.

## User Stories

1. As a player, I want a camp to fight me as a group, so that walking up to a fire is a decision,
   not a free kill.
2. As a player, I want to pull one bandit and have its camp-mates come too, so that a camp reads
   as one fight.
3. As a player, I want a camp I cleared to stay clear for a few minutes, so that I can loot and
   move on without being swarmed again.
4. As a player, I want a camp I half-cleared to stay half-cleared, so that a retreat and return
   is not punished with a full camp.
5. As a player, I want a camp I drag away from its fire to break off, heal and go home, so that
   kiting a camp across the map is not how it is beaten.
6. As a player, I want a monster walking home after breaking off to ignore me, so that its reset
   is clear and I cannot farm it on its way.
7. As a player, I want some monsters to walk a beat, so that a castle feels guarded and a route
   past it takes timing.
8. As a player, I want a patrol I escape from to go back to its beat, so that the guard comes
   round again.
9. As a player, I want most monsters to hold a post, so that the field stays readable.
10. As a player, I want a closed sarcophagus to be just a sarcophagus until I come near, so that
    a tomb is tense.
11. As a player, I want to see the dead rise out of it before it can hit me, so that the wake is
    fair and I have a moment to act.
12. As a player, I want to strike a rising mummy before it is up, so that quick play is rewarded.
13. As a player, I want a sarcophagus whose occupant I killed to look opened, so that I can tell a
    spent tomb from a full one.
14. As a player, I want a fallen friend lying by a sarcophagus not to wake it, so that only the
    living set it off.
15. As a player, I want a named field boss with its own frame and health bar, so that I know I
    am in a boss fight.
16. As a player, I want a field boss to be rare to find standing, so that killing one is an
    event.
17. As a player, I want a field boss to drop like a Spire boss in this field's measure, so that
    the fight is worth it and the field stays below the Spire.
18. As a player, I want a field boss I pull out of its chamber to reset and heal, so that it is
    beaten in its chamber or not at all.
19. As a player, I want a boss that wiped my group to heal, so that the next attempt is a real
    one.
20. As a player, I want a respawn never to drop a camp, patrol, boss or sleeper on top of me, so
    that I am never ambushed by a timer.
21. As a player, I want the killing blow on a boss to own its pile, so that the field's loot rule
    is the same for every kill.
22. As a zone designer (agent), I want to lay camps, routes, sarcophagi and boss points as stamp
    data, so that a new zone needs no new code.
23. As a zone designer, I want a camp to name its own creatures, so that a bandit camp sits in a
    field whose roaming creature is something else.
24. As a zone designer, I want a seam to wake a chamber's sarcophagi from code, so that a boss's
    signature move can call the dead.
25. As a zone designer, I want camps, bosses and patrols to fail a layout test when mis-laid, so
    that a broken stamp never reaches a pod.
26. As a developer, I want each behaviour standing in the dev test room, so that I can try a
    camp pull, a patrol loop, a wake and a boss reset by feel before any zone exists.
27. As a developer, I want monsters in runs to behave exactly as before, so that this field work
    cannot regress the Spire.
28. As the owner, I want the respawn delays named and tunable, so that I can retune for player
    counts later without a spec change.

## Acceptance Criteria

Server (Go tests over a test place unless noted):

- [ ] A place with no camps, patrols, dormant slots or boss points builds the same entities as
      before; every existing `field_population`, `monster_ai` and dev test room test passes
      unchanged.
- [ ] A camp of 3 fills at boot with 3 monsters on its 3 spots, each rolled from the camp's own
      table when it names one and from the place's otherwise.
- [ ] Hitting one camp member from beyond its aggro radius sets every other living member's
      target to the hitter on the same or next tick; a member already hunting another player
      keeps its target.
- [ ] Killing 2 of 3 members respawns nothing; killing the third respawns all 3 exactly the
      camp's delay later (180 s by default), and not while a player in play stands within
      `MonsterDelverExclusion` of the camp centre (retried each `FieldRespawnRetry`).
- [ ] A camp member dragged past 600 px from its centre resets the whole camp on that tick:
      every living member at full health, targetless, returning.
- [ ] A returning monster takes no damage from a hit, does not take up a player inside its aggro
      radius, and is an ordinary monster again once within `MonsterHomeRadius` of home or after
      8 s.
- [ ] A tethered group whose every target fell resets (full health, returning) when any member
      is away from home.
- [ ] A patrol spawns at its first point, walks its points in order as a loop and stands 2 s at
      each; chased off and leashed, it walks to its nearest route point and continues the loop
      from there; it respawns at its first point on the place's delay.
- [ ] An occupied dormant slot has no monster entity and its prop is on the state with
      `occupied: true`.
- [ ] A player in play coming within 180 px wakes it: a monster stands on the prop with action
      `rise` for 1.2 s, never striking or moving in that time, and can be damaged and killed
      during it; after it, it targets the waker (or its last attacker). The prop shows
      `occupied: false`.
- [ ] A fallen player lying inside the wake radius wakes nothing.
- [ ] Waking by the seam rises every occupied slot named and skips an unoccupied one.
- [ ] A risen monster that leashes home stays awake; when it dies, the slot is occupied again
      after the place's delay, with no monster, and wakes again on the next approach.
- [ ] A boss point fills with one monster named as the point names it, at its level, `Boss:
      true`, not elite; its HP, damage and mitigation equal the champion promotion of its sheet
      at its level × the place's stat factor.
- [ ] A boss kill rolls `BossMonsterDrop` at the place's drop factor into a pile reserved for the
      killer, with no Fabled and no currency, and credits the killer with the boss-multiplied XP.
- [ ] A boss pulled past its chamber radius, or left with no living target away from home,
      resets to full health and returns; it respawns its delay after death (15 min by default).
- [ ] The state broadcast carries `rise` as a monster action and `dormant_props` in a field that
      has dormant slots, and neither in the hub or a run.
- [ ] The dev test room is 1800 × 600; its west half's gate, arrival, chests and three still
      enemies are unchanged (BDRTJ's tests pass), and its yard holds the camp, patrol, two
      dormant slots and boss of R35, which move and fight.

Client (vitest unless noted):

- [ ] `MonsterAction` accepts `rise`; `ClientGameState` carries `dormant_props`; parsing a state
      without them is unchanged.
- [ ] An occupied prop draws the shut-lid placeholder; an unoccupied one the opened one; the
      switch follows the state with no reload.
- [ ] A `rise` monster draws on its point rising over 1.2 s with its nameplate from the first
      frame; with reduced motion there is no dust.
- [ ] In the field scene an engaged boss shows the boss target frame with its name, level and
      health, and the frame lets go when the boss dies or resets out of range (verified against
      the dev test room's Demon and the yard's boss in a browser).
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Edge States

- **Empty field (ADR-0115):** while asleep nothing ticks: camps, patrols and bosses stand as they
  were; a death's respawn timer is the population's and follows FS-JMQ16's wake rule. A tethered
  group whose players all left resets on its last tick before sleep, or on its first after wake.
- **Two players, one camp:** each member keeps the target it took; a member that took none is
  pulled onto whichever player pulled its camp first in tick order (*clarified 2026-12-06:* tick
  order is not fixed, so which of two same-tick pullers wins is arbitrary).
- **Pulled while mates are dead:** the living members fight; the dead stay dead until the whole
  camp's respawn after the last.
- **Retaliation vs tether:** a member hit from beyond its leash chases under the existing
  exemption, but the tether still applies; an archer outside the tether cannot drag a camp member
  out of it, and a reset heals it, so there is no free kill.
- **Stun on a returning monster:** not applied. **Stun on a rising monster:** applied; the rise
  clock keeps running, and the monster is stunned when the rise ends if the stun outlasts it.
- **Killed during the rise:** it dies as any monster: kill credit, drops, corpse, and the slot's
  re-arm timer starts.
- **Two players at a sarcophagus at once:** one wake, the nearest is the waker.
- **Wake seam on a slot whose monster is up:** skipped; only occupied slots rise.
- **Player standing on the prop at re-arm time:** the re-arm waits (R4), so the slot is never
  occupied under a player who would wake it on the same tick.
- **Patrol route crossing a camp or a post:** no interaction; each monster runs its own rule. A
  patrol whose next point is blocked by a body slides past as wandering monsters do today.
- **Patrol leashed far from its route:** walks to the nearest route point in a straight line; a
  wall in between body-blocks it as it blocks any field monster (77AB6 Out of Scope).
- **Boss and the ordinary leash:** the ordinary leash may drop its target first; with no target
  left and the boss away from home, it resets (R12).
- **A player crosses a gate (FS-JMQ16) mid-pull:** the target leaves the world; a tethered group
  resets, any other monster leashes back. Nothing follows across a gate.
- **A stamp lays a camp with 1 or 5 spots, a route of 1 or 5 points, or a boss with no name:**
  the zone's layout test fails (R7, R16, R24).
- **A creature with no sheet in a placement:** the placement is left empty and retried after its
  delay, loudly, as `refill` does for a spawn point.
- **Disconnect while woken or engaged:** the body leaves the world; the monster loses its target
  as from any departure.

## Out of Scope

- Headcount-scaled respawns, world events, roaming groups, boss phases beyond one signature move
  **[user]**.
- Party or shared loot and shared kill credit (FS-V780R).
- The zones' actual placements, creatures, art, boss sheets and signature moves (FS-W7RM2,
  FS-94CK3, FS-RSRDG, FS-T1V3G, X2F2H `## Change: A sprawling Meadows`).
- The mummy-king's half-health trigger (FS-RSRDG); this FS gives only the wake seam.
- A camp's fire or den as a server object; a prop that blocks movement or can be interacted with.
- Line of sight for aggro or wake (distance only, as today).
- Field state culling by nearness (FS-JMQ16) and the field minimap (FS-P0HSP).
- An "evade" or "reset" text on the client.

## Promotion notes

- **Wanted, not written (SPECIFICATION.md lines are locked in this stage):** a client line under
  `game-client/SPECIFICATION.md` "### Field worlds", e.g. `- [ ] Dormant monsters and field
  bosses drawn in field worlds → FS-THHST`, so §G has a thin home.
- **Wanted, not written:** FS-BDRTJ is affected by §H (its R6 size and R7 empty layout); it wants
  a pointer stub `## Change: Placed-enemy yard → FS-THHST`.

## Change: Camp spots name their creature → FS-W7RM2
