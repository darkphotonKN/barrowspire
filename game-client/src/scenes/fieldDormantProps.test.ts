import { describe, expect, it } from "vitest";
import type { SarcophagusClip } from "@/render/world/sarcophagus";
import type { DormantPropState } from "@/types/gameState";
import { FieldDormantProps } from "./fieldDormantProps";

// FS-THHST §G R30, FS-RSRDG §E R35: a field's dormant props drawn where the state places them, shut
// while occupied, the lid sliding aside once on the wake.

const prop = (id: string, occupied: boolean, x = 1300, y = 200, kind = "sarcophagus"): DormantPropState => ({
  entity_id: id,
  prop: kind,
  position: { x, y },
  occupied,
});

function props() {
  const placed: { prop: string; at: { x: number; y: number }; shown: SarcophagusClip[]; destroyed: boolean }[] = [];
  const layer = new FieldDormantProps({
    place: (kind, at) => {
      const drawn = { prop: kind, at, shown: [] as SarcophagusClip[], destroyed: false };
      placed.push(drawn);
      return { show: (clip) => void drawn.shown.push(clip), destroy: () => (drawn.destroyed = true) };
    },
  });
  return { layer, placed };
}

describe("FieldDormantProps (FS-THHST §G R30)", () => {
  it("should draw an occupied prop shut at its point, slide it open once on the wake, hold it open, and shut it on the re-arm", () => {
    const { layer, placed } = props();
    layer.sync([prop("sarc", true)]);
    expect(placed).toHaveLength(1);
    expect(placed[0]).toMatchObject({ prop: "sarcophagus", at: { x: 1300, y: 200 } });

    layer.sync([prop("sarc", true)]);
    layer.sync([prop("sarc", false)]);
    layer.sync([prop("sarc", false)]);
    layer.sync([prop("sarc", true)]);
    expect(placed).toHaveLength(1);
    expect(placed[0].shown).toEqual(["shut", "opening", "shut"]);
  });

  it("should drop a prop no longer sent (out of nearness), and draw it afresh when it comes back", () => {
    const { layer, placed } = props();
    layer.sync([prop("a", true), prop("b", false, 1500)]);
    layer.sync([prop("b", false, 1500)]);
    expect(placed[0].destroyed).toBe(true);
    expect(placed[1].destroyed).toBe(false);

    layer.sync([prop("a", false), prop("b", false, 1500)]);
    // first seen unoccupied: open, with no slide
    expect(placed).toHaveLength(3);
    expect(placed[2].shown).toEqual(["open"]);
  });

  it("should draw nothing for a state with none, and let go of everything as the visit ends", () => {
    const { layer, placed } = props();
    layer.sync([]);
    expect(placed).toEqual([]);

    layer.sync([prop("a", true)]);
    layer.release();
    expect(placed[0].destroyed).toBe(true);
    layer.sync([]);
    expect(placed).toHaveLength(1);
  });
});
