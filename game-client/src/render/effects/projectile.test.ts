import { beforeEach, describe, expect, it } from "vitest";
import { worldToScreen } from "@/render/iso/projection";
import { ARROW_FLIGHT } from "./arrow";
import { fakeArt, fakeLights, fakeScene, type FakeObject } from "./fakeScene";
import { FIREBALL_FLIGHT } from "./fireball";
import { projectileFlightOf } from "./flights";
import { HEAVY_SHOT_FLIGHT } from "./heavyShot";
import { ProjectileFlights, SHOOTER_REACH, shooterOf, type Bystander, type Sighting } from "./projectile";
import { SHADOW_SHOT_FLIGHT } from "./shadowShot";
import { EffectsRuntime } from "./runtime";
import { EFFECTS } from "./table";

const kindOf = (type: string) => (type === "arrow" ? ARROW_FLIGHT : FIREBALL_FLIGHT);

function fireball(id: string, x: number, y: number): Sighting {
  return {
    entity_id: id,
    projectile_type: "fireball",
    position: { x, y },
    velocity: { vx: 300, vy: 0 },
  };
}
function arrow(id: string, x: number, y: number, vx = 0, vy = 400): Sighting {
  return {
    entity_id: id,
    projectile_type: "arrow",
    position: { x, y },
    velocity: { vx, vy },
  };
}

describe("projectile flights (FS-KYPQ9 §E.2, §E.3, §F.2–§F.4, §B.9)", () => {
  let fake: ReturnType<typeof fakeScene>;
  let lights: ReturnType<typeof fakeLights>;
  let fx: EffectsRuntime;
  let flights: ProjectileFlights;
  const warnings: string[] = [];

  const images = (frame: string) => fake.made.filter((m) => m.kind === "image" && m.args[3] === frame);
  const streams = () =>
    fake.made.filter((m) => m.kind === "particles" && (m.args[3] as { emitting: boolean }).emitting);

  beforeEach(() => {
    fake = fakeScene();
    lights = fakeLights();
    warnings.length = 0;
    const logger = { warn: (m: string) => warnings.push(m) };
    fx = new EffectsRuntime(fake.scene, fakeArt, lights.lights, logger);
    flights = new ProjectileFlights(fake.scene, fakeArt, fx, kindOf, logger);
  });

  describe("the hide rule (FS-9PN7X §C.2)", () => {
    // a room the player is not in: everything west of x 200
    const inRoom = (p: { x: number; y: number }) => p.x < 200;

    it("should hide a body standing where the rule says, and show it again once it has flown out", () => {
      flights.sync([fireball("f1", 100, 200), arrow("a1", 300, 100)]);
      flights.hideWhere(inRoom);
      const [core] = images("fx_fire_core/idle/0/0");
      const [shaft] = images(`${ARROW_FLIGHT.body}/idle/0/0`);
      expect(core.calls.setVisible).toEqual([false]);
      expect(shaft.calls.setVisible).toEqual([true]);

      flights.sync([fireball("f1", 240, 200), arrow("a1", 300, 100)]);
      flights.hideWhere(inRoom);
      expect(core.calls.setVisible).toEqual([true]);
    });
  });

  describe("what stands where, for the blackout's mask (FS-9PN7X §D)", () => {
    it("should name each flight's body and where it flies, and nothing once it has landed", () => {
      flights.sync([fireball("f1", 100, 200), arrow("a1", 300, 100)]);
      const standing = flights.standing();
      expect(standing.map((s) => s.at)).toEqual([
        { x: 100, y: 200 },
        { x: 300, y: 100 },
      ]);
      expect(standing.every((s) => s.parts.length === 1)).toBe(true);
      flights.clear();
      expect(flights.standing()).toEqual([]);
    });
  });

  describe("flight", () => {
    it("should light its ground pool at the fireball's footprint as it moves", () => {
      flights.sync([fireball("f1", 300, 200)]);
      flights.sync([fireball("f1", 320, 200)]);
      const s = worldToScreen(320, 200);
      const [light] = lights.alive();
      expect([light.light.x, light.light.y]).toEqual([s.x, s.y]);
    });

    it("should ride one ember light on the fireball and stamp none for the arrow", () => {
      flights.sync([fireball("f1", 300, 200), arrow("a1", 100, 100)]);
      expect(lights.alive()).toHaveLength(1);
    });

    it("should turn the arrow along its on-screen travel, unskewed by the lift", () => {
      // a diagonal heading, where a skew would show
      const [vx, vy] = [300, -500];
      flights.sync([arrow("a1", 400, 400, vx, vy)]);
      const [shaft] = images("fx_arrow/idle/0/0");
      const before = shaft.calls.setPosition as [number, number];
      flights.sync([arrow("a1", 400 + vx / 10, 400 + vy / 10, vx, vy)]);
      const after = shaft.calls.setPosition as [number, number];
      const travel = Math.atan2(after[1] - before[1], after[0] - before[0]);
      expect(shaft.calls.setRotation?.[0]).toBeCloseTo(travel, 10);
    });

    it("should keep the arrow's last heading when a tick carries no velocity", () => {
      flights.sync([arrow("a1", 100, 100, 400, 0)]);
      flights.sync([{ ...arrow("a1", 110, 100), velocity: { vx: 0, vy: 0 } }]);
      const [shaft] = images("fx_arrow/idle/0/0");
      const rotations = shaft.calls.setRotation as number[];
      expect(rotations.at(-1)).toBe(rotations[0]);
    });

    it("should never scale or tween the fireball core or the arrow", () => {
      flights.sync([fireball("f1", 300, 200), arrow("a1", 100, 100)]);
      for (let i = 1; i < 10; i++)
        flights.sync([fireball("f1", 300 + i * 10, 200), arrow("a1", 100, 100 + i * 10)]);
      const bodies = [...images("fx_fire_core/idle/0/0"), ...images("fx_arrow/idle/0/0")];
      expect(bodies).toHaveLength(2);
      for (const body of bodies) expect(body.calls.setScale).toBeUndefined();
      // nothing in flight is tweened at all: no pulse, no yoyo
      expect(fake.tweens).toEqual([]);
    });

    it("should give each projectile one trail", () => {
      const triple = [fireball("f1", 300, 200), fireball("f2", 300, 210), fireball("f3", 300, 220)];
      flights.sync(triple);
      for (let i = 1; i < 30; i++)
        flights.sync(triple.map((p) => ({ ...p, position: { x: p.position.x + i, y: p.position.y } })));
      expect(streams()).toHaveLength(3);
    });

    it("should play no cast or release on first sight (a rival's projectile flies, lights and lands only)", () => {
      flights.sync([fireball("rival", 300, 200), arrow("rival2", 100, 100)]);
      // the cast's inward gather and the release's shimmer are absent
      expect(fake.made.some((m) => m.kind === "particles" && "moveToX" in (m.args[3] as object))).toBe(false);
      expect(images("fx_glow/idle/0/0")).toEqual([]);
    });
  });

  describe("impact", () => {
    it("should play one fireball impact at the last world position when the id leaves state", () => {
      flights.sync([fireball("f1", 300, 200)]);
      flights.sync([fireball("f1", 340, 200)]);
      flights.sync([]);
      expect(images("fx_scorch/idle/0/0")).toHaveLength(1);
      // the core is gone; the impact's flare, embers and scorch play on
      expect(images("fx_fire_core/idle/0/0")[0].destroyed).toBe(true);
      // the trail's last embers burn out over their life rather than popping at the impact
      expect(streams().some((t) => t.destroyed)).toBe(false);
      fake.timers.find((t) => t.delay === EFFECTS.fireballTrail.timing.lifeMs)!.fire();
      expect(streams().every((t) => t.destroyed)).toBe(true);
      expect(flights.tracked()).toBe(0);
    });

    it("should play one arrow impact puff when the arrow leaves state, and no light", () => {
      flights.sync([arrow("a1", 100, 100)]);
      flights.sync([]);
      const puffs = fake.made.filter((m) => m.kind === "particles" && !(m.args[3] as { emitting: boolean }).emitting);
      expect(puffs).toHaveLength(1);
      expect(lights.added).toEqual([]);
    });

    it("should hand the riding light over to the impact light, which decays and is removed", () => {
      flights.sync([fireball("f1", 300, 200)]);
      const [riding] = lights.added;
      flights.sync([]);
      expect(riding.removed).toBe(true);
      const decay = lights.alive();
      expect(decay).toHaveLength(1);
      expect(decay[0].spec.intensity).toBeGreaterThan(riding.spec.intensity);
      for (const t of fake.timers) t.fire();
      expect(lights.alive()).toEqual([]);
      expect(fake.live()).toEqual([]);
    });
  });

  describe("lifecycle (edge states)", () => {
    it("should give a projectile seen for a single tick its light, removed cleanly, and one impact", () => {
      flights.sync([fireball("once", 500, 500)]);
      expect(lights.alive()).toHaveLength(1);
      flights.sync([]);
      expect(lights.added[0].removed).toBe(true);
      expect(images("fx_scorch/idle/0/0")).toHaveLength(1);
      flights.sync([]);
      expect(images("fx_scorch/idle/0/0")).toHaveLength(1);
      for (const t of fake.timers) t.fire();
      expect(lights.alive()).toEqual([]);
      expect(fake.live()).toEqual([]);
    });

    it("should play no impact and leave nothing tracked when cleared mid-flight", () => {
      flights.sync([fireball("f1", 300, 200), arrow("a1", 100, 100)]);
      const before = fake.made.length;
      flights.clear();
      expect(fake.made.length).toBe(before);
      expect(fake.live()).toEqual([]);
      expect(lights.alive()).toEqual([]);
      expect(flights.tracked()).toBe(0);
      expect(fx.playing()).toBe(0);
      // a state after the clear sees nothing to land
      flights.sync([]);
      expect(fake.made.length).toBe(before);
    });

    it("should draw no body and log once when a projectile sheet is missing", () => {
      const missing = { ...fakeArt, has: (n: string) => n !== "fx_arrow" };
      const f = new ProjectileFlights(fake.scene, missing, fx, kindOf, {
        warn: (m: string) => warnings.push(m),
      });
      f.sync([arrow("a1", 100, 100), arrow("a2", 120, 100)]);
      f.sync([arrow("a1", 110, 100), arrow("a2", 130, 100)]);
      expect(images("fx_arrow/idle/0/0")).toEqual([]);
      expect(warnings.filter((w) => w.includes("fx_arrow"))).toHaveLength(1);
      // never back to drawn circles: nothing but the runtime's own trail
      expect(fake.made.every((m: FakeObject) => m.kind === "particles")).toBe(true);
    });
  });

  describe("who loosed a shadow_shot (FS-1J1CB §F R41)", () => {
    const shot = (id: string, x: number, y: number): Sighting => ({
      entity_id: id,
      projectile_type: "shadow_shot",
      position: { x, y },
      velocity: { vx: 260, vy: 0 },
    });
    const archer = (x: number, y: number, specialization?: string): Bystander => ({
      class: "archer",
      position: { x, y },
      ...(specialization ? { specialization } : {}),
    });
    /** The trail the shot streams: its lifespan names which look it flies. */
    const trailLife = () => (streams()[0].args[3] as { lifespan: number }).lifespan;
    const lifeOf = (kind: typeof HEAVY_SHOT_FLIGHT) => {
      const t = EFFECTS[kind.trail].timing;
      return t.kind === "stream" ? t.lifeMs : -1;
    };

    beforeEach(() => {
      flights = new ProjectileFlights(fake.scene, fakeArt, fx, projectileFlightOf, { warn: () => {} });
    });

    it.each([
      ["a Hunter", "hunter", HEAVY_SHOT_FLIGHT],
      ["an unspecialized archer", undefined, HEAVY_SHOT_FLIGHT],
      ["a Shadow Ranger", "shadow_ranger", SHADOW_SHOT_FLIGHT],
    ])("should fly a bolt first seen 20 px from %s as that archer's shot", (_, spec, kind) => {
      flights.sync([shot("s1", 220, 200)], [archer(200, 200, spec)]);
      expect(trailLife()).toBe(lifeOf(kind));
    });

    it("should fly a bolt first seen 300 px from any archer as the Heavy Shot", () => {
      flights.sync([shot("s1", 500, 200)], [archer(200, 200, "shadow_ranger")]);
      expect(trailLife()).toBe(lifeOf(HEAVY_SHOT_FLIGHT));
    });

    it("should give a bolt to the nearer of two archers side by side", () => {
      flights.sync([shot("s1", 230, 200)], [archer(200, 200, "hunter"), archer(240, 200, "shadow_ranger")]);
      expect(trailLife()).toBe(lifeOf(SHADOW_SHOT_FLIGHT));
    });

    it("should keep the look it was given for its whole flight", () => {
      flights.sync([shot("s1", 220, 200)], [archer(200, 200, "hunter")]);
      // a Shadow Ranger now stands by the bolt: it is still the Hunter's
      flights.sync([shot("s1", 300, 200)], [archer(300, 210, "shadow_ranger")]);
      expect(streams()).toHaveLength(1);
      expect(trailLife()).toBe(lifeOf(HEAVY_SHOT_FLIGHT));
    });
  });
});

describe("shooterOf (FS-1J1CB §F R41)", () => {
  const at = { x: 100, y: 100 };
  const body = (cls: string, x: number, specialization?: string): Bystander => ({
    class: cls,
    position: { x, y: 100 },
    ...(specialization ? { specialization } : {}),
  });

  it("should name the nearest archer within the shooter reach", () => {
    const near = body("archer", 130, "hunter");
    expect(shooterOf(at, [body("archer", 140), near])).toBe(near);
    expect(shooterOf(at, [body("archer", 100 + SHOOTER_REACH)])).toBeDefined();
    expect(shooterOf(at, [body("archer", 100 + SHOOTER_REACH + 1)])).toBeUndefined();
  });

  it("should pass over a nearer body of another class", () => {
    const archer = body("Archer", 140);
    expect(shooterOf(at, [body("mage", 101, "shadow_ranger"), archer])).toBe(archer);
  });

  it("should name nobody with no archer near", () => {
    expect(shooterOf(at, [])).toBeUndefined();
    expect(shooterOf(at, [body("warrior", 100)])).toBeUndefined();
  });
});
