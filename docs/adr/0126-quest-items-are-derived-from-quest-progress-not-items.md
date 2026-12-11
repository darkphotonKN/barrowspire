# ADR-0126 — Quest items are derived from quest progress, not items

Status: accepted
Date: 2026-12-11
Scope: `game-server/game-service` (the quest module: what a quest item is and where its state
lives) and `game-client` (where it is drawn from). `items-service` is not touched.
Specified by: [FS-JSMBB](../specs/JSMBB-quest-items.md) (draft).
Builds on: [ADR-0121](0121-quests-are-a-module-in-game-service-that-owns-its-own-tables.md)
(the quest module owns its own tables), [ADR-0122](0122-gameplay-facts-leave-through-one-in-process-outlet-and-quests-only-subscribe.md)
(quests only subscribe to facts).

## Context

At the FS-VHYYH browser check the owner asked for item quests: "carry this letter to someone",
"bring back five boar hides". Every item in the game today is an `items-service` instance: it
sits in a character's bag or the account's stash, can be listed, stashed and destroyed, and
anything picked up in a run only becomes real when the escape settles it. Anything carried in a
run is lost on death.

Making quest items real items was costed first:

- **Delivery** would need items-service to take an item back safely. `DestroyItemInstance`
  answers NotFound on a retry, so it cannot carry a reward-style derived key (ADR-0123). It
  would need a new idempotent "take items" RPC. It would also need a quest-item flag that every
  marketplace, stash and destroy path refuses, and the item taken back on abandon.
- **Collection** would need all of that plus quest-conditional loot and a party loot rule. It
  also collides with extraction. A hide picked up in a run is only real after the escape settles
  it, and is lost on death. FS-VHYYH, though, holds quest progress to only rise (R35) and to be
  kept on death (R17). Counting by what the bag holds can fall.

The owner then asked "what if the quest item goes straight onto the player?". That is the
decision here.

Recorded without adversarial review.

## Decision

1. **A quest item is its quest's, derived from the quest's state and progress.** It is never an
   items-service item instance, and it has no table of its own. Whether a character carries one,
   and how many, is read from the quest state and progress game-service already stores
   (FS-VHYYH R36), against the quest's definition.
2. **A delivery item** is carried from the quest's accept until the step that delivers it is
   met.
3. **A collected item's count is a kill objective's progress.** Each kill that matches rolls the
   objective's **collect chance** (never "drop chance", a kill's loot chance), once per player
   credited with the kill who holds the quest. A hit raises the progress by one, through the same counting as any objective (ADR-0122: the quest
   module subscribes; nothing outside it rolls or knows).
4. **The server's progress stays the only truth.** The client draws quest items from the quest
   list and progress messages it already receives. A turn-in is judged on the server's progress.

## Consequences

- No items-service change and no schema change. No migration, no new RPC, no
  marketplace/stash/destroy guard.
- A quest item survives relog, reconnect, a restart and death in a run exactly as quest progress
  does. It goes with abandon (the row is deleted) and with the turn-in (the quest is done) for
  free; nothing is ever taken back.
- Party members never compete for a collected item: each holding the quest rolls apart.
- The batching window of progress saves applies to quest items too (FS-VHYYH R33, R37). A crash
  between saves may cost the last few collected, as it costs the last few kills today.
- A collect chance makes the quest module roll. Its tests need the random source injected.
- Quest items are not items. They cannot be used, traded, stashed, listed or destroyed, and the
  bag does not hold them. The client shows them in a tab of their own.
- Out of reach without a new decision:
  - an item that starts a quest when picked up;
  - an item kept after the turn-in;
  - an item shared by several quests;
  - a quest item that is also a real, usable item.
  Each needs a store of its own and a new ADR that amends or supersedes this one.
