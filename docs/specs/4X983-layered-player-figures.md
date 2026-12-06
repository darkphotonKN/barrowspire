# FS-4X983: Layered player figures

> Status: work-order · SPECIFICATION.md: `game-client/SPECIFICATION.md` "### Presentation" (race, gender and appearance on every player figure) → this FS · Sibling (same scoping session, 2026-11-29): [FS-KHVYR](KHVYR-races-and-character-creation.md) (the races, the choices, where they are stored, and the fields that carry them) · Changes: [FS-1J1CB](1J1CB-specialization-looks.md) via `## Change: Spec looks on the layered figure → FS-4X983` (§E and §F here); [FS-67QQY](67QQY-faces-on-the-human-cast.md) R7 via `## Change: Erfanthan red irises → FS-4X983` (P3 and R38 here); [FS-9JV5K](9JV5K-wandering-merchant.md) R26 and [FS-4EC7Z](4EC7Z-dungeon-encounters.md) R36 (their NPC stand-in) via `## Change: Whole figures on demand → FS-4X983` (E5 and R44 here) *(integrator correction 2026-11-29 — reason: escalation E5)* · Related: [FS-2325V](2325V-pre-rendered-isometric-art.md) (the pre-rendered character art; §E.6 left room for layers), [FS-67QQY](67QQY-faces-on-the-human-cast.md) (the shared face, brows from the hair), [FS-HF0WW](HF0WW-2x-archer-walk-attack-leg-clearance-trim.md) (sheet scale and trim), [FS-C4JWH](C4JWH-scene-scoped-art-loading.md) (art loaded per scene) · Related ADRs: [ADR-0013](../adr/0013-client-styling-is-token-only-and-the-fence-must-be-watched-to-fail.md) (tokens only), [ADR-0020](../adr/0020-game-canvas-art-is-pre-rendered-3d-baked-to-isometric-sprites.md), [ADR-0021](../adr/0021-characters-are-authored-in-code-not-sourced.md), [ADR-0058](../adr/0058-a-sheet-may-be-baked-at-2x-and-trimmed-every-size-stays-in-screen-px.md), [ADR-0059](../adr/0059-scene-scoped-atlas-groups-are-evicted-with-their-animations-once-the-next-scene-has-loaded.md), [ADR-0088](../adr/0088-a-specialization-looks-art-is-its-own-on-demand-group-fetched-when-the-world-state-carries-it.md), [ADR-0105](../adr/0105-a-player-figure-is-a-baked-body-and-a-baked-head-layer-composited-and-recoloured-at-runtime.md) (the layered figure; its mechanism corrected here, D1) · Vocabulary: `game-client/CONTEXT.md`'s *body sheet* and *head layer* entries predate D1 and D2 and want a `domain-model` pass (a head layer is per class look; head gear is on the body sheet)
>
> *(integrator corrections 2026-11-29, six reasons, each marked where it lands)*:
> **the pick** (Kranti's `/variants` pick, recorded in "Decided at the pick" and Appendix A)
> replaces §H's by-text starting set (R38–R41, Appendix A) and sets the four new-gender bodies
> (R35); the female knight goes bareheaded (D2, S3, R4, R34, R45). **The restructure** (Kranti, "Variants now, slim art"): the looks
> were picked on today's whole-figure rig before any layered bake, so there is no Phase A working
> appearance, no pause and no Phase B; D7, D8, R37, R40, R43, R44, R47–R50 and the phase lines in
> the Summary, the criteria and the edge states are corrected. An issue title that still says
> "Phase A" now just means this FS. **Red irises** (Kranti, "make erfanthan's eyes a little red"):
> S6 is reversed for the Erfanthan only (P3, R38), which amends FS-67QQY R7 and touches the design
> guideline's *Faces* rule (R38a). **The spike** (I-4X983-1): the cached recolour is over budget,
> so the shader is the build (D4, R9, R14, R17, R18), and base tones bake at the light end
> (R10, R41). **The bake** (I-4X983-2, as built): the mask has two regions, not three, with the
> brows riding the hair region, and its encoding and manifest record are fixed (R9, R14, R15);
> the body pass holds out the skull only, so the hair, beard and ears shade nothing on the body
> sheet (R5). **Escalation E5** (Kranti): the 12 whole-figure player sheets are kept as a
> fallback, on demand, not retired; more art size is acceptable so long as it costs only startup
> loading, never lag or frame time (E5; D6, R24, R44–R47, the Summary, the criteria, the edge
> states, FS-9JV5K R26 and FS-4EC7Z R36's stand-ins), and the budget as built is recorded (R45,
> R46) with known follow-ups listed apart from the requirements.

## Summary

Every player figure is drawn from two baked layers: a **body sheet** for its class look and gender,
and a **head layer** for its class look, gender, race and hairstyle. The two are composited at
runtime as one figure, and the skin and hair are recoloured to the player's picks. So a player's
race, gender and appearance show on their own figure and on every other player's, in the town, the
fields, the runs, the menus and the party frames. Each class gains the gender it lacks. Today's
whole-figure player sheets are kept as a fallback, fetched only on demand, so they cost no boot
download and no frame time (E5) *(integrator correction 2026-11-29 — reason: escalation E5, Kranti: the whole figures are kept as a fallback)*. Hub residents, NPCs and monsters keep whole-figure
sheets.

The looks were picked first, from variants rendered on today's whole-figure rig (Appendix A).
The pipeline is built, and then every class look is baked once with the picked heads and bodies;
there is no placeholder appearance and no second content pass (D8) *(integrator correction
2026-11-29 — reason: Kranti's restructure, "Variants now, slim art": no Phase A placeholder, no
Phase B)*.

## Decisions

Written from the 2026-11-29 scoping notes and the charter that approved this FS. Values marked
**[charter default]** are the charter's, approved by Kranti, with their reason. **(scoped)** marks a
decision harvested from the scoping session. **(reading)** marks this FS's reading of a decision
where the decision alone did not settle a detail; each is listed again in the report that
promoted this FS so it can be overridden.

- **D1. A head layer is per class look × gender × race × hairstyle [charter default, a fact found
  at intake — reason: the head moves with its class's rig and clip set, so one head cannot serve
  two looks].** ADR-0105 Decision 1 said race × gender × hairstyle. Each of the 12 class looks
  (4 base, 8 spec) has its own build and clips (the Berserker's off-hand clips, the mercenary's
  parry, the archer's shot), so the head is baked per look. Estimated at about 288 small head-crop
  layers, about 60 MB, before R4's saving. This corrects ADR-0105's mechanism; the decision (a baked
  body and a baked head layer, composited and recoloured at runtime) stands, and an ADR's mechanism
  may be corrected without amendment (`docs/adr/README.md`).
- **D2. Head gear stays on the body sheet [charter default — reason: it matches Kranti's "skin
  shows it" pick (S3)].** The helm, the coif, the cowl, the hood and the Guardian's great helm are
  body pieces. Under them the head layer is baked with the hair off, so on those looks only the
  face's skin shows. This settles scoping decision 1's open *reading* ("which layer each piece of
  head gear lives on"), which had leaned the other way. **Except the female knight:** she is
  bareheaded in game (helm off, the coif pushed down to a mail mantle as the Berserker wears it,
  her face and hair shown), so her base look is not under this rule; her head layers are hair-on,
  one per hairstyle. The male knight keeps today's nasal helm over the coif (P1) *(integrator
  correction 2026-11-29 — reason: Kranti's variants pick, "female all choose the slim one with
  faces shown, except archer")*.
- **D3. The two layers are baked as mutual depth holdouts and stacked head over body; there is no
  draw-order table [charter default — reason: with each layer cut where the other is nearer, one
  fixed stacking order is right in every frame and facing (ADR-0105 Decision 2), so a per-frame
  order table would be dead weight].**
- **D4. Recolour is by a baked mask, applied once per (sheet, appearance) into a cached texture,
  freed with the scene [charter default — reason: no per-frame cost in a crowd].** The first issue
  of this FS is a spike that measures it against a 20-player hub (memory and time). If the cached
  recolour breaks budget, the shader approach (the mask sampled per draw) is the fallback.
  **The spike broke the budget, so the shader is the build** (R14, R17's answer): the cached
  recolour needs 642 MB as whole pages or 335 MB as masked frames for 20 appearances, against
  165 MB, and a CPU recolour takes 21 to 69 ms *(integrator correction 2026-11-29 — reason: the
  I-4X983-1 spike found the cached recolour over budget)*.
- **D5. Head layers are grouped per class look × gender × race and fetched on demand; the
  stand-in is the race's default head; the player's own is preloaded [charter default — reason:
  the ADR-0088 shape, proven on spec looks].**
- **D6. Today's whole-figure player sheets are retired in the same change; body sheets replace
  them. `public/art` may grow by at most +100 MB; over that escalates [charter default].**
  Overridden by E5: body sheets replace them on every player figure, but the 12 sheets are kept
  as an on-demand fallback, and the +100 MB is a soft cap *(integrator correction 2026-11-29 — reason: escalation E5, Kranti: the whole figures are kept as a fallback)*.
- **D7. Each class gains the build it lacks: a female knight, a female mercenary, a male archer, a
  male wizard.** They are built once, as picked (P1, R35, Appendix A.1); there is no working look
  and no re-bake *(integrator correction 2026-11-29 — reason: Kranti's restructure, "Variants
  now, slim art": no Phase A placeholder, no Phase B; it replaces the charter default "built with
  a working look, picked at the pause, applied in Phase B")*.
- **D8. Run order: the looks are picked first, then the pipeline is built and every look baked
  once.** The `/variants` round ran on today's whole-figure rig, in parallel with the pipeline
  work, since picking a look needs no layered bake; the race heads are built once with the picks
  (I-4X983-5) and every class look × gender is baked in one pure-bake issue (I-4X983-6). See §J
  *(integrator correction 2026-11-29 — reason: Kranti's restructure, "Variants now, slim art": no
  Phase A placeholder, no Phase B; it replaces the charter default "Phase A, a pause for
  `/variants`, then Phase B")*.

Harvested from the scoping notes:

- **S1 (scoped).** The head layer carries the head, ears, tusks, hair, beard and the face shell
  (FS-67QQY). Everything else is on the body sheet (with D2).
- **S2 (scoped).** Skin and hair tone are recoloured at runtime, on both layers. The neck and bare
  hands are on the body sheet and take the race's skin shade, so the body sheet carries a skin mask
  too. The brows follow the hair colour, darkened (FS-67QQY R10).
- **S3 (scoped).** The helmed and hooded looks show race through skin only (Kranti's pick over ears
  through the gear and over hair spilling out under it). The creator preview shows the figure
  bareheaded so the player sees their choice. The female knight is no longer one of the helmed
  looks: she is bareheaded in game (D2's exception, P1), so race shows on her through ears, hair
  and skin as on any bare look *(integrator correction 2026-11-29 — reason: Kranti's variants
  pick)*.
- **S4 (scoped).** Ears per race: Human round (today's), Orc slightly pointed with **two small lower
  tusks** over the lip (Kranti's pick: at play size the one cue that says "orc" even under the
  knight's helm), Dusk Elf long, Erfanthan slight.
- **S5 (scoped).** A male hairstyle may carry its beard (the mercenary's tied-back hair and trimmed
  beard is one style). Female styles carry none.
- **S6 (scoped).** No eye colour per race. The face stays the one shared drawing (FS-67QQY R7);
  glowing eyes belong to the hostile channel (design guideline). **Reversed for the Erfanthan
  only** (P3): its irises are a muted oxblood, lit, never emissive. Human, Orc and Dusk Elf keep
  the shared face *(integrator correction 2026-11-29 — reason: Kranti's "make erfanthan's eyes a
  little red")*.
- **S7 (scoped).** Only player figures are layered. Hub residents, NPCs and monsters keep
  whole-figure bakes (ADR-0105 Decision 5).

Decided at the pick (Kranti, 2026-11-29; the `/variants` round on today's whole-figure rig). The
build values are in Appendix A, which stands alone: the round's working files are disposable
*(integrator correction 2026-11-29 — reason: Kranti's variants pick)*:

- **P1. The bodies (Kranti: "female all choose the slim one with faces shown, except archer make
  the male and female both hidden, only bulk and chest difference"; "it applies to all").**
  - **Female knight: candidate A,** on `WIZARD_BUILD` proportions with the female cues (waist
    0.76, bust, jaw 0.88, hands 0.9), **bareheaded in game**: the helm off, the coif pushed down
    to the Berserker's mail mantle, face and hair shown (D2's exception). The male knight keeps
    today's helm. *(Reading, flagged: the bareheaded rule covers the knight's base look; the
    female Guardian keeps the great helm, since the helm is that look (User Story 8).)*
  - **Female mercenary: candidate A,** `WIZARD_BUILD` with the same female cues, no beard.
  - **Male archer: candidate B,** `MERCENARY_BUILD`, under the cowl. **The archer stays hooded in
    both genders** (the cowl on, the face hidden); the two genders differ by bulk and chest only.
    The Shadow Ranger likewise.
  - **Male wizard: candidate B,** the gown re-cut for a male frame: a fuller top, a straighter
    fall, the scapular's arc 0.62, the girdle low on the hips.
- **P2. The races (Kranti: "pick for me the ones that fit our serious fantasy medieval options";
  the coordinator picked).** Human **B "hard-wintered"**, with Human A's brown in place of B's
  chestnut, keeping today's mercenary and wizard defaults exactly (R41). Orc **B "grey-hide
  brutes"**. Dusk Elf **A "twilight court"**. Erfanthan **A "cut from the Spire"**. For every
  race the three skin shades are widened (they rendered nearly identical), and the Erfanthan's
  "Spire-stone pale" hair is moved off white so its four colours are distinct (R39a). Back-hung
  styles (plaits, dreads, braids, falls) get a north-west check at bake (R39b).
- **P3. The Erfanthan's irises are a muted oxblood (Kranti: "make erfanthan's eyes a little
  red").** This reverses S6 for the Erfanthan only and amends FS-67QQY R7 ("one shared face
  drawing"): the face shell now has a per-race iris, two drawings in all, the shared one and the
  Erfanthan's. The iris is lit like the rest of the face and never emissive; the design guideline
  keeps glowing eyes for hostiles, and these stay dim so an Erfanthan never reads as hostile. **A
  rule change that touches the design guideline's *Faces* rule** (R38a).
- **P4. The restructure (Kranti: "Variants now, slim art").** No placeholder appearance, no
  pause, no Phase B: the race heads are built once with the picks (I-4X983-5), and every class
  look is baked once in one pure-bake issue (I-4X983-6, no `/code-review`). D7, D8, §J.

Decided at escalation (Kranti, 2026-11-29; the code cites this as "FS-4X983 E5") *(integrator correction 2026-11-29 — reason: escalation E5, Kranti: the whole figures are kept as a fallback)*:

- **E5. The whole figures are kept as a fallback, on demand (Kranti: more art size is acceptable
  as long as it costs only startup loading, never lag or frame time).** The 12 whole-figure
  player sheets are not retired (this overrides D6's retirement and R44's charter text). Each
  class's whole figure leaves the boot set and becomes its own on-demand group, so it costs
  download only where a scene asks for it and nothing per frame. The +100 MB of D6 and R45 is a
  soft cap from here on: crossing it is recorded, not a stop. R44 holds the shape.

## Facts this spec rests on

- **The player sheets today.** 12 whole-figure sheets, one per class look, each alone on one atlas
  page: `char_<stem>_base` in the resident group `<stem>` and `char_<stem>_<spec>` in the on-demand
  group `<stem>_<spec>` (FS-1J1CB R15, ADR-0088). 3.3 to 6.3 MB each on disk, about 55 MB together;
  `public/art` is 141 MB in all. A page is about 1.7k to 2.5k px wide and 2.6k to 4.1k px tall, so
  13 to 36 MB decoded. Every class sheet is 1.5x (ADR-0076) and trimmed (FS-HF0WW); the manifest
  records each frame's cut, the anchor and a `crown` (the head's top, where name markers sit).
- **The builders.** `knight`, `archer`, `wizard`, `mercenary` in
  `game-client/tools/bake/page/characters/cast.js`, each re-dressed by a look through `dress()`
  (`look.js`) with `piece`, `swap`, `omit` and `add` (`warriorLooks.js`, `archerLooks.js`,
  `mageLooks.js`, `mercLooks.js`). The build is `createRig(...<CLASS>_BUILD)` (`classStyles.js`).
  The head is `head(rig, F.skin, …)` (it builds the round ears today; `o.ears: false` drops them)
  plus `face(rig, F.face, brow)` (`anatomy.js`, `face.js`). Skin is `GEAR.skin` (`fabrics.js`).
- **Gender and head per look today:**

  | Look | Gender | Head gear (body, D2) | Hair and beard today |
  |---|---|---|---|
  | knight | m | nasal helm over the coif | none shows |
  | Guardian | m | great helm over the coif (closes the face) | none shows |
  | Berserker | m | none (the coif pushed down to a mail mantle) | long `hairDark`, a braided beard with iron rings |
  | archer | f | cowl | none shows |
  | Hunter | f | none | `hairBrown` loose to the collar, tied |
  | Shadow Ranger | f | deep cowl with a liripipe | none shows |
  | wizard | f | none | `raven`, long from a centre parting, a fall down the back, face locks |
  | Spellwarden | f | none | the wizard's |
  | Pyromancer | f | none | knotted high in an iron ring with crossed pins, no fall |
  | mercenary | m | none | `hairDark` swept back and tied at the nape, a trimmed beard |
  | Duelist | m | none | the mercenary's |
  | Sellsword | m | none | cropped, a fuller beard |

- **Where a player figure is drawn.** One Phaser sprite named `body` driven by `CharacterAnimator`
  (`src/render/art/character.ts`), in `HubScene`, `FieldScene` and `BarrowspireScene` (the own
  player and every other); `SpecLooks` (`specLooks.ts`) re-dresses a body when its spec look lands.
  `MenuFigure` (`menuFigure.ts`) draws the main menu's roster portraits and hero and the creator's
  preview (at ×1.5). The party frames in `UIScene` cut a bust from a figure's frame
  (`src/ui/bustPortrait.ts`, `bust.ts`). The dev gallery (`src/dev/gallery/GalleryScene.ts`) shows
  the cast. The client runs Phaser 4 (ADR-0057).
- **The bake.** `npm run bake` renders through SwiftShader, deterministically, writes
  `public/art/` and the review contact sheets in `tools/bake/review/` (gitignored, `lib/contact.mjs`);
  `npm run bake -- --check` exits 1 when the output would change. Ground shadows are baked into the
  sheet by the shadow catcher (`page/shadow.js`). The leg and cloak clearance guards live in
  `characters/clearance.js`.
- **The fields this FS draws from are FS-KHVYR's:** `race` (`human`, `orc`, `dusk_elf`,
  `erfanthan`), `gender` (`male`, `female`) and `appearance` (`{hairstyle, hair_colour,
  skin_shade}`, three small ints) on the character read and on `current_player` and
  `other_players[]` in the state broadcast (`src/types/gameState.ts` on the client), all optional
  on the broadcast. FS-KHVYR backfills
  every existing character as Human, in its class's gender today, with today's look as its
  appearance.

## Requirements

### §A. What is on which layer

1. **Two layers per player figure (D1).** A **body sheet** per class look × gender: 12 looks × 2
   genders = 24 sheets. A **head layer** per class look × gender × race × hairstyle, baked on its
   look's own rig, build and clips, with every clip and facing its body sheet has.
2. **The head layer carries** the skull and jaw (`head()`), the face shell with its brows
   (`face()`), the race's ears, the orc's tusks, and the hairstyle: hair, falls, face locks, ties,
   knots and, on a male style, its beard (S1, S5). Nothing else.
3. **The body sheet carries everything else** (D2): torso, limbs, neck, hands, garments, weapons,
   shields and all head gear: the nasal helm, the coif, the mail mantle, the cowl and its liripipe,
   the great helm, and any hood a later look adds.
4. **Under head gear the head layer is baked hair off** (D2): no hair, falls, locks or beard. The
   ears and tusks stay in the bake; the holdout (R6) hides what the gear covers, and the tusks show
   where the face is bare. This applies to the male knight, the Guardian, the archer and the
   Shadow Ranger (both genders on the last three); the female knight is bareheaded (D2's
   exception) *(integrator correction 2026-11-29 — reason: Kranti's variants pick)*. On those
   gear looks every hairstyle draws the same, so their head layers are **one per race × gender**,
   and every hairstyle index resolves to it *(reading — reason: three identical bakes would cost
   disk and bake time for nothing)*. That brings D1's estimate to (8 bareheaded looks × 2 + the
   female knight) × 4 × 3 + 7 gear look × gender pairs × 4 = 204 + 28 = **232 head layers**,
   about 49 MB, before the preview bodies' heads (R34).
5. **Shadows (reading).** Each layer is lit and shadowed by the whole figure: the other layer casts
   and catches shadow as it does today, so a hood still shades the face. The ground shadow is on the
   body sheet only, cast by the body and the shared skull (R6); a head layer carries no ground
   shadow. **The body pass holds out the skull only** (the cranium and the nose, R6's shared
   skull) and hides the hair, beard and ears, because one body serves every head (R6). So on the
   body sheet the hair, the beard and the ears cast no shadow, and a beard no longer shades the
   collar; the seam tolerance (R41) absorbs the difference. The head layer is still lit and
   shadowed by the whole body *(reading, from I-4X983-2 — reason: a body baked under one head's
   hair would carry that head's shadow under every other head; recorded so later slices do not
   reopen it)* *(integrator correction 2026-11-29 — reason: I-4X983-2 as built)*.

### §B. The bake

6. **Mutual holdouts (D3).** Each layer is rendered with the other layer's meshes in the scene,
   writing depth (and shadow) but no colour, so a pixel of one layer exists only where that layer is
   nearest the camera. The head layer is held out by its body sheet's whole figure (so a sword across
   the face, a cowl's rim or a helm's edge cuts it). The body sheet is held out by the **shared
   skull** alone (`head()` without ears, tusks, hair or beard), the part every head layer has, so no
   race or hairstyle leaves a hole in the body *(reading — reason: one body serves every race, so
   its holdout must be the head they all share)*.
7. **Head over body, always (D3).** The client draws the head layer over the body sheet in every
   clip, frame and facing. No per-frame or per-facing order is recorded.
8. **One frame box.** A head layer shares its body sheet's frame size, anchor, scale and trim grid.
   Its frames are cut to the head's pixels and the manifest records each cut, as trimmed sheets do
   (FS-HF0WW), so the client places both layers by one anchor. A frame in which the head is wholly
   held out (the Guardian's great helm) is recorded empty and draws nothing.
9. **Masks (S2, D4).** Each layer bakes a recolour mask, aligned frame for frame with it and packed
   in the same group, marking **two regions**: **skin** (the skull, ears, neck and bare hands; the
   face shell's skin) and **hair** (hair, falls, locks, ties, beard and the **brows**). Every other
   pixel keeps its baked colour (tusks, eyes, mouth, gear, cloth; the bone rings, bone beads and
   brass clasp of Appendix A's styles). The brows ride in the hair region: a pixel at least 1/3
   brow is hair. A brow is under a pixel wide at play size, and its material is
   `shade(hair, 0.7)` (`face.js` `browMaterial`), so the ratio recolour applied to the hair region
   keeps the brows FS-67QQY's "hair darkened" (R15). Each pixel takes the region with the largest
   share of its colour, never a blend, so the mask is sampled `NEAREST`. *(integrator correction
   2026-11-29 — reason: the spike's R8 single-channel constraint, and a brow too thin to hold its
   own region; this replaces "three regions: skin, hair and brows".)*
   - **The form.** One 8-bit greyscale channel per colour page: a twin page `<page>_mask.png`
     with the same size, packing, frame rects, trims and row order as its colour page (the same
     `flipY`). Bytes: none 0, skin 85, hair 170. Pixels outside layered frames are 0 (R14)
     *(integrator correction 2026-11-29 — reason: the I-4X983-1 spike and I-4X983-2 as built)*.
   - **The manifest record.** A sheet carries `layer: "body" | "head"`, a head layer its `body`,
     and `masked: true`; an atlas carries `mask: { image, sha256 }`; the manifest carries a
     top-level `masks: { format: "r8", values: { none: 0, skin: 85, hair: 170 } }`, held equal to
     `MASK_ENCODING` in `src/render/art/manifest.ts`, whose validation checks it *(integrator
     correction 2026-11-29 — reason: I-4X983-2 as built)*.
10. **Baked at the light end.** The recolour is a ratio, so recolouring a tone upward clips the
    highlights. Each head layer bakes its skin at the **lightest** of its race's three shades,
    and its hair at the lightest of its race's four colours *(reading, from I-4X983-5)*. Body
    sheets serve every race, so their skin bakes at the lightest shade across all four tables
    *(reading)*, and the mercenary body from the first bake slice is re-baked to it. Recolouring
    to a layer's baked tones is the identity (R15). The bake reads the base tones from R16's
    table *(integrator correction 2026-11-29 — reason: the I-4X983-1 spike found the ratio
    recolour clips highlights; this replaces "baked in the race's default shade and colour, body
    sheets in Human's middle shade")*.
11. **Names (reading, v1).** Body sheet `char_<stem>_<look>_<m|f>`, where `<stem>` is the class's
    sheet stem and `<look>` is `base` or FS-E1ZDG's spec id (`char_knight_base_m`,
    `char_archer_hunter_m`). Head layer `head_<stem>_<look>_<m|f>_<race>_<style>`, with FS-KHVYR's
    race ids and a stable slug per hairstyle; the four gear looks' heads drop `_<style>`. The
    manifest marks each sheet's layer kind and, for a head layer, its body sheet.
12. **The bake's rules hold.** Deterministic; `--check` clean after a bake. Every body sheet passes
    the leg and cloak guards on every clip (FS-1J1CB R11), with no new `KNOWN_CLIPPING` entry. The
    back-reads-in-a-dark-room floor (FS-1J1CB R10) is measured on the composite with the race's
    default head. Every bare head is still `head()` with `face()` (FS-67QQY). No non-player sheet
    changes a byte: whatever `head()`, `face()` or `dress()` gains for races or layers is opt-in.
13. **The contact sheet.** `lib/contact.mjs` gains a layered sheet: each look × gender composited
    with each race's heads, every clip × 8 directions at game scale, beside today's sheet while one
    exists; seam close-ups (the cowl's rim, the helm's edge, a weapon across the face, the hair fall
    over the back); and the creator's ×1.5.

### §C. Recolour

14. **By mask, in the draw (D4, the spike's answer).** A body sheet is drawn with its skin shade;
    a head layer with its skin shade and hair colour. The recolour runs in a shader as each
    figure is drawn; no recoloured copy of any page is made *(integrator correction 2026-11-29 —
    reason: the I-4X983-1 spike found the cached recolour over budget; this replaces "once per
    key into a cached texture, nothing per frame")*. The build, as the spike measured it:
    - a **custom batch handler** set on each layer's sprite through `sprite.customRenderNodes`,
      not a Filter (a Filter cost about 7× the frame time);
    - the mask a **single-channel R8 texture** (1 byte per pixel), uploaded by a raw
      `texImage2D` with `UNPACK_ALIGNMENT` 1 and the same `flipY` as its colour page, packed
      **frame for frame like the colour page** (same page size and frame rects, so one UV serves
      both), sampled `NEAREST`, each region a fixed byte value (none 0, skin 85, hair 170; the
      brows in the hair region, R9) *(integrator correction 2026-11-29 — reason: I-4X983-2 as
      built, two regions)*;
    - the target tones as **per-vertex attributes** of their own (the tint attribute already
      carries a figure's tint: other players draw tinted `vellumDark`); the shader warmed at boot
      so the first figure costs no compile hitch;
    - measured: about **106 MB** of masks on the GPU for a 20-player hub (masks are per layer,
      not per appearance, so the cost does not grow with distinct appearances) and about
      **+0.3 ms per frame** on Metal for 20 figures. Re-measured once real sheets bake
      (I-4X983-2, -5).
    R9's mask form is therefore settled: a single-channel page per colour page, not a frame set
    of its own.
15. **What a recolour does.** It maps the layer's baked tone in each mask region to the target
    tone, keeping each pixel's shading. A target equal to the baked tone gives identical pixels.
    The brows take the hair colour darkened by FS-67QQY's rule, with no rule of their own: they
    are baked as `shade(hair, 0.7)` and sit in the hair region (R9), so the hair's ratio keeps
    them darkened *(integrator correction 2026-11-29 — reason: I-4X983-2 as built, the brows
    ride the hair region)*.
16. **Tokens only (ADR-0013).** Every skin shade and hair colour is a `BARROW` token or a blend of
    tokens. The per-race tables (shades, colours, hairstyle slugs and their order) are one source
    that the client and the bake both read, as the bake already reads the client's theme
    (`lib/source.mjs`), so the bake's base tones and the client's targets cannot drift
    *(reading)*.
17. **The spike decides the mechanism (D4).** The first issue measures the cached recolour against a
    hub of 20 players, every one a different (body sheet, appearance): the decoded memory the cached
    textures add and the time each recolour takes. The budget it is judged against *(reading, to
    confirm — the charter named no number)*: the added memory no more than today's four resident
    class groups hold decoded (about 165 MB, FS-1J1CB R27's figures), and no recolour holding the
    main thread past 50 ms. Over budget, the shader approach replaces the cache, with R15's output
    unchanged. The spike also reports whether recolouring a whole atlas page or only the masked
    frames' pixels is the cheaper copy. **Answered** (I-4X983-1's `## Answer`): whole pages
    642 MB, masked frames 335 MB, both over 165 MB; a CPU recolour 21 to 69 ms. The shader
    replaces the cache (R14) *(integrator correction 2026-11-29 — reason: the I-4X983-1 spike
    found the cached recolour over budget)*.
18. **Lifetime.** A mask texture belongs to its colour page and is loaded and freed with it, in
    the same group (ADR-0059 Decision 5); none is held across scenes when its page is not. A bust's
    own texture (R33) is freed with the bust *(integrator correction 2026-11-29 — reason: the
    I-4X983-1 spike found the cached recolour over budget, so there is no cached recolour texture
    to free; this replaces "a cached texture belongs to the scene that made it")*.

### §D. One figure from two layers

19. **The compositor.** A player figure is its body sprite and its head sprite, in the same
    container, playing the same clip, frame and facing at the same anchor and scale, head over
    body, changing frame together.
20. **It behaves as one sprite.** It sorts as one object by its footprint (ADR-0105 Decision 4).
    Tint, alpha, visibility, scale, flip and any effect a scene applies to a player figure apply to
    both layers alike. Anything that reads a figure's extent reads the composite: the name marker
    sits on the higher of the two layers' crowns, and a bust is cut from both.
21. **One resolution rule.** One function turns (class, specialization, gender, race, appearance)
    into the body sheet, the head layer and the recolour keys, extending `characterSheet`
    (FS-1J1CB R17), so scenes, menus, busts, the gallery and the tests resolve a figure in one
    place.
22. **Inputs and fallbacks (reading).** World scenes read race, gender and appearance from each
    state entry (`current_player`, `other_players[]`); menus from the character read (FS-KHVYR). A
    state or read without them draws what FS-KHVYR backfills: Human, the class's gender today, the
    Human default appearance. An unknown race draws Human's default; an index out of range for its
    race, or not yet baked on this client, draws that race's default for that pick. No fallback logs
    a placeholder warning.
23. **Clips stay where they are.** `CharacterAnimator` stays the one owner of which clip plays; the
    head follows it. A re-dress (a spec look landing, a head group landing) swaps both layers on
    their own sprites between one frame and the next, keeping facing and the clip's place (ADR-0071
    Decision 3's swap).

### §E. Loading (changes FS-1J1CB §C and ADR-0088's group shape)

24. **Body sheets.** The base looks' bodies, both genders, are in the resident class groups
    (ADR-0059 Decision 1: twice the body sheets stay resident). A spec look's bodies, both genders,
    are in its on-demand group `<stem>_<spec>` (ADR-0105 amends ADR-0088). The class group's first
    page, the whole-figure base sheet, is not resident: it is the on-demand group `<stem>_whole`
    (R44) *(integrator correction 2026-11-29 — reason: escalation E5, Kranti: the whole figures are kept as a fallback)*.
25. **Default heads ride with their body (reading — reason: the stand-in head must be ready whenever
    its body is).** Each look's group also carries that look's default head for every gender × race,
    so a base look's default heads are resident and a spec look's arrive with its group.
26. **Head groups (D5).** One group per class look × gender × race, `head_<stem>_<look>_<m|f>_<race>`,
    carrying that race's other hairstyles for that look and gender. Scene-scoped and on demand: a
    world fetches one the first time a snapshot carries a player who needs it, whether or not the
    body is in sight; two players needing one group are one fetch. The four gear looks have none
    (R4).
27. **The stand-in (D5).** Until a body's head group is in, the figure draws its race's default
    head, recoloured to the player's shade and colour, untinted, never the placeholder, with no
    warning. When every page has landed it is re-dressed (R23).
28. **Own heads preloaded (D5).** A world scene's preload queues the own character's head group
    beside its spec-look group (FS-1J1CB R20). A menu scene (the main menu, the creator) queues the
    head groups of the characters it shows *(reading)*.
29. **Eviction, failure and cancellation** are the on-demand rules, unchanged (ADR-0059, ADR-0071
    Decision 5): the next scene's completed preload evicts a head group unless that scene holds it;
    a failed fetch leaves the stand-in for that scene with one warning; a fetch is called off with
    its scene.
30. **The scene art table names them.** `sceneArt.ts` lists the head groups by the R26 rule, and
    the coverage test holds every head group's stand-in to its body's group.

### §F. Where figures are drawn (changes FS-1J1CB R25)

31. **Everywhere a player figure is drawn, it is layered:** the town, the fields and the runs (own
    and others), the main menu's roster portraits and hero, the creator's preview, the party busts
    and the dev gallery. No place draws a body without its head.
32. **Menus and busts keep the base look** (FS-1J1CB R25), now in the character's own race, gender
    and appearance.
33. **Party busts (reading).** A bust is drawn from the member's composite, recoloured, into the
    bust's own texture, owned by `UIScene` and freed with the bust, so it holds no frame of a
    scene-scoped group (ADR-0059 Decision 5). Until the member's head is in, it shows the race's
    default head.
34. **The creator's preview is bareheaded (S3).** For the gear looks the creator shows, the bake
    adds a **preview body** without its head gear: the male knight, and the archer in both
    genders. The female knight is bareheaded already (D2's exception) and needs none, so there are
    three preview bodies *(integrator correction 2026-11-29 — reason: Kranti's variants pick)*.
    Each is baked in the clips and facings the creator draws (FS-KHVYR's turning preview: `idle`
    in all eight facings; and `attack` facing `se` if the creator keeps today's flourish on a
    pick), with hair-on head layers for each race × hairstyle on it (3 × 4 × 3 = 36).
    `MenuFigure` takes an appearance and a bareheaded option; the creator's controls that set them
    are FS-KHVYR's. The composite holds at ×1.5.

### §G. Gender

35. **Each class gains the build it lacks (D7):** a female knight, a female mercenary, a male archer,
    a male wizard. The builds differ by gender as today's do (the wizard's narrower shoulder, drawn
    waist and bust); the class's gear, clip set, sheet scale and frame box are shared. Every clip on
    a new build passes the guards (R12). The builds are the picked ones (P1, Appendix A.1): the
    female knight and the female mercenary on `WIZARD_BUILD` with the female cues, the female
    knight bareheaded with the mail mantle; the male archer on `MERCENARY_BUILD` under the cowl;
    the male wizard on `KNIGHT_BUILD` in the re-cut gown *(integrator correction 2026-11-29 —
    reason: Kranti's variants pick)*.
36. **Every spec look comes in both genders.** A female Berserker has no beard; a female style never
    carries one (S5).
37. **Built once, as picked (D7, D8).** The four new bodies are baked once from P1's picks, with
    every look of their class (I-4X983-6); there is no working look and no re-bake *(integrator
    correction 2026-11-29 — reason: Kranti's restructure, "Variants now, slim art": no Phase A
    placeholder, no Phase B)*.

### §H. Races and appearance

38. **Ears, jaw and tusks per race (S4, as picked):** Human round (today's ears, today's jaw);
    Orc pointed and swept back with two lower tusks over the lip, a heavier male jaw (1.18), the
    tusks longer than scoping's "small" (Orc B); Dusk Elf long leaf ears rising up and back close
    to the head (0.085 H); Erfanthan small backswept points just past the hair (0.046 H). Values in
    Appendix A.2. They follow the race, never the appearance. **Eyes:** the Erfanthan's irises are
    a muted oxblood (P3); every other race keeps the shared face's dark iris (S6). The iris is
    painted on the Erfanthan's face drawing (a second drawing beside FS-67QQY R7's shared one,
    differing in the iris colour only, Appendix A.3); it sits outside the recolour mask, is lit
    like the rest of the face, is never emissive and is never marker material (it is dimmed by
    the light-map like any face), and stays darker and duller than a hostile's ember-red glow at
    game scale (contact-sheet check beside a glowing-eyed hostile). The head layers are per race
    already (D1), so the Erfanthan's own drawing costs no layer *(integrator correction
    2026-11-29 — reason: Kranti's "make erfanthan's eyes a little red" and the variants pick;
    this replaces "No eye colour (S6)")*.
    - **38a. The design guideline's *Faces* rule changes (a guideline-touching rule change, for
      Kranti to see).** `game-client/docs/design-guideline.md` *Faces* says every human wears one
      shared face with a dark iris. The bake slice that paints the Erfanthan's irises
      (I-4X983-5) amends it: one shared face on every human and every Human, Orc and Dusk Elf
      player; the Erfanthan's drawing differs only in a muted oxblood iris, lit and never
      emissive, so glowing eyes stay the hostile channel. It is marked *(Amended at the owner's
      pick, 2026-11-29, FS-4X983.)*, like the earlier amendments.
39. **The appearance content, as picked (P2; build values in Appendix A.2):**

    | Race (pick) | Skin shades 0 · 1 · 2 | Hairstyles 0 · 1 · 2 | Hair colours 0 · 1 · 2 · 3 |
    |---|---|---|---|
    | Human (B, "hard-wintered") | fair (paler, wind-reddened) · today's tone (`GEAR.skin`) · weathered (wind-burnt) | cropped (him: shorn under a heavy beard and moustache; her: shorn close) · tied at the nape (him: today's mercenary; her: tied back, one plait over the shoulder) · long loose (him: long with a fall, a heavy beard with a braided point; her: today's wizard) | flax (ashen tow) · brown (Human A's, `GEAR.hairBrown`) · dark (`hairDark` on him, `raven` on her) · grey (iron grey) |
    | Orc (B, "grey-hide brutes") | ash-olive · grey-moss · slate-dark | scalp-lock (a bone ring on it) · dreads · spiked crest (her: with a plait) | black · iron grey · dark rust · bone-white |
    | Dusk Elf (A, "twilight court") | porcelain · pale rose · ivory | long straight · braided crown · half-up with a brass clasp | silver-white · pale gold · ash · midnight |
    | Erfanthan (A, "cut from the Spire") | ash-grey · slate-blue · storm grey | close-shorn · long with bone beads · one swept-back braid | white · slate-blue · black · Spire-stone pale (moved off white, R39a) |

    *(integrator correction 2026-11-29 — reason: Kranti's variants pick; this table replaces the
    by-text starting set "to be picked by eye at the pause". Not picked: Orc A's moss hide, too
    saturated and too near the safe green channel; Human B's chestnut brown, which rendered
    orange.)*

    Each hairstyle has a male and a female form; a male form may carry a beard (S5). **The order of
    each list is the index order on the wire and is fixed** once FS-KHVYR's backfill writes it:
    Human's hairstyles 0 cropped, 1 tied at the nape, 2 long loose; colours 0 flax, 1 brown, 2 dark,
    3 grey; shades 0 fair, 1 today's tone, 2 weathered brown (FS-KHVYR R10's backfill table). The
    pick kept Human's order and slugs. The other three races' orders are the table's.
    - **39a. Tuned at bake (P2).** The picked skin shades rendered nearly identical at game scale.
      For every race the three shades are spread so each reads as its own step on the game-scale
      contact sheet, in light and dark rooms; *(reading, the measure)* sorted by lightness,
      neighbouring shades at least 12 CIE L\* apart on the raw tone (as picked, the Dusk Elf's
      sit within 5 and the Erfanthan's within 4 to 9). Names and index order stay; Human's shade 1
      stays exactly `GEAR.skin` (R41), so Human widens fair upward and weathered downward. The
      Erfanthan's "Spire-stone pale" moves off white: a warmer, darker stone *(reading: mixed
      toward `barrowBrown`, at least 12 L\* below white and 8 above slate-blue)*, so its four
      colours are distinct on the sheet and the pale stone no longer reads as the white. The
      tuned expressions are written into R16's table and recorded on the bake issue; Appendix A
      keeps the picked starting values.
    - **39b. Back-hung styles are checked from the north-west.** The variants were judged at `se`,
      so every style that hangs down the back (Human long, her plait and tail; the Orc's dreads,
      scalp-lock and her plait; every Dusk Elf style's fall or tail; the Erfanthan's beaded fall
      and swept braid) is checked at bake in the `nw` and `n` columns of the contact sheet: no
      hair through a cloak, quiver (the Hunter), gown or mantle, and no hole from the holdout.
40. **The defaults per race × gender (as picked):** the "race's default for that pick" (R22), and
    the stand-in head (R27):

    | Race | Him: hairstyle · colour · shade | Her: hairstyle · colour · shade |
    |---|---|---|
    | Human | 1 tied · 2 dark · 1 today's tone | 2 long loose · 2 dark · 1 today's tone |
    | Orc | 0 scalp-lock · 0 black · 1 grey-moss | 1 dreads · 0 black · 1 grey-moss |
    | Dusk Elf | 0 long straight · 0 silver-white · 1 pale rose | 0 long straight · 0 silver-white · 1 pale rose |
    | Erfanthan | 0 close-shorn · 0 white · 1 slate-blue | 1 long with bone beads · 0 white · 1 slate-blue |

    Human's defaults sit at the indices FS-KHVYR's backfill writes *(integrator correction
    2026-11-29 — reason: Kranti's restructure and variants pick: these are the picked defaults,
    not Phase A's working appearance)*.
41. **Human's default draws today's figure.** For each class's base look in its gender today,
    Human's default must draw today's sheet. Because the shipped layers bake at the light end
    (R10), this is proved by a **test-only bake** of the Human default at today's tones
    (`GEAR.skin`; `hairDark` for him, `raven` for her), whose composite of body sheet and head
    matches today's sheet frame for frame within a seam tolerance the test names (the bake's box
    filter blends a layer's edge pixels); the shipped layers recoloured to Human's default are
    shown beside today's sheet on the contact sheet *(reading, from I-4X983-5, flagged)*. So
    Human's default male style is the mercenary's tied-back hair and trimmed beard in `hairDark`;
    the default female style is the wizard's long raven hair with its fall and face locks; the
    middle shade is `GEAR.skin`. **The dark-hair flag is settled by the pick:** Human's colour 2
    "dark" stays one entry with a tone per gender, `hairDark` on a male style and `raven` on a
    female style, so FS-KHVYR's backfill (colour 2 for both the mercenary and the mage) draws both
    exactly *(integrator correction 2026-11-29 — reason: Kranti's variants pick and the spike's
    light-end base tones)*.
42. **The spec looks follow the player's hairstyle.** Every bareheaded spec look draws the player's
    hairstyle and colour, not a hair of its own: the Berserker (accepted at scoping, FS-1J1CB's
    stub), and on the same rule the Hunter, the Pyromancer and the Sellsword. The iron rings in the
    Berserker's braid and the Pyromancer's ring and pins go with their hair.
43. **One bake of the picks** (D8): every picked hairstyle per race × gender on every bareheaded
    look (the female knight's included) and on the preview bodies, and every picked colour and
    shade into the table (R16), in one pure-bake issue (I-4X983-6) on the race heads and builders
    I-4X983-5 builds once. Human's default appearance keeps drawing today's figure (R41)
    *(integrator correction 2026-11-29 — reason: Kranti's restructure, "Variants now, slim art":
    no Phase A placeholder, no Phase B)*.

### §I. Retirement and budget

44. **Today's 12 whole-figure player sheets are kept as a fallback, on demand (E5).** Each class's
    first page, `<stem>-0`, holding `char_<stem>_base`, is a group of its own, `<stem>_whole`
    (`WHOLE_FIGURE_ART` in `sceneArt.ts`), out of the boot set; the class group's other pages
    (the layered bodies and default heads) stay resident. A whole-figure group is fetched only
    where a figure resolves to it, or by the scene that draws a stand-in from it: the run preloads
    `mercenary_whole` for the wandering merchant's and the encounters' stand-ins (FS-9JV5K R26,
    FS-4EC7Z R36), which are now run-scoped, not resident. Monsters size against
    `char_knight_base_m` (the same crown, 80, and scale, 1.5, as the whole figure), so no monster
    needs a whole-figure page in. The spec looks' whole-figure sheets are kept on their own
    on-demand groups likewise *(integrator correction 2026-11-29 — reason: escalation E5, Kranti:
    kept as a fallback, not retired; this replaces "retired in this FS (D6) … at this FS's last
    slice (I-4X983-12) the 12 sheets, their manifest entries and that transitional path are
    gone", itself a correction for Kranti's restructure)*.
45. **The budget (D6).** `public/art` stays within 141 MB + 100 MB = **241 MB** after every bake.
    A bake that would cross it stops and escalates to Kranti; nothing is trimmed to fit without his
    call. Estimate: 24 body sheets about 100 to 110 MB (today's average less the head), three
    preview bodies (idle and perhaps one attack facing: small), masks unmeasured on disk (one
    channel each, so small; about 106 MB on the GPU for a 20-player hub, R14), 232 head layers
    about 49 MB plus the preview bodies' 36 small heads, less the 55 MB retired: about +95 to
    +110 MB, at the cap *(integrator correction 2026-11-29 — reason: Kranti's variants pick, the
    female knight bareheaded; and the I-4X983-1 spike's mask figure)*. Every bake slice records
    the measured size.
    **As built** (I-4X983-6, -12): `public/art` is **299.9 MiB** (`du`), over the 241 MB cap,
    which Kranti treats as soft from E5 on: the growth costs startup download only. The heads are
    220 baked layers plus 48 borrowed names (the Sellsword's heads are the mercenary base's; the
    archer's preview heads are the Hunter's), 268 in all, on 76 head-only 256-colour pages, 31.3
    MiB with their masks. **Boot** after this FS: 31 resident pages, a 38.6 MiB download, 361 MiB
    decoded, from 42 pages, 56.0 MiB and 477 MiB at the merge before the whole figures were
    demoted. Masks as R8 come to 269.5 MiB on the GPU if every page were loaded at once (no scene
    does) *(integrator correction 2026-11-29 — reason: escalation E5, Kranti: the whole figures are kept as a fallback)*.
    The bake's hard stop (`ART_CAP_MIB`) is **305 MiB**, raised from 300 when the escape door arch
    and the stairs down (FS-36KZS, FS-2A6D8) would have taken it to 300.1 *(integrator correction 2026-12-07 — reason: Kranti raised the cap)*.
46. **Bake time is recorded** by every bake slice. No budget was set; a slice that finds the full
    bake past an hour reports it. **As built:** the streaming bake (I-4X983-6) runs **62 minutes**
    with 3 browsers, peak heap 3.7 GB, so past the hour, reported here *(integrator correction 2026-11-29 — reason: escalation E5, Kranti: the whole figures are kept as a fallback)*.

### §J. Run order and review

*(integrator correction 2026-11-29, R47–R50 — reason: Kranti's restructure, "Variants now, slim
art": no Phase A placeholder, no pause, no Phase B; this replaces "Phase A, the pause, Phase B")*

47. **The order:** the spike (I-4X983-1, done); the layered bake on the mercenary (split,
    holdouts, masks: I-4X983-2); the compositor (I-4X983-3); the shader recolour (I-4X983-4); the
    race heads with the picks, the per-race table and the picked hairstyle builders (I-4X983-5);
    every class look × gender baked once with the picked bodies and heads, the preview bodies
    included (I-4X983-6, pure bake); head-layer loading (I-4X983-10); the bareheaded preview
    (I-4X983-11); the whole figures on demand, the budget and the browser check (I-4X983-12)
    *(integrator correction 2026-11-29 — reason: escalation E5, Kranti: the whole figures are kept as a fallback)*.
48. **The pick (done, not an issue).** A `/variants` round on today's whole-figure rig (the
    mercenary carrying the male heads, the wizard the female; each new-gender body on its class's
    rig), run in parallel with the pipeline work, in which Kranti picked the four new-gender
    bodies and the coordinator, on Kranti's word, each race's 3 hairstyles, 4 hair colours and 3
    skin shades (P1–P3). Recorded in Appendix A.
49. **No second content pass.** Nothing is baked with a placeholder to be re-baked later; the
    whole-figure variants were throwaway, and their build values live in Appendix A.
50. **Review.** The code slices (I-4X983-2, -3, -4, -5, -10, -11, -12) run the tests and
    `/code-review`. I-4X983-6 is pure bake: a bake check (`npm run bake -- --check` clean after
    the bake, the guards, the manifest tests, the budget) and a contact sheet, with no
    `/code-review`.

## User Stories

1. As a player, I want my figure to show the race I picked, so that the character I made is the one I see.
2. As a player, I want my figure to show my gender, so that a female knight walks as a woman in mail.
3. As a player, I want my hairstyle, hair colour and skin shade to show in play, so that my picks matter after the creator.
4. As a player, I want other players to show their race and appearance, so that the town reads as many people.
5. As a player in a crowded town, I want figures to draw as smoothly as today, so that a crowd costs me no frames.
6. As an orc player in a helm, I want my tusks to show under it, so that I still read as an orc.
7. As a helmed or hooded player, I want my skin shade to show on my face, so that my race reads under the gear.
8. As a Guardian, I accept that my great helm hides my race, so that the look stays the Guardian's.
9. As a player making a character, I want the preview bareheaded, so that I see my hair and ears before I commit.
10. As a player making a character, I want the preview to hold at the creator's size, so that nothing seams or blurs.
11. As a player with an existing character, I want it to look exactly as it did, so that nothing of mine changes on the day this ships.
12. As a Berserker, Hunter, Pyromancer or Sellsword, I want my own hairstyle on my spec look, so that I stay myself after the pick.
13. As a female Berserker, I want no beard, so that my figure matches my gender.
14. As a player, I want a weapon swung across my face to pass in front of it, so that the figure never looks pasted together.
15. As a player, I want a hood's rim and a helm's edge clean against my face, so that the seam never shows.
16. As a player, I want another player's figure to appear at once, in their race's default head if theirs is still coming, so that nobody is invisible or wrong in a lasting way.
17. As a player, I want my own figure right from the first frame after the boot bar, so that I never see a stand-in of myself.
18. As a party member, I want my party's busts to show their faces, so that I know who is who.
19. As a player on the main menu, I want my roster to show each character's race and appearance, so that I pick the right one.
20. As a player, I want my name marker above my head whatever my hairstyle, so that a crest or knot never covers it.
21. As a player on a slow link, I want a failed head download to leave a sensible head, so that play goes on.
22. As Kranti, I want rendered variants to pick from before the looks are baked, so that I choose the looks by eye and nothing is baked twice *(integrator correction 2026-11-29 — reason: Kranti's restructure: no Phase A, no Phase B)*.
23. As Kranti, I want the art growth capped and escalated, so that the repo and the download stay in hand.
24. As Kranti, I want a contact sheet of every look, gender and race with seam close-ups, so that I judge the art at game scale.
25. As Kranti, I want hub folk and monsters untouched, so that a player change never rewrites their art.
26. As a developer, I want one function to resolve a figure's layers, so that scenes, menus and tests never drift apart.
27. As a developer, I want the recolour measured before it is built, so that a crowd's memory is known, not guessed.
28. As a developer, I want a new race or hairstyle to cost only head layers, so that adding one is cheap.
29. As a developer, I want the bake to stay deterministic, so that a re-bake with no change leaves no diff.

## Acceptance Criteria

- [ ] The spike's answer is recorded on its issue: memory and time for 20 distinct appearances in a hub, against R17's budget, and which recolour mechanism this FS builds *(integrator correction 2026-11-29 — reason: Kranti's restructure: no Phase A, no Phase B)*.
- [ ] The manifest has 24 body sheets, the three preview bodies and every head layer R4 and R34 count *(integrator correction 2026-11-29 — reason: Kranti's restructure: no Phase A, no Phase B)*, each head layer sharing its body's frame size, anchor, scale and trim grid, each with its mask (manifest tests).
- [ ] No body or head pixel is present where the other layer is nearer: a weapon across the face cuts the head, a cowl's rim and a helm's edge cut the head, and no race's head leaves a hole in a body (bake test on the seams, contact sheet).
- [ ] Every body sheet passes the leg and cloak guards on every clip, with no new `KNOWN_CLIPPING` entry.
- [ ] Every non-player sheet is byte-identical after each bake.
- [ ] The composite of each class's base look in its gender today with the Human default head, in the test-only bake at today's tones, matches today's sheet within the named seam tolerance (test, before the old sheets are deleted); the shipped layers recoloured to Human's default sit beside today's sheet on the contact sheet (R41) *(integrator correction 2026-11-29 — reason: the spike's light-end base tones)*.
- [ ] Recolouring to a layer's baked tones gives identical pixels; recolouring to another shade changes only mask pixels (tests).
- [ ] Every player figure in the town, the fields, the runs, the main menu, the creator, the party busts and the gallery draws both layers, head over body, on one anchor, sorted as one object.
- [ ] A tint, alpha or visibility change on a player figure applies to both layers; the name marker sits on the higher crown.
- [ ] A state or read without race, gender or appearance draws Human, the class's gender today, the default appearance; an unknown race or an out-of-range index draws the race's default; none logs a warning.
- [ ] A snapshot carrying a player whose head group is not in fetches it once; the figure draws the race's default head, recoloured, until it lands, then swaps between one frame and the next.
- [ ] The own character's head group is in the world's preload; the main menu and the creator preload the heads they show.
- [ ] The next scene's completed preload evicts head groups it does not hold; no mask texture outlives its colour page *(integrator correction 2026-11-29 — reason: the I-4X983-1 spike found the cached recolour over budget)*; a party bust holds no scene-scoped frame.
- [ ] The creator's preview draws the knight and the archer bareheaded in any race, gender and appearance, and holds at ×1.5 (the male knight and both archers on their preview bodies, the female knight on her own body) *(integrator correction 2026-11-29 — reason: Kranti's variants pick)*.
- [ ] Each class draws in both genders, every look, on P1's picked builds; a female Berserker has no beard; the female knight is bareheaded in the mail mantle and the male knight helmed; the archer and the Shadow Ranger are hooded in both genders *(integrator correction 2026-11-29 — reason: Kranti's variants pick)*.
- [ ] The 12 whole-figure player sheets are kept, each class's on its own on-demand group `<stem>_whole`, none in the boot set; the run preloads `mercenary_whole` for its stand-ins; monsters size against `char_knight_base_m` (R44) *(integrator correction 2026-11-29 — reason: escalation E5, Kranti: kept as a fallback; this replaces "gone at this FS's last slice", itself a correction for Kranti's restructure)*.
- [ ] Each bake slice records `public/art`'s measured size against the 241 MB cap, soft from E5 on, and the bake time; the boot download, resident pages and decoded size are recorded at the last slice (R45, R46) *(integrator correction 2026-11-29 — reason: escalation E5, Kranti: the whole figures are kept as a fallback)*.
- [ ] Every picked hairstyle, colour and shade (Appendix A, R39a's tuning) draws for every race, gender and bareheaded look; Human's default still matches today's figure; the one bake (I-4X983-6) passes its bake check and has a contact sheet *(integrator correction 2026-11-29 — reason: Kranti's restructure: no Phase A, no Phase B)*.
- [ ] Sorted by lightness, each race's three shades read as three steps on the game-scale contact sheet (R39a's measure); the Erfanthan's four hair colours are distinct; every back-hung style is clean at `nw` and `n` (R39b) *(integrator correction 2026-11-29 — reason: Kranti's variants pick)*.
- [ ] The Erfanthan's irises are the muted oxblood, lit and never emissive, darker and duller than a hostile's glowing eyes on the contact sheet; every other race's face is byte-identical to the shared drawing; the design guideline's *Faces* rule carries the amendment (R38, R38a) *(integrator correction 2026-11-29 — reason: Kranti's "make erfanthan's eyes a little red")*.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence` and `npx tsc --noEmit`: no new failures versus the branch point.

## Edge States

- **Fields not yet on the wire** (FS-KHVYR not landed, an old server, a missing entry): Human, the
  class's gender today, the default appearance (R22). This FS can ship before FS-KHVYR *(integrator correction 2026-11-29 — reason: Kranti's restructure: no Phase A, no Phase B)*.
- **An appearance the server allows but this client has not baked** (a client older than the
  server's race table, or a pick whose bake has not reached this client) *(integrator correction 2026-11-29 — reason: Kranti's restructure: no Phase A, no Phase B)*: the race's default for that pick, no warning
  (R22).
- **The Guardian's great helm** closes over the whole face: a Guardian shows no race except on bare
  skin, if any. Accepted (S3); its head frames may be empty (R8). Not a bug.
- **Brows with no hair showing** (the male knight, the Guardian, the archer, the Shadow Ranger) *(integrator correction 2026-11-29 — reason: Kranti's variants pick)*: they take the player's hair colour
  darkened, where FS-67QQY R10 used `hairDark` (S2).
- **A spec look whose group has not landed:** the body draws its base look's body (FS-1J1CB R21)
  with the base look's head for the player's race, default or landed.
- **A head group that fails:** the race's default head for the rest of the scene, one warning, no
  retry until a later scene needs it (R29).
- **A head group landing after its player has left:** nothing is re-dressed; the group is evicted
  with the scene.
- **A player whose spec appears mid-scene** (FS-8RZ51's spend): the spec look's group and the new
  look's head group are fetched; the figure keeps its race and appearance through both swaps.
- **Many distinct appearances in one hub:** no cost per appearance. The shader takes each
  figure's tones per vertex and the masks are per layer (R14) *(integrator correction 2026-11-29 — reason: the I-4X983-1 spike found the cached recolour over budget)*.
- **A crest, topknot or knot higher than the body's crown:** the name marker rides the higher crown
  (R20).
- **A backfilled Berserker, Hunter, Pyromancer or Sellsword** changes hair on the day this ships:
  the player's hairstyle replaces the look's own (R42). The four base looks do not change (R41).
- **The creator at ×1.5:** both layers scale together from one anchor; no seam opens (R34).
- **A dead player:** the death clip plays on both layers; the head falls with the body.
- **Hub residents, NPCs and monsters:** whole-figure, untouched (S7, R12).
- **Over the art budget:** recorded, not a stop: the cap is soft from E5 on, so long as the growth
  costs only startup loading, never lag or frame time (R45) *(integrator correction 2026-11-29 — reason: escalation E5, Kranti: the whole figures are kept as a fallback)*.
- **A run's merchant or encounter before its group lands:** the stand-in is the mercenary's
  whole-figure base sheet, on `mercenary_whole`, which the run preloads; it is run-scoped and
  evicted with the run (R44) *(integrator correction 2026-11-29 — reason: escalation E5, Kranti: the whole figures are kept as a fallback)*.

## Known follow-ups (not requirements)

*(integrator correction 2026-11-29 — reason: escalation E5, Kranti: the whole figures are kept as a fallback)* Found at the last slice and left for later; none is a requirement of this FS:

- **The creator's first frame** shows the helmed base look until `knight_preview` /
  `archer_preview` land. Fix: the creator scene preloads the draft's preview groups.
- **A `MenuFigure` built without `figure`** would sit on a placeholder. No caller does this today.
- **The male archer's composites** sit at the dark-room floor: 0.0221 against 0.0222.
- **The recolour node's copied Phaser `batch()`** belongs on the Phaser-upgrade re-check list,
  beside ADR-0107's.
- **The game runs a WebGL1 context,** so the masks upload as `LUMINANCE`, not R14's R8.

## Out of Scope

- The races, the creator's controls and steps, the fields on the wire, their storage, validation
  and backfill (FS-KHVYR).
- Eye colour per race (S6), except the Erfanthan's muted oxblood irises (P3) *(integrator correction 2026-11-29 — reason: Kranti's "make erfanthan's eyes a little red")*. Glowing or
  emissive eyes on any player. Ears or hair through head gear (S3).
- Layered hub residents, NPCs, monsters or encounter cast (S7).
- A barber or any change of appearance after creation (FS-KHVYR decision 6).
- Spec looks in the menus or party busts (FS-1J1CB R25 stands).
- Later cosmetics on the same seam (helms, hoods, dyes as a paperdoll).
- New races or hairstyles beyond §H's table. A per-race eye colour beyond the Erfanthan's.
- A per-frame draw-order table (D3).

## Alternatives compared and rejected (scoping record)

- **Whole-figure bakes per combination,** fetched on demand like spec looks: no runtime change, but
  12 looks × 4 races × 2 genders = 96 sheets (about 450 MB), one fixed hairstyle per race and gender,
  every re-bake rewriting all of them, and each new race or style multiplying again.
- **Recolour plus baked ears:** whole figures per class × look × gender × ear shape (72 sheets),
  skin and hair recoloured at runtime, today's hairstyle per class. Still about 6×, and race
  hairstyles are out.
- **Head gear on the head layer** (scoping decision 1's lean): replaced by D2, so the head layers
  stay small and the gear's silhouette stays with the body it belongs to.
- **A per-frame draw-order table:** replaced by D3's holdouts.
- **A per-draw recolour shader as the first choice:** the fallback only (D4). The spike then made
  it the build (R14) *(integrator correction 2026-11-29 — reason: the I-4X983-1 spike found the cached recolour over budget)*.

## Appendix A: the picked looks (build values)

*(integrator correction 2026-11-29 — reason: Kranti's variants pick. Added so this FS stands
alone: the `/variants` round's working files are disposable.)* Copied from the round's
parameters by candidate id. These are the **starting values** the bake ports: R39a's widened
shades and the Erfanthan's moved hair colour are tuned at bake and land in R16's table, not here.
Notation: tones are `BARROW` expressions in `palette.js` terms, `mix(a, b, t)` and `shade(c, v)`,
token names as in `src/utils/theme.ts`; `GEAR.*` is `fabrics.js`. Lengths are in H (the rig's
height) as `anatomy.js` uses them; `headR` is `rig.p.headR`. Builds are `createRig(...)` arguments
(`classStyles.js`).

### A.1 The four new-gender bodies (P1)

The builds as they stand today:

| Build | `createRig` arguments |
|---|---|
| `KNIGHT_BUILD` | `2, { shoulderW: 1.1, torsoW: 1.06 }` |
| `ARCHER_BUILD` | `1.96, { shoulderW: 1, torsoW: 0.98 }` |
| `WIZARD_BUILD` | `1.92, { shoulderW: 0.8, torsoW: 0.82, torsoD: 0.88, hipW: 1.1, armR: 0.78, limbR: 0.84, headR: 0.059 }` |
| `MERCENARY_BUILD` | `1.98, { shoulderW: 1.14, torsoW: 1.07, torsoD: 1.04, hipW: 0.95, armR: 1.16, limbR: 1.1 }` |

**The female cues** are today's wizard's body cues: torso and legs drawn to a waist of 0.76, the
neck 0.85, the hands 0.9, the jaw 0.88, and the bust.

| Body | Candidate | Build | Changes from its class's male (or female) look |
|---|---|---|---|
| female knight | `fknight_A_bare` (A, bareheaded) | `WIZARD_BUILD` | the female cues; the nasal helm off and the coif pushed down to a mail mantle as the Berserker wears it; face and hair shown, the hair the player's hairstyle (the round rendered her in the long female style) |
| female mercenary | `fmerc_A` (A) | `WIZARD_BUILD` | the female cues; no beard; the hair the player's hairstyle |
| male archer | `marcher_B` (B) | `MERCENARY_BUILD` | today's male cues (no female cues); today's archer kit with the cowl on, face hidden |
| male wizard | `mwiz_B` (B) | `KNIGHT_BUILD` | the gown re-cut for a male frame: gown `rTop [0.118, 0.088]`, `rBottom [0.15, 0.13]`, `trail 0.01` (a fuller top, a straighter fall); scapular `rTop [0.126, 0.094]`, `rBottom [0.152, 0.138]`, its panel half-width (arc) 0.62 rad (today 0.5); the girdle (belt) `r [0.112, 0.09]`, `dy 0`, low on the hips |

Radii pairs are the piece's two cross-section radii in H. In the round each passed the
leg-through-garment check on idle and walk (at most 1 baked px at 1.5×); the full guards on every
clip are the bake's (R35). Not picked: `fknight_B` and `fmerc_B` (`ARCHER_BUILD`), `marcher_A`
(`KNIGHT_BUILD`), and `mwiz_A` (`KNIGHT_BUILD` in today's gown, only the girdle changed).

### A.2 The races (P2)

**Hair parts.** The Human and Orc styles are lists of parts. `base` is today's hair on the carrier:
for him the mercenary's (`hair()` tied back and `shortBeard`), for her the wizard's (`hair()`,
`hairFall`, `faceLocks`). `cap` is `anatomy.js` `hair()` with its options; `fall` is `hairFall`;
`beard` is `shortBeard({ full })`. The rest are new builders the round wrote: `scalp` (a close
crop: `k` size, `crown`, `tip`, `fall`, `open`), `sidelocks`, `moustache` (`droop`),
`beardBraid` (a braid from the beard's point), `frontBraids` (braids down the front over the
shoulder, `sides` −1 the left only), `plait` (down the back), `dreads`, `crest` (a ridge over the
crown, `spikes` for spiked tufts), `scalpLock` (one long lock from the crown down the back, with
a `ring`). The Dusk Elf and Erfanthan styles are forms: `scalp` (`fall` how far the sides come
down as a fraction of π, `vol` the radius scale, 0.955 hugging the skull; `tight` for a shorn
head; `swept` the hairline drawn higher and back off the brow), `fall`, `locks` (face locks),
`crown` (a plaited circlet over the hairline: `r`, `links`, `front`, `back`), `tail`, `knot` (a
gathered knot at the back of the crown held by a clasp bar), `beaded` (face locks skinned head to
chest, with bone beads), `braid` (one braid from the hairline over the crown to the nape and down
the back; `over: false`). The two sets of builders are one hairstyles module at bake
(I-4X983-5). Rings, beads, clasps and tusks keep their baked colour (outside the hair mask, R9).
Hair finish: the round gave her hair the raven's finish (`rough 0.45`, double-sided) and his the
`hairDark` finish (`rough 0.9`) on Human and Orc; Dusk Elf and Erfanthan hair took the raven's
finish (`rough 0.5`, double-sided) in both genders.

#### Human: `human-b` "hard-wintered", with `human-a`'s brown

Head: today's round ears; jaw 1 for him, 0.88 for her.

| # | Skin shade | Tone |
|---|---|---|
| 0 | fair | `shade(mix(vellum, oxbloodText, 0.3), 0.88)` |
| 1 | today's tone | `GEAR.skin` = `shade(mix(vellum, oxbloodText, 0.45), 0.695)` (fixed, R41) |
| 2 | weathered | `shade(mix(vellum, oxbloodText, 0.66), 0.62)` |

| # | Hair colour | Tone |
|---|---|---|
| 0 | flax | `mix(mix(vellum, brass, 0.25), slateLight, 0.2)` |
| 1 | brown | `GEAR.hairBrown` = `mix(barrowBrown, barrowDeep, 0.3)` (`human-a`'s; replaces `human-b`'s chestnut `mix(mix(ember, barrowBrown, 0.6), barrowDeep, 0.4)`, which rendered orange) |
| 2 | dark | him `GEAR.hairDark` = `mix(barrowDeep, pitch, 0.35)`; her `GEAR.raven` = `mix(pitch, slate, 0.48)` (R41) |
| 3 | grey | `mix(slateLight, vellum, 0.3)` |

| # | Hairstyle | Him | Her |
|---|---|---|---|
| 0 | cropped | `scalp {k 0.985, crown 0.4, tip −0.36, fall 0.34, open 1.2}` + `beard {full 1.7}` + `moustache {droop 0.018}` | `scalp {k 0.98, crown 0.42, tip −0.14, fall 0.36, open 1.2}` |
| 1 | tied at the nape | `base` (today's mercenary) | `cap {tail}` + `frontBraids {sides [−1], length 0.2, r 0.017}` |
| 2 | long loose | `cap {long}` + `fall {length 0.2, width 0.07, depth 0.096, arc 0.9}` + `beard {full 1.5}` + `beardBraid {length 0.07, r 0.014}` | `base` (today's wizard) |

#### Orc: `orc-b` "grey-hide brutes"

Head: the head rebuilt with jaw 1.18 for him, 1 for her, without the round ears, under the shared
face. Ears `pointedEars {point 1.2, back 1.15, out 0.6, thin 0.6}` (the human lobe drawn up and
back to a point, at `[±0.92 headR, hy + 0.05, hz − 0.004]`). Tusks: two cones up from the jaw over
the lip, `{len 0.021, r 0.0052, x 0.012, splay 0.3, tilt 0.1}`, tone `mix(vellum, vellumDark, 0.4)`.

| # | Skin shade | Tone |
|---|---|---|
| 0 | ash-olive | `shade(mix(mix(slateLight, arcane, 0.4), vellumDark, 0.3), 0.95)` |
| 1 | grey-moss | `mix(mix(slate, arcaneDeep, 0.45), vellumDark, 0.15)` |
| 2 | slate-dark | `mix(mix(slate, arcaneDeep, 0.4), pitch, 0.3)` |

| # | Hair colour | Tone |
|---|---|---|
| 0 | black | `mix(pitch, slate, 0.25)` |
| 1 | iron grey | `mix(slateLight, vellumDark, 0.3)` |
| 2 | dark rust | `mix(ember, barrowDeep, 0.55)` |
| 3 | bone-white | `mix(vellum, slateLight, 0.2)` |

| # | Hairstyle | Him | Her |
|---|---|---|---|
| 0 | scalp-lock | `scalpLock {theta 0, length 0.22, r 0.02, ring bone}` | `scalpLock {theta 0.05, length 0.3, r 0.02, ring bone}` |
| 1 | dreads | `scalp {k 1, crown 0.4, tip −0.28, fall 0.4, open 1.15}` + `dreads {count 11, length 0.13, r 0.0105, spread 1.7}` | the same `scalp` + `dreads {count 13, length 0.2, r 0.01, spread 1.8}` |
| 2 | spiked crest | `crest {from −0.6, to 1.5, height 0.42, width 0.12, spikes}` | `crest {from −0.5, to 1.4, height 0.36, width 0.12, spikes}` + `plait {length 0.18, r 0.013}` |

#### Dusk Elf: `dusk_elf_A` "twilight court"

Head: today's round ears removed and a leaf ear set at today's ear root
(`[±0.9 headR, hy + 0.047, hz − 0.006]`), turned `rx = pitch`, `ry = −side·turn`,
`rz = −side·splay`, order XZY: `{length 0.085, width 0.026, thick 0.007, peak 0.28, pinch 1.35,
curl 0.012, pitch −1, splay 0.16, turn 0.3}` (a flat lobe widest at `peak` of its length, tapering
to a point, `pinch` > 1 sharper, `curl` bending the tip back). Today's jaw.

| # | Skin shade | Tone |
|---|---|---|
| 0 | porcelain | `shade(mix(mix(vellum, oxbloodText, 0.24), slateLight, 0.14), 0.9)` |
| 1 | pale rose | `shade(mix(vellum, oxbloodText, 0.36), 0.84)` |
| 2 | ivory | `shade(mix(vellum, oxbloodText, 0.2), 0.86)` |

| # | Hair colour | Tone |
|---|---|---|
| 0 | silver-white | `mix(vellum, slateLight, 0.3)` |
| 1 | pale gold | `mix(vellum, brassBright, 0.45)` |
| 2 | ash | `mix(slateLight, vellumDark, 0.45)` |
| 3 | midnight | `mix(mix(pitch, slate, 0.55), necrotic, 0.12)` |

| # | Hairstyle | Him | Her |
|---|---|---|---|
| 0 | long straight | `scalp {fall 0.6, vol 1}` + `fall {length 0.24, width 0.07, depth 0.092, arc 0.95}` | `scalp {fall 0.62, vol 1.02}` + `fall {length 0.34, width 0.072, depth 0.098, arc 0.95}` + `locks {length 0.075, width 0.016, depth 0.011}` |
| 1 | braided crown | `scalp {fall 0.42, vol 0.98}` + `crown {r 0.0085, links 22, front 0.1, back 0.072}` + `tail {r 0.012, length 0.12}` | `scalp {fall 0.5, vol 0.99}` + `crown {r 0.0095, links 24, front 0.102, back 0.07}` + `fall {length 0.16, width 0.066, depth 0.09, arc 0.85}` |
| 2 | half-up with a clasp | `scalp {fall 0.6, vol 1}` + `knot {at 0.088, size 0.42, clasp brass}` + `fall {length 0.2, width 0.068, depth 0.09, arc 0.9}` | `scalp {fall 0.62, vol 1.02}` + `knot {at 0.09, size 0.48, clasp brass}` + `fall {length 0.32, width 0.07, depth 0.096, arc 0.95}` + `locks {length 0.06, width 0.014, depth 0.01}` |

#### Erfanthan: `erfanthan_A` "cut from the Spire"

Head: the leaf ear as the Dusk Elf's, small and backswept just past the hair: `{length 0.046,
width 0.022, thick 0.0068, peak 0.36, pinch 1.7, curl 0.004, pitch −1.05, splay 0.14, turn 0.3}`.
Today's jaw. The oxblood irises (A.3).

| # | Skin shade | Tone |
|---|---|---|
| 0 | ash-grey | `shade(mix(mix(slateLight, vellumFaint, 0.32), slateLight, 0.3), 1.2)` |
| 1 | slate-blue | `shade(mix(slateLight, mix(slate, barrowBrown, 0.32), 0.25), 1.3)` |
| 2 | storm grey | `shade(mix(slate, mix(slate, barrowDeep, 0.4), 0.3), 1.38)` |

| # | Hair colour | Tone |
|---|---|---|
| 0 | white | `shade(mix(vellum, slateLight, 0.28), 1.08)` |
| 1 | slate-blue | `shade(mix(slateLight, necrotic, 0.3), 1.05)` |
| 2 | black | `mix(pitch, slate, 0.32)` |
| 3 | Spire-stone pale | as picked `shade(mix(slateLight, vellumFaint, 0.32), 1.45)`, too near the white; moved off it at bake (R39a) |

| # | Hairstyle | Him | Her |
|---|---|---|---|
| 0 | close-shorn | `scalp {fall 0.38, vol 0.972, tight}` | `scalp {fall 0.4, vol 0.975, tight}` |
| 1 | long with bone beads | `scalp {fall 0.6, vol 1}` + `fall {length 0.22, width 0.068, depth 0.09, arc 0.9}` + `beaded {length 0.05, beads 2, width 0.012}` | `scalp {fall 0.62, vol 1.01}` + `fall {length 0.32, width 0.07, depth 0.096, arc 0.95}` + `beaded {length 0.09, beads 3, width 0.013}` |
| 2 | one swept-back braid | `scalp {fall 0.42, vol 0.97, swept}` + `braid {r 0.014, length 0.24, over false}` | `scalp {fall 0.45, vol 0.98, swept}` + `braid {r 0.015, length 0.34, over false}` |

Not picked: `human-a` (bar its brown) and `human-c`; `orc-a` (its moss hide too saturated, near
the safe green) and `orc-c`; `dusk_elf_B` "moon-pale, upswept" and `dusk_elf_C` "elder blood,
swept low"; `erfanthan_B` "deep-cold blue" and `erfanthan_C` "ash of the deep".

### A.3 The Erfanthan's face (P3)

FS-67QQY R7's drawing unchanged except the iris: the same almond, radius 0.0052 and offset toward
the nose, filled with a muted oxblood in place of the shared `mix(pitch, barrowDeep, 0.4)`. *v1
starting tone* `mix(oxblood, barrowDeep, 0.4)`, tuned at bake by eye so it reads "a little red"
at the creator's ×1.5 and stays darker and duller than a hostile's ember-red glow at game scale.
The shell stays the lit, non-emissive `MeshStandardMaterial` of FS-67QQY R8; the brows still follow
the hair (R10 there).
