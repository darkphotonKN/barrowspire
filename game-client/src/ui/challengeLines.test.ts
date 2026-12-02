import { describe, expect, it } from "vitest";
import { ChallengeWatch } from "./challengeLines";

// FS-9TR4A §F R41 (I-9TR4A-5): the challenge rooms' events off the state, a first broadcast the baseline;
// a key taken is a hope lore line (FS-310T5 §A R4, R6)

const KEY_LINE = { text: "A small iron key. Some lock on this floor wants it.", tone: "hope" };

describe("ChallengeWatch: the reliquary key taken (FS-9TR4A R41)", () => {
  it("should say the key line once when reliquary_key_carried turns true, and not again while it holds", () => {
    const watch = new ChallengeWatch();
    watch.see({ floor: 2 });
    expect(watch.see({ floor: 2, reliquary_key_carried: true })).toEqual([KEY_LINE]);
    expect(watch.see({ floor: 2, reliquary_key_carried: true })).toEqual([]);
  });

  it("should say nothing of a key already carried on a first broadcast, a new floor's, or after a reset", () => {
    const watch = new ChallengeWatch();
    expect(watch.see({ floor: 2, reliquary_key_carried: true })).toEqual([]);
    watch.see({ floor: 2 });
    expect(watch.see({ floor: 3, reliquary_key_carried: true })).toEqual([]);
    watch.reset();
    expect(watch.see({ floor: 3, reliquary_key_carried: true })).toEqual([]);
  });
});
