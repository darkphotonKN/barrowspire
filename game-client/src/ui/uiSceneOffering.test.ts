import { describe, expect, it } from "vitest";
import type { ShownPick } from "./offering";
import type { UiRequest, WorldReport } from "./uiBridge";
import { UiPickSlot, type PickPiece, type PickWiring } from "./uiSceneOffering";

const shown = (): ShownPick => ({
  altarId: "transfer-1",
  rows: [
    {
      item: "ring-1",
      icon: "icon_ring_t1",
      look: { scale: 1 },
      name: "Bone Ring",
      rarity: "epic",
      tip: { item_id: "def-ring", entity_id: "ring-1", name: "Bone Ring", quantity: 1, unsafe: true },
    },
  ],
});

const report = (world: "run" | "hub") => ({ world }) as WorldReport;

/** The slot on a recording bridge, and the panels it built. */
function onSlot() {
  const asked: UiRequest[] = [];
  const played: string[] = [];
  const bridge = {
    request: (request: UiRequest) => void asked.push(request),
    act: (run: () => void) => run(),
    play: (effect: string) => void played.push(effect),
  };
  type Piece = PickPiece & { sets: ShownPick[]; destroyed: boolean };
  const pieces: Piece[] = [];
  const wirings: PickWiring[] = [];
  const slot = new UiPickSlot(bridge as never, (wiring) => {
    wirings.push(wiring);
    const piece: Piece = {
      sets: [],
      destroyed: false,
      set: (pick) => void piece.sets.push(pick),
      relayout: () => {},
      destroy: () => void (piece.destroyed = true),
    };
    pieces.push(piece);
    return piece;
  });
  return { slot, asked, played, pieces, wirings };
}

// FS-544VP §E R29 (I-544VP-7)
describe("UiPickSlot: the pick on the UI scene (FS-544VP §E R29)", () => {
  it("should build the panel on the run's first show, draw each show after on it, and take it down on the run's close", () => {
    const { slot, pieces } = onSlot();
    slot.world(report("run"));
    slot.hear({ kind: "show", pick: shown() });
    slot.hear({ kind: "show", pick: shown() });
    expect(pieces).toHaveLength(1);
    expect(pieces[0].sets).toHaveLength(2);
    expect(slot.isOpen()).toBe(true);
    slot.hear({ kind: "close" });
    expect(pieces[0].destroyed).toBe(true);
    expect(slot.isOpen()).toBe(false);
  });

  it("should ask the run to send the item on Send, and to close on its × or Esc, each with its sound", () => {
    const { slot, asked, played, wirings } = onSlot();
    slot.world(report("run"));
    slot.hear({ kind: "show", pick: shown() });
    wirings[0].send("ring-1");
    slot.close();
    expect(asked).toEqual([
      { kind: "send", item: "ring-1" },
      { kind: "close", window: "pick" },
    ]);
    expect(played).toEqual(["menu_click", "dialog_cancel"]);
  });

  it("should draw nothing outside the run, and go as the run leaves", () => {
    const { slot, pieces, asked } = onSlot();
    slot.world(report("hub"));
    slot.hear({ kind: "show", pick: shown() });
    expect(pieces).toHaveLength(0);
    slot.close();
    expect(asked).toEqual([]);
    slot.world(report("run"));
    slot.hear({ kind: "show", pick: shown() });
    slot.world(null);
    expect(pieces[0].destroyed).toBe(true);
  });
});
