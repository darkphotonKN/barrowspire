import { describe, expect, it } from "vitest";
import { FIELD_RESIDENTS, SILENT_RESIDENT, fieldResident } from "./fieldResidents";

// FS-6J5F3 §B R14, R17, §E R33: a field resident's lines and facing, keyed by the exact name the
// server gives them.

describe("fieldResident (FS-6J5F3 R14, R17)", () => {
  it("should hold Old Mosswick's telling and facing, his passages the Meadows' (FS-X2F2H R82)", () => {
    const mosswick = fieldResident("Old Mosswick");
    expect(mosswick.lines.role).toBe("Hermit of the Meadows");
    expect(mosswick.lines.passages).toHaveLength(5);
    expect(mosswick.lines.passages[0]).toBe("You've the town on your boots. Sit if you like.\nI've the one stool, and I'm on it.");
    expect(mosswick.facing).toBe("s");
  });

  // FS-RSRDG §G R45, §H.3: the Sands' resident at the oasis, her six passages in order
  it("should hold Ishra's telling, her role and her six passages (FS-RSRDG §H.3)", () => {
    const ishra = fieldResident("Ishra");
    expect(ishra.lines.role).toBe("The lantern-bearer");
    expect(ishra.lines.passages).toEqual([
      "Sit, if you like. The shade is free. The water costs you a story.",
      "I keep the lamp lit so the dead know where the living are. They have long memories and short tempers.",
      "Three tombs. The Queen's lies west and shallow. The Scribe's lies east and goes down. The Nine lie south, deepest of all.",
      "The sarcophagi are not empty. They are patient. Walk soft past the closed ones.",
      "The kings call their dead when they bleed. Kill the king quick, or kill the court first.",
      "North is the Road and the cold country. South is only sand, and sand forgets everything.",
    ]);
  });

  it("should hold Mother Silt's six passages in R33's order, facing her hut's east door (FS-T1V3G §D R33)", () => {
    const silt = fieldResident("Mother Silt");
    expect(silt.lines.passages).toHaveLength(6);
    expect(silt.lines.passages[0]).toBe("Mind the planks, love. The water keeps\nwhat it takes, and it takes the careless first.");
    expect(silt.lines.passages[5]).toBe("Corran still poles the black water, they say.\nIf he hails you, don't answer. He takes no fares back.");
    expect(silt.facing).toBe("e");
  });

  // FS-W7RM2 §E R22: the Road's pilgrim at the waystation shrine, his six passages in order, facing the
  // main fork's roads north-east of him
  it("should hold Brother Wend's telling, his role and his six passages, facing the road (FS-W7RM2 §E R22)", () => {
    const wend = fieldResident("Brother Wend");
    expect(wend.lines.role).toBe("Pilgrim of the Wayside");
    expect(wend.lines.passages).toEqual([
      "Sit, if you like. The shrine asks nothing of you. That is why I keep it.",
      "I walked to the Spire once. Stood at its door three days. It never opened for me. They tell me that was a mercy.",
      "North, the road goes grey. There was a king up there. Now there is a castle, and something in it still keeping his oath.",
      "South is sand, and tombs older than the Spire. The dead in them sleep light. Walk softly, or not at all.",
      "The bandits? Caravan guards, most of them, once. Then the caravans stopped coming. A sword wants feeding.",
      "Keep to the road. It was laid by people who meant to arrive.",
    ]);
    expect(wend.facing).toBe("ne");
  });

  // FS-94CK3 OR12, §I R47, R48: the Barrens' Gatewarden's shade at the castle door, his six passages in order,
  // facing the castle-door path east of him, drawn at 70% alpha; every other resident's alpha unset
  it("should hold the Gatewarden's telling, his role and his six passages by clues, translucent (FS-94CK3 OR12, §I R47, R48)", () => {
    const warden = fieldResident("Gatewarden");
    expect(warden.lines.role).toBe("Shade of the gate");
    expect(warden.lines.passages).toEqual([
      "Halt. Name your... ah. Living. I forget there are still such things.\nForgive me. It has been quiet at the gate. Quiet a long while.",
      "Lord Corvane is up in the keep. He took me in off the road, a boy.\nI owe him everything. A good lord, the best of them. I owe him everything.",
      "No word has come down from the keep. Not today. Not for some days.\nHe is busy. A lord is always busy. He will send for me.",
      "The banners have gone pale. Varnhold has seen its best days, I think.\nWe keep the watch because we always kept the watch.",
      "He was ever proud, my lord. He will not see the house has grown old.\nIf someone bested him and sat him down, it might be a mercy. Good for him.",
      "Go up, if you mean to. Tell him the gate is kept. He likes to hear it.\nTell him his gatewarden sent you. He will know me. The gate is kept.",
    ]);
    // OR12: at most two lines each, no em dash, and nothing that says he knows his lord is dead
    for (const passage of warden.lines.passages) {
      expect(passage.split("\n").length, passage).toBeLessThanOrEqual(2);
      expect(passage, passage).not.toMatch(/\u2014|\bdead\b|\bdied\b|\bshut\b/i);
    }
    expect(warden.facing).toBe("e");
    expect(warden.alpha).toBe(0.7);
    for (const name of Object.keys(FIELD_RESIDENTS).filter((n) => n !== "Gatewarden")) {
      expect(fieldResident(name).alpha, name).toBeUndefined();
    }
    expect(fieldResident("Nobody Known").alpha).toBeUndefined();
  });

  it("should give a resident with no entry one passage, a nod and nothing said, facing the default way", () => {
    const stranger = fieldResident("Nobody Known");
    expect(stranger.lines).toBe(SILENT_RESIDENT);
    expect(stranger.lines.passages).toEqual(["They nod, and say nothing."]);
    expect(stranger.lines.role).toBeUndefined();
    expect(stranger.facing).toBe("se");
  });

  it("should key by exact name, never by a prototype's keys", () => {
    expect(fieldResident("old mosswick").lines).toBe(SILENT_RESIDENT);
    expect(fieldResident("toString").lines).toBe(SILENT_RESIDENT);
  });

  it("should hold one to six passages for every resident in the table", () => {
    for (const [name, entry] of Object.entries(FIELD_RESIDENTS)) {
      expect(entry.passages.length, name).toBeGreaterThanOrEqual(1);
      expect(entry.passages.length, name).toBeLessThanOrEqual(6);
    }
  });
});
