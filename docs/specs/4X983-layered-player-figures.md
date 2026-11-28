# FS-4X983: Layered player figures

> Status: draft · SPECIFICATION.md: `game-client/SPECIFICATION.md` "### Presentation" (race, gender and appearance on every player figure) → this FS · Sibling (same scoping session, 2026-11-29): [FS-KHVYR](KHVYR-races-and-character-creation.md) (the races, the choices and where they are stored) · Changes: [FS-1J1CB](1J1CB-specialization-looks.md) via `## Change: Spec looks on the layered figure → FS-4X983` · Related: [FS-2325V](2325V-pre-rendered-isometric-art.md) (the pre-rendered character art), [FS-67QQY](67QQY-faces-on-the-human-cast.md) (the shared face, brows from the hair), [FS-HF0WW](HF0WW-2x-archer-walk-attack-leg-clearance-trim.md) (2x sheets and trim), [FS-C4JWH](C4JWH-scene-scoped-art-loading.md) (art loaded per scene) · Related ADRs: [ADR-0020](../adr/0020-game-canvas-art-is-pre-rendered-3d-baked-to-isometric-sprites.md) (pre-rendered 3D baked to sprites), [ADR-0021](../adr/0021-characters-are-authored-in-code-not-sourced.md) (characters authored in code), [ADR-0058](../adr/0058-a-sheet-may-be-baked-at-2x-and-trimmed-every-size-stays-in-screen-px.md), [ADR-0059](../adr/0059-scene-scoped-atlas-groups-are-evicted-with-their-animations-once-the-next-scene-has-loaded.md), [ADR-0088](../adr/0088-a-specialization-looks-art-is-its-own-on-demand-group-fetched-when-the-world-state-carries-it.md), [ADR-0105](../adr/0105-a-player-figure-is-a-baked-body-and-a-baked-head-layer-composited-and-recoloured-at-runtime.md) (the layered figure itself; amends ADR-0020 D5 and ADR-0088)

## Scoping notes (raw)

Residue from the 2026-11-29 scope-it session. Not challenged: the art-pipeline choice locked
smoothly and the pre-lock challenge-me offer was declined. It is the most expensive call in the
feature: it changes how every player figure is baked and drawn.

### What today does

- Every class and spec look is **one whole baked figure**: a three.js rig built in
  `tools/bake/page/characters/cast.js` (`knight`, `archer`, `wizard`, `mercenary`) and the
  `*Looks.js` files, baked to a sheet in `public/art/`. 12 player sheets today (4 classes × base
  + 2 specs), each 3.3 to 6.3 MB, about 55 MB together; `public/art` is 141 MB in all.
- Each class has a fixed gender and build (`KNIGHT_BUILD`, `WIZARD_BUILD`, …): knight and
  mercenary men, archer and wizard women.
- The head is `head(rig, F.skin, …)` plus `face(rig, F.face, F.brow…)` (FS-67QQY: one shared face
  drawing, brows from the hair darkened). Hair is meshes: `hair` (with `long` or `tail`),
  `hairFall`, `faceLocks`, `shortBeard`. Skin is `GEAR.skin` (`fabrics.js`), worn by the head,
  the neck and bare hands.
- What hides the head: the knight's nasal helm and coif, the archer's cowl, the Guardian's great
  helm (the whole face). The wizard and mercenary are bareheaded; so is the Berserker.
- A spec look's art is its own on-demand group (ADR-0088); the class groups are resident
  (ADR-0059).

### The fork, and the pick

Race adds geometry, not only colour: ears, the orc's tusks and race hairstyles are meshes. Three
options were put to Kranti:

- **Layered head (picked, recommended):** bake the body once per class × look × gender, and the
  head with its hair as its own layer per race × gender × hairstyle, each baked with the other as
  a depth holdout so the two composite correctly in any order. Skin and hair tone are recoloured
  at runtime. This is how Ultima Online (hued body art, hair as its own layer) and Diablo 2
  (composited part layers) did it. About 24 body sheets; the head layers are small (head crop
  only). New races and hairstyles become cheap afterwards, and it opens the way to later
  cosmetics (a paperdoll).
- *Rejected:* **whole-figure bakes per combination**, fetched on demand like spec looks. No
  runtime change, but 12 looks × 4 races × 2 genders = 96 sheets (about 450 MB), every re-bake
  rewrites all of them in git, a single fixed hairstyle per race and gender, and each new race
  or style multiplies again.
- *Rejected:* **recolour plus baked ears**: whole figures per class × look × gender × ear shape
  (72 sheets), skin and hair recoloured at runtime, today's hairstyle per class. Still ×6, and
  race hairstyles are out.

Named risks of the pick: weapon swings that pass in front of the face, cowl and helm edges at the
holdout seam, the per-direction, per-frame draw order of two layers, the compositor's cost per
figure in a crowded hub, and the on-demand groups (ADR-0088) becoming body groups per gender and
head groups per race.

### Decisions

1. **Body sheet per class × look × gender; head layer per race × gender × hairstyle.** The head
   layer carries the head, ears, tusks, hair and beard, and the face shell (FS-67QQY). A helm,
   coif, cowl or hood is a head-gear piece and belongs with the head layer for the classes and
   looks that wear one. *Reading:* the exact split of what is on which layer is the first thing
   write-a-spec settles, likely through a spike.
2. **Skin and hair tone are recoloured at runtime, on both layers.** The neck and bare hands are
   on the body layer and must take the race's skin shade, so the body sheet carries a skin mask
   too, not only the head. The brows follow the hair colour, darkened (FS-67QQY R10).
3. **The helmed and hooded classes show race through skin only** (Kranti picked this over ears
   poking through the gear and over hair spilling out under it). The knight under his helm and
   coif and the archer under her cowl read their race from the face's tone. The creator preview
   shows the figure bareheaded so the player sees their choice.
4. **Ears per race:** Human round; Orc slightly pointed, with **two small lower tusks** over the
   lip (Kranti picked tusks: at play size they are the one cue that says "orc" even under the
   knight's helm); Dusk Elf long; Erfanthan slight.
5. **A male hairstyle may carry its beard** (the mercenary's tied-back hair and trimmed beard is
   one style). Female styles carry none.
6. **No eye colour per race.** The face stays the one shared drawing (FS-67QQY R7), and glowing
   eyes belong to the hostile channel (design guideline).
7. **Each class gains the build it lacks:** a female knight and mercenary, a male archer and
   wizard. Body builds differ by gender (the wizard's narrower shoulder and drawn waist, today's
   precedent).

### Content: the per-race appearance (starting set, by text; to be picked by eye)

| Race | Skin shades | Hairstyles | Hair colours |
|---|---|---|---|
| Human | fair · today's tone (`GEAR.skin`) · weathered brown | cropped · tied at the nape · long loose | flax · brown · dark · grey |
| Orc (dark green-yellow, barbaric) | olive-yellow · moss · swamp-dark | topknot on a shaved head · braided mane · shaved sides with a crest | black · iron grey · dark rust · bone-white |
| Dusk Elf (high-born, light fair) | porcelain · pale rose · ivory | long straight · braided crown · half-up with a clasp | silver-white · pale gold · ash · midnight |
| Erfanthan (dark grey, faint blue) | ash-grey · slate-blue · storm grey | close-shorn · long with bone beads · one swept-back braid | white · slate-blue · black · Spire-stone pale |

Every colour is a `BARROW` token or a blend of tokens (ADR-0013). Human's middle shade is
today's tone, so the FS-KHVYR backfill draws today's figure. Kranti asked for variants to choose
from: the look is picked by eye on rendered variants (`/variants` through the real bake rig),
in parallel with the spec chain, never blocking it.

### Edge cases raised

- **The Guardian's great helm closes over the whole face:** a Guardian shows no race at all
  except on any bare skin. Accepted under decision 3; noted so it is not taken for a bug.
- **The Berserker's bare head** wore a fixed dark hair and full short beard (FS-1J1CB R2); it now
  shows the player's own hairstyle and colour, and a female Berserker's has no beard. Recorded on
  FS-1J1CB as a change stub.
- **Brows on a character with no visible hair** (FS-67QQY R10 used `GEAR.hairDark`): they now take
  the player's hair colour.
- **Hub residents and monsters** keep whole-figure bakes; only player figures are layered.
- **The creator scene draws the class sheets at ×1.5** (FS-67QQY facts): the compositor must hold
  at that scale too.
- **Other players' figures** need race, gender and appearance from the broadcast (FS-KHVYR
  decision 8) before the right head layer can be fetched; a stand-in until it arrives, as for
  spec looks (ADR-0088)?

### Open questions (not settled)

- How the two layers composite: per-frame holdout bake plus plain stacking, or a per-frame draw
  order table; and what the recolour is (a mask channel and a shader, or a palette ramp).
- Which layer each piece of head gear lives on, class by class and look by look.
- How the head layers are grouped and loaded: per race, per race × gender, or per figure in view.
- The bake-time and repo-size budget for 24 body sheets plus the head layers, and whether the
  existing whole-figure sheets are retired in the same change.
- Whether the new genders' builds (female knight, male archer, …) are their own contact-sheet
  gate before the race heads.
