# FS-4X983: Layered player figures

> Status: work-order · SPECIFICATION.md: `game-client/SPECIFICATION.md` "### Presentation" (race, gender and appearance on every player figure) → this FS · Sibling (same scoping session, 2026-11-29): [FS-KHVYR](KHVYR-races-and-character-creation.md) (the races, the choices, where they are stored, and the fields that carry them) · Changes: [FS-1J1CB](1J1CB-specialization-looks.md) via `## Change: Spec looks on the layered figure → FS-4X983` (§E and §F here) · Related: [FS-2325V](2325V-pre-rendered-isometric-art.md) (the pre-rendered character art; §E.6 left room for layers), [FS-67QQY](67QQY-faces-on-the-human-cast.md) (the shared face, brows from the hair), [FS-HF0WW](HF0WW-2x-archer-walk-attack-leg-clearance-trim.md) (sheet scale and trim), [FS-C4JWH](C4JWH-scene-scoped-art-loading.md) (art loaded per scene) · Related ADRs: [ADR-0013](../adr/0013-client-styling-is-token-only-and-the-fence-must-be-watched-to-fail.md) (tokens only), [ADR-0020](../adr/0020-game-canvas-art-is-pre-rendered-3d-baked-to-isometric-sprites.md), [ADR-0021](../adr/0021-characters-are-authored-in-code-not-sourced.md), [ADR-0058](../adr/0058-a-sheet-may-be-baked-at-2x-and-trimmed-every-size-stays-in-screen-px.md), [ADR-0059](../adr/0059-scene-scoped-atlas-groups-are-evicted-with-their-animations-once-the-next-scene-has-loaded.md), [ADR-0088](../adr/0088-a-specialization-looks-art-is-its-own-on-demand-group-fetched-when-the-world-state-carries-it.md), [ADR-0105](../adr/0105-a-player-figure-is-a-baked-body-and-a-baked-head-layer-composited-and-recoloured-at-runtime.md) (the layered figure; its mechanism corrected here, D1) · Vocabulary: `game-client/CONTEXT.md`'s *body sheet* and *head layer* entries predate D1 and D2 and want a `domain-model` pass (a head layer is per class look; head gear is on the body sheet)

## Summary

Every player figure is drawn from two baked layers: a **body sheet** for its class look and gender,
and a **head layer** for its class look, gender, race and hairstyle. The two are composited at
runtime as one figure, and the skin and hair are recoloured to the player's picks. So a player's
race, gender and appearance show on their own figure and on every other player's, in the town, the
fields, the runs, the menus and the party frames. Each class gains the gender it lacks. Today's
whole-figure player sheets are retired. Hub residents, NPCs and monsters keep whole-figure sheets.

The work runs in two phases with a pick between them (D8): **Phase A** builds the pipeline and one
working appearance per race; then Kranti picks the looks from rendered variants; **Phase B** bakes
the picked hairstyles, colours and shades.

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
  head gear lives on"), which had leaned the other way.
- **D3. The two layers are baked as mutual depth holdouts and stacked head over body; there is no
  draw-order table [charter default — reason: with each layer cut where the other is nearer, one
  fixed stacking order is right in every frame and facing (ADR-0105 Decision 2), so a per-frame
  order table would be dead weight].**
- **D4. Recolour is by a baked mask, applied once per (sheet, appearance) into a cached texture,
  freed with the scene [charter default — reason: no per-frame cost in a crowd].** The first issue
  of this FS is a spike that measures it against a 20-player hub (memory and time). If the cached
  recolour breaks budget, the shader approach (the mask sampled per draw) is the fallback.
- **D5. Head layers are grouped per class look × gender × race and fetched on demand; the
  stand-in is the race's default head; the player's own is preloaded [charter default — reason:
  the ADR-0088 shape, proven on spec looks].**
- **D6. Today's whole-figure player sheets are retired in the same change; body sheets replace
  them. `public/art` may grow by at most +100 MB; over that escalates [charter default].**
- **D7. Each class gains the build it lacks: a female knight, a female mercenary, a male archer, a
  male wizard. They are built with a working look [charter default — reason: art never blocks the
  chain].** The look is picked at the pause (D8) and applied in Phase B.
- **D8. Run order: Phase A (the base), a pause for `/variants`, then Phase B (the appearance
  content) [charter default — reason: Kranti asked for the base first, then rendered variants to
  pick from, before the appearance content].** See §J.

Harvested from the scoping notes:

- **S1 (scoped).** The head layer carries the head, ears, tusks, hair, beard and the face shell
  (FS-67QQY). Everything else is on the body sheet (with D2).
- **S2 (scoped).** Skin and hair tone are recoloured at runtime, on both layers. The neck and bare
  hands are on the body sheet and take the race's skin shade, so the body sheet carries a skin mask
  too. The brows follow the hair colour, darkened (FS-67QQY R10).
- **S3 (scoped).** The helmed and hooded looks show race through skin only (Kranti's pick over ears
  through the gear and over hair spilling out under it). The creator preview shows the figure
  bareheaded so the player sees their choice.
- **S4 (scoped).** Ears per race: Human round (today's), Orc slightly pointed with **two small lower
  tusks** over the lip (Kranti's pick: at play size the one cue that says "orc" even under the
  knight's helm), Dusk Elf long, Erfanthan slight.
- **S5 (scoped).** A male hairstyle may carry its beard (the mercenary's tied-back hair and trimmed
  beard is one style). Female styles carry none.
- **S6 (scoped).** No eye colour per race. The face stays the one shared drawing (FS-67QQY R7);
  glowing eyes belong to the hostile channel (design guideline).
- **S7 (scoped).** Only player figures are layered. Hub residents, NPCs and monsters keep
  whole-figure bakes (ADR-0105 Decision 5).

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
   where the face is bare. This applies to the knight, the Guardian, the archer and the Shadow
   Ranger. On those four looks every hairstyle draws the same, so their head layers are **one per
   race × gender**, and every hairstyle index resolves to it *(reading — reason: three identical
   bakes would cost disk and bake time for nothing)*. That brings D1's estimate to 8 bareheaded
   looks × 2 × 4 × 3 + 4 gear looks × 2 × 4 = **224 head layers**, about 47 MB.
5. **Shadows (reading).** Each layer is lit and shadowed by the whole figure: the other layer casts
   and catches shadow as it does today, so a hood still shades the face. The ground shadow is on the
   body sheet only, cast by the body and the shared skull (R6); a head layer carries no ground
   shadow.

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
   in the same group, marking three regions: **skin** (the skull, ears, neck and bare hands; the
   face shell's skin), **hair** (hair, falls, locks, ties and beard) and **brows**. Every other
   pixel keeps its baked colour (tusks, eyes, mouth, gear, cloth). The mask's form (a frame set of
   its own or a channel) is the first bake slice's call, recorded in the manifest schema and its
   validation (`src/render/art/manifest.ts`).
10. **Baked in the defaults.** Each layer is baked in its race's default skin shade and default
    hair colour (§H), so recolouring to those is the identity (R15). Body sheets are baked in
    Human's middle shade, today's `GEAR.skin`.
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

14. **By mask, once, cached (D4).** A body sheet is recoloured per (body sheet, skin shade); a head
    layer per (head layer, skin shade, hair colour). Each result is a cached texture that every
    figure in the scene with the same key draws from. Nothing is recoloured per frame.
15. **What a recolour does.** It maps the layer's baked tone in each mask region to the target
    tone, keeping each pixel's shading. A target equal to the baked tone gives identical pixels.
    The brows take the hair colour darkened by FS-67QQY's rule.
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
    frames' pixels is the cheaper copy.
18. **Lifetime.** A cached texture belongs to the scene that made it and is freed at that scene's
    shutdown with any frames and animations on it. None is held across scenes (ADR-0059
    Decision 5).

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
    are in its on-demand group `<stem>_<spec>` (ADR-0105 amends ADR-0088).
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
34. **The creator's preview is bareheaded (S3).** For the two gear looks the creator shows, the
    knight's and the archer's, the bake adds a **preview body** per gender without its head gear,
    in the clips and facings the creator draws (FS-KHVYR's turning preview: `idle` in all eight
    facings; and `attack` facing `se` if the creator keeps today's flourish on a pick), and hair-on
    head layers for each race × gender × hairstyle on it.
    `MenuFigure` takes an appearance and a bareheaded option; the creator's controls that set them
    are FS-KHVYR's. The composite holds at ×1.5.

### §G. Gender

35. **Each class gains the build it lacks (D7):** a female knight, a female mercenary, a male archer,
    a male wizard. The builds differ by gender as today's do (the wizard's narrower shoulder, drawn
    waist and bust); the class's gear, clip set, sheet scale and frame box are shared. Every clip on
    a new build passes the guards (R12).
36. **Every spec look comes in both genders.** A female Berserker has no beard; a female style never
    carries one (S5).
37. **Working look, then the pick (D7, D8).** Phase A builds the four new bodies with a working
    look; Kranti picks them at the pause; Phase B applies the pick and re-bakes those bodies.

### §H. Races and appearance

38. **Ears and tusks per race (S4):** Human round (today's ears), Orc slightly pointed with two small
    lower tusks over the lip, Dusk Elf long, Erfanthan slight. They follow the race, never the
    appearance. No eye colour (S6).
39. **The appearance content, by text, to be picked by eye at the pause:**

    | Race | Skin shades | Hairstyles | Hair colours |
    |---|---|---|---|
    | Human | fair · today's tone (`GEAR.skin`) · weathered brown | cropped · tied at the nape · long loose | flax · brown · dark · grey |
    | Orc (dark green-yellow, barbaric) | olive-yellow · moss · swamp-dark | topknot on a shaved head · braided mane · shaved sides with a crest | black · iron grey · dark rust · bone-white |
    | Dusk Elf (high-born, light fair) | porcelain · pale rose · ivory | long straight · braided crown · half-up with a clasp | silver-white · pale gold · ash · midnight |
    | Erfanthan (dark grey, faint blue) | ash-grey · slate-blue · storm grey | close-shorn · long with bone beads · one swept-back braid | white · slate-blue · black · Spire-stone pale |

    Each hairstyle has a male and a female form; a male form may carry a beard (S5). **The order of
    each list is the index order on the wire and is fixed** once FS-KHVYR's backfill writes it:
    Human's hairstyles 0 cropped, 1 tied at the nape, 2 long loose; colours 0 flax, 1 brown, 2 dark,
    3 grey; shades 0 fair, 1 today's tone, 2 weathered brown (FS-KHVYR R10's backfill table). The
    pause may change a race's entries' look, never Human's order.
40. **Phase A's working appearance (D8):** per race, one default hairstyle per gender, the middle
    skin shade and a default hair colour, with the race's ears and tusks. Human's defaults sit at
    the indices FS-KHVYR's backfill writes: the male default is hairstyle 1 (tied at the nape), the
    female default hairstyle 2 (long loose), colour 2 (dark), shade 1 (today's tone). So in Phase A
    the "race's default for that pick" (R22) is per race × gender.
41. **Human's default draws today's figure.** For each class's base look in its gender today, the
    composite of its body sheet and the Human default head, unrecoloured, matches today's sheet
    frame for frame within a seam tolerance the test names (the bake's box filter blends a layer's
    edge pixels). So Human's default male style is the mercenary's tied-back hair and trimmed beard
    in `hairDark`; the default female style is the wizard's long raven hair with its fall and face
    locks; the middle shade is `GEAR.skin`. *(reading, flagged: the two styles wear different dark
    tones today, `hairDark` and `raven`. Phase A bakes each default style in its own tone today, so
    Human's default colour draws both exactly; whether "dark" stays one entry that is two tones or
    `raven` becomes its own Human colour is settled at the pause; FS-KHVYR's backfill writes colour
    2 for both the mercenary and the mage.)*
42. **The spec looks follow the player's hairstyle.** Every bareheaded spec look draws the player's
    hairstyle and colour, not a hair of its own: the Berserker (accepted at scoping, FS-1J1CB's
    stub), and on the same rule the Hunter, the Pyromancer and the Sellsword. The iron rings in the
    Berserker's braid and the Pyromancer's ring and pins go with their hair.
43. **Phase B bakes the picks** (D8): every picked hairstyle per race × gender on every bareheaded
    look and on the preview bodies, and every picked colour and shade into the tables (R16). Human's
    default appearance keeps drawing today's figure (R41).

### §I. Retirement and budget

44. **Today's 12 whole-figure player sheets are retired in this FS (D6).** Until the last class's
    layered bake lands, a look without one draws its whole-figure sheet; at the close of Phase A the
    12 sheets, their manifest entries and that transitional path are gone.
45. **The budget (D6).** `public/art` stays within 141 MB + 100 MB = **241 MB** after every bake.
    A bake that would cross it stops and escalates to Kranti; nothing is trimmed to fit without his
    call. Estimate: 24 body sheets about 100 to 110 MB (today's average less the head), masks
    unmeasured, 224 head layers about 47 MB, preview bodies and their heads small, less the 55 MB
    retired: about +95 to +105 MB, at the cap. Every bake slice records the measured size.
46. **Bake time is recorded** by every bake slice. No budget was set; a slice that finds the full
    bake past an hour reports it.

### §J. Run order and review

47. **Phase A (the base):** the spike; the layered bake (split, holdouts, masks); the compositor;
    the recolour; the race heads and the working appearance; the gender bodies with every look split;
    head-layer loading; the bareheaded preview; the retirement.
48. **The pause (not an issue).** A `/variants` round through the real bake rig, in which Kranti
    picks each race's 3 hairstyles, 4 hair colours and 3 skin shades, and the four new-gender
    bodies. It runs once Phase A has closed.
49. **Phase B (the appearance content):** the picked new-gender bodies, and per race the picked
    hairstyles, colours and shades. Pure art.
50. **Review.** Phase A slices run the tests and `/code-review`. Phase B slices are pure art: a bake
    check (`npm run bake -- --check` clean after the bake, the guards, the manifest tests, the
    budget) and a contact sheet, with no `/code-review`.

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
22. As Kranti, I want the base built first, then rendered variants to pick from, so that I choose the looks by eye.
23. As Kranti, I want the art growth capped and escalated, so that the repo and the download stay in hand.
24. As Kranti, I want a contact sheet of every look, gender and race with seam close-ups, so that I judge the art at game scale.
25. As Kranti, I want hub folk and monsters untouched, so that a player change never rewrites their art.
26. As a developer, I want one function to resolve a figure's layers, so that scenes, menus and tests never drift apart.
27. As a developer, I want the recolour measured before it is built, so that a crowd's memory is known, not guessed.
28. As a developer, I want a new race or hairstyle to cost only head layers, so that adding one is cheap.
29. As a developer, I want the bake to stay deterministic, so that a re-bake with no change leaves no diff.

## Acceptance Criteria

- [ ] The spike's answer is recorded on its issue: memory and time for 20 distinct appearances in a hub, against R17's budget, and which recolour mechanism Phase A builds.
- [ ] The manifest has 24 body sheets and every Phase A head layer, each head layer sharing its body's frame size, anchor, scale and trim grid, each with its mask (manifest tests).
- [ ] No body or head pixel is present where the other layer is nearer: a weapon across the face cuts the head, a cowl's rim and a helm's edge cut the head, and no race's head leaves a hole in a body (bake test on the seams, contact sheet).
- [ ] Every body sheet passes the leg and cloak guards on every clip, with no new `KNOWN_CLIPPING` entry.
- [ ] Every non-player sheet is byte-identical after each bake.
- [ ] The composite of each class's base look in its gender today with the Human default head matches today's sheet within the named seam tolerance (test, before the old sheets are deleted).
- [ ] Recolouring to a layer's baked tones gives identical pixels; recolouring to another shade changes only mask pixels (tests).
- [ ] Every player figure in the town, the fields, the runs, the main menu, the creator, the party busts and the gallery draws both layers, head over body, on one anchor, sorted as one object.
- [ ] A tint, alpha or visibility change on a player figure applies to both layers; the name marker sits on the higher crown.
- [ ] A state or read without race, gender or appearance draws Human, the class's gender today, the default appearance; an unknown race or an out-of-range index draws the race's default; none logs a warning.
- [ ] A snapshot carrying a player whose head group is not in fetches it once; the figure draws the race's default head, recoloured, until it lands, then swaps between one frame and the next.
- [ ] The own character's head group is in the world's preload; the main menu and the creator preload the heads they show.
- [ ] The next scene's completed preload evicts head groups it does not hold; no cached recolour texture outlives its scene; a party bust holds no scene-scoped frame.
- [ ] The creator's preview draws the knight and the archer bareheaded in any race, gender and appearance, and holds at ×1.5.
- [ ] Each class draws in both genders, every look; a female Berserker has no beard.
- [ ] The 12 whole-figure player sheets and the transitional path are gone at the close of Phase A.
- [ ] `public/art` is within 241 MB after every bake, with each slice's measured size and bake time recorded.
- [ ] Phase B: every picked hairstyle, colour and shade draws for every race, gender and bareheaded look; Human's default still matches today's figure; each Phase B slice passes its bake check and has a contact sheet.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence` and `npx tsc --noEmit`: no new failures versus the branch point.

## Edge States

- **Fields not yet on the wire** (FS-KHVYR not landed, an old server, a missing entry): Human, the
  class's gender today, the default appearance (R22). Phase A can ship before FS-KHVYR.
- **An appearance the server allows but this client has not baked** (FS-KHVYR's creator lets a
  player pick hairstyle 3 before Phase B lands): the race's default for that pick, no warning
  (R22).
- **The Guardian's great helm** closes over the whole face: a Guardian shows no race except on bare
  skin, if any. Accepted (S3); its head frames may be empty (R8). Not a bug.
- **Brows with no hair showing** (the knight, the archer): they take the player's hair colour
  darkened, where FS-67QQY R10 used `hairDark` (S2).
- **A spec look whose group has not landed:** the body draws its base look's body (FS-1J1CB R21)
  with the base look's head for the player's race, default or landed.
- **A head group that fails:** the race's default head for the rest of the scene, one warning, no
  retry until a later scene needs it (R29).
- **A head group landing after its player has left:** nothing is re-dressed; the group is evicted
  with the scene.
- **A player whose spec appears mid-scene** (FS-8RZ51's spend): the spec look's group and the new
  look's head group are fetched; the figure keeps its race and appearance through both swaps.
- **Many distinct appearances in one hub:** the recolour cache grows per distinct key, bounded by
  the spike's measured budget (R17); over it, the shader fallback.
- **A crest, topknot or knot higher than the body's crown:** the name marker rides the higher crown
  (R20).
- **A backfilled Berserker, Hunter, Pyromancer or Sellsword** changes hair on the day this ships:
  the player's hairstyle replaces the look's own (R42). The four base looks do not change (R41).
- **The creator at ×1.5:** both layers scale together from one anchor; no seam opens (R34).
- **A dead player:** the death clip plays on both layers; the head falls with the body.
- **Hub residents, NPCs and monsters:** whole-figure, untouched (S7, R12).
- **Over the art budget:** the bake slice stops and escalates (R45).

## Out of Scope

- The races, the creator's controls and steps, the fields on the wire, their storage, validation
  and backfill (FS-KHVYR).
- Eye colour per race (S6). Ears or hair through head gear (S3).
- Layered hub residents, NPCs, monsters or encounter cast (S7).
- A barber or any change of appearance after creation (FS-KHVYR decision 6).
- Spec looks in the menus or party busts (FS-1J1CB R25 stands).
- Later cosmetics on the same seam (helms, hoods, dyes as a paperdoll).
- New races or hairstyles beyond §H's table.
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
- **A per-draw recolour shader as the first choice:** the fallback only (D4).
