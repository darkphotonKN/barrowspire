import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { outside, wallAlong } from "./clearance.js";

/** A square ring of side 2s at height y, `n` points a side, centred on the y axis. */
const ring = (y, s, closed = true) => {
  const pts = [];
  for (const [x, z] of [
    [s, -s],
    [s, s],
    [-s, s],
    [-s, -s],
  ])
    pts.push(new THREE.Vector3(x, y, z));
  if (closed) pts.push(pts[0].clone());
  return pts;
};

describe("the leg-clearance geometry", () => {
  it("finds where a ray from the axis leaves a garment's ring, and nothing through an opening", () => {
    const square = [
      [1, -1],
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ];
    expect(wallAlong(square, [0.5, 0])).toBeCloseTo(1);
    expect(wallAlong(square, [1, 1])).toBeCloseTo(Math.SQRT2);
    // open across the +x side: the ray toward it crosses no wall
    expect(wallAlong(square.slice(1), [1, 0])).toBeNull();
  });

  it("scores a point by how far it lies outside the garment between its top ring and hem", () => {
    const rings = [ring(1, 0.1), ring(0.5, 0.1)];
    const centres = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0.5, 0)];
    expect(outside(rings, centres, new THREE.Vector3(0.05, 0.7, 0))).toBeCloseTo(-0.05);
    expect(outside(rings, centres, new THREE.Vector3(0.13, 0.7, 0))).toBeCloseTo(0.03);
    // above the top ring and below the hem it is not covered
    expect(outside(rings, centres, new THREE.Vector3(0.13, 1.1, 0))).toBeNull();
    expect(outside(rings, centres, new THREE.Vector3(0.13, 0.3, 0))).toBeNull();
  });

  it("measures a point on the outside of a bend in the rings, past one band's end and before the next one's start, on the ring at the bend", () => {
    // a garment bent 90° at its middle ring (y 0.5): the first band hangs down, the second runs out along +x
    const rings = [ring(1, 0.1), ring(0.5, 0.1), ring(0.5, 0.1).map((p) => new THREE.Vector3(0.5, 0.5 + p.x, p.z))];
    const centres = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(0.5, 0.5, 0)];
    // below the first band's end and behind the second's start, out on the -x side of the bend
    expect(outside(rings, centres, new THREE.Vector3(-0.13, 0.45, 0))).toBeGreaterThan(0);
    expect(outside(rings, centres, new THREE.Vector3(-0.05, 0.45, 0))).toBeLessThan(0);
  });
});
