---
id: I-KHVYR-9
status: done
implements: FS-KHVYR
blocked_by: []
labels: [ready-for-agent]
title: "FS-KHVYR slice 9: race, gender and appearance on party members in party_update (game-service)"
---
Implements FS-KHVYR §E (Requirements 23–24), for FS-4X983 §F R32–R33

**Lane: agent** (game-service only). Missed by the original slicing: FS-4X983 R32 wants party busts
in each member's own race, gender and appearance, but `party_update` carries none of them, so the
client can only fall back to the class default. The client half (reading the fields on a member
entry) is I-4X983-3; nothing in game-client changes here.

**Hotspots:** `game-service/internal/gameserver/party_updates.go` (`updateMessage`, which builds
each member entry); `internal/gameserver/party.go` (`joinerOf`); `internal/partystore/redis.go`
(`Joiner`, `Member`); `internal/partystore/scripts.go` (`wireMember`, the argument packing of
`Create`, `Invite`, `Accept`, `CreateMatched`); `internal/partystore/scripts/{create,invite,accept,create_matched}.lua`.
**Never touch** `internal/matchmaker`, `match_queue`, `handoff` or `queuemetrics`.

## Where a member's character comes from (incl. off-pod members, FS-NCC9J)

A `party_update` member entry is not built from a seated body. `updateMessage` builds it from the
party as Redis answered it (`partystore.Party.Members`), on whichever pod made the change, and a
`party_update` letter carries that built message to the other pods (`party_courier.go`). Each
member's record in Redis is written once, by **the member's own pod as they join**, from
`joinerOf(player)`, i.e. `player.Character`, the `types.CharacterInPlay` set at hub entry (the
creator in `create.lua`, the inviter in `invite.lua`, the accepter in `accept.lua`, every matched
player in `create_matched.lua`). Today it stores only `name` and `class`.

So the character data is reachable for every member, on any pod, through the member record:

- A local or same-pod member: `player.Character` already holds `Race`, `Gender`, `Appearance`
  (I-KHVYR-3).
- A matched member still on another pod (FS-988SM): `resolveMatchedPlayers` builds them from
  `MatchStart`'s `Character types.CharacterInPlay json:"character"`, which already serializes
  `race`, `gender` and `appearance`. No matchmaker change is needed.
- A member record never changes character: changing character leaves the party (FS-NCC9J §Change:
  Changing character leaves the party), and no change of race, gender or appearance exists after
  creation (FS-KHVYR Out of Scope).

The only members without the fields are those whose character in play has no race, and those whose
record was written before this change (a party already in Redis at deploy, or a letter from a pod
not yet rolled). Both send none of the three.

## What to Build

- `partystore.Joiner` and `partystore.Member` gain `Race`, `Gender` (string) and `Appearance`
  (`types.Appearance`, reused, not redefined). `Member`'s JSON names (the inter-pod form) gain
  `race`, `gender`, `appearance`, omitted when there is no race.
- `joinerOf` fills them from `player.Character`.
- The four Lua scripts store them on the member's record, only when there is a race, and `snapshot`
  hands them back; `wireMember` parses them. How they ride ARGV is the implementer's choice (extra
  positional args, or one JSON-encoded look per joiner); `create_matched.lua`'s per-joiner stride
  and its `args` capacity in `CreateMatched` change with it.
- `updateMessage` adds `race`, `gender` and `appearance` `{hairstyle, hair_colour, skin_shade}` to
  each member entry, snake_case and shaped exactly as `PublicPlayerState` sends them (FS-KHVYR §E
  R23, e430193f), only when the member's race is non-empty. Absence keys on the race, never on a
  zero appearance: picks of 0/0/0 are valid.
- No race bonus anywhere on the member record or the wire (R24). Reserved slots (`reserved`) are
  unchanged.

## Acceptance Criteria

- [ ] A party with an Orc female (picks 2/3/2) and a Human male (picks 0/0/0): every member's
      `party_update` lists each of them with `race`, `gender`, `appearance: {hairstyle,
      hair_colour, skin_shade}` matching their seated character, the Human's appearance present as
      zeros.
- [ ] The same holds for a member held on another pod: the update told through a `party_update`
      letter carries the fields as built from Redis (cross-pod test).
- [ ] A matched party (FS-988SM) lists a remote matched player with the race, gender and appearance
      of the character they queued with.
- [ ] Present when known, absent otherwise: a member whose character in play has no race, or whose
      record carries none (written before this change), sends no `race`, `gender` or `appearance`
      keys at all (absent, never `null`, never an empty string or a zero object).
- [ ] No member entry or member record carries the race bonus.
- [ ] Every party flow that lists members still sends the same `player_id`, `name`, `class`,
      `joined_at`, `where`, `pod_id`, `online` as before (existing party tests unchanged and green).
- [ ] No file under `internal/matchmaker`, `match_queue`, `handoff` or `queuemetrics` changes.
- [ ] `make test` green in game-service.

## Blocked By

None. I-KHVYR-3 (`CharacterInPlay` carries the choices) and I-KHVYR-4 (`PublicPlayerState`'s
fields, the shape to match) are committed.

## Spec Reference

FS-KHVYR §E R23 (race, gender and appearance from the seated character, absent without a race),
R24 (no race bonus on the wire), User Story 22; FS-4X983 §F R32 (busts in the character's own race,
gender and appearance), R33 (party busts); FS-R82NV R21 / FS-NCC9J R21 (the `party_update` member
shape this extends).

**Spec note for the records:** FS-KHVYR §E names only `PublicPlayerState`, and FS-R82NV R21's member
shape lists no look. This slice extends R23's three fields to the party member entry so FS-4X983
R32 can be met; it adds no race label to the party frames, so FS-KHVYR R36 ("party frames show no
race") stands as a statement about displayed text. The FS lines should catch up (a sentence in §E
R23, and the member shape in FS-NCC9J R21) so code-review's spec axis can find it.

## TDD Approach

- RED: partystore test: a joiner with race, gender and appearance, through create, invite, accept
  and a matched create, reads back on the `Member`; a joiner with no race reads back with none.
- RED: gameserver test: `updateMessage` for a party with a raced and a raceless member gives the
  first the three keys and the second none.
- GREEN: the `Joiner`/`Member` fields, the script args and record keys, `wireMember`, `joinerOf`,
  and the member entry in `updateMessage`.
