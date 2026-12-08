import { describe, it, expect } from "vitest";
import { createRig, skinMembrane } from "./rig.js";
import * as THREE from "three";

const names = (rig) => Object.keys(rig.bones);
const parentOf = (rig, name) => rig.bones[name].parent.name;

describe("createRig creature variants (FS-Q14EV §B.2)", () => {
  it("adds no bones by default, so every existing build keeps its skeleton", () => {
    const rig = createRig(2);
    expect(names(rig).filter((n) => /metatarsal|wing|tail/.test(n))).toEqual([]);
    expect(parentOf(rig, "footL")).toBe("shinL");
  });



});

describe("createRig quadruped variant (FS-X2F2H §H R61)", () => {
  const BOAR = { quadruped: {}, jaw: true, tail: { root: [0.02, -0.04], segments: 3, length: 0.12 } };

  it("leaves a humanoid build's skeleton exactly as it was: same bones, same order, same bind", () => {
    const plain = createRig(2);
    const off = createRig(2, { quadruped: null });
    expect(names(off)).toEqual(names(plain));
    for (const n of names(plain)) expect(off.bind[n].toArray()).toEqual(plain.bind[n].toArray());
    expect(off.rest).toEqual(plain.rest);
  });




});

describe("skinMembrane", () => {
  it("lofts one skinned panel per pair of ribs from a shared hub, scalloping the free edge", () => {
    const rig = createRig(2, { wings: { root: [0.08, 0.05, -0.09], arm: [0.1, 0.1, -0.05], fore: [0.2, 0, 0], fingers: [[0.3, 0, 0], [0, -0.3, 0]], split: 0.5 }, tail: null });
    const hub = [0.38, 0.8, -0.14];
    const rib = (tip, bone) => [
      { p: hub, w: { wingForeL: 1 } },
      { p: tip, w: { [bone]: 1 } },
    ];
    const ribs = [rib([0.68, 0.8, -0.14], "wingTipL0"), rib([0.38, 0.5, -0.14], "wingTipL1")];
    const plain = skinMembrane(rig, ribs, new THREE.MeshBasicMaterial(), { cols: 4, rows: 4 });
    const cut = skinMembrane(rig, ribs, new THREE.MeshBasicMaterial(), { cols: 4, rows: 4, scallop: [0.3] });
    expect(plain.isSkinnedMesh).toBe(true);
    expect(plain.geometry.attributes.position.count).toBe(5 * 5);
    // the free edge's middle vertex (row 2, last column) is pulled toward the hub
    const at = (mesh, i) => new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i);
    const mid = 2 * 5 + 4;
    const hubV = new THREE.Vector3(...hub).multiplyScalar(2);
    expect(at(cut, mid).distanceTo(hubV)).toBeLessThan(at(plain, mid).distanceTo(hubV));
    // the ribs themselves are not scalloped
    expect(at(cut, 4).distanceTo(at(plain, 4))).toBeCloseTo(0);
  });
});
