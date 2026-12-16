# Design Guideline — The Age of Barrowspire

**This document is the single source of truth for all visual and art direction in the
game client.** Any task that changes appearance — in-game canvas rendering, sprites,
tiles, environment art, animation, fonts, colors, lighting, UI chrome, or layout — must
read this file first and conform to it. When this file and any other doc (including older
sections of `CLAUDE.md`) disagree on a visual decision, **this file wins.**

> Scope note: this is the art-direction reference. It describes the target look, not the
> current state of the code. The actual reskin (touching rendering/sprite/CSS/component
> code, font loading, and string swaps) happens in separate later passes that conform to
> this design guideline.

> **Two mediums, two parts.** Everything in this document down to the Part II divider is
> **Part I — Game Canvas & In-Game HUD (pre-rendered isometric art)**. For the **web / platform
> DOM UI** (marketplace, profile, auth, leaderboard — React/Next/Tailwind)
> jump to **[Part II — Web / Platform UI Design System](#part-ii--web--platform-ui-dom-design-system)**
> at the end. The "drop Cinzel" rule applies to **both** — see Part II Typography.
> Each part has **its own palette**: the barrow ramp below is the game palette, and the web UI
> has a separate one defined in Part II
> ([ADR-0025](../../docs/adr/0025-the-web-ui-and-the-game-canvas-have-separate-palettes.md)).

---

## Identity & Mood

- **The Age of Barrowspire** — a dark, gothic, medieval dungeon-crawl. Torch-lit,
  oppressive, barrow-deep, rumor-haunted. Players are **players** who descend into the
  **Spire** and escape with relics.
- Reference feel: a 2D tile-based medieval CRPG world — earthy, lived-in, hand-built
  environments read from a fixed game camera. **Dark fantasy, not bright high-fantasy.**
- The world should feel cold and dangerous, with warmth only where torches burn. Dread
  and rumor over spectacle.
- **Field worlds are the one carve-out:** open country outside the Spire may be daylit, its
  warmth the field's own daylight rather than torches; the hub and the Spire keep the torch-lit
  dark. *(Amended at the owner's approval of FS-X2F2H, 2026-10-29.)*

---

## Art Technique — Pre-rendered 3D (the chosen medium)

[ADR-0020](../../docs/adr/0020-game-canvas-art-is-pre-rendered-3d-baked-to-isometric-sprites.md)
chose the medium; [FS-2325V](../../docs/specs/2325V-pre-rendered-isometric-art.md) builds it.
The target is Ultima Online: realistic, gritty, dark Arthurian, warm where torches burn.

- **Everything that stands up is modelled in 3D and baked at build time** into 2D sprite
  sheets: walls, trees, props, interactables, characters, creatures, and the item icons in the
  container view. Phaser draws only those 2D sprites. Nothing is rendered in 3D at runtime, and
  three.js never ships to players.
- **Realistic light, soft shadow, texture grit.** Sprites carry their shading from the bake
  (tone-mapped, environment-lit, a warm key light from screen-left, baked contact shadows that
  fall screen-right). They look lit *before* any overlay is applied. **Except a wall's shadow
  (2026-11-12, [FS-V8FT3](../../docs/specs/V8FT3-wall-shadow-layer.md)):** it is not in its
  sprite. Wall pieces, posts, exterior pieces and door heads of both materials are baked with no
  ground shadow (their own parts still shade one another); the client paints wall shadows into
  the ground, flat, one per wall run, by the bake's light, so the floor under overlapping shadows
  darkens once. Free-standing things (props, door leaves, chests, characters) and the tower's
  outer wall's contact shadow stay baked.
- **Linear filtering.** Baked sprites are drawn smoothed, at 1x from a 2x render. A sheet may
  instead be baked at more px than it is drawn, so it stays sharper on a high-density screen
  ([ADR-0058](../../docs/adr/0058-a-sheet-may-be-baked-at-2x-and-trimmed-every-size-stays-in-screen-px.md),
  [ADR-0076](../../docs/adr/0076-a-sheet-may-be-baked-at-1-5x-its-frame-and-trim-on-a-two-screen-px-grid.md)):
  at 2x from a 4x render, drawn at half scale, sharp at render scale 2; or at 1.5x from a 3x
  render, drawn at two thirds, which costs a little over half the 2x memory and is a touch softer
  at render scale 2 (sharper at 1.5, equal at 1). The playable classes moved to 1.5x as each was
  re-baked with its run (all four: the archer first, then the wizard, the knight and the mercenary;
  FS-HF0WW, FS-3V7GC, FS-JS7C8): the owner judged the 1.5x archer by eye and took the memory.
  At 1.5x the frame, its anchor and every trimmed cut sit on two-screen-px steps, so they land on
  whole backing px at render scale 1, 1.5 and 2. Either way the sheet stands exactly as large as
  at 1x, and every size around it (head height, markers, footprint) stays in screen px. The pixel-art rules (nearest-neighbour, dithering, hand-placed clusters,
  pixel-grid outlines, `image-rendering: pixelated`) no longer apply to the canvas.
- **Readable silhouettes over detail.** At game scale a player is roughly one tile wide and a face
  is a handful of pixels. What makes a thing read is its silhouette, its material and its motion.
- **Bake colours come from `BARROW`** (`src/utils/theme.ts`), so baked art and the in-game HUD
  stay one ramp
  ([ADR-0013](../../docs/adr/0013-client-styling-is-token-only-and-the-fence-must-be-watched-to-fail.md)).
  The web UI does not share it; it has its own palette (Part II,
  [ADR-0025](../../docs/adr/0025-the-web-ui-and-the-game-canvas-have-separate-palettes.md)).
  Baked PNG pixels are asset data and outside the hex fence.
- **The sprite manifest is the only way the client learns about art** (`public/art/manifest.json`:
  frame size, anchor, directions, frame counts, fps, declared light source, provenance). Scenes
  never hard-code frame geometry.
- **Until a sheet exists, placeholders stand in.** A scene draws today's placeholder graphics on
  the projection, and falls back to them per entity if a sheet is missing.

---

## Perspective

- **A fixed 2:1 isometric camera.** The tile is a 64x32 px diamond. The bake camera is
  orthographic at 30° elevation and 45° azimuth, so baked sprites sit on the grid exactly.
- **The world stays flat; the projection is presentation.** The server's `x, y` (the *world
  position*) is the single source of truth. The client projects it with `worldToScreen` only to
  place things on screen, and uses `screenToWorld` only to turn a pointer into a world target
  (`src/render/iso/`). Every gameplay calculation (distance, range, proximity, bounds) uses world
  positions. A distance measured between two sprites is a defect.
- **Input keeps its world meaning.** A movement key sends the same world-space intent it always
  did, so "up" walks a diagonal on screen, as it does in UO.
- **Draw order is by footprint** (`x + y` of the ground an object stands on), not by sprite
  bounds. Clicks hit-test the footprint too.
- **Eight facings.** Characters face one of eight world directions, taken from the velocity the
  client already renders: the local player's character, other players, folk and creatures alike,
  and standing keeps the last one. The pointer never turns a character; it only aims. An attack
  faces its aim, death keeps the facing it fell
  in, and a Shadow Shot hold turns to the held aim. Nothing about facing is sent or received
  (FS-JS7C8 §D, §E). *(Amended with FS-JS7C8, owner change 2026-11-12.)*
- **Occlusion: buildings stay closed, the cut-away is for the room you are in, trees fade.** From
  outside, a building is a closed block and never fades; a player it covers shows through it as a
  silhouette. The cut-away (low south and east fronts) is how a room the player stands in is
  seen. A tree or tall prop in front of the player fades to about 40% while it overlaps them. See
  "Building exteriors" below
  ([ADR-0036](../../docs/adr/0036-buildings-have-an-exterior-and-an-interior.md),
  [FS-9PN7X](../../docs/specs/9PN7X-building-exteriors-and-indoor-blackout.md)). *(Replaces
  "Occlusion is cut-away, then fade" with FS-9PN7X, 2026-11-01.)*
- **Outside the map is dark.** The corners of the screen beyond the projected diamond are never a
  void or a stray background. In an **interior world** (tomb levels, Varnhold floors, dev rooms)
  and in every Spire run they are a dark fill, and the ground fades into it: that dark is the
  look. An **outdoor world** (the town and every field that is not an interior world) is the
  exception: the outside of its map is its **wild edge**. The world's own ground runs on in
  its own tile out to the camera's limit, darkening with distance from the edge to at most about
  35% (`WILD_DUSK`), and its roads run on past the edge and fade into it. On it stands wilderness
  from the world's own **edge kit**: a dense thicket band at the edge that reads as impassable,
  then country thinning out to the camera's limit. It is drawn by the client alone, nobody walks
  into it, and nothing past the edge ever covers a player: near the south and east edges, which
  stand in front of the map on screen, only low pieces stand. The pitch behind it shows only where
  something failed to draw. See "Field worlds may be daylit instead"
  ([FS-J08ZC](../../docs/specs/J08ZC-wild-edges.md),
  [ADR-0131](../../docs/adr/0131-past-an-outdoor-worlds-edge-is-client-only-wilderness-from-its-own-kit.md)).
  *(Edge tint replaced by the wild edge, FS-J08ZC, 2026-12-17. Was: "Outside the map is dark",
  a dark fill that in a field world was the field's edge tint, which the ground faded into;
  FS-KSD6K, 2026-10-30.)*

---

## Palette (fixed, limited global ramp)

Pixel art needs a tight shared palette. Base everything on this barrow ramp. (These
values are mirrored in code by `src/utils/theme.ts` — `BARROW` / `BARROW_HEX`.) This is the
**game palette**, read only by Phaser code. The web UI has its own palette, defined in Part II,
and the two are not required to agree (ADR-0025).

| Role | Values |
|------|--------|
| **Darks** (bases, NOT pure black) | charcoal `#161310`, deep umber `#241a12` |
| **Stone** | slate `#3a3d42`, `#54585f` |
| **Earth / barrow** | browns `#5a4632`, `#3e2f22` |
| **Torch warmth** (the only real light) | amber `#e8a14d`, ember `#c2611f` |
| **Fire's ramp** (fire effects only) | fireCore `#f5d98f`, fireHot `#ea7f26`, ember, fireDeep `#8a2913`, hottest first |
| **Arcane / Lich corruption** | sickly green `#6f8f4a`, necrotic teal `#4a6b6f` |
| **Umbra / shadow magic** | dusk violet `#3f3452`, lifted `#7d6c99` |
| **Blood / danger** | oxblood `#6e1f1f` |
| **Parchment / UI** | vellum `#cdbf9a`, darkened `#8a7d5c`, ink `#1c1712` |
| **Brass** | `#9c7b3f`, `#c9a14e` |
| **Passive tree hues** (a lit tree picture only) | copper `#d49274`, steelBlue `#5f82b8`, teal `#3aa0b0`, frost `#8ac2e6`, verdigris `#5fa88a`, amethyst `#a088cc`, silver `#c2c8d0` |
| **Book pigments** (a class book page roundel and the book's own world effects only) | pigmentVerdigris `#5b9a80`, pigmentOchre `#a88b52`, pigmentMadder `#8f5048`, pigmentLapis `#52699a`, pigmentBone `#ddd3bb` |
| **Open tome** (the class book's panel only) | tomeLeather `#3b2a1d`, tomeVellumEdge `#c9b98f`, tomeVellumMiddle `#d8caa3`, tomeGutter `#a89772`, tomeInk `#2c2118`, tomeInkMuted `#5e4c34`, tomeInkMadder `#74392a` |
| **Altar of Transferring Light** (its light and glow only) | transferLight `#c0d0f4` |

**Umbra is narrow on purpose:** it is the archer's Shadow Shot (the bolt, its wake and gloom,
and its aim arrow) and the Shadow Ranger's gloom (*Auras*), and nothing else. *(Amended at the
owner's pick, 2026-11-21, FS-1J1CB: the Shadow Shot's look is the Shadow Ranger's; every other
archer looses the plain Heavy Shot, with no umbra.)* A shadow has nothing to be darker than in a dark barrow, and
dark smoke vanishes over brown ground, so the shot reads by hue instead: a dim, desaturated
violet that no other channel uses. It is not a readability channel (see below), and it is never
saturated or bright: a violet that glows like neon fails the rule below.
One exception, text only: a whisper's line in the chat window is drawn in umbra lifted toward vellum (`palette.chatWhisper`, FS-WJGFJ R30), so a private word reads apart from every public one.

**The passive tree's hues are for a lit tree picture only** (`palette.treeHue`, FS-8RZ51 §Change: A
lit node glows in its own colour, [ADR-0089](../../docs/adr/0089-a-lit-passive-tree-node-draws-its-picture-in-its-own-hue-with-a-glow.md)):
a held node's picture and its halo wear a hue by what the node gives, and nothing else reads them.
Ten hues: health and fire reuse their channels (lifted oxblood, ember), a resource refund is bright
brass lifted to a pale gold and turned a fifth toward teal, so its halo never reads as a plate's
brass edge, and the seven bases above are the rest (power copper, defence steelBlue,
mana teal, speed frost, movement verdigris, crit amethyst, the duel silver). Mana's teal is the tree's
own, clearer than the mana bar's greyish necrotic, which stays the bar's. None is amber or arcane
green, and none is one of fire's own three. Teal, frost and silver are starting values the owner
tunes at the dev gallery's Tree colours page (FS-8RZ51 L13). Two of them sit near lines this page
draws, so they are narrow on purpose:
- **Frost** is a pale cold sky tone of modest chroma, never the neon cyan the rules below forbid.
- **Amethyst** marks crit in the tree and is not umbra, which stays the Shadow Shot's and the Shadow
  Ranger's gloom.

**The book pigments are for a class book page's roundel and the book's own world effects only**
(`palette.bookPigment`, FS-X2CMM R45,
[ADR-0094](../../docs/adr/0094-class-book-page-icons-are-muted-pigment-glyphs-in-bronze-rimmed-roundels.md),
[ADR-0098](../../docs/adr/0098-the-class-book-pigments-are-read-by-the-page-roundels-and-the-books-own-world-effects.md)):
a page's picture wears one main pigment by what the page does (light and finding ochre, movement and
air lapis, binding and blood madder, growth, beasts and cures verdigris), never by its class, with bone
for its highlights. Muted mineral tones, none more saturated than verdigris `#5fa88a`; ochre stays clear
of amber and madder of oxblood. Two things read them: the page-icon renderer, and what a page leaves on
the floor or on a body (the witchlight, the rune, tracker's eye, the hound and the hound's bay, a revealed
trap's wash), each in the pigment of the page that made it and always through `palette.bookEffect`, never
from the tokens. Nothing else reads them: no other HUD element, creature, fixture or effect, and a world
effect of the book that is not a page's own colour (the draught, afloat, hardened, the Long Night) keeps
the barrow ramp.

**The altar's looks each keep their own light** (the Altar of Consecration's `altar` model,
FS-3103M, FS-5FZ4J §K R57, FS-544VP §F R34–R35). The Altar of Consecration is cold and unlit. The
hallowed altar is warm limestone banded in gold, its two candles burning in amberBright, the
torchlight's own colour. The **Altar of Transferring Light** is the one silver-blue light in the barrow:
pale stone, a silvered slab, and a soft light held over its basin in **transferLight**, a pale
moonlit silver-blue, bluer than the tree's silver and of low chroma (never the cyan the rules below
forbid). transferLight is that altar's alone: its held light and motes, the water that catches
them, a touch in its stone and silver, and its fixed light on the floor. Nothing else wears it, so
a silver-blue glow across a dark room always means "something can be sent home here". The
unlocked escape door's cold light (FS-36KZS R38) is a different cold: a pale necrotic sage, never
silver-blue, and it means "the way out stands open".

**Fire's ramp is for fire effects only** (a burn, an ember, a spark; FS-PQ2TW): it never marks an
interactable, which stays amber, and never stands in for a light source's colour. It may also be
baked into one body: the Pyromancer's embers on her hem and the flame and coals in her brazier,
still never marking an interactable. *(Amended at the owner's pick, 2026-11-21, FS-1J1CB, and at
the owner's charter, 2026-11-22, FS-1J1CB §Change: Looks v2.)*

**Rules:**
- Keep darks as bases, **never pure black** — preserve enough value range that pixel
  detail still reads in dim scenes.
- Low-key, desaturated overall. Warm torch pools against cold dark.
  - In a daylit field world, warm daylight over a lit green ground stands in for torch against
    dark; never neon, still mixed from these tokens. *(Amended at the owner's approval of
    FS-X2F2H, 2026-10-30.)*
- **No bright saturated primaries.** No neon, no cyan, no electric glows.

---

## Gameplay accent — colour is a readability channel

Part II's **one torch per view** rule governs **emphasis on a web page**: the UI torch (bone, in
the UI palette) means *look here*, and scarcity is what makes it work. **It does not govern the canvas**, and the two are not
in conflict — they answer different questions.

In gameplay, colour is a **readability channel, not emphasis**. A player who cannot find the door
at a glance has a broken game, not a busy screen. Amber may therefore repeat as often as there
are interactables on screen, and repetition is correct behaviour rather than dilution.

| Channel | Colour | Means |
|---|---|---|
| **Interactable / actionable** | amber | the player can do something with this |
| **Safe / friendly** | arcane green | pickups, allies |
| **Restoring a resource** | that resource's own colour | health is red: the HP bar's `oxbloodText` and the oxblood potion bottle |
| **Damage / danger / hostile** | oxblood | enemies, damage taken, hazards |
| **Neutral HUD** | vellum | labels, counters, non-urgent information |
| **Frame / chrome** | brass | panel borders, dividers, HUD structure |

**Healing is not green.** Restoring a resource takes that resource's own colour, so the HP bar,
the health potion and the heal it gives share one hue and a player reads "health" from it.
Arcane green stays safe and friendly. *(Amended at the owner's approval of FS-KZC92, 2026-11-03.)*

**The rule in its testable form: an amber thing the player cannot act on is a defect.** That is
the check to apply, not a count. A health bar, a damage number and a score are not interactables
and belong in their own channels; a door, a chest, a switch and an escape point are, and stay
amber however many of them are on screen.

**This is a rule about meaning, not a licence for volume.** The palette rules above still hold in
full — no bright saturated primaries, no neon, low-key and desaturated overall, warm torch pools
against cold dark. A screen where everything is amber has not followed this rule; it has failed
the test above, because most of those things cannot be acted on.

---

## In-Game Canvas / World Art

- **Environment:** dark dungeon stone, cracked flagstone, mossy/wet walls, half-timbered houses
  with leaded windows, wooden doors with iron banding, barrow earth, bone piles, rubble, cobwebs.
  - Ground is diamond tiles that tile seamlessly, chosen deterministically per world tile so
    every client sees the same ground.
  - Clear floor/wall distinction.
- **Props:** wall torches and braziers (flickering light), chests, sacks, broken pillars, hanging
  chains, lamp posts, furniture, trees. Interactables have one baked frame per state (door
  locked/unlocked/open, switch inactive/active, chest closed/open, sack closed/open). A sack is
  the chest's humbler cousin, smaller and plainer on the floor: closed, a slumped burlap sack
  tied at the neck with a leather thong; open, the thong slipped and the neck fallen open, the
  dark inside showing.
- The world reads as a **torch-lit crypt:** pooled warm light, deep shadow, with shading
  baked into the art so it looks lit *before* any light-map is applied. This holds for the hub
  and for every run in the Spire.
- **Field worlds may be daylit instead** (FS-X2F2H; Gentle Meadows first). A field is open
  country outside the Spire: grass, sparse trees and rocks. Past a field's map edge there is no
  horizon backdrop and no flat tint: the field's own ground, and any road, run on into its own
  wilderness, the **wild edge** planted from the field's **edge kit** (copses and hedgerows round
  the Meadows, dead trees and black pools in the Fen, dunes and sandstone mesas in the Sands, a
  mountain wall north of the Barrens), darkening with distance but never falling away into dark
  (see "Outside the map is dark";
  [ADR-0131](../../docs/adr/0131-past-an-outdoor-worlds-edge-is-client-only-wilderness-from-its-own-kit.md)).
  *(Horizon replaced by the edge tint, FS-KSD6K, 2026-10-30. Edge tint replaced by the wild edge,
  FS-J08ZC, 2026-12-17: the flat tint per field and the ground's fade into it are gone.)* Its
  daylight may be as warm as a cozy meadow or as
  dim as an overcast wood, but never bright high-fantasy: the ground is mixed from `BARROW`
  tokens like every other surface, never neon, and shading is still baked into the art first. A
  meadow's ground may be lit clearly daylit, since its markers wear the field outline (see "The
  readability floor"). *(Ground brightness amended at the owner's approval of FS-X2F2H,
  2026-10-30.)* Grass is ground material, not a marker: a green field never carries the
  *safe* channel's meaning, and pickups, allies and hostiles still read against it.
  *(Amended at the owner's approval of FS-X2F2H, 2026-10-29.)*

### Building exteriors

*(Added with FS-9PN7X, 2026-11-01.)*
Every building has two looks
([ADR-0036](../../docs/adr/0036-buildings-have-an-exterior-and-an-interior.md),
[FS-9PN7X](../../docs/specs/9PN7X-building-exteriors-and-indoor-blackout.md)): the **building
exterior** while the player is outside it, and the **interior look** (the cut-away, furnished and
lit) while the player stands inside.

- **One exterior per building type.** A building type is its wall material: timber (town
  buildings) and masonry (Spire rooms) today. A new building type is not finished until it has
  both looks, and its exterior reads as the same building as its interior: same material, palette
  ramp, key light and contact shadow.
- **Four full-height walls in the type's outward surface.** From outside, the south and east sides
  stand full height like the north and west, faced with the building's outward surface (weathered
  timber framing on a stone plinth, or coursed masonry), never interior dressing (no sconce,
  banner, cobweb or torch) and never lit. Corners are the type's full-height posts.
- **A roof or stone cap that never fades.** Timber buildings keep their roof, its gable ends
  closed under it in the building's timber; masonry rooms are closed by a flat stone cap at the
  back walls' top, the same on every floor. Neither takes the occluder fade, so nothing of the
  inside shows over or through the top.
- **A door at entrances.** A doorway shows a door: a town door gap holds a plank door, shut while
  the player is outside the building and open while they are inside it; a Spire room door shows
  its own state, open or shut. From outside the wall carries on over every door's lintel to the
  wall top (a door head in the building's own surface), so nothing of the room shows above a
  door. A town door can't be acted on, so it is shut with no lock: nothing amber on it. Never
  flat darkness in a doorway. *(Amended 2026-11-03, owner: was a dark opening, a frame with
  `palette.inkDeep` inside.)*
- **The indoor blackout.** While the player stands inside a building, everything outside it goes
  to `palette.inkDeep`, the canvas's darkest ink, so being inside feels enclosed. It is exact to
  the px: nothing shows outside what the building itself draws (its floor inside its walls, its
  walls, and whatever stands in it), not a strip of ground along a wall or over its coping.
  *(Tightened from a geometric hole, 2026-11-02; the canvas renderer keeps the hole.)*

---

## Characters / Enemies

- **Authored in code, never sourced**
  ([ADR-0021](../../docs/adr/0021-characters-are-authored-in-code-not-sourced.md)). Characters and
  creatures are modelled, skinned, textured and hand-animated inside the bake tool on one shared
  rig: humanoid, with a quadruped variant for field wildlife. No stock model or animation is
  used; the art is Barrowspire's own.
- **Fidelity bar: Ultima Online.** Believable proportions, readable silhouettes, textured gear.
  Not photoreal, and not blocky cartoon mannequins.
- **Each gets 8 directions** and idle, walk, attack and death animations, baked from that rig.
  A weapon is carried low and always in a normal grip (out of the thumb side of the fist, never a
  fist turned over on the forearm): standing, the weapon arm hangs at the side with the hand a
  little below the waist, a blade pointing down and forward, a sceptre leaning with the relaxed
  hand 30–45° off vertical beside the leg, its head forward, a little out and under the shoulder
  (FS-JS7C8 R2). An attack starts from the carry and settles back to it: the weapon turns at most
  `ATTACK_TURN_LIMIT` (100°) a frame coming out of it and going back.
  The playable classes add `run` (the shared run's arms and carry: the
  arms pumping against the legs with the elbows bent about 90°, the hands to chest height and back
  past the hip, the shoulders turning against the hips, a bounce with a flight in each step, the
  head steady and looking ahead; a weapon in a pumping hand is held in a normal grip, a blade
  forward along the forearm raised above level, its point ahead of the hand, never through or behind the head, a
  sceptre reasonably upright from a hand that pumps only to the lower chest, 15-40° off vertical;
  at the front of the pump the weapon hand swings in across the front of the torso, a blade a
  little across the body, as a runner's arm crosses), played turned to the way the character
  moves. No class carries an attack on the move: the `walk_attack` and `backpedal_attack` clips
  (FS-HF0WW, FS-JS7C8 §B) are retired, and every class plays its standing attack turned to its
  aim, moving or not (attacking pins the attacker). No sheet carries a standalone backpedal. No
  leg or boot ever shows through a cloak or a garment, and a quiver rides over the cloak, never
  sunk into it (FS-HF0WW). The archer's run is a sprint, the first class redone: the trunk
  leaning about 20° forward from the hips, a quicker, shorter stride (16 fps, the pace held at the
  shared one) with the knee driven high and the heel kicked up behind, a
  flight in each step and a bob never softer than the shared run's, the head steady and looking
  ahead; no arm pump, the bow held two-handed low in front at the ready (the left fist on the grip
  before the belly, the right hand on the braced string, no draw, no arrow), about 45° off
  vertical, its upper limb forward and up under the crown, its lower limb back and down outside the
  left leg. Attacking no longer moves her (the pin), so her sheets, and her looks', carry no
  `walk_attack` and no `backpedal_attack`: she plays `attack`, turned to her aim, moving or not.
  The mercenary is the second: he runs the archer's sprint (the same lean, legs and 16 fps), his
  free arm pumping as the shared run's does, the sword arm swung back behind the trunk, nearly
  straight, the hand at the hip, the curved blade trailing low behind him with its point and its
  edge down, never on the ground (its lowest point at least 0.06 H up), swaying a little with the
  stride. His sheets, and his looks', carry no `walk_attack` and no `backpedal_attack`, and keep
  the `parry`: he plays `attack`, turned to his aim, moving or not (FS-JS7C8 § Change: The
  mercenary's sprint and trailing sword). The wizard is the third: she runs with the sprint's
  lean and its 16 fps cadence on her own legs (the shared fast run's stride shortened 12%, the
  knee no higher than the shared run's, so it never comes through her gown), her sceptre or focus
  carried as before, its arm a little further out and the wrist held back under the lean. Her cast
  points the staff, or a look's focus, straight along the aim like a spell being cast, the arm
  reached out all but straight at chest-to-shoulder height, never over her head. Her sheets, and
  her looks', carry no `walk_attack` and no `backpedal_attack`: she plays the standing cast,
  turned to her aim, moving or not (FS-JS7C8 § Change: The wizard's sprint and pointed cast). The
  knight is the last: he runs with the sprint's lean and its 16 fps cadence on his own legs (the
  shared fast run's stride shortened 16%, the knee no higher than the shared run's, so his calf
  never folds up out through the hauberk's back), his blade carried raised as before, the wrist
  held back under the lean, the shield up before his chest; the Berserker's two axes are carried
  as before. His sheets, and his looks', carry no `walk_attack` and no `backpedal_attack`: he
  plays `attack` (the Berserker `attack` or `attack_offhand` by hand), turned to his aim, moving
  or not (FS-JS7C8 § Change: The knight's sprint, and the attack-on-the-move clips retired).
  *(Amended with FS-JS7C8, owner change 2026-11-23.)* A class's attack moves the whole body: a wind-up opposite the
  strike with the weight back, the pelvis turning in before the chest and the arm, the weapon on a
  curve, fastest through the strike and eased at its ends, the weight onto the front foot, a
  follow-through and a recover, still 7 keys at 12 fps with the strike at key 3. A slash is a
  full diagonal from above the right shoulder to below the left hip; the knight cuts compact
  behind a shield kept up before his chest, the mercenary wide, a drawing cut with his free hand
  thrown out against it; the wizard thrusts her sceptre from the shoulder with her free hand
  opening (FS-2325V § Change: The class attacks move with weight and cut deep), and at the strike
  points it along the aim (FS-JS7C8 § Change: The wizard's sprint and pointed cast).
  A dual-wielder's off-hand attack (`attack_offhand`, the Berserker first) is baked from the attack's upper-body keys
  mirrored left for right, over the same legs, lit by the bake, with the same keys, fps and
  strike key; never a sprite flipped at runtime, which puts the baked key light on the wrong
  side. *(Amended at the owner's pick, 2026-11-21, FS-1J1CB.)* Folk and
  creatures keep idle and walk.
  Creature variants change proportions and add bones (tail, jaw, hunch), or lay the spine
  horizontal on four legs.
- **Player:** cloaked/armored figure with a lantern or torch; strong silhouette. The
  class reads at a glance: knight, archer, wizard, mercenary.
- **Knight:** the old guard of the barrow-watch, armoured in mail, never plate. A conical nasal
  helm sits over a mail coif, the face bare behind the nasal. A long mail hauberk falls to the
  knee, open at the front for the saddle, over mail chausses and plain boots, and a heavy oxblood
  cloak hangs to the calf. He carries a longsword and a tall kite shield painted per pale in bone
  and oxblood, with an iron boss. Worn and functional kit, never bright fantasy plate. *(Amended
  at the owner's pick, 2026-11-04.)* The mail and the conical nasal helm are the warrior's, and
  the mail is the Guardian's body too: the Guardian's head is a flat-topped great helm over the
  coif, he wears a bone surcoat with the house cross over the hauberk, and his kite shield is a
  little larger, the cross laid counterchanged over its per-pale field. The Berserker goes
  unhelmed with the coif pushed down round his neck, carries a bearded axe in each hand with the
  cutting edge forward and down, and has no shield and no longsword. *(Amended at the owner's
  pick, 2026-11-21, FS-1J1CB.)* The Guardian carries a flanged mace, not the longsword, and a
  shield about 1.3x the knight's; the Berserker's axes are long-hafted, about 1.3x the old, with
  grips wrapped in cord to a pommel knob. *(Amended at the owner's charter, 2026-11-22, FS-1J1CB
  §Change: Looks v2.)*
- **Archer:** a ranger in Nightwood: cowl, capelet and cloak in a green dyed so deep it is
  nearly black, held just above black so the back still reads in a dark room, over muted buff
  leather that carries the figure. A deep cowl, closed over the crown, hides most of the
  face in shadow down to the mouth. Its crown draws back into one long, full point that droops
  like real cloth, never a split hood or a sharp spike. A capelet sits under the cowl and a
  ragged cloak hangs over the buff leather, with a quiver strapped over it on the back, near
  upright (about 17° off the spine), its fletching over the right shoulder. *(Amended at the owner's
  pick, 2026-11-04.)* The cowl and the Nightwood green are the archer's and the Shadow Ranger's,
  whose green is dyed through to a cold soot-black and lifted toward slate (or its edges rimmed)
  so the back still reads. The Hunter wears no hood and no green: a wolf pelt and laced hide over
  the buff, the cloak in undyed grey-brown wool, the face and hair showing. *(Amended at the
  owner's pick, 2026-11-21, FS-1J1CB.)* The Hunter carries a heavy recurve, shorter than the
  longbow, and a skinning knife on her belt, her cloak cut short to a hunting cape over the hips.
  The Shadow Ranger carries a slim blackened longbow at the longbow's length, and her quiver is
  hooded: its fletching shows only as a dark edge under the hood, the one exception to "its
  fletching over the right shoulder". Each look's bow keeps the live string and the draw.
  *(Amended at the owner's charter, 2026-11-22, FS-1J1CB §Change: Looks v2.)*
- **Mage:** a woman by default, a raven-haired occultist: grim and scholarly, never glamour and
  never a pointed hat. She is narrower in the shoulder than the men, her gown cut in at a belted
  waist and opening from the hip, so she reads as a woman from the front. Her black hair falls
  from a centre parting in two long locks down either side of her face to the shoulders, and
  straight down her back over a low standing collar, with a cold sheen so it parts from the gown
  behind it. She wears a black
  gown with long trailing sleeves under a scapular in necrotic teal, clasped in brass down the
  chest. A short iron sceptre holds the glowing stone in its prongs, and a black tome hangs from
  her other hand. No hood, no hat, no staff: her long hair and collar keep her apart from the
  archer's cowl and the mercenary's tied-back hair and blade. *(Amended at the owner's pick, 2026-11-04 and 2026-11-05.)*
  A specialization's focus is its own, held and thrust as the sceptre is, its carry re-keyed in
  the look's own style. "No staff" has one exception: the Spellwarden's iron-shod warding staff,
  taller than her crown, with her tome hung on her hip. The Pyromancer's focus is a short brazier
  rod, about the sceptre's length; the wizard carries the sceptre, and neither she nor the
  Pyromancer carries a staff. The Spellwarden wears blackened iron over the gown. The
  Pyromancer's scapular is a scorched oxblood, not the teal, and her hem is singed short with
  embers in it. *(Amended at the owner's pick, 2026-11-21, FS-1J1CB, and at the owner's
  charter, 2026-11-22, FS-1J1CB §Change: Looks v2.)*
  The scorched oxblood is the house oxblood a little toward ember under grime, not near-black:
  her back on the black gown and raven hair falls under the dark-room floor below that.
  *(Amended in the Pyromancer's bake, 2026-11-22, FS-1J1CB R10.)*
- **Mercenary:** a lightly armoured, skilled swordsman built on strength. He is a fighter in the
  open, never a rogue or an assassin. He wears a quilted arming coat in faded madder, skirted to
  mid-thigh, with a madder sash, one blackened spaulder, a vambrace on the sword arm and tall
  boots. He goes bareheaded, his hair tied back and his beard trimmed, so the face and hair
  carry him. His sword is a long, slender, curved dueling blade with a knuckle-bow, used
  one-handed with no shield. He is broad in the shoulder and heavy in the arm: never the
  knight's long mail, helm and shield, never the archer's hood and cloak. *(Amended at the
  owner's pick, FS-MAMHR §H, 2026-10-31.)* The Duelist wears a robe wrapped closed across the
  chest in faded madder with a slate-black sash, and a slate-black half-cloak slung from the off
  shoulder in place of the left spaulder; a half-cloak is not the archer's hood and cloak. The
  Sellsword's madder is dyed a charcoal black, never pure black, under a buff-leather coat
  buckled in brass, with a spaulder on each shoulder. *(Amended at the owner's pick, 2026-11-21,
  FS-1J1CB.)* The knuckle-bowed dueling blade stays the base's. The Duelist carries a long-hilted
  curved single-edged blade with a plain round guard and a grip about two fists long, swung
  one-handed in the mercenary's cut; the Sellsword carries a broad falchion, a heavy wide blade
  swelling to a clipped point on a long grip, carried and swung in one hand. Each spec's scabbard
  is re-cut to its blade. *(Amended at the owner's charter, 2026-11-22, FS-1J1CB §Change: Looks
  v2.)*
- **Specializations:** a specialization re-dresses its class on the same rig, build, clips and
  scale, re-cutting its outline, its weapon and its detail, so a look reads as a different figure
  from its base and from its sibling in a black fill, and a level-20 character reads as what it
  became. The class still reads by its rig, build and motion and at least one class mark: the
  knight's mail, the archer's bow and cloak, the mage's gown, the mercenary's bare head and
  one-handed blade. *(Amended at the owner's charter, 2026-11-22, FS-1J1CB §Change: Looks v2.)*
  The eight looks:
  - **Guardian** (knight): a worn bone surcoat banded in oxblood at the hem, the house cross on
    the breast and the back, over the hauberk's bright, scoured mail; ailettes on both shoulders,
    bone boards with the cross edged in brass, so the shoulder line is square without plate; the
    flat-topped great helm in polished steel with a dark eye-slit over a row of brass rivets, a
    brass cross on the face, and an oxblood fan crest on a torse. A flanged mace in place of the
    longsword, and a kite shield about 1.3x the knight's, its cross counterchanged inside a brass
    border, brass studs round its rim and the boss, its guige slung behind; a studded sword belt;
    the cloak fuller, to the calf. He cuts the knight's compact cut, his shield carried a little
    higher and out so the mace passes before it. *(Amended at the owner's charter, 2026-11-22,
    FS-1J1CB §Change: Looks v2.)*
  - **Berserker** (knight): bareheaded with dark hair and a full beard braided below the chin in
    iron rings, the coif down to a mail mantle under a shaggy bear's pelt that stands past the
    shoulders; the arms bare, blood-dark cloth wound thick from wrist to elbow and a studded band
    round each upper arm; the mail gone to rust and filth; the cloak torn short to the hips and
    shredded into tatters toward the knee; cord bound round the shins. A heavy, long-hafted
    bearded axe in each hand, its grip wrapped in cord to an iron knob, edge forward and down, no
    shield; a wide cut with the free arm swung back, the hands taking turns. The mail on his body
    is his class mark; his bare arms are the one knight's arms not in mail. *(Amended at the
    owner's charter, 2026-11-22, FS-1J1CB §Change: Looks v2.)*
  - **Spellwarden** (mage): tall, broad and heavy in iron. The gown cut to a bell in an
    iron-grey wool under the teal scapular, its sleeves narrower than the wizard's; a high
    standing collar of blackened iron flaring up behind her head, lined in teal, its edge rolled
    and riveted; a riveted gorget and heavy four-lame spaulders; a low girdle studded in iron, the
    tome bound in iron bands and hung by two buckled straps on her left hip, so her left hand is
    free and opens in the cast. In her right hand an iron-shod warding staff taller than her
    crown, stood upright beside her: a dark ash haft bound in iron bands, a leather grip, an iron
    shoe, and at its head an iron cage of six bars closed over a pale stone lit low. A ward winks
    round her (*Auras*). *(Amended at the owner's charter, 2026-11-22, FS-1J1CB §Change: Looks
    v2.)*
  - **Pyromancer** (mage): lean, short and burnt. The gown sooted and singed off under the knee,
    torn ragged, with embers in its hem that move with the cloth, over tall scorched boots; the
    scapular in scorched oxblood; fitted sleeves under studded scorched-leather bracers, and one
    scorched leather spaulder on the torch arm; her hair drawn up off the neck into a high knot
    bound in an iron ring and crossed with iron pins. In her right hand a brazier rod, short and
    top-heavy, held up out from her side like a torch: a haft about the sceptre's length under an
    open iron fire cage about twice the old focus's width, coals in its dish and a tall upright
    tongue of flame. An iron oil flask hangs on her right hip. *(Amended at the owner's charter,
    2026-11-22, FS-1J1CB §Change: Looks v2.)*
  - **Hunter** (archer): bareheaded, broad at the shoulder and short-cloaked. A shaggy grey-brown
    wolf pelt standing past the shoulder points, open at the throat (closed up to the chin it
    read as a beard), its forepaws knotted on her breast and the wolf's head thrown back behind
    her neck; a laced hide jerkin bound at the hem; the cloak cut short to a ragged hunting cape
    over the hips in undyed grey-brown wool, the ranger's cloak cut off, so the quiver still rides
    over it; the face and loose brown hair tied at the nape, goose feathers in it; fur wrapped
    thick round the shins and cross-gartered in sinew; a long laced bracer on the bow arm. A heavy
    recurve in her left hand, shorter than the longbow: thick sinew-backed limbs, horn-capped tips
    curling away from her, a rawhide grip. A skinning knife in its sheath rides the belt across
    her front, clear of the bow hand; high goose fletching over the right shoulder on a baldric.
    Matte and warm: hide, fur and rawhide, grimed. *(Amended at the owner's charter, 2026-11-22,
    FS-1J1CB §Change: Looks v2.)*
  - **Shadow Ranger** (archer): the Nightwood green dyed to a cold soot-black, the buff leather
    a cold grey, lifted or rimmed until the back passes the dark-room floor. A gloom
    rises off the figure (*Auras*). The soot is lifted, not rimmed: the cowl, capelet and cloak
    are pitch most of the way to slate, the sleeves and hose a darker step of it, still black at
    a glance. Variant A's soot left her back a third under the floor. *(Amended in the Shadow
    Ranger's bake, 2026-11-22, FS-1J1CB R10.)* The cowl drawn deep, its point let out into a long
    liripipe hanging down her back; a dagged mantle standing past the shoulders, clasped in iron
    at the throat; the cloak let down near to the ankle, fuller behind and dagged at the hem; black
    bracers and belt riveted in iron, dark wraps cross-gartered round the shins. A slim blackened
    longbow at the longbow's length, iron-nocked, its string darker than the base's; the quiver
    hooded in slate leather on a black baldric, its fletching a dark edge under the hood. Sheen and
    iron against the Hunter's matte fur. Her longer cloak and mantle filled more of her back, so
    the soot is lifted again, near to slate. *(Amended at the owner's charter, 2026-11-22,
    FS-1J1CB §Change: Looks v2.)*
  - **Duelist** (mercenary): long and narrow at the top, a bell at the hem. A wrapped robe in
    faded madder, its V and collar bound in slate, deep bell sleeves banded in slate at the mouth,
    the skirt let down near to the ankle, open at the front and flared wide at the hem (v1's
    side splits swung out as loose flaps once the hem was this wide); a slate-black sash wound
    twice; the slate-black half-cloak from the off shoulder on cloak bones, let down past the hip
    and tied across the chest by a cord, hung wide of the arm and stopping at his side (carried
    round the front of the arm, the cut's free arm lifted it over his head like a wing). A cut
    and not a costume: no armour lacing, no topknot, no ornament. The long-hilted curved blade in
    his right hand, polished bright and ground at the edge, its round iron guard plain; its
    lacquered scabbard thrust through the sash at the left hip and slung back, swinging down as
    he falls. His run's wrist takes back less of the pump than the mercenary's, so the long hilt
    keeps off his forearm. The V shows the breeches' dark wool; the knee cop goes under the robe.
    Polished steel, lacquer and matte wool. *(Amended at the owner's charter, 2026-11-22, FS-1J1CB
    §Change: Looks v2.)*
  - **Sellsword** (mercenary): square and heavy, used hard. The arming coat dyed charcoal black,
    its skirts flared wide at mid-thigh; over it a sleeveless buff-leather coat closed with five
    brass buckles between rows of brass studs, its own tabbed skirts over the black, a band of
    black showing below them; a high buff collar; a big four-lame spaulder on each shoulder; flared
    buff gauntlet cuffs; a broad studded sword belt in place of the sash, the purse on it;
    bucket-topped boots; a rolled bedroll strapped across his back; his hair cropped and his beard
    grown full. The broad falchion in his right hand, dark forged iron ground bright at the edge,
    and its wide scabbard slung on the left hip. Pitted iron, oiled leather and dull brass against
    the Duelist's polish. *(Amended at the owner's charter, 2026-11-22, FS-1J1CB §Change: Looks
    v2.)*

  Every look keeps the faces rule, passes the leg and cloak guards on every clip, and is
  approved on a contact sheet beside its base class before it ships. If a later contact-sheet
  round changes a look, the bake slice that changed it updates its line here. *(Amended at the
  owner's pick, 2026-11-21, FS-1J1CB.)*
- **Faces:** every human wears one shared face: the same eyes, nose and mouth on the knight,
  archer, wizard, mercenary and every hub resident and NPC, men and women alike. A character is
  told by hair, beard, jaw, figure and gear, never by a face of its own. The head is one smooth
  surface with the upper face pressed flat like the lower, so no brow mass puffs out over the
  eyes. The features are painted on a shell over the face, never sculpted: almond eyes with
  whites and a dark iris, deep-set under a shaded brow, two soft nostrils, the mouth a lip tint
  with a dark parting; the nose is the one modelled feature. The brows are painted on their own
  layer in the character's hair tone darkened, so a flax-haired resident never wears raven
  brows (a character with no hair showing takes the dark hair tone). A human's eyes are never
  emissive: they take the scene's light like the rest of the face, and glowing eyes stay the
  hostile channel. A new human character is built on `head()` and given `face()`
  (`tools/bake/page/characters/anatomy.js`, `face.js`). *(Amended at the owner's pick,
  2026-11-08.)* Player races keep it: the Human, Orc and Dusk Elf player wears the one shared
  face, and a race is told by its ears, tusks, hair and skin shade. The Erfanthan is the one
  second drawing: the shared face with its iris a muted oxblood (`face.js` `faceMaterial({ iris
  })`), and nothing else changed. That iris is lit like the rest of the face, never emissive and
  never marker material, so the light-map dims it like any face, and at game scale it stays darker
  and duller than a hostile's ember-red glow: an Erfanthan never reads as a hostile, and glowing
  eyes stay the hostile channel. *(Amended at the owner's pick, 2026-11-29, FS-4X983.)*
- **Enemies:** barrow/undead themes — skeletons, wraiths, revenants — for fodder and brutes;
  a boss may also be an infernal demon the Spire summons. In field worlds only, fodder and
  brutes may also be living animals (the boar first) under the field-wildlife clause, or living
  hostile humans (outlaws: bandits first) under the outlaw clause. Dark palette; **glowing eyes as
  the readable accent**, but for an outlaw, who reads by a blood-red cloth accent and the hostile
  plate instead. Full rules under *Enemy design language* below. *(Outlaws amended at the owner's
  approval of FS-W7RM2, 2026-12-06.)*
- **Hub folk and menus use the same cast.** Villagers, function NPCs, and every character shown
  in a menu (the roster, character creation) come from baked sheets on the same
  rig as the players, never from a separate illustration or the old pixel generators. What a
  player picks in a menu is exactly what walks in the world.
- **The owner approves a contact sheet** (every class and creature x 8 directions x each
  animation, at game scale) before scenes switch to character sheets.
- **Legs stay inside the garment.** A tunic's skirts, a hauberk, a coat's skirts or a robe is
  built with `skirt` over legs built with `legs` (`tools/bake/page/characters/anatomy.js`), and
  the legs are built under it: `legs(rig, mat, { under })` with the garment's own `skirt`
  options, which draws the thighs in where the garment covers them (a thigh is wider at the hip
  than a fitted tunic's top: without it they showed as dark wedges at both sides of the waist on
  all four classes, through the mage's robe too). One clearance serves every class
  (`UNDER_CLEAR`, FS-3V7GC): never give one class its own. At rest and in every clip except the death, no
  leg may lie more than one baked px outside the cloth over it, from the garment's waistband to
  its hem, a belt or sash over the waistband counting as cover: 1 px at 1x, two thirds of a px at
  1.5x, half a px at 2x (1x
  px measured in model space, an upper bound on the screen), measured through the cloth where it
  hangs: a leg under a hem that a stride or a heel kick has tilted is under it, and a heel below a
  lifted hem shows beneath it, not through it, and a leg on the outside of a bend in the cloth (a
  robe's front swung over the knee) is measured on the ring at the bend (FS-HF0WW § Change: The
  guard measures a leg through the cloth). A panel worn over a garment (the mage's scapular over
  her gown) is cut on that garment's rig with `skirt({ over })`, so the two move as one cloth;
  never skin two layers apart, or the one that follows the legs further comes out through the
  other in a run. A figure whose pelvis no garment covers (the quartermaster in shirt, breeches
  and a front apron) wears the seat of its breeches, a closed `skirt` in the breeches' cloth from
  just over the belt to under the crotch, its thighs drawn in under it: the torso and the two leg
  tubes crossing bare at the hips showed the thigh roots through the shirt and the shirt's pale
  bottom between them (FS-HF0WW § Change: The folk's legs stay under their clothes, R47). The
  bake checks every pose and
  fails the sheet that breaks this, naming the clip and frame (`characters/clearance.js`). Never
  give a new garment `mirrored`: that is the old weighting, which skinned each half of the skirt
  to the opposite thigh, kept only for the legacy sheets on the guard's `MIRRORED_LEGACY` list
  (the bake fails any other). All four classes walked through their tunics and robes at 1x
  without anyone seeing it until the archer was baked at 2x, so review the walk frames, not
  only the idle.
- **The dark-room floor.** No figure's back reads darker than the darkest approved class's
  back: the mean luminance of the opaque pixels of a sheet's back-facing (`n`) idle frame is no
  lower than the darkest of the four class sheets' own, measured the same way and checked by a
  bake test against the baked sheets. It puts a number on the archer's "just above black": a
  dark dye (the Shadow Ranger's soot) is lifted or rimmed until it
  holds. *(Amended at the owner's pick, 2026-11-21, FS-1J1CB.)*


### Enemy design language

Every hostile is built to be told apart from a player in one glance, even at the canvas edge in
the run's dark ambient. These rules apply to every creature added from now on, and the ghoul and
troll already baked are the reference pair.

- **Undead and barrow-born only, for fodder and brutes.** Skeletons, ghouls, wraiths, revenants,
  barrow-trolls, grave-hounds. Things that were buried, or that live where the buried are. No
  demons below boss tier, no sci-fi, no cartoon monsters. This is the Spire's rule and it holds
  unchanged for every run; field worlds carry the one exception below.
- **Boss-tier exception: infernal beings the Spire summons.** A demon may appear, but only as a
  boss. It reads as something the Spire's power has called up from beyond the barrow dead, and it
  is never licence for demon fodder or demon brutes. *(Amended at the owner's request,
  2026-10-08.)*
- **Green-hide clause (bosses only).** A dark, desaturated hide green (bog or lich green, mixed
  from `BARROW` toward charcoal and barrow-deep, never the `arcane` token as-is and never brighter
  or more saturated than it) is allowed as a boss's body material. Emissives stay ember red.
  Green is never an emissive and never a marker colour on a hostile, because arcane green means
  *safe*. *(Amended at the owner's request, 2026-10-08.)*
- **Blood-hide clause (bosses only).** A dark, desaturated oxblood hide (a blood or flayed red,
  mixed from `BARROW` `oxblood` toward `charcoal` and `umber`, never the `oxblood` token as-is and
  never brighter or more saturated than it) is allowed as a boss's body material. It is kept
  apart from a player's heraldic red by value and hue: the knight's cloak and shield take
  `oxblood` as-is, a cloth red beside bone, while the blood hide is always darker than that and
  pulled toward brown-black, so the two never sit at the same value and a boss is never read as
  a player in red. Only a boss may wear it, and a body red is never a marker colour on a
  hostile. Emissives stay ember red and must still read against the hide: the hide is held dark
  enough that the eyes and the claw's flame lift off it by value, not by a brighter red.
  *(Amended at the owner's approval of FS-VHGE7, 2026-11-08.)*
- **Field-wildlife clause (field worlds only).** In a field world, fodder and brutes may be
  living animals: the boar first. They are beasts of the country outside the Spire, never
  cartoon animals and never pets. Their materials are natural hide, bristle, tusk and horn, taken
  from the warm, desaturated end of `BARROW` (barrowBrown, barrowDeep, umber, charcoal for hide
  and bristle; the bone mix of vellum and vellumDark for tusk and horn). Never bright, and never
  amber, which means *interactable*. A living animal never appears in a run.
  *(Amended at the owner's approval of FS-X2F2H, 2026-10-29.)*
- **Quadruped rig variant (field wildlife).** A creature variant of the shared rig may be a
  quadruped: a horizontal spine, four legs, and head and tail chains. It is still authored in
  code in the bake tool (ADR-0021), still baked in 8 directions with idle, walk, attack and
  death, and still goes through the same contact-sheet approval. Four legs break the human line
  by build; the 1x colourless outline test below still applies.
  *(Amended at the owner's approval of FS-X2F2H, 2026-10-29.)*
- **Outlaw clause (field worlds only).** Where this clause and a rule below disagree, this clause
  holds for outlaws, and only for them.
  - In a field world, fodder and brutes may be **living hostile humans** (outlaws: bandits
    first). They are never in a run under this clause. *(Amended at the owner's approval of
    FS-W7RM2, 2026-12-06.)*
  - They wear **the shared human face** (the faces rule above) and its eyes are **never
    emissive**: a living human has no glowing eyes. *(Amended at the owner's approval of
    FS-W7RM2, 2026-12-06.)*
  - Hostility reads by **a blood-red cloth accent** (a sash, hood or bandana) and **the hostile
    nameplate and HP bar**, which in a field always show over a hostile. The red is a cloth dyed
    dark: mixed from `oxblood` toward `umber` and `charcoal`, always darker than a player's
    heraldic `oxblood`, so an outlaw is never read as a player in red. It is the one red an
    outlaw wears. *(Amended at the owner's approval of FS-W7RM2, 2026-12-06.)*
  - **The silhouette rule is relaxed for outlaws only:** they stand upright as humans do, and the
    1x colourless test is replaced by the accent-plus-plate test. Each still breaks the player
    line by gear: a hood, a scarf over the face, a helm, a weapon held ready. *(Amended at the
    owner's approval of FS-W7RM2, 2026-12-06.)*
  - **Materials** are worn leather, wool, hide and rusted iron from the warm, desaturated end of
    `BARROW`; never clean metal, never bright, never amber. *(Amended at the owner's approval of
    FS-W7RM2, 2026-12-06.)*
  - **Deaths** stay restrained: an outlaw falls and goes still, no blood and no gore, as a living
    animal does. *(Amended at the owner's approval of FS-W7RM2, 2026-12-06.)*
- **Silhouette breaks the human line.** A player stands upright and symmetrical. A hostile never
  does: it is hunched, too thin, too long in the arm, asymmetric (one arm heavier, a broken
  jaw), or wears rags that trail. Test at 1x: with the colour removed, the outline alone must say
  "not a player".
- **Size is a threat tier.** Fodder is 0.85–1.0x player height. A brute is 1.3–1.5x and wider.
  A boss is at least 1.8x. The tier reads before any name plate does.
  A quadruped is measured against the player by body length along the shoulder line, not by
  standing height, and takes the same multiples. Quadruped fodder stays shorter in body length
  than a player is tall, so it reads smaller than a player; its shoulder sits well below the
  player's. *(Amended at the owner's approval of FS-X2F2H, 2026-10-29.)*
- **Materials are grave materials.** Bone, grave-rot skin, bog hide, rust, rotted linen, rag,
  corroded bronze. Take colours from the cold, desaturated end of `BARROW` (charcoal, slate,
  necrotic, barrowBrown, bone). Never bright, never clean metal, never a player's heraldic red.
  The one red a hostile may wear is a boss's hide under the blood-hide clause above, which is
  shaded off a player's red by rule. *(Amended at the owner's approval of FS-VHGE7, 2026-11-08.)*
  Field wildlife takes its own natural materials under the field-wildlife clause above.
- **Eyes are the accent, and they are in the hostile channel.** Glowing eyes use an ember red
  from the oxblood family (the *damage / hostile* channel above). Never amber, which means
  *interactable*, and never arcane green, which means *safe*. Eyes are the one emissive part of a
  hostile. They are marker material (FS-2325V §C.9): drawn above the light-map, so darkness never
  dims them. This holds for field wildlife too: a boar's eyes are the same ember red, its one
  emissive, so a boar in daylight still reads hostile and never reads as livestock.
  *(Field wildlife amended at the owner's approval of FS-X2F2H, 2026-10-29.)*
- **A hostile's attack effect is in the hostile channel too.** The demons' fire claw draws a
  flame trail along the swipe and one brief flash of light, and both are hostile effects from the
  ember family: `ember` and the same ember red the eyes use, from the baked ember and fire
  textures. No new emissive colour, never amber, which means *interactable*, and never arcane
  green. The flame is an effect of the strike, not part of the body, so the eyes stay the body's
  one emissive part. *(Amended at the owner's approval of FS-VHGE7, 2026-11-08.)*
- **Motion tells intent.** Fodder moves jerkily and low. Brutes move heavily and slowly. Every
  attack has a readable wind-up, a pull-back or a raised arm, held long enough to see before it
  lands. An attack that cannot be read before it hits is unfair, not scary. The one exception is
  a boss demon's fire claw: a quick swipe with no wind-up, read by its flame trail and flash as
  it lands, while the demon's heavy slam keeps its roaring wind-up. *(Amended at the owner's
  approval of FS-VHGE7, 2026-11-08.)*
- **Deaths are final and distinct from a player's fall.** Undead collapse: bones scatter, a
  wraith unravels, a brute topples with weight. No gore and no blood spray. The barrow keeps its
  dead quietly. A living animal falls onto its side and goes still, with the same restraint.
- **Same pipeline as everyone.** Built on the shared rig in the bake tool (ADR-0021), with 8
  directions and idle, walk, attack and death, on the same contact-sheet approval as players.

---

## Lighting

**With art (FS-2325V §C, live in hub and run):**

- **Shading is baked into the sprites first**, then a **light-map** lights the scene: a
  camera-fixed multiply layer filled with the world's ambient, with additive radial pools for
  each light source in view (torch sconce, brazier, lit window, lamp post, the player's own
  torch). Sources flicker on their own clocks.
- **Ambient is fixed per world:** warm dusk in the hub, dark barrow in a run, and daylight in a
  daylit field world (from a cozy meadow's warmth to an overcast wood's gloom, fixed per field).
  A daylit field keeps the light-map and the vignette; its light sources simply pool less
  against a brighter ambient. *(Daylit fields amended at the owner's approval of FS-X2F2H,
  2026-10-29.)*
- The static vignette stays, above the light-map and below the HUD.
- Flame halos draw just above the light-map, so a flame reads as the source of its own pool. A
  flame under a roof lights the ground around it but shows no halo until the roof is off.

**Before art (superseded):** the overlay was the whole of the lighting, and it was two things.
The player's pool is now a light source on the light-map; the vignette is unchanged.

- A **static vignette** darkens the canvas edges. This does the atmospheric work — the world
  pressing in around the light.
- A **warm pool centred on the player**, moving with them. This is the part that makes the scene
  read as *carrying a torch* rather than merely as a dark screen. A vignette alone gives darkness
  with no source; the pool is what implies one.
- **Built once, depth-sorted above the world, repositioned per tick — never rebuilt.** The scene
  redraws from a full-state broadcast every tick, and the overlay's shape never changes. Only its
  position does. The light-map follows the same rule.

### The readability floor

**The vignette may never make an entity at the canvas edge unreadable.** Enemies whose intended
accent is *glowing eyes against dark* are the case that tests this, and the case most likely to
fail — their whole design is low contrast against a dark ground, and the vignette is darkest
exactly where a player first sees something enter the frame.

**If atmosphere and readability conflict, the vignette yields.** Reduce its strength or its reach.
An unreadable hostile is a bug; a slightly less moody screen is not.

**Markers carry readability, above the lighting** (FS-2325V §C.9). Hostile markers — the rival
name plate and HP bar (its look under "UI Chrome → Health bars"), and a creature's glowing eyes once creatures render — draw above the
light-map and the vignette (and below the HUD), so darkness never dims them. Each keeps **at
least 3:1** contrast against the darkest lit ground at the canvas edge: ambient × the baked
ground's mean colour × the vignette there (`src/render/markers/`, tested against a fixed 3:1).
Marker colours are palette tokens like any other.

**The world may stay dark.** Ambient is never lifted for readability: the hub keeps its warm
dusk and the run its dark barrow. Lifting cannot work anyway — any multiply darkening lowers
contrast, and against the baked ground even full light under the vignette reaches only about
1.8:1. Ultima Online solves it the same way, with overlays that ignore lighting. One exception,
and it is a look, not a lift for readability: on a fog floor the ambient is the run's own while the
fog stands, the fog carrying the dark, and the markers keep their 3:1 above it; floors without fog
keep the tower's dark, never lifted (FS-SRA9J §Change: Lighter fog and lit regions, ADR-0090).

**Daylit fields keep the floor.** A daylit field's daylight is that field's look, not a lift for
readability. The floor holds there unchanged: markers draw above the light-map and keep at least
3:1, carried by the field outline below, and the gameplay accent channels mean
what they mean in every other world. *(Amended at the owner's approval of FS-X2F2H, 2026-10-29.)*

**In a field world the outline is the mechanism.** A daylit field's ground is not held dark for
the floor: every marker there (names, plates, a gate's name) wears a dark charcoal outline, and
each ink keeps at least 3:1 against that outline, so it reads on any ground however bright the
field's daylight (`FIELD_MARKER_OUTLINE` in `src/render/markers/`, tested for every field's look).
Field worlds only: the hub's and the Spire's markers stay as they are, measured against their lit
edge ground. *(Amended at the owner's approval of FS-X2F2H, 2026-10-30.)*

---

## Shimmers

A **shimmer** is a one-shot glitter over a character's body, played the moment an effect lands
on them. It is a base (the motion) plus a look (three palette tokens: the glint, its hot centre,
and the light it casts). *(Added at the owner's approval of FS-KZC92, 2026-11-03.)*

- **The source picks the base.** A **granted** shimmer (glints winking over the body) is played
  when no player is the source: a potion, a scroll, a shrine, a world or NPC buff. An **invoked**
  shimmer (a spiral winding up the body) is played when a player is: an ally's buff, a
  self-buff, a charge-up. A player's own magic reads apart from what the world hands them.
- **One-shot, about a second or less.** A shimmer is gone within 1200 ms, never longer. It marks
  the moment the effect landed. It is not a lasting buff display, which is a separate design.
- **Its colour is what it restores.** A shimmer's look follows the "Restoring a resource" row
  above: the heal look is `oxbloodText` glints, `vellum` centres and an `oxblood` light. A look
  is three `BARROW` tokens and no other colour.
- **Stacked shimmers each play on their own.** Two landing together both play in full,
  overlapping. A new one never cuts short or restarts an earlier one.
- **The granted base never tints the body.** The hit's flash tints the figure oxblood; a heal
  that tinted it too would read as damage. The glitter is drawn around the figure, never on it.

**Item glitter** is not a shimmer. It is the quiet loop of small glints on a **Fabled** item's icon
while that icon is shown, and Fabled only: Runed has the still glow and no glints. It shares the
shimmer's glint and nothing else. *(FS-QE2QW, 2026-11-08.)*

- **A loop on an icon, not a one-shot on a body.** A shimmer marks a moment; item glitter marks
  what the item is. The 1200 ms cap governs Shimmers and not this loop.
- **Quiet by construction.** A small glint every 600-900 ms, at most 2 live on an icon, sized to
  the icon and confined to its square, each icon on its own random phase so a bag never pulses
  together. No light, no feet glow, no scatter over a body.
- **`rarityFabled` glints, `vellum` centres.** The pink-purple is Fabled's rarity colour, carried as
  rarity data as it is on the badge.
- **It gives way.** A faint icon has no glints, none wink while an icon fades in or out, and
  `prefers-reduced-motion` drops the glints and keeps the still glow.

### Auras

An **aura** is a quiet loop of particles over one body, on for as long as that body is drawn
alive with the specialization that owns it. It is not a shimmer: a shimmer marks a moment, an
aura marks what the body became, so the 1200 ms cap and "not a lasting buff display" do not
govern it. It is built on the shimmer's glint drawing and the baked glint and mote, never a new
baked texture. *(Added at the owner's pick, 2026-11-21, FS-1J1CB.)*

- **The ward** (the Spellwarden): `necrotic` glints with `vellum` centres winking slowly on a
  faint shell round the figure, an ellipse a little wider than the shoulders from the shins to
  just over the crown, so they trace a shield rather than scatter over the body. Dimmer than the
  heal: about half its alpha at most, a wink every 400 to 700 ms, at most 6 alive.
- **The gloom** (the Shadow Ranger): motes in `umbra` with no hot centre and no glow, rising a
  little off the figure and sinking back as they fade, never bright, at most 8 alive. It reads by
  hue, as the Shadow Shot does.
- **No light, under the light-map.** An aura casts no light and no feet glow, and is drawn in
  the world under the light-map, so a dark room dims it as it dims the body. It sorts with the
  body, part in front and part behind.
- **Cheap enough for every body.** At most the counts above alive, from a pool built once per
  body, with no per-frame allocation and no yoyo tween.
- **It follows the body.** It moves with the body's feet, hides when the body is hidden, stops
  through the death clip and while the body is dead, and starts again when it is alive and drawn.
- **Reduced motion.** Under `prefers-reduced-motion` an aura keeps a few still glints at a lower
  alpha and drops the winking and the drift.
- **Shimmers still play over it.** A heal shimmer on a Spellwarden plays in full; neither cuts
  the other short.

---

## Typography — push fully medieval

**The canvas uses the same two faces as Part II: Pirata One for display, EB Garamond for
everything else.** One client, one voice — and the canvas has no CSS, so it names them through a
single font constant of its own rather than a custom property.

- **Display:** **Pirata One** (blackletter). Chosen over UnifrakturMaguntia deliberately:
  authentic Fraktur is markedly harder to read, and legibility is the real risk with blackletter.
- **HUD / functional / body text:** **EB Garamond**. The readable workhorse — HUD text is read
  under pressure, and atmosphere must never cost a player information they need in a fight.
- **Drop clean Roman serifs (e.g. Cinzel) as the primary** — too modern/classical for the target.
  Keep one legible fallback in the stack.

### No bitmap font

The canvas has no pixel art, so it has no pixel/bitmap font. Pirata One and EB Garamond are the
final faces for the canvas, not a stand-in awaiting one, beside the notice hand on the board's notices
alone ("The notice hand").

### The blackletter bound

**Blackletter is permitted only at ≥28px, and only on these canvas surfaces:**

- the **main-menu title**
- the **end-of-run overlay heading**

**Nothing else.** HUD, labels, counters, tooltips, buttons, item names and prompts all use the
body serif. That leaves very little of the canvas eligible, which is intended — blackletter is
hard to read small, and every remaining surface is text a player reads while under pressure.

Where the bound and the message conflict — an end-of-run heading long enough to need shrinking —
**the message wins** and the heading takes the body serif.

### The notice hand

A notice on the town's notice board is a sheet a person wrote and pinned up, so its words are **written,
not printed**: they take the **notice hand**, **Fondamento** (Astigmatic, SIL Open Font License 1.1,
loaded by `next/font/google` into `--font-notice`, read on the canvas as `CANVAS_FONT.notice`), a
broad-nib book hand of the kind a clerk would letter a notice in.

- **Only on the board's notices**: a notice's name and its summary (`src/ui/noticeHand.ts`). Everything
  else stays in the body serif, **the details pane included**: it is the interface's reading of the
  notice, with its objectives, rewards and time left read at a glance, not the sheet on the wood. The
  fence holds it there (`.eslintrc.js`, `NOTICE_HAND`; `lint-fixtures/notice-hand.ts`).
- **Never under 12 px** (`NOTICE_HAND_MIN_PX`): the name at 17 px, stepped down to 12 px to fit and then
  cut with an ellipsis; the summary at 14 px.
- **Ink, not type.** Each line its own slight tilt, drift and strength of ink (never under 0.94), the ink
  bled a hair into the paper and thinned where the paper's grain stands proud through it; the name in its
  rarity's ink over a fine dark edge. The contrast floor is measured at the ink's least strength on the
  darkest paper under the words.
- The canvas draws only once the face has come (`canvasFontReady`), and writes the notices again when it
  does; until then the stack's Georgia stands in.

*(Owner, 2026-12-12: 「字體可以符合古代一點 像是寫在紙上的質感 現在就像印在上面的」.)*

---

## UI Chrome (align to the pre-rendered world)

- **The canvas menus wear Bone & Soot**, the web UI's look until 2026-11-21, kept as their own
  when the web moved to Barrow Vellum ([ADR-0087](../../docs/adr/0087-the-web-ui-palette-is-barrow-vellum-and-the-canvas-menus-keep-bone-and-soot.md)). The loading screen, the main menu and character creation
  (`src/ui/menuChrome.ts`) are the gate into the game: soot ground with dust and a vignette, grey-stone panels with a 1px
  iron hairline and a carved edge, bone-grey text, iron section titles, ash grey for cancel and
  subtitles, and bone as the one torch per view (the primary button, the page title, the active
  selection). The primary button is a bone fill with soot text, a bright-bone inset hairline and
  a soft bone glow; secondary buttons are iron-outlined stone. The main-menu title is the site's
  hero h1, word for word (`THE AGE OF BARROWSPIRE`), in blackletter with the Atmosphere
  treatment: a bone gradient fill, a soft bone glow, a hard dark foot shadow, and a pool of bone
  light behind it. It has no tagline under it. Phaser still never reads the DOM's UI table
  (ADR-0025): the values come from the `menu*` entries of `BARROW` / `BARROW_HEX`, through
  `palette.menu`. They no longer mirror `globals.css` `:root` (ADR-0087). The figures' plinths are
  slate stone with iron rims under a bone pool. **What stays on the game palette:** the baked
  figures themselves, the HUD pieces a menu reuses (the roster's XP bar, the HP/MP stat colours,
  the item tip), and everything past the menus: hub, run, HUD and overlays.
- **Panels in the world (HUD, popups over the hub and the run):** dark vellum and carved-stone
  panels with 1px brass borders, in the palette above. Smooth fills and soft edges match the
  linearly filtered world; no pixel-grid frames.
- **World-object UI can be baked art.** The container view has one face per container kind
  (FS-1D6BX): a chest opens into the **coffer**, a plain open box seen from the front and a little
  above, with the items inside; a sack opens into the **satchel**, a leather satchel whose flap
  lifts and whose item icons drop in (FS-2325V §D); a slain monster's drop pile opens into the
  **bone heap**, the items lying on top. Only the satchel animates; the coffer and the bone heap
  pop in. Every face keeps the satchel's footprint and item slots. Item icons are baked, with a
  generic fallback.
- **Gear icons step up by item level.** Every weapon type, armour slot and ring is baked in four
  tiers, picked by the item's level and never rolled: **1-9** plain iron, leather and wood, the
  simplest form of the piece; **10-19** kept steel, brushed and use-scratched, with brass fittings
  and waxed oxblood leather; **20-24** blackened steel with gilt trim, and the piece grows a part
  (cheek plates, pauldrons, a spike); **25 and up** polished masterwork in gold with a garnet set
  in it. Each tier changes the silhouette as well as the finish, so the step reads at 1x. Real,
  worn materials, never toy-bright; no tier glows, because a glow behind an icon is the rarity's.
  Potions and the other plain items keep one icon. (`tools/bake/page/models/gear.js`,
  `gearTier` in `src/render/art/itemIcons.ts`.)
- **Potion sizes share the one health potion icon.** Lesser, Greater, Superior and Grand are the
  baked `potion_health` bottle drawn smaller to larger and multiplied by a tint (alpha kept), on
  the canvas and in the DOM alike: Lesser untinted, then each larger size in its own tint,
  Greater salmon, Superior violet, Grand gold. No size glows or takes a rarity colour. The looks
  live in `src/render/art/potionLooks.ts`, the tints in `POTION_TINT` (`src/utils/theme.ts`).
  *(FS-P9G8R §Change: Potion sizes S18.)*
- **Item marks in the gear and bag overlay.** A held item's rarity shows as its **rarity edge**,
  a thin bar down the left side of its bag cell or worn slot. A Runed or Fabled item adds the
  **still glow**, a soft additive `fx_glow` in its rarity colour behind the icon (Fabled stronger,
  faint with a faint icon), and the **well outline**, a full rarity-colour stroke in place of the
  well's hairline, the edge still over it. The glow is every view's, the coffer, sack and bone heap
  and a letter's enclosures too; the outline is only where an icon sits in a well, and a letter's
  fades with its slot. *(Added by [FS-QE2QW](../../docs/specs/QE2QW-item-rarity-emphasis.md).)* The
  other marks sit beside these and never take a rarity colour. In a run, an **unsafe find** (picked up this run, lost if
  the player dies before escaping) gets a lifted-oxblood **inner edge** inside its well, clear of
  the rarity edge, and its tip adds "Found this run: lost if you die before you escape." in the
  same tone (`palette.unsafeFind`, the danger channel). Field worlds and the hub show no unsafe
  mark. In the hub, an item **still in a delve** is drawn faint, as a listed item is, and its tip
  says "Still in a delve." *(Added by FS-18Z5F §H, 2026-10-31.)* An item **on the Bazaar** (listed, or
  its sale settling) is drawn faint too, and carries the **listed mark**: a small filled
  triangle in its well's top-right corner, drawn in code over the faint icon, in the danger
  channel (`palette.listed`, the same lifted oxblood as the unsafe edge). Its tip adds "Listed on
  the Bazaar." or "Sale settling…" in that tone. *(Added by
  [FS-GTNP8](../../docs/specs/GTNP8-listed-items-marked-in-the-gear-overlay.md), 2026-11-06.)*
- **The canvas item tip.** An item's name may take its **rarity colour at every tier**, always
  with the rarity badge, so colour is never alone; an item with no rarity keeps the HUD's text
  colour. Normal, Uncommon and Rare tips keep the calm frame: the faint brass hairline and a
  3 px rarity edge down the left. The **top two tiers**, Runed and Fabled, take a full border in
  the rarity colour in place of the hairline, a wider left edge and a faint outer halo, Fabled
  heavier than Runed. The halo falls outside the tip and never changes its size or layout. A
  rarity colour is **never a fill**. *(Added by
  [FS-QE2QW](../../docs/specs/QE2QW-item-rarity-emphasis.md), 2026-11-08.)*
- **The board notice.** A notice on the town's notice board window (`src/ui/NoticeBoardPanel.ts`, its
  `drawNotice`) carries its quest's **rarity colour on four marks only**: its pin head, its wax seal, a thin
  border inset on the paper, and its name, which takes a dark ink stroke so every tier reads on every paper.
  The paper keeps its own tone and is **never filled** with a rarity colour; nor is the board. The colour is **never alone**: the details pane names the rarity in words beside it. A notice's
  state is not a rarity mark: its ready glow and "?" take the quest marks' amber (`palette.markerFunction`),
  its Taken and Done stamps the stamps' dried red (`palette.noticeBoard.stamp`). *(Added by
  [FS-S7HGK](../../docs/specs/S7HGK-notice-board-quests.md) §Change: The notice board window, W8, 2026-12-12.)*
  The board and the papers are **painted**, pixel by pixel at the render scale, into textures kept per size
  (`src/ui/noticeBoardArt.ts`, `noticeBoardTextures.ts`), fixed by the board's size and each quest's id. The
  board is **old, dark, coffee-brown wood**: five planks each its own shade, cathedral grain bent round knots,
  dark gaps between them, weathered grey patches, grime toward the rim, chipped edges, a corner or two broken
  off, a knot hole and worm holes; **hand-forged iron nails** with faceted heads, rust bled round and run down
  under them, and the empty rusted holes of nails drawn out. Each paper is **aged parchment that is not flat**:
  mottled and veined, foxed, a tide ring, burnt brown to its torn edges, wrinkled and creased in light and shade,
  one corner torn away and one curling up off the wood with its underside shown, its shadow deeper and farther
  where it lifts. The pin is a domed tack and the seal pressed wax, both in the rarity colour; the border is
  ruled into the paper in it. Its words are in the notice hand ("The notice hand"). The three paper hues
  (`palette.noticeBoard.paperPale`, `paperWarm`, `paperAshen`) hold one brightness band so no notice reads
  dimmer than another; under the words the paper's stain and shade are held light, so the summary's faded ink
  (`inkFaded`) at its least strength clears the body floor, 4.5:1, on the darkest of them. Only a done notice
  is faded; the chosen one is outlined in brass. *(Owner, 2026-12-12; the painted wood, nails, parchment and
  hand: owner, 2026-12-12, `docs/art/notice-board-window-parchment.png`.)*
- **Experience bar.** The player's own level and experience bar (`src/ui/ProgressHud.ts`, placed
  by `src/ui/xpBarLayout.ts`) runs along the bottom middle of the canvas, centred on it, between
  the chat window and the corner row and 16 px clear of each, its foot on their 16 px margin; it
  shrinks with a narrow view and is never hidden. It has **no panel**: a 5 px bright-brass bar
  (`palette.xpFill`) on its charcoal track (`palette.xpTrack`) in a brass rim, drawn by
  `drawXpBar`; a brass stud at each end, the chat window's corner stud (`palette.frame` r 2, a
  `palette.frameBright` highlight); and bare 12 px body-serif numerals in vellum (`hudText`) with
  a 2 px dark stroke (`markerStroke`), this level at the left and the next at the right, or "Cap"
  at the cap, each in a fixed slot so the bar never changes length with the level. No count on
  the HUD (the character sheet keeps it). Shown in the town, every field and every run, alive or
  dead; never on the menus. The level-up cue rises from just above its centre, or, where the ability
  bar stands over it, from 6 px over the bar's top.
  *(Added by [FS-77DVN](../../docs/specs/77DVN-xp-bar-along-the-bottom.md), 2026-11-14; the cue over
  the ability bar by [FS-Q18Q3](../../docs/specs/Q18Q3-ability-bar.md), 2026-11-21.)*
- **Resource bars (the reliquary bars).** The player's own Health and class resource bars at the top
  left of a run or a field (`src/ui/ResourceHud.ts`, the art in `src/ui/reliquaryBar.ts`), one 180 px
  column with the party frames. A carved stone plate (`hudPlate`, a lit top edge, a dark foot, a brass
  hairline and a brass stud at each corner) holds one row per bar. Each row is a **sunken channel** in a
  brass bezel lit along its top, with a brass finial at its far end, run out of an **emblem socket** at
  its left: a bevelled brass ring around a dark well holding the channel's glyph in its own colour, a
  blood drop for Health, a waning moon cradling a mote for Mana, twin rising chevrons for Stamina, a
  ribbed heater shield for Parry, a dot for a kind the client does not know. The bar's name is
  **engraved on the plate above its channel**, never over the liquid (vellum on a mid-tone fill is
  illegible under any outline): 11 px body-serif caps, letter-spaced, in `hudLabel` with a 1 px dark
  drop, "HEALTH", not "Health:". Health's channel is 12 px, a resource's 10, both on the socket's line.
  The channel fills like a vial, every tone from that channel's ramp (`palette.hudBarRamp`, built from
  its HUD colour and a darker anchor in its own family, so the hue still reads): the empty run in the
  channel's own dark, never black; the liquid lit at its top, darker at its foot, a bright meniscus at
  its edge, engraved quarter marks over it. **It lives:** a soft sheen walks along it; a loss drops at
  once and leaves the chip, the monster bars' `DamageChip` (held, then drained); a gain rises in over a
  moment under a pale glow. Each channel has one texture: Health beats lub-dub, faint and slow when
  hale, quicker and harder below a third, its socket glowing oxblood as it runs out; Mana carries
  drifting motes; Stamina is corded sinew flowing toward the fill's end; a poisoned Health takes the
  poison ramp and bubbles. Parry charges are faceted bright-brass **lozenge studs**, a spent one an
  empty socket, a glint running across the held ones now and then and a charge just won flaring.
  Fills only, never strokes. The still layers draw when the rows change; the liquid repaints at most
  30 times a second. The party frames' compact bars keep their own plain look (`drawHudBar`). Every
  state is on the dev gallery's Resource bars card. *(Added 2026-11-26, the owner's ask for health
  and resource bars "custom to fit the lore"; the plate grew from 52 to 71 px for two rows, so the
  party frames stand from y 111.)*
- **Ability bar.** Three squares in one row directly above the Experience bar, centred on the canvas
  (`src/ui/AbilityBar.ts`, placed by `src/ui/abilityBarLayout.ts`): **1** the health potion,
  **right-click** the class ability, **3** the tree ability, each 44 px, 10 apart, the cost slots' foot
  6 px over the XP piece. Each square is a well of the HUD panel (`hudPanel` at 0.85) in a 1 px brass rim
  (`frame` at 0.6) with a carved inner line, its icon a bronze knockout about 30 px across from the one
  shared renderer (see "HUD icons"; the ten pictures are `src/ui/abilityIcons.ts`). Its key is set into
  its top edge on a small plaque of the HUD panel in a brass rim, in the 12 px body serif in vellum: "1",
  "3", and for the right-click a small mouse with its right button filled. Each ability's cost stands
  under its square as a bare 12 px numeral with the 2 px dark stroke, in its resource bar's own colour
  (`hudMana`, `hudStamina`, `hudParry`; vellum for a kind the client does not know); a cost of 0 draws
  nothing. The potion square has no cost; its count (0 to 3) stands in its bottom-right corner in the
  same stroked numeral, and at 0 the flask and the "0" go faint. **Greyed** (the player cannot use it:
  short of the cost, cooling down, locked out, or a potion square in a field): the knockout flat in
  `hudFaint` at 0.6, the key and the cost in `hudFaint`, never brightening under the pointer. **Active**
  (Shadow Shot held, the mercenary's stance open): the rim 2 px in `frameBright` and the icon in the hover
  ink; active and greyed can show together. Until the character holds its tree's ability, the 3 square
  is locked: the padlock greyed and a faint "Lv 10" in its cost slot. While a cooldown runs, a dark
  sweep (`ink` at about 0.55) covers the greyed square from 12 o'clock, receding clockwise; no seconds
  numeral and no ready flash. Shown in runs and fields from the first
  state, never in the town; in a run, once the player is out of the delve, it is held beside the held
  Health and resource bars with every square greyed; in a field it goes while the player lies fallen.
  It draws no press feedback of its own. *(Added by [FS-Q18Q3](../../docs/specs/Q18Q3-ability-bar.md),
  2026-11-21.)*
- **Countdowns.** Every countdown in the game canvas wears one look: a 7 px bar along the
  bottom of its panel, edge to edge (never inset in the padding), in the XP bar's bright brass
  (`palette.xpFill` on `palette.xpTrack`, brass rim), draining smoothly every frame from the right
  toward the left, the left end anchored. The whole seconds stay as `<n>s` at 18 px in vellum, just
  above the bar. Bright brass because a countdown is progress, never amber. A new countdown is
  drawn by the shared `src/ui/countdownBar.ts`, never by hand. *(Added by
  [FS-B3NDZ](../../docs/specs/B3NDZ-unified-countdown-bar.md), 2026-11-02.)*
- **Open bar.** The bar that fills while the player stands at a shut chest or sack in a run, for
  the length of their own timed open. It is **not a countdown**: it fills from the left toward the
  right, the left end anchored, it carries no number, and it sits in the world, centred over the
  container and 10 px above its sprite, 44 px wide and 7 px high. It borrows the countdown's bar
  so the canvas keeps one bar look: the same charcoal track, bright-brass fill and brass rim
  (`palette.xpFill` on `palette.xpTrack`), drawn through `src/ui/countdownBar.ts` by
  `src/ui/openBar.ts`, never by hand. Bright brass because it is progress, never amber. Only the
  player's own is drawn, never another player's and never while spectating. It goes with no
  notice, sound or effect, whether the container opened or the timed open was cancelled.
  *(Added by [FS-MQYEX](../../docs/specs/MQYEX-timed-container-opening.md), 2026-11-11.)* The
  same bar shows a sealed floor's other timed interacts, over what they work, with a label just
  over it in 11 px vellum body type on a dark stroke: **"Searching…"** over a secret door's cracks
  and **"Praying…"** over the hallowed altar; a container's open carries no label, as it never
  did. *(Added by [FS-5FZ4J](../../docs/specs/5FZ4J-sealed-floors.md) §J R54, 2026-11-25.)*
- **Statuses.** A poisoned delver's health fill, on their own bar and on a teammate's overhead
  bar, takes the **poison tint** (`palette.poisoned`): the gas vent's sour bile-olive, arcane green
  warmed toward bright brass and dulled toward vellum, so it never reads as arcane green's safe
  and friendly, nor as health's oxblood. A lasting boon shows as a **status mark** beside the own
  health bar on the UI scene; the Blessing's is the hallowed altar's gold (`palette.blessed`,
  bright brass paled toward vellum), never amber, since the mark is only hovered. Poison has no
  mark: the tint says it. *(Added by [FS-5FZ4J](../../docs/specs/5FZ4J-sealed-floors.md) §J R55,
  2026-11-25.)*
- **Traps.** A detected trap waits drawn **faint**: its baked armed frame at alpha 0.45
  (`TRAP_FAINT`), a thing spotted and not yet set off. Its spring (spikes up, darts, a fire jet, a
  gas puff) plays at full strength, and a gas vent settles back to faint after its puff. Never on
  the minimap. *(Added by [FS-5FZ4J](../../docs/specs/5FZ4J-sealed-floors.md) §J R51,
  2026-11-25.)* A trap a book page **revealed** (Witchlight, Tracker's Eye) waits clearer, at
  alpha 0.8 (`TRAP_REVEALED`), under a multiply wash of light-and-finding ochre lifted toward
  vellum (`palette.bookEffect.revealedTrap`), kept through its spring, so the page's finding reads
  apart from a careful step. The **hound's bay** at what it bays at is rings rippling out on the
  floor in its verdigris (`palette.bookEffect.houndBay`), once per bay, never a light. *(Added by
  [FS-X2CMM](../../docs/specs/X2CMM-class-books.md) §J R49, 2026-11-25.)*
- **Health bars.** Every monster's HP bar, over its head or in the target frame, wears one look,
  drawn in code by the shared `paintHealthBar` (`src/render/markers/healthBar.ts`), never by hand:
  no rim; a deep-red trough (`markerHpTrough`, oxblood taken toward pitch), so the health missing
  reads as dark red, never black; the fill in the HP channel (`markerHp`) with a one-px highlight
  line along its top (`markerHpLight`), a darker foot (`markerHpShade`) and, short of full, a darker
  one-px cap at its end; and the **damage chip**, the health a hit just took, in the fill lifted
  toward vellum (`markerHpChip`), held a moment and then drained. Nothing is drawn outside the
  trough. Every edge falls on a whole backing px at any render scale and lines are filled, never
  stroked, so a bar never smears. On a floor that uses the target frame, only a
  damaged monster carries its bar, and carries it alone; elsewhere the bar sits under its plate.
  *(Added by [FS-48CTQ](../../docs/specs/48CTQ-monster-target-frame.md) §F, owner playtest
  2026-11-07; rim dropped and trough turned deep red on the owner's second look the same day.)*
- **Minimap.** The run's top-right minimap (`src/ui/minimap.ts`) reads as candle-lit stone in the
  HUD's own frame, which stays as it is: the `hudPanel` backing and its 1px brass rim, and nothing
  drawn over the rim. Inside it, bottom to top: every region the party has seen, explored or
  visible, in one dark stone (`minimapExplored`), the one it stands in no lighter, and its walls
  drawn as a 1px line (`minimapEdge`), rooms' and corridors' alike, on every cell side that faces
  shell or void; every opening a gap, never a line across a doorway, where two regions meet or
  along a cell; a soft `inkDeep` vignette, strongest at the rim's inside
  edge and nothing in the middle, painted as a canvas gradient so both renderers match (never the
  WebGL-only `fillGradientStyle`); the switch, escape door and stairs as small glyphs (a lever, an
  arch, a flight of steps) in the interactable amber on a dark 1px `markerStroke` ring, within 9 × 9
  px on whole px; and the party's dots, each in a dark 1px ring, the player's own larger and on
  top. No warm glow anywhere inside: amber there means a fixture. Each step of stone keeps 1.3:1
  from the next, each glyph and dot 3:1 from its ring. Drawn in code from tokens, no baked art.
  *(Added by [FS-56CKV](../../docs/specs/56CKV-minimap-look-and-run-hud-layout.md), 2026-11-12; outer
  outline only, on the owner's look the same day; one fill for every seen region, the owner's
  "目前的區域不特別亮", the same day; walls are lines and openings are gaps, corridors lined as rooms
  are, on the owner's "小地圖很多是邊的地方都沒有匡線", the same day.)* In its normal mode, in a run,
  the town or a field, it stands in the very top-right corner, 10px in from the top and the right,
  normal or enlarged, and the lines the column stacks under it follow its bottom. With the map
  overlay up, the map mode icon takes that corner, the map name at its left, and the column starts
  under them at y 31. With no map, the column starts in the corner, at y 10. *(Amended by
  [FS-56CKV](../../docs/specs/56CKV-minimap-look-and-run-hud-layout.md) §Change: Minimap at the
  top, fullscreen button beside it, the owner's "地圖移動到最上面 全螢幕按鈕移動到地圖左側
  地圖變2倍蛇才移動到右上角", 2026-11-12.)* Nothing else stands in the corner. The canvas carries no
  fullscreen control: that is the OPTIONS panel's **Fullscreen** row (Off / On, the state's word in
  the interactable amber, the other dim). *(Amended by
  [FS-T3DWX](../../docs/specs/T3DWX-fullscreen-in-the-options-panel.md), the owner's
  "把右上角的全螢幕按鈕 搬到menu的options面板裏面", 2026-11-13; the spot the button left filled by its
  § Change: The top-right HUD fills the button's spot, the owner's "空出來的就補上" and, for the
  overlay, "1.A", the same day.)* A **map mode icon** sits 4px inside the map's bottom-left corner,
  normal and enlarged, and in the very top-right corner while the map overlay is up: a 9 × 9 tile built as a map mark is, two nested squares in the interactable amber on the
  dark `markerStroke` ring, `interactableBright` under the pointer, drawn in code from tokens. A
  press does what M does. Hovered, it shows "Map mode (M)" beside the map, never over it, on the
  canvas item tip's ground (`tipGround`'s dark fill, faint brass hairline, 6px corner) in vellum
  12px body type, in the game palette. The dev position readout moves
  to the map's top-right corner, which the floor's diamond leaves as empty as the bottom-left.
  *(Added by [FS-56CKV](../../docs/specs/56CKV-minimap-look-and-run-hud-layout.md) §Change: Map mode
  icon, the owner's "右上角地圖左下角多加小icon hover顯示可以切換大小或是模式(M)", 2026-11-12.)*
  The **map name**, the place's name as its arrival card titles it ("The Town", "Gentle
  Meadows", "The First Floor"), stands in 11px vellum body type letter-spaced 1px on a faint
  `hudPanel` plate at 0.75, padded 4 × 2, square-cornered as the column's lines are: 4px inside the
  map's top-right corner, right-aligned, normal or enlarged alike; 6px left of the map mode icon,
  centred on it, in the overlay. It hides while a target frame or the
  town's queue line stands over it. *(Added by [FS-56CKV](../../docs/specs/56CKV-minimap-look-and-run-hud-layout.md)
  §Change: Map name, the owner's "小地圖右上角顯示目前地圖的名字" and "兩倍地圖時地圖名稱顯示在全螢幕icon的左邊",
  2026-11-12.)* In a run the name says the floor, so the column's "Floor N" line is not drawn
  under a map that names it; it shows only where no map does (a floor of buildings, a floor whose
  map is not yet in). The dev position readout wears the name's plate in 10px vellum: 4px inside
  the map's bottom-right corner, right-aligned, normal or enlarged alike (hidden while a target
  frame stands over it); under the column's last line in the overlay and with no map. *(Amended by
  FS-56CKV §Change: Map name, the owner's "地城樓層顯示兩次 拿掉下面的", "有小地圖時 x y座標不是要顯示在地圖框框內右下角嗎"
  and "2倍地圖時座標顯示在地區名稱左邊", 2026-11-12; with the map enlarged the name and the readout
  stand inside it as on the normal map, by FS-56CKV §Change: The enlarged map keeps its labels
  inside, the owner's 「小地圖1.5倍時 區域名稱跟座標也要放在地圖內跟1倍時的位置一樣」, 2026-11-14.)*
- **Map overlay.** M steps the run's minimap through three modes: normal, **enlarged** and the
  **map overlay**. Enlarged is the same minimap half as large again, 324 × 162 at the same corner,
  drawn at its size and never stretched: the panel, its inset and its rim (2px) rounded to whole
  px, the walls' line scaled exactly; its glyphs and dots at the normal minimap's size, drawn as it
  draws them (9 × 9 glyphs on whole px; *amended 2026-11-12 by the owner's "smaller marks on the
  1.5 map too, as big as on the big map": were 14 × 14, the dots 1.5 ×*); the lines under it move
  down with it. The overlay is the
  floor's map over the whole view, as Path of Exile 2 draws it: the world's own iso projection at
  1/8, about the figure the camera follows and moving with it, with no backing, rim or vignette;
  the seen regions in the minimap's one stone and the walls' 2px line, both at 40% so the game
  shows through; the glyphs and dots at full strength and at the normal minimap's size (9 × 9
  glyphs, each px on whole device px; *amended 2026-11-12 by the owner's "smaller marks on the
  biggest map": was the enlarged map's 14 × 14*). It sits over the
  world, the fog and the atmosphere, under the aim line, the floor veil and every piece of HUD, and
  takes no input. The scale, the 40% and the line are starting values to tune by eye.
  *(Added by [FS-1SEF0](../../docs/specs/1SEF0-minimap-modes-enlarged-and-overlay.md), 2026-11-12.)*
- **Town and field minimap.** The town and every field world wear the run's minimap, its look and
  its three modes unchanged (the same panel, rim, vignette, layer order and tokens, no new colour).
  The town's map shows whole from the first moment: its ground in the one stone
  (`minimapExplored`); its edge the walls' line (`minimapEdge`), left open as a gap where each road
  leaves (the gate's reach either side of it); each building a solid footprint in the walls' own
  ink, so what cannot be walked through reads as one thing, a line where it is thin and a mass where
  it is a building, its door cut in as a notch at least 2 px deep at every size; never its rooms,
  partitions or furnishings, and nothing changes when the player steps inside. Its **map marks**
  are amber glyphs on the run's dark ring, 9 × 9 on whole px at every mode's size, drawn in code: a
  tower for the Spire's gate, a teleport ring for each gate to another area, a chest for the stash,
  a bag for the Quartermaster, a lozenge for any other function NPC; only what the player can act
  on (no Elder, who only tells a story; no Inn, Smithy, mailbox, market or dressing), and two that would
  overlap stand side by side, 1 px apart. A field's map shows only its **charted ground**, the
  ground round the player as they walk: the same stone, the edge line and the tree stands and rocks
  solid only where charted, the road home's teleport ring once its spot is charted, and nothing at
  all, not even a line, where it is uncharted. The screen is never fogged in the town or a field.
  The party's dots as in a run; no monsters, no other players, no labels, no roads.
  *(Added by [FS-P0HSP](../../docs/specs/P0HSP-town-and-field-minimap.md), 2026-11-12.)*
- **Corner row.** The panel icons in the bottom-right corner of every world (`src/ui/HudCorner.ts`):
  from the right Menu, Inventory, Character, Party and Mailbox. They stand bare over the world, with
  no plate under them ([FS-J1672](../../docs/specs/J1672-bare-corner-icons.md)), each on a 54 × 46
  press area, 2 px apart (56 px from one icon's middle to the next), 16 px in from the corner. All
  five are **knockouts** (`src/ui/knockout.ts`, one renderer for all five): a solid silhouette in
  bronze (brass and amber mixed half and half, `mix(frame, interactable, 0.5)`), its inner lines cut
  1.6 px so the world shows through them, at alpha 0.85 idle, lifted toward the bright amber and
  opaque under the pointer, drawn into a texture at twice the render scale so the cuts stay smooth;
  a greyed icon (Mail outside the town) is the same knockout in `hudFaint` at 0.6 and never
  brightens, since an amber thing the player cannot act on is a defect. Each knockout stands
  **embossed**, raised off the world: under it lies its own silhouette as a drop shadow, in the
  charcoal `ink` at half alpha, 1 px down and right, and its bronze is lit from above, lifted 25%
  toward the bright amber at the silhouette's top and shaded 20% at its foot (laid as the image's
  corner tints, so nothing more is drawn and the cuts stay clear); under the pointer the whole
  gradient lifts and the shadow stays put. The greyed Mailbox has the shadow but stays one flat
  grey. Menu is a solid gear with a centre hole, a ring cut round it and four rivet holes. Inventory
  is the round, squat rucksack (`src/ui/knockoutRucksack.ts`): a bedroll tied on top, a wide rounded
  flap shut by a hasp on a ring, and a low side pocket with its own flap on each side. Character is
  a solid head over solid shoulders, a gap at the neck, smooth rounded shoulder caps each with one
  plate seam, and a baldric and buckle cut across the chest. Party is three such busts, one in front
  in the middle and two behind it at the left and right, higher and smaller, a gap cut where the
  front one overlaps the two behind. Mailbox is a solid envelope with its flap and foot folds cut,
  the count badge over it. Where a scene cannot make the texture, each is drawn as its 2.25 px line
  glyph (`GLYPH_LINE_W`, over the renderer's 2 px join threshold, every angled corner a vertex
  inside one path) of the interactable amber, brighter under the pointer, with nothing filled and no
  emboss. Under the pointer a 12 px vellum label on the HUD panel names the icon and its key.
  Everything is drawn in code from tokens, with no baked art. *(2026-11-21: the ability card that stood
  directly above the row, 8 px over it, was removed by [FS-Q18Q3](../../docs/specs/Q18Q3-ability-bar.md);
  the ability bar above the Experience bar holds it now, and the run's controls badge keeps the place it
  had over the card.)* *(Added by [FS-3EBCA](../../docs/specs/3EBCA-hud-corner-icons.md),
  2026-11-12; rewritten by [FS-3EBCA § Change: The inventory icon is an inked
  backpack](../../docs/specs/3EBCA-hud-corner-icons.md), 2026-11-13, and by its owner's tweak rounds
  the same day; glyphs drawn richer by [FS-QHN87](../../docs/specs/QHN87-richer-corner-glyphs.md),
  2026-11-13, as its owner's two tweak rounds left them: busts with pauldrons, not hooded figures,
  three of them for Party, the plain envelope, and the row drawn closer; Inventory made a bronze
  knockout rucksack by [FS-3EBCA § Change: The inventory icon is a bronze knockout
  rucksack](../../docs/specs/3EBCA-hud-corner-icons.md), 2026-11-13; the whole row made bronze
  knockout by [FS-7TQN4](../../docs/specs/7TQN4-knockout-corner-row.md), 2026-11-13; embossed, a
  drop shadow and a top-lit gradient, by [FS-S8Z2Y](../../docs/specs/S8Z2Y-embossed-corner-row.md),
  2026-11-13.)*
- **HUD icons.** Every new icon or badge drawn on the canvas as a HUD control is a bronze knockout
  like the corner row's, drawn by the one shared renderer (`src/ui/knockout.ts`); no icon gets a
  drawing pipeline of its own, and one in the old line style is wrong
  ([ADR-0080](../../docs/adr/0080-canvas-hud-icons-are-embossed-bronze-knockouts-from-one-shared-renderer.md)).
  It is designed as a solid silhouette with its inner lines cut through to the world (about 1.6 px,
  in texel coordinates), not as a line drawing: the detail lives in the silhouette and the cuts. It
  takes the row's bronze at 0.85, its drop shadow and top-lit gradient, the same knockout flat in
  `hudFaint` at 0.6 (shadow, no gradient, never brightening) when the player cannot act on it, and a
  2.25 px line glyph with no emboss where the texture cannot be made, so a slot is never empty. A new
  icon supplies only its silhouette, its cuts and that glyph. It has to survive render scale 1, where
  a feature under about 3 px becomes a speck, a cut under about 1.5 px vanishes and two cuts close
  together read as a face: check it in screenshots at render scale 1, 1.5 and 2 before it ships.
  Item icons (baked art), the web UI's Heroicons, the count badge's numerals and the minimap's marks
  are not HUD icons. *(Added by
  [ADR-0080](../../docs/adr/0080-canvas-hud-icons-are-embossed-bronze-knockouts-from-one-shared-renderer.md),
  2026-11-14.)*
  **One exception: the passive tree's node pictures.** They come from the same renderer, but an
  open node's picture is the near-white vellum (`TREE_INK`, flat), and a held or max node's is its
  own hue (`palette.treeHue`, see "Palette") with a light touch of bronze (`TREE_BRONZE_MIX`, 10%),
  lit from above with its top lifted toward the hue's own light end, over a static halo in that hue
  inside its plate; greyed stays greyed, and hover is the tree's ring, never a brighter picture.
  A lit picture reads "on" by its colour and its glow, not by being lighter than the open ones.
  Every other HUD icon, the corner row's Tree icon and the ability bar's icons among them, stays
  bronze; a second icon wanting its own hue needs its own ADR. *(Added by
  [ADR-0089](../../docs/adr/0089-a-lit-passive-tree-node-draws-its-picture-in-its-own-hue-with-a-glow.md),
  2026-11-23.)*
  **A second exception: the class book's page roundels** (`src/ui/pageRoundel.ts`, pictures in
  `src/ui/pageIcons.ts`). Each is a muted pigment glyph in a bronze-rimmed disc, built from four layers
  of the same renderer:
  - a ground disc in `ink`, the only layer with the drop shadow;
  - the glyph's body, flat in its page's book pigment, its cuts through to the ground;
  - bone laid on the body for highlights and detail;
  - the row's bronze rim, lit from above.

  The disc is 44 px in the book and 28 px on the cast bar. **Ready** lifts the rim and goes to alpha 1
  under the pointer. **Recovering** keeps its pigment under a dark sweep (`ink` at 0.55), inside the
  rim. **Dim** (short of cost) sinks the glyph toward the ground. **Locked** is the body flat in
  `hudFaint` at 0.6, its bone in `ink` so the detail reads as cuts, and the rim unlit. Only a ready page
  lifts. Where no texture can be made, the glyph is drawn as 2.25 px lines in its pigment. Every other
  HUD icon stays bronze, the book's own corner icon included. The contact sheet is the dev gallery's
  Page roundels card. *(Added by
  [ADR-0094](../../docs/adr/0094-class-book-page-icons-are-muted-pigment-glyphs-in-bronze-rimmed-roundels.md),
  2026-11-25.)*
- **The class book is an open tome** (`src/ui/ClassBookPanel.ts`; look in `classBookStyle.ts`, geometry
  in `classBookLayout.ts`): a two-page vellum spread in a dark leather binding with a blind-tooled line
  and brass corner studs, at the view's right side under the top-right column, clear of the ability bar,
  the chat and the corner row. The vellum falls from `tomeVellumMiddle` near the spine to
  `tomeVellumEdge` outside, worn toward `tomeGutter` at its outer edges, with the gutter's shadow at the
  fold. The left page: the book's title in madder-brown (`tomeInkMadder`, 17 px body serif) over a
  hairline rule with a lozenge, and one row per page: a 28 px roundel, the name in `tomeInk`, the cost
  right-aligned in `tomeInkMuted`; a locked row at 0.55 with "Lv N", a spent one "spent", the shown row
  a soft `vellumDark` wash. The right page is the shown page in full (the hovered one, else the first
  ready one): a 64 px roundel, the name in madder-brown, its line, "cost · cooldown" and an italic hint
  in madder-brown. Body serif throughout (the blackletter bound). It replaces the windows' frame and the
  item tip for the book. The dev gallery's Open tome card shows it on a sample book. *(Added by
  FS-X2CMM §Change: Illuminated pages and the open tome, 2026-11-25.)*
- **Buttons in the world:** beveled stone / wax-seal feel; brass accents; brass hover glow. (Menu
  buttons follow the Bone & Soot rule above.)
- **Copy voice:** grim, terse. Players = **players**; enemy realm = the **Spire** / **Lich
  Lord**; "Play" → "Delve"; death → "Few return whole."

---

## Out of Scope (do not change as "art")

- Backend, Go, ECS, networking, schemas, or game logic. The projection may never change what
  the client sends: every WS action and payload keeps its shape and meaning.
- World positions themselves. Art moves where things are *drawn*, never where they *are*.

---
---

# Part II — Web / Platform UI (DOM) Design System

**Scope.** Governs the **web platform UI** rendered in React/Next/Tailwind DOM — the marketplace,
profile, leaderboard, auth (login/register), portal, header/menus, and any future
web surface. This is **not pixel art**: unlike the in-game HUD (Part I), the platform UI uses
modern web layout, smooth CSS, rounded corners, and blur. The medieval feel is carried by
**type, colour, iron detailing, and micro-ornament, not textures or 9-slice pixel frames.**
(The Part I "9-slice pixel border" rule is game-canvas-HUD only. The "drop Cinzel" rule now
applies here too: the web platform uses **Pirata One + EB Garamond** — see Typography.)

**The web UI has its own palette.** It is separate from the Part I game palette, and the two are
not required to agree
([ADR-0025](../../docs/adr/0025-the-web-ui-and-the-game-canvas-have-separate-palettes.md)).
The web UI wears the barrow's materials (vellum, umber, brass) without its amber torch, so going
from the site into a delve changes the light, not the world. UI drawn over the canvas as DOM (the `/game`
page's chrome, the header) belongs to the UI palette. The Phaser HUD inside the canvas belongs to
the game palette. The canvas menus (main menu, character creation) keep Bone & Soot, the
web's previous palette, as their own game-palette tokens (Part I "UI Chrome", ADR-0087).

**Direction: Barrow Vellum.** *Modern web design, medieval aesthetics.* A charcoal base, umber
panels, vellum text, a lifted vellum as the single torch per view, and brass framing, finished
with the Atmosphere layer (see Material & depth). No amber. Fast, scannable, keyboard- and mobile-friendly: the
medievalism is in the finish, never at the cost of usability.

**How it was chosen.** On 2026-10-21 the owner compared 18 candidate palettes live on the home
page, through a throwaway switcher over the real `:root` tokens, and chose Bone & Soot with the
Atmosphere layer on
([FS-8TCN2](../../docs/specs/8TCN2-bone-and-soot-web-ui-palette.md)). It replaced torch amber on
warm umber, which read as busy on pages people look at for long stretches. On 2026-11-21 the
owner compared four palettes on the real home, Bazaar, auth and profile pages at 375px and
1280px, and moved to Barrow Vellum
([ADR-0087](../../docs/adr/0087-the-web-ui-palette-is-barrow-vellum-and-the-canvas-menus-keep-bone-and-soot.md)):
the game's own vellum, umber and brass, with the amber torch still left out. Gold brass on text
(the game's `brassBright`) was tried and rejected, because it brought the busy amber read back.
The choice was made by eye. A later reskin should start from this record rather than relitigate
it blind. The Bone & Soot values are kept below ("Former palette: Bone & Soot") for a swap-back.

**Brass is the structure role.** `--color-brass` is a real brass `#9c7b3f`: hairlines, dividers,
frames. `--color-brass-bright` is **vellum** `#cdbf9a`, not the game's gold `brassBright`,
because it also colours text: the logo accent, `h2` section titles, auth links, active filter
chips and the verified badge. Gold there read as amber. So in a token name, "brass-bright" is a
role (bright structure and its text), and its hue is vellum.

**Reading older prose in this part.** Much of what follows was written under Bone & Soot and keeps
its words. Read **bone** as the torch (`--color-primary`, now lifted vellum), **bone-grey** as
the text ramp (now vellum), **iron** as the structure role (`--color-brass`, now brass), **iron
bright** as `--color-brass-bright` (now vellum), **ash grey** as `--color-accent` (now dark
vellum), and **soot / stone** as the page and surfaces (now charcoal and umber). The rules hold
unchanged; only the hues moved. The tables above carry the current values.

**Runtime source of truth.** The UI palette is defined in
[`../src/app/globals.css`](../src/app/globals.css) `:root`. Where DOM code needs the same values
as JS strings (Stripe Elements' `appearance`, which cannot read CSS variables), it reads the
**UI table** in [`../src/utils/theme.ts`](../src/utils/theme.ts), which mirrors `:root` and must
agree with it. The UI table is separate from `BARROW` / `BARROW_HEX`, which are the game palette
only. **DOM code never reads `BARROW`, and Phaser code never reads the UI table.** This doc is the
*intent*; `:root` and the UI table are the *runtime*. Keep them in sync: add a token here, then
add it to `:root` and to the UI table.

**Which side each seam is on** (FS-8TCN2 slice 3). A Stripe card field or Payment Element, the
day a paid page has one, reads the UI table. The `/portal` particle title (`ParticleText`) is a 2D canvas
inside the web UI, so it reads the UI table too: bone motes and a bone, bone-bright and iron-bright
title. The `/game` page's DOM chrome around the canvas is styled by `globals.css` and is UI. The
Phaser game config's canvas clear colour (`PhaserGame`, `BARROW.umber`) is the first pixel of the
game canvas, so it stays on the game palette with every scene.

---

## Principles

1. **Charcoal, never black.** The base is **charcoal** (`--color-bg-dark` `#161310`), never
   `#000`. What makes it read as a surface rather than an absence is the material layer: grain,
   surface gradients, carved edges and the vignette (see Material & depth).
   *Why this changed, deliberately.* This principle used to read "dark, never black" and forbade
   near-black outright, asking for a warm umber base. Its reason was that a base with no value
   above the floor makes every accent read as emission, which is how a palette that already said
   "no neon" produced neon anyway. Bone & Soot was chosen by eye from a live comparison, and the
   neutral ground is what lets bone carry the torch without reading as emission: bone is a
   low-chroma light, so on a neutral ground it reads as lit material, where a saturated accent on
   the same ground read as neon. The material layer and the Atmosphere bounds now carry the
   emission risk that the warm base used to carry. Pure `#000` stays forbidden.
   *And back, partly (2026-11-21, ADR-0087).* The base is warm again, but the torch is a
   low-chroma vellum rather than amber, so the reason above still holds: a pale, unsaturated
   light reads as lit material on the umber ground, not as emission.
2. **One torch per view.** Lifted vellum (`--color-primary` `#e6d8b0`) marks the single most
   important thing: primary CTA, active nav, page `h1`, the focal number. Overuse dilutes it.
   Text on a torch fill is always `--color-bg-dark`.
3. **Brass is structure, not fill.** Brass (`--color-brass` `#9c7b3f`) lives in 1px hairline
   borders, dividers, focus rings, and hover glows, and is rarely a solid fill. Panels are dark;
   brass frames them.
4. **Modern layout, medieval finish.** Grid/flex, responsive, generous spacing, real interaction
   affordances. Medieval means blackletter display, uppercase spaced labels, vellum text, brass
   rules, small carved/wax-seal badges, and the CSS material layer below. No image textures.
5. **Motion communicates.** Entrance/hover/focus show *what changed*; ≤0.3s; honor
   `prefers-reduced-motion`. No decorative animation.

---

## Color tokens (semantic → CSS var → value)

| Token | CSS var | Value | Use |
|---|---|---|---|
| Primary (lifted vellum, the torch) | `--color-primary` | `#e6d8b0` | the four torch uses: primary CTA, active nav, page `h1`, focal number |
| Primary bright | `--color-primary-bright` | `#f2e8cc` | hover and emphasis on the torch; top stop of the Atmosphere title gradient |
| Accent (dark vellum) | `--color-accent` | `#9b8e6a` | secondary, cancel, subtitle |
| Danger (oxblood) | `--color-danger` | `#6e1f1f` | fill: errors, destructive, death |
| Danger text | `--color-danger-text` | `#d07a6a` | error copy (oxblood lifted so it reads as text) |
| Page bg (charcoal) | `--color-bg-dark` | `#161310` | body / page background; text on a torch fill |
| Page bg (deepest, pitch) | `--color-bg-darker` | `#100c0a` | splash, wells, dropdown base |
| Ground, well | `--color-bg-well` | `#100c0a` (the `--color-bg-darker` step) | inputs, card-entry wells, panels over the page; used translucent via `color-mix()` |
| Ground, inset | `--color-bg-inset` | `#130f0c` | inset control groups on the game page chrome; used translucent via `color-mix()` |
| Ground, dropdown | `--color-bg-dropdown` | `#0c0907` | dropdown and popover base (user menu, notification panel); used translucent via `color-mix()` |
| Surface / card (umber) | `--color-bg-card` | `rgba(31, 26, 21, 0.88)` | cards, panels, modals (with blur) |
| Surface raised (umber) | `--color-bg-card-2` | `rgba(36, 29, 23, 0.92)` | hovered/elevated card, nested panel |
| Surface, opaque | `--color-bg-card-opaque` / `--color-bg-card-2-opaque` | `#1e1914` / `#231c16`: each surface composited over charcoal | `prefers-reduced-transparency` |
| Brass (structure) | `--color-brass` | `#9c7b3f` | borders, dividers, focus rings, hover glows |
| Brass bright (vellum) | `--color-brass-bright` | `#cdbf9a` | hover/focus structure; `h2` section titles under the Atmosphere; logo accent, links, active chips |
| Border (brass hairline) | `--color-border` | `--color-brass` at 30% (1.48:1 on charcoal) | default 1px borders/dividers |
| Border strong | `--color-border-strong` | `--color-brass` at 60% (2.45:1 on charcoal) | hover/focus/active border |
| Text primary (vellum) | `--color-text` | `#cdbf9a` | body text, item names, values |
| Text dim | `--color-text-dim` | `#9b8e6a` | labels, secondary info |
| Text muted | `--color-text-muted` | `#8d8362` | footnotes, hints, small labels |
| Text placeholder | `--color-text-placeholder` | `#6b6349` | input placeholder |

**`--color-text` (vellum) is the default body colour.** Pure white is off-palette: the torch is the
brightest thing on the page. The material tokens below were derived against soot under Bone &
Soot and are kept as they were (ADR-0087); the figures are re-measured on charcoal:

| Token | Value | Why |
|---|---|---|
| `--color-border` / `-strong` | `--color-brass` at 30% / 60% | under amber the hairlines sat at 1.20:1 and 1.62:1 on the page; these landed at 1.26:1 and 1.73:1 on soot; brass on charcoal lands at 1.48:1 and 2.45:1, a frame you can just see |
| `--focus-ring` | 2px of `--color-brass-bright` at 70% | 5.49:1 on charcoal with vellum as brass-bright (3.17:1 under Bone & Soot; amber's ring was 1.90:1), over the 3:1 non-text floor |
| `--glow-brass` | 18px of `--color-brass-bright` at 22% | plain iron is too dark on soot to read as a glow at all |
| `--glow-torch` | 22px of `--color-primary` at 16% | bone is lighter than amber, so it takes a lower alpha to stay a glow and not an emission |
| `--surface-gradient`, `--edge-carved`, `--edge-engraved` | the same stops in neutral white (`255,255,255`) | the warm highlights (`255,245,225`, `255,240,214`) were the amber palette's cast and read as a tint on soot |

The two borders, the glows and the focus ring are written with `color-mix()` from the tokens. A
browser without `color-mix()` gets an `@supports not` fallback in `:root`: borders drop to the
plain iron tokens, the glows to none, and the focus ring to solid iron bright. It never falls
back to an old raw triple.

### Contrast floor (the bases are chosen against it)

**Body and label text ≥ 4.5:1. Decorative, hint and disabled text ≥ 3:1.** Measured against
`--color-bg-dark` `#161310` (ADR-0087, 2026-11-21):

| Text token | Value | On page | On card | On raised panel | Tier |
|---|---|---|---|---|---|
| `--color-text` (vellum) | `#cdbf9a` | 10.15:1 | 9.56:1 | 9.22:1 | body |
| `--color-primary` (lifted vellum) | `#e6d8b0` | 13.05:1 | | | body |
| `--color-bg-dark` on torch fill | `#161310` | 13.05:1 | | | body |
| `--color-text-dim` | `#9b8e6a` | 5.70:1 | 5.37:1 | 5.18:1 | body |
| `--color-text-muted` | `#8d8362` | 4.90:1 | 4.61:1 | 4.45:1 | body (page and card) |
| `--color-danger-text` | `#d07a6a` | 5.88:1 | | | body |
| `--color-accent` (dark vellum) | `#9b8e6a` | 5.70:1 | | | body |
| `--color-brass-bright` (vellum, `h2`) | `#cdbf9a` | 10.15:1 | | | body |
| `--color-text-placeholder` | `#6b6349` | 3.09:1 | | | placeholder only |

Card and raised panel are the opaque surface tokens (`#1e1914`, `#231c16`). Muted text falls to
4.45:1 on the raised panel, as Bone & Soot's muted did (4.05:1); keep long muted copy off raised
panels. `#8d8362` was proposed for dim, but at 4.45:1 on the raised panel it sits in the muted
slot, and the game's dark vellum `#9b8e6a` carries dim.

`--color-text-placeholder` is below the floor on purpose: it marks an empty input and never
carries copy, so nothing that has to be read may use it (the auth footer, which used it, now
uses `--color-text-muted`).

*Under Bone & Soot (2026-10-21 to 2026-11-21)* the same measurements on soot `#121212` were: text
11.35, bone 14.15, dim 6.36, muted 4.83, danger 5.95, ash 5.53, iron bright 5.23, placeholder
2.77. Kept for the swap-back.

**The value range moves with the base.** Under the amber palette, `--color-text-dim` and
`--color-text-muted` had to be lifted when the base changed, because both failed their tier
against the new ground. The same holds here: if a text token fails against the ground, lift the token
within its role. Never fix it by changing the ground behind the text.

**Every text token clears 4.5:1**, including `--color-text-muted`. An earlier draft parked it in
the 3:1 decorative tier, but measurement in the browser showed it carrying real body copy, hint
lines and the version footer. Those are labels, not decoration. The 3:1 tier is reserved for
genuinely disabled controls, which are expressed with opacity rather than this token.

The **rarity badge is small text** (11px uppercase), so the ramp is held to the 4.5:1 body floor
too. The browser figures are in the rarity table; one colour, Runed, was lifted within its hue.

**Text on a bone fill is always `--color-bg-dark`, never white.**

---

## Accent vs structure — what carries what

"One torch per view" says what the torch is *for*. It never said what carries everything else, so
under the old amber palette amber became the entire accent system by default: **49 occurrences in
`globals.css` against 4 brass and 1 oxblood.** One saturated hue on a dark ground, repeated
everywhere, is neon regardless of what the token is called. This rule closed that gap, and it
holds with vellum as the torch: a light repeated everywhere stops being a torch.

**The torch (`--color-primary`) is permitted on exactly four things, at most one instance each per
view:**

1. the **primary CTA**
2. the **active nav item**
3. the **page `h1`**
4. the **single focal number** the view exists to show (a price, a rank, a balance)

**Nothing else.** Not borders, not dividers, not labels, not hover states on secondary controls,
not icons, not decorative rules.

*One* clarification, because long pages hit it immediately: a **single CTA identity may repeat
once at the foot of a long page** (the same button, the same words, the same action). That is one
torch shown twice for reach, not two torches competing. Two *different* bone CTAs in one view
still break the rule.

**What carries the rest (these are load-bearing, not decoration):**

| Role | Colour | Used for |
|---|---|---|
| Structure | **brass** `--color-brass` `#9c7b3f` / `--color-border` | borders, dividers, focus rings, hairlines, hover glows |
| Structure, bright | **vellum** `--color-brass-bright` `#cdbf9a` | hover/focus structure, `h2` section titles, links, active chips |
| Text | **vellum** `--color-text` / `-dim` / `-muted` | all body, label and value text |
| Surface | **charcoal / umber** `--color-bg-*` | pages, cards, panels, wells |
| Secondary action | **dark vellum** `--color-accent` | cancel, secondary, subtitle |
| Danger | **oxblood** `--color-danger` (fill), `--color-danger-text` (copy) | errors, destructive, death |

A view that needs a second emphasis colour reaches for **brass-bright**, never a second torch.

### Former palette: Bone & Soot (swap-back)

The web UI's palette from 2026-10-21 to 2026-11-21 ([FS-8TCN2](../../docs/specs/8TCN2-bone-and-soot-web-ui-palette.md),
[ADR-0025](../../docs/adr/0025-the-web-ui-and-the-game-canvas-have-separate-palettes.md)), replaced by
Barrow Vellum ([ADR-0087](../../docs/adr/0087-the-web-ui-palette-is-barrow-vellum-and-the-canvas-menus-keep-bone-and-soot.md)).
The canvas menus still wear it through their `menu*` tokens. To swap the web back, put this block
into `globals.css` `:root` and the matching strings into the `UI` table in `src/utils/theme.ts`
(borders `rgba(92, 90, 85, 0.3)` / `0.6`, focus ring `0 0 0 2px rgba(138, 135, 128, 0.7)`), then
restore this part's tables from git history at ADR-0087's commit's parent.

```css
--color-primary: #e9dfc9;          /* bone, the torch */
--color-primary-bright: #f6efdf;
--color-accent: #8c8c84;           /* ash grey */
--color-danger: #6e1f1f;
--color-danger-text: #d07a6a;
--color-bg-dark: #121212;          /* soot */
--color-bg-darker: #0a0a0a;
--color-bg-card: rgba(28, 28, 27, 0.88);
--color-bg-card-2: rgba(38, 37, 35, 0.92);
--color-bg-card-opaque: #1b1b1a;
--color-bg-card-2-opaque: #242322;
--color-bg-well: #0a0a0a;
--color-bg-inset: #0e0e0e;
--color-bg-dropdown: #070707;
--color-brass: #5c5a55;            /* iron */
--color-brass-bright: #8a8780;     /* iron bright */
--color-text: #cfc9bb;             /* bone-grey */
--color-text-dim: #9b968b;
--color-text-muted: #85817a;
--color-text-placeholder: #5e5b55;
```

---

## Rarity ramp (marketplace)

Items carry a rarity. Express it on the **accent edge (a card's, or a listing row's), the rarity
badge, and a faint hover glow** — never as a full card or row fill (keeps the grid and the table
calm). **Always pair color with the text label** (colorblind safety).

| Rarity | Server tier (label) | CSS var | Value | Palette source |
|---|---|---|---|---|
| Common | Normal | `--rarity-common` | `#a2946d` | vellum-dark, lifted to clear 4.5:1 at badge size |
| Uncommon | Uncommon | `--rarity-uncommon` | `#6f8f4a` | arcane green |
| Rare | Rare | `--rarity-rare` | `#688b8f` | necrotic teal, lifted to clear 4.5:1 at badge size |
| Epic | Runed | `--rarity-epic` | `#c07a3a` | none: a burnt orange-brown of its own (`rarityRuned`), lifted within its hue to clear 4.5:1 at badge size |
| Legendary | Fabled | `--rarity-legendary` | `#d678c8` | none: a pink-purple of its own (`rarityFabled`) |

The server names its five tiers (items-service `CONTEXT.md` "Rarity tier"); the badge shows the
**server tier as its label** in the token's colour, matched by name in one place
(`src/marketplace/rarity.ts`) and drawn by one component (`RarityBadge`). A tier the client does not
know renders as Common, labelled with its raw name — never hidden, never guessed.

Make these the **canonical rarity colours**: align `items-service` `item_rarities.color_hex` to
them (or map at the API) so server data and UI agree. Add the vars to `globals.css`.

**Rarity is data, not theme.** These values are not drawn from the UI palette; the "Palette
source" column records the game-ramp hue each one came from. One that drops under 4.5:1 is lifted
within its own hue and the new value recorded in this table, never fixed by changing the
background behind the badge.

Measured in the browser at badge size (11px, 700, uppercase), FS-8TCN2 slice 3. "Badge on soot"
is the badge as the landing page renders it: the colour on soot plus the badge's own 6% tint.
"Badge on card" is the same badge composited over `--color-bg-card`, the Bazaar table's ground.

| Rarity | Value | On `--color-bg-dark` | Badge on soot | Badge on card |
|---|---|---|---|---|
| Common | `#a2946d` | 6.24:1 | 5.81:1 | 5.30:1 |
| Uncommon | `#6f8f4a` | 5.09:1 | 4.78:1 | 4.37:1 |
| Rare | `#688b8f` | 5.07:1 | 4.76:1 | 4.35:1 |
| Epic (Runed) | `#c07a3a` | 5.43:1 | 5.10:1 | 4.66:1 |
| Legendary (Fabled) | `#d678c8` | 6.58:1 | 6.13:1 | 5.59:1 |

Runed and Fabled were recoloured at the owner's request (FS-QE2QW): Runed from brass to a burnt
orange-brown, Fabled from amber to a pink-purple. Their figures are computed with the same
compositing, not measured in the browser. Neither value now matches the server's
`item_rarities.color_hex`, as Common and Rare already did not. Uncommon and Rare clear the floor on soot but sit at about 4.35:1 on a card surface. That is
recorded here, not fixed: the slice measured against `--color-bg-dark`, and lifting either is a
data-colour decision for the owner.

### The rarity ramp is exempt from one-torch-per-view

`--rarity-legendary` is a pink-purple, one of the most saturated colours on a soot page, so
a grid of legendary relics repeats a bright hue across a view, which the one-torch rule otherwise
forbids. Without this clause the two rules contradict each
other and whoever implements the grid picks one at random. The exemption, and its reasoning:

**Rarity colour is data, not emphasis.** It encodes a property of an item rather than directing
attention to one thing, so it is not competing for the torch — it is a different channel that
happens to share a hue. Repetition across a grid is correct behaviour for data, and would be
wrong behaviour for emphasis.

**The exemption is scoped, not general.** In the DOM, rarity colours may appear only on:
- the **rarity badge**
- the **accent edge**: a card's top or left border, or a listing row's left edge
- a **faint hover glow** on that card or row

They may **never** be used as a CTA, nav, heading, or link colour, and a rarity colour never
becomes a card fill. Outside those three places a rarity colour does not appear at all in the DOM:
it is never a stand-in for the torch or for iron.

The game canvas has its own places: the **canvas item tip**, the **item marks** on an item's
icon, and the **board notice** (its pin head, wax seal, border and name), each with its rule under "UI
Chrome". They do not widen the DOM's three, and on the canvas too a rarity colour is never a fill and
never alone. *(Added by [FS-QE2QW](../../docs/specs/QE2QW-item-rarity-emphasis.md), 2026-11-08; the board
notice by [FS-S7HGK](../../docs/specs/S7HGK-notice-board-quests.md) §Change: The notice board window, W8,
2026-12-12.)*

---

## Typography

- **Display:** **Pirata One** (`--font-heading`, `.font-display`) — blackletter. Cinzel is
  dropped: a classical Roman serif reads *museum*, not *medieval*, and was a large part of why
  the platform read modern. Pirata One over UnifrakturMaguntia deliberately — authentic Fraktur
  is markedly harder to read, and blackletter legibility is the one user-facing risk here.
- **Body / values / labels / nav / buttons / inputs:** EB Garamond (`--font-body`) — old-style
  serif, genuinely legible. Unchanged; it was never the problem.

**Blackletter bound — both conditions, not either.** Blackletter is permitted only at
**≥ 28px** *and* only on these surfaces: **the logo, the hero, and the page `h1`.** Everything
else uses `--font-body`, including `h2` and below, nav, labels, buttons, table cells, badges and
footnotes. The size test alone is insufficient — `h2` tops out at 29px and would otherwise
qualify; 28px is the line that cleanly separates `h1` (29–32) from `h2` (24–29).

**`h1` is bone, one per view.** A blackletter `h1` takes the Atmosphere's gradient fill (see
Material & depth); a heading in the body face never does.

**The face is bound to `--font-heading`, and component code never names a face directly.** That
indirection is deliberate: if blackletter does not hold up in practice, the recorded fallback is
a warmer medieval serif (Grenze, MedievalSharp, IM Fell) and the swap is a two-file change.
- **Labels / meta:** uppercase, letter-spacing `0.05–0.1em`, `--color-text-dim`. A signature.
- **No emoji** in UI — use line icons or small carved/wax-seal badges.

Type scale (px, desktop; functional base ~14px). Prefer these steps:

| Step | Size / line | Use |
|---|---|---|
| Caption / meta | 12 / 16 | badges, hints, footer |
| Label | 13–14 / 18 | uppercase labels, nav |
| Body | 14–16 / 22 | body, values, inputs |
| Lead | 18 / 26 | card titles, item names |
| Title (`h2`) | 24–29 / 34 | section / page subheads |
| Page `h1` | 29–32 / 38 | page title (bone) |
| Hero | 40+ | splash only |

---

## Spacing, layout, radius

- **Base unit 4px.** Steps: `4 / 8 / 12 / 16 / 24 / 32 / 48`. Avoid arbitrary values.
- **Control padding:** buttons `~0.6rem 1.5rem`; inputs `~0.85rem 1rem`. **Card padding** `2rem`
  (`1.5rem` ≤ mobile).
- **Container:** centered, max `1400px`, `2rem` horizontal padding (`1rem` mobile).
- **Breakpoints:** primary mobile cut at **640px**; standard Tailwind `sm/md/lg/xl` above.
- **Radius:** `6px` buttons/inputs/small chips · `8px` cards/status · `10–12px`
  panels/modals/dropdowns · `full` pills & avatars. No oversized modern radii.

---

## Elevation, borders, motion

- **Shadows:** cards `0 8px 32px rgba(0,0,0,0.4)`; dropdowns/modals `0 10px 40px rgba(0,0,0,0.6)`.
  Deep and soft (crypt depth), never bright.
- **Glows (hover/focus):** structure-tinted `box-shadow` derived from `--color-brass` /
  `--color-brass-bright`, opacity `0.1–0.4`. A torch-tinted glow belongs only to the primary CTA
  (see the Atmosphere layer). Focus ring is `--focus-ring`, derived from the iron structure role
  (2px of `--color-brass-bright` at 70%, 5.49:1 on charcoal); it must stay plainly visible on the page.
  **Never neon.**
- **Borders:** 1px iron hairline (`--color-border`); raise to `--color-border-strong` on
  hover/focus/active.
- **Blur:** floating surfaces (header, dropdown, modal, card) use `backdrop-filter: blur(20px)`.
- **Motion:** micro `0.2s`, standard `0.3s ease`. Button/card hover `translateY(-2px)` + glow.
  Entrances slide in from where the surface belongs (`globals.css` "Entrances"): a drawer from
  the edge it docks to (`.enter-from-right`), a modal up from below (`.enter-from-below`), a
  dropdown down from its bar; the scrim fades (`.scrim-in`). `slideIn` for inline notes. Spinner =
  iron ring.
  Respect `prefers-reduced-motion: reduce`.

---

## Material & depth

The half this document never specified, and the reason a palette that already forbade neon
produced it anyway. **Medievalism comes from material and hue range, not from an accent colour.**
Flat dark surfaces plus one saturated hue will read as a dark web app with a brand colour no
matter how the hue is named. Material is what reads as a world: under Bone & Soot that is stone,
bone, soot and iron.

**Everything here is CSS. No image assets** — no textures, no 9-slice frames, no background
images. `public/` stays empty. That constraint is deliberate: the material layer must ship
without waiting on art.

### The five primitives

1. **Grain.** A single low-opacity noise field over the page, via an inline SVG
   `feTurbulence` `data:` URI. It breaks the flatness of large dark fills, which is what makes a
   dark page read as a surface rather than an absence. Keep it *barely* visible — if you can see
   the noise as noise, it is too strong. Grain shows more on neutral soot than it did on warm
   umber: the amber palette's opacity of `0.035` read as visible speckle on soot, so it is now
   **`0.025`** (FS-8TCN2 slice 3).
2. **Surface gradients.** Cards, panels, modals, header and dropdowns carry a shallow layered
   gradient so they read as carved stone or parchment rather than a flat fill. Subtle: a surface
   should look lit from somewhere, not shaded.
3. **Carved edges.** Inset shadows — a light top edge and a dark bottom edge, or the inverse for
   engraved — within the existing radius scale. This is what makes a panel read as cut *into*
   or *out of* material rather than pasted on it.
4. **Vignette.** The page edges darken. The world presses in at the borders of the light; this
   is the single cheapest way to make a screen feel torch-lit. Its strength is set by the
   Atmosphere layer below.
5. **Ornament.** Corner marks, iron rules, and dividers, drawn with borders and pseudo-elements.
   Small and sparse — ornament reads as craft in ones and twos, and as clutter in fives.

### Rules

- **Material is finish, never structure.** With grain, gradients and vignette all suppressed,
  every view must remain legible and correctly laid out. If suppressing the layer breaks a
  layout, that layout was depending on decoration.
- **It must degrade under user preference.** `prefers-reduced-transparency` resolves blurred
  translucent surfaces to opaque ones that still read as distinct layers; `forced-colors` must
  never leave text on an unreadable ground.
- **Grain has a measurable cost.** A full-page noise overlay composited under several
  `backdrop-filter: blur(20px)` surfaces is real compositing work. If it degrades scroll
  performance at high-DPI or large viewports, scope the grain to surfaces rather than the page
  — and say so, rather than shipping a quietly slower page.
- **No glow may read as emission.** Structure-tinted `box-shadow` at 0.1–0.4 opacity marks a
  hover or focus state. A glow bright enough to look like a light source is neon by another name.
  The Atmosphere's torch-tinted glows are the only glows that take the torch colour, and they are
  bounded below.

### The Atmosphere layer

The finish chosen with Bone & Soot (FS-8TCN2 §D): five pieces on top of the material layer. It is
part of "Material & depth", so every rule above applies to it, plus the bounds here.

| Piece | What it is | Where it may appear |
|---|---|---|
| **Hero title** | a vertical gradient fill from `--color-primary-bright` through `--color-primary` to a darkened primary, with a soft torch-tinted drop shadow and a hard 2px dark shadow | the landing hero `h1`, and any other page `h1` set in blackletter. Never a heading in the body face |
| **Hero glow** | a low-opacity radial glow in the torch colour, plus a faint structure-tinted glow rising from the bottom edge | hero sections only |
| **Section headings** | `h2` section titles in `--color-brass-bright` | any page. This is structure, not a second torch |
| **Primary CTA glow** | an inset bright-bone hairline and a soft outer torch-tinted glow | the primary CTA only, one per view. Secondary buttons get nothing |
| **Vignette** | the page vignette, deepened so the edges reach about 60% black | every page, as a fixed, pointer-events-none overlay below the header and popups |

**Everything is derived from tokens.** No piece introduces a raw colour. Gradients and glows are
built from `var(--color-*)`, for example with `color-mix()` (ADR-0025), so a palette change
carries the Atmosphere with it and its rules need no edits.

**It is finish, never structure.** With the whole layer removed, every view stays legible and laid
out the same.

**Fallbacks:**
- **`prefers-reduced-transparency`:** the gradient title falls back to solid `--color-primary`,
  and translucent surfaces resolve to opaque ones as above.
- **`forced-colors`:** the Atmosphere is suppressed entirely, and text sits on a readable ground.
- **No `background-clip: text`:** the title falls back to solid `--color-primary`, never to
  transparent text.
- **No `color-mix()`:** a derived glow or border degrades to the plain token or to transparent,
  decided per site. It never falls back to a raw value from the old palette.

**Why it does not breach "no glow may read as emission".** Emission is a saturated colour
spreading light across a ground with nothing else on it; that is how the amber palette read as
neon. The Atmosphere's glows differ in three ways, and those three ways are its bounds:

1. they take **bone**, a low-chroma light, not a saturated hue;
2. they stay at **low opacity**, on a ground the material layer already reads as a surface;
3. they appear **only where the torch already is** (the hero `h1`, the hero, the one primary
   CTA), so they add no new focal point.

A glow outside those places, a glow in a saturated colour, or a glow bright enough to light the
ground around it is a breach.

---

## Components

Barrowspire web UI is **custom Tailwind + CSS classes** (no shadcn — that's the Fireplace repo).
Prefer Tailwind utilities driven by the tokens above; extract a shared class only when a pattern
repeats; use a `cn()` helper for conditional classes.

**Buttons** — *Primary:* bone fill, dark text (`--color-bg-dark`), uppercase, letter-spacing
`0.1em`, radius 6, hover `translateY(-2px)`, with the Atmosphere's CTA glow (inset bright-bone
hairline, soft outer torch glow) (`.btn-primary`, `.login-button`). *Secondary:* transparent,
iron border, `text-dim` to `--color-text` on hover, never bone (`.btn-secondary`).
*Destructive:* oxblood. *Disabled:* opacity `0.5–0.6`, no transform. *Loading:* inline iron
spinner, stable width.

**Inputs / forms** — dark well derived from `--color-bg-darker` (about 80%), iron border `0.1`
to focus `0.4` plus the iron focus ring, bone-grey text, placeholder `--color-text-placeholder`,
radius 6. Label above: uppercase, `text-dim`, small.

**Cards & panels** — `bg-card`, 1px iron border, radius `8–12`, `backdrop-blur`, card shadow,
`2rem` padding. Interactive cards: hover raises border + faint glow + `translateY(-2px)`.

**Item card (marketplace — the List-a-relic item picker)**
- Layout (approved direction): thumb/icon · **rarity badge** (top-right) · **item name**
  (bone-grey, lead size) · thin iron divider · **stat row** (attack / crit / defense, each a
  line icon — not emoji). No price: the picker chooses a relic to list, it does not sell one.
- **Rarity** = top/left accent border in the rarity color + the badge + a faint rarity glow on
  hover. Card body stays dark soot (no rarity fill).
- Sizing: min width `~220–260px`, internal `gap-2/gap-3`, radius 8.
- States: default (border `0.15`) · hover (border-strong + lift + rarity glow) · focus-visible
  (iron ring) · owned/disabled (reduced opacity + "Owned" badge on the card).

**Item grid** — the **List-a-relic item picker** (the player's own relics, one to choose) keeps
the card grid: responsive `grid` `auto-fill minmax(220px, 1fr)`, gap `1rem–1.25rem`; collapses
to 1–2 cols ≤640px. A relic already listed or in escrow is the owned/disabled card state, with a
"Listed" or "In escrow" badge on the card.

**Filter / toolbar bar** — search input (left) · **filter chips** (rarity/type/slot) as pills
(iron border; active = iron bright for every chip, rarity included: a rarity chip names its
tier by label, never by rarity color; never bone, which the view's CTA already holds) · **sort** dropdown (right), or the column headers where the view
is the listing table. Sticky under the header when long.

**Badges & pills** — small, uppercase, letter-spacing, radius `3–4`. Rarity badge uses the rarity
color (text or hairline on a dark chip). Status badges (New/Owned/Sold) share the shape.

**Price display** — tabular number, muted currency/coin glyph. **Bone-grey** wherever prices
repeat (the listing table); **bone** only as the view's focal price in the item detail modal (the
"one torch").

**Tabs / segmented control** — underline-on-active or iron-outlined segments; active =
**iron bright** text and underline, never bone (the view's primary CTA already holds the torch;
the All / Mine toggle is a segmented control).

**Listing table (marketplace — the listing browser)** — the Bazaar browses listings as a
**table**, not a card grid: a buyer compares many relics on a few facts (price, time left,
rarity), and columns line those facts up where a grid scatters them.
- **Rows** on `bg-card`, an iron hairline between them; hover raises the row to `bg-card-2`. A
  row is one listing and activates (click, Enter) to open the item detail modal.
- **Columns:** Item (icon · name · rarity badge) · Type or slot · Current price · Bids · Time
  left · Action. Price, bids and time left are right-aligned, tabular figures. The action cell
  holds the row's CTA, or plain text ("Your listing", "Sign in to bid").
- **Sort** from the column headers — price, time left, rarity — with the active column and its
  direction shown (a Heroicons chevron plus `aria-sort`), never by colour alone. Default: time
  left, ascending.
- **Filter chips** above the table, per the toolbar bar below: the five rarity tiers and item type,
  every active chip iron bright: a rarity chip carries its tier by label, not colour.
- **Accent edge:** a 2–3px left edge in the row's rarity colour; the only rarity colour on the
  row besides the badge and the faint hover glow.
- **Price** in the table is **bone-grey** with the muted `⟡` glyph, and no bone anywhere in a row,
  so a column of prices does not become a column of torches. The price turns bone only in the
  detail modal, where it is the view's focal number.
- **Loading:** skeleton rows at row height, iron shimmer. **Empty:** the muted copy and one
  action, in the table's place.
- Keyboard: rows are focusable in order with a visible iron focus ring; headers are buttons.
  Targets ≥40px. Below 640px the lesser columns (type, bids) drop, never the price or time left.

**Modal / item detail** — `bg-card` (or `bg-darker`), iron border, `blur(20px)`, deep shadow,
radius `10–12`, rises in from below (`.enter-from-below`) over a fading scrim; close top-right;
trap focus; `Esc` closes.

**Feedback** — *inline:* error → oxblood tint, copy in `--color-danger-text`
(`.login-error`); success → **bone/iron, not green** (success uses the torch,
per palette rules). *Toasts:* dark panel, iron border, auto-dismiss. *Empty state:* muted
bone-grey copy + one action ("The coffers are bare — return after the next delve"). *Loading:*
skeletons shimmer with a faint **iron** sweep, never a bright one; spinner = iron ring.

**Tooltips** — dark chip, iron hairline, small bone-grey text, short delay.

---

## Iconography

Clean **line icons** (`@heroicons/react`, already a dep), `18–24px`, stroke, bone-grey (bone
only inside one of the four torch uses),
consistent grid & weight. Prefer small carved/wax-seal badges over emoji. **No emoji in UI.**

---

## Voice & tone (web)

- Reuse the player/Spire lore (Part I copy voice). Marketplace naming may lean lore — "The
  Trove" / "Bazaar of the Deep"; items are "relics/plunder"; currency is "gold".
- **Money-clarity exception:** for real-money flows, use unambiguous verbs
  ("Buy", "Pay", the price) over lore — never hide a paid action behind flavor. Reserve
  "Acquire/Claim" for in-game-currency purchases.

---

## Accessibility

- **Contrast:** every text token, and bone, must clear 4.5:1 on soot (browser figures in the
  contrast floor table). **Text on bone fills is `--color-bg-dark`**
  (`#121212`), never white. No body text on saturated fills.
- **Never rely on rarity color alone** — always pair with the text label.
- **Focus-visible** iron ring on every interactive element; full keyboard path through grid,
  filters, and modal (tab/arrow, `Esc` to close, focus trap in dialogs).
- **Targets** ≥ `40px`. Honor `prefers-reduced-motion`.

---

## Known drift (fix toward this doc; do not extend)

`globals.css` carried **off-palette, pre-barrow leftovers**. FS-SWMNW migrates them; this list is
kept as the record of what was wrong, not as outstanding work:
- `body { color: #fff }` → **vellum `#cdbf9a`** (`--color-text`). Pure white is too cold.
- Cold **bluish** text `#e0e8f0` (`.profile-name`, `.sub-plan-name`) and `#889aaa`
  (`.sub-feature-item`) → **vellum / vellum-dark**.
- Pink error text `#ff6688` (`.profile-error`, `.sub-error`) → **oxblood** family.
- Neon purple `#bf5fff` in the landing rarity map, mint `#4ecca3` and `#0f0f23` in the Stripe
  Elements appearance object, cyan `#00d4e6` in the notification bell gradient.
- **Tokens only, no raw hex.** This is now ADR-0013 and is enforced by a lint fence, not by
  attention. A new UI colour is a token in `globals.css` `:root` *and* the UI table in `theme.ts`
  first, then referenced (ADR-0025).
- **Raw rgba triples of the amber palette** outside `:root` (brass, arcane, oxblood, amber, the
  umber surfaces, the warm highlights and darks, and leftover cold blues) slipped past the hex
  fence. FS-8TCN2 §B.11 retired them in slice 2 (I-8TCN2-2): each became a token or a
  `color-mix(in srgb, var(--color-*) N%, transparent)` derived from one, the warm darks became
  the three `--color-bg-*` ground tokens, and the cold blues folded into the nearest warm token.
  The fence now rejects non-neutral `rgb()` / `rgba()` literals outside `:root`, in CSS and in
  TS/TSX alike.

---

## Implementation notes

- **Tailwind v4** (CSS-first). UI tokens live in `globals.css` / `@theme` so utilities resolve;
  the existing `--color-*` vars are the pattern.
- Keep `:root` and the UI table in `theme.ts` agreeing: they are the UI palette in two forms (CSS
  variables and JS strings). `BARROW` / `BARROW_HEX` are the game palette and do not track them
  (ADR-0025). Nothing forces `:root` and the UI table to agree except review: the fence proves a
  colour came from *a* palette, not from the right one.
- Reuse existing class patterns (`.btn-primary`, `.login-*`, `.profile-*`, `.sub-*`) as the
  reference implementation; the marketplace should read as the same family.
