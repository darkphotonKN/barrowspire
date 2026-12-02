---
id: I-NCC9J-7
status: done
implements: FS-NCC9J
blocked_by: []
labels: [ready-for-agent]
title: "FS-NCC9J slice 7: frames for teammates elsewhere, skeleton rows, the expiry line (game-client)"
---
Implements FS-NCC9J §Requirements R25–R27

**Lane: agent (AFK).** Built against FS-NCC9J's wire shapes (`reserved`, `online`).

## What to Build

- A teammate not in the player's world shows name and class bust only (no state word); a member
  with `online: false` is greyed.
- After the members, one skeleton row per `reserved` entry: the invitee's name, a grey pulse where
  the bust and bars go, no countdown; replaced by a real frame on join, gone on decline or expiry.
- When a reserved slot's `expires_at` passes without a join, the leader's client writes "No answer
  from <name>." as a system line.

## Acceptance Criteria

- [ ] A teammate absent from the world's state draws name and bust, no word.
- [ ] `online: false` greys the frame.
- [ ] Each `reserved` entry draws a skeleton row with the name; a join replaces it, a decline removes it.
- [ ] The leader's client writes the expiry line at `expires_at` (clock injected); other members do not.
- [ ] Rows (members + skeletons, up to the size) clear the chat window, panel and prompts at 1080x720.
- [ ] `vitest` green; lint fence passes.

## Blocked By

None (server: I-NCC9J-3 for `reserved`, I-NCC9J-4 for `online`)

## Spec Reference

FS-NCC9J §Requirements R25–R27; §User Stories 6, 7, 18.

## TDD Approach

- RED: a layout test that a party with one member and one `reserved` entry yields a member frame and a skeleton row carrying the invitee's name.
- GREEN: the skeleton slot kind, then the drawing, then the expiry line.

## Browser check (2026-11-01)

- Skeleton rows did not show: expected, the server does not send `reserved` or an update on invite
  changes until I-NCC9J-3. Re-check skeletons and the expiry line once it lands; the rest of the
  slice can be checked now.

> Status audit, 2026-12-02: shipped; checked against the code on main. commit 84960fd7; src/ui/partyFramesLayout.ts:75,134,183-194 (skeleton rows, capped at size); PartyFrames.ts:128,413-421 (pulse); partyStore.ts:86,135,465-562 (away/online greying, leader's "No answer from <name>." on an injected clock). Tests partyFramesLayout.test.ts:290 (no bars for an unlisted member), :407 (away greyed), :449-522 (skeletons, join replaces), :733-782 (frames clear chat, panel, 
