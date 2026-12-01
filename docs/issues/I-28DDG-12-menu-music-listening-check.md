---
id: I-28DDG-12
status: open
implements: FS-28DDG
blocked_by: [I-28DDG-11]
labels: [hitl]
title: "FS-28DDG slice 12: the owner's listening check of the menu's music (HITL)"
---
Implements FS-28DDG §Change: The menu's music

**Lane: HITL (owner).** Restart the client only. No server change.

## What to Check

- Log in. The main menu's music rises over about 2 s: a low drone and a slow harp, then the far
  recorder (about 19 s in), then humming voices (about 38 s in).
- Open character creation, then go back. The music plays on through both switches, with no
  restart and no gap.
- ENTER THE TOWN. The menu's music falls away (about 1 s) as the village rises. *Change
  character* in the town brings the menu's music back from its top.
- **Feel.** Is it mysterious and low key, and of the same world as the town's? If it is off, name
  what: the tempo, an instrument, the mix. It re-renders in seconds
  (`node tools/music/compose.mjs menu`).
- **Loudness.** It is meant to sit about 3 dB under the village at the same Music level. Too soft
  or too loud sets its ceiling (`Tunes FS-28DDG`, N3).
- Let it play past one loop (96 s): no gap and no click at the wrap.
