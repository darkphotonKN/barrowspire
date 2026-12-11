---
id: I-S7HGK-8
status: done
implements: FS-S7HGK
blocked_by: [I-S7HGK-1]
labels: [ready-for-agent]
title: "FS-S7HGK slice 8: the board drawn as a baked prop in its grass, with its own card (client)"
---
Implements FS-S7HGK §E Requirements 17, 18, 19, 23, 24

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11)**

## What to Build

- **Art.** A `noticeBoard` model in the bake tool's town props: two wooden posts holding a board with paper notices pinned on it, in the hub's style. A `notice_board` sheet in `townSheets()`, baked to the art manifest as the other town props are. Search the bake tool's README or scripts for how to bake; do not guess.
- **Wire and drawing.** The wire type's NPC function gains `notice_board`. The hub scene draws an NPC of that function from the prop sheet at its position, never through `folkLook` or `CharacterAnimator`: no walk, no facing. It still wears the function marker (sigil and "Notice Board" nameplate) and its quest mark above it.
- **Grass.** A few grass tufts are added around (1125, 555) in `GRASS`.
- **Names and map.** `ui/townMap.ts` gives `notice_board` no glyph. `data/npcNames.ts` names `notice_board` "the Notice Board".
- **Card.** `NPC_DIALOGUE.notice_board`: the card titled "Notice Board" with no role line and no bust (`bodyOf` gives none for the board, so no portrait is cut), the line "New notices are pinned at dawn.", the quest rows FS-VHYYH R55 already gives, then "Leave". Slice 9 orders and states the rows.
- **Unchanged.** No new sound. The keep-out list (K4) is unchanged.

## Acceptance Criteria

- [x] The `notice_board` sheet is baked and in the manifest; the scene draws it at the board's position with grass around it.
- [x] It never animates or turns, and shows the sigil, nameplate and quest mark (unit test on the NPC view choice; the art itself is checked by the owner).
- [ ] Clicking it or E within range opens the "Notice Board" card with no portrait, the line, quest rows and "Leave".
      (E within range: done and tested. A click: open, no hub NPC opens on a click today; asked of the owner.)
- [x] The town map has no glyph for it; `npcName("notice_board")` is "the Notice Board".
- [x] vitest, lint, lint:fence and `tsc --noEmit` green.

## Expected files

- `game-client/tools/bake/page/models/town.js` (`noticeBoard`), `game-client/tools/bake/page/catalogue.js`
- `game-client/public/art/manifest.json` and the town atlas images (baked)
- `game-client/src/types/gameState.ts` (`NPCState.function`)
- `game-client/src/render/art/hubFolk.ts` (exclude the board from `FUNCTION_NPC_SHEETS`)
- `game-client/src/scenes/HubScene.ts` (`renderNPCs`, `GRASS`, `NPC_DIALOGUE`, `bodyOf`)
- `game-client/src/ui/townMap.ts`, `game-client/src/data/npcNames.ts`, with tests

## Blocked By

I-S7HGK-1

## Spec Reference

FS-S7HGK §E R17–R19, R23, R24. Acceptance Criteria "The board" 3–4. User stories 1, 4–6, 20.

## TDD Approach

- RED: townMap test (no glyph); hubFolk/NPC view test that `notice_board` takes the prop path; the board's dialogue has the title, line and Leave with no portrait.
- GREEN: the type, the scene branch, the table entries; then bake.
