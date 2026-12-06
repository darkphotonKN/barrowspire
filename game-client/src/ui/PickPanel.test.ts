import { describe, expect, it, vi } from "vitest";
import { ArtLibrary } from "@/render/art/library";
import { shippedManifest } from "@/render/art/artLoader.standin";
import { recordingStage } from "@/scenes/recordingStage.standin";
import { palette, toCss } from "@/utils/canvasPalette";
import { PickPanel } from "./PickPanel";
import { pickRows, type ShownPick } from "./offering";

const shown = (): ShownPick => ({
  altarId: "transfer-1",
  rows: pickRows([
    { item_id: "def-ring", entity_id: "ring-1", name: "Bone Ring", item_type: "ring", rarity: "runed", quantity: 1, unsafe: true },
    { item_id: "def-axe", entity_id: "axe-1", name: "Notched Axe", weapon_type: "axe", attack_power: 7, quantity: 1, unsafe: true },
  ]),
});

// FS-544VP §E R29 (I-544VP-7): the pick's one user flow on the canvas
describe("PickPanel: the pick drawn (FS-544VP §E R29)", () => {
  it("should title it the altar's name, say its line, name each row in its rarity colour, tip a row on hover, and send or close on release", () => {
    const stage = recordingStage();
    const art = new ArtLibrary(shippedManifest(), { warn: () => {} });
    const wiring = { send: vi.fn(), close: vi.fn() };
    const panel = new PickPanel({ add: stage.add } as never, () => art, wiring);
    panel.set(shown());
    const live = () => stage.made.filter((m) => !m.destroyed);
    const text = (words: string) => live().find((m) => m.kind === "text" && m.args[2] === words);

    expect(text("ALTAR OF TRANSFERRING LIGHT")).toBeDefined();
    expect(text("Send one find home. It leaves you now and waits in your stash.")).toBeDefined();
    expect((text("Bone Ring")!.args[3] as { color: string }).color).toBe(toCss(palette.rarity.epic));
    expect((text("Notched Axe")!.args[3] as { color: string }).color).toBe(toCss(palette.hudText));

    // the ground, then per row its tip's hover and its Send, then the ×
    const zones = live().filter((m) => m.kind === "zone");
    expect(zones).toHaveLength(6);
    zones[1].handlers.pointerover();
    expect(live().filter((m) => m.kind === "text" && m.args[2] === "Bone Ring")).toHaveLength(2);
    zones[1].handlers.pointerout();
    expect(live().filter((m) => m.kind === "text" && m.args[2] === "Bone Ring")).toHaveLength(1);
    zones[4].handlers.pointerup();
    zones[5].handlers.pointerup();
    expect(wiring.send).toHaveBeenCalledWith("axe-1");
    expect(wiring.close).toHaveBeenCalledTimes(1);
  });
});
