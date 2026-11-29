# FS-3R0CV: Enchanting at the smithy

> Status: work-order · SPECIFICATION.md: `game-client/SPECIFICATION.md` "### Hub" (enchanting at the smithy) → this FS · Related ADRs: [ADR-0013](../adr/0013-client-styling-is-token-only-and-the-fence-must-be-watched-to-fail.md) (token-only colour), [ADR-0025](../adr/0025-the-web-ui-and-the-game-canvas-have-separate-palettes.md) / [ADR-0087](../adr/0087-the-web-ui-palette-is-barrow-vellum-and-the-canvas-menus-keep-bone-and-soot.md) (the gear overlay is canvas: `palette`, never the web palette) · Builds on: [FS-B0H2D](B0H2D-enterable-town-buildings-and-the-inn.md) (the smithy, the Smith at his forge, his telling R27, the nearest NPC answers R28), [FS-HRH2J](HRH2J-gear-and-stats-overlay.md) (the gear overlay: bag grid R14, item tip R15, the right-click / `E` gesture R16–R17, `E` is the overlay's R10), [FS-VPD8Y](VPD8Y-town-stash.md) (stash mode: the left panel given over to a town fixture, R35–R37, and its § Change holding the walk keys, S6), [FS-NSV3D](NSV3D-solo-delve-entry.md) / [FS-29KSH](29KSH-hub-world-and-delve-entry.md) (a dialogue choice that does something, `act`) · Related, out of scope: [FS-T60CR](T60CR-run-currencies.md) (diamonds, the price enchanting will one day charge) · Vocabulary: [`game-client/CONTEXT.md`](../../game-client/CONTEXT.md) *Enchanting panel*, *Inventory*, *Character panel*, *stash mode*, *smith*

> Promoted `--from-thread` on 2026-11-29 from the 2026-11-29 scope-it session's raw notes and the
> approved slow-crawl-rewards charter. **(owner)** marks Kranti's words in the notes; **(charter
> default)** a default approved under that charter, with its reason; **(v1 pick)** what neither
> settled and this promotion took as the smaller v1. Code citations are against the working tree at
> `39f8cc9f`. Checked `docs/adr/`: nothing constrains this, and nothing here is architectural (no
> server change, no message, no endpoint).

## Summary

The Smith in the smithy now has something to offer. His card gains a choice that opens the
**enchanting panel**: the gear overlay with the forge in its left panel, the way the stash chest
opens it with the stash there. The forge holds one item slot, the anvil, and an Enchant action
that is shown but cannot be used yet: "The forge is not yet hot." The player can lay a gear item
from the bag on the anvil and take it back. Nothing is sent to any server and nothing about the
item changes: how enchanting works is decided later **(owner)**.

**Lane:** client only, agent lane **(owner)**. No server, contract or schema change. The rules,
when decided, are server work under a later FS.

## Requirements

### A. Talking to the smith

1. **The Smith's card offers the forge.** Talking to the Smith (FS-B0H2D R16–R18, the fixed
   resident the server names `Smith`, `hub_map.go` `hubFixedResidents`) opens his telling as
   today (FS-B0H2D R27: the same three passages, *Go on* and *Farewell*), and every passage's
   choice row begins with an actionable **Show me the forge**. Picking it closes the card and
   opens the enchanting panel (R4). **(v1 pick: a choice on his card, not E opening the panel
   outright as the stash chest does: his telling, which FS-B0H2D shipped, stays reachable, and the
   dialogue already has the shape for it: "adding a choice is adding to this table", `HubScene.ts`
   `NPC_DIALOGUE`.)**
2. **Keyed by his name, client-side.** The Smith is an ambient resident (`function` is `""` on
   the wire), so the offer is keyed by the name the server gives him, as his lines already are
   (`src/scenes/townLines.ts`, `TOWN_LINES`). Nothing is added to `NPCState` and the server is
   not touched **(owner: client only)**. A resident with no offer keeps exactly today's card.
3. **The keys keep their meaning.** `E` and `Enter` confirm the first actionable choice, which on
   the Smith's card is now *Show me the forge*; *Go on* turns the page by its pointer press; `Esc`
   dismisses (`HubScene.openDialogue`'s rule, unchanged). The pick plays its register's sound as
   every pick does, and the panel opening adds no second sound **(v1 pick: one press, one sound,
   as the stash chest's open, FS-WDM0X S2 as amended)**.

### B. The enchanting panel

4. **Forge mode in the gear overlay.** The panel is the gear overlay (`src/ui/GearOverlay.ts`)
   opened in a **forge mode**, modelled on stash mode: the inventory (gear slots, bag, purse line)
   on the right as always, and the left panel titled **FORGE** holding the anvil (R6) and the
   Enchant action (R7). It opens only from closed, as `openStash` does; the character panel is
   refused while it is open (FS-HRH2J § Change C9, as for the stash). **(charter default: reuse
   the existing panel chrome; Bounds "Light visuals": no new art.)**
5. **It loads as any open does.** Opening it loads the owned items and the loadout from REST and
   reads the purse, through the hub's gear (`src/ui/HubGear.ts`, as `openStash`); the stash is
   not drawn. While the load is in flight the loading line holds every press, as today.
6. **The anvil.** The left panel shows one item well, drawn with the bag's own well, icon and
   rarity drawing (no new art), with a short line under it: **Lay an item on the anvil.** while
   empty, the item's name in its rarity colour while one is laid. Hovering a laid item shows its
   item tip (FS-HRH2J R15).
7. **The Enchant action, not yet usable.** Under the anvil, an **Enchant** button drawn in the
   overlay's existing button chrome in its disabled state, and under it the line **The forge is
   not yet hot.** **(charter default: that copy.)** Pressing it does nothing: no sound, no notice,
   nothing sent. It reads the same with the anvil empty or full.
8. **No diamond count.** The panel shows no diamonds and no price. **(charter default: no diamond
   count in v1; T60CR's balances are not read here.)**
9. **The hint line.** In forge mode the overlay's hint reads
   `Right-click or E: lay it on the anvil, or take it back  //  Shift: compare  //  Ctrl+Alt+click: link in chat  //  I, B or Esc: close`.
   Copy is the barrow-delve voice for the panel, plain words for refusals (R12), per
   `game-client/CLAUDE.md` Wording.

### C. Laying an item on the anvil

10. **Bag gear only.** **(charter default: the slot takes bag gear only.)** Right-click or `E` on
    a bag item that is gear (weapon, armour or ring, `getItemType`) and `AVAILABLE` lays it on the
    anvil. "Gear" excludes consumables (potions, antidotes): they are not something a smith works
    **(v1 pick: the reading of "gear")**. The stash is not offered (it is not drawn in forge mode),
    and a worn item is not laid straight from its slot (R11).
11. **Worn gear still comes off.** Right-click or `E` on a worn slot in forge mode takes the item
    off to the bag, exactly as in the plain overlay and in stash mode (FS-HRH2J R17; one
    `updateLoadout`, its busy line, its refusal path). The player then lays it from the bag.
12. **What is refused, in plain words.** Nothing is laid and the hub's notice says why:
    - a consumable: **Only gear can go on the anvil.**
    - an item that is not `AVAILABLE`: the existing words for its standing (`IN_RUN_NOTICE`,
      `LISTED_NOTICE`, and the settling notice), as a move of it is refused today.
    An item above the character's level is not refused: laying it is not wearing it.
13. **Laying is client-side only.** Laying or taking back sends nothing and changes nothing on
    the item: it stays in the bag on every server. In the bag, the laid item keeps its cell and is
    drawn at `UNAVAILABLE_ALPHA`, so the bag count and order never change **(v1 pick: the item
    does not leave the bag, so the bag never shows a count the server does not hold)**.
14. **One slot.** Laying an item while another is on the anvil takes the first back to plain in
    the bag and lays the new one.
15. **Taking it back.** Right-click or `E` on the anvil, or on the faint bag cell of the laid
    item, takes it back: the anvil empties and the bag cell is drawn as normal again.
16. **Closing empties the anvil.** Closing the overlay (`I`, `B`, `Esc`, the corner icon) ends
    forge mode and the anvil empties; nothing is remembered between opens. The next `I` or `B`
    opens the plain overlay.

### D. While the panel is open

17. **The player is held still.** While forge mode is open the walk keys are the overlay's, as
    while the stash is open (FS-VPD8Y § Change S6): the town's hold reads forge mode as it reads
    stash mode.
18. **Shift-compare and links work on the bag as today.** Shift compares a hovered bag item
    against what is worn; a link press on a bag item or a worn slot links it in chat. A link
    press on the anvil does nothing **(v1 pick)**.
19. **A reload keeps a laid item if it is still there.** When a load answers (the open's, or the
    reload after a refused change), the laid item stays laid if an `AVAILABLE` gear item with its
    id is still in the bag; otherwise the anvil empties silently.

## User Stories

1. As a player in the smithy, I want the Smith to offer me his forge, so that the smithy is a
   place I go for a reason.
2. As a player, I want the Smith's old lines still to be there when I talk to him, so that the
   town folk keep their voices.
3. As a player, I want `E` on his card to take me to the forge, so that the common case is one
   key.
4. As a player, I want the forge to open beside my inventory, so that I can see what I carry
   while I choose.
5. As a player who knows the stash chest, I want the forge to behave the same way, so that I
   already know how to use it.
6. As a player, I want right-click or `E` on a bag item to lay it on the anvil, so that it is the
   same gesture as equipping.
7. As a player, I want the item on the anvil to show its icon, name and tip, so that I know what I
   picked.
8. As a player, I want the laid item to stay faint in my bag, so that I can see where it came
   from and that it has not gone anywhere.
9. As a player, I want to take the item back from the anvil or from its faint bag cell, so that I
   can change my mind either way.
10. As a player, I want laying a second item to swap out the first, so that one slot never asks me
    to clear it by hand.
11. As a player, I want to be told plainly when an item cannot go on the anvil, so that I am not
    left guessing why nothing happened.
12. As a player wearing the piece I want to work on, I want to take it off in the panel and then
    lay it, so that I do not have to close the forge first.
13. As a player, I want the Enchant action to be visible but plainly not ready, so that I know
    enchanting is coming without thinking the game is broken.
14. As a player, I want the forge's words to sound like the barrow, so that it fits the town.
15. As a player, I want closing the panel to leave my gear exactly as it was, so that trying the
    forge costs me nothing.
16. As a player, I want to stand still while the forge is open, so that my keys do not walk me
    away mid-choice.
17. As a player, I want my character panel to stay shut while the forge holds the left side, so
    that the two never overlap.
18. As a player in a busy room, I want the Smith to answer when I am nearest him, so that I reach
    the forge and not a patron.
19. As the owner, I want the panel built before the rules, so that the rules can be designed
    against something real.
20. As the owner, I want no server change in this pass, so that enchanting's rules stay mine to
    decide.

## Acceptance Criteria

- [ ] Talking to the Smith shows his three passages unchanged, each with **Show me the forge**
      first in its choices; no other resident's card changes. (R1–R2)
- [ ] `E` or `Enter` on his card opens the enchanting panel; *Go on* still turns the page; `Esc`
      dismisses. (R3)
- [ ] Opening the panel from his card plays the pick's sound and no second open sound. (R3)
- [ ] The panel is the gear overlay with the inventory on the right and a left panel titled
      FORGE holding one well, its line, a disabled Enchant button and "The forge is not yet hot."
      (R4, R6, R7)
- [ ] The panel opens only from closed; `C` is refused while it is open. (R4)
- [ ] Opening it loads items, loadout and purse as the stash's open does; the stash is not drawn.
      (R5)
- [ ] Pressing Enchant does nothing: no request, no sound, no notice. (R7)
- [ ] No diamond count or price is shown. (R8)
- [ ] The forge-mode hint reads as R9 says. (R9)
- [ ] Right-click or `E` on an `AVAILABLE` weapon, armour or ring in the bag lays it on the anvil:
      the well shows its icon, its name in rarity colour, its tip on hover; its bag cell stays in
      place drawn at `UNAVAILABLE_ALPHA`. (R6, R10, R13)
- [ ] A consumable is refused with "Only gear can go on the anvil."; a non-`AVAILABLE` item with
      its standing's existing words; nothing is laid. (R12)
- [ ] An item above the character's level can be laid. (R12)
- [ ] Laying, swapping and taking back send no request (no REST call, no socket message). (R13)
- [ ] Laying a second item returns the first to plain and lays the second. (R14)
- [ ] Right-click or `E` on the anvil or the laid item's bag cell takes it back. (R15)
- [ ] Right-click or `E` on a worn slot in forge mode takes it off to the bag, as in stash mode.
      (R11)
- [ ] Closing the overlay empties the anvil and ends forge mode; the next `I`/`B` opens the plain
      overlay. (R16)
- [ ] The walk keys do not move the player while the panel is open. (R17)
- [ ] After a load answers, a laid item still in the bag stays laid; one gone from it empties the
      anvil without a notice. (R19)
- [ ] No server file, `.proto`, `openapi.yaml` or `src/api/generated/` file changes; no new
      sprite sheet or baked art. (Lane, R4)

## Edge States

- **The panel is opened while the first load is in flight.** The loading line holds every press,
  laying included (R5); the anvil is empty until the bag arrives.
- **The load fails.** The overlay's existing failure line shows; the anvil stays empty and nothing
  can be laid until a reopen loads.
- **A take-off is in flight when the player tries to lay.** The busy line holds the press, as it
  holds every change (FS-HRH2J R42).
- **A take-off into a full bag.** Refused by the existing bag-full rule (FS-VPD8Y R29); nothing to
  lay.
- **The laid item becomes listed or goes into a delve elsewhere** (another tab, the web Bazaar)
  while the panel is open. The client does not know until a load; the next load empties the anvil
  (R19). Nothing is sent, so nothing can go wrong on a server.
- **The bag holds no gear.** The anvil stays empty with its line; every press on a consumable says
  why (R12).
- **The player is in the queue, or a party invite arrives.** As for the stash: the overlay is open
  and the town's existing rules for an open overlay apply; nothing new.
- **The Smith is out of reach, or not broadcast yet.** There is no card to pick from, so no
  forge; the panel has no other way in **(v1 pick: no hotkey, no map mark)**.
- **Another player stands at the same forge.** Each player's panel is their own and client-side;
  nothing is shared or locked.
- **Leaving the hub with it open** (a delve begins). The overlay closes with the town as today,
  and the anvil empties (R16).

## Out of Scope

- **How enchanting works** **(owner, charter Out)**: what it does to an item, what it costs, whether
  it can fail, limits per item, and the server work that will carry it.
- Which items may be enchanted beyond this pass's "bag gear" slot rule, and enchanting from the
  stash or straight from a worn slot.
- Showing diamonds or any price in the panel (charter default: no diamond count in v1).
- A function marker or town-map mark for the Smith: he stays an ambient resident on the wire, and
  a function would be a server change.
- Any new art: no anvil sprite, no forge glow in the panel, no new sounds.
- Remembering a laid item between opens or sessions.
- Fulgurite's use (charter Out).
