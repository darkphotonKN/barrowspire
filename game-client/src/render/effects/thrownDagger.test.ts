import { describe, expect, it } from "vitest";
import { BONE_ARROW_FLIGHT } from "./boneArrow";
import { FIREBALL_FLIGHT } from "./fireball";
import { projectileFlightOf } from "./flights";
import { OGRE_ROCK_FLIGHT } from "./ogreRock";
import { THROWN_DAGGER_FLIGHT } from "./thrownDagger";

describe("a goblin's thrown dagger (FS-C8VM7 §F R38)", () => {
  it("should fly a thrown_dagger as its own flight, not the fireball fallback, the bone arrow or the rock", () => {
    expect(projectileFlightOf("thrown_dagger")).toBe(THROWN_DAGGER_FLIGHT);
    for (const other of [FIREBALL_FLIGHT, BONE_ARROW_FLIGHT, OGRE_ROCK_FLIGHT])
      expect(THROWN_DAGGER_FLIGHT).not.toBe(other);
  });
});
