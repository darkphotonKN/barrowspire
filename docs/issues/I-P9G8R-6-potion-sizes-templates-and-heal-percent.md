---
id: I-P9G8R-6
status: done
implements: FS-P9G8R
blocked_by: []
labels: [ready-for-agent]
title: "FS-P9G8R slice 6: four potion sizes in the catalogue, heal percent on templates"
---
Implements FS-P9G8R §Change: Potion sizes

**Lane: agent** (items-service, common proto, seed scripts). Foundation slice: the data every
later slice reads.

## What to Build
- Migration `000034_potion_sizes` (up and down), per S1–S6: `consumables.heal_percent INT NOT NULL
  DEFAULT 0 CHECK (0..100)`; Lesser 10 % / stack 20 and Greater 30 % / stack 10 set by name where
  the seed-dev templates exist; Superior (50 %, stack 5) and Grand (70 %, stack 3) inserted with
  fixed ids `9a000000-…-000000000003/4` and `aa900000-…-000000000003/4`, Normal rarity by its fixed
  id, required level 1, min item level 1, a barrow-voice description; `healing_amount` set to the
  percent on the four templates and on every existing instance of them; every Lesser/Greater
  instance set to Normal, its template's name, item level 1, required level 1. Idempotent by name
  and id. The down removes Superior and Grand (instances first, marked destructive, as 000032's
  down) and drops the column; its header says S4–S5's rewrites are not undone.
- `ItemTemplate.heal_percent = 24` in `common/api/proto/items/items.proto`; `make gen` in
  `common/` (never hand-edit `items.pb.go`). The template queries in the repository select
  `c.heal_percent`; the handler maps it onto the proto. No HTTP model, gateway or `openapi.yaml`
  change.
- `scripts/seed-dev.sh`: Lesser/Greater catalogue rows at healing 10 / 30, stack 20 / 10, and an SQL
  `UPDATE` setting their `heal_percent` after create (beside the `min_item_level` update); its
  potion instances Normal, item level 1, healing equal to the percent. Template counts exclude
  Superior and Grand (the migration adds them).
- `scripts/seed-endgame-mercenary.sh`: the three Greater potions inserted at Normal, healing 30,
  item level 1, apart from the Runed gear insert; its 10-instance check still holds.

## Acceptance Criteria
- [ ] The FS section's items-service criteria (migration rows and test, idempotence, instance
      rewrite, down, `ListItemTemplates` carries `heal_percent`, contract files unchanged, seeds).
- [ ] `make test` passes in items-service; game-service and notification-service still build
      against the regenerated proto.

## Blocked By
None

## Spec Reference
FS-P9G8R §Change: Potion sizes S1–S8; User Stories 11–14, 19, 21–22; Acceptance Criteria
(items-service); Edge States (marketplace listing, rollout order).

## TDD Approach
- RED: a migration test that, after up on a database holding a Rare "Greater Heal Potion"
  instance, expects the four template rows (percent, stack, Normal) and the instance Normal with
  healing 30.
- GREEN: the migration; then a repository test that the template read returns `heal_percent`.

## Files it expects to touch
`game-server/items-service/migrations/000034_potion_sizes.{up,down}.sql`, the items-service
migration test, `game-server/common/api/proto/items/items.proto` + `items.pb.go` (generated),
`game-server/items-service/internal/items/{repository,handler,model}.go` (+ tests),
`game-server/scripts/seed-dev.sh`, `game-server/scripts/seed-endgame-mercenary.sh`.
