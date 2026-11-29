# SPECIFICATION — game-client

> ⚠️ **GENERATED DRAFT (spec-bootstrap).** Reverse-engineered from the code on 2026-07-25 —
> captures what the client *does*, not what was intended. Correct it, don't trust it. `> REVIEW:`
> marks inferences, dead code, and suspected accidents. This is a **behavior** spec; all visual/
> art decisions are owned by [`docs/design-guideline.md`](docs/design-guideline.md) (the SSOT) —
> not here. This seeds the `/spec-audit` baseline for the frontend.

Living spec for the web client. Stack & conventions: [`CLAUDE.md`](CLAUDE.md). Backend it talks
to: `api-gateway` (REST) and `game-service` (WebSocket).

Legend: ✅ DONE (built & code-verified) · ⚠️ PARTIAL · ⏳ PLANNED / NOT STARTED

## Assumptions (verify first)

- The client is a **Next.js 15 (App Router) + React 19 + Phaser 4** app; platform/account UI
  is React, the actual escape-run is Phaser. State is **Zustand**; networking is **native
  WebSocket + a REST `apiClient`**.
- It implements the **current escape-run + platform** surface plus the **hub** (see
  [Hub](#hub) and FS-29KSH). Handoff to another server is **not** present yet (FS-K2HKP).
- `socket.io-client` is a dependency but **unused** — real transport is native WebSocket. No
  socket.io-vs-gorilla mismatch exists.

## Purpose

The player-facing client: account/auth, profile, leaderboard,
and the **Phaser escape-run** (queue → play → resolve). Server-authoritative; the client renders
server state and sends intents. ✅

## Capabilities

<!-- Thin capability index. Format authority: /docs/specs/README.md — capability names only;
     the route table, flows, and client-side contracts live in the reference sections below. -->

### Account

- [x] Register an account
- [x] Register without polling → FS-83TJK
- [x] Log in and persist the session
- [x] Guard routes behind auth
- [ ] Refresh an expired access token → FS-ZPX58
- [ ] Game socket connects with the current access token → FS-ZPX58
- [ ] Password policy at registration → FS-V6SFK
- [ ] Verify email from the client → FS-V6SFK
- [ ] Change an unverified email → FS-V6SFK

### Escape run

- [x] Queue for a match
- [x] Enter a run when matched
- [x] Move, attack, and interact
- [x] Dodge roll → FS-7P736
- [x] Equip and unequip from the loadout
- [x] Render authoritative server state each tick
- [x] Reconnect into an in-progress run
- [ ] Monsters with level and elite nameplates → FS-77AB6
- [ ] Monster target frame → FS-48CTQ
- [ ] Affixes and item level in item views → FS-4R9M9
- [x] Floor transitions → FS-F6F88
- [ ] Floor layout from the floor map → FS-KE075
- [ ] Told when a guarded chest will not open → FS-KE075
- [ ] Tome and altar summoning → FS-3103M
- [ ] Progress shown while a container opens → FS-MQYEX
- [ ] Fog of war → FS-SRA9J
- [ ] Minimap → FS-SRA9J
- [x] Spectate living teammates after resolving → FS-QPDKN
- [x] Leave a run early after dying → FS-QPDKN
- [x] Hold the run result until the player returns → FS-QPDKN
- [ ] Told why entry waits while a run settles → FS-QPDKN
- [ ] Toggleable settlement record while in the run → FS-GV8WN
- [ ] Leave a run early after escaping → FS-GV8WN
- [x] Die by choice from the run's ESC menu → FS-9K8EZ
- [x] Health and class resource bars on the HUD → FS-8AY7S
- [ ] ~Ability card on the HUD~ → superseded by FS-Q18Q3
- [x] Shadow Shot aimed by holding → FS-JTNPR
- [x] Potion count and drink key on the HUD → FS-P9G8R
- [ ] Class tree abilities → FS-04EEA
- [ ] Allocated pickup notices → FS-V780R
- [x] Unsafe marking on run finds → FS-18Z5F
- [ ] Other delvers' names over their heads → FS-CH21F
- [x] Class book → FS-X2CMM
- [x] Floor seals → FS-5FZ4J
- [x] Traps shown and sprung → FS-5FZ4J
- [x] Secret doors and hidden rooms → FS-5FZ4J
- [x] Healing fountains and the hallowed altar → FS-5FZ4J
- [x] Dungeon NPC encounters and hired allies → FS-4EC7Z
- [x] Contract mark heading and result → FS-4EC7Z
- [x] Buy from the wandering merchant → FS-9JV5K
- [x] Drink an antidote → FS-9JV5K
- [ ] Currency plunder from coffers and the slain → FS-T60CR
- [ ] The way out at the fallen top boss → FS-R82P4
- [ ] Challenge rooms → FS-9TR4A
- [ ] Hold to outline interactables → FS-0CQS4
- [ ] Hidden caches, wall clues and shortcuts → FS-0CQS4

### Character

- [x] Character level and experience display → FS-BDA7X
- [x] Mercenary class → FS-MAMHR
- [x] Gear and bag overlay → FS-HRH2J
- [x] Character stats overlay → FS-HRH2J
- [x] Compare a bag item with worn gear → FS-NV54P
- [x] Gold in the gear overlay → FS-7TGZ3
- [ ] Gem counts in the gear overlay → FS-T60CR
- [ ] Listed items marked in the gear overlay → FS-GTNP8
- [ ] A character name is one word → FS-KCQ06
- [ ] Passive skill tree → FS-8RZ51
- [ ] Specialization titles → FS-E1ZDG
- [ ] Specialization looks → FS-1J1CB
- [x] Create a character with a class and a name → FS-none
- [ ] Race, gender and appearance at character creation → FS-KHVYR

### Presentation

- [x] Fantasy-medieval presentation on the web platform → FS-SWMNW
- [x] Barrow Vellum presentation on the web platform (was Bone & Soot; ADR-0087) → FS-8TCN2
- [x] Bone & Soot presentation on the canvas menus → FS-none
- [ ] Fantasy-medieval presentation in the game canvas → FS-W6BP1
- [x] Isometric projection of the game world → FS-2325V
- [x] Pre-rendered world and prop art → FS-2325V
- [x] Pre-rendered character and creature art → FS-2325V
- [ ] High-detail character art → FS-HF0WW
- [ ] Run animation for every class → FS-JS7C8
- [ ] Legs stay inside garments → FS-HF0WW
- [ ] Baked frames trimmed to their pixels → FS-HF0WW
- [x] Faces on the human cast → FS-67QQY
- [ ] Race, gender and appearance on every player figure → FS-4X983
- [ ] Art loaded and freed per scene → FS-C4JWH
- [ ] Loading bar on entering a world → FS-C4JWH
- [x] Light-map lighting with placed light sources → FS-2325V
- [x] Container-open presentation → FS-2325V
- [x] Distinct look per container kind → FS-1D6BX
- [ ] Expanded baked enemy roster → FS-Q14EV
- [ ] Ranged monsters drawn with their shots → FS-B4SG9
- [x] Blood demon boss look → FS-VHGE7
- [x] Demon fire claw look → FS-VHGE7
- [ ] Monster ability effects → FS-C8VM7
- [ ] Enemy art loaded per floor pool → FS-C8VM7
- [ ] Champion boss look → FS-C8VM7
- [x] Hub town props and dressing → FS-KYPQ9
- [x] Skill and combat effects → FS-none
- [x] Skill and combat effects in the world's art direction → FS-KYPQ9
- [ ] Spire messages as lore lines → FS-XWHZP
- [x] Custom cursors and entrance markers → FS-none
- [x] Cursors and world indicators in the world's art direction → FS-KYPQ9
- [x] Exterior run look → FS-2325V
- [x] Tower interior run look → FS-8RBQY
- [x] Closed building exteriors → FS-9PN7X
- [x] Indoor blackout → FS-9PN7X
- [x] Per-floor variation of the run look → FS-8RBQY
- [x] Pre-rendered stairs → FS-8RBQY
- [ ] Room-and-corridor floor look → FS-KE075
- [ ] One countdown style across the canvas → FS-B3NDZ
- [ ] Shimmers: granted and invoked spell-landed glitter → FS-KZC92
- [x] Item rarity emphasis in canvas tips and icons → FS-QE2QW
- [ ] High-density canvas rendering → FS-ZAJMH
- [ ] Canvas that resizes with the window → FS-ZAJMH
- [ ] Fullscreen and windowed play → FS-ZAJMH
- [x] Class book page icons → FS-X2CMM

### Sound

- [x] Background music → FS-28DDG
- [x] Set the music's volume → FS-28DDG
- [x] Interface sound effects → FS-WDM0X
- [x] Set the sound effects' volume → FS-WDM0X
- [ ] Gameplay sound effects → FS-AND39

### HUD

- [ ] Panel shortcut icons on the HUD → FS-3EBCA
- [ ] Ability bar → FS-Q18Q3

### Hub

- [x] Hub scene → FS-29KSH
- [x] Move between hub and run → FS-29KSH
- [x] Delve entry from the hub → FS-29KSH
- [ ] ~Loadout access from the hub~ → superseded by FS-HRH2J
- [x] Function NPC markers → FS-MRZH7
- [ ] Follow a handoff to another server → FS-K2HKP
- [ ] Return to the server still holding the player → FS-MCYWK
- [x] Switch character from the hub → FS-G4VMQ
- [x] Leave the queue from the hub → FS-G4VMQ
- [x] Town stash → FS-VPD8Y
- [x] Solo delve entry from the hub → FS-NSV3D
- [x] Walk to a destination gate in the hub → FS-0XMCP
- [x] The Spire's entrance at the back of the hub → FS-0XMCP
- [x] The Warden as storyteller, not the queue → FS-0XMCP
- [x] Town building interiors → FS-B0H2D
- [ ] Town minimap → FS-P0HSP
- [x] The chapel and its graveyard → FS-R4MYX
- [ ] Enchanting at the smithy → FS-3R0CV

### Mailbox

- [x] Mailbox in the hub HUD → FS-1GZGD
- [x] New-letter indicator on the mailbox → FS-1GZGD
- [x] Read letters → FS-1GZGD
- [x] Claim a letter's enclosures → FS-1GZGD

### Field worlds

- [x] Field world scene → FS-X2F2H
- [x] Gentle Meadows look and creature → FS-X2F2H
- [x] Forlorn Forest look and creatures → FS-3QHQZ
- [x] Field edges without a horizon → FS-KSD6K
- [ ] Field minimap → FS-P0HSP

### Party

- [ ] Party panel → FS-R82NV
- [ ] Party invites → FS-R82NV
- [ ] Travel to the leader's village from the party frames → FS-NCC9J
- [ ] Party frames → FS-R82NV
- [ ] Party loot rule setting → FS-V780R
- [ ] Enter the Spire as a party → FS-BJNYC
- [ ] Party entry ready check → FS-BJNYC
- [ ] Teammates' health, resource and level in the party frames → FS-CH21F

### Chat

- [x] In-game chat window → FS-WJGFJ
- [x] Channel filters on one chat stream → FS-WJGFJ
- [ ] Canvas chat channel picker → FS-J267Q
- [x] Send to the world channel from the chat window → FS-5SH4G
- [ ] Send to the party channel from the chat window → FS-XGW7H
- [ ] Whisper a player from the chat window → FS-KCQ06
- [ ] Click a sender's name to whisper them → FS-KCQ06
- [x] Link an item into a chat line → FS-KBA4Q
- [ ] Mute a player → FS-4HEG7
- [ ] Report a chat message → FS-4HEG7

### Marketplace

- [x] Browse marketplace listings → FS-8EGFA
- [x] List an owned item for auction → FS-8EGFA
- [x] Bid on a listing → FS-8EGFA
- [x] Filter to my own listings → FS-8EGFA
- [ ] Own-listing check without the seller's id → FS-GKHYD
- [ ] Affixes and item level in listing detail → FS-4R9M9
- [ ] Buy out a listing → FS-49Z37
- [ ] Accept the leading bid on my listing → FS-49Z37
- [ ] Accept never sells below the leading bid shown → FS-F692V
- [ ] Withdraw my listing → FS-V7A5S
- [ ] Listing limit refusals → FS-XEDFF
- [x] Set a buyout price when listing → FS-49Z37
- [x] Bids stay below a listing's buyout price → FS-49Z37
- [x] A refused bid retries under a fresh key → FS-49Z37
- [x] View and withdraw my bids → FS-EYQ8K
- [x] Worn relics not listable → FS-HBXZN
- [ ] Verify-email prompt on gated marketplace actions → FS-V6SFK
- [ ] Explain the bid withdrawal cap → FS-ZE43K
- [ ] Withdraw confirm says whether it counts → FS-S109X
- [ ] Explain a bid refused for its price → FS-V74WE
- [ ] Explain a bid refused because you already lead → FS-72KT8
- [ ] Only listable stash relics offered for listing → FS-3R77D

### Dev tooling

- [ ] Dev gallery of reusable visual pieces → FS-1819Q
- [ ] Dev-only test room entry and view → FS-BDRTJ
- [ ] Dev-only room trial entry → FS-JKGJF

### Transport

- [ ] Read the compressed game-state broadcast → FS-5QC03
- [ ] Lost-connection notice → FS-R6EYZ

### Deployment

- [ ] Externalize the WebSocket URL and remove hardcoded hosts

---

## Reference — app surface (routes)

All pages are `'use client'`; root layout wraps every page in `AuthGuard` → `Header`.

| Route | Purpose | Gating |
|---|---|---|
| `/` | Marketing landing; CTA depends on `isAuthenticated` | public |
| `/login` | `POST /api/member/signin` → store auth → `/game` (or `?redirect=`) | public |
| `/register` | `POST /api/member/signup` → `/login` | public |
| `/portal` | Presentational splash → `/login` | public |
| `/game` | Auth-gated in-component; dynamically imports `PhaserGame` (`ssr:false`) | client-gated |
| `/profile` | Show member | client-gated |
| `/leaderboard` | Paginated (`getLeaderboard`, page 20) | public |

> REVIEW: `middleware.ts` is a **no-op** (`NextResponse.next()`; comment says auth is
> localStorage-only so it can't gate server-side). ALL gating is client-side (`AuthGuard` is only
> a hydration gate; per-page `isAuthenticated`; Phaser `BootScene` token check). No route is
> server-protected.

## Reference — key flows

- **Register → Login:** signup → `/login` → signin → `setAuth` → `/game`. Signup is
  synchronous: it answers `201` with the member, so the page navigates on the response and a
  duplicate email surfaces as `409 · ALREADY_EXISTS` rather than as a poll that times out.
- **Queue → play:** `/game` mounts Phaser (Boot→Preload→MainMenu). BootScene opens the WS.
  MainMenu "Delve" sends `find_game`, shows a queue popup on `queue_status`, and on `game_found`
  starts `BarrowspireScene`.
- **In-game:** BarrowspireScene renders full-state broadcasts and sends `move`/`attack`/
  `interact`/`equip`/`unequip`.
- **Resolve:** server `end_game` → in-scene end overlay (`current_player === null` in state ⇒ escaped).
- **Loadout (pre-game):** LoadoutScene, REST only (`getItemInstances`, `getLoadout`,
  `PUT /api/characters/{characterId}/loadout`).

## Reference — Phaser integration

- **Bridge:** `PhaserGame.tsx` creates `Phaser.Game` (Phaser 4, ADR-0057) drawn at the screen's
  density: a backing store of the logical view × render scale, shown fitted to the game frame,
  every camera zoomed by the render scale (`src/render/viewport/`, FS-ZAJMH); linear filtering,
  arcade zero-gravity.
  Registered scenes: **Boot, Preload, MainMenu, Loadout, Barrowspire**. Phaser reads auth from
  `localStorage`/Zustand directly (no React→Phaser event bus).
- **BootScene** — token gate (redirect `/login` if absent); opens the shared `SocketManager` WS
  with `?token=&name=`.
- **BarrowspireScene** (~4.4k lines) — the gameplay: renders players/walls/doors/containers/
  switches/escape-doors, movement, combat, chests, equipment, end overlay.

## Reference — state model (Zustand)

- **`authStore`** — `{accessToken, refreshToken, memberInfo, isAuthenticated}`; **persisted** to
  `localStorage["auth-storage"]`. `memberInfo = {id,name,email,status,average_rating,…}`.
- **`gameStore`** — `{sessionId}`, in-memory; set by SocketManager on `game_found`.
  The refresh token renews the access token (FS-ZPX58): before `exp` and on a 401 / `4001`;
  only a refused renewal forces re-login.

## Reference — REST contract (client side)

- **Base:** `NEXT_PUBLIC_API_URL` (default `http://localhost:7114` = **api-gateway**). Auth:
  `Authorization: Bearer <accessToken>` from localStorage; `401` → renew once and resend
  (`POST /api/member/refresh`), a refused renewal → logout + `/login` (FS-ZPX58).
- Endpoints called: `POST /api/member/{signin,signup}`, `GET /api/member`,
  `GET /api/stats/leaderboard`, `GET /api/notification/` + `PATCH /:id/read` + `/read-all`,
  `GET /api/items/instances` + `GET`/`PUT /api/characters/{characterId}/loadout`.
> REVIEW: item JSON casing is split — `/api/items/instances` returns **snake_case** (proto),
> `/api/characters/{characterId}/loadout` returns **camelCase** ids; the code comments the hazard.
> REVIEW: notification `created_at` is sometimes a string, sometimes `{seconds,nanos}` (proto).

## Reference — WebSocket contract (client side)

- **Transport:** native `WebSocket`; URL **hardcoded** `ws://localhost:5668/game/ws`; auth via
  query `?token=<jwt>&name=<name>` (the token current at each open); server close `4001` →
  renew once and reconnect, else clear auth + `/login` (FS-ZPX58).
- **Envelope (send):** `{action, payload, seq}`; the payload carries only the action's own
  fields: no `session_id`, no sender `player_id` (the server takes both from the connection;
  FS-29KSH R16, §Change: The acting player is the connection's; ADR-0079).
- **SENDS:** `find_game`, `move {vx,vy}`, `attack {enemy_entity_id}`, `interact {entity_id}`
  (doors/switches/escape/chests/item-pickup), `equip`/`unequip {item_entity_id}`. Declared but
  unused: `pickup`, `use`, `chat`.
- **RECEIVES:** `game_found`, `queue_status {current,total}`, `reconnected`, `end_game
  {player_id,position,result}`, `exit_door_unlocked {message}`, `interact {success,message}`, and
  the per-tick **`ClientGameState`** broadcast (`{session_id, current_player, other_players[],
  items[], doors[], walls[], containers[], escape_doors[], switches[], escaped_count}`).
> REVIEW: WS URL has **no env var** and port `5668` ≠ REST `7114` — won't work in any non-local deploy.

## Backend contract alignment (cross-check vs the service specs)

- **REST base `:7114` = api-gateway**, and every endpoint the client calls **matches an
  api-gateway route** in that service's spec. ✅
- **WS actions sent** (`find_game/move/attack/interact/equip/unequip`) **match the actions
  game-service handles**; the unused `pickup`/`use`/`chat` are **also** unhandled server-side —
  consistent on both ends. ✅
- **Movement `{vx,vy}` continuous** corroborates the game-service finding that movement is
  **continuous, not grid** — both sides agree; the old "grid/WASD" label is wrong on both.
- **`leave_queue` is broken end-to-end:** the client's Cancel button has a `// TODO: send leave
  queue message to backend` and never sends it, and game-service's dequeue is commented out.
  Neither side works.
> REVIEW: client expects `exit_door_unlocked` and an `interact {success,message}` reply; the
> game-service spec didn't surface those outbound messages — verify the server actually emits them.

## Reference — MMO-refactor intent

- **HUB world client** — shared social/staging space UI; none exists (only the escape-run world).
- **Hub ↔ instance handoff** — background the hub WS, connect to the instance WS, return on
  resolve; not present (single world type today).
- **Token refresh** — `refreshToken` is captured but no refresh flow is implemented.
- **Deploy-ready config** — externalize the WS URL and remove hardcoded localhost/ports.

## Known divergences, dead code & REVIEW

- **Dead code (not wired):** `GameScene.ts` + `GameOverScene.ts` (not in the scene list;
  GameScene has its own inline WS), the entire `src/game/` **MockBackend/GameClient/index**
  (no importers — not a dev flag), `src/utils/gameSession.ts` (parallel unused session manager),
  `src/assets/types/server.ts` (older protocol shape).
- **`find_game` sends a hardcoded `{playerId:"1"}`** — real id is injected separately; the literal
  is legacy/ignored.
- **Token-less in-scene reconnect** — `BarrowspireScene.connectToServer` reconnects without a
  token (relies on BootScene's socket still being live). [inference]
- **Equipment slot naming mismatch** — backend `chest/gloves/legs` vs frontend `body/hands/feet`,
  mapped in two places; fragile.
- **`ClientGameState.items: string[]`** is a `// TODO` unstructured contract.
- **Design-guideline drift (hand to theming, not spec):** package name still `void-raiders`;
  sci-fi copy leaks (`v0.1 // SECTOR 7-G`, "operators", "Transmitting…") and off-palette green
  `#4ecca3` violate [`docs/design-guideline.md`](docs/design-guideline.md). Cosmetic, not behavioral.

## Open questions

- Should server-side route protection exist, or is client-only gating acceptable?
- Does the server emit `exit_door_unlocked` / `interact` replies the client listens for?
- Is `find_game`'s hardcoded `playerId:"1"` safe to remove?
- Remove the dead GameScene/MockBackend/gameSession, or are they intended scaffolds?
