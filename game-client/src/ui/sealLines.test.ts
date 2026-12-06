import { describe, expect, it } from "vitest";
import type { SealState } from "@/types/gameState";
import { SHRINE_LINES, SealReplies, SealWatch, sealKindName, sealReplyLine } from "./sealLines";

const seal = (over: Partial<SealState> = {}): SealState => ({ kind: "lever_order", stage: 1, stages: 1, broken: false, ...over });

describe("the seal's names (FS-5FZ4J §J R53, CONTEXT.md Seal)", () => {
  it.each([
    ["lever_order", "Lever Order"],
    ["weighted_plates", "Weighted Plates"],
    ["hidden_key", "The Hidden Key"],
    ["chasm", "The Chasm"],
    ["braziers", "Braziers"],
    ["sunken_bell", "Sunken Bell"],
  ])("should name %s as %s", (kind, name) => expect(sealKindName(kind)).toBe(name));
});

// FS-310T5 §A R1, R4, R6: the seal's replies are lore lines, refusals and reads in the lore tone
describe("the seal's reply lines (FS-5FZ4J §I R49; FS-310T5 §A R6)", () => {
  it.each(["stairs_sealed", "gate_sealed"])("should say %s is barred by the seal's kind, a lore line", (reason) => {
    const reply = { success: false, message: "the stairs are sealed", reason };
    expect(sealReplyLine(reply, seal({ kind: "weighted_plates" }), 0)).toEqual({
      text: "The seal holds. Weighted Plates bars the way.",
      tone: "lore",
    });
  });

  it("should still say the seal holds with no seal in sight", () => {
    expect(sealReplyLine({ success: false, message: "", reason: "stairs_sealed" }, undefined, 0)).toEqual({
      text: "The seal holds. Nothing here will give.",
      tone: "lore",
    });
  });

  it("should say the levers spring back on a wrong pull", () => {
    expect(sealReplyLine({ success: false, message: "out of turn", reason: "lever_wrong" }, seal(), 0)).toEqual({
      text: "Wrong. The levers spring back.",
      tone: "lore",
    });
  });

  // FS-9TR4A §F R41 (I-9TR4A-6): a hand on a shut portcullis, any floor, sealed or not
  it("should say the portcullis will not lift by hand, with or without a seal", () => {
    const reply = { success: false, message: "the portcullis is shut", reason: "portcullis_shut" };
    const said = { text: "The portcullis will not lift by hand. A winch, somewhere.", tone: "lore" };
    expect(sealReplyLine(reply, undefined, 0)).toEqual(said);
    expect(sealReplyLine(reply, seal(), 0)).toEqual(said);
  });

  it("should read the mural's glyphs in order", () => {
    const reply = { success: true, message: "", reason: "mural", glyphs: ["crow", "serpent", "moon"] };
    expect(sealReplyLine(reply, seal(), 0)).toEqual({ text: "The mural shows: Crow, Serpent, Moon.", tone: "lore" });
  });

  it("should say one of three shrine lines, by the pick", () => {
    expect(SHRINE_LINES).toHaveLength(3);
    const said = [0, 1, 2, 3].map((n) => sealReplyLine({ success: true, message: "", reason: "shrine" }, undefined, n));
    expect(said.map((n) => n?.text)).toEqual([...SHRINE_LINES, SHRINE_LINES[0]]);
    expect(said.every((n) => n?.tone === "lore")).toBe(true);
    for (const line of SHRINE_LINES) expect(line).not.toMatch(/delver/i);
  });

  it("should say nothing at a lever already down or a secret door already open, nor for a reply that is not the seal's", () => {
    expect(sealReplyLine({ success: false, message: "", reason: "lever_down" }, seal(), 0)).toBeNull();
    expect(sealReplyLine({ success: false, message: "the door stands open", reason: "door_open" }, seal(), 0)).toBeNull();
    expect(sealReplyLine({ success: false, message: "too far", reason: "party_not_gathered" }, seal(), 0)).toBeNull();
    expect(sealReplyLine({ success: false, message: "too far" }, seal(), 0)).toBeNull();
  });
});

// the review's fix round 1: the shrine's turn is the lines', not the scene's
describe("SealReplies: the seal's reply lines in turn (FS-5FZ4J §J R53)", () => {
  it("should turn the shrine's line with each shrine read, and only with a shrine read", () => {
    const replies = new SealReplies();
    const shrine = { success: true, message: "", reason: "shrine" };
    const said = [
      replies.line(shrine, undefined),
      replies.line({ success: true, message: "", reason: "mural", glyphs: ["eye"] }, seal()),
      replies.line(shrine, undefined),
      replies.line({ success: false, message: "too far" }, seal()),
      replies.line(shrine, undefined),
      replies.line(shrine, undefined),
    ].map((n) => n?.text ?? null);
    expect(said).toEqual([SHRINE_LINES[0], "The mural shows: Eye.", SHRINE_LINES[1], null, SHRINE_LINES[2], SHRINE_LINES[0]]);
  });

  it("should name the seal's kind from the state handed in", () => {
    expect(new SealReplies().line({ success: false, message: "", reason: "gate_sealed" }, seal({ kind: "chasm" }))?.text).toBe(
      "The seal holds. The Chasm bars the way.",
    );
  });
});

describe("SealWatch: the seal's events off the state (FS-5FZ4J §I R48, §J R53)", () => {
  const watched = (...states: { floor?: number; seal?: SealState }[]) => {
    const watch = new SealWatch();
    return states.map((s) => watch.see(s).map((n) => `${n.tone}: ${n.text}`));
  };

  it("should say nothing on a return's first broadcast (a reconnect), however the seal stands", () => {
    expect(watched({ floor: 3, seal: seal({ broken: true, key_carried: true }) })).toEqual([[]]);
  });

  it("should name the seal on an arrival's first broadcast, floor 1 of a fresh run included, and nothing else of it", () => {
    const watch = new SealWatch();
    expect(watch.see({ floor: 1, seal: seal({ kind: "weighted_plates", key_carried: true }) }, true)).toEqual([
      { text: "The stairs are sealed: Weighted Plates.", tone: "lore" },
    ]);
    // the arrival is the baseline for what follows
    expect(watch.see({ floor: 1, seal: seal({ kind: "weighted_plates", key_carried: true }) })).toEqual([]);
  });

  it("should say nothing on an arrival onto a floor with no seal", () => {
    expect(new SealWatch().see({ floor: 1 }, true)).toEqual([]);
  });

  it("should name the seal on arriving on a sealed floor", () => {
    expect(watched({ floor: 2 }, { floor: 3, seal: seal({ kind: "hidden_key" }) })).toEqual([[], ["lore: The stairs are sealed: The Hidden Key."]]);
  });

  it("should say nothing arriving on a floor with no seal", () => {
    expect(watched({ floor: 2, seal: seal() }, { floor: 3 })).toEqual([[], []]);
  });

  // FS-2A6D8 §G R40 (I-2A6D8-4): a kept floor comes back as it stands, its seal broken before
  it("should say nothing coming back down to a floor whose seal was broken", () => {
    expect(watched({ floor: 3 }, { floor: 2, seal: seal({ broken: true }) })).toEqual([[], []]);
  });

  it("should say the first seal breaks when the stage rises, and the seal breaks when all are", () => {
    expect(
      watched(
        { floor: 8, seal: seal({ stages: 2 }) },
        { floor: 8, seal: seal({ kind: "braziers", stage: 2, stages: 2 }) },
        { floor: 8, seal: seal({ kind: "braziers", stage: 2, stages: 2, broken: true }) },
        { floor: 8, seal: seal({ kind: "braziers", stage: 2, stages: 2, broken: true }) },
      ),
    ).toEqual([[], ["hope: The first seal breaks. Another holds."], ["hope: The seal breaks."], []]);
  });

  it("should say the seal breaks, once, for a one-seal floor", () => {
    expect(watched({ floor: 4, seal: seal() }, { floor: 4, seal: seal({ broken: true }) })).toEqual([[], ["hope: The seal breaks."]]);
  });

  it("should say the key is taken when the party takes it", () => {
    expect(
      watched({ floor: 4, seal: seal({ kind: "hidden_key" }) }, { floor: 4, seal: seal({ kind: "hidden_key", key_carried: true }) }),
    ).toEqual([[], ["hope: The stair key. Now the gate."]]);
  });

  it("should say the braziers gutter out when the window ends unbroken, and not when it ends in the break", () => {
    const braziers = (over: Partial<SealState>) => ({ floor: 6, seal: seal({ kind: "braziers", ...over }) });
    expect(watched(braziers({ window_ends_in: 2 }), braziers({ window_ends_in: 1 }), braziers({}))).toEqual([
      [],
      [],
      ["lore: The braziers gutter out."],
    ]);
    expect(watched(braziers({ window_ends_in: 1 }), braziers({ broken: true }))).toEqual([[], ["hope: The seal breaks."]]);
  });

  it("should take a new floor as its own baseline: nothing of the last floor's seal carries", () => {
    expect(
      watched({ floor: 4, seal: seal({ kind: "hidden_key", key_carried: true }) }, { floor: 5, seal: seal({ kind: "chasm" }) }),
    ).toEqual([[], ["lore: The stairs are sealed: The Chasm."]]);
  });

  it("should forget the last state on reset: the next is a first broadcast", () => {
    const watch = new SealWatch();
    watch.see({ floor: 2 });
    watch.reset();
    expect(watch.see({ floor: 3, seal: seal() })).toEqual([]);
  });
});
