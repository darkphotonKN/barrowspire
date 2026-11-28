# FS-3R0CV: Enchanting at the smithy

> Status: draft · SPECIFICATION.md: `game-client/SPECIFICATION.md` "### Hub" (enchanting at the smithy) → this FS · Related: [FS-B0H2D](B0H2D-enterable-town-buildings-and-the-inn.md) (the smithy and its smith at the forge), [FS-T60CR](T60CR-run-currencies.md) (diamonds, the currency it will spend), [FS-HRH2J](HRH2J-gear-and-stats-overlay.md) (the bag the item comes from)

## Scoping notes (raw)

Residue from the 2026-11-29 scope-it session. Kranti: "what it's used for is straightforward,
enchant item at the blacksmith, but we only make the menu, with a slot to put the item. Haven't
decided how enchanting would work yet, so leave that till later."

### Decisions

- **Talking to the smith** in the smithy (FS-B0H2D) opens an enchanting panel.
- **This pass is the panel only**: one item slot to place an item from the bag or stash, and the
  enchant action shown but not usable yet (copy in the barrow-delve voice, e.g. "The forge is not
  yet hot"). No server work, no rules.
- Diamonds (FS-T60CR) will be the price. Showing the player's diamond count in the panel is a
  natural fit once T60CR's balances read.

### Open questions (deliberately deferred)

- How enchanting works: what it does to an item, what it costs, whether it can fail, limits per
  item.
- Which items can be enchanted (worn relics, stash only, any rarity?).
- Whether the slot comes from the bag, the stash or both.

### Lane

Client only this pass (agent lane). The rules, when decided, will be server work.
