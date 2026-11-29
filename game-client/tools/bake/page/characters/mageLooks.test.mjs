// The mage's specialization looks (FS-1J1CB §A R3–R4, §B R9, R11, R15, §Change: Looks v2 R56, R57,
// R62, R65, R68, R69): the Spellwarden's and the Pyromancer's cast rows, built and posed exactly as
// the bake poses them (poses.js). Each keeps her legs inside the gown and scapular on every guarded
// pose of every clip, with no exemption; the Pyromancer's embers are in her gown's hem, never
// meshes on a body bone; the Spellwarden's staff stands over her crown and keeps clear of her
// head, her legs and the ground on every pose, her tome on her hip; the Pyromancer's brazier rod
// is short and wide-caged, its flame upright on every pose. Plain materials, named by the
// key they were cut from, stand in for the bake page's painted ones: the checks read geometry and
// which cloth each piece is cut from.

import { describe, it, expect, vi } from "vitest";

/**
 * One plain material per key, named by it, so a figure's materials read back by the key they were
 * cut from. `names` are made up front, so a look's `tones` (spread over the set, look.js) carry them.
 */
const keyed = async (tag, special = {}, names = []) => {
  const THREE = await import("three");
  const made = {};
  for (const k of names) {
    made[k] = special[k]?.(THREE) ?? new THREE.MeshBasicMaterial();
    made[k].name = `${tag}.${k}`;
  }
  return new Proxy(
    made,
    {
      get: (t, k) => {
        if (typeof k !== "string") return undefined;
        if (!t[k]) {
          t[k] = special[k]?.(THREE) ?? new THREE.MeshBasicMaterial();
          t[k].name = `${tag}.${k}`;
        }
        return t[k];
      },
    },
  );
};
vi.mock("../palette.js", () => ({ cssRgb: () => "", mix: () => [0, 0, 0], shade: () => [0, 0, 0] }));
const blankCanvas = (width, height) => {
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) });
  return { width, height, getContext: () => ctx };
};
vi.mock("../materials.js", async () => {
  const any = await keyed("M");
  return { materials: () => any, mkCanvas: blankCanvas, plain: () => any.plain, glow: () => any.glow };
});
vi.mock("./fabrics.js", async () => {
  const THREE = await import("three");
  // the ember gown as fabrics.js cuts it: the robe's cloth with an emissive map painted on a band
  // EMBER_BAND H tall
  const embers = (T) => {
    const map = new T.Texture();
    map.userData.band = 0.07;
    return new T.MeshStandardMaterial({ emissiveMap: map });
  };
  // every key fabrics() paints, read from its source
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("./fabrics.js", import.meta.url), "utf8");
  const names = [...src.matchAll(/^ {4}(\w+): (?:mat|faceMaterial|browMaterial)\(/gm), ...src.matchAll(/SET\.(\w+) = /g)].map((m) => m[1]);
  const any = await keyed("F", { pyroGown: embers }, names);
  return { fabrics: () => any, retonedFabrics: () => any, mat: () => new THREE.MeshBasicMaterial(), paint: () => ({}), pf: () => 0, pn: () => 0 };
});

const THREE = await import("three");
const { CAST, wizard } = await import("./cast.js");
const { characterPoses } = await import("./poses.js");
const { KNOWN_CLIPPING, MIRRORED_LEGACY, clearanceError, cloakClearance, cloakClearanceError, legClearance, mirroredGarment, seenThroughCloth } = await import("./clearance.js");
const { CLEAVE_CARRY, OFFHAND_OF, add, applyPose, clipsFor, groundPose, pose } = await import("./clips.js");
const { createRig } = await import("./rig.js");
const { along, edgesOf, leastOutside, legSolids, shown } = await import("./edgeGuards.mjs");
const gear = await import("./gear.js");
const { sceptre } = gear;
const kit = await import("./mageKit.js");
const looks = await import("./mageLooks.js");
const { materials } = await import("../materials.js");
const { fabrics } = await import("./fabrics.js");
const { SPELLWARDEN_STYLE, WARD_PLANT, WARD_PLANT_ARM, WIZARD_BUILD, WIZARD_SHEET } = await import("./classStyles.js");

const row = (sheet) => CAST.find((c) => c.sheet === sheet);
const base = row("char_wizard_base");
const LOOKS = ["char_wizard_spellwarden", "char_wizard_pyromancer"].map((sheet) => [sheet, { ...row(sheet), name: sheet }]);
/** The wizard's three figures as the bake poses them: her own and the two looks. */
const FIGURES = [["char_wizard_base", { ...row("char_wizard_base"), name: "char_wizard_base" }], ...LOOKS];

/** The meshes riding the right hand's mount: the sceptre, or a look's focus. */
function focusMeshes(rig) {
  const out = [];
  for (const g of rig.bones.handR.children) if (!g.isBone) g.traverse((o) => o.isMesh && out.push(o));
  return out;
}

/** Does `o` ride the right hand? */
const inRightHand = (o) => {
  for (let p = o.parent; p; p = p.parent) if (p.name === "handR") return true;
  return false;
};

/**
 * The skull as an ellipsoid on the head bone (its local frame): the head mesh's box at bind, its
 * centre and half extents (world units). The head bone is unturned at bind, so the box is square to it.
 */
function skull(rig) {
  rig.root.updateMatrixWorld(true);
  const bone = rig.bones.head;
  const head = bone.children.filter((o) => o.isMesh && o.material.name === "F.skin").sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count)[0];
  const box = new THREE.Box3().setFromObject(head);
  return { centre: bone.worldToLocal(box.getCenter(new THREE.Vector3())), half: box.getSize(new THREE.Vector3()).multiplyScalar(0.5) };
}

/** How far out of the skull `v` (head-bone local) lies, in skull radii: 1 on its surface, under 1 inside. */
const outOfSkull = (head, v) => Math.hypot((v.x - head.centre.x) / head.half.x, (v.y - head.centre.y) / head.half.y, (v.z - head.centre.z) / head.half.z);

describe("the mage's spec looks in the cast (FS-1J1CB R9, R15)", () => {
  it.each(LOOKS)("bakes %s alone in its own group, at the wizard's 1.5x, trimmed, with every wizard clip", (sheet, r) => {
    expect(r.group).toBe(sheet.replace(/^char_/, ""));
    // alone of the whole figures; its layered bodies and default heads join it (FS-4X983 R24, R25)
    expect(CAST.filter((c) => c.group === r.group && !c.layers)).toHaveLength(1);
    expect(r).toMatchObject({ scale: 1.5, trim: true, module: "mageLooks" });
    expect(Object.keys(r.animations)).toEqual(Object.keys(base.animations));
    for (const [anim, spec] of Object.entries(base.animations)) expect(r.animations[anim], `${sheet} ${anim}`).toEqual(spec);
    for (const t of Object.values(OFFHAND_OF)) expect(r.animations[t]).toBeUndefined();
  });

  it("leaves the wizard's own figure as it was: the sceptre, the teal scapular, the plain gown", () => {
    const { rig } = wizard();
    const mats = [];
    rig.root.traverse((o) => o.isMesh && mats.push(o.material.name));
    expect(mats).toContain("F.scapular");
    expect(mats).not.toContain("F.pyroGown");
    expect(mats).not.toContain("F.pyroSoot");
    expect(mats).not.toContain("F.wardenIronDouble");
  });
});

describe("the mage's spec looks pass the guards on every clip (FS-1J1CB R11)", () => {
  it.each(FIGURES)("%s keeps her legs inside the gown and the scapular, no exemption", (sheet, r) => {
    const { rig, poses } = characterPoses(r);
    expect(mirroredGarment(rig)).toBe(false);
    expect(KNOWN_CLIPPING.has(sheet)).toBe(false);
    expect(MIRRORED_LEGACY.has(sheet)).toBe(false);
    const clips = legClearance(rig, poses);
    expect(Object.keys(clips ?? {}).sort()).toEqual(expect.arrayContaining(["idle", "walk", "run", "attack"]));
    expect(clearanceError(sheet, clips, { scale: r.scale, mirrored: false, known: new Map(), legacy: new Set() }), JSON.stringify(clips)).toBeNull();
  });

  // FS-JS7C8 § Change: The wizard's sprint and pointed cast R120: the camera sees no hip, thigh or
  // knee through her gown on her own figure and each look, as the bake poses them, at rest and on
  // every moving clip the sheet carries (clearance.test.mjs reads the same on a rebuilt base)
  it.each(FIGURES)("%s shows no hip, thigh or knee through the cloth in any facing, at rest and on every moving clip", (sheet, r) => {
    const { rig, poses } = characterPoses(r);
    const anims = ["idle", "run", "walk"].filter((anim) => anim in r.animations);
    expect(anims).toEqual(expect.arrayContaining(["idle", "run", "walk"]));
    const seen = seenThroughCloth(rig, poses.filter((p) => anims.includes(p.anim)));
    expect(seen.length).toBeGreaterThan(0);
    const worst = seen.reduce((m, f) => (f.seen > m.seen ? f : m), { seen: 0 });
    expect(worst.seen, `${sheet} ${worst.anim} frame ${worst.i}`).toBe(0);
  });

  it.each(LOOKS)("%s passes the cloak guard (she wears no cloak, so nothing to show through)", (sheet, r) => {
    const { rig, poses } = characterPoses(r);
    expect(cloakClearanceError(sheet, cloakClearance(rig, poses), { scale: r.scale })).toBeNull();
  });
});

describe("the Pyromancer's embers are in her gown's hem (FS-1J1CB R4)", () => {
  const { rig } = row("char_wizard_pyromancer").build();

  it("hangs no lit mesh on a body bone: everything that glows rides the focus in her hand", () => {
    const lit = [];
    rig.root.traverse((o) => o.isMesh && /^M\.(glow|arcane)/.test(o.material.name) && lit.push(o));
    expect(lit.length).toBeGreaterThan(0);
    for (const o of lit) expect(inRightHand(o), `a lit mesh on ${o.parent?.name}`).toBe(true);
    for (const o of rig.bones.hips.children) expect(!!o.isMesh && /glow/.test(o.material.name)).toBe(false);
  });

  it("cuts the gown from the ember cloth, skinned as the gown is, its hem singed ragged", () => {
    const gowns = [];
    rig.root.traverse((o) => o.isMesh && o.material.name === "F.pyroGown" && gowns.push(o));
    expect(gowns).toHaveLength(1);
    expect(gowns[0].isSkinnedMesh).toBe(true);
    expect(gowns[0].userData.garment).toBe(true);
  });

  it("lays the ember band on the hem: the hem ring on the map's top row, the band's top EMBER_BAND H up the cloth", () => {
    let gown;
    rig.root.traverse((o) => o.isMesh && o.material.name === "F.pyroGown" && (gown = o));
    const map = gown.material.emissiveMap;
    const uv = gown.geometry.attributes.uv;
    let vMax = 0;
    let uMax = 0;
    for (let i = 0; i < uv.count; i++) {
      vMax = Math.max(vMax, uv.getY(i));
      uMax = Math.max(uMax, uv.getX(i));
    }
    const v = (y) => y * map.repeat.y + map.offset.y;
    expect(v(vMax)).toBeCloseTo(1, 6);
    // a skirt's UVs run 4 a H down the cloth (anatomy.js `skirt`)
    expect(v(vMax - 0.07 * 4)).toBeCloseTo(0, 6);
    // a whole number of tiles round the gown
    const tiles = uMax * map.repeat.x;
    expect(Math.abs(tiles - Math.round(tiles))).toBeLessThan(1e-9);
  });

  it("re-dyes the scapular, its collar and its bust in the scorched oxblood", () => {
    const mats = [];
    rig.root.traverse((o) => o.isMesh && mats.push(o.material.name));
    expect(mats).not.toContain("F.scapular");
    expect(mats.filter((m) => m === "F.pyroSoot").length).toBeGreaterThanOrEqual(4);
  });

  it("singes the gown off at the calf over tall boots (§Change: Looks v2 R57)", () => {
    let gown;
    rig.root.traverse((o) => o.isMesh && o.material.name === "F.pyroGown" && (gown = o));
    const box = new THREE.Box3().setFromObject(gown);
    // the wizard's hem is at 0.016 H; hers, torn ragged, no lower than the calf
    expect(box.min.y / rig.H).toBeGreaterThan(0.08);
  });
});

describe("the Spellwarden's iron (FS-1J1CB R3)", () => {
  const { rig } = row("char_wizard_spellwarden").build();

  it("wears heavy blackened-iron spaulders on both shoulders, four lames each (§Change: Looks v2 R49)", () => {
    for (const s of ["L", "R"]) expect(rig.bones[`upperArm${s}`].children.filter((o) => o.isMesh && o.material.name === "F.wardenIronDouble")).toHaveLength(4);
  });

  it("hangs the warded tome on her hips, and her left hand holds nothing (§Change: Looks v2 R56)", () => {
    const tomes = [];
    rig.root.traverse((o) => o.userData.tome && tomes.push(o));
    expect(tomes).toHaveLength(1);
    expect(tomes[0].parent.name).toBe("hips");
    const held = [];
    rig.bones.handL.traverse((o) => o.isMesh && o.parent !== rig.bones.handL && held.push(o));
    expect(held).toEqual([]);
  });

  it("bakes no ward: nothing lit but the stone in her hand (the ward is a runtime aura, §E)", () => {
    rig.root.traverse((o) => o.isMesh && /^M\.(glow|arcane)/.test(o.material.name) && expect(inRightHand(o), `a lit mesh on ${o.parent?.name}`).toBe(true));
  });
});

describe("the mage kit (FS-1J1CB §Change: Looks v2 R68, R69)", () => {
  it("builds the spec-only weapons, the warding staff and the brazier rod, in the kit, and gear.js no longer builds the v1 foci", () => {
    for (const k of ["wardingStaff", "brazierRod", "STAFF", "BRAZIER"]) expect(kit[k], k).toBeDefined();
    for (const k of ["wardFocus", "fireFocus", "FOCUS_TOP", "FOCUS_BUTT"]) expect(gear[k], k).toBeUndefined();
    // the base's sceptre and tome stay shared
    expect(gear.sceptre).toBeDefined();
    expect(gear.tome).toBeDefined();
  });

  it("composes the two looks as look objects (look.js)", () => {
    for (const look of [looks.spellwarden, looks.pyromancer]) for (const key of Object.keys(look)) expect(["tones", "mats", "opts", "omit", "swap", "bones", "add", "style"]).toContain(key);
  });

  it("re-keys each look's carry in a look style of its own, never the wizard's", async () => {
    const { WIZARD_STYLE, SPELLWARDEN_STYLE, PYROMANCER_STYLE } = await import("./classStyles.js");
    expect(looks.spellwarden.style).toBe(SPELLWARDEN_STYLE);
    expect(looks.pyromancer.style).toBe(PYROMANCER_STYLE);
    // the Pyromancer's cast the wizard's thrust as Looks v2 was made on it, before FS-JS7C8's
    // pointed cast, which is the base wizard's alone (the owner, 2026-11-23: 「如果有改武器就套用main的」);
    // the Spellwarden's her own heavy cast on its wind-up and settle (FS-1J1CB § Change: The
    // Spellwarden's long staff planted and swung heavy R79)
    for (const s of [SPELLWARDEN_STYLE, PYROMANCER_STYLE]) expect(s).not.toBe(WIZARD_STYLE);
    expect(WIZARD_STYLE.attack).toBe("cast");
    expect(PYROMANCER_STYLE.attack).toBe("staffCast");
    expect(SPELLWARDEN_STYLE.attack).toBe("wardCast");
  });
});

// classMotion.test.mjs reads each look's haft from these sizes as literals (it cannot load
// mageKit.js, which needs the bake page's theme): held here, where mageKit.js loads, so they cannot
// drift apart (FS-JS7C8 § Change: The wizard's sprint and pointed cast R128; integrated with Looks
// v2 2026-11-23: the v1 foci's FOCUS_BUTT and FOCUS_TOP went with them)
describe("the haft spans classMotion's staff guards copy (FS-JS7C8 § Change: The wizard's sprint and pointed cast R128)", () => {
  it("keeps the warding staff at −0.46 to 0.62 H and the brazier rod at −0.084 to 0.388 H, as classMotion.test.mjs's STAFFS reads them", () => {
    expect([kit.STAFF.butt, kit.STAFF.top]).toEqual([-0.46, 0.62]);
    expect([kit.BRAZIER.pommel, kit.BRAZIER.top]).toEqual([-0.084, 0.388]);
  });
});

/** The one group under the figure tagged `tag` (a weapon's `userData`). */
function tagged(rig, tag) {
  const out = [];
  rig.root.traverse((o) => o.userData[tag] && out.push(o));
  expect(out, tag).toHaveLength(1);
  return out[0];
}

/** A box round `g`'s meshes in its own frame (H), the meshes `keep` picks. */
function ownBox(g, H, keep = () => true) {
  g.updateMatrixWorld(true);
  const inv = g.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  g.traverse((o) => {
    if (!o.isMesh || !keep(o)) return;
    const b = new THREE.Box3().setFromObject(o).applyMatrix4(inv);
    box.union(b);
  });
  return { min: box.min.clone().divideScalar(H), max: box.max.clone().divideScalar(H) };
}

describe("the Pyromancer's brazier rod (FS-1J1CB §Change: Looks v2 R57)", () => {
  const rig = createRig(...WIZARD_BUILD);
  rig.hooks = [];
  const [M, F, m] = [materials(), fabrics(), new THREE.MeshBasicMaterial()];
  const sc = ownBox(sceptre(rig, M, F, m), rig.H);
  const rod = kit.brazierRod(rig, { iron: F.blackIron, grip: F.pyroLeather, flameMat: m });
  const { pommel, foot } = rod.userData.brazier;

  it("has a haft about the sceptre's length, never a staff's", () => {
    const ratio = (foot - pommel) / (sc.max.z - sc.min.z);
    expect(ratio).toBeGreaterThan(0.8);
    expect(ratio).toBeLessThan(1.2);
    const staff = kit.STAFF;
    expect(foot - pommel).toBeLessThan((staff.top - staff.butt) / 2);
  });

  it("carries a fire cage about twice the v1 focus's width (0.074 H across)", () => {
    const upright = (o) => {
      for (let p = o; p; p = p.parent) if (p.userData.upright) return false;
      return true;
    };
    const cage = ownBox(rod, rig.H, (o) => upright(o) && new THREE.Box3().setFromObject(o).min.z / rig.H > foot - 0.01);
    const width = Math.max(cage.max.x - cage.min.x, cage.max.y - cage.min.y);
    expect(width / 0.074).toBeGreaterThan(1.8);
    expect(width / 0.074).toBeLessThan(2.3);
  });
});

describe("the Spellwarden's staff (FS-1J1CB §Change: Looks v2 R56)", () => {
  const { rig } = row("char_wizard_spellwarden").build();
  const staff = tagged(rig, "staff");

  it("is held in her right hand and stands taller than her crown", () => {
    let b = staff.parent;
    while (b && !/^hand[LR]$/.test(b.name)) b = b.parent;
    expect(b.name).toBe("handR");
    rig.root.updateMatrixWorld(true);
    const crown = new THREE.Box3().setFromObject(rig.bones.head).max.y / rig.H;
    const { top, butt } = staff.userData.staff;
    expect(top - butt).toBeGreaterThan(crown);
  });
});

/**
 * Over every pose of every clip (the death too): how near any vertex of the gear in her right hand
 * comes to her skull (in skull radii from its centre) and to the ground (H), and `each(pose)` for
 * a look's own check.
 */
function sweep(rig, poses, each = () => {}, floor = () => 0) {
  const head = skull(rig);
  const meshes = focusMeshes(rig);
  expect(meshes.length).toBeGreaterThan(5);
  const v = new THREE.Vector3();
  const local = new THREE.Vector3();
  const inv = new THREE.Matrix4();
  const worst = { head: Infinity, ground: Infinity };
  const at = { head: "", ground: "" };
  for (const p of poses) {
    p.apply();
    rig.root.updateMatrixWorld(true);
    inv.copy(rig.bones.head.matrixWorld).invert();
    for (const m of meshes) {
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        const d = outOfSkull(head, local.copy(v).applyMatrix4(inv));
        if (d < worst.head) [worst.head, at.head] = [d, `${p.anim} @${p.i}`];
        const over = v.y / rig.H - floor(p.anim);
        if (over < worst.ground) [worst.ground, at.ground] = [over, `${p.anim} @${p.i}`];
      }
    }
    each(p);
  }
  return { worst, at };
}

/**
 * How far under the ground each figure's mount may reach on a clip (H): the ground itself on every
 * clip, but the base's death. Her sceptre's death has no wrist (WARD_DEATH and PYRE_DEATH are the looks' alone), so
 * as she lies down it reads 0.20 H under the ground on key 6 (I-JS7C8-28, recorded, not loosened:
 * her death keys are held by digest and out of FS-JS7C8 § Change: The wizard's sprint and pointed
 * cast, R115; its Follow-ups carry it to the owner). Bounded at that depth, not skipped, so it
 * cannot sink further unseen. Her head is held on every clip.
 */
const groundFloor = (sheet, anim) => (sheet === "char_wizard_base" && anim === "death" ? -0.21 : 0);

// the base's sceptre too (FS-JS7C8 § Change: The wizard's sprint and pointed cast R128): the cast
// points it along the aim, past her head
describe("each look's gear clears her head and the ground in every clip (FS-1J1CB R3, R4, §Change: Looks v2 R62)", () => {
  it.each(FIGURES)("%s never passes what she holds through her head or under the ground", (sheet, r) => {
    const { rig, poses } = characterPoses(r);
    const { worst, at } = sweep(rig, poses, () => {}, (anim) => groundFloor(sheet, anim));
    // clear of the skull by its hair, as the sceptre is (about 1.5 skull radii from its centre at
    // the nearest, in the run)
    expect(worst.head, `nearest the head at ${at.head}`).toBeGreaterThanOrEqual(1.3);
    expect(worst.ground, `lowest over its floor at ${at.ground}`).toBeGreaterThanOrEqual(0);
  });
});

describe("the Spellwarden's staff keeps clear of her legs on every pose (FS-1J1CB §Change: Looks v2 R56, R62)", () => {
  const r = { ...row("char_wizard_spellwarden"), name: "char_wizard_spellwarden" };
  const { rig, poses } = characterPoses(r);
  const staff = tagged(rig, "staff");
  const both = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const legs = [];
  rig.root.traverse((o) => o.isMesh && (o.userData.leg || rig.groundMeshes.includes(o)) && legs.push(o));
  for (const m of legs) m.material = both;
  expect(legs.length).toBeGreaterThanOrEqual(4);
  const { butt, top } = staff.userData.staff;
  const axis = Array.from({ length: 13 }, (_, i) => new THREE.Vector3(0, 0, (butt + ((top - butt) * i) / 12) * rig.H));
  const rc = new THREE.Raycaster();

  it.each(poses.map((p) => [`${p.anim} @${p.i}`, p]))("%s", (_, p) => {
    p.apply();
    rig.root.updateMatrixWorld(true);
    const ax = axis.map((v) => v.clone().applyMatrix4(staff.matrixWorld));
    for (let i = 1; i < ax.length; i++) {
      const d = ax[i].clone().sub(ax[i - 1]);
      rc.set(ax[i - 1], d.clone().normalize());
      rc.near = 0;
      rc.far = d.length();
      expect(rc.intersectObjects(legs, false).length, `the staff through a leg between ${i - 1} and ${i} of 12`).toBe(0);
    }
    // the shoe over the ground
    expect(Math.min(ax[0].y, ax.at(-1).y) / rig.H).toBeGreaterThanOrEqual(0);
  });
});

// FS-1J1CB § Change: The Spellwarden's long staff planted and swung heavy R74–R77 (the owner,
// 2026-11-23: 「站立不動時應該把長杖垂直頂在地面上不用拿在空中 但也不用到垂直 可以往外有一點點角度」): on every
// idle frame as the bake poses it, the shoe's point stands on the ground and stays where it is
// planted, the staff a little out from vertical, its top away from her, the fist on the grip about
// 0.45 H up, the arm hanging a little bent, the staff clear of the gown, the scapular, the legs and
// the boots
/**
 * The solve that keys {@link WARD_PLANT_ARM} (FS-1J1CB § Change: The Spellwarden's long staff
 * planted and swung heavy R74, R77), kept here so the keys are re-derived, not trusted. On each
 * idle frame of `r`'s sheet, over the idle as her style poses it less her arm keys, a damped
 * Gauss–Newton turns the right clavicle, upper arm, forearm (its twist held at 0) and hand until
 * the fist's grip (the staff's mount, its +z up the staff) stands on the staff's line, 0.46 H
 * (mageKit.js `STAFF.butt`) up from `plant`'s shoe, the staff `plant.tilt` off vertical with its top
 * leaning straight out to her right (−x). Many arms do that; a light pull toward `REST` (the
 * clavicle's four times as firm) picks the one nearest a relaxed hanging arm. Each frame starts
 * from the one before. Returns one array per frame: upperArmR (3), foreArmR (2), handR (3),
 * clavicleR (3).
 */
function solvePlantArm(r, plant) {
  const { rig } = r.build();
  const H = rig.H;
  let staff = null;
  rig.root.traverse((o) => o.userData.staff && (staff = o));
  const grip = staff.parent;
  const base = clipsFor({ ...SPELLWARDEN_STYLE, idleExtra: undefined }, r.animations).idle;
  const REST = [-0.2, 0, -0.3, -0.75, 0, -0.6, -0.45, 0, 0, 0, 0];
  const [PULL, AT, ALONG, STEP, DAMP] = [0.01, 30, 10, 1e-5, 1e-4];
  const t = plant.tilt * (Math.PI / 180);
  const up = new THREE.Vector3(-Math.sin(t), Math.cos(t), 0);
  const shoe = new THREE.Vector3(plant.shoe[0], plant.height, plant.shoe[1]).multiplyScalar(H);
  const want = shoe.clone().addScaledVector(up, -kit.STAFF.butt * H);
  const keyOf = (x) => pose({ upperArmR: x.slice(0, 3), foreArmR: [x[3], x[4], 0], handR: x.slice(5, 8), clavicleR: x.slice(8, 11) });
  const residual = (i, x) => {
    applyPose(rig, add(base[i], keyOf(x)));
    groundPose(rig);
    const at = new THREE.Vector3().setFromMatrixPosition(grip.matrixWorld).sub(want).divideScalar(H);
    const along = new THREE.Vector3(0, 0, 1).transformDirection(grip.matrixWorld).sub(up);
    return [...at.toArray().map((v) => v * AT), ...along.toArray().map((v) => v * ALONG), ...x.map((v, k) => PULL * (v - REST[k]) * (k >= 8 ? 4 : 1))];
  };
  const solveFrame = (i, x0) => {
    let x = [...x0];
    const n = x.length;
    for (let it = 0; it < 80; it++) {
      const r0 = residual(i, x);
      const J = x.map((_, k) => residual(i, x.map((v, j) => (j === k ? v + STEP : v))).map((v, j) => (v - r0[j]) / STEP));
      // the normal equations (JᵀJ + DAMP·I) dx = −Jᵀr, by Gaussian elimination with partial pivoting
      const A = J.map((a, p) => J.map((c, q) => a.reduce((s, v, j) => s + v * c[j], 0) + (p === q ? DAMP : 0)));
      const b = J.map((a) => -a.reduce((s, v, j) => s + v * r0[j], 0));
      for (let p = 0; p < n; p++) {
        let m = p;
        for (let q = p + 1; q < n; q++) if (Math.abs(A[q][p]) > Math.abs(A[m][p])) m = q;
        [A[p], A[m], b[p], b[m]] = [A[m], A[p], b[m], b[p]];
        for (let q = p + 1; q < n; q++) {
          const f = A[q][p] / A[p][p];
          for (let c = p; c < n; c++) A[q][c] -= f * A[p][c];
          b[q] -= f * b[p];
        }
      }
      const dx = new Array(n).fill(0);
      for (let p = n - 1; p >= 0; p--) dx[p] = (b[p] - A[p].slice(p + 1).reduce((s, v, c) => s + v * dx[p + 1 + c], 0)) / A[p][p];
      x = x.map((v, k) => v + dx[k]);
      if (Math.hypot(...dx) < 1e-8) break;
    }
    return x;
  };
  const out = [];
  for (let i = 0, x = REST; i < base.length; i++) out.push((x = solveFrame(i, x)));
  return out;
}

describe("the Spellwarden plants the long staff on the ground in her idle (FS-1J1CB § Change: The Spellwarden's long staff planted and swung heavy R74–R77)", () => {
  const r = { ...row("char_wizard_spellwarden"), name: "char_wizard_spellwarden" };
  const { rig, poses } = characterPoses(r);
  const staff = tagged(rig, "staff");
  const { butt, top } = staff.userData.staff;
  const H = rig.H;
  const idle = poses.filter((p) => p.anim === "idle");
  const world = (b) => new THREE.Vector3().setFromMatrixPosition(rig.bones[b].matrixWorld);
  /** The staff's measures on the pose the rig holds now: its shoe's point and top (model space), the grip's height (H), the elbow's bend (°). */
  const measure = () => {
    rig.root.updateMatrixWorld(true);
    const shoe = new THREE.Vector3(0, 0, butt * H).applyMatrix4(staff.matrixWorld);
    const tip = new THREE.Vector3(0, 0, top * H).applyMatrix4(staff.matrixWorld);
    const d = tip.clone().sub(shoe);
    const [sh, el, wr] = [world("upperArmR"), world("foreArmR"), world("handR")];
    return {
      shoe,
      tilt: Math.acos(d.y / d.length()) * (180 / Math.PI),
      out: d.x / d.length(),
      grip: new THREE.Vector3().setFromMatrixPosition(staff.matrixWorld).y / H,
      elbow: 180 - sh.clone().sub(el).angleTo(wr.clone().sub(el)) * (180 / Math.PI),
    };
  };
  const frames = idle.map((p) => (p.apply(), { i: p.i, ...measure() }));
  /** The staff's drawn meshes as points along their edges, model space, at most 0.005 H apart. */
  const staffPoints = () => {
    const segs = [];
    staff.traverse((o) => o.isMesh && shown(o) && segs.push(...edgesOf(o)));
    return along(segs, 0.005 * H);
  };
  /** The least distance any staff point lies outside her gown, scapular, legs and boots (H; negative inside). */
  const outsideLegsAndCloth = (pts) => Math.min(...leastOutside(legSolids(rig), pts).filter((v) => v !== null)) / H;

  // WARD_PLANT_ARM carries one solved arm per idle frame (R78: the shared idle's 6 frames): a sheet
  // with more or fewer would leave frames unplanted, so it must be solved again (below)
  it("poses six idle frames, one solved arm key for each", () => {
    expect(r.animations.idle.frames).toBe(6);
    expect(WARD_PLANT_ARM).toHaveLength(r.animations.idle.frames);
    expect(frames).toHaveLength(WARD_PLANT_ARM.length);
  });

  it.each(frames.map((f) => [f.i, f]))("frame %i: the staff stands where WARD_PLANT plants it, the shoe within 0.002 H, the tilt within 0.5°", (_, f) => {
    const planted = new THREE.Vector3(WARD_PLANT.shoe[0], WARD_PLANT.height, WARD_PLANT.shoe[1]).multiplyScalar(H);
    expect(f.shoe.distanceTo(planted) / H).toBeLessThanOrEqual(0.002);
    expect(Math.abs(f.tilt - WARD_PLANT.tilt)).toBeLessThanOrEqual(0.5);
  });

  it("re-derives WARD_PLANT_ARM from WARD_PLANT, to the thousandth", () => {
    const keys = solvePlantArm(r, WARD_PLANT).map((x) => ({
      clavicleR: x.slice(8, 11),
      upperArmR: x.slice(0, 3),
      foreArmR: [x[3], x[4], 0],
      handR: x.slice(5, 8),
    }));
    const thousandth = (k) => Object.fromEntries(Object.entries(k).map(([b, v]) => [b, v.map((a) => Math.round(a * 1000) / 1000 + 0)]));
    expect(keys.map(thousandth)).toEqual(WARD_PLANT_ARM);
  });

  it.each(frames.map((f) => [f.i, f]))("frame %i: the shoe's point stands on the ground, 0–0.003 H over it", (_, f) => {
    expect(f.shoe.y / H).toBeGreaterThanOrEqual(0);
    expect(f.shoe.y / H).toBeLessThanOrEqual(0.003);
  });

  it("keeps the shoe where it is planted: its point moves at most 0.003 H between frames", () => {
    for (let k = 0; k < frames.length; k++) {
      const [a, b] = [frames[k], frames[(k + 1) % frames.length]];
      expect(a.shoe.distanceTo(b.shoe) / H, `frame ${a.i} to ${b.i}`).toBeLessThanOrEqual(0.003);
    }
  });

  it.each(frames.map((f) => [f.i, f]))("frame %i: the staff 8–12° off vertical, its top out to her right, away from her", (_, f) => {
    expect(f.tilt).toBeGreaterThanOrEqual(8);
    expect(f.tilt).toBeLessThanOrEqual(12);
    // her right is -x
    expect(f.out).toBeLessThan(0);
  });

  it.each(frames.map((f) => [f.i, f]))("frame %i: the fist on the grip about 0.45 H up, the elbow a little bent (15–35°)", (_, f) => {
    expect(f.grip).toBeGreaterThanOrEqual(0.44);
    expect(f.grip).toBeLessThanOrEqual(0.47);
    expect(f.elbow).toBeGreaterThanOrEqual(15);
    expect(f.elbow).toBeLessThanOrEqual(35);
  });

  it(`turns the wrist no further than CLEAVE_CARRY (${CLEAVE_CARRY} rad) on any idle key`, () => {
    clipsFor(SPELLWARDEN_STYLE, WIZARD_SHEET.animations).idle.forEach((p, i) => {
      for (const a of p.b.handR ?? [0, 0, 0]) expect(Math.abs(a), `idle @${i}`).toBeLessThanOrEqual(CLEAVE_CARRY);
    });
  });

  it.each(idle.map((p) => [p.i, p]))("frame %i: the staff clear of her gown, scapular, legs and boots", (_, p) => {
    p.apply();
    rig.root.updateMatrixWorld(true);
    expect(outsideLegsAndCloth(staffPoints())).toBeGreaterThan(0);
  });

  it("finds the staff pushed into her gown: its points moved to under the hips read inside", () => {
    idle[0].apply();
    rig.root.updateMatrixWorld(true);
    const pts = staffPoints();
    const mid = pts.reduce((a, v) => a.add(v), new THREE.Vector3()).divideScalar(pts.length);
    const to = world("hips").sub(new THREE.Vector3(0, 0.2 * H, 0));
    expect(outsideLegsAndCloth(pts.map((v) => v.clone().add(to.clone().sub(mid))))).toBeLessThan(0);
  });
});

describe("the Pyromancer's flame stays upright on every pose (FS-1J1CB §Change: Looks v2 R57)", () => {
  const r = { ...row("char_wizard_pyromancer"), name: "char_wizard_pyromancer" };
  const { rig, poses } = characterPoses(r);
  const flames = [];
  rig.root.traverse((o) => o.userData.upright && flames.push(o));
  expect(flames).toHaveLength(1);
  const q = new THREE.Quaternion();

  it.each(poses.map((p) => [`${p.anim} @${p.i}`, p]))("%s", (_, p) => {
    p.apply();
    rig.root.updateMatrixWorld(true);
    flames[0].getWorldQuaternion(q);
    // the tongue's length (its own +y) stands up the world's +y
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(q).y).toBeGreaterThan(0.999);
  });
});

// FS-JS7C8 § Change: The wizard's sprint and pointed cast R128, R129: the sceptre or a look's focus
// stays clear of the right arm that holds it on every baked frame of the cast, on all three
// figures: no point along any edge of the meshes the right hand's mount carries lies inside her
// right arm (the skinned tube, shoulder to wrist, the gown's sleeve flaring to 2.35 times its
// width at the wrist: cast.js `sleeve`) or her right hand (the fist and the thumb), save where the
// fist closes on the haft. Each solid has a fixture that must fail.
describe("the sceptre or focus clear of her right forearm, hand and flared sleeve in the cast (FS-JS7C8 § Change: The wizard's sprint and pointed cast R128, R129)", () => {
  /**
   * The clips the guard reads, every baked frame of each: the cast (I-JS7C8-29 re-keys it; the
   * bake's frames are what is read), and the Spellwarden's idle, where the fist holds the planted
   * staff low by the flared cuff (FS-1J1CB § Change: The Spellwarden's long staff planted and swung
   * heavy R77).
   */
  const GUARDED = ["attack"];
  const guardedOf = (sheet) => (sheet === "char_wizard_spellwarden" ? [...GUARDED, "idle"] : GUARDED);
  /** How far apart the points sampled along an edge lie, at most (H). */
  const STEP = 0.005;
  /** The fist's own grip on the haft, left out of the hand's check (H, along the grip frame's +z either side of the grip point): the hand's fist is 0.036 H tall about it (anatomy.js `hands`, size 0.9). */
  const GRIP = 0.035;

  /** The right hand's mount (inHand's group, the grip frame: its +z along the haft from the fist). */
  const gripOf = (rig) => rig.bones.handR.children.find((g) => !g.isBone && !g.isMesh);
  /** The bone carrying most of a skinned mesh's vertex `i`. */
  const heaviest = (m, i) => {
    const idx = m.geometry.attributes.skinIndex;
    const wt = m.geometry.attributes.skinWeight;
    let k = 0;
    for (let j = 1; j < 4; j++) if (wt.getComponent(i, j) > wt.getComponent(i, k)) k = j;
    return m.skeleton.bones[idx.getComponent(i, k)].name;
  };
  /** Her right arm: the skinned tube the right forearm carries (anatomy.js `arms`, the sleeve's flare in it). */
  const armOf = (rig) => {
    const out = [];
    rig.root.traverse((o) => {
      if (!o.isSkinnedMesh || !o.geometry.userData.tube || o.userData.garment || o.userData.leg) return;
      const n = o.geometry.attributes.position.count;
      for (let i = 0; i < n; i++) if (heaviest(o, i) === "foreArmR") return out.push(o);
    });
    return out;
  };
  /** Her right hand: the fist and the thumb (anatomy.js `hands`), the rigid meshes on the hand bone outside the mount. */
  const handOf = (rig) => {
    const grip = gripOf(rig);
    return rig.bones.handR.children.filter((o) => o.isMesh && o !== grip);
  };

  /**
   * The points along every edge of the mount's drawn meshes, at most STEP apart, model space, each
   * with how far up the haft it lies from the grip point (H, the grip frame's z).
   */
  function focusPoints(rig) {
    const grip = gripOf(rig);
    const inv = new THREE.Matrix4().copy(grip.matrixWorld).invert();
    const segs = [];
    grip.traverse((o) => o.isMesh && shown(o) && segs.push(...edgesOf(o)));
    return along(segs, STEP * rig.H).map((v) => ({ v, z: v.clone().applyMatrix4(inv).z / rig.H }));
  }

  /** How far `v` lies outside an ellipsoid mesh (a SphereGeometry scaled, posed rigid; H-free units): negative inside. */
  const outsideEllipsoid = (m, v) => {
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    const half = m.geometry.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const c = m.geometry.boundingBox.getCenter(new THREE.Vector3());
    const l = v.clone().applyMatrix4(new THREE.Matrix4().copy(m.matrixWorld).invert()).sub(c);
    return (Math.hypot(l.x / half.x, l.y / half.y, l.z / half.z) - 1) * Math.min(half.x, half.y, half.z);
  };

  /**
   * What the guard reads on the pose the rig holds now, for the mount's points `pts`: the least
   * distance any point lies outside the right arm, and any point off the grip outside the right
   * hand (H; negative inside). The grip window is the fist's alone: the arm and its sleeve end at
   * the wrist, so the haft through the fist is held clear of them too.
   */
  function measure(rig, pts) {
    const [arm] = leastOutside(armOf(rig), pts.map((p) => p.v));
    const free = pts.filter((p) => Math.abs(p.z) > GRIP).map((p) => p.v);
    const hand = Math.min(...handOf(rig).flatMap((m) => free.map((v) => outsideEllipsoid(m, v))));
    return { arm: arm === null ? Infinity : arm / rig.H, hand: hand / rig.H };
  }

  /** The figure posed on every baked frame of `anim`, the guard's measures on each. */
  const memo = new Map();
  const frames = (sheet, r, anim) => {
    const key = `${sheet} ${anim}`;
    if (!memo.has(key)) {
      const { rig, poses } = characterPoses(r);
      memo.set(
        key,
        poses
          .filter((p) => p.anim === anim)
          .map((p) => {
            p.apply();
            rig.root.updateMatrixWorld(true);
            return { i: p.i, ...measure(rig, focusPoints(rig)) };
          }),
      );
    }
    return memo.get(key);
  };
  const CASES = FIGURES.flatMap(([sheet, r]) => guardedOf(sheet).map((anim) => [sheet, anim, r]));

  it.each(FIGURES)("%s: one right arm, the fist and the thumb, and the mount's meshes are there", (sheet, r) => {
    const { rig } = r.build();
    rig.root.updateMatrixWorld(true);
    expect(armOf(rig)).toHaveLength(1);
    expect(handOf(rig)).toHaveLength(2);
    expect(focusPoints(rig).length).toBeGreaterThan(1000);
  });

  it.each(CASES)("%s %s: every frame baked, no exemption for the figure", (sheet, anim, r) => {
    expect(frames(sheet, r, anim)).toHaveLength(r.animations[anim].frames);
    expect(KNOWN_CLIPPING.has(sheet)).toBe(false);
    expect(MIRRORED_LEGACY.has(sheet)).toBe(false);
  });

  it.each(CASES)("%s %s: no point along the mount's edges, the grip's too, inside her right arm or its flared sleeve", (sheet, anim, r) => {
    for (const f of frames(sheet, r, anim)) expect(f.arm, `${sheet} ${anim} frame ${f.i}`).toBeGreaterThan(0);
  });

  it.each(CASES)("%s %s: no point along the mount's edges off the grip inside her right hand", (sheet, anim, r) => {
    for (const f of frames(sheet, r, anim)) expect(f.hand, `${sheet} ${anim} frame ${f.i}`).toBeGreaterThan(0);
  });

  /** A figure posed on its cast's strike (key 3), for the fixtures to move the mount from. */
  const posedOn = (r) => {
    const { rig, poses } = characterPoses(r);
    poses.find((p) => p.anim === "attack" && p.i === 3).apply();
    rig.root.updateMatrixWorld(true);
    return rig;
  };
  const world = (rig, b) => new THREE.Vector3().setFromMatrixPosition(rig.bones[b].matrixWorld);
  /** `pts` turned and moved by `m`, copies. */
  const transformed = (pts, m) => pts.map((p) => ({ v: p.v.clone().applyMatrix4(m), z: p.z }));

  it.each(FIGURES)("%s: finds the focus laid along her forearm: its haft turned onto the forearm's axis, the grip at its middle, reads inside the arm", (sheet, r) => {
    const rig = posedOn(r);
    const pts = focusPoints(rig);
    const grip = gripOf(rig);
    const from = new THREE.Vector3(0, 0, 1).transformDirection(grip.matrixWorld);
    const [elbow, wrist] = [world(rig, "foreArmR"), world(rig, "handR")];
    const to = wrist.clone().sub(elbow).normalize();
    const g = new THREE.Vector3().setFromMatrixPosition(grip.matrixWorld);
    const m = new THREE.Matrix4()
      .makeTranslation(elbow.clone().lerp(wrist, 0.5))
      .multiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(from, to)))
      .multiply(new THREE.Matrix4().makeTranslation(g.negate()));
    expect(measure(rig, pts).arm, "the focus where she holds it").toBeGreaterThan(0);
    expect(measure(rig, transformed(pts, m)).arm).toBeLessThan(0);
  });

  it.each(FIGURES)("%s: finds the focus's head pushed into her fist: its head moved onto the fist reads inside the hand", (sheet, r) => {
    const rig = posedOn(r);
    const pts = focusPoints(rig);
    const fist = handOf(rig).reduce((a, b) => (b.geometry.attributes.position.count > a.geometry.attributes.position.count ? b : a));
    const head = pts.filter((p) => p.z > 0.24).reduce((s, p) => s.add(p.v), new THREE.Vector3()).divideScalar(pts.filter((p) => p.z > 0.24).length);
    const m = new THREE.Matrix4().makeTranslation(new THREE.Vector3().setFromMatrixPosition(fist.matrixWorld).sub(head));
    expect(measure(rig, transformed(pts, m)).hand).toBeLessThan(0);
  });
});
