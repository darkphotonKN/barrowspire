import { describe, expect, it, vi } from "vitest";
import type { ShownDialogue } from "@/ui/uiBridge";
import { DialogueCard, telling } from "./telling";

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
  it("should show a talk with the speaker's bust and role, with dialog_open, and turn its page on Go on", () => {
    const { card: c, shown, played } = card();
    c.talk({ name: "Old Mosswick", entityId: "e1" }, telling(LINES));

    expect(played).toEqual(["dialog_open"]);
    expect(shown[0]).toEqual({
      speaker: { name: "Old Mosswick", role: "Hermit", portrait: { texture: "folk", frame: 3 } },
      text: "First.",
      options: [
        { id: "on", label: "Go on", register: "actionable", enabled: true },
        { id: "farewell", label: "Farewell", register: "cancel", enabled: true },
      ],
    });

    c.pick("on");
    expect(shown.slice(1).map((d) => d?.text ?? null)).toEqual([null, "Second."]);
    expect(c.open?.who.name).toBe("Old Mosswick");
    expect(played).toEqual(["dialog_open"]);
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
});
