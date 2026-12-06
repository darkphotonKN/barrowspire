import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { LINEUPS, WARE_ICONS, composeDarkRoom, composeLineup, composeLooks, composeOutline, contactPages, layeredSets, lineupSets, recolour, lookSets, outlineTexts, writeReview } from "./contact.mjs";
import { decodePng } from "./png.mjs";

// a creature sheet as the bake hands it to the review: 8 facings, four clips of `n` frames
const sheet = (name, w = 100, h = 100, n = 6) => ({
  name,
  frameWidth: w,
  frameHeight: h,
  directions: 8,
  animations: Object.fromEntries(["idle", "walk", "attack", "death"].map((a) => [a, { fps: 8, loop: false, frames: Array.from({ length: 8 }, () => Array(n).fill("")) }])),
});

describe("the 1x contact sheet's pages (lib/contact.mjs)", () => {
  it("keeps a cast that fits on one page", () => {
    const cast = [sheet("a"), sheet("b")];
    expect(contactPages(cast, new Map())).toEqual([cast]);
  });

  it("runs on to further pages, in order, each within the budget, rather than one image Node cannot allocate", () => {
    const cast = Array.from({ length: 9 }, (_, i) => sheet(`s${i}`));
    // one sheet's block is about 2.5k x 0.85k px at 1x: a budget of three blocks' worth
    const pages = contactPages(cast, new Map(), 3 * 2500 * 900 * 4);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.flat().map((s) => s.name)).toEqual(cast.map((s) => s.name));
    for (const p of pages) expect(p.length).toBeGreaterThan(0);
  });
});

// A class sheet as the bake hands it over, baked at 1.5x: 8 facings, its frames solid `rgb` inside
// a clear rim two screen px wide, its anchor at the foot. `clips` maps each clip to its frame count.
const SCALE = 1.5;
const FW = 12;
const FH = 12;
const RIM = 3;
const solid = (rgb) => {
  const px = Buffer.alloc(FW * FH * 4);
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) if (x >= RIM && y >= RIM && x < FW - RIM && y < FH - RIM) px.set([...rgb, 255], (y * FW + x) * 4);
  return px.toString("base64");
};
const classSheet = (name, rgb, clips = { idle: 2, walk: 3 }) => ({
  name,
  frameWidth: FW,
  frameHeight: FH,
  scale: SCALE,
  anchor: { x: 0.5, y: 1 },
  directions: 8,
  source: "authored",
  animations: Object.fromEntries(Object.entries(clips).map(([a, n]) => [a, { fps: 8, loop: true, frames: Array.from({ length: 8 }, () => Array(n).fill(solid(rgb))) }])),
});
const FACINGS = ["e", "se", "s", "sw", "w", "nw", "n", "ne"];
const THEME = { barrowDeep: "#101010", charcoal: "#202020", barrowBrown: "#403020", vellum: "#c0c0c0", pitch: "#000000" };
const at = (c, x, y) => [...c.rgba.subarray((y * c.width + x) * 4, (y * c.width + x) * 4 + 3)];

describe("the spec looks' review (FS-1J1CB R12, lib/contact.mjs)", () => {
  const base = classSheet("char_archer_base", [200, 0, 0]);
  const hunter = classSheet("char_archer_hunter", [0, 200, 0]);
  const shadow = classSheet("char_archer_shadow_ranger", [0, 0, 200], { idle: 2, walk: 3, attack_offhand: 4 });

  it("sets each class with a baked look beside its own sheet, and no other", () => {
    const sets = lookSets([classSheet("char_knight_base", [1, 1, 1]), shadow, base, hunter, sheet("creature_ghoul_base")]);
    expect(sets.map((s) => [s.stem, s.base.name, s.looks.map((l) => l.name)])).toEqual([["archer", "char_archer_base", ["char_archer_hunter", "char_archer_shadow_ranger"]]]);
    expect(lookSets([hunter])).toEqual([]);
  });

  it("lays each look's frame under the class's same frame, every clip × 8 facings, at game scale", () => {
    const c = composeLooks(base, [hunter, shadow], FACINGS, new Map(), THEME);
    // a 12 px frame baked at 1.5x is 8 screen px: a column per frame of each clip, the look's own clips after
    const cell = FW / SCALE;
    const cols = 2 + 3 + 4;
    expect(c.width).toBeGreaterThanOrEqual(cols * cell);
    // find the class's first idle frame in the first facing, then the looks' straight under it
    const red = [];
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (at(c, x, y)[0] > 120 && at(c, x, y)[1] < 60) red.push([x, y]);
    const [x0, y0] = red[0];
    expect(at(c, x0, y0 + cell)[1]).toBeGreaterThan(120);
    expect(at(c, x0, y0 + 2 * cell)[2]).toBeGreaterThan(120);
    // the class's frame once in every facing down that column: eight runs of red
    let runs = 0;
    for (let y = y0; y < c.height; y++) if (at(c, x0, y)[0] > 120 && !(at(c, x0, y - 1)[0] > 120)) runs++;
    expect(runs).toBe(8);
  });

  it("lights the dark-room strip as the world does: sprite and floor under the run's ambient", () => {
    const floor = [100, 80, 60];
    const ambient = [128, 128, 255];
    const c = composeDarkRoom([base, hunter], FACINGS, new Map(), THEME, { floor, ambient }, 1);
    const colours = new Set();
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) colours.add(at(c, x, y).join());
    expect(colours).toContain([50, 40, 60].join());
    // the class's red and the hunter's green, each halved by the ambient's red and green
    expect(colours).toContain([100, 0, 0].join());
    expect(colours).toContain([0, 100, 0].join());
  });

  it("writes each class's looks sheet and dark-room strip with the review", () => {
    const dir = mkdtempSync(join(tmpdir(), "look-review-"));
    const sheets = [base, hunter];
    const manifest = { sheets: {} };
    const files = writeReview({ sheets: [], facings: FACINGS, labels: new Map(), manifest, theme: THEME, looks: lookSets(sheets), darkRoom: { sheet: base, floor: [10, 10, 10], ambient: [200, 200, 200] }, dir });
    expect(files.map((f) => f.slice(dir.length + 1))).toEqual(["contact-looks-archer.png", "contact-darkroom-archer.png", "contact-outline-archer.png", "index.html"]);
    for (const f of files.slice(0, 3)) expect(decodePng(readFileSync(f)).width).toBeGreaterThan(0);
  });
});

describe("the outline strip (FS-1J1CB §Change: Looks v2 R70, lib/contact.mjs)", () => {
  // the strike is attack key 3: each sheet's attack frames solid, its strike frame a clear one
  const withAttack = (name, rgb) => {
    const s = classSheet(name, rgb, { idle: 2, attack: 7 });
    const empty = Buffer.alloc(FW * FH * 4).toString("base64");
    s.animations.attack.frames = s.animations.attack.frames.map((dir) => dir.map((b64, i) => (i === 3 ? solid(rgb) : empty)));
    return s;
  };
  const base = withAttack("char_knight_base", [200, 0, 0]);
  const guardian = withAttack("char_knight_guardian", [0, 200, 0]);
  const berserker = withAttack("char_knight_berserker", [0, 0, 200]);

  it("fills each look, its base and its sibling black on a pale ground, idle and strike × 8 facings, a row each", () => {
    const c = composeOutline(base, [guardian, berserker], FACINGS, new Map(), THEME, 1);
    const black = (x, y) => at(c, x, y).every((v) => v === 0);
    const cell = FW / SCALE;
    // every colour on the strip is the ground, the pale cells or black: no sheet's own colour shows
    const colours = new Set();
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) colours.add(at(c, x, y).join());
    for (const rgb of [[200, 0, 0], [0, 200, 0], [0, 0, 200]]) expect(colours).not.toContain(rgb.join());
    // black runs across the first figure row: idle and strike in each of the 8 facings
    let y = 0;
    while (y < c.height && ![...Array(c.width).keys()].some((x) => black(x, y))) y++;
    let runs = 0;
    for (let x = 1; x < c.width; x++) if (black(x, y + 1) && !black(x - 1, y + 1)) runs++;
    expect(runs).toBe(16);
    // three rows of figures, one per sheet
    let rows = 0;
    const col = [...Array(c.width).keys()].find((x) => black(x, y + 1));
    for (let yy = 1; yy < c.height; yy++) if (black(col, yy) && !black(col, yy - 1)) rows++;
    expect(rows).toBe(3);
    expect(cell).toBe(8);
  });

  it("prints each look's R51 figures under the strip, against its base and its sibling", () => {
    const texts = outlineTexts({ base, looks: [guardian, berserker] }, FACINGS);
    expect(texts).toEqual([
      "char_knight_guardian  ·  outline vs char_knight_base 0.000  ·  vs char_knight_berserker 0.000",
      "char_knight_berserker  ·  outline vs char_knight_base 0.000  ·  vs char_knight_guardian 0.000",
    ]);
  });
});

describe("the sealed floor's contact sheet (FS-5FZ4J §K R57, lib/contact.mjs)", () => {
  // a one-direction prop sheet as the bake hands it over: each state one solid, opaque 4 x 4 frame
  const frame = Buffer.from(Array.from({ length: 16 }, () => [200, 200, 200, 255]).flat()).toString("base64");
  const prop = (name, group, states) => ({
    name,
    group,
    frameWidth: 4,
    frameHeight: 4,
    directions: 1,
    animations: Object.fromEntries(states.map((s) => [s, { fps: 0, loop: false, frames: [[frame]] }])),
  });

  it("writes the sealed group's props, every state, at 2x with the review", () => {
    const dir = mkdtempSync(join(tmpdir(), "sealed-review-"));
    const sheets = [prop("seal_lever", "sealed", ["up", "down"]), prop("gate_x", "sealed", ["shut", "open"]), prop("chest", "props", ["closed", "open"])];
    const files = writeReview({ sheets, facings: FACINGS, labels: new Map(), manifest: { sheets: {} }, theme: THEME, dir });
    const names = files.map((f) => f.slice(dir.length + 1));
    expect(names).toContain("contact-sealed-2x.png");
    const png = decodePng(readFileSync(join(dir, "contact-sealed-2x.png")));
    // the two sealed sheets' four states at 2x, and nothing of the chest
    const lit = [];
    for (let i = 0; i < png.rgba.length; i += 4) if (png.rgba[i] === 200) lit.push(i);
    expect(lit).toHaveLength(4 * 8 * 8);
  });
});

describe("the Forlorn Fen's contact sheet (FS-T1V3G §C R28, lib/contact.mjs)", () => {
  const frame = Buffer.from(Array.from({ length: 16 }, () => [200, 200, 200, 255]).flat()).toString("base64");
  const prop = (name, group, frames) => ({
    name,
    group,
    frameWidth: 4,
    frameHeight: 4,
    directions: 1,
    animations: { variants: { fps: 0, loop: false, frames: [Array(frames).fill(frame)] } },
  });

  it("writes the fen group's sheets, every variant, at game scale and at x3 on one sheet", () => {
    const dir = mkdtempSync(join(tmpdir(), "fen-review-"));
    const sheets = [prop("reeds", "fen", 3), prop("wisp", "fen", 2), prop("fern", "forest", 3)];
    const files = writeReview({ sheets, facings: FACINGS, labels: new Map(), manifest: { sheets: {} }, theme: THEME, dir });
    expect(files.map((f) => f.slice(dir.length + 1))).toContain("contact-fen.png");
    const png = decodePng(readFileSync(join(dir, "contact-fen.png")));
    // the five fen frames once at 1x (4 x 4) and once at 3x (12 x 12), and nothing of the fern
    let lit = 0;
    for (let i = 0; i < png.rgba.length; i += 4) if (png.rgba[i] === 200) lit++;
    expect(lit).toBe(5 * 16 + 5 * 144);
  });
});

describe("the wandering merchant's contact sheet (FS-9JV5K §G R26, lib/contact.mjs)", () => {
  // solid, opaque 4 x 4 frames, one grey per sheet, so each sheet's pixels can be counted apart
  const frame = (v) => Buffer.from(Array.from({ length: 16 }, () => [v, v, v, 255]).flat()).toString("base64");
  const still = (name, group, v) => ({
    name,
    group,
    frameWidth: 4,
    frameHeight: 4,
    directions: 1,
    animations: { default: { fps: 0, loop: false, frames: [[frame(v)]] } },
  });
  const merchant = {
    name: "npc_merchant",
    group: "merchant",
    frameWidth: 4,
    frameHeight: 4,
    directions: 8,
    animations: { idle: { fps: 3, loop: true, frames: Array.from({ length: 8 }, () => Array.from({ length: 4 }, () => frame(201))) } },
  };

  it("lists the icons of his wares, the antidote among the potions it must stand apart from", () => {
    expect(WARE_ICONS).toEqual(["icon_potion_health", "icon_potion_mana", "icon_vial_tonic", "icon_antidote", "icon_restoring_draught"]);
  });

  it("writes him, every facing of his idle, and the wares' icons at 2x, and nothing else", () => {
    const dir = mkdtempSync(join(tmpdir(), "merchant-review-"));
    const sheets = [merchant, ...WARE_ICONS.map((n) => still(n, "icons", 202)), still("icon_sword_t1", "icons", 203), still("chest", "props", 204)];
    // the review page frames him from the manifest, as it does every sheet in the cast
    const manifest = { sheets: { npc_merchant: { atlas: "merchant-0", animations: { idle: {} } } }, atlases: { "merchant-0": { image: "merchant-0.png" } } };
    const files = writeReview({ sheets, facings: FACINGS, labels: new Map(), manifest, theme: THEME, dir });
    const names = files.map((f) => f.slice(dir.length + 1));
    expect(names).toContain("contact-merchant-2x.png");
    const png = decodePng(readFileSync(join(dir, "contact-merchant-2x.png")));
    const count = (v) => {
      let n = 0;
      for (let i = 0; i < png.rgba.length; i += 4) if (png.rgba[i] === v) n++;
      return n;
    };
    // 8 facings x 4 frames of him, the five wares once each, each frame 8 x 8 px at 2x
    expect(count(201)).toBe(8 * 4 * 64);
    expect(count(202)).toBe(5 * 64);
    expect(count(203)).toBe(0);
    expect(count(204)).toBe(0);
  });
});

describe("the encounter cast's lineup (FS-4EC7Z §H R36, lib/contact.mjs)", () => {
  // solid, opaque 4 x 4 frames, one grey per clip, so each clip's cells can be counted apart
  const frame = (v) => Buffer.from(Array.from({ length: 16 }, () => [v, v, v, 255]).flat()).toString("base64");
  const clip = (v, n) => ({ fps: 3, loop: true, frames: Array.from({ length: 8 }, () => Array.from({ length: n }, () => frame(v))) });
  const pilgrim = {
    name: "npc_pilgrim",
    frameWidth: 4,
    frameHeight: 4,
    anchor: { x: 0.5, y: 1 },
    directions: 8,
    animations: { idle: clip(211, 4), walk: clip(212, 8), attack: clip(213, 7), death: clip(214, 7), cower: clip(215, 4), idle_b: clip(216, 4), walk_b: clip(217, 8), cower_b: clip(218, 4) },
  };
  const count = (png, v) => {
    let n = 0;
    for (let i = 0; i < png.rgba.length; i += 4) if (png.rgba[i] === v) n++;
    return n;
  };

  it("lines up the cast beside a townsman of its builds, then the cage and its key", () => {
    const l = LINEUPS.find((x) => x.file === "contact-encounter-2x.png");
    expect(l.sheets).toEqual(["folk_resident_trousers", "npc_pilgrim", "npc_captive", "npc_cutthroat", "npc_hooded_duelist", "npc_debtor_knight", "cage", "cage_key"]);
    const named = (n) => ({ ...pilgrim, name: n });
    expect(lineupSets(l.sheets.map(named)).map((x) => x.file)).toContain("contact-encounter-2x.png");
  });

  it("shows a sheet's idle in every facing, its walk, strike and death, then each variant's idle and its own clip, once each", () => {
    const png = composeLineup([pilgrim], FACINGS, new Map(), THEME, 1);
    // 16 px a cell at 1x: 8 idle facings, one walk, two attack keys, one death; one cower and one idle_b
    expect(count(png, 211)).toBe(8 * 16);
    expect(count(png, 212)).toBe(16);
    expect(count(png, 213)).toBe(2 * 16);
    expect(count(png, 214)).toBe(16);
    expect(count(png, 215)).toBe(16);
    expect(count(png, 216)).toBe(16);
    // a variant's other clips are its contact sheet's, not the lineup's
    expect(count(png, 217)).toBe(0);
    expect(count(png, 218)).toBe(0);
  });
});

describe("the layered figure's review (FS-4X983 R13, lib/contact.mjs)", () => {
  // today's whole figure red over the frame, and the body the same; the head only the top rows
  // (the head's place), green. Each layer carries its recolour mask as the bake hands it over
  // (page/main.js): `masks[clip][facing][i]`, one byte a pixel beside its colour frame, and the
  // tones it was baked in (`appearance`). The body's mask is skin throughout, the head's hair.
  const maskOf = (sheet, byte) => Object.fromEntries(Object.entries(sheet.animations).map(([anim, a]) => [anim, a.frames.map((d) => d.map(() => Buffer.alloc(FW * FH, byte).toString("base64")))]));
  // a race table of one race: tones are plain rgb triples here
  const table = {
    RACE_APPEARANCE: {
      erfanthan: {
        hairstyles: ["long"],
        skinShades: [{ slug: "a", tone: [100, 0, 0] }, { slug: "b", tone: [200, 0, 0] }, { slug: "c", tone: [50, 0, 0] }],
        hairColours: ["x", "y", "z", "w"].map((slug, i) => ({ slug, tone: [0, 100 - 20 * i, 0] })),
        defaults: { female: { hairstyle: 0, hairColour: 0, skinShade: 0 } },
      },
    },
    toneRgb: (t) => t,
    toneFor: (e) => e.tone,
  };
  const appearance = { race: "erfanthan", style: "long", gender: "female", tones: { skin: [200, 0, 0], hair: [0, 200, 0] } };
  const whole = classSheet("char_archer_base", [200, 0, 0]);
  const bodySheet = classSheet("char_archer_base_f", [200, 0, 0]);
  const body = { ...bodySheet, layer: "body", masks: maskOf(bodySheet, 85), appearance };
  const headPx = (() => {
    const px = Buffer.alloc(FW * FH * 4);
    for (let y = RIM; y < 6; y++) for (let x = RIM; x < FW - RIM; x++) px.set([0, 200, 0, 255], (y * FW + x) * 4);
    return px.toString("base64");
  })();
  const headSheet = classSheet("head_archer_base_f_erfanthan_long", [0, 0, 0]);
  for (const a of Object.values(headSheet.animations)) a.frames = a.frames.map((d) => d.map(() => headPx));
  const head = { ...headSheet, layer: "head", body: body.name, masks: maskOf(headSheet, 170), appearance };

  it("recolours a frame's masked pixels by target over baked tone, keeping every other pixel", () => {
    const px = Buffer.from([100, 50, 20, 255, 100, 50, 20, 255, 100, 50, 20, 255]);
    const out = recolour(px, Buffer.from([0, 85, 170]), { skin: [200, 100, 40], hair: [100, 50, 20] }, { skin: [100, 100, 40], hair: [50, 50, 50] });
    expect([...out]).toEqual([100, 50, 20, 255, 50, 50, 20, 255, 50, 50, 50, 255]);
  });

  it("sets each body with today's whole figure and its heads, drawing a head over the body in its race's pick", () => {
    const [set] = layeredSets([whole, head, body, sheet("creature_ghoul_base")], table);
    expect([set.whole.name, set.body.name, set.heads.map((h) => h.name), set.hostile.name]).toEqual(["char_archer_base", "char_archer_base_f", ["head_archer_base_f_erfanthan_long"], "creature_ghoul_base"]);
    const fig = set.figure(head);
    expect(fig.name).toBe("head_archer_base_f_erfanthan_long (a, x)");
    const px = Buffer.from(fig.animations.idle.frames[0][0], "base64");
    const pixel = (x, y) => [...px.subarray((y * FW + x) * 4, (y * FW + x) * 4 + 4)];
    // the default pick: skin a (half the baked red), hair x (half the baked green)
    expect(pixel(5, 4)).toEqual([0, 100, 0, 255]);
    expect(pixel(5, 7)).toEqual([100, 0, 0, 255]);
    expect(layeredSets([head], table)).toEqual([]);
  });

  it("writes each race's heads beside today's, the seams, the creator's x1.5 and the tones with the review", () => {
    const dir = mkdtempSync(join(tmpdir(), "layered-review-"));
    const files = writeReview({ sheets: [], facings: FACINGS, labels: new Map(), manifest: { sheets: {} }, theme: THEME, layered: layeredSets([whole, body, head], table), dir });
    expect(files.map((f) => f.slice(dir.length + 1))).toEqual([
      "contact-layered-archer_base_f-erfanthan.png",
      "contact-layered-archer_base_f-seams.png",
      "contact-layered-archer_base_f-creator.png",
      "contact-layered-archer_base_f-tones.png",
      "index.html",
    ]);
    for (const f of files.slice(0, 4)) expect(decodePng(readFileSync(f)).width).toBeGreaterThan(0);
  });
});
