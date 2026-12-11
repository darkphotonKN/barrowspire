# FS-JSMBB: Quest items

> Status: work-order · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Quests" (Quest items), `game-client/SPECIFICATION.md` "### Quests" (Quest items in the inventory) → this FS · Related ADRs: [ADR-0126](../adr/0126-quest-items-are-derived-from-quest-progress-not-items.md) (quest items are derived from quest progress, never items-service items), [ADR-0121](../adr/0121-quests-are-a-module-in-game-service-that-owns-its-own-tables.md), [ADR-0122](../adr/0122-gameplay-facts-leave-through-one-in-process-outlet-and-quests-only-subscribe.md) · Builds on: [FS-VHYYH](VHYYH-quests.md) (quest definitions R1–R9, counting R11–R16, quest steps R16, objective notes R4/R49, the golden R8, the quest log, tracker and notices R49–R57), [FS-HRH2J](HRH2J-gear-and-stats-overlay.md) (the inventory panel, its bag and item tip), [FS-VPD8Y](VPD8Y-town-stash.md) and [FS-3R0CV](3R0CV-smithy-enchanting.md) (the panel's stash and forge modes), [FS-2325V](2325V-pre-rendered-isometric-art.md) (baked item icons), [FS-WDM0X](WDM0X-interface-sound-effects.md) (notices play no sound), [FS-1819Q](1819Q-dev-gallery.md) (the dev gallery) · Vocabulary: `game-server/game-service/CONTEXT.md` "### Quests" (quest item, delivery item, collected item, collect chance, quest step, objective note), `game-client/CONTEXT.md` "## Quest terms" (quest items tab)

## Summary

A quest can have the player carry something: a letter to deliver, or hides to collect from the
boars of a field. These **quest items** are not items. They are read from the quest's own state and
progress, so they need no bag space, cannot be traded or lost, and stay with the character through
a relog or a death until the quest is turned in or abandoned. The player sees them in a Quest tab
of the inventory, beside the Bag.

## Requirements

### A. Definitions

1. A quest definition may list its **quest items**, each with an **id** (unique within the quest),
   a **name**, a **description** and an **icon** key. A quest with none lists none.
2. A quest item is either a **delivery item** or a **collected item**, by what names it:
   - an `npc_talked` objective that **delivers** it makes it a delivery item;
   - a `monster_killed` objective that **collects** it makes it a collected item, and that
     objective carries a **collect chance**, a number above 0 and at most 1.
3. A collecting objective writes no label. Its label is its item's name, everywhere a label is
   read: the golden (FS-VHYYH R8), the quest log, the tracker and the notices. *(Amends FS-VHYYH R4
   for this one case: every other objective still writes its label.)*
   It writes a **source line** (`source`) instead: one sentence saying where its item comes from,
   in the definition's own words ("Dropped by boars in the Gentle Meadows."). Every collecting
   objective has one; no other objective has one. *(Owner, 2026-12-11, at slicing: the player must
   see which monster gives the item.)*
4. Startup refuses, naming the file and the fault (FS-VHYYH R6):
   - a quest item with a blank name or description;
   - an icon key outside the quest-item icon set (R29);
   - two quest items of one quest with the same id;
   - a `delivers` or `collects` naming no quest item of the same quest;
   - `delivers` on an objective that is not `npc_talked`, or `collects` on one that is not
     `monster_killed`;
   - `chance` without `collects`, `collects` without `chance`, or a chance outside (0, 1];
   - a label written on a collecting objective;
   - a collecting objective with no source line or a blank one, or a source line on any other
     objective;
   - a quest item named by no objective, or by more than one.
5. The golden (FS-VHYYH R8) carries each quest's items (id, name, description, icon), each
   objective's `delivers` or `collects`, a collecting objective's label as its item's name and its
   source line. It does not carry the collect chance: the client never rolls.
6. A shipped quest's items are not edited, as its objectives are not (FS-VHYYH R9).

### B. Carrying (server)

7. A character **carries** a quest's items only while it holds that quest **in progress** or
   **ready to turn in**. Paying out, done, abandoned or never accepted, it carries none of them.
   Nothing is stored for a quest item: carrying is read from the quest state and progress
   (ADR-0126).
8. A **delivery item** is carried from the accept until the objective that delivers it is met.
9. A **collected item** is carried as many times as its objective's progress, from 1 up.
10. A kill that matches a collecting objective, while that objective is not met (and, in a quest
    done in order, is the current step, FS-VHYYH R16), rolls the collect chance once for each of
    the kill fact's count. Each hit raises the objective by one, to its count and no further
    (FS-VHYYH R15). A miss counts nothing and sends nothing.
11. The roll is the character's own. A kill is credited as FS-VHYYH counts it (in a run every
    delver in play, in a field the killer alone), and each credited character holding the quest
    rolls apart. No player's roll takes from another's.
12. No floor factor, blessing, party bonus or other loot modifier touches a collect chance.
13. A raise is a progress change like any other: told at once, saved with the next periodic save,
    or at once when it meets the objective (FS-VHYYH R33, R34), and kept on death (R17).
14. A turn-in is judged on the server's progress alone; the client's drawing of quest items
    never counts.

### C. The Quest tab (client)

15. The inventory panel's bag area gains two tabs above its grid, labelled with words, **Bag** and
    **Quest**, in the canvas menus' type and colours. Bag shows the bag as before. Quest shows the
    character's quest items in the same grid. The gear slots above stay on both tabs.
16. The panel opens on Bag every time.
17. The tabs show only in the plain inventory. In stash mode (FS-VPD8Y) and forge mode (FS-3R0CV)
    the panel shows the bag alone, without tabs; opening either mode while Quest is shown turns
    the panel back to Bag.
18. The Quest tab shows one slot for each quest item carried, in the quest log's order of quests
    and each quest's order of items. A collected item shows its count as the bag's stacks do,
    "×N", from 2 up.
19. Hovering a quest item shows its tip in the bag's item tip style: its name, a line
    "Quest item · <the quest's name>", then its description. A collected item's tip ends with its
    objective's source line.
20. A quest item is look-only: no drag, no double-click, no right-click or E, no equip, no trash,
    no stash, no listing. A gesture on it does nothing and sends nothing.
21. With no quest item carried, the Quest tab's grid says "You carry nothing for a quest."
22. The tab is drawn from the quest store (FS-VHYYH R58) and the golden, and redraws as they
    change, while the panel is open.

### D. Notices, log and tracker (client)

23. On the answer to the player's own accept of a quest with a delivery item, a quest notice line
    (FS-VHYYH R57) says "Received: <item name>." A quest list sent at a seat or a reconnect says
    nothing of items.
24. When a collecting objective advances, its notice line reads "<item name>: n / count", as any
    objective's line reads with its label. A hit that makes the quest ready says the ready line as
    FS-VHYYH R57 does, worded with the item's name.
25. When an objective that delivers an item is met, its line reads "<item name> handed over." When
    that makes the quest ready, the ready line reads "<item name> handed over. <quest name> is ready
    to turn in."
26. Quest item notices play no sound (FS-WDM0X); the quest ready cue plays as it always does.
27. The quest log and the tracker show a collecting objective as its item's name and progress,
    "Boar Hide 3 / 5", in text alone, with no icon.
    The quest log shows the source line under that objective, in smaller type, while the
    objective is not met. The tracker shows no source line.

### E. Icons and the gallery

28. Three new plain item icons are baked from models in the bake tool's item models, in the
    existing plain icons' style: **hide**, **pouch** and **key**.
29. The quest-item icon set is `scroll`, `gem`, `skull`, `generic`, `hide`, `pouch` and `key`. The
    server validates against it, and a client test holds every quest item's icon to the baked set.
30. The dev gallery's item icons family shows the three new icons (FS-1819Q). Its Quests section
    shows the Quest tab with sample quest items: one delivery item, one collected item stacked, and
    the empty tab.

### F. The demo quests

31. A delivery quest: the Herbwife gives a sealed letter for the Confessor. Its steps, in order:
    carry the letter to the Confessor (the step that delivers it), then return to the Herbwife, who
    turns it in. Its item: Sealed Letter, icon `scroll`. Gold. It has an in-progress line and an
    objective note for each step.
32. A collection quest: the Ploughman wants 5 Boar Hides from the Gentle Meadows' boars, collect
    chance 0.6, only boars killed in the Gentle Meadows (FS-VHYYH R6, R11). Its item: Boar Hide,
    icon `hide`, source line "Dropped by boars in the Gentle Meadows." Gold. Its description ends
    with a "Where:" line.
33. Names, text, chance and amounts of R31 and R32 are drafts and tunables.

## User Stories

1. As a player, I want a letter I am asked to carry to be on me the moment I accept, so that the
   quest feels like something I hold.
2. As a player, I want the letter gone once I hand it over, so that I do not carry what I have
   delivered.
3. As a player, I want boar hides to come from the boars I kill, so that collecting feels like
   hunting.
4. As a player, I want some boars to give no hide, so that collecting is not just counting kills.
5. As a player in a party, I want my own chance at every hide, so that my party members never take
   my drops.
6. As a player, I want my collected hides kept when I log out or die in the Spire, so that I never
   collect twice.
7. As a player, I want a quest's items gone when I abandon it, so that I am not left carrying
   things for nothing.
8. As a player, I want a quest's items gone when I turn it in, so that the Quest tab shows only
   what is still owed.
9. As a player, I want a Quest tab in my inventory, so that I can see everything I carry for
   quests in one place.
10. As a player, I want the inventory to open on my bag, so that the tab never hides my gear.
11. As a player, I want hovering a quest item to say what it is and which quest it is for, so that
    I know why I have it.
12. As a player, I want collected items stacked with their count, so that the tab stays short.
13. As a player, I want quest items to need no bag space, so that a quest never fails on a full
    bag.
14. As a player, I want a line on screen when I receive, collect or hand over a quest item, so that
    I notice without opening anything.
15. As a player, I want no sound for each hide, so that a hunt is not a stream of chimes.
16. As a player, I want the tracker to say "Boar Hide 3 / 5", so that I see what I am collecting,
    not how many I killed.
17. As a player, I want the quest log and the item's tip to say which monster gives it, so
    that I know where to hunt.
18. As a player, I want the Quest tab out of the way at the stash and the forge, so that those
    screens stay about my real items.
19. As a player, I want an empty Quest tab to say so, so that I know nothing is missing.
20. As a player, I want a quest item I cannot use to do nothing when I click or drag it, so that I
    cannot lose it by mistake.
21. As a quest designer, I want to give a quest items in its definition file, with a name, a
    description and an icon, so that I write them where I write the rest of the quest.
22. As a quest designer, I want to set a collect chance per objective, so that I can tune how long
    a hunt takes.
23. As a quest designer, I want startup to refuse a quest item no objective uses, or an objective
    naming an item that does not exist, so that a typo never reaches a player.
24. As a quest designer, I want the collecting objective to take its item's name, so that I write
    the name once.
25. As a quest designer, I want a few icons ready for common quest items, so that I can write a
    quest without new art.
26. As an operator, I want quest items to change nothing in items-service, the marketplace or the
    stash, so that no loophole opens there.
27. As an operator, I want a turn-in judged on the server's progress alone, so that a changed client
    cannot turn in hides it never collected.
28. As a developer, I want the collect roll's random source injectable, so that its tests are
    certain.
29. As the owner, I want a delivery quest and a collection quest to try, so that I can see both
    kinds work in the game.

## Acceptance Criteria

### Definitions

- [ ] A definition with quest items, a delivering talk objective and a collecting kill objective
      with a chance loads; the golden carries the items, `delivers`/`collects`, and the collecting
      objective's label as its item's name, and no chance.
- [ ] Each fault in R4 stops startup with the file and the fault named.

### Carrying

- [ ] Accepting a quest with a delivery item: the item is carried; once the delivering objective
      is met, it is not.
- [ ] A matching kill with the roll forced to hit raises the collecting objective by one and sends
      its progress; forced to miss, nothing moves and nothing is sent.
- [ ] A kill fact of count 3 rolls three times.
- [ ] A met collecting objective takes no roll; in a quest done in order, a collecting objective
      that is not the current step takes no roll.
- [ ] Two party members holding the quest are each rolled for on one run kill; a field kill rolls
      for the killer alone.
- [ ] A kill matching the collecting objective in another place (a boar on the Wayfarers' Road)
      rolls nothing.
- [ ] Carried items survive a relog and a death in a run; abandoning removes them, and accepting
      again starts the count at 0 with the delivery item carried again; a turn-in removes them.
- [ ] A turn-in with fewer hides than the count is refused, whatever the client draws.

### Client

- [ ] The plain inventory shows Bag and Quest tabs and opens on Bag; stash and forge modes show no
      tabs; opening either mode from Quest turns the panel back to Bag.
- [ ] The Quest tab shows one slot per carried item, "×N" from 2, in the log's order; it redraws as
      progress arrives while open.
- [ ] Hovering shows name, "Quest item · <quest>", description, in the bag's tip style; a
      collected item's tip ends with its source line.
- [ ] Drag, double-click, right-click and E on a quest item do nothing and send nothing.
- [ ] The empty Quest tab says "You carry nothing for a quest."
- [ ] Notices: "Received: Sealed Letter." on the player's own accept, not at a seat; "Boar Hide:
      3 / 5" on a hit; "Sealed Letter handed over." on delivery, joined with the ready line when
      it makes the quest ready; none plays a sound but the ready cue.
- [ ] The log and tracker show "Boar Hide 3 / 5" in text; the log shows the source line under it
      until it is met, the tracker never.

### Icons, gallery, demo quests

- [ ] `hide`, `pouch` and `key` are baked and listed with the plain icons; the gallery's item
      icons family shows them; the Quests section shows the Quest tab (delivery item, stacked
      collected item, empty).
- [ ] The two demo quests load and can be played through: the letter carried to the Confessor and
      turned in at the Herbwife; 5 hides from Gentle Meadows boars turned in at the Ploughman.
- [ ] Owner browser check of the tab, tips, notices and both demo quests.

## Edge States

- **Abandon:** the quest's row is gone, so are its items. Accepting again starts every objective at
  0 and carries the delivery item again (FS-VHYYH R20, R22).
- **Void quest** (definition gone, FS-VHYYH R9): its items are not drawn and nothing rolls for it.
- **Several quests collecting from one kill:** each collecting objective rolls apart.
- **One quest, two collecting objectives matching one kill:** each rolls, unless the quest is done
  in order, where only the current step can.
- **A party kill in a run:** every delver in play holding the quest rolls; one not holding it, or
  dead and out of play, does not.
- **A kill in the moment of a turn-in:** the quest is no longer in progress once it is ready, so a
  met collecting objective takes no roll; a turn-in already paying out carries no items.
- **A crash between saves:** the last few hides since the last periodic save may be lost, as kills
  are today (FS-VHYYH R34). An objective met was saved at once.
- **The panel open while a hide arrives:** the Quest tab redraws; the Bag tab is untouched.
- **Accept answered while the arrival card is up:** the "Received" line waits with the other quest
  notices (FS-VHYYH R57).
- **A quest list at a seat, or after a reconnect:** draws the items carried, with no "Received" line.
- **A collected item of count 1:** shown with no "×1".
- **An unknown icon key in the golden** (a client older than the server): drawn as `generic`.

## Out of Scope

- Quest items that are real items: usable, tradeable, stashable, droppable, kept in the bag
  (ADR-0126).
- An item that starts a quest when picked up; items kept after the turn-in; one item shared by
  several quests; an item given at a later step than the accept.
- Loot on the ground or a pickup gesture: a hit goes straight to the character.
- A sound for a quest item, an item flying to the inventory, an icon beside a count in the log or
  tracker.
- The Quest tab in stash or forge mode; remembering the last tab chosen.
- Collect chance scaled by any loot modifier.
- Quest-item icons beyond the seven of R29; art made for one quest's item.
