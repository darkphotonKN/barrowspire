import { describe, expect, it, vi } from "vitest";
import { lootRefusalCopy } from "@/scenes/fieldRefusals";
import { CONTAINER_GUARDED } from "./floor";
import { ENCOUNTER_REPLY_REASONS, encounterReplyNotice } from "./encounterLines";
import { burnHeard, loreForEvent, loreForFall, loreForPick, loreForReply, newlyEscaped, shutWalls, turnedOn, wallShifted } from "./loreCopy";
import { SHRINE_LINES, SealReplies } from "./sealLines";
import { fieldLoreOf } from "./fieldLore";

// the field's refusal words, real unless a test takes them away
vi.mock("@/scenes/fieldRefusals", async (actual) => {
  const real = await actual<typeof import("@/scenes/fieldRefusals")>();
  return { ...real, lootRefusalCopy: vi.fn(real.lootRefusalCopy) };
});

// FS-XWHZP §D R16-R18, §F R25. I-XWHZP-2: what the world says inside the Spire, keyed on the event
// or the reply's reason, in the client's own words.

describe("loreForReply (FS-XWHZP R16-R18)", () => {
  const gather = (missing?: number) => ({
    success: false,
    message: "the party has not gathered at the stairs",
    reason: "party_not_gathered",
    missing,
  });

  it("should write the stair's wait in the lore voice from `missing`, never the server's words (FS-F6F88 req 31)", () => {
    expect(loreForReply(gather(2))).toEqual({
      text: "The stair waits. 2 of your party are not yet with you.",
      tone: "lore",
    });
    expect(loreForReply(gather(1))?.text).toBe("The stair waits. 1 of your party is not yet with you.");
  });

  it("should still turn the party back when the count is missing or nonsense", () => {
    for (const missing of [undefined, 0, -1])
      expect(loreForReply(gather(missing))).toEqual({ text: "The stair waits for the whole party.", tone: "lore" });
  });

  it("should say a guarded chest will not open, and give no reason why (FS-KE075 §J R60)", () => {
    const line = loreForReply({ success: false, message: "its guards still stand", reason: CONTAINER_GUARDED });
    expect(line).toEqual({ text: "It will not open.", tone: "lore" });
    expect(line?.text).not.toMatch(/guard|monster|lock|kill/i);
  });

  it("should give a reserved pile the field's words for the same reason", () => {
    expect(loreForReply({ success: false, message: "that loot is reserved for its killer", reason: "loot_reserved" })).toEqual({
      text: lootRefusalCopy("loot_reserved"),
      tone: "lore",
    });
  });

  it("should say nothing for a reserved pile when the field has no words for it, never an empty line", () => {
    vi.mocked(lootRefusalCopy).mockReturnValueOnce(undefined);
    expect(loreForReply({ success: false, message: "that loot is reserved for its killer", reason: "loot_reserved" })).toBeNull();
  });

  it("should write FS-3103M's tome and altar lines, as amended (R25)", () => {
    expect(loreForReply({ success: true, message: "", reason: "tome_taken" })).toEqual({
      text: "Wonder if I can burn it.",
      tone: "lore",
    });
    expect(loreForReply({ success: false, message: "no tome", reason: "altar_without_tome" })).toEqual({
      text: "A tome was burned here once, they say, to insult a demon.",
      tone: "lore",
    });
  });

  it("should say nothing for a burned altar, whatever the server wrote (R16)", () => {
    expect(loreForReply({ success: false, message: "the altar is burned", reason: "altar_burned" })).toBeNull();
  });

  // FS-5FZ4J §G R43, §I R49 (I-5FZ4J-11): a spent hallowed altar is refused quietly
  it("should say nothing for a hallowed altar already prayed at, whatever the server wrote", () => {
    expect(loreForReply({ success: false, message: "the altar has been prayed at", reason: "altar_prayed" })).toBeNull();
  });

  // FS-0CQS4 §G R43 (I-0CQS4-8): a wall clue read says its target's line, never the server's words
  it("should say a wall clue's line for its `wall_clue` reply", () => {
    const read = { success: true, message: "a scratch", reason: "wall_clue", target: "hidden_cache", toward: { x: -0.71, y: -0.71 } };
    expect(loreForReply(read)).toEqual({ text: "A crude mark points north. A loose stone, perhaps.", tone: "lore" });
  });

  it("should keep the server's words, as lore, for a reply with no reason it knows (R17)", () => {
    expect(loreForReply({ success: false, message: "too far away to interact" })).toEqual({
      text: "too far away to interact",
      tone: "lore",
    });
    expect(loreForReply({ success: false, message: "escape door is locked", reason: "unknown_reason" })).toEqual({
      text: "escape door is locked",
      tone: "lore",
    });
    expect(loreForReply({ success: true, message: "The door gives way." })).toEqual({
      text: "The door gives way.",
      tone: "lore",
    });
  });

  it("should say nothing for the empty frame that follows a reply (R18)", () => {
    expect(loreForReply({ success: false, message: "" })).toBeNull();
    expect(loreForReply({ success: true, message: "" })).toBeNull();
  });

  // FS-310T5 §A R1-R3, R6 (I-310T5-3): the seal's and the cage's replies are the world's, one line each
  describe("the Spire's objects (FS-310T5 §A)", () => {
    const sealed = { kind: "chasm", stage: 1, stages: 1, broken: false };

    it("should say a sealed stair by the seal's kind, and a portcullis and a wrong lever, as lore lines, never the server's words", () => {
      expect(loreForReply({ success: false, message: "the stairs are sealed", reason: "stairs_sealed" }, { seal: sealed })).toEqual({
        text: "The seal holds. The Chasm bars the way.",
        tone: "lore",
      });
      expect(loreForReply({ success: false, message: "shut", reason: "portcullis_shut" })).toEqual({
        text: "The portcullis will not lift by hand. A winch, somewhere.",
        tone: "lore",
      });
      expect(loreForReply({ success: false, message: "out of turn", reason: "lever_wrong" })?.text).toBe("Wrong. The levers spring back.");
    });

    it("should turn the shrine's line through the run's seal replies", () => {
      const sealReplies = new SealReplies();
      const shrine = { success: true, message: "", reason: "shrine" };
      const said = [0, 1].map(() => loreForReply(shrine, { sealReplies }));
      expect(said).toEqual([
        { text: SHRINE_LINES[0], tone: "lore" },
        { text: SHRINE_LINES[1], tone: "lore" },
      ]);
    });

    it.each(ENCOUNTER_REPLY_REASONS)("should say the cage's %s in the client's words, a lore line (R2)", (reason) => {
      const reply = { success: false, message: "server words", reason };
      expect(loreForReply(reply)).toEqual({ text: encounterReplyNotice(reply)?.text, tone: "lore" });
    });

    it.each(["lever_down", "door_open", "altar_prayed", "altar_burned"])("should say nothing for %s, whatever the server wrote (R3)", (reason) => {
      expect(loreForReply({ success: false, message: "server words", reason }, { seal: sealed })).toBeNull();
    });

    // FS-310T5 §A R6, charter default A5 (I-310T5-4): the locked door and the out-of-reach press in
    // the barrow's words; the server's text never reaches the screen
    it.each([
      ["door_locked", "escape door is locked", "The door will not give. Its lock holds fast."],
      ["too_far", "too far away to interact", "Out of reach. Come closer."],
    ])("should say %s in the client's words, a lore line, never the server's (R6)", (reason, message, text) => {
      expect(loreForReply({ success: false, message, reason })).toEqual({ text, tone: "lore" });
    });
  });

  // FS-6J5F3 §A R5, R8: a field's lore object read says its key's line from the field's table
  it("should say a lore object's line by its key, and a key it does not know as weathered", () => {
    const read = (key?: string) => loreForReply({ success: true, message: "", reason: "lore_object", key });
    expect(read("meadows_shepherd_grave")).toEqual(fieldLoreOf("meadows_shepherd_grave").line);
    expect(read("some_new_key")).toEqual({ text: "Weathered past reading.", tone: "lore" });
    expect(read()).toEqual({ text: "Weathered past reading.", tone: "lore" });
  });

  // FS-544VP §E R31 (I-544VP-7): the Altar of Transferring Light's refusals, in the client's words
  describe("the Altar of Transferring Light (FS-544VP §E R31)", () => {
    it.each([
      ["already_sent", "the light has carried something of yours already", "The light has carried something of yours already."],
      ["not_sendable", "the light will not carry that", "The light will not carry that."],
    ])("should say %s as a lore line in the client's words", (reason, message, text) => {
      expect(loreForReply({ success: false, message, reason })).toEqual({ text, tone: "lore" });
    });
  });
});

// FS-544VP §E R28, R31 (I-544VP-7): E on the altar that opens no pick says why
describe("loreForPick (FS-544VP §E R28, R31)", () => {
  it("should say a spent sending in the already_sent reply's words, and the client's own nothing_to_send", () => {
    expect(loreForPick("already_sent")).toEqual(loreForReply({ success: false, message: "", reason: "already_sent" }));
    expect(loreForPick("nothing_to_send")).toEqual({ text: "The light carries only what this barrow gave you.", tone: "lore" });
  });
});

describe("loreForFall (FS-XWHZP R16; FS-9K8EZ req 4)", () => {
  it("should pass the server's words as lore", () => {
    expect(loreForFall("You are already out of the delve.")).toEqual({
      text: "You are already out of the delve.",
      tone: "lore",
    });
  });

  it("should say the barrow will not take you yet when the server said nothing", () => {
    expect(loreForFall(undefined)).toEqual({ text: "The barrow will not take you yet.", tone: "lore" });
    expect(loreForFall("")).toEqual({ text: "The barrow will not take you yet.", tone: "lore" });
  });
});

describe("loreForEvent (FS-XWHZP R16)", () => {
  // FS-36KZS §A R7, §F R36 (I-36KZS-5): the pull wakes the run's one hidden door, wherever it stands
  it("should wake a way out far off in hope, the same line for the switch and the server's one-shot (R14)", () => {
    const line = { text: "Far off, stone grinds on stone. A way out has woken.", tone: "hope" };
    expect(loreForEvent({ kind: "switch_thrown" })).toEqual(line);
    expect(loreForEvent({ kind: "exit_door_unlocked" })).toEqual(line);
  });

  it("should open the way out in hope", () => {
    expect(loreForEvent({ kind: "door_opened" })).toEqual({ text: "The way out stands open.", tone: "hope" });
  });

  it("should open the fallen top boss's way out in hope (FS-R82P4 §E R21)", () => {
    expect(loreForEvent({ kind: "way_out_opened" })).toEqual({ text: "It falls. A way out opens where it lay.", tone: "hope" });
  });

  it("should walk a player out of the dark by name, and the player themself as you", () => {
    expect(loreForEvent({ kind: "escaped", name: "Wenna", self: false })).toEqual({
      text: "Wenna walks out of the dark.",
      tone: "hope",
    });
    expect(loreForEvent({ kind: "escaped", name: "Aldric", self: true })).toEqual({
      text: "You walk out of the dark.",
      tone: "hope",
    });
  });

  it("should shift the balance of magick as a lore line when a mystery wall opens (FS-36KZS §F R35)", () => {
    expect(loreForEvent({ kind: "wall_shifted" })).toEqual({ text: "You have shifted the balance of magick in the air.", tone: "lore" });
  });

  it("should take a sent find home in hope (FS-544VP §E R31)", () => {
    expect(loreForEvent({ kind: "sent_home" })).toEqual({ text: "The light takes it home. It waits in your stash.", tone: "hope" });
  });

  it("should hear the burn from hell in dread (FS-3103M R26, as amended)", () => {
    expect(loreForEvent({ kind: "burn_heard" })).toEqual({ text: "You hear a sound from hell", tone: "dread" });
  });

  it("should hear a mummy-king call its court in dread (FS-RSRDG §E R36)", () => {
    expect(loreForEvent({ kind: "court_called" })).toEqual({ text: "The king cries out, and its court stirs.", tone: "dread" });
  });
});

// FS-XWHZP §E R22-R24. I-XWHZP-3: broadcast lines fire on a transition only; the first broadcast
// is the baseline.

describe("turnedOn (FS-XWHZP R22, R23)", () => {
  it("should see a flag turn on between two broadcasts", () => {
    expect(turnedOn(false, true)).toBe(true);
  });

  it("should take the first broadcast as the baseline, whatever it says", () => {
    expect(turnedOn(undefined, true)).toBe(false);
    expect(turnedOn(undefined, false)).toBe(false);
  });

  it("should see nothing while a flag stays, or when it turns off", () => {
    expect(turnedOn(true, true)).toBe(false);
    expect(turnedOn(false, false)).toBe(false);
    expect(turnedOn(true, false)).toBe(false);
  });
});

describe("burnHeard (FS-3103M R26 as amended by A1)", () => {
  it("should hear the burn on the altar's unburned-to-burned flip", () => {
    expect(burnHeard({ burned: false }, { burned: true })).toBe(true);
  });

  it("should take a first state as the baseline: a connect, a reconnect, a new floor", () => {
    expect(burnHeard(undefined, { burned: true })).toBe(false);
    expect(burnHeard(undefined, { burned: false })).toBe(false);
  });

  it("should hear nothing while the altar stays as it was, or with no altar on this state", () => {
    expect(burnHeard({ burned: true }, { burned: true })).toBe(false);
    expect(burnHeard({ burned: false }, { burned: false })).toBe(false);
    expect(burnHeard({ burned: false }, undefined)).toBe(false);
    expect(burnHeard(undefined, undefined)).toBe(false);
  });
});

// FS-36KZS §F R35 (I-36KZS-5): one line when a mystery wall the last broadcast listed shut is listed open
describe("wallShifted (FS-36KZS §F R35)", () => {
  const wall = (entity_id: string, open: boolean, kind = "mystery_wall") => ({ entity_id, kind, cells: [{ x: 1, y: 2 }], open });

  it("should see a mystery wall listed shut turn open, once", () => {
    const before = shutWalls([wall("w1", false)]);
    expect(wallShifted(before, [wall("w1", true)])).toBe(true);
    expect(wallShifted(shutWalls([wall("w1", true)]), [wall("w1", true)])).toBe(false);
  });

  it("should give one answer however many walls open together, and none while every wall stays shut", () => {
    const before = shutWalls([wall("w1", false), wall("w2", false)]);
    expect(wallShifted(before, [wall("w1", true), wall("w2", true)])).toBe(true);
    expect(wallShifted(before, [wall("w1", false), wall("w2", false)])).toBe(false);
  });

  it("should take a first state as the baseline, and a wall first sent open as no shift: a reconnect, a new floor", () => {
    expect(wallShifted(undefined, [wall("w1", true)])).toBe(false);
    expect(wallShifted(shutWalls([]), [wall("w1", true)])).toBe(false);
    expect(wallShifted(shutWalls(undefined), undefined)).toBe(false);
  });

  it("should count only a mystery wall: a secret door found open is the floor map's doorway", () => {
    expect(wallShifted(shutWalls([wall("d1", false, "secret_door")]), [wall("d1", true, "secret_door")])).toBe(false);
  });
});

describe("newlyEscaped (FS-XWHZP R23, R24)", () => {
  const out = (id: string, username: string, escape = true) => ({ id, username, escape });

  it("should seed every player already out on the first broadcast, and name none", () => {
    const seen = newlyEscaped(undefined, [out("me", "Aldric"), out("ally", "Wenna", false)]);
    expect(seen.escaped).toEqual([]);
    expect([...seen.said]).toEqual(["me"]);
  });

  it("should name each player who has escaped since, once", () => {
    const first = newlyEscaped(undefined, [out("me", "Aldric", false), out("ally", "Wenna", false)]);
    const second = newlyEscaped(first.said, [out("me", "Aldric", false), out("ally", "Wenna")]);
    expect(second.escaped).toEqual([{ id: "ally", name: "Wenna" }]);
    const third = newlyEscaped(second.said, [out("me", "Aldric"), out("ally", "Wenna")]);
    expect(third.escaped).toEqual([{ id: "me", name: "Aldric" }]);
  });

  it("should pass over a player with no id", () => {
    const first = newlyEscaped(undefined, []);
    expect(newlyEscaped(first.said, [out("", "Nobody")]).escaped).toEqual([]);
  });
});
