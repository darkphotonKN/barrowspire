import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";import { DIRECTION_ORDER, MASK_ENCODING, directionIndex, validateManifest } from "./manifest";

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

  it("rejects an anchor outside the frame", () => {
    rejects((m) => {
      m.sheets.brazier.anchor.y = 1.4;
    }, /brazier.*anchor/);
  });

  it("rejects a sheet missing its frame size", () => {
    rejects((m) => {
      delete (m.sheets.door as Partial<Fixture["sheets"]["door"]>).frameWidth;
    }, /door.*frameWidth/);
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

    it("rejects an animation atlas that is not a name", () => {
      rejects((m) => {
        spill(m);
        Object.assign(m.sheets.door.animations.open, { atlas: 1 });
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

  it("accepts a sheet without a mean colour: only ground sheets carry one", () => {
    const m = fixture();
    expect(m.sheets.door).not.toHaveProperty("mean");
    expect(validateManifest(m).ok).toBe(true);
  });

  it("rejects a mean colour channel outside 0..255", () => {
    rejects((m) => {
      m.sheets.ground_dirt.mean.g = 256;
    }, /ground_dirt.*mean/);
  });

  it("rejects a mean colour channel that is not an integer", () => {
    rejects((m) => {
      m.sheets.ground_dirt.mean.r = 12.5;
    }, /ground_dirt.*mean/);
  });

  it("rejects a mean colour missing a channel", () => {
    rejects((m) => {
      delete (m.sheets.ground_dirt.mean as { b?: number }).b;
    }, /ground_dirt.*mean/);
  });

  describe("a sheet's crown (head height, FS-2325V §C.9)", () => {
    // the door fixture: 70 px frame, anchor at 0.9, so the anchor sits 63 px down the frame
    const withCrown = (crown: unknown) => (m: Fixture) => {
      (m.sheets.door as { crown?: unknown }).crown = crown;
    };

    it("accepts a sheet without one: only characters and creatures carry it", () => {
      expect(fixture().sheets.door).not.toHaveProperty("crown");
      expect(validateManifest(fixture()).ok).toBe(true);
    });

    it("accepts a whole number of px up to the frame top above the anchor", () => {
      for (const crown of [1, 40, 63]) {
        const m = fixture();
        withCrown(crown)(m);
        expect(validateManifest(m).ok, String(crown)).toBe(true);
      }
    });

    it.each([0, -4, 12.5, "40"])("rejects a crown of %s", (crown) => {
      rejects(withCrown(crown), /door.*crown/);
    });

    it("rejects a crown above the frame's top", () => {
      rejects(withCrown(64), /door.*crown/);
    });
  });

  describe("a quadruped's body length (FS-X2F2H §H R61)", () => {
    // the door fixture: frames are 50 px wide
    const withLength = (length: unknown) => (m: Fixture) => {
      (m.sheets.door as { length?: unknown }).length = length;
    };

    it("accepts a sheet without one: only quadrupeds carry it", () => {
      expect(fixture().sheets.door).not.toHaveProperty("length");
      expect(validateManifest(fixture()).ok).toBe(true);
    });

    it("accepts a whole number of px up to the frame's width", () => {
      for (const length of [1, 30, 50]) {
        const m = fixture();
        withLength(length)(m);
        expect(validateManifest(m).ok, String(length)).toBe(true);
      }
    });

    it.each([0, -4, 12.5, "40", 51])("rejects a length of %s", (length) => {
      rejects(withLength(length), /door.*length/);
    });
  });

  describe("scale and trimmed on a sheet that does not walk (ADR-0058)", () => {
    it.each([
      ["scale", 2],
      ["trimmed", true],
    ])("rejects %s: only a character or creature sheet is read at its scale and trim", (key, value) => {
      rejects(
        (m) => Object.assign(m.sheets.brazier, { [key]: value }),
        new RegExp(`brazier: ${key} is read on character and creature sheets only \\(a sheet with a walk clip\\)`),
      );
    });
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

    it("accepts a whole scale that divides the frame, and none at all (1)", () => {
      for (const scale of [1, 2]) {
        const m = fixture();
        withScale(scale)(m);
        expect(validateManifest(m).ok, String(scale)).toBe(true);
      }
      expect(fixture().sheets.door).not.toHaveProperty("scale");
    });

    it.each([0, -2, 0.5, 1.25, 2.5, 3.5, "2", 5, null])("rejects a scale of %s", (scale) => {
      rejects(withScale(scale), /door.*scale/);
    });

    describe("at 1.5 (ADR-0076, FS-HF0WW § Change: Class sheets at 1.5x R29)", () => {
      // a 48 x 72 frame: 32 x 48 screen px at 1.5, 24 x 36 at 2, 16 x 24 at 3, 12 x 18 at 4
      const whole = { frameWidth: 48, frameHeight: 72 };

      it("accepts 1, 1.5, 2, 3 and 4 on a frame that is a whole number of screen px at each", () => {
        for (const scale of [1, 1.5, 2, 3, 4]) {
          const m = fixture();
          withScale(scale, whole)(m);
          const result = validateManifest(m);
          expect(result.ok ? [] : result.errors, String(scale)).toEqual([]);
        }
      });

      it("rejects a frame that is not a whole number of screen px at 1.5 (the door's 50 x 70)", () => {
        rejects(withScale(1.5), /door.*multiples of scale/);
        rejects(withScale(1.5, { frameWidth: 48, frameHeight: 70 }), /door.*multiples of scale/);
      });

      it("judges the crown and length in screen px at 1.5", () => {
        // the anchor at 0.9 of 72 px is 64.8 px, 43 screen px at 1.5
        const m = fixture();
        withScale(1.5, { ...whole, crown: 43 })(m);
        expect(validateManifest(m).ok).toBe(true);
        rejects(withScale(1.5, { ...whole, crown: 44 }), /door.*crown/);
        rejects(withScale(1.5, { ...whole, length: 33 }), /door.*length/);
      });
    });

    it("rejects a frame that is not a whole number of screen px", () => {
      rejects(withScale(3), /door.*multiples of scale/);
    });

    it("judges the crown in screen px: no higher than half the frame's px above the anchor at 2x", () => {
      const m = fixture();
      withScale(2, { crown: 32 })(m);
      expect(validateManifest(m).ok).toBe(true);
      rejects(withScale(2, { crown: 40 }), /door.*crown/);
    });

    it("judges a quadruped's length in screen px too", () => {
      const m = fixture();
      withScale(2, { length: 25 })(m);
      expect(validateManifest(m).ok).toBe(true);
      rejects(withScale(2, { length: 26 }), /door.*length/);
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

    it.each([false, "yes", 1])("rejects trimmed set to %s", (value) => {
      rejects(trimmed(undefined, { trimmed: value }), /door: trimmed must be true/);
    });

    it("rejects a frame of a trimmed sheet that does not record its cut", () => {
      rejects(trimmed([cut, undefined]), /door animation open: frame 0\/0 of a trimmed sheet needs its trim/);
    });

    it("rejects a cut on a frame of a sheet that is not trimmed", () => {
      rejects((m) => {
        Object.assign(m.sheets.door.animations.open.frames[0][0], { trim: cut });
      }, /door animation open: frame 0\/0 has a trim, but the sheet is not trimmed/);
    });

    it.each([
      ["no width", { ...cut, w: 0 }],
      ["a negative offset", { ...cut, x: -2 }],
      ["a fractional offset", { ...cut, y: 1.5 }],
      ["a missing height", { x: 0, y: 0, w: 10 }],
    ])("rejects a cut with %s", (_, bad) => {
      rejects(trimmed([bad as Cut, cut]), /door animation locked: frame 0\/0 trim needs integer/);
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

    it("at 1.5 accepts a cut on two screen px (3 sheet px) and rejects one off them (ADR-0076 Decision 3)", () => {
      // the door at 48 x 72 and 1.5 is 32 x 48 screen px; the cut (9, 18) 30 x 45 is (6, 12) 20 x 30
      const at1p5 = { scale: 1.5, frameWidth: 48, frameHeight: 72 };
      const third = { x: 9, y: 18, w: 30, h: 45 };
      accepts(trimmed([third, third], at1p5));
      for (const bad of [{ ...third, x: 10 }, { ...third, y: 20 }, { ...third, w: 32 }, { ...third, h: 44 }])
        rejects(trimmed([bad, third], at1p5), /locked: frame 0\/0 trim must be on whole screen px/);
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

  it("rejects a light with a non-positive radius", () => {
    rejects((m) => {
      m.sheets.brazier.light.radius = 0;
    }, /brazier.*light.*radius/);
  });

  it("rejects a light flicker outside 0..1", () => {
    rejects((m) => {
      m.sheets.brazier.light.flicker = 2;
    }, /brazier.*light.*flicker/);
  });

  it("rejects a sheet without a source", () => {
    rejects((m) => {
      m.sheets.door.source = "";
    }, /door.*source/);
  });

  it("rejects a sheet without a licence", () => {
    rejects((m) => {
      delete (m.sheets.brazier as Partial<Fixture["sheets"]["brazier"]>)
        .licence;
    }, /brazier.*licence/);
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

  it("rejects a manifest that does not record its direction order", () => {
    rejects((m) => {
      delete (m as Partial<Fixture>).facings;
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
      rejects(layered((s) => (s.fig_head.body = "fig_gone")), /sheet fig_head: a head layer must name its body sheet/);
      rejects(layered((s) => (s.fig_head.body = "door")), /sheet fig_head: a head layer must name its body sheet/);
    });

    it.each([
      ["frameWidth", (s: Record<string, Sheet>) => (s.fig_head.frameWidth = 52)],
      ["anchor", (s: Record<string, Sheet>) => (s.fig_head.anchor = { x: 0.5, y: 0.8 })],
      ["scale", (s: Record<string, Sheet>) => (s.fig_head.scale = 2)],
      ["clips", (s: Record<string, Sheet>) => delete (s.fig_head.animations as Record<string, unknown>).open],
    ])("rejects a head layer whose %s is not its body's", (_, edit) => {
      rejects(layered(edit), /sheet fig_head: must share fig_m's frame box/);
    });

    it("rejects a layer that is not masked, or on a page with no mask twin, and a mask twin that is not a png", () => {
      rejects(layered((s) => delete s.fig_m.masked), /sheet fig_m: a layer must be masked/);
      rejects(layered((_, m) => delete m.atlases["props-0"].mask), /sheet fig_head: atlas props-0 must have its mask twin/);
      rejects(layered((_, m) => (m.atlases["props-0"].mask = { image: "props-0_mask.webp", sha256: "b".repeat(64) })), /atlas props-0: mask must name a .png and its sha256/);
    });

    it("rejects a mask twin without the manifest recording what its bytes mean", () => {
      rejects(layered((_, m) => delete m.masks), /manifest: masks must be/);
      rejects(layered((_, m) => (m.masks = { format: "r8", values: { none: 0, skin: 1, hair: 2 } })), /manifest: masks must be/);
    });

    it("rejects an unknown layer, and a layer's links on a sheet of another kind", () => {
      rejects(layered((s) => (s.fig_m.layer = "legs")), /sheet fig_m: layer must be body or head/);
      rejects(layered((s) => (s.fig_m.body = "fig_m")), /sheet fig_m: body is a head layer's only/);
      rejects((m) => Object.assign(m.sheets.door, { masked: true }), /sheet door: masked must be true, on a layer only/);
    });

    it("accepts a body drawing another look's heads on their owner's frame box, in some of its clips, and rejects any other link (R45)", () => {
      const sharing = (more: (s: Record<string, Sheet>) => void = () => {}) =>
        layered((s) => {
          s.fig_sell = structuredClone({ ...s.fig_m, heads: "fig_m" }) as Sheet;
          more(s);
        });
      accepts(sharing());
      // a preview: one of the owner's clips
      accepts(sharing((s) => delete (s.fig_sell.animations as Record<string, unknown>).walk));
      rejects(sharing((s) => (s.fig_sell.heads = "fig_head")), /sheet fig_sell: heads must name a body sheet whose own head layers name it/);
      rejects(sharing((s) => (s.fig_sell.heads = "fig_gone")), /sheet fig_sell: heads must name a body sheet/);
      rejects(sharing((s) => (s.fig_head.heads = "fig_m")), /sheet fig_head: heads is a body sheet's only/);
      rejects(sharing((s) => (s.fig_sell.frameWidth = 999)), /sheet fig_sell: must share fig_m's frame box \(differs in frameWidth/);
      rejects(sharing((s) => (s.fig_sell.animations as unknown as Record<string, { frames: unknown[][] }>).walk.frames[0].pop()), /sheet fig_sell: must share fig_m's frame box \(differs in clips/);
    });

    it("records a wholly held-out frame empty, on a trimmed frame only (R8)", () => {
      accepts(layered((s) => Object.assign(s.fig_head.animations.open.frames[0][0], { empty: true })));
      rejects(layered((s) => Object.assign(s.fig_head.animations.open.frames[0][0], { empty: false })), /fig_head animation open: frame 0\/0 empty must be true/);
      rejects((m) => Object.assign(m.sheets.door.animations.open.frames[0][0], { empty: true }), /door animation open: frame 0\/0 empty must be true, on a trimmed frame/);
    });
  });

  it("rejects a direction order other than the one the client reads", () => {
    rejects((m) => {
      m.facings = ["n", "ne", "e", "se", "s", "sw", "w", "nw"];
    }, /facings/);
  });

  it("rejects something that is not a manifest at all", () => {
    const result = validateManifest("<html>404</html>");
    expect(result.ok).toBe(false);
  });
});

describe("direction order", () => {
  it("is the world compass, clockwise from east, as Facing8 names it", () => {
    expect(DIRECTION_ORDER).toEqual([
      "e",
      "se",
      "s",
      "sw",
      "w",
      "nw",
      "n",
      "ne",
    ]);
  });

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

  it("has a generic fallback icon", () => {
    expect(baked.sheets.icon_generic).toBeDefined();
  });

  it("records the direction order its 8-way sheets were baked in", () => {
    expect(baked.facings).toEqual([...DIRECTION_ORDER]);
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
