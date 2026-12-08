import { describe, expect, it } from "vitest";
import type { PassiveNodeDef } from "@/data/passiveTree";
import { SPEND_IN_FLIGHT_MS, TreeSpend, treeView, type NodeView, type TreeSource } from "./passiveTreeModel";

// FS-8RZ51 §G R37, R42, §Change: Tree v2 V25, V26 (the reasons' words), V28 and §Edge States: the tree as
// the overlay draws it, from the golden, the character's ranks, unspent points and level.

const warrior = (ranks: Record<string, number> = {}, points = 5, level = 10): TreeSource => ({
  class: "warrior",
  level,
  passive_ranks: ranks,
  passive_points: points,
});

const nodesOf = (source: TreeSource, nodes?: readonly PassiveNodeDef[]) => treeView(source, nodes).nodes;

const node = (source: TreeSource, id: string, nodes?: readonly PassiveNodeDef[]): NodeView => {
  const found = nodesOf(source, nodes).find((n) => n.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};

const reason = (source: TreeSource, id: string, nodes?: readonly PassiveNodeDef[]) =>
  node(source, id, nodes).tip.filter((l) => l.tone === "reason").map((l) => l.text);

/** The trunk, one upper side, the middle and one lower side: the path to the specializations. */
const TO_M4 = ["r1", "r2", "ua1", "m1", "m2", "t3", "m3", "la1", "m4"];
const held = (cls: string, slots: string[]) => Object.fromEntries(slots.map((s) => [`${cls}.${s}`, 1]));

describe("the passive tree's locked sides (FS-8RZ51 V6, V25)", () => {
  it("should lock every upper:b node after ua1, naming the held side's kicker, and none of them spendable", () => {
    const source = warrior(held("warrior", ["r1", "r2", "ua1"]));
    for (const slot of ["ub1", "t2b", "ub2", "ub3", "ub4"]) {
      const n = node(source, `warrior.${slot}`);
      expect([n.state, n.spendable], slot).toEqual(["locked", false]);
      expect(reason(source, n.id), slot).toEqual(["Locked: you chose Heavy Hand."]);
    }
  });

  it("should lock the other specialization by the one held: Guardian locks Berserker", () => {
    const source = warrior({ ...held("warrior", TO_M4), "warrior.t6a": 1 }, 1, 20);
    expect(node(source, "warrior.t6a").state).toBe("max");
    expect(node(source, "warrior.t6b").state).toBe("locked");
    expect(reason(source, "warrior.t6b")).toEqual(["Locked: you chose Guardian."]);
  });
});

describe("the passive tree's reachability (FS-8RZ51 V5, V25, V28)", () => {
  it("should open m1 from either side's first node", () => {
    expect(node(warrior(held("warrior", ["r1", "r2", "ua1"])), "warrior.m1").state).toBe("available");
    expect(node(warrior(held("warrior", ["r1", "r2", "ub1"])), "warrior.m1").state).toBe("available");
  });

  it("should close m1 with nothing held, naming its links joined by or", () => {
    const n = node(warrior(), "warrior.m1");
    expect([n.state, n.spendable]).toEqual(["closed", false]);
    expect(reason(warrior(), "warrior.m1")).toEqual(["Not reachable yet: take Haste or Fleetness first."]);
  });

  it("should close the ability at level 9 with m2 held, saying the level, and open it at 10", () => {
    const ranks = held("warrior", ["r1", "r2", "ua1", "m1", "m2"]);
    expect(node(warrior(ranks, 3, 9), "warrior.t3").state).toBe("closed");
    expect(reason(warrior(ranks, 3, 9), "warrior.t3")).toEqual(["Not reachable yet: reach level 10."]);
    expect(node(warrior(ranks, 3, 10), "warrior.t3").state).toBe("available");
  });
});

describe("the passive tree's held nodes and points (FS-8RZ51 V25, R9)", () => {
  it("should mark a node held while more ranks remain, and held at max at its last", () => {
    const ranks = held("warrior", ["r1", "r2", "ua1"]);
    expect(node(warrior({ ...ranks, "warrior.t2a": 1 }), "warrior.t2a").state).toBe("held");
    expect(node(warrior({ ...ranks, "warrior.t2a": 3 }), "warrior.t2a").state).toBe("max");
    expect(node(warrior(ranks), "warrior.ua1").state).toBe("max");
  });

  it("should call a node spendable only when available or held, with a point", () => {
    const ranks = { ...held("warrior", ["r1", "r2", "ua1"]), "warrior.t2a": 1 };
    const view = (points: number) => nodesOf(warrior(ranks, points));
    const spendable = (points: number) =>
      view(points)
        .filter((n) => n.spendable)
        .map((n) => [n.id, n.state]);
    expect(spendable(1)).toEqual([
      ["warrior.t2a", "held"],
      // a link is held at rank 1: the kicker opens the side's next step before it is full
      ["warrior.ua2", "available"],
      ["warrior.m1", "available"],
    ]);
    expect(spendable(0)).toEqual([]);
  });

  it("should change nothing in the view for a retired id in the ranks (R42, V21)", () => {
    const ranks = held("warrior", ["r1", "r2"]);
    expect(treeView(warrior({ ...ranks, "warrior.t1a": 2, "warrior.t4b": 1 }))).toEqual(treeView(warrior(ranks)));
  });
});

describe("the passive tree's links (FS-8RZ51 V24)", () => {
  const linkOf = (source: TreeSource, from: string, to: string) => treeView(source).links.find((l) => l.from === `warrior.${from}` && l.to === `warrior.${to}`);

  it("should light a link only when both its ends are held", () => {
    const source = warrior(held("warrior", ["r1", "r2", "ua1"]));
    expect(linkOf(source, "r1", "r2")?.lit).toBe(true);
    expect(linkOf(source, "r2", "ua1")?.lit).toBe(true);
    expect(linkOf(source, "ua1", "t2a")?.lit).toBe(false);
    expect(linkOf(source, "ua1", "m1")?.lit).toBe(false);
  });

  it("should dim a link whose far end is locked, and no other", () => {
    const source = warrior(held("warrior", ["r1", "r2", "ua1"]));
    expect(linkOf(source, "r2", "ub1")?.dim).toBe(true);
    expect(linkOf(source, "ub1", "t2b")?.dim).toBe(true);
    expect(linkOf(source, "ua1", "t2a")?.dim).toBe(false);
    expect(linkOf(source, "ub1", "m1")?.dim).toBe(false);
  });

  it("should draw no link to an id the tree lacks (§Edge States)", () => {
    const stray: PassiveNodeDef = { id: "warrior.x", class: "warrior", slot: "x", kind: "traversal", maxRank: 1, requires: ["warrior.gone"], minLevel: 0 };
    expect(treeView(warrior(), [stray]).links).toEqual([]);
  });
});

describe("the rule over a tree that is only data (FS-8RZ51 V11)", () => {
  const def = (slot: string, requires: string[], exclusive?: { group: string; side: string }, kind: PassiveNodeDef["kind"] = "traversal"): PassiveNodeDef => ({
    id: `warrior.${slot}`,
    class: "warrior",
    slot,
    kind,
    maxRank: 1,
    requires: requires.map((r) => `warrior.${r}`),
    minLevel: 0,
    exclusive,
  });
  // a three-sided group past a specialization, its sides with no kicker or specialization of their own
  const FIXTURE = [
    def("t6a", [], { group: "spec", side: "a" }, "specialization"),
    def("xa", ["t6a"], { group: "deep", side: "a" }),
    def("xb", ["t6a"], { group: "deep", side: "b" }),
    def("xc", ["t6a"], { group: "deep", side: "c" }),
    def("end", ["xa", "xb", "xc"]),
  ];

  it("should lock both other sides of a three-sided group, naming the other side", () => {
    const source = warrior({ "warrior.t6a": 1, "warrior.xb": 1 });
    expect(["xa", "xb", "xc", "end"].map((s) => node(source, `warrior.${s}`, FIXTURE).state)).toEqual(["locked", "max", "locked", "available"]);
    expect(reason(source, "warrior.xc", FIXTURE)).toEqual(["Locked: you chose the other side."]);
  });
});

describe("the passive tree's unknown classes (FS-8RZ51 R42)", () => {
  it("should lay no nodes for a class the client does not know, never throwing", () => {
    const view = treeView({ class: "necromancer", passive_ranks: { "necromancer.r1": 1 }, passive_points: 2 });
    expect(view.known).toBe(false);
    expect(view.nodes).toEqual([]);
    expect(view.links).toEqual([]);
    expect(view.header).toBe("Necromancer · 2 points");
  });
});

// FS-8RZ51 §G R38 (I-8RZ51-8): a click on a node, in town; the tier-6 ask; a spend in flight; a refusal.
describe("the tree's spend (FS-8RZ51 R38)", () => {
  const mage = (ranks: Record<string, number> = {}, points = 3, level = 10): TreeSource => ({ class: "mage", level, passive_ranks: ranks, passive_points: points });
  const nodeIn = (view: ReturnType<typeof treeView>, id: string) => view.nodes.find((n) => n.id === id)!;
  const trunk = held("mage", ["r1", "r2", "ua1"]);

  function spending(start = 0) {
    const sent: [string, number][] = [];
    let now = start;
    const spend = new TreeSpend((id, rank) => (sent.push([id, rank]), true), () => now);
    return { sent, spend, tick: (ms: number) => void (now += ms) };
  }

  it("should send an available node's next rank once, and nothing on a second click before the state answers", () => {
    const { sent, spend } = spending();
    const view = treeView(mage(trunk));
    spend.press(nodeIn(view, "mage.t2a"));
    spend.press(nodeIn(view, "mage.t2a"));
    expect(sent).toEqual([["mage.t2a", 1]]);
  });

  it("should take a click again once the state shows the rank", () => {
    const { sent, spend } = spending();
    const before = treeView(mage(trunk));
    spend.press(nodeIn(before, "mage.t2a"));
    const after = treeView(mage({ ...trunk, "mage.t2a": 1 }, 2));
    spend.seen(after);
    spend.press(nodeIn(after, "mage.t2a"));
    expect(sent).toEqual([
      ["mage.t2a", 1],
      ["mage.t2a", 2],
    ]);
  });

  it("should take a click again after 5 s with no answer, the same target rank", () => {
    const { sent, spend, tick } = spending();
    const view = treeView(mage(trunk));
    spend.press(nodeIn(view, "mage.t2a"));
    tick(SPEND_IN_FLIGHT_MS - 1);
    spend.press(nodeIn(view, "mage.t2a"));
    tick(1);
    spend.press(nodeIn(view, "mage.t2a"));
    expect(sent).toEqual([
      ["mage.t2a", 1],
      ["mage.t2a", 1],
    ]);
  });

  it("should send nothing for a node the model does not call spendable: closed, locked, at max, no points", () => {
    const { sent, spend } = spending();
    const closed = treeView(mage());
    spend.press(nodeIn(closed, "mage.r2"));
    const view = treeView(mage(trunk));
    spend.press(nodeIn(view, "mage.ub1"));
    spend.press(nodeIn(view, "mage.ua1"));
    const none = treeView(mage(trunk, 0));
    spend.press(nodeIn(none, "mage.m1"));
    expect(sent).toEqual([]);
  });

  it("should show a refusal's reason until the next click, and take a click on the node again at once", () => {
    const { sent, spend } = spending();
    const view = treeView(mage(trunk));
    spend.press(nodeIn(view, "mage.t2a"));
    spend.refused("Leave the queue to spend points.");
    expect(spend.line()).toBe("Leave the queue to spend points.");
    spend.press(nodeIn(view, "mage.t2a"));
    expect(spend.line()).toBeUndefined();
    expect(sent).toHaveLength(2);
  });

  describe("the specialization, one of two and for good", () => {
    const ready = held("mage", TO_M4);

    it("should ask once in the panel before sending, naming the other as gone for good", () => {
      const { sent, spend } = spending();
      const view = treeView(mage(ready, 2, 20));
      spend.press(nodeIn(view, "mage.t6a"));
      expect(sent).toEqual([]);
      expect(spend.asking()).toBe("Choose Spellwarden? Pyromancer is gone for good.");
      spend.answer(true);
      expect(sent).toEqual([["mage.t6a", 1]]);
      expect(spend.asking()).toBeUndefined();
    });

    it("should send nothing on no", () => {
      const { sent, spend } = spending();
      const view = treeView(mage(ready, 2, 20));
      spend.press(nodeIn(view, "mage.t6b"));
      expect(spend.asking()).toBe("Choose Pyromancer? Spellwarden is gone for good.");
      spend.answer(false);
      expect(sent).toEqual([]);
      expect(spend.asking()).toBeUndefined();
    });

    it("should drop the ask on a click on another node, or as the tree closes", () => {
      const { sent, spend } = spending();
      const view = treeView(mage(ready, 2, 20));
      spend.press(nodeIn(view, "mage.t6a"));
      spend.press(nodeIn(view, "mage.t5a"));
      expect(spend.asking()).toBeUndefined();
      spend.press(nodeIn(view, "mage.t6a"));
      spend.clear();
      spend.answer(true);
      expect(sent).toEqual([["mage.t5a", 1]]);
    });
  });

  // §Change: Tree v2 V27 (I-8RZ51-17): every spend that locks a side asks once.
  describe("the first node of a side, which locks the other for good", () => {
    const toFork = held("mage", ["r1", "r2"]);

    it("should ask once on the upper fork's first node, naming the other side's kicker, and send it on yes", () => {
      const { sent, spend } = spending();
      const view = treeView(mage(toFork));
      spend.press(nodeIn(view, "mage.ua1"));
      expect(sent).toEqual([]);
      expect(spend.asking()).toBe("Take Haste? Deep Well's side is gone for good.");
      spend.answer(true);
      expect(sent).toEqual([["mage.ua1", 1]]);
    });

    it("should not ask on a side this character has already taken, nor on the trunk", () => {
      const { sent, spend } = spending();
      const view = treeView(mage(held("mage", ["r1", "r2", "ua1"])));
      spend.press(nodeIn(view, "mage.t2a"));
      spend.press(nodeIn(view, "mage.m1"));
      expect(spend.asking()).toBeUndefined();
      expect(sent).toEqual([
        ["mage.t2a", 1],
        ["mage.m1", 1],
      ]);
    });
  });
});

// FS-8RZ51 §Change: A reset at the Confessor, U36: a reset arrives as one state with every rank, the
// tier-3 ability and the specialization gone and every point back; the tree reads that state alone.
describe("the passive tree after a reset at the Confessor (FS-8RZ51 §Change: A reset at the Confessor, U36)", () => {
  /** A Guardian at level 20: the path to the specializations, a kicker at max, the ability and the pick held. */
  const before: TreeSource = {
    class: "warrior",
    level: 20,
    passive_ranks: { ...held("warrior", TO_M4), "warrior.t2a": 3, "warrior.t6a": 1 },
    passive_points: 0,
    specialization: "guardian",
  };
  /** The next state: no ranks, the 13 points spent all back, no specialization. */
  const after: TreeSource = { class: "warrior", level: 20, passive_ranks: {}, passive_points: 13 };

  it("should hold no node, lock no side and light no link in the state after", () => {
    const was = treeView(before);
    expect(was.nodes.filter((n) => n.state === "held" || n.state === "max").length).toBeGreaterThan(0);
    expect(was.nodes.some((n) => n.state === "locked")).toBe(true);

    const view = treeView(after);
    expect(view.nodes.every((n) => n.rank === 0)).toBe(true);
    expect(view.nodes.filter((n) => n.state === "held" || n.state === "max" || n.state === "locked")).toEqual([]);
    expect(view.links.filter((l) => l.lit || l.dim)).toEqual([]);
  });

  it("should count every point unspent after the reset", () => {
    expect(treeView(before).points).toBe(0);
    expect(treeView(after).points).toBe(13);
  });

  it("should open the root to a spend and close the ability and both specializations again", () => {
    const view = treeView(after);
    const state = (id: string) => view.nodes.find((n) => n.id === id)!;
    expect(state("warrior.r1")).toMatchObject({ state: "available", spendable: true });
    for (const id of ["warrior.t3", "warrior.t6a", "warrior.t6b"]) expect(state(id)).toMatchObject({ state: "closed", spendable: false });
  });

  it("should read an absent ranks map as the same empty tree", () => {
    const { passive_ranks: _gone, ...absent } = after;
    expect(treeView(absent)).toEqual(treeView(after));
  });
});
