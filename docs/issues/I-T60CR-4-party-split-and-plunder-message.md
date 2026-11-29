---
id: I-T60CR-4
status: done
implements: FS-T60CR
blocked_by: [I-T60CR-3]
labels: [ready-for-agent]
title: "FS-T60CR slice 4: gold split across the living party on the floor, and the currency_plunder message"
---
Implements FS-T60CR §B R9–R11

## What to Build
- The split, at the moment of the take: sharers are the taker's party members in play on the taker's
  floor (alive, not escaped, not left behind; a body in a disconnect grace counts). No party is a
  party of one. Each gets `floor(gold / n)`, the taker also gets `gold mod n`. A gem stays whole with
  the taker (slice 3).
- A new server-to-client action `currency_plunder {taker, gold, gem?, yours}` sent on the take's tick:
  to every sharer with their own share (0 allowed), and, when the source held a gem, to every party
  member in play on the floor. `yours` true only on the taker's. A source with no currency sends
  nothing. Use the session's existing sender, never blocking the tick.
- Party membership from the session's party view (as the serializer's `PartyOf` uses it).

Files: `game-server/game-service/common/constants/game.go` (the action), `internal/game/run_currency.go`
(the split and the send), `internal/types/messages.go` (the payload), tests in `internal/game/`.

## Acceptance Criteria
- [ ] Party of three in play: 31 gold gives the taker 11 and each other member 10
- [ ] A dead, escaped or left-behind member gets no share and is not in the divisor; a member in a disconnect grace on the floor shares
- [ ] 2 gold in a party of three: taker 2, others 0, each sharer still sent a message with gold 0
- [ ] A gem is named in the message to every party member in play on the floor; only the taker's count changes
- [ ] A source with no currency sends no message
- [ ] `make test` (with lint and check) passes in game-service

## Blocked By
I-T60CR-3

## Spec Reference
FS-T60CR §B R9, R10, R11. User stories 8–12.

## TDD Approach
- RED: three delvers in one party in play, the seam with 31 gold from A: pouches 11/10/10 and three messages
- GREEN: the sharer set, the division, the send
