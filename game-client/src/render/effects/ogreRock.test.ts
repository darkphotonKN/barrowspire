import { describe, expect, it } from "vitest";
import { FIREBALL_FLIGHT } from "./fireball";
import { projectileFlightOf } from "./flights";
import { OGRE_ROCK_FLIGHT } from "./ogreRock";
import { THROWN_DAGGER_FLIGHT } from "./thrownDagger";

describe("an ogre's thrown rock (FS-C8VM7 §F R38)", () => {
  it("should fly an ogre_rock as its own flight, not the fireball fallback or the dagger", () => {
    expect(projectileFlightOf("ogre_rock")).toBe(OGRE_ROCK_FLIGHT);
    expect(OGRE_ROCK_FLIGHT).not.toBe(FIREBALL_FLIGHT);
    expect(OGRE_ROCK_FLIGHT).not.toBe(THROWN_DAGGER_FLIGHT);
  });
});
