# FS-JKGJF: Dev room trial

> Status: work-order · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Delve layout" (dev-only room trial); `game-client/SPECIFICATION.md` "### Dev tooling" (dev-only room trial entry) → this FS · Related: [FS-BDRTJ](BDRTJ-dev-test-room.md) (the dev test room, the endgame test run and their gating), [FS-9TR4A](9TR4A-challenge-rooms.md) and [FS-0CQS4](0CQS4-hidden-finds-and-the-reveal-key.md) (the kinds it lays out), [FS-T60CR](T60CR-run-currencies.md) (banking, which it never does), [FS-KX24C](KX24C-scarce-plunder.md) (its chests' rolls), [FS-R82P4](R82P4-top-boss-way-out.md) (no way out here), [FS-NSV3D](NSV3D-solo-delve-entry.md) (the run-of-one guards), [FS-GV8WN](GV8WN-settle-on-resolve.md) (settlement) · Related ADRs: none · Vocabulary: [`game-service/CONTEXT.md`](../../game-server/game-service/CONTEXT.md) "Room trial"

> Promoted `--from-thread` on 2026-11-29 from the 2026-11-29 scope-it session's raw notes and the
> approved slow-crawl-rewards charter. **(owner)** marks Kranti's words or approval in the notes;
> **(charter default)** a default approved under that charter, with its reason; **(promotion
> default)** what neither settled and this promotion picked, as the smaller v1; *(from code)* what
> reading the code at `39f8cc9f` showed the decisions need. Throwaway-grade dev tool: no polish.

## Summary

A dev-only gate in town opens a **room trial**: a one-floor solo Spire run on a fixed layout, with
one room (a "quarter") of each new kind: the three challenge rooms of FS-9TR4A (locked reliquary,
portcullis vault, pit-ringed dais) and the three hidden finds of FS-0CQS4 (a hidden cache, a wall
clue, a secret shortcut). The developer walks in as their own character, seated at level 20 so
every page is unlocked, tries each room with the Spire's real systems, and walks out with their
character exactly as it was. It never settles and never reaches players. **(owner:** "all the
different rooms ... in dev mode, of course, with the flag ... a quarter for each type that we've
made. Just copy paste it there. It doesn't have to be complex."**)**

## Found in the code

- **C1** *(from code)*. The new rooms cannot live in the dev test room. That room is a field world
  (`dev_test_room.go`), and the Spire's systems (stone blocks, seals, traps, detection, the book
  reveal) run only in a run world with a nav grid (`session.go`, the `WorldTypeRun &&
  s.navGrid != nil` block in the tick); pages are refused outside runs. The trial has to be a real
  run, as the endgame test run is (`dev_endgame_run.go`).
- **C2** *(from code)*. A run of one is made without the queue or the matchmaker: `startRunOfOne`
  in `hub.go` runs `start_solo`'s guards through a `runDoor` and builds the run with
  `Server.createRun`. The endgame test run is one such door (`endgameRunDoor`,
  `CreateEndgameRun`). The trial is a third door; `internal/matchmaker` and `internal/match_queue`
  are not touched.
- **C3** *(from code)*. A run seats its delver with `CheckOutRunGear` (`seatGearLocked`), which
  checks the worn and bag items out of items-service under the run's id; the settlement releases
  them. A run that never settles must not check gear out, or the gear stays out. Any other world
  reads the worn loadout with `GetLoadoutWithItems` and checks nothing out.
- **C4** *(from code)*. A run settles in two places: each member on the tick they resolve
  (`settle` → `handOff`: `ApplyRunProgress`, the settlement record, `PublishSettlement`, gated by
  `needsSettlingLocked`), and the run's end (`endSession`: `ApplyRunProgress` and
  `PublishMatchComplete`). FS-T60CR's `currency.banked` row rides the escape settlement's outbox
  write, so a run that skips both settles nothing and banks nothing.
- **C5** *(from code)*. A floor is built in one place (`buildFloor`): generate (seals, hidden rooms,
  fountain, merchant, encounter, room contents all drawn in `generateDungeonFloor`), lay
  (`layDungeon`), set the party down, populate. The generator is an injected seam
  (`Session.generateDungeon`), which `scriptedGenerator` in `dungeon_fixture_test.go` already uses
  to hand a session fixed layouts.
- **C6** *(from code)*. A body's level is the `CharacterInPlay` it is seated with. Progress is
  written back only by `ApplyRunProgress`. So a level-20 seat on a copy of the character, with
  progress never applied, leaves the record and the hub seat at their real level, as the dev test
  room's R8 does.
- **C7** *(from code)*. Rolled drops live in the run's ECS only until settlement: the game package
  calls items-service only to check out or read gear and to read the catalogue. Nothing found in
  the trial is ever written.

## Requirements

### A. Guards and entry (game-service, game-client)

1. **Same guards as the other dev gates.** The trial's gate and action exist only when the dev
   test room's server guard is on (FS-BDRTJ R1: `environment` equal to `development` ignoring
   case, the `WithDevTestRoom` boot option); the client acts on the gate only when
   `process.env.NODE_ENV !== "production"` (FS-BDRTJ R2). No new flag or env var. **(owner:** "in
   dev mode, of course, with the flag, just like our DPS check test and looting test"**)**
2. **A third dev hub gate**, destination `dev_room_trial`, at (400, 720), arrival
   (400, 620) **(stage-6 reconcile, 2026-11-30: as built; was about (160, 1080) / (300, 1080))**. Like the other two: added at boot only when on, kept out of `hubGates`, its range
   overlapping no other gate's, its arrival outside every gate's range, both clear of every wall,
   building, NPC and resident quarter. **(charter default: "gate beside the other dev gates";
   reason: the room's gate is at (120, 900) and the endgame run's at (160, 720), and this point is
   184 px from the room's, the same spacing the endgame gate keeps, south of them and north of the
   chapel; stage-6 reconcile, 2026-11-30: that reason described the first point, not the built
   one.)** If the gate test finds the point blocked, the nearest point that passes it is used;
   that is placement, not a requirement change.
3. **A plain text label** reading "Room Trial" stands at the gate, as the other dev gates' do
   (FS-BDRTJ R5, R20). **(promotion default: the glossary's term.)**
4. **Walking into the gate asks for the trial.** Stepping in sends one `start_dev_room_trial`, with
   an empty payload, and nothing more until it is answered by `world_entered` or a refusal, as
   the endgame gate's `start_dev_endgame_run` is (FS-BDRTJ R21). No dialogue, no class picker.
5. **The server runs `start_solo`'s guards, in its order**, through a third `runDoor`, as the
   endgame run does (FS-BDRTJ R22): no character in play, in a party (of one included), queued,
   or away from this gate are refused in `start_solo`'s words (`Walk to the gate first.` for the
   gate); unreadable gear is refused `loadout_unavailable`; a member already in a run is resumed
   into it. **(promotion default: solo only, the notes' "one-floor solo run".)**
6. **Off.** Server off: no gate in the hub state, and `start_dev_room_trial` is answered as any
   unknown action is (`Unknown action`), with no run made. Client off: a `dev_room_trial` gate in
   the hub state is ignored, with no label and no message sent. The gate is never a field gate:
   no field sign, no `enter_field`.
7. **A refusal is said as the endgame gate's is**: a passing `notice` in the hub, and the next step
   into the gate asks again.

### B. The trial run (game-service)

8. **A real run.** World type `run`, built by `createRun` from a new constructor beside
   `NewEndgameRun` (a session option marks it a trial), so the tick runs every Spire system on its
   nav grid unchanged (C1). Each entry builds a fresh trial: one trial per developer, never
   shared, gone when it ends.
9. **One floor.** The trial's height is 1 and its floor is floor 1, set in `InitialSystems` in place
   of the height roll; no tome plan and no hallowed-altar plan. Its one floor is its top: no
   stairs. **(promotion default: one floor, floor 1; the notes' "one-floor"; floor 1 scales
   nothing up, and a deeper floor was not asked for.)**
10. **A fixed layout.** The floor's layout is the real dungeon generator's output for one fixed
    seed and one trial parameter set (floor 1's set, with a fixed room count and a grid sized to
    it, no hidden rooms beyond what a kind's builder asks for), asked for through the session's
    generator seam (C5). The seed and the set are one table in a new file
    `internal/game/dev_room_trial.go`; changing them is `Tunes FS-JKGJF` (this requirement names
    them). **(stage-6 reconcile, 2026-11-30: the seed is not named here and stays so; it was tuned
    twice in the run, each "Tunes FS-JKGJF R10", and must fit every row of the trial: the kinds'
    rooms, the shortcut and the dais.)** The same build makes the same floor every time. **(owner:** "not the random endgame
    test ... the one that's fixed"; **charter default:** "rooms reset on re-entry"; **promotion
    default:** a fixed seed through the unchanged generator in place of a hand-written layout
    literal: the smaller v1, the generator stays the one source of walls and regions, and no
    generator change, as the notes ask.)
11. **Its own floor build.** When the session is a trial, `buildFloor` builds it in place of the
    Spire's generate-and-lay: it sets the floor's layout (size, cells, nav grid) from the fixed
    layout, lays its shell walls, lays the escape door (R12), then lays the trial's kinds (R13),
    sets the party down, and publishes the floor map. It draws and lays nothing else: no seals,
    hidden rooms of its own, fountain, merchant, encounter, room contents, containers, treasure
    chests, traps, tome or altar (the trial's hidden cache, R13, is a find in the wall and is not
    counted among these containers; **owner, 2026-11-29**), and **no monster population** (so no champion, no Daa'gon, no
    top-floor boss, and no way out, FS-R82P4). The only monsters are what a kind's own rules
    raise (the forced reliquary's ambush). A Spire run builds exactly as before.
12. **The way home is the escape door**, laid in the start room, unlocked from the start, with no
    switch. Stepping through is the run's escape path as shipped, minus the settlement (R16).
    Forfeiting (FS-9K8EZ), dying and disconnecting past the grace also end the trial, each as in
    any run, minus the settlement. **(promotion default: an unlocked door at the start room; the
    notes leave the way out open, and a dev tool should not make the developer find a switch.)**
13. **One quarter per kind.** The trial lays exactly one of each kind, in its own room of the fixed
    layout, through that kind's own builder from FS-9TR4A or FS-0CQS4, forced on (no roll, no
    per-floor gating or counts), in a room that builder's own fit rules accept:
    - locked reliquary, portcullis vault, pit-ringed dais (FS-9TR4A);
    - a hidden cache, a wall clue, a secret shortcut (FS-0CQS4).

    **Several challenges on the one floor, on separate rooms. (owner, 2026-11-29.)** The floor's
    challenge record holds a list of plans (FS-9TR4A R11), so the reliquary, the vault and the
    dais stand together, each on its own rooms. A second, different kind is added to the record; a
    room laid twice is an error. Every challenge lookup checks every plan. A Spire floor is
    unchanged: at most one challenge.

    The kinds are one ordered table in `dev_room_trial.go`, one row per kind, each naming its
    builder; adding a kind later is adding a row. **(owner:** "a quarter for each type that we've
    made. Just copy paste it there"**)** The kinds' mechanics, pieces, page targets, rewards, odds
    and looks are their own FSs', unchanged here; whatever a kind needs beyond its own room (the
    reliquary's key room, the portcullis's winch room, the clue's target, the shortcut's two
    rooms) its builder picks as it does on a Spire floor. The trial's start room holds no kind.
14. **Chests and caches roll as shipped.** A kind's reward chest or cache rolls through FS-KX24C's
    and FS-T60CR's rolls exactly as on a Spire floor 1 (KX24C R25 names the trial); the trial
    holds no drop, chest or currency input.
15. **Rooms reset on re-entry, never refill.** Within one trial, an opened chest stays open, a
    looted cache stays a looted hollow, a lifted portcullis stays up, as on any floor. Entering
    again builds a fresh trial with every room as new. **(charter default: "rooms reset on
    re-entry, no refill"; reason: a fresh run per entry gives the reset for free, and a refill
    would be new code inside other FSs' kinds.)**

### C. The character and the end (game-service)

16. **It never settles.** For a trial, `needsSettlingLocked` is false, so no member settlement is
    taken on escape, death or removal (no `ApplyRunProgress`, no settlement record, no
    `PublishSettlement`); and the run's end applies no progress and publishes no
    `match.ended` (`endSession` still sends everyone home and closes the session). No outbox row,
    no XP, no item write, no `currency.banked` row (FS-T60CR R19). **(charter default: "never
    settles"; reason: as the dev test room, a test world must never reach a record.)**
17. **The entering character, at level 20.** The body is the entering character in play, its own
    class and name, seated at `progression.MaxLevel` (20) on a copy of the character passed to
    the seat: the record and the hub seat keep their real level and XP (C6). Level 20 unlocks every
    page of the class's book. **(charter default: "own character at level 20"; reason: the
    character's own class is the smaller v1 over a class picker, and another class is tried by
    switching character in the hub; level 20 unlocks every page.)**
18. **Worn gear read, never checked out.** The body wears the character's worn gear, read with
    `GetLoadoutWithItems` as a non-run world reads it, and carries no bag; nothing is checked out
    (C3). The gear's items are the run's copies: anything worn, dropped or lost in the trial
    changes nothing in items-service. **(promotion default: a read over a checkout, since a
    checkout needs a settlement to release it; worn gear over a naked body, since a level-20
    delver forcing a reliquary meets a level-20 ambush.)**
19. **Death costs nothing.** A delver who dies in the trial loses nothing: nothing settles, so
    their real gear is untouched. They leave as a resolved delver does in any run (FS-QPDKN), or
    the trial ends when nobody is left in play.

### D. Bounds

20. Server work is in game-service only; client work in game-client only. No change to
    `internal/matchmaker`, `internal/match_queue` or their wiring, items-service,
    character-service, wallet-service, proto, migrations, the HTTP contract or deploy manifests,
    and no new env var.
21. In `session.go` only the sites C3-C5 name change (`InitialSystems`, `buildFloor`,
    `seatGearLocked`, `endSession`), plus `needsSettlingLocked` in `settle_on_resolve.go`, each
    reading the trial mark; a session that is not a trial behaves exactly as today.
22. The trial never reaches FS-9TR4A's or FS-0CQS4's own per-floor rolls: those run only in the
    Spire's floor build, which the trial does not call (R11). The kinds' builders are called, not
    copied.

## User Stories

1. As a developer, I want a dev gate in my hub that opens the room trial, so that I can reach every
   new room without any setup.
2. As a developer, I want one room of each new kind on one floor, so that I can try them all in one
   visit instead of hunting a random floor for each.
3. As a developer, I want the layout fixed, so that I know where each room is and two visits are
   comparable.
4. As a developer, I want the real Spire systems running in the trial, so that what I see is what
   players will meet.
5. As a developer, I want to enter as my own character at level 20, so that every page of my class
   is unlocked and I can try each room's class shortcut.
6. As a developer, I want to switch character in the hub and enter again, so that I can try another
   class's page on the same rooms.
7. As a developer, I want each room to try the slow way without the page too, so that I can judge
   the any-class path (the forced lock and its ambush, the winch, the ledge).
8. As a developer, I want the hidden cache, the wall clue and the shortcut there, so that I can try
   sensing, the reveal key, the clue's pointing and the shortcut's search.
9. As a developer, I want the rooms fresh each time I enter, so that I can retry a room I already
   opened.
10. As a developer, I want an open door home at the start, so that I can leave the moment I am done.
11. As a developer, I want to leave with my character exactly as it was, level, XP, gear and wallet,
    so that testing never touches my progress.
12. As a developer, I want dying in the trial to cost nothing, so that I can test an ambush
    carelessly.
13. As a developer, I want the gold, gems and items I find never kept, so that the trial is not a
    farm.
14. As a developer, I want a refusal said plainly when I am in a party or queued, so that I know why
    the gate did nothing.
15. As a developer adding a new room kind later, I want to add one row to the trial's table, so that
    the trial grows with the content.
16. As a player, I never see this gate or reach this run, so that a fixed floor of reward rooms
    cannot be farmed.

## Acceptance Criteria

- [ ] Off (unset, `production`, a typo): no `dev_room_trial` gate in the hub state, and
  `start_dev_room_trial` is answered `Unknown action` with no session made.
- [ ] On (`development`, `DEVELOPMENT`): the gate stands at (400, 720), its arrival at (400, 620)
  (stage-6 reconcile, 2026-11-30: as built), outside every other gate's range, clear of every wall, building, NPC and resident
  quarter, and is not in `hubGates`.
- [ ] On, a solo character with readable gear at the gate: `start_dev_room_trial` makes one run
  session and answers `world_entered`; no matchmaker or queue write happens.
- [ ] Refused in `start_solo`'s words: no character, in a party (of one included), queued, away from
  the gate. Unreadable gear refused `loadout_unavailable`. Already in a run: resumed.
- [ ] The trial's world type is `run`, it has a nav grid, its height is 1, and its floor has no
  stairs.
- [ ] Two trials build the same layout (same rooms, same walls).
- [ ] The floor holds no monsters at build, no seals, traps, fountain, merchant, encounter,
  containers or tome (the trial's hidden cache, R13, is a wall find and not counted as a
  container; owner, 2026-11-29); the escape door stands in the start room, unlocked, with no switch.
- [ ] The floor holds exactly one of each kind in the trial's table, each in its own room, none in
  the start room (checked per kind as each row lands). The reliquary, the vault and the dais are
  all present at once, each found by the challenge lookups. **(owner, 2026-11-29.)**
- [ ] The body is the entering character's class at level 20, wearing their worn gear; the seat made
  no `CheckOutRunGear` call.
- [ ] Every way out (escape through the door, death, forfeit, disconnect past the grace, the run
  closing) makes no `ApplyRunProgress`, no `PublishSettlement`, no `PublishMatchComplete`, sends no
  settlement record, and sends the delver to the hub. The record and the hub seat keep their real
  level and XP.
- [ ] With FS-T60CR's banking in: escaping the trial with currency in the pouch writes no
  `currency.banked` row.
- [ ] A Spire run through the Spire's door, and the endgame test run, are unchanged.
- [ ] No change to `internal/matchmaker`, `internal/match_queue`, items-service, character-service,
  wallet-service, proto, migrations, the HTTP contract or deploy manifests.
- [ ] Client on: the "Room Trial" label shows at the gate; stepping in sends one
  `start_dev_room_trial` and nothing more until answered; `world_entered` takes the player into the
  run as the endgame gate's does; a refusal is a `notice` and the gate can be tried again.
- [ ] Client `production`: no label, and stepping onto the gate sends nothing.
- [ ] Client: leaving the trial with no settlement record returns to the hub with no record drawn
  and nothing left waiting on one.

## Edge States

- **A kind's builder finds no room in the fixed layout that fits it:** the kind is skipped with a
  warning and the trial still plays; the trial's test for that kind fails first, and the fix is a
  new seed or set (`Tunes FS-JKGJF`, R10).
- **The generator fails on the fixed seed at runtime** (it cannot, short of a generator change, which
  the trial's test catches): the floor falls back to a floor of buildings as any floor does
  (FS-KE075 §B R17), with no kinds and no monsters, and the developer walks out.
- **A generator change moves the fixed layout:** the trial's rooms move with it; nothing pins room
  positions, only that the build is the same every time and every kind fits.
- **The forced reliquary's ambush:** raised by FS-9TR4A's rules at the seated level (20), for one
  living delver. Death there costs nothing (R19).
- **Disconnect and reconnect:** the run's own grace and resume; past the grace the trial ends,
  unsettled.
- **A delver in the trial drinks a potion or wears a found item:** in the run's memory only; nothing
  is written (C7, R16).
- **Merchant purchases:** none; the trial lays no merchant, so nothing debits the wallet.
- **Two developers:** each gets their own trial; the gate makes runs of one only.
- **A character above level 20 or below it:** seated at 20 either way (the cap is 20).
- **Server on, client production:** the gate is in the hub state but ignored; no trial can be started
  from that client.
- **Two kinds asked for the same room, or a kind laid twice:** the second lay errors and lays
  nothing; the first stands. The trial's table gives each kind its own room, so the build never
  does this. **(owner, 2026-11-29.)**
- **A kind not yet built** (its FS-9TR4A / FS-0CQS4 issue not landed): its row is not in the table
  yet; the trial plays with the kinds that are.

## Out of Scope

- Any mechanic, piece, page target, roll, reward or look of the six kinds (FS-9TR4A, FS-0CQS4).
- Parties, the queue, or a party trial; a class picker; choosing kinds, floors or layouts from the
  client; any UI beyond the label.
- Refilling rooms within a trial; a DPS meter; test gear (the dev test room has it).
- The trap gauntlet (parked in FS-9TR4A) and any kind not yet made.
- Changing the dev test room or the endgame test run.
- Any change to `internal/matchmaker`, `internal/match_queue`, items-service, character-service,
  wallet-service, proto, migrations, the HTTP contract or deploy manifests.
