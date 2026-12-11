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

A notice board stands in the town at the corner south-west of the Quartermaster's store. It holds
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
