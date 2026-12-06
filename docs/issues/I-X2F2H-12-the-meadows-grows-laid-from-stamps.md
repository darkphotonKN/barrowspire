---
id: I-X2F2H-12
status: done
implements: FS-X2F2H
blocked_by: []
labels: [ready-for-agent]
title: "FS-X2F2H slice 12: Gentle Meadows grows to 4000 x 2600, laid from stamps, with more groves and rocks, hedgerows and a pond (game-service + game-client)"
---
Implements FS-X2F2H §Change: A sprawling Meadows

**Lane: agent (AFK).** The foundation slice of the change: the bigger map, the stamp data it is
laid from, and a keep-out's dressing kind end to end. Lays the whole plan of the map, so later
slices only add to it: the hermit's rise and the three den sites are reserved here as empty ground
(no spawn point within R71's / R78's clearances of them), and the east-edge gate spot is left
clear.

> Coordination: FS-W7RM2 (and every zone under ADR-0117) lays from the same stamp data. If a
> sibling slice has already added the stamp type, use it; otherwise add it in its own file
> (`internal/game/field_stamps.go`) for them to reuse, never inside `meadows_map.go`. The same holds
> for the keep-out `dressing` kind: FS-W7RM2's stream needs `water`.

## What to Build

1. **Size and the way in** (R63, R64, W6): `MeadowsMapWidth` / `MeadowsMapHeight` = 4000 / 2600;
   the hub entrance at the west edge's vertical middle, the arrival point just inside it, outside
   `FieldEntranceRange`. The hub side is untouched.
2. **Stamps** (R65, ADR-0117): a stamp is a named layout piece (keep-outs, and where it has them
   spawn points; later slices add lore objects, a den, a hut) relative to its origin; placing it
   offsets every entry. Stamps here: grove, rock outcrop, hedgerow run, pond, shrine ruin (its
   fallen stones only; the shrine's lore object is slice 15). `meadowsLayout.Layout()` composes the
   placed stamps and still returns copies (R66).
3. **The plan** (R66–R71, W3, W5, W10): sparse groves and rocks in proportion to the area; one pond
   (~360 x 220, southern half); hedgerows with gaps of at least 120 px; at most 80 keep-outs;
   28–32 boar spawn points, none inside a keep-out, none within 400 px of either arrival point (the
   east one is slice 17's, at the east edge's vertical middle), none within 500 px of the reserved
   hut site. Creature table, band (1–2), factors and the 45 s respawn unchanged (R71, R72, W1).
4. **Dressing kind** (R73, R74): `FieldObstacle` gains an optional dressing kind (`water`, `hedge`,
   `den`); the wall it builds carries it; `WallState` sends it as optional `dressing` only when
   set (hub, run, Forest walls serialize exactly as before).
5. **Client** (R74, R86): `WallState` gains optional `dressing`; `fieldDressing.ts` dresses by kind
   first (`water`: still water with a reed fringe and rim stones; `hedge`: a dense low line of bush
   and bramble), else today's size rule; an unknown kind falls back to the size rule. Deterministic
   per position. New baked pieces (reeds, bramble) only if `nature.js` has nothing that fits.

## Acceptance Criteria

- [ ] The Meadows is 4000 x 2600; the entrance is at the west edge's vertical middle, the arrival point inside the map and outside the entrance range.
- [ ] Two `Layout()` calls are equal; mutating one does not change the next; the layout is built from placed stamps.
- [ ] Every keep-out is inside the map; at most 80; exactly one `water`, at least three `hedge`.
- [ ] A flood fill over the walkable grid from the west arrival reaches every spawn point, the reserved hut site's door side, each reserved den site and the east gate spot.
- [ ] 28–32 spawn points; none inside a keep-out, within 400 px of either arrival point, or within 500 px of the hut site; beasts per px² not above today's 12 / (2000 x 1000).
- [ ] Creature table boar only, band 1–2, respawn 45 s (existing tests still pass, updated only for size and position).
- [ ] A wall with a kind serializes `dressing`; walls without one are byte-identical in the broadcast (serializer test).
- [ ] Client: kind-first dressing, size-rule fallback for none and unknown, identical plans on two clients (vitest).
- [ ] `make test` (game-service) and `npm test`, lint, `npx tsc --noEmit` (game-client): no new failures.

## Files expected

- `game-server/game-service/common/constants/game.go` (map size)
- `game-server/game-service/internal/game/meadows_map.go`, `meadows_map_test.go` (**hotspot**: slices 13, 15, 16, 17 add to it; serialize them)
- `game-server/game-service/internal/game/field_stamps.go` + test (new, **shared** with FS-W7RM2 and the zone FSs)
- `game-server/game-service/internal/game/field_place.go` (`FieldObstacle` kind; `InitialFieldMapObjects` passes it; **hotspot**, FS-JMQ16 / FS-6J5F3 / FS-THHST also extend it)
- `game-server/game-service/internal/game/factory.go`, `internal/components/wall.go`, `internal/types` (`WallState`), `internal/serializer/state_serializer.go` (**hotspot**)
- `game-client/src/types/gameState.ts`, `game-client/src/render/world/fieldDressing.ts` + test, `fieldLook.ts` + test
- `game-client/tools/bake/page/models/nature.js`, `catalogue.js`, `public/art/*` (only if new pieces; rebake from the merged tree)

## Blocked By

None. (Big-map broadcast cost is FS-JMQ16's nearness culling; this slice does not wait on it.)

## Spec Reference

FS-X2F2H §Change: A sprawling Meadows: §I R63–R72, §J R73–R74, §O R86 (water, hedge); M1, M5, W1, W3, W5, W6, W7, W10.

## TDD Approach

- RED: the Meadows' size and entrance test; the 80-keep-out budget; the reachability flood fill; the spawn clearances.
- RED: serializer test, a kinded wall sends `dressing`, an unkinded one does not.
- RED: `fieldDressing` dresses `water` / `hedge` by kind and falls back for an unknown kind.
- GREEN: stamps, the new plan, the kind on the wire, the client dressing.
