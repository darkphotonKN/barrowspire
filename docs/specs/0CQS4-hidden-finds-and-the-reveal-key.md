# FS-0CQS4: Hidden finds and the reveal key

> Status: draft · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Delve layout" (hidden caches · wall clues · secret shortcuts between rooms); `game-client/SPECIFICATION.md` "### Escape run" (hold to outline interactables · hidden caches, wall clues and shortcuts) → this FS · Related: [FS-5FZ4J](5FZ4J-sealed-floors.md) (secret doors, the detection radius and the timed search this reuses), [FS-X2CMM](X2CMM-class-books.md) (Witchlight, Tracker's Eye, the hound's bay), [FS-9TR4A](9TR4A-challenge-rooms.md) (a clue pointing at the reliquary's key), [FS-KX24C](KX24C-scarce-plunder.md), [FS-T60CR](T60CR-run-currencies.md) (what a cache holds) · Related ADRs: [ADR-0063](../adr/0063-fog-of-war-is-client-presentation-shared-by-the-party.md), [ADR-0092](../adr/0092-a-floors-way-up-never-needs-a-class-a-book-page-or-a-second-delver.md)

## Scoping notes (raw)

Residue from the 2026-11-29 scope-it session. Kranti: "stuff to find and things to click on
different walls and figure things out ... hints or tips ... hold a button to see those highlights,
kind of like how Baldur's Gate and certain RPGs do it ... maybe tied to certain classes' abilities,
like the ranger and the mercenary that can actually detect them ... not all of the new features,
just one ... finding a little bit of hidden gold there, maybe, find a shortcut here."

### What today does

- No hold-to-highlight key exists. Run keys: WASD, Tab (spectate), E, M, the potion key, K. The
  only highlight is a fixed faint amber light under chests and switches (`worldTheme.ts:54-58`).
- Secret doors are detected by proximity (body centre within 160 px), then a 2 s timed search opens
  them. Undetected traps and doors are never sent. Witchlight, Tracker's Eye and the Cutthroats'
  tip reveal; the hound bays but reveals nothing.

### Decisions

- **The reveal key is for everyone and client-only** (recommended, accepted). Hold a key to outline
  every interactable in view: coffers, levers, doors, corpses with plunder, NPCs, detected secrets.
  It draws only what the client already has, so no server change and no new information leaks.
- **Hidden caches: the one class-sensed find.** A loose stone or a hollow in a wall that hides a
  little gold, now and then a potion, rarely a diamond (FS-T60CR, FS-KX24C). Detected like a trap:
  never sent until detected. **Archers and mercenaries sense caches from about 5 cells**, everyone
  else from 1 cell. A sensed cache shows under the reveal key. A passive class trait, not a page
  (the mercenary has no detect page).
- **Wall clues.** Scratched marks or a carved hint on a wall that point towards something hidden on
  the floor: a hidden room, a cache, the reliquary's key. Found by everyone through the usual
  proximity and read on interact (lore-line style).
- **Secret shortcuts.** A cracked wall between two rooms that are far apart by corridor. Found and
  searched like a secret door (FS-5FZ4J's 2 s search); once open, a passage for everyone and on the
  minimap. Never on the way up's only path (ADR-0092 untouched, the shortcut only saves walking).

### Alternatives considered

- **The key only for archers and mercenaries.** Rejected: everyone gets the convenience; the
  classes get the range.
- **Every new find class-sensed.** Rejected by Kranti ("not all of the new features, just one").

### Edge cases raised

- A party: a cache sensed by the archer is detected for the party, as secret doors are.
- Witchlight and Tracker's Eye also reveal caches in their radius (lean: yes, they reveal
  "hidden things").
- The hound bays at caches too? (lean: yes, a hint only).
- A cache that's emptied stays as a looted hollow, not re-lootable.
- The key's outline and fog of war: only what is in view (ADR-0063 regions).

### Open questions

- Which key (hold Alt? hold V?) and its rebinding.
- Cache count per floor; clue count per floor; shortcut odds.
- Sensing radius (5 cells as the starting value).
- Does a clue need a matching target on the floor, or can it be pure lore?

### Lane

Caches, clues, shortcuts and sensing are game-service (Kranti's lane); the reveal key and all looks
are the client (agent lane).
