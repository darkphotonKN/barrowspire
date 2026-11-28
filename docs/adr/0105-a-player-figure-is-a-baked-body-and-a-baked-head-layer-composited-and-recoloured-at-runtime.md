# ADR-0105 — A player figure is a baked body sheet and a baked head layer, composited and recoloured at runtime

Status: accepted
Date: 2026-11-29
Scope: `game-client` player figures only: how a player's sheets are baked (`tools/bake/`), packed
and drawn (`src/render/art/`, the player bodies). Not hub residents, NPCs or monsters, which keep
whole-figure bakes. Not the server or the wire (FS-KHVYR carries race, gender and appearance).
Realized by: [FS-4X983](../specs/4X983-layered-player-figures.md) · Sibling:
[FS-KHVYR](../specs/KHVYR-races-and-character-creation.md)
Amends: [ADR-0020](0020-game-canvas-art-is-pre-rendered-3d-baked-to-isometric-sprites.md)
Decision 5 ("Runtime cost is image loading only"): for player figures, runtime also composites two
layers and recolours skin and hair.
[ADR-0088](0088-a-specialization-looks-art-is-its-own-on-demand-group-fetched-when-the-world-state-carries-it.md)
(the spec-look group is one whole-figure sheet): a spec look's group now holds its body sheets,
one per gender, and the head layers are grouped by race on their own.

## Context

Recorded without adversarial review. The challenge-me offer at scope-it's pre-lock gate was
declined.

Players are getting a race (Human, Orc, Dusk Elf, Erfanthan), a gender on every class, and an
appearance: 3 hairstyles, 4 hair colours and 3 skin shades per race (FS-KHVYR). Until now every
class and spec look has been one whole baked figure with a fixed gender. That's 12 sheets of
3.3 to 6.3 MB each, about 55 MB, with `public/art` at 141 MB in all.

Race adds geometry, not only colour. Ears, the orc's tusks and the race hairstyles are meshes, so
recolouring a whole figure can't show them. Baking every combination as a whole figure
multiplies the sheets by race × gender (× hairstyle, if hair is a choice). The owner's target is
Ultima Online, which drew hued body art with hair as its own layer. Diablo 2 composited a
character from part layers. Both are the standard answer for customisable pre-rendered characters.

## Decision

1. **Two baked layers per player figure.** A **body sheet** per class × look × gender, and a
   **head layer** per race × gender × hairstyle. The head layer carries the head, ears, tusks,
   hair, beard and the face shell (FS-67QQY). Head gear (helm, coif, cowl, hood) goes on
   whichever layer FS-4X983 settles, class by class.
2. **Each layer is baked with the other as a depth holdout,** so the two composite correctly
   frame by frame and direction by direction, including when a weapon passes in front of the face.
3. **Skin and hair tone are recoloured at runtime, on both layers.** The neck and bare hands are
   on the body sheet, so it carries a skin mask too. Colours stay `BARROW` tokens or blends
   (ADR-0013).
4. **The figure sorts as one object** by its ground footprint (ADR-0020 Decision 7). The two layers
   are never sorted apart in the world.
5. **Only player figures are layered.** Hub residents, NPCs and monsters stay whole-figure bakes.

Rejected:

- **A whole-figure bake per combination,** fetched on demand like spec looks. No runtime change,
  but 12 looks × 4 races × 2 genders = 96 sheets (about 450 MB) with one fixed hairstyle per race
  and gender. Every re-bake rewrites all of them in git, and each new race or style multiplies
  again.
- **Recolour plus baked ear shapes:** whole figures per class × look × gender × ear shape, about
  72 sheets, with skin and hair recoloured. Still about 6× the sheets, and race hairstyles are
  ruled out.

## Consequences

- About 24 body sheets plus small head layers (head crop only) replace what would be 96 or more
  whole figures. After that, adding a race or a hairstyle costs head layers, not body sheets.
- The figure becomes a paperdoll: later cosmetics (helms, hoods, dyes) can follow the same seam.
- One-time pipeline work: the holdout bake, a runtime compositor, a recolour step (a mask and
  shader, or a palette ramp, settled in FS-4X983), and loading for head layers.
- Risks to watch at the first contact sheet: the holdout seam at cowl and helm edges, weapon
  swings across the face, the compositor's cost per figure in a crowded hub, and both layers
  holding at the creator's ×1.5 draw scale.
- The resident class groups (ADR-0059 Decision 1) now hold a body per gender, so twice the body
  sheets stay resident. Head layers need a loading rule of their own, which FS-4X983 settles.
- The helmed and hooded looks show race through skin only. The Guardian's great helm hides the face
  entirely, so a Guardian shows no race. This is accepted, not a fault.
