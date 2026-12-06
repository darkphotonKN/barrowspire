import { describe, expect, it, vi } from "vitest";
import type { ArtLibrary } from "@/render/art/library";
import { FIELD_MARKER_OUTLINE, NPC_NAME_PX } from "@/render/markers";
import type { NPCState } from "@/types/gameState";
import { palette, toCss } from "@/utils/canvasPalette";
import { BARROW_HEX } from "@/utils/theme";
import { buildFolkFigure } from "./folkFigure";

// FS-6J5F3 §B R14 (the review of I-6J5F3-2, finding 3): the town and a field build their folk from one
// builder, so a resident in a field never drifts from the town's. The rig itself is CharacterAnimator's and
// the villager painting characterTextures': stand-ins here, a sheet baked or not as each test says.
const baked = vi.hoisted(() => ({ on: false }));
vi.mock("@/render/art/character", () => ({
  CharacterAnimator: class {
    baked = baked.on;
    dressed: unknown[] = [];
    dress(body: unknown) {
      this.dressed.push(body);
    }
  },
}));
vi.mock("@/utils/characterTextures", () => ({
  ensureVillagerTexture: (_scene: unknown, appearance: string) => `villager_${appearance}`,
  placeholderTexture: (cls: string, facing: string) => `preview_${cls}_${facing}`,
}));

const npc = (fn: NPCState["function"], appearance?: string): NPCState => ({
  entity_id: "npc-1",
  name: "Old Mosswick",
  function: fn,
  ...(appearance ? { appearance } : {}),
  position: { x: 0, y: 0 },
});

/** A scene recording the sprites and plates it is asked for. */
function stage() {
  const sprites: { texture: string; tint?: number; name?: string }[] = [];
  const plates: { words: string; style: Record<string, unknown>; depth?: number }[] = [];
  const scene = {
    add: {
      sprite: (_x: number, _y: number, texture: string) => {
        const s: (typeof sprites)[number] = { texture };
        sprites.push(s);
        const self = {
          setTint: (t: number) => ((s.tint = t), self),
          setName: (n: string) => ((s.name = n), self),
        };
        return self;
      },
      text: (_x: number, _y: number, words: string, style: Record<string, unknown>) => {
        const p: (typeof plates)[number] = { words, style };
        plates.push(p);
        const self = { setOrigin: () => self, setDepth: (d: number) => ((p.depth = d), self) };
        return self;
      },
    },
  };
  return { scene: scene as never, sprites, plates };
}

// no folk sheet is baked here: a bespoke look (Old Mosswick's `hermit`, FS-6J5F3 R35) asks for its own
const art = { sheet: () => undefined } as unknown as ArtLibrary;

describe("buildFolkFigure (FS-6J5F3 §B R14; FS-2325V §G; FS-MRZH7)", () => {
  it("should dress a baked folk's body on its rig, named body, under the ambient plate", () => {
    baked.on = true;
    const { scene, sprites, plates } = stage();
    const figure = buildFolkFigure(scene, art, npc("", "hermit"), "s");
    expect(figure.villager).toBeUndefined();
    expect((figure.anim as unknown as { dressed: unknown[] }).dressed).toEqual([figure.body]);
    expect(sprites).toEqual([{ texture: "preview_warrior_down", name: "body" }]);
    expect(plates[0].style).toEqual({
      fontFamily: expect.any(String),
      fontSize: `${NPC_NAME_PX.ambient}px`,
      color: toCss(palette.markerHub),
    });
  });

  it("should stand a placeholder villager, facing its way, the default villager with no appearance", () => {
    baked.on = false;
    const { scene, sprites } = stage();
    const figure = buildFolkFigure(scene, art, npc(""), "se");
    expect(figure.villager).toBe("villager_green_trousers");
    expect(sprites[0].texture).toMatch(/^villager_green_trousers_/);
  });

  it("should tint a function NPC's placeholder brass under the function plate, no villager", () => {
    baked.on = false;
    const { scene, sprites, plates } = stage();
    const figure = buildFolkFigure(scene, art, npc("confessor"), "s");
    expect(figure.villager).toBeUndefined();
    expect(sprites[0]).toEqual({ texture: "preview_warrior_down", tint: BARROW_HEX.brassBright, name: "body" });
    expect(plates[0].style).toMatchObject({ fontSize: `${NPC_NAME_PX.function}px`, color: toCss(palette.markerFunction) });
  });

  it("should outline the plate when the world asks, as a field's markers are on daylit ground", () => {
    baked.on = true;
    const { scene, plates } = stage();
    buildFolkFigure(scene, art, npc(""), "s", FIELD_MARKER_OUTLINE);
    expect(plates[0].style).toMatchObject({
      stroke: toCss(FIELD_MARKER_OUTLINE.color),
      strokeThickness: FIELD_MARKER_OUTLINE.thickness,
    });
  });
});
