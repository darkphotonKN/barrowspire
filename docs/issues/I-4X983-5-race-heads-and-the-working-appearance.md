---
id: I-4X983-5
status: open
implements: FS-4X983
blocked_by: [I-4X983-2]
labels: [blocked]
title: "FS-4X983 slice 5: race heads with the picked looks: the per-race table, ears and tusks, the picked hairstyles, hair colours and skin shades, proven on the mercenary (m) and the wizard (f) (game-client bake)"
---
Implements FS-4X983 §H (Requirements 38-43), §C (Requirement 16)

**Lane: agent (AFK).** No server change. Code plus art: tests and `/code-review` apply. Rewritten by
the 2026-11-29 restructure (Kranti, "Variants now, slim art"): the looks are picked now, in a
`/variants` round on today's whole-figure rig, so the race heads are built once with the real
picks. There is no working appearance and no Phase B re-bake (FS-4X983 D7, D8, R37, R40 and R43,
corrected 2026-11-29).

> The variants pick is in (2026-11-29, `## The pick` below; the values are FS-4X983 Appendix A).
> Only I-4X983-2 still blocks this slice.
>
> Coordination: rebake from the merged tree; never hand-merge `manifest.json`.

## What to Build

1. **The per-race table (R16)** under `game-client/src/data/`: one source, read by the client and
   by the bake (as the bake reads the client's theme, `lib/source.mjs`). Per race (`human`, `orc`,
   `dusk_elf`, `erfanthan`): the 3 picked skin shades, 4 picked hair colours and 3 hairstyle slugs,
   in R39's index order, each colour a `BARROW` token or blend (ADR-0013). Human's order is fixed by
   FS-KHVYR's backfill and never changes; the defaults per race × gender sit at R40's indices.
2. **Base tones at the light end.** The recolour is a ratio, so recolouring a tone upward clips the
   highlights. Each race's head layers bake their skin at the lightest of that race's shades.
   *(Readings, flagged for Kranti: the same clip applies to hair, so hair bakes at the lightest
   picked colour unless the pick says otherwise; body sheets are shared by every race, so their
   skin bakes at the lightest shade of all four tables, and the mercenary body from I-4X983-2 is
   rebaked to it.)* The bake reads the base tones from the table, so bake and client cannot drift.
3. **Ears, jaw, tusks and eyes (R38).** Opt-in `head()` options, as picked (Appendix A.2): Human
   round (today's), Orc pointed and swept back with the heavier male jaw and two lower tusks over
   the lip, Dusk Elf long leaf ears, Erfanthan small backswept points. The Erfanthan's face
   drawing gets the muted oxblood iris (R38, Appendix A.3): an opt-in on `face()`, lit, never
   emissive, outside the recolour mask; every other face stays byte-identical. No change to any
   non-player head.
3a. **The design guideline's *Faces* rule (R38a).** Amend `game-client/docs/design-guideline.md`
   *Faces* for the Erfanthan's iris, marked *(Amended at the owner's pick, 2026-11-29,
   FS-4X983.)*. This is a guideline-touching rule change: name it in the slice's report.
4. **The picked hairstyle builders.** Each race's 3 picked styles in a male and a female form (a
   male form may carry its beard; a female form never, S5), built in code and ported cleanly from
   the picked variant's values in FS-4X983 Appendix A.2 (never commit a variants worktree; the two
   rounds' builders become one hairstyles module). Things that must not take the hair colour stay
   out of the hair mask (the Orc's bone ring, the Dusk Elf's brass clasp, the Erfanthan's bone
   beads). The builders take the spec looks'
   rule (R42) so I-4X983-6 can use them on the Berserker, Hunter, Pyromancer and Sellsword.
5. **Baked on the two bareheaded base looks in their genders today, as proof:** the mercenary
   (male, split by I-4X983-2) and the wizard (female: split her here, `char_wizard_base_f`). Every
   race × every picked hairstyle on each: 24 head layers. The default heads go in the look's own
   group; the rest go in the look × gender × race head groups R26 names.
6. **R41's composite test.** Human's default must still draw today's figure. Since the shipped
   layers bake at the light end, the test bakes a test-only pass of the Human default at today's
   tones (`GEAR.skin`, `hairDark` for him, `raven` for her) and matches `char_mercenary_base` and
   `char_wizard_base` frame for frame within the named seam tolerance. The pick settled R41's
   dark-hair flag: "dark" is one entry, `hairDark` on a male style and `raven` on a female one.
7. **Contact sheet (R13):** both looks × 4 races × 3 hairstyles, every clip × 8 directions, at game
   scale and ×1.5, with seam close-ups: the wizard's hair fall over her back, the beard over the
   collar, the tusks at the mouth, the crest and the scalp-lock on the crown; every back-hung
   style at `nw` and `n` (R39b); each race's three shades side by side (R39a); the Erfanthan's
   eyes beside a glowing-eyed hostile at game scale.
8. **Tune at bake (R39a).** Spread each race's three skin shades to a visible step (sorted by
   lightness, neighbours at least 12 L\* apart on the raw tone, and three steps by eye at game
   scale in a lit and a dark room), keeping names, order and Human's shade 1 at `GEAR.skin`;
   move the Erfanthan's "Spire-stone pale" off white. Record the tuned expressions here and in
   the table.

## The pick

Recorded 2026-11-29 from the `/variants` round on today's whole-figure rig (the mercenary carrying
the male heads, the wizard the female). Kranti: "make erfanthan's eyes a little red, otherwise pick
for me the ones that fit our serious fantasy medieval options and go ahead"; the coordinator
picked. **Every build value (tones as `BARROW` expressions, ears, jaw, tusks, each hairstyle's
parts) is in FS-4X983 Appendix A.2 and A.3**, the source to port from; the round's working files
are disposable.

| Race | Pick | Shades 0 · 1 · 2 | Hairstyles 0 · 1 · 2 | Colours 0 · 1 · 2 · 3 | Defaults him / her (style · colour · shade) |
|---|---|---|---|---|---|
| Human | `human-b` "hard-wintered", with `human-a`'s brown | fair · today's (`GEAR.skin`) · weathered | cropped · tied · long | flax · brown (`GEAR.hairBrown`) · dark (`hairDark` / `raven`) · grey | 1·2·1 / 2·2·1 |
| Orc | `orc-b` "grey-hide brutes" | ash-olive · grey-moss · slate-dark | scalp-lock · dreads · spiked crest | black · iron grey · dark rust · bone-white | 0·0·1 / 1·0·1 |
| Dusk Elf | `dusk_elf_A` "twilight court" | porcelain · pale rose · ivory | long straight · braided crown · half-up with a clasp | silver-white · pale gold · ash · midnight | 0·0·1 / 0·0·1 |
| Erfanthan | `erfanthan_A` "cut from the Spire" | ash-grey · slate-blue · storm grey | close-shorn · long with bone beads · one swept-back braid | white · slate-blue · black · Spire-stone pale | 0·0·1 / 1·0·1 |

- **Human** keeps today's mercenary (tied, his default) and wizard (long, her default) exactly,
  in `hairDark` and `raven` on `GEAR.skin` (R41). `human-b`'s chestnut brown rendered orange and is
  replaced by `human-a`'s `GEAR.hairBrown`.
- **Orc:** `orc-a`'s moss hide was rejected (saturated, near the safe green). Jaw 1.18 for him;
  longer tusks; longer swept-back ears; a bone ring on the scalp-lock (outside the hair mask).
- **Dusk Elf:** long back-swept ears (0.085 H), silver-white the default, a brass clasp (outside
  the hair mask).
- **Erfanthan:** Spire masonry tones cooled with slate, small backswept points, white the
  default, bone beads (outside the hair mask), and **the oxblood irises** (Kranti's call; FS-4X983
  P3: lit, never emissive, so never the hostile channel).
- **For every race, tune at bake (What to Build 8):** the three shades rendered nearly identical,
  so widen them; move the Erfanthan's "Spire-stone pale" off white; check every back-hung style
  from `nw`.
- The four new-gender bodies are I-4X983-6's (recorded there).

## Acceptance Criteria

- [ ] The table matches `## The pick` and FS-4X983 Appendix A.2 in R39's order (with R39a's tuning); Human's order unchanged.
- [ ] The table holds tokens only (lint fence) and is read by both the bake and the client (test).
- [ ] Every head layer's baked skin is its race's lightest shade (test against the table).
- [ ] The R41 test pass matches today's mercenary and wizard sheets within the named tolerance.
- [ ] Each race's head draws its ears; the Orc's tusks show at play size.
- [ ] Each race's three shades read as three steps (R39a); the Erfanthan's four hair colours are
      distinct; every back-hung style is clean at `nw` and `n` (R39b).
- [ ] The Erfanthan's irises are the muted oxblood, never emissive, outside the mask; every other
      race's face drawing is byte-identical; the guideline's *Faces* rule is amended (R38a).
- [ ] Every head layer shares its body's frame box and carries its mask; the bone beads are outside
      the hair mask (manifest tests).
- [ ] Every non-player sheet is byte-identical; `npm run bake -- --check` clean; guards pass.
- [ ] `public/art` size and bake time recorded on this issue (R45, R46); over 241 MB stops and
      escalates.
- [ ] `npm test` and lint: no new failures versus the branch point.

## Files expected to touch

- a new per-race table under `game-client/src/data/` (+ test)
- `game-client/tools/bake/page/characters/anatomy.js` (opt-in ears, jaw and tusks), a hairstyles module beside it, `cast.js`, `fabrics.js`, `face.js` (the Erfanthan's iris; brows if they need it)
- `game-client/docs/design-guideline.md` (*Faces*, R38a)
- `game-client/tools/bake/page/catalogue.js`, `lib/source.mjs`, `lib/contact.mjs`
- `game-client/src/render/art/manifest.test.ts`
- `game-client/public/art/wizard-*.png`, `mercenary-*.png`, `head_*` atlases, `manifest.json`

## Hotspots

`anatomy.js` (`head()` shared with every human), `cast.js`, `fabrics.js`, `catalogue.js`,
`public/art/manifest.json`, the per-race table (read by I-4X983-4 and -6).

## Blocked By

- I-4X983-2: the layered bake pipeline.
- The variants pick: done 2026-11-29 (`## The pick`), no longer blocking.

## Spec Reference

FS-4X983 §H R38-R43 (R38a, R39a, R39b), §C R16, §B R10, R12-R13, §E R26; Decisions S4-S6, P2, P3;
Appendix A.2, A.3; User Stories 1, 3, 6, 11, 22, 28.
Absorbs the closed I-4X983-14 to -17.

## TDD Approach

- RED: the table's shape, order and token-only test; the base tone is each race's lightest shade.
- RED: the R41 test pass for the wizard; the mercenary's still holds.
- GREEN: the table, the race head options, the hairstyle builders, the bake.
