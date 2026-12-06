---
id: I-544VP-4
status: done
implements: FS-544VP
blocked_by: [I-544VP-2, I-544VP-3]
labels: [ready-for-agent]
title: "FS-544VP slice 4: every settlement of a delver carries their sent item, and the settlement record lists it (game-service)"
---
Implements FS-544VP §C R16, §D R24, §API surface

**Lane: agent (AFK), charter.** game-service only; fills the proto field slice 3 adds.

## What to Build

- `types.RawPlayerState` and `types.RankedPlayerState` gain `SentHome []*types.ExtractedItem`.
- `rawPlayerStateOf` (`session.go` ~3580) reads the body's sent-home record into `SentHome`,
  outside the `held` filter, beside `consumedItemIDsOf` (R16). So escape (`settleEscape`), death and
  removal (`settleDeath`, `RemovePlayer`) and the run's end (`getRawMatchState`) all carry it.
- `rankPlayers`, `PublishSettlement` (its field-by-field copy, `service.go` ~94) and
  `formatMatchData` (`pb.PlayerItems.SentHome = extractedInventoryToPb(player.SentHome)`) copy it
  through.
- `settlementRecordOf` (`settle_on_resolve.go`) appends each sent item to `carried` with
  `Found: true, SentHome: true`; `types.SettlementCarriedItem` gains
  `SentHome bool \`json:"sent_home,omitempty"\`` (R24).

Expected files: `game-server/game-service/internal/types/game.go`, `internal/game/session.go`
(`rawPlayerStateOf` only), `internal/game/service.go`, `internal/game/settle_on_resolve.go`, tests
beside them. **Hotspot:** `session.go` (FS-2A6D8, FS-36KZS) and `types/game.go`.

## Acceptance Criteria

- [ ] Escape, death, removal after a disconnect and a run's-end settlement each put the sent item
      in that member's `PlayerItems.sent_home`; never twice for one member.
- [ ] A death still drops the member's other unsafe finds.
- [ ] A member with no record has an empty `sent_home`; existing settlement tests green.
- [ ] The settlement record lists the sent item in `carried` with `found` and `sent_home` true on
      both outcomes.
- [ ] A room trial settles nothing, as before.
- [ ] `make test`, `make lint`, `make check` green.

## Blocked By

I-544VP-2 (the sent-home record on the body), I-544VP-3 (the proto field)

## Spec Reference

FS-544VP §C R16, §D R24; Edge States (death, escape, disconnect after sending, room trial, pod
death); user stories 3, 18, 19.

## TDD Approach

- RED: a delver with a sent-home record dies; the published partial event's
  `PlayerItems.sent_home` holds the item.
- GREEN: the field through `rawPlayerStateOf` → ranked → proto.
