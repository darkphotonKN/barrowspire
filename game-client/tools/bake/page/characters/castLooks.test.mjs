// The four class builders take a specialization look (FS-1J1CB §B R9, look.js), and the spec
// sheets are named by class and spec (R15). Built in Node with plain materials (the bake page
// paints with canvases), each figure is read back as its meshes in build order: bone, geometry and
// material, so "no look is today's figure" is checked piece by piece, not by eye.

import { describe, it, expect, vi } from "vitest";

/** One plain material per key, so a figure's materials read back by the key they were cut from. */
const keyed = async (tag) => {
  const THREE = await import("three");
  return new Proxy(
    {},
    {
      get: (t, k) => {
        if (typeof k !== "string") return undefined;
        if (!t[k]) {
          t[k] = new THREE.MeshBasicMaterial();
          t[k].name = `${tag}.${k}`;
        }
        return t[k];
      },
    },
  );
};
vi.mock("../palette.js", () => ({ cssRgb: () => "", mix: () => [0, 0, 0], shade: () => [0, 0, 0] }));
/** A canvas that takes every 2D call and draws nothing (the kite shield paints its face). */
const blankCanvas = (width, height) => {
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) });
  return { width, height, getContext: () => ctx };
};
vi.mock("../materials.js", async () => {
  const any = await keyed("M");
  return { materials: () => any, mkCanvas: blankCanvas, plain: () => any.plain, glow: () => any.glow };
});
/** One named material per name, so a player head's toned materials read back by kind and tone. */
const named = async () => {
  const THREE = await import("three");
  const made = new Map();
  return (name) => {
    if (!made.has(name)) made.set(name, Object.assign(new THREE.MeshBasicMaterial(), { name }));
    return made.get(name);
  };
};
vi.mock("./fabrics.js", async () => {
  const THREE = await import("three");
  const any = await keyed("F");
  const m = await named();
  const rgb = (t) => t.map((v) => Math.round(v)).join(",");
  return {
    fabrics: () => any,
    retonedFabrics: () => any,
    mat: () => new THREE.MeshBasicMaterial(),
    paint: () => ({}),
    pf: () => 0,
    pn: () => 0,
    skinMaterial: (t) => m(`skin(${rgb(t)})`),
    hairMaterial: (t, finish) => m(`hair-${finish}(${rgb(t)})`),
    tuskMaterial: () => m("tusk"),
  };
});
vi.mock("./face.js", async () => {
  const m = await named();
  return { faceMaterial: ({ iris } = {}) => m(iris ? "face(iris)" : "face"), browMaterial: () => m("brow") };
});

const cast = await import("./cast.js");
const { CAST, SPEC_LOOKS, specRow } = cast;

const CLASSES = { knight: cast.knight, wizard: cast.wizard, archer: cast.archer, mercenary: cast.mercenary };

/** A figure as its meshes in build order: the bone each hangs on, its vertices and its material. */
function figure({ rig, style }) {
  const meshes = [];
  rig.root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = [o.material].flat().map((m) => m.name || m.type);
    const pos = o.geometry.attributes.position.array;
    let sum = 0;
    for (let i = 0; i < pos.length; i++) sum += pos[i] * ((i % 7) + 1);
    meshes.push({ parent: o.parent?.name ?? "", mats, n: pos.length, sum: Math.round(sum * 1e4), at: o.position.toArray().map((v) => Math.round(v * 1e5)) });
  });
  return { meshes, bones: Object.keys(rig.bones), style };
}

describe("the class builders take a look (FS-1J1CB R9)", () => {
  it.each(Object.keys(CLASSES))("builds today's %s with no look and with {}", (name) => {
    const build = CLASSES[name];
    const today = figure(build());
    expect(today.meshes.length).toBeGreaterThan(10);
    expect(figure(build({}))).toEqual(today);
    expect(figure(build(undefined))).toEqual(today);
  });

  it("leaves off what a look omits, and nothing else", () => {
    const today = figure(cast.knight());
    const bare = figure(cast.knight({ omit: ["shield"] }));
    expect(bare.meshes.length).toBeLessThan(today.meshes.length);
    // every other mesh as it was, in order: today's figure with the shield's meshes taken out
    const key = (m) => JSON.stringify(m);
    const left = today.meshes.map(key);
    let at = 0;
    for (const m of bare.meshes.map(key)) {
      at = left.indexOf(m, at);
      expect(at).toBeGreaterThanOrEqual(0);
      at += 1;
    }
    expect(bare.bones).toEqual(today.bones);
  });

  it("re-dyes a cloth for the whole figure", () => {
    const { rig } = cast.mercenary({ tones: (F) => ({ coat: F.charcoalTest }) });
    const mats = [];
    rig.root.traverse((o) => o.isMesh && mats.push(o.material.name));
    expect(mats).not.toContain("F.coat");
    expect(mats).toContain("F.charcoalTest");
  });

  it("draws the legs in under a garment the look lengthens (R11)", () => {
    const legSum = (r) => {
      const legs = [];
      r.rig.root.traverse((o) => o.isMesh && o.userData.leg && legs.push(o.geometry.attributes.position.array.reduce((a, v) => a + Math.abs(v), 0)));
      return legs;
    };
    const today = legSum(cast.mercenary());
    const long = legSum(cast.mercenary({ opts: { coat: { bottom: 0.2 } } }));
    expect(long).not.toEqual(today);
  });

  it("swaps a piece with the builder's kit: its rig, cloth, measures and the piece's own options", () => {
    let kit;
    cast.knight({ swap: { hauberk: (rig, k) => (kit = { rig, ...k }) } });
    expect(kit.rig.bones.hips).toBeDefined();
    expect(kit.mat.name).toBe("F.mail");
    expect(kit.o.segs).toBe(30);
    expect(kit.hauberk.bottom).toBeLessThan(kit.hauberk.top);
  });

  it("gives the look's style in place of the class's", () => {
    const style = { attack: "cleave" };
    expect(cast.knight({ style }).style).toBe(style);
    expect(cast.knight().style).not.toBe(style);
  });

  it("refuses a look that names a piece the class lacks", () => {
    expect(() => cast.archer({ omit: ["shield"] })).toThrow(/shield/);
    expect(() => cast.wizard({ swap: { sword: () => {} } })).toThrow(/sword/);
  });
});

describe("a spec look's cast row (FS-1J1CB R15)", () => {
  it("names the eight specs by their class's sheet stem", () => {
    expect(SPEC_LOOKS).toEqual({
      knight: ["guardian", "berserker"],
      wizard: ["spellwarden", "pyromancer"],
      archer: ["hunter", "shadow_ranger"],
      mercenary: ["duelist", "sellsword"],
    });
  });

  it.each(Object.entries(SPEC_LOOKS).flatMap(([base, specs]) => specs.map((s) => [base, s])))(
    "makes %s's %s row: its own sheet and group, the class's sheet options, trimmed",
    (base, spec) => {
      const baseRow = CAST.find((c) => c.sheet === `char_${base}_base`);
      const look = { opts: {} };
      const row = specRow(base, spec, look, { module: `${base}Looks`, fn: spec.toUpperCase() });
      expect(row.sheet).toBe(`char_${base}_${spec}`);
      expect(row.group).toBe(`${base}_${spec}`);
      expect(row.scale).toBe(1.5);
      expect(row.trim).toBe(true);
      expect(row.animations).toBe(baseRow.animations);
      expect(row.module).toBe(`${base}Looks`);
      expect(row.fn).toBe(spec.toUpperCase());
      // the row builds the class's own figure in the look
      expect(figure(row.build())).toEqual(figure(CLASSES[base]({ opts: {} })));
    },
  );

  it("takes sheet options a look adds, the Berserker's off-hand clips", () => {
    const animations = { idle: {}, attack_offhand: {} };
    expect(specRow("knight", "berserker", {}, { animations }).animations).toBe(animations);
  });

  it("refuses a spec its class does not have, or an unknown class", () => {
    expect(() => specRow("knight", "pyromancer", {})).toThrow(/pyromancer/);
    expect(() => specRow("paladin", "guardian", {})).toThrow(/paladin/);
  });

  it("keeps the base class rows as they were: each class in its own group, at 1.5x, trimmed", () => {
    for (const base of Object.keys(SPEC_LOOKS)) {
      const row = CAST.find((c) => c.sheet === `char_${base}_base`);
      expect(row).toMatchObject({ group: base, fn: base, scale: 1.5, trim: true });
      expect(row.module).toBeUndefined();
    }
  });
});

const { RACE_APPEARANCE, RACE_IDS, BODY_BASE_SKIN, headBaseTones, toneRgb } = await import("/data/raceAppearance.js");
// a player's fabrics are today's with the skin re-toned, spread from the keyed set: name the keys
// a head reads, so the spread carries them (the bake's set is a plain object)
for (const k of ["bone", "face", "skin"]) void (await import("./fabrics.js")).fabrics()[k];
const { HAIRSTYLES } = await import("./hairstyles.js");
const { RACE_HEADS } = await import("./raceHeads.js");

/** Each mesh's layer, whether it is the shared skull, its material's name, and its vertex count. */
const split = ({ rig }) => {
  const out = [];
  rig.root.traverse((o) => o.isMesh && out.push({ layer: o.userData.layer ?? "body", skull: o.userData.skull === true, mat: o.material.name, n: o.geometry.attributes.position.count }));
  return out;
};
const mats = (meshes) => [...new Set(meshes.map((m) => m.mat))].sort();
const BUILDERS = { male: cast.mercenary, female: cast.wizard };
/** A player's figure: the class builder (the mercenary him, the wizard her) with a player's head. */
const player = (race, style, gender = "male", o = {}) => {
  const tones = headBaseTones(race, gender);
  return BUILDERS[gender](o.look, { player: { race, style, gender, skin: toneRgb(tones.skin), hair: toneRgb(tones.hair) }, ...(o.hair === false ? { hair: false } : {}) });
};
const regionNames = ({ rig }) => Object.fromEntries(Object.entries(rig.regions).map(([k, v]) => [k, v.map((m) => m.name)]));

describe("a player's layered figure (FS-4X983 §A R2-R4, §H R38)", () => {
  it("puts the skull, face, brows, hair and beard on the head layer, and everything else on the body, its skin in the layer's tone", () => {
    const meshes = split(player("human", "tied"));
    const head = meshes.filter((m) => m.layer === "head");
    const body = meshes.filter((m) => m.layer === "body");
    const skin = `skin(${toneRgb(headBaseTones("human", "male").skin).map(Math.round).join(",")})`;
    expect(mats(head)).toEqual(["brow", "F.face", `hair-coarse(${toneRgb(headBaseTones("human", "male").hair).map(Math.round).join(",")})`, skin].sort());
    // the bare neck is the body's, in the same skin (S2); the head's own materials are nowhere on the body
    expect(mats(body)).toContain(skin);
    for (const m of mats(head).filter((x) => x !== skin)) expect(mats(body)).not.toContain(m);
  });

  it("marks the shared skull (the cranium and the nose) on the head layer, not the ears (R6)", () => {
    for (const race of RACE_IDS) {
      const skull = split(player(race, RACE_APPEARANCE[race].hairstyles[0])).filter((m) => m.skull);
      expect(skull.map((m) => [m.layer, m.mat.startsWith("skin(")]), race).toEqual([
        ["head", true],
        ["head", true],
      ]);
    }
  });

  it("names its recolour channels by material: the skin, the hair, and the brows that fold into the hair (R9)", () => {
    const r = regionNames(player("orc", "dreads"));
    expect(Object.keys(r)).toEqual(["skin", "hair", "hairBrows"]);
    expect(r.skin[0]).toMatch(/^skin\(/);
    expect(r.hair[0]).toMatch(/^hair-coarse\(/);
    expect(r.hairBrows).toEqual(["brow"]);
  });

  it("gives each race its ears, the same number of skin pieces on every head, the orc his tusks in their own material, outside the regions (R38)", () => {
    const ears = (race) => split(player(race, RACE_APPEARANCE[race].hairstyles[0])).filter((m) => m.layer === "head" && m.mat.startsWith("skin(") && !m.skull);
    const human = ears("human");
    expect(human).toHaveLength(2);
    for (const race of ["orc", "dusk_elf", "erfanthan"]) {
      expect(ears(race), race).toHaveLength(2);
      expect(ears(race)[0].n, race).not.toBe(human[0].n);
    }
    // the elves' leaf ears are one shape, sized per race
    expect(RACE_HEADS.dusk_elf.ears.leaf.length).toBeGreaterThan(RACE_HEADS.erfanthan.ears.leaf.length);
    const orc = player("orc", "dreads");
    expect(split(orc).filter((m) => m.mat === "tusk").map((m) => m.layer)).toEqual(["head", "head"]);
    expect(Object.values(regionNames(orc)).flat()).not.toContain("tusk");
    expect(split(player("human", "tied")).some((m) => m.mat === "tusk")).toBe(false);
  });

  it("paints the Erfanthan's face with its own iris and every other race's with the one shared face (P3, R38)", () => {
    for (const race of RACE_IDS)
      for (const gender of ["male", "female"]) {
        const faces = split(player(race, RACE_APPEARANCE[race].hairstyles[0], gender)).filter((m) => /^(F\.)?face/.test(m.mat));
        expect(faces.map((m) => m.mat), `${race} ${gender}`).toEqual([race === "erfanthan" ? "face(iris)" : "F.face"]);
      }
    // the iris is lit paint on the face shell, outside the recolour regions
    expect(Object.values(regionNames(player("erfanthan", "close_shorn"))).flat()).not.toContain("face(iris)");
  });

  it("keeps the bone ring, the brass clasp and the bone beads in their own colours, outside the hair region (R9)", () => {
    for (const [race, style, gender, mat] of [
      ["orc", "scalp_lock", "male", "F.bone"],
      ["dusk_elf", "half_up", "female", "M.brass"],
      ["erfanthan", "bone_beads", "male", "F.bone"],
      ["erfanthan", "bone_beads", "female", "F.bone"],
    ]) {
      const fig = player(race, style, gender);
      expect(split(fig).filter((m) => m.mat === mat).length, `${race} ${style}`).toBeGreaterThan(0);
      expect(Object.values(regionNames(fig)).flat(), `${race} ${style}`).not.toContain(mat);
    }
  });

  it("bakes the same body under head gear with the hair off, the ears and the tusks still on (R4)", () => {
    const withHair = split(player("orc", "spiked_crest"));
    const bare = split(player("orc", "spiked_crest", "male", { hair: false }));
    expect(bare.filter((m) => m.layer === "body")).toEqual(withHair.filter((m) => m.layer === "body"));
    expect(mats(bare.filter((m) => m.layer === "head")).some((m) => m.startsWith("hair-"))).toBe(false);
    expect(bare.filter((m) => m.mat === "tusk")).toHaveLength(2);
  });

  it("draws the player's hairstyle, never the builder's own hair or a look's change to it (R42)", () => {
    const swapped = vi.fn();
    const fig = player("human", "cropped", "male", { look: { swap: { hair: swapped }, opts: { beard: { full: 3 } } } });
    expect(swapped).not.toHaveBeenCalled();
    expect(split(fig).filter((m) => m.mat === "F.hairDark")).toEqual([]);
  });

  it("builds each race's three hairstyles, in the client table's order, in a male and a female form; a female form carries no beard (S5)", () => {
    for (const race of RACE_IDS) {
      expect(Object.keys(HAIRSTYLES[race]), race).toEqual([...RACE_APPEARANCE[race].hairstyles]);
      for (const style of RACE_APPEARANCE[race].hairstyles) {
        expect(HAIRSTYLES[race][style].male.length, `${race} ${style}`).toBeGreaterThan(0);
        expect(HAIRSTYLES[race][style].female.map(([part]) => part), `${race} ${style}`).not.toContain("beard");
      }
    }
  });

  it("refuses a race, hairstyle or gender the table does not have", () => {
    const head = (race, style, gender = "male") => cast.mercenary(undefined, { player: { race, style, gender, skin: [1, 1, 1], hair: [1, 1, 1] } });
    expect(() => head("goblin", "tied")).toThrow(/no race "goblin"/);
    expect(() => head("orc", "tied")).toThrow(/orc has no hairstyle "tied"/);
    expect(() => head("orc", "dreads", "m")).toThrow(/no gender "m"/);
  });
});

describe("a layered figure's cast rows (FS-4X983 §B R8-R11, §E R25, R26; §H R41)", () => {
  const { layeredRows, layeredFigures, GEAR_LOOKS, HEAD_OWNERS } = cast;
  const rows = layeredRows("mercenary", "base", "m");
  const shipped = rows.filter((r) => !r.layers.proof);

  it("makes the body and a head for every race's every hairstyle, named for the look, gender, race and style (R1, R11)", () => {
    expect(shipped[0]).toMatchObject({ sheet: "char_mercenary_base_m", layers: { pass: "body", layer: "body" } });
    const heads = shipped.slice(1);
    expect(heads.map((r) => r.sheet)).toEqual(RACE_IDS.flatMap((race) => RACE_APPEARANCE[race].hairstyles.map((style) => `head_mercenary_base_m_${race}_${style}`)));
    for (const h of heads) expect(h.layers).toMatchObject({ pass: "head", layer: "head", body: "char_mercenary_base_m" });
    expect(shipped.every((r) => r.layers.family === "mercenary_base_m" && r.layers.gender === "male")).toBe(true);
  });

  it("puts the body and each race's default head in the look's own group, after its committed page, the heads after the bodies, and the rest in the race's head group (R24-R26)", () => {
    for (const r of shipped) {
      const { race, style, layer } = r.layers;
      const isDefault = layer === "body" || RACE_APPEARANCE[race].hairstyles[RACE_APPEARANCE[race].defaults.male.hairstyle] === style;
      expect(r.group, r.sheet).toBe(isDefault ? "mercenary" : `head_mercenary_base_m_${race}`);
      expect(r.appendPage, r.sheet).toBe(layer === "body" ? 1 : 2);
      expect(r).toMatchObject({ fn: "mercenary", scale: 1.5, trim: true });
    }
    expect(shipped.filter((r) => r.group === "mercenary").map((r) => r.sheet)).toEqual([
      "char_mercenary_base_m",
      "head_mercenary_base_m_human_tied",
      "head_mercenary_base_m_orc_scalp_lock",
      "head_mercenary_base_m_dusk_elf_long_straight",
      "head_mercenary_base_m_erfanthan_close_shorn",
    ]);
    // a spec look's in its own group
    expect(layeredRows("knight", "berserker", "f").filter((r) => r.layers.layer === "body").map((r) => r.group)).toEqual(["knight_berserker"]);
  });

  it("bakes every head at its race's lightest tones and the body at the lightest skin of all (R10)", () => {
    for (const r of shipped.slice(1)) expect(r.layers.tones, r.sheet).toEqual(headBaseTones(r.layers.race, "male"));
    expect(shipped[0].layers.tones.skin).toBe(BODY_BASE_SKIN);
  });

  it("builds each head row in its race and hairstyle, so the name is the build (I-4X983-2's guard)", () => {
    const orc = rows.find((r) => r.sheet === "head_mercenary_base_m_orc_dreads");
    const built = split(orc.build());
    expect(built.filter((m) => m.mat === "tusk")).toHaveLength(2);
    expect(built.some((m) => m.mat.startsWith("skin(") && m.layer === "body")).toBe(true);
  });

  it("adds the R41 proof first, for each class's base look in its gender today: the body and Human's default head at today's tones, never shipped", () => {
    const proofs = rows.filter((r) => r.layers.proof);
    expect(rows.slice(0, 2)).toEqual(proofs);
    expect(proofs.map((r) => [r.sheet, r.layers.pass, r.layers.proof])).toEqual([
      ["proof_char_mercenary_base_m", "body", "char_mercenary_base"],
      ["proof_head_mercenary_base_m_human_tied", "head", "char_mercenary_base"],
    ]);
    const today = RACE_APPEARANCE.human;
    for (const r of proofs) expect(r.layers.tones).toEqual({ skin: today.skinShades[1].tone, hair: today.hairColours[2].tone.male });
    expect(layeredRows("wizard", "base", "f")[1].layers.tones.hair).toBe(today.hairColours[2].tone.female);
    // the helmed knight's proof is his one hair-off head; no proof for a gender built new
    expect(layeredRows("knight", "base", "m").filter((r) => r.layers.proof).map((r) => r.sheet)).toEqual(["proof_char_knight_base_m", "proof_head_knight_base_m_human"]);
    expect(layeredRows("knight", "base", "f").some((r) => r.layers.proof)).toBe(false);
  });

  it("bakes one hair-off head per race under head gear, and every hairstyle on a bare look, the female knight's included (R4, D2, P1)", () => {
    const heads = (base, look, g) => layeredRows(base, look, g).filter((r) => r.layers.layer === "head" && !r.layers.proof);
    for (const id of GEAR_LOOKS) {
      const [base, ...rest] = id.split("_");
      const g = rest.pop();
      const h = heads(base, rest.join("_"), g);
      expect(h.map((r) => r.sheet), id).toEqual(RACE_IDS.map((race) => `head_${id}_${race}`));
      expect(h.every((r) => r.layers.hairOff && r.group === (rest.join("_") === "base" ? base : `${base}_${rest.join("_")}`)), id).toBe(true);
    }
    expect(heads("knight", "base", "f")).toHaveLength(12);
    expect(heads("knight", "base", "f").some((r) => r.layers.hairOff)).toBe(false);
    // the female knight bareheaded: no helm, the coif pushed down to a mail mantle (P1)
    const coifOn = (r) => figure(r.build()).meshes.filter((m) => m.mats.includes("F.mailDouble")).map((m) => m.parent);
    expect(coifOn(layeredRows("knight", "base", "m")[0])).toContain("head");
    expect(coifOn(layeredRows("knight", "base", "f")[0])).not.toContain("head");
    expect(coifOn(layeredRows("knight", "base", "f")[0]).length).toBeGreaterThan(0);
  });

  it("shares heads: the Sellsword draws the mercenary's, the archer's preview bodies the Hunter's, each framed in the owner's family and naming its body (R45)", () => {
    expect(HEAD_OWNERS).toEqual({ mercenary_sellsword: "mercenary_base", archer_preview: "archer_hunter" });
    for (const g of ["m", "f"]) {
      const sell = layeredRows("mercenary", "sellsword", g);
      expect(sell).toHaveLength(1);
      expect(sell[0]).toMatchObject({ sheet: `char_mercenary_sellsword_${g}`, group: "mercenary_sellsword", layers: { family: `mercenary_base_${g}`, heads: `char_mercenary_base_${g}` } });
      const prev = layeredRows("archer", "preview", g);
      expect(prev).toHaveLength(1);
      expect(prev[0]).toMatchObject({ sheet: `char_archer_preview_${g}`, group: "archer_preview", layers: { family: `archer_hunter_${g}`, heads: `char_archer_hunter_${g}` } });
    }
  });

  it("bakes the creator's preview bodies in idle and the attack, the attack facing se alone, with the male knight's own twelve heads (R34)", () => {
    const knight = layeredRows("knight", "preview", "m");
    expect(knight.map((r) => r.sheet)).toEqual(["char_knight_preview_m", ...RACE_IDS.flatMap((race) => RACE_APPEARANCE[race].hairstyles.map((style) => `head_knight_preview_m_${race}_${style}`))]);
    for (const r of knight) {
      expect(Object.keys(r.animations), r.sheet).toEqual(["idle", "attack"]);
      expect(r.layers.facings).toEqual({ attack: ["se"] });
    }
    expect(() => layeredRows("wizard", "preview", "f")).toThrow(/no preview body/);
  });

  it("makes every look in both genders: 24 body sheets, three preview bodies and 220 heads", () => {
    const all = layeredFigures().filter((r) => !r.layers.proof);
    expect(all.filter((r) => r.layers.layer === "body")).toHaveLength(27);
    expect(all.filter((r) => r.layers.layer === "head")).toHaveLength(220);
    expect(new Set(all.map((r) => r.sheet)).size).toBe(all.length);
  });

  it("is in the cast beside today's whole figures, which stay (R44)", () => {
    const names = CAST.map((c) => c.sheet);
    for (const n of ["char_mercenary_base_m", "char_knight_base_f", "char_archer_base_m", "char_wizard_base_m", "head_wizard_base_f_erfanthan_bone_beads", "char_mercenary_base", "char_wizard_base"]) expect(names).toContain(n);
  });

  it("refuses an unknown class, look or gender", () => {
    expect(() => layeredRows("paladin", "base", "m")).toThrow(/paladin/);
    expect(() => layeredRows("mercenary", "base", "x")).toThrow(/gender/);
    expect(() => layeredRows("wizard", "rogue", "m")).toThrow(/no look "rogue"/);
  });
});
