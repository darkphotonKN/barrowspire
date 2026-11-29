import { describe, it, expect } from "vitest";
import { WayOutSet, WAY_OUT_LOOK, WAY_OUT_TINT, wayOutLight, type WayOutLook } from "./wayOut";
import { interactablePool } from "./floorLights";
import { palette } from "@/utils/canvasPalette";

type Sprite = { destroyed: boolean; destroy(): void; at: { x: number; y: number }; look: WayOutLook };

function stageOf() {
  const sprites: Sprite[] = [];
  const set = new WayOutSet<Sprite>({
    add: (look, at) => {
      const s: Sprite = { destroyed: false, destroy: () => void (s.destroyed = true), at, look };
      sprites.push(s);
      return s;
    },
    stand: (sprite, at) => void (sprite.at = at),
  });
  return { set, sprites, live: () => sprites.filter((s) => !s.destroyed) };
}

const wayOut = (x = 400, y = 300, entity_id = "wo-1") => ({ way_out: { entity_id, position: { x, y } } });

describe("WayOutSet", () => {
  it("should draw the escape door's open frame, tinted pale, at the broadcast position", () => {
    const { set, live } = stageOf();
    set.sync(wayOut());
    expect(live().map((s) => [s.at, s.look])).toEqual([[{ x: 400, y: 300 }, WAY_OUT_LOOK]]);
    expect(WAY_OUT_LOOK).toMatchObject({ sheet: "escape_door_x", frame: "open", tint: WAY_OUT_TINT });
    expect(WAY_OUT_TINT).toBe(palette.wayOutTint);
  });

  it("should draw none for a state without it, and remove the drawn one when a later state drops it", () => {
    const { set, sprites, live } = stageOf();
    set.sync({});
    expect(sprites).toHaveLength(0);
    set.sync(wayOut());
    set.sync({});
    expect(live()).toHaveLength(0);
    expect([...set.placed()]).toHaveLength(0);
  });

  it("should keep the one sprite across states, moving it when its position changes", () => {
    const { set, sprites, live } = stageOf();
    set.sync(wayOut());
    set.sync(wayOut());
    set.sync(wayOut(480, 300));
    expect(sprites).toHaveLength(1);
    expect(live()[0].at).toEqual({ x: 480, y: 300 });
  });

  it("should draw a new one when the entity changes", () => {
    const { set, sprites, live } = stageOf();
    set.sync(wayOut(400, 300, "wo-1"));
    set.sync(wayOut(400, 300, "wo-2"));
    expect(sprites).toHaveLength(2);
    expect(live()).toHaveLength(1);
    expect(set.nearby({ x: 400, y: 300 })).toBe("wo-2");
  });

  it("should reach its entity within 60 px and nothing at 60 px or beyond", () => {
    const { set } = stageOf();
    expect(set.nearby({ x: 400, y: 300 })).toBeNull();
    set.sync(wayOut());
    expect(set.nearby({ x: 459, y: 300 })).toBe("wo-1");
    expect(set.nearby({ x: 460, y: 300 })).toBeNull();
  });

  it("should destroy it on clear, and drop it untouched on forget", () => {
    const { set, live } = stageOf();
    set.sync(wayOut());
    set.clear();
    expect(live()).toHaveLength(0);
    expect(set.nearby({ x: 400, y: 300 })).toBeNull();

    const other = stageOf();
    other.set.sync(wayOut());
    other.set.forget();
    expect(other.live()).toHaveLength(1);
    expect(other.set.nearby({ x: 400, y: 300 })).toBeNull();
  });
});

describe("wayOutLight: the pool the way out stands in (FS-R82P4 §E R18)", () => {
  it("should be a pale light over its doorway, in the palette's way out light, steady per place", () => {
    const feet = { x: 120, y: 80 };
    const light = wayOutLight(feet, 7);
    expect(light).toMatchObject({ x: 120, color: palette.wayOutLight, seed: 7 });
    expect(light.y).toBeLessThan(feet.y);
    expect(wayOutLight(feet, 7)).toEqual(light);
  });

  it("should read as a light to walk to, not a glint: wider and brighter than an interactable's pool", () => {
    const light = wayOutLight({ x: 0, y: 0 }, 1);
    const pool = interactablePool({ x: 0, y: 0 }, 1);
    expect(light.radius).toBeGreaterThan(pool.radius);
    expect(light.intensity).toBeGreaterThan(pool.intensity);
  });
});
