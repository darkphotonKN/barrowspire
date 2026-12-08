import { describe, expect, it } from "vitest";
import type { PassiveNodeDef } from "@/data/passiveTree";
import { PANEL_TITLE_BAND } from "./panelFrame";
import { nodeAt, treeLayout, type PlateLayout, type TreeLayout } from "./passiveTreeLayout";
import { treeView, type TreeSource } from "./passiveTreeModel";

// FS-8RZ51 §Change: Tree v2 V23 (the graph's placement from the node data), V24 (links plate edge to
// plate edge), R38 and V27 (the ask in the footer band), I-8RZ51-17.

const CLASSES = ["warrior", "mage", "archer", "mercenary"];
const source = (cls: string): TreeSource => ({ class: cls, level: 10, passive_ranks: {}, passive_points: 3 });
const layoutOf = (cls = "warrior", view = { width: 1280, height: 720 }, nodes?: readonly PassiveNodeDef[]) => {
  const tree = treeView(source(cls), nodes);
  return treeLayout(view, tree.nodes, tree.links);
};
const plate = (layout: TreeLayout, id: string): PlateLayout => {
  const found = layout.plates.find((p) => p.id === id);
  if (!found) throw new Error(`no plate ${id}`);
  return found;
};
const centre = (p: PlateLayout) => ({ x: p.rect.x + p.rect.width / 2, y: p.rect.y + p.rect.height / 2 });
const overlaps = (a: PlateLayout["rect"], b: PlateLayout["rect"]) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Whether the segment a→b crosses the rect (Liang–Barsky clipping). */
function crosses(a: { x: number; y: number }, b: { x: number; y: number }, r: PlateLayout["rect"]): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [
    [-dx, a.x - r.x],
    [dx, r.x + r.width - a.x],
    [-dy, a.y - r.y],
    [dy, r.y + r.height - a.y],
  ]) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

describe("treeLayout on today's shape (FS-8RZ51 V23)", () => {
  it.each(CLASSES)("should overlap no two of the %s's plates, nor pass a link through a plate but its ends (V24)", (cls) => {
    const layout = layoutOf(cls);
    for (const [i, a] of layout.plates.entries()) for (const b of layout.plates.slice(i + 1)) expect(overlaps(a.rect, b.rect), `${a.id} ${b.id}`).toBe(false);
    expect(layout.links).toHaveLength(32);
    for (const link of layout.links)
      for (const p of layout.plates) if (p.id !== link.from && p.id !== link.to) expect(crosses(link.a, link.b, p.rect), `${link.from}→${link.to} through ${p.id}`).toBe(false);
  });

  it("should run each link from plate edge to plate edge: on a round plate's rim, on a square plate's side", () => {
    const layout = layoutOf();
    const link = layout.links.find((l) => l.from === "warrior.r2" && l.to === "warrior.ua1")!;
    const from = plate(layout, "warrior.r2");
    const to = plate(layout, "warrior.ua1");
    expect(Math.hypot(link.a.x - centre(from).x, link.a.y - centre(from).y)).toBeCloseTo(from.rect.width / 2, 5);
    expect(Math.hypot(link.b.x - centre(to).x, link.b.y - centre(to).y)).toBeCloseTo(to.rect.width / 2, 5);
    const kick = layout.links.find((l) => l.from === "warrior.ua1" && l.to === "warrior.t2a")!;
    expect(kick.b.x).toBeCloseTo(plate(layout, "warrior.t2a").rect.x, 5);
  });

});

describe("treeLayout's panel (FS-8RZ51 V23, R34)", () => {
  it("should lay a tree of no nodes as a panel with one empty band, never throwing (R42)", () => {
    const layout = layoutOf("necromancer");
    expect(layout.plates).toEqual([]);
    expect(layout.links).toEqual([]);
    expect(layout.panel.height).toBeGreaterThan(PANEL_TITLE_BAND + 40);
    expect(layout.panel.width).toBeGreaterThanOrEqual(380);
  });
});

describe("treeLayout on a tree that is only data (FS-8RZ51 V11, V23)", () => {
  // the rule test's fixture (common/passivetree TestGraph_AFixtureTreeNeedsNoCode): a specialization
  // pair, a node past one, a three-sided group past that, a side two deep, and an end
  const def = (slot: string, requires: string[], exclusive?: { group: string; side: string }, kind: PassiveNodeDef["kind"] = "traversal"): PassiveNodeDef => ({
    id: `fx.${slot}`,
    class: "fx",
    slot,
    kind,
    maxRank: 1,
    requires: requires.map((r) => `fx.${r}`),
    minLevel: 0,
    exclusive,
  });
  const FIXTURE = [
    def("root", []),
    def("specA", ["root"], { group: "spec", side: "a" }, "specialization"),
    def("specB", ["root"], { group: "spec", side: "b" }, "specialization"),
    def("past", ["specA"]),
    def("x", ["past"], { group: "sub", side: "a" }),
    def("y", ["past"], { group: "sub", side: "b" }),
    def("z", ["past"], { group: "sub", side: "c" }),
    def("z2", ["z"], { group: "sub", side: "c" }),
    def("end", ["x", "y", "z2"]),
  ];

  it("should place every node with no layout code of its own: the sides alternating outward, the deepest group nearest the trunk", () => {
    const layout = layoutOf("fx", { width: 1280, height: 720 }, FIXTURE);
    const at = (slot: string) => {
      const p = plate(layout, `fx.${slot}`);
      return [p.column, p.row];
    };
    expect(at("root")).toEqual([0, 0]);
    expect(at("specA")).toEqual([1, -1]);
    expect(at("specB")).toEqual([1, 1]);
    expect(at("past")).toEqual([2, 0]);
    expect(at("x")).toEqual([3, -1]);
    expect(at("y")).toEqual([3, 1]);
    // the third side alternates back above, outside the first
    expect(at("z")).toEqual([3, -2]);
    expect(at("z2")).toEqual([4, -2]);
    expect(at("end")).toEqual([4, 0]);
    for (const [i, a] of layout.plates.entries()) for (const b of layout.plates.slice(i + 1)) expect(overlaps(a.rect, b.rect), `${a.id} ${b.id}`).toBe(false);
    expect(layout.links).toHaveLength(10);
  });

  it("should stack two nodes of one lane at one depth outward from the trunk, never on one plate", () => {
    const fork = [def("root", []), def("p", ["root"], { group: "g", side: "a" }), def("q", ["root"], { group: "g", side: "a" }), def("r", ["root"], { group: "g", side: "b" })];
    const layout = layoutOf("fx", { width: 1280, height: 720 }, fork);
    expect([plate(layout, "fx.p").row, plate(layout, "fx.q").row, plate(layout, "fx.r").row]).toEqual([-1, -2, 1]);
  });
});

describe("nodeAt (FS-8RZ51 R37)", () => {
  it("should find a square plate under a point to its corner, and none off every plate", () => {
    const layout = layoutOf();
    const p = plate(layout, "warrior.t2a").rect;
    expect(nodeAt(layout, p.x + 2, p.y + 2)).toBe("warrior.t2a");
    expect(nodeAt(layout, layout.panel.x + 2, layout.panel.y + 2)).toBeUndefined();
  });

  it("should find a round plate inside its rim, and not in its box's corner", () => {
    const layout = layoutOf();
    const p = plate(layout, "warrior.r1");
    const c = centre(p);
    expect(nodeAt(layout, c.x + 6, c.y - 6)).toBe("warrior.r1");
    expect(nodeAt(layout, p.rect.x + 1, p.rect.y + 1)).toBeUndefined();
  });
});
