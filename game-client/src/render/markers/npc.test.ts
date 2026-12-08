import { describe, expect, it } from "vitest";
import type { NPCState } from "@/types/gameState";
import { isFunctionNPC } from "./npc";

describe("isFunctionNPC (FS-MRZH7 req 1)", () => {
  it.each([
    ["delve", true],
    ["storekeeper", true],
    // a function this client has no offer for yet is still someone to deal with
    ["questgiver", true],
    ["", false],
  ])("should mark function %j: %s", (fn, want) => {
    expect(isFunctionNPC({ function: fn as NPCState["function"] })).toBe(want);
  });
});
