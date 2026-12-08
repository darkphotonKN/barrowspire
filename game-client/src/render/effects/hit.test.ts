import { beforeEach, describe, expect, it } from "vitest";
import { fakeScene } from "./fakeScene";
import { HitFeedback, type Tintable } from "./hit";

function fakeCharacter() {
  const tints: (number | "clear")[] = [];
  const listeners = new Map<string, () => void>();
  const sprite = {
    active: true,
    x: 120,
    y: 80,
    setTint: (c: number) => tints.push(c),
    clearTint: () => tints.push("clear"),
    once: (event: string, fn: () => void) => listeners.set(event, fn),
    off: (event: string) => listeners.delete(event),
  };
  return {
    sprite: sprite as Tintable & typeof sprite,
    tints,
    listeners,
    destroy() {
      sprite.active = false;
      listeners.get("destroy")?.();
    },
  };
}

describe("hit feedback (FS-KYPQ9 §G.1)", () => {
  let fake: ReturnType<typeof fakeScene>;
  let hits: HitFeedback;

  beforeEach(() => {
    fake = fakeScene();
    hits = new HitFeedback(fake.scene);
  });

  it("should go back to untinted when its tint completes, and leave no listener on the sprite", () => {
    const c = fakeCharacter();
    hits.play(c.sprite);
    const [tween] = fake.tweens;

    tween.complete();
    expect(c.tints.at(-1)).toBe("clear");
    expect(hits.playing()).toBe(0);
    // no destroy listener left on a sprite hit a hundred times
    expect(c.listeners.has("destroy")).toBe(false);
  });

  it("should restart, not stack, when struck again mid-tint", () => {
    const c = fakeCharacter();
    hits.play(c.sprite);
    hits.play(c.sprite);
    expect(fake.tweens[0].stopped).toBe(true);
    expect(hits.playing()).toBe(1);
  });

  it("should die with the sprite and never touch it again", () => {
    const c = fakeCharacter();
    hits.play(c.sprite);
    const before = c.tints.length;
    c.destroy();
    expect(fake.tweens[0].stopped).toBe(true);
    expect(hits.playing()).toBe(0);
    fake.tweens[0].advance(0.7);
    expect(c.tints.length).toBe(before);
  });

  it("should stop every tint and leave the characters untinted on clearAll()", () => {
    const a = fakeCharacter();
    const b = fakeCharacter();
    hits.play(a.sprite);
    hits.play(b.sprite);
    hits.clearAll();
    expect(fake.tweens.every((t) => t.stopped)).toBe(true);
    expect(a.tints.at(-1)).toBe("clear");
    expect(b.tints.at(-1)).toBe("clear");
    expect(hits.playing()).toBe(0);
  });
});
