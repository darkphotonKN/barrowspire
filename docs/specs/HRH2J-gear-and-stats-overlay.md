# FS-HRH2J: Gear, bag and stats overlay

> Status: shipped · SPECIFICATION.md: `game-client/SPECIFICATION.md` "### Character" (gear and bag overlay · character stats overlay), "### Hub" (supersedes "Loadout access from the hub" → FS-29KSH); `game-server/game-service/SPECIFICATION.md` "### Gameplay actions" (bag capacity limit) → this FS · Related ADRs: [ADR-0015](../adr/0015-hub-and-runs-share-one-process-and-one-connection.md) (one connection across hub and run), [ADR-0021](../adr/0021-characters-are-authored-in-code-not-sourced.md) (art built in code), [ADR-0025](../adr/0025-the-web-ui-and-the-game-canvas-have-separate-palettes.md) (canvas palette), [ADR-0030](../adr/0030-ability-aiming-is-client-presentation-the-server-holds-resolved-casts.md) (Shadow Shot hold is client presentation) · Builds on: [FS-X2F2H](X2F2H-field-worlds-and-gentle-meadows.md) R56 (one equip HUD every world with a body shares), [FS-BDA7X](BDA7X-character-leveling.md) R42–45 (level, XP and "Requires level N" on the wire and in views), [FS-8AY7S](8AY7S-class-resources-and-combat-hud.md) R17 (class resource on `current_player`), [FS-4R9M9](4R9M9-item-levels-affixes-and-uniques.md) R42, R54, R59 (equip swap rule, item stats, item lines), [FS-JTNPR](JTNPR-shadow-shot.md) R15–16 (opening a panel ends a hold) · Supersedes in part: [FS-29KSH](29KSH-hub-world-and-delve-entry.md) (the storekeeper opening the loadout; FS-29KSH is not edited) · Related, out of scope: [FS-VPD8Y](VPD8Y-town-stash.md) (town stash) · Vocabulary: [`game-service/CONTEXT.md`](../../game-server/game-service/CONTEXT.md) "Carried items" (*bag*, *bag capacity*, *worn gear*, added by this FS), "NPCs" (*storekeeper NPC* corrected); [`game-client/CONTEXT.md`](../../game-client/CONTEXT.md) (*container view* is not the bag)

> **Decision provenance.** The thread is the 2026-10-30 `/scope-it` notes (no challenge-me pass;
> the user asked for simple and cheap) plus the approved /charter defaults. Every default is
> marked **(charter default)** with its reason. Where neither settled a point, the smaller v1 was
> taken and marked **(v1 pick)**; those are listed as escalation candidates in the charter report.

## Summary

Gear and the bag move off the full-screen black LoadoutScene and into a Path of Exile / Diablo
style overlay drawn over the live game: a gear-and-bag panel on the right edge, a stats panel on
the left, the world still visible and still running between them. `I` or `B` opens it anywhere a
player has a body: the hub, a run and a field world. No NPC gate. The bag gets a hard limit of 30
items, enforced by game-service in runs and field worlds, so the grid's 30 cells are the bag.

**Lane:** the bag-capacity guard in game-service is built by an agent for this FS **(charter
default: small and testable; no human-lane split)**. Everything else is game-client.

## Requirements

### A. The overlay (game-client)

1. **One overlay, two panels.** A right panel (gear slots on top, bag grid below) and a left
   panel (stats). Both open and close together; neither is shown alone.
2. **Layout.** Each panel is anchored to its side edge of the screen and may touch it. Each panel
   is about 95% of the screen's height with a small gap at the top (not flush). Each reaches
   toward the centre but leaves a clear band of 20–30% of the screen's width in the middle, so
   the player's body and the world stay visible. Small corner radius. The two panels mirror each
   other in size and position. The overlay scales with the canvas size it is opened at; a resize
   while open re-lays it out.
3. **Look.** World panels per `game-client/docs/design-guideline.md` "UI Chrome": dark vellum and
   carved stone, 1px brass borders, the game palette (not the menus' Bone & Soot), smooth fills.
   Rarity is shown by the guideline's rarity edge. Item icons are the baked item icons with the
   generic fallback (`src/render/art/itemIcons.ts`); any new art is built in code, no stock assets
   **(charter default)**. The overlay draws above the run's HUD (resource bars, ability card,
   progress HUD) and covers it where they overlap.
4. **Open and close keys.** `I` and `B` both toggle the overlay: either opens it, either closes
   it. `ESC` closes it. Where `Q` closes the equip panel today (run, field world) it still closes
   the overlay **(v1 pick: keep the existing binding rather than remove it)**.
5. **ESC precedence.** One ESC press closes exactly one thing, in this order: an open hub dialogue
   (unchanged), then the overlay, then the world's ESC menu opens. In a run, ESC with the overlay
   open closes the overlay and does not open the run's ESC menu **(charter default)**.
6. **While the ESC menu or a hub dialogue is open, `I` and `B` do nothing** (the menu and the
   dialogue already own the keyboard, FS-9K8EZ R5, FS-G4VMQ R5). **(v1 pick.)**
7. **The game keeps running while the overlay is open (charter default: multiplayer, no
   pause).** WASD still moves the body in the hub, the run and a field world; monsters, other
   players and the tick go on. Nothing is sent to pause or slow anything.
8. **Pointer over a panel is the overlay's (charter default).** A press, click or right-press
   whose point lies over either panel never sends an attack, never casts the class ability and
   never starts or feeds a Shadow Shot hold. A press in the clear middle band behaves as it does
   with the overlay closed (left-click attack, right-click ability). This replaces today's rule
   that any click while the equip panel is open is swallowed.
9. **Opening the overlay ends a Shadow Shot hold** (FS-JTNPR R15, unchanged).
10. **`E` while the overlay is open is the overlay's**, as it is for the equip panel today: it
    equips or unequips the hovered item and reaches for nothing in the world (no door, chest,
    pile or NPC). With nothing hovered it does nothing. **(v1 pick: keep the existing ownership
    rather than fall through to world interaction.)**
11. **The controls help (H, run) lists `I / B` for the overlay** in place of `I` "Equipment".
12. **One implementation for every world.** The hub, the run (`BarrowspireScene`) and the field
    world (`FieldScene`) compose the same overlay; the run and field keep feeding it through
    `EquipmentHud` (FS-X2F2H R56). The hub feeds it from REST (§E). No world copies it.

### B. The gear and bag panel (right)

13. **Gear slots.** The ten slots the equip panel has today: weapon, head, body, hands, feet,
    ring 1, ring 2, consumable 1–3. An empty slot shows its label; a worn slot shows the item's
    icon and rarity edge.
14. **Bag grid: 6 columns × 5 rows = 30 cells.** The grid's cell count **is** bag capacity
    (game-service `BagCapacity`). Items fill cells in bag order, left to right, top to bottom;
    empty cells are drawn as empty wells. A count reads `N / 30`.
15. **Hover shows the item tip** (`src/ui/itemTip.ts`: name, rarity, stats, affixes, unique
    effect, "Requires level N") for a bag cell or a worn slot.
16. **Equip: hover a bag item and right-click, or hover it and press `E`.** Both work. The item
    goes into its slot. If the slot it goes to already holds an item, that item swaps out to the
    **end** of the bag. Which slot it goes to follows the server's rule (first empty slot the item
    fits, else the first of its slots; FS-4R9M9 R42).
17. **Unequip: hover a worn slot and right-click, or press `E`.** The item goes to the end of the
    bag.
18. **No drag, no sort, no manual arrangement.** New items always append to the end. Left-click
    on an item does nothing in v1. Drag is parked, not rejected.
19. **Items above the character's level** stay dimmed with "Requires level N" (FS-BDA7X R45,
    unchanged). The run's server refusal (`ErrBelowRequiredLevel` and its message) stays the
    gate.
20. **Full bag, unequip (run and field).** With 30 items in the bag, unequip is not sent: a "Your
    bag is full." toast shows and the item stays worn **(charter default: client-side pre-check,
    the server refusal stays authoritative)**. An equip that swaps is net-zero and is allowed at
    full; an equip into an empty slot frees a cell.
21. **Full bag, pickup (run and field).** With 30 items in the bag (counting items taken and still
    pending, `EquipmentHud` `PENDING_MS`), taking an item from a container view (click or `F`) or
    a field pile is not sent: the "Your bag is full." toast shows and the item stays where it lies
    **(charter default)**. This holds whether or not the overlay is open.
22. **The toast** uses each world's existing passing-notice (run `showNotification` in the refused
    register, field `notice`, hub `notice`). Copy: "Your bag is full." **(v1 pick: plain words, no
    lore, per game-client/CONTEXT.md "No lore in error messages that must be acted on")**.
23. **Over capacity in the hub (charter default: no data loss for live players before the
    stash).** When the hub bag holds more than 30 items (§E), the grid grows extra rows of 6 below
    the 30 cells, those extra cells tinted as over capacity, and the count reads e.g. `34 / 30`
    in the over-capacity tone. Nothing is hidden, dropped or deleted. If the panel cannot fit the
    extra rows, the grid area scrolls (mouse wheel) inside the panel; the 30 base cells never
    shrink. The same rendering applies if a run or field bag ever reports more than 30.

### C. The stats panel (left)

24. **Reads the world state only, no new fetch (charter default: already in state).** The hub,
    run and field all read the player's own `PlayerState` (`game-client/src/types/gameState.ts`)
    from the latest state, plus the class card and the worn items the overlay already holds.
25. **Header.** The class's display name (from `CLASS_LORE`, as the menus show it), the character
    name, and the level (`level`; absent means 1).
26. **Experience bar.** Filled by `xpFraction` from `src/ui/progress.ts` over `experience`,
    `level_floor`, `next_level_at`, with the numbers `experience − level_floor / next_level_at −
    level_floor`. At the cap (`next_level_at` absent) the bar is full and reads "Max level". With
    no level or experience in the state, the bar is empty at level 1. The bar shows in every world
    (it used to show only inside the Spire).
27. **Resources.** Health `current_health / max_health`, and the class resource from `resource`
    (`kind` named as the resource bars name it: Mana, Stamina, Parry; `current / max`). A field
    the state does not carry (for example in the hub) hides its row; it is not shown as zero.
28. **Class base stats.** The class card's numbers (`CLASS_LORE[class].stats`: HP, attack,
    defence, range, speed) under a "Class" heading. **Deviation from the charter default
    "PlayerState only":** `PlayerState` carries no base stats, so the panel reads the client's
    static class card, keyed by `PlayerState.class`. It is still no new fetch. These are the
    level-1 card values; the server's per-level class growth (FS-BDA7X) is not on the wire and is
    not shown **(v1 pick; escalation candidate)**.
29. **Stats from gear.** Under a "From gear" heading, the sum over worn items of each stat they
    carry: attack power, critical rate, defence rating, magic resistance, and each affix stat
    (summed per `stat`), worded as `src/items/itemLines.ts` words them. A stat no worn item has is
    not listed. The panel does not add gear to class numbers into one derived total, since the
    server does not send the derived stats and a client-computed total could disagree with it.
30. **Live.** The panel re-renders as new state arrives while open (health, resource, XP, level,
    worn gear).

### D. Bag capacity (game-service)

31. **`BagCapacity = 30`**, one named constant in game-service. **(charter default.)**
32. **`ErrBagFull`**, a sentinel beside the others in `internal/game/errors.go`.
33. **Pickup into a full bag is refused.** In `moveItemToSatchel`
    (`internal/game/session.go`), when the bag already holds `BagCapacity` items the move
    returns an error wrapping `ErrBagFull` and **nothing moves**: the container keeps the item at
    its place, the bag is unchanged, and `pickUpItem`'s existing refusal path releases the item
    (as it does for out-of-range). This covers every container: run chests, drop piles and field
    piles.
34. **Unequip into a full bag is refused.** In `handleEquip`'s unequip branch, when the bag holds
    `BagCapacity` items it returns an error wrapping `ErrBagFull` and the item stays worn.
35. **Equip is never refused for capacity.** An equip that swaps an item out (FS-4R9M9 R42) is
    net-zero and allowed at full; an equip into an empty slot shrinks the bag.
36. **The cap refuses growth; it never removes.** A bag already over capacity (seeded so, or from
    before this FS) keeps every item; only moves that would grow it are refused. Run and field
    seating (`carried` over-level loadout items, at most 10) is not capped.
37. **No new reply message (charter default).** The refusal sends nothing new on the wire; the
    client's pre-check (§B 20–21) is what the player sees. The WebSocket protocol, proto and
    HTTP contract are unchanged.
38. **Runs and field worlds only (charter default: the hub has no ECS bag; no new endpoint).** The
    HUB world's gear screen is REST-backed (§E) and is not capped; `PUT /api/items/loadout` is not
    changed.
39. **Tests**, table-driven, next to the code: pickup at 29 → taken, bag 30; pickup at 30 →
    `ErrBagFull`, container and bag unchanged; unequip at 30 → `ErrBagFull`, still worn; equip
    swap at 30 → allowed, bag stays 30; equip into an empty slot at 30 → bag 29; a bag seeded at
    31 → pickup refused, nothing removed.

### E. The hub (game-client)

40. **The overlay replaces LoadoutScene in the hub (charter default: no second gear screen).**
    `I` or `B` opens it anywhere in the hub; the player stays in the hub world, visible and
    walkable, and is never taken to another scene.
41. **Hub data is REST, as LoadoutScene read it (charter default).** Each open loads
    `apiClient.getItemInstances()`, `apiClient.getLoadout()` and `apiClient.getItemRarities()`
    (rarities optional: without them items show no rarity badge), maps instances through
    `instanceItem`, puts loadout ids in their slots and every other owned instance in the bag.
    The bag order is the REST order.
42. **Hub equip/unequip** calls `apiClient.updateLoadout(slot, id | null)` with the backend slot
    names (chest/gloves/legs), applied optimistically (a swapped-out or unequipped item goes to
    the end of the local bag) and one at a time: while a call is in flight, further equip and
    unequip input on the overlay is ignored and the overlay shows it is busy. The hub's walk keys
    are not blocked.
43. **Hub refusals.** A failed update shows a passing hub notice ("Could not change your gear.")
    and reloads gear and bag from REST. A failed load shows the panels with an error line in the
    bag area; closing and reopening retries. **(v1 pick.)**
44. **No capacity pre-check in the hub.** The hub bag may hold more than 30 (§B 23); unequip is
    always sent there.
45. **The Quartermaster loses "Open pack" (charter default).** The storekeeper's dialogue in
    `HubScene.ts` `NPC_DIALOGUE` keeps its role and keeps a single dismiss choice; its line is
    replaced with a new one written by the implementing agent in the game's voice
    (design-guideline "Copy voice": grim, terse; game-client/CONTEXT.md lore vocabulary). It must
    not promise a function he no longer has. The server's NPC (`hub_map.go`, name "Quartermaster",
    function `storekeeper`) is unchanged.

### F. Retiring LoadoutScene (game-client)

46. **LoadoutScene is deleted and unregistered (charter default).** Removed from the Phaser scene
    list (`src/components/PhaserGame.tsx`), from the world-transition list
    (`src/components/worldRouting.ts`) and its tests, and `HubScene.openLoadout` is removed with
    its test. Nothing calls `scene.start("LoadoutScene")`.
47. **What only LoadoutScene used goes with it** (for example `MENU_EQUIPMENT_THEME` if nothing
    else reads it), and stale comments naming the loadout screen as a place are corrected
    (`MainMenuScene.ts` "the Quartermaster keeps it now", `src/utils/theme.ts`, the
    design-guideline "UI Chrome" sentences listing the loadout screen among the Bone & Soot menus
    and its panels as `MENU_EQUIPMENT_THEME`). The guideline correction removes a screen that no
    longer exists; it adds no rule.

## User Stories

1. As a player in a run, I want to open my gear and bag with `I` without the world going black, so that I can see danger coming while I swap gear.
2. As a player, I want `B` to open the same overlay as `I`, so that whichever key my hand reaches for works.
3. As a player, I want `I`, `B` or `ESC` to close the overlay, so that I can get back to fighting with one press.
4. As a player in a run, I want ESC to close the overlay before it opens the run menu, so that one press never opens a menu I did not ask for.
5. As a player, I want to keep walking with WASD while the overlay is open, so that I can step away from a monster while choosing gear.
6. As a player, I want my clicks on the panels never to fire an attack or start a Shadow Shot, so that equipping an item does not waste a cast or reveal me.
7. As a player, I want to still attack by clicking in the clear middle of the screen with the overlay open, so that I am not defenceless while it is open.
8. As a player, I want to equip a bag item by hovering it and right-clicking, so that gear swaps are one quick gesture.
9. As a player, I want hovering and pressing `E` to equip too, so that I can swap gear without the mouse button.
10. As a player, I want the item I replace to land at the end of my bag, so that I always know where it went.
11. As a player, I want to unequip a worn item with the same right-click or `E`, so that taking gear off is as easy as putting it on.
12. As a player, I want to see my bag as a 6×5 grid with a `N / 30` count, so that I know how much room I have left.
13. As a player, I want to hover any item to read its stats, affixes and level requirement, so that I can compare before I equip.
14. As a player with a full bag, I want a "Your bag is full." toast when I try to pick something up, so that I know why the item stayed on the ground.
15. As a player with a full bag, I want unequipping to be refused with the same toast, so that a worn item is never lost.
16. As a player with a full bag, I want to still swap a bag item for a worn one, so that a full bag never locks my gear.
17. As a player, I want the stats panel to show my class, level and an experience bar everywhere, so that I can see my progress in the hub too, not only in the Spire.
18. As a player, I want the stats panel to show my health and class resource, so that I can read my state at a glance while the HUD is covered.
19. As a player, I want to see my class's base numbers and what my worn gear adds, so that I can judge what a piece of gear does for me.
20. As a player, I want the stats panel to update while it is open, so that a level-up or a hit shows at once.
21. As a player in the hub, I want to open my gear anywhere with `I` or `B`, so that I do not have to walk to the Quartermaster.
22. As a player in the hub, I want to keep seeing and walking the hub while my gear is open, so that the town stays alive around me.
23. As a long-time player who owns more than 30 items, I want every item still shown in the hub, past the 30 cells and marked as over, so that nothing I own disappears before the stash exists.
24. As a player in the hub, I want a failed gear change to tell me and show my real gear again, so that what I see is never a lie.
25. As a player in a field world, I want the same overlay, keys and bag limit as in a run, so that the game feels like one game.
26. As a player talking to the Quartermaster, I want his line to fit the world and not offer a pack he no longer opens, so that the NPC makes sense.
27. As a player, I want no second gear screen, so that there is one place to learn.
28. As the server, I want to refuse a pickup or unequip that would grow a bag past 30, so that the cap is authoritative even against a stale or modified client.
29. As the server, I want the cap never to remove items from a bag already over it, so that no player loses an item to this change.
30. As a developer, I want one overlay composed by every world, so that a fix lands everywhere at once.

## Acceptance Criteria

- [ ] `I` and `B` each toggle the overlay in the hub, a run and a field world; `ESC` closes it; `Q` still closes it in a run and a field world.
- [ ] In a run, with the overlay open, one ESC closes the overlay and the run's ESC menu stays closed; the next ESC opens the menu.
- [ ] In the hub, with a dialogue open, ESC closes the dialogue; `I`/`B` do nothing while the dialogue or the ESC menu is open.
- [ ] Two panels, edge-anchored, ~95% of screen height with a top gap, small radius, leaving a 20–30% clear middle band; laid out again on resize.
- [ ] The panels use the game palette world-panel look (vellum/stone, brass 1px border); item icons are the baked icons with fallback; no sourced art is added.
- [ ] WASD moves the body with the overlay open in all three worlds; nothing is sent to pause.
- [ ] A left-click, right-click or right-press over either panel sends no `cast_skill` and starts no Shadow Shot hold; the same press in the middle band attacks or casts as with the overlay closed.
- [ ] Opening the overlay mid Shadow Shot hold cancels the hold.
- [ ] Right-click or `E` on a hovered bag item sends `equip` (run/field) or `updateLoadout` (hub); the displaced item appears at the end of the bag.
- [ ] Right-click or `E` on a hovered worn slot unequips it to the end of the bag.
- [ ] Left-click on an item does nothing; nothing can be dragged or reordered.
- [ ] The bag grid is 6×5, fills in bag order, and shows `N / 30`.
- [ ] Hovering a cell or worn slot shows the item tip.
- [ ] Run/field with 30 in the bag: unequip is not sent and "Your bag is full." shows; a container-view click or `F`, or a field-pile take, is not sent and the toast shows; an equip swap is sent.
- [ ] Hub with more than 30 owned unworn items: extra rows show tinted over capacity, the count shows over (e.g. `34 / 30`), every item is reachable (scroll if needed), and unequip still works.
- [ ] Stats panel shows class display name, character name, level, an XP bar from `xpFraction` (full with "Max level" at the cap), health, class resource (row hidden when absent), class card base stats and summed gear stats; it updates live while open.
- [ ] Stats panel makes no network request.
- [ ] game-service: `BagCapacity = 30` and `ErrBagFull` exist; pickup and unequip into a full bag return an error wrapping `ErrBagFull` with nothing moved; equip swap at full is allowed; a bag over capacity loses nothing; table-driven tests cover each case and `go test ./...` passes for game-service.
- [ ] No WebSocket message shape, proto, OpenAPI, generated client, items-service or DB change in the diff.
- [ ] LoadoutScene is gone from source, the Phaser scene list and the world-transition list; no `scene.start("LoadoutScene")` remains; its tests are removed or rewritten; the client test suite passes.
- [ ] The Quartermaster's dialogue offers no "Open pack"; it has a new in-voice line and one dismiss choice.
- [ ] Stale references to the loadout screen (MainMenuScene comment, `theme.ts`, design-guideline "UI Chrome") are corrected.

## Edge States

- **Empty bag / nothing worn:** 30 empty wells, `0 / 30`; every slot shows its label; the "From gear" section shows nothing (or a single "Nothing worn" line).
- **Bag exactly full (run/field):** pickups and unequips are pre-checked and toasted; equip swaps and equips into empty slots still work.
- **Pending pickups:** items taken but not yet confirmed (`PENDING_MS`) count toward the 30 in the pre-check, so two quick takes at 29 send only one.
- **Stale client state (run/field):** the client thinks there is room but the server's bag is full: the server refuses with `ErrBagFull`, the item stays in the container, and the next state removes the pending item from the bag. No toast in that case (no reply message) **(accepted by charter default)**.
- **Two players reach for the last item / two pickups in one tick:** the tick serialises intents; the second sees the updated bag and container and is refused as today.
- **Over capacity at ship (live prod):** run/field bags start at most 10 (over-level loadout items) and cannot exceed 30 by play after this ships; a bag that is somehow over keeps everything (R36). Hub bags over 30 render over-capacity rows (R23). Overflow into the stash is FS-VPD8Y's work.
- **Consumable slots full:** equipping a consumable with all three consumable slots full is refused as today ("slots are full" flash; the server's existing refusal), not a capacity case.
- **Below required level:** dimmed with "Requires level N"; in a run the server refuses and its message shows, as today.
- **Hub REST slow:** the overlay opens at once with a loading state in the gear and bag panel; the stats panel renders from state immediately.
- **Hub REST failed:** load failure shows an error line, reopen retries; update failure shows a notice and reloads from REST.
- **Hub update in flight and the overlay is closed:** the call finishes; the next open reloads from REST.
- **World switch while open** (hub → run, run → hub, handoff, field visit): the scene that owned the overlay shuts down and the overlay goes with it; it opens closed in the next world.
- **Dead, fallen, escaped or spectating in a run/field:** the overlay still opens and shows the last known gear and stats; equip/unequip sends are refused by the server as today. No new gating **(v1 pick)**.
- **Disconnect / reconnect:** the overlay reflects the next state after reconnect; nothing is cached across connections.
- **Small window:** the clear middle band never drops below 20% of the width; panel contents scroll rather than overlap the band.
- **Hub with no `resource` or `current_health` in state:** those rows are hidden; level/XP still render.
- **Level fields absent (older server):** level 1, empty XP bar.

## Out of Scope

- The town stash, moving items between bag and stash, and overflow into the stash (FS-VPD8Y).
- Drag-and-drop, sorting, manual arrangement, splitting stacks, dropping or destroying items.
- A capacity limit on the hub's REST path (`PUT /api/items/loadout`), or any new or changed HTTP
  endpoint, proto, WebSocket message, items-service or database change.
- A new server reply message for a full bag.
- Server-derived character stats on the wire (class growth per level, gear-adjusted totals).
- Changing the Quartermaster NPC beyond his line and choices (name, position, art, server function
  id), or making him the stash keeper.
- Pausing or slowing the game while the overlay is open.
- The matchmaker / match queue (FS-K2HKP).

## Change: Panel shortcut icons on the HUD → FS-3EBCA

## Change: Character and inventory apart
Status: work-order
Date: 2026-11-12

The owner's decision of 2026-11-12, settling what FS-3EBCA's charter run raised (FS-3EBCA Out of
Scope, before this change): "道具欄跟角色面板拆開顯示 角色面板維持快捷鍵C 道具欄是I 右下角也多做一個道具欄
然後這兩個右上角都要多加X關閉按鈕", then "裝備欄一般不是跟著道具欄嗎" (the gear slots belong with the
inventory, Diablo / Path of Exile style), and "選單快捷鍵是esc". The two panels of §A become two
panels that open apart: the **inventory** (the right panel as it is: the ten gear slots, the bag,
the purse line, FS-7TGZ3) on I or B, and the **character panel** (the left panel, §C's stats) on C.
Each has an × at its top right. Both stop 70 px above the view's bottom, so the corner row
(FS-3EBCA) stays visible and pressable under them. Each line says **owner** (his words above) or
**derived here** and why. Recorded without adversarial review: no `challenge-me` pass.

Replaces, for this change: R1 ("Both open and close together; neither is shown alone"), R2's "about
95% of the screen's height", R4's "`I` and `B` both toggle the overlay", R10 while only the
character panel is open, and R11's list. Amends FS-VPD8Y R35 and R37 (stash mode) and FS-7TGZ3 R8
(which opens read the purse); each carries a stub pointing here.

Amended the same day by the owner: "信箱似乎也會卡住其他面板 但信箱是全畫面 那設定成開信箱時其他視窗會被關閉 開其他視窗時信箱會被關閉 開menu時其他視窗也會關閉 然後menu開啟時其他都不能按" (opening the letter panel closes the other
windows, opening another window closes it, opening the menu closes every window, and while the menu
is open nothing else can be pressed): C2's and C11's letter panel clauses edited in place
(FS-3EBCA §D).

### Requirements

C1. **Two panels, opened apart.** The inventory (right) and the character panel (left) each open
    and close on their own: either may be open alone, or both. What each shows, and how, is
    unchanged (§B, §C, FS-7TGZ3, FS-VPD8Y §F). **(owner: "道具欄跟角色面板拆開顯示", "裝備欄一般不是跟著道具欄嗎")**
C2. **Keys.** `I` and `B` toggle the inventory only; `C` toggles the character panel only; in the
    hub, a run and a field world alike. `C` is refused exactly where `I` is (R6; a run's or a
    field's ESC menu, FS-G4VMQ R5), and a focused text field keeps its letters, as it keeps I. The
    town's letter panel no longer refuses either: it closes as the panel opens (FS-3EBCA R16).
    **(owner: "角色面板維持快捷鍵C 道具欄是I"; the guards derived here: the same owners own the keys;
    the letter panel, owner 2026-11-12: "開其他視窗時信箱會被關閉")**
C3. **Esc and Q close both.** In the Esc order (FS-R82NV § Change C2) the overlay's step closes
    whichever of the two panels are open, together, in one press, before anything under them and
    before the menu opens. `Q`, where it closes the overlay (run, field), closes both too.
    **(owner: "選單快捷鍵是esc"; derived here: the order keeps its one step for the overlay)**
C4. **The ×.** Each panel has an × at its top right, in the party panel's look and place (C16):
    22 px, `palette.interactable`, `palette.interactableBright` under the pointer, a hand cursor,
    in a 24 × 24 box whose right and top edges stand 12 px in from the panel's. A left press there closes that panel
    alone. A press on the × is the panel's (R8): never an attack, a cast or a hold. In stash mode
    either × closes the overlay (C9). **(owner: "這兩個右上角都要多加X關閉按鈕"; the look derived
    here: the × the other world panels already wear, FS-R82NV § Change C1)**
C5. **Opening either ends a Shadow Shot hold** (R9, FS-JTNPR R15). **(derived here: R9's reason,
    a panel opening over the world, holds for both)**
C6. **R8 per panel.** A press over an open panel is the overlay's; with one panel open, the other
    side of the screen answers as with the overlay closed. **(derived here)**
C7. **E.** `E` is the inventory's while it is open (R10). With only the character panel open, `E`
    reaches the world as with nothing open (the hub's NPCs and stash chest, a run's doors, switches
    and chests, a field's piles): the character panel holds nothing to wear. **(derived here: R10
    keeps E for wearing what is hovered, and the character panel hovers nothing to wear)**
C8. **The character panel alone in the hub.** Opening it with the inventory closed loads the
    loadout as an inventory open does (R41), so its "From gear" (R29) shows what is worn; its other
    rows still read the hub's state (R24). It reads no purse (C10). Opening the inventory while the
    character panel is open loads as any inventory open does. **(derived here: R29 needs what is
    worn, which the hub holds only from REST)**
C9. **Stash mode.** `E` at the stash chest opens the stash (left) beside the inventory (right), as
    FS-VPD8Y R35 says; a character panel open at that moment closes, since the stash takes the left
    side. While the stash is open `C` does nothing. Closing the inventory by any path (`I`, `B`,
    `Esc`, either ×) ends stash mode (FS-VPD8Y R37), and the next `I` opens the inventory alone.
    **(owner, 2026-11-12, as relayed: at the stash chest stash and inventory as today, the character
    panel not shown there; `C` doing nothing derived here: the left side is the stash's until it
    closes)**
C10. **Which opens read the purse.** Each inventory open reads the purse, in every world, stash
    mode included (FS-7TGZ3 R8); a character panel open reads none. **(derived here: the purse line
    is the inventory's)**
C11. **Where "the gear overlay is open" is asked, either panel counts.** Every rule that names the
    open overlay (the town's chat input and the invite prompts; a field's chat input) reads it as
    "the inventory or the character panel is open". The envelope no longer names it: the letter
    panel opens, closing both (FS-3EBCA R15; FS-1GZGD § Change C4; owner 2026-11-12:
    "開信箱時其他視窗會被關閉"); and the menu, as it opens, closes both (FS-3EBCA R17). **(derived here: those rules keep one thing over the world at a time, and either panel
    is such a thing)** T and the Party icon no longer name it: the party panel opens over either
    panel (FS-3EBCA R8; FS-R82NV § Change C8; owner 2026-11-12: "開道具欄跟角色欄時開不了隊伍").
C12. **The panels stop above the corner row.** Both panels' bottom edge stands 70 px above the
    view's bottom (FS-3EBCA's `CORNER_ROW_CLEARANCE`: the row's margin 16, its plate 46 and its gap
    8, the line the ability card already keeps, FS-3EBCA R13); their top stays at 4% of the height,
    and they still mirror each other. At 1080 × 720: left (8, 29, 391, 621), right (681, 29, 391,
    621); at 1280 × 720 each is 465 wide, the right at x 807. **(owner, as relayed: shorten the
    inventory so the row stays visible and clickable while it is open; the left panel shortened
    too, derived here, to keep R2's mirror)**
C13. **The contents keep their order and stay whole.** Gear slots, the bag's 30 cells, the purse
    line and the hint keep their order and their gaps; the cell is the largest whole size at which
    the doll and all 30 base cells fit the shorter panel (44 px cells, 51 px slots at 720 tall; 50
    and 58 before). The stash's 6 × 10 still shows whole (50 px cells at 720 tall). **(owner, as
    relayed: "keep its contents' layout readable"; the sizes derived here)**
C14. **Titles.** The right panel's title reads **INVENTORY**, the name its key, its corner icon
    (FS-3EBCA) and its hover label use; the left keeps **CHARACTER**, and **STASH** in stash mode.
    **(derived here: the panel, its icon and its key name one thing; R13's slots and "BAG" keep
    their words)**
C16. **The party panel's frame.** Both panels, and the stash's in stash mode, wear the party
    panel's outer frame, drawn by the one drawing the party panel uses: the carved ground, its
    double brass rule and corner studs, and its × (C4). What is inside each panel, and where, is
    unchanged. **(owner, 2026-11-12: "menu跟道具欄跟角色欄的ui調整成跟party一樣外框"; the ESC menu's frame
    is FS-G4VMQ § Change: The menu wears the party panel's frame)**
C15. **The controls help** (the run's H panel, and the web page's controls list) names `I / B`
    "Inventory" and `C` "Character", in place of `I / B` "Gear and bag" (R11). **(derived here)**

### Acceptance Criteria

- [ ] `I` and `B` open and close the inventory alone, and `C` the character panel alone, in the hub, a run and a field; each opens with or without the other; `C` is refused where `I` is.
- [ ] One `Esc` closes both open panels together, before the menu opens; `Q` closes both in a run and a field.
- [ ] Each panel has an × at its top right; a left press on it closes that panel alone and is never an attack or a cast.
- [ ] Opening either panel ends a Shadow Shot hold.
- [ ] With only the character panel open, `E` reaches the world (an NPC, the stash chest, a door, a pile); with the inventory open, `E` wears or takes off what is hovered, as before.
- [ ] In the hub, opening the character panel alone loads the loadout (its "From gear" shows what is worn) and reads no purse; each inventory open reads the purse.
- [ ] At the stash chest, the stash and the inventory open, and an open character panel closes; `C` does nothing while the stash is open; closing the inventory ends stash mode.
- [ ] Equip, unequip and stash moves behave as before (hover + right-click or `E`).
- [ ] At 1080 × 720 the panels are (8, 29, 391, 621) and (681, 29, 391, 621), at 1280 × 720 465 wide; no panel covers the corner row; the 30 bag cells show whole without scrolling (44 px), the stash's 60 too.
- [ ] The right panel's title reads INVENTORY; the run's H panel lists `I / B` Inventory and `C` Character.
- [ ] Both panels (and the stash's) are drawn by the party panel's frame drawing, the × at 12 px in from the top and right edges.
- [ ] `npx vitest run --maxWorkers=4 --minWorkers=1`, `npx tsc --noEmit -p .` and `npm run lint` pass.

### Edge States

- **Both open, one closed by its ×:** the other stays open, unchanged; the overlay's handlers stay
  until both are closed.
- **Only the character panel open, a press on the right side:** the world's, as with the overlay
  closed (C6); in a run it attacks.
- **Hub load fails with only the character panel open:** the stats rows show; "From gear" reads
  "Nothing worn" until a later open loads. No status line is drawn (it is the bag's).
- **World switch or resize with either open:** as R2 and "World switch while open": both laid out
  again, or both closed.
- **A small window:** the rows and the bag scroll inside the shorter panels as R23 and "Small
  window" say.

### Out of Scope

- Drag, a separate equipment panel, or moving the gear slots out of the inventory.
- A key or icon for the stash; a stash panel opened without the inventory.
- Moving or resizing either panel by hand (parked, "draggable windows").

## Change: Passives on the character panel → FS-8RZ51

## Change: Item links in chat → FS-KBA4Q

## Change: Destroy a bag item → FS-DQ0VV

## Change: Sort by type
Status: shipped
Date: 2026-12-02

A small icon right of the word "BAG" turns sorting on and off. On, the bag's cells show the items
grouped by type (weapons, then armour, rings, consumables), the rarer first, then by name; off, the
cells show bag order as before. At the town's stash chest the same button sorts the stash too. The
choice is kept in the browser. Nothing is sent to the server and the server's order never changes:
sorting is only which item each cell shows.

> **Decision provenance.** Promoted `--from-thread` on 2026-12-02, with no interview and no
> `challenge-me` pass, from the owner's approved /charter (2026-12-02, decisions D1–D9 and its
> Bounds). D1 is the owner's own override and is marked **(owner D1)**. Every other charter decision
> is marked **(charter default Dn)** with its reason. A point the code forces is marked **(code)**.
> A case the charter did not name is marked **(v1 pick)** with the smaller choice and its reason;
> those are escalation candidates in the charter report.

Replaces, for this change: R14's "Items fill cells in bag order" and R18's "no sort ... New items
always append to the end" while sorting is on; R16's and R17's "to the end of the bag" and FS-VPD8Y
R41's "to the end of its destination grid" name the bag order (the list), which they still do,
while the cell an item shows in is S11's. R18's "no drag, no manual arrangement" stands (the
trash's drag is FS-DQ0VV's). FS-VPD8Y carries a stub pointing here. FS-DQ0VV, FS-KBA4Q, FS-GTNP8,
FS-NV54P and FS-3R0CV are not amended: each acts on the item a cell shows, and §E keeps that true.

### Facts (verified at 501cae1f)

- **The overlay holds two lists and reads them by position in two places only.**
  `GearOverlay.inventory` (`game-client/src/ui/GearOverlay.ts:302`) and `GearOverlay.stash` (`:319`)
  are in the order their source gave. A cell's item is read by position when it is drawn, in
  `itemGrid` (`:1291`, `items[cell.index]` at `:1298`), and when the pointer asks what a cell holds,
  in `itemOf` (`:1718`, `this.inventory[at.index]` / `this.stash?.[at.index]` at `:1722–1723`).
  `hitAt` (`:1704`) and `rectOf` (`:1726`) use `cell.index` as a place on the grid and read no list.
- **Everything after `itemOf` goes by the item, never by its position.** `act` (`:1796`), `link`
  (`:1814`), `dragFrom` (`:1399`), `hintFor` (`:1827`) and `showTips` (`:1904`) take the `ItemState`
  `itemOf` returns. The press that may drag keeps the item's id (`pressed`, `:373`, `:1627`), the
  drag keeps the item (`:375`), and `startDrag` (`:1408`) and the drop (`:1650`) find it again by
  `entity_id`. The faint marks are by id: `faintInCell` (`:1317`), `destroying`, `laid`.
- **Every hand-off out of the overlay carries the item.** `onEquip`, `onUnequip`, `onMove`,
  `onDrink`, `onLink`, `onDestroyAsk`, `mayEquip`, `mayMove`, `mayDestroy`, `mayLay` take an
  `ItemState`. The run and field send `item_entity_id` (`EquipmentHud.ts:127`, `:136`, `:143`); the
  town sends `entity_id` to REST (`HubGear.ts:312`, `:341`, `destroy` at `:479`). The destroy
  confirm asks whether its item is still held by id (`uiSceneDestroy.ts:116–117`, fed from
  `shownBag`, `uiSceneGear.ts:333–335`, `:527`).
- **No message, REST call or stored value carries a bag position.** A search of `game-client/src`
  for a positional read of a bag or stash list finds only the two above and `updateInventory`'s
  own same-list check (`GearOverlay.ts:601–602`).
- **The lists' own order is used.** `updateInventory`'s check compares ids position by position
  with the last list (`:601–602`); `move`, `equip` and `unequip` append to the list's end
  (`:1846–1856`, `:1866–1878`, `:1885–1888`); `EquipmentHud.syncInventory` keeps its carried order
  and appends what the server adds (`EquipmentHud.ts:290–314`); `HubGear` hands on REST order
  (`HubGear.ts:516–526`).
- **So the code allows a view, and needs nothing else.** A shown list worked out from each list
  when the cells are drawn, and read by both `itemGrid` and `itemOf`, sorts the cells and leaves
  every list, every id path and every message as it is.
- **Rarity rank** is `rarityOf(shownRarity(item)).rank` (`game-client/src/marketplace/rarity.ts`):
  5 for fabled down to 1 for normal, 0 for an unknown or absent tier; `shownRarity` reads a sized
  potion as normal (FS-P9G8R § Change: Potion sizes S16), as the item tip does
  (`src/items/itemView.ts:117–118`). The bazaar's rows already sort by it
  (`src/marketplace/rows.ts:46`).
- **Type** is `getItemType(item)` (`game-client/src/types/gameState.ts:1113`): `weapon`, `armor`,
  `ring`, `consumable` or `unknown`. An armour piece's slot is `item.armor_slot`: `head`, `chest`,
  `gloves`, `legs` (`:1088`).
- **The header row.** "BAG" is drawn at the grid's left, at `bagHeaderY`, 12 px with 3 px letter
  spacing (`GearOverlay.ts:853`); the count is right-aligned at the grid's right (`:856–865`); the
  row is 24 px tall (`BAG_HEAD_H`, `gearOverlayLayout.ts:181`).
- **A per-browser choice** is kept as `minimapMode.ts` keeps the minimap's: a lazy store, every
  read and write in `try`/`catch`, an unreadable value read as the default.
- **Toggle sounds exist:** `menu_toggle_on` and `menu_toggle_off` (`src/audio/uiSounds.ts:39–40`),
  played by the ESC menu's toggles (`uiSceneMenu.ts:163`).

### Requirements

#### A. The button

S1. **A sort button stands right of the word "BAG"** in the bag's header row, in every world and
    mode the inventory shows the bag: the town (plain, stash mode, forge mode), a run and a field
    world. The `N / 30` count stays at the row's right end. Nothing else in the panel moves: the
    grid, the trash, the purse line and the hint stand where they did. **(owner D1)**
S2. **Its place and size.** A square box 20 px a side, 8 px right of the end of the word "BAG" as
    drawn, centred on the word's line, inside the 24 px header row. Where a small window scales the
    panel's contents the box keeps its 20 px and its gap. **(v1 pick: the largest box the 24 px row
    holds with clear air above the grid; the owner's check judges whether it reads at 20 px)**
    *(Amended 2026-12-02, review: the word stands at the top of the row, so a 20 px box centred on
    its line would rise past the row's top. The box is centred on the word's line and then held
    inside the header row: with the 12 px word it stands at the row's top, 4 px clear of the grid.)*
S3. **Its picture is a bronze knockout** drawn by the shared renderer (`knockout.ts`, ADR-0080), as
    the trash is (`knockoutTrash.ts`): three bars, one under the other, each shorter than the one
    above, left edges in line. Its line glyph stands in where the texture cannot be made, as the
    trash's does. Tokens only; `npm run lint:fence` stays green. **(owner D1 for the knockout;
    v1 pick for the picture: the common "sorted list" sign, and it reads at 20 px with no cuts)**
S4. **It shows whether sorting is on.** Off: the knockout at rest (`BRONZE.idle`). Under the
    pointer, on or off: lit (`BRONZE.hover`), with a hand cursor. On: lit, and a 1 px
    `palette.interactable` rounded outline round its box, whether the pointer is on it or not.
    **(charter default D2: the icon shows on/off visibly; the looks are a v1 pick: the trash's lit
    look and lit well edge, already in the panel)**
    *(Amended 2026-12-02, review: the button has no cursor of its own. FS-KYPQ9 § Change: Every
    hover keeps the bone hand, R1, keeps the world's bone hand over every hover; "a hand cursor"
    here is that hand.)*
S5. **Resting the pointer on it shows "Sort by type"** in the item tip's chrome, beside the
    pointer, as the trash's label shows (FS-DQ0VV R5); the words are the same on and off. The
    label hides during a drag. **(owner D1)**
S6. **A left press on it turns sorting on or off.** The press is the overlay's (R8): never an
    attack, a cast or a hold, and never the start of a drag. Any other button does nothing there.
    With the link modifiers held (Ctrl+Alt, Cmd+Option; FS-KBA4Q R1) a press there does nothing.
    The press plays `menu_toggle_on` or `menu_toggle_off`, as the ESC menu's toggles do.
    **(charter default D8: pointer only; the sound is a v1 pick: the interface's own toggle
    sounds)**
S7. **No key.** No hotkey turns sorting on or off in v1. **(charter default D8)**
S8. **When the button answers nothing.** While the destroy confirm stands over the overlay
    (FS-DQ0VV R20) the button is drawn and answers no press, lights under no pointer and shows no
    label; during a drag of a bag item (FS-DQ0VV R9) likewise. A press under another UI piece is
    that piece's, as for the rest of the overlay. **(charter default D8)**
S9. **A status line does not hold it.** With a status line over the bag (the town's loading, busy
    or failed load, R42–43) the button still answers: it changes what is shown and sends nothing.
    **(v1 pick: a link press works under a status line for the same reason, FS-KBA4Q R17)**

#### B. On, off and remembered

S10. **It is a switch, not a one-time tidy.** On: the cells show S13's order, and keep to it as the
    bag changes. Off: the cells show bag order as before this change: REST order in the town, the
    server's order in a run or a field, with what was moved, worn or taken off since at the end
    (R16, R17, FS-VPD8Y R41). **(charter default D2: the player cannot arrange cells by hand, so a
    one-time sort would be lost at the next load)**
S11. **Sorting is a view.** The overlay's bag list and stash list keep the order their source gave
    and are never reordered by this change. With sorting on, the overlay works out a shown list
    from each (S13) whenever it draws the cells; with it off, the shown list is the list itself.
    Turning sorting off therefore shows bag order at once, with nothing to undo. **(code: see
    Facts; charter default D7)**
S12. **The choice is remembered in this browser.** It is kept in `localStorage` under
    `barrowspire_bag_sort` (`"type"` for on; anything else, or nothing, reads as off), read when
    the overlay is built and written at each press, the way `minimapMode.ts` keeps the minimap's
    mode: every read and write guarded, the store reached lazily. Where storage is blocked, full or
    absent the button still works, for that overlay's life, and nothing throws. It is per browser,
    not per account or character: every character played in this browser shares it, and another
    browser starts off. **(charter default D3: no backend change)**

#### C. The order

S13. **The order with sorting on.** Items are compared by these keys, in turn:
    1. **Type** (`getItemType`): weapon, armour, ring, consumable, then unknown.
    2. **Armour only, its slot** (`armor_slot`): head, chest, gloves, legs, then an armour piece
       naming no slot or one not known.
    3. **Rarity, the higher first**: `rarityOf(shownRarity(item)).rank`, fabled 5 down to normal 1,
       an unknown or absent tier 0 and so last. A sized potion counts as normal.
    4. **Name, A to Z**, letter case ignored, by one fixed English collation so the order does not
       depend on the browser's language.
    5. **Bag order**: of two items equal on every key above, the one earlier in the list stays
       earlier (a stable sort).
    **(charter default D4: same-named potions sit together; letter case and the fixed collation
    are a v1 pick: one order for every player)**
S14. **What is not a key.** A stack's quantity, item level, required level, durability, weapon
    type, an item's standing (listed, in a delve, unsafe), and whether it is faint are not keys. A
    listed, unsafe, dimmed, laid or pending item sorts as any other. **(charter default D4)**
S15. **No gaps.** The shown list fills the cells left to right, top to bottom, from the first cell,
    as bag order does (R14); there is no empty cell between type groups and no group heading.
    **(v1 pick: the grid and its capacity cells stay as R14 and R23 draw them)**
S16. **The count, the capacity rows and scrolling are by cell, as before.** `N / 30` and
    `N / 60` count the list. A cell past capacity is tinted over by its place (R23, FS-VPD8Y R36),
    whichever item the order puts there. The grid's first shown row is kept across a press of the
    button, clamped as it is on any redraw. **(code: `cell.over` is positional and no rule reads
    which item an over cell holds)**

#### D. Where it applies

S17. **The bag, in every world.** The town's bag (HubGear), a run's and a field world's
    (EquipmentHud), in plain, stash and forge mode: one overlay, one rule. **(charter default D5)**
S18. **The stash, under the same switch.** In stash mode the stash's cells follow the same switch
    and the same order as the bag's. There is no second button by "STASH". **(owner D1, charter
    default D5)**
S19. **Not the container view.** A corpse's, chest's or sack's contents (the *container view*) keep
    the order they have. The forge's anvil, the worn slots, the bazaar's pages and the web's
    list-an-item picker are untouched. **(charter default D5)**
S20. **A new item lands in its group at once.** With sorting on, an item that enters the bag or the
    stash is shown in its place in the order on the draw that first shows it, not at the end: a
    pickup (pending or confirmed), an item taken off, an item an equip swapped out, a move between
    bag and stash, a load. **(charter default D6)**

#### E. Every action follows the cell on screen

S21. **One shown list per grid, read by drawing and by the pointer alike.** The item a cell draws
    and the item the pointer finds in that cell come from the same shown list, worked out by one
    function. No path reads the bag list or the stash list by a cell's position. **(charter default
    D7; code: `itemGrid` and `itemOf` are the only two positional reads)**
S22. **What follows from S21, with sorting on or off:** for the item a cell shows,
    - the tip, the compare tips (FS-NV54P) and the hover ring are that item's and that cell's;
    - right-click or `E` wears it, drinks it (FS-9JV5K R24), lays it on the anvil (FS-3R0CV) or
      moves it to the stash or the bag (FS-VPD8Y R38);
    - a press and drag from the cell drags it, and a drop on the trash asks about it (FS-DQ0VV);
    - Ctrl+Alt (Cmd+Option) + left press links it (FS-KBA4Q);
    - its marks are drawn in that cell: the rarity edge, the Runed/Fabled outline, the listed mark
      (FS-GTNP8), the unsafe mark (FS-18Z5F), the dim of an item above the character's level or not
      free, the faint of a laid, dragged or destroy-pending item, the stack count;
    - the hint under the bag names what the gesture does to it.
    **(charter default D7)**
S23. **Nothing outside the overlay learns the order.** Every hand-off keeps carrying the item
    (`onEquip`, `onUnequip`, `onMove`, `onDrink`, `onLink`, `onDestroyAsk`, the `may…` checks) and
    every message keeps naming it by id. `EquipmentHud`, `HubGear`, `uiSceneGear` and the destroy
    confirm are handed the lists in bag order, as today. No wire message, REST call, generated
    client file or server file changes. **(charter default D7, Bounds)**
S24. **A change redraws when what is shown would change.** The overlay's same-list check
    (`updateInventory`) stays a check of the bag list by id and place; a press of the button
    redraws both grids. An optimistic equip, unequip or move keeps appending to its list (R16, R17,
    FS-VPD8Y R41) and the redraw shows the item in its group. **(code)**
S25. **The pointer after a press of the button.** The press redraws the cells; the hover is read
    again from where the pointer is (on the button), so no cell keeps a ring or a tip for an item
    that has moved away. A press that was waiting to become a drag is by id (FS-DQ0VV R7) and
    cannot be re-aimed by a redraw. **(code)**

#### F. Build bounds

S26. **Client only.** No change to `game-server/`, a `.proto`, `openapi.yaml`, the generated client
    or the database. **(charter Bounds)**
S27. **No new ADR.** ADR-0080 already covers a new canvas HUD icon. **(charter default D9)**
S28. **The order is one pure, tested module** (the comparison, the shown list, the remembered
    choice), with no Phaser in it; the overlay calls it. **(v1 pick: as `minimapMode.ts` and
    `stash.ts` are)**

### User Stories

1. As a player, I want a button that groups my bag by type, so that I can find a weapon or a potion without reading every cell.
2. As a player, I want the button beside the word "BAG", so that it is where the thing it sorts is.
3. As a player, I want the icon to show whether sorting is on, so that I know why my cells are in this order.
4. As a player, I want a label on hover, so that I know what the icon does before I press it.
5. As a player, I want sorting to stay on as items come and go, so that I do not press it again after every pickup.
6. As a player, I want to turn it off and see my bag as it was, so that nothing is lost by trying it.
7. As a player, I want my choice kept when I reload or come back tomorrow, so that I set it once.
8. As a player in a private window or with storage blocked, I want the button to work anyway, so that the game does not break.
9. As a player, I want weapons first, then armour from head to feet, rings, then consumables, so that the order matches how I gear up.
10. As a player, I want the rarer item first within a type, so that my best pieces are at the front.
11. As a player, I want same-named potions side by side, so that I can count them at a glance.
12. As a player, I want an item I just picked up to appear in its group, so that I find it where I expect.
13. As a player at the stash chest, I want the same button to sort the stash too, so that sixty cells are as readable as thirty.
14. As a player moving an item between bag and stash with sorting on, I want it to land in its group on the other side, so that both stay tidy.
15. As a player, I want right-click and `E` to act on the item I am pointing at, so that sorting never makes me wear or move the wrong thing.
16. As a player, I want the tip and the compare tips to be for the item under my pointer, so that what I read is what I act on.
17. As a player, I want a drag to the trash to destroy the item I dragged, so that sorting can never cost me the wrong item.
18. As a player, I want Ctrl+Alt + click to link the item under my pointer, so that the chat shows what I meant.
19. As a player, I want the listed mark, the unsafe mark and the faint marks to stay on their items when the order changes, so that I can still trust them.
20. As a player at the forge, I want the laid item's faint cell to be that item's cell in the sorted bag, so that I can take it back from there.
21. As a player looting a chest, I want its contents left as they are, so that the loot view is unchanged.
22. As a player with the destroy confirm open, I want the sort button to do nothing, so that the item I am asked about does not jump under the popup.
23. As a player mid-drag, I want the cells to stay put, so that I can still see where the item came from.
24. As a player with more than 30 items in town, I want every item still shown and the over-capacity rows still marked, so that sorting hides nothing.
25. As a player, I want the bag's count, the trash, the gold line and the hint where they were, so that the panel is the one I know.
26. As the server, I want to hear nothing about sorting, so that no client can change another's order and no contract moves.

### Acceptance Criteria

- [ ] A sort button is drawn right of "BAG" in the town (plain, stash and forge mode), a run and a field world; the `N / 30` count is at the row's right end; the grid, trash, purse line and hint are where they were at 1080 × 720 and 1280 × 720.
- [ ] The button is a knockout from the shared renderer, at rest when off, lit under the pointer, lit with an outlined box when on; resting on it shows "Sort by type".
- [ ] A left press turns sorting on, the next turns it off; the right button, and a press with the link modifiers held, do nothing; a press on it is never an attack or the start of a drag; no key toggles it.
- [ ] On: weapons, then armour (head, chest, gloves, legs, then no slot), rings, consumables, unknown; within those, higher rarity first (a sized potion as normal, no tier last), then name A to Z ignoring case, then bag order.
- [ ] Off: the cells show exactly the list the source gave, in its order.
- [ ] The overlay's bag and stash lists, and the lists `EquipmentHud` and `HubGear` hold, are in the same order before and after any number of presses (the sort is a view).
- [ ] With sorting on, for every cell: the item drawn is the item the tip names, the item right-click or `E` hands to `onEquip` / `onMove` / `onDrink` / the anvil, the item a drag hands to `onDestroyAsk`, and the item a link press hands to `onLink`. The same holds in the stash's cells, and with sorting off.
- [ ] With sorting on, the listed mark, the unsafe mark, the level dim and the faint of a laid, dragged or destroy-pending item are drawn in the cell that shows that item.
- [ ] With sorting on, an item entering the bag (a pickup, a take-off, a swapped-out item, a move from the stash, a load) is drawn in its group on the first draw that shows it; the same for the stash.
- [ ] In stash mode one press sorts both grids and one press restores both; there is no button by "STASH".
- [ ] The container view's order is unchanged.
- [ ] With the destroy confirm open, and during a drag, a press on the button changes nothing and it shows no label.
- [ ] Under a status line the button still toggles.
- [ ] An over-capacity bag or stash shows every item, the rows past capacity tinted by place, the count unchanged.
- [ ] The choice survives a page reload and a world change (`barrowspire_bag_sort`); with `localStorage` throwing on read or write the button still toggles and nothing throws; an unknown stored value reads as off.
- [ ] A press plays `menu_toggle_on` or `menu_toggle_off`.
- [ ] `git diff` touches nothing under `game-server/` or `game-client/src/api/generated/`.
- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint` and `npm run lint:fence` pass in `game-client`.

### Edge States

- **Empty bag or stash:** the button is drawn and toggles; there is nothing to order.
- **Storage blocked, full or absent:** the choice lives for that overlay only; the next build of
  the overlay (a world change, a reload) starts off.
- **Two tabs:** each reads the choice when its overlay is built; a press in one does not change
  the other until that one rebuilds. The last press written wins.
- **An older or foreign value under the key:** read as off.
- **Pressed while the town's load is in flight:** the shown order changes at once; the load's
  answer is drawn in the order the switch then says.
- **Pressed while a move, equip or destroy is pending:** the pending item keeps its faint or busy
  look in whichever cell now shows it; the answer finds it by id.
- **A pickup still pending (not yet in the server's inventory):** sorted as any other item; if the
  pending window runs out it leaves its cell and the rest close up.
- **The item under the pointer moves away on a state** (a pickup lands earlier in the order while
  the pointer rests on a cell): the cell now shows another item; the redraw reads the hover again,
  so the tip, the ring and the next gesture are the new item's. This is as today when an earlier
  item leaves the bag; with sorting on it can also happen on an arrival. A right-click lands on
  whatever the cell shows at the press.
- **An equip that swaps:** the worn item's cell closes up and the swapped-out item appears in its
  own group, which may be far from the pointer.
- **A refused change in town:** the reload (R43) is drawn in the order the switch says.
- **An item whose rarity or name changes with the same ids in the same list order** (an enchant's
  reload): the overlay's same-list check sees no change, as today, so the cells keep their order
  until the next redraw (any press, move, wear, scroll or reopen). **(v1 pick: the check is not
  widened here; a stale cell order is the worst case, and S21 keeps every action on the item its
  cell shows)**
  *(Amended 2026-12-02, review: as first built the pointer read a freshly sorted list while the
  cells kept the old draw, so a gesture could land on another item. Now the shown list is worked
  out once per redraw and read by the cells and the pointer alike, so an action always lands on
  the item its cell drew; and while sorting is on, such a state draws the cells again when the
  order they show would change. A change that moves no cell, and any such state while sorting is
  off, still draws nothing.)*
- **Scrolled grid:** the first shown row is kept on a press, so the items in view change.
- **Small window:** the button keeps its place by the word; if the count's left end would meet the
  button's box, the count wins the row and the button is not drawn (the grid is six cells wide,
  so this is not reached at 1080 × 720 or 1280 × 720, where a cell is 44 px).
- **Texture cannot be made:** the button's line glyph is drawn in the same inks, as the trash's is.
- **World switch or resize while open:** the button is laid out again with the panel; the choice
  is unchanged.
- **Character panel alone open:** no bag, so no button.

### Out of Scope

- Arranging cells by hand (drag an item to a cell), and any per-cell position kept on the server
  or in the browser.
- Any other sort key or direction (by level, by name only, by newest), and a choice of keys.
- A hotkey.
- Remembering the choice per account or per character, or syncing it across browsers.
- Sorting the container view, the worn slots, the bazaar or the web's item pickers.
- Stacking or merging like items, and any "tidy" that changes bag order on the server.
- A sub-order of weapons by weapon type, or of consumables by kind.
- Any change to `game-server/`, the wire, the HTTP contract or the database.

## Change: Double-click and drag
Status: shipped
Date: 2026-12-02

A double left click on an item does what a right-click on it does today: wear it, take it off, or
at the stash chest move it across. An item can also be dragged to where it should go: a bag item
onto a worn slot that fits it, a worn item onto the bag, and at the stash chest a bag item onto the
stash or a stash item onto the bag. Right-click, `E` and the drag to the trash stay as they are.
Nothing new is sent: every double-click and every drop ends in the same wear, take off or move the
overlay already asks for.

> **Decision provenance.** Promoted `--from-thread` on 2026-12-02, with no interview and no
> `challenge-me` pass, from the owner's approved /charter (2026-12-02, decisions D1–D11 and its
> Bounds). D8's wording is the owner's own and is marked **(owner D8)**. Every other charter
> decision is marked **(charter default Dn)** with its reason. A point the code forces is marked
> **(code)**. A case the charter did not name is marked **(v1 pick)** with the smaller choice and
> its reason; those are escalation candidates in the charter report.

Replaces, for this change: R18's "Left-click on an item does nothing" and "no drag" (a single left
click still does nothing; R18's "no manual arrangement" stands, and so does § Change: Sort by
type); FS-VPD8Y R38's "Left-click does nothing; no drag"; FS-DQ0VV R8 ("Only bag items" drag), the
"anywhere else ... does nothing" of its R10, and its R38 ("No other drag target"). FS-DQ0VV's drag
to the trash is otherwise as written (G30). FS-VPD8Y and FS-DQ0VV carry a stub pointing here.
FS-3R0CV (the forge), FS-9JV5K (drink from the bag), FS-KBA4Q (the link press), FS-NV54P (compare)
and FS-GTNP8 (the listed mark) are not amended.

### Facts (verified 2026-12-02 in the `feat/gear-bag-sort` worktree: 501cae1f plus Sort by type's uncommitted work)

- **One act path.** A right press calls `act()` (`game-client/src/ui/GearOverlay.ts:1816`) and so
  does `E` (`handleEquipKey`, `:625`). `act` (`:1986`) refuses under a status line or the destroy
  confirm, reads the hovered place's item (`itemOf`, `:1904`), refuses an item pending its destroy,
  then: a worn slot → `unequip`; forge mode → `pressAnvil`; stash mode → `move` to the other side;
  a bag item the overlay drinks → `onDrink`; any other bag item → `equip`.
- **The three changes are private methods that take the item, not the pointer.** `equip(item)`
  (`:2056`), `unequip(item, slot)` (`:2075`) and `move(item, to)` (`:2036`) ask `mayEquip` /
  `mayUnequip` / `mayMove`, draw the change at once and hand it on (`onEquip`, `onUnequip`,
  `onMove`). A drop can call them as `act` does.
- **A left press today.** With the link modifiers held it links and returns (`:1796`). Else on a
  panel's × it closes, on the sort button it toggles, and on a bag item it only arms a drag
  (`pressed`, `:392`, set at `:1812`); on anything else it does nothing.
- **The only drag.** `DRAG_THRESHOLD = 6` (`:169`). `dragFrom` (`:1580`) allows a bag item only,
  with no status line and not pending its destroy. Past the threshold `onPointerMove` (`:1762`)
  calls `startDrag` (`:1587`), which finds the item in `this.inventory` by id and builds the ghost
  with `icon()` at the bag cell's side, `GHOST_ALPHA` 0.6. `faintInCell` (`:1413`) draws the
  dragged item's cell faint. `moveDrag` (`:1601`) lights the trash under the pointer. The drop is
  in `onPointerUp` (`:1825`): only the trash is a target (`:1831–1835`). While a drag is on
  nothing hovers (`updateHover`, `:1922`), so `E` and a right press do nothing.
- **A drag ends early** through `cancelDrag` (`:704`: `pointerupoutside`, the window's `blur`,
  `setInert` at `:692`) and when a state no longer holds the dragged bag item
  (`updateInventory`, `:654`). `updateEquipment` and `updateStash` (`:521`) know no drag today.
- **The pointer finds a place by `hitAt`** (`:1890`): a worn slot, a bag cell, a stash cell or the
  anvil. Bag and stash cells read the per-redraw shown list (`drawn`, `:416`), so a gesture lands
  on the item its cell drew (§ Change: Sort by type, S21). The grids' visible rectangles are
  `ItemGrid.grid` (`gearOverlayLayout.ts:406–408`); the trash stands outside the bag's.
- **The equip message carries no slot in a run or a field:** `{ item_entity_id }`
  (`EquipmentHud.ts:126–127`, `gearPieces.ts:61`). The client's guess of the server's slot is
  `equipSlotFor` (`src/types/gameState.ts:1151`): a consumable's first empty slot or none, a ring's
  first empty ring slot or ring 1, else its one slot. The slots an item fits are
  `getValidSlotsForItem` (`:1122`). The town does send a slot (`HubGear.ts:311–312`, `:580–585`,
  `updateLoadout(slot, id)`), the one `equipSlotFor` chose.
- **Refusals and sounds live behind the hand-offs.** A full bag refuses an unequip with "Your bag
  is full." (`EquipmentHud.ts:134`, `HubGear.ts:320`, `:540`); the town refuses an item that is
  not free and a full stash in `mayEquip` / `mayMove` (`HubGear.ts:319`, `:326`, `:551`, `:569`).
  A sent change plays `item_swap` (`gearPieces.ts:47`, `:64`). The overlay plays nothing itself.
- **The hints name the gesture:** `GEAR_HINT`, `STASH_HINT`, `DRINK_HINT` (`GearOverlay.ts:199–209`)
  and `FORGE_HINT` (`forge.ts:32–33`) each begin "Right-click or E:". The hint is 10 px text
  wrapped to the panel's inner width in a 40 px room that holds three lines (`HINT_H`,
  `gearOverlayLayout.ts:182`).
- **The overlay reads no clock today.** `EquipmentHud` takes one as `now: () => number = Date.now`.
- **So the code allows this client-only.** No message, REST call or generated file needs to change.

### Requirements

#### A. Double-click

G1. **A double left click on a place does exactly what a right-click on it does today**, in every
    world and mode, through the same `act` path: a bag item is worn (the slot's item, if any, to
    the bag), or drunk where right-click drinks it (FS-9JV5K R24); a worn slot's item is taken off;
    in stash mode a bag item goes to the stash and a stash item to the bag, and nothing is worn
    (FS-VPD8Y R38). **(charter default D1: one rule set, so the two gestures can never disagree)**
G2. **What a double-click is.** Two presses of the left button, the link modifiers not held, both
    on the overlay's own, on the same item in the same place (the same `entity_id` in a bag cell, a
    stash cell, a worn slot or on the anvil), the second no more than 350 ms after the first, press
    to press, with no drag started between them. A small move between the two that starts no drag
    does not matter. 350 ms is a named constant. **(charter default D2)**
G3. **It acts on the second press**, not on its release, as a right-click acts on its press. The
    second press arms no drag. **(v1 pick: no wait is added anywhere)**
G4. **A single left click still does nothing**, and is never delayed: a press becomes a drag only
    past 6 px (FS-DQ0VV R7), so a click is never a drag and nothing waits to see whether a second
    click comes. **(charter default D10)**
G5. **The pair is spent when it acts.** A third quick press is a first press again. Four quick
    presses on one cell are two double-clicks, each on the item the cell shows at its own second
    press. **(v1 pick)**
G6. **What is not a first or second press, and forgets a waiting first press:** a press of another
    button; `E`; a link press (Ctrl+Alt or Cmd+Option + left press, FS-KBA4Q R1), which links as
    today; a press on an empty cell, an empty slot, a ×, the sort button, the trash or the panel's
    ground; a press on another item; a press under another UI piece; a press whose move became a
    drag; a press while the destroy confirm owns the screen. **(charter default D2, D10; the link
    press is the charter's own note)**
G7. **Same refusals as right-click.** Under a status line (the town's loading, busy or failed
    load) a double-click does nothing; an item pending its destroy takes none; every `may…`
    pre-check and its notice ("Your bag is full.", "That item is not free to move.", "Your stash is
    full.", "All consumable slots are full", the forge's words) is the one right-click gets, because
    the path is the same. **(charter default D1; code)**
G8. **The forge.** In forge mode a double-click is today's right-click there: on a bag item it lays
    it on the anvil or takes the laid one back, on the anvil it takes it back, on a worn slot it
    takes the item off (FS-3R0CV R10–R15). **(v1 pick, the charter's stated default)**
G9. **The clock is handed in.** The overlay reads the time of a press from a clock it is built
    with (the browser's by default), so the 350 ms is tested without waiting. **(v1 pick: as
    `EquipmentHud` takes `now`)**
G10. **Right-click and `E` stay**, unchanged. **(charter default D3)**

#### B. What can be dragged

G11. **Three sources.** A left press (the link modifiers not held) that moves more than
    `DRAG_THRESHOLD` (6 px) with the button down drags: a bag item, as today; a worn item, from its
    slot; and in stash mode a stash item, from its cell. The anvil's item, an empty cell and an
    empty slot drag nothing. **(charter default D4, D6, D7; the anvil is a v1 pick: a laid item is
    taken back by the gesture, and its bag cell still drags to the trash as today)**
G12. **When no drag starts,** from any source: under a status line; for an item pending its
    destroy; while the destroy confirm owns the screen; on a link press. **(charter default D10;
    code: FS-DQ0VV R12 widened to the new sources)**
G13. **One ghost for every source:** the trash drag's (FS-DQ0VV R9). A copy of the item's icon, a
    bag cell's side, about 0.6 alpha, centred on the pointer, over the panels. The item's own
    place, cell or slot, draws it faint. The item tip, the compare tips, the hover ring and the
    rest labels are hidden while it drags, and the sort button answers nothing (S8). **(v1 pick,
    the charter's stated default: reuse the trash drag's ghost)**
G14. **A drag owns the pointer to its end**, whatever its source (FS-DQ0VV R15): crossing the
    world or releasing over it never attacks, casts, holds a Shadow Shot or walks, and a press on a
    panel is still never the world's (R8). The right button and `E` do nothing during a drag.
    **(code)**
G15. **A drag ends early, doing nothing,** as FS-DQ0VV R13 lists, and also when: a state or load
    no longer holds the dragged worn item in that slot; a load no longer holds the dragged stash
    item in the stash; stash mode ends. **(v1 pick: R13's rule for each new source)**

#### C. Where a drop counts

G16. **The targets, by what is dragged and the overlay's mode:**

| Dragged | Plain inventory (town, a run, a field) | Stash mode (town) | Forge mode (town) |
|---|---|---|---|
| a bag item | a worn slot it fits → wear (G17–G21); the trash (FS-DQ0VV) | a worn slot it fits → wear (G19); the stash area → store (G23); the trash | the trash only |
| a worn item | the bag area → take off (G22) | the bag area → take off | the bag area → take off |
| a stash item | (no stash) | the bag area → take out (G23) | (no stash) |

G16a. **A drop anywhere else snaps back,** on a panel, on another piece or on the world: the ghost
    goes, the place is drawn as before, nothing is sent, nothing is said and no sound plays.
    **(charter default D4, D6, D7, D9, D10; the forge column's "no wear" in G16 is a v1
    pick, see G19)**
G17. **A bag item onto a worn slot wears it.** Only a slot the item fits accepts it:
    `getValidSlotsForItem`. A drop on a slot it does not fit snaps back. **(charter default D4)**
G18. **The slots it fits light up for the whole drag:** each one's well edged in
    `palette.interactable`, as the trash's well is when lit; the one under the pointer also takes
    the hover ring's fill. An item that fits no slot (an unknown type, armour naming no slot) lights
    none. Slots light only where a drop on them wears (G19). **(charter default D4; the look is a
    v1 pick: the trash's lit edge, already in the panel)**
G19. **Wear by drag in stash mode; none in forge mode.** In stash mode a bag item dropped on a
    worn slot it fits is worn, as in the plain inventory, and its slots light (G17, G18). In forge
    mode it snaps back and no slot lights. **(v1 pick for the forge: its bag gesture wears nothing
    either, FS-3R0CV)**
    *(Amended 2026-12-02, owner: as first written, stash mode wore nothing by drag either, after
    "Equip is not offered in stash mode" (FS-VPD8Y R38). The owner asked for the wear on trying
    it ("那就改成可以裝備"). R38 still holds for right-click, `E` and double-click, which store
    there; only the drop, which names its target, wears.)*
G20. **Which slot it lands in is the equip rule's, not the drop's** (`equipSlotFor`, as right-click
    today): a ring dropped on either ring slot goes to the first empty ring slot, or ring 1 when
    both are worn; a consumable dropped on any consumable slot goes to the first empty one, and
    with all three full the drop wears nothing and shows "All consumable slots are full"; a weapon
    or an armour piece has one slot. A worn item there swaps out to the bag (R16). The same rule
    holds in the town, though its request carries a slot. **(charter default D5: a run's equip
    message carries no slot, so the server chooses; one rule in every world)**
G21. **A bag item the overlay drinks on right-click** (an antidote, a Restoring Draught, in a run)
    is worn when dropped on a consumable slot: a drop names a slot, so it is a wear, never a drink.
    Double-click on it drinks (G1). **(v1 pick: a drag that drank would surprise; escalation
    candidate)**
G22. **A worn item onto the bag area is taken off** to the bag (R17). A full bag refuses it with
    "Your bag is full." as today, the item staying worn. This holds in plain, stash and forge
    mode, as right-click takes off in all three. **(charter default D6; the forge is a v1 pick:
    FS-3R0CV R11 already takes a worn item off there, and no forge target is added)**
G23. **With the stash open:** a bag item dropped on the stash area is stored; a stash item dropped
    on the bag area is taken out. A worn item dropped on the stash area snaps back: take it off
    first, as with right-click today. A stash item dropped on a worn slot or the trash snaps back.
    **(charter default D7)**
G24. **A drop anywhere on the area counts; no cell is aimed at.** The bag area is the bag grid's
    visible rectangle and the stash area is the stash grid's (`ItemGrid.grid`): the cells shown,
    full or empty, and the gaps between them. There is no per-cell placement: the item goes to the
    first empty position, which is the end of its list, as today's move does (R17, FS-VPD8Y R41);
    with Sort by type on it shows in its type group instead (S20). **(owner D8; the rectangle is a
    v1 pick: the one the wheel already treats as the grid; the header, the count, the purse line,
    the hint and the slots are not the area)**
G25. **An area lights while it would take the drop:** while the pointer is over an area that
    accepts the dragged item, a 1 px `palette.interactable` outline is drawn round that grid's
    rectangle; off it, none. **(v1 pick: the trash lights only under the pointer too; a 60-cell
    outline for the whole of every drag would be noise)**
G26. **A drop on its own side does nothing:** a bag item on the bag area, a stash item on the stash
    area, a worn item on any worn slot. Cells are not rearranged by drag. **(charter Out of scope)**
G27. **The trash takes bag items only** and lights only for one (FS-DQ0VV R4, R10). A worn or a
    stash item over the trash does not light it, and dropped there snaps back. **(charter default
    D10; code: today any drag lights it, since only bag items drag)**
G28. **A drop is the same change as the gesture.** It calls the overlay's own `equip`, `unequip` or
    `move` with the item as it is held at the release, found again by id, so every pre-check,
    notice, optimistic draw, busy line, refusal, reload and the `item_swap` sound are the ones
    right-click gets (R16–R17, R20, R42–R43, FS-VPD8Y R39–R42, FS-AND39 R7). A drop under a status
    line, or after the destroy confirm opened, does nothing. A listed, settling or still-delving
    item may be dragged and is refused at the drop with today's words. **(charter default D1, D10;
    code)**
G29. **Every world.** Drag to wear and drag to take off work in the town, a run and a field world;
    the stash's drags only where the stash is, in the town (FS-VPD8Y R43). **(charter default D9)**
G30. **Drag to the trash is unchanged** (FS-DQ0VV): bag items only, the same pre-checks, the same
    confirm. In stash and forge mode too. **(charter default D10)**

#### D. Words, sounds and bounds

G31. **The hints say "Double-click, right-click or E:"** where they say "Right-click or E:" today,
    in all four (`GEAR_HINT`, `DRINK_HINT`, `STASH_HINT`, `FORGE_HINT`), and the stash's reads
    "Double-click, right-click or E: store, take out or take off" so it stays about as long as it
    was. Dragging is not named in the hint, as the trash's drag is not. `HINT_H` and the layout do
    not change: each hint draws in at most three lines at every size the layout tests use; one
    that would need a fourth is shortened after its colon and reported. **(v1 pick: the charter
    asks for consistent wording; the room is three lines)**
    *(Amended 2026-12-02, review: the sizes the hints are held to are the client's reachable logical
    views, 1080 to 1280 wide by 720 tall (`src/render/viewport/viewport.ts`), where each of the four
    draws in two lines. The smaller sizes in the layout tests' table (800 × 500, 640 × 400) are not
    reachable and are not held to this: there the stash's and the forge's hints already needed a
    fourth line before this change, and nothing is shortened for them.)*
G32. **No new sound and no new art asset.** A sent wear, take off or move plays `item_swap` as
    today; a snap back and a refusal play nothing. **(v1 pick, the charter's stated default)**
G33. **Client only.** No change to `game-server/`, a `.proto`, `openapi.yaml`, the generated client
    or the database. **(charter Bounds)**
G34. **No new ADR.** **(charter default D11)**
G35. **Mouse only.** Touch input is not handled. **(charter Out of scope)**

### User Stories

1. As a player, I want to double-click a bag item to wear it, so that I gear up the way other games taught me.
2. As a player, I want to double-click a worn item to take it off, so that one gesture works both ways.
3. As a player at the stash chest, I want to double-click an item to send it across, so that storing loot is quick.
4. As a player, I want right-click and `E` to keep working, so that nothing I learned is lost.
5. As a player, I want a single click to do nothing and never lag, so that selecting or mis-clicking costs nothing.
6. As a player, I want a double-click to be refused exactly where a right-click is, so that the rules are one set.
7. As a player in a run, I want to double-click an antidote to drink it, so that it matches right-click.
8. As a player at the forge, I want a double-click to lay an item on the anvil or take it back, so that the gesture there is the forge's.
9. As a player, I want Ctrl+Alt + click to keep linking and never count as half a double-click, so that linking twice wears nothing.
10. As a player, I want to drag a bag item onto its slot to wear it, so that I can put gear where I see it belongs.
11. As a player, I want the slots an item fits to light up while I drag it, so that I know where it can go.
12. As a player, I want a drop on a wrong slot or on nothing to put the item back, so that a slip costs nothing.
13. As a player with two rings worn, I want a ring dropped on either ring slot to follow the same rule as right-click, so that the result is never a surprise the server undoes.
14. As a player with three potions slotted, I want a fourth dropped on a slot refused with the same words, so that I know why.
15. As a player, I want to drag a worn item onto the bag to take it off, so that undressing mirrors dressing.
16. As a player with a full bag, I want that drop refused with "Your bag is full.", so that nothing is lost.
17. As a player at the stash chest, I want to drag a bag item onto the stash to store it and a stash item onto the bag to take it out, so that moving feels like moving.
18. As a player, I want a drop anywhere on the bag or the stash to count, so that I do not have to aim at a cell.
19. As a player with Sort by type on, I want a dropped item to show in its type group, so that both sides stay tidy.
20. As a player, I want the area I am about to drop on to light, so that I know the drop will count.
21. As a player, I want worn gear dropped on the stash refused, so that the rule is the same as right-click: take it off first.
22. As a player in the tower or a field, I want drag to wear and take off to work there too, so that the bag behaves the same everywhere.
23. As a player, I want the drag to the trash unchanged, so that destroying stays deliberate and only for bag items.
24. As a player with the destroy confirm open, I want double-click and drag to do nothing, so that I cannot act behind it.
25. As a player dragging over the world, I want no attack, cast or step, so that organising gear never swings a sword.
26. As a player in town while a change is being saved, I want double-click and drag to wait like right-click does, so that changes do not pile up.
27. As a player, I want a listed item refused at the drop with the usual words, so that I learn why it will not move.
28. As a player, I want the hint under the bag to name double-click, so that I can find the gesture.
29. As the server, I want to hear only the equip, unequip and move it already knows, so that no contract moves.

### Acceptance Criteria

- [ ] Two left presses on the same bag item within 350 ms hand `onEquip` that item (or `onDrink` where right-click drinks it); on a worn slot, `onUnequip`; in stash mode `onMove` to the other side; in forge mode they lay or take back. The result equals a right-click's in every case.
- [ ] Two presses 351 ms apart, on two different items, or on an empty cell or slot, do nothing. A single left click does nothing and nothing is delayed.
- [ ] A third press right after a double-click does not act again; a fourth does (on the item then under the pointer).
- [ ] A link press links as today and is neither half of a double-click; a right press or `E` between two left presses breaks the pair.
- [ ] A double-click does nothing under a status line, on a destroy-pending item, under another UI piece and while the destroy confirm is open; a full bag, a full stash, an item not free and full consumable slots give the same notice as right-click.
- [ ] A press on a worn item, and in stash mode on a stash item, that moves past 6 px starts a drag with the trash drag's ghost and draws the item's own place faint; within 6 px it does not. The anvil, an empty cell and an empty slot drag nothing.
- [ ] No drag starts under a status line, for a destroy-pending item, on a link press, or while the destroy confirm is open.
- [ ] While a bag item is dragged in the plain inventory, exactly the slots `getValidSlotsForItem` names are lit, in stash mode too; in forge mode none is.
- [ ] A bag item dropped on a slot it fits hands `onEquip` the item with the slot `equipSlotFor` gives (a ring on ring 2 with ring 1 empty lands in ring 1), the worn item there going to the bag; with every consumable slot full it shows "All consumable slots are full" and wears nothing; an antidote dropped on a consumable slot is worn, not drunk.
- [ ] A bag item dropped on a slot it does not fit, on the bag, on a panel's ground or on the world does nothing: nothing handed on, the cell drawn as before.
- [ ] A worn item dropped anywhere on the bag grid's rectangle (a full cell, an empty cell, a gap) hands `onUnequip`; with `mayUnequip` false it stays worn. This holds in plain, stash and forge mode.
- [ ] In stash mode a bag item dropped anywhere on the stash grid's rectangle hands `onMove(item, "stash")` and a stash item dropped on the bag grid's hands `onMove(item, "bag")`; `mayMove` false leaves it. A worn item dropped on the stash, and a stash item dropped on a slot or the trash, do nothing.
- [ ] A moved or taken-off item is at the end of its list; with Sort by type on it is drawn in its group.
- [ ] The accepting area is outlined only while the pointer is over it during a drag it accepts.
- [ ] The trash lights and takes a drop only for a dragged bag item; a bag item dropped on it still reaches `mayDestroy` / `onDestroyAsk` in every mode.
- [ ] A drag of a worn or stash item ends silently when a state no longer holds it there, on `blur`, on a release off the canvas, when the destroy confirm opens and when the overlay closes.
- [ ] During any drag the tip, ring and labels are hidden, the sort button answers nothing, and a release over the world reaches no world input.
- [ ] A drop under a status line does nothing.
- [ ] The four hints begin "Double-click, right-click or E:"; each fits three lines at every tested size; `HINT_H` is unchanged.
- [ ] With Sort by type on, every double-click and every drag acts on the item its cell drew.
- [ ] In a run and a field, drag to wear and take off send the same `equip` / `unequip` with `item_entity_id` only; `item_swap` plays once per sent change and never on a snap back.
- [ ] `git diff` touches nothing under `game-server/` or `game-client/src/api/generated/`.
- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint` and `npm run lint:fence` pass in `game-client`.

### Edge States

- **Empty bag, empty stash:** the area still takes a drop (its rectangle is the grid's, empty wells
  and all).
- **Scrolled or over-capacity grid:** the area is the visible rectangle; the item goes to the end
  of the list, which may be out of view, and the grid is not scrolled to it. Whether a full bag or
  stash takes it is the source's pre-check, unchanged.
- **The cell changes between the two presses** (a state, a load, Sort by type regrouping): the
  second press is on another item id, so it is a first press. No wrong item is acted on.
- **The first press's move starts a drag, released on its own cell:** a snap back; the next press
  is a first press.
- **A double-click whose change is in flight in town:** the busy line is up, so further presses do
  nothing until it clears (R42).
- **Double-click on an antidote, twice quickly:** two drinks are asked, as two right-clicks ask.
- **A ring dropped on ring 2 while ring 1 is empty:** it shows in ring 1 at once; that is the rule
  (G20), not a bug.
- **An item above the character's level dropped on its slot:** as right-click: the slot lights,
  the wear is asked, and the run's server refuses it with its message (R19).
- **Bag full, a bag item dropped on a worn slot:** a swap is net zero and goes; into an empty slot
  it frees a cell (R20).
- **The dragged item leaves mid-drag** (a state takes the worn item, a load drops the stash item):
  the drag ends, nothing is handed on (G15).
- **The status line appears mid-drag** (a load begins): the drag goes on; its drop does nothing
  (G28).
  *(Amended 2026-12-02, review: this holds for the new drops, a wear, a take off and a move, which
  are refused at the release. A bag item dropped on the trash under such a line still asks to
  destroy, as FS-DQ0VV has it: G30 outranks G28's general sentence.)*
- *(Added 2026-12-02, review)* **Another piece drawn over a slot or a grid** (the party panel, the
  controls panel): where it is the top object under the pointer, no slot and no area lights or takes
  the drop; the drop is on that piece and snaps back (G16a). The trash is as FS-DQ0VV has it.
- **The menu or another screen-owning piece opens mid-drag:** the drag ends silently (FS-DQ0VV
  R13).
- **Released off the canvas, or the window loses focus:** the drag ends silently.
- **Release of another button during a drag:** not the drag's end; nothing happens.
- **Forge mode, the laid item's faint bag cell dragged:** only the trash takes it, as today.
- **Stash mode closes, or the world changes, mid-drag:** the drag ends with the overlay.
- **Small window:** the ghost is a bag cell's side at that size; targets are the rectangles as
  laid out.
- **Two tabs, or a refusal from the server after the optimistic draw:** as right-click: the notice
  and the reload (R43, FS-VPD8Y R42).
- **A trackpad's light double tap** is two presses like any other; a touch screen is out of scope.

### Out of Scope

- Rearranging bag or stash cells by drag, and any per-cell position (owner D8).
- Choosing the exact ring or consumable slot by where the drop lands: a run's equip message
  carries no slot, so it needs game-service.
- Dragging worn gear straight into the stash, and wearing straight from the stash.
- Wearing by drag in forge mode (G19), and any drag onto or off the anvil.
- Touch input, and a keyboard way to drag.
- A snap-back animation, a drop sound, a new cursor, or naming the drag in the hint.
- Changing the 6 px drag threshold, the trash, the destroy confirm or the sort button.
- The container view (a corpse's, chest's or sack's contents): its take is unchanged.
- Any change to `game-server/`, the wire, the HTTP contract or the database.

## Change: The Spire's objects speak → FS-310T5
