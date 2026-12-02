# FS-DQ0VV: Destroy a bag item

> Status: shipped · SPECIFICATION.md: `game-client/SPECIFICATION.md` "### Character" (destroy a bag item), `game-server/game-service/SPECIFICATION.md` "### Gameplay actions" (destroy a bag item in a run or a field world; amended 2026-12-02, was "in a run"), `game-server/items-service/SPECIFICATION.md` "## Inventory" (destroy an owned bag item), `game-server/api-gateway/SPECIFICATION.md` "### Items" (destroy a bag item) → this FS · Related ADRs: [ADR-0080](../adr/0080-canvas-hud-icons-are-embossed-bronze-knockouts-from-one-shared-renderer.md) (the trash is a bronze knockout), [ADR-0013](../adr/0013-client-styling-is-token-only-and-the-fence-must-be-watched-to-fail.md) / [ADR-0025](../adr/0025-the-web-ui-and-the-game-canvas-have-separate-palettes.md) (canvas colour by palette token only), [ADR-0084](../adr/0084-the-interface-is-one-ui-scene-over-every-world-talking-to-the-worlds-through-a-typed-interface.md) / [ADR-0085](../adr/0085-a-moved-pieces-own-commands-go-from-the-piece-world-play-messages-stay-the-worlds.md) / [ADR-0086](../adr/0086-which-interface-goes-in-the-ui-scene-and-which-stays-in-the-world.md) (the confirm is a UI-scene piece; the run's destroy is a world-play message), [ADR-0072](../adr/0072-items-are-held-per-character-and-owned-per-account.md) (the bag is a character's), [ADR-0065](../adr/0065-only-items-in-the-stash-can-be-listed.md) (only stash items are listed), [ADR-0040](../adr/0040-players-settle-on-resolve-one-event-pair-per-player-applied-at-once.md) (per-player settlement), [ADR-0079](../adr/0079-the-acting-player-of-an-inbound-message-is-the-connections.md) (the acting player is the connection's) · No new ADR **(charter default D15)** · Builds on: [FS-HRH2J](HRH2J-gear-and-stats-overlay.md) (the inventory and its bag), [FS-VPD8Y](VPD8Y-town-stash.md) (bag and stash locations, the move's checks and refusal codes), [FS-18Z5F](18Z5F-run-gear-checkout-and-unsafe-finds.md) (checked-out gear, run finds), [FS-P9G8R](P9G8R-drink-health-potions.md) R10–R21 (the consumed record and its deletion at settlement), [FS-GV8WN](GV8WN-settle-on-resolve.md) (settle on resolve, the settlement record), [FS-GTNP8](GTNP8-listed-items-marked-in-the-gear-overlay.md) (an item's standing), [FS-1D6BX](1D6BX-sacks-and-per-kind-container-views.md) § Change: The container view closes when its player is hit (`costHealth`), [FS-TQZ5J](TQZ5J-ui-scene.md) § Change: A conversation holds the player still (one stop, then resume), [FS-3EBCA](3EBCA-hud-corner-icons.md) R18 (what a screen-owning popup refuses), [FS-WDM0X](WDM0X-interface-sound-effects.md) (dialog sounds) · Amends (each carries a `## Change: Destroy a bag item → FS-DQ0VV` stub; none is edited): FS-HRH2J R18, FS-KBA4Q R5 and R7, FS-P9G8R R10, FS-GV8WN R19, FS-R82NV § Change C2, FS-TQZ5J § Change: Phase 3 R53; and, by the amendment of 2026-12-02, FS-P9G8R R16 (a field visit now carries consumed ids) and FS-18Z5F R25 (`PublishFieldVisit` changes) · Vocabulary: § Vocabulary below, folded into the two `CONTEXT.md` files by the slices that build it

> **Decision provenance.** Promoted `--from-thread` on 2026-12-02, with no interview and no
> `challenge-me` pass, from the owner's approved /charter (2026-12-02, decisions D1–D15 and its
> Bounds). Each charter decision is marked **(charter default Dn)** with its reason. A point the
> code forces is marked **(code)**. A case the charter did not name is marked **(v1 pick)** with
> the smaller choice and its reason; those are escalation candidates in the charter report.

> **Amended 2026-12-02** by the owner, before anything shipped: two owner overrides of v1 picks,
> and the as-built record of the town endpoint. The FS is still a work order, so the affected text
> is corrected in place: each correction is marked *(Amended 2026-12-02, …)* and quotes what it
> replaced ("was: …"), and a dropped line is struck through, not deleted. Each overridden point
> is marked **(owner, 2026-12-02)**.
>
> 1. **The grid stays.** 「背包右邊怎麼可能不夠空間」 (how could there not be room right of the
>    bag?). The bag grid does not move. The trash sits one cell gap right of the last shown row's
>    last cell, may use the panel's inner padding, keeps off the panel's outer edge, and shrinks on
>    a narrow window rather than moving the grid. Built in `gearOverlayLayout.ts` `trashBeside()`;
>    at 1080 × 720 there are 53 px right of the grid to the panel's edge against the 48 a gap and a
>    cell need. Replaces R2 ("grid and trash centred together") and its acceptance row, and
>    corrects the "Bag layout" fact and the "A small window" edge state.
> 2. **Field worlds too.** 「野外也一起做」 (do the field too). Destroy works in a field world with
>    the tower's gesture, popup and close on a hit. The field visit's settlement now carries the
>    destroyed checked-out ids as its consumed ids (`FieldVisit.ConsumedItemIDs`, filled in
>    `endVisitLocked`, sent by `PublishFieldVisit`); items-service deletes them as for a run, since
>    it ignores the world type. Only the hub answers `not_in_run`. Drunk potions stay run-only, so
>    nothing else leaks into a field's consumed ids. Replaces the v1 pick R36 (an escalation
>    candidate) and corrects the Summary, the "Field visits carry no consumed ids" fact, R1, R6,
>    R22, R24, R31, R32, R33, §E and §F, the acceptance rows "not in a field world" and "refusals
>    reply `not_in_run` (hub, field, …)", the API surface notes and Out of Scope. It amends FS-P9G8R
>    R16 and FS-18Z5F R25, each of which carries the pointer stub (their text is not edited).
> 3. **As built (code).** The town endpoint is `DELETE /api/items/instances/{id}?character_id=<uuid>`
>    answering `204`; a missing, stash or foreign item answers `404 · NOT_FOUND` (R26, R28, § API
>    surface). R27's log line carries no quantity: `item_instances` has no quantity column, so one
>    row is one item.
>
> The slices that stated the old rules (I-DQ0VV-1, -2, -3, -4, -6, -7) are corrected the same way.

## Summary

A player can now get rid of an item for good. In the inventory, they press on a bag item, drag
it, and drop it on a small bronze trash beside the bag's last cell. A centred popup asks
"Destroy this item?", naming the item in its rarity's colour, and warns "It is lost for good."
Destroy removes it. Keep, or Esc, leaves it where it was. While the popup is up the player stands
still and nothing else answers. In town the item is deleted from the character's bag over REST.
In the tower, and in a field world, a checked-out item is struck off and deleted when the player's
run or field visit settles, and a find simply leaves the bag. Being hit in the tower or a field
while the popup is open closes it as Keep. *(Amended 2026-12-02, fields; was: "In the tower a
checked-out item is struck off and deleted when the player's run settles, and a find from the run
simply leaves the bag. Being hit in the tower while the popup is open closes it as Keep.")*

**Lane.** Agent-built in game-client, game-service, items-service (no migration), `items.proto`
and api-gateway, by the charter's Bounds. Wallet, ledger and marketplace are untouched. **(charter
Bounds)**

## Facts (verified 2026-12-02 at e39ac77f)

- **Town gear is REST.** `HubGear` → `utils/api.ts` → api-gateway `internal/gateway/item` (typed
  huma operations) → items-service. `MoveItemInstance` is the precedent: the handler checks the
  caller and the character (`refuseCharacterCheck`), the service takes the account advisory lock
  (`LockAccountTx`), reads the placement owner-scoped, and refuses in order: missing or held by
  another character → `NotFound`; worn (in any of the owner's loadouts, `wornByOwner`) →
  `ITEM_WORN`; status not `AVAILABLE` → `ITEM_NOT_AVAILABLE`. The write is conditional
  (`WHERE id AND owner_member_id AND status='AVAILABLE'`). Refusals are `FailedPrecondition` with
  an `ErrorInfo` reason, mapped by the gateway to `400 · <code>`. **(code)**
- **No delete RPC or route exists.** The only delete is `DeleteConsumedItemInstancesTx`
  (`DELETE … WHERE id = ANY($1) AND owner_member_id = $2 AND run_id = $3`), run at settlement.
  **(code)**
- **Hard delete is safe** (checked for this FS). `item_instances` has one incoming foreign key
  family, `player_loadouts`' slots, all `ON DELETE SET NULL`. `item_transfers` (000025) and
  `item_grants` (000030) hold instance ids with no FK, built to outlive the item. Marketplace
  listings and bids keep `item_id` with no FK and read summaries at request time; a missing
  instance is omitted and the Bazaar shows "Unknown relic", which drunk potions already cause.
  Mail enclosures are snapshots taken at send; a deleted source does not touch a letter.
  game-service holds instance ids only for checked-out (`IN_RUN`) gear. Ledger, wallet, stats,
  character, payment and auth hold none. A sold item keeps its id (`TransferItem` re-owns the
  row), so a buyer destroying it blanks the seller's past listing to "Unknown relic". The highest
  items-service migration is 000034; this FS adds none. **(code)**
- **One narrow race a hard delete opens**: items-service `ReturnItem` (`return_item_activity.go`)
  treats a missing row as `ReturnItemImpossible`. A Temporal retry of a `ReturnItem` whose first
  attempt committed but whose answer was lost would fail if, in between, the seller moved the
  returned item from the stash to the bag and destroyed it. Consumed potions already open the same
  window. Accepted here (R33). **(code)**
- **Only stash items are listed** (ADR-0065, FS-3R77D): `ReserveItem` refuses `ITEM_NOT_IN_STASH`.
  A `LISTED` or `PENDING_SETTLEMENT` item can still sit in the bag from before that rule, and an
  `IN_RUN` one can show in the town's bag (FS-18Z5F R38). **(code)**
- **The run bag lives in the session.** `ItemIDListComponent.ItemIDs` on the body; each item's
  `ItemComponent` has `InstanceID *uuid.UUID` (set only for checked-out gear, which is always safe)
  and `Unsafe` (a find). The owner's state carries `inventory` (`ItemState`: `entity_id`, `name`,
  `quantity`, `rarity`, `unsafe`, …) and no instance id. **(code)**
- **`use_item` is the template.** `PotionSystem.UseItem` (`internal/systems/use_item.go`) checks the
  item is in the bag, appends `{InstanceID, Item}` to the body's consumed record when it has an
  instance, removes the entity and drops it from the bag with a fresh slice, in one intent.
  `internal/game/use_item.go` refuses outside a run or out of play, and replies on the same action
  name: `{success: false, reason}` or `{success: true}`. **(code)**
- **The consumed record reaches items-service in every run outcome.** `consumedItemIDsOf` is read
  whatever item filter applies: escape (`settleEscape`), death and death by choice
  (`settleDeath`), removal on disconnect or after the grace (`RemovePlayer` settles as a death), and
  the run's end for anyone unsettled (`PublishMatchComplete` / `publishSweep`). items-service
  stores the member's items first, then deletes the consumed ids fenced by owner and run, then
  releases. An id still in the bag would be released first and missed by the fence, so the destroy
  must take the item out of the bag in the same intent. **(code)**
- **Field visits carry no consumed ids.** `PublishFieldVisit` sends none and `FieldVisit` has no
  such field; items-service releases a visit's items back to `AVAILABLE`. A destroy in a field
  would be undone. **(code)** *(Amended 2026-12-02, fields: true at e39ac77f, and no longer
  after this FS: `endVisitLocked` fills `FieldVisit.ConsumedItemIDs` from the consumed record and
  `PublishFieldVisit` sends it (R36). Potions are drunk only in a run (FS-P9G8R R3), so only
  destroyed ids ride a field visit.)*
- **The settlement record** lists consumed entries under `lost` with `reason: "consumed"`, shown
  "Used up"; a reason this client does not know shows "Lost". **(code)**
- **The client already tells a hit from a heal or a clamp**: `costHealth` (`scenes/ownHealth.ts`)
  is true only when health falls below both the last health and the new max, so taking gear off
  is no hit and a 0-damage hit is no hit. It already closes the container view on a hit. **(code)**
- **Bag layout.** The 6 × 5 grid is centred across the inventory's inner width, the purse row
  under it and the hint at the panel's foot. At 1080 × 720 the inner width is 363, the cell 44 and
  the gap 4, so the grid is 284 wide with 39.5 px each side: a cell-sized trash and its gap (48)
  do not fit in the right margin unless the grid moves. **(code)** *(Amended 2026-12-02, owner:
  the inner margin is not the only room. The trash may stand in the panel's inner padding: at
  1080 × 720 there are 53 px right of the grid to the panel's outer edge against the 48 needed, so
  the grid need not move (R2).)*

## Requirements

### A. The trash (game-client)

1. **Where.** A trash well, one bag cell in size, stands one cell gap to the right of the bag
   grid's last cell as drawn (the last cell of the last shown row: cell 30 for a bag at or under
   capacity), on that row. It never overlaps the purse row or the hint line. It shows wherever the
   inventory shows the bag in town (plain, stash mode and forge mode), in a run and in a field
   world. *(Amended 2026-12-02, fields; was: "in town (plain, stash mode and forge mode) and in a
   run.")*
   **(charter default D4)** Reason: the owner's placement. *For a scrolled over-capacity bag, the
   last shown row:* **(v1 pick)** so the trash keeps one place on the panel.
2. **Room for it: the grid stays.** *(Amended 2026-12-02, owner: 「背包右邊怎麼可能不夠空間」; was:
   "The bag grid and the trash are centred across the inner width together (six columns, a gap,
   the trash); the grid, its header and the purse row keep their alignment to the grid. The cell
   is the largest whole size at which the doll and the 30 base cells fit the panel's height and
   the six columns plus the trash fit its width. At 1080 × 720 and 1280 × 720 the cell stays 44 px
   (FS-HRH2J § Change C13). **(v1 pick)** Reason: the Facts show a centred grid leaves too little
   room; moving the block keeps the cell size.")* The trash makes no room for itself: the bag
   grid, its header, the purse row and the cell size are laid out exactly as without it (FS-HRH2J,
   § Change C13: 44 px at 1080 × 720 and 1280 × 720). The trash stands one cell gap right of the
   last shown row's last cell (past the scroll bar while the rows scroll), centred on that row. It
   may stand in the panel's inner padding and keeps 4 px off the panel's outer edge, clear of the
   frame's line. Where that room is narrower than a cell, the trash shrinks (by whole pairs of px,
   so it stays centred on its row); the grid never moves or shrinks for it. At 1080 × 720 there
   are 53 px right of the grid to the panel's edge, so the trash is a whole 44 px cell. Built in
   `gearOverlayLayout.ts` `trashBeside()`. **(owner, 2026-12-02)**
3. **Look.** An embossed bronze knockout through the shared renderer (`knockout.ts`), a new picture
   of a lidded refuse bin, centred in a dark well drawn like an empty bag cell. **(charter default
   D4, ADR-0080)** *The bin silhouette:* **(v1 pick)**, left to the owner's check.
4. **Lit while a drag is over it.** While a dragged item's pointer is over the trash, it is lit:
   the knockout tinted toward `palette.interactableBright` and the well's edge in
   `palette.interactable`, as a hovered corner icon is. Otherwise it is at rest. **(charter default
   D4)**
5. **Its label.** With no drag, a pointer resting on the trash shows a one-line label beside it,
   in the item tip's chrome: "Drag an item here to destroy it." Nothing else answers a press on it.
   **(v1 pick)** Reason: the hint line is full, and the owner's gesture has no other teacher.
6. **In field worlds too.** A field world's inventory draws the trash and drags as a run's does
   (R36). *(Amended 2026-12-02, owner: 「野外也一起做」; was: "**Not in field worlds.** A field
   world's inventory draws no trash and starts no drag (R36).")* **(owner, 2026-12-02)**

### B. The drag (game-client)

7. **Starting.** A left press (`button` 0, the link modifiers not held) on a bag item, then a move
   of more than 6 logical px from the press with the button still down, starts a drag of that
   item. A press released before that is a plain left click and does nothing, as today.
   **(charter default D5, D6)** *6 px:* **(v1 pick)**, a named constant (`DRAG_THRESHOLD`).
8. **Only bag items.** A press and move on a worn slot, a stash cell, the anvil, an empty cell or
   anything else starts no drag. **(charter default D2)**
9. **The ghost.** While dragging, a copy of the item's icon at about 0.6 alpha follows the pointer,
   centred on it, over the panels; the item's own cell is drawn faint (`UNAVAILABLE_ALPHA`); the
   item tip, the compare tips and the hover ring are hidden. **(charter default D5)**
10. **Dropping.** Releasing the left button over the trash offers the destroy (§C, after R11).
    Releasing anywhere else, on the panels or the world, ends the drag and does nothing: the ghost
    goes, the cell is drawn as before, nothing is sent and no world action fires. **(charter
    default D5)**
11. **Pre-checks at the drop.** Before the confirm opens:
    - an item whose standing is `listed` or `settling` (FS-GTNP8) is refused with the world's
      notice "A listed item cannot be destroyed." and no confirm opens **(charter default D3)**;
    - in town, an item whose standing is `inRun` is refused with the existing "That item is still
      in a delve." **(v1 pick)** Reason: the server refuses it anyway (R26), and the hub already
      says so for every other change of it (FS-18Z5F R38).
12. **No drag while the gear is busy.** In town, while the inventory shows a status line (loading,
    busy, failed; FS-HRH2J R42–43), a drag does not start. In a run, an item already pending a
    destroy (R31) does not drag. **(v1 pick)** Reason: the town's one change at a time (FS-HRH2J
    R42, FS-VPD8Y R41) covers the destroy like every other change.
13. **A drag ends early** without doing anything when the inventory closes or relays out, the world
    leaves, the dragged item leaves the bag in a new state or load, the browser window loses focus,
    or the menu or another screen-owning piece opens. **(v1 pick)**
14. **Everything else is unchanged.** Right-click and `E` wear, take off, drink, move or lay as
    today; Shift compares; the link press (Ctrl+Alt or Cmd+Option + left press) links and never
    drags, even if the pointer then moves. **(charter default D6)**
15. **A drag over the world is the overlay's.** A drag that started on the inventory owns the
    pointer until it ends: crossing the world, or releasing over it, never attacks, casts, holds a
    Shadow Shot or walks. **(v1 pick)** Reason: FS-HRH2J R8 (a press on an open panel is the
    panel's) extended to the press's whole life.

### C. The confirm (game-client)

16. **Layout.** A centred popup in the party panel's frame (`drawPanelFrame`), in the popup band
    over the gear overlay, with four rows, each centred:
    - "Destroy this item?"
    - the item's name, alone on its line, in its rarity's colour (`palette.rarity[token]`, or
      `palette.hudText` with none); a stack reads "Name ×5" in the same colour; a name too wide
      for the line is cut with "…" and never wraps;
    - "It is lost for good."
    - two buttons side by side, [Destroy] then [Keep], drawn with the party panel's button
      (`drawHudButton`).
    No ×: Keep and Esc are the ways out. **(charter default D7)** *The frame, no × and the
    button drawing:* **(v1 pick)** Reason: every other canvas window wears that frame; the owner's
    layout names no ×.
17. **Keys.** Esc is Keep. Enter does nothing. No other key answers. In the Esc order (FS-R82NV
    § Change C2) the confirm is the first step, before every window and the menu: one Esc closes
    it and nothing else. **(charter default D7)** *Its place in the order:* **(code)** nothing can
    open over it, so it is always on top.
18. **It owns the screen.** While it is open, nothing but its two buttons and Esc answers: no
    movement, attack, cast, Shadow Shot hold, dodge, sprint, skill or ability key, potion or drink
    key, `I`, `B`, `C`, `Q`, `E`, `F`, `T`, `P`, `M`, `H`, Enter into chat, link press, corner
    icon (the Menu icon included), envelope, party frame, invite prompt or ready check button, map
    mode icon, chat tab or name, or any press outside the popup. A blocker over the whole view
    under it takes every press and hover, as the menu's does (FS-3EBCA R18). The chat input takes
    no focus and keeps its draft. A refused press is silent. **(charter default D7a)** *Silent:*
    **(v1 pick)** so a stray click does not nag. The worlds learn of it through the UI's state
    (FS-TQZ5J § Change: Phase 3 R53), which gains one part, the destroy confirm open, reported by
    the piece; every world guard that reads the menu slot for its input reads that part too.
    **(v1 pick)** Reason: the worlds already hold their keys, presses and holds under the menu
    slot; one more reader of the same guards, no new list.
19. **The player is held.** On the first frame the world reads its keys with the confirm open, a
    stride in progress is stopped by one `move {vx: 0, vy: 0}`; a still player sends nothing; no
    `move` is sent while it stays open. On the first frame after it closes, the movement keys read
    as they are held, so a player still holding W walks on at once. An aim hold or a reveal hold
    in progress is let go as the confirm opens, as the menu's opening does. Nothing that is open is
    closed. **(charter default D7b)** Reason: the talk hold's rule (FS-TQZ5J R141–R147), since the
    server keeps the last velocity.
20. **The bag stays, inert.** The inventory (and the stash or forge beside it) stays drawn under
    the confirm, with no hover, tip, ring, wheel scroll or press. The dragged item's cell stays
    faint while the confirm is open. **(charter default D7c)**
21. **Keep.** Keep or Esc closes the confirm; the item is drawn as before; nothing is sent; the
    inventory answers again. **(charter default D7)**
22. **Destroy.** Destroy closes the confirm and sends the destroy (§D in town, §E in a run or a
    field world *(amended 2026-12-02, fields; was: "§E in a run")*). The item stays in its cell,
    drawn faint, until the answer (R29–R30, R31); no other gesture acts on it meanwhile. **(charter default D13)**
23. **One confirm for every item.** The same confirm for every rarity, Common to Fabled; a stack is
    destroyed whole, with no count to pick. **(charter default D8, D9)**
24. **A hit closes it as Keep (run and field).** *(Amended 2026-12-02, fields; was: "(run only).
    While the confirm is open in a run, …")* While the confirm is open in a run or a field world,
    a state in which the player's own health fell (`costHealth` true against the last state)
    closes it as Keep, with no notice and no sound of its own (the hit plays its own). A state with no fall, a heal, or
    gear clamping health to a new max does not close it. Once Destroy was pressed, a hit changes
    nothing. **(charter default D1c, D1d)** Reason: no wire change; the client already reads a hit
    this way.
25. **Sounds.** Existing effects only: `dialog_open` as the confirm opens, `dialog_confirm_heavy` on
    Destroy, `dialog_cancel` on Keep or Esc, nothing on a close by a hit or a world leaving. A
    destroy plays no `item_swap` (FS-AND39 R7 is for wear, take-off and move). **(charter default
    D14)** *Which effects:* **(v1 pick)**, the dialog effects FS-WDM0X keeps for asking, a heavy
    yes and a cancel.

### D. Destroy in town (game-client, api-gateway, items-service)

26. **items-service `DestroyItemInstance`** (new RPC in `items.proto`; caller from the
    authenticated context, never a field). In one transaction under the account advisory lock, as
    the move: the character must be the caller's (`refuseCharacterCheck`); the instance must be
    the caller's, in the `BAG` location and held by that character, else `NotFound`; worn in any of
    the owner's loadouts → `ITEM_WORN`; status not `AVAILABLE` (`LISTED`, `PENDING_SETTLEMENT`,
    `IN_RUN`) → `ITEM_NOT_AVAILABLE`. Then a **hard delete**, conditional on id, owner, character,
    `location = 'BAG'` and `status = 'AVAILABLE'`; zero rows deleted → `NotFound`. A repeat of a
    destroy that succeeded answers `NotFound`. A stash item answers `NotFound`. The whole stack goes.
    *(Amended 2026-12-02, as built: a missing, stash or foreign item answers `NotFound`, which the
    gateway answers `404 · NOT_FOUND`; one row is one item, so "the whole stack" is the one row.)*
    DDD-lite: the handler parses and formats, the service holds the rules, the SQL is only in the
    repository. **(charter default D1, D2, D9, D11)** *Hard delete:* the Facts found no reference a
    hard delete breaks beyond what consumed potions already cause (R33). *`NotFound` for D11's
    "ITEM_NOT_FOUND"*: **(v1 pick)** the code the move already answers for an item that is not the
    caller's to touch; no new code.
27. **No event, a log line.** Nothing is published: no outbox row, no notification. The service
    logs one `slog` Info line per destroy (member, character, instance id, template id, rarity).
    *(Amended 2026-12-02, as built; was: "…, rarity, quantity)": `item_instances` has no quantity
    column, so one row is one item and there is no count to log.)* **(charter default D12)** *The log line:* **(v1 pick)** so support can answer "where
    did my sword go".
28. **The gateway route** `DELETE /api/items/instances/{id}?character_id=<uuid>`, a typed huma
    operation beside the move in `internal/gateway/item/typed.go`, Bearer-secured, answering `204`
    with no body. Errors per § API surface: the domain codes pass through the existing
    `FailedPrecondition` → `400 · <code>` seam; the gateway decides no rule. The contract is
    regenerated (`make openapi client`), never hand-edited. **(charter default D1)** *DELETE with a
    query parameter and 204:* **(v1 pick)** as "Delete one of my characters" and "Withdraw a bid".
    *(Amended 2026-12-02, as built: exactly this route, `DELETE
    /api/items/instances/{id}?character_id=<uuid>`, answering `204`.)*
29. **The client call.** `utils/api.ts` gains the destroy, through the generated client. `HubGear`
    sends it as one change through its `send` (one change at a time, the busy line while in flight),
    with the item drawn faint, not removed, until the answer. **(charter default D13)**
30. **The town's answers.**
    - `204`: the item leaves the bag; nothing reloads; no notice.
    - `404 · NOT_FOUND`: no notice; the gear reloads (the item is likely already gone). **(charter
      default D11)**
    - `400 · ITEM_NOT_AVAILABLE`: "A listed item cannot be destroyed.", then the gear reloads.
      **(v1 pick)** Reason: a listing from another tab is the case a player in town can reach.
    - anything else (`ITEM_WORN`, `5xx`, network): "Could not change your gear.", then the gear
      reloads, as every hub change (FS-HRH2J R43).

### E. Destroy in a run or a field world (game-client, game-service)

*(Amended 2026-12-02, fields; was: "### E. Destroy in a run". Everything in §E holds in a field
world; what a field adds is in R36.)*

31. **The client sends** `destroy_item {item_entity_id}` through the run or the field world
    *(amended 2026-12-02, fields; was: "through the run")* (a world-play message,
    ADR-0085 Decision 1: it names an entity of the world), asked of the world by the UI scene as
    equip is. The item stays drawn faint in its cell until a state arrives without it (then it is
    gone) or a `destroy_item` refusal arrives (then it is drawn as before, with no notice). The
    run's end, or the field world's leaving, drops a pending destroy *(amended 2026-12-02,
    fields)*. **(charter default D13, D11)**
    *(Amended 2026-12-02, review S1; added: as built the replies named no item and were paired
    with the destroys in the order sent, so one lost reply cleared the wrong item.)*
    Every `destroy_item` reply names its item (`item_entity_id`), and the client ends the pending
    destroy of that item and no other: a refusal draws that item as before; a reply for an item
    with no destroy pending is ignored, so a lost reply never moves a later one onto the wrong item.
    A take still pending is drawn, so its mark (and the confirm) stay until its refusal (Edge
    States "Destroy pressed on a pending pickup").
32. **game-service `destroy_item`.** A new action constant, routed by the hub to the player's
    session like `use_item`, parsed with a required `item_entity_id`, and applied as an intent at
    the next tick. Refused with a reply on the same action name, `{success: false, reason}`:
    - `not_in_run`: the session's world is the hub, or the player is not in play (escaped, left
      behind, eliminated; `InPlay`); *(amended 2026-12-02, fields; was: "the session's world is not
      a run (the hub, a field)")*
    - `item_not_found`: the entity is not in the player's bag (unknown, worn, already destroyed).
    On success, in one intent, as `PotionSystem.UseItem` without the use: when the item has an
    `InstanceID`, the body's consumed record gains it, marked destroyed; the item entity is
    removed; its id leaves the bag (a fresh slice). The reply is `{success: true, item_entity_id}`
    *(amended 2026-12-02, review S1: every reply names its item, a refusal as `{success: false,
    reason, item_entity_id, message}`, and a failure no reason names is refused `destroy_failed`
    rather than left unanswered; was: "`{success: true}`")*. The next state
    has no such item. A whole stack goes. **(charter default D1, D1a, D1b, D9, D11)** *Refusal
    reasons and the in-play check:* **(code)** `use_item`'s pattern; the Facts show a destroy after
    resolve would never be reported, and an id left in the bag would be released, not deleted.
33. **A checked-out item ends deleted in every run outcome** through the consumed record, which
    already rides every settlement: escape, death, death by choice, removal on disconnect or after
    the grace, a party member settling apart from the rest, and the run's end for anyone unsettled.
    items-service deletes it in the member's extraction transaction as a drunk potion
    (FS-P9G8R R17–R20); nothing new is built there. The gaps FS-P9G8R and FS-GV8WN already accept
    stay accepted: a reclaim before a late settlement lands (GV8WN R26), a pod lost before the
    outbox commit (GV8WN R10), the dev room trial (which never settles). The `ReturnItem` retry
    race (Facts) is accepted too. **(charter default D1a)** Reason: verified in the Facts. In a
    field world the visit's settlement carries it the same way (R36). *(Amended 2026-12-02,
    fields.)*
34. **A run find leaves the bag and nothing else.** It has no instance, so it joins no record and
    no settlement; it is not listed in the settlement record. **(charter default D1b)** *Not
    listed:* **(v1 pick)** the record tells what happens to town gear.
35. **The settlement record says "Destroyed".** A destroyed checked-out item is listed under `lost`
    with `reason: "destroyed"` (a new value, `SettlementLostDestroyed`), and the record marks it
    "Destroyed" in the consumed tone. An older client shows its "Lost". The ids sent to
    items-service are unchanged (`consumed_item_ids`), so the proto and items-service do not
    change for the run. **(v1 pick)** Reason: "Used up" would be false for a sword.

### F. Field worlds, and where it does not exist

*(Amended 2026-12-02, fields; was: "### F. Where it does not exist".)*

36. **Field worlds: as the tower.** *(Amended 2026-12-02, owner: 「野外也一起做」; was: "**Field
    worlds.** No trash, no drag; game-service refuses `destroy_item` there (`not_in_run`).
    **(v1 pick, escalation candidate)** Reason: the charter names the town and the tower; a
    field's settlement carries no consumed ids, so a destroy there would come back.")* A field
    world's inventory draws the trash and drags as a run's (R1–R15); the confirm, its hold and its
    close on a hit are the run's (R16–R25); game-service applies `destroy_item` there as in a run
    (R32), and only the hub answers `not_in_run`. A destroyed checked-out item joins the body's
    consumed record, marked destroyed. When the visit ends, `endVisitLocked` fills
    `FieldVisit.ConsumedItemIDs` from that record and `PublishFieldVisit` sends it as the
    `items.extracted` event's `consumed_item_ids`. items-service deletes those ids in the member's
    extraction transaction as for a run, fenced by owner and the visit id (the visit id is the run
    id, FS-18Z5F R3); it ignores the world type, so it does not change. A field find leaves the
    bag and nothing else (R34). Potions are drunk only in a run (FS-P9G8R R3), so a field visit's
    consumed ids hold destroyed items only: no drunk potion leaks into a field's settlement. This
    amends FS-P9G8R R16 ("Field visits carry none") and FS-18Z5F R25 ("`PublishFieldVisit` is
    unchanged"). **(owner, 2026-12-02)**
37. **Worn gear and the stash.** Never destroyed: they cannot be dragged (R8); the server refuses
    them (R26, R32). **(charter default D2)**
38. **No other drag target.** Dragging onto a cell, a slot, the stash, the anvil or the world does
    nothing. The general inventory drag charter stays shelved. **(charter default D5)**

### G. Copy

39. Every line, exactly: "Destroy this item?", "It is lost for good.", "Destroy", "Keep", "A listed
    item cannot be destroyed.", "Drag an item here to destroy it.", "Destroyed" (record mark).
    Reused: "That item is still in a delve.", "Could not change your gear.". No lore in a refusal
    (game-client/CONTEXT.md), no emoji. **(charter default D3, D7)**

## Vocabulary

- **destroy** (verb, both contexts): the player removing an item from their bag for good, on
  purpose. Not *drop* (nothing lands on the ground; players still cannot drop items, FS-18Z5F)
  and not *consume* (nothing is used). In game-service a destroyed checked-out item joins the
  *consumed record* (FS-P9G8R) because that record means "delete at settlement", marked destroyed.
- **trash** (game-client): the bronze well beside the bag that a dragged item is dropped on.
- **destroy confirm** (game-client): the popup that asks before a destroy; it owns the screen while
  open.

## User Stories

1. As a player with a full bag in town, I want to throw away junk I will never wear, so that I have room for what matters.
2. As a player in the tower with a full bag, I want to destroy a worthless item where I stand, so that I can pick up a better find.
3. As a player, I want to drag an item onto a trash beside my bag, so that throwing it away feels like a physical act and not a menu hunt.
4. As a player, I want the trash to light up when my dragged item is over it, so that I know a release will land.
5. As a player, I want a translucent copy of the item under my pointer while I drag, so that I can see what I am about to throw away.
6. As a player, I want a release anywhere but the trash to do nothing, so that a slipped drag never costs me an item.
7. As a player, I want to be asked before anything is destroyed, so that one careless drag is not final.
8. As a player, I want the confirm to name the item in its rarity's colour, so that I notice when I am about to throw away something rare.
9. As a player, I want a long name cut short on one line, so that the confirm keeps its shape.
10. As a player throwing away a stack, I want to see "×5" beside the name, so that I know the whole stack goes.
11. As a player, I want Esc to mean Keep and Enter to do nothing, so that a reflexive key never destroys anything.
12. As a player, I want to stand still while the confirm is up, so that I do not walk into danger while deciding.
13. As a player who kept W held, I want to walk on as soon as the confirm closes, so that I do not need to press again.
14. As a player in the tower, I want a hit to close the confirm as Keep, so that a fight takes over and I decide again when it is safe.
15. As a player who pressed Destroy, I want it to go through even if I am hit a moment later, so that the outcome matches what I chose.
16. As a player, I want every other key and click ignored while the confirm is open, so that I cannot act by accident behind it.
17. As a player, I want my bag still visible behind the confirm, so that I keep my bearings.
18. As a player, I want the item drawn faint until the destroy is confirmed, so that I can tell it is on its way out.
19. As a player, I want a listed item refused with a plain reason, so that I do not destroy something on the Bazaar.
20. As a player, I want an item that is still in a delve refused in town, so that the run that holds it settles cleanly.
21. As a player, I want worn gear and stash items never to drag to the trash, so that I only throw away what I carry.
22. As a player, I want right-click, E, Shift-compare and the chat link press to work as before, so that the drag costs me nothing I had.
23. As a player, I want the trash to say what it is for when I rest the pointer on it, so that I find the gesture.
24. As a player in a run, I want the settlement record to say "Destroyed" for gear I threw away, so that the record is honest about where it went.
25. As a player, I want a destroyed checked-out item gone from town whether I escape, die or disconnect, so that the destroy means the same in every ending.
26. As a player whose destroy was refused in the tower, I want the item back to normal with no fuss, so that the state I see is the truth.
27. As a player with two tabs open, I want a destroy of an item already gone to just refresh my bag, so that I see the truth without an alarming error.
28. As a buyer of a relic, I want to be able to destroy it like anything else I own, so that a bought item is truly mine.
29. As the economy owner, I want a destroyed item hard-deleted from items-service, so that no live row lingers for a thing that no longer exists.
30. As the economy owner, I want the server to refuse a destroy of anything not in the caller's own character's bag, unworn and available, so that a crafted request cannot delete a listed, worn or another player's item.
31. As an operator, I want one log line per destroy, so that I can answer a player who asks where their item went.
32. As a party member, I want my destroy to settle with my own settlement, so that it does not wait on the rest of the party.
33. As a player in a field world with a full bag, I want to destroy an item there as in the tower, so that I need not walk back to town to make room. *(Amended 2026-12-02, fields.)*

## Acceptance Criteria

- [ ] The trash shows beside the bag's last cell, on its row, in town (plain, stash mode and forge mode), in a run and in a field world; it overlaps neither the purse row nor the hint; the bag grid, its place and its cell size are as without the trash (44 px cells at 1080 × 720 and 1280 × 720); the trash keeps off the panel's outer edge and, where the room is short, shrinks below a cell while the grid stays. *(Amended 2026-12-02; was: "in a run; not in a field world; … at 1080 × 720 and 1280 × 720 the bag cells stay 44 px", under R2's centred grid.)*
- [ ] The trash is drawn by `knockout.ts` as an embossed bronze knockout, colour from palette tokens only; it lights while a dragged item is over it; resting on it with no drag shows "Drag an item here to destroy it.".
- [ ] Left press + move past 6 px on a bag item drags a translucent ghost of it; its cell draws faint; tips and the hover ring hide.
- [ ] A press and move on a worn slot, a stash cell, the anvil or an empty cell drags nothing; a link press never drags; right-click, `E`, Shift-compare and plain left click behave as before.
- [ ] Releasing off the trash does nothing and sends nothing; in a run it never attacks or casts.
- [ ] Dropping a `LISTED` or `PENDING_SETTLEMENT` bag item on the trash shows "A listed item cannot be destroyed." and opens no confirm; in town an `IN_RUN` item shows "That item is still in a delve.".
- [ ] Dropping a free item opens the confirm: "Destroy this item?", the name on its own line in its rarity colour (`hudText` with none), "×N" for a stack, cut with "…" when too wide, "It is lost for good.", [Destroy] [Keep].
- [ ] Esc and Keep close it and nothing is sent; Enter does nothing; `dialog_open`, `dialog_confirm_heavy` and `dialog_cancel` play as R25 says.
- [ ] While it is open: a held W is stopped by one `{0, 0}` and nothing more is sent; every key, corner icon, chat entry, link press and press outside the popup does nothing; the bag is drawn but inert. After it closes with W held, `{vx: 0, vy: -1}` is sent on the next frame.
- [ ] In a run or a field world *(amended 2026-12-02; was: "In a run")*, a state that costs the player health closes the confirm as Keep with no notice; a heal, a 0-damage state or a clamp to a new max does not; a hit after Destroy was pressed does not undo it.
- [ ] Town: Destroy sends `DELETE /api/items/instances/{id}?character_id=…`; the item draws faint until `204`, then leaves the bag; `404` reloads silently; `400 · ITEM_NOT_AVAILABLE` shows the listed line and reloads; any other failure shows "Could not change your gear." and reloads.
- [ ] items-service: the caller's own character's `AVAILABLE`, unworn bag item is hard-deleted (the whole stack); a stash, foreign, other-character, missing or repeated id answers `NotFound`; a worn one `ITEM_WORN`; a `LISTED`, `PENDING_SETTLEMENT` or `IN_RUN` one `ITEM_NOT_AVAILABLE`; nothing is published; one `slog` line is logged (no quantity, R27, amended 2026-12-02); no migration is added.
- [ ] api-gateway: the operation is in `openapi.yaml` and the generated client, regenerated not hand-edited, with the errors of § API surface.
- [ ] Run: `destroy_item` removes the item from the bag in the next state and replies `{success: true}`; a checked-out item's instance id is in that player's `consumed_item_ids` at settlement for escape, death, death by choice, disconnect removal, per-player settlement and the run's end sweep (game-service tests per outcome); a find joins nothing; refusals reply `not_in_run` (hub, out of play) or `item_not_found` (not in the bag, worn, repeated). *(Amended 2026-12-02, fields; was: "`not_in_run` (hub, field, out of play)".)*
- [ ] Field *(amended 2026-12-02)*: `destroy_item` in a field world removes the item from the bag in the next state and replies `{success: true}`; a destroyed checked-out item's instance id is in that visit's `FieldVisit.ConsumedItemIDs` and the `items.extracted` event's `consumed_item_ids` (game-service test), and items-service deletes it; a field find joins nothing.
- [ ] The settlement record lists a destroyed checked-out item under `lost` with `reason: "destroyed"`, marked "Destroyed".
- [ ] `make test` in items-service, game-service and api-gateway; `npm test`, `npx tsc --noEmit`, `npm run lint` and `npm run lint:fence` in game-client pass.

## Edge States

- **Item gone mid-drag** (a run state without it, a town reload without it): the drag ends, nothing
  happens.
- **Item gone while the confirm is open** (a run state without it): the confirm closes as Keep,
  silently.
- **World leaves while the confirm is open** (a match found, a field gate, Change character, the
  run's end, the disconnect notice's return to menu): the confirm closes with its world, nothing
  sent. The run's end clears it silently (FS-TQZ5J R58).
- **Destroy pressed, then the player dies before the next tick**: the intent meets `InPlay` false
  and is refused `not_in_run`; the item settles with the death (kept if checked out, lost if a
  find); the client draws it as before until the run's end.
- **Destroy pressed on a pending pickup** (taken, not yet in the server's bag): `item_not_found`;
  the item draws as before; the next state is the truth.
- **Two tabs, one item**: the second destroy answers `404`; that tab reloads with no notice.
- **Listed from another tab after the load**: `400 · ITEM_NOT_AVAILABLE` → the listed line, reload.
- **Forge mode, the laid item destroyed**: on `204` it leaves the bag and the anvil empties
  silently, as FS-3R0CV R19 empties it when a load no longer holds the item. **(v1 pick)**
- **Over-capacity bag in town** (more than 30): the trash sits beside the last shown row's last
  cell; scrolling moves the rows, not the trash.
- **A small window**: the grid and its cell are laid out as without the trash; the trash
  shrinks to the room left to the panel's edge (R2). *(Amended 2026-12-02, owner; was: "the cell
  steps down so the six columns and the trash fit (R2); at the smallest cell the trash is still a
  cell.")*
- **Stash mode**: the player is already held by the stash (FS-VPD8Y § Change: Opening the stash
  holds the player still); the confirm's hold adds nothing; closing the confirm leaves stash mode
  open.
- **Invite prompt or ready check arriving under the confirm**: shown, not pressable until it
  closes; the ready check runs on its own clock.
- **A hit and Destroy close together**: whichever the client handles first wins. A state that
  costs health before the press closes the confirm as Keep; a press handled first sends the
  destroy, and the later hit changes nothing (R24).
- **Dev room trial**: a destroyed checked-out item is not deleted (the trial never settles);
  dev-only, accepted.
- **A sold relic destroyed by its buyer**: the seller's past listing shows "Unknown relic", as for
  a drunk potion.
- **Disconnect with a run destroy in flight**: if the intent landed, the item is in the consumed
  record and goes at the removal's settlement; if not, it is still carried and settles as such.
- **A field visit ends with a destroy in flight** (a gate, a disconnect, a character switch):
  if the intent landed first, the id rides the visit's consumed ids and is deleted; if the visit
  ended first, the intent finds no body and does nothing, and the item is released with the rest.
  *(Amended 2026-12-02, fields.)*

## API surface

### REST (api-gateway)

| Op | Method + Path | Query/Params | Request body | Response | Errors |
|----|---------------|--------------|--------------|----------|--------|
| `destroy-item-instance` | `DELETE /api/items/instances/{id}` | path `id` (uuid, the instance); query `character_id` (uuid, required: the character whose bag holds it) | none | `204`, no body | `401 · UNAUTHENTICATED`; `400 · ITEM_WORN` (in a loadout); `400 · ITEM_NOT_AVAILABLE` (listed, pending settlement or in a run); `404 · NOT_FOUND` (not the member's, not in that character's bag, a stash item, already destroyed, or a character not the member's); `422 · VALIDATION_FAILED` (a malformed id or character id); `500 · INTERNAL_ERROR`; `503 · SERVICE_UNAVAILABLE` (items-service down) |

Identity comes from the token only. The route's description names the refusals by code, as the
move's does. *(Amended 2026-12-02, as built: exactly this route, `DELETE
/api/items/instances/{id}?character_id=<uuid>`, answering `204`; a missing, stash or foreign item
answers `404 · NOT_FOUND`.)*

### gRPC (items-service, `items.proto`)

| RPC | Request | Response | Refusals |
|-----|---------|----------|----------|
| `DestroyItemInstance` | `item_instance_id`, `character_id` (no caller field) | empty message | `Unauthenticated`; `InvalidArgument` (bad ids); `NotFound` (as the 404 row, and an unavailable character as the move's `refuseCharacterCheck` answers); `FailedPrecondition` + `ErrorInfo` reason `ITEM_WORN` / `ITEM_NOT_AVAILABLE` |

### WebSocket (game-service ↔ client)

| Direction | Action | Payload | Notes |
|-----------|--------|---------|-------|
| client → server | `destroy_item` | `{ item_entity_id: string }` | the acting player is the connection's (ADR-0079); in a run or a field world *(amended 2026-12-02)* |
| server → client | `destroy_item` | `{ success: true, item_entity_id: string }` or `{ success: false, reason: "not_in_run" \| "item_not_found" \| "destroy_failed", item_entity_id: string, message: string }` | sent only to the actor; `not_in_run` only in the hub or out of play *(amended 2026-12-02; a field applies it)*; the reply names the item it answers, and `destroy_failed` is any failure the other two do not name *(Amended 2026-12-02, review S1; was: "`{ success: true }` or `{ success: false, reason: "not_in_run" \| "item_not_found" }`")* |
| server → client | `settlement` | `lost[].reason` gains `"destroyed"` | FS-GV8WN R19's message, one new value |

### Event (game-service → items-service) *(amended 2026-12-02, fields)*

| Event | Change |
|-------|--------|
| `items.extracted` from a field visit (`PublishFieldVisit`) | `consumed_item_ids` (the existing field FS-P9G8R added) now carries the visit's destroyed checked-out ids, where it was always empty; the shape is unchanged and items-service does not change (it deletes consumed ids whatever the world) |

## Out of Scope

- ~~Destroy in field worlds (R36), and a field visit carrying consumed ids.~~ *(Amended
  2026-12-02, owner: both are in scope now, R36.)*
- Destroying worn gear or stash items, or a stash-side trash.
- Partial stacks (a count to destroy).
- Dropping an item on the ground, other players picking it up, or a salvage / sell-for-gold
  return. Nothing comes back from a destroy.
- Any other drag: reordering, dragging to equip, to the stash, to the anvil or to another window
  (the inventory drag charter stays shelved).
- An undo, a recycle bin, or a stronger confirm for rare items.
- A notification, event, ledger entry or marketplace effect (D12).
- Hardening `ReturnItem` against a missing row, or tombstoning deleted instances.
- New sound or art assets beyond the code-built trash knockout.
- Changing the hint lines.

## Change: Double-click and drag → FS-HRH2J
