# FS-S7HGK: Notice board quests

> Status: work-order · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Quests" (Notice board quests), `game-client/SPECIFICATION.md` "### Quests" (Quests taken from the notice board) → this FS · Related ADRs: [ADR-0127](../adr/0127-each-posting-of-a-board-quest-is-its-own-instance-keyed-by-its-board-period.md) (each posting is its own instance, keyed by its board period; the board is drawn per character from the date, nothing stored), [ADR-0123](../adr/0123-a-quests-rewards-are-paid-items-first-then-under-one-derived-key-and-finished-at-the-players-next-connection.md) Decision 3 (the derived reward key), [ADR-0126](../adr/0126-quest-items-are-derived-from-quest-progress-not-items.md) (quest items), [ADR-0121](../adr/0121-quests-are-a-module-in-game-service-that-owns-its-own-tables.md) · Builds on: [FS-VHYYH](VHYYH-quests.md) (definitions R1–R9, facts R11–R16, state and commands R19–R27, the quest list R28, rewards R38–R47, the log R49, markers R54, the dialogue card R55; amended below), [FS-JSMBB](JSMBB-quest-items.md) (delivery and collected quest items, the icon set R29), [FS-MRZH7](MRZH7-function-npc-markers.md) (function NPC markers; R9's quarter clearance), [FS-B0H2D](B0H2D-enterable-town-buildings-and-the-inn.md) R4 (the lanes to the gates), [FS-KYPQ9](KYPQ9-remainder-restyle-town-dressing-and-effects.md) (the hub's dressing), [FS-2325V](2325V-pre-rendered-isometric-art.md) (baked art) · Vocabulary: `game-server/game-service/CONTEXT.md` "### Quests" (notice board, board quest, poster, level range, board period, rollover, posting, commission kind, completion number), `game-client/CONTEXT.md` "## Quest terms" (notice board, done row)

Scoped 2026-12-11 from the owner's charter. Every default was owner-approved; the owner then
overrode the place after an escalation, and added four things the same day: repeats keyed by
period, a per-character board in level tiers, state rows on the card, and varied commissions with
a poster and better rewards. Promoted the same day from the thread (`write-a-spec --from-thread`). A
requirement marked *charter default* carries the charter's reason; *owner* marks an override or an
addition. Not challenged with `/challenge-me`.

Owner's words: 「幫我做一個佈告欄在道具店對面的轉角草叢 上面可以接取任務 可能定時會更新 佈告欄上面也會有驚嘆號」
("make me a notice board in the grass at the corner across from the item shop; quests can be taken
from it; it may refresh on a schedule; the board has an exclamation mark too"), then
「達成任務佈告欄上面會是問號 一樣要回去佈告欄獲得獎勵」 ("when a quest is done the board shows a
question mark; you go back to the board for the reward, the same way").

**Lanes.** The owner asked for the notice board to be built by agents, game-server included
(2026-12-11; root CLAUDE.md: a backend feature asked for directly is built). §A to §D are
game-service, §E is the client, §F is content.

## Summary

A notice board stands in the town at the corner south-west of the Quartermaster's store. *(Moved 2026-12-12 by the owner to the corner south-west of the spawn, by the chapel lane; see R1.)* It holds
the town's commissions: hunts, collections, deliveries, errands, a climb, a wager. Each is pinned by
one of the townsfolk, or by the town itself. Every day at midnight Taiwan time each character's
board changes: it shows that character three commissions drawn for them from those that suit their
level. A player walks up to the board as to a person, reads their postings, accepts one, and comes
back to the board to be paid in gold and, for many, a potion. The board wears an exclamation mark
while it has something for the player and a question mark when one is ready to hand in. A board
quest can be done again on a later day: each day's posting is its own quest.

## Amends FS-VHYYH

FS-VHYYH is a work-order, and its text is not edited (`docs/specs/README.md`, *Write-once rule*).
This FS amends it, as FS-JSMBB R3 does:

- **R3** (prerequisites are quests done and a minimum level): a definition may also set a
  **maximum level** (`max_level`), for every quest. R8's golden carries it.
- **R20** (a quest is available when the character has no state for it and its prerequisites hold):
  a board quest is available by R9 below instead.
- **R27** (a done quest is never available again; every quest is once-only): a board quest done in an
  earlier board period may be accepted again (R10). Every other quest stays once-only.
- **R28** (the quest list): the list also carries the ids of the board quests done in the current
  period (R16).
- **R38** ("the completion number, which is 1 in v1"): a board quest's completion number is its board
  period (R11, ADR-0127). Every other quest's stays 1.
- **R55** (the dialogue card's rows): the board's card orders and states its rows by R22.
- **Out of Scope**, "Repeatable, daily or weekly quests": board quests are repeatable once per board
  period. Weekly quests, and repeating a quest that is not a board quest, stay out.

## Requirements

### A. The notice board (game-service)

1. *(Owner, after the escalation: was "across from the store's door, at the grass corner near
   (1310, 565)", which lies inside the Herbwife's quarter and in the lane to the Meadows gate.)* The
   hub holds one **notice board** at about (1140, 540): the corner south-west of the Quartermaster's
   store where the Spire walk meets the Meadows road. Its point is (1125, 555), which keeps:
   - more than a lane's half-width (120) from every lane from the spawn to a gate;
   - at least talk range plus the margin (120, FS-MRZH7 R9) from every quarter, the Herbwife's
     included;
   - more than talk range (80) from every wall, and at least 120 from the Elder;
   - the client's dressing clear: 29 px past the market stall's footprint by the store (1190, 500)
     and 39 past the signpost (1085, 520).

   *(Moved 2026-12-12 by the owner to (885, 960), the corner by the chapel.)* The street corner
   south-west of the spawn, on the chapel side: west of the chapel lane where it leaves the square,
   75 px off its west edge (as the old point stood 75 px off the Spire walk's east edge), so off the
   walk to the chapel's east door (the chapel lane and the door's spur). It keeps the same
   clearances: 146 from the nearest lane (the dev test room's), 182 from the Fen lane's, 197 from
   the Spire's and the Meadows' (the spawn itself); 247 from the Cottar's quarter, the nearest; 379
   from the Elder; 343 from the chapel's walls, the nearest. Its three grass spots move with it;
   no other client dressing stands within 120 of it.
2. *Charter default 3 (reuse, not a new giver kind):* the board is a fixed NPC in the hub's map data
   (`hubNPCs`). NPC id `notice_board`, name "Notice Board", and a new NPC function, `notice_board`.
   It has no wander region and no velocity, never stops for a conversation and never faces anyone.
   It is talked to within the NPC talk range (80). Accept, turn-in, talk range and the quest list
   work for it as for any NPC (FS-VHYYH R7). `game.NPCIDs()` lists it, so definitions may name it.
3. *(Owner.)* The only existing hub tests changed are the lists of NPCs that open something: the names
   `functionNPCsIn` must match, and "the function NPCs" in
   `TestHubLayout_NothingButTheChapelAndItsPeople_Moved`, which reads `hubNPCs`. No existing map
   data moves. A new test holds R1's clearances for the board.

### B. Board quest definitions (game-service)

4. A **board quest** is a quest definition whose quest giver is `notice_board`. Its turn-in NPC is
   the board too: *charter default 6*, rewards are collected back at the board.
5. *(Owner, replacing charter default 13's limits.)* A board quest may use every objective kind and
   filter the quest system has: `monster_killed` with any filter, a collected item (`collects`,
   `chance`, `source`), `npc_talked` with a talk line, a delivery item (`delivers`), `floor_passed`,
   `run_escaped`, and `in_order` steps. The board quests are the town's commissions, and the owner
   wants them varied.
6. *(Owner.)* A definition may name its **poster** (`poster`): the NPC who pinned the notice, an NPC
   id checked as a giver's is (FS-VHYYH R6). The pool names townsfolk only. A board quest with no
   poster is a plain notice, the town's own. Its text is written in the poster's voice.
7. *(Owner: the per-character tiers.)* **Level range.** Any definition may set `max_level` beside
   `min_level` (FS-VHYYH R3, amended). A quest is available only at a level from `min_level` to
   `max_level`, both inclusive, with 0 meaning no bound. A board quest's level range is its tier.
8. Startup refuses, naming the file and the fault (FS-VHYYH R6):
   - `max_level` below `min_level` (when both are set), or below 0;
   - a board quest with quest prerequisites (a level range is allowed);
   - a board quest whose turn-in NPC is not the board;
   - the board named as turn-in NPC under another giver;
   - a board quest with no in-progress line (R22 gives every held board quest a row);
   - an `npc_talked` objective naming the board;
   - a poster naming no known NPC, or the board;
   - a poster on a quest that is not a board quest;
   - a board quest as another quest's prerequisite (a retaken board quest would hold its dependant
     back again). *(Added 2026-12-11 at review.)*

### C. The board's postings and their rotation (game-service)

9. *Charter default 7, made per character by the owner.* Time is cut into **board periods**. A period
   starts at the **rollover** hour (00:00) in a fixed zone (UTC+8, Taiwan time) and lasts one period
   length (24 hours). The **period number** of a moment is
   `floor((unix seconds + zone offset − rollover hour) / period length)`.
   - **Eligible.** A character's eligible board quests are those whose level range holds the
     character's current level.
   - **Posting.** In period n the character's **posting** is the posted count (3) of those quests,
     drawn by R10.
   - **Available.** A board quest is available to the character when it is in their posting and they
     hold either no state for it or a done state whose completion number is below n.

   The hour, the zone offset, the period length and the posted count are tunables. The posting is a
   pure function of n, the character id, the level and the pool: the same on every pod and after
   every restart, with no scheduler and no table (ADR-0127).
10. **The draw.** Order the eligible board quests by the 64-bit FNV-1a hash of
    `"<n>:<character id>:<quest id>"`, lowest first, ties broken by quest id. Walk that order,
    taking a quest whose **commission kind** is not yet taken, until the posted count is reached.
    If the walk ends short, fill from the quests passed over, in the same order. With fewer eligible
    than the count, all are posted. The two decisions this walk settles:
    - *Charter default, owner-offered "no two of one kind in a day's draw":* taken because it is
      cheap, one pass over an order already computed, with the kind read from the definition and
      not stored.
    - *Charter default, the level used:* the character's **current** level, read as every quest
      command already reads it (`Game.CharacterLevel`). A level at the period's start is not kept
      anywhere and would need a store. So a level-up mid-period may change the posting; a held quest
      stays held whatever happens.

    A quest's commission kind is read from its first objective:
    - `delivery` if it delivers an item, `collect` if it collects one;
    - otherwise by its fact kind: `kill` (`monster_killed`), `errand` (`npc_talked`), `climb`
      (`floor_passed`), `wager` (`run_escaped`).
11. *Charter default 8, as the owner updated it: each posting is its own instance (ADR-0127).*
    - **Accept** at the board is FS-VHYYH R21 with R9's availability. Over no state it inserts the
      quest in progress as R21 does.
    - Over a done state of an earlier period, the store turns that row into a fresh instance in one
      conditional write: in progress, every objective at 0, a new acceptance id. The write applies
      only while the row is still done under the completion number the tracker read. Otherwise it
      is refused `not_available` and the tracker resyncs, as R21's "already stored" does today.
    - Either way the completion number is n, the board period the quest was accepted in.
12. A board quest's reward keys are ADR-0123's `quest:<character>:<quest>:<completion number>`, the
    completion number being its period. Format, columns and length bound are unchanged. An instance
    accepted in period n keeps n's key however late it is turned in: through every retry, mailed gold
    (ADR-0124) and owed reward.
13. *Charter default 9.* A board quest held when it leaves the posting stays held. It counts facts,
    becomes ready, is turned in at the board, or is abandoned, at any later time. While held it is not
    available (FS-VHYYH R20). Its delivery item is carried and its collected items counted as for any
    quest (FS-JSMBB).
14. **Abandon** is FS-VHYYH R22 unchanged: the row is deleted. Taking the quest again in the same
    period, while it is posted, is the same instance and key; in a later period, a new one. **Turn
    in** is FS-VHYYH R24 and §F unchanged. A done board quest's row stays done under its period, which
    R9 reads. Board quests count toward the held-quest cap (FS-VHYYH R21).

### D. The quest list and the rollover push (game-service)

15. *Charter default 10 (the "!" updates without a relog).* At each rollover every pod sends each
    member seated on it with a loaded tracker their own fresh quest list (FS-VHYYH R28), built with
    the new period's posting. The push runs from the quest module's loop (`Run`): a timer to the next
    rollover by the pod's clock, then each seat's list, sent off every world loop and the message
    hub's loop. A member with no tracker (FS-VHYYH R37) is sent nothing; their next seat sends a list.
    Every period rule (R9 to R11) is judged by the serving pod's clock when the command or list is
    built.
16. *(Owner: the card shows what the player took.)* The quest list gains `board_done`: the ids of the
    character's board quests whose state is done under the current period's number. A done quest
    otherwise stays unsent (FS-VHYYH R28, R31).

### E. The client

17. *Charter default 2 ("in the grass").* The board is drawn from a new baked prop sheet,
    `notice_board`, a model in the bake tool's props (FS-2325V, ADR-0021). It shows two wooden posts
    holding a board with paper notices pinned on it, in the hub's style. A few extra grass tufts
    stand around it in the hub's grass list. It is drawn at the NPC's position from the server's
    state, never as a person: no folk sheet, no walk, no facing.
18. The wire's NPC function gains `notice_board`. The board wears the function marker (the sigil and
    the nameplate "Notice Board", FS-MRZH7) and its quest mark above it. The town map gives it no
    glyph (`ui/townMap.ts`), as the Elder has none. The NPC names table (`data/npcNames.ts`) names it
    "the Notice Board".
19. *Charter default 4.* The board is talked to as an NPC: within talk range, by E, as every hub
    NPC is. *(Corrected 2026-12-11 at slice 8: the charter said "a click on it or E", but no hub NPC
    opens on a click; the board follows the NPCs rather than gaining a gesture of its own.)*
    Its card is titled "Notice Board", with no bust and no role line. *Charter default 11:* its one
    opening line is "New notices are pinned at dawn.", with no countdown. Then come its rows (R22),
    then "Leave".
20. *Charter default 5, and the owner's per-character addition.* The board's quest mark follows
    FS-VHYYH R54 from the player's own quest list:
    - a question mark while one of their board quests is ready to turn in, which wins;
    - else an exclamation mark while their own posting holds an available board quest;
    - else none.
    Talk objectives never name the board (R8), so there is no talk mark.
21. *(Owner.)* A board quest with a poster shows "Posted by <the poster's name>" under the quest's name
    on its offer card and in the quest log's pane. The name comes from the NPC names table. A plain
    notice shows no such line.
22. *(Owner, recommended by the coordinator: the card lists every one of the player's postings for the
    day, with its state.)* The board's card rows, in this order, reusing `questTalk`'s row kinds and
    labels:
    1. each board quest ready to turn in: the `ready` row, "<name> (ready to turn in)" (the existing
       label), opening the turn-in card;
    2. each board quest held in progress, a held one from an earlier period included: the `progress`
       row, "<name> (in progress)", opening the in-progress card with each objective's progress;
    3. each available posting: the `offer` row, "<name>", opening the offer card;
    4. each id of `board_done`: a new `done` row, "<name> (done)", drawn faint, taking no press and
       sending nothing.

    The player sees today's board finished rather than wondering where a quest went. An accept that
    succeeds closes the conversation (FS-VHYYH R55, as amended at the browser check). Every other
    NPC's card keeps FS-VHYYH R55's rows and order.
23. The client keeps no clock or period. What is posted is what its own quest list says. A fresh list
    at the rollover redraws the mark and, while it is open, the card's rows (FS-VHYYH Edge States).
24. Nothing else changes: the client's prop keep-out list (`hubKeepOut.ts` K4) is not changed, and
    there is no new sound (*charter default 14*).

### F. Content: the pool

25. *(Owner, widening charter default 12.)* Twelve board quests ship in two tiers of six, each tier
    one of every commission kind it can hold, so that a day's three differ. Each has an offer line, a
    turn-in line and an in-progress line in the poster's or the town's voice, an objective note for
    each objective, and, where the player must go somewhere, a description ending with a "Where:"
    line (FS-VHYYH R61's convention). Every NPC, monster, place and floor named below exists in the
    game today:
    - NPC ids: `hubResidents` and `hubFixedResidents` in `hub_map.go`.
    - Monsters: `wolf` in the Meadows' dens; `boar` in the Meadows' herds.
    - Places: `gentle_meadows`, `spire`.
    - Floors 1 to 3: every run is at least 3 floors high (`spireHeightOdds`); elites roll on every
      floor (`eliteChance`).
    - Icons: FS-JSMBB R29's set.
26. **Tier one, levels 1 to 4** (`max_level: 4`):
    - *Kill*: the Cottar's wolves. Kill 5 `wolf` in `gentle_meadows`, poster `cottar`.
    - *Collect*: Boar Tusks for the Smith. 4 Boar Tusks (icon `generic`; the set has no tusk and
      FS-JSMBB keeps out per-item art), chance 0.5, from `boar` in `gentle_meadows`, source line
      "Pried from boars in the Gentle Meadows.", poster `smith`.
    - *Delivery*: the Chandler's parcel. A Wrapped Parcel (icon `pouch`) carried to the Alewife
      (`npc_talked` `alewife`, delivers it, with her line), poster `chandler`.
    - *Errand*: the Widower's question. Ask the Gravedigger (`npc_talked` `gravedigger`, with his
      line) who tends the Widower's wife's grave, poster `widower`.
    - *Climb*: pass the Spire's first floor (`floor_passed` floor 1), poster `veteran`.
    - *Wager*: come back from the Spire alive once (`run_escaped`), poster `drover`.
27. **Tier two, level 5 and up** (`min_level: 5`):
    - *Kill*: a marked one. Kill 1 elite on floor 2 (`place: spire`, `floor: 2`, `elite: true`), a
      plain notice.
    - *Kill*: the third floor. Kill 15 of any monster on floor 3 (`place: spire`, `floor: 3`), poster
      `gravedigger`.
    - *Collect*: Bone Shards for the Pilgrim. 6 Bone Shards (icon `skull`), chance 0.4, from any
      monster in the Spire (`place: spire`), source line "Taken from the Spire's dead, on any
      floor.", poster `pilgrim`.
    - *Delivery*: the Penitent's confession. A Sealed Confession (icon `scroll`) carried to the
      Confessor (`npc_talked` `confessor`, delivers it, with his line), poster `penitent`.
    - *Climb*: pass the Spire's second floor (`floor_passed` floor 2), poster `veteran`.
    - *Errand*, in order (`in_order`): the Bellringer's debt. Speak with the Bellringer
      (`npc_talked` `bellringer`, with his line), then put down 10 monsters on floor 2
      (`place: spire`, `floor: 2`), then bring word back to the board (the turn-in), poster
      `bellringer`.
28. *(Owner: "board rewards should be worth the daily trip".)* Rewards are gold and, on half of each
    tier, an item. No experience, as the shipped samples give none (owner, 2026-12-11).
    - Tier one: gold 80 to 150 by effort, the talk errand lowest and the kill or collect highest.
      Wolves 130 and a Restoring Draught; tusks 150 and 2 Restoring Draughts; parcel 100; errand 80;
      first floor 120 and a Restoring Draught; wager 140.
    - Tier two: gold 200 to 400, the multi-step commission most. Marked one 300 and a Superior Heal
      Potion; third floor 320; bone shards 300 and a Superior Heal Potion; confession 200; second
      floor 250; the Bellringer's debt 400 and 2 Superior Heal Potions.
    - Items are templates the quest system already allows and the golden's known set already holds:
      Restoring Draught `aa900000-0000-0000-0000-000000000002`, Superior Heal Potion
      `aa900000-0000-0000-0000-000000000003`.
29. Ids, names, text, counts, chances, tiers and amounts are drafts and tunables, as are the posted
    count, the hour, the zone and the period length (R9).

## User Stories

1. As a player, I want a notice board at the corner of the square, so that I have a place to find
   work beyond the people who give quests.
2. As a player, I want the board marked with an exclamation mark when it has something for me, so that
   I can see from across the square that it is worth a visit.
3. As a player, I want the board marked with a question mark when a board quest is ready to hand in,
   so that I know to go back.
4. As a player, I want to walk up to the board and press E as I would to a person, so that I need
   learn nothing new. *(Corrected 2026-12-11 with R19: E only.)*
5. As a player, I want the board's card to read as a board, titled and without a face, so that it
   does not feel like a person talking.
6. As a player, I want the card to tell me new notices come each day, so that I know to come back.
7. As a player, I want the board to show me commissions that suit my level, so that a new character
   is not sent to the third floor and a veteran is not sent after wolves.
8. As a player, I want my own three notices each day, fixed for the day, so that the board is mine to
   plan around.
9. As a player, I want a day's three to be different kinds of work, so that the board does not ask
   for three hunts at once.
10. As a player, I want hunts, collections, deliveries, errands, climbs and wagers, so that board work
    does not feel the same every day.
11. As a player, I want to see who pinned a notice, so that the commission comes from someone in the
    town.
12. As a player, I want to read a notice's quest, objectives and reward before I accept it, so that I
    choose what to take.
13. As a player, I want the board's card to list what I took today and its state (ready, in progress,
    done), so that I see what is left.
14. As a player, I want a done notice shown as done and not pressable, so that I know today's board is
    finished rather than wondering where it went.
15. As a player, I want a board quest I took yesterday to stay mine after the rollover, and to hand it
    in whenever I finish, so that the clock never costs me progress.
16. As a player, I want the board's mark to change at the rollover without relogging, so that I see my
    new notices as they arrive.
17. As a player, I want to do a board quest again on a later day and be paid again, so that the board
    is a steady source of gold.
18. As a player, I want a board quest's reward never paid twice, so that the economy stays fair.
19. As a player who abandons a board quest, I want to take it again that day while it is still posted
    to me, so that abandoning is not final.
20. As a player, I want board rewards worth the trip, gold and sometimes a potion, so that the board
    is worth checking each day.
21. As a player in a party, I want my teammates' Spire kills to count for my board hunt, as for any
    quest, so that we can take board work together.
22. As a player hunting in the Meadows, I want tusks to roll for me alone, at my own chance, so that
    collecting is fair.
23. As a player with a full quest log or a full bag, I want the board to refuse as any NPC does, so
    that I know why.
24. As a designer, I want a quest to join the board by naming the board as its giver and setting a
    level range, so that a new notice is one data file.
25. As a designer, I want to name a poster on a notice, so that the town's people ask for things
    through the board.
26. As a designer, I want startup to refuse a board quest that breaks the board's rules, so that a
    typo cannot reach a player.
27. As a designer, I want the posted count, the rollover hour, the zone and the period's length to be
    tunables, so that the board can be retuned without new code.
28. As an operator, I want every pod to give a character the same board with nothing stored, so that
    the board needs no scheduler, no leader and no table.
29. As an operator, I want each board quest's reward keys to name the period it was accepted in, so
    that a missing reward can be traced to its posting.
30. As a developer, I want the board to be an NPC like any other, so that giving, turn-in, talk range
    and marks need no new path.

## Acceptance Criteria

The board

- [ ] The hub holds the notice board at (1125, 555): NPC id `notice_board`, name "Notice Board",
      function `notice_board`, no wander region, no velocity. `game.NPCIDs()` lists it.
      *(Moved 2026-12-12 by the owner to (885, 960), the corner by the chapel.)*
- [ ] A hub test holds the board:
      - more than 120 from every lane;
      - at least 120 from every quarter and from the Elder;
      - more than 80 from every wall.

      The only existing tests changed are the two lists of NPCs that open something (R3).
- [ ] The client draws the baked `notice_board` prop at its position with grass tufts around it,
      never a person. It wears the sigil, the "Notice Board" nameplate and its quest mark; the town
      map shows no glyph for it.
- [ ] Pressing E within talk range (R19, corrected 2026-12-11) opens a card titled "Notice Board": no bust, the
      line "New notices are pinned at dawn.", the rows of R22 in order, and "Leave".

Definitions

- [ ] `max_level` loads for any quest, is carried in the golden's prerequisites, and bounds
      availability inclusively. 0 or absent means no bound.
- [ ] Each fault of R8 stops startup with the file and the fault named.
- [ ] A board quest with a talk step, a delivery item, a collected item, `floor_passed`,
      `run_escaped` or `in_order` loads.
- [ ] A poster loads, is carried in the golden, and shows as "Posted by <name>" on the offer card and
      in the log's pane. A plain notice shows none.

Postings

- [ ] The period number follows R9: 00:00 UTC+8 starts a new period, 23:59:59 UTC+8 is still the old
      one, and the tunables move the boundary.
- [ ] A character's posting:
      - is at most 3 eligible board quests;
      - is drawn by R10's hash;
      - is the same across calls, catalogues and processes for the same period, character, level
        and pool;
      - differs between two characters of the same level in general.
- [ ] A posting takes no two of one commission kind while another kind is left, and fills from
      repeats only when it must; with fewer than 3 eligible, all are posted.
- [ ] A level-1 character never gets a tier-two notice, a level-5 one never a tier-one notice. After
      a level-up the posting is drawn at the new level; a held quest stays held.
- [ ] A board quest in the posting:
      - is available with no state;
      - is available when done under an earlier period;
      - is not available when held, or done under the current period.

      One out of the posting is never available.

Commands and keys

- [ ] Accepting a board quest over no state stores it in progress with completion number n.
- [ ] Accepting one done under an earlier period turns its row into a fresh instance: in progress,
      progress 0, a new acceptance id, completion number n. A tracker holding the old instance never
      saves over it.
- [ ] Two accepts racing for one done row: one applies; the other is refused `not_available` and its
      tracker resyncs.
- [ ] A board quest accepted in period n and turned in during period n+2 pays under
      `quest:<character>:<quest>:<n>`.
- [ ] One board quest done in two periods is paid in full both times: the second gold credit and item
      grant are not answered as already applied.
- [ ] Abandoning a board quest deletes its row. Taking it again the same period uses completion n
      again; a later period uses that period.
- [ ] A held board quest that leaves the posting stays in the log, counts, and is turned in at the
      board.
- [ ] Board quests count toward the cap: accepting one at 20 held is refused `log_full`.

The list, the push, the card

- [ ] The quest list carries `board_done`, the board quests done under the current period.
- [ ] At the rollover each seated member with a tracker is sent their own quest list with the new
      posting. One without a tracker is sent nothing. No world loop and not the message hub's loop
      waits on it.
- [ ] The board's card rows are, in order: ready ("(ready to turn in)"), in progress (including one
      from an earlier period), available, and done ("(done)", faint, no press, nothing sent). The
      ready, in-progress and offer rows open the existing cards.
- [ ] The board's mark is a question mark for a ready board quest, else an exclamation mark for an
      available posting of the player's own, else none.
- [ ] In the browser, the mark and an open card's rows change at the rollover without a relog.

Content

- [ ] The twelve board quests of R26 and R27 load, are in the golden, and can each be played from
      accept to turn-in. Each tier holds the kinds R26 and R27 name. Every NPC, monster, place,
      floor, icon and item template they name is one the game holds.
- [ ] Each quest's gold and items are R28's. None gives experience.
- [ ] game-service `make test` passes, as do the client's vitest, lint, fence and typecheck.
- [ ] Owner browser check: the board's place and look in its grass, its marks, its card and rows,
      "Posted by", accepting, turning in, a done row, and a repeat on a later period (the period
      moved by its tunable for the check).

## Edge States

- **The card is open across the rollover.** The fresh list redraws its rows. An Accept pressed on a
  posting that left is refused `not_available`, with the server's words on the card.
  *(Noted 2026-12-11 at review: when the fresh list removes the posting first, the card turns back
  to the board's own page and the refusal's words are not shown. Accepted: a second's race at the
  rollover, and the board's page already shows the new posting.)*
- **A command at the rollover's second.** Judged by the serving pod's clock when it runs. Pods a
  moment apart disagree for that moment only.
  *(Noted 2026-12-11 at review: a player retaking a board quest under n+1, abandoning it, then
  moved to a pod still in n within that moment could accept it again under n, whose key is already
  paid, and go unpaid at turn-in. Needs the quest in both days' postings, a pod switch and seconds
  of skew; accepted, as ADR-0127 holds skew to display only.)*
- **A level-up mid-period.** The next list or command draws the posting at the new level: an
  available posting may leave and another appear. Held and done ones are unaffected. A done one keeps
  its done row while it is still done under n (`board_done` does not read the posting).
- **Every posting done today.** No exclamation mark. The card shows its line, the done rows and
  "Leave".
- **Fewer than 3 eligible** (a pool retuned small). All are posted. None eligible: the card has its
  line and "Leave".
- **A board quest paying out across the rollover.** It is not done, so not available. Its owed
  rewards keep period n's key; owed gold is mailed under it (ADR-0124).
- **A quest done today and posted again tomorrow.** Available tomorrow as a new instance. The done
  row is reused; the earlier completion's owed-reward rows (landed, mailed or given up) stay under
  their own completion number.
  *(Noted 2026-12-11 at slice 4: abandoning the retaken instance deletes the row, and the foreign
  key's ON DELETE CASCADE (migration 000003) takes those earlier rows with it. Accepted: they are all
  settled before the quest can be retaken, the earlier period's key is never used again, and items and
  wallet keep their own idempotency records, so nothing can be paid twice; only the history goes.)*
- **A quest held from yesterday drawn again today.** It takes one of today's three, shown in
  progress: the player has two new ones that day.
- **Abandon, then accept again the same day.** The same instance and key. An item grant of unknown
  outcome before the abandon is replayed, never given twice (ADR-0123).
- **A full bag at the turn-in of a notice with an item.** Refused `bag_full`; nothing given; the
  quest stays ready (FS-VHYYH R39).
- **A delivery commission abandoned.** The item goes with the row (FS-JSMBB R7).
- **The pool changes in a deploy.** The current posting may change mid-period. Held and done quests
  are unaffected; a removed one is void (FS-VHYYH R9).
- **The period's tunables are retuned.** Periods renumber; a retune must keep the numbers above every
  one already used (ADR-0127).
- **A stale tracker of the old instance** (another pod, a departed save). Its save matches no row by
  acceptance id (migration 000004); the load takes the new instance.
- **A seat whose tracker cannot load at the rollover.** No list is sent; the next seat sends it.
- **The rollover list arrives before the client's art.** It is held with the other one-shot messages
  and applied after (FS-VHYYH Edge States).
- **Two characters of one account.** Each has its own posting, drawn by its own id.
- **The Herbwife walks near the board.** Her quarter keeps 120 from it (R1); she never stands on it.

## Out of Scope

- A countdown or clock on the card or anywhere; the next rollover's time on the wire.
- A posting fixed at the period's start level; storing a posting.
- Weekly or other periods beyond the one tunable period; several boards; a board in a field.
- Repeating a quest that is not a board quest; quest prerequisites on a board quest.
- Experience as a board reward in the shipped pool; item templates outside the golden's known set.
- A poster's own marker or row on that NPC's card; "Posted by" on the tracker or the turn-in card.
- A new sound, a new HUD piece, a minimap or town-map mark, a dev gallery card for the board.
- A table, a column, a migration, a scheduler or a leader for the rotation.
- Moving any existing NPC, quarter, prop or path; changing the client's keep-out rules.
- Art made for one commission's item (tusks use `generic`).

## Change: Board quests expire at the rollover; weekly quests
Status: work-order
Date: 2026-12-12

Decided by the owner on 2026-12-12, every recommendation approved (「好 照推薦開始做」, 「好 照這樣做」),
and promoted the same day from the thread (`write-a-spec --from-thread`). Not challenged with
`/challenge-me`. Owner's words: 「佈告欄標籤就顯示每日任務 所以任務有剩餘時間」 ("the board's label shows
daily quests, so a quest has time left") and, of weekly quests, 「每週的話要求的數量就會比較高」 ("weekly
ones ask for larger numbers") and 「或是通過幾層多少次」 ("or pass some floor so many times"). Recorded as
[ADR-0128](../adr/0128-a-board-quest-not-turned-in-by-its-rollover-is-withdrawn-and-a-finished-one-is-paid-by-letter.md),
which amends ADR-0127.

**Lanes.** Built by agents, game-server included, as the rest of this FS (owner, 2026-12-11).
§A to §C are game-service, §D is the client, §E is content.

**What this Change supersedes above** (the text above is not edited; where the two disagree, this
section holds):

- **R13** (a held board quest that leaves the posting stays held, and is turned in at any later
  time): replaced by X7–X14. A held board quest is **withdrawn** at its rollover.
- **R9 and R10's one period**, and **R11 and R12's completion number**: each board quest has a
  **cadence**, daily or weekly, and R9 to R12 hold per cadence (X1–X4).
- **R15** (the rollover push): it also runs at the weekly rollover, and withdraws before it sends
  (X15).
- **R16** (`board_done`): per each quest's own cadence (X17).
- **R19**'s "with no countdown" and **R23**'s "the client keeps no clock": for display only, the
  client counts down to the rollover moments the server sends (X19–X21). It still judges no period.
- **R22**: the rows stand in two sections, Daily then Weekly (X22).
- **R28**'s "No experience": now a startup fault (X5). Its item templates: the weekly pool adds the
  Grand Heal Potion to the golden's known set (X26).
- Acceptance Criterion "A held board quest that leaves the posting stays in the log, counts, and is
  turned in at the board": replaced by this Change's criteria. User story 15 is withdrawn with it.
- Edge State "A quest held from yesterday drawn again today" no longer arises: yesterday's quest is
  withdrawn at the rollover. "A board quest paying out across the rollover" holds unchanged (X9).
- Out of Scope "A countdown or clock on the card or anywhere; the next rollover's time on the wire"
  and "Weekly or other periods beyond the one tunable period": both are in scope now, weekly only.
  The amendment of FS-VHYYH's Out of Scope ("Weekly quests ... stay out") is lifted for board
  quests.

### Requirements

#### A. Cadence and weekly periods (game-service)

X1. A board quest's definition may set its **cadence** (`cadence`): `daily` or `weekly`. Absent is
    `daily`, so the twelve shipped board quests are daily unchanged.
X2. Each cadence has its own board periods, numbered by R9's formula with tunables of its own:
    - **daily**: R9's, unchanged (00:00 UTC+8, 24 hours, posted count 3);
    - **weekly**: the **weekly rollover** is Monday 00:00 UTC+8 and the period is 7 days long. In R9's
      formula the rollover offset is 96 hours, because the Unix epoch's day 0 was a Thursday:
      `floor((unix seconds + 8 h − 96 h) / 7 days)`. 2026-12-14 00:00 UTC+8 (a Monday) is weekly
      period 2971; one second earlier is 2970. The weekly posted count is 1.

    The weekly offset, zone, length and posted count are tunables, as R9's are. ADR-0127's rule for
    retuning holds for each cadence apart.
X3. **Postings per cadence.** A character's board holds two postings: the daily posting is R9 and
    R10's, drawn from the daily board quests only; the **weekly posting** is R10's draw over the
    weekly board quests whose level range holds the character's current level, hashed with the
    weekly period number (`"<weekly n>:<character id>:<quest id>"`), taking the weekly posted count.
    Both are pure functions of their period number, the character, the level and the pool. Nothing is
    stored (ADR-0127).
X4. **Availability, accept and keys per cadence.** R9's availability, R11's accept and R12's reward
    keys hold with the quest's own cadence: a weekly board quest is available when it is in the
    weekly posting and the character holds no state for it, or a done state under an earlier weekly
    period; accepting it stores the current weekly period as its completion number, and its reward
    keys carry that number. Weekly board quests count toward the held-quest cap (FS-VHYYH R21), as
    daily ones do (R14).
X5. Startup refuses, naming the file and the fault (adding to R8):
    - a `cadence` other than `daily` or `weekly`;
    - a `cadence` on a quest that is not a board quest;
    - a board quest that rewards experience (a letter cannot carry experience; ADR-0128 Decision 5);
    - a board quest with more than 9 reward items, since a letter holds 10 enclosures at most and
      one is its gold (ADR-0128 Decision 5).
X6. The golden carries each quest's `cadence`: `daily` or `weekly` for a board quest, empty for
    every other quest.

#### B. Withdrawal at the rollover (game-service, ADR-0128)

X7. A held board quest's **period has ended** when its completion number is below the current
    period number of its cadence. The moment it ends is that quest's **rollover**.
X8. From its rollover no fact counts toward it, judged by the counting pod's clock when the fact is
    counted, even before it is withdrawn. A kill in a run after 00:00 counts for no quest of the
    ended period. It counts for a quest accepted in the new one as ever.
X9. **Withdrawal.** A held board quest whose period has ended is **withdrawn**:
    - **in progress**: its row is deleted, with its progress and therefore its quest items (ADR-0126);
    - **ready to turn in**: its whole quest reward is sent to the member's mailbox as one letter (X11,
      X12), and its row is deleted;
    - **paying out**: not touched; it finishes as FS-VHYYH §F and ADR-0123, ADR-0124 say, under its
      own period's key;
    - a **done** row is not touched: R9's availability reads it.

    A void quest (FS-VHYYH R9, its definition gone) has no cadence and is never withdrawn.
X10. **When.** Withdrawal runs at two moments, each under the member's guard (FS-VHYYH R26) and
     after the tracker's unsaved progress has been saved, so a quest made ready just before the
     rollover is paid:
     - **the rollover push** (X15): each seated character's ended board quests are withdrawn before
       their list is sent;
     - **load**: a character not seated at the rollover (offline, or seated elsewhere) has theirs
       withdrawn when their tracker is next loaded, after the store's load and before the seat's
       list is sent and its owed rewards are finished.

     If the save fails, that tracker is not withdrawn until its next seat or the next rollover push:
     a row is never deleted over a count not yet saved. Every moment is judged by the serving pod's
     clock (ADR-0127).
X11. **The letter is written with the deletion.** For a ready quest, one transaction locks the
     quest's row and applies only while the row is still ready to turn in under the completion
     number the tracker read. It writes a `mail.letter.requested` to game-service's outbox and
     deletes the row. The outbox row's id and the event's `event_id` are one UUIDv5, in a fixed
     namespace of its own, of the quest's reward key `quest:<character>:<quest>:<completion>`, so a
     request written or relayed again is one letter (notification's inbox). If the row has moved
     (a turn-in began and it is paying out; abandoned; taken again), nothing is written. An in-progress
     quest's deletion is likewise conditional on the row still in progress under that completion
     number. Each writes nothing over a row another pod or command changed first.
X12. **The letter.** To the member:
     - title "Withdrawn: <quest name>", body "The notice for <quest name> came down at the rollover
       before you handed it in. Its pay is enclosed here.", each cut to the mailbox's lengths as
       `owedGoldLetter`'s are (draft words, reviewed by the owner);
     - enclosures: the quest's gold, when above 0, with no `credit_key`; then each reward item as a
       template enclosure of its template and quantity;
     - expiry 9999-12-31T23:59:59Z (never), source `game.quest`, as ADR-0124's letters.

     A ready quest with neither gold nor items is deleted with no letter.
X13. The letter is claimed as any letter (FS-1GZGD, ADR-0044): gold and items under the mailbox's own
     claim key `mail:<letter>:<member>`, the items into the stash, and the letter left unclaimed while
     the stash is full. No proto, notification-service, items-service, wallet-service or migration
     change.
X14. **Turn-in or withdrawal, whichever is first.** A ready board quest whose period has ended but
     that has not yet been withdrawn may still be turned in at the board (FS-VHYYH R24). The turn-in
     moving the row to paying out and X11's transaction are conditional on the same row, so exactly
     one of them applies and the reward is paid once. Abandon is R14 unchanged.

#### C. The quest list and the rollover push (game-service)

X15. **The push at both rollovers** (amends R15). The rollover timer arms to the nearer of the next
     daily and the next weekly rollover, an hour at most at a time as now. When either passes, each
     seat with a loaded tracker has its ended board quests withdrawn (X10) and is then sent its own
     fresh list. Monday 00:00 is both: one push, one list. A seat with no tracker is skipped. The
     withdrawals and the sends run off every world loop and the message hub's loop.
X16. **The rollover moments on the wire.** The quest list (FS-VHYYH R28; the WebSocket `quest_list`,
     no HTTP change) gains `board_rollovers`: `{ "daily": <unix ms>, "weekly": <unix ms> }`, the start
     of the next daily and the next weekly board period by the serving pod's clock when the list is
     built.
X17. **`board_done` per cadence** (amends R16): the ids of the character's board quests done under
     the current period of their own cadence. A weekly quest done on Tuesday stays in it until the
     weekly rollover; a daily one until the daily rollover.

#### D. The client

X18. The client's quest definitions read `cadence` from the golden.
X19. **The client counts down; it never judges a period** (amends R23). It shows the time left to the
     `board_rollovers` moment of a quest's cadence by its own clock. What is held, posted and done is
     still only what its quest list says; nothing is withdrawn or offered by the client's clock. A
     list without `board_rollovers` shows no time left.
X20. **Time left on a held board quest.** A held board quest in progress or ready to turn in is
     labelled with its cadence and the time left, "Daily · 3h 12m left", "Weekly · 3d 4h left":
     - in the quest tracker, under the quest's name;
     - in the quest log's pane, under the quest's name, after its "Posted by" line.

     A paying-out quest shows no label. The time is rounded down and written: a day or more "<d>d
     <h>h", an hour or more "<h>h <m>m", a minute or more "<m>m", and below a minute, or once the
     moment has passed and no fresh list has come, "<1m". A shown label is redrawn at least once a
     minute.
X21. **The card's countdown** (amends R19). Under the board's opening line "New notices are pinned at
     dawn." stands "New notices in <time>", counting to the daily rollover in X20's format. It is
     redrawn with the card's rows (a fresh list) and at least once a minute while the card is open.
     With no `board_rollovers`, the opening line stands alone.
X22. **Daily and Weekly sections** (amends R22). The board's card shows a heading row "Daily", then
     the daily board quests' rows; then a heading row "Weekly", then the weekly ones' rows; then
     "Leave". Within each section the rows keep R22's order and kinds (ready, in progress, available,
     done). A heading row is drawn faint, takes no press and sends nothing. A section with no rows
     has no heading.
X23. **The board's mark** is R20's, over both cadences: a question mark while any board quest, daily
     or weekly, is ready to turn in; else an exclamation mark while either posting holds an
     available one; else none.

*(Owner, 2026-12-12: Daily and Weekly are two tabs on the board card, not two sections.)*

*(Owner, 2026-12-12: a time-left label turns red in its last 30 minutes.)*

#### E. Content: the weekly pool

X24. Six weekly board quests ship (`cadence: weekly`), three per tier, the kinds varied within a
     tier: tier one (`max_level: 4`) a kill, a collection and a several-NPC errand; tier two
     (`min_level: 5`) a kill, a repeated climb and a collection. Every NPC, monster, place, floor, icon
     and item template named exists in the game today (as R25 says for the daily pool):

     | Id | Tier | Poster | Kind | Objective | Count | Reward |
     |----|------|--------|------|-----------|-------|--------|
     | `board_weekly_wolves_at_the_fold` | one | `drover` | kill | kill `wolf` in `gentle_meadows` | 50 | 600 gold, 2 Restoring Draughts |
     | `board_weekly_bristle_for_the_goodwife` | one | `goodwife` | collect | 15 Boar Bristles (icon `generic`), chance 0.5, from `boar` in `gentle_meadows` | 15 | 650 gold, 2 Restoring Draughts |
     | `board_weekly_the_alewifes_feast` | one | `alewife` | errand, `in_order` | talk `alewife`, then `chandler`; kill `boar` in `gentle_meadows` (20); then talk `smith` | 1, 1, 20, 1 | 700 gold, 3 Restoring Draughts |
     | `board_weekly_fifty_on_the_third_floor` | two | `gravedigger` | kill | kill any monster on floor 3 (`place: spire`, `floor: 3`) | 50 | 1400 gold, 2 Grand Heal Potions |
     | `board_weekly_three_times_past_the_third` | two | `veteran` | climb | `floor_passed` floor 3 | 3 | 1300 gold, 1 Grand Heal Potion |
     | `board_weekly_ash_for_the_confessor` | two | `confessor` | collect | 20 Barrow Ash (icon `pouch`), chance 0.4, from any monster on floor 2 (`place: spire`, `floor: 2`) | 20 | 1500 gold, 2 Grand Heal Potions |

     Every talk step has its talk line; each collected item its source line ("Pulled from boars in
     the Gentle Meadows.", "Scraped from the dead on the Spire's second floor."). `goodwife` is a hub
     fixed resident (`hub_map.go`) and already named in `data/npcNames.ts`; the golden's known NPCs
     gain her.
X25. **Larger asks than a day's** (owner). Kills 40 to 60, collections 15 to 20, a climb repeated,
     a several-step errand. **The repeated climb counts separate passes** (checked 2026-12-12 in the
     code): each pass is one `floor_passed` fact of count 1 (`internal/game/floor_facts.go`,
     `publishFloorPassed`), and a run passes a floor at most once: the climb publishes only on
     stairs up to a floor the run has not stood on (`stepFloor`, "backtracking farms nothing"), and
     the top floor's way out passes it as the delver leaves. So `floor_passed` floor 3 with count 3
     takes three runs that each pass floor 3: in a three-floor run by its way out, in a taller one by
     its stairs. A run is at least three floors high (`spireHeightOdds`), so floor 3 is in every run.
X26. **Rewards about four to five times a day's** (owner). Tier one 600 to 700 gold and Restoring
     Draughts (`aa900000-0000-0000-0000-000000000002`); tier two 1300 to 1500 gold and the better
     potion, the Grand Heal Potion (`aa900000-0000-0000-0000-000000000004`, already in
     `config/quests.go`'s `questItemTemplates`; the golden's known item templates gain it). No
     experience (X5).
X27. Each weekly quest has an offer line, an in-progress line and a turn-in line in the poster's
     voice, an objective note per objective, and a description ending in a "Where:" line (R25's
     convention). Ids, names, text, counts, chances and amounts are agent drafts, reviewed by the
     owner at the browser check, and tunables, as are X2's weekly tunables.

### Acceptance Criteria

Cadence and weekly periods

- [ ] `cadence` loads as `daily` or `weekly`, absent is `daily`, and the golden carries it; each fault
      of X5 stops startup with the file and the fault named.
- [ ] The weekly period number follows X2: Monday 00:00 UTC+8 starts a new weekly period, Sunday
      23:59:59 UTC+8 is still the old one (2971 and 2970 for 2026-12-14), and its tunables move the
      boundary.
- [ ] A character's daily posting draws only daily quests (at most 3) and the weekly posting only
      weekly ones (at most 1), each by R10's hash with its own period number, the same across calls
      and processes.
- [ ] A weekly board quest accepted in weekly period w is stored with completion number w and paid
      under `quest:<character>:<quest>:<w>`; it is available again only in a later weekly period; it
      counts toward the cap.

Withdrawal

- [ ] After its rollover, no fact counts toward a held board quest of the ended period, while a quest
      of the new period counts.
- [ ] At the rollover push, and at load for a character not seated then, an ended in-progress board
      quest's row is deleted (its quest items gone from the quest tab); an ended ready one is deleted
      and one letter requested in the same transaction; a paying-out one and a done one are untouched.
- [ ] The letter is "Withdrawn: <quest name>" with X12's body, the quest's gold (no `credit_key`) and
      each reward item as a template enclosure, never expiring, sent by `game.quest`; its outbox id and
      event id are the UUIDv5 of the reward key, so writing it twice is one letter.
- [ ] A turn-in that moved the row to paying out first wins: no letter, the turn-in pays. A withdrawal
      that moved first wins: the turn-in finds nothing ready.
- [ ] A tracker whose unsaved progress cannot be saved is not withdrawn; the next seat or push does it.
- [ ] Claiming the letter puts the gold in the wallet and the items in the stash; with the stash full
      the letter stays unclaimed.

The list, the push, the client

- [ ] The push fires at the daily and at the weekly rollover, withdraws, then sends each seated
      member with a tracker one list; Monday 00:00 sends one list.
- [ ] The quest list carries `board_rollovers` with the next daily and weekly rollover in unix ms, and
      `board_done` holds daily quests done today and weekly quests done this week.
- [ ] The tracker and the log's pane label a held board quest in progress or ready "Daily · <time>
      left" or "Weekly · <time> left" in X20's format; a paying-out one has none; a list without
      `board_rollovers` shows none.
- [ ] The board's card reads "New notices are pinned at dawn." then "New notices in <time>", then a
      "Daily" section and a "Weekly" section, each in R22's order, empty sections without headings,
      then "Leave". The heading rows take no press.
- [ ] The board's mark is a question mark for any ready board quest, else an exclamation mark for any
      available daily or weekly posting.

Content

- [ ] The six weekly quests of X24 load, are in the golden with `cadence: weekly`, and each can be
      played from accept to turn-in; each tier holds the kinds X24 names; none gives experience.
- [ ] game-service `make test` passes, as do the client's vitest, lint, fence and typecheck.
- [ ] Owner browser check: the labels and the card's countdown, the two sections, a weekly quest taken
      and turned in, a daily quest withdrawn at a rollover, a ready one paid by letter and claimed,
      and the weekly quests' names and lines (the rollovers moved by their tunables for the check).

### Edge States

- **A ready quest turned in at the rollover's second.** Whichever of the turn-in and the withdrawal
  moves the row first applies; the reward is paid once, by bag or by letter (X14).
  *(Review, 2026-12-12: a ready quest whose turn-in was attempted is never withdrawn; it stays ready until turned in — ADR-0129.)*
- **Offline across several rollovers.** At the next load every ended board quest is withdrawn; each
  ready one is its own letter (each completion its own id).
- **Seated on a pod whose tracker failed to load at the rollover.** Nothing is withdrawn or sent; the
  next seat does both.
- **Handed to another pod at the rollover.** Each pod withdraws under its own guard and clock; X11's
  conditional writes and the derived letter id leave one letter and one deletion.
  *(Review, 2026-12-12: X10's "saved first" holds only for the trackers of the pod that withdraws. A
  tracker departed from pod A whose progress is not yet saved there (its save failed or has not run)
  is unknown to pod B: pod B's load reads the stored row, still in progress, and withdraws it as
  ended, so a quest made ready on pod A just before the hand-off is deleted unpaid, and pod A's later
  save finds no row. The hand-off's save is woken at once, so only a failed or late save loses it;
  not fixed in v1.)*
- **Inside a run at midnight.** The push withdraws the quest while the player is in the run; kills
  after 00:00 count only for the new period's quests (X8). The tracker and log lose the quest when the
  fresh list arrives.
- **A delivery commission withdrawn in progress.** Its delivery item goes with the row (FS-JSMBB R7).
  A collected item goes the same way; a ready quest's collected items go with its letter's deletion.
- **The card open at the rollover.** The fresh list redraws its rows and the countdown; a withdrawn
  quest's row vanishes. The Edge State above for an Accept on a posting that left holds.
- **The client's clock is off.** The label and the countdown are off by the difference; at zero they
  read "<1m" until the fresh list arrives. No period is judged by it.
- **A level-up mid-week.** The weekly posting may change at the next list, as the daily one does;
  held and done quests are unaffected until their own rollover.
- **The stash is full when the letter is claimed.** The letter stays unclaimed until there is room
  (FS-1GZGD).
- **A quest's cadence is changed in a deploy.** Its periods renumber and could block it or reuse a
  key (ADR-0128): a quest that changes cadence ships under a new id.
- **A ready quest with no reward.** Deleted with no letter (no shipped quest is one).
- **The withdrawal's transaction fails.** The quest stays held, counting nothing (X8); the next seat
  or push tries again. Its label reads "<1m" meanwhile.
- **The pool's deploy removes a held board quest.** It is void (FS-VHYYH R9), has no cadence, and is
  never withdrawn.

### Out of Scope

- A toast or message of its own when a quest is withdrawn: the quest leaves the tracker and the log
  with the fresh list, and a ready one's pay arrives as a letter.
- Time left on the offer card, on the section headings, or on a paying-out quest.
- A grace period after the rollover; withdrawing a quest that is paying out.
- Experience by letter, or on any board quest (X5).
- Mailing an expired ready quest under its quest key, or paying it into the bag at the rollover
  (ADR-0128, rejected).
- Cadences other than daily and weekly; a weekly quest that is not a board quest.
- A server-time offset for the client's countdown.
- A new sound, new art, a new HUD piece, or a change to the mailbox's letter panel.
- *(Owner, 2026-12-12: no sweep of offline characters at the rollover; they are withdrawn at their next load.)*

## Change: The notice board window
Status: work-order
Date: 2026-12-12

Decided by the owner on 2026-12-12 after seeing the board's card built (slices 8, 9, 14, 15), every
recommendation approved (「照推薦」), and promoted the same day from the thread
(`write-a-spec --from-thread`). Not challenged with `/challenge-me`. Owner's words:
「佈告欄形式跟我預期不太一樣 我期望開啟佈告欄會有一個視窗在中間 然後有任務 可以看細節可以選 真的像佈告欄一樣上面有紙張
任務稀有度分顏色 一般白色 綠色紫色之類的跟裝備一樣」 ("the board isn't the form I expected: I expected opening
it to bring up a window in the middle, with the quests on it, whose details I can read and pick from, with
paper on it like a real notice board, and the quests coloured by rarity, common white, green, purple and
so on, the same as gear"). No ADR: every rule here is a spec rule or already held by ADR-0084 to
ADR-0086 (where the window stands and who sends its commands) and the design guideline (rarity colour).

**Lanes.** Built by agents, game-server included, as the rest of this FS (owner, 2026-12-11). §A is
game-service and the golden, §B the client, §C content.

**What this Change supersedes above** (the text above is not edited; where the two disagree, this
section holds). The decision rules stay; their presentation on a dialogue card goes:

- **R19**'s card: titled "Notice Board", no bust, the opening line "New notices are pinned at dawn.",
  its rows, then "Leave". Replaced by the window (W6). R19's talk rule holds: E within talk range. The
  opening line is not shown: the countdown says when new notices come (W9).
- **R22**'s rows as card rows (slice 9): the labels "(ready to turn in)", "(in progress)", "(done)",
  the faint done row, and the offer, turn-in and in-progress cards the rows opened. Replaced by notices
  (W10, W11) and the details pane (W14, W15). R22's decision rules hold unchanged: which board quests
  stand (ready, held in progress, available, done in the current period) and in what order. FS-VHYYH
  R55, as amended above, no longer applies to the board, which has no card; every other NPC's card is
  unchanged.
- **R21**'s "Posted by" on the offer card: it stands in the details pane (W14). The quest log's line
  holds.
- **§Change X21**'s countdown line on the card (slice 14): it stands beside the window's tabs (W9).
  Its words, format, moment (the shown tab's next rollover, as the owner's tabs had it built) and
  once-a-minute redraw hold.
- **§Change X22**'s Daily and Weekly tabs on the card (slice 15, the owner's tabs of 2026-12-12): they
  stand at the window's top (W9). Every tab rule holds: open on Daily, Tab or a press flips, a tab wears
  "?" or "!" over its own quests, an empty tab shows its faint line, a fresh list keeps the tab shown.
- The pure functions these were built on are reused, not rewritten: the board's rows per tab and their
  order (`boardRows`), the tabs' marks (`boardTabs`), the empty lines (`BOARD_TAB_EMPTY`), `board_done`
  per cadence (`questsDoneOnBoard`), time left and its redraw (`boardTimeLeft.ts`).
- Acceptance Criteria superseded: "Pressing E within talk range … opens a card titled 'Notice Board'
  …"; "The board's card rows are, in order …"; the first Change's "The board's card reads 'New notices
  are pinned at dawn.' then …". The card items of both owner checks are this Change's owner check now.
- Edge States superseded in their card wording only: "The card is open across the rollover", "Every
  posting done today" (the card's line, done rows and Leave), "Fewer than 3 eligible … None eligible:
  the card has its line and 'Leave'", and the first Change's "The card open at the rollover". Their
  window wording is below.
- Out of Scope "a dev gallery card for the board": the notices get one (W19), under the client's
  gallery rule (`game-client/CLAUDE.md`). The board's prop still gets none.

### Requirements

#### A. Rarity and summary on board quests (game-service, the golden)

W1. **Notice rarity.** A board quest's definition sets its **rarity** (`rarity`): `common`,
    `uncommon`, `rare`, `epic` or `legendary`, lowest first. It tells the player at a glance how hard
    the commission is and how well it pays. It is authored, never computed from the reward, and the
    server reads it only to check it at startup and write it to the golden. The draw (R10, X3) does
    not read it (owner).
W2. **Notice summary.** A board quest's definition sets its **summary** (`summary`): one line of at
    most 60 characters (counted as characters, not bytes) saying what the commission asks, shown on its
    notice (W7).
W3. Startup refuses, naming the file and the fault (adding to R8 and X5):
    - a board quest with no `rarity`, or with no `summary` or a blank one;
    - a `rarity` other than the five of W1;
    - a `rarity` or a `summary` on a quest that is not a board quest;
    - a `summary` longer than 60 characters, or holding a line break.
W4. The golden carries each quest's `rarity` and `summary`: a board quest's own, empty strings on every
    other quest. The client's quest definitions read both (`QuestDef`), and its golden check
    (`questGoldenFaults`) refuses a `rarity` that is neither empty nor one of the five, and a `summary`
    that is not a string.
W5. No proto, WebSocket message, HTTP endpoint or migration changes: the two fields reach the client
    only through the golden.

#### B. The notice board window (client)

W6. **Opening.** Pressing E within talk range of the board (R19) opens the **notice board window** in
    the middle of the screen, in place of the board's card. The board stays the prop NPC it is, with its
    function marker and its quest mark (R17, R18, R20, X23 unchanged). Every other NPC opens its card as
    before. The window is a window of the UI scene (ADR-0084; ADR-0086 rule 1.1), titled "Notice Board"
    in the panel family's frame and title, with its close mark. It is drawn in code: no baked art, and any
    icon or badge on it follows ADR-0080. It opens and closes with the windows' sounds; no new sound
    (R24).
W7. **Notices.** The window's ground is a wooden board. Each quest of the shown tab is a **notice**: a
    paper pinned to the board, slightly askew, fresh or yellowed. Its tilt and its paper are fixed by its
    quest id, so a redraw never reshuffles the board. A notice shows the quest's name and, under it, its
    summary (W2), wrapped within the paper, with a pin, a wax seal and a border.
W8. **Rarity colour.** A notice's pin head, wax seal and border, and the quest's name on it, take its
    rarity's colour: the gear's five, on the canvas `palette.rarity` (`common` to `legendary`, the same
    names as W1; the DOM's `--rarity-*`). The paper is never filled with it (the guideline: a rarity
    colour is never a fill), and the name carries a dark ink stroke so that every tier reads on fresh and
    on yellowed paper. The details pane names the rarity in words in its colour ("Rare"), so the colour is
    never alone (the guideline's canvas item tip). The notice joins the canvas item tip and the item
    marks as a place the guideline allows rarity colour, and `game-client/docs/design-guideline.md` says
    so in the same change.
W9. **Tabs and countdown.** The Daily and Weekly tabs stand at the window's top with every rule of
    X22 as built (see the supersession list). Beside them stands the countdown, "New notices in <time>",
    to the shown tab's next rollover in X20's format; redrawn with the notices and just past each whole
    minute while the window is open; at or past the moment "<1m" until the fresh list; none without
    `board_rollovers`. The window judges no period (X19).
W10. **Which notices, in which order.** The shown tab's notices are R22's board quests of that
     cadence, in R22's order: each ready to turn in, each held in progress, each available posting, then
     each done in the current period of its cadence (`board_done`). A quest paying out has no notice, as
     it had no row. The board shows at least six notices at once; more stand on further pages, turned at
     the board's foot as the quest log's list is.
W11. **A notice's state.**
     - available: the notice as W7 has it;
     - held in progress: a "Taken" stamp across it;
     - ready to turn in: a glow around the paper and a "?" on it, both in the quest marks' colour, never a
       rarity colour;
     - done in the current period: faded, with a "Done" stamp. It offers no action.

     Stamps, glow and "?" are drawn in code.
W12. **An empty tab** shows its faint line on the board in place of notices: "No notices today." or
     "No notices this week." (`BOARD_TAB_EMPTY`).
W13. **Choosing a notice.** A press on a notice chooses it: the notice is lit and its details stand in
     the **details pane** on the window's right. The window opens with the shown tab's first notice
     chosen; flipping the tab chooses that tab's first; a chosen notice that leaves with a fresh list
     gives way to its tab's first; an empty tab leaves the pane empty. Choosing sends nothing.
W14. **The details pane** shows the chosen quest, top to bottom:
     - its name in its rarity colour, and its rarity in words (W8);
     - "Posted by <name>" when it has a poster (R21);
     - its time left, "Daily · 3h 12m left" or "Weekly · …", while held in progress or ready (X20);
     - its description;
     - its objectives, each label with its count when more than one; while it is held, each with
       `n / count`, a met one in the safe tone, and a collecting objective not yet met with its source line,
       as the quest log's pane shows them; a stepped quest (`in_order`) shows its steps up to the current one;
     - its rewards: its gold, as an amount beside the coins icon, and each reward item as its icon with its
       quantity, the bag's item tip on hover (`itemTip.ts`). The golden carries a reward item's template id,
       name and quantity only, so the icon and the tip are what the client reads from the name, as it does
       for the bag (`itemIcon`; a sized potion's size and heal, FS-P9G8R); an item it cannot place is drawn
       `generic`, its tip its name;
     - its action (W15).

     A pane longer than its height scrolls under the wheel, as the quest log's pane does.
W15. **Accept and Turn in.** Under the details stands "Accept" for an available quest and "Turn in" for
     one ready to turn in. A quest in progress shows its progress (W14) and no button; a done one is read
     only, with no button. Accept sends `accept_quest` and Turn in sends `turn_in_quest` (FS-VHYYH R21,
     R24), the commands the card sent, unchanged on the wire, from the window itself (ADR-0085 Decision 3:
     composing them reads only the quest id), the store's wait on an accept included (FS-JSMBB R23). Each
     button is held, drawn inert, until the server answers with a quest list or a refusal. A refusal's
     words (the server's: `not_available`, `log_full`, `bag_full`, and the rest) stand under the button and
     the notice stays as it was; they go when another notice is chosen or the window closes. A success
     leaves the window open: the notice takes its new state as the fresh list lands, Taken after an
     accept, Done after a turn-in (or none while it pays out). Abandon stays in the quest log (R14).
     *(The card closed on a success, owner 2026-12-11, because a card had nothing more to show. The
     window shows the stamp land and lets the player take another notice. The owner confirms this at the
     owner check.)*
W16. **Keys and closing.** E, Esc (in the escape order) and its close mark close the window; Tab flips
     its tabs. While it is open the player is held still and the world's E opens no other NPC, as the
     card held them (FS-TQZ5J R141), and the other windows' keys and icons are refused as they are under a
     card (the world's `blockers()`). It closes, sending nothing, as its world leaves. Nothing else picks a
     notice by key.
W17. **Live.** The window redraws from the quest store whenever the store changes while it is open
     (FS-VHYYH R58): a fresh list at the rollover redraws the tabs and their marks, the notices, the
     countdown and the pane, and a withdrawn quest's notice goes.
W18. **Depth.** It stands in the windows' band (ADR-0086 Decision 4) with its own ground over its rect,
     so a press, a hover or the wheel on it never reaches the world or a piece under it; its item tips
     stand at the tips' depth (2200).
W19. **Gallery.** The dev gallery's quests family gains a card of notices, drawn by the window's own
     notice drawing: one notice of each rarity, and one of each state (available, Taken, ready, Done).

*(Owner, 2026-12-12: 「點選佈告欄的懸賞令可以有一些紙的聲音」. Choosing a notice (W13) plays a soft paper rustle,
one of three (`notice_pick_1` to `notice_pick_3`), picked at random and never the same one twice running; none
on hover, on a tab flip or as the window opens. A firmer `notice_take`, a notice pulled from its pin, is
Accept's (W15). All four are made in code (`game-client/tools/sfx/paperRustle.mjs`).)*

*(Owner, 2026-12-12: notices and the board look old and worn; no notice looks dimmer than another; the chosen one is outlined.)*

*(Owner, 2026-12-12: darker real-grained old wood with chips and holes; realistic nails; parchment that is not flat; hand-written ink lettering.)*

#### C. Content: the eighteen board quests

W20. Each shipped board quest gets the rarity and summary below. The rarity follows the reward size
     within the owner's rule (daily mostly common and uncommon, weekly rare and epic): under 150 gold
     common, 150 to 399 uncommon, 400 to 999 rare, 1000 and more epic. No shipped quest is legendary; the
     value is legal. The Bellringer's Debt, the day's largest pay and its one multi-step commission, is the
     one rare daily.

     | Id | Cadence, tier | Gold | Rarity | Summary |
     |----|---------------|------|--------|---------|
     | `board_the_widowers_question` | daily, one | 80 | common | Ask the Gravedigger who tends the Widower's wife's grave. |
     | `board_the_chandlers_parcel` | daily, one | 100 | common | Carry the Chandler's parcel to the Alewife at the inn. |
     | `board_past_the_first_floor` | daily, one | 120 | common | Climb past the Spire's first floor and come back. |
     | `board_the_cottars_wolves` | daily, one | 130 | common | Kill five wolves in the Gentle Meadows. |
     | `board_the_drovers_wager` | daily, one | 140 | common | Go into the Spire and come back out alive. |
     | `board_boar_tusks_for_the_smith` | daily, one | 150 | uncommon | Bring the Smith four boar tusks from the Meadows. |
     | `board_the_penitents_confession` | daily, two | 200 | uncommon | Carry the Penitent's confession to the Confessor. |
     | `board_past_the_second_floor` | daily, two | 250 | uncommon | Climb past the Spire's second floor and come back. |
     | `board_a_marked_one` | daily, two | 300 | uncommon | Kill a marked one on the Spire's second floor. |
     | `board_bone_shards_for_the_pilgrim` | daily, two | 300 | uncommon | Bring the Pilgrim six bone shards from the Spire. |
     | `board_the_third_floor` | daily, two | 320 | uncommon | Put down fifteen on the Spire's third floor. |
     | `board_the_bellringers_debt` | daily, two | 400 | rare | Hear the Bellringer out, then put down ten on floor two. |
     | `board_weekly_wolves_at_the_fold` | weekly, one | 600 | rare | Kill fifty wolves in the Gentle Meadows. |
     | `board_weekly_bristle_for_the_goodwife` | weekly, one | 650 | rare | Bring the Goodwife fifteen hanks of boar bristle. |
     | `board_weekly_the_alewifes_feast` | weekly, one | 700 | rare | Run about the town for the Alewife's feast. |
     | `board_weekly_three_times_past_the_third` | weekly, two | 1300 | epic | Climb past the Spire's third floor three times. |
     | `board_weekly_fifty_on_the_third_floor` | weekly, two | 1400 | epic | Put down fifty on the Spire's third floor. |
     | `board_weekly_ash_for_the_confessor` | weekly, two | 1500 | epic | Bring the Confessor twenty measures of barrow ash. |

     That is five common, six uncommon and one rare daily; three rare and three epic weekly. Every summary
     is 60 characters or fewer (the longest 57).
W21. Rarities and summaries are agent drafts, reviewed by the owner at the owner check, and content, as
     R29 and X27 make the rest of the pool's words.

### Acceptance Criteria

Definitions and the golden

- [ ] A board quest's `rarity` and `summary` load and are carried in the golden; every other quest
      carries both empty.
- [ ] Each fault of W3 stops startup with the file and the fault named.
- [ ] The eighteen board quests carry W20's rarity and summary.
- [ ] The client's `QuestDef` has `rarity` and `summary`; `questGoldenFaults` refuses an unknown rarity and
      a summary that is no string; the shipped golden passes.

The window

- [ ] E within talk range of the board opens the notice board window, titled "Notice Board", in the middle
      of the screen; no dialogue card opens for the board, and every other NPC's card is unchanged.
- [ ] The window shows the Daily and Weekly tabs with their marks, the countdown beside them, and the shown
      tab's notices in R22's order, each with its name and summary; Tab or a press flips the tab, and a fresh
      list keeps it.
- [ ] A notice's pin head, wax seal, border and name are in its rarity's colour; the paper is never; the
      details pane names the rarity in words.
- [ ] An in-progress notice wears "Taken"; a ready one glows and shows "?" in the quest marks' colour; a done
      one is faded with "Done" and has no button; an empty tab shows its faint line.
- [ ] A notice pressed fills the details pane: name, rarity, Posted by, time left while held, description,
      objectives (progress while held), rewards with item icons whose tips show on hover.
- [ ] Accept on an available notice and Turn in on a ready one send the existing commands, held until
      answered; a refusal's words stand in the window; a success keeps the window open and the notice's
      state follows the fresh list.
- [ ] E, Esc and the close mark close it; the player does not move while it is open; the other windows are
      refused under it; leaving the town closes it.
- [ ] The countdown and time left redraw each minute while open; a rollover's list redraws everything.
- [ ] The gallery's quests family has the notices card; the design guideline names the notice as a canvas
      place for rarity colour.
- [ ] game-service `make test` passes, as do the client's vitest, lint, lint:fence and `tsc --noEmit`.
- [ ] Owner browser check: the window's look (board, papers, pins, seals, colours), each state, the
      details and the reward tips, accepting and turning in from it (and whether it should stay open after
      a success), the rarities and summaries, and the first Change's checks.

### Edge States

- **The window open across a rollover.** The fresh list redraws tabs, notices, countdown and pane. A
  chosen notice withdrawn or no longer posted gives way to its tab's first. An Accept pressed on a posting
  that left is refused `not_available` with the server's words under the button; when the list removes it
  first, the notice is simply gone (as the first FS's noted edge).
- **A turn-in racing the withdrawal** (X14). Whichever moves the row first applies; a lost turn-in is
  answered by a list without the quest, its pay arriving by letter.
- **A full bag at Turn in.** Refused `bag_full`; the words stand in the window; the notice stays ready.
- **A full quest log at Accept.** Refused `log_full`; the notice stays available.
- **A quest paying out.** It has no notice until it is done, then its done notice stands.
- **A void quest** (its definition gone, FS-VHYYH R9). No notice, as the store's selectors drop it.
- **No `board_rollovers`.** No countdown and no time left in the pane; everything else as usual.
- **A level-up with the window open.** The next list may change the available notices; held and done
  notices stay.
- **More notices than the board shows.** The rest turn on pages at the board's foot.
- **A reward item the client cannot place by name.** Drawn `generic`, its tip its name and quantity.
- **The window closed with an Accept unanswered.** The answer still lands in the quest store; a refusal
  of the window's commands is cleared with the close, as the card's was.
- **The town left with the window open** (a run, a disconnect). It closes and sends nothing.
- **A long quest name.** Fitted to the paper's width; the summary wraps within the paper.
- **A party ready check or invite arriving with the window open.** *(Review, 2026-12-12: a party ready check
  or invite arriving closes the window, so the popup can be answered.)*

### Out of Scope

- Rarity weighting the draw, or any server rule reading rarity (owner).
- A rarity or a summary on a quest that is not a board quest; rarity on the quest log, the tracker or
  an NPC's card.
- Abandon in the window (it stays in the quest log).
- Time left on an available notice (the first Change's "Time left on the offer card" holds for it).
- Picking notices by number or arrow keys; Enter accepting.
- Dragging, sorting or filtering notices; notices for quests of any NPC but the board.
- A new sound, baked art for the board, the papers or the stamps, a new HUD piece.
- Any change to the board's prop, its markers, the town map, the wire, HTTP, proto or migrations.
