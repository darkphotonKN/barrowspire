# ADR-0111 — Tutorial seen-state is the account's: an opaque card-id set kept by auth-service, marked at least once

Status: accepted
Date: 2026-12-02
Scope: auth-service (the member's seen tutorial cards: a table, two RPCs), the gateway's
`/api/member/tutorials` routes, and the client's tutorial cards (when a card is due, when it is
marked).
Specified by: [FS-PG5A4](../specs/PG5A4-tutorial-cards.md).
Related: [ADR-0078](0078-a-fields-minimap-fog-is-the-players-own-shown-on-the-minimap-only-and-kept-per-character-in-the-browser.md)
(a field's charted ground is kept per character in the browser: the other answer, chosen there
because the charter put the server out of scope), [ADR-0072](0072-items-are-held-per-character-and-owned-per-account.md)
(what is per account and what per character), [ADR-0009](0009-idempotency-belongs-to-the-caller.md).

## Context

Charter run `spire-objects-speak`, item 2 (2026-12-02): a reusable tutorial card, first used for the
Left Alt reveal and the new player's welcome. The charter's default was browser storage; the owner
overrode it (D3): "each account needs to show that at least once", seen kept per account on the
server, and asked for the server work directly.

Forces:

- **A browser forgets.** Another machine, a cleared store or a private window shows a card again, and
  a player who plays on two machines sees every card twice. The owner's unit is the account, not the
  machine (ADR-0078 kept a field's map in the browser only because its charter put the server out of
  scope).
- **The account is auth-service's.** The member is the account aggregate; the town's welcome is due
  "the first time an account's character stands in the town", so per character is the wrong grain
  too.
- **The catalogue is presentation.** Which cards exist, their words, pictures and triggers are the
  client's and will grow ("we will use it in a lot of places"). A server that validated card ids
  against a list would need a release for every new card.
- **Marking can fail** (network, a closed tab between the click and the write). Either a card can be
  lost (marked before the player saw it) or repeated (shown again after a lost mark).

Recorded without adversarial review: no `challenge-me` pass (charter pre-approval).

## Decision

1. **Seen is per account, kept by auth-service** on the member, in its own table
   (`member_id`, `card_id`, `seen_at`; one row per member and card). No other service holds it; the
   browser holds no copy that outlives a load.
2. **The server keeps an opaque set of card ids.** It checks a card id's shape only (a short
   lowercase key) and never its meaning; the client owns the catalogue. A new card is a client change
   alone.
3. **Read and mark through the gateway**, as the signed-in member: identity from the token, never the
   request. Marking is idempotent: marking a seen card again succeeds and keeps the first `seen_at`.
4. **At least once, never zero.** The client marks a card only when the player presses its button,
   never on showing it. A mark that fails is not retried in the load; the card is due again on the next
   load. A card may show twice; it never goes unshown. A card is never shown on a guess: until the
   read answers, no card is due.

## Consequences

- auth-service gains a migration, a repository, a use in the member service and two RPCs
  (`common/api/proto/auth/auth.proto`, regenerated); the gateway gains two typed routes and the
  contract and client are regenerated with them.
- A failed read means no tutorials that load; the next load tries again.
- Retiring a card leaves its rows behind, harmless; nothing cleans them in v1.
- A member deleted takes its rows with it (the foreign key cascades).
- Replay ("show tutorials again") would be a delete on the same set; out of v1 (FS-PG5A4 D7).
