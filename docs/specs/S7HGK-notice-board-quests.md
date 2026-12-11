# FS-S7HGK: Notice board quests

> Status: draft · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Quests" (Notice board quests), `game-client/SPECIFICATION.md` "### Quests" (Quests taken from the notice board) → this FS · Related ADRs: [ADR-0127](../adr/0127-each-posting-of-a-board-quest-is-its-own-instance-keyed-by-its-board-period.md) · Builds on: [FS-VHYYH](VHYYH-quests.md), [FS-JSMBB](JSMBB-quest-items.md)

## Scoping notes (raw)

Scoped 2026-12-11 from the owner's charter (every default owner-approved, then the owner's
overrides after an escalation). Owner's words: 「幫我做一個佈告欄在道具店對面的轉角草叢 上面可以接取任務
可能定時會更新 佈告欄上面也會有驚嘆號」, then 「達成任務佈告欄上面會是問號 一樣要回去佈告欄獲得獎勵」.
Not challenged: the owner approved the defaults without a challenge-me run.

**Decisions (charter defaults unless marked), each with its reason**

1. Place (owner override, replaces default 1): the board stands at about (1140, 540), the corner
   south-west of the Quartermaster's store where the Spire walk meets the Meadows road. Why: the
   first-asked spot (1310, 565), across from the store door, lies inside the Herbwife's wander
   quarter (x 1260–1500, y 540–760) and 84 px from the centre of the spawn→Meadows lane (half-width
   120); nothing across from the door keeps FS-MRZH7 R9's quarter clearance (talk range 80 + margin
   40). The nearest point holding every hub test is about (1140, 540): 140 px from both lanes, 150
   from the store wall, 140 from the Elder, 120 from the Herbwife's quarter. Checked again at
   scoping against the client's dressing: the market stall by the store stands at (1190, 500) with a
   40 px half-footprint (its corner at (1150, 540)) and a signpost at (1085, 520); (1125, 555) keeps
   every server rule (lanes 125, quarter 135, Elder 126, wall 165) and clears the stall's footprint by
   29 px and the signpost's by 39. Proposed point: (1125, 555), "about (1140, 540)".
   Only existing-test change (owner): add the board to the lists of NPCs that open something
   (`hub_map_test.go`: the `ElementsMatch` of `functionNPCsIn`, and `the function NPCs` map in
   `TestHubLayout_NothingButTheChapelAndItsPeople_Moved`, which reads `hubNPCs`).
2. Look: two wooden posts holding a board with pinned papers, baked art in the hub's style (the
   bake tool's props), a few extra grass tufts around it. Why: "in the grass".
3. Server shape: a fixed, never-moving NPC entity with NPC id `notice_board`: a `hubNPC` in
   `hubNPCs` (no wander region, no velocity, never listening, no facing), with a new NPC function
   `notice_board` so the client draws the board rather than a person and gives it its card. Why:
   giving, turn-in, talk range and marks all work unchanged; reuse, not a new giver kind.
   Verified: `CreateFunctionNPCEntity` makes exactly this; `game.NPCIDs()` reads `hubNPCs`, so the
   quest definitions may name it with no wiring change.
4. Interaction: walk up and interact as with an NPC (same range 80, click or E); the card titled
   "Notice Board", no bust, one opening line, then the quest rows an NPC's card has. Verified: the
   dialogue speaker's `portrait` is optional (`ui/uiBridge.ts`); the hub's card is keyed by function
   (`NPC_DIALOGUE` in `HubScene.ts`).
5. Marks: "!" when a posted quest is available; "?" when a board quest is ready to turn in; ready
   wins (FS-VHYYH R54). Verified: `questMarkKind` keys by NPC id and the golden's giver.
6. Turn-in at the board, for its rewards.
7. Rotation: each day at 00:00 Taiwan time (UTC+8) the board posts 3 quests drawn from a pool of 6;
   the hour, the zone offset, the period length and the count are tunables. Which are posted is
   derived from the board period's number, the same on every pod, with no scheduler and no table.
8. Repeat (owner update, replaces the charter's completion + 1 and the "abandon a repeat goes back to
   done" override): each day's posting of a board quest is its own instance, like a daily quest
   that happens to share its content. A board quest's reward keys carry the board period it was
   accepted in. Read in code: `rewardKeyOf` is `quest:<character>:<quest>:<completion number>`
   (ADR-0123 Decision 3), and the completion number is stored on the row (`quest_states.completion`,
   part of `quest_owed_rewards`' key). So the board period number is carried **in the completion
   number's place**: a board quest's completion number is the period it was accepted in. Key
   format, columns and migrations unchanged. Once per period: a done row whose completion is the
   current period blocks a new accept; a done row of an earlier period is taken again as a fresh
   instance (progress 0, completion = the new period, a new acceptance id). A held quest accepted
   in period N keeps period N's key however late it is turned in. Abandon deletes the row as any
   abandon does: no special rule; accepting again in the same period is the same instance and key.
9. Held across a rotation: stays held, finished and turned in at the board any time, or abandoned;
   not posted again while held (a held quest is never available, FS-VHYYH R20).
10. Live refresh: at the rollover each seated character is sent a fresh quest list, so the "!"
    updates without a relog. Verified: the module keeps every seated tracker (`seats`) and runs a
    loop (`Run`), so a rollover timer there can call `sendList` for each.
11. The card's line: "New notices are pinned at dawn." No countdown.
12. Content (owner override on names): 6 board quests, kill and collect only, gold only, no level
    requirement. Wolves of the Gentle Meadows (there is no Forest field; wolves live in the
    Meadows' and the Wayfarers' Road's dens), boars of the Gentle Meadows, Spire floor 1 and floor 2
    monsters, boar tusks collected from Gentle Meadows boars (a collected quest item, FS-JSMBB, icon
    `generic`: the quest-item icon set has no tusk and FS-JSMBB forbids per-item art), one floor-1
    elite (the `floor` and `elite` filters). Drafts and tunables.
13. Rules: no prerequisites, no talk steps, no `in_order`, no delivery items; they count toward the
    held-quest cap (20).
14. No new sound.
15. ADR-0127: each posting is its own instance, keyed by its board period; the board's rotation is
    read from the date; nothing new stored.

**Amends FS-VHYYH** (a work-order, not shipped; stated here, FS-JSMBB's precedent, never edited
there): R20 (available = no state) and R27 (a done quest is never available again; every quest
once-only), and its Out of Scope line "Repeatable, daily or weekly quests". R38's "the completion
number, which is 1 in v1" holds for every quest but a board quest, whose number is its period.

**Alternatives rejected**

- A new giver kind or a board-only entity: rejected for the NPC reuse (default 3).
- Completion + 1 per repeat, with abandon of a repeat returning the row to done (the escalation's
  proposal, owner-approved, then replaced): the owner sees each posting as its own quest; keying by
  the period makes abandon plain and removes the special rule.
- Deriving "once per period" from `accepted_at`: unneeded once the period is the completion number.
- Moving the Herbwife's quarter to put the board across the door (escalation option B) or keeping
  (1310, 565) in the Meadows lane (option C): owner picked A.
- A countdown on the card, a sound, a minimap mark: smallest v1.

**Edge cases raised**

- A pod's clock differs from another's by a moment at the rollover: each pod judges by its own;
  the posted set is the same function of the period.
- Accepting a quest the moment it rotates off (card open across the rollover): refused
  `not_available`; the fresh list redraws the card.
- Two pods accepting the same repeat (a done row of an earlier period): the store's update is
  conditional on the row still being done under its old completion; one wins.
- A stale tracker of the earlier instance saving over the new one: refused by the acceptance id
  (migration 000004), as abandon-and-accept is today.
- A board quest paying out at the rollover (owed rewards of period N): it is not done, so not
  available; its rewards keep period N's key.
- Pool smaller than the posted count, or a board quest breaking rule 13: startup refuses.
- The town map would mark an unknown function with a lozenge (`ui/townMap.ts`): the board is not
  marked on it.
- The client's keep-out K4 list (`hubKeepOut.ts`) lists the function NPCs' talk ranges for props;
  adding the board would make the stall and signpost breach it, and the owner allowed one test change
  only: K4 is left as it is.

**Open questions**

- None blocking. The exact point, (1125, 555) or nearer (1140, 540), is checked by the hub tests
  and the owner's browser check.
