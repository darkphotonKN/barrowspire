---
id: I-28DDG-11
status: done
implements: FS-28DDG
blocked_by: []
labels: [ready-for-agent]
title: "FS-28DDG slice 11: the menu's music, composed in code, under the main menu and character creation (game-client)"
---
Implements FS-28DDG §Change: The menu's music

**Lane: agent.** Client only. Touch the menu scenes' preload and create only.

## What to Build

- `tools/music/compose.mjs`: the `menu` track, rendered and encoded to
  `public/audio/music/menu.m4a` (N5).
- `audio/menuMusic.ts`: `MENU_TRACK`, `MENU_SCENES`, `menuMusicStage` (kept while either menu
  scene is busy), `menuMusic` (one per game), `playMenuMusic` (enter, and leave at the scene's
  end) (N1–N3).
- `worldMusic.ts`: `sceneBusy(status)`, shared by both stages.
- `MainMenuScene` and `CharacterCreationScene`: preload `MENU_TRACK`; create calls
  `playMenuMusic(this)` (N1, N4).

## Acceptance Criteria

- [x] Every criterion in the section except the listening check (I-28DDG-12).
- [x] Tests pass: full vitest, tsc, lint, lint:fence.

## Spec Reference

FS-28DDG §Change: The menu's music: N1–N5.
