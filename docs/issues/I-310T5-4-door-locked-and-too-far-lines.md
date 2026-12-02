---
id: I-310T5-4
status: done
implements: FS-310T5
blocked_by: [I-310T5-1, I-310T5-3]
labels: [ready-for-agent]
title: "FS-310T5 slice 4: the locked door's and the out-of-reach lore lines, keyed on door_locked and too_far (game-client)"
---
Implements FS-310T5 §A (Requirement 6: the `door_locked` and `too_far` rows)

**Lane: agent (AFK).** Client only. Blocked by the server's reasons (I-310T5-1) to be seen end to
end, and by I-310T5-3, which writes the same `loreCopy.ts`.

## What to Build

FS-XWHZP's reply table (`loreCopy.ts`) keys the two new reasons, `lore` tone:

- `door_locked` → "The door will not give. Its lock holds fast."
- `too_far` → "Out of reach. Come closer."

FS-XWHZP R17's fallback (an unkeyed reply's words as a `lore` line) stays for anything else. A
`too_far` reply still counts as a refused reach for the chest (`chestRefused`, FS-KE075 §J R60),
unchanged in the scene.

Expected files: `game-client/src/ui/loreCopy.ts`, `game-client/src/ui/loreCopy.test.ts`. No scene
change.

## Acceptance Criteria

- [ ] `loreForReply` on `{ success: false, reason: "door_locked", message: "escape door is locked" }` gives the R6 line, `lore`; the same for `too_far`.
- [ ] An unkeyed reply with a message still gives its words as `lore`; the empty frame gives nothing.
- [ ] With I-310T5-1 on the server, in a run, a locked escape door and an out-of-reach press show the new lines and never the server's words.
- [ ] `npm test`, `npm run lint`, `npx tsc --noEmit` green.

## Blocked By

I-310T5-1 (the server sends the reasons), I-310T5-3 (`loreCopy.ts`)

## Spec Reference

FS-310T5 §A R6 (`door_locked`, `too_far` rows and their note); user stories 17–18.

## TDD Approach

- RED: `loreCopy.test.ts`: `door_locked` gives "The door will not give. Its lock holds fast.".
- GREEN: two entries in `REPLY_LINES`.
