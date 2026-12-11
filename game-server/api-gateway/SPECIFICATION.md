# SPECIFICATION — api-gateway

> ⚠️ **GENERATED DRAFT (spec-bootstrap).** Reverse-engineered from the code on
> 2026-07-24 — it captures what the gateway _does_, not what was necessarily
> _intended_. Correct it, don't trust it. Lines marked `> REVIEW:` are inferences or
> suspected accidents that a human must confirm. This is the "run zero" baseline; future
> `/spec-audit` runs are cheap deltas against it.

Living spec. Describes **behavior, routing surface, middleware, and downstream contracts** —
not code or file paths. Marked ✅ DONE vs ⏳ PLANNED.

## Assumptions (verify these first)

- The gateway's job is **only** Gin HTTP routing + a middleware/setup suite + forwarding to
  downstream services (gRPC, plus one AMQP path). It holds **no business logic and
  no database of its own** — `cmd/server/main.go` explicitly notes it is stateless.
- Any in-repo DB artifacts (SQL migrations, `schema.sql`, local entity models) and any handler
  logic that duplicates a downstream service are **legacy** left over from before those
  concerns moved into their own services, and are **out of scope** for this spec. They are
  listed under [Legacy / to remove](#legacy--to-remove) rather than documented as behavior.
- Each downstream's address comes from an env var (`<SERVICE>_ADDR`, ADR-0022); the gateway is
  a client to each.

## Capabilities

<!-- Thin capability index. Format authority: /docs/specs/README.md — capability names only;
     the routing contract and middleware detail live in the prose sections below. -->

### Edge

- [x] Terminate client HTTP behind a single entry point
- [x] Request logging middleware
- [x] CORS middleware
- [x] OpenTelemetry tracing middleware
- [x] JWT authentication on private route groups
- [x] Error responses on every route → FS-none
- [x] Uniform, machine-readable error contract → FS-22WKC
- [x] Gateway HTTP surface serialized → FS-NTPW2

### Downstream routing

- [x] Route member traffic to auth
- [x] Route stats traffic to stats
- [x] Route notification traffic to notification
- [x] Route the unauthenticated Stripe webhook to payments → FS-RG1B4
- [x] Route item traffic to items
- [ ] Route ledger read traffic to ledger → FS-F9R7Q
- [x] Route wallet traffic to wallet → FS-none
- [x] Typed wallet balance read → FS-8EGFA

### Marketplace

- [x] Create a listing → FS-none
- [ ] Withdraw a listing → FS-V7A5S
- [x] Place a bid on a listing → FS-none
- [x] Typed marketplace surface → FS-0YXG6
- [x] Public listing browse and read → FS-8EGFA
- [ ] Public listing reads expose no member ids → FS-GKHYD
- [ ] Accept the leading bid → FS-NXP1W
- [ ] Buy out a listing → FS-NXP1W
- [x] Buyout price on listings → FS-9XKS6
- [ ] Affixes and item level in item summaries → FS-4R9M9
- [x] Read my bids → FS-EYQ8K
- [ ] Withdrawal-cap refusal on place-bid → FS-ZE43K
- [ ] Bid-price refusals on place-bid → FS-V74WE
- [ ] Already-leading refusal on place-bid → FS-72KT8

### Items

- [x] Move an item between bag and stash → FS-VPD8Y
- [x] Destroy a bag item → FS-DQ0VV

### Mail

- [x] Read my mailbox and its summary → FS-1GZGD
- [x] Mark a letter read → FS-1GZGD
- [x] Claim a letter → FS-1GZGD
- [ ] Delete a letter → FS-1GZGD
- [x] Send official mail as an admin → FS-1GZGD

### Characters

- [x] Character level and experience read → FS-BDA7X
- [ ] Specialization in the character read → FS-E1ZDG
- [x] Create, list, read and delete characters → FS-none
- [ ] Race catalogue read → FS-KHVYR
- [ ] Race, gender and appearance on character create and read → FS-KHVYR

### Chat

- [ ] Report a chat message → FS-4HEG7

### Integration patterns

- [x] gRPC fan-out to env-configured downstreams
- [x] Synchronous signup → FS-83TJK
- [ ] Member email verification routes → FS-V6SFK
- [ ] Access-token renewal route → FS-ZPX58
- [x] Member tutorial-card routes → FS-PG5A4

## Purpose

api-gateway is the single entry point for **request/response platform traffic**. It terminates
client HTTP, runs a cross-cutting middleware suite (tracing, CORS, JWT auth), and **fans each
route out to the owning downstream microservice** over gRPC (address from env) or, for one
path, RabbitMQ. It is **stateless** — it owns no persistence and no domain rules. ✅ DONE

It is **not** the entry point for the realtime game surface. game-service owns its entire
client surface and clients connect to it directly; the gateway holds no route to it, HTTP or
WebSocket (ADR-0004). A game route added here would contradict an accepted decision — read it
first.

## Responsibilities vs non-responsibilities

**IS:** ✅

- Gin router + route groups under the `/api` prefix (plus a bare `/webhook/stripe`).
- Middleware suite: request logging, CORS, OpenTelemetry (otelgin) tracing, JWT auth.
- Translating an authenticated HTTP request into a downstream gRPC (or AMQP) call and
  returning the downstream response.

**IS NOT:** (anything here found in-code is legacy — see [Legacy](#legacy--to-remove))

- A database owner. No migrations, no schema, no direct SQL.
- A holder of domain/business logic. Handlers marshal request → call downstream → map response.
- A saga orchestrator or event processor beyond publishing the signup command.

## Setup & lifecycle (`cmd/server/main.go`)

On startup, in order: ✅ DONE

1. Load `.env` (autoloaded), configure structured logger by `ENVIRONMENT`.
2. Init OpenTelemetry (`OTEL_ENABLED`, `COLLECTOR_ENDPOINT`, `SERVICE_VERSION`); deferred shutdown.
3. Read each downstream's gRPC address from env (`AUTH_ADDR`, `ITEMS_ADDR`, …), defaulting to
   `localhost:<that service's port>` (ADR-0022).
4. Connect to RabbitMQ (`RABBITMQ_*`) and declare the **`AuthEventsExchange`** topic exchange.
5. Build the Gin router via `SetupRouter(downstreams, ch)`, which dials every downstream once
   (lazily) and returns a func that closes them on shutdown; serve on `:<PORT>` (default **7114**).

## Middleware suite

Applied in `SetupRouter`, in order: ✅ DONE

1. **Request logger** — prints method, path, host for every request.
   > REVIEW: this is a raw `fmt.Println` debug middleware, not structured `slog`. Likely
   > temporary; confirm whether it should stay / become slog.
2. **CORS** — currently `AllowOrigins: ["*"]`, all common methods, `AllowCredentials: true`.
   > REVIEW: marked `TODO: CORS for development, remove in PROD`. `*` + credentials is a known
   > footgun; treat as dev-only, not the intended production contract.
3. **otelgin** — distributed tracing spans for every request, service `api-gateway`.
4. **JWT auth** (`auth.AuthMiddleware()`) — applied **per route group**, only on private routes.

## Auth model

`AuthMiddleware` (applied to private groups): ✅ DONE

- Requires `Authorization: Bearer <jwt>`; missing/malformed → `401`.
- Parses & validates the token with `JWT_SECRET` (HMAC); invalid/expired → `401`.
- Extracts the `sub` claim as a UUID member id; on success sets `userId` (UUID) and
  `userIdStr` (string) on the Gin context for downstream handlers/gRPC metadata.
  > REVIEW: signing method is not asserted inside the keyfunc (accepts whatever alg the token
  > declares as long as the secret verifies). Confirm this is acceptable / matches auth-service.

## HTTP surface → downstream (routing contract)

All under `/api` unless noted. Each group forwards to the downstream service named in **bold**
(the downstream service), via gRPC unless marked AMQP. ✅ DONE

**member → `auth`** (public + private)

- Public: `POST /api/member/signup` _(gRPC, synchronous → 201 with the member)_,
  `POST /api/member/signin`, `POST /api/member/refresh` _(renewal, FS-ZPX58)_
- Private (JWT): `GET /api/member`, `PATCH /api/member/update-password`,
  `PATCH /api/member/update-info`, `GET /api/member/tutorials`,
  `POST /api/member/tutorials/:cardId/seen` _(tutorial cards, FS-PG5A4)_

**stats → `stats`**

- `GET /api/stats/player/:playerId`, `GET /api/stats/leaderboard`
  > REVIEW: stats routes have no `AuthMiddleware` — public by design, or missing auth?

**notification → `notification`** (JWT)

- `GET /api/notification/`, `PATCH /api/notification/:id/read`, `PATCH /api/notification/read-all`

**payment → `payments`** (webhook only, FS-RG1B4)

- `POST /webhook/stripe` — **no auth**, no `/api` prefix (Stripe posts directly).

**items → `items`** (JWT)

- Query: `GET /api/items/weapons`, `GET /api/items/types`, `GET /api/items/rarities`,
  `GET /api/items/instances`, `GET /api/characters/{characterId}/loadout`,
  `PUT /api/characters/{characterId}/loadout`
- Creation: `POST /api/items/complete-weapon`, `/complete-armor`, `/complete-consumable`
- `POST /api/items/weapon`, `POST /api/items/template`
  > REVIEW: labeled "Legacy/Advanced APIs" in code (create weapon/template separately). Candidate
  > for removal in favor of the `complete-*` endpoints.

**game → (NOT ROUTED, and will not be)** — game-service owns its entire client surface and
`game-client` connects to it directly on `:5668`. This is a decision, not a gap: ADR-0004.

## Downstream integration patterns

- **gRPC to env-configured addresses** ✅ — each gateway client is constructed with its
  downstream's `host:port`, dials it once via `discovery.Dial(addr)` (lazy: nothing connects
  until the first RPC), keeps the `*grpc.ClientConn` for the process lifetime, and calls the
  generated `pb.New<Svc>Client(conn)`. An unreachable downstream fails the RPC with
  `codes.Unavailable`, answered as 503 (ADR-0022).
> **The gateway no longer publishes to the broker at all.** AMQP fire-and-forget existed for
> signup alone — JSON body → `proto.Marshal` → publish to `AuthEventsExchange` with routing key
> `AuthMemberCreate`, answering `202` without waiting for a reply. FS-83TJK replaced it with a
> synchronous gRPC call, and the routing key, both publishers, and auth-service's consumer are
> gone. gRPC is now the gateway's only downstream integration pattern.
>
> REVIEW: `cmd/server/main.go` still dials RabbitMQ and `SetupRouter` still takes a `*amqp.Channel`
> nothing reads, so the gateway keeps requiring `RABBITMQ_*` for a dependency it no longer uses.
> Finish the removal or record why the connection is retained.

## Constraints / invariants (observed)

- Stateless: no request state persists in the gateway between calls.
- Downstream connections are process-lived and shared (one cached conn per downstream client).
- Private routes require a valid JWT; `userId`/`userIdStr` are the only identity passed onward.
- Default port `7114`.

## Legacy / to remove

Present in the tree but **out of scope** — the gateway is declared stateless and these
duplicate concerns now owned by dedicated services. Listed so audits don't mistake them for
gateway behavior. ⏳ (cleanup)

- `schema.sql` — dump including `members`, `base_items`, `items`, etc., i.e. tables now owned
  by auth-service / item-service. No code in the gateway reads it. (`migrations/` already removed.)
- `internal/models/entities.go` — local entity models with no DB behind them.
- `.air.toml`, `bin/`, `tmp/` — tooling, not behavior.
  > REVIEW: confirm none of the above is still referenced before deletion, then remove so the
  > gateway's statelessness is structural, not just aspirational.

## Assumptions & open questions

- Are `stats` routes intentionally unauthenticated?
- Should the `fmt.Println` debug middleware and the `*`-origin CORS be replaced before prod?
- Which item creation endpoints are the supported contract vs. legacy admin/seed tools?
