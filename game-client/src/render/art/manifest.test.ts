import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";import { MASK_ENCODING, directionIndex, validateManifest } from "./manifest";

/** A minimal manifest that satisfies every rule. Each case below breaks one. */
function fixture() {
  return {
    version: 1,
    tile: { width: 64, height: 32 },
    facings: ["e", "se", "s", "sw", "w", "nw", "n", "ne"],
    atlases: {
      "props-0": {
        image: "props-0.png",
        width: 256,
        height: 128,
        sha256: "a".repeat(64),
      },
    },
    sheets: {
      brazier: {
        atlas: "props-0",
        frameWidth: 40,
        frameHeight: 60,
        anchor: { x: 0.5, y: 0.8 },
        directions: 1,
        animations: {
          default: { fps: 0, loop: false, frames: [[{ x: 0, y: 0 }]] },
        },
        light: {
          offset: { x: 0, y: -40 },
          radius: 180,
          color: "amber",
          flicker: 0.6,
        },
        source: "procedural: tools/bake/page/models/props.js#brazier",
        licence: "Barrowspire-original",
      },
      door: {
        atlas: "props-0",
        frameWidth: 50,
        frameHeight: 70,
        anchor: { x: 0.5, y: 0.9 },
        directions: 1,
        animations: {
          locked: { fps: 0, loop: false, frames: [[{ x: 40, y: 0 }]] },
          open: { fps: 0, loop: false, frames: [[{ x: 90, y: 0 }]] },
        },
        source: "procedural: tools/bake/page/models/interactables.js#door",
        licence: "Barrowspire-original",
      },
      ground_dirt: {
        atlas: "props-0",
        frameWidth: 64,
        frameHeight: 32,
        anchor: { x: 0.5, y: 0.5 },
        directions: 1,
        animations: {
          variants: { fps: 0, loop: false, frames: [[{ x: 0, y: 70 }]] },
        },
        mean: { r: 74, g: 58, b: 41 },
        source: "procedural: tools/bake/page/ground.js#dirt",
        licence: "Barrowspire-original",
      },
    },
  };
}

type Fixture = ReturnType<typeof fixture>;

/** Gives the door a walk clip (its locked frames), so it may carry a scale and a trim. */
function walking(m: Fixture) {
  const { locked } = m.sheets.door.animations;
  Object.assign(m.sheets.door.animations, { walk: { ...locked, frames: locked.frames } });
}

function rejects(mutate: (m: Fixture) => void, expected: RegExp) {
  const m = fixture();
  mutate(m);
  const result = validateManifest(m);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.errors.join("\n")).toMatch(expected);
}

describe("validateManifest", () => {
  it("accepts a well-formed manifest", () => {
    const result = validateManifest(fixture());
    expect(result).toEqual({ ok: true, manifest: fixture() });
  });

  it("rejects a sheet missing its anchor", () => {
    rejects((m) => {
      delete (m.sheets.brazier as Partial<Fixture["sheets"]["brazier"]>).anchor;
    }, /brazier.*anchor/);
  });

  it("rejects a direction count other than 1 or 8", () => {
    rejects((m) => {
      (m.sheets.door as { directions: number }).directions = 4;
    }, /door.*directions/);
  });

  it("rejects an animation whose frame lists do not match the direction count", () => {
    rejects((m) => {
      (m.sheets.door as { directions: number }).directions = 8;
    }, /door.*locked.*8 directions/);
  });

  it("rejects an animation with no frames", () => {
    rejects((m) => {
      m.sheets.door.animations.open.frames = [[]];
    }, /door.*open.*frame count/);
  });

  it("rejects a sheet with no animations", () => {
    rejects((m) => {
      (m.sheets.door as { animations: object }).animations = {};
    }, /door.*animations/);
  });

  it("rejects a frame that falls outside its atlas", () => {
    rejects((m) => {
      m.sheets.door.animations.open.frames = [[{ x: 230, y: 0 }]];
    }, /door.*open.*outside atlas/);
  });

  describe("an animation on another page of an oversized sheet (FS-Q14EV §B.7)", () => {
    // the door's "open" animation spilled onto a second page of its group
    const spill = (m: Fixture) => {
      (m.atlases as Record<string, unknown>)["props-1"] = {
        image: "props-1.png",
        width: 64,
        height: 80,
        sha256: "b".repeat(64),
      };
      Object.assign(m.sheets.door.animations.open, { atlas: "props-1" });
      m.sheets.door.animations.open.frames = [[{ x: 2, y: 2 }]];
    };

    it("accepts an animation naming the page it sits on", () => {
      const m = fixture();
      spill(m);
      expect(validateManifest(m)).toEqual({ ok: true, manifest: m });
    });

    it("rejects an animation atlas that names no atlas in the manifest", () => {
      rejects((m) => {
        spill(m);
        Object.assign(m.sheets.door.animations.open, { atlas: "props-9" });
      }, /door.*open.*atlas/);
    });

    it("checks the animation's frames against its own page, not the sheet's", () => {
      // inside props-0 (256 wide) but outside props-1 (64 wide)
      rejects((m) => {
        spill(m);
        m.sheets.door.animations.open.frames = [[{ x: 100, y: 0 }]];
      }, /door.*open.*outside atlas props-1/);
    });
  });

  it("rejects a mean colour channel outside 0..255", () => {
    rejects((m) => {
      m.sheets.ground_dirt.mean.g = 256;
    }, /ground_dirt.*mean/);
  });

  describe("a sheet's crown (head height, FS-2325V §C.9)", () => {
    // the door fixture: 70 px frame, anchor at 0.9, so the anchor sits 63 px down the frame
    const withCrown = (crown: unknown) => (m: Fixture) => {
      (m.sheets.door as { crown?: unknown }).crown = crown;
    };

    it.each([0, 12.5])("rejects a crown of %s", (crown) => {
      rejects(withCrown(crown), /door.*crown/);
    });
  });

  describe("a quadruped's body length (FS-X2F2H §H R61)", () => {
    // the door fixture: frames are 50 px wide
    const withLength = (length: unknown) => (m: Fixture) => {
      (m.sheets.door as { length?: unknown }).length = length;
    };

    it.each([0, 12.5])("rejects a length of %s", (length) => {
      rejects(withLength(length), /door.*length/);
    });
  });

  it("rejects scale on a sheet that does not walk: only a character or creature sheet is read at its scale", () => {
    rejects(
      (m) => Object.assign(m.sheets.brazier, { scale: 2 }),
      /brazier: scale is read on character and creature sheets only \(a sheet with a walk clip\)/,
    );
  });

  // the clip's length check went with the clip (FS-JS7C8 § Change: The knight's sprint, and the
  // attack-on-the-move clips retired R155). Kept: it is the one test of the Edge State "a sheet from
  // an older bake" on the validator's side (nothing checks its length); the real manifest's lack of
  // the clip (animationSelect.test.ts) and the animator not playing it (character.test.ts) are
  // pinned elsewhere
  it("should accept a sheet from an older bake whose walk_attack is longer than its attack: nothing checks its length", () => {
    const m = fixture();
    const clip = (n: number, f: number) => ({ fps: f, loop: false, frames: [Array(n).fill({ x: 0, y: 0 })] });
    Object.assign(m.sheets.door.animations, { attack: clip(7, 12), walk_attack: clip(8, 12) });
    expect(validateManifest(m).ok).toBe(true);
  });

  describe("a sheet baked at more px than it is drawn (scale, FS-HF0WW)", () => {
    // the door fixture: a 50 x 70 frame, anchor at 0.9; at scale 2 that is 25 x 35 screen px
    const withScale =
      (scale: unknown, more: Record<string, unknown> = {}) =>
      (m: Fixture) => {
        walking(m);
        Object.assign(m.sheets.door, { scale, ...more });
      };

    it.each([0, 3.5])("rejects a scale of %s", (scale) => {
      rejects(withScale(scale), /door.*scale/);
    });
  });

  describe("a trimmed sheet: frames cut to their pixels (FS-HF0WW)", () => {
    // the door fixture: 50 x 70 frames at (40, 0) and (90, 0) of a 256 x 128 atlas
    type Cut = { x: number; y: number; w: number; h: number };
    const cut = { x: 10, y: 20, w: 30, h: 46 };
    /** Marks the door trimmed and gives each of its frames `trims[i]` (or `cut`). */
    const trimmed =
      (trims: (Cut | undefined)[] = [cut, cut], more: Record<string, unknown> = {}) =>
      (m: Fixture) => {
        walking(m);
        Object.assign(m.sheets.door, { trimmed: true, ...more });
        const frames = [m.sheets.door.animations.locked.frames[0][0], m.sheets.door.animations.open.frames[0][0]];
        frames.forEach((f, i) => trims[i] && Object.assign(f, { trim: trims[i] }));
      };
    const accepts = (mutate: (m: Fixture) => void) => {
      const m = fixture();
      mutate(m);
      const result = validateManifest(m);
      expect(result.ok ? [] : result.errors).toEqual([]);
    };

    it("accepts a trimmed sheet whose every frame records its cut", () => {
      accepts(trimmed());
      expect(fixture().sheets.door).not.toHaveProperty("trimmed");
    });

    it("rejects trimmed set to something other than true", () => {
      rejects(trimmed(undefined, { trimmed: "yes" }), /door: trimmed must be true/);
    });

    it("rejects a frame of a trimmed sheet that does not record its cut", () => {
      rejects(trimmed([cut, undefined]), /door animation open: frame 0\/0 of a trimmed sheet needs its trim/);
    });

    it("rejects a cut on a frame of a sheet that is not trimmed", () => {
      rejects((m) => {
        Object.assign(m.sheets.door.animations.open.frames[0][0], { trim: cut });
      }, /door animation open: frame 0\/0 has a trim, but the sheet is not trimmed/);
    });

    it("rejects a cut with no width", () => {
      rejects(trimmed([{ ...cut, w: 0 }, cut]), /door animation locked: frame 0\/0 trim needs integer/);
    });

    it("rejects a cut reaching past the frame", () => {
      rejects(trimmed([{ ...cut, x: 22 }, cut]), /locked: frame 0\/0 trim must lie inside the frame/);
      rejects(trimmed([cut, { ...cut, y: 26 }]), /open: frame 0\/0 trim must lie inside the frame/);
    });

    it("rejects a cut off whole screen px on a 2x sheet, and accepts one on them", () => {
      // the door at scale 2 is 25 x 35 screen px; the cut (10, 20) 30 x 46 is (5, 10) 15 x 23
      accepts(trimmed(undefined, { scale: 2 }));
      for (const bad of [{ ...cut, x: 11 }, { ...cut, y: 21 }, { ...cut, w: 29 }, { ...cut, h: 45 }])
        rejects(trimmed([bad, cut], { scale: 2 }), /locked: frame 0\/0 trim must be on whole screen px/);
    });

    it("judges a frame against its atlas by the cut it holds, not the whole frame", () => {
      // at x 220 a whole 50-wide frame would end at 270, past the 256-wide atlas; the 30-wide cut ends at 250
      const at = (x: number) => (m: Fixture) => Object.assign(m.sheets.door.animations.open.frames[0][0], { x });
      accepts((m) => (trimmed()(m), at(220)(m)));
      rejects((m) => (trimmed([cut, { ...cut, w: 40 }])(m), at(220)(m)), /open: frame 0\/0 lies outside atlas props-0/);
      rejects(at(220), /open: frame 0\/0 lies outside atlas props-0/);
    });
  });

  it("rejects a sheet that names an unknown atlas", () => {
    rejects((m) => {
      m.sheets.door.atlas = "missing-0";
    }, /door.*atlas/);
  });

  it("rejects a light colour that is not a BARROW token (ADR-0013)", () => {
    rejects((m) => {
      m.sheets.brazier.light.color = "orange";
    }, /brazier.*light.*color/);
  });

  it("rejects an atlas larger than 4096²", () => {
    rejects((m) => {
      m.atlases["props-0"].width = 8192;
    }, /props-0.*4096/);
  });

  it("rejects an unknown manifest version", () => {
    rejects((m) => {
      (m as { version: number }).version = 2;
    }, /version/);
  });

  it("rejects a direction order other than the one the client reads", () => {
    rejects((m) => {
      m.facings = ["n", "ne", "e", "se", "s", "sw", "w", "nw"];
    }, /facings/);
  });

  describe("a layered player figure: a body sheet and a head layer, masked on twin pages (FS-4X983 §B R8, R9, R11)", () => {
    const cut = { x: 10, y: 20, w: 30, h: 46 };
    type Sheet = Fixture["sheets"]["door"] & Record<string, unknown>;
    type M = Omit<Fixture, "atlases"> & { masks?: unknown; atlases: Record<string, Record<string, unknown>> };
    /**
     * The door, walking and trimmed, cloned as a layered figure: body `fig_m` and head `fig_head`,
     * on the door's frame box and its page, which gets its mask twin.
     */
    const layered =
      (edit: (s: Record<string, Sheet>, m: M) => void = () => {}) =>
      (fx: Fixture) => {
        const m = fx as unknown as M;
        walking(fx);
        const door = m.sheets.door as Sheet;
        Object.assign(door, { trimmed: true });
        for (const a of Object.values(door.animations)) for (const f of a.frames[0]) Object.assign(f, { trim: cut });
        const like = (more: Record<string, unknown>) => ({ ...structuredClone(door), masked: true, ...more }) as Sheet;
        const sheets: Record<string, Sheet> = {
          fig_m: like({ layer: "body" }),
          fig_head: like({ layer: "head", body: "fig_m" }),
        };
        m.atlases["props-0"].mask = { image: "props-0_mask.png", sha256: "b".repeat(64) };
        m.masks = structuredClone(MASK_ENCODING);
        edit(sheets, m);
        Object.assign(m.sheets, sheets);
      };
    const accepts = (mutate: (m: Fixture) => void) => {
      const m = fixture();
      mutate(m);
      const result = validateManifest(m);
      expect(result.ok ? [] : result.errors).toEqual([]);
    };

    it("accepts a body and its head on one frame box, masked, their page with its mask twin", () => {
      accepts(layered());
    });

    it("rejects a head layer without its body, or naming a sheet that is not a body", () => {
      rejects(layered((s) => delete s.fig_head.body), /sheet fig_head: a head layer must name its body sheet/);
      rejects(layered((s) => (s.fig_head.body = "door")), /sheet fig_head: a head layer must name its body sheet/);
    });

    it("rejects a head layer whose frameWidth is not its body's", () => {
      rejects(layered((s) => (s.fig_head.frameWidth = 52)), /sheet fig_head: must share fig_m's frame box/);
    });

    it("rejects a layer on a page with no mask twin", () => {
      rejects(layered((_, m) => delete m.atlases["props-0"].mask), /sheet fig_head: atlas props-0 must have its mask twin/);
    });

    it("rejects a mask twin without the manifest recording what its bytes mean", () => {
      rejects(layered((_, m) => delete m.masks), /manifest: masks must be/);
    });

    it("rejects an unknown layer", () => {
      rejects(layered((s) => (s.fig_m.layer = "legs")), /sheet fig_m: layer must be body or head/);
    });

    it("accepts a body drawing another look's heads on their owner's frame box, in some of its clips, and rejects any other link (R45)", () => {
      const sharing = (more: (s: Record<string, Sheet>) => void = () => {}) =>
        layered((s) => {
          s.fig_sell = structuredClone({ ...s.fig_m, heads: "fig_m" }) as Sheet;
          more(s);
        });
      accepts(sharing());
      rejects(sharing((s) => (s.fig_sell.heads = "fig_head")), /sheet fig_sell: heads must name a body sheet whose own head layers name it/);
    });

    it("records a wholly held-out frame empty, on a trimmed frame only (R8)", () => {
      accepts(layered((s) => Object.assign(s.fig_head.animations.open.frames[0][0], { empty: true })));
      rejects((m) => Object.assign(m.sheets.door.animations.open.frames[0][0], { empty: true }), /door animation open: frame 0\/0 empty must be true, on a trimmed frame/);
    });
  });

});

describe("direction order", () => {
  it("maps a facing to its frame list index", () => {
    expect(directionIndex("e")).toBe(0);
    expect(directionIndex("se")).toBe(1);
    expect(directionIndex("n")).toBe(6);
    expect(directionIndex("ne")).toBe(7);
  });
});

describe("the baked manifest (public/art/manifest.json)", () => {
  const baked = JSON.parse(
    readFileSync(join(__dirname, "../../../public/art/manifest.json"), "utf8"),
  );
  it("passes the validator", () => {
    const result = validateManifest(baked);
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it("carries every interactable state the scenes swap between", () => {
    const states = (name: string) => Object.keys(baked.sheets[name].animations);
    for (const axis of ["x", "y"]) {
      // `shut`: a town gap's door, shut with no lock, since it can't be acted on (FS-9PN7X §B.5)
      expect(states(`door_${axis}`)).toEqual(["locked", "unlocked", "open", "shut"]);
      expect(states(`escape_door_${axis}`)).toEqual([
        "locked",
        "unlocked",
        "open",
      ]);
    }
    expect(states("switch")).toEqual(["inactive", "active"]);
    expect(states("chest")).toEqual(["closed", "open"]);
  });

  // FS-36KZS §G R38–R40 (I-36KZS-7): stays red until the bake that carries tools/bake/page/models/escapeDoor.js

  it("records the measured mean colour of every ground sheet, for lighting (FS-2325V §C.9)", () => {
    const ground = Object.keys(baked.sheets).filter((n) =>
      n.startsWith("ground_"),
    );
    expect(ground).toContain("ground_dirt");
    expect(ground).toContain("ground_grass");
    for (const name of ground)
      expect(baked.sheets[name].mean, name).toEqual({
        r: expect.any(Number),
        g: expect.any(Number),
        b: expect.any(Number),
      });
  });

  // FS-R1SG7 §J R41: Ain Veshan's props on their own scene-scoped group, each authored in code, the
  // fountain's water a looped run of frames
  it("carries Ain Veshan's four props on group veshan, the fountain's flow looping", () => {
    for (const [name, fn] of [
      ["veshan_fountain", "fountain"],
      ["veshan_shrine", "shrine"],
      ["veshan_shaft", "dryShaft"],
      ["veshan_dovecote", "dovecote"],
    ]) {
      expect(baked.sheets[name]?.atlas, name).toMatch(/^veshan-\d+$/);
      expect(baked.sheets[name].source, name).toBe(`authored: tools/bake/page/models/veshan.js#${fn}`);
    }
    const flow = baked.sheets.veshan_fountain.animations.flow;
    expect(flow.loop).toBe(true);
    expect(flow.fps).toBeGreaterThan(0);
    expect(flow.frames[0].length).toBeGreaterThanOrEqual(6);
  });

  // FS-R1SG7 §J R42: the adobe hut kit, the town house's pieces re-tinted over the same geometry, so
  // the wall cutter, planRoof and planGables lay each `adobe_` piece exactly where its timber twin goes
  it("carries an adobe_ twin of every timber house piece on group adobe, cut as the timber set's", () => {
    const timber = Object.keys(baked.sheets).filter((n) =>
      /^(wall_(back|front|exterior)_\w+_[xy]|post_(back|front)|door_head_[xy]|roof_(slope|ridge|gable_[xy]))$/.test(n),
    );
    expect(timber).toHaveLength(30);
    const cut = (name: string) => {
      const s = baked.sheets[name];
      return {
        frameWidth: s.frameWidth,
        frameHeight: s.frameHeight,
        anchor: s.anchor,
        light: s.light,
        animations: Object.fromEntries(
          Object.entries(s.animations as Record<string, { frames: unknown[][] }>).map(([k, a]) => [k, a.frames.map((d) => d.length)]),
        ),
      };
    };
    for (const name of timber) {
      const twin = baked.sheets[`adobe_${name}`];
      expect(twin?.atlas, `adobe_${name}`).toMatch(/^adobe-\d+$/);
      expect(twin.source, `adobe_${name}`).toMatch(/^authored: tools\/bake\/page\/models\/\w+\.js#\w+$/);
      expect(cut(`adobe_${name}`), name).toEqual(cut(name));
    }
  });

  // FS-R1SG7 §J R43: Ain Veshan's folk on a folk page after the committed ones, so folk-0 and
  // folk-1 keep their bytes; the robe build carries its sand palette as the plain clips
  it("carries the robe build and Tamsa on an appended folk page, each authored in folk.js", () => {
    for (const [name, fn] of [
      ["folk_resident_robe", "resident"],
      ["folk_spring_keeper", "springKeeper"],
    ]) {
      const sheet = baked.sheets[name];
      expect(sheet?.atlas, name).toMatch(/^folk-\d+$/);
      expect(["folk-0", "folk-1"], name).not.toContain(sheet.atlas);
      expect(sheet.source, name).toBe(`authored: tools/bake/page/characters/folk.js#${fn}`);
      expect(sheet.directions, name).toBe(8);
    }
    expect(Object.keys(baked.sheets.folk_resident_robe.animations).sort()).toEqual(
      ["idle", "idle_indigo", "idle_ochre", "walk", "walk_indigo", "walk_ochre"],
    );
    expect(Object.keys(baked.sheets.folk_spring_keeper.animations).sort()).toEqual(["idle", "walk"]);
  });

  it("has a generic fallback icon", () => {
    expect(baked.sheets.icon_generic).toBeDefined();
  });

  it("keeps every atlas within 4096²", () => {
    for (const [key, atlas] of Object.entries(baked.atlases) as [
      string,
      { width: number; height: number },
    ][]) {
      expect(atlas.width, key).toBeLessThanOrEqual(4096);
      expect(atlas.height, key).toBeLessThanOrEqual(4096);
    }
  });
});
