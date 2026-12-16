# SPECIFICATION — game-service

> ♻️ **RECONCILED DRAFT (spec-bootstrap, deliberate re-baseline).** The previous spec captured
> the **intent** well (what we want to build) but had drifted from the **code** in structure and
> status. This version keeps the intent (⏳ PLANNED items carried over) and re-maps the ✅ DONE
> claims to what the code actually does on 2026-07-25. `> REVIEW:` marks divergences, partials,
> and suspected bugs a human must confirm. This reconciliation replaced a 61-line untracked
> spec (backup retained outside the repo). Future `/spec-audit` runs delta against this.

Living spec for the **instanced escape-run simulation**. Architecture & conventions live in
[`CLAUDE.md`](CLAUDE.md).

Legend: ✅ DONE (built & code-verified) · ⚠️ PARTIAL · ⏳ PLANNED / NOT STARTED

---

## Purpose

game-service is the authoritative, short-lived **escape-run engine**: an **ECS world + a
WebSocket message-hub**, real-time **coordination, not a domain model**. A party is matched,
an isolated world is built, the run ticks to resolution, results are published, the world is
torn down. DDD belongs to the _surrounding_ contexts (profile, inventory, economy,
matchmaking); this service is the engine they feed. ✅

## Architecture (as built)

- **Single process, multiple concurrent sessions.** One `Server` holds `sessions map[uuid →
*Session]`; each session owns its **own `ecs.EntityManager` and goroutines**, fully isolated
  (no shared mutable state). ✅
- **Fully in-memory per run.** No game-state persistence; the world is discarded on teardown. ✅
- **Fixed-timestep tick:** `manageGameLoop`, ticker at `GameFrameRate = 30` Hz. Each tick runs
  the systems over all entities, then broadcasts state. ✅
- **Coordination, not DDD** for the loop (per CLAUDE.md). The `internal/game` package name is
  ECS-session, not a DDD service.
  > REVIEW: the tick loop instantiates **fresh zero-value system structs each tick** and ignores
  > the `movementSystem/combatSystem/skillSystem` fields injected in `NewSession` — those
  > injected fields are dead. Harmless (systems are stateless) but inconsistent.

## Capabilities

<!-- Thin capability index. Format authority: /docs/specs/README.md — capability names only;
     the as-built detail for each lives in the reference sections below. -->

### Session & matchmaking lifecycle

- [x] Matchmaking queue
- [ ] Matchmaking across replicas → FS-K2HKP
- [x] Start a game session on match
- [x] Build the world for a session
- [x] Tear down a session
- [ ] Generic instance-allocation contract (warm pool or spawn)
- [ ] Seed run modifiers onto a roster
- [x] Switch a player between hub and run → FS-29KSH
- [x] Leave a run early after dying → FS-QPDKN
- [x] Start a solo run without the queue → FS-NSV3D
- [x] Resolved players settle with the run despite leaving or disconnecting → FS-QPDKN
- [ ] A dead player's disconnect counts as leaving the run → FS-QPDKN
- [ ] An escaped player cut off from their run waits in the village until it settles → FS-QPDKN
- [ ] Resolved players settle the moment they resolve → FS-GV8WN
- [ ] Leave a run early after escaping → FS-GV8WN

### ECS world

- [x] Pure-data components
- [x] Movement system with swept-AABB collision
- [x] Interaction system for proximate openables
- [x] Elimination system
- [x] Rules system governing session end
- [x] Combat system → FS-77AB6
- [ ] Skill system

### Gameplay actions

- [x] Server-authoritative player entities
- [x] Continuous-velocity movement
- [x] Dodge roll → FS-7P736
- [x] Apply attack damage in a combat system rather than inline → FS-77AB6
- [x] Item pickup
- [x] Equip and unequip
- [x] Bag capacity limit → FS-HRH2J
- [x] Container loot drops from the template pool → FS-none
- [x] Sacks as a floor container alongside chests → FS-1D6BX
- [x] Rarity-rolled loot with themed names and type-flavoured stats → FS-F8T3H
- [x] Co-op runs without player-versus-player damage → FS-77AB6
- [x] Equipped gear contributes to character stats → FS-4R9M9
- [x] Item levels on dropped loot → FS-4R9M9
- [x] Random affixes on rolled loot → FS-4R9M9
- [x] Fabled uniques → FS-4R9M9
- [x] A player may end their own run as a death → FS-9K8EZ
- [ ] Pickup allocated by the party's loot rule → FS-V780R
- [x] Bag carried into runs and field worlds → FS-18Z5F
- [x] Unsafe run finds lost on death → FS-18Z5F
- [x] Drink an equipped health potion → FS-P9G8R
- [ ] Timed container opening → FS-MQYEX
- [ ] Attacking slows the attacker's movement → FS-JS7C8
- [x] Drink an antidote → FS-9JV5K
- [ ] Currency plunder kept only by escaping → FS-T60CR
- [x] Destroy a bag item in a run or a field world → FS-DQ0VV

### Classes

- [x] Per-class resources → FS-8AY7S
- [x] Mercenary class → FS-MAMHR
- [x] Archer's Shadow Shot → FS-JTNPR
- [ ] Class tree abilities → FS-04EEA
- [ ] Ability cooldowns in the owner's state → FS-Q18Q3
- [x] Class book abilities unlocked by level → FS-X2CMM

### Races

- [ ] Race stat bonuses at seating → FS-KHVYR
- [ ] Race, gender and appearance in the state broadcast → FS-KHVYR

### Enemies

- [x] Monsters that wander, chase and attack → FS-77AB6
- [x] Monster levels scaled to the party → FS-77AB6
- [x] Elite monsters → FS-77AB6
- [x] Demon boss → FS-77AB6
- [x] Blood demon boss → FS-VHGE7
- [x] Demon fire claw → FS-VHGE7
- [ ] Monsters path around walls → FS-KE075
- [ ] Monsters that shoot from range → FS-B4SG9
- [x] Loot drops from slain monsters → FS-4R9M9
- [ ] Monster families with level-tiered variants → FS-C8VM7
- [ ] Monster special abilities → FS-C8VM7
- [ ] Spire floor enemy pools by level tier → FS-C8VM7
- [ ] Champion bosses → FS-C8VM7
- [ ] Summoned demon boss → FS-3103M

### Encounters

- [x] Dungeon NPC encounters → FS-4EC7Z
- [x] Hired NPC allies → FS-4EC7Z
- [x] Contract marks → FS-4EC7Z

### Progression

- [x] Experience from kills → FS-BDA7X
- [x] Character levels with class stat growth → FS-BDA7X
- [x] Level requirements on equipment → FS-BDA7X
- [ ] Passive skill tree → FS-8RZ51
- [ ] Specializations → FS-E1ZDG

### Delve layout

- [x] Multi-floor delves → FS-F6F88
- [ ] Room-and-corridor dungeons → FS-KE075
- [ ] Floor map sent once per floor → FS-KE075
- [ ] Per-player interest in run snapshots → FS-KE075
- [ ] Guarded chests → FS-KE075
- [x] Sealed stairs → FS-5FZ4J
- [x] Floor traps → FS-5FZ4J
- [x] Hidden rooms behind secret doors → FS-5FZ4J
- [x] Healing fountains and the hallowed altar → FS-5FZ4J
- [x] Wandering merchant → FS-9JV5K
- [ ] The top boss's fall opens a way out → FS-R82P4
- [ ] Challenge rooms → FS-9TR4A
- [ ] Hidden caches → FS-0CQS4
- [ ] Wall clues → FS-0CQS4
- [ ] Secret shortcuts between rooms → FS-0CQS4
- [x] Dev-only room trial → FS-JKGJF
- [x] Mystery walls hiding chambers in rooms → FS-36KZS
- [x] A run's escape door and switch hidden on separate floors → FS-36KZS
- [x] Reward chambers behind mystery walls → FS-36KZS
- [x] Floors kept for the run's life → FS-2A6D8
- [x] Climb back down to a kept floor → FS-2A6D8
- [x] Send one run find to the stash from inside a run → FS-544VP

### Hub world

- [x] Shared hub world → FS-29KSH
- [x] Hub is a safe zone → FS-29KSH
- [ ] Wandering NPCs with dialogue → FS-29KSH
- [x] Function NPCs kept clear of ambient NPCs → FS-MRZH7
- [x] Hub occupancy cap → FS-29KSH
- [ ] Hub shared across replicas → FS-JEAVX
- [ ] Hub occupancy cap across replicas → FS-JEAVX
- [x] Destination gates in the hub → FS-0XMCP
- [x] Spire entry from its gate → FS-0XMCP
- [x] Enterable town buildings → FS-B0H2D
- [x] The Inn and its innkeeper → FS-B0H2D
- [x] The chapel and its graveyard → FS-R4MYX
- [x] New-letter notice to players in the hub → FS-1GZGD

### Field worlds

- [x] Shared field worlds per replica → FS-X2F2H
- [x] Costless field death with respawn at the way in → FS-X2F2H
- [x] Killer-first loot → FS-X2F2H
- [x] Field drop rates derived from the Spire's → FS-X2F2H
- [x] Gentle Meadows → FS-X2F2H
- [x] Branching-trail level generation → FS-3QHQZ
- [x] Field worlds linked by gates → FS-JMQ16
- [x] Interior field worlds joined by stairs → FS-JMQ16
- [x] Field state sent by nearness → FS-JMQ16
- [x] Lore objects in field worlds → FS-6J5F3
- [x] Resident NPCs who talk in field worlds → FS-6J5F3
- [x] Enterable huts in field worlds → FS-6J5F3
- [x] Camps that fight as one → FS-THHST
- [x] Patrol routes → FS-THHST
- [x] Dormant monsters that wake when approached → FS-THHST
- [x] Field bosses → FS-THHST
- [x] The Wayfarers' Road → FS-W7RM2
- [x] The Greywold Barrens and Castle Varnhold → FS-94CK3
- [x] The Ashmar Sands and its tombs → FS-RSRDG
- [x] The Forlorn Fen → FS-T1V3G
- [ ] Ain Veshan → FS-R1SG7
- [ ] Dev-only test room → FS-BDRTJ

### Party

- [ ] Form a party → FS-R82NV
- [ ] Party membership across pods → FS-NCC9J
- [ ] Player presence index across pods → FS-NCC9J
- [ ] Travel to the party leader's village → FS-NCC9J
- [ ] Party loot rule → FS-V780R
- [ ] Enter an instance as a party from its gate → FS-BJNYC
- [ ] Ready check before a party enters → FS-BJNYC
- [ ] Party members enter only with their party → FS-BJNYC
- [ ] A party is locked inside its instance → FS-BJNYC
- [ ] A random match forms a party → FS-988SM
- [ ] A matched party lasts only for its run → FS-988SM
- [ ] Party members' class resource in the broadcast → FS-CH21F

### Chat

- [x] Area chat across the pod → FS-WJGFJ
- [x] World chat across pods → FS-5SH4G
- [ ] Whisper a player on any pod → FS-KCQ06
- [ ] Party chat across pods → FS-XGW7H
- [x] Item links relayed in chat lines → FS-KBA4Q

### Quests

- [x] Quests → FS-VHYYH
- [x] Quest items → FS-JSMBB
- [x] Notice board quests → FS-S7HGK

### Transport

- [x] WebSocket message hub
- [x] World identity in the state protocol → FS-29KSH
- [x] Route client messages from server-held session state → FS-29KSH
- [ ] Reconnect returns to the pod still holding the player → FS-MCYWK
- [ ] Other players sent without their bag or worn gear → FS-KE075
- [ ] Renew the held member token over the socket → FS-ZPX58
- [ ] Compressed game-state broadcast → FS-5QC03

### Results

- [x] Publish match-end events via an outbox → FS-none
- [x] Match-end outbox in game-service's own database → FS-9TNJA
- [ ] Match-end writes retried until recorded → FS-GV8WN

### Persistent world (MMO-RPG refactor)

- [x] Durable accounts and profile
- [x] Persistent inventory across runs
- [x] Progression persistence → FS-BDA7X
- [ ] Skill tree persistence → FS-8RZ51

### Cross-context flows

- [ ] Player-to-player trade saga
- [x] Gear escrow across the run lifecycle → FS-18Z5F
- [ ] Start-a-delve distributed coordination → FS-K2HKP

---

## Reference — session & matchmaking lifecycle

- **Matchmaking queue** ✅ — `queueService` ticks 1/s; emits on `MatchedChan` when
  `len(players) ≥ matchSize`. Entry via hub action `find_game` → `AddPlayer`.
  > REVIEW: `matchSize` is hardcoded `2` (`NewQueueService(2)`); `leave_queue` is broken (see
  > divergences) so players can't actually dequeue.
- **Start game** ✅ — on `MatchedChan`, `CreateGameSession` builds the world and broadcasts
  `game_found` with `session_id`.
- **World build** ✅ — `CreateGameSession` → new EntityManager → `NewSession` (spawns the loop)
  → `InitialMapObjects` (containers, 3 buildings with walls/doors, 1 escape door, 1 switch,
  item pool seeded via gRPC `ListItemTemplates` to items-service) → players added via `AddPlayer`.
- **Teardown** ✅ — `endSession` (or last-player-leave) closes the session channels, waits on
  the WaitGroup, and calls `PublishMatchComplete`.

## Reference — ECS world

- **Components** (pure data) ✅ — Player, Transform, Velocity, Health (`IsEliminated`), Skill,
  Stats (Str/Agi/Int/Kills/Deaths…), Equipment (10 slots), Item, ItemIDList, Door, Wall,
  Container, Openable, Interactable (`Range`), Lockable, Switch, EscapeDoor, MatchProgress.
  > REVIEW: `Destructible` component declared but unused; the ECS type registry lists many
  > unused tags (NPC, Enemy, Buff, Level, Inventory, …); `ComponentTypeMatchProgress` has the
  > literal string value `"Entity"`.
- **Systems** (behavior) ✅/⚠️ —
  - **MovementSystem** ✅ — the workhorse: spatial-hash bucketing, split-axis **swept-AABB**
    collision vs walls & closed doors, depenetration, player-player push, boundary clamp.
  - **InteractionSystem** ✅ — auto-opens/closes proximate openables; escape door & switch
    require explicit `interact`.
    > REVIEW: auto-toggles every tick while in range — likely door flicker; contradicts the
    > explicit-interact model.
  - **EliminationSystem** ✅ — health ≤ 0 → eliminate, push onto elimination channel.
  - **RulesSystem** ✅ — tracks alive/dead/escaped; `activePlayers ≤ 1` ends the session.
  - **CombatSystem / SkillSystem** ⏳ — **empty stubs**; `DamageCalculator` (stats-based math)
    is **dead code**, never invoked.

## Reference — gameplay actions

- **Players — server-authoritative** ✅ — `CreatePlayerEntity`; server owns transform/velocity/
  health; loadout fetched at join via gRPC from items-service.
- **Movement** ✅ but ⚠️ **NOT grid** — client sends continuous `vx,vy` (`move`); server
  integrates with collision and broadcasts each tick.
  > REVIEW: the prior spec said "grid/WASD" — the build is **continuous float velocity**, not
  > grid. Correct the intent or the label.
- **Attack / combat** ⚠️ PARTIAL — `handleAttack` sets flags; **actual damage is applied inside
  MovementSystem** (hardcoded 10 dmg, range 60, 0.5s cooldown).
  > REVIEW: combat logic is misplaced in MovementSystem; `CombatSystem`/`SkillSystem` stubs and
  > `DamageCalculator` are unused. Stats never affect damage.
- **Items** ⚠️ PARTIAL — item _entities_ exist; **pickup** (`interact`) and **equip/unequip**
  work. **Drop and use/consume do NOT** — `pickup`/`use_item`/`drop_item` action constants exist
  but are **unhandled**.

## Reference — WebSocket message-hub

- **Connection lifecycle** ✅ — authenticate via gRPC auth → upgrade WS → per-conn **reader**
  goroutine (`ServeConnectedPlayer`) + per-conn **writer** goroutine (buffered channel, honoring
  Gorilla's single-writer rule) + one central `messageHub.Run`. Includes reconnection handling
  (keeps player state, 30s window, re-sends `game_found`).
- **Inbound actions** — not restated here: the action set is the `Action` constants in `common/constants/game.go`; each action's behavior is owned by its FS.
- **Outbound** ✅ — `game_found`, `queue_status`, `reconnected`, `end_game`, `Error`, plus the
  per-tick personalized state broadcast (serialized once via a pooled buffer, then per-player
  formatted; non-blocking send that drops on a full queue).

## Reference — results reporting

- **Match-end fan-out** ✅ — `PublishMatchComplete` ranks players and publishes two protobuf
  events, **`GameMatchEnded`** and **`ItemsExtracted`** (idempotent `EventId`), to the
  `GameEventsExchange` via a **transactional outbox** (the only use of the Postgres DB here).
  > REVIEW: this reconciles two items the old spec listed under ⏳ Planned — "Results reporting"
  > and "Extraction REWARDS fan-out" are **already implemented**. `StartedAt`/`EndedAt` are both
  > `time.Now()` at end (no real start time; TODO in code).

## Reference — MMO-RPG refactor intent

The plan this section was drawn from is retired. The capability lines above and their FSes own
what is built and what comes next. The plan's two-connection hub handoff was replaced by
[ADR-0015](../../docs/adr/0015-hub-and-runs-share-one-process-and-one-connection.md) and then
FS-K2HKP; its gear-escrow saga by
[ADR-0032](../../docs/adr/0032-run-gear-is-checked-out-synchronously-to-in-run-not-escrowed-by-a-saga.md).

### World & sim

- **Persistent HUB world** — shared social/staging space; light sim (position sync, chat,
  presence, grouping). Distinct world type from escape runs. _(None exists — only the run world.)_
- **Multi-instance allocation contract** — ⚠️ partially present: multiple isolated sessions
  already coexist in-process, but there is **no generic allocation abstraction / instance-id
  contract / warm pool** — world creation is hardwired in `CreateGameSession`.

### Matchmaking / session lifecycle

- **Allocation contract** — generic matchmaking ↔ instance allocation interface (warm pool or spawn).
- **Roster + modifiers seeding** — roster seeding exists; **run modifiers do not**.
- **Client handoff lifecycle** — background the hub WS, connect clients to the instance WS,
  return to hub on resolve. _(No hub world, so no handoff yet.)_
- **Results reporting** — ✅ done (see above); keep here only for the hub-return leg.

### Persistent player state (NEW vs. the stateless escape game)

- **Durable accounts / profile** (DB-backed) — not in this service.
- **Persistent inventory** carried across runs — loadout is read via gRPC per run, not persisted here.
- **Progression** (levels/skills/unlocks) persisted — not present.

### Cross-context business flows (DDD services + sagas)

- **Player-to-player TRADE** (atomic two-party swap saga). ⏳
- **GEAR ESCROW across the run lifecycle** (checkout on delve → instance authoritative →
  return/forfeit on extract/death/crash; flagship saga with crash-recovery compensation). ⏳
- **START-A-DELVE** distributed coordination (matchmaking → allocation → handoff). ⏳
- **Economy / wallet, market** bounded contexts. ⏳
  _(Extraction REWARDS fan-out — moved to ✅ Done above.)_

## Known divergences & suspected bugs (REVIEW before trusting)

Code-certain unless noted:

- **Loot types inverted** — armor configs appended to `itemPool.Weapons` and vice-versa; the
  lookup then returns the wrong category. Players get armor where weapons are expected.
- **Item-count loop bounds wrong** — `generateItems` compares a running offset against a count
  (`for i := numberOfWeapons; i < numberOfArmor`), so armor/consumable spawn counts are wrong
  (often none).
- **Dead infra** — Redis `cacheService` wired but unused; the gRPC game server is created and
  served but **registers no service** (`// TODO`); `internal/ecs/outbox/` empty; `MessageSender`
  interface unused.
- **Convention violations** — `slog.Info` used with printf verbs (`server.go`), `log.Printf`
  with `%w` (`main.go`); pprof mutex/block profiling left on (TODO to remove).

## Open questions

- Is movement meant to be grid or continuous? (Spec says grid; code is continuous.)
- Should combat move into `CombatSystem` and use stats/`DamageCalculator`, or is inlined-in-movement intentional?
- Are `pickup`/`drop_item`/`use_item` intended for this milestone, or deferred?
- Is `matchSize = 2` a real target or a dev default?
