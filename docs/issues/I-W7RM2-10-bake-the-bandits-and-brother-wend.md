---
id: I-W7RM2-10
status: done
implements: FS-W7RM2
blocked_by: []
labels: [ready-for-agent]
title: "FS-W7RM2 slice 10: bake the five bandit looks and Brother Wend from the encounter cast, with the guideline's outlaw clause and their contact sheet (bake tool + design guideline, presentation-only)"
---
Implements FS-W7RM2 §G (R34–R37)

**Lane: agent (AFK). Presentation-only: skips code-review. Art never blocks the chain:** slice 5
draws the mercenary stand-in until the `bandits` group lands; an owner change is a re-bake.
**The guideline amendment is a rule change flagged to the owner** (R36): write it with its
amendment notes and say so in the report.

## What to Build

1. **The outlaw clause** (R36): `game-client/docs/design-guideline.md` "Enemy design language"
   gains the outlaw clause (field worlds only) with R36's six bullets, each carrying *(Amended at
   the owner's approval of FS-W7RM2, <date>.)*; the summary line under "Enemies" names it beside
   the field-wildlife clause. Written first: the bakes below follow it.
2. **Five bandit looks** (R34): whole-figure bakes built from the encounter cast (`encounter.js`,
   FS-4EC7Z §H R36) on the shared rig, the town's human re-outfitted (ADR-0105 Decision 5: no
   layered figure). Clips idle, walk, attack, death, 8 directions. Cutthroat `a` (hood, leather
   jerkin, long knife, blood-red sash) and `b` (iron skullcap, blood-red bandana over the face,
   short sword); archer `a` (blood-red hood and short cloak, short bow, hip quiver) and `b` (kettle
   helm, brigandine, the same bow), its attack the archer class's draw and loose with the arrow on
   the strike key; brute `a` (broad, rusted nasal helm, hide mantle over mail, blood-red sash,
   two-hand axe), brute tier. The red is the clause's dark dyed red, never a player's `oxblood`;
   the shared face with eyes never emissive. One art group, `bandits` (slice 5's id).
3. **Brother Wend** (R35): `folk_road_pilgrim` (appearance `road_pilgrim`), a re-dressed variant of
   the encounter pilgrim baked as a whole-figure folk sheet like the town's residents: sun-faded dun
   habit frayed at the hem, hood back, grey-bearded, staff and gourd, a bundle on his back. The
   folk's clips. In the folk sheets' group.
4. **Contact sheet** (R37): the five bandit looks and Wend beside the knight, 8 directions x each
   clip at game scale (`tools/bake/lib/contact.mjs`); its path reported for the owner.

Bake only the new pieces (battery mode).

## Acceptance Criteria

- [ ] The guideline carries the outlaw clause's six bullets with their amendment notes and the "Enemies" summary names it.
- [ ] Five bandit looks and Wend are cast entries built in code on the shared rig and baked to `public/art` with manifest entries; the bandits in group `bandits`.
- [ ] Cast tests hold: the bandits' red is darker than `oxblood`, no emissive eyes, cutthroat `b`, archer `b` and the brute wear helms.
- [ ] The contact sheet is written and its path given in the report.
- [ ] Bake-tool tests and `npm test` pass.

## Files expected

- `game-client/docs/design-guideline.md` ("Enemy design language", "Enemies" summary)
- `game-client/tools/bake/page/characters/encounter.js`, `cast.js`, `folk.js` + `encounter.test.mjs`, `castLooks.test.mjs`, `folk.test.mjs`
- `game-client/tools/bake/page/catalogue.js` (**shared bake hotspot**)
- `game-client/public/art/*`, `public/art/manifest.json` (generated; **shared bake hotspot**)

## Blocked By

None.

## Spec Reference

FS-W7RM2 §G R34–R37 (the bandit and Wend sheet); User Stories 26, 27, 30, 31; Acceptance Criteria 20 (bandits and Wend), 21; Edge States "Owner rejects a bandit look".

## TDD Approach

- RED: a cast test that each bandit look exists with its archetype, its helm or hood, and a red darker than `oxblood`.
- GREEN: the cast entries; then one bake of the new pieces and the contact sheet.
