/**
 * Which baked clip a character plays (FS-2325V §E.4): the state a scene already knows (moving,
 * idle, attacking, dead) in, a manifest animation key and 8-way direction out. Pure, so both
 * scenes share one rule and it is testable without a canvas.
 *
 * Nothing here is new game state. `velocity` is the motion the scene already draws, `attacking`
 * is the window of an attack or skill effect the scene already fires, and `dead` is the health
 * the server already sends reaching zero.
 */

import { facingFrom, type Facing8 } from "@/render/iso/facing";
import { specializationOf } from "@/data/specializations";
import { classDefaults, type Appearance, type Gender } from "@/data/classDefaults";
import { directionIndex } from "./manifest";
import { RACE_APPEARANCE, RACE_IDS, type RaceId } from "@/data/raceAppearance";

/** The clips every character and creature sheet carries (FS-2325V §E.2). */
export const CHARACTER_ANIMATIONS = ["idle", "walk", "attack", "death"] as const;
/**
 * Those, the Mercenary's own guard (FS-MAMHR §G.35): the parry clip only his sheet carries,
 * raised into and then held on its last frame; a demon's fire claw (FS-VHGE7 §D R31), which only
 * the demons' sheets carry once baked; a class's `run` (FS-JS7C8 §A), which every class sheet
 * carries, played while it moves and is not attacking; and the Berserker's `attack_offhand`
 * (FS-1J1CB §D R28), the attack swung with the left hand, which only his sheet carries. No sheet's
 * standalone `backpedal` is ever chosen (FS-JS7C8 R45), and no class attacks on the move: the
 * `walk_attack` and `backpedal_attack` clips were retired (FS-JS7C8 § Change: The knight's
 * sprint, and the attack-on-the-move clips retired, R155). A class's `roll` (FS-7P736 R15) plays
 * once while the body rolls, on a sheet whose bake carries it. Sir Corvane's `charge` (FS-94CK3 §H
 * R45), shield lowered in a driving rush, plays while his charge is pending, on his sheet alone.
 * A woken dormant creature's `rise` (FS-RSRDG §E R35) plays while it climbs out of its prop, and a
 * mummy-king's `call` (§E R36) through its wake call's wind-up, on the sheets baked with them.
 */
export type CharacterAnimation =
  | (typeof CHARACTER_ANIMATIONS)[number]
  | "parry"
  | "claw"
  | "run"
  | "attack_offhand"
  | "roll"
  | "charge"
  | "rise"
  | "call";

/**
 * World px per second the walk clip covers at 1x: the stride the bake keyed, over one cycle at
 * its authored fps. A fact of the baked clip, not a speed: the walk plays at the speed drawn over
 * it, so planted feet stay planted at any pace. At the server's paced `DefaultSpeed`
 * (`BASE_MOVE_SPEED`, 105 world px/s at the pace's 0.525, FS-TAGWA R11) a walk plays at about 1.4x.
 */
export const WALK_PACE = 74;
/**
 * World px per second the run clip covers at 1x (FS-JS7C8 R3), measured on the rig, not guessed:
 * the speed the planted foot slides back under the body, averaged over the time a foot is down,
 * with the clip at its authored 14 fps on the archer's legs (tools/bake/page/characters/pace.js,
 * which reads the walk at about 80 against WALK_PACE's 74). 193.7 measured; clips.test.mjs holds
 * this to it. At the paced base walk (105 px/s at the pace's 0.525) the run plays at about 0.54x,
 * its feet planted (FS-TAGWA R11).
 */
export const RUN_PACE = 194;
/** Below this drawn speed (world px/s) a player is standing, not walking: easing residue. */
export const MOVING_SPEED = 20;
/**
 * The walk (and the run) never plays faster than this, however fast a burst (a dash) carries the
 * body.
 */
export const MAX_WALK_SCALE = 4;

/** What a scene knows about one character this frame. */
export interface CharacterState {
  /** World velocity as drawn (the eased position's motion), in world px per second. */
  velocity: { vx: number; vy: number };
  /** The facing shown last frame; kept while standing, attacking without aim, or dead. */
  facing: Facing8;
  /** An attack or skill effect fired and its clip has not run out. */
  attacking: boolean;
  /** Health has reached zero. */
  dead: boolean;
  /** World vector from the character toward what the attack is aimed at, when known. */
  aim?: { x: number; y: number };
  /**
   * World vector toward a held aim (FS-JTNPR req 10): the character stands in its idle clip
   * turned to it, whatever motion is still being drawn. Attack and death play over it.
   */
  holding?: { x: number; y: number };
  /**
   * The Mercenary's parry stance is up (FS-MAMHR §G.35): he stands in his guard, the whole body,
   * walking or not. The stance never roots him (§C.13), so a guard drawn while he moves slides with
   * him for its quarter second rather than splitting legs from arms, which one baked sprite cannot.
   * A swing started inside the stance plays over it; death over both.
   */
  guarding?: boolean;
  /** The sheet carries `run` (FS-JS7C8 §A): a moving class runs instead of walking. */
  run?: boolean;
  /**
   * The swing running is on the off hand (FS-1J1CB §D R29): the sheet carries the off-hand clips
   * (only the Berserker's) and this swing is the left's: the attack plays `attack_offhand`.
   */
  offhand?: boolean;
  /**
   * The body is rolling (FS-7P736 R15), this world way: it plays its roll turned to the roll, over
   * an attack, a guard, a held aim and its movement; death over it.
   */
  rolling?: { x: number; y: number };
  /**
   * The sheet carries `roll`: a rolling body plays it. Without it the body strides its `walk` turned
   * to the roll at its authored rate, under the in-code tumble the scene draws over the sprite.
   */
  roll?: boolean;
}

export interface AnimationChoice {
  animation: CharacterAnimation;
  facing: Facing8;
  /** The frame-list index of `facing` on an 8-way sheet (`DIRECTION_ORDER`). */
  direction: number;
  /** Playback rate: the walk follows the speed drawn, every other clip plays as authored. */
  timeScale: number;
}

/**
 * Dead over rolling over attacking over guarding over holding an aim over moving over idle. A character faces
 * its drawn movement (FS-JS7C8 §D R22); an attack faces its aim, death the facing it fell in, a
 * held aim the hold.
 *
 * An attack plays `attack`, moving or not, turned to the aim when known (FS-JS7C8 R155); an
 * off-hand swing plays `attack_offhand` (FS-1J1CB R29). Moving and not attacking runs on a sheet
 * that carries `run`, walks on one that does not, turned to the movement either way: never a
 * backward step (R4, R45).
 */
export function selectAnimation(state: CharacterState): AnimationChoice {
  const { velocity, facing, attacking, dead, aim, holding, guarding, run, offhand, rolling, roll } = state;
  const speed = Math.hypot(velocity.vx, velocity.vy);
  const moving = speed >= MOVING_SPEED;

  const choose = (animation: CharacterAnimation, to: Facing8, timeScale = 1) => ({
    animation,
    facing: to,
    direction: directionIndex(to),
    timeScale,
  });

  if (dead) return choose("death", facing);

  // a roll faces its own way, whatever the eased motion or an aim says (FS-7P736 R15)
  if (rolling) return choose(roll ? "roll" : "walk", facingFrom(rolling.x, rolling.y, facing));

  const walking = moving ? facingFrom(velocity.vx, velocity.vy, facing) : facing;
  if (attacking) {
    const aimed = aim ? facingFrom(aim.x, aim.y, walking) : walking;
    return choose(offhand ? "attack_offhand" : "attack", aimed);
  }

  // not directional (§C.10): he guards whichever way he is going
  if (guarding) return choose("parry", walking);

  if (holding) return choose("idle", facingFrom(holding.x, holding.y, facing));

  if (moving)
    return run
      ? choose("run", walking, Math.min(speed / RUN_PACE, MAX_WALK_SCALE))
      : choose("walk", walking, Math.min(speed / WALK_PACE, MAX_WALK_SCALE));

  return choose("idle", facing);
}

/** A class's sheet stem (FS-1J1CB R15): the word its sheets and groups are named by. */
export type ClassStem = "knight" | "wizard" | "archer" | "mercenary";

/**
 * The stem a server class draws from (today's `createKnight/Soldier/ArcherTextures`): warrior
 * is the knight, mage the wizard, the mercenary his own (FS-MAMHR §H.42). Unknown classes fall
 * back to the knight, as the placeholder textures fall back to the warrior.
 */
export function classStem(playerClass: string | undefined): ClassStem {
  switch ((playerClass ?? "").toLowerCase()) {
    case "mage":
      return "wizard";
    case "archer":
      return "archer";
    case "mercenary":
      return "mercenary";
    default:
      return "knight";
  }
}

/**
 * The sheet a server class draws from: its base sheet, `char_<stem>_base`. Rivals reuse their
 * class's sheet (FS-2325V §E.3).
 *
 * Given a specialization (FS-1J1CB R16-R17), its spec look's sheet, `char_<stem>_<spec>` (R15),
 * when the spec is one of the class's two (`specializationOf`) and `baked` says the manifest has
 * that sheet; else the base. `baked` omitted: nothing is baked, so the base. Menus, character
 * creation and the party busts call it with the class alone (R25).
 */
export function characterSheet(
  playerClass: string | undefined,
  specialization?: string,
  baked: (sheet: string) => boolean = () => false,
): string {
  const stem = classStem(playerClass);
  const spec = specializationOf(playerClass ?? "", specialization);
  const look = spec && `char_${stem}_${spec}`;
  return look && baked(look) ? look : `char_${stem}_base`;
}

const isRace = (race: unknown): race is RaceId => RACE_IDS.includes(race as RaceId);
const isGender = (gender: unknown): gender is Gender => gender === "male" || gender === "female";

/** How many of each pick `race` offers (FS-4X983 R39), from the one per-race table (R16). */
const counts = (race: RaceId): Appearance => {
  const r = RACE_APPEARANCE[race];
  return { hairstyle: r.hairstyles.length, hairColour: r.hairColours.length, skinShade: r.skinShades.length };
};

/**
 * The class looks whose head gear hides the hair (FS-4X983 R4), `<stem>_<look>_<m|f>`: their head
 * layers are one per race × gender, named without the hairstyle (R11).
 */
export const GEAR_LOOKS: ReadonlySet<string> = new Set([
  "knight_base_m",
  "knight_guardian_m",
  "knight_guardian_f",
  "archer_base_m",
  "archer_base_f",
  "archer_shadow_ranger_m",
  "archer_shadow_ranger_f",
]);

/**
 * The look of a class's bareheaded preview body (FS-4X983 R34), `char_<stem>_preview_<m|f>`: the
 * creator's, baked where the base look hides the head (the male knight, both archers).
 */
export const PREVIEW_LOOK = "preview";

/** Who a player figure is drawn as: the class and spec, and the creator's choices, any of them absent. */
export interface FigureWho {
  class?: string;
  specialization?: string;
  race?: string;
  gender?: string;
  appearance?: Partial<Appearance>;
  /**
   * The creator's preview (FS-4X983 R34): the class's bareheaded preview body and a hair-on head
   * where they are baked and in, else its base look, bareheaded already where no preview is baked.
   */
  bareheaded?: boolean;
}

/** A player figure's layers (FS-4X983 R21), and what I-4X983-4's recolour takes them to. */
export interface FigureLayers {
  /**
   * The sheet its body plays: a body sheet over which `head` draws, or, while its look has no
   * layered bake, the look's whole-figure sheet with no head (R44's transitional path).
   */
  body: string;
  head?: string;
  /**
   * The race `head` was baked for: the figure's own, or Human's when the stand-in falls back to it
   * (R27). Its baked tones are the recolour's base (R10, `headBaseTones`).
   */
  headRace?: RaceId;
  /** The race, gender and appearance resolved by R22's fallbacks: the recolour's keys. */
  recolour: { race: RaceId; gender: Gender; appearance: Appearance };
}

/**
 * The one resolution rule (FS-4X983 R21, R22): class, specialization, gender, race and appearance in;
 * the body sheet, the head layer and the recolour keys out. Scenes, menus, busts and the gallery all
 * resolve a figure here.
 *
 * Absent fields draw what FS-KHVYR backfills: Human, the class's gender today and its default
 * appearance (`classDefaults`). An unknown race draws Human; an index out of its race's range draws
 * the race's default for that pick (R40). None of it warns.
 *
 * The look is the spec's once `baked` says its sheets are in (FS-1J1CB R16, R21), else the base;
 * `bareheaded`, the class's preview before either (FS-4X983 R34), where its body and a head are in. A
 * look is layered when its body sheet and a head for it are in: the player's own head, else the
 * race's default (the stand-in, R27), else Human's default (a look whose race heads are not baked
 * yet), recoloured to the figure's own tones either way. Otherwise it is the look's whole-figure sheet, as today (R44).
 * `baked` omitted: nothing is, so the class's base whole-figure sheet.
 */
export function figureLayers(who: FigureWho, baked: (sheet: string) => boolean = () => false): FigureLayers {
  const stem = classStem(who.class);
  const backfill = classDefaults((who.class ?? "").toLowerCase());
  const gender = isGender(who.gender) ? who.gender : backfill.gender;
  const race = isRace(who.race) ? who.race : "human";
  const appearance = resolvePicks(race, gender, who.appearance, race === backfill.race ? backfill.appearance : undefined);
  const recolour = { race, gender, appearance };

  const spec = specializationOf(who.class ?? "", who.specialization);
  const looks = [...(who.bareheaded ? [PREVIEW_LOOK] : []), ...(spec ? [spec] : []), "base"];
  for (const look of looks) {
    const g = gender === "male" ? "m" : "f";
    const body = `char_${stem}_${look}_${g}`;
    const head = baked(body) ? headLayer(`${stem}_${look}_${g}`, race, gender, appearance.hairstyle, baked) : undefined;
    if (head) return { body, head: head.sheet, headRace: head.race, recolour };
    const whole = `char_${stem}_${look}`;
    if (look === "base" || baked(whole)) return { body: whole, recolour };
  }
  return { body: characterSheet(who.class), recolour };
}

/**
 * Each pick: the given index when it is a whole number in its race's range, else the race's default
 * for it (R22); absent, the backfill's (`absent`, the class's defaults when the race is theirs), else
 * the race's default.
 */
function resolvePicks(race: RaceId, gender: Gender, given: Partial<Appearance> | undefined, absent?: Appearance): Appearance {
  const { defaults } = RACE_APPEARANCE[race];
  const range = counts(race);
  const pick = (key: keyof Appearance): number => {
    const v = given?.[key];
    if (v === undefined || v === null) return (absent ?? defaults[gender])[key];
    return Number.isInteger(v) && v >= 0 && v < range[key] ? v : defaults[gender][key];
  };
  return { hairstyle: pick("hairstyle"), hairColour: pick("hairColour"), skinShade: pick("skinShade") };
}

/**
 * The head layer drawn over body look `look` (`<stem>_<look>_<m|f>`), and the race it was baked for:
 * the player's hairstyle for their race, else their race's default, else Human's default, the first
 * `baked`. A gear look's head has no hairstyle (R4). Hairstyle slugs are the per-race table's (R11, R16).
 */
function headLayer(
  look: string,
  race: RaceId,
  gender: Gender,
  hairstyle: number,
  baked: (sheet: string) => boolean,
): { sheet: string; race: RaceId } | undefined {
  const gear = GEAR_LOOKS.has(look);
  const named = (r: RaceId, style: number) => {
    const slug = RACE_APPEARANCE[r].hairstyles[style];
    const sheet = gear ? `head_${look}_${r}` : slug === undefined ? undefined : `head_${look}_${r}_${slug}`;
    return sheet === undefined ? undefined : { sheet, race: r };
  };
  return [
    named(race, hairstyle),
    named(race, RACE_APPEARANCE[race].defaults[gender].hairstyle),
    named("human", RACE_APPEARANCE.human.defaults[gender].hairstyle),
  ].find((head) => head !== undefined && baked(head.sheet));
}

/** A player's race, gender and appearance as a state entry carries them (FS-KHVYR's wire: snake_case). */
export interface WireFigure {
  race?: string;
  gender?: string;
  appearance?: { hairstyle?: number; hair_colour?: number; skin_shade?: number };
}

/** A state entry's choices in the resolver's terms: absent stays absent. */
export function wireChoices(entry: WireFigure): Pick<FigureWho, "race" | "gender" | "appearance"> {
  const a = entry.appearance;
  return {
    race: entry.race,
    gender: entry.gender,
    appearance: a && { hairstyle: a.hairstyle, hairColour: a.hair_colour, skinShade: a.skin_shade },
  };
}
