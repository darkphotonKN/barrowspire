# FS-JKGJF: Dev room trial

> Status: shipped · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Delve layout" (dev-only room trial); `game-client/SPECIFICATION.md` "### Dev tooling" (dev-only room trial entry) → this FS · Related: [FS-BDRTJ](BDRTJ-dev-test-room.md) (the dev test room, the endgame test run and their gating), [FS-9TR4A](9TR4A-challenge-rooms.md) and [FS-0CQS4](0CQS4-hidden-finds-and-the-reveal-key.md) (the kinds it lays out), [FS-T60CR](T60CR-run-currencies.md) (banking, which it never does), [FS-KX24C](KX24C-scarce-plunder.md) (its chests' rolls), [FS-R82P4](R82P4-top-boss-way-out.md) (no way out here), [FS-NSV3D](NSV3D-solo-delve-entry.md) (the run-of-one guards), [FS-GV8WN](GV8WN-settle-on-resolve.md) (settlement) · Related ADRs: none · Vocabulary: [`game-service/CONTEXT.md`](../../game-server/game-service/CONTEXT.md) "Room trial"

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

- [x] Off (unset, `production`, a typo): no `dev_room_trial` gate in the hub state, and
  `start_dev_room_trial` is answered `Unknown action` with no session made.
- [x] On (`development`, `DEVELOPMENT`): the gate stands at (400, 720), its arrival at (400, 620)
  (stage-6 reconcile, 2026-11-30: as built), outside every other gate's range, clear of every wall, building, NPC and resident
  quarter, and is not in `hubGates`.
- [x] On, a solo character with readable gear at the gate: `start_dev_room_trial` makes one run
  session and answers `world_entered`; no matchmaker or queue write happens.
- [x] Refused in `start_solo`'s words: no character, in a party (of one included), queued, away from
  the gate. Unreadable gear refused `loadout_unavailable`. Already in a run: resumed.
- [x] The trial's world type is `run`, it has a nav grid, its height is 1, and its floor has no
  stairs.
- [x] Two trials build the same layout (same rooms, same walls).
- [x] The floor holds no monsters at build, no seals, traps, fountain, merchant, encounter,
  containers or tome (the trial's hidden cache, R13, is a wall find and not counted as a
  container; owner, 2026-11-29); the escape door stands in the start room, unlocked, with no switch.
- [x] The floor holds exactly one of each kind in the trial's table, each in its own room, none in
  the start room (checked per kind as each row lands). The reliquary, the vault and the dais are
  all present at once, each found by the challenge lookups. **(owner, 2026-11-29.)**
- [x] The body is the entering character's class at level 20, wearing their worn gear; the seat made
  no `CheckOutRunGear` call.
- [x] Every way out (escape through the door, death, forfeit, disconnect past the grace, the run
  closing) makes no `ApplyRunProgress`, no `PublishSettlement`, no `PublishMatchComplete`, sends no
  settlement record, and sends the delver to the hub. The record and the hub seat keep their real
  level and XP.
- [x] With FS-T60CR's banking in: escaping the trial with currency in the pouch writes no
  `currency.banked` row.
- [x] A Spire run through the Spire's door, and the endgame test run, are unchanged.
- [x] No change to `internal/matchmaker`, `internal/match_queue`, items-service, character-service,
  wallet-service, proto, migrations, the HTTP contract or deploy manifests.
- [x] Client on: the "Room Trial" label shows at the gate; stepping in sends one
  `start_dev_room_trial` and nothing more until answered; `world_entered` takes the player into the
  run as the endgame gate's does; a refusal is a `notice` and the gate can be tried again.
- [x] Client `production`: no label, and stepping onto the gate sends nothing.
- [x] Client: leaving the trial with no settlement record returns to the hub with no record drawn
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

## Change: Every variant in the trial
Status: shipped
Date: 2026-12-05

> Promoted `--from-thread` on 2026-12-05 from this section's own scoping notes (the 2026-12-05
> scope-it session that also scoped FS-36KZS, FS-2A6D8 and FS-544VP) and the approved
> hidden-escape charter. **(owner)** marks Kranti's words; **(charter default)** a default carried
> by that charter's approval, with its reason; **(promotion default)** what neither settled and
> this promotion picked, as the smaller v1; *(from code)* what reading the code at `53bb467b`
> showed. Requirements number on from R22. Where one amends an earlier requirement it says so; the
> rest of §A-§D stands.
>
> **Why (owner):** "some multiplayer mechanics are missing in the dev test room puzzles... and NPC
> encounters and stuff should be there too, basically all the variants copy pasted once should be
> there", and the new mystery wall kinds go "in the dev test room too".

### Found in the code

- **C8** *(from code)*. Party entry (FS-BJNYC) lives in `internal/gameserver/party_entry.go`: the
  press is checked against the Spire's door (`AtSpireGate`) and the run is built with
  `CreateGameSession`; nothing else in it names the Spire. `startRunOfOne` already routes on the
  pod's party cache (`inParty`) before the gate check, refusing a party member
  `Your party enters together.`
- **C9** *(from code)*. A floor's encounter is one record (`dungeonFloor.encounter`, read by
  `handCageKey`, `floorEncounter`, room contents, traps and the plates' quiet rooms), as the
  challenge record was before this FS's §B R13 made it a list.
- **C10** *(from code)*. Two seal kinds are bound to a floor's stairs room: the Chasm is dug only
  across it (`chasmFrameOf` on `layout.Stairs`), and the Hidden Key's key is used only on its gate
  (`layout.Stairs.Barrier`). Any unbroken seal on a floor refuses that floor's climb
  (`sealHolds`). Every layout has a stairs room, the top floor's included, where it stands empty.
- **C11** *(from code)*. A run's merchant buy is paid from the pouch first, then by a wallet debit;
  a run built without a wallet refuses what the pouch does not cover `wallet_unavailable`
  (`purchase.go`, `UseWallet`). `createRun` gives every run the pod's wallet today.
- **C12** *(from code)*. A kind's ambush, wave or call draws from the floor's monster pool, which
  the Spire's population sets; the trial sets it only in its reliquary row today.
- **C13** *(from code)*. A contract (FS-4EC7Z §E) is placed by the Mercenary's Take a Contract on a
  floor with stairs; its mark spawns then, in a far room. Nothing is laid for it at the build.

### Requirements

#### E. A party in the trial (game-service, game-client)

23. **A party enters the trial as it enters the Spire.** `start_dev_room_trial` from a member of a
    party (the pod's party cache, a party of one included) is answered by FS-BJNYC's party entry
    in place of R5's refusal: its refusals in its order, sent as its `party_notice` codes; its
    ready check (30 s, the leader accepted, every member shown it); its gear read and party
    re-read; one run for the whole roster built at once and remembered as the party's run, so the
    party is locked inside it and the lead passes on a drop as in any party run. Only two things
    differ: the leader must stand at the trial's gate, not the Spire's door, and the run built is
    a trial. A member who is not the leader is refused `not_leader`; a party of one `too_few`.
    Ahead of it nothing changes: server off is `Unknown action` (R6), no character and already in a
    run are answered as R5 answers them. **(charter default: "a party can enter the trial";
    reason: the multiplayer mechanics, plates held by two, allies, guarding a channel, can only be
    tried with a party. Promotion default: the server routes the trial's one action, as
    `startRunOfOne` already routes on the party cache (C8), rather than the client sending
    `party_enter` from the trial gate: the gate has no dialogue (R4), and no new action, message
    or payload is needed.)**
24. **One ready check, its gate remembered.** A ready check carries the gate it was opened from
    and, once everyone accepts, builds by it: the Spire's run or the trial. A party holds at most
    one open check, from either gate (`checking`). `party_enter` at the Spire's door, its checks
    and its runs are unchanged.
25. **Every member is seated as one delver is.** Each member of a party trial is seated as R17 and
    R18 seat one: their own character and class, at level 20 on a copy, worn gear read, nothing
    checked out. Nothing settles for any of them (R16).
26. **Client: the gate's wait ends on any answer.** Stepping into the trial gate still sends one
    `start_dev_room_trial` and nothing more until it is answered (R4). Besides `world_entered` and
    a refusal of that action, a `party_ready_check` opening and a `party_notice` with one of party
    entry's refusal codes now answer it. The ready-check popup and the notice's chat line are
    FS-BJNYC's, unchanged; the popup's question still names the Spire. **(promotion default: the
    trial is a run of the Spire, and a dev tool takes no words of its own.)**

#### F. Two floors (game-service)

27. **Height 2** *(amends R9)*. The trial is floor 1 and floor 2, floor 2 its top. Floor 1 has
    stairs, laid in its layout's stairs room as a Spire floor's are, with no gate and no seal, so
    they climb once the party is gathered (FS-F6F88). Floor 2 has none. Still no tome plan and no
    hallowed-altar plan. **(charter default: "two floors"; reason: the split escape door and
    switch, and kept floors with stairs down, can only be tried across two.)**
28. **Two fixed layouts** *(amends R10)*. One seed and one parameter set per floor, in one
    per-floor table in `dev_room_trial.go`; each set holds enough rooms and grid for every row of
    its floor. These are the tunables: changing a floor's seed or set is `Tunes FS-JKGJF`. The same
    build makes the same two floors every time. **(scoping note: "a larger fixed layout chosen so
    every row fits".)**
29. **Each floor its own rows** *(amends R13)*. The kinds table is per floor: each floor names its
    rows (§G), laid in the order a Spire floor lays them (FS-5FZ4J §H R45; the wall clue still last;
    R45's order names neither the encounters nor the challenges, so the trial lays its encounter
    rows after its challenge rows and before the traps: the challenges pick their rooms in room
    order and the encounters draw theirs, so a draw ahead of them could move the portcullis vault
    onto the pit-ringed dais's dead end).
    Climbing builds floor 2 by the trial's own build (R11) from its row of the table. Every rule of
    R11 and R13 holds on each floor: each kind through its own builder, forced on, with no roll and
    no per-floor gating or count; each in a quarter of its own, never the start room; a kind that
    fits nowhere skipped with a warning.
30. **A door home on every floor** *(amends R12)*. Each floor's start room holds an unlocked escape
    door with no switch, the developer's own exit, apart from the run's hidden escape (R40): no
    switch locks or unlocks it, and stepping through it is the run's escape path minus the
    settlement. **(charter default: "keeps its unlocked escape door in the start room as the
    developer's exit"; promotion default: on floor 2's start room too, so leaving floor 2 needs
    neither the stairs down nor the hidden escape.)**
31. **Each floor sets its pool** *(C12)*. At its build each trial floor sets its monster pool at the
    seated level (R17) and its depth, as the Spire's population would, so every kind's own
    ambushes, waves, calls and spawns draw from it. The trial still populates no monsters (R11).
32. **No wallet** *(C11)*. A trial run is built without the pod's wallet. A buy from any merchant in
    the trial is paid from the buyer's pouch (run currency found in the trial, never banked, R16);
    one the pouch does not cover is refused `wallet_unavailable` (FS-9JV5K). **(promotion default:
    the trial must never reach a record (R16) and a merchant's debit is a wallet write; no purchase
    code changes.)**

#### G. One working copy of every kind (game-service)

33. **What stands on each floor.** **(owner: "copy pasted once")**

    | Floor 1 (stairs up) | Floor 2 (top) |
    |---|---|
    | the six rows of §B R13 (secret shortcut, locked reliquary, portcullis vault, pit-ringed dais, hidden cache, wall clue) | the five seals (R35) |
    | the three encounters (R37) | the corridor secret door and its hidden room (R36) |
    | the contract mark (R38) | the healing fountain (R36) |
    | a trap quarter (R34) | the hallowed altar (R36) |
    | the wandering merchant (R34) | the escape door's mystery chamber (R40) |
    | the switch's mystery chamber (R40) | a reward chamber holding the merchant (R40) |
    | a reward chamber holding the better chest (R40) | the altar of transferring light (R41) |
    | | the stairs down (R42) |

    **(promotion default, the split: the seals on the top floor, which has no stairs for them to
    gate (R35); the switch below the door, as FS-36KZS requires; the chamber merchant on floor 2,
    since floor 1's own merchant would turn a chamber merchant into the chest (FS-36KZS); the
    contract on floor 1, the floor with stairs (C13); the stairs down on the floor above the
    first (FS-2A6D8); the transferring altar on floor 2, inside FS-544VP's floors.)**
34. **Floor 1's traps and merchant.** One trap quarter: a room whose content is traps, its traps
    laid by the traps' builder on that room's trap ground only, their kinds and spacing as shipped
    (FS-KE075 §Change: Room variety R80; FS-5FZ4J). The wandering merchant (FS-9JV5K) in a room of
    its own, with floor 1's stock, paid as R32 says.
35. **Five standalone seals on floor 2.** Lever Order, Weighted Plates, Hidden Key, Chasm and
    Braziers, one seal each, each through its own kind's plan and work, forced on. None is
    chained: every seal's pieces stand from the build, and breaking one lays nothing and wakes only
    its own ambush. They stand where their kinds put them on a Spire floor: the levers and their
    mural, the plates' room, the three braziers, each in quarters of their own; the stair key in a
    hidden room of its own behind its secret door; the Chasm across floor 2's stairs room, with the
    gate at that room's doorway shut while a gate-holding seal stands and opened on the tick the
    last one breaks (FS-5FZ4J §B R13). Floor 2 is the top, so its stairs room holds no stairs and
    neither the gate nor the Chasm gates anything. **(charter default: "each a standalone working
    instance; the trial's stairs are not gated by them"; reason: five seals cannot all gate one
    stair. Honoured by laying them on the top floor: the Chasm and the Hidden Key are bound to a
    stairs room (C10), and floor 1's, whose stairs climb, could not hold them without gating its
    climb.)**
36. **Floor 2's secret door, fountain and altar.** The corridor secret door and its hidden room,
    holding the hidden room's chest (FS-5FZ4J §F R35-R39), laid by the hidden rooms' own lay;
    floor 2's set asks for two hidden rooms, this one and the stair key's (R35). The healing
    fountain (§G R40) in a room of its own. The hallowed altar (§G R42) in the open, in a quarter
    of its own, laid with no run plan.
37. **Three encounters on floor 1.** Lost Pilgrims, Captives and Cutthroats (FS-4EC7Z), each
    through its kind's plan and lay, forced on, each in a room of its own. The Captives' key lies
    on its planned spot: no elite stands in the trial to carry it, which is the shipped fallback.
    The floor's encounter record holds a list (C9), as the challenge record does (§B R13): a second,
    different kind is added to it, every encounter lookup checks every encounter, and a Spire floor
    is unchanged, at most one. **(promotion default: as the challenges'; reason: two floors hold
    three encounters only if one holds two, and a list is the change the owner approved for the
    challenges on 2026-11-29.)**
38. **The contract mark.** Floor 1 has stairs, so a Mercenary's Take a Contract (FS-X2CMM) places the
    trial's one contract there and its mark spawns as FS-4EC7Z §E has it (C13); nothing is laid
    for it. On floor 2, the top, it is refused as on any top floor.
39. **Out: bosses and the population.** No champion, Daa'gon, Vorsk, tome or summoning, and no
    ambient monster population: the only monsters are what a kind raises itself (an ambush, a
    wave, the mark and its cutthroats). **(charter default; reason: the endgame test run covers the
    bosses.)**
40. **FS-36KZS's rows.** The switch's mystery chamber on floor 1 and the escape door's on floor 2,
    each laid through FS-36KZS's builders forced on: the trial sets its escape plan (FS-36KZS §A
    R1) to the door on floor 2 and the switch on floor 1, with no draw; and one reward chamber of
    each content, with no roll, the better chest on floor 1 and the merchant on
    floor 2. Each mystery wall stands where FS-36KZS allows one (a room's wall, never the start or
    stairs room), and is found, opened and shown as FS-36KZS has it. Pulling the switch unlocks the
    run's escape door and says its lore line as on a Spire run; stepping through that door is an
    escape, unsettled (R16). The two floors' sets ask for whatever chamber room FS-36KZS's
    generator reserves; a seed that no longer fits every row is retuned (R28).
41. **FS-544VP's altar.** The altar of transferring light on floor 2, laid through FS-544VP's
    builder forced on. It stands in no room that comes within two interact reaches of a merchant,
    so the wares panel and the altar's pick are never both in reach (floor 2 holds the reward
    chamber's merchant, R40). An offering works as shipped (the item leaves the bag, the delver's
    use is spent), and nothing settles: no stash write (R16). **(scoping note: "a transfer in the
    trial never settles: it only proves the flow".)**
42. **FS-2A6D8's stairs down and kept floors.** Floor 2's stairs down stand at its arrival point,
    laid through FS-2A6D8's builder. The trial's floors are kept as any run's are: going down
    restores floor 1 as it was left, never rebuilt or rerolled, and climbing again restores floor 2.
    Entering the trial again still builds a fresh trial (R15).

#### H. Bounds

43. *(amends R20, R21)* Besides R21's sites: `party_entry.go`, `hub.go` and `server.go` in
    `internal/gameserver` change for §E and R32, and the encounter record's readers (C9) for R37,
    each branching on the trial or reading the list so a Spire run, a Spire party entry and the
    endgame test run behave exactly as today. No change to `internal/matchmaker`,
    `internal/match_queue`, the party store or its Redis structure, items-service,
    character-service, wallet-service, proto, migrations, the HTTP contract or deploy manifests,
    and no new env var or wire action.
44. *(amends R22)* Every kind is called through its own builder, never copied. A sibling FS's row
    lands with that FS's builder; until then the trial plays without it.

### Acceptance Criteria

- [x] Off: `start_dev_room_trial` from a party leader is `Unknown action`, with no ready check and no
  session.
- [x] On, a leader of a party of two or more, all in the town, at the trial's gate: the ready check
  opens for every member; when all accept, one trial session holds the whole roster, each member
  told `world_entered`; no matchmaker or queue write happens.
- [x] On, party entry's refusals at the trial gate, each as its `party_notice` code: not the leader
  (`not_leader`), a party of one (`too_few`), locked (`locked`), a check already open
  (`checking`), a member away (`not_in_town`), the party unreadable (`unavailable`).
- [x] A Spire party entry at the Spire's door, a solo Spire run and a solo trial behave exactly as
  before.
- [x] Every member of a party trial is their own class at level 20 in their worn gear, no
  `CheckOutRunGear` call was made, and every way out settles nothing for any of them.
- [x] Client: after a party member steps into the trial gate, a `party_ready_check` or a party-entry
  refusal ends the wait, and the next step asks again.
- [x] The trial's height is 2; floor 1 has stairs with no gate and no seal and climbs at once; floor
  2 has no stairs; two trials build the same two floors.
- [x] Each floor's start room holds an unlocked escape door that no switch changes.
- [x] Each floor's monster pool is set at the build; no monster stands at either build.
- [x] A trial run has no wallet: a buy the pouch covers is granted; one it does not is refused
  `wallet_unavailable`, with no wallet call.
- [x] Floor 1 holds every floor-1 row of R33 that has landed, floor 2 every floor-2 row, each in
  quarters of its own and none in the start room (checked per row as each lands).
- [x] Floor 2's five seals stand at once, none chained; each breaks by its own working; breaking one
  lays no other's pieces; the gate opens when the last gate-holding seal breaks.
- [x] Floor 1's three encounters stand at once, each found by the encounter lookups; a Spire floor
  still holds at most one.
- [x] A Mercenary's Take a Contract on floor 1 spawns a mark; on floor 2 it is refused as on any top
  floor.
- [x] With FS-36KZS in: both mystery chambers and both reward chambers stand on their floors;
  pulling floor 1's switch unlocks floor 2's escape door; stepping through it settles nothing.
- [x] With FS-544VP in: an offering at floor 2's altar takes the item and spends the use; nothing
  settles and no stash write is made.
- [x] With FS-2A6D8 in: floor 2's stairs down take the gathered party to floor 1 as it was left, and
  climbing again finds floor 2 as it was left.
- [x] No change to `internal/matchmaker`, `internal/match_queue`, the party store, items-service,
  character-service, wallet-service, proto, migrations, the HTTP contract or deploy manifests.

### Edge States

- **A party member's client is in production:** their client ignores the gate but still shows the
  ready check; accepting seats them in the trial. The server's guard is what gates the trial.
- **The ready check fails** (a decline, the 30 s window, a member leaving the town or
  disconnecting): cancelled as FS-BJNYC has it; no trial is built.
- **A lone leader:** refused `too_few`; they leave the party and enter alone (R5).
- **The leader drops inside the trial:** the lead passes to the earliest-joined member, as in any
  party run; the trial goes on.
- **Climbing with a delver dead or away:** the party moves together as FS-F6F88 has it.
- **A buy the pouch does not cover:** refused `wallet_unavailable`; nothing debited.
- **Every seal on floor 2 broken:** the gate opens on an empty stairs room; nothing else changes.
- **The Captives freed or the Cutthroats hired on floor 1, then the party climbs:** the allies stay
  behind (FS-4EC7Z) and, with FS-2A6D8 in, are there on return.
- **A sibling FS not yet built:** its rows are not in the table; the trial plays with the rest
  (R44).
- **A sibling's generator change moves a floor's layout:** the rows move with it; a row that no
  longer fits is skipped with a warning until the seed or set is retuned (R28).
- **A two-body seal with one delver:** laid anyway, forced; every seal kind is solvable by one
  (FS-5FZ4J R10).

### Out of Scope

- Bosses and the ambient population (R39); a third floor; a floor or kind picker.
- Any mechanic, piece, roll, reward or look of any kind laid here, the sibling FSs' included.
- Party entry at the Spire's door, the party store, random-match parties, the queue and the
  matchmaker.
- Words of the trial's own on the ready check or the party notices.
- Settling anything from a trial, a transfer at the altar included.
