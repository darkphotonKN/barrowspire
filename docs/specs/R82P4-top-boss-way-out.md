# FS-R82P4: The top boss's way out

> Status: work-order · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Delve layout" (the top boss's fall opens a way out); `game-client/SPECIFICATION.md` "### Escape run" (the way out at the fallen top boss) → this FS · Related: [FS-M8CSE](M8CSE-spire-height-and-the-climb.md) (the Spire's height and its top floor), [FS-C8VM7](C8VM7-tiered-enemy-roster-and-floor-pools.md) (champion bosses), [FS-KX24C](KX24C-scarce-plunder.md) (the boss's hoard), [FS-T60CR](T60CR-run-currencies.md) (banking at escape), [FS-GV8WN](GV8WN-settle-on-resolve.md) (settle on resolve), [FS-QPDKN](QPDKN-resolved-delver-spectate-and-leave.md) (the resolved delver), [FS-XWHZP](XWHZP-spire-messages-as-lore-lines.md) (lore lines on transitions) · Related ADRs: none · Vocabulary: [`game-service/CONTEXT.md`](../../game-server/game-service/CONTEXT.md) "Way out", [`game-client/CONTEXT.md`](../../game-client/CONTEXT.md) "Way out"

> Promoted `--from-thread` on 2026-11-29 from the 2026-11-29 scope-it session's raw notes and the
> approved slow-crawl-rewards charter. **(owner)** marks Kranti's words or approval in the notes;
> **(charter default)** a default approved under that charter, with its reason; **(promotion
> default)** what neither settled and this promotion picked, as the smaller v1. Numbers are
> starting values. Code citations are against the working tree at `39f8cc9f`.

## Summary

**The rule: beating the Spire's top boss earns a free escape.** **(owner)** When the boss of the
run's top floor falls (its champion, or Daa'gon on a Master Spire), a **way out** opens beside
where it fell, on the tick it dies. The living can loot the hoard first, wander back to a chest,
and step through when ready. Stepping through needs no switch and no escape door, and it is an
escape in every respect: the run's one escape path runs, so it settles, banks and counts exactly
as walking out of the escape door does, today and after whatever FS-T60CR (banking currency at
escape) settles. The escape door stays as the other way.

## Bounds

Agents build both lanes under this FS (the charter puts server work in). Issues under this FS may
**not**:

- touch `internal/matchmaker`, `internal/match_queue` or their wiring;
- start backend services;
- add a migration, change any schema, or change the HTTP contract (the way out rides the
  WebSocket game state only; no `openapi.yaml` or generated client change);
- add a second escape path: stepping through calls the one the escape door calls;
- add baked art, a sheet or a contact sheet: the look reuses the escape door's sprite (charter
  Bounds: light visuals), its look in its own file behind the renderer;
- edit `SPECIFICATION.md` files or `CONTEXT.md` (both read true since lock).

## Requirements

### §A. What opens it (game-service)

1. **Only the top floor's boss opens a way out:** the boss the top floor places in the demon's
   stead (`rollDemon`, `monster_population.go:175`), its champion on heights 3-9 or Daa'gon on a
   Master Spire. **(owner)** A Blood Demon, a summoned Vorsk, a contract mark (which also carries
   `Champion: true`, `contract.go:148`) or any other boss opens nothing, on the top floor or below.
2. **The top-floor boss is marked when it is made,** not inferred at the kill: a flag on the
   monster set only where the top floor's boss is placed (the dungeon path and the floor of
   buildings path both), carried on its kill record. **(promotion default: the `Champion` flag
   alone is not enough, since contract marks carry it too, and a mark is one rule change away
   from the top floor.)**
3. **It opens on the tick the boss dies,** from the kill record, as a kill consumer like
   `monsterDrops` (`monster_drops.go:26`); no beat for a death animation. **(charter default: on
   the kill tick, so the corpse's 4 s death play and the way out arrive together and nobody
   waits on a timer.)**
4. **Whoever deals the blow, it opens:** a delver, a hired ally, the hound, a reflected hit, a
   projectile landing after its shooter died or escaped. **(owner)** Every kill record of the
   top-floor boss opens it.
5. **At most one a run.** A second kill record for a marked boss (none is expected) opens no
   second way out.
6. **The same on every top floor:** a dungeon top floor and a fallback floor of buildings
   (`layBuildings`, `session.go:3718`) alike. **(charter default: the rule is about the boss, not
   the layout.)** The endgame test run's floor 10 (Daa'gon) opens one too, since that run settles
   as any run does (FS-BDRTJ R24).

### §B. Where it stands (game-service)

7. **Beside the body, out of the hoard's reach.** The way out stands `WayOutOffset` (starting
   **96 px**) from the point the boss fell, in the first of the eight compass directions, taken in
   a fixed order (N, NE, E, SE, S, SW, W, NW), whose point is walkable ground: an open cell of the
   dungeon floor, or on a floor of buildings, ground inside the map clear of every building. If
   none is, it stands on the fall point itself. **(promotion default: drops and the boss's hoard
   land on the fall point (`monster_drops.go:43`), and the interact reach is 60 px, so a way out
   on the same spot would leave a delver with full bags unable to reach it without reaching the
   pile first. A fixed order keeps it deterministic and off the spawn roll.)**
8. **It never moves and never closes** until the run ends. **(owner)** Monsters still alive on
   the floor stay; the way out clears nothing and blocks nothing. It does not collide.
9. **It is server-placed only;** the client draws it where the broadcast says.

### §C. Stepping through (game-service)

10. **An interact with the way out, in reach, escapes the delver:** the same reach measure
    (`calcWithinDistance`) and the same escape call (`handlePlayerEscape`, `session.go:2949`) as
    the escape door. Nothing is locked, nothing is opened first. **(owner)**
11. **An escape in every respect.** Settlement (`settleEscape`, FS-GV8WN §A R1), the escaped
    count, the run's result ("escaped"), XP and `match.ended` follow from that one call, and so
    will FS-T60CR's banking, with no change here. **(owner)**
12. **The living only.** A dead or escaped delver's interact is refused as every interact of
    theirs is (`delverInPlay`, `session.go:3040`). **(owner: dead is dead.)**
13. **Out of reach is refused** with the escape door's "too far away to interact" reply.
14. **Far Hand never works it:** `farHandWorks` refuses the way out by name beside the stairs
    and the escape door (`class_book_far_hand.go:74`), so no page steps a delver out from afar.
15. **Several delvers may step through,** one after another or on the same tick; it holds no
    per-target cooldown that would refuse the second.
16. **A delver who reaches the top floor's state after the kill can use it:** a reconnecting
    delver gets it on their next broadcast like any other. **(owner)**

### §D. The wire (game-service → client)

17. **The game state carries `way_out`:** absent until it opens, then every tick
    `{ "entity_id": <uuid>, "position": { "x", "y" } }`, beside `escape_doors`. Sent to every
    recipient of the run's state, the dead and escaped watching included. The client reads it
    from this key only; it is never folded into `escape_doors`, which keep their lock semantics.
    **(promotion default: one optional object, since there is never more than one.)**

### §E. The client

18. **Its look is the escape door's open frame plus a light.** **(charter default: escape door
    sprite + light; light visuals reuse existing sprites.)** The way out draws the escape door's
    `open` frame (the `escape_door_x` art, as `updateEscapeDoors` shows it) at the broadcast
    position, tinted pale (`WAY_OUT_TINT`), stood and occluded as the escape door is, in a light
    pool of its own kind among the floor's fixed lights that the budget never drops (as the
    stairs pool is never dropped, FS-8RBQY §C.6). Its look lives in its own module so a new look
    swaps without touching logic.
19. **E steps through:** in reach (the client's 60 px interact range), E sends the interact for
    the way out's entity. **(charter default.)** It is **last** in E's order, after every door,
    switch, the escape door, summoning piece, draught, respite, encounter, and every chest,
    sack and drop pile. **(promotion default: it is the one irreversible E in a run, so it never
    takes an E meant for loot.)**
20. **It shows on the minimap** as the escape door's fixture. **(promotion default: reuse the
    escape door's marker, no new glyph.)**
21. **Its opening is a hope lore line,** once: "It falls. A way out opens where it lay." on the
    transition from no `way_out` to one, against the previous broadcast only. The first broadcast
    after a connect, a reconnect, a restart or a floor change is the baseline and says nothing
    (FS-XWHZP R22-R24's rule). **(promotion default: the rest of the party may be rooms away.)**
22. **Stepping through plays what an escape plays,** from the escaped state the server sends
    ("You walk out of the dark.", the spectate view, FS-QPDKN); the way out adds none of its own.
23. **It goes when the broadcast drops it** (a run's end, a world change), its light with it.
24. **No on-screen prompt:** the escape door has none today, and the way out takes E as it does.

## User Stories

1. As a delver who beat the Spire's top boss, I want a way out to open where it fell, so that
   beating the top is its own reward and I need not hunt for the switch.
2. As a delver, I want the way out to wait for me, so that I can loot the boss's hoard before I
   leave.
3. As a delver with a chest still shut across the floor, I want the way out to stay open, so that
   I can go back for it and return.
4. As a delver standing on the boss's hoard, I want E to open the pile and never step me out, so
   that I never leave the loot behind by accident.
5. As a delver with full bags, I want to reach the way out without first reaching the hoard, so
   that a pile I cannot take never traps me.
6. As a delver, I want stepping through to bank my finds exactly as the escape door does, so that
   the free escape is never a worse escape.
7. As a delver, I want stepping through to count as escaped (XP, the run's result, the escaped
   count), so that the reward is the same however I leave.
8. As a delver, I want whatever currency banking the escape door gets (FS-T60CR) to come with the
   way out too, so that the two ways never drift apart.
9. As a party member rooms away, I want a lore line when the way out opens, so that I know the top
   is beaten and where to go.
10. As a party member, I want to see the way out on the minimap, so that I can find it.
11. As a delver who died in the fight, I understand the way out is for the living, so that death in
    the Spire keeps its weight.
12. As a delver whose party's hired ally or hound landed the killing blow, I want the way out to
    open all the same, so that who struck last never matters.
13. As a delver who reconnects on the top floor after the kill, I want to see and use the way out,
    so that a dropped connection costs me nothing.
14. As a delver, I want the monsters still on the floor to stay, so that the climb's danger does
    not switch off.
15. As a delver who meets a Blood Demon or a summoned Vorsk below the top, I understand no way out
    opens, so that the rule stays about the Spire's top.
16. As a delver on a fallback floor of buildings at the top, I want the same way out, so that a
    failed layout does not cost me the reward.
17. As a delver who prefers the escape door, I want it to stay, so that both ways remain.
18. As a mage, I understand Far Hand cannot step me out from afar, so that leaving is always a
    walk to the way out.
19. As a party, we want several of us able to step through one after another, so that nobody is
    refused for following.
20. As a spectating dead delver, I want to see the way out open and my party step through, so that
    I can follow the end of the run.
21. As a developer, I want the endgame test run's Daa'gon to open a way out too, so that the dev
    run exercises the same rule.
22. As Kranti, I want the look in its own module behind the renderer, so that a new look later
    swaps in without touching the logic.

## Acceptance Criteria

### Server (`game-service`)

- [ ] On a top floor (heights 3-9) whose champion dies, a way out entity exists on that tick, and
  not before.
- [ ] On a Master Spire's top floor, Daa'gon dying opens one; on the endgame test run's floor 10
  too.
- [ ] A Blood Demon, a summoned Vorsk, a contract mark, an elite or a standard monster dying, on
  any floor including the top, opens none.
- [ ] A champion killed by a hired ally (`ByAlly`), by a reflected hit and by a delver who has
  since died each opens one.
- [ ] A second kill record for a marked boss leaves exactly one way out.
- [ ] The way out stands 96 px from the fall point in the first walkable of N, NE, E, SE, S, SW,
  W, NW; with N blocked and NE open it is NE; with all eight blocked it is on the fall point.
- [ ] On a fallback floor of buildings, the top boss's fall opens one, clear of the buildings.
- [ ] A living delver's interact in reach escapes them: `Escape` true, settled as an escape
  (`settleEscape`), the run's result for them "escaped", the escape door untouched and still
  locked if it was.
- [ ] An interact out of reach is refused "too far away to interact"; a dead or escaped delver's
  is refused as out of play; Far Hand's reach is refused (`ErrNoFarHandWork`).
- [ ] Two delvers interacting on the same tick both escape.
- [ ] The way out stays after other monsters keep fighting, after a delver steps through, and
  until the run ends.
- [ ] The broadcast carries `way_out` with `entity_id` and `position` from its opening tick on,
  to living, dead and escaped recipients alike, and omits it before; `escape_doors` is unchanged.
- [ ] `make test` (and `lint`, `check`) green in `game-server/game-service`.

### Client (`game-client`)

- [ ] A state with `way_out` draws the escape door's open frame at its position, tinted pale, in a
  light pool of the way out's own kind that the fixed-light budget never drops.
- [ ] A state without it draws none; a later state without it removes the sprite and its light.
- [ ] E in reach of the way out, with nothing else in reach, sends `interact` with its
  `entity_id`; with a drop pile or chest also in reach, E opens that instead.
- [ ] The minimap shows it with the escape door's fixture.
- [ ] The lore line "It falls. A way out opens where it lay." (tone `hope`) plays once on a
  transition from absent to present, and never on a first broadcast that already carries it.
- [ ] The look (frame, tint, light) is in its own module; the scene reads it from there.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Edge States

- **The last living delver dies on the boss's kill tick.** The way out opens; nobody is left to use
  it, and the run ends as it would. No special case.
- **The boss dies while the whole party is dead or escaped** (a projectile in flight, a burn). It
  opens; nobody uses it.
- **A delver is mid-reconnect at the kill.** Their entity is still there; their first broadcast
  back carries `way_out`, as the baseline, with no lore line.
- **A delver is mid-timed-open on a chest when it opens.** Nothing changes for the open.
- **The boss fell against a wall or in a corridor.** The compass order finds open ground; if no
  direction is open it stands on the fall point, and E's order still lets the pile take E first.
- **The hoard pile is emptied and goes.** The way out stays.
- **The escape door is still locked when the way out opens.** It stays locked; the switch still
  unlocks it; both ways stand.
- **The top floor is the first floor** (no such height: heights run 3-10). Not reachable.
- **The dev test room and the room trial (FS-JKGJF)** have no top-floor boss and open no way out.
  If either ever places one, stepping through does whatever escaping does there (FS-T60CR: the dev
  test room and room trial never bank), since it is the same call.
- **A client from before this FS** ignores the unknown `way_out` key; its delvers can still leave by
  the escape door. A server from before it never sends the key, and the client draws nothing.
- **Pod death before a step-through's settlement commits** is the escape's own failure mode
  (FS-T60CR's ADR: the pouch is lost on Rollback); the way out adds none.

## Out of Scope

- Banking currency at escape, and what escaping banks: FS-T60CR's. The way out rides whatever it
  settles.
- The boss's hoard, its rolls and rates: FS-KX24C's.
- The reveal key's outline (FS-0CQS4): whether the way out is among the interactables it outlines
  is that FS's list.
- A new look (a lit stair, a breach, a portal of the Spire's light), baked art or a sheet; `/variants`
  for it. A later look swaps the look module.
- An on-screen "Press E" prompt, a confirm dialog before stepping through, or a countdown.
- A beat or delay before it opens; closing it; moving it.
- Any way out below the top floor, or from any boss but the top floor's.
- Instant escape on the kill with the hoard auto-collected into bags. **(owner: ruled out at
  scoping: no time to loot, and bag capacity makes auto-collect messy.)**
- `SPECIFICATION.md`, `CONTEXT.md`, the HTTP contract, any schema or migration.
- `internal/matchmaker`, `internal/match_queue`.
