# FS-JSMBB: Quest items

> Status: draft · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Quests" (Quest items), `game-client/SPECIFICATION.md` "### Quests" (Quest items in the inventory) → this FS · Related ADRs: [ADR-0126](../adr/0126-quest-items-are-derived-from-quest-progress-not-items.md) (quest items are derived from quest progress, never items-service items), [ADR-0121](../adr/0121-quests-are-a-module-in-game-service-that-owns-its-own-tables.md), [ADR-0122](../adr/0122-gameplay-facts-leave-through-one-in-process-outlet-and-quests-only-subscribe.md) · Builds on: [FS-VHYYH](VHYYH-quests.md) (quest definitions, objectives, steps R16, objective notes R4/R49, tracker, progress messages, the place filter R6/R11), [FS-HRH2J](HRH2J-gear-and-stats-overlay.md) (the inventory panel and its bag, item tip), [FS-2325V](2325V-pre-rendered-isometric-art.md) (baked item icons) · Vocabulary: `game-server/game-service/CONTEXT.md` "### Quests", `game-client/CONTEXT.md` "## Quest terms"

## Scoping notes (raw)

Scoped with the owner on 2026-12-11, at the FS-VHYYH browser check (I-VHYYH-19), after the owner
asked whether the quest system could show item quests ("deliver this letter", "bring back 5
boar hides"). Every decision below is the owner's, most on the recommended option.

### How it came up

- The owner asked how much a quest-item mechanism would change. Real items (items-service
  instances in the bag) were costed first and rejected for now:
  - delivery would need a new idempotent "take items" RPC in items-service (DestroyItemInstance
    answers NotFound on a retry, so it cannot carry a reward-style key), a quest-item flag that
    the marketplace, stash and destroy all refuse, and recovery on abandon;
  - collection would also need quest-conditional loot, a party loot rule, and it collides with
    the extraction rules: a hide picked up in a run is only real after the escape settles it and
    is lost on death, while FS-VHYYH holds quest progress to rise only, never fall (R35), and
    kept on death (R17). Possession-based counting can fall.
- The owner then asked "what if the quest item goes straight onto the player?". That is the
  design below: the item is the quest's own, not an item at all.

### Decided

- **Quest items are derived from the quest's state and progress** (ADR-0126). They are not
  items-service items, have no table of their own and change nothing in items-service. Whether
  a character carries one, and how many, is read from the quest state and progress
  game-service already stores (FS-VHYYH R36), against the quest's definition.
  - Survives relog, reconnect, a server restart and death in a run, exactly as quest progress
    does (R17); another character of the account does not carry it. Abandoning the quest takes
    its items (the row is deleted); turning it in takes them (the quest is done).
  - The same batching window as progress applies: a kill's progress reaches the player at once
    and the store in the next periodic save, a met objective at once (R33/R37). A crash between
    saves may cost the last few collected, as it costs the last few kills today.
  - The client draws them from the quest list and progress messages it already gets; the server
    stays authoritative: a turn-in is judged on the server's progress, so a client that draws
    five hides it does not have cannot turn in.
- **Two kinds** (owner):
  - **Delivery**: the quest gives the item on accept; it is carried until the step that
    delivers it is met, then gone. Written on that step (a talk objective) as
    `delivers: <item id>`. The notice on accept: "Received: Sealed Letter."; on the delivering
    step: "Sealed Letter handed over." (Option B, carried until the turn-in, rejected: still
    holding a letter after handing it over reads wrong.)
  - **Collection**: a `monster_killed` objective that `collects: <item id>` with a **collect
    chance** (never "collect chance": a kill's loot chance, scaled by the floor factor, a blessing and
    the party bonus, none of which touch it). Each kill that matches rolls the chance **once per player credited with the kill
    who holds the quest** (party members roll apart; nobody takes another's drop; a field kill
    credits the killer alone, FS-X2F2H R30). A hit raises the objective by one; a miss counts
    nothing and says nothing. The objective's progress is the item's count, its count the
    number wanted. (Option B, always drops, rejected: it is a kill quest renamed.) In a quest
    done in order (FS-VHYYH R16) only the current step rolls.
- **Notices**: reuse the quest notice line (FS-VHYYH R57), worded for the item: a collect hit
  says "Boar Hide: 3 / 5" in place of the objective's own line; the ready line and its cue are
  unchanged. (Option B, an item flying into the bag, rejected for now: new animation work.)
- **Where they are seen**:
  - **Inventory tab** (owner chose a tab over the quest log alone): the inventory panel's bag
    gains two tabs over its grid, "Bag | Quest"; Quest swaps the 6×5 bag area for the quest
    items; the gear slots above stay. The first tabs in that panel. (Option B, a row of quest
    slots under the bag without tabs, rejected: the panel grows.)
  - One slot per quest item, stacked with "×N" like the bag's stacks; hovering shows the tip in
    the bag's style: the item's name, a line "Quest item · <quest name>", then its description.
  - They can only be looked at: no drag, no equip, no trash, no stash, no listing.
  - The quest log and tracker show the collect objective as the item ("Boar Hide 3 / 5").
- **Authoring**: a quest's items are written in its definition file under the quest
  (`quest_items`: id, name, description, icon key); a step names one with `delivers`, a kill
  objective with `collects` and `chance`. Startup validates them (non-blank name and
  description, a known icon key, ids unique within the quest, a `delivers`/`collects` naming an
  item of the same quest, a chance in (0, 1], `delivers` only on a talk objective, `collects`
  only on a kill objective) and refuses to start on a fault (FS-VHYYH R6). The golden carries
  them (R8).
- **Icons**: from the baked item icon set (design guideline: item icons are baked, `tools/bake`).
  Three new generic quest-item icons are baked in this feature: **hide**, **pouch**, **key**,
  in the existing icons' style; with the existing plain `scroll` (the letter), `gem`, `skull`
  and `generic`, a quest item picks one by key. (Option B, existing icons only, rejected: the
  hide would show as the generic sack.)
- **Demo quests** (owner):
  - Delivery: the Herbwife writes a letter for the Confessor; carry it to him (the delivering
    step), then back to the Herbwife to turn in.
  - Collection: the Ploughman wants 5 Boar Hides from the Gentle Meadows' boars, each kill a
    60% chance; it brings the place filter (FS-VHYYH R6, R11) back into use.
  Names, text, chance and amounts are drafts and tunables.

### Edge states raised

- A quest abandoned mid-way: its items are gone with it; accepting it again gives the
  delivery item again and starts the count at 0 (abandon resets progress, FS-VHYYH R20).
- A void quest (definition gone, R9): its items are not drawn.
- A kill credited to several party members: each holding the quest rolls apart.
- A miss: no notice, no progress message (nothing advanced).
- A collect objective already met takes no more rolls (progress stops at the count, R15).
- The quest tab with no quest items: says so in the grid, as the empty quest log does.
- The tab while the panel is in stash or forge mode: open question (below).

### Out of scope

- Quest items that are real items: usable, tradeable, droppable, kept in the bag.
- An item that starts a quest when picked up; items kept after the turn-in; one item shared
  by several quests; items given at a later step than accept (only accept, for now).
- Loot on the ground or a pickup gesture: a hit goes straight to the player.
- An animation of the item flying to the inventory.

### Open questions (not settled)

- Does the Quest tab show in stash and forge mode, or only the bag there?
- The tab's look: words, or the bag and a quest icon; and which tab the panel opens on (the
  last chosen, or always Bag).
- Does a collect hit play a sound, or only its line (FS-WDM0X: notices play none except the
  quest cues)?
- The exact names, descriptions and chance of the demo quests' items.
- Whether the tracker and log show the item's icon beside its count.
