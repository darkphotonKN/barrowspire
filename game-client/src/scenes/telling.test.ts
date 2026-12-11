import { describe, expect, it, vi } from "vitest";
import type { ShownDialogue } from "@/ui/uiBridge";
import { DialogueCard, telling, type Dialogue } from "./telling";

// FS-6J5F3 §B R15, R16: one telling, the Elder's way, and the card it rides, shared by the town and the
// fields. The town's tests pin it through the town; these pin it at its own seam, world-free.

const LINES = { role: "Hermit", passages: ["First.", "Second.", "Third."] };

function card() {
  const shown: (ShownDialogue | null)[] = [];
  const played: string[] = [];
  const port = {
    ui: () => ({
      showDialogue: (d: ShownDialogue) => void shown.push(d),
      closeDialogue: () => void shown.push(null),
      play: (effect: string) => void played.push(effect),
    }),
    bodyOf: (id: string) => (id === "e1" ? { texture: { key: "folk" }, frame: { name: 3 } } : undefined),
    pending: () => ({}),
    dropKeys: vi.fn(),
    closed: vi.fn(),
    began: vi.fn(),
    ended: vi.fn(),
  };
  return { card: new DialogueCard<unknown, object>({}, port as never), shown, played, port };
}

describe("telling (FS-6J5F3 R15)", () => {
  it("should tell a passage at a time: Go on turns the page, the last offers only Farewell", () => {
    const first = telling(LINES);
    expect(first.role).toBe("Hermit");
    expect(first.line).toBe("First.");
    expect(first.choices.map((c) => c.id)).toEqual(["on", "farewell"]);
    const second = first.choices[0].next!({});
    expect(second.line).toBe("Second.");
    const last = second.choices[0].next!({});
    expect(last.line).toBe("Third.");
    expect(last.choices.map((c) => c.id)).toEqual(["farewell"]);
  });
});

describe("DialogueCard (FS-6J5F3 R15, R16; FS-TQZ5J A2 R29–R31)", () => {
  it("should show a talk with the speaker's bust and role, and turn its page on Go on", () => {
    const { card: c, shown } = card();
    c.talk({ name: "Old Mosswick", entityId: "e1" }, telling(LINES));

    expect(shown[0]).toMatchObject({
      speaker: { name: "Old Mosswick", role: "Hermit", portrait: { texture: "folk", frame: 3 } },
      text: "First.",
    });
    expect(shown[0]?.options.map((o) => o.id)).toEqual(["on", "farewell"]);

    c.pick("on");
    expect(shown.slice(1).map((d) => d?.text ?? null)).toEqual([null, "Second."]);
    expect(c.open?.who.name).toBe("Old Mosswick");
  });

  it("should close on Farewell and on a dismiss, the world's keys spent and its close heard each time", () => {
    const { card: c, shown, port } = card();
    c.talk({ name: "Old Mosswick" }, telling(LINES));
    c.pick("farewell");
    expect(c.open).toBeUndefined();
    expect(shown.at(-1)).toBeNull();

    c.talk({ name: "Old Mosswick" }, telling(LINES));
    c.dismiss();
    expect(c.open).toBeUndefined();
    expect(port.dropKeys).toHaveBeenCalledTimes(2);
    expect(port.closed).toHaveBeenCalledTimes(2);

    // nothing open: nothing sent
    const before = shown.length;
    c.close();
    expect(shown).toHaveLength(before);
  });

  // the review of I-6J5F3-2 (finding 4): the open dialogue is the card's own; standing none is its close
  it("should take the card down, its close heard, when none is stood as the open dialogue", () => {
    const { card: c, shown, port } = card();
    c.talk({ name: "Old Mosswick" }, telling(LINES));
    const open = c.open!;

    c.stand(undefined);
    expect(c.open).toBeUndefined();
    expect(shown.at(-1)).toBeNull();
    expect(port.closed).toHaveBeenCalledTimes(1);

    // a dialogue already cut stood again as the open one, without a second showing
    const before = shown.length;
    c.stand(open);
    expect(c.open).toBe(open);
    expect(shown).toHaveLength(before);
  });

  // FS-S7HGK R22: the notice board's done row only tells
  it("should show a faint choice as one that cannot be picked, and do nothing when it is picked", () => {
    const { card: c, shown, port } = card();
    const act = vi.fn();
    c.talk(
      { name: "Notice Board" },
      {
        line: "New notices are pinned at dawn.",
        choices: [
          { id: "done", label: "Wolves at the Fold (done)", register: "faint", act },
          { id: "leave", label: "Leave", register: "cancel" },
        ],
      },
    );
    expect(shown[0]?.options[0]).toMatchObject({ register: "faint", enabled: false });
    const before = shown.length;

    c.pick("done");

    expect(act).not.toHaveBeenCalled();
    expect(c.open).toBeDefined();
    expect(shown).toHaveLength(before);
    expect(port.closed).not.toHaveBeenCalled();
  });

  // FS-S7HGK §Change X22, the owner's tabs (2026-12-12): a tab is shown as plain data and picked as a page turn
  it("should show a dialogue's tabs, turn to a tab not shown when it is picked, and do nothing for the one shown", () => {
    const { card: c, shown, port } = card();
    const page = (chosen: "daily" | "weekly"): Dialogue => ({
      line: "New notices are pinned at dawn.",
      choices: [{ id: "leave", label: "Leave", register: "cancel" }],
      tabs: [
        { id: "tab-daily", label: "Daily", chosen: chosen === "daily", next: () => page("daily") },
        { id: "tab-weekly", label: "Weekly", mark: "!", chosen: chosen === "weekly", next: () => page("weekly") },
      ],
    });
    c.talk({ name: "Notice Board", entityId: "board" }, page("daily"));
    expect(shown[0]?.tabs).toEqual([
      { id: "tab-daily", label: "Daily", chosen: true },
      { id: "tab-weekly", label: "Weekly", mark: "!", chosen: false },
    ]);

    let before = shown.length;
    c.pick("tab-daily");
    expect(shown).toHaveLength(before);
    expect(port.closed).not.toHaveBeenCalled();

    c.pick("tab-weekly");
    expect(shown.at(-1)?.tabs?.map((t) => t.chosen)).toEqual([false, true]);
    // the same conversation: a turned page, not a close
    expect(port.ended).not.toHaveBeenCalled();
    expect(c.open?.who.name).toBe("Notice Board");

    before = shown.length;
    c.talk({ name: "Old Mosswick" }, telling(LINES));
    expect(shown[before]?.tabs).toBeUndefined();
  });
});

// FS-29KSH § Change: A resident stops while a player talks to them, R48: the world hears a conversation
// with a figure begin once as a card opens on them and end once as it closes, whichever way it closes; a
// turned page, a choice that keeps the card up and a redraw are the same conversation.
describe("DialogueCard's conversation (FS-29KSH § Change: A resident stops while a player talks to them, R48)", () => {
  const HERMIT = { name: "Old Mosswick", entityId: "e1" };

  it("should begin once as a card opens on a figure, and end once on Farewell, past every turned page", () => {
    const { card: c, port } = card();
    c.talk(HERMIT, telling(LINES));
    expect(port.began.mock.calls).toEqual([["e1"]]);

    c.pick("on");
    c.pick("on");
    expect(port.began).toHaveBeenCalledTimes(1);
    expect(port.ended).not.toHaveBeenCalled();

    c.pick("farewell");
    expect(port.ended.mock.calls).toEqual([["e1"]]);
    expect(port.began).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a dismiss (Esc)", (c: DialogueCard<unknown, object>) => c.dismiss()],
    ["a close", (c: DialogueCard<unknown, object>) => c.close()],
    ["none stood as the open dialogue", (c: DialogueCard<unknown, object>) => c.stand(undefined)],
    [
      "a choice acted on",
      (c: DialogueCard<unknown, object>) => {
        c.show(HERMIT, { line: "Well?", choices: [{ id: "do", label: "Do", register: "actionable", act: () => {} }] });
        c.pick("do");
      },
    ],
  ])("should end once on %s, and a second close ends nothing more", (_how, closeIt) => {
    const { card: c, port } = card();
    c.talk(HERMIT, telling(LINES));

    closeIt(c);
    c.close();
    c.dismiss();

    expect(port.ended.mock.calls).toEqual([["e1"]]);
  });

  it("should keep the conversation over a choice that stays up, a redraw and the dialogue stood again", () => {
    const { card: c, port } = card();
    c.show(HERMIT, { line: "Wait.", choices: [{ id: "wait", label: "Wait", register: "actionable", stays: true }] });
    c.pick("wait");
    c.send();
    c.stand(c.open);
    c.show(HERMIT, telling(LINES));

    expect(port.began).toHaveBeenCalledTimes(1);
    expect(port.ended).not.toHaveBeenCalled();
  });

  it("should end one conversation and begin the next when a card opens on someone else over it", () => {
    const { card: c, port } = card();
    c.talk(HERMIT, telling(LINES));
    c.talk({ name: "Wren", entityId: "e2" }, telling(LINES));

    expect(port.ended.mock.calls).toEqual([["e1"]]);
    expect(port.began.mock.calls).toEqual([["e1"], ["e2"]]);
  });

  it("should neither begin nor end for a card on no figure, the Spire's door", () => {
    const { card: c, port } = card();
    c.talk({ name: "The Spire", door: true }, telling(LINES));
    c.close();

    expect(port.began).not.toHaveBeenCalled();
    expect(port.ended).not.toHaveBeenCalled();
  });
});
