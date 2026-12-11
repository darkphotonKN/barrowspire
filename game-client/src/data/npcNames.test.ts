import { describe, expect, it } from "vitest";
import { NPC_NAMES, npcName } from "./npcNames";
import { QUESTS } from "./quests";

// FS-VHYYH §G R49: the quest log names a ready quest's turn-in NPC from every world, so the client keeps
// the names itself.

describe("npcName (FS-VHYYH R49)", () => {
  it("should name the Warden as the town sees him, the Elder", () => {
    expect(npcName("warden")).toBe("the Elder");
    expect(npcName("confessor")).toBe("the Confessor");
  });

  it("should name the notice board as the town sees it (FS-S7HGK R18)", () => {
    expect(npcName("notice_board")).toBe("the Notice Board");
  });

  it("should name every NPC a quest in the golden gives or is turned in to", () => {
    const named = QUESTS.flatMap((q) => [q.giver, q.turn_in]);
    for (const id of named) expect(NPC_NAMES[id], `${id} has no name`).toBeDefined();
  });

  // FS-S7HGK R21: a board quest's "Posted by" name is read from this table
  it("should name every NPC posting a board quest in the golden", () => {
    const posters = QUESTS.map((q) => q.poster).filter((id) => id !== "");
    expect(posters.length).toBeGreaterThan(0);
    for (const id of posters) expect(NPC_NAMES[id], `poster ${id} has no name`).toBeDefined();
  });

  it("should read an id it does not name in its own words, capitalised", () => {
    expect(npcName("old_ferryman")).toBe("Old Ferryman");
  });
});
