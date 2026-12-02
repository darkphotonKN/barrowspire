# FS-PG5A4: Tutorial cards

> Status: work-order · SPECIFICATION.md: `game-client/SPECIFICATION.md` "### Onboarding" (tutorial cards), `game-server/auth-service/SPECIFICATION.md` "### Membership" (keep the tutorial cards a member has seen), `game-server/api-gateway/SPECIFICATION.md` "### Integration patterns" (member tutorial-card routes) · Related ADRs: [ADR-0111](../adr/0111-tutorial-seen-state-is-the-accounts-an-opaque-card-id-set-kept-by-auth-service-and-marked-at-least-once.md) (seen is the account's, an opaque card-id set in auth-service, at least once), [ADR-0013](../adr/0013-client-styling-is-token-only-and-the-fence-must-be-watched-to-fail.md) (tokens only), [ADR-0025](../adr/0025-the-web-ui-and-the-game-canvas-have-separate-palettes.md) (the canvas palette), [ADR-0075](../adr/0075-every-arrival-in-a-place-plays-the-arrival-card-through-one-shared-piece.md) (the arrival card), [ADR-0009](../adr/0009-idempotency-belongs-to-the-caller.md) · Related FS: [FS-0CQS4](0CQS4-hidden-finds-and-the-reveal-key.md) §F (the reveal key), [FS-DQ0VV](DQ0VV-destroy-a-bag-item.md) R18 (a piece that owns the screen), [FS-PQ2TW](PQ2TW-arrival-card.md), [FS-0XMCP](0XMCP-hub-destination-gates.md) R24 (the Elder's tale), [FS-1819Q](1819Q-dev-gallery.md) (the gallery) · Surface: game-client, api-gateway, auth-service, common (auth.proto)

> **Decision provenance.** Promoted `--from-thread` on 2026-12-02, with no interview and no
> `challenge-me` pass, from the owner's approved /charter `spire-objects-speak`, item 2 (decisions
> D1–D7; D3 is the owner's override, server-side per account; server work In: "do the whole thing,
> including the server work"). Each charter decision is marked **(charter default Dn: reason)**. A
> point the code forces is marked **(code)**. A case the charter did not name is marked **(spec)**
> with the smaller choice; those are listed under *Open for the owner*. Every word of copy, every
> size and every timing is a starting value.

## Summary

A tutorial card is one reusable popup the UI scene raises over the town, a field or a run: a framed
panel with a title, a small picture drawn in code, a few lines and one button. While it stands, the
world behind it is dimmed and takes no clicks, keys or holds, but nothing is paused. It goes only when
the player presses its button. Each card shows at least once per account, never zero times: the
account's seen cards are kept by auth-service and read and marked through the gateway. v1 ships two
cards: the Left Alt reminder, the first time a chest or a detected trap stands in view in a run, and
the welcome, the first time an account's character stands in the town.

## Facts (verified 2026-12-02 at 95aa9eca)

- **The reveal key.** FS-0CQS4 §F R31 binds Left Alt by its code (`src/scenes/runActions.ts`, action
  `reveal`: `{ key: "ALT", code: "AltLeft", label: "Left Alt" }`). Its outlines are drawn in
  `REVEAL_TINT = palette.interactable` (`BARROW_HEX.amber`, the gameplay accent), in
  `src/render/world/revealLook.ts`. "The reveal's orange" in the charter is this amber.
- **What is "in view".** `src/scenes/revealTargets.ts` decides the reveal's targets in view (FS-0CQS4
  R34): on the camera and, on a floor with regions, in a visible region (a barrier: any cell on the
  camera and any region it stands in or borders visible). Fog vocabulary: `game-client/CONTEXT.md`
  "Fog of war" (unexplored, explored, visible).
- **Chests and traps on the wire.** `ContainerState.kind` is `chest | sack | drop_pile |
  hidden_cache`; `placedKind()` draws an unknown kind as a chest (`src/types/gameState.ts`). A trap
  in `state.traps` is a detected one: the server never sends an undetected trap (FS-5FZ4J §I R46).
- **A piece that owns the screen.** `UiState` (`src/ui/uiBridge.ts`) and `screenOwned(ui)` (today
  `menuOpen || destroyConfirm`, FS-DQ0VV R18) are what HubScene, FieldScene and BarrowspireScene read
  before taking keys, presses and holds, and what the roll key, tree-ability keys, chat, party, book
  and mailbox guards read. `confirmOpened(ui, was)` lets an aim or a reveal hold go when the confirm
  opens. Nothing pauses a world.
- **The UI scene** (`src/scenes/UIScene.ts`) stands over the three worlds and splits its pieces into
  `src/ui/uiScene*.ts` modules (`uiSceneNotices.ts`, `uiSceneDestroy.ts`, …).
- **REST from the client** goes through `ApiClient` in `src/utils/api.ts` (`authed(() =>
  client.GET(...))` over the generated `paths`); a Zustand store keeps what was read
  (`src/stores/mailboxStore.ts` is the pattern).
- **The town's arrival.** HubScene plays the arrival card on an arrival (FS-PQ2TW, ADR-0075,
  `arrivalCard` in HubScene).
- **auth-service** is DDD-lite: `internal/member` holds the gRPC `Handler` (`handler.go`, over a
  `Service` interface), the service and the repository; migrations end at
  `000014_drop_avatar_uploads`; member-owned tables reference `members(id) ON DELETE CASCADE`. Its
  proto is `game-server/common/api/proto/auth/auth.proto` (`make gen` in `game-server/common`).
- **The gateway's member routes** are typed huma operations in
  `game-server/api-gateway/internal/gateway/auth/typed.go` under `/api/member/...`; identity comes
  from the token (`commonauth.IdentityFromCtx`). A mark-style write answers `204` (the mailbox's
  `POST /api/mail/letters/{letterId}/read`). `make openapi client` regenerates `openapi.yaml` and
  `game-client/src/api/generated/schema.d.ts` (`docs/contract-guide.md`).
- **The gallery's tracked families** are `FAMILIES` in `src/dev/gallery/families.ts`; a change that
  adds a family adds its card (game-client/CLAUDE.md, FS-1819Q R3).
- **The lore already told** (the welcome must not contradict it): the landing page ("One grey morning
  the town woke to a tower standing on the old barrow field. Nobody heard it rise. Its stone is older
  than the town, and its door was already open." · "Some who went in came back with gold. Most never
  came back."), the portal splash ("the Spire simply stood"), the Elder's tale (`ELDER_TALE`,
  FS-0XMCP R24: the town needs someone to go in and learn what it is; its door stands at the north of
  town), the races (FS-KHVYR R5: the Spire rose on the barrow field one morning), the town lines (the
  Meadows east are kinder, the Forest west has turned; the Lich Lord waits at the top, they say).

## Requirements

### A. The card (game-client)

1. **One piece** *(charter default D1: "we will use it in a lot of places so make it nicely")*. The
   tutorial card is one reusable piece of the UI scene. A card is data: an id, a title, a picture, a
   few lines of words and a button label. Every card in this FS and every later one is drawn by the
   same piece; a new card is a new entry in the client's card catalogue, never a new piece.
2. **Its parts** *(charter default D1)*: a framed panel holding, top to bottom, the title, the picture,
   the words and the one button. The frame, type, spacing and the button's look are the developer's
   call under `docs/design-guideline.md` (the canvas menus' and panels' rules), tokens only (ADR-0013),
   the canvas palette (ADR-0025).
3. **The picture is drawn in code** *(charter default D1: build art, never source it)*: each card names
   a picture function that draws into a fixed box on the card (Phaser graphics, text or the client's
   own baked art), never an image file brought in for it.
4. **Where it stands** *(spec)*: centred on the view, over every HUD piece and every open panel, under
   nothing; it scales with the view's HUD camera as the other UI scene panels do.
5. **The dim** *(charter default D2)*: while a card stands, a dim covers the whole view behind it (the
   world, the HUD and any open panel), in a canvas ink token at partial alpha.
6. **The button** *(charter default D2)*: one button. A click on it, or Enter, presses it. Pressing it
   closes the card and marks it seen (§D R22). Nothing else closes a card: not Esc, not a click on the
   dim, not a world switch.
7. **It eases** *(spec)*: the dim and the card fade in over about 200 ms and out over about 150 ms;
   the button takes no press until the card is fully in (so a click already on its way does not
   dismiss it unseen).
8. **Sound** *(spec)*: the card's opening and its button play the interface sounds the other UI
   scene panels play (FS-WDM0X); no new sound.
9. **A gallery card** *(code: game-client/CLAUDE.md)*: a new tracked family `tutorial-cards` in
   `src/dev/gallery/families.ts`, and a gallery card that shows every card in the catalogue at the
   size it stands in the game, the look judged there (D1).

### B. While a card stands (game-client)

10. **It owns the screen** *(charter default D2: "doesn't pause the game but blocks the screen and
    movement inputs")*. A standing card is a member of `UiState` that `screenOwned(ui)` reads, so every
    world's keys, presses and holds wait exactly as they do under the ESC menu or the destroy confirm:
    no movement, no attack, no ability, no roll, no interact, no Left Alt, no M, no hotkey that opens
    a panel, no chat input. *(code: one guard, every world, FS-DQ0VV R18)*
11. **Nothing is paused** *(charter default D2)*: the world keeps ticking under it. In a run the
    monsters still act and the player can be struck; the state keeps drawing.
12. **A hold in progress is let go** *(spec, as `confirmOpened`)*: an aim, a held move or a Left Alt
    hold in progress when the card opens is let go, as the menu's opening lets it go; it does not
    resume when the card closes.
13. **No clicks through** *(charter default D2)*: a click anywhere on the dim does nothing, and never
    reaches the world, the HUD or a panel under it.
14. **Esc does nothing** *(charter default D2: Esc does not close it; spec: nor opens the menu)*.
15. **Open panels stay open, inert** *(spec)*: a gear overlay, book, tree or container view open when
    the card opens stays drawn under the dim and takes nothing until the card closes.

### C. When a card is due (game-client)

16. **Due once per load, if unseen** *(charter default D3)*: a card is due when its trigger fires
    (§E) and the account has not seen it (§D). A card shown this load is never due again this load,
    whether or not its mark landed (§D R23).
17. **Never on a guess** *(spec, ADR-0111 4)*: until the account's seen cards have been read this
    load, no card is due; a trigger that fires before the read answers is held and judged when it
    answers, if its condition still holds.
18. **Queued, never stacked** *(charter default D4: smaller v1)*: a card due while another stands
    waits; when the standing card closes, the next due card opens after a short beat (about 300 ms,
    spec). The queue is first come, first shown, and holds a card once.
19. **It waits for the screen** *(spec)*: a due card does not open while the ESC menu's slot is
    filled, the destroy confirm is open, the player is typing in the chat window, or the arrival card
    is playing; it opens on the first frame none of those holds.
20. **It outlives a world switch** *(spec)*: the card is the UI scene's; a world switch while it
    stands (a run ends, the player leaves the town for a field) leaves it standing until pressed. A
    queued card whose world was left stays queued.

### D. Seen, per account (game-client, api-gateway, auth-service)

21. **The account's** *(charter default D3, owner override; ADR-0111)*: which cards an account has
    seen is kept by auth-service on the member, as a set of card ids. The client reads it once per
    load, after sign-in, and keeps it for the load.
22. **Marked on the button** *(charter default D3)*: pressing a card's button marks it seen for the
    account: the client adds it to its set at once and sends the mark. Showing a card never marks it.
23. **At least once, never zero** *(charter default D3)*: a mark that fails is not retried in this
    load; the card is not shown again this load (R16), and is due again on the next load. A card may
    show twice; it never goes unshown.
24. **A failed read shows nothing** *(spec, ADR-0111 4)*: if the read fails, no card is due this load;
    the next load reads again. The failure is logged, never shown to the player.
25. **Opaque ids** *(ADR-0111 2)*: auth-service checks only a card id's shape: 1 to 64 characters of
    lowercase letters, digits and underscores, starting with a letter. It never checks a card id
    against a list; the catalogue is the client's.
26. **Idempotent mark** *(ADR-0111 3)*: marking a card already seen succeeds and keeps the first
    `seen_at`. Two marks racing for one card leave one row.
27. **The member's rows** *(code: auth-service's member-owned tables)*: a table
    `member_tutorial_cards (member_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE, card_id
    TEXT NOT NULL, seen_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (member_id, card_id))`, in
    a new migration (the next free number at build time). The read answers the member's card ids in
    any order.
28. **Two RPCs** *(code)*: `ListSeenTutorialCards` and `MarkTutorialCardSeen` on `AuthService`
    (`common/api/proto/auth/auth.proto`, regenerated with `make gen`). auth-service keeps the
    layering: the handler parses and formats, the member service owns the shape rule and the
    idempotency, the repository alone holds the SQL. A member id that is not a member answers
    `NotFound` on the mark; the read of a member with no rows answers an empty list.
29. **Two routes** *(code)*: `GET /api/member/tutorials` and `POST /api/member/tutorials/{cardId}/seen`
    in the gateway's typed member group, the member from the token (never the request); the contract
    and the client regenerated with `make openapi client`, never hand-edited (§ API surface).

### E. The first two cards (game-client)

30. **The card ids** *(spec)*: `reveal_key` (the Left Alt card) and `welcome` (the welcome card).
31. **The Left Alt card's trigger** *(charter default D5: the owner's trigger)*: the first time, in a
    run, a chest or a detected trap is in view by the reveal key's own rule (`revealTargets.ts`,
    FS-0CQS4 R34: on the camera and in a visible region). A chest is a container drawn as a chest
    (`placedKind() === "chest"`: a reliquary and any unknown kind count, a sack, drop pile or hidden
    cache does not) that the reveal key would outline (shut, or open still holding plunder); a trap is
    any in `state.traps` (spec). The trigger is judged on the run's frame, after the player is alive
    and the arrival card has played. A dead, spectating or escaped player is not judged.
32. **The Left Alt card's picture** *(charter default D5)*: a key cap reading "Alt" (the binding's
    label read from `runActions.ts`, not typed again) beside a small scene drawn in code (a patch of
    floor and one chest) with the chest outlined in `REVEAL_TINT`, the reveal's own amber, never a new
    colour.
33. **The Left Alt card's words** *(charter default D5: the owner's wording; starting value)*:
    - title: "Look closer"
    - words: "Hold Left Alt to observe your surroundings. Objects of interest are outlined for as long
      as you hold it."
    - button: "So be it"
34. **The welcome card's trigger** *(charter default D6)*: the first time an account's character
    stands in the town: on the town's first state with the player standing, after the arrival card
    has played (R19). Any of the account's characters; a field world or a run never raises it.
35. **The welcome card's words** *(charter default D6: lore from what the repo says, barrow voice;
    starting value)*:
    - title: "The Spire"
    - words: "One grey morning the town woke to a tower on the old barrow field. Nobody heard it rise,
      and its door was already open. Some who went in came back with gold. Most never came back." ·
      "The roads east and west lead out to the fields. The Spire's door stands at the north of town.
      Go up when you choose."
    - button: "So be it"
    Nothing in it names a date, a cause or a maker for the Spire, and the Lich Lord stays unnamed
    (dread over exposition, `game-client/CONTEXT.md`).
36. **The welcome card's picture** *(spec, D1 the developer's call)*: the Spire drawn in code over a
    low line of the town's roofs, in the canvas palette.

### F. Copy

37. All copy is the barrow voice (game-client/CLAUDE.md "Wording"): players, never delvers or users;
    no emoji; no "tutorial" on the card itself. Every word in §E is a starting value.

## Vocabulary

- **Tutorial card** (game-client): the reusable popup of this FS; a card is one entry of the client's
  catalogue (id, title, picture, words, button). Not the **arrival card** (FS-PQ2TW), which plays on
  every arrival and takes no input.
- **Seen tutorial cards** (auth-service): the member's set of card ids pressed through.
- Routed to `domain-model` once the code lands (both CONTEXT.md files).

## User Stories

1. As a new player, I want a few words on what the Spire is when I first stand in the town, so that I
   know why I am here.
2. As a new player, I want the welcome to tell me I can explore the fields and climb the Spire when I
   choose, so that I do not feel rushed into the tower.
3. As a player in my first run, I want to be told about Left Alt the first time a chest or a trap is in
   view, so that I learn the reveal key when it is useful.
4. As a player, I want the card to show me a picture of what it means, so that I understand it at a
   glance.
5. As a player, I want the world behind the card dimmed, so that I know the card wants my attention.
6. As a player, I want my clicks and keys not to move me while a card stands, so that I do not walk
   into a trap while reading.
7. As a player in a run, I want the game not to pause for a card, so that a party is never frozen by
   one member's tutorial.
8. As a player, I want to close the card with its button or Enter, so that I can go on quickly.
9. As a player, I want Esc not to throw the card away, so that I do not dismiss it by reflex unread.
10. As a player, I want each card shown to my account once, so that I am not told the same thing on
    every character or every machine.
11. As a player who plays on two machines, I want a card I pressed on one not to show on the other, so
    that tutorials follow my account.
12. As a player, I want two cards due at once to come one after the other, so that they never stack.
13. As a player, I want a card not to open over the ESC menu or while I am typing, so that it never
    steals my keys mid-sentence.
14. As a player whose network blinked when I pressed a card, I want it shown again later rather than
    lost, so that I never miss it.
15. As a player, I want a card not shown if the game cannot tell whether I saw it, so that I am not
    shown cards I already read on every hiccup.
16. As a player, I want a card that stands when my run ends to stay until I press it, so that it does
    not vanish half read.
17. As a developer, I want one card piece with cards as data, so that a new tutorial is a catalogue
    entry and a picture, not a new popup.
18. As a developer, I want the card's look on a gallery card, so that it is judged and kept from
    drifting.
19. As a developer, I want the card's screen ownership to be the same guard every world already reads,
    so that no world forgets to block its keys.
20. As a developer, I want auth-service to keep card ids without knowing them, so that adding a card
    needs no server release.
21. As auth-service, I want a repeated mark to succeed and keep the first time, so that client retries
    on later loads are harmless.
22. As the gateway, I want the member taken from the token, so that no one can mark another account's
    cards.
23. As the owner, I want the reveal card to use the reveal's own amber, so that the picture matches
    what the player will see.
24. As the owner, I want the welcome's lore to agree with the landing page and the Elder, so that the
    story never contradicts itself.

## Acceptance Criteria

- [ ] `src/dev/gallery/families.ts` lists `tutorial-cards`, and the gallery shows the Left Alt card and
      the welcome card at their in-game size; lint (tokens only) passes.
- [ ] A card is one piece driven by catalogue entries; both v1 cards are entries, each with a picture
      drawn in code, no image file added for them.
- [ ] While a card stands, `screenOwned(ui)` is true; in the town, a field and a run, a move click, a
      move key, an attack, an ability, a roll, E, Left Alt, M and the panel hotkeys do nothing, and the
      chat takes no keys.
- [ ] While a card stands in a run, monsters keep acting and the state keeps drawing (no pause).
- [ ] A Left Alt hold or an aim in progress when a card opens is let go.
- [ ] The button's click and Enter close the card and send the mark; Esc and a click on the dim do
      nothing.
- [ ] Two cards due at once show one after the other.
- [ ] A due card waits while the ESC menu, the destroy confirm, the chat input or the arrival card holds
      the screen, and opens after.
- [ ] No card opens before the seen read answers; a failed read opens none that load.
- [ ] A card shown this load is not shown again this load, even when its mark failed; with a failed
      mark it shows on the next load.
- [ ] A new account's first character standing in the town sees the welcome after the arrival card;
      after pressing it, no character of that account sees it again, on any machine.
- [ ] In a run, the first chest or detected trap in view raises the Left Alt card once per account; a
      sack, drop pile or hidden cache does not; an object in an explored-but-not-visible region does not.
- [ ] The Left Alt card's picture outlines its chest in `REVEAL_TINT`.
- [ ] `GET /api/member/tutorials` answers the signed-in member's seen card ids; an account with none
      answers an empty list.
- [ ] `POST /api/member/tutorials/{cardId}/seen` answers `204`; repeated, it answers `204` and keeps
      the first `seen_at`; a card id outside the shape answers `422 · VALIDATION_FAILED`; without a token
      `401`.
- [ ] auth-service's `ListSeenTutorialCards` / `MarkTutorialCardSeen` hold the rules of §D, with the
      SQL only in the repository; a mark for a missing member answers `NotFound`; opt-in DB tests cover
      the table and its idempotency (`make test-db`).
- [ ] `openapi.yaml` and `schema.d.ts` are regenerated, not hand-edited, and committed with the routes.

## Edge States

- **The read is slow.** A trigger that fires meanwhile is held, then judged when the read answers (R17).
- **The read fails.** No card this load; logged; next load reads again (R24).
- **The mark fails.** The card is not shown again this load and shows next load (R23).
- **The player is struck or dies while a card stands.** The card stays; the death screen and the run's
  end come under it as usual and take input once it closes (R11, R20).
- **A card due while dead or spectating in a run.** The Left Alt trigger does not judge a dead,
  spectating or escaped player (R31).
- **Both cards due together.** The two v1 triggers live in different worlds, so they meet only when
  one card still stands after a world switch (R20) or a later card's trigger shares a world: the second
  waits, queued, never stacked (R18).
- **Two tabs, one account.** Each reads at its load; both may show a card once; marks are idempotent
  (R26).
- **Sign-out mid-load.** The queue and the seen set are dropped with the session; the next sign-in reads
  again.
- **A card id the client no longer has** (a retired card) in the read: ignored.
- **The member is deleted.** Its rows go with it (cascade).
- **The window loses focus while a card stands.** The card stays; Enter on return still presses it.
- **The view is resized.** The card and the dim follow the view as the other UI scene panels do.

## API surface

### REST (api-gateway)

| Op | Method + Path | Query/Params | Request body | Response | Errors |
|----|---------------|--------------|--------------|----------|--------|
| List my seen tutorial cards (`list-my-seen-tutorial-cards`) | `GET /api/member/tutorials` | — | — | `200` `{ seen: string[] }` (card ids, any order; empty when none) | `401 · UNAUTHENTICATED` · `500 · INTERNAL_ERROR` · `503 · SERVICE_UNAVAILABLE` (auth-service down) |
| Mark a tutorial card seen (`mark-tutorial-card-seen`) | `POST /api/member/tutorials/{cardId}/seen` | `cardId`: `^[a-z][a-z0-9_]{0,63}$` | — | `204` (also when already seen) | `401 · UNAUTHENTICATED` · `422 · VALIDATION_FAILED` (cardId outside the pattern) · `404 · NOT_FOUND` (the token's member does not exist) · `500 · INTERNAL_ERROR` · `503 · SERVICE_UNAVAILABLE` |

Identity is the bearer token's member, never a path or body member. The error envelope and codes are
the gateway's uniform contract (FS-22WKC); the 503 row follows what the gateway's typed groups already
answer for an unreachable downstream (the mailbox group lists it).

### gRPC (auth-service, `common/api/proto/auth/auth.proto`)

| RPC | Request | Response | Errors |
|-----|---------|----------|--------|
| `ListSeenTutorialCards` | `{ member_id: string }` | `{ card_ids: repeated string }` | `InvalidArgument` (member_id not a UUID) |
| `MarkTutorialCardSeen` | `{ member_id: string, card_id: string }` | `{}` | `InvalidArgument` (member_id not a UUID, card_id outside the shape: the service's rule, R25) · `NotFound` (no such member) |

## Out of Scope

- A "show tutorials again" option, or any replay *(charter default D7: smaller v1)*.
- Cards beyond the Left Alt card and the welcome; later cards are catalogue entries under this FS.
- A card with more than one button, a "don't show again" box, pages or a step-through.
- Pausing the game for a card.
- Per-character seen-state, or a browser copy of the seen set that outlives a load (ADR-0111).
- Removing a card's rows when the card is retired.
- Any change to the reveal key (FS-0CQS4), the arrival card (FS-PQ2TW) or the Elder's tale.

## Open for the owner

- R14: Esc does nothing at all while a card stands (it does not open the menu under it either).
- R19–R20: a due card waits for the menu, the confirm, typing and the arrival card; a standing card
  survives a world switch.
- R31: "chest/coffer" read as any container drawn as a chest that the reveal would outline (a
  reliquary counts; a sack, drop pile or hidden cache does not).
- R33/R35: the copy and the shared button label "So be it" are starting values.
