import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import { canvasImage } from "./paintKit";

// FS-56CKV §A.2: the minimap's vignette, an image of a canvas texture painted once.

/** A scene whose texture manager keeps what is made, as Phaser's does. */
function fakeScene() {
  const textures = new Map<
    string,
    { refresh: () => void; getSourceImage: () => { width: number; height: number } }
  >();
  const scene = {
    textures: {
      exists: (key: string) => textures.has(key),
      get: (key: string) => textures.get(key),
      createCanvas: (key: string, width: number, height: number) => {
        const texture = {
          getContext: () => ({}),
          refresh: vi.fn(),
          getSourceImage: () => ({ width, height }),
        };
        textures.set(key, texture);
        return texture;
      },
    },
    add: {
      image: (_x: number, _y: number, key: string) => ({ setOrigin: () => ({ key }) }),
    },
  };
  return { scene: scene as unknown as Phaser.Scene, textures };
}

describe("canvasImage", () => {
  it("should paint the texture the first time its key is asked for, and only then", () => {
    const { scene, textures } = fakeScene();
    const paint = vi.fn();
    canvasImage(scene, "k", 216, 108, paint);
    canvasImage(scene, "k", 216, 108, paint);
    expect(paint).toHaveBeenCalledTimes(1);
    expect(paint).toHaveBeenCalledWith(expect.anything(), 216, 108);
    expect(textures.get("k")!.refresh).toHaveBeenCalledTimes(1);
  });

  it("should refuse a key already painted at another size, rather than hand back the old texture", () => {
    const { scene } = fakeScene();
    const paint = vi.fn();
    canvasImage(scene, "k", 216, 108, paint);
    expect(() => canvasImage(scene, "k", 200, 108, paint)).toThrow(/"k".*216x108.*200x108/);
    expect(() => canvasImage(scene, "k", 216, 100, paint)).toThrow(/"k"/);
    expect(paint).toHaveBeenCalledTimes(1);
  });
});
