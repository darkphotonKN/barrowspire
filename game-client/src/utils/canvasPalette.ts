/**
 * The Age of Barrowspire — semantic palette for the Phaser canvas.
 *
 * Scenes name **what a thing is**, never what colour it is: `palette.door`,
 * not `BARROW_HEX.slate`. A hex at a call site says nothing about whether that
 * colour is right for a door; a name does, and it makes a retheme one file
 * instead of a sweep across 4.4k lines.
 *
 * Every value here resolves from `BARROW_HEX` (ADR-0013). Shades and tints are
 * **derived**, not typed in — that keeps this module free of new hex literals
 * and makes the shading relationship explicit instead of forty magic numbers.
 *
 * Colour in gameplay is a **readability channel, not emphasis** — see
 * docs/design-guideline.md "Gameplay accent". Amber means *interactable* and
 * repeats as often as there are interactables; it is not the web platform's
 * one-torch rule, deliberately.
 */

import { BARROW_HEX, TINT_IDENTITY } from "./theme";

// ── Derivation helpers ────────────────────────────────────────────────────

/** Mix two 0xRRGGBB colours. `t` of 0 returns `a`, 1 returns `b`. */
export function mix(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

/** Two multiply tints as one: `a` then `b` over the same pixels. */
export function multiply(a: number, b: number): number {
  const ch = (shift: number) => Math.round((((a >> shift) & 0xff) * ((b >> shift) & 0xff)) / 255);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Darken toward the deepest base. Shadow sides, recesses, undersides. */
export function shade(color: number, amount = 0.35): number {
  return mix(color, BARROW_HEX.pitch, amount);
}

/** Lighten toward vellum. Lit edges, highlights, raised faces. */
export function tint(color: number, amount = 0.25): number {
  return mix(color, BARROW_HEX.vellum, amount);
}

/**
 * A colour's hue lifted (or sunk) so its brightest channel is `value` of full: a multiply that
 * keeps a token's channel ratio. A tint or an ambient can only darken, and every token is darker
 * than daylight needs, so they take a token's hue rather than its value.
 */
export function atValue(color: number, value: number): number {
  const c = [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff];
  const scale = (value * 255) / Math.max(...c, 1);
  const [r, g, b] = c.map((v) => Math.min(255, Math.round(v * scale)));
  return (r << 16) | (g << 8) | b;
}

/** `0xRRGGBB` -> `"#rrggbb"`, for the 2D-canvas generators that take CSS strings. */
export function toCss(color: number): string {
  return `#${color.toString(16).padStart(6, "0")}`;
}

/** `0xRRGGBB` + alpha -> `"rgba(r, g, b, a)"`, for soft glows and washes. */
export function rgba(color: number, alpha: number): string {
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** One reliquary bar's liquid ramp (`palette.hudBarRamp`): every tone from its channel's colour and a darker anchor in its family. */
export interface BarRamp {
  light: number;
  lit: number;
  body: number;
  deep: number;
  foot: number;
  trough: number;
  chip: number;
  spark: number;
}

function barRamp(lit: number, anchor: number): BarRamp {
  return {
    light: tint(lit, 0.38),
    lit,
    body: mix(lit, anchor, 0.32),
    deep: mix(lit, anchor, 0.68),
    foot: shade(anchor, 0.35),
    trough: shade(anchor, 0.68),
    chip: tint(lit, 0.5),
    spark: tint(lit, 0.62),
  };
}

// ── The canvas palette ────────────────────────────────────────────────────

/** Slate warmed a little toward barrow earth: grey stone, neither cold nor brown. */
const FALLBACK_STONE = mix(BARROW_HEX.slate, BARROW_HEX.barrowDeep, 0.3);

/**
 * The class book's pigments, `palette.bookPigment` (below): one table, so the book's world effects
 * (`palette.bookEffect`) read their pigments through it and never from the tokens (ADR-0094, ADR-0098).
 */
const BOOK_PIGMENT = {
  verdigris: BARROW_HEX.pigmentVerdigris,
  ochre: BARROW_HEX.pigmentOchre,
  madder: BARROW_HEX.pigmentMadder,
  lapis: BARROW_HEX.pigmentLapis,
  bone: BARROW_HEX.pigmentBone,
  /** A locked page's ground (ADR-0095): flat warm near-ink, what a dim page sinks toward. */
  lockedGround: BARROW_HEX.pigmentLockedGround,
  /** The rim under the pointer (ADR-0095): the HUD's bright brass. */
  rimLit: BARROW_HEX.brassBright,
} as const;

export const palette = {
  // -- Ground and structure. Barrow earth and cold stone; the world is
  //    lit only where a torch reaches it.
  ground: BARROW_HEX.barrowDeep,
  groundAlt: shade(BARROW_HEX.barrowDeep, 0.2),
  floor: BARROW_HEX.barrowBrown,
  floorShade: shade(BARROW_HEX.barrowBrown),
  wall: BARROW_HEX.slate,
  wallShade: shade(BARROW_HEX.slate),
  wallLight: tint(BARROW_HEX.slate, 0.18),
  wallTop: BARROW_HEX.slateLight,
  mapBackground: BARROW_HEX.charcoal,
  mapEdge: BARROW_HEX.pitch,
  /**
   * The run floor without its baked art (FS-8RBQY §B.8): neutral dark stone, grey rather than
   * warm or cold, its joints a step darker. Never the old metal floor.
   */
  fallbackStone: FALLBACK_STONE,
  fallbackStoneJoint: shade(FALLBACK_STONE, 0.4),

  // -- Interactables. Amber, per the gameplay accent rule: the player can
  //    do something with each of these. Repetition here is correct.
  interactable: BARROW_HEX.amber,
  interactableBright: BARROW_HEX.amberBright,
  door: BARROW_HEX.barrowBrown,
  doorBand: BARROW_HEX.brass,
  doorLocked: BARROW_HEX.oxblood,
  container: BARROW_HEX.barrowDeep,
  containerLid: BARROW_HEX.brass,
  switchOff: BARROW_HEX.slate,
  switchOn: BARROW_HEX.amber,
  escapeDoor: BARROW_HEX.brass,
  escapeGlow: BARROW_HEX.amberBright,
  /**
   * The way out at the fallen top boss (FS-R82P4 §E R18): the escape door's open frame under a pale
   * cast, cold stone washed half toward vellum, so it reads as the door's kin and not the door.
   */
  wayOutTint: tint(BARROW_HEX.slateLight, 0.5),
  /**
   * The pool the way out stands in (FS-R82P4 §E R18): pale vellum, the day past the door, so it reads
   * apart from the floor's amber sconces and the stairs' warm pool.
   */
  wayOutLight: BARROW_HEX.vellum,
  /**
   * The pool an unlocked or open escape door stands in (FS-36KZS §G R38): cold light, necrotic's teal
   * paled toward vellum, as the baked arch's spill is; never amber, which means interactable.
   */
  escapeDoorLight: mix(BARROW_HEX.necrotic, BARROW_HEX.vellum, 0.4),
  /**
   * The hub's stash chest (FS-VPD8Y R32): the run's chest under a slight brass cast, stood on a
   * dark plate with a brass trim, so it reads as the town's and not a run's coffer. Not amber:
   * its "Stash" marker carries the interactable channel.
   */
  stashChestTint: tint(BARROW_HEX.brass, 0.6),
  stashChestPlate: BARROW_HEX.umber,
  stashChestTrim: BARROW_HEX.brassBright,
  /**
   * A challenge room's locked reliquary (FS-9TR4A §F R38): the run's chest under a cold iron cast,
   * half a cast of slate, the coldest open stone, so the chest dims to grey iron and reads as a lock
   * and not a coffer to be had for a reach. Only open rows: never a tree hue (canvasPalette.test.ts).
   */
  reliquaryIron: mix(TINT_IDENTITY, BARROW_HEX.slate, 0.5),
  /** The reliquary key (R38): the stair key under a light brass cast, its kin and not the stair's key. */
  reliquaryKeyBrass: tint(BARROW_HEX.brassBright, 0.2),
  /**
   * A challenge vault's portcullis (R38): the stairs gate's look under an iron cast, a lighter one of
   * pale slate, so it reads as the gate's kin in cold iron and not the floor's gate.
   */
  portcullisIron: mix(TINT_IDENTITY, BARROW_HEX.slateLight, 0.45),
  /** The winch that raises it (R38): the seal's lever under a dark iron cast, deeper slate than the reliquary's. */
  winchIron: mix(TINT_IDENTITY, BARROW_HEX.slate, 0.65),
  /**
   * A wall clue (FS-0CQS4 §G R42): the mural's sprite under a pale parchment cast, so a scratch on the
   * wall reads as the mural's kin and not the mural. Only open rows: never a tree hue (canvasPalette.test.ts).
   */
  wallClueVellum: BARROW_HEX.vellum,
  /**
   * A mystery wall's code-drawn look (FS-36KZS §F R37, `mysteryWall.ts`), all stone and none of it
   * amber (the reveal key's outline says it can be worked): its hairline seam a pitch-dark joint with
   * a lip lit from screen-left beside it, as the bake's key light falls; its cracks the same dark
   * opening wider; and the grit sifting from them pale stone dust.
   */
  mysteryWallSeam: mix(BARROW_HEX.pitch, BARROW_HEX.slate, 0.25),
  mysteryWallSeamLit: tint(BARROW_HEX.slateLight, 0.25),
  mysteryWallCrack: BARROW_HEX.pitch,
  mysteryWallDust: mix(BARROW_HEX.slateLight, BARROW_HEX.vellumDark, 0.5),
  /** Stairs up (FS-F6F88 req 30): cold stone treads, amber nosing so they read as climbable. */
  stairsTread: BARROW_HEX.slate,
  stairsRiser: shade(BARROW_HEX.slate),
  stairsNosing: BARROW_HEX.amber,
  /**
   * A drop pile (FS-4R9M9 req 61): grave materials, a slain thing's remains on barrow earth, with
   * one amber glint of the loot in it, because the player can take from it.
   */
  dropPileEarth: shade(BARROW_HEX.barrowDeep, 0.15),
  dropPileRag: mix(BARROW_HEX.slate, BARROW_HEX.barrowBrown, 0.5),
  dropPileBone: BARROW_HEX.vellumDark,
  dropPileBoneShade: shade(BARROW_HEX.vellumDark, 0.4),
  dropPileGlint: BARROW_HEX.amber,
  /**
   * A tomb's grave gold (FS-RSRDG §E R34): the sparkle twinkling over a gold heap above the light-map,
   * the purse's bright brass lifted pale, as the gold icon's glint. Never amber: gold heaps are
   * dressing, nothing to act on.
   */
  graveGoldGlint: tint(BARROW_HEX.brassBright, 0.5),
  /**
   * The run currencies' code-built icons (FS-T60CR §F R30, `src/render/art/currencyIcons.ts`):
   * gold is the purse's brass; a diamond is a cold bone-white stone, vellum drawn toward the pale
   * stone, with a vellum crown and glint and an ash-grey shaded side; fulgurite is lightning-fused
   * sand, barrow earth drawn toward darkened vellum with a bone spark warmed by brass. Only the
   * barrow ramp's open rows: never a tree hue or a book pigment (ADR-0098, canvasPalette.test.ts),
   * never amber (interactable). No colour is shared between two currencies, so each reads apart at
   * 18px.
   */
  currency: {
    goldRim: shade(BARROW_HEX.brass, 0.15),
    goldFace: BARROW_HEX.brassBright,
    goldGlint: tint(BARROW_HEX.brassBright, 0.5),
    diamondCrown: mix(BARROW_HEX.vellum, BARROW_HEX.slateLight, 0.2),
    diamondBody: mix(BARROW_HEX.vellum, BARROW_HEX.slateLight, 0.35),
    diamondShade: mix(BARROW_HEX.slateLight, BARROW_HEX.vellum, 0.3),
    diamondGlint: BARROW_HEX.vellum,
    fulguriteBody: mix(BARROW_HEX.barrowBrown, BARROW_HEX.vellumDark, 0.45),
    fulguriteShade: mix(BARROW_HEX.barrowBrown, BARROW_HEX.vellumDark, 0.15),
    fulguriteSpark: mix(BARROW_HEX.vellum, BARROW_HEX.brassBright, 0.2),
  },
  /**
   * The party's carried keys' bag icons (FS-310T5 §B R10, `src/render/art/keyIcons.ts`): the stair key
   * cold, heavy iron, the pale stone lifted toward vellum; the reliquary key the stair key's brass kin
   * (FS-9TR4A R38); the cage key rough iron, barrow earth through it like rust, hung on a grey iron
   * ring. Only the barrow ramp's open rows (canvasPalette.test.ts), never amber: a key cell takes no
   * action (R13). Each key wears its own colours, so the three read apart in a bag cell.
   */
  keyIcon: {
    stairIron: mix(BARROW_HEX.slateLight, BARROW_HEX.vellum, 0.32),
    stairShade: mix(BARROW_HEX.slate, BARROW_HEX.slateLight, 0.5),
    stairLit: mix(BARROW_HEX.slateLight, BARROW_HEX.vellum, 0.62),
    reliquaryBrass: mix(BARROW_HEX.brassBright, BARROW_HEX.vellum, 0.12),
    reliquaryShade: BARROW_HEX.brass,
    reliquaryLit: tint(BARROW_HEX.brassBright, 0.55),
    cageRing: mix(BARROW_HEX.slateLight, BARROW_HEX.vellumDark, 0.35),
    cageIron: mix(BARROW_HEX.barrowBrown, BARROW_HEX.vellumDark, 0.32),
    cageRust: mix(BARROW_HEX.barrowBrown, BARROW_HEX.slate, 0.45),
  },

  // -- Safe / friendly. Arcane green.
  safe: BARROW_HEX.arcane,
  safeDeep: BARROW_HEX.arcaneDeep,

  // -- Restoring a resource takes that resource's own colour, so healing is health's red: the
  //    HP bar's lifted oxblood (design-guideline "Gameplay accent", amended by FS-KZC92).
  heal: BARROW_HEX.oxbloodText,

  // -- Damage / danger / hostile. Oxblood.
  damage: BARROW_HEX.oxblood,
  damageBright: tint(BARROW_HEX.oxblood, 0.35),
  /**
   * An unsafe find in a run (FS-18Z5F R36): the inner edge of its bag cell or worn slot and its
   * tip note. The danger channel, lifted as the HP bar is, since raw oxblood vanishes on a dark
   * well; an inner edge, so it never reads as the rarity edge down the left side.
   */
  unsafeFind: BARROW_HEX.oxbloodText,
  /**
   * An item on the Bazaar, listed or its sale settling (FS-GTNP8 R4–R5): its tip note and the
   * listed mark in its well's corner. The danger channel, the same lifted oxblood as an unsafe
   * find's, since raw oxblood vanishes on a dark well.
   */
  listed: BARROW_HEX.oxbloodText,
  /**
   * A board quest's time left in its last 30 minutes (FS-S7HGK §Change: Board quests expire, owner 2026-12-12):
   * the tracker's and the quest log's label, the notice board's countdown and its pane's label. The danger
   * channel, the same lifted oxblood as an unsafe find's, since raw oxblood vanishes on a dark panel.
   */
  timeLeftUrgent: BARROW_HEX.oxbloodText,
  hostile: BARROW_HEX.necrotic,
  /**
   * A burning trail (FS-4R9M9 req 36, 61): fire that harms monsters, so the damage family: a
   * scorched oxblood bed, ember flame, an ember-red core. Never amber, which means interactable.
   */
  trailScorch: shade(BARROW_HEX.oxblood, 0.3),
  trailFlame: BARROW_HEX.ember,
  trailCore: mix(BARROW_HEX.ember, BARROW_HEX.oxbloodText, 0.35),

  // -- HUD. Vellum reads, brass frames. Never amber unless it is a control
  //    the player can actually act on.
  hudText: BARROW_HEX.vellum,
  hudLabel: BARROW_HEX.vellumDark,
  hudFaint: BARROW_HEX.vellumFaint,
  hudPanel: BARROW_HEX.umber,
  hudPanelDeep: BARROW_HEX.charcoal,
  frame: BARROW_HEX.brass,
  frameBright: BARROW_HEX.brassBright,
  /**
   * The watched teammate's name in the spectate switcher (FS-QPDKN § Change: The party death flow and the
   * spectate switcher; the owner, 「直接顯示黃色名字」, 2026-11-14): the HUD's bright brass, the gold nearest the
   * owner's yellow that is not amber, since a name is read, not acted on (amber is the switcher's arrows').
   */
  watchedName: BARROW_HEX.brassBright,
  /**
   * A lore line's three tones (FS-XWHZP §B R8): the world speaking in parchment, dread in the
   * lifted oxblood, hope in a lantern gold (never amber: a line is nothing to act on). Its dust
   * fades to `loreFade`; a dread line's embers go from `loreEmber` to `loreEmberDeep`; its shadow
   * is `loreShadow`.
   */
  loreText: BARROW_HEX.vellum,
  loreDread: BARROW_HEX.oxbloodText,
  loreHope: BARROW_HEX.brassBright,
  loreFade: BARROW_HEX.vellumDark,
  loreEmber: BARROW_HEX.ember,
  loreEmberDeep: BARROW_HEX.oxblood,
  loreShadow: BARROW_HEX.pitch,
  /**
   * The experience bar and the level-up cue (FS-BDA7X req 42, 43): progress is neither an
   * interactable, a friend nor a harm, so it takes the HUD's bright brass, never amber.
   */
  xpFill: BARROW_HEX.brassBright,
  xpTrack: BARROW_HEX.charcoal,
  /**
   * The minimap's ground (FS-SRA9J §E.22, FS-56CKV §A.4–§A.5): every seen region, explored or
   * visible, in the walls' dark stone, one fill, so the region the party stands in is not lit up;
   * the seen rooms' walls outlined in the walls' lit stone lifted toward vellum. Fill over the
   * backing and line over the fill each keep 1.3:1 (`minimap.test.ts`). Stone, not amber or the
   * ally green: the minimap's glyphs and dots keep those channels. The edge is a token of its own,
   * kept from when it had to clear a lighter fill too.
   */
  minimapExplored: BARROW_HEX.slate,
  minimapEdge: tint(BARROW_HEX.slateLight, 0.3),
  levelUp: BARROW_HEX.brassBright,
  /**
   * The resource bars' channel colours (FS-8AY7S req 23): the party frames' compact bars fill in them,
   * and each is the `lit` tone of its reliquary ramp (`hudBarRamp`) on the player's own bars. Health is the oxblood
   * channel, lifted as the marker HP bar is, since raw oxblood vanishes on the dark track. Mana
   * keeps the necrotic blue-green the old MP bar had. Stamina is worn parchment-gold: the neutral
   * HUD family, apart from health, mana and the bright-brass XP bar, never amber (not actionable)
   * nor arcane green (allies, healing). A held parry charge is a bright-brass stud; an unknown kind
   * draws in the plain label tone.
   */
  hudTrack: BARROW_HEX.charcoal,
  hudHealth: BARROW_HEX.oxbloodText,
  hudMana: BARROW_HEX.necrotic,
  hudStamina: mix(BARROW_HEX.vellum, BARROW_HEX.brass, 0.35),
  hudParry: BARROW_HEX.brassBright,
  hudResourceOther: BARROW_HEX.vellumDark,
  /**
   * The poison tint (FS-5FZ4J §J R55): the health fill of a poisoned player's own bar and of a
   * teammate's overhead bar while `poisoned_for` is set, in the gas vent's sour bile-olive (the
   * bake's BILE, I-5FZ4J-8): arcane green warmed toward bright brass and dulled toward vellum, so it
   * never reads as arcane green's safe and friendly, nor as health's oxblood.
   */
  poisoned: mix(mix(BARROW_HEX.arcane, BARROW_HEX.brassBright, 0.45), BARROW_HEX.vellumDark, 0.35),
  /**
   * The Blessing's status mark (FS-5FZ4J §J R55): the hallowed altar's gold (I-5FZ4J-8), bright brass
   * paled toward vellum, so it reads as a boon held, never as amber's "act on this" (the mark is only
   * hovered) nor as arcane green's ally.
   */
  blessed: mix(BARROW_HEX.brassBright, BARROW_HEX.vellum, 0.35),
  /**
   * The reliquary bars: the player's own Health and resource bars as a carved plate with a sunken,
   * brass-bezelled channel per bar, each filled like a vial and set into an emblem socket. One ramp
   * per channel, every tone from that channel's own colour (`lit`, the colour the HUD has always
   * filled in) and a darker anchor in its family, so the channel's hue still reads: `light` the
   * liquid's specular top and leading edge, `body` its middle, `deep` and `foot` its underside,
   * `trough` the channel's empty run (the missing reads in the channel's own dark, never black),
   * `chip` what a loss just took, `spark` motes, bubbles and glints.
   */
  hudBarRamp: {
    health: barRamp(BARROW_HEX.oxbloodText, BARROW_HEX.oxblood),
    mana: barRamp(BARROW_HEX.necrotic, shade(BARROW_HEX.necrotic, 0.5)),
    stamina: barRamp(mix(BARROW_HEX.vellum, BARROW_HEX.brass, 0.35), BARROW_HEX.brass),
    parry: barRamp(BARROW_HEX.brassBright, BARROW_HEX.brass),
    unknown: barRamp(BARROW_HEX.vellumDark, BARROW_HEX.barrowDeep),
    poisoned: barRamp(
      mix(mix(BARROW_HEX.arcane, BARROW_HEX.brassBright, 0.45), BARROW_HEX.vellumDark, 0.35),
      shade(BARROW_HEX.arcaneDeep, 0.2),
    ),
  },
  /** The reliquary plate and its brass: the stone, its lit and shadowed edges, the bezel's three tones and a socket's well. */
  hudPlate: BARROW_HEX.umber,
  hudPlateLit: tint(BARROW_HEX.umber, 0.1),
  hudPlateDeep: BARROW_HEX.pitch,
  hudBezel: BARROW_HEX.brass,
  hudBezelLit: BARROW_HEX.brassBright,
  hudBezelShade: shade(BARROW_HEX.brass, 0.55),
  hudSocket: BARROW_HEX.pitch,
  /**
   * Contract Settled's status mark (FS-4EC7Z §G R34): the mercenary's blood-price, an ember steel
   * paled toward vellum, so the two crossed blades read as a damage boon held, apart from the
   * Blessing's gold, never as amber's "act on this" nor as oxblood's harm done.
   */
  contractSettled: mix(BARROW_HEX.ember, BARROW_HEX.vellum, 0.4),

  /**
   * The chat window (FS-WJGFJ R30): one stream, told apart by colour. The user's hues mapped
   * onto the ramp: area white = vellum, world light blue = necrotic, party green = arcane,
   * whisper purple = umbra lifted, trade orange = ember (never amber: chat text is not an
   * interactable), the system line in the label tone. Each is tinted only as far as it needs
   * to clear 4.5:1 on the HUD panel; `chatWindowLayout.test.ts` holds that line.
   */
  chatPanel: BARROW_HEX.umber,
  chatArea: BARROW_HEX.vellum,
  chatWorld: tint(BARROW_HEX.necrotic, 0.2),
  chatParty: tint(BARROW_HEX.arcane, 0.15),
  chatWhisper: tint(BARROW_HEX.umbraLight, 0.3),
  chatTrade: tint(BARROW_HEX.ember, 0.25),
  chatSystem: BARROW_HEX.vellumDark,
  /**
   * The window's finer frame (FS-WJGFJ Amendment 2026-10-31): a shown channel's tab sits on a
   * ground darker than the panel, underlined in its channel's colour, never a lighter fill, which
   * would pull the channel colours under 4.5:1. The input row is the darkest ramp token, the
   * near-black the user asked for (never #000). The divider and the hairlines are brass.
   */
  chatTabOn: BARROW_HEX.charcoal,
  chatInputGround: BARROW_HEX.pitch,
  chatRule: BARROW_HEX.brass,

  // -- Rarity (FS-4R9M9 R59): data, not emphasis. The DOM's --rarity-* ramp, matched by token
  //    name (src/marketplace/rarity.ts). Per the guideline's canvas item tip rule (FS-QE2QW) it
  //    colours an item tip's name, badge and accent edge and a Runed or Fabled tip's border and
  //    halo, and an icon's rarity marks; never a heading or a fill.
  rarity: {
    common: BARROW_HEX.rarityCommon,
    uncommon: BARROW_HEX.arcane,
    rare: BARROW_HEX.necrotic,
    epic: BARROW_HEX.rarityRuned,
    legendary: BARROW_HEX.rarityFabled,
  },

  /**
   * The passive tree's hues (FS-8RZ51 §Change: A lit node glows in its own colour, L4–L6; ADR-0089):
   * the colour a lit node's picture and its halo wear, by what the node gives, never by its state.
   * Health and fire reuse their own channels (the HP bar's lifted oxblood, the shared ember); mana is
   * the tree's own clearer teal, not the mana bar's greyish necrotic, which stays the bar's; a
   * resource refund is the HUD's bright brass lifted to a pale gold and turned a fifth of the way to
   * the tree's teal, so its halo stands clear of a plate's brass edge (L11: 0.06 OKLab off the bright
   * brass, where the pale gold alone stood 0.047 off it); the rest are the tree's own bases. Never amber (interactable), never arcane green (allies, healing),
   * never one of fire's own three (theme.test.ts). Read by the tree's pictures alone.
   */
  treeHue: {
    health: BARROW_HEX.oxbloodText,
    power: BARROW_HEX.copper,
    fire: BARROW_HEX.ember,
    defence: BARROW_HEX.steelBlue,
    mana: BARROW_HEX.teal,
    speed: BARROW_HEX.frost,
    movement: BARROW_HEX.verdigris,
    crit: BARROW_HEX.amethyst,
    refund: mix(tint(BARROW_HEX.brassBright, 0.5), BARROW_HEX.teal, 0.2),
    steel: BARROW_HEX.silver,
  },

  /**
   * The class book's pigments (FS-X2CMM R45, ADR-0094, inked by ADR-0095): a page roundel's ground wears
   * one main pigment by what the page does (light and finding ochre, movement and air lapis, binding and
   * blood madder, growth, beasts and cures verdigris), never by its class, and its picture is bone.
   * ADR-0098: two readers and nothing else. The page roundels (`src/ui/pageRoundel.ts`) read this table;
   * the book's own world effects read their pigments only through `bookEffect`, below, each in the
   * pigment of the page that made it. No other HUD element, creature, fixture or effect reads them.
   */
  bookPigment: BOOK_PIGMENT,
  /**
   * The class book's open tome (FS-X2CMM §Change: Illuminated pages and the open tome, C3–C5): a
   * two-page vellum spread in a dark leather binding, the vellum falling from its middle tone near the
   * spine to its edge tone at the outer edges, a gutter shadow at the fold, and its inks: dark ink for a
   * page's name, a muted brown for costs and hints, madder-brown for the title and the shown page's
   * name. A row under the pointer takes a soft wash of the dark vellum. Read by `classBookStyle.ts`.
   */
  bookTome: {
    leather: BARROW_HEX.tomeLeather,
    /** The binding's edge and the pages' outline: the leather deepened. */
    leatherEdge: shade(BARROW_HEX.tomeLeather, 0.45),
    /** The binding's top-lit rim. */
    leatherLit: mix(BARROW_HEX.tomeLeather, BARROW_HEX.tomeVellumEdge, 0.18),
    vellumEdge: BARROW_HEX.tomeVellumEdge,
    vellumMiddle: BARROW_HEX.tomeVellumMiddle,
    gutter: BARROW_HEX.tomeGutter,
    ink: BARROW_HEX.tomeInk,
    inkMuted: BARROW_HEX.tomeInkMuted,
    title: BARROW_HEX.tomeInkMadder,
    wash: BARROW_HEX.vellumDark,
  },

  /**
   * The notice board window (FS-S7HGK §Change: The notice board window, W7, W11; owner 2026-12-12, old and
   * worn, then darker real-grained wood, real nails and parchment): its old dark coffee-brown board, the iron
   * nails in it, the parchment pinned to it, the ink written on it, and the stamps. Painted in code from the
   * barrow ramp (`noticeBoardArt.ts`): the wood's rings between a coffee earlywood and a near-black latewood,
   * grey where it weathered, black in its gaps and holes, rust round its nails; the papers aged vellum in three
   * hues (pale, warm toward brass, ashen toward slate) held in one brightness band, so no paper reads dimmer than
   * another (painted, their means within 0.04 of one another; the faded ink, at its least strength, clears 4.5:1
   * on the darkest paper under the words, `noticeBoardArt.test.ts`), burnt brown at their
   * edges; the ink the ramp's ink faded toward brown, the stamps a dried red ink between oxblood and its lifted
   * text tone. A notice's pin head, wax seal, border and name take its rarity's colour (`rarity`), never these;
   * the ready glow and "?" are the quest marks' (`markerFunction`). Read only by the notice board's drawing
   * (`NoticeBoardPanel.ts`, `noticeBoardArt.ts`, `noticeBoardTextures.ts`).
   */
  noticeBoard: {
    /** The planks' earlywood, the paler part of each ring: an old, dark coffee brown. */
    wood: mix(BARROW_HEX.barrowBrown, BARROW_HEX.tomeLeather, 0.45),
    /** The latewood, each ring's dark band, and the knots. */
    woodGrain: shade(BARROW_HEX.tomeLeather, 0.5),
    /** A plank's lit top edge and the fresh broken wood of a chip. */
    woodLit: mix(BARROW_HEX.barrowBrown, BARROW_HEX.brass, 0.3),
    /** The gaps between the planks and the holes through them. */
    woodGap: shade(BARROW_HEX.pitch, 0.4),
    /** Wood weathered toward grey in patches. */
    woodWeather: mix(BARROW_HEX.barrowDeep, BARROW_HEX.slate, 0.45),
    /** The grime darkening the board toward its rim. */
    grime: BARROW_HEX.pitch,
    /** Rust round a nail and run down the wood under it. */
    rust: mix(BARROW_HEX.ember, BARROW_HEX.barrowDeep, 0.55),
    /** A hand-forged nail's iron, and the glint on its hammered faces. */
    nail: mix(BARROW_HEX.slate, BARROW_HEX.pitch, 0.35),
    nailLit: mix(BARROW_HEX.slateLight, BARROW_HEX.silver, 0.45),
    /** The three papers' hues, one brightness band: pale aged vellum, warm toward brass, ashen toward slate. */
    paperPale: mix(BARROW_HEX.vellum, BARROW_HEX.vellumDark, 0.12),
    paperWarm: mix(mix(BARROW_HEX.vellum, BARROW_HEX.brassBright, 0.25), BARROW_HEX.vellumDark, 0.06),
    paperAshen: mix(BARROW_HEX.vellum, BARROW_HEX.slateLight, 0.1),
    /** A crease's lit lip, and the glint on a pin. */
    paperLit: BARROW_HEX.vellum,
    /** A paper's stains, water marks and foxing, and its edges' age. */
    paperStain: mix(BARROW_HEX.barrowBrown, BARROW_HEX.brass, 0.4),
    /** The burnt brown a paper's very edges go. */
    paperBurn: mix(BARROW_HEX.barrowDeep, BARROW_HEX.ember, 0.18),
    /** The dark stroke round a notice's name so every rarity reads on every paper, and the wax seal's pressing. */
    ink: BARROW_HEX.ink,
    /** The summary's ink, faded toward brown. */
    inkFaded: mix(BARROW_HEX.ink, BARROW_HEX.barrowBrown, 0.15),
    /** The Taken and Done stamps' dried red ink. */
    stamp: mix(BARROW_HEX.oxblood, BARROW_HEX.oxbloodText, 0.25),
    /** A paper's shadow on the wood, and a pin's. */
    shadow: BARROW_HEX.pitch,
  },

  // -- Light. The only warmth in the barrow.
  torch: BARROW_HEX.amber,
  torchCore: BARROW_HEX.amberBright,
  ember: BARROW_HEX.ember,
  // Fire's ramp is not here: fire effects read its tokens by name in their own records
  // (CARD_ASH.tint), and nothing the palette colours is fire (theme.test.ts).

  // -- Ink. Outlines and the deepest shadow. Matches the DOM base so the
  //    canvas and the page agree on what "dark" means.
  ink: BARROW_HEX.charcoal,
  inkDeep: BARROW_HEX.pitch,

  // -- Characters. The player reads warm (a torch you are carrying); rivals
  //    read cold and necrotic (a light that is not yours). Their eyes are the
  //    readable accent against dark, which is why the two glows differ in hue
  //    rather than only in brightness.
  playerCloak: BARROW_HEX.umber,
  playerCloakShade: shade(BARROW_HEX.umber),
  playerGlow: BARROW_HEX.amber,
  rivalCloak: BARROW_HEX.slate,
  rivalCloakShade: shade(BARROW_HEX.slate),
  rivalGlow: BARROW_HEX.arcane,
  rivalGlowSoft: BARROW_HEX.necrotic,
  hoodShadow: shade(BARROW_HEX.pitch, 0.45),

  // -- Markers (FS-2325V §C.9): name plates and the HP bar. They draw above
  //    the light-map and the vignette, so they carry readability while the
  //    world stays dark, and each keeps >= 3:1 against the darkest lit ground
  //    at the canvas edge (tested in src/render/markers/). Oxblood fails that
  //    as a bar fill, so HP takes its lifted text tone.
  markerSelf: BARROW_HEX.brassBright,
  /** Another player (FS-77AB6 req 40): co-op, so the ally channel, arcane green. */
  markerAlly: BARROW_HEX.arcane,
  markerHub: BARROW_HEX.vellum,
  /**
   * An encounter NPC's name plate while it is no ally (FS-4EC7Z §G R29): someone met, neither friend
   * nor foe, so the neutral vellum the town's residents wear.
   */
  markerEncounter: BARROW_HEX.vellum,
  /**
   * A function NPC's name and sigil (FS-MRZH7 req 2): someone the player deals with for real, so
   * the interactable channel, amber. Apart from the player's own bright-brass name.
   */
  markerFunction: BARROW_HEX.amber,
  /** A monster's nameplate (FS-77AB6 req 37): the hostile channel, lifted to read at the edge. */
  markerHostile: BARROW_HEX.oxbloodText,
  /**
   * An elite's prefix (FS-77AB6 req 38): the hostile accent, an ember red from the oxblood
   * family, set apart from the plate's lifted oxblood. Redder than ember so it never reads as
   * amber (interactable); held to the same 3:1 floor as every marker.
   */
  markerElite: mix(BARROW_HEX.ember, BARROW_HEX.oxblood, 0.15),
  /** A field gate's name over its signpost (FS-0XMCP R21): a place to walk into, so amber. */
  markerGate: BARROW_HEX.amber,
  markerStroke: BARROW_HEX.charcoal,
  markerBarBacking: BARROW_HEX.pitch,
  markerBarRim: BARROW_HEX.barrowDeep,
  markerHp: BARROW_HEX.oxbloodText,
  /**
   * The HP bar's finish (FS-48CTQ §F.21, owner playtest 2026-11-07): no rim; the trough, the
   * health missing, a deep red, the HP channel's own oxblood taken toward pitch, so a hurt bar
   * reads as dark red and not black; the fill shaded in its own channel: a lighter highlight line
   * along the top, a darker foot and cap. The damage chip, the health a hit just took, is the fill
   * lifted toward vellum: the same channel, plainly brighter, never amber.
   */
  markerHpTrough: shade(BARROW_HEX.oxblood, 0.35),
  markerHpLight: tint(BARROW_HEX.oxbloodText, 0.35),
  markerHpShade: shade(BARROW_HEX.oxbloodText, 0.35),
  markerHpChip: tint(BARROW_HEX.oxbloodText, 0.6),

  /**
   * The archer's Shadow Shot aim arrow (FS-JTNPR req 11): the bolt's own umbra, lifted, so the
   * hint and the shot read as one thing. Faint until a release would fire; once it would, full
   * and haloed in a softer, lighter umbra. Not amber: it is not an interactable.
   */
  aimLine: BARROW_HEX.umbraLight,
  aimGlow: tint(BARROW_HEX.umbraLight, 0.3),
  /**
   * The same arrow for every archer but a Shadow Ranger (FS-1J1CB §F R42): the umbra arrow is
   * part of the shadow look, so a Hunter's or an unspecialized archer's is the Heavy Shot's
   * vellum, darker for the arrow and lifted to plain vellum for its glow-up.
   */
  heavyAimLine: BARROW_HEX.vellumDark,
  heavyAimGlow: BARROW_HEX.vellum,
  /**
   * The archer's Arrow Rain aim circle (FS-04EEA R38): the ring in plain vellum, as the Heavy Shot's glow-up,
   * over a faint wash of the darker vellum so the ground it covers reads. Not amber: not an interactable.
   */
  rainAimRing: BARROW_HEX.vellum,
  rainAimFill: BARROW_HEX.vellumDark,
  /**
   * The armed page's reticle (FS-X2CMM R41; `src/render/effects/pageReticle.ts`), by its target kind: a
   * ground page's ring in plain vellum over the darker vellum's wash, as the Arrow Rain's; an ally page's in
   * the ally channel, arcane green; an interactable page's in the interactable channel, amber.
   */
  reticleGround: BARROW_HEX.vellum,
  reticleFill: BARROW_HEX.vellumDark,
  reticleAlly: BARROW_HEX.arcane,
  reticleInteractable: BARROW_HEX.amber,
  /**
   * The book's world effects and delver states (FS-X2CMM §I R47), drawn for every viewer, each look in its
   * own file. The one door to the book pigments outside the page roundels (ADR-0098): an effect a page
   * leaves in the world reads its page's pigment here, and one that is not a page's own colour (the
   * draught, afloat, hardened, the long night) keeps the barrow ramp. The witchlight a warm globe of light-and-finding ochre lifted toward bone, its pool the same
   * warmth (never amber: nothing to act on); the rune binding madder; the draught a flask of the health
   * potion's oxblood, its pool the interactable channel's own amber; afloat's shadow pitch; hardened a dull
   * bronze; the long night a pitch ring edged in umbra; tracker's eye a faint ochre ring; the draught's
   * heal rising in the health channel's lifted oxblood (guideline "Healing is not green").
   */
  bookEffect: {
    witchlight: tint(BOOK_PIGMENT.ochre, 0.35),
    witchlightCore: BOOK_PIGMENT.bone,
    witchlightLight: tint(BOOK_PIGMENT.ochre, 0.5),
    rune: BOOK_PIGMENT.madder,
    runeFlash: tint(BOOK_PIGMENT.madder, 0.45),
    draughtGlass: BARROW_HEX.slateLight,
    draughtLiquid: BARROW_HEX.oxblood,
    draughtShine: BARROW_HEX.oxbloodText,
    draughtStopper: BARROW_HEX.brass,
    afloatShadow: BARROW_HEX.pitch,
    hardened: BARROW_HEX.brass,
    longNight: BARROW_HEX.pitch,
    longNightEdge: BARROW_HEX.umbra,
    trackersEye: BOOK_PIGMENT.ochre,
    draughtHeal: BARROW_HEX.oxbloodText,
    /**
     * A trap a page revealed (FS-X2CMM §J R49): a multiply wash of light-and-finding ochre over its baked
     * frame, lifted toward vellum so it warms the trap rather than recolours it.
     */
    revealedTrap: tint(BOOK_PIGMENT.ochre, 0.4),
    /** The faint ring on the floor under a hound, whose it is at a glance (R47): Call the Wolf's verdigris. */
    houndRing: BOOK_PIGMENT.verdigris,
    /** The hound's bay, rings at what the hound bays at (R49): the hound's own verdigris. */
    houndBay: BOOK_PIGMENT.verdigris,
  },

  // -- Hostile wash (FS-77AB6 req 38): a multiply tint over a creature's
  //    baked sprite, from the oxblood family. Lifted toward vellum so they
  //    shade the body rather than recolour it: an elite reads blood-touched,
  //    never amber, green or glowing. They sit under the light-map like the
  //    sprite they wash, so readability stays with the markers.
  eliteTint: tint(BARROW_HEX.oxbloodText, 0.5),
  /**
   * FS-VHGE7 §F R46: the blood demon's stand-in, the green demon's sheet under a multiply wash
   * until its own art lands. Heavier than an elite's: it has a green hide to turn, and must read
   * as a different boss at a glance.
   */
  bloodDemonStandIn: mix(BARROW_HEX.oxblood, BARROW_HEX.oxbloodText, 0.7),
  /**
   * FS-C8VM7 §G R44: the new families' stand-ins until their own art lands, a multiply wash over
   * a tier-1 sheet on `creatures`. The goblin is the ghoul turned moss green; the ogre the troll
   * in a heavier, earthen hide; the dark warrior the ghoul gone grim and dark in the umbra. Each
   * lifted toward vellum enough to shade the body rather than black it out.
   */
  goblinStandIn: tint(BARROW_HEX.arcane, 0.35),
  ogreStandIn: tint(mix(BARROW_HEX.barrowBrown, BARROW_HEX.brass, 0.4), 0.4),
  darkWarriorStandIn: tint(BARROW_HEX.umbra, 0.3),
  /**
   * FS-T1V3G §C R27: the Fen's own dead until their bake lands, a multiply wash over the zombie's
   * sheet, which the Fen holds. The drowned zombie in the cold slate of bog water; the mire lurker
   * in the barrow's deep peat-brown, a darker hide than the ogre's earthen one.
   */
  drownedZombieStandIn: tint(BARROW_HEX.slate, 0.45),
  mireLurkerStandIn: tint(BARROW_HEX.barrowDeep, 0.35),
  /**
   * FS-9JV5K §G R26: the wandering merchant's stand-in until his own art lands, the mercenary's
   * resident base sheet under a road-dust wash (the barrow's brown paled toward vellum), so his
   * madder coat reads as a drab traveller's and not as a player's.
   */
  merchantStandIn: tint(mix(BARROW_HEX.barrowBrown, BARROW_HEX.vellumDark, 0.5), 0.45),
  /**
   * FS-4EC7Z §H R36: the dungeon encounters' stand-in until their group lands (ADR-0071), the
   * mercenary's resident base sheet under the merchant's road-dust wash, so a pilgrim, captive,
   * cutthroat or mark reads as a drab stranger and not as a player.
   */
  encounterStandIn: tint(mix(BARROW_HEX.barrowBrown, BARROW_HEX.vellumDark, 0.5), 0.45),
  /**
   * FS-9JV5K §F R21: the wandering merchant's soft lantern light, in the interactable's amber (design
   * guideline "Gameplay accent"): the player can act on him.
   */
  merchantLantern: BARROW_HEX.amberBright,
  /**
   * FS-544VP §E R26, §F R35: the Altar of Transferring Light's held light on the floor, in its own
   * transferLight (the one cool light in the barrow), worn by nothing else; and the cast its stand-in
   * wears over the hallowed altar's sheet until its own sheet is baked.
   */
  transferAltarLight: BARROW_HEX.transferLight,
  /**
   * FS-9JV5K §F R22, R23: the wares panel's price in gold (the purse's brass, as gold reads in the
   * gear overlay) and its refusal line (error copy's lifted oxblood: money clarity, never lore).
   */
  waresPrice: BARROW_HEX.brassBright,
  waresRefused: BARROW_HEX.oxbloodText,

  // -- A monster ability's telegraph and impact (FS-C8VM7 §F R36): the hostile channel, drawn
  //    above the light-map. The edge in the HP bar's lifted oxblood, so the ring reads on a dark
  //    floor; the fill the same family, deeper, kept thin; the impact the ember of a hostile's
  //    strike (guideline "Enemy design language"). Never amber, never arcane green.
  abilityTelegraph: BARROW_HEX.oxbloodText,
  abilityTelegraphFill: mix(BARROW_HEX.oxblood, BARROW_HEX.oxbloodText, 0.5),
  abilityImpact: BARROW_HEX.ember,

  // -- The satchel (container view, FS-2325V §D). Tanned leather sits between
  //    barrow brown and brass; the flap is the darker, oilier hide; vellum
  //    thread for the stitching, bright brass for rivets and the buckle.
  satchel: tint(mix(BARROW_HEX.barrowBrown, BARROW_HEX.brass, 0.6), 0.2),
  satchelFlap: mix(BARROW_HEX.barrowBrown, BARROW_HEX.brass, 0.35),
  satchelLip: mix(BARROW_HEX.barrowDeep, BARROW_HEX.brass, 0.3),
  satchelStrap: shade(BARROW_HEX.barrowDeep, 0.15),
  satchelBurn: shade(BARROW_HEX.barrowDeep, 0.55),
  satchelStitch: BARROW_HEX.vellum,
  satchelRivet: BARROW_HEX.brassBright,
  /** Multiplied over the flap once it lifts: the underside is the unlit side. */
  satchelUnderside: shade(BARROW_HEX.vellumDark, 0.35),

  // -- The coffer (container view, FS-1D6BX R15): the baked chest's oak, iron bands and brass
  //    lock plate (the bake's wood, woodDark, iron and brass tones), seen open from above its
  //    front rim, down onto a soot-dark floor.
  coffer: mix(BARROW_HEX.barrowBrown, BARROW_HEX.brass, 0.25),
  cofferInside: mix(BARROW_HEX.barrowDeep, BARROW_HEX.barrowBrown, 0.25),
  cofferFloor: shade(BARROW_HEX.barrowDeep, 0.45),
  cofferIron: mix(BARROW_HEX.slate, BARROW_HEX.slateLight, 0.4),
  cofferBrass: mix(BARROW_HEX.brass, BARROW_HEX.brassBright, 0.6),

  // -- The bone heap (container view, FS-1D6BX R15) is painted in the drop pile's own bone, rag
  //    and earth above; only the soot between the bones is its own.
  boneHeapSoot: shade(BARROW_HEX.barrowDeep, 0.6),

  // -- Menu chrome: the canvas menus (loading screen, main menu, character creation) wear Bone &
  //    Soot, the web UI's look until ADR-0087, now their own (design-guideline "UI Chrome"). Bone
  //    is the torch, one per view:
  //    the primary CTA, the title, the active selection. Iron frames, soot grounds, grey stone
  //    panels. Never used past the menus: the hub, the run and the HUD keep the barrow ramp.
  //    Derive menu shades with `mix()` toward `menu.well` / `menu.torch`, not `shade()` /
  //    `tint()`, which pull toward the warm barrow ends.
  menu: {
    ground: BARROW_HEX.menuSoot,
    well: BARROW_HEX.menuSootDeep,
    panel: BARROW_HEX.menuStone,
    panelRaised: BARROW_HEX.menuStoneRaised,
    frame: BARROW_HEX.menuIron,
    frameBright: BARROW_HEX.menuIronBright,
    torch: BARROW_HEX.menuBone,
    torchBright: BARROW_HEX.menuBoneBright,
    accent: BARROW_HEX.menuAsh,
    text: BARROW_HEX.menuText,
    label: BARROW_HEX.menuTextDim,
    muted: BARROW_HEX.menuTextMuted,
    faint: BARROW_HEX.menuTextFaint,
    danger: BARROW_HEX.menuDangerText,
  },
} as const;

/** One of the passive tree's hues (L4), by what a node gives: the key a node's copy names. */
export type TreeHue = keyof typeof palette.treeHue;

/**
 * A page's main pigment (R45): bone is every page's picture, never a main one (ADR-0094, ADR-0095), and the
 * locked ground and the lit rim are the roundel's, not a page's.
 */
export type BookPigment = Exclude<keyof typeof palette.bookPigment, "bone" | "lockedGround" | "rimLit">;

// ── Typography ────────────────────────────────────────────────────────────

/**
 * Phaser draws to a canvas and cannot use CSS custom properties in a style
 * rule — but it can *read* one. `next/font` mangles family names at build
 * time (`__Pirata_One_a1b2c3`), so hardcoding "Pirata One" here would not
 * match what the document actually loaded. Reading the same variable the DOM
 * uses keeps one source of truth and survives a face swap.
 */
function cssFont(variable: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(variable)
    .trim();
  return value || fallback;
}

export const CANVAS_FONT = {
  /**
   * Blackletter. Permitted ONLY at >=28px and only on the main-menu title and
   * the end-of-run overlay heading — see docs/design-guideline.md "The
   * blackletter bound". Everything else uses `body`.
   */
  get display(): string {
    return cssFont("--font-heading", "Georgia, serif");
  },
  /** The readable workhorse: HUD, labels, counters, prompts, item names. */
  get body(): string {
    return cssFont("--font-body", "Georgia, serif");
  },
  /**
   * The notice hand (Fondamento, a broad-nib book hand): permitted ONLY on the notice board's notices, their
   * names and summaries written on the paper, at >= `NOTICE_HAND_MIN_PX` — see docs/design-guideline.md "The
   * notice hand". Its stamps, the details pane and everything else use `body`. Ask for it with
   * `canvasFontReady` before drawing with it: no DOM text loads it.
   */
  get notice(): string {
    return cssFont("--font-notice", "Georgia, serif");
  },
} as const;

/** The least size the notice hand is written at, in px. */
export const NOTICE_HAND_MIN_PX = 12;

/** The floor below which blackletter may not be used, in px. */
export const BLACKLETTER_MIN_PX = 28;
