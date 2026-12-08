import { describe, expect, it } from "vitest";
import { MINIMAP, minimapPanel } from "./minimap";
import { MINIMAP_NAME, MinimapName, minimapNameBox, minimapPlaceName, type MinimapNameStage } from "./minimapName";
import { PLACE_CARDS, placeCard, type Place } from "./placeCard";
import { TARGET_BOSS_FRAME, TARGET_FRAME, targetFrameRect } from "./targetFrame";
import { topRightCorner } from "./topRightColumn";

// FS-56CKV §Change: Map name (owner 2026-11-12: "小地圖右上角顯示目前地圖的名字"): the place's name
// on the minimap, its words, its look, its place in each mode, and where it gives way. With the map
// enlarged it stands inside, as on the normal map (§Change: The enlarged map keeps its labels
// inside, owner 2026-11-14: 「小地圖1.5倍時 區域名稱跟座標也要放在地圖內跟1倍時的位置一樣」).

const viewOf = (width: number) => ({ width, height: 720 });
const NORMAL = { ...MINIMAP, mode: "normal" as const };
const ENLARGED = { ...minimapPanel("enlarged"), mode: "enlarged" as const };
const OVERLAY = { ...MINIMAP, mode: "overlay" as const };

/** Every name a place can wear: the town, each field, and a run's floors up past the ordinals. */
const PLACES: Place[] = [
  { world: "hub" },
  ...(Object.keys(PLACE_CARDS.field) as (keyof typeof PLACE_CARDS.field)[]).map((field) => ({ world: "field" as const, field })),
  ...Array.from({ length: 12 }, (_, i) => ({ world: "run" as const, floor: i + 1, top: false })),
];

/**
 * A generous bound on the plate round a name, as Phaser measures one: no glyph of the HUD face is
 * wider than 0.6 em on average, plus the letter-spacing; its line under 1.5 em; the padding round it.
 * No canvas here to measure with, so the bound stands in.
 */
const plateOf = (words: string) => {
  const px = parseInt(MINIMAP_NAME.fontSize, 10);
  return {
    width: Math.ceil(words.length * (px * 0.6 + MINIMAP_NAME.letterSpacing)) + MINIMAP_NAME.padding.x * 2,
    height: Math.ceil(px * 1.5) + MINIMAP_NAME.padding.y * 2,
  };
};
const WIDEST = PLACES.map((p) => minimapPlaceName(p)).reduce((a, b) => (plateOf(b).width > plateOf(a).width ? b : a));

describe("the map name's words (FS-56CKV §Change: Map name, E1)", () => {
  it.each(PLACES)("should name %o as the arrival card titles it", (place) => {
    expect(minimapPlaceName(place)).toBe(placeCard(place).title);
  });

  it.each<[Place, string]>([
    [{ world: "hub" }, "The Town"],
    [{ world: "field", field: "gentle_meadows" }, "Gentle Meadows"],
    [{ world: "field", field: "forlorn_fen" }, "The Forlorn Fen"],
    [{ world: "field", field: "dev_test_room" }, "Dev Test Room"],
    [{ world: "run", floor: 1, top: false }, "The First Floor"],
    [{ world: "run", floor: 2, top: false }, "The Second Floor"],
    [{ world: "run", floor: 3, top: true }, "The Third Floor"],
    [{ world: "run", floor: 10, top: true }, "The Tenth Floor"],
    [{ world: "run", floor: 11, top: false }, "Floor 11"],
  ])("should show %o as %j", (place, words) => {
    expect(minimapPlaceName(place)).toBe(words);
  });
});

describe("the map name's place (FS-56CKV §Change: Map name, E3–E6; §Change: The enlarged map keeps its labels inside, F1)", () => {
  it("should stand nowhere with no minimap (E6)", () => {
    expect(topRightCorner(viewOf(1080), null).name).toBeNull();
  });

  it.each([NORMAL, ENLARGED, OVERLAY])("should keep its widest plate above the notices' band, from y 60 down (E7, %o)", (minimap) => {
    for (const width of [1080, 1280]) {
      const box = minimapNameBox(topRightCorner(viewOf(width), minimap).name!, plateOf(WIDEST));
      expect(box.y + box.height).toBeLessThan(60);
    }
  });

});

describe("MinimapName (FS-56CKV §Change: Map name, E3–E7)", () => {
  it("should rasterise its text again at the render scale of now each time it is placed (FS-ZAJMH R5)", () => {
    const { stage, texts } = fakeStage();
    const name = new MinimapName(stage, "The Town");
    name.place({ right: 1066, y: 14, align: "top" });
    expect(texts[0].resolution).toBeGreaterThan(0);
  });

  /** The name's plate as the stage measures it: the widest place's. */
  const sized = (words: string) => {
    const { stage, texts } = fakeStage();
    const name = new MinimapName(stage, words);
    Object.assign(texts[0], plateOf(words));
    return { name, text: texts[0] };
  };

  // E7 stands: hidden while its plate meets a shown cover, wherever it is placed
  it("should give way to a cover its plate meets, and show again when the cover goes (E7, F4)", () => {
    const { name, text } = sized(WIDEST);
    name.place(topRightCorner(viewOf(1080), ENLARGED).name!);
    const cover = { ...name.box!, x: name.box!.x + 10, width: 20 };
    name.giveWay([cover]);
    expect(text.visible).toBe(false);
    expect(name.shown).toBe(false);
    name.giveWay([null]);
    expect(text.visible).toBe(true);
  });

  it("should stay given way when placed again while the cover is up (E7)", () => {
    const { name, text } = sized(WIDEST);
    name.place(topRightCorner(viewOf(1080), NORMAL).name!);
    name.giveWay([name.box!]);
    name.place(topRightCorner(viewOf(1080), NORMAL).name!);
    expect(text.visible).toBe(false);
  });

  // inside the map, normal or enlarged, neither target frame reaches it at either width (F4)
  it.each([
    [NORMAL, 1080],
    [NORMAL, 1280],
    [ENLARGED, 1080],
    [ENLARGED, 1280],
  ])("should stay shown inside the map while either target frame stands (%o at width %i; F4)", (minimap, width) => {
    const { name, text } = sized(WIDEST);
    name.place(topRightCorner(viewOf(width), minimap).name!);
    for (const size of [TARGET_FRAME, TARGET_BOSS_FRAME]) {
      name.giveWay([targetFrameRect(width / 2, size)]);
      expect(text.visible).toBe(true);
    }
  });

  it("should go with its minimap", () => {
    const { stage, texts } = fakeStage();
    const name = new MinimapName(stage, "The Town");
    name.destroy();
    expect(texts[0].destroyed).toBe(true);
    expect(name.box).toBeNull();
  });
});

/** The scene's text factory, recording each text as it was left. */
function fakeStage() {
  type Made = {
    words: string;
    style: unknown;
    x: number;
    y: number;
    width: number;
    height: number;
    visible: boolean;
    depth: number;
    scrollFactor: number;
    resolution: number;
    destroyed: boolean;
  };
  const texts: Made[] = [];
  const stage: MinimapNameStage = {
    text: (words, style) => {
      const t: Made = { words, style, x: 0, y: 0, width: 0, height: 0, visible: true, depth: 0, scrollFactor: 1, resolution: 0, destroyed: false };
      texts.push(t);
      const self = {
        get width() {
          return t.width;
        },
        get height() {
          return t.height;
        },
        setPosition: (x: number, y: number) => ((t.x = x), (t.y = y), self),
        setDepth: (d: number) => ((t.depth = d), self),
        setScrollFactor: (f: number) => ((t.scrollFactor = f), self),
        setVisible: (v: boolean) => ((t.visible = v), self),
        setResolution: (r: number) => ((t.resolution = r), self),
        destroy: () => void (t.destroyed = true),
      };
      return self;
    },
  };
  return { stage, texts };
}
