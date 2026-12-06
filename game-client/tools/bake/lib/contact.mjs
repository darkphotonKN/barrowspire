// The owner's review of character art (ADR-0021 §5, FS-2325V §E.7): every class and creature ×
// 8 directions × each animation, at game scale (1×) and zoomed ×2. A re-baked class shows its
// `run` beside its `walk` and `attack` (FS-JS7C8 R37, R41), in clip order; no sheet carries a
// standalone backpedal, and no class an attack on the move (`walk_attack`, `backpedal_attack`,
// retired: FS-JS7C8 § Change: The knight's sprint, and the attack-on-the-move clips retired). The archer and her looks show `run` as her
// sprint (the trunk about 20° forward, a quicker, shorter stride with knee drive and heel kick,
// the bow held two-handed low in front at about 45°) and carry no `walk_attack` and no
// `backpedal_attack` (FS-JS7C8 § Change: The archer's sprint and low-ready bow R79, R85): her
// clips are idle, walk, attack, death and run. The mercenary and his looks show `run` as the same
// sprint with the sword trailing behind (the sword arm back, the hand at the hip, the curved blade
// low behind him, its point and its edge down and off the ground) and carry no `walk_attack` and
// no `backpedal_attack` (FS-JS7C8 § Change: The mercenary's sprint and trailing sword R107, R113):
// his clips are idle, walk, attack, death, parry and run. The wizard and her looks show `run` as
// the sprint's lean and 16 fps cadence on her own legs (the shared fast run's, at a 12% shorter
// stride), her sceptre or focus carried as before, and `attack` as the pointed cast (the arm
// reached out all but straight, the staff or focus along the aim at chest-to-shoulder height),
// and carry no `walk_attack` and no `backpedal_attack` (FS-JS7C8 § Change: The wizard's sprint and
// pointed cast R131, R136): her clips are idle, walk, attack, death and run. The knight and his
// looks show `run` as the sprint's lean and 16 fps cadence on his own legs (the shared fast run's,
// at a 16% shorter stride), his blade carried raised as before with the wrist held back under the
// lean, the shield up before his chest, the Berserker's two axes as before, and carry no
// `walk_attack` and no `backpedal_attack` (FS-JS7C8 § Change: The knight's sprint, and the
// attack-on-the-move clips retired R149, R157): his clips are idle, walk, attack, death and run,
// and the Berserker's `attack_offhand` too, the one off-hand twin. The tower interior sheets
// (FS-8RBQY §D.7) follow the cast on the same sheet, one row per sheet, frames left to right.
//
// Written to tools/bake/review/ (gitignored) on every `npm run bake`, never by --check:
//   contact-sheet.png          all sheets at 1×, labelled; past CONTACT_PAGE_BYTES of pixels the
//                              rest run on in contact-sheet-2.png, -3 … (one image tops 4 GiB of RGBA
//                              once the cast outgrows it, which Node cannot allocate)
//   contact-<sheet>-2x.png     each character sheet at ×2 (nearest-neighbour, to inspect pixels)
//   contact-tower-2x.png       every tower sheet at ×2
//   contact-spire-2x.png       the Spire's facade at ×2 (FS-0XMCP §R15)
//   contact-forest-2x.png      the Forlorn Forest's trees and dressing at ×2 (FS-3QHQZ §C R30)
//   contact-interior-2x.png    the town buildings' furniture and fittings at ×2 (FS-B0H2D §G R30)
//   contact-building-2x.png    the building exteriors and stone cap at ×2 (FS-9PN7X §F)
//   contact-hall-2x.png        the enlarged Inn's great hall and taproom at ×2
//   contact-sealed-2x.png      the sealed floor's props, every state, at ×2 (FS-5FZ4J §K R57)
//   contact-fen.png            the Forlorn Fen's kit, every variant, at game scale over the same at
//                              ×3 (FS-T1V3G §C R28)
//   contact-desert-2x.png      the Ashmar Sands' desert kit at ×2 (FS-RSRDG §F R39)
//   contact-tomb_kit-2x.png    the tombs' kit, the sarcophagus's every state and frame, at ×2 (FS-RSRDG §F R40)
//   contact-merchant-2x.png    the wandering merchant's idle in every facing and the icons of his
//                              wares, the antidote beside the potions, at ×2 (FS-9JV5K §G R26)
//   contact-encounter-2x.png   (a lineup) the dungeon encounters' cast beside a townsman, each
//                              variant's idle and its own clip, the mark's looks, the cage and its
//                              key (FS-4EC7Z §H R36); each cast sheet also has its own
//                              contact-<sheet>-2x.png, every clip of every variant
//   <LINEUPS file>             a family lineup per art slice at ×2 (FS-C8VM7 §H R48): one row per
//                              sheet, each step beside the one below it, at key frames
//   contact-looks-<class>.png  a class's baked spec looks beside the class (FS-1J1CB R12), at game
//                              scale: every clip × 8 facings, each look's frame under the class's
//   contact-darkroom-<class>.png  the dark-room strip (R10, R12) at ×2: the back-facing frames of
//                              the floor's class, the class and its looks, on the run's darkest
//                              floor under the run's ambient
//   contact-outline-<class>.png   the outline strip (FS-1J1CB §Change: Looks v2 R70) at ×2: the
//                              class and its looks as black fills on one anchor at game scale,
//                              the idle and the strike key × 8 facings, each look's outline
//                              figures (R51, lib/outline.mjs) under it
//   contact-layered-<body>.png    a layered player figure (FS-4X983 R13) at game scale: every clip ×
//                              8 facings, today's whole figure over its composite (head over body,
//                              unrecoloured), then the body sheet and the head layer alone
//   contact-layered-<body>-seams.png  its seams at ×4, today's beside the composite: the frame where
//                              the body cuts most across the head (the sword across the face) and
//                              the idle facing the viewer (the beard over the collar); then the
//                              composite's idle in the 8 facings at ×1.5, the creator's scale
//   index.html                 the same from the baked atlases themselves, labelled from the
//                              manifest's `facings`, with each clip playing at its fps
// The HTML reads the committed atlases, so it also proves the manifest's frame order.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { encodePng } from "./png.mjs";
import { CLIENT_ROOT } from "./source.mjs";
import { downscale } from "./downscale.mjs";
import { CLASS_STEMS, isLookSheet } from "./darkRoom.mjs";
import { outlineFigures } from "./outline.mjs";
import { composite, cutsAcrossHead } from "./layers.mjs";

export const REVIEW_DIR = join(CLIENT_ROOT, "tools", "bake", "review");

/**
 * The icons of the wandering merchant's wares (FS-9JV5K §G R26), drawn on his contact sheet: the
 * antidote beside the health and mana potions and the tonic it must stand apart from, and the
 * Restoring Draught's flask after them (FS-9JV5K §Change: The Restoring Draught, D6).
 */
export const WARE_ICONS = ["icon_potion_health", "icon_potion_mana", "icon_vial_tonic", "icon_antidote", "icon_restoring_draught"];

const M = 16; // margin
const LABEL_W = 44; // facing-name column
const GAP = 18; // between animations

const hexRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mixRgb = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

/**
 * The family lineups (FS-C8VM7 §H R48), one per art slice, for the owner to gate a family's look
 * on: each row a sheet, a family's step-0 look first and its steps after it, so each shade sits
 * beside the one below it. A lineup is written only when every sheet it names was baked.
 */
export const LINEUPS = [
  {
    file: "contact-old-family-variants-2x.png",
    sheets: [
      "creature_ghoul_base",
      "creature_ghast_base",
      "creature_ravener_base",
      "creature_bone_archer_base",
      "creature_ashen_archer_base",
      "creature_wight_archer_base",
      "creature_troll_base",
      "creature_cave_troll_base",
      "creature_blood_troll_base",
      "creature_barrow_thrall_base",
      "creature_plague_thrall_base",
      "creature_blightborn_base",
      "creature_spire_wraith_base",
      "creature_shade_base",
      "creature_phantom_base",
      "creature_banshee_base",
    ],
  },
  {
    // the goblin beside the ghoul it stands below, each step's blade and shield looks
    file: "contact-goblin-2x.png",
    sheets: [
      "creature_ghoul_base",
      "creature_goblin_base",
      "creature_goblin_shield_base",
      "creature_goblin_cutthroat_base",
      "creature_goblin_cutthroat_shield_base",
      "creature_goblin_reaver_base",
      "creature_goblin_reaver_shield_base",
      "creature_goblin_warchief_base",
      "creature_goblin_warchief_shield_base",
    ],
  },
  {
    // the ogre beside the troll it stands over, and its steps
    file: "contact-ogre-2x.png",
    sheets: ["creature_troll_base", "creature_ogre_base", "creature_ogre_mauler_base", "creature_ogre_tyrant_base"],
  },
  {
    // the dark warrior and its Reaper, beside the ghoul (the bare skeleton it must not read as) and the troll
    file: "contact-dark-warrior-2x.png",
    sheets: ["creature_ghoul_base", "creature_troll_base", "creature_dark_warrior_base", "creature_dark_reaper_base"],
  },
  {
    // the Tome of Filth and the altar's two states, beside the chest they stand smaller than (FS-3103M §H R23)
    file: "contact-tome-altar-2x.png",
    sheets: ["chest", "tome", "altar"],
  },
  {
    // the dungeon encounters' cast beside a townsman of the same builds, each with its variants and
    // its own clip (the pilgrim's cower, the captive bound), the mark's two looks, then the cage in
    // every state and layer and its key (FS-4EC7Z §H R36)
    file: "contact-encounter-2x.png",
    sheets: ["folk_resident_trousers", "npc_pilgrim", "npc_captive", "npc_cutthroat", "npc_hooded_duelist", "npc_debtor_knight", "cage", "cage_key"],
  },
  // ── FS-W7RM2 §G R37, FS-X2F2H §Change: A sprawling Meadows R90 (I-W7RM2-7, -10, I-X2F2H-14) ──
  {
    // the Wayfarers' Road's props beside the knight for scale, every state (FS-W7RM2 §G R37's second sheet)
    file: "contact-road-props-2x.png",
    sheets: [
      "char_knight_base",
      "tent",
      "campfire",
      "bedroll",
      "milestone",
      "wagon_broken",
      "wagons_burned",
      "notice_post",
      "cairn",
      "bridge_ruined",
      "bridge_plank",
      "ford_stones",
      "wayside_shrine",
      "standing_stone",
    ],
  },
  {
    // the five bandit looks and Brother Wend beside the knight for scale, each look's idle in every
    // facing and its key frames (FS-W7RM2 §G R37); each sheet also has its contact-<sheet>-2x.png,
    // every clip of every look in 8 facings
    file: "contact-bandits-2x.png",
    sheets: ["char_knight_base", "npc_bandit_cutthroat", "npc_bandit_archer", "npc_bandit_brute", "folk_road_pilgrim"],
  },
  {
    // the field's hostile wolf and its elite beside the archer's wolf it is built from and the boar
    // (FS-X2F2H §Change: A sprawling Meadows R90): ember eyes and warm brown against dark eyes and
    // grey-brown; each sheet also has its contact-<sheet>-2x.png, every clip in 8 facings
    file: "contact-wolf-2x.png",
    sheets: ["creature_hound_base", "creature_wolf_base", "creature_wolf_elite", "creature_boar_base"],
  },
  // ── end FS-W7RM2 / FS-X2F2H lineups ──
  // ── FS-RSRDG §F R41-R45 (I-RSRDG-14, -15, -16) ──
  {
    // the Ashmar Sands' re-tones, each beside the body it is re-toned from (§F R41)
    file: "contact-sands-creatures-2x.png",
    sheets: ["creature_zombie_base", "creature_sun_husk_base", "creature_ghost_base", "creature_dust_ghost_base", "creature_hound_base", "creature_jackal_base"],
  },
  {
    // the mummy, its gilded elite and the mummy-king, beside the zombie at the fodder band (§F R42, R43)
    file: "contact-mummies-2x.png",
    sheets: ["creature_zombie_base", "creature_mummy_base", "creature_mummy_elite", "creature_mummy_king_base"],
  },
  {
    // Ishra the lantern-bearer beside a goodwife of the town (§G R45)
    file: "contact-ishra-2x.png",
    sheets: ["folk_resident_skirt", "folk_lantern_bearer"],
  },
];

/** The sheets each lineup names, from `sheets`; a lineup missing one is left out. */
export function lineupSets(sheets) {
  const byName = new Map(sheets.map((s) => [s.name, s]));
  return LINEUPS.filter((l) => l.sheets.every((n) => byName.has(n))).map((l) => ({ file: l.file, sheets: l.sheets.map((n) => byName.get(n)) }));
}

/** The clips every 8-way sheet may carry, which a lineup does not show beyond its own cells. */
const LINEUP_SHARED = new Set(["idle", "walk", "attack", "death", "run", "parry", "attack_offhand"]);

/**
 * A lineup's cells for a sheet: an 8-way sheet's idle in every facing, then its walk, its attack's
 * wind-up and strike and its death's last frame facing se, then facing se the first frame of each
 * variant's idle (`idle_<variant>`) and of each clip of its own (the pilgrim's `cower`); a
 * one-facing sheet's every frame.
 */
function lineupCells(s, facings) {
  if (s.directions === 1) return Object.values(s.animations).flatMap((a) => a.frames[0]);
  const se = facings.indexOf("se");
  const at = (anim, i) => s.animations[anim] && s.animations[anim].frames[se][Math.min(i, s.animations[anim].frames[se].length - 1)];
  const idle = s.animations.idle.frames.map((dir) => dir[0]);
  const own = Object.keys(s.animations).filter((a) => a.startsWith("idle_") || (!LINEUP_SHARED.has(a) && !a.includes("_")));
  return [...idle, at("walk", 2), at("attack", 1), at("attack", 3), at("death", Infinity), ...own.map((a) => at(a, 0))].filter(Boolean);
}

/** One lineup image at zoom `z`: a row per sheet, its name over it, every frame stood on one anchor. */
export function composeLineup(sheets, facings, labels, theme, z = 2) {
  const bg = mixRgb(hexRgb(theme.barrowDeep), hexRgb(theme.charcoal), 0.35);
  const cell = mixRgb(bg, hexRgb(theme.barrowBrown), 0.25);
  const ax = Math.max(...sheets.map((s) => s.anchor.x * s.frameWidth));
  const ay = Math.max(...sheets.map((s) => s.anchor.y * s.frameHeight));
  const cw = Math.ceil(ax + Math.max(...sheets.map((s) => (1 - s.anchor.x) * s.frameWidth)));
  const ch = Math.ceil(ay + Math.max(...sheets.map((s) => (1 - s.anchor.y) * s.frameHeight)));
  const lh = Math.max(18, ...sheets.map((s) => labels.get(s.name)?.h ?? 0));
  const cols = Math.max(...sheets.map((s) => lineupCells(s, facings).length));
  const rowH = lh + 4 + ch * z + M;
  const c = canvas(M * 2 + cols * cw * z, M + sheets.length * rowH, bg);
  sheets.forEach((s, r) => {
    const top = M + r * rowH;
    const l = labels.get(s.name);
    if (l) blit(c, l.px, l.w, l.h, M, top);
    lineupCells(s, facings).forEach((b64, i) => {
      const x = M + i * cw * z;
      const y = top + lh + 4;
      fill(c, x + 1, y + 1, cw * z - 2, ch * z - 2, cell);
      blit(c, Buffer.from(b64, "base64"), s.frameWidth, s.frameHeight, x + Math.round(ax - s.anchor.x * s.frameWidth) * z, y + Math.round(ay - s.anchor.y * s.frameHeight) * z, z);
    });
  });
  return c;
}

/**
 * The spec looks to review (FS-1J1CB R12), one set per class with a look baked: the class's own
 * sheet and its looks', from `sheets`. A class whose own sheet was not baked has no set.
 */
export function lookSets(sheets) {
  const byName = new Map(sheets.map((s) => [s.name, s]));
  return CLASS_STEMS.flatMap((stem) => {
    const base = byName.get(`char_${stem}_base`);
    const looks = sheets.filter((s) => isLookSheet(s.name) && s.name.startsWith(`char_${stem}_`)).sort((a, b) => (a.name < b.name ? -1 : 1));
    return base && looks.length ? [{ stem, base, looks }] : [];
  });
}

/**
 * A layer's frame recoloured as the client draws it (FS-4X983 R14, R15; the shader's stand-in for
 * the review): every pixel its mask (one byte a pixel) puts in a region has its channels scaled by
 * that region's target over the tone it was baked in, so its shading is kept; every other pixel
 * keeps its baked colour. `baked` and `target` are `{ skin, hair }` rgb triples (either may be
 * absent: that region keeps its colour); `values` the mask's bytes (manifest `masks.values`).
 */
export function recolour(px, mask, baked, target, values = { skin: 85, hair: 170 }) {
  const ratio = {};
  for (const region of ["skin", "hair"])
    if (baked[region] && target[region]) ratio[values[region]] = baked[region].map((v, c) => target[region][c] / Math.max(1, v));
  const out = Buffer.from(px);
  for (let p = 0; p < mask.length; p++) {
    const r = ratio[mask[p]];
    if (!r) continue;
    for (let c = 0; c < 3; c++) out[p * 4 + c] = Math.min(255, Math.round(px[p * 4 + c] * r[c]));
  }
  return out;
}

/**
 * The layered figures to review (FS-4X983 R13, I-4X983-5, I-4X983-6): one set per body sheet, with
 * every head layer it draws over it (its own, or the owner's it names in `heads`: cast.js
 * HEAD_OWNERS), beside its whole figure (the body's name less its gender, while one exists: R44;
 * else the body alone). Each layer carries its baked `appearance` (page/main.js: its race, style,
 * gender and the table tones it was baked in), so a set draws any head in any of its race's picks,
 * recoloured (`table`: the client's src/data/raceAppearance.ts). A frame and its mask are read
 * through `access` (`frameOf(sheet, k)`, `maskOf(sheet, k)`: by default the baked base64; bake.mjs
 * reads them back from the written atlases, lib/layeredReview.mjs). Composites are drawn when first
 * read, so no copy of a sheet is held that is never reviewed. `hostile` is a glowing-eyed creature,
 * for the Erfanthan's eyes beside it (R38).
 */
export function layeredSets(sheets, table, access = {}) {
  const byName = new Map(sheets.map((s) => [s.name, s]));
  const hostile = byName.get("creature_ghoul_base") ?? null;
  return sheets
    .filter((s) => s.layer === "body")
    .flatMap((body) => {
      const whole = access.wholeOf?.(body) ?? byName.get(body.name.replace(/_[mf]$/, "")) ?? body;
      const heads = sheets.filter((s) => s.layer === "head" && s.body === (body.heads ?? body.name));
      return heads.length ? [layeredSet(whole, body, heads, hostile, table, access)] : [];
    });
}

/** The tone of an appearance pick (`kind`: skinShades or hairColours) of `race` for `gender`, as rgb. */
const pickTone = (table, race, kind, i, gender) => table.toneRgb(table.toneFor(table.RACE_APPEARANCE[race][kind][i], gender));

function layeredSet(whole, body, heads, hostile, table, access = {}) {
  const gender = body.appearance.gender;
  const rgb = (tones) => ({ skin: table.toneRgb(tones.skin), hair: table.toneRgb(tones.hair) });
  const frame = access.frameOf ?? ((s, k) => Buffer.from(s.animations[k.anim].frames[k.d][k.i], "base64"));
  const mask = access.maskOf ?? ((s, k) => Buffer.from(s.masks[k.anim][k.d][k.i], "base64"));
  /** A race's pick (shade, colour) as target tones; the race's default for any left out. */
  const pick = (race, { shade, colour } = {}) => {
    const d = table.RACE_APPEARANCE[race].defaults[gender];
    const sh = shade ?? d.skinShade;
    const co = colour ?? d.hairColour;
    return { shade: sh, colour: co, skin: pickTone(table, race, "skinShades", sh, gender), hair: pickTone(table, race, "hairColours", co, gender) };
  };
  /** One frame of `head` over the body, both recoloured to `p` (R7, R14). */
  const drawn = (head, p, k) =>
    composite(recolour(frame(body, k), mask(body, k), rgb(body.appearance.tones), { skin: p.skin }), recolour(frame(head, k), mask(head, k), rgb(head.appearance.tones), p));
  const slug = (race, kind, i) => table.RACE_APPEARANCE[race][kind][i].slug;
  const nameOf = (head, p) => `${head.name} (${slug(head.appearance.race, "skinShades", p.shade)}, ${slug(head.appearance.race, "hairColours", p.colour)})`;
  /** A head drawn over the body, recoloured to `p`, as a sheet like the body's; its frames drawn when first read. */
  const figure = (head, p = pick(head.appearance.race)) => {
    const titled = { ...body, name: nameOf(head, p), source: "head over body, recoloured as the client draws it" };
    let frames = null;
    return Object.defineProperty(titled, "animations", {
      enumerable: true,
      get: () =>
        (frames ??= Object.fromEntries(
          Object.entries(body.animations).map(([anim, a]) => [anim, { ...a, frames: a.frames.map((dir, d) => dir.map((_, i) => drawn(head, p, { anim, d, i }).toString("base64"))) }]),
        )),
    });
  };
  const races = [...new Set(heads.map((h) => h.appearance.race))];
  /** The race's default head for this gender (R40). */
  const defaultHead = (race) => {
    const r = table.RACE_APPEARANCE[race];
    return heads.find((h) => h.appearance.race === race && h.appearance.style === r.hairstyles[r.defaults[gender].hairstyle]);
  };
  return { whole, body, heads, hostile, races, gender, pick, figure, drawn, nameOf, frame, defaultHead };
}

/** The captions of the layered review's close-ups and strips. */
const LAYERED_CAPTIONS = {
  seams: ["the body across the head", "idle se", "idle nw", "idle n"],
  creator: "idle at x1.5, as baked (the creator's scale): head over body in its race's default",
  tones: "idle se at game scale: the three skin shades, then the four hair colours; lit, then in the run's dark",
  eyes: "the Erfanthan's irises beside a hostile's glowing eyes: game scale, then x4",
};

/** The label texts the layered sets' review needs, drawing no composite. */
export function layeredTexts(sets, facings) {
  if (!sets.length) return [];
  const texts = new Set([...LAYERED_CAPTIONS.seams, LAYERED_CAPTIONS.creator, LAYERED_CAPTIONS.tones, LAYERED_CAPTIONS.eyes]);
  for (const set of sets) {
    const titled = (head) => ({ ...set.body, name: set.nameOf(head, set.pick(head.appearance.race)), source: "head over body, recoloured as the client draws it" });
    for (const t of labelTexts([set.whole, ...set.heads.map(titled)], facings)) texts.add(t);
    for (const head of set.heads) texts.add(head.name);
    for (const race of set.races) texts.add(race);
  }
  return [...texts];
}

/** A crop round the pixels of `heads` frames (straight RGBA, W × H), padded, the same for each. */
function headBox(frames, W, H, pad = 12) {
  let [x0, y0, x1, y1] = [W, H, 0, 0];
  for (const f of frames)
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        if (f[(y * W + x) * 4 + 3]) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  if (x1 < x0) return { x: 0, y: 0, w: W, h: H };
  const x = Math.max(0, x0 - pad);
  const y = Math.max(0, y0 - pad);
  return { x, y, w: Math.min(W, x1 + pad) - x, h: Math.min(H, y1 + 2 * pad) - y };
}

const cropRgba = (frame, W, r) => {
  const out = Buffer.alloc(r.w * r.h * 4);
  for (let row = 0; row < r.h; row++) frame.copy(out, row * r.w * 4, ((r.y + row) * W + r.x) * 4, ((r.y + row) * W + r.x + r.w) * 4);
  return out;
};

/**
 * A layered set's seam close-ups (R13, R39b) at ×`z`: for every head, in its race's default, the
 * frame where the body cuts most across the head (a weapon across the face), the idle facing the
 * viewer (the beard over the collar, the tusks at the mouth), and the idle from `nw` and `n` (a
 * fall or braid over the back, a crest or scalp-lock on the crown).
 */
export function composeLayeredSeams(set, facings, labels, theme, z = 4) {
  const bg = mixRgb(hexRgb(theme.barrowDeep), hexRgb(theme.charcoal), 0.35);
  const cell = mixRgb(bg, hexRgb(theme.barrowBrown), 0.25);
  const W = set.body.frameWidth;
  const H = set.body.frameHeight;
  const idle = (f) => ({ anim: "idle", d: Math.max(0, facings.indexOf(f)), i: 0 });
  const rows = set.heads.map((head) => {
    let cut = { anim: "idle", d: 0, i: 0, n: -1 };
    // the body's clips only: a preview body bakes two of its borrowed heads' (FS-4X983 R34)
    for (const [anim, a] of Object.entries(head.animations).filter(([anim]) => set.body.animations[anim]))
      a.frames.forEach((dir, d) =>
        dir.forEach((_, i) => {
          const n = cutsAcrossHead(set.frame(set.body, { anim, d, i }), set.frame(head, { anim, d, i }), W);
          if (n > cut.n) cut = { anim, d, i, n };
        }),
      );
    const keys = [cut, idle("se"), idle("nw"), idle("n")];
    const p = set.pick(head.appearance.race);
    const frames = keys.map((k) => set.drawn(head, p, k));
    const boxes = keys.map((k) => headBox([set.frame(head, k)], W, H));
    return { head, frames, boxes };
  });
  const lh = Math.max(18, ...[...labels.values()].map((l) => l.h));
  const colW = LAYERED_CAPTIONS.seams.map((_, j) => Math.max(...rows.map((r) => r.boxes[j].w)) * z);
  const rowH = (r) => lh + 4 + Math.max(...r.boxes.map((b) => b.h)) * z + M;
  const width = M * 2 + colW.reduce((a, b) => a + b + GAP, -GAP);
  const c = canvas(width, M + lh + 4 + rows.reduce((n, r) => n + rowH(r), 0), bg);
  const stamp = (text, x, y) => {
    const l = labels.get(text);
    if (l) blit(c, l.px, l.w, l.h, x, y);
  };
  let x = M;
  LAYERED_CAPTIONS.seams.forEach((t, j) => {
    stamp(t, x, M);
    x += colW[j] + GAP;
  });
  let y = M + lh + 4;
  for (const r of rows) {
    stamp(r.head.name, M, y);
    let cx = M;
    r.frames.forEach((f, j) => {
      const b = r.boxes[j];
      fill(c, cx, y + lh + 4, b.w * z, b.h * z, cell);
      blit(c, cropRgba(f, W, b), b.w, b.h, cx, y + lh + 4, z);
      cx += colW[j] + GAP;
    });
    y += rowH(r);
  }
  return c;
}

/** Every head of a set, in its race's default, idle in the 8 facings at its baked px: the creator's ×1.5 (R34, R13). */
export function composeLayeredCreator(set, facings, labels, theme) {
  const bg = mixRgb(hexRgb(theme.barrowDeep), hexRgb(theme.charcoal), 0.35);
  const cell = mixRgb(bg, hexRgb(theme.barrowBrown), 0.25);
  const W = set.body.frameWidth;
  const H = set.body.frameHeight;
  const lh = Math.max(18, ...[...labels.values()].map((l) => l.h));
  const c = canvas(M * 2 + facings.length * W, M + lh + 4 + set.heads.length * (lh + 4 + H), bg);
  const stamp = (text, x, y) => {
    const l = labels.get(text);
    if (l) blit(c, l.px, l.w, l.h, x, y);
  };
  stamp(LAYERED_CAPTIONS.creator, M, M);
  set.heads.forEach((head, r) => {
    const y = M + lh + 4 + r * (lh + 4 + H);
    stamp(head.name, M, y);
    const p = set.pick(head.appearance.race);
    facings.forEach((_, d) => {
      fill(c, M + d * W + 1, y + lh + 4 + 1, W - 2, H - 2, cell);
      blit(c, set.drawn(head, p, { anim: "idle", d, i: 0 }), W, H, M + d * W, y + lh + 4);
    });
  });
  return c;
}

/** The box round the opaque pixels of `px` (straight RGBA, w × h) in rows `y0`..`y1`, padded. */
function opaqueBox(px, w, h, pad = 2, y0 = 0, y1 = h) {
  let [a, b, c, d] = [w, h, -1, -1];
  for (let y = y0; y < y1; y++)
    for (let x = 0; x < w; x++)
      if (px[(y * w + x) * 4 + 3] > 64) [a, b, c, d] = [Math.min(a, x), Math.min(b, y), Math.max(c, x), Math.max(d, y)];
  if (c < 0) return { x: 0, y: 0, w, h };
  const x = Math.max(0, a - pad);
  const y = Math.max(0, b - pad);
  return { x, y, w: Math.min(w, c + pad + 1) - x, h: Math.min(h, d + pad + 1) - y };
}

/**
 * Each race's tones side by side (R39a, R38): its default head facing `se` at game scale, cropped
 * to the head and shown ×`z`, in its three skin shades and then its four hair colours, lit and then
 * in the run's dark (`ambient`, sRGB); and the Erfanthan's eyes beside a hostile's glowing eyes,
 * both at game scale and at ×`z`.
 */
export function composeLayeredTones(set, facings, labels, theme, ambient = [255, 255, 255], z = 4) {
  const bg = mixRgb(hexRgb(theme.barrowDeep), hexRgb(theme.charcoal), 0.35);
  const lit = mixRgb(bg, hexRgb(theme.barrowBrown), 0.25);
  const dark = lit.map((v, i) => Math.round((v * ambient[i]) / 255));
  const k = { anim: "idle", d: Math.max(0, facings.indexOf("se")), i: 0 };
  const W = set.body.frameWidth;
  const H = set.body.frameHeight;
  const s = set.body.scale ?? 1;
  const w1 = Math.round(W / s);
  const h1 = Math.round(H / s);
  const at1 = (px) => downscale(px, W, H, s);
  const lh = Math.max(18, ...[...labels.values()].map((l) => l.h));
  const darken = (px) => {
    const out = Buffer.from(px);
    for (let o = 0; o < out.length; o += 4) for (let ch = 0; ch < 3; ch++) out[o + ch] = Math.round((out[o + ch] * ambient[ch]) / 255);
    return out;
  };
  // each race's crop: its default head's pixels with the collar under them, at 1x
  const crops = new Map(
    set.races.map((race) => {
      const b = opaqueBox(at1(set.frame(set.defaultHead(race), k)), w1, h1, 3);
      return [race, { ...b, h: Math.min(h1 - b.y, b.h + 6) }];
    }),
  );
  const cw = Math.max(...[...crops.values()].map((b) => b.w)) * z;
  const ch = Math.max(...[...crops.values()].map((b) => b.h)) * z;
  const rowH = lh + 4 + 2 * ch + 4 + M;
  const hostile = set.races.includes("erfanthan") ? set.hostile : null;
  const hw = hostile ? Math.round(hostile.frameWidth / (hostile.scale ?? 1)) : 0;
  const hh = hostile ? Math.round(hostile.frameHeight / (hostile.scale ?? 1)) : 0;
  // the eyes row: both figures at game scale, then both heads at ×z (at most a crop's width each)
  const eyesW = hostile ? w1 + hw + 2 * cw + 4 * GAP : 0;
  const c = canvas(M * 2 + Math.max(7 * (cw + GAP), eyesW), M + lh + 4 + set.races.length * rowH + (hostile ? lh + 4 + Math.max(ch, h1, hh) + M : 0), bg);
  const stamp = (text, x, y) => {
    const l = labels.get(text);
    if (l) blit(c, l.px, l.w, l.h, x, y);
  };
  stamp(LAYERED_CAPTIONS.tones, M, M);
  set.races.forEach((race, r) => {
    const def = set.pick(race);
    const head = set.defaultHead(race);
    const b = crops.get(race);
    const picks = [0, 1, 2].map((shade) => set.pick(race, { shade, colour: def.colour })).concat([0, 1, 2, 3].map((colour) => set.pick(race, { shade: def.shade, colour })));
    const y = M + lh + 4 + r * rowH;
    stamp(race, M, y);
    picks.forEach((p, j) => {
      const px = cropRgba(at1(set.drawn(head, p, k)), w1, b);
      const x = M + j * (cw + GAP);
      fill(c, x, y + lh + 4, cw, ch, lit);
      blit(c, px, b.w, b.h, x, y + lh + 4, z);
      fill(c, x, y + lh + 4 + ch + 4, cw, ch, dark);
      blit(c, darken(px), b.w, b.h, x, y + lh + 4 + ch + 4, z);
    });
  });
  if (hostile) {
    const y = M + lh + 4 + set.races.length * rowH;
    stamp(LAYERED_CAPTIONS.eyes, M, y);
    const top = y + lh + 4;
    const erf = at1(set.drawn(set.defaultHead("erfanthan"), set.pick("erfanthan"), k));
    const hpx = downscale(Buffer.from(hostile.animations.idle.frames[k.d][0], "base64"), hostile.frameWidth, hostile.frameHeight, hostile.scale ?? 1);
    // at game scale, side by side; then each head at ×z
    fill(c, M, top, w1, h1, lit);
    blit(c, erf, w1, h1, M, top);
    fill(c, M + w1 + GAP, top, hw, hh, lit);
    blit(c, hpx, hw, hh, M + w1 + GAP, top);
    const eb = crops.get("erfanthan");
    let x = M + w1 + hw + 2 * GAP;
    fill(c, x, top, eb.w * z, eb.h * z, lit);
    blit(c, cropRgba(erf, w1, eb), eb.w, eb.h, x, top, z);
    x += eb.w * z + GAP;
    // the hostile's head: its opaque pixels in the top quarter of its figure
    const fig = opaqueBox(hpx, hw, hh, 0);
    const found = opaqueBox(hpx, hw, hh, 3, fig.y, fig.y + Math.round(fig.h / 4));
    const hb = { ...found, w: Math.min(found.w, Math.floor(cw / z)), h: Math.min(found.h, Math.floor(ch / z)) };
    fill(c, x, top, hb.w * z, hb.h * z, lit);
    blit(c, cropRgba(hpx, hw, hb), hb.w, hb.h, x, top, z);
  }
  return c;
}

/** A sheet's frame at game scale: a sheet baked at `scale` px per screen px brought back to 1x. */
const at1x = (s, b64) => downscale(Buffer.from(b64, "base64"), s.frameWidth, s.frameHeight, s.scale ?? 1);

/** Sheets laid on one anchor at game scale: the anchor's px and the cell that holds every frame. */
function commonCell(sheets) {
  const w = (s) => s.frameWidth / (s.scale ?? 1);
  const h = (s) => s.frameHeight / (s.scale ?? 1);
  const ax = Math.max(...sheets.map((s) => s.anchor.x * w(s)));
  const ay = Math.max(...sheets.map((s) => s.anchor.y * h(s)));
  return {
    cw: Math.ceil(ax + Math.max(...sheets.map((s) => (1 - s.anchor.x) * w(s)))),
    ch: Math.ceil(ay + Math.max(...sheets.map((s) => (1 - s.anchor.y) * h(s)))),
    // where a sheet's 1x frame goes in the cell, so its anchor lands on the common one
    off: (s) => [Math.round(ax - s.anchor.x * w(s)), Math.round(ay - s.anchor.y * h(s))],
    w,
    h,
  };
}

/**
 * A class's looks beside it (FS-1J1CB R12) at game scale: a column per frame of every clip any of
 * them has, in clip order (a look's own clips, the Berserker's off-hand ones, after the class's),
 * and for each facing a row per sheet, the class first, so each look's frame sits under the
 * class's same frame. Every frame stands on one anchor.
 */
export function composeLooks(base, looks, facings, labels, theme) {
  const sheets = [base, ...looks];
  const bg = mixRgb(hexRgb(theme.barrowDeep), hexRgb(theme.charcoal), 0.35);
  const cells = [mixRgb(bg, hexRgb(theme.barrowBrown), 0.18), mixRgb(bg, hexRgb(theme.barrowBrown), 0.32)];
  const { cw, ch, off, w, h } = commonCell(sheets);
  const clips = [...new Set(sheets.flatMap((s) => Object.keys(s.animations)))];
  const span = (anim) => Math.max(...sheets.map((s) => s.animations[anim]?.frames[0].length ?? 0));
  const lh = Math.max(18, ...[...labels.values()].map((l) => l.h));
  const lw = Math.max(LABEL_W, ...sheets.map((s) => labels.get(s.name)?.w ?? 0)) + 12;
  const cols = [];
  let x = M + lw;
  for (const anim of clips) {
    cols.push({ anim, x });
    x += span(anim) * cw + GAP;
  }
  const titles = M;
  const header = titles + sheets.length * (lh + 4) + 4;
  const top = header + lh + 4;
  const groupH = sheets.length * ch + GAP;
  const c = canvas(x - GAP + M, top + facings.length * groupH, bg);
  const stamp = (text, sx, sy) => {
    const l = labels.get(text);
    if (l) blit(c, l.px, l.w, l.h, sx, sy);
  };
  sheets.forEach((s, r) => stamp(titleOf(s), M, titles + r * (lh + 4)));
  for (const { anim, x: cx } of cols) {
    const owner = sheets.find((s) => s.animations[anim]);
    stamp(headerOf(anim, owner.animations[anim]), cx, header);
  }
  facings.forEach((f, d) => {
    sheets.forEach((s, r) => {
      const y = top + d * groupH + r * ch;
      stamp(s.name, M, y + 2);
      if (r === 0) stamp(f, M, y + 2 + lh);
      const [ox, oy] = off(s);
      for (const { anim, x: cx } of cols) {
        const a = s.animations[anim];
        for (let i = 0; i < span(anim); i++) fill(c, cx + i * cw + 1, y + 1, cw - 2, ch - 2, cells[r === 0 ? 0 : 1]);
        a?.frames[d].forEach((b64, i) => blit(c, at1x(s, b64), w(s), h(s), cx + i * cw + ox, y + oy));
      }
    });
  });
  return c;
}

/**
 * The dark-room strip (FS-1J1CB R10, R12) at zoom `z`: a row per sheet (`sheets`: the floor's
 * class, the class, its looks), each its back-facing (`n`) idle and walk frames at game scale,
 * lit as the world lights them: sprite and floor both multiplied by the run's ambient, the floor
 * the run's darkest ground tone. `floor` and `ambient` are sRGB [r, g, b].
 */
export function composeDarkRoom(sheets, facings, labels, theme, { floor, ambient }, z = 2) {
  const bg = mixRgb(hexRgb(theme.barrowDeep), hexRgb(theme.charcoal), 0.35);
  const lit = (rgb) => rgb.map((v, i) => Math.round((v * ambient[i]) / 255));
  const ground = lit(floor);
  const n = facings.indexOf("n");
  const { cw, ch, off, w, h } = commonCell(sheets);
  const framesOf = (s) => ["idle", "walk"].flatMap((anim) => s.animations[anim]?.frames[n] ?? []);
  const lh = Math.max(18, ...[...labels.values()].map((l) => l.h));
  const cols = Math.max(...sheets.map((s) => framesOf(s).length));
  const rowH = lh + 4 + ch * z + M;
  const c = canvas(M * 2 + cols * cw * z, M + sheets.length * rowH, bg);
  sheets.forEach((s, r) => {
    const y0 = M + r * rowH;
    const l = labels.get(s.name);
    if (l) blit(c, l.px, l.w, l.h, M, y0);
    const [ox, oy] = off(s);
    framesOf(s).forEach((b64, i) => {
      const x = M + i * cw * z;
      const y = y0 + lh + 4;
      fill(c, x, y, cw * z, ch * z, ground);
      // the sprite under the light-map: each texel multiplied by the ambient
      const px = at1x(s, b64);
      for (let o = 0; o < px.length; o += 4) [px[o], px[o + 1], px[o + 2]] = lit([px[o], px[o + 1], px[o + 2]]);
      blit(c, px, w(s), h(s), x + ox * z, y + oy * z, z);
    });
  });
  return c;
}

/** The attack's strike key (FS-2325V: 7 keys at 12 fps, the strike at key 3). */
const STRIKE_KEY = 3;

/**
 * The outline strip (FS-1J1CB §Change: Looks v2 R70) at zoom `z`: a row per sheet (the class, then
 * its looks), each its idle (key 0) and its attack's strike key in every facing, filled black on
 * one anchor at game scale on a pale cell, so the owner judges the outline alone (R50); each
 * look's figures ({@link outlineTexts}) printed under it.
 */
export function composeOutline(base, looks, facings, labels, theme, z = 2) {
  const sheets = [base, ...looks];
  const bg = mixRgb(hexRgb(theme.barrowDeep), hexRgb(theme.charcoal), 0.35);
  const pale = hexRgb(theme.vellum);
  const ink = hexRgb(theme.pitch);
  const { cw, ch, off, w, h } = commonCell(sheets);
  const keys = [
    ["idle", 0],
    ["attack", STRIKE_KEY],
  ];
  const lh = Math.max(18, ...[...labels.values()].map((l) => l.h));
  const lw = Math.max(LABEL_W, ...sheets.map((s) => labels.get(s.name)?.w ?? 0)) + 12;
  const texts = outlineTexts({ base, looks }, facings);
  const header = M;
  const top = header + lh + 4;
  const rowH = ch * z + 4;
  const groupW = keys.length * cw * z + GAP;
  const notes = top + sheets.length * rowH + M;
  const width = Math.max(M + lw + facings.length * groupW - GAP + M, M * 2 + Math.max(0, ...texts.map((t) => labels.get(t)?.w ?? 0)));
  const c = canvas(width, notes + texts.length * (lh + 4) + M, bg);
  const stamp = (text, sx, sy) => {
    const l = labels.get(text);
    if (l) blit(c, l.px, l.w, l.h, sx, sy);
  };
  facings.forEach((f, d) => stamp(f, M + lw + d * groupW, header));
  sheets.forEach((s, r) => {
    const y = top + r * rowH;
    stamp(s.name, M, y + 2);
    const [ox, oy] = off(s);
    facings.forEach((_, d) =>
      keys.forEach(([anim, k], i) => {
        const x = M + lw + d * groupW + i * cw * z;
        fill(c, x + 1, y + 1, cw * z - 2, ch * z - 2, pale);
        const b64 = s.animations[anim]?.frames[d][k];
        if (!b64) return;
        // the frame's own colours dropped: every px it covers, black, by its coverage
        const px = at1x(s, b64);
        for (let o = 0; o < px.length; o += 4) [px[o], px[o + 1], px[o + 2]] = ink;
        blit(c, px, w(s), h(s), x + ox * z, y + oy * z, z);
      }),
    );
  });
  texts.forEach((t, i) => stamp(t, M, notes + i * (lh + 4)));
  return c;
}

/** Each look's outline figures (R51, lib/outline.mjs) as the strip prints them and the bake logs them. */
export function outlineTexts(set, facings) {
  return outlineFigures(set, facings).map(
    (f) => `${f.sheet}  ·  outline vs ${set.base.name} ${f.base.toFixed(3)}${f.siblings.map((o) => `  ·  vs ${o.sheet} ${o.figure.toFixed(3)}`).join("")}`,
  );
}

/** The label texts the contact sheet needs, rendered by the bake page (main.js bakeLabels). */
export function labelTexts(sheets, facings) {
  const texts = new Set(facings);
  for (const s of sheets) {
    texts.add(s.name);
    texts.add(titleOf(s));
    for (const [anim, a] of Object.entries(s.animations)) texts.add(headerOf(anim, a));
  }
  return [...texts];
}

const titleOf = (s) => `${s.name}  ·  ${s.frameWidth}×${s.frameHeight}  ·  ${s.source}`;
const headerOf = (anim, a) => `${anim}  ${a.frames[0].length}f @ ${a.fps}fps${a.loop ? " loop" : ""}`;

function canvas(width, height, bg) {
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = bg[0];
    rgba[i * 4 + 1] = bg[1];
    rgba[i * 4 + 2] = bg[2];
    rgba[i * 4 + 3] = 255;
  }
  return { width, height, rgba };
}

function fill(c, x0, y0, w, h, col) {
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) {
      const o = (y * c.width + x) * 4;
      c.rgba[o] = col[0];
      c.rgba[o + 1] = col[1];
      c.rgba[o + 2] = col[2];
    }
}

/** Alpha-blends straight RGBA `px` (w × h) at (x0, y0), scaled by `z` (nearest). */
function blit(c, px, w, h, x0, y0, z = 1) {
  for (let y = 0; y < h * z; y++) {
    const sy = Math.floor(y / z);
    const row = (y0 + y) * c.width;
    for (let x = 0; x < w * z; x++) {
      const s = (sy * w + Math.floor(x / z)) * 4;
      const a = px[s + 3];
      if (a === 0) continue;
      const o = (row + x0 + x) * 4;
      const t = a / 255;
      c.rgba[o] = Math.round(px[s] * t + c.rgba[o] * (1 - t));
      c.rgba[o + 1] = Math.round(px[s + 1] * t + c.rgba[o + 1] * (1 - t));
      c.rgba[o + 2] = Math.round(px[s + 2] * t + c.rgba[o + 2] * (1 - t));
    }
  }
}

function layout(sheets, z, labels) {
  const lh = labels.get(sheets[0] ? titleOf(sheets[0]) : "")?.h ?? 18;
  const blocks = [];
  let y = M;
  let width = 0;
  // a character or creature: one block per sheet, a row per facing
  for (const s of sheets.filter((x) => x.directions > 1)) {
    const title = y;
    y += lh + 4;
    const header = y;
    y += lh;
    const cols = [];
    let x = M + LABEL_W;
    for (const [anim, a] of Object.entries(s.animations)) {
      cols.push({ anim, a, x });
      x += a.frames[0].length * s.frameWidth * z + GAP;
    }
    width = Math.max(width, x - GAP + M);
    blocks.push({ s, title, titleX: M, header, top: y, cols });
    y += s.directions * s.frameHeight * z + M * 2;
  }
  // a one-facing sheet (the tower's): blocks flow left to right, wrapping at the widest row
  const wrap = Math.max(width, 1600 * z);
  let x0 = M;
  let rowH = 0;
  for (const s of sheets.filter((x) => x.directions === 1)) {
    const framesW = Object.values(s.animations).reduce((n, a) => n + a.frames[0].length * s.frameWidth * z + GAP, -GAP);
    const w = Math.max(framesW, labels.get(titleOf(s))?.w ?? 0);
    if (x0 > M && x0 + w > wrap) {
      y += rowH;
      x0 = M;
      rowH = 0;
    }
    const cols = [];
    let x = x0;
    for (const [anim, a] of Object.entries(s.animations)) {
      cols.push({ anim, a, x });
      x += a.frames[0].length * s.frameWidth * z + GAP;
    }
    blocks.push({ s, title: y, titleX: x0, header: y + lh + 4, top: y + 2 * lh + 4, cols });
    rowH = Math.max(rowH, 2 * lh + 4 + s.frameHeight * z + M * 2);
    x0 += w + GAP * 2;
    width = Math.max(width, x0 - GAP * 2 + M);
  }
  return { width, height: y + rowH, blocks };
}

/** One contact sheet image for `sheets` at zoom `z`. `theme` is BARROW. */
export function composeContact(sheets, facings, labels, theme, z = 1) {
  const bg = mixRgb(hexRgb(theme.barrowDeep), hexRgb(theme.charcoal), 0.35);
  const cell = mixRgb(bg, hexRgb(theme.barrowBrown), 0.25);
  const { width, height, blocks } = layout(sheets, z, labels);
  const c = canvas(width, height, bg);
  const stamp = (text, x, y) => {
    const l = labels.get(text);
    if (l) blit(c, l.px, l.w, l.h, x, y);
  };
  for (const { s, title, titleX, header, top, cols } of blocks) {
    stamp(titleOf(s), titleX, title);
    for (const { anim, a, x } of cols) {
      stamp(headerOf(anim, a), x, header);
      a.frames.forEach((dir, d) =>
        dir.forEach((b64, i) => {
          const fx = x + i * s.frameWidth * z;
          const fy = top + d * s.frameHeight * z;
          fill(c, fx + 1, fy + 1, s.frameWidth * z - 2, s.frameHeight * z - 2, cell);
          blit(c, Buffer.from(b64, "base64"), s.frameWidth, s.frameHeight, fx, fy, z);
        }),
      );
    }
    if (s.directions > 1) facings.forEach((f, d) => stamp(f, M + 6, top + d * s.frameHeight * z + (s.frameHeight * z) / 2 - 9));
  }
  return c;
}

/** Contact images one under another, left-aligned, on the contact sheet's ground. */
function stack(images, theme) {
  const bg = mixRgb(hexRgb(theme.barrowDeep), hexRgb(theme.charcoal), 0.35);
  const c = canvas(Math.max(...images.map((i) => i.width)), images.reduce((n, i) => n + i.height, 0), bg);
  let y = 0;
  for (const img of images) {
    for (let row = 0; row < img.height; row++) img.rgba.copy(c.rgba, ((y + row) * c.width) * 4, row * img.width * 4, (row + 1) * img.width * 4);
    y += img.height;
  }
  return c;
}

/** The HTML review page: the committed atlases, framed by the manifest, animated. */
export function reviewHtml(manifest, names, theme) {
  const sheets = Object.fromEntries(names.map((n) => [n, manifest.sheets[n]]));
  // a sheet's own atlas, plus any page an oversized sheet's animation spilled onto (FS-Q14EV §B.7)
  const pagesOf = (s) => [s.atlas, ...Object.values(s.animations).map((a) => a.atlas ?? s.atlas)];
  const atlases = Object.fromEntries(
    [...new Set(names.flatMap((n) => pagesOf(manifest.sheets[n])))].map((k) => [k, `../../../public/art/${manifest.atlases[k].image}`]),
  );
  const data = JSON.stringify({ facings: manifest.facings, sheets, atlases });
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Barrowspire character review</title>
<style>
body{margin:0;padding:16px;background:${theme.charcoal};color:${theme.vellum};font:14px/1.4 sans-serif}
h1{font-size:18px;margin:0 0 4px}h2{font-size:15px;margin:28px 0 6px;color:${theme.amber}}
p{margin:0 0 12px;color:${theme.vellumDark}}
table{border-collapse:collapse;margin:0 0 10px}td,th{padding:0 6px 0 0;vertical-align:middle}
th{font-weight:600;text-align:left;color:${theme.vellumDark};font-size:12px}
canvas{background:${theme.umber};display:block}
.z2 canvas{image-rendering:auto}
.scale{display:flex;gap:24px;flex-wrap:wrap}
</style></head><body>
<h1>Character and creature review (FS-2325V §E.7)</h1>
<p>Every class and creature, 8 facings × each animation. Left: game scale (1×). Right: ×2. The
first column plays the clip at its fps. Rows are labelled from the manifest's <code>facings</code>;
se faces the viewer. Regenerated by <code>npm run bake</code>.</p>
<div id="root"></div>
<script>
const D = ${data};
const root = document.getElementById("root");
const imgs = {};
for (const [k, src] of Object.entries(D.atlases)) { imgs[k] = new Image(); imgs[k].src = src; }
function frameCanvas(s, img, pos, zoom) {
  // a sheet baked at 2x (FS-HF0WW) is drawn at half its px, as the game draws it
  const z = zoom / (s.scale || 1);
  const c = document.createElement("canvas");
  c.width = s.frameWidth * z; c.height = s.frameHeight * z;
  // a trimmed frame's cut goes back where it was cut from (lib/trim.mjs)
  const draw = (p) => { const g = c.getContext("2d"); g.clearRect(0, 0, c.width, c.height);
    const t = p.trim || { x: 0, y: 0, w: s.frameWidth, h: s.frameHeight };
    g.drawImage(img, p.x, p.y, t.w, t.h, t.x * z, t.y * z, t.w * z, t.h * z); };
  if (img.complete) draw(pos); else img.addEventListener("load", () => draw(pos));
  c.draw = draw;
  return c;
}
function table(name, s, anim, z) {
  const a = s.animations[anim]; const img = imgs[a.atlas || s.atlas];
  const t = document.createElement("table");
  const head = t.insertRow(); head.innerHTML = "<th></th><th>play</th>" + a.frames[0].map((_, i) => "<th>" + i + "</th>").join("");
  a.frames.forEach((dir, d) => {
    const r = t.insertRow();
    r.insertCell().textContent = D.facings[d];
    const live = frameCanvas(s, img, dir[0], z); r.insertCell().appendChild(live);
    let i = 0;
    setInterval(() => { i = a.loop ? (i + 1) % dir.length : Math.min(dir.length, i + 1) % (dir.length + 4);
      live.draw(dir[Math.min(i, dir.length - 1)]); }, 1000 / (a.fps || 1));
    dir.forEach((p) => r.insertCell().appendChild(frameCanvas(s, img, p, z)));
  });
  return t;
}
for (const [name, s] of Object.entries(D.sheets)) {
  const h = document.createElement("h2"); h.textContent = name + "  ·  " + s.frameWidth + "×" + s.frameHeight + "  ·  " + s.source; root.appendChild(h);
  for (const anim of Object.keys(s.animations)) {
    const a = s.animations[anim];
    const sub = document.createElement("p"); sub.textContent = anim + " — " + a.frames[0].length + " frames @ " + a.fps + " fps" + (a.loop ? ", loops" : ", plays once"); root.appendChild(sub);
    const row = document.createElement("div"); row.className = "scale";
    const z1 = document.createElement("div"); z1.appendChild(table(name, s, anim, 1));
    const z2 = document.createElement("div"); z2.className = "z2"; z2.appendChild(table(name, s, anim, 2));
    row.append(z1, z2); root.appendChild(row);
  }
}
</script></body></html>
`;
}

/** The most RGBA one page of the 1x contact sheet may hold: a quarter of what Node can allocate. */
export const CONTACT_PAGE_BYTES = 2 ** 30;

/** `sheets` split, in order, into runs whose 1x contact sheet stays within CONTACT_PAGE_BYTES. */
export function contactPages(sheets, labels, budget = CONTACT_PAGE_BYTES) {
  const pages = [];
  let page = [];
  const bytes = (set) => {
    const { width, height } = layout(set, 1, labels);
    return width * height * 4;
  };
  for (const s of sheets) {
    if (page.length && bytes([...page, s]) > budget) {
      pages.push(page);
      page = [];
    }
    page.push(s);
  }
  if (page.length) pages.push(page);
  return pages;
}

/**
 * One layered set's review (FS-4X983 R13) into `dir`: each race's heads over the body, recoloured
 * to the race's default, beside today's whole figure; the seams; the creator's x1.5; the tones side
 * by side. Returns the files written.
 */
export function writeLayeredSet(set, { facings, labels, theme, ambient = null, dir = REVIEW_DIR }) {
  mkdirSync(dir, { recursive: true });
  const files = [];
  const write = (file, img) => {
    writeFileSync(join(dir, file), encodePng(img.width, img.height, img.rgba, { fast: true }));
    files.push(join(dir, file));
  };
  const family = set.body.name.replace(/^char_/, "");
  for (const race of set.races)
    write(`contact-layered-${family}-${race}.png`, composeLooks(set.whole, set.heads.filter((h) => h.appearance.race === race).map((h) => set.figure(h)), facings, labels, theme));
  write(`contact-layered-${family}-seams.png`, composeLayeredSeams(set, facings, labels, theme));
  write(`contact-layered-${family}-creator.png`, composeLayeredCreator(set, facings, labels, theme));
  write(`contact-layered-${family}-tones.png`, composeLayeredTones(set, facings, labels, theme, ambient ?? undefined));
  return files;
}

/**
 * Writes the review set into `dir` (`lineups`: lineupSets of every baked sheet; `looks`: lookSets
 * of every baked sheet, with `darkRoom`: the floor's class sheet and the run's floor and ambient);
 * returns the files written.
 */
export function writeReview({ sheets, facings, labels, manifest, theme, lineups = [], looks = [], darkRoom = null, layered = [], ambient = null, dir = REVIEW_DIR }) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, ".gitignore"), "# regenerated by npm run bake for the owner's review; not committed\n*\n!.gitignore\n");
  const files = [];
  contactPages(sheets, labels).forEach((page, i) => {
    const one = composeContact(page, facings, labels, theme, 1);
    const file = i === 0 ? "contact-sheet.png" : `contact-sheet-${i + 1}.png`;
    writeFileSync(join(dir, file), encodePng(one.width, one.height, one.rgba, { fast: true }));
    files.push(file);
  });
  const cast = sheets.filter((s) => s.directions > 1);
  for (const s of cast) {
    const two = composeContact([s], facings, labels, theme, 2);
    const file = `contact-${s.name}-2x.png`;
    writeFileSync(join(dir, file), encodePng(two.width, two.height, two.rgba, { fast: true }));
    files.push(file);
  }
  const tower = sheets.filter((s) => s.group === "tower");
  if (tower.length) {
    const two = composeContact(tower, facings, labels, theme, 2);
    writeFileSync(join(dir, "contact-tower-2x.png"), encodePng(two.width, two.height, two.rgba, { fast: true }));
    files.push("contact-tower-2x.png");
  }
  // and the Ashmar Sands' desert kit and the tombs' kit (FS-RSRDG §F R39, R40)
  for (const group of ["spire", "forest", "interior", "building", "hall", "sealed", "desert", "tomb_kit"]) {
    const set = sheets.filter((s) => s.group === group);
    if (!set.length) continue;
    const two = composeContact(set, facings, labels, theme, 2);
    const file = `contact-${group}-2x.png`;
    writeFileSync(join(dir, file), encodePng(two.width, two.height, two.rgba, { fast: true }));
    files.push(file);
  }
  // the Forlorn Fen's kit (FS-T1V3G §C R28): every variant at game scale, then the same at x3, on one sheet
  const fen = sheets.filter((s) => s.group === "fen");
  if (fen.length) {
    const img = stack([composeContact(fen, facings, labels, theme, 1), composeContact(fen, facings, labels, theme, 3)], theme);
    writeFileSync(join(dir, "contact-fen.png"), encodePng(img.width, img.height, img.rgba, { fast: true }));
    files.push("contact-fen.png");
  }
  const merchant = sheets.filter((s) => s.group === "merchant" || WARE_ICONS.includes(s.name));
  if (merchant.some((s) => s.group === "merchant")) {
    const two = composeContact(merchant, facings, labels, theme, 2);
    writeFileSync(join(dir, "contact-merchant-2x.png"), encodePng(two.width, two.height, two.rgba, { fast: true }));
    files.push("contact-merchant-2x.png");
  }
  for (const l of lineups) {
    const two = composeLineup(l.sheets, facings, labels, theme, 2);
    writeFileSync(join(dir, l.file), encodePng(two.width, two.height, two.rgba, { fast: true }));
    files.push(l.file);
  }
  // the spec looks' gate (FS-1J1CB R12): each class's looks beside it, and their backs in the dark
  for (const { stem, base, looks: set } of looks) {
    const one = composeLooks(base, set, facings, labels, theme);
    const file = `contact-looks-${stem}.png`;
    writeFileSync(join(dir, file), encodePng(one.width, one.height, one.rgba, { fast: true }));
    files.push(file);
    if (!darkRoom) continue;
    const strip = composeDarkRoom([...(darkRoom.sheet && darkRoom.sheet !== base ? [darkRoom.sheet] : []), base, ...set], facings, labels, theme, darkRoom);
    const stripFile = `contact-darkroom-${stem}.png`;
    writeFileSync(join(dir, stripFile), encodePng(strip.width, strip.height, strip.rgba, { fast: true }));
    files.push(stripFile);
    const outline = composeOutline(base, set, facings, labels, theme);
    const outlineFile = `contact-outline-${stem}.png`;
    writeFileSync(join(dir, outlineFile), encodePng(outline.width, outline.height, outline.rgba, { fast: true }));
    files.push(outlineFile);
  }
  // the layered figures (FS-4X983 R13), set by set (writeLayeredSet)
  for (const set of layered) files.push(...writeLayeredSet(set, { facings, labels, theme, ambient, dir }).map((f) => f.slice(dir.length + 1)));
  writeFileSync(join(dir, "index.html"), reviewHtml(manifest, cast.map((s) => s.name), theme));
  files.push("index.html");
  return files.map((f) => join(dir, f));
}
