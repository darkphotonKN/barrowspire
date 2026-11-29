// The layered figure's bake passes (FS-4X983 §B R6, R9; layers.js): which mesh each pass draws,
// holds out or leaves out, and the mask's encoding.
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { MASK_ENCODING } from "../../../../src/render/art/manifest";
import { MASK_CHANNELS, MASK_VALUES, applyPass, channelOf, layeredFigureError, maskPassOf, maskValues, roleOf } from "./layers.js";

describe("roleOf (R6)", () => {
  it.each([
    // pass, layer, skull, role
    ["body", "body", false, "draw"],
    ["body", "head", true, "holdout"],
    ["body", "head", false, "hide"],
    ["head", "head", false, "draw"],
    ["head", "head", true, "draw"],
    ["head", "body", false, "holdout"],
    ["bodyMask", "body", false, "draw"],
    ["bodyMask", "head", true, "holdout"],
    ["bodyMask", "head", false, "hide"],
    ["headMask", "head", false, "draw"],
    ["headMask", "body", false, "holdout"],
  ])("in the %s pass a %s mesh (skull %s) is %s", (pass, layer, skull, role) => {
    expect(roleOf(pass, layer, skull)).toBe(role);
  });

  it("refuses a pass it does not know", () => {
    expect(() => roleOf("hair", "head")).toThrow(/no pass "hair"/);
  });
});

describe("applyPass", () => {
  const skin = new THREE.MeshStandardMaterial({ name: "skin" });
  const hair = new THREE.MeshStandardMaterial({ name: "hair" });
  const coat = new THREE.MeshStandardMaterial({ name: "coat" });
  const paint = new THREE.MeshStandardMaterial({ name: "paint", transparent: true, depthWrite: false, map: new THREE.Texture() });
  const regions = { skin: [skin], hair: [hair], hairBrows: [] };
  /** A posed figure: a coat and a neck on the body; a skull, a face shell and hair on the head. */
  const figure = () => {
    const root = new THREE.Group();
    const mesh = (name, m, userData = {}) => {
      const o = new THREE.Mesh(new THREE.BufferGeometry(), m);
      Object.assign(o, { name });
      Object.assign(o.userData, userData);
      root.add(o);
      return o;
    };
    return {
      root,
      coat: mesh("coat", coat),
      neck: mesh("neck", skin),
      skull: mesh("skull", skin, { layer: "head", skull: true }),
      face: mesh("face", paint, { layer: "head" }),
      hair: mesh("hair", hair, { layer: "head" }),
    };
  };

  it("draws the body, holds out the skull without colour, and leaves the rest of the head out; undo puts it back", () => {
    const f = figure();
    const undo = applyPass(f.root, "body", regions);
    expect([f.coat.material, f.neck.material]).toEqual([coat, skin]);
    expect(f.skull.material).not.toBe(skin);
    expect(f.skull.material.colorWrite).toBe(false);
    expect(f.skull.material.depthWrite).toBe(true);
    expect([f.face.visible, f.hair.visible]).toEqual([false, false]);
    undo();
    expect([f.skull.material, f.face.visible, f.hair.visible]).toEqual([skin, true, true]);
  });

  it("draws every holdout first, so a nearer holdout's depth is down before the layer's colour, and undo puts the order back", () => {
    const f = figure();
    f.face.renderOrder = 1;
    const undo = applyPass(f.root, "head", regions);
    for (const held of [f.coat, f.neck]) for (const drawn of [f.skull, f.face, f.hair]) expect(held.renderOrder).toBeLessThan(drawn.renderOrder);
    undo();
    expect([f.coat.renderOrder, f.face.renderOrder]).toEqual([0, 1]);
  });

  it("holds out the whole body under the head layer", () => {
    const f = figure();
    applyPass(f.root, "head", regions);
    expect([f.coat.material.colorWrite, f.neck.material.colorWrite]).toEqual([false, false]);
    expect([f.skull.material, f.face.material, f.hair.material]).toEqual([skin, paint, hair]);
  });

  it("draws a mask's meshes unlit in their region's channel, a painted shell black through its paint", () => {
    const f = figure();
    applyPass(f.root, "headMask", regions);
    const rgb = (o) => o.material.color.toArray();
    expect(rgb(f.skull)).toEqual([1, 0, 0]);
    expect(rgb(f.hair)).toEqual([0, 1, 0]);
    expect(rgb(f.face)).toEqual([0, 0, 0]);
    expect(f.face.material).toMatchObject({ transparent: true, depthWrite: false, map: paint.map, toneMapped: false });
    // an opaque region's own texture never tints its channel
    expect(f.skull.material.map).toBeNull();
    expect(f.coat.material.colorWrite).toBe(false);
  });
});

describe("the mask's encoding (R9)", () => {
  it("names a byte per region, none at 0, the brows riding in the hair's, and a mask pass for each layer's", () => {
    expect(MASK_CHANNELS).toEqual(["skin", "hair", "hairBrows"]);
    expect(MASK_VALUES).toEqual({ none: 0, skin: 85, hair: 170 });
    // what the manifest records for the client (src/render/art/manifest.ts) is what the bake writes
    expect(MASK_ENCODING).toEqual({ format: "r8", values: MASK_VALUES });
    expect([maskPassOf("body"), maskPassOf("head")]).toEqual(["bodyMask", "headMask"]);
    expect(channelOf("x", { skin: [], hair: ["x"], hairBrows: [] })).toBe("hair");
    expect(channelOf("y", { skin: ["x"] })).toBeNull();
  });

  it("gives each pixel the one region with the largest share of its colour, never a blend; a brow's third makes it hair", () => {
    const px = new Uint8ClampedArray([
      // all skin, half covered by the layer: still skin
      255, 0, 0, 128,
      // the eye: the layer, no region
      0, 0, 0, 255,
      // a sub-px brow over skin: a third brow is the hair's
      165, 0, 90, 255,
      // the lip tint: 0.4 of the colour is paint, so skin
      153, 0, 0, 255,
      // mostly the eye's paint: none
      100, 0, 0, 255,
      // nothing
      0, 0, 0, 0,
      // hair over skin
      40, 215, 0, 255,
      // a whisper of brow on skin: skin
      200, 0, 55, 255,
    ]);
    expect([...maskValues(px)]).toEqual([85, 0, 170, 85, 0, 0, 170, 85]);
  });
});

describe("a layered sheet's figure (FS-4X983 §B, the I-4X983-2 review's guard)", () => {
  const skin = new THREE.MeshStandardMaterial();
  const rigOf = ({ regions, head = true, gender = "male" }) => {
    const root = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BufferGeometry(), skin);
    if (head) m.userData.layer = "head";
    root.add(m);
    return { root, regions, gender };
  };
  const layers = { gender: "male" };
  const regions = { skin: [skin], hair: [skin], hairBrows: [] };

  it("passes a player's figure in its named gender", () => {
    expect(layeredFigureError("head_x", rigOf({ regions }), layers)).toBeNull();
  });

  it.each([
    ["no recolour regions (a class built without a player's head)", { regions: undefined }, /no recolour regions/],
    ["no hair region", { regions: { skin: [skin] } }, /no recolour regions/],
    ["no head layer", { regions, head: false }, /no head layer/],
    ["the other gender's build", { regions, gender: "female" }, /named male, but its build is female/],
  ])("refuses a rig with %s", (_, o, error) => {
    expect(layeredFigureError("head_x", rigOf(o), layers)).toMatch(error);
  });
});
