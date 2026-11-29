---
id: I-4X983-3
status: done
implements: FS-4X983
blocked_by: [I-4X983-2]
labels: [blocked]
title: "FS-4X983 slice 3 (Phase A): the compositor: every player figure drawn from its body and head as one figure (game-client)"
---
Implements FS-4X983 §D, §F (Requirements 19-23, 31-33)

**Phase A. Lane: agent (AFK).** No server change. Tests and `/code-review` apply. No recolour yet:
layers draw in their baked tones (I-4X983-4 adds it).

## What to Build

1. **One resolution rule (R21).** Extend `characterSheet` (`src/render/art/animationSelect.ts`)
   into one function: (class, specialization, gender, race, appearance) → body sheet, head layer,
   and the recolour keys I-4X983-4 will use. A look with no layered bake yet resolves to its
   whole-figure sheet and no head (R44's transitional path, removed in I-4X983-12).
2. **Inputs and fallbacks (R22).** Read race, gender and appearance from `current_player` /
   `other_players[]` and from the character read, with FS-KHVYR's names: `race` (`human`, `orc`,
   `dusk_elf`, `erfanthan`), `gender` (`male`, `female`), `appearance` (`{hairstyle, hair_colour,
   skin_shade}`), all optional on the broadcast (I-KHVYR-4 adds them). Absent: Human, the
   class's gender today, the default appearance. Unknown race or out-of-range index: that race's
   default for the pick. No warning.
3. **The compositor (R19, R20, R23).** `CharacterAnimator` drives a head sprite beside the body
   sprite in the same container: same clip, frame, facing, anchor and scale, head over body.
   Tint, alpha, visibility, scale, flip and effects reach both. The name marker uses the higher
   crown. `SpecLooks`' re-dress swaps both layers between one frame and the next.
4. **Every place (R31-R33).** `HubScene`, `FieldScene`, `BarrowspireScene` (own and others),
   `MenuFigure` (roster portraits, hero, creator preview), the party busts (`bustPortrait.ts`: cut
   from the composite into the bust's own texture, owned by `UIScene`, freed with the bust) and the
   dev gallery card.

Proven on the mercenary's layered base look from I-4X983-2; every other look still draws its
whole-figure sheet.

## Acceptance Criteria

- [ ] A male Human mercenary with no appearance fields draws body + head, head over body, on one
      anchor, in the town, a field, a run, the main menu, the creator and a party bust; it looks
      as today.
- [ ] The resolution function's table test covers base and spec looks, both genders, each race,
      absent fields, an unknown race and out-of-range indices.
- [ ] A tint or alpha set on a figure reaches both layers; both sprites change frame together
      (test on the animator with a fake sprite pair).
- [ ] The name marker sits on the higher crown.
- [ ] The head/body seam holds at render scales 1.37 and 1.5: no gap or doubled edge between the
      layers (test or browser check at each scale).
- [ ] A party bust holds no frame of a scene-scoped group (test).
- [ ] A look without a layered bake draws its whole-figure sheet, as today.
- [ ] The dev gallery shows a layered figure card.
- [ ] `npm test`, lint, `lint:fence`, `tsc --noEmit`: no new failures versus the branch point.

## Files expected to touch

- `game-client/src/render/art/animationSelect.ts`, `character.ts`, `specLooks.ts`, `menuFigure.ts`, `manifest.ts` (+ tests)
- `game-client/src/scenes/HubScene.ts`, `FieldScene.ts`, `BarrowspireScene.ts`, `MainMenuScene.ts`, `CharacterCreationScene.ts`, `UIScene.ts`
- `game-client/src/ui/bustPortrait.ts`, `PartyFrames.ts`
- `game-client/src/types/gameState.ts` (only if I-KHVYR-4 has not landed: the same optional fields, FS-KHVYR's names)
- `game-client/src/dev/gallery/GalleryScene.ts`, `families.ts`

## Hotspots

The three world scenes (large, shared by every in-flight client FS); `character.ts`;
`animationSelect.ts`; `CharacterCreationScene.ts` and `src/types/gameState.ts` (both shared with
FS-KHVYR's client slices: adopt its field names, coordinate before editing).

## Blocked By

- I-4X983-2: the first layered bake to draw.

## Spec Reference

FS-4X983 §D R19-R23, §F R31-R33, §I R44; User Stories 1-4, 16, 18-20, 26.

## TDD Approach

- RED: the resolution table (looks × genders × races × fallbacks).
- RED: the animator moves a body and head sprite pair together; tint reaches both.
- GREEN: resolver, head sprite in the animator, scene wiring.
