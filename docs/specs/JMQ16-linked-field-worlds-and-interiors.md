# FS-JMQ16: Linked field worlds and interior worlds

> Status: work-order · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Field worlds" (field worlds linked by gates · interior field worlds joined by stairs · field state sent by nearness); `game-client/SPECIFICATION.md` "### Field worlds" (moving between linked field worlds and interior floors) → this FS · Builds on: [FS-X2F2H](X2F2H-field-worlds-and-gentle-meadows.md) (the field world kind; its `## Change: Linked fields, one journey, respawn at the way in, empty fields sleep` stub points here), [FS-KE075](KE075-floor-1-dungeon.md) §G (interest culling in runs), [FS-8RBQY](8RBQY-tower-interior-run-look.md) (interior look, tower ambient), [FS-9PN7X](9PN7X-building-exteriors-and-indoor-blackout.md) (indoor blackout), [FS-BDRTJ](BDRTJ-dev-test-room.md) (the dev test room, where this FS's interiors are proved), [FS-PQ2TW](PQ2TW-arrival-card.md) (arrival card) · Related ADRs: [ADR-0030](../adr/0030-field-worlds-are-per-replica-channels-entered-by-a-local-world-switch.md) (field channels per pod, amended by 0115), [ADR-0113](../adr/0113-interiors-and-floors-outside-the-spire-are-field-worlds-joined-by-gates.md) (interiors are field worlds joined by gates), [ADR-0114](../adr/0114-a-field-journey-settles-once-when-the-player-leaves-the-linked-fields.md) (a field journey settles once), [ADR-0115](../adr/0115-an-empty-field-channel-stays-built-but-does-not-tick.md) (an empty field channel does not tick), [ADR-0117](../adr/0117-new-field-zones-are-hand-laid-from-reusable-stamps-and-re-tinted-kits-not-generated.md) (hand-laid from stamps) · Consumers: FS-6J5F3, FS-THHST, FS-W7RM2, FS-94CK3, FS-RSRDG, FS-T1V3G, X2F2H `## Change: A sprawling Meadows`

> **Amended 2026-12-05 [coordinator ruling, charter]:** walls are static map geometry. A field
> sends its walls whole, once per arrival, and never cuts them by nearness. D14's wall clause,
> R27's walls, R28, D24, R35 and their acceptance criteria are struck (struck text kept beside
> each); R30's Forest budget is corrected to 64; D26 and R30a–R30c, R35a are added. See
> "Amendment 2026-12-05" at the end of Requirements.
>
> **Amended 2026-12-05 (2) [coordinator ruling 2, charter]:** a field's walls travel in its
> `world_entered`, not in any state. The client keeps them in its store and the field scene draws
> them from there. D6's "gains nothing", D26's mechanism, R30a–R30c, R35a and their acceptance
> criteria and edge states are struck (struck text kept beside each); D27, R30d–R30f and R35b are
> added. The wire changes: a field's `world_entered` gains `walls`. See "Amendment 2026-12-05 (2)"
> at the end of Requirements.
>
> **Amended 2026-12-06 [charter cleanup, records only]:** the *Default in tension* note is struck
> (ADR-0115's consequence now matches D13) and R1's list of replaced fields no longer names
> `HubGate`, which is kept. No behaviour changes. See "Amendment 2026-12-06" at the end of
> Requirements.

## Summary

Field worlds stop being dead ends hanging off the town. A field can have several **gates**: the
road home to the hub, roads to other fields, and **doors** into **interior worlds** (a castle
floor, a tomb level) whose **stairs** lead on to the next floor. Walking into any of them moves
the player to the next world on the same pod, carrying their body exactly as it is: no loading of
gear, no settlement. The whole trip is one **journey** that settles once, when the player comes
home, drops or leaves for the roster. A player who falls rises at the **way in** they used to
enter that world. Empty fields sleep, so a pod pays only for the fields people are in, and each
player is sent only the part of a large field near them. This FS builds the machinery and proves
it on a dev-only cellar under the dev test room; the zone FSs (consumers above) lay out the real
places on it.

## Decision log

Scoped 2026-12-05 with the owner and locked under a charter ("make all decisions from here on
yourself, build it, only escalate for big problems"); promoted to work-order 2026-12-05 from the
scoping notes and ADRs 0113–0115 (`--from-thread`, no interview: the charter covers it).
Provenance: **[user]** the owner's own call; **[agent, accepted]** proposed in the session and
accepted by the owner; **[charter default]** decided by the agent after the charter was granted;
**[write-a-spec default]** a gap the notes left open at the acceptance-criteria level, filled at
promotion. **(not challenged)** converged without adversarial review. **Lane: all agent lane,
game-server included [user].** This FS lands before every zone FS.

| # | Decision | Provenance |
|---|----------|------------|
| D1 | Zone graph: hub → Gentle Meadows → Wayfarers' Road → Greywold Barrens (north) / Ashmar Sands (south); hub → Forlorn Fen (west). No hub shortcut gates. Laid out by the zone FSs, not here | [user] |
| D2 | Field ids are not shown to players and are easy to rename; display names live client-side | [user] |
| D3 | A field place may have several gates, each to one destination world (the hub, another field, an interior). Stairs and doors are gates | [agent, accepted] |
| D4 | Crossing a gate is the same local world switch hub↔field uses, on the same pod (ADR-0030) | [agent, accepted] |
| D5 | One client→server action takes any gate the body stands at: `leave_field` gains an optional `to` (the gate's destination); absent means the road home, so today's client keeps working. `enter_field` from the hub is unchanged. No HTTP endpoint, no RPC, no migration | [charter default] (one action); wire shape [write-a-spec default] |
| D6 | `world_entered` for a field keeps `field: <id>` ~~and gains nothing~~ and gains only `walls` (D27, amended 2026-12-05 (2)): the client derives look, interior darkness and display name from the field id | [charter default]; `walls` [coordinator ruling 2, charter] |
| D7 | Interiors (castle floors, tomb levels) are their own field worlds: a channel per pod, built at boot, entered by a door gate, floors joined by stairs gates. Fixed, hand-laid, never generated. Single-room huts stay roof-lift buildings (FS-6J5F3) | [agent, accepted] (ADR-0113); fixed [user] |
| D8 | Crossing between linked fields carries the in-memory body (HP, resource, equipment, satchel, XP tally, buffs, cooldowns) with no settlement and no items-service read | [agent's own correction, accepted] (ADR-0114) (not challenged) |
| D9 | The **journey** settles once through the existing match-end outbox (X2F2H §F, `world_type: field`) on return to the hub, disconnect, or leaving for the roster. Only the hub entry reads the loadout | [agent, accepted] (ADR-0114) |
| D10 | The settlement's `field` names the field the journey ended in; deaths and XP are summed over the journey; the visit id becomes the journey id, minted on leaving the hub; the per-visit struct is generalised, not duplicated | [charter default] |
| D11 | A fallen player rises at the arrival point of the way in they last entered **this** world by, full health, after 3 s (X2F2H D11 timing) | [agent, accepted] |
| D12 | An empty field stays built but does not tick (reverses X2F2H D21) | [agent, accepted] (ADR-0115) (not challenged) |
| D13 | On the first arrival a sleeping field wakes, and the timers that would have run out while it slept (monster respawns, chest restocks, pile reservations and lifetimes, corpses) are caught up at once, so a zone is populated when someone walks in. AI, movement and combat are never caught up | [charter default]; see *Default in tension* below |
| D14 | A field culls monsters, containers (piles and chests), NPCs ~~, lore objects and walls~~ and lore objects per recipient by the runs' nearness rule (walls struck 2026-12-05: sent whole once per arrival, D26). Same radius (1600 px) to start. The hub is unchanged | [agent, accepted]; radius [charter default] |
| D15 | Wall budgets per zone stay asserted by tests, counted per world | [charter default] |
| D16 | Client: a field→field `world_entered` restarts the field scene in the new field's look with no hub round-trip; an interior takes a dark, torch-lit ambient from its field id; stairs and doors read as gates you walk into; an outdoor gate shows a signpost with where it leads; doors and stairs carry no label | [charter default] |
| D17 | The loading bar (FS-C4JWH) and the field minimap (FS-P0HSP) are not pulled in | [charter default] |
| D18 | A gate's arrival point lies in the gate's own world (as the hub gates' do today): crossing from world A to world B sets the player down at the arrival point of B's gate back to A. So every field gate is paired with a gate back, and the way in for B is B's gate to A | [write-a-spec default]: the notes said "names the arrival point on the other side"; pairing keeps each map's data self-contained and matches `GateArrival` |
| D19 | A pod refuses to start on a broken gate graph: an unpaired gate, a destination with no channel, an arrival point inside its own gate's range, two gates in one world to one destination | [write-a-spec default] |
| D20 | A journey remembers the hub gate it left the hub by; coming home from a field with no hub gate (a disconnect in the Barrens) seats the player at that hub gate's arrival point | [write-a-spec default] |
| D21 | A journey that began in the dev test room never settles wherever it ends (the dev cellar included): dev-ness is a property of the journey, not of the field it ends in | [write-a-spec default]: keeps FS-BDRTJ R10's guarantee once the dev room links onward |
| D22 | The machinery is proved on a **dev cellar**: two dev-only interior worlds under the dev test room (a door down from the room; stairs from cellar 1 to cellar 2), built only when the dev test room is on | [write-a-spec default]: no zone exists yet to walk through, and the zone FSs build on this one |
| D23 | Players are never culled in a field; gates are never culled | [write-a-spec default] (few of each; the client needs every gate) |
| D24 | ~~The client draws each wall the first time it is sent and never removes it when it drops out of range; a wall's dressing depends only on that wall and the field's seed~~ Dropped 2026-12-05: walls are no longer culled (D26), so nothing arrives late | ~~[write-a-spec default]: culled walls would otherwise vanish or re-roll their trees~~ [coordinator ruling, charter] |
| D25 | A field→field crossing is an arrival for the arrival card (FS-PQ2TW): the new world's name plays, as on entering from the hub | [write-a-spec default] (falls out of today's kept-place rule) |
| D26 | Walls are static map geometry: a field sends its walls whole to a recipient once per arrival ~~(in their first state in that world after they enter)~~ and never cuts them by nearness; ~~later states for that recipient leave the `walls` key out. The client keeps its draw-once wall code.~~ (mechanism struck 2026-12-05 (2): they ride the arrival's `world_entered`, D27). Per-world wall budgets (D15) bound the one-time payload. Follows ADR-0060 (a run sends its floor map once) | [coordinator ruling, charter] 2026-12-05: I-JMQ16-7 found planning walls as they arrive breaks shipped Forest stands (FS-3QHQZ R23–24, FS-KSD6K R17: `planTreeStands` plans a stand cell from neighbouring wall rects under a shared 400-tree cap) |
| D27 | A field's walls travel in the field's `world_entered`, sent on every arrival (hub → field, and each gate crossing), never in a state. The client keeps them in its store, as it keeps a run's floor map (ADR-0060 Decision 3, FS-KE075 §H R40), and the field scene draws them from the store. No per-recipient "walls owed" bookkeeping on the server. The hub's `world_entered` and states are unchanged | [coordinator ruling 2, charter] 2026-12-05: code review of I-JMQ16-7 found the once-per-state design loses the walls. A body is a recipient before its `world_entered` is queued, states and `world_entered` share one queue, the field scene subscribes only in `create()` and the socket buffers nothing; so the one walls-bearing state can be eaten by the hub scene or the old field scene, the mark clears, and the field never draws its walls. `world_entered` is the message the scene switch hangs on, so walls carried in it cannot be missed |

### Default in tension

> Struck 2026-12-06: ADR-0115's *Consequences* was corrected during the charter run to match D13
> (due respawns fill on wake), so nothing is in tension. Struck text kept below.

~~D13 (the charter default) catches up timers that fell due while a field slept. ADR-0115's
*Consequences* says the opposite ("time does not pass in a sleeping field ... still dead when the
next one arrives, until its respawn timer runs out in waking time. Accepted."). The ADR's
*Decision* (does not tick; wakes on first arrival) is honoured either way: the catch-up runs no AI,
movement or combat. This FS follows the charter default and the scoping edge case ("a pile's
expiry clock is wall time, checked on wake"), because the owner's goal was "a zone is populated
when someone walks in". ADR-0115 is immutable; the charter run should record the reversal of that
consequence (a short ADR or an amendment line), not this FS.~~

## Requirements

### §A Gates between field worlds

1. A field place declares a list of **gates** in place of today's single `Entrance` /
   `EntranceRange` / `Arrival` ~~/ `HubGate`~~ (struck 2026-12-06: `HubGate` is kept, as the end of
   this rule says). Each gate has: where it stands, its range, its
   **destination** (the hub, or another field world by id), and its **arrival point** in its own
   world (D18). A place linked to the hub keeps naming the hub gate it hangs off (today's
   `HubGate`) so `enter_field` still finds it.
2. A field gate's destination on the wire (`GateState.destination`) is `hub` for the road home and
   the destination field's id for any other gate. The hub's own gates keep their destinations
   (`spire`, `meadows`, `forest`, dev gates).
3. Gentle Meadows, the Forlorn Forest and the dev test room keep exactly the one gate they have
   today (to the hub), at the same place, range and arrival point. No player-visible change.
4. At boot, before anything starts, every built field's gates are checked (D19): each gate's
   destination is the hub or a field this pod builds; each field→field gate has a gate back in its
   destination; each arrival point lies outside its own gate's range; no world has two gates to one
   destination. A failure is a boot error naming the field and gate, as a Forest that cannot be
   laid out is today.
5. Every gate is recorded as occupied space (as the entrance is today) so nothing placed later
   lands on it, and indexed for the at-gate query without the world's lock (`gateIndex`).

### §B Crossing a gate

6. `leave_field` takes an optional `to`: the destination of the gate the player wants to take.
   Absent or `hub` is the road home, exactly as today (X2F2H R14–R16).
7. A crossing to another field is accepted only if, in order: the player's record names a field
   world (`not_in_field`); this world has a gate to `to` (`unknown_gate`); the body is within that
   gate's range as the tick last measured it (`not_at_gate`); the body is alive (`fallen`).
   Refusals answer `{ action: "leave_field", error, payload: { message, reason } }` as today.
8. On an accepted crossing the body leaves world A and is set down in world B at the arrival point
   of B's gate to A, as the **same body**: health, class resource, equipment and satchel (their
   item entities), XP and level, buffs and cooldowns as they were. No items-service call, no
   outbox write, no settlement. The journey travels with it (§C).
9. The player's record moves from A to B only while the connection that asked is still the
   member's live one (`moveRecordOnConn`); the client is then sent `world_entered` with
   `world_type: field` and `field: <B's id>`.
10. A crossing never fails half-way: if the record can no longer move (the connection dropped, or
    another way out moved the record first), the crossing itself ends the journey in B and settles
    it, as `EnterField` ends a visit whose move was refused. A journey settles exactly once
    whichever of crossing, disconnect, `leave_hub`, `enter_hub` and the road home touches it first
    (§C R15).
11. Nothing follows the player across a gate: a monster chasing them loses its target and goes
    back to its own behaviour in A; a pile they made stays in A under its own clocks.
12. Two players arriving together share the arrival point; there are no arrival slots in fields
    (bodies pass through each other in fields already).
13. The dev test room, and only while it is on, gains a door gate to `dev_cellar_1`; `dev_cellar_1`
    has a gate back to the dev test room and stairs to `dev_cellar_2`, which has stairs back (D22).
    Both cellars are small hand-laid interiors with a few keep-outs, no creatures and no chests
    (sizes in §E).

### §C The journey

14. The per-visit record (`FieldVisit`) is generalised into the **journey** (D10): one record per
    player from leaving the hub to leaving the linked fields. Its id (the journey id) is minted at
    `enter_field`, the gear is checked out under it (FS-18Z5F §C R13–R14), and it is the
    settlement's `session_id`. It carries: member, character, username, the hub gate it left by
    (D20), entered-at, left-at, level and experience at the end, experience gained and deaths summed
    over every world crossed, equipment and satchel at the end, consumed item ids, whether it began
    in the dev test room (D21), and the field it is in now.
15. A journey settles once, through the existing `VisitSettler` → match-end outbox path
    (`world_type = "field"`), only when the player leaves the linked fields: the road home, a
    disconnect (home in the hub on reconnect, X2F2H D7 unchanged), `leave_hub` from a field, or
    `enter_hub` taking them. Its `field` is the field it ended in. Crossing a gate is not a leave.
16. A journey that began in the dev test room is never written to the outbox and its progress is
    never applied to the record, wherever it ends (D21).
17. Coming home seats the player at the arrival point of the hub gate the field they leave from
    hangs off; from a field with no hub gate (a disconnect or `leave_hub` deep in the fields), at
    the arrival point of the hub gate the journey left by (D20); with neither, the hub spawn.

### §D The way in and respawn

18. Each body remembers its **way in** to the world it is in: the arrival point it was set down at
    as it entered that world (the hub gate's arrival point's counterpart, i.e. the field's hub gate
    arrival, when from the hub; the arrival point of the gate back to A when from A). It is replaced
    on every crossing and dropped when the body leaves.
19. A fallen player rises at their way in, at full health and a full class resource, after
    `FieldPlayerRespawnDelay` (3 s), as X2F2H R23 does at the entrance today. A death counts once in
    the journey's deaths.
20. The fallen refusal's words no longer name the road home: "You have fallen. You will rise where
    you came in."

### §E Interior worlds

21. An interior world is a field world in every respect (a channel per pod, built at boot, kill
    credit, killer-first piles, sleeping, culling, no queue). The server holds no interior flag;
    what makes it an interior is its look on the client and that it is entered by a door (D6).
22. The dev cellars (R13): `dev_cellar_1` 900 × 600 px and `dev_cellar_2` 900 × 600 px, each with a
    handful of keep-outs, gates 300 px or more apart, arrival points outside their gates' ranges.
    Built and gated only when the dev test room is on.

### §F Empty fields sleep

23. On a tick where a field world holds no player body, it does not step: no monster AI, movement,
    combat, respawn countdowns, chest restocks or pile ageing, and nothing is broadcast. Its
    entities stay as they are. The hub and runs never sleep.
24. It wakes on the first tick a player body is in it. Before that tick steps, the wall time slept
    is credited once to its timers: monster spawn points' refill countdowns (a point that falls due
    rolls its monster, honouring the delver-exclusion rule against the bodies now there), chest
    restocks, drop piles' age (a pile past its lifetime is removed, a reservation past the
    killer-first window is lifted) and corpse lifetimes (D13). AI, movement and combat are not
    caught up.
25. The arriving player's first state comes from the waking tick, after the catch-up: they never
    see a frozen or half-filled first frame.
26. Each fall asleep and wake is logged once at debug level with the field and the time slept.

### §G Field state sent by nearness

27. In a field world each recipient is sent only the monsters, containers (piles, chests, sacks),
    NPCs ~~, lore objects (`seal_pieces`) and walls~~ and lore objects (`seal_pieces`) (walls struck
    2026-12-05, R30a) whose position lies within `interestRadius`
    (1600 px) of an interest centre, by the runs' rule (FS-KE075 §G R36–R37): the recipient's own
    body in play, else every body in play; with nobody in play, nothing is cut.
28. ~~A wall counts as near when any point of its rectangle lies within the radius of a centre (a long
    wall far from its centre point is still sent when its edge is near).~~ Struck 2026-12-05: walls
    are never cut by nearness (R30a).
29. Players and gates are never cut in a field (D23). The hub and runs are unchanged: a run's walls
    are still its floor map's, never its state's.
30. Each field place's wall count is asserted by a test against a budget per world (the Forest's
    ~~120 stays~~ `levelgen.ForestParams.WallBudget`, 64, stays (corrected 2026-12-05: 120 was never
    the code's figure); each new zone FS declares its own). The budget bounds the one-time wall
    payload of ~~R30a~~ R30d (amended 2026-12-05 (2)).
30a. ~~**Walls are sent whole, once per arrival** (D26, Amendment 2026-12-05). In a field world a
    recipient's state carries every wall of that world, never cut by nearness, in the first state
    sent to them after their body enters it (from the hub, or across a gate). Once a state carrying
    the walls has been handed to the recipient's connection, later states for them in that world
    leave the `walls` key out. Until then the walls stay owed: a state dropped before it reached
    the connection (a full send channel) is followed by one that carries them again.~~ Struck
    2026-12-05 (2): see R30d, R30e.
30b. ~~A new arrival owes the walls again: crossing back into a world, or entering it again from the
    hub, sends them afresh. A respawn at the way in is not an arrival and sends nothing new.~~
    Struck 2026-12-05 (2): see R30d, R30e.
30c. ~~The wire does not change shape: `walls` is already optional (`*[]*WallState`, `omitempty`;
    a run leaves it out, FS-KE075 §F R34), so a later field state simply lacks the key. The hub is
    unchanged: every hub state carries its walls, as today.~~ Struck 2026-12-05 (2): see R30f.
30d. **A field's walls ride its `world_entered`** (D27, Amendment 2026-12-05 (2)). Every
    `world_entered` for a field world carries `walls`: every wall of that world, whole, never cut by
    nearness, in today's `WallState` shape (`entity_id`, `position` (top-left), `width`, `height`,
    `house_id` when set), an empty list when the world has none. It is sent on every arrival: entering
    the field from the hub (`enter_field`), crossing into it through a gate (`leave_field { to }`,
    A → B and back B → A), and any other path that seats a body in a field and sends its
    `world_entered`. The server keeps no per-recipient record of who has the walls.
30e. **Field states never carry walls.** A field's state leaves the `walls` key out, for every
    recipient, every tick. A respawn at the way in is not an arrival and sends nothing. The hub is
    unchanged: its `world_entered` has no `walls` and every hub state carries its walls, as today.
    A run is unchanged: its walls are its floor map's (FS-KE075 §F R34).
30f. **The wire and the client contract change.** `world_entered` for a field gains `walls`; hub
    and run `world_entered` do not change. The client's `WorldEnteredPayload` gains an optional
    `walls`, and the `ClientGameState.walls` comment (server `types.ClientGameState`, client
    `types/gameState.ts`) says the key is the hub's only. No HTTP endpoint, no generated code.

### §H The client: moving between fields

31. The field scene treats every gate in the state as a way out: stepping into a gate's range (by
    the server-reported position) sends one `leave_field { to: <destination> }` and nothing more
    until the server answers with `world_entered` or a refusal. With two gates in range, the
    nearest one.
32. A field→field `world_entered` restarts the field scene for the new field (the world switch,
    `switchWorld`, already restarts a running target): nothing of the old field is left drawn, the
    new field's look and size come from its id, and the arrival card plays its name (D25).
33. An outdoor gate to the hub keeps its signpost reading "The road home". An outdoor gate to
    another outdoor field stands a signpost with that field's display name. A door (a gate between
    an outdoor field and an interior) and stairs (a gate between two interiors) carry no signpost
    or label. Without baked art, a gate's range is ringed on the ground, as the road home is today.
34. An interior field is drawn dark: the tower interior's ambient (FS-8RBQY), the player's own light
    as in a run, no daylight mist, and a black edge tint beyond its map. Outdoor fields keep
    daylight.
35. ~~A field's keep-outs are drawn as they arrive: each wall (by entity id) the first time a state
    carries it, never removed when it drops out of range, its dressing chosen from that wall and the
    field's seed alone (D24). The forest's leaf litter under a stand is laid with that stand.~~
    Dropped 2026-12-05 with D24 (see R35a).
35a. ~~The field scene keeps drawing its keep-outs once, as today: from the first state in the scene
    that carries walls, all of them together, so the Forest's stands are planned as shipped
    (FS-3QHQZ R23–24, FS-KSD6K R17). A state without the `walls` key changes nothing drawn and
    leaves the map's walls as last sent. Every arrival restarts the scene (R32), so a re-arrival
    draws the walls again from that arrival's first state.~~ Struck 2026-12-05 (2): see R35b.
35b. **The client keeps a field's walls in its store and the field scene draws them from there**
    (D27). The store takes `walls` from each field `world_entered` as it records the world (the same
    moment it records the session and field id), and lets them go when the player enters a world
    that is not a field; a missing or malformed `walls` is kept as none. The field scene reads the
    walls from the store when it starts and draws them all together once, with the field's first
    state (whose gates the ground and the forest's verges also need), so the Forest's stands are
    planned as shipped (FS-3QHQZ R23–24, FS-KSD6K R17). The field's map (FS-P0HSP) draws the same
    walls. Nothing in a state changes the walls drawn. Every arrival restarts the scene (R32) after
    the store has the new arrival's walls, so a re-arrival draws them again.
36. Refusal words for crossing: `unknown_gate` "That way is shut."; `not_at_gate` "Walk to the gate
    first."; `fallen` "You have fallen. You will rise where you came in."; `not_in_field` as today.
37. The client knows the dev cellars as field ids (`dev_cellar_1`, `dev_cellar_2`) with their size,
    an interior look and display names ("The Cellar", "The Deep Cellar"). A production build never
    receives them.

### Amendment 2026-12-05: walls sent whole, once per arrival [coordinator ruling, charter]

I-JMQ16-7 (walls cut by nearness and drawn as they arrive) found that D24 and R35 contradict
shipped Forest behaviour: `planTreeStands` plans a stand cell from its neighbouring wall rects and
a shared 400-tree cap (FS-3QHQZ R23–24, FS-KSD6K R17), so planning each wall alone flips edge-tree
counts and the live/dead mix. The charter's coordinator ruled: walls are static map geometry and
travel like a run's floor map (ADR-0060), sent once and whole.

- **Struck:** D14's wall clause; R27's walls; R28 (rectangle nearness); D24 and R35 (draw walls as
  they arrive, per-wall dressing); the Nearness wall bullet and the Client wall bullet of the
  acceptance criteria; the wall radius in Out of Scope. Struck text is kept above.
- **Corrected:** R30's Forest budget is `levelgen.ForestParams.WallBudget` = 64, not 120.
  `TestFieldPlaces_EachWorldKeepsItsWallBudget` (`internal/game/field_place_test.go`) already
  asserts every field's budget per world.
- **Added:** D26; R30a–R30c (walls once per arrival, owed until handed to the connection, owed again
  on each arrival; no wire shape change; hub unchanged); R35a (the client keeps its draw-once code;
  a re-arrival draws again); their acceptance criteria and edge states.
- **Slices:** I-JMQ16-7 is re-scoped to this; I-6J5F3-5 (hut walls whole under nearness) is void,
  since nothing cuts walls.

### Amendment 2026-12-05 (2): walls ride the field's world_entered [coordinator ruling 2, charter]

Code review of I-JMQ16-7, as built to the first amendment, found that a walls-bearing first state
can be lost. `SeatVisitor` and `AdoptBody` make the body a recipient of the field's broadcast before
the handler queues `world_entered`; states and `world_entered` share one per-connection queue; the
field scene subscribes to states only in `create()`, and the socket buffers nothing. So the one
state carrying the walls can reach the hub scene or the old field scene, or nobody, the server
marks the walls handed over, and the new field never draws them. The coordinator ruled: walls
travel in the message the scene switch hangs on.

- **Struck:** D6's "gains nothing"; D26's mechanism (first state, later states without the key,
  the client's draw-once-from-a-state code); R30a–R30c; R35a; the Nearness bullets for R30a, R30b
  and the send-refused case; the Client bullet for R35a; the Edge States "The walls-carrying first
  state is dropped", "A respawn at the way in" and "Two arrivals by one player in a row" in their
  first-amendment wording. Struck text is kept above.
- **Kept:** D26's rule that walls are static, whole and never cut; R30 and
  `TestFieldPlaces_EachWorldKeepsItsWallBudget`; the hub unchanged.
- **Added:** D27; R30d (walls in every field `world_entered`, every arrival path), R30e (field
  states never carry walls; respawn sends nothing; hub and runs unchanged), R30f (the wire change:
  a field's `world_entered` gains `walls`; the client's `WorldEnteredPayload` gains it); R35b (the
  client store keeps the walls, the field scene draws them from the store); their acceptance
  criteria and edge states.
- **Removed from the server:** the per-recipient "walls owed" mark built for R30a (its arrival
  counter, its clearing on an accepted send, the broadcast's nil-ing of walls per recipient).
- **Slices:** I-JMQ16-7 is re-scoped again to this.

### Amendment 2026-12-06: records catch up with the run [charter cleanup]

Records only; no behaviour changes and no new decision.

- **Struck:** the *Default in tension* note. ADR-0115's *Consequences* was corrected in place
  during the charter run (2026-12-05) to say due respawns fill on wake, which is D13. Found by
  I-JMQ16-5's review.
- **Corrected:** R1 listed `HubGate` among the fields the gate list replaces, while its last
  sentence (and the code) keeps it so `enter_field` can find the hub gate. Found by I-JMQ16-1's
  review, which judged the code right.

## User Stories

1. As a player in Gentle Meadows, I want to walk east into the next field without going back to
   town, so that the world feels continuous.
2. As a player, I want a field to have more than one way out, so that a zone can sit between two
   others.
3. As a player at a castle, I want to walk through its door into the castle's inside, so that a
   building I see is a place I can enter.
4. As a player inside, I want the outside to be gone, so that being indoors feels enclosed.
5. As a player on a castle floor, I want to take the stairs up to the next floor, so that a tall
   building has height.
6. As a player, I want my health, buffs and cooldowns to stay as they are when I cross a gate, so
   that crossing is not a free heal or a penalty.
7. As a player carrying loot, I want everything in my satchel to come with me across every gate,
   so that I never lose it crossing.
8. As a player deep in the fields, I want crossing never to fail because a back-end service is
   slow, so that I am never stuck at a staircase.
9. As a player, I want everything I earned on a trip to be kept when I walk home, so that the trip
   is worth it.
10. As a player whose connection drops in the Barrens, I want to be home in town with what I earned
    when I reconnect, so that a drop never costs me the trip.
11. As a player who falls on a castle's third floor, I want to rise at the stairs I came up by, so
    that I am not sent back to the start of the zone.
12. As a player who falls in a field I entered from the town, I want to rise at the road home, as
    today.
13. As a player, I want to see where an outdoor road leads before I take it, so that I can choose.
14. As a player, I want doors and stairs to read as things I walk into, so that I find them without
    being told.
15. As a player arriving in a field, I want its monsters to be there, so that a quiet zone is not
    an empty one.
16. As a player arriving, I want the first frame I see to be the field as it is, so that nothing
    jumps into place.
17. As a player chased to a gate, I want the chase to end when I cross, so that a gate is a way to
    escape.
18. As a player in a large zone, I want my connection to carry only what is near me, so that a big
    map does not lag.
19. As a player, I want walls to stay where they are once I have seen them, so that the map does
    not flicker as I walk.
20. As a player refused at a gate, I want to know why in plain words, so that I know what to do.
21. As a player who fell, I want the fallen notice to tell me where I will rise, so that it is not
    a lie inside a castle.
22. As two friends arriving together, we want to land in the same place, so that we stay together.
23. As the operator, I want an empty field to cost no tick time, so that adding zones costs memory,
    not CPU.
24. As the operator, I want a pod to refuse to start on a broken gate graph, so that no player is
    ever sent through a gate to nowhere.
25. As the operator, I want each journey settled exactly once, so that XP and items are never
    doubled or lost to a race.
26. As character-service, I want a fresh session id per journey, so that XP grants stay idempotent.
27. As a developer, I want a dev cellar with a door and stairs under the dev test room, so that I can
    try crossings before any real zone exists.
28. As a developer, I want nothing done in the dev room or its cellar to ever settle, so that test
    gear never reaches a character.
29. As a zone author (the zone FSs), I want to add a field by declaring its gates as data, so that a
    new zone needs no new crossing code.
30. As a zone author, I want a wall budget test per world, so that a zone cannot quietly grow its
    broadcast.

## Acceptance Criteria

### Gates (§A)
- [ ] A place's gates are a list; the Meadows, the Forest and the dev test room each declare one
      gate to the hub at today's position, range and arrival point, and the existing hub/field gate
      tests pass unchanged.
- [ ] A field gate's state on the wire carries `destination: "hub"` or the destination field's id.
- [ ] Boot fails, naming the field and gate, for: an unpaired field→field gate; a destination no
      channel exists for; an arrival point inside its gate's range; two gates in one world to one
      destination. A valid graph boots.

### Crossing (§B)
- [ ] `leave_field {}` and `leave_field { to: "hub" }` behave exactly as today's `leave_field`.
- [ ] `leave_field { to: <field> }` at that gate moves the body to the destination's gate-back
      arrival point and the client gets `world_entered { world_type: "field", field: <field> }`.
- [ ] After a crossing the body has the same health, resource, equipment item ids, satchel item ids,
      level, experience and running buff/cooldown values it had before; world A no longer holds the
      body or its item entities; world B holds them.
- [ ] A crossing makes no items-service call and no outbox write.
- [ ] Refusals in order: `not_in_field`, `unknown_gate`, `not_at_gate`, `fallen`, each with its
      message and reason.
- [ ] A disconnect, `leave_hub` or `enter_hub` racing a crossing (before, during and after) settles
      the journey exactly once and leaves no body in either world for nobody.
- [ ] A monster targeting the player in A has no target once they cross; a pile they made stays in
      A.
- [ ] With the dev test room on, the dev room has a door to `dev_cellar_1`, which has a gate back
      and stairs to `dev_cellar_2`, which has stairs back; with it off, none of the three cellar
      gates or worlds exist.

### Journey (§C)
- [ ] A journey hub → Meadows-like A → B → A → hub (test places) writes one outbox settlement whose
      `session_id` is the id minted at `enter_field`, whose `field` is A, whose deaths and XP are the
      sums over A and B, and whose equipment and satchel are the body's at the end.
- [ ] Two journeys by one player get two different ids.
- [ ] A disconnect in a field with no hub gate settles once and seats the player in the hub at the
      arrival point of the hub gate the journey left by.
- [ ] A journey begun in the dev test room that ends in a dev cellar writes nothing and leaves the
      record's level and experience as they were.

### Way in (§D)
- [ ] A player entering from the hub who falls rises at the field's hub-gate arrival point after
      3 s, full health and resource (as today).
- [ ] A player who entered B from A and falls in B rises at B's gate-to-A arrival point; after
      crossing on to C and falling, at C's way in.
- [ ] The server's and client's fallen words read "You have fallen. You will rise where you came
      in."

### Sleep (§F)
- [ ] A field with no player body runs no system and broadcasts nothing on its ticks: monster
      positions, spawn countdowns, chest restocks and pile ages do not change while it sleeps.
- [ ] A field slept longer than a dead monster's respawn delay holds that monster again on the
      waking tick, before the arriving player's first state; one slept for less does not, and
      fills when the remaining waking time runs out.
- [ ] A pile slept past its lifetime is gone on the waking tick; one slept past the killer-first
      window is anyone's.
- [ ] The hub and runs tick as before with no players in them.

### Nearness (§G)
- [ ] In a field, a recipient is sent the monsters, containers, NPCs ~~, lore objects and walls~~ and
      lore objects within 1600 px of their body, and every player and every gate wherever they
      stand (walls struck 2026-12-05).
- [ ] ~~A wall whose rectangle edge is within the radius is sent even when its far end is not.~~
      Struck 2026-12-05 (R28).
- [ ] ~~A recipient's first state after entering a field carries every wall of that world, however
      far; their later states in that world have no `walls` key (R30a).~~ Struck 2026-12-05 (2).
- [ ] ~~When the walls-carrying state is not handed to the connection (send refused), the next state
      for that recipient carries the walls again; once one is handed over, none does (R30a).~~
      Struck 2026-12-05 (2).
- [ ] ~~Crossing A → B → A, or leaving A for the hub and coming back, sends A's walls again on the
      return; a respawn at the way in does not (R30b).~~ Struck 2026-12-05 (2).
- [ ] The `world_entered` for a field carries every wall of that world, however far from the
      arrival point, on entering from the hub and on each gate crossing (A → B, and B → A again);
      a world with no walls sends an empty list (R30d).
- [ ] No field state carries a `walls` key, for any recipient, on any tick, the arrival's first
      state included; a respawn at the way in sends no walls (R30e).
- [ ] The hub's `world_entered` has no `walls` key (R30e, R30f).
- [ ] Every hub state still carries the hub's walls (~~R30c~~ R30e).
- [ ] With nobody in play (all fallen), nothing is cut.
- [ ] Hub and run states are byte-for-byte what they were for the same entities.
- [ ] Each field place's wall count is asserted against its budget.

### Client (§H)
- [ ] Walking into any gate sends one `leave_field` with that gate's destination as `to` and no
      second until answered; a refusal shows its words and the player can try again.
- [ ] A field→field `world_entered` shows the new field in its own look with nothing left of the
      old one, and the arrival card names it.
- [ ] An outdoor gate to another field shows a signpost with that field's name; the road home still
      reads "The road home"; doors and stairs show no label.
- [ ] An interior field is dark with the player's light; an outdoor field stays daylit.
- [ ] ~~A wall first sent late is drawn when it arrives; no wall drawn is removed when it leaves the
      state; a wall's trees are the same whichever other walls arrived with it.~~ Struck 2026-12-05
      (R35).
- [ ] ~~The field scene draws its walls once from the first state that carries them; a later state
      without `walls` leaves them drawn and the map's walls as they were; after a re-arrival in the
      same field the scene draws the walls again from the new arrival's first state (R35a).~~ Struck
      2026-12-05 (2).
- [ ] A field `world_entered` puts its `walls` in the store; entering the hub or a run empties
      them; a field `world_entered` without `walls` keeps none (R35b).
- [ ] The field scene draws its walls from the store with its first state though no state carries
      a `walls` key, once, all together; the field's map shows the same walls (R35b).
- [ ] After a re-arrival in the same field (the scene started again on a new `world_entered`), the
      scene draws the walls again from the store (R35b).
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` pass.

### By eye (dev build)
- [ ] Hub → dev test room → door → cellar 1 → stairs → cellar 2 and back out to the hub, with each
      card and look right; fall in cellar 2 and rise at its stairs; drop the connection in cellar 2
      and come back in the hub.

## Edge States

- **Crossing while fallen:** refused `fallen`; the player rises at their way in and may cross then.
- **Crossing while a killer-first window is open on a pile:** the pile stays in A and expires as
  normal (by A's clocks, caught up if A sleeps).
- **Crossing with a monster chasing:** the monster loses its target and returns to its behaviour;
  nothing follows across.
- **Two players arriving at once:** both set down at the arrival point; bodies pass through each
  other in fields.
- **Arrival point inside its gate:** a boot error; arriving never re-triggers the gate.
- **Gate destination unknown at runtime** (a stale client sending a `to` this world has no gate
  to): refused `unknown_gate`.
- **Disconnect mid-crossing** (body taken from A, record not yet moved): the crossing finds the
  record cannot move, ends the journey in B and settles it; the disconnect's own path found nothing
  in A and did nothing. Settled once.
- **`leave_hub` mid-crossing:** the record names no world; the crossing ends the journey in B,
  settles it and seats nobody in the hub.
- **Pod crash mid-journey:** the whole unsettled journey is lost (ADR-0114); nothing carried in was
  at risk.
- **Sleeping field with a dropped pile:** the pile's age is caught up on wake; past its lifetime it
  is removed before anyone sees it.
- **A spawn point due on wake beside the arrival point:** it waits for the delver-exclusion radius
  as at any time (X2F2H D26).
- **Last player leaves on a tick:** the field steps that tick and sleeps from the next.
- **Everyone in a field fallen:** they are bodies, so it stays awake and they rise.
- **All recipients fallen in a big field:** nothing is cut (as in runs), so the state is whole until
  someone rises.
- ~~**The walls-carrying first state is dropped** (the recipient's send channel full): the walls stay
  owed and ride the next state; the client draws nothing until a state with walls arrives (R30a).~~
  Struck 2026-12-05 (2): no state carries walls.
- **A field state reaches the client before its `world_entered`** (the body is a recipient before
  `world_entered` is queued): the hub scene or the old field scene ignores it or draws it as today;
  it carries no walls, so nothing of the walls is lost (R30d, R30e).
- **The `world_entered` itself is refused** (the connection's queue full): the client never
  switches to the field, as today without walls; walls are no worse off than the switch itself.
- **A respawn at the way in:** the body never left the world, so no ~~walls are re-sent~~
  `world_entered` and no walls are sent, and the scene keeps what it drew (~~R30b~~ R30e).
- **Two arrivals by one player in a row** (A → B → A quickly): ~~each arrival owes its world's
  walls afresh; walls owed for A before the crossing are forgotten when the body leaves A~~ each
  arrival's `world_entered` carries its own world's walls; the store holds the latest, and each
  restart of the field scene draws from it (R30d, R35b).
- **A `world_entered` held during the boot chain** (a refresh): the store already holds the walls
  when the held switch starts the scene (R35b).
- **Interior with no art yet:** gates are ringed on the ground, keep-outs are placeholder blocks,
  the ambient is still dark.
- **Dev test room off in production:** the cellars and their gates do not exist; a client sending
  `to: "dev_cellar_1"` from anywhere is refused `unknown_gate`.

## Out of Scope

- Cross-pod fields, hub shortcut gates, fast travel, joining a friend's channel.
- The field minimap (FS-P0HSP) and the loading bar (FS-C4JWH).
- The real zones and their gates (FS-W7RM2, FS-94CK3, FS-RSRDG, FS-T1V3G, X2F2H `## Change: A
  sprawling Meadows`), residents and lore (FS-6J5F3), placed-enemy behaviours (FS-THHST).
- Quest state, scaling respawn by headcount, PvP.
- Per-world interest radii; ~~a larger wall radius waits for pop-in seen in a browser check~~
  (struck 2026-12-05: walls are not culled, so there is no wall radius).
- Cutting walls by nearness, or planning wall dressing per wall (struck with D24, R35; Amendment
  2026-12-05).
- An interior flag on the wire; a gate kind on the wire (the client derives door and stairs from
  the field ids).
