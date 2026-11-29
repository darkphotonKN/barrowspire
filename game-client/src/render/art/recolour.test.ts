import { describe, expect, it } from "vitest";
import { BODY_BASE_SKIN, RACE_APPEARANCE, headBaseTones, toneFor } from "@/data/raceAppearance";
import { figureLayers } from "./animationSelect";
import { MASK_ENCODING } from "./manifest";
import { figureRecolour, layerRecolour, recolourPixels, type LayerRecolour } from "./recolour";

const { none, skin, hair } = MASK_ENCODING.values;
const ONE = [1, 1, 1];

/** Pixels as RGBA bytes, and their mask twin's bytes as the canvas reads a greyscale PNG (RGBA, grey in each). */
function page(pixels: [number, number, number, number, number][]) {
  const rgba = new Uint8ClampedArray(pixels.flatMap(([r, g, b, a]) => [r, g, b, a]));
  const mask = new Uint8ClampedArray(pixels.flatMap(([, , , , m]) => [m, m, m, 255]));
  return { rgba, mask };
}

const px = (rgba: Uint8ClampedArray, i: number) => [...rgba.slice(i * 4, i * 4 + 4)];

describe("recolourPixels (FS-4X983 R15)", () => {
  const pixels: [number, number, number, number, number][] = [
    [212, 168, 140, 255, skin], // lit skin
    [106, 84, 70, 255, skin], // the same skin in shadow
    [200, 180, 120, 255, hair],
    [100, 90, 60, 128, hair], // a soft hair edge
    [90, 92, 100, 255, none], // gear
    [240, 236, 220, 255, none], // a tusk, an eye's white, a mouth: never in a region
    [0, 0, 0, 0, skin], // clear
  ];

  it("should give identical pixels when the targets are the layer's baked tones", () => {
    const base = headBaseTones("orc", "male");
    const { rgba, mask } = page(pixels);
    const before = [...rgba];
    recolourPixels(rgba, mask, layerRecolour(base, base));
    expect([...rgba]).toEqual(before);
  });

  it("should change only the masked pixels, keep their shading, and leave the rest alone", () => {
    const base = headBaseTones("human", "male");
    const orc = RACE_APPEARANCE.orc;
    const target = { skin: toneFor(orc.skinShades[2], "male"), hair: toneFor(orc.hairColours[3], "male") };
    const { rgba, mask } = page(pixels);
    recolourPixels(rgba, mask, layerRecolour(base, target));

    expect(px(rgba, 0)).not.toEqual(pixels[0].slice(0, 4));
    expect(px(rgba, 2)).not.toEqual(pixels[2].slice(0, 4));
    // shading kept: the shadowed skin stays half the lit, channel by channel, to the byte
    for (let c = 0; c < 3; c++) expect(Math.abs(px(rgba, 0)[c] / 2 - px(rgba, 1)[c])).toBeLessThanOrEqual(1);
    // alpha untouched, the soft edge included
    expect(px(rgba, 3)[3]).toBe(128);
    // gear, tusks, eyes and mouth, and the clear px, exactly as baked
    expect(px(rgba, 4)).toEqual(pixels[4].slice(0, 4));
    expect(px(rgba, 5)).toEqual(pixels[5].slice(0, 4));
    expect(px(rgba, 6)).toEqual([0, 0, 0, 0]);
  });

  it("should clamp a raised channel at full rather than wrap", () => {
    const { rgba, mask } = page([[250, 250, 250, 255, skin]]);
    const brighter: LayerRecolour = { skin: [1.2, 1, 1], hair: [1, 1, 1] };
    recolourPixels(rgba, mask, brighter);
    expect(px(rgba, 0)).toEqual([255, 250, 250, 255]);
  });
});

describe("figureRecolour (FS-4X983 R14, R16)", () => {
  const baked = () => true;

  it("should recolour by identity a figure at its layers' baked tones: the Dusk Elf's palest skin, pale-gold hair", () => {
    const layers = figureLayers(
      { class: "mercenary", race: "dusk_elf", gender: "male", appearance: { skinShade: 0, hairColour: 1 } },
      baked,
    );
    const r = figureRecolour(layers);
    expect([r.body.skin, r.body.hair, r.head?.skin, r.head?.hair]).toEqual([ONE, ONE, ONE, ONE]);
  });

  it("should take the body from the bodies' shared base and the head from its own race's", () => {
    const layers = figureLayers({ class: "mercenary", race: "orc", gender: "male" }, baked);
    const r = figureRecolour(layers);
    const target = { skin: toneFor(RACE_APPEARANCE.orc.skinShades[1], "male"), hair: toneFor(RACE_APPEARANCE.orc.hairColours[0], "male") };
    expect(r.body).toEqual(layerRecolour({ skin: BODY_BASE_SKIN }, target));
    expect(r.head).toEqual(layerRecolour(headBaseTones("orc", "male"), target));
  });

  it("should recolour Human's stand-in head from Human's base to the figure's own tones", () => {
    const layers = figureLayers({ class: "mercenary", race: "orc", gender: "male" }, (s) => !s.includes("_orc"));
    expect(layers.headRace).toBe("human");
    const target = { skin: toneFor(RACE_APPEARANCE.orc.skinShades[1], "male"), hair: toneFor(RACE_APPEARANCE.orc.hairColours[0], "male") };
    expect(figureRecolour(layers).head).toEqual(layerRecolour(headBaseTones("human", "male"), target));
  });

  it("should give a whole-figure look no head recolour", () => {
    expect(figureRecolour(figureLayers({ class: "warrior" })).head).toBeUndefined();
  });
});
