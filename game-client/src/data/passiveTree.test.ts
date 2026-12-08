import { describe, expect, it } from "vitest";
import { treeAbilityCopy } from "@/ui/abilityCopy";
import { PASSIVE_ICONS } from "@/ui/passiveIcons";
import { PASSIVE_COPY, PASSIVE_NODES, classNodes, nodeCopy, primaryAttributes, rankEffect, rankStats } from "./passiveTree";
import { SPECIALIZATIONS } from "./specializations";

// FS-8RZ51 R6, R39, R42 and §Change: Tree v2 (V1, V12, V13): the client reads the tree's structure and
// numbers from the server's golden and keeps only presentation, by node id; the two sides hold one id set.

describe("the passive tree's copy against the golden (FS-8RZ51 R6, R39)", () => {
  it("should hold a copy for every node the golden has, and none the golden lacks", () => {
    const golden = PASSIVE_NODES.map((n) => n.id).sort();
    const copy = Object.keys(PASSIVE_COPY).sort();
    expect(copy.filter((id) => !golden.includes(id))).toEqual([]);
    expect(golden.filter((id) => !copy.includes(id))).toEqual([]);
  });

  it("should give each kicker its R3 words, and no other kind any", () => {
    for (const node of PASSIVE_NODES) {
      expect(!!PASSIVE_COPY[node.id].kicker, node.id).toBe(node.kind === "kicker");
    }
  });

  it("should carry no filler, and none of the retired ids (V3)", () => {
    expect(PASSIVE_NODES.some((n) => (n.kind as string) === "filler")).toBe(false);
    for (const cls of ["warrior", "mage", "archer", "mercenary"])
      for (const slot of ["t1a", "t1b", "t4a", "t4b"]) expect(nodeCopy(`${cls}.${slot}`)).toBeUndefined();
  });

  it.each(["warrior", "mage", "archer", "mercenary"])("should give each of the %s's kickers and specializations a picture of its own (R40)", (cls) => {
    const own = PASSIVE_NODES.filter((n) => n.class === cls && (n.kind === "kicker" || n.kind === "specialization"));
    const icons = own.map((n) => PASSIVE_COPY[n.id].icon);
    expect(icons).toHaveLength(6);
    expect(new Set(icons).size).toBe(6);
    for (const icon of icons) expect(Object.hasOwn(PASSIVE_ICONS, icon!), `${icon}`).toBe(true);
  });

  it("should name each specialization node for its class's specialization, t6a side a (R31)", () => {
    for (const node of PASSIVE_NODES.filter((n) => n.kind === "specialization")) {
      const spec = PASSIVE_COPY[node.id].specialization!;
      expect(SPECIALIZATIONS[spec].class, node.id).toBe(node.class);
      expect(PASSIVE_COPY[node.id].name).toBe(SPECIALIZATIONS[spec].name);
    }
    expect(PASSIVE_COPY["warrior.t6a"].specialization).toBe("guardian");
    expect(PASSIVE_COPY["mercenary.t6b"].specialization).toBe("sellsword");
  });

  it("should name each ability node as the ability bar names its class's tree ability (FS-04EEA R50)", () => {
    for (const node of PASSIVE_NODES.filter((n) => n.kind === "ability")) expect(PASSIVE_COPY[node.id].name, node.id).toBe(treeAbilityCopy(node.class)?.name);
  });

  it("should have no copy for an id it does not know (R42)", () => {
    expect(nodeCopy("warrior.t9z")).toBeUndefined();
    expect(nodeCopy("toString")).toBeUndefined();
  });
});

describe("classNodes (FS-8RZ51 V1)", () => {
  it("should carry each node's links, level gate and side as the golden writes them", () => {
    const [m1, t3, t6b] = ["warrior.m1", "warrior.t3", "warrior.t6b"].map((id) => PASSIVE_NODES.find((n) => n.id === id)!);
    expect(m1.requires).toEqual(["warrior.ua1", "warrior.ub1"]);
    expect(m1.exclusive).toBeUndefined();
    expect(t3.minLevel).toBe(10);
    expect(t6b.exclusive).toEqual({ group: "spec", side: "b" });
    expect(classNodes("warrior")[0].requires).toEqual([]);
  });

  it("should have no nodes for a class the golden lacks", () => {
    expect(classNodes("necromancer")).toEqual([]);
  });
});

describe("primaryAttributes (FS-8RZ51 V14)", () => {
  it("should read none for a class the golden lacks, or a name off the object", () => {
    expect(primaryAttributes("necromancer")).toEqual([]);
    expect(primaryAttributes("toString")).toEqual([]);
  });
});

describe("rankEffect (FS-8RZ51 R37, R39)", () => {
  it("should spread Might over the class's attributes, each by the full amount, and keep any other stat whole (V14)", () => {
    const might = { stat: "primary_attribute", amount: 3, unit: "flat" };
    expect(rankStats(might, "mercenary")).toEqual([
      { stat: "strength", amount: 3, unit: "flat" },
      { stat: "agility", amount: 3, unit: "flat" },
    ]);
    expect(rankStats(might, "necromancer")).toEqual([might]);
    const hp = { stat: "max_hp", amount: 5, unit: "flat" };
    expect(rankStats(hp, "mercenary")).toEqual([hp]);
  });

  it("should write a stat it has no words for from its own name", () => {
    expect(rankEffect({ stat: "bone_dust", amount: 5, unit: "percent" })).toBe("+5% bone dust");
  });

  it("should have words for every stat the golden carries", () => {
    for (const node of PASSIVE_NODES) {
      if (!node.perRank) continue;
      expect(rankEffect(node.perRank, node.class), node.id).not.toContain("_");
    }
  });
});
