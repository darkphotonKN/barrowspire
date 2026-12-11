# ADR-0127 — Each posting of a board quest is its own instance, keyed by its board period

Status: accepted
Date: 2026-12-11
Scope: `game-server/game-service` (the quest module: which board quests are posted, when a board
quest may be taken again, and the key its rewards carry). Reaches `wallet-service` only through
the keyed credit ADR-0123 already uses. Not what the board looks like or which quests it holds
(FS-S7HGK).
Specified by: [FS-S7HGK](../specs/S7HGK-notice-board-quests.md).
Amended by: [ADR-0128](0128-a-board-quest-not-turned-in-by-its-rollover-is-withdrawn-and-a-finished-one-is-paid-by-letter.md)
— the Consequences' "a quest held across rollovers is only finished once, under the period it was
accepted in" (a held board quest not turned in by its rollover is withdrawn; a finished one is paid
by letter), and Decision 1's single period (each cadence, daily or weekly, has its own).
Builds on: [ADR-0121](0121-quests-are-a-module-in-game-service-that-owns-its-own-tables.md) (the
quest module owns its tables), [ADR-0123](0123-a-quests-rewards-are-paid-items-first-then-under-one-derived-key-and-finished-at-the-players-next-connection.md)
Decision 3 (every reward call carries a key derived from character, quest and completion number),
which holds unchanged: this ADR says what a board quest's completion number is.

## Context

The owner asked for a notice board in the town that posts quests and "may refresh on a schedule",
then that each character see their own board, drawn from the board quests that suit their level.
FS-VHYYH made every quest once-only: a done quest keeps its `quest_states` row and is never
available again (R20, R27), and the completion number in every reward key is 1. A board quest has
to be taken again on a later day, so two things had to be settled: how every pod agrees on what
the board shows, and how a repeat is told apart from the time before it, so its rewards are paid
again and never twice.

Forces:

- game-service runs several pods. A posting drawn at random per pod, or by a scheduler writing it
  somewhere, would need a shared store or a leader. Charter Bounds: no new table, no scheduler.
- The quest's row is one per character and quest (primary key), and the reward key is
  `quest:<character>:<quest>:<completion>` (`rewardKeyOf`), with the completion also in
  `quest_owed_rewards`' key. Anything new in the key would be a format or schema change.
- The first design counted repeats (completion + 1). Abandoning a repeat then deletes the row and
  the count with it, so the next accept would restart at 1 and reuse the first time's keys: the
  wallet answers "already applied" and the gold is silently not paid. It needed a special abandon
  rule. The owner then said how he sees it: each day's posting is its own quest, like a daily
  quest that happens to share its content.

Recorded without adversarial review.

## Decision

1. **The board's rotation is read from the date, per character.** Time is cut into **board
   periods** at a tunable hour in a tunable zone (00:00 at UTC+8, one day long at first), numbered
   from the Unix epoch. A character's **posting** in a period is a pure function of the period
   number, the character's id, the character's current level and the board's pool of quest
   definitions: the same on every pod and after every restart, with nothing stored and nothing
   scheduled. Each character sees their own board, fixed for the day unless their level changes it.
2. **Each posting is its own instance, keyed by its board period.** A board quest's completion
   number is the number of the board period it was accepted in, so its reward keys carry the
   period in the completion number's place. The key format, the columns and the migrations are
   unchanged. Every other quest's completion number stays 1.
3. **Once per period, read from quest state.** A board quest is available when it is in the
   character's posting now and the character holds no row for it, or holds one that is **done** under an earlier period.
   Taking it again turns that done row into a fresh instance: in progress, progress 0, the current
   period as its completion number, a new acceptance id. A done row under the current period
   blocks it until the next.
4. **An instance keeps its period.** A quest accepted in period N carries period N's key however
   late it is finished and turned in. Abandon deletes the row as any abandon does; taking the quest
   again in the same period is the same instance under the same key.

## Consequences

- No new table, column, migration, scheduler or leader. A pod knows a character's posting from its
  clock, the character's id and level, and the definitions alone. At the rollover each pod sends
  each of its seated players their own fresh quest list.
- The posting uses the current level, never the level at the period's start, which nothing keeps.
  A level-up mid-period can therefore change what is offered that day. Held and done quests are
  unaffected.
- Rewards of different postings can never share a key, and a posting's key is the same on every
  try, abandon and pod, so ADR-0123's replay protection carries over whole.
- No special rule for abandoning a repeat: the instance is named by its period, not by a count
  that a delete could lose.
- A character can do a board quest at most once per period, and a quest held across rollovers is
  only finished once, under the period it was accepted in.
- Pods whose clocks differ see a rollover a moment apart. Each judges by its own clock; the two
  sets agree once both have passed it.
- The completion number now means two things: a count (always 1 for a once-only quest) and a
  period number for a board quest. Code reading it must not assume it is 1, or small. Period
  numbers are about 20 000 today and fit the column and the key's length bound (`rewardKeyOf`
  is sized for the largest 32-bit number).
- Changing the period's hour, zone or length renumbers the periods. A new numbering that falls
  below a done row's number would block that quest until the numbers catch up (a longer period
  does this), and one that repeats a number would reuse a key. A retune must keep every new period
  number above every number already used, for example by adding a fixed offset.
