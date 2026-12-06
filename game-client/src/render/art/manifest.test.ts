import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { BARROW } from "@/utils/theme";
import { WORLD_PX_PER_TILE, projectedBounds, worldToScreen } from "@/render/iso/projection";
import {
  HUB_CAMERA_MARGIN,
  HUB_SIZE,
  HUB_SPIRE_FACADE,
  HUB_WASHING_LINE,
} from "@/render/world/hubKeepOut";
import { BAKE } from "@/render/world/bake";
import { castOffset } from "@/render/world/wallShadows";
import { ARCH_SHEET, UNLOCK_FRAMES } from "@/render/world/escapeDoor";
import { DIRECTION_ORDER, MASK_ENCODING, directionIndex, validateManifest } from "./manifest";
import { SCENE_SCOPED_GROUPS } from "./sceneArt";
import { RACE_APPEARANCE, RACE_IDS, type RaceId } from "@/data/raceAppearance";
import { decodePng } from "../../../tools/bake/lib/png.mjs";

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
  /**
   * The baked spec looks (FS-1J1CB R15): `char_<class>_<spec>`, every class sheet but its `_base`
   * and a layered figure's body sheets (FS-4X983 R11).
   */
  const specLooks = () =>
    Object.keys(baked.sheets).filter((name) => /^char_(knight|archer|wizard|mercenary)_(?!base$)(?!.*_[mf]$)/.test(name));
  /** The layered player figures' sheets (FS-4X983 §B): body sheets and head layers. */
  const layeredSheets = () => Object.keys(baked.sheets).filter((name) => baked.sheets[name].layer !== undefined);

  it("passes the validator", () => {
    const result = validateManifest(baked);
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it("records the 64x32 tile the projection uses", () => {
    expect(baked.tile).toEqual({ width: 64, height: 32 });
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
  describe("the escape door set into its chamber's back wall (FS-36KZS §G R38–R40)", () => {
    type ArchSheet = {
      atlas: string;
      directions: number;
      animations: Record<string, { fps: number; loop: boolean; frames: unknown[][] }>;
      source: string;
      frameWidth: number;
      frameHeight: number;
    };
    const arch = (): ArchSheet => baked.sheets[ARCH_SHEET];
    const FACINGS = ["s", "e", "n", "w"];

    it("bakes per facing its locked, unlocked and open looks and its unlock, in the order the client names them", () => {
      expect(arch(), ARCH_SHEET).toBeDefined();
      expect(arch().directions).toBe(1);
      expect(Object.keys(arch().animations)).toEqual(FACINGS.flatMap((f) => [`locked_${f}`, `unlocked_${f}`, `open_${f}`, `unlock_${f}`]));
      expect(arch().source).toBe("procedural: tools/bake/page/models/escapeDoor.js#escapeDoorArch");
    });

    it("bakes each look as one still frame and the unlock as the frames the client steps, played once", () => {
      for (const f of FACINGS) {
        for (const s of ["locked", "unlocked", "open"]) {
          expect(arch().animations[`${s}_${f}`].frames[0], `${s}_${f}`).toHaveLength(1);
          expect(arch().animations[`${s}_${f}`].fps).toBe(0);
        }
        expect(arch().animations[`unlock_${f}`].frames[0], `unlock_${f}`).toHaveLength(UNLOCK_FRAMES);
        expect(arch().animations[`unlock_${f}`].loop).toBe(false);
      }
    });

    it("packs it alone on a resident group of its own, so no committed atlas reflows", () => {
      const onGroup = Object.entries(baked.sheets as Record<string, { atlas: string }>).filter(([, s]) => s.atlas.replace(/-\d+$/, "") === "escape_door");
      expect(onGroup.map(([name]) => name)).toEqual([ARCH_SHEET]);
      expect(arch().atlas).toBe("escape_door-0");
      expect(SCENE_SCOPED_GROUPS.has("escape_door")).toBe(false);
    });

    it("stands no taller than a back wall and no wider than its chamber's three cells", () => {
      expect(arch().frameHeight).toBeLessThanOrEqual(Math.ceil(BAKE.WALL_BACK * BAKE.VPX) + 4 * baked.tile.height);
      expect(arch().frameWidth).toBeLessThanOrEqual(3 * 2 * baked.tile.width);
    });

    it("keeps the free-standing door, the way out's look, as it was", () => {
      for (const axis of ["x", "y"]) expect(Object.keys(baked.sheets[`escape_door_${axis}`].animations)).toEqual(["locked", "unlocked", "open"]);
    });
  });

  describe("the Tome of Filth and the Altar of Consecration (FS-3103M §H R23)", () => {
    type PropSheet = {
      atlas: string;
      frameWidth: number;
      frameHeight: number;
      anchor: { x: number; y: number };
      directions: number;
      animations: Record<string, { frames: unknown[][] }>;
      source: string;
      licence: string;
    };
    const prop = (name: string): PropSheet => baked.sheets[name];
    const atlasGroup = (key: string) => key.replace(/-\d+$/, "");

    it("bakes the tome as one still frame, and the altar's dormant and burned states framed together", () => {
      expect(prop("tome").directions).toBe(1);
      expect(Object.keys(prop("tome").animations)).toEqual(["default"]);
      expect(prop("tome").animations.default.frames[0]).toHaveLength(1);
      expect(Object.keys(prop("altar").animations)).toEqual(["dormant", "burned"]);
      for (const a of Object.values(prop("altar").animations)) expect(a.frames[0]).toHaveLength(1);
    });

    it("packs both on a resident atlas of their own, so no committed atlas reflows", () => {
      for (const name of ["tome", "altar"]) expect(atlasGroup(prop(name).atlas), name).toBe("summoning");
      expect(
        Object.entries(baked.sheets as Record<string, PropSheet>)
          .filter(([, s]) => atlasGroup(s.atlas) === "summoning")
          .map(([n]) => n)
          .sort(),
      ).toEqual(["altar", "tome"]);
    });

    it("draws both smaller than a chest: narrower, and standing lower over the anchor", () => {
      const chest = prop("chest");
      const standing = (s: PropSheet) => s.anchor.y * s.frameHeight;
      for (const name of ["tome", "altar"]) {
        expect(prop(name).frameWidth, name).toBeLessThan(chest.frameWidth);
        expect(standing(prop(name)), name).toBeLessThan(standing(chest));
      }
      expect(standing(prop("tome"))).toBeLessThan(standing(prop("altar")));
    });

    it("is modelled in code, under the project's licence", () => {
      for (const name of ["tome", "altar"]) {
        expect(prop(name).source).toBe(`procedural: tools/bake/page/models/interactables.js#${name}`);
        expect(prop(name).licence).toBe(baked.sheets.brazier.licence);
      }
    });

  });

  describe("the wandering merchant and the antidote's icon (FS-9JV5K §G R26)", () => {
    const atlasGroup = (key: string) => key.replace(/-\d+$/, "");

    it("bakes the merchant idle only, four frames at the folk's pace, looping, in eight facings", () => {
      const sheet = baked.sheets.npc_merchant;
      expect(sheet.directions).toBe(8);
      expect(Object.keys(sheet.animations)).toEqual(["idle"]);
      expect(sheet.animations.idle).toMatchObject({ fps: 3, loop: true });
      expect(sheet.animations.idle.frames).toHaveLength(8);
      for (const facing of sheet.animations.idle.frames) expect(facing).toHaveLength(4);
      expect(sheet.source).toBe("authored: tools/bake/page/characters/folk.js#merchant");
    });

    it("packs him alone on a group of his own, scene-scoped, so no committed atlas reflows", () => {
      expect(atlasGroup(baked.sheets.npc_merchant.atlas)).toBe("merchant");
      expect(SCENE_SCOPED_GROUPS.has("merchant")).toBe(true);
      const onGroup = Object.entries(baked.sheets as Record<string, { atlas: string }>)
        .filter(([, s]) => atlasGroup(s.atlas) === "merchant")
        .map(([n]) => n);
      expect(onGroup).toEqual(["npc_merchant"]);
    });

    it("bakes the antidote's icon on the resident icons atlas, one still frame like the potions'", () => {
      const icon = baked.sheets.icon_antidote;
      const potion = baked.sheets.icon_potion_health;
      expect(atlasGroup(icon.atlas)).toBe("icons");
      expect([icon.frameWidth, icon.frameHeight]).toEqual([potion.frameWidth, potion.frameHeight]);
      expect(icon.animations.default.frames).toEqual([[expect.any(Object)]]);
      expect(icon.source).toBe("procedural: tools/bake/page/models/items.js#antidote");
    });

    // §Change: The Restoring Draught D6 (I-9JV5K-7): its flask, baked beside the antidote
    it("bakes the Restoring Draught's icon on the resident icons atlas, one still frame like the potions'", () => {
      const icon = baked.sheets.icon_restoring_draught;
      const potion = baked.sheets.icon_potion_health;
      expect(atlasGroup(icon.atlas)).toBe("icons");
      expect([icon.frameWidth, icon.frameHeight]).toEqual([potion.frameWidth, potion.frameHeight]);
      expect(icon.animations.default.frames).toEqual([[expect.any(Object)]]);
      expect(icon.source).toBe("procedural: tools/bake/page/models/items.js#restoring_draught");
    });
  });

  describe("the encounters' cage and its key, added to the sealed props (FS-4EC7Z §H R36)", () => {
    const atlasGroup = (key: string) => key.replace(/-\d+$/, "");
    const sealed = () => Object.entries(baked.sheets as Record<string, { atlas: string }>).filter(([, s]) => atlasGroup(s.atlas) === "sealed");

    it("packs them on a page of their own after the floor's props, so the committed sealed-0 keeps its bytes", () => {
      expect(baked.sheets.cage.atlas).toBe("sealed-1");
      expect(baked.sheets.cage_key.atlas).toBe("sealed-1");
      expect(sealed().filter(([, s]) => s.atlas === "sealed-1").map(([n]) => n).sort()).toEqual(["cage", "cage_key"]);
    });

    it("frames the whole cage and its two layers together, so the layers lie on the whole", () => {
      const cage = baked.sheets.cage;
      expect(cage.directions).toBe(1);
      for (const state of ["shut", "open"])
        for (const layer of ["", "_back", "_front"]) expect(cage.animations[`${state}${layer}`].frames[0], `${state}${layer}`).toHaveLength(1);
      expect(cage.source).toBe("procedural: tools/bake/page/models/sealed.js#cage");
      expect(baked.sheets.cage_key.source).toBe("procedural: tools/bake/page/models/sealed.js#cageKey");
    });

    it("stands the cage a floor cell wide at most and taller than a delver, the key smaller than the stair key's stone", () => {
      const cage = baked.sheets.cage;
      // a crown is measured in screen px at 1x, as the cage's frame is baked
      expect(cage.frameWidth).toBeLessThanOrEqual(4 * baked.tile.width);
      expect(cage.frameHeight).toBeGreaterThan(baked.sheets.char_knight_base.crown);
      expect(baked.sheets.cage_key.frameWidth).toBeLessThan(baked.sheets.stair_key.frameWidth);
    });
  });

  describe("the encounter cast (FS-4EC7Z §H R36)", () => {
    /** The decoded px bytes the group's pages may hold (RGBA): the trimmed bake's 63.0 MB, with headroom. */
    const ENCOUNTER_DECODED_BUDGET = 70e6;
    const atlasGroup = (key: string) => key.replace(/-\d+$/, "");
    /** Each sheet, its variants' letters after the first, and its own clip. */
    const CAST: [string, string[], string | null][] = [
      ["npc_pilgrim", ["b", "c"], "cower"],
      ["npc_captive", ["b"], "bound"],
      ["npc_cutthroat", ["b"], null],
      ["npc_hooded_duelist", [], null],
      ["npc_debtor_knight", [], null],
    ];

    it("bakes each in eight facings: idle, walk, attack and death, its own clip, then each variant's", () => {
      for (const [name, letters, own] of CAST) {
        const sheet = baked.sheets[name];
        expect(sheet.directions, name).toBe(8);
        const clips = ["idle", "walk", "attack", "death", ...(own ? [own] : [])];
        expect(Object.keys(sheet.animations), name).toEqual([...clips, ...letters.flatMap((l) => clips.map((c) => `${c}_${l}`))]);
        expect(sheet.source, name).toMatch(/^authored: tools\/bake\/page\/characters\/encounter\.js#/);
      }
    });

    it("times the clips as the classes' and the folk's: a short breathing idle, the classes' walk, attack and death", () => {
      for (const [name] of CAST) {
        const a = baked.sheets[name].animations;
        expect(a.idle, name).toMatchObject({ fps: 3, loop: true });
        expect(a.idle.frames[0], name).toHaveLength(4);
        expect(a.walk, name).toMatchObject({ fps: 10, loop: true });
        expect(a.attack, name).toMatchObject({ fps: 12, loop: false });
        expect(a.attack.frames[0], name).toHaveLength(7);
        expect(a.death, name).toMatchObject({ loop: false });
      }
      expect(baked.sheets.npc_pilgrim.animations.cower).toMatchObject({ fps: 6, loop: true });
      expect(baked.sheets.npc_captive.animations.bound).toMatchObject({ fps: 3, loop: true });
    });

    it("packs them alone on their own scene-scoped group, so no committed atlas reflows", () => {
      expect(SCENE_SCOPED_GROUPS.has("encounter")).toBe(true);
      const onGroup = Object.entries(baked.sheets as Record<string, { atlas: string }>)
        .filter(([, s]) => atlasGroup(s.atlas) === "encounter")
        .map(([n]) => n)
        .sort();
      expect(onGroup).toEqual(CAST.map(([n]) => n).sort());
    });

    // ADR-0071 Consequences: an on-demand group's decoded pages are memory a run holds; untrimmed,
    // the cast's frames held 202 MB of mostly empty px
    it("trims every frame to its pixels, so the group's decoded pages stay in budget", () => {
      for (const [name] of CAST) expect(baked.sheets[name].trimmed, name).toBe(true);
      const pages = Object.entries(baked.atlases as Record<string, { width: number; height: number }>).filter(([k]) => atlasGroup(k) === "encounter");
      const decoded = pages.reduce((sum, [, a]) => sum + a.width * a.height * 4, 0);
      expect(decoded).toBeLessThanOrEqual(ENCOUNTER_DECODED_BUDGET);
    });

    it("measures each one's crown, where its plate and bar sit, at a townsman's height, no staff or blade over it", () => {
      const townsman = baked.sheets.folk_resident_trousers.crown;
      for (const [name] of CAST) {
        expect(baked.sheets[name].crown, name).toBeGreaterThanOrEqual(townsman * 0.9);
        expect(baked.sheets[name].crown, name).toBeLessThanOrEqual(townsman * 1.15);
      }
    });
  });

  describe("the sealed floor's props (FS-5FZ4J §K R57)", () => {
    type PropSheet = {
      atlas: string;
      frameWidth: number;
      frameHeight: number;
      anchor: { x: number; y: number };
      directions: number;
      animations: Record<string, { fps: number; loop: boolean; frames: unknown[][] }>;
      light?: { color: string; offset: { x: number; y: number } };
      source: string;
      licence: string;
    };
    const prop = (name: string): PropSheet => baked.sheets[name];
    const atlasGroup = (key: string) => key.replace(/-\d+$/, "");
    const GLYPHS = ["crow", "key", "flame", "eye", "serpent", "moon"];
    /** Every prop of R57 and the states the client plays, in bake order. */
    const SEALED: [string, string[]][] = [
      ["seal_lever", ["up", "down", ...GLYPHS.map((g) => `glyph_${g}`)]],
      ["pressure_plate", ["up", "pressed"]],
      ["stone_block", ["default"]],
      ["seal_brazier", ["cold", "lit"]],
      ["stair_key", ["default"]],
      ["bridge_lever", ["up", "down"]],
      ["mural", ["default"]],
      ["lore_shrine", ["default"]],
      ["gate_x", ["shut", "open"]],
      ["gate_y", ["shut", "open"]],
      ["pit_cell", ["open", "n", "w", "nw"]],
      ["bridge_cell", ["x", "y"]],
      ["secret_cracks", ["x", "y", "front_x", "front_y"]],
      ["trap_spike_plate", ["armed", "sprung"]],
      ["trap_dart_wall", ["armed", "sprung"]],
      ["trap_fire_jet", ["armed", "sprung"]],
      ["trap_tripwire", ["armed", "sprung"]],
      ["trap_gas_vent", ["armed", "sprung", "puff"]],
      ["healing_fountain", ["full", "dry"]],
      ["hallowed_altar", ["dormant", "prayed"]],
      // the encounters' cage and its key (FS-4EC7Z §H R36), on the group's second page
      ["cage", ["shut", "shut_back", "shut_front", "open", "open_back", "open_front"]],
      ["cage_key", ["default"]],
      // the Altar of Transferring Light (FS-544VP §F R34), on the group's third page
      ["transfer_altar", ["lit"]],
    ];

    it("bakes every prop with the states the client plays, framed together on one sheet", () => {
      for (const [name, states] of SEALED) {
        expect(prop(name), name).toBeDefined();
        expect(Object.keys(prop(name).animations), name).toEqual(states);
        expect(prop(name).directions, name).toBe(1);
      }
    });

    it("bakes each state as one still frame, and the gas vent's puff as a short effect that does not loop", () => {
      for (const [name, states] of SEALED)
        for (const state of states.filter((s) => s !== "puff")) {
          expect(prop(name).animations[state].frames[0], `${name}/${state}`).toHaveLength(1);
          expect(prop(name).animations[state].fps, `${name}/${state}`).toBe(0);
        }
      const puff = prop("trap_gas_vent").animations.puff;
      expect(puff.frames[0].length).toBeGreaterThan(3);
      expect(puff.fps).toBeGreaterThan(0);
      expect(puff.loop).toBe(false);
    });

    it("packs them on a resident atlas of their own, so no committed atlas reflows", () => {
      for (const [name] of SEALED) expect(atlasGroup(prop(name).atlas), name).toBe("sealed");
      expect(SCENE_SCOPED_GROUPS.has("sealed")).toBe(false);
      expect(
        Object.entries(baked.sheets as Record<string, PropSheet>)
          .filter(([, s]) => atlasGroup(s.atlas) === "sealed")
          .map(([n]) => n)
          .sort(),
      ).toEqual(SEALED.map(([n]) => n).sort());
    });

    it("reuses the run's brazier and the Altar of Consecration rather than copies of them", () => {
      expect(prop("seal_brazier").source).toBe(baked.sheets.brazier.source);
      expect(prop("hallowed_altar").source).toBe(baked.sheets.altar.source);
      expect(prop("seal_brazier").light).toEqual(baked.sheets.brazier.light);
      // the hallowed altar's candlelight, from a BARROW token
      expect(prop("hallowed_altar").light?.color).toBe("amberBright");
    });

    it("draws the hallowed altar and the Altar of Transferring Light on the Altar of Consecration's frame: recoloured, not resized", () => {
      const altar = prop("altar");
      for (const name of ["hallowed_altar", "transfer_altar"]) {
        expect(Math.abs(prop(name).frameWidth - altar.frameWidth), name).toBeLessThanOrEqual(4);
        expect(Math.abs(prop(name).frameHeight - altar.frameHeight), name).toBeLessThanOrEqual(4);
      }
    });

    // FS-544VP §F R34, R35: the same altar model in its `transferring` look, its held light in the
    // altar's own token, over the altar's top
    it("bakes the Altar of Transferring Light from the altar model, its light its own token over the altar", () => {
      const sent = prop("transfer_altar");
      expect(sent.source).toBe(baked.sheets.altar.source);
      expect(sent.light?.color).toBe("transferLight");
      expect(sent.light!.offset.y).toBeLessThan(0);
      expect(Math.abs(sent.light!.offset.x)).toBeLessThanOrEqual(2);
    });

    it("lays a gate piece, a pit cell and a bridge cell one floor cell (80 world px) wide", () => {
      // a cell's diamond: 80 world px is two 64 px tiles across, so 128 screen px, padded a little
      const cell = 2 * baked.tile.width;
      for (const name of ["pit_cell", "bridge_cell"]) {
        expect(prop(name).frameWidth, name).toBeGreaterThanOrEqual(cell);
        expect(prop(name).frameWidth, name).toBeLessThanOrEqual(cell + 12);
        expect(prop(name).anchor, name).toEqual({ x: 0.5, y: expect.closeTo(0.5, 1) });
      }
    });

    it("is modelled in code, under the project's licence", () => {
      for (const [name] of SEALED) {
        expect(prop(name).source, name).toMatch(/^procedural: tools\/bake\/page\/models\/(sealed|props|interactables)\.js#/);
        expect(prop(name).licence, name).toBe(baked.sheets.brazier.licence);
      }
    });
  });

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

  it("declares a light on each lit prop", () => {
    for (const name of [
      "brazier",
      "lamp_post",
      "wall_back_torch_x",
      "wall_back_window_y",
    ])
      expect(baked.sheets[name].light).toBeDefined();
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

  describe("effect textures and cursors (FS-KYPQ9 §B.10, §H.2)", () => {
    type Sheet = {
      frameWidth: number;
      frameHeight: number;
      anchor: { x: number; y: number };
      directions: number;
      animations: Record<string, { frames: unknown[][] }>;
      source: string;
      licence: string;
    };
    const sheet = (name: string): Sheet => baked.sheets[name];

    // sheet → the authoring function in tools/bake/page/models/fx.js
    const FX: [string, string][] = [
      ["fx_slash", "slash"],
      ["fx_dust", "dust"],
      ["fx_ember", "ember"],
      ["fx_smoke", "smoke"],
      ["fx_fire_core", "fireCore"],
      ["fx_scorch", "scorch"],
      ["fx_glow", "glow"],
      ["fx_escape_column", "escapeColumn"],
      ["fx_arrow", "arrow"],
      // the shimmer's glint and its core, and the invoked base's ground ring (FS-KZC92 R21)
      ["fx_glint", "glint"],
      ["fx_mote", "mote"],
      ["fx_ring", "ring"],
    ];
    const CURSORS: [string, string][] = [
      ["cursor_hand", "boneHand"],
      // the hand under a left press (FS-KYPQ9 § Change: The pressed hand, and the hand on the menus, P1)
      ["cursor_hand_pressed", "boneHandPressed"],
      ["cursor_strike", "strikeMark"],
    ];

    const isSet = (s: Sheet) => {
      expect(Number.isInteger(s.frameWidth) && s.frameWidth > 0).toBe(true);
      expect(Number.isInteger(s.frameHeight) && s.frameHeight > 0).toBe(true);
      expect(s.anchor.x).toBeGreaterThanOrEqual(0);
      expect(s.anchor.x).toBeLessThanOrEqual(1);
      expect(s.anchor.y).toBeGreaterThanOrEqual(0);
      expect(s.anchor.y).toBeLessThanOrEqual(1);
      expect(s.directions).toBe(1);
      const anims = Object.values(s.animations);
      expect(anims.length).toBeGreaterThan(0);
      for (const a of anims) {
        expect(a.frames).toHaveLength(1);
        expect(a.frames[0].length).toBeGreaterThan(0);
      }
    };

    it.each(FX)(
      "%s is baked with its geometry set, authored in models/fx.js#%s",
      (name, fn) => {
        const s = sheet(name);
        expect(s, name).toBeDefined();
        isSet(s);
        expect(s.source).toBe(`authored: tools/bake/page/models/fx.js#${fn}`);
        expect(s.licence).toBe(baked.sheets.brazier.licence);
      },
    );

    it.each(CURSORS)(
      "%s is a 32x32 cursor, authored in models/cursors.js#%s",
      (name, fn) => {
        const s = sheet(name);
        expect(s, name).toBeDefined();
        isSet(s);
        expect([s.frameWidth, s.frameHeight]).toEqual([32, 32]);
        expect(s.source).toBe(
          `authored: tools/bake/page/models/cursors.js#${fn}`,
        );
        expect(s.licence).toBe(baked.sheets.brazier.licence);
      },
    );

    it("puts the hand's hotspot on its fingertip, at the top left", () => {
      const { anchor } = sheet("cursor_hand");
      expect(anchor.x).toBeLessThan(0.35);
      expect(anchor.y).toBeLessThan(0.15);
    });

    it("clicks the pressed hand on the hand's own point (§ Change: The pressed hand, P2)", () => {
      expect(sheet("cursor_hand_pressed").anchor).toEqual(sheet("cursor_hand").anchor);
    });

    it("puts the strike-mark's hotspot at its centre", () => {
      expect(sheet("cursor_strike").anchor).toEqual({ x: 0.5, y: 0.5 });
    });

    it("keeps the effect textures and cursors on the fx atlas", () => {
      for (const [name] of [...FX, ...CURSORS])
        expect(baked.sheets[name].atlas, name).toMatch(/^fx-\d+$/);
    });
  });

  describe("hub town props and dressing (FS-KYPQ9 §A.1)", () => {
    type Sheet = {
      atlas: string;
      frameWidth: number;
      frameHeight: number;
      anchor: { x: number; y: number };
      directions: number;
      animations: Record<string, { frames: unknown[][] }>;
      light?: { color: string };
      source: string;
      licence: string;
    };
    const sheet = (name: string): Sheet => baked.sheets[name];

    // sheet → its authoring function in tools/bake/page/models/town.js, and its animations
    // with their frame counts (variants are picked by index in src/render/world/hubKeepOut.ts)
    const TOWN: [string, string, Record<string, number>][] = [
      ["market_stall", "marketStall", { variants: 3 }],
      ["cart", "cart", { default: 1 }],
      ["hay_cart", "hayCart", { default: 1 }],
      ["well", "well", { default: 1 }],
      ["crate", "crate", { default: 1 }],
      ["crate_stack", "crateStack", { default: 1 }],
      ["fence_x", "fenceSegment", { default: 1 }],
      ["fence_y", "fenceSegment", { default: 1 }],
      ["fence_post", "fencePost", { default: 1 }],
      ["water_trough", "waterTrough", { default: 1 }],
      ["woodpile", "woodpile", { default: 1 }],
      ["sacks", "sacks", { variants: 2 }],
      ["signpost", "signpost", { default: 1 }],
      ["washing_post", "washingPost", { default: 1 }],
      ["washing_line", "washingLine", { default: 1 }],
      ["flower_box", "flowerBox", { x: 1, y: 1 }],
      ["chimney", "chimney", { default: 1 }],
    ];

    it.each(TOWN)(
      "%s is baked, authored in models/town.js#%s, with its frames",
      (name, fn, frames) => {
        const s = sheet(name);
        expect(s, name).toBeDefined();
        expect(Number.isInteger(s.frameWidth) && s.frameWidth > 0).toBe(true);
        expect(Number.isInteger(s.frameHeight) && s.frameHeight > 0).toBe(true);
        expect(s.anchor.x).toBeGreaterThan(0);
        expect(s.anchor.x).toBeLessThan(1);
        expect(s.anchor.y).toBeGreaterThan(0);
        expect(s.anchor.y).toBeLessThanOrEqual(1);
        expect(s.directions).toBe(1);
        expect(
          Object.fromEntries(
            Object.entries(s.animations).map(([a, v]) => [a, v.frames[0].length]),
          ),
        ).toEqual(frames);
        expect(s.source).toBe(`authored: tools/bake/page/models/town.js#${fn}`);
        expect(s.licence).toBe(baked.sheets.brazier.licence);
        expect(s.atlas, name).toMatch(/^town-\d+$/);
      },
    );

    it("bakes no light into dressing: the lit props are the reused lamp post and brazier", () => {
      for (const [name] of TOWN) expect(sheet(name).light, name).toBeUndefined();
      for (const name of ["lamp_post", "brazier"]) {
        const light = sheet(name).light;
        expect(light, name).toBeDefined();
        expect(Object.keys(BARROW)).toContain(light!.color);
      }
    });

    it("bakes the washing line to span its posts, 80 world px (two tiles) along world x", () => {
      // the posts as the hub places them, and the line hung at their midpoint
      const [west, east] = HUB_WASHING_LINE.posts;
      const { line } = HUB_WASHING_LINE;
      const span = east.at.x - west.at.x;
      expect(span).toBe(80);
      expect([west.at.y, east.at.y]).toEqual([line.at.y, line.at.y]);
      expect(line.at.x).toBe(west.at.x + span / 2);

      // the bake model hangs its rope from -LINE_HALF to +LINE_HALF tile edges about its origin
      const model = readFileSync(
        join(__dirname, "../../../tools/bake/page/models/town.js"),
        "utf8",
      );
      const half = Number(/const LINE_HALF = ([\d.]+);/.exec(model)?.[1]);
      expect(2 * half * WORLD_PX_PER_TILE).toBe(span);

      // projected, the rope's west end lies the posts' half-distance left of the anchor: the
      // frame's left edge, give or take its padding and the rope's knot (the shadow falls east)
      const s = sheet("washing_line");
      const anchorX = s.anchor.x * s.frameWidth;
      const halfOnScreen = worldToScreen(span / 2, 0);
      expect(halfOnScreen).toEqual({
        x: baked.tile.width / 2,
        y: baked.tile.height / 2,
      });
      expect(anchorX).toBeGreaterThanOrEqual(halfOnScreen.x);
      expect(anchorX).toBeLessThanOrEqual(halfOnScreen.x + 8);
      expect(s.frameWidth - anchorX).toBeGreaterThanOrEqual(halfOnScreen.x);
    });
  });

  describe("the tower interior sheets (FS-8RBQY §D, §E.1–§E.3)", () => {
    type Sheet = {
      atlas: string;
      frameWidth: number;
      frameHeight: number;
      anchor: { x: number; y: number };
      directions: number;
      animations: Record<string, { frames: unknown[][] }>;
      light?: {
        offset: { x: number; y: number };
        radius: number;
        color: string;
        flicker: number;
      };
      mean?: { r: number; g: number; b: number };
      source: string;
      licence: string;
    };
    const sheet = (name: string): Sheet => baked.sheets[name];
    const frameCounts = (s: Sheet) =>
      Object.fromEntries(
        Object.entries(s.animations).map(([a, v]) => [a, v.frames[0].length]),
      );
    const EDGES = ["n", "e", "s", "w", "ne", "se", "sw", "nw"];
    const AXES = ["x", "y"];

    const GROUND = ["ground_flags", "ground_planks", "ground_dressed"];
    const PARTITION_BACK = [
      "plain",
      "pillar",
      "sconce",
      "banner",
      "cobweb",
    ].flatMap((v) => AXES.map((a) => `tower_wall_back_${v}_${a}`));
    const PARTITION_FRONT = ["plain", "pillar"].flatMap((v) =>
      AXES.map((a) => `tower_wall_front_${v}_${a}`),
    );
    const PARTITION_POSTS = ["tower_post_back", "tower_post_front"];
    const PERIMETER = [
      ...["plain", "slit"].flatMap((v) =>
        AXES.map((a) => `tower_perimeter_back_${v}_${a}`),
      ),
      ...AXES.map((a) => `tower_perimeter_front_plain_${a}`),
      "tower_perimeter_post_back",
      "tower_perimeter_post_front",
    ];
    const DRESSING = ["rubble", "bone_pile", "broken_crate", "roots", "chains"];
    const TOWER = [
      ...GROUND,
      "ground_flags_dirt",
      ...PARTITION_BACK,
      ...PARTITION_FRONT,
      ...PARTITION_POSTS,
      ...PERIMETER,
      ...DRESSING,
      "stairs_spiral",
      "stairs_down",
    ];
    const LIT = [
      ...AXES.map((a) => `tower_wall_back_sconce_${a}`),
      ...AXES.map((a) => `tower_perimeter_back_slit_${a}`),
      "stairs_spiral",
      "stairs_down",
    ];

    it.each(TOWER)(
      "%s is baked into the tower group, authored in tools/bake/page/",
      (name) => {
        const s = sheet(name);
        expect(s, name).toBeDefined();
        expect(s.atlas, name).toMatch(/^tower-\d+$/);
        expect(s.directions).toBe(1);
        expect(s.source).toMatch(
          /^authored: tools\/bake\/page\/[a-z/]+\.js#[a-zA-Z(), _]+$/,
        );
        expect(s.licence).toBe(baked.sheets.brazier.licence);
      },
    );

    // FS-2A6D8 §H R43: the stairs down came after, on a page of their own (catalogue `appendPage`),
    // so tower-0 kept its bytes
    it("fits every tower sheet on one 4096² page, and the stairs down on one after it", () => {
      const pages = Object.keys(baked.atlases).filter((k) =>
        k.startsWith("tower-"),
      );
      expect(pages.sort()).toEqual(["tower-0", "tower-1"]);
      for (const page of pages) {
        expect(baked.atlases[page].width).toBeLessThanOrEqual(4096);
        expect(baked.atlases[page].height).toBeLessThanOrEqual(4096);
      }
      for (const name of TOWER)
        expect(sheet(name).atlas, name).toBe(name === "stairs_down" ? "tower-1" : "tower-0");
    });

    it.each(GROUND)(
      "%s is a 64x32 ground tile with 4 variants and a measured mean",
      (name) => {
        const s = sheet(name);
        expect([s.frameWidth, s.frameHeight]).toEqual([64, 32]);
        expect(s.anchor).toEqual({ x: 0.5, y: 0.5 });
        expect(frameCounts(s)).toEqual({ variants: 4 });
        expect(s.mean).toEqual({
          r: expect.any(Number),
          g: expect.any(Number),
          b: expect.any(Number),
        });
      },
    );

    it("bakes the flags/dirt transition with the 8 edges of the grass/dirt one", () => {
      const s = sheet("ground_flags_dirt");
      expect(Object.keys(sheet("ground_grass_dirt").animations)).toEqual(EDGES);
      expect(frameCounts(s)).toEqual(
        Object.fromEntries(EDGES.map((e) => [e, 1])),
      );
      expect([s.frameWidth, s.frameHeight]).toEqual([64, 32]);
    });

    it.each([
      ...PARTITION_BACK.map((n) => [n, `wall_back_plain_${n.slice(-1)}`]),
      ...PARTITION_FRONT.map((n) => [n, `wall_front_plain_${n.slice(-1)}`]),
      ["tower_post_back", "post_back"],
      ["tower_post_front", "post_front"],
    ])(
      "%s shares the frame and anchor of %s, so cutWall geometry is unchanged",
      (name, today) => {
        const s = sheet(name);
        const t = sheet(today);
        expect([s.frameWidth, s.frameHeight, s.anchor]).toEqual([
          t.frameWidth,
          t.frameHeight,
          t.anchor,
        ]);
      },
    );

    it("stands the perimeter taller than a partition: px above the anchor", () => {
      const above = (s: Sheet) => s.anchor.y * s.frameHeight;
      for (const a of AXES) {
        expect(above(sheet(`tower_perimeter_back_plain_${a}`))).toBeGreaterThan(
          above(sheet(`tower_wall_back_plain_${a}`)),
        );
        expect(above(sheet(`tower_perimeter_back_slit_${a}`))).toBeGreaterThan(
          above(sheet(`tower_wall_back_plain_${a}`)),
        );
      }
      expect(above(sheet("tower_perimeter_post_back"))).toBeGreaterThan(
        above(sheet("tower_post_back")),
      );
    });

    it("declares a light on the sconces, the arrow slits and the stairs, and on nothing else", () => {
      for (const name of TOWER)
        if (LIT.includes(name)) {
          const light = sheet(name).light;
          expect(light, name).toBeDefined();
          expect(Object.keys(BARROW), name).toContain(light!.color);
        } else expect(sheet(name).light, name).toBeUndefined();
    });

    it("lights a sconce warm, an arrow slit faint and cold, and the stairs in a dim warm pool", () => {
      const warm = ["amber", "amberBright", "ember"];
      for (const a of AXES) {
        const sconce = sheet(`tower_wall_back_sconce_${a}`).light!;
        const slit = sheet(`tower_perimeter_back_slit_${a}`).light!;
        expect(warm).toContain(sconce.color);
        expect(["necrotic", "slateLight"]).toContain(slit.color);
        expect(slit.radius).toBeLessThan(sconce.radius);
        expect(slit.flicker).toBeLessThan(sconce.flicker);
      }
      const stairs = sheet("stairs_spiral").light!;
      expect(warm).toContain(stairs.color);
      expect(stairs.radius).toBeLessThan(
        sheet("tower_wall_back_sconce_x").light!.radius,
      );
    });

    // FS-2A6D8 §H R43: a way down, the spiral's opposite: it sinks into the floor where the spiral
    // rises out of it, in its own warm pool, no wider than the spiral's
    it("bakes the stairs down low, the spiral's opposite, in a warm pool no wider than the spiral's", () => {
      const down = sheet("stairs_down");
      const spiral = sheet("stairs_spiral");
      expect(frameCounts(down)).toEqual({ default: 1 });
      expect(down.source).toBe("authored: tools/bake/page/models/stairwell.js#stairsDown");
      // px above the anchor: a knee-high parapet against the spiral's drum
      const above = (s: Sheet) => s.anchor.y * s.frameHeight;
      expect(above(down)).toBeLessThan(above(spiral) / 3);
      expect(["amber", "amberBright", "ember"]).toContain(down.light!.color);
      expect(down.light!.radius).toBeLessThanOrEqual(spiral.light!.radius);
    });

    it("mirrors a y-axis light across the anchor, as the wall torches do", () => {
      for (const v of ["tower_wall_back_sconce", "tower_perimeter_back_slit"]) {
        const x = sheet(`${v}_x`).light!.offset;
        const y = sheet(`${v}_y`).light!.offset;
        expect(y).toEqual({ x: -x.x, y: x.y });
      }
    });
  });

  describe("the Spire's facade (FS-0XMCP §R15–§R17)", () => {
    const s = () => baked.sheets.spire_facade;
    const model = readFileSync(
      join(__dirname, "../../../tools/bake/page/models/spire.js"),
      "utf8",
    );
    /** A dimension of the model, read from its source as the washing line's is. */
    const dim = (name: string) => {
      const value = Number(new RegExp(`const ${name} = (-?[\\d.]+);`).exec(model)?.[1]);
      expect(Number.isFinite(value), name).toBe(true);
      return value;
    };

    it("is baked into its own spire group, authored in models/spire.js", () => {
      expect(s()).toBeDefined();
      expect(s().atlas).toMatch(/^spire-\d+$/);
      expect(s().directions).toBe(1);
      expect(Object.keys(s().animations)).toEqual(["default"]);
      expect(s().source).toBe("authored: tools/bake/page/models/spire.js#spireFacade");
      expect(s().licence).toBe(baked.sheets.brazier.licence);
    });

    it("declares one light, amber, at the door's threshold: its only amber", () => {
      expect(s().light).toMatchObject({ color: "amber" });
      // the threshold pool sits low on the door, just above the sprite's anchor
      expect(Math.abs(s().light.offset.x)).toBeLessThanOrEqual(baked.tile.width / 2);
      expect(s().light.offset.y).toBeLessThan(0);
      expect(s().light.offset.y).toBeGreaterThan(-2 * baked.tile.height * 2);
    });

    it("stands its tower's top above the hub camera's reach, so it is never on screen (R16)", () => {
      // the drum's rim, from the model: a circle of the top radius about (0, H, TOWER_Z)
      const H = dim("TOWER_H");
      const topRadius = dim("TOWER_R") - dim("TAPER");
      const z = dim("TOWER_Z");
      // the bake camera (tools/bake/page/projection.js): px per tile edge in the view plane, and
      // of height
      const K1 = baked.tile.width / 2 / Math.SQRT1_2;
      const VPX = K1 * Math.cos(Math.PI / 6);
      const anchor = worldToScreen(HUB_SPIRE_FACADE.at.x, HUB_SPIRE_FACADE.at.y);
      const centre = worldToScreen(0, z * WORLD_PX_PER_TILE).y + anchor.y - H * VPX;
      // a level circle projects to an ellipse r·K1·sin 30° tall: its lowest point is nearest us
      const rimLowest = centre + topRadius * K1 * Math.sin(Math.PI / 6);
      const reach = projectedBounds(HUB_SIZE.width, HUB_SIZE.height, HUB_CAMERA_MARGIN);
      expect(rimLowest).toBeLessThan(reach.y);
      // and the sprite's frame reaches that high: the bake drew the drum, not a stub
      const frameTop = anchor.y - s().anchor.y * s().frameHeight;
      expect(frameTop).toBeLessThan(rimLowest);
    });

    it("keeps the facade inside the camera's reach side to side, never past a corner", () => {
      const anchor = worldToScreen(HUB_SPIRE_FACADE.at.x, HUB_SPIRE_FACADE.at.y);
      const left = anchor.x - s().anchor.x * s().frameWidth;
      const reach = projectedBounds(HUB_SIZE.width, HUB_SIZE.height, HUB_CAMERA_MARGIN);
      expect(left).toBeGreaterThan(reach.x);
      expect(left + s().frameWidth).toBeLessThan(reach.x + reach.width);
    });
  });

  describe("the forest group's trees and dressing, which dress the Fen (FS-3QHQZ §C R24, R28, R30, FS-T1V3G §F R38)", () => {
    type Sheet = {
      atlas: string;
      frameHeight: number;
      anchor: { x: number; y: number };
      directions: number;
      animations: Record<string, { frames: unknown[][] }>;
      light?: unknown;
      source: string;
      licence: string;
    };
    const sheet = (name: string): Sheet => baked.sheets[name];
    /** px of a sheet standing above its anchor: how tall it reads on screen. */
    const standing = (name: string) =>
      sheet(name).anchor.y * sheet(name).frameHeight;

    // sheet → its authoring function in tools/bake/page/models/nature.js, and its variant count
    const FOREST: [string, string, number][] = [
      ["tree_dead", "deadTree", 2],
      ["tree_dead_snag", "deadSnag", 2],
      ["tree_oak_gloom", "oak", 2],
      ["tree_pine_gloom", "pine", 2],
      ["fern", "fern", 3],
      ["stump", "stump", 2],
      ["fallen_log", "fallenLog", 2],
      ["toadstools", "toadstools", 3],
    ];

    it.each(FOREST)(
      "%s is baked on the forest atlas, authored in models/nature.js#%s, with %i variants",
      (name, fn, variants) => {
        const s = sheet(name);
        expect(s, name).toBeDefined();
        expect(s.atlas).toMatch(/^forest-\d+$/);
        expect(s.directions).toBe(1);
        expect(Object.keys(s.animations)).toEqual(["variants"]);
        expect(s.animations.variants.frames[0]).toHaveLength(variants);
        expect(s.source).toBe(
          `procedural: tools/bake/page/models/nature.js#${fn}`,
        );
        expect(s.licence).toBe(baked.sheets.brazier.licence);
      },
    );

    it("bakes no light into a tree or a dressing prop: nothing in the forest glows", () => {
      for (const [name] of FOREST)
        expect(sheet(name).light, name).toBeUndefined();
    });

    it("keeps the dressing small and low beside the trees (R28)", () => {
      const shortestTree = Math.min(
        ...["tree_dead", "tree_oak_gloom", "tree_pine_gloom"].map(standing),
      );
      for (const name of ["fern", "stump", "fallen_log", "toadstools"])
        expect(standing(name), name).toBeLessThan(shortestTree / 3);
    });

    it("reuses the run's bone pile rather than baking another", () => {
      expect(sheet("bone_pile").atlas).toMatch(/^tower-\d+$/);
    });

  });

  describe("the Forlorn Fen's kit (FS-T1V3G §C R20, R22, R23, R25, R28)", () => {
    type Sheet = {
      atlas: string;
      frameWidth: number;
      frameHeight: number;
      directions: number;
      animations: Record<string, { frames: unknown[][] }>;
      light?: { color: string; radius: number; flicker: number };
      mean?: unknown;
      source: string;
      licence: string;
    };
    const sheet = (name: string): Sheet => baked.sheets[name];

    // sheet → its authoring file and function in tools/bake/page/, its animation and frame count
    const FEN: [string, string, string, number][] = [
      ["ground_bog_water", "ground.js#bog_water", "variants", 3],
      ["tree_drowned", "models/fen.js#drownedTree", "variants", 2],
      ["reeds", "models/fen.js#reeds", "variants", 3],
      ["wisp", "models/fen.js#wisp", "variants", 3],
      ["fallen_bell", "models/fen.js#fallenBell", "default", 1],
      ["drowned_saint", "models/fen.js#drownedSaint", "default", 1],
    ];

    it.each(FEN)(
      "%s is baked on the fen atlas, authored in tools/bake/page/%s",
      (name, file, anim, frames) => {
        const s = sheet(name);
        expect(s, name).toBeDefined();
        expect(s.atlas).toMatch(/^fen-\d+$/);
        expect(s.directions).toBe(1);
        expect(Object.keys(s.animations)).toEqual([anim]);
        expect(s.animations[anim].frames[0]).toHaveLength(frames);
        expect(s.source).toMatch(new RegExp(`^(procedural|authored): tools/bake/page/${file}$`));
        expect(s.licence).toBe(baked.sheets.brazier.licence);
      },
    );

    it("packs nothing else into the fen group, so no existing atlas reflows", () => {
      const names = FEN.map(([n]) => n);
      for (const [name, s] of Object.entries(baked.sheets) as [string, Sheet][])
        if (/^fen-/.test(s.atlas)) expect(names, name).toContain(name);
    });

    it("lays the bog water as a ground tile, its mean colour measured for the readability floor", () => {
      const s = sheet("ground_bog_water");
      expect([s.frameWidth, s.frameHeight]).toEqual([baked.tile.width, baked.tile.height]);
      expect(s.mean).toBeDefined();
    });

    it("lights the wisp alone, a cold necrotic pool of radius 150 with a 0.25 flicker", () => {
      expect(sheet("wisp").light).toMatchObject({ color: "necrotic", radius: 150, flicker: 0.25 });
      for (const [name] of FEN.filter(([n]) => n !== "wisp"))
        expect(sheet(name).light, name).toBeUndefined();
    });
  });

  describe("the clear water of the Road's stream and the Sands' oasis (FS-W7RM2, FS-RSRDG § Change: Owner review 2026-12-06)", () => {
    type Rgb = { r: number; g: number; b: number };
    const water = () => baked.sheets.ground_water;

    it("is a ground tile on the ground atlas, three variants, authored in tools/bake/page/ground.js", () => {
      const s = water();
      expect(s).toBeDefined();
      expect(s.atlas).toMatch(/^ground-\d+$/);
      expect([s.frameWidth, s.frameHeight]).toEqual([baked.tile.width, baked.tile.height]);
      expect(Object.keys(s.animations)).toEqual(["variants"]);
      expect(s.animations.variants.frames[0]).toHaveLength(3);
      expect(s.source).toBe("procedural: tools/bake/page/ground.js#water");
    });

    it("is water-coloured: its blue above its red, cooler than the grass it lies in, lighter than the Fen's bog", () => {
      const mean: Rgb = water().mean;
      const grass: Rgb = baked.sheets.ground_grass.mean;
      const bog: Rgb = baked.sheets.ground_bog_water.mean;
      expect(mean.b).toBeGreaterThan(mean.r);
      expect(mean.b - mean.r).toBeGreaterThan(grass.b - grass.r);
      expect(mean.r + mean.g + mean.b).toBeGreaterThan(bog.r + bog.g + bog.b);
    });
  });

  describe("the town interiors' props (FS-B0H2D §G R30)", () => {
    type Sheet = {
      atlas: string;
      frameWidth: number;
      frameHeight: number;
      anchor: { x: number; y: number };
      directions: number;
      animations: Record<string, { frames: unknown[][] }>;
      light?: {
        offset: { x: number; y: number };
        radius: number;
        color: string;
        flicker: number;
      };
      source: string;
      licence: string;
    };
    const sheet = (name: string): Sheet => baked.sheets[name];

    // sheet → its authoring function in tools/bake/page/models/interior.js, and its animations
    // with their frame counts (the counter runs along either world axis; the Inn's table comes
    // in its two server rects; stools and shelves carry variants, picked by index)
    const INTERIOR: [string, string, Record<string, number>][] = [
      ["counter", "counter", { x: 1, y: 1 }],
      ["inn_table", "innTable", { narrow: 1, wide: 1 }],
      ["stool", "stool", { variants: 2 }],
      ["inn_hearth", "innHearth", { default: 1 }],
      ["shelf", "shelf", { variants: 2 }],
      ["forge", "forge", { default: 1 }],
      ["anvil", "anvil", { default: 1 }],
    ];
    const LIT = ["inn_hearth", "forge"];

    it.each(INTERIOR)(
      "%s is baked, authored in models/interior.js#%s, with its frames",
      (name, fn, frames) => {
        const s = sheet(name);
        expect(s, name).toBeDefined();
        expect(Number.isInteger(s.frameWidth) && s.frameWidth > 0).toBe(true);
        expect(Number.isInteger(s.frameHeight) && s.frameHeight > 0).toBe(true);
        expect(s.anchor.x).toBeGreaterThan(0);
        expect(s.anchor.x).toBeLessThan(1);
        expect(s.anchor.y).toBeGreaterThan(0);
        expect(s.anchor.y).toBeLessThanOrEqual(1);
        expect(s.directions).toBe(1);
        expect(
          Object.fromEntries(
            Object.entries(s.animations).map(([a, v]) => [a, v.frames[0].length]),
          ),
        ).toEqual(frames);
        expect(s.source).toBe(`authored: tools/bake/page/models/interior.js#${fn}`);
        expect(s.licence).toBe(baked.sheets.brazier.licence);
        expect(s.atlas, name).toMatch(/^interior-\d+$/);
      },
    );

    it("packs nothing else into the interior group, so no existing atlas reflows", () => {
      for (const [name, s] of Object.entries(baked.sheets) as [string, Sheet][])
        if (/^interior-/.test(s.atlas))
          expect(INTERIOR.map(([n]) => n)).toContain(name);
    });

    it("declares a warm light on the Inn's hearth and the forge, and on nothing else", () => {
      const warm = ["amber", "amberBright", "ember"];
      for (const [name] of INTERIOR)
        if (LIT.includes(name)) {
          const light = sheet(name).light;
          expect(light, name).toBeDefined();
          expect(warm, name).toContain(light!.color);
          expect(light!.radius, name).toBeGreaterThan(0);
          // the fire sits above the floor: up the frame from the anchor, inside it
          expect(light!.offset.y, name).toBeLessThan(0);
          expect(sheet(name).anchor.y * sheet(name).frameHeight + light!.offset.y).toBeGreaterThan(0);
        } else expect(sheet(name).light, name).toBeUndefined();
    });

    it("reuses the crate and barrel, and bakes the Inn's tables to their rects beside the old table", () => {
      expect(sheet("table").atlas).toMatch(/^props-\d+$/);
      expect(sheet("inn_table").atlas).toMatch(/^interior-\d+$/);
      expect(sheet("barrel").atlas).toMatch(/^props-\d+$/);
      expect(sheet("crate").atlas).toMatch(/^town-\d+$/);
    });

    it("stands the counter and the forge taller than a stool, and the anvil low", () => {
      const standing = (name: string) => sheet(name).anchor.y * sheet(name).frameHeight;
      expect(standing("counter")).toBeGreaterThan(standing("stool"));
      expect(standing("forge")).toBeGreaterThan(standing("counter"));
      expect(standing("anvil")).toBeLessThan(standing("counter"));
    });

  });

  describe("the chapel's and the graveyard's props (FS-R4MYX §H R36)", () => {
    type Sheet = {
      atlas: string;
      frameWidth: number;
      frameHeight: number;
      anchor: { x: number; y: number };
      directions: number;
      animations: Record<string, { frames: unknown[][] }>;
      light?: unknown;
      source: string;
      licence: string;
    };
    const sheet = (name: string): Sheet => baked.sheets[name];
    const atlasGroup = (key: string) => key.replace(/-\d+$/, "");

    // sheet → its authoring function in tools/bake/page/models/chapel.js, and its animations with
    // their frame counts (a headstone's frames by state: intact rounded and gothic; weathered
    // cracked, leaning, chipped; broken stump and snapped. A wall tile's by axis: whole, crumbled)
    const CHAPEL: [string, string, Record<string, number>][] = [
      ["pew", "pew", { default: 1 }],
      ["chapel_altar", "chapelAltar", { default: 1 }],
      ["lectern", "lectern", { default: 1 }],
      ["dais", "dais", { default: 1 }],
      ["headstone", "headstone", { intact: 2, weathered: 3, broken: 2 }],
      ["grave_flowers", "graveFlowers", { fresh: 1, withered: 1 }],
      ["grave_mound", "graveMound", { default: 1 }],
      ["stone_cross", "stoneCross", { default: 1 }],
      ["graveyard_wall", "graveyardWall", { x: 2, y: 2 }],
      // the wayside calvary by the chapel's door (R41)
      ["wayside_cross", "waysideCross", { default: 1 }],
      // the west wall's hung dressing behind the Confessor, facing east as a painting on a west
      // wall does (§Change: The chapel's windows match inside and out, W9, W10): the murals'
      // frames by MURALS, the saint then the dead rising
      ["chapel_crucifix", "chapelCrucifix", { e: 1 }],
      ["chapel_mural", "chapelMural", { e: 2 }],
    ];

    // the chapel's own building (R42), authored in models/chapelBuilding.js: each piece by the
    // sheet it stands in for, which it must equal in frame size, anchor and animations
    const variants = { variants: 2 };
    const CHAPEL_BUILDING: [string, string, string][] = [
      ...(["back", "front"] as const).flatMap((h) =>
        ["plain", "pillar"].flatMap((k) =>
          ["x", "y"].map((a): [string, string, string] => [`chapel_wall_${h}_${k}_${a}`, "chapelWall", `tower_wall_${h}_${k}_${a}`]),
        ),
      ),
      ...["plain", "lancet", "buttress"].flatMap((k) =>
        ["x", "y"].map((a): [string, string, string] => [`chapel_wall_exterior_${k}_${a}`, "chapelExterior", `tower_wall_exterior_plain_${a}`]),
      ),
      ["chapel_post_back", "chapelPost", "tower_post_back"],
      ["chapel_post_front", "chapelPost", "tower_post_front"],
      ["chapel_door_head_x", "chapelDoorHead", "tower_door_head_x"],
      ["chapel_door_head_y", "chapelDoorHead", "tower_door_head_y"],
      ["chapel_roof_slope", "chapelRoofSlope", "roof_slope"],
      ["chapel_roof_ridge", "chapelRoofRidge", "roof_ridge"],
      // the lancet seen from inside (W8): a back piece, cut and framed exactly as the plain one
      ["chapel_wall_back_lancet_x", "chapelWall", "chapel_wall_back_plain_x"],
      ["chapel_wall_back_lancet_y", "chapelWall", "chapel_wall_back_plain_y"],
    ];
    const frameCounts = (s: Sheet) => Object.fromEntries(Object.entries(s.animations).map(([a, v]) => [a, v.frames[0].length]));

    it.each(CHAPEL)("%s is baked, authored in models/chapel.js#%s, with its frames", (name, fn, frames) => {
      const s = sheet(name);
      expect(s, name).toBeDefined();
      expect(Number.isInteger(s.frameWidth) && s.frameWidth > 0).toBe(true);
      expect(Number.isInteger(s.frameHeight) && s.frameHeight > 0).toBe(true);
      expect(s.anchor.x).toBeGreaterThan(0);
      expect(s.anchor.x).toBeLessThan(1);
      expect(s.anchor.y).toBeGreaterThan(0);
      expect(s.anchor.y).toBeLessThanOrEqual(1);
      expect(s.directions).toBe(1);
      expect(Object.fromEntries(Object.entries(s.animations).map(([a, v]) => [a, v.frames[0].length]))).toEqual(frames);
      expect(s.source).toBe(`authored: tools/bake/page/models/chapel.js#${fn}`);
      expect(s.licence).toBe(baked.sheets.brazier.licence);
      expect(s.atlas, name).toMatch(/^chapel-\d+$/);
    });

    it.each(CHAPEL_BUILDING)(
      "%s is baked from models/chapelBuilding.js#%s, cut and framed exactly as %s (R42)",
      (name, fn, counterpart) => {
        const s = sheet(name);
        const c = sheet(counterpart);
        expect(s, name).toBeDefined();
        expect(s.source).toBe(`authored: tools/bake/page/models/chapelBuilding.js#${fn}`);
        expect(s.atlas, name).toMatch(/^chapel-\d+$/);
        expect([s.frameWidth, s.frameHeight]).toEqual([c.frameWidth, c.frameHeight]);
        expect(s.anchor).toEqual(c.anchor);
        expect(frameCounts(s)).toEqual(frameCounts(c));
      },
    );

    it("bakes two variants of every wall piece, as the tower's, and the inside kinds plain and pillar (and a lancet on the back wall, W8), the outside plain, lancet and buttress (R23)", () => {
      for (const [name] of CHAPEL_BUILDING.filter(([n]) => n.startsWith("chapel_wall_"))) expect(frameCounts(sheet(name)), name).toEqual(variants);
      const kinds = (stem: string) =>
        Object.keys(baked.sheets)
          .filter((n) => n.startsWith(stem) && n.endsWith("_x"))
          .map((n) => n.slice(stem.length, -2))
          .sort();
      expect(kinds("chapel_wall_back_")).toEqual(["lancet", "pillar", "plain"]);
      expect(kinds("chapel_wall_front_")).toEqual(["pillar", "plain"]);
      expect(kinds("chapel_wall_exterior_")).toEqual(["buttress", "lancet", "plain"]);
      // no stone cap: the chapel has a roof
      expect(baked.sheets.chapel_cap).toBeUndefined();
    });

    it.each(["x", "y"])(
      "bakes chapel_roof_gable_%s with the town gable's animations, each the plain piece then the apex piece with the rose window and the cross (R42)",
      (axis) => {
        const s = sheet(`chapel_roof_gable_${axis}`);
        const town = sheet(`roof_gable_${axis}`);
        expect(s.source).toBe("authored: tools/bake/page/models/chapelBuilding.js#chapelGable");
        expect(s.atlas).toMatch(/^chapel-\d+$/);
        expect(Object.keys(s.animations)).toEqual(Object.keys(town.animations));
        for (const a of Object.keys(s.animations)) expect(s.animations[a].frames[0].length, a).toBe(2);
        // as wide as a masonry end wall's piece, standing on its foot as the town's does, and taller
        // than the town's by the cross on the apex
        expect(s.frameWidth).toBeGreaterThanOrEqual(town.frameWidth);
        const standing = (x: Sheet) => x.anchor.y * x.frameHeight;
        expect(standing(s) - standing(town)).toBeGreaterThan(BAKE.VPX);
        // how far the cross stands over the ridge row is R39's: hubCover.test.ts derives the
        // chapel's RIDGE_ALLOWANCE from this frame
      },
    );

    it("packs them into a resident group of their own, so no existing atlas reflows and the hub draws them without a scene change", () => {
      const ours = [...CHAPEL.map(([n]) => n), ...CHAPEL_BUILDING.map(([n]) => n), "chapel_roof_gable_x", "chapel_roof_gable_y", "chapel_tower"];
      for (const [name, s] of Object.entries(baked.sheets) as [string, Sheet][])
        if (atlasGroup(s.atlas) === "chapel") expect(ours).toContain(name);
      expect(SCENE_SCOPED_GROUPS.has("chapel")).toBe(false);
    });

    it("hangs the crucifix and the murals as the paintings hang: wall-hung with no ground shadow, so each frame stays as wide right of its anchor as left (W9, W10)", () => {
      // the key light (tools/bake/page/shadow.js KEY_LIGHT [-1, 2.83, 1]) throws a point h up to
      // (+h/2.83, −h/2.83) in world x and y, screen right; the bake frames a shadowed sheet round
      // its shadow too, so a piece hung 1.5 to 3.3 tiles up would reach some 40 to 75 px further
      // right of its anchor than left. Without one, a panel along the wall frames about its anchor.
      const right = (name: string) => (1 - sheet(name).anchor.x) * sheet(name).frameWidth;
      const left = (name: string) => sheet(name).anchor.x * sheet(name).frameWidth;
      for (const name of ["painting", "chapel_crucifix", "chapel_mural"]) expect(right(name) - left(name), name).toBeLessThanOrEqual(4);
    });

    it("paints the mural's two frames as two scenes: most of their opaque pixels differ (W10)", () => {
      const s = sheet("chapel_mural");
      const atlas = decodePng(readFileSync(join(__dirname, "../../../public/art", baked.atlases[s.atlas].image)));
      const [a, b] = s.animations.e.frames[0] as { x: number; y: number }[];
      let opaque = 0;
      let differ = 0;
      for (let y = 0; y < s.frameHeight; y++)
        for (let x = 0; x < s.frameWidth; x++) {
          const i = ((a.y + y) * atlas.width + a.x + x) * 4;
          const j = ((b.y + y) * atlas.width + b.x + x) * 4;
          if (atlas.rgba[i + 3] < 255 || atlas.rgba[j + 3] < 255) continue;
          opaque++;
          const d = Math.abs(atlas.rgba[i] - atlas.rgba[j]) + Math.abs(atlas.rgba[i + 1] - atlas.rgba[j + 1]) + Math.abs(atlas.rgba[i + 2] - atlas.rgba[j + 2]);
          if (d > 24) differ++;
        }
      expect(opaque).toBeGreaterThan(1000);
      expect(differ / opaque).toBeGreaterThan(0.5);
    });

    it("lights none of them: the chapel's light is the reused candelabra's (R15); its lancets and rose windows are dark glass (R23)", () => {
      for (const [name] of CHAPEL) expect(sheet(name).light, name).toBeUndefined();
      for (const [name] of CHAPEL_BUILDING) expect(sheet(name).light, name).toBeUndefined();
      for (const axis of ["x", "y"]) expect(sheet(`chapel_roof_gable_${axis}`).light).toBeUndefined();
      // nor the bell tower: its belfry is unlit (§Change: the bell tower, T15)
      expect(sheet("chapel_tower").light).toBeUndefined();
      expect(sheet("candelabra").light).toBeDefined();
      // the chapel's altar is its own sheet: `altar` stays the run's Altar of Consecration
      expect(atlasGroup(sheet("altar").atlas)).toBe("summoning");
    });

    // the rect each sheet stands on, world px (x × y) about its spot (R12, R14; the bell tower's
    // 140 × 140 wall, §Change: the bell tower, T6, T24); the mound's
    // heap is rounded, never reaching its rect's corners (tools/bake/page/models/chapel.test.mjs
    // holds it inside 50 × 28)
    const FOOTPRINTS: [string, number, number][] = [
      ["pew", 20, 100],
      ["chapel_altar", 30, 80],
      ["lectern", 20, 20],
      ["dais", 130, 200],
      ["chapel_tower", 140, 140],
      ["wayside_cross", 40, 40],
    ];

    it.each(FOOTPRINTS)("frames %s round its %i × %i footprint, the anchor on its centre", (name, w, h) => {
      const s = sheet(name);
      const ax = s.anchor.x * s.frameWidth;
      const ay = s.anchor.y * s.frameHeight;
      for (const [cx, cy] of [
        [-w / 2, -h / 2],
        [w / 2, -h / 2],
        [w / 2, h / 2],
        [-w / 2, h / 2],
      ]) {
        const p = worldToScreen(cx, cy);
        expect(ax + p.x, `${name} corner ${cx},${cy}`).toBeGreaterThanOrEqual(0);
        expect(ax + p.x, `${name} corner ${cx},${cy}`).toBeLessThanOrEqual(s.frameWidth);
        expect(ay + p.y, `${name} corner ${cx},${cy}`).toBeGreaterThanOrEqual(0);
        expect(ay + p.y, `${name} corner ${cx},${cy}`).toBeLessThanOrEqual(s.frameHeight);
      }
    });

    it("lays the dais flat, standing hardly above its own footprint's diamond (R14)", () => {
      const s = sheet("dais");
      const top = -worldToScreen(-65, -100).y;
      expect(s.anchor.y * s.frameHeight).toBeLessThanOrEqual(top + 10);
    });

    it("stands the stone cross over every headstone, the graveyard wall under them", () => {
      const standing = (name: string) => sheet(name).anchor.y * sheet(name).frameHeight;
      expect(standing("stone_cross")).toBeGreaterThan(standing("headstone"));
      expect(standing("graveyard_wall")).toBeLessThan(standing("headstone"));
    });

    describe("the bell tower (§Change: The chapel moves to the far left and gains a bell tower, T17, T24, T25)", () => {
      // the east gable's cross tops out 9.7 tile edges over the ground (T24); the tower's stands
      // at least 2.5 over that
      const GABLE_CROSS = 9.7;

      it("bakes chapel_tower as one prop frame on the chapel's atlas, authored in models/chapelTower.js", () => {
        const s = sheet("chapel_tower");
        expect(s, "chapel_tower").toBeDefined();
        expect(s.source).toBe("authored: tools/bake/page/models/chapelTower.js#chapelTower");
        expect(s.licence).toBe(baked.sheets.brazier.licence);
        expect(s.atlas).toMatch(/^chapel-\d+$/);
        expect(s.directions).toBe(1);
        expect(frameCounts(s)).toEqual({ default: 1 });
      });

      it("drops the belfry sheet: the bell hangs in the tower (T17)", () => {
        expect(baked.sheets.belfry).toBeUndefined();
      });

      it("puts the anchor on the footprint's centre and bakes no ground shadow: the frame stays as wide right of its anchor as left, a hair past the footprint's diamond", () => {
        const s = sheet("chapel_tower");
        const ax = s.anchor.x * s.frameWidth;
        const half = worldToScreen(70, -70).x;
        // a ground shadow of a tower this tall would run hundreds of px screen-right of it
        expect(ax).toBeLessThanOrEqual(half + 12);
        expect(s.frameWidth - ax).toBeLessThanOrEqual(half + 12);
        // the footprint's near (south-east) corner lies inside the frame, under the anchor
        const ay = s.anchor.y * s.frameHeight;
        expect(s.frameHeight - ay).toBeGreaterThanOrEqual(worldToScreen(70, 70).y);
        expect(s.frameHeight - ay).toBeLessThanOrEqual(worldToScreen(70, 70).y + 12);
      });

      it("stands its cross at least 2.5 tile edges over the east gable's cross (T24)", () => {
        const s = sheet("chapel_tower");
        // the drawn top over the origin: the frame's top is the cross's, a pad above it
        expect(s.anchor.y * s.frameHeight).toBeGreaterThanOrEqual((GABLE_CROSS + 2.5) * BAKE.VPX);
        // as built (A4): the cross's top about 15.1 edges, the tower raised so its whole belfry
        // clears the chapel's roof
        expect(s.anchor.y * s.frameHeight).toBeGreaterThanOrEqual(14.5 * BAKE.VPX);
        expect(s.anchor.y * s.frameHeight).toBeLessThanOrEqual(16 * BAKE.VPX);
      });
    });

    it("stands the wayside cross tall, over a body's height and the graveyard's stone cross (R41)", () => {
      const standing = (name: string) => sheet(name).anchor.y * sheet(name).frameHeight;
      expect(standing("wayside_cross")).toBeGreaterThan(baked.sheets.folk_spirewarden.crown);
      expect(standing("wayside_cross")).toBeGreaterThan(standing("stone_cross"));
    });
  });

  describe("characters and creatures (FS-2325V §E)", () => {
    const CAST = [
      "char_knight_base",
      "char_archer_base",
      "char_wizard_base",
      "char_mercenary_base",
      "creature_ghoul_base",
      "creature_troll_base",
      "creature_zombie_base",
      "creature_ghost_base",
      "creature_barrow_thrall_base",
      "creature_spire_wraith_base",
      "creature_bone_archer_base",
    ];

    /**
     * Clips a sheet carries beyond the four: the Mercenary's guard (FS-MAMHR §G.35) and a
     * re-baked class's run (FS-JS7C8 §A; no standalone backpedal). No class carries an attack on
     * the move now (FS-HF0WW's and FS-3V7GC's, retired by FS-JS7C8 § Change: The knight's sprint,
     * and the attack-on-the-move clips retired R149).
     */
    // and each class its roll, last (FS-7P736 R15)
    const OWN_CLIPS: Record<string, string[]> = {
      // his sprint dropped his attacks on the move, the last class's (FS-JS7C8 § Change: The knight's sprint, and the attack-on-the-move clips retired R149)
      char_knight_base: ["run", "roll"],
      // her sprint dropped her attacks on the move (FS-JS7C8 § Change: The archer's sprint and low-ready bow R79)
      char_archer_base: ["run", "roll"],
      // her sprint and pointed cast dropped her attacks on the move (FS-JS7C8 § Change: The wizard's sprint and pointed cast R131)
      char_wizard_base: ["run", "roll"],
      // his sprint dropped his attacks on the move, the parry kept (FS-JS7C8 § Change: The mercenary's sprint and trailing sword R107)
      char_mercenary_base: ["parry", "run", "roll"],
    };
    /** The class sheets re-baked with the run, at 1.5x (FS-JS7C8 slices 12, 7, 6, 8). */
    const RUNNING = ["char_archer_base", "char_wizard_base", "char_knight_base", "char_mercenary_base"];

    it.each(CAST)("%s has 8-way idle, walk, attack and death", (name) => {
      const sheet = baked.sheets[name];
      expect(sheet, name).toBeDefined();
      expect(sheet.directions).toBe(8);
      expect(Object.keys(sheet.animations)).toEqual([
        "idle",
        "walk",
        "attack",
        "death",
        ...(OWN_CLIPS[name] ?? []),
      ]);
      for (const anim of Object.values(sheet.animations) as {
        frames: unknown[][];
      }[]) {
        expect(anim.frames).toHaveLength(8);
        expect(anim.frames[0].length).toBeGreaterThan(1);
      }
    });

    it.each(CAST)(
      "%s is authored in code, under the project's licence",
      (name) => {
        const sheet = baked.sheets[name];
        expect(sheet.source).toMatch(/^authored: tools\/bake\/page\//);
        expect(sheet.licence).toBe(baked.sheets.brazier.licence);
      },
    );

    it.each(CAST)(
      "%s records its head height, below the padded frame's top (FS-2325V §C.9)",
      (name) => {
        const sheet = baked.sheets[name];
        const anchorPx = sheet.anchor.y * sheet.frameHeight;
        expect(Number.isInteger(sheet.crown), name).toBe(true);
        // a head, not a stub: at least a tile tall
        expect(sheet.crown).toBeGreaterThan(baked.tile.height);
        // frames are padded for attack and death poses, so the idle head sits below the top
        expect(sheet.crown).toBeLessThan(anchorPx);
      },
    );

    it("records a crown only on sheets that stand and idle", () => {
      for (const [name, sheet] of Object.entries(baked.sheets) as [
        string,
        { crown?: number; animations: Record<string, unknown> },
      ][])
        if (sheet.crown !== undefined)
          expect(sheet.animations, name).toHaveProperty("idle");
    });

    it("bakes the four classes at 1.5x, each on one page of its own group (FS-HF0WW § Change: Class sheets at 1.5x R34, R35)", () => {
      const scales = Object.fromEntries(
        Object.entries(baked.sheets as Record<string, { scale?: number }>)
          .filter(([, sheet]) => sheet.scale !== undefined)
          .map(([name, sheet]) => [name, sheet.scale]),
      );
      // each class and each of its baked spec looks (FS-1J1CB R9: a look keeps its class's scale)
      expect(scales).toEqual({
        char_archer_base: 1.5,
        char_knight_base: 1.5,
        char_mercenary_base: 1.5,
        char_wizard_base: 1.5,
        ...Object.fromEntries(specLooks().map((name) => [name, 1.5])),
        // a layered figure keeps its class's scale (FS-4X983 R8)
        ...Object.fromEntries(layeredSheets().map((name) => [name, 1.5])),
      });
      for (const group of ["archer", "wizard", "knight", "mercenary"]) {
        const sheet = baked.sheets[`char_${group}_base`] as { atlas: string; animations: Record<string, { atlas?: string }> };
        expect(sheet.atlas, group).toBe(`${group}-0`);
        for (const [name, a] of Object.entries(sheet.animations)) expect(a.atlas, `${group} ${name}`).toBeUndefined();
        // alone on its page: a layered figure in its group is packed after it (FS-4X983 R44)
        const onPage = Object.keys(baked.sheets).filter((name) => baked.sheets[name].atlas === `${group}-0`);
        expect(onPage, group).toEqual([`char_${group}_base`]);
      }
    });

    // and the encounter cast's, for its on-demand group's memory (FS-4EC7Z §H R36, ADR-0071 Consequences)
    it("trims the four classes' frames, their spec looks' and the encounter cast's, and only theirs (FS-HF0WW, FS-3V7GC)", () => {
      const trimmed = Object.entries(baked.sheets as Record<string, { trimmed?: boolean }>)
        .filter(([, sheet]) => sheet.trimmed)
        .map(([name]) => name);
      // and the Road's bandits, cut from the encounter cast's rig (FS-W7RM2 §G R34)
      const encounterCast = ["npc_pilgrim", "npc_captive", "npc_cutthroat", "npc_hooded_duelist", "npc_debtor_knight", "npc_bandit_cutthroat", "npc_bandit_archer", "npc_bandit_brute"];
      expect(trimmed.sort()).toEqual(
        ["char_archer_base", "char_knight_base", "char_mercenary_base", "char_wizard_base", ...specLooks(), ...layeredSheets(), ...encounterCast].sort(),
      );
    });

    it.each(RUNNING)("gives %s a run: 8 frames, looping, in the 8 facings, at 1.5x and trimmed (FS-JS7C8 R1)", (name) => {
      const sheet = baked.sheets[name];
      expect(sheet.scale).toBe(1.5);
      expect(sheet.trimmed).toBe(true);
      const a = sheet.animations.run;
      expect(a).toBeDefined();
      expect(a.loop).toBe(true);
      expect(a.frames).toHaveLength(8);
      for (const dir of a.frames) expect(dir).toHaveLength(8);
    });

    it.each(RUNNING)("gives %s no standalone backpedal (FS-JS7C8 R8)", (name) => {
      expect(baked.sheets[name].animations).not.toHaveProperty("backpedal");
    });

    /**
     * The knight's frame box ceiling (FS-JS7C8 § Change: The knight's sprint, and the
     * attack-on-the-move clips retired R151, K5): his box and anchor no larger than before the
     * change in either dimension, so a tune round cannot grow either unseen. Integrated with
     * Looks v2 (2026-11-23): the looks' ceilings are their Looks v2 boxes (main 697260c6), which
     * the integrated bake matches exactly; the Berserker's heavy axes and pelt grew his from 267 × 240
     * and the Guardian's bigger shield cut his to 255 × 219 there, not the sprint. The roll (FS-7P736
     * R15, I-7P736-3) turns him over, his cloak flung round him, and grew the base's from 276 × 228
     * (anchor 114, 168) and the Guardian's from 255 × 219 (105, 165) to these, its own bake; the
     * Berserker's held. The slower roll (2/3 s, the clip at 12 fps, 2026-11-29) gives the cloth sim a
     * longer step, which flings the Guardian's cloak wider: 270 → 282 wide, his height and anchor
     * under the old ceiling; the base's shrank and the Berserker's held.
     */
    const KNIGHT_BOX: [string, { width: number; height: number; x: number; y: number }][] = [
      ["char_knight_base", { width: 279, height: 234, x: 117, y: 174 }],
      ["char_knight_guardian", { width: 282, height: 243, x: 120, y: 180 }],
      ["char_knight_berserker", { width: 291, height: 258, x: 117, y: 195 }],
    ];
    it.each(KNIGHT_BOX)("keeps %s's frame box and anchor within the pre-change ones (FS-JS7C8 R151, K5)", (name, max) => {
      const sheet = baked.sheets[name];
      expect(sheet.frameWidth, `${name} width`).toBeLessThanOrEqual(max.width);
      expect(sheet.frameHeight, `${name} height`).toBeLessThanOrEqual(max.height);
      expect(Math.round(sheet.anchor.x * sheet.frameWidth), `${name} anchor x`).toBeLessThanOrEqual(max.x);
      expect(Math.round(sheet.anchor.y * sheet.frameHeight), `${name} anchor y`).toBeLessThanOrEqual(max.y);
    });

    /**
     * The wizard's frame box ceiling (FS-JS7C8 § Change: The wizard's sprint and pointed cast R130,
     * E2 (b)): no taller than before the change, and no wider than the pointed cast baked it, so a
     * tune round cannot grow either unseen. Integrated with Looks v2 (2026-11-23): the looks keep
     * Looks v2's staff cast, not the pointed one (the owner: 「如果有改武器就套用main的」), so their
     * ceilings are their Looks v2 boxes (main 697260c6), which the integrated bake matches exactly:
     * the warding staff stands over her crown and the brazier rod rides high.
     */
    const WIZARD_BOX: [string, { width: number; height: number }][] = [
      ["char_wizard_base", { width: 234, height: 192 }],
      ["char_wizard_spellwarden", { width: 300, height: 255 }],
      ["char_wizard_pyromancer", { width: 255, height: 225 }],
    ];
    it.each(WIZARD_BOX)("keeps %s's frame box within its ceiling: the pre-change height, the pointed cast's width, a look's its Looks v2 box (FS-JS7C8 R130, E2 (b))", (name, max) => {
      const sheet = baked.sheets[name];
      expect(sheet.frameHeight, `${name} height`).toBeLessThanOrEqual(max.height);
      expect(sheet.frameWidth, `${name} width`).toBeLessThanOrEqual(max.width);
    });

    it("loops idle and walk, and plays attack and death once", () => {
      for (const name of CAST) {
        const a = baked.sheets[name].animations;
        expect([a.idle.loop, a.walk.loop, a.attack.loop, a.death.loop]).toEqual(
          [true, true, false, false],
        );
      }
    });
  });

  describe("the Mercenary (FS-MAMHR §H)", () => {
    it("is its own sheet in its own group, authored as the mercenary model (FS-3V7GC)", () => {
      const sheet = baked.sheets.char_mercenary_base;
      expect(sheet).toBeDefined();
      expect(sheet.atlas).toMatch(/^mercenary-\d+$/);
      expect(sheet.source).toBe(
        "authored: tools/bake/page/characters/cast.js#mercenary",
      );
    });

    it("keeps the other classes on their own atlases", () => {
      const merc = baked.sheets.char_mercenary_base.atlas;
      for (const name of [
        "char_knight_base",
        "char_archer_base",
        "char_wizard_base",
      ])
        expect(baked.sheets[name].atlas, name).not.toBe(merc);
    });
  });

  describe("the layered figures (FS-4X983 §A R1-R4, §B R8, R9, R11; §E R24-R26; §F R34; I-4X983-6)", () => {
    type Sheet = { atlas: string; layer?: string; body?: string; heads?: string; masked?: boolean; crown?: number; frameWidth: number; frameHeight: number; anchor: unknown; scale?: number; trimmed?: boolean; animations: Record<string, { atlas?: string; frames: { x: number; y: number; empty?: boolean }[][] }> };
    const sheet = (name: string) => baked.sheets[name] as Sheet;
    const pagesOf = (name: string) => [sheet(name).atlas, ...Object.values(sheet(name).animations).flatMap((a) => (a.atlas ? [a.atlas] : []))];
    const LOOKS: Record<string, string[]> = { knight: ["base", "guardian", "berserker"], archer: ["base", "hunter", "shadow_ranger"], wizard: ["base", "spellwarden", "pyromancer"], mercenary: ["base", "duelist", "sellsword"] };
    /** The looks whose head gear stays on the body: one hair-off head per race (R4, D2, P1). */
    const GEAR = ["knight_base_m", "knight_guardian_m", "knight_guardian_f", "archer_base_m", "archer_base_f", "archer_shadow_ranger_m", "archer_shadow_ranger_f"];
    /** Bodies that borrow another look's heads (R45), to the owner's body. */
    const BORROWS: Record<string, string> = {
      char_mercenary_sellsword_m: "char_mercenary_base_m",
      char_mercenary_sellsword_f: "char_mercenary_base_f",
      char_archer_preview_m: "char_archer_hunter_m",
      char_archer_preview_f: "char_archer_hunter_f",
    };
    const gender = (g: string) => (g === "m" ? "male" : "female");
    const bodies = [
      ...Object.entries(LOOKS).flatMap(([stem, looks]) => looks.flatMap((look) => ["m", "f"].map((g) => `char_${stem}_${look}_${g}`))),
      "char_knight_preview_m",
      "char_archer_preview_m",
      "char_archer_preview_f",
    ];
    /** A family's heads by the R11 rule: one per race under gear, else one per race and hairstyle. */
    const headsOf = (family: string) => {
      const g = family.slice(-1);
      return RACE_IDS.flatMap((race) => (GEAR.includes(family) ? [{ race, style: null as string | null, name: `head_${family}_${race}` }] : RACE_APPEARANCE[race].hairstyles.map((style) => ({ race, style, name: `head_${family}_${race}_${style}` })))).map((h) => ({ ...h, g }));
    };
    const defaultStyle = (race: RaceId, g: string) => RACE_APPEARANCE[race].hairstyles[RACE_APPEARANCE[race].defaults[gender(g)].hairstyle];

    it("bakes every class look in both genders and the three preview bodies, every head named for the look it is worn on (R1, R11, R34)", () => {
      expect(layeredSheets().filter((n) => baked.sheets[n].layer === "body").sort()).toEqual([...bodies].sort());
      const heads = bodies.flatMap((b) => headsOf(b.replace(/^char_/, "")).map((h) => h.name));
      expect(layeredSheets().filter((n) => baked.sheets[n].layer === "head").sort()).toEqual([...heads].sort());
    });

    it("links each head to its body and frames both on one box, masked; a borrowed head is the owner's, on the owner's pages (R8, R9, R45)", () => {
      for (const body of bodies) {
        const owner = BORROWS[body] ?? body;
        expect(sheet(body), body).toMatchObject({ layer: "body", masked: true, ...(BORROWS[body] ? { heads: owner } : {}) });
        for (const h of headsOf(body.replace(/^char_/, ""))) {
          expect(sheet(h.name), h.name).toMatchObject({ layer: "head", body: owner, masked: true });
          if (BORROWS[body]) expect(sheet(h.name), h.name).toEqual(sheet(h.name.replace(body.replace(/^char_/, ""), owner.replace(/^char_/, ""))));
        }
      }
    });

    it("keeps each body and its default heads in its look's group after the look's committed page, the heads on pages of their own, every other head in its race's head group (R24-R26, R44)", () => {
      const groupOf = (stem: string, look: string) => (look === "base" ? stem : `${stem}_${look}`);
      for (const body of bodies) {
        if (BORROWS[body]) continue;
        const [, stem, ...rest] = body.split("_");
        const g = rest.pop() as string;
        const look = rest.join("_");
        const group = groupOf(stem, look);
        for (const key of pagesOf(body)) expect(key, body).toMatch(new RegExp(`^${group}-${look === "preview" ? "\\d+" : "[1-9]\\d*"}$`));
        for (const h of headsOf(`${stem}_${look}_${g}`)) {
          const isDefault = h.style === null || h.style === defaultStyle(h.race, g);
          for (const key of pagesOf(h.name)) {
            expect(key, h.name).toMatch(isDefault ? new RegExp(`^${group}-\\d+$`) : new RegExp(`^head_${stem}_${look}_${g}_${h.race}-\\d+$`));
            // a head page holds head layers alone
            expect(Object.keys(baked.sheets).filter((n) => pagesOf(n).includes(key)).every((n) => baked.sheets[n].layer === "head"), key).toBe(true);
          }
        }
      }
      for (const stem of Object.keys(LOOKS)) {
        expect(SCENE_SCOPED_GROUPS.has(stem)).toBe(false);
        expect(sheet(`char_${stem}_base`).atlas).toBe(`${stem}-0`);
      }
    });

    it("bakes a preview's attack facing se alone, every other facing empty (R34)", () => {
      for (const name of ["char_knight_preview_m", "char_archer_preview_m", "char_archer_preview_f", "head_knight_preview_m_human_tied"]) {
        expect(Object.keys(sheet(name).animations), name).toEqual(["idle", "attack"]);
        sheet(name).animations.attack.frames.forEach((dir, d) => expect(dir.every((f) => Boolean(f.empty)), `${name} ${d}`).toBe(d !== directionIndex("se")));
      }
    });

    it.each([
      ["mercenary", "m"],
      ["wizard", "f"],
    ])("crowns the %s's Human default head at today's head height and the body below it (R20)", (stem, g) => {
      const human = sheet(`head_${stem}_base_${g}_human_${defaultStyle("human", g)}`);
      expect(human.crown).toBe(sheet(`char_${stem}_base`).crown);
      expect(sheet(`char_${stem}_base_${g}`).crown).toBeLessThan(human.crown as number);
    });
  });

  it("gives a mask twin to the layered figures' pages and to no other page (FS-4X983 R9)", () => {
    const pages = new Set(layeredSheets().flatMap((name) => [baked.sheets[name].atlas, ...Object.values(baked.sheets[name].animations as Record<string, { atlas?: string }>).flatMap((a) => (a.atlas ? [a.atlas] : []))]));
    expect(Object.keys(baked.atlases).filter((k) => baked.atlases[k].mask).sort()).toEqual([...pages].sort());
  });

  describe("the Spire's own dead (FS-M8CSE §H R37-R38)", () => {
    // sheet, its builder in forlorn.js, and the Forest sheet it re-tones
    const RETONED: [string, string, string][] = [
      ["creature_barrow_thrall_base", "barrowThrall", "creature_zombie_base"],
      ["creature_spire_wraith_base", "spireWraith", "creature_ghost_base"],
    ];

    it.each(RETONED)(
      "%s is authored as forlorn.js#%s, under the project's licence",
      (name, fn) => {
        const sheet = baked.sheets[name];
        expect(sheet.source).toBe(
          `authored: tools/bake/page/characters/forlorn.js#${fn}`,
        );
        expect(sheet.licence).toBe(baked.sheets.brazier.licence);
      },
    );

    it.each(RETONED)("%s packs into the creatures group, not fodder", (name) => {
      expect(baked.sheets[name].atlas).toMatch(/^creatures-\d+$/);
    });

    it.each(RETONED)(
      "%s (%s) has every clip of its source, frame for frame, in the same frame box",
      (name, _fn, source) => {
        const sheet = baked.sheets[name];
        const from = baked.sheets[source];
        expect([sheet.frameWidth, sheet.frameHeight]).toEqual([
          from.frameWidth,
          from.frameHeight,
        ]);
        expect(sheet.directions).toBe(from.directions);
        expect(Object.keys(sheet.animations)).toEqual(
          Object.keys(from.animations),
        );
        for (const [clip, a] of Object.entries(from.animations) as [
          string,
          { fps: number; loop: boolean; frames: unknown[][] },
        ][]) {
          const own = sheet.animations[clip];
          expect([own.fps, own.loop], clip).toEqual([a.fps, a.loop]);
          expect(own.frames.map((f: unknown[]) => f.length), clip).toEqual(
            a.frames.map((f) => f.length),
          );
        }
      },
    );

    it("leaves the Forest's zombie and ghost in fodder", () => {
      for (const [, , source] of RETONED)
        expect(baked.sheets[source].atlas).toMatch(/^fodder-\d+$/);
    });
  });

  describe("the Bone Archer (FS-B4SG9 §E R24-R28)", () => {
    type ArcherSheet = {
      atlas: string;
      directions: number;
      crown: number;
      animations: Record<
        string,
        { fps: number; loop: boolean; atlas?: string; frames: unknown[][] }
      >;
      source: string;
      licence: string;
    };
    const archer = (): ArcherSheet => baked.sheets.creature_bone_archer_base;

    it("is a sheet of its own: 8 facings of idle, walk, attack and death", () => {
      expect(archer()).toBeDefined();
      expect(archer().directions).toBe(8);
      expect(Object.keys(archer().animations)).toEqual([
        "idle",
        "walk",
        "attack",
        "death",
      ]);
      for (const a of Object.values(archer().animations))
        expect(a.frames).toHaveLength(8);
    });

    it("is authored as cast.js#boneArcher, under the project's licence", () => {
      expect(archer().source).toBe(
        "authored: tools/bake/page/characters/cast.js#boneArcher",
      );
      expect(archer().licence).toBe(baked.sheets.brazier.licence);
    });

    it("packs into the creatures group the run already loads, whole on one page", () => {
      expect(archer().atlas).toMatch(/^creatures-\d+$/);
      for (const a of Object.values(archer().animations))
        expect(a.atlas).toBeUndefined();
    });

    it("plays the clips at the ghoul's own rates, frame for frame", () => {
      const ghoul: ArcherSheet = baked.sheets.creature_ghoul_base;
      for (const [clip, a] of Object.entries(ghoul.animations)) {
        const own = archer().animations[clip];
        expect([own.fps, own.loop], clip).toEqual([a.fps, a.loop]);
        expect(own.frames.map((f) => f.length), clip).toEqual(
          a.frames.map((f) => f.length),
        );
      }
    });

    it("draws for the server's 0.6 s wind-up, within one frame (R26)", () => {
      const attack = archer().animations.attack;
      expect(attack.loop).toBe(false);
      const seconds = attack.frames[0].length / attack.fps;
      expect(Math.abs(seconds - 0.6)).toBeLessThanOrEqual(1 / attack.fps);
    });

    it("stands in the fodder band, 0.85 to 1.0 of a player's head height (R27)", () => {
      const players = ["char_knight_base", "char_archer_base", "char_wizard_base"];
      const playerCrown =
        players.reduce((n, name) => n + baked.sheets[name].crown, 0) /
        players.length;
      const ratio = archer().crown / playerCrown;
      expect(ratio).toBeGreaterThanOrEqual(0.85);
      expect(ratio).toBeLessThanOrEqual(1.0);
    });

    it("leaves the ghoul, the troll and the Spire's dead in the creatures group beside it", () => {
      for (const name of [
        "creature_ghoul_base",
        "creature_troll_base",
        "creature_barrow_thrall_base",
        "creature_spire_wraith_base",
      ])
        expect(baked.sheets[name].atlas, name).toMatch(/^creatures-\d+$/);
    });
  });

  describe("the expanded enemy roster (FS-Q14EV §A)", () => {
    type RosterSheet = {
      atlas: string;
      directions: number;
      crown?: number;
      animations: Record<
        string,
        { fps: number; loop: boolean; frames: unknown[][] }
      >;
      source: string;
      licence: string;
    };
    const PLAYERS = [
      "char_knight_base",
      "char_archer_base",
      "char_wizard_base",
    ];
    const playerCrown =
      PLAYERS.reduce((n, name) => n + baked.sheets[name].crown, 0) /
      PLAYERS.length;
    // sheet → its §A.3 atlas group and §A.6 crown ratio band (to the player mean)
    const ROSTER: [string, string, number, number][] = [
      ["creature_demon_base", "boss", 1.8, Infinity],
      // the blood demon (FS-VHGE7 §E R36, §F R42): the second boss, on the demon rig, in its own group
      ["creature_blood_demon_base", "blood_demon", 1.8, Infinity],
      // the zombie and the ghost (FS-3QHQZ §C R29, FS-T1V3G §B R16): fodder, in their own group
      ["creature_zombie_base", "fodder", 0.85, 1.05],
      ["creature_ghost_base", "fodder", 0.85, 1.05],
      // the Fen's own dead (FS-T1V3G §C R28-R30, I-T1V3G-5): the drowned zombie at fodder, the mire
      // lurker at brute, in a group of their own
      ["creature_drowned_zombie_base", "fen_dead", 0.85, 1.05],
      ["creature_mire_lurker_base", "fen_dead", 1.3, 1.5],
    ];
    const atlasGroup = (key: string) => key.replace(/-\d+$/, "");
    // the demons' fire claw (FS-VHGE7 §E R38): a fifth clip, after the four every roster sheet has
    const CLAWED = new Set([
      "creature_demon_base",
      "creature_blood_demon_base",
    ]);

    it.each(ROSTER)(
      "%s packs into the %s group, never an existing one",
      (name, group) => {
        const sheet: RosterSheet = baked.sheets[name];
        expect(sheet, name).toBeDefined();
        expect(atlasGroup(sheet.atlas)).toBe(group);
      },
    );

    it.each(ROSTER)("%s has 8-way idle, walk, attack and death", (name) => {
      const sheet: RosterSheet = baked.sheets[name];
      expect(sheet.directions).toBe(8);
      expect(Object.keys(sheet.animations)).toEqual([
        "idle",
        "walk",
        "attack",
        "death",
        ...(CLAWED.has(name) ? ["claw"] : []),
      ]);
      for (const a of Object.values(sheet.animations)) {
        expect(a.frames).toHaveLength(8);
        expect(a.frames[0].length).toBeGreaterThan(1);
      }
      const a = sheet.animations;
      expect([a.idle.loop, a.walk.loop, a.attack.loop, a.death.loop]).toEqual([
        true,
        true,
        false,
        false,
      ]);
    });

    it.each(ROSTER)(
      "%s is authored in tools/bake/page/characters/, under the project's licence",
      (name) => {
        const sheet: RosterSheet = baked.sheets[name];
        expect(sheet.source).toMatch(
          /^authored: tools\/bake\/page\/characters\/[a-zA-Z]+\.js#[a-zA-Z]+$/,
        );
        expect(sheet.licence).toBe(baked.sheets.brazier.licence);
      },
    );

    it.each(ROSTER)(
      "%s stands in its size tier (%s): crown between %s× and %s× the player mean",
      (name, _group, min, max) => {
        const sheet: RosterSheet = baked.sheets[name];
        expect(Number.isInteger(sheet.crown)).toBe(true);
        const ratio = (sheet.crown as number) / playerCrown;
        expect(ratio, `${name} crown ratio`).toBeGreaterThanOrEqual(min);
        expect(ratio, `${name} crown ratio`).toBeLessThanOrEqual(max);
      },
    );

    it("writes a per-animation atlas only on the boss's spilled animations, a spec look's and the encounter cast's, never on existing sheets", () => {
      // the 1.5x archer is one page again (FS-HF0WW § Change: Class sheets at 1.5x R34); a spec
      // look alone in its group may spill to a second page of it (the Berserker's off-hand clips,
      // FS-1J1CB R15, R28), and an encounter sheet over the pages of its own group (the pilgrim's
      // three variants, FS-4EC7Z §H R36)
      const encounter = Object.keys(baked.sheets).filter((n) => atlasGroup(baked.sheets[n].atlas) === "encounter");
      // and the zones' two big bosses over their own groups' pages: Sir Corvane (FS-94CK3 §G, on
      // `knight_lord`) and the mummy-king (FS-RSRDG §F R43, on `mummy_king`)
      const spills = [...ROSTER.map(([n]) => n), ...specLooks(), ...encounter, "creature_knight_lord_base", "creature_mummy_king_base"];
      for (const [name, sheet] of Object.entries(baked.sheets) as [
        string,
        RosterSheet,
      ][])
        for (const [anim, a] of Object.entries(sheet.animations) as [
          string,
          { atlas?: string },
        ][]) {
          if (a.atlas === undefined) continue;
          expect(spills, `${name}/${anim}`).toContain(name);
          expect(a.atlas, `${name}/${anim}`).not.toBe(sheet.atlas);
          expect(atlasGroup(a.atlas)).toBe(atlasGroup(sheet.atlas));
        }
    });

    it.each([...CLAWED])(
      "gives %s a one-shot 5-frame claw at 12 fps, inside the server's 0.4 s show plus a tick (FS-VHGE7 §E R38)",
      (name) => {
        const claw = (baked.sheets[name] as RosterSheet).animations.claw;
        expect(claw.loop).toBe(false);
        expect(claw.fps).toBe(12);
        for (const facing of claw.frames) expect(facing).toHaveLength(5);
      },
    );

    it("gives the demon's attack its own timing, long enough for a 0.4 s roar first (§B.6)", () => {
      const attack = (baked.sheets.creature_demon_base as RosterSheet)
        .animations.attack;
      // not the 7-frame default: the roar is held inside the clip, then strike and recovery
      expect(attack.frames[0].length).not.toBe(7);
      expect(attack.frames[0].length / attack.fps).toBeGreaterThan(0.4);
    });
  });

  describe("the tiered roster's sheets (FS-C8VM7 §H R45-R47)", () => {
    type TierSheet = {
      atlas: string;
      directions: number;
      crown?: number;
      animations: Record<
        string,
        { fps: number; loop: boolean; atlas?: string; frames: unknown[][] }
      >;
      source: string;
      licence: string;
    };
    const PLAYERS = [
      "char_knight_base",
      "char_archer_base",
      "char_wizard_base",
    ];
    const playerCrown =
      PLAYERS.reduce((n, name) => n + baked.sheets[name].crown, 0) /
      PLAYERS.length;
    const atlasGroup = (key: string) => key.replace(/-\d+$/, "");
    const FODDER: [number, number] = [0.85, 1.0];
    const BRUTE: [number, number] = [1.2, 1.5];
    /**
     * Each sheet: its variant's group (R41), its builder (`<module>.js#<fn>`), the step-0 sheet
     * of its family it is drawn after, and its size band as a crown ratio to the player mean (the
     * old families' brute, the troll, has always baked at 1.23x and is drawn up to its tier).
     */
    const TIERED: [string, string, string, string, [number, number]][] = [
      ["creature_ghast_base", "ghast", "cast.js#ghast", "creature_ghoul_base", FODDER],
      ["creature_ravener_base", "ravener", "cast.js#ravener", "creature_ghoul_base", FODDER],
      ["creature_ashen_archer_base", "ashen_archer", "cast.js#ashenArcher", "creature_bone_archer_base", FODDER],
      ["creature_wight_archer_base", "wight_archer", "cast.js#wightArcher", "creature_bone_archer_base", FODDER],
      ["creature_cave_troll_base", "cave_troll", "cast.js#caveTroll", "creature_troll_base", BRUTE],
      ["creature_blood_troll_base", "blood_troll", "cast.js#bloodTroll", "creature_troll_base", BRUTE],
      ["creature_plague_thrall_base", "plague_thrall", "forlorn.js#plagueThrall", "creature_barrow_thrall_base", FODDER],
      ["creature_blightborn_base", "blightborn", "forlorn.js#blightborn", "creature_barrow_thrall_base", FODDER],
      ["creature_shade_base", "shade", "forlorn.js#shade", "creature_spire_wraith_base", FODDER],
      ["creature_phantom_base", "phantom", "forlorn.js#phantom", "creature_spire_wraith_base", FODDER],
      ["creature_banshee_base", "banshee", "forlorn.js#banshee", "creature_spire_wraith_base", FODDER],
    ];
    const sheetOf = (name: string): TierSheet => baked.sheets[name];

    it.each(TIERED)(
      "%s packs whole into its variant's own group, %s (R41)",
      (name, group) => {
        const sheet = sheetOf(name);
        expect(sheet, name).toBeDefined();
        expect(atlasGroup(sheet.atlas)).toBe(group);
        for (const a of Object.values(sheet.animations))
          expect(a.atlas, name).toBeUndefined();
      },
    );

    it.each(TIERED)(
      "%s has 8-way idle, walk, attack and death at its family's rates",
      (name, _group, _fn, family) => {
        const sheet = sheetOf(name);
        const from = sheetOf(family);
        expect(sheet.directions).toBe(8);
        expect(Object.keys(sheet.animations)).toEqual([
          "idle",
          "walk",
          "attack",
          "death",
        ]);
        for (const [clip, a] of Object.entries(from.animations)) {
          const own = sheet.animations[clip];
          expect([own.fps, own.loop], clip).toEqual([a.fps, a.loop]);
          expect(own.frames, clip).toHaveLength(8);
          expect(own.frames.map((f) => f.length), clip).toEqual(
            a.frames.map((f) => f.length),
          );
        }
      },
    );

    it.each(TIERED)(
      "%s is authored in code (characters/%s), under the project's licence",
      (name, _group, fn) => {
        expect(sheetOf(name).source).toBe(
          `authored: tools/bake/page/characters/${fn}`,
        );
        expect(sheetOf(name).licence).toBe(baked.sheets.brazier.licence);
      },
    );

    it.each(TIERED)(
      "%s stands in its size band (a recolour stands as its family's step-0 sheet)",
      (name, _group, _fn, family, [min, max]) => {
        const crown = sheetOf(name).crown as number;
        expect(Number.isInteger(crown)).toBe(true);
        expect(crown / playerCrown).toBeGreaterThanOrEqual(min);
        expect(crown / playerCrown).toBeLessThanOrEqual(max);
        expect(crown).toBe(sheetOf(family).crown);
      },
    );

    /**
     * The new families' rigs (R46): sheet, its variant's group (a goblin variant's two looks
     * share one), its builder, the family's step-0 sheet (a higher step is a recolour of it, so it
     * stands at the same height), and its size band.
     */
    const NEW_RIGS: [string, string, string, string, [number, number]][] = [
      ["creature_goblin_base", "goblin", "goblin.js#goblin", "creature_goblin_base", FODDER],
      ["creature_goblin_shield_base", "goblin", "goblin.js#goblinShield", "creature_goblin_base", FODDER],
      ["creature_goblin_cutthroat_base", "goblin_cutthroat", "goblin.js#goblinCutthroat", "creature_goblin_base", FODDER],
      ["creature_goblin_cutthroat_shield_base", "goblin_cutthroat", "goblin.js#goblinCutthroatShield", "creature_goblin_base", FODDER],
      ["creature_goblin_reaver_base", "goblin_reaver", "goblin.js#goblinReaver", "creature_goblin_base", FODDER],
      ["creature_goblin_reaver_shield_base", "goblin_reaver", "goblin.js#goblinReaverShield", "creature_goblin_base", FODDER],
      ["creature_goblin_warchief_base", "goblin_warchief", "goblin.js#goblinWarchief", "creature_goblin_base", FODDER],
      ["creature_goblin_warchief_shield_base", "goblin_warchief", "goblin.js#goblinWarchiefShield", "creature_goblin_base", FODDER],
      ["creature_ogre_base", "ogre", "ogre.js#ogre", "creature_ogre_base", BRUTE],
      ["creature_ogre_mauler_base", "ogre_mauler", "ogre.js#ogreMauler", "creature_ogre_base", BRUTE],
      ["creature_ogre_tyrant_base", "ogre_tyrant", "ogre.js#ogreTyrant", "creature_ogre_base", BRUTE],
      ["creature_dark_warrior_base", "dark_warrior", "darkWarrior.js#darkWarrior", "creature_dark_warrior_base", BRUTE],
      ["creature_dark_reaper_base", "dark_reaper", "darkWarrior.js#darkReaper", "creature_dark_warrior_base", BRUTE],
    ];
    /** The standard clips every roster sheet bakes (characters/clips.js ANIMATIONS). */
    const STANDARD: Record<string, [number, number, boolean]> = {
      idle: [6, 5, true],
      walk: [8, 10, true],
      attack: [7, 12, false],
      death: [7, 9, false],
    };

    it.each(NEW_RIGS)(
      "%s packs whole into its variant's group, %s (R41)",
      (name, group) => {
        const sheet = sheetOf(name);
        expect(sheet, name).toBeDefined();
        expect(atlasGroup(sheet.atlas)).toBe(group);
        for (const a of Object.values(sheet.animations))
          expect(a.atlas, name).toBeUndefined();
      },
    );

    it.each(NEW_RIGS)(
      "%s has 8-way idle, walk, attack and death at the standard rates (R47)",
      (name) => {
        const sheet = sheetOf(name);
        expect(sheet.directions).toBe(8);
        expect(Object.keys(sheet.animations)).toEqual(Object.keys(STANDARD));
        for (const [clip, [frames, fps, loop]] of Object.entries(STANDARD)) {
          const a = sheet.animations[clip];
          expect([a.fps, a.loop], clip).toEqual([fps, loop]);
          expect(a.frames, clip).toHaveLength(8);
          for (const dir of a.frames) expect(dir, clip).toHaveLength(frames);
        }
      },
    );

    it.each(NEW_RIGS)(
      "%s is authored in code (characters/%s), under the project's licence",
      (name, _group, fn) => {
        expect(sheetOf(name).source).toBe(
          `authored: tools/bake/page/characters/${fn}`,
        );
        expect(sheetOf(name).licence).toBe(baked.sheets.brazier.licence);
      },
    );

    it.each(NEW_RIGS)(
      "%s stands in its size band, at its family's step-0 height",
      (name, _group, _fn, family, [min, max]) => {
        const crown = sheetOf(name).crown as number;
        expect(Number.isInteger(crown)).toBe(true);
        expect(crown / playerCrown).toBeGreaterThanOrEqual(min);
        expect(crown / playerCrown).toBeLessThanOrEqual(max);
        expect(crown).toBe(sheetOf(family).crown);
      },
    );

    it("stands the ogre over the troll, at the top of the brute band (R46, §F R34)", () => {
      const ogre = sheetOf("creature_ogre_base").crown as number;
      expect(ogre).toBeGreaterThan(sheetOf("creature_troll_base").crown as number);
      expect(ogre / playerCrown).toBeGreaterThanOrEqual(1.45);
    });

    it("stands the dark warrior in the brute band, upright over the troll and under the ogre (R46)", () => {
      const warrior = sheetOf("creature_dark_warrior_base").crown as number;
      expect(warrior / playerCrown).toBeGreaterThanOrEqual(1.3);
      expect(warrior).toBeGreaterThan(sheetOf("creature_troll_base").crown as number);
      expect(warrior).toBeLessThan(sheetOf("creature_ogre_base").crown as number);
    });

    it("stands the goblin below a ghoul's height (R46)", () => {
      expect(sheetOf("creature_goblin_base").crown).toBeLessThan(
        sheetOf("creature_ghoul_base").crown as number,
      );
    });

    it("gives each variant group its own sheets only, and leaves the five tier-1 looks in creatures", () => {
      const groups = new Map<string, string[]>();
      for (const [name, sheet] of Object.entries(baked.sheets) as [string, TierSheet][])
        groups.set(atlasGroup(sheet.atlas), [...(groups.get(atlasGroup(sheet.atlas)) ?? []), name]);
      for (const [name, group] of TIERED) expect(groups.get(group)).toEqual([name]);
      for (const [name, group] of NEW_RIGS) expect(groups.get(group)).toContain(name);
      for (const group of new Set(NEW_RIGS.map(([, g]) => g)))
        expect(groups.get(group)).toEqual(NEW_RIGS.filter(([, g]) => g === group).map(([n]) => n));
      for (const name of [
        "creature_ghoul_base",
        "creature_bone_archer_base",
        "creature_troll_base",
        "creature_barrow_thrall_base",
        "creature_spire_wraith_base",
      ])
        expect(atlasGroup(sheetOf(name).atlas), name).toBe("creatures");
    });
  });

  describe("the boar, on the quadruped rig (FS-X2F2H §H R61)", () => {
    type BoarSheet = {
      atlas: string;
      frameWidth: number;
      directions: number;
      crown?: number;
      length?: number;
      animations: Record<
        string,
        { fps: number; loop: boolean; frames: unknown[][] }
      >;
      source: string;
      licence: string;
    };
    const BOARS: [string, string][] = [
      ["creature_boar_base", "boar"],
      ["creature_boar_elite", "eliteBoar"],
    ];
    /** The field wolf's two sheets (FS-X2F2H §Change: A sprawling Meadows R90), quadrupeds in the wildlife group. */
    const FIELD_WOLVES = ["creature_wolf_base", "creature_wolf_elite"];
    const PLAYERS = [
      "char_knight_base",
      "char_archer_base",
      "char_wizard_base",
    ];
    const playerCrown =
      PLAYERS.reduce((n, name) => n + baked.sheets[name].crown, 0) /
      PLAYERS.length;
    /** A side-on screen px of length reads as cos 30° px of height (tools/bake/lib/length.mjs). */
    const HEIGHT_PER_LENGTH_PX = Math.cos(Math.PI / 6);
    const boar = (name: string): BoarSheet => baked.sheets[name];

    it.each(BOARS)(
      "%s has 8-way idle, walk, attack and death, idle and walk looping",
      (name) => {
        const sheet = boar(name);
        expect(sheet, name).toBeDefined();
        expect(sheet.directions).toBe(8);
        expect(Object.keys(sheet.animations)).toEqual([
          "idle",
          "walk",
          "attack",
          "death",
        ]);
        for (const a of Object.values(sheet.animations)) {
          expect(a.frames).toHaveLength(8);
          expect(a.frames[0].length).toBeGreaterThan(1);
        }
        const a = sheet.animations;
        expect([a.idle.loop, a.walk.loop, a.attack.loop, a.death.loop]).toEqual(
          [true, true, false, false],
        );
      },
    );

    it.each(BOARS)(
      "%s is authored in code in characters/boar.js#%s, under the project's licence",
      (name, fn) => {
        const sheet = boar(name);
        expect(sheet.source).toBe(
          `authored: tools/bake/page/characters/boar.js#${fn}`,
        );
        expect(sheet.licence).toBe(baked.sheets.brazier.licence);
      },
    );

    it.each(BOARS)(
      "%s packs into its own wildlife group, so no existing atlas reflows",
      (name) => {
        expect(boar(name).atlas).toMatch(/^wildlife-\d+$/);
      },
    );

    // the field wolf and its elite share the group (FS-X2F2H §Change: A sprawling Meadows R90), on
    // a page of their own after the boar's (I-X2F2H-14's bake)
    it("packs nothing else into the wildlife group but the field wolves", () => {
      for (const [name, sheet] of Object.entries(baked.sheets) as [
        string,
        BoarSheet,
      ][])
        if (/^wildlife-/.test(sheet.atlas))
          expect([...BOARS.map(([n]) => n), ...FIELD_WOLVES]).toContain(name);
    });

    it.each(BOARS)(
      "%s measures inside the fodder tier by body length, shorter than a player is tall",
      (name) => {
        const sheet = boar(name);
        expect(Number.isInteger(sheet.length), name).toBe(true);
        expect(sheet.length).toBeLessThanOrEqual(sheet.frameWidth);
        const ratio =
          ((sheet.length as number) * HEIGHT_PER_LENGTH_PX) / playerCrown;
        expect(ratio, `${name} length ratio`).toBeGreaterThanOrEqual(0.85);
        expect(ratio, `${name} length ratio`).toBeLessThan(1);
      },
    );

    it.each(BOARS)(
      "%s stands low: its back below a player's shoulder",
      (name) => {
        // a player's shoulder sits about 0.8 of the way up. The boar's crown is the top of its
        // bristled ridge, and in the facings that run it into the screen its far end rides
        // higher by depth, so the crown overstates how tall it stands.
        expect(boar(name).crown as number).toBeLessThan(0.75 * playerCrown);
      },
    );

    it("bakes the elite at the base's size: the same build, not a bigger beast", () => {
      const base = boar("creature_boar_base").length as number;
      const elite = boar("creature_boar_elite").length as number;
      expect(Math.abs(elite - base) / base).toBeLessThan(0.08);
    });

    it.each(BOARS)(
      "%s winds up long enough to read: the lowered head held through the server's 0.45 s wind-up, then the charge",
      (name) => {
        const attack = boar(name).animations.attack;
        expect(attack.frames[0].length / attack.fps).toBeGreaterThan(0.6);
      },
    );

    it("measures a length only on quadrupeds", () => {
      for (const [name, sheet] of Object.entries(baked.sheets) as [
        string,
        BoarSheet,
      ][])
        if (sheet.length !== undefined)
          // and the Sands' jackal, the archer's wolf re-proportioned (FS-RSRDG §F R41)
          expect([...BOARS.map(([n]) => n), "creature_hound_base", ...FIELD_WOLVES, "creature_jackal_base"]).toContain(name);
    });
  });

  // FS-X2F2H §Change: A sprawling Meadows R90 (I-X2F2H-14): options on the archer's wolf's build
  describe("the field wolf and its elite, on the quadruped rig (FS-X2F2H §Change: A sprawling Meadows R90)", () => {
    type WolfSheet = {
      atlas: string;
      directions: number;
      length?: number;
      animations: Record<string, { fps: number; loop: boolean; frames: unknown[][] }>;
      source: string;
      licence: string;
    };
    const WOLVES: [string, string][] = [
      ["creature_wolf_base", "wolf"],
      ["creature_wolf_elite", "eliteWolf"],
    ];
    const wolf = (name: string): WolfSheet => baked.sheets[name];
    const playerCrown = ["char_knight_base", "char_archer_base", "char_wizard_base"].reduce((n, name) => n + baked.sheets[name].crown, 0) / 3;

    it.each(WOLVES)("%s has 8-way idle, walk (its gallop), attack (its bite) and death, idle and walk looping", (name) => {
      const sheet = wolf(name);
      expect(sheet, name).toBeDefined();
      expect(sheet.directions).toBe(8);
      expect(Object.keys(sheet.animations)).toEqual(["idle", "walk", "attack", "death"]);
      for (const a of Object.values(sheet.animations)) expect(a.frames).toHaveLength(8);
      const a = sheet.animations;
      expect([a.idle.loop, a.walk.loop, a.attack.loop, a.death.loop]).toEqual([true, true, false, false]);
    });

    it.each(WOLVES)("%s is authored in code in characters/hound.js#%s, under the project's licence", (name, fn) => {
      expect(wolf(name).source).toBe(`authored: tools/bake/page/characters/hound.js#${fn}`);
      expect(wolf(name).licence).toBe(baked.sheets.brazier.licence);
    });

    // on a page of their own after the boar's, so wildlife-0 and wildlife-1 keep their bytes
    it.each(WOLVES)("%s packs into the wildlife group after the boar's pages", (name) => {
      expect(wolf(name).atlas).toMatch(/^wildlife-\d+$/);
      expect(["wildlife-0", "wildlife-1"]).not.toContain(wolf(name).atlas);
    });

    it.each(WOLVES)("%s measures inside the fodder tier by body length, shorter than a player is tall", (name) => {
      const ratio = ((wolf(name).length as number) * Math.cos(Math.PI / 6)) / playerCrown;
      expect(ratio, `${name} length ratio`).toBeGreaterThanOrEqual(0.85);
      expect(ratio, `${name} length ratio`).toBeLessThan(1);
    });

    it("bakes the elite bigger than the base: the same build, grown", () => {
      expect(wolf("creature_wolf_elite").length as number).toBeGreaterThan(wolf("creature_wolf_base").length as number);
    });

    it("holds the bite's crouch through the server's 0.35 s wind-up", () => {
      const attack = wolf("creature_wolf_base").animations.attack;
      expect(attack.frames[0].length).toBe(8);
      expect(4 / attack.fps).toBeGreaterThanOrEqual(0.35);
    });
  });

  describe("the archer's hound, on the quadruped rig (FS-X2CMM §I R47)", () => {
    type HoundSheet = {
      atlas: string;
      directions: number;
      crown?: number;
      length?: number;
      animations: Record<string, { fps: number; loop: boolean; frames: unknown[][] }>;
      source: string;
      licence: string;
    };
    const hound = (): HoundSheet => baked.sheets.creature_hound_base;
    const playerCrown =
      ["char_knight_base", "char_archer_base", "char_wizard_base"].reduce(
        (n, name) => n + baked.sheets[name].crown,
        0,
      ) / 3;

    it("has 8-way idle, walk (its run), attack (its bite) and death (its fall), idle and the run looping", () => {
      const sheet = hound();
      expect(sheet).toBeDefined();
      expect(sheet.directions).toBe(8);
      expect(Object.keys(sheet.animations)).toEqual(["idle", "walk", "attack", "death"]);
      for (const a of Object.values(sheet.animations)) expect(a.frames).toHaveLength(8);
      const a = sheet.animations;
      expect([a.idle.loop, a.walk.loop, a.attack.loop, a.death.loop]).toEqual([true, true, false, false]);
    });

    it("is authored in code in characters/hound.js#hound, under the project's licence", () => {
      expect(hound().source).toBe("authored: tools/bake/page/characters/hound.js#hound");
      expect(hound().licence).toBe(baked.sheets.brazier.licence);
    });

    it("packs alone into its own hound group, resident as an unnamed group is, so no existing atlas reflows", () => {
      expect(hound().atlas).toMatch(/^hound-\d+$/);
      for (const [name, sheet] of Object.entries(baked.sheets) as [string, HoundSheet][])
        if (/^hound-/.test(sheet.atlas)) expect(name).toBe("creature_hound_base");
    });

    it("is measured by its length, and stands well under a player: its head below a player's shoulder", () => {
      expect(Number.isInteger(hound().length)).toBe(true);
      expect(hound().crown as number).toBeLessThan(0.75 * playerCrown);
    });

    it("bites inside the server's 1 s between bites, and falls in under a second", () => {
      const { attack, death } = hound().animations;
      expect(attack.frames[0].length / attack.fps).toBeLessThan(1);
      expect((death.frames[0].length / death.fps) * 1000).toBeLessThanOrEqual(800);
    });
  });

  describe("the building exterior pieces (FS-9PN7X §F)", () => {
    type Sheet = {
      atlas: string;
      frameWidth: number;
      frameHeight: number;
      anchor: { x: number; y: number };
      directions: number;
      animations: Record<string, { frames: unknown[][] }>;
      light?: unknown;
      source: string;
      licence: string;
    };
    const sheet = (name: string): Sheet => baked.sheets[name];
    const AXES = ["x", "y"];
    const TIMBER = ["plain", "brace", "window"].flatMap((v) =>
      AXES.map((a) => `wall_exterior_${v}_${a}`),
    );
    const MASONRY = ["plain", "pillar"].flatMap((v) =>
      AXES.map((a) => `tower_wall_exterior_${v}_${a}`),
    );
    /** Named for the ridge whose ends they close, as roof_ridge's animations. */
    const GABLES = AXES.map((a) => `roof_gable_${a}`);
    /** The wall over a door's lintel, up to the wall top, per type (FS-9PN7X §F.4, amended). */
    const HEADS = [...AXES.map((a) => `door_head_${a}`), ...AXES.map((a) => `tower_door_head_${a}`)];
    const BUILDING = [
      ...TIMBER,
      ...MASONRY,
      "tower_cap",
      ...GABLES,
      ...HEADS,
    ];
    /** Screen px a sheet stands above its anchor. */
    const above = (s: Sheet) => s.anchor.y * s.frameHeight;

    it.each(BUILDING)(
      "%s is baked into the building group, authored in models/building.js",
      (name) => {
        const s = sheet(name);
        expect(s, name).toBeDefined();
        expect(s.atlas, name).toMatch(/^building-\d+$/);
        expect(s.directions).toBe(1);
        expect(s.source).toMatch(
          /^authored: tools\/bake\/page\/models\/building\.js#[a-zA-Z]+$/,
        );
        expect(s.licence).toBe(baked.sheets.brazier.licence);
      },
    );

    it("packs nothing else into the building group", () => {
      for (const [name, s] of Object.entries(baked.sheets) as [string, Sheet][])
        if (/^building-/.test(s.atlas)) expect(BUILDING, name).toContain(name);
    });

    it.each(HEADS)(
      "%s closes an 80 px door gap from the door's lintel to the wall top: as tall above the ground as a back wall, two tiles wide (FS-MMA2H R17, R18)",
      (name) => {
        const s = sheet(name);
        const back = sheet(`${name.startsWith("tower_") ? "tower_" : ""}wall_back_plain_${name.slice(-1)}`);
        expect(Object.keys(s.animations)).toEqual(["default"]);
        // a tile longer than a wall piece: half a tile more to each side of its anchor, so on
        // screen it reaches that much further across and its far top corner that much further up
        const half = worldToScreen((80 - WORLD_PX_PER_TILE) / 2, 0);
        expect(Math.abs(above(s) - half.y - above(back))).toBeLessThanOrEqual(3);
        expect(Math.abs(s.frameWidth - 2 * half.x - back.frameWidth)).toBeLessThanOrEqual(3);
      },
    );

    it("declares no light on any exterior piece, cap or gable: from outside, lights are off", () => {
      for (const name of BUILDING)
        expect(sheet(name).light, name).toBeUndefined();
    });

    it("bakes no dark opening: an entrance shows a door (FS-9PN7X §F.4, amended 2026-11-03)", () => {
      for (const name of [...AXES.map((a) => `door_dark_${a}`), ...AXES.map((a) => `tower_door_dark_${a}`)])
        expect(baked.sheets[name], name).toBeUndefined();
    });

    it.each([
      ...TIMBER.map((n) => [n, `wall_back_plain_${n.slice(-1)}`]),
      ...MASONRY.map((n) => [n, `tower_wall_back_plain_${n.slice(-1)}`]),
    ])(
      "%s shares the frame and anchor of %s, so cutWall and trimCrop are unchanged",
      (name, back) => {
        const s = sheet(name);
        const b = sheet(back);
        expect([s.frameWidth, s.frameHeight, s.anchor]).toEqual([
          b.frameWidth,
          b.frameHeight,
          b.anchor,
        ]);
      },
    );

    it("carries the variant kinds each type's exterior table names, two variants a kind", () => {
      for (const name of [...TIMBER, ...MASONRY])
        expect(Object.keys(sheet(name).animations), name).toEqual(["variants"]);
      for (const name of [...TIMBER, ...MASONRY])
        expect(sheet(name).animations.variants.frames[0], name).toHaveLength(2);
    });

    it("bakes one stone cap with variants, like a ground tile", () => {
      const s = sheet("tower_cap");
      expect(Object.keys(s.animations)).toEqual(["variants"]);
      expect(s.animations.variants.frames[0]).toHaveLength(4);
    });

    it.each([
      ["roof_gable_x", ["s", "n"]],
      ["roof_gable_y", ["e", "w"]],
    ] as const)(
      "%s closes each roof half by its downhill side, as roof_slope's facings, framed alike",
      (name, halves) => {
        const s = sheet(name);
        expect(Object.keys(s.animations)).toEqual([...halves]);
        for (const half of halves)
          expect(s.animations[half].frames[0]).toHaveLength(1);
        // laid against the roof, like the slopes: no ground shadow of its own
        expect(s.frameWidth).toBeLessThan(
          sheet("wall_back_plain_x").frameWidth,
        );
      },
    );

    it.each(GABLES)(
      "%s stands on its foot and climbs from a back wall's height one roof rise (roofs.ts GABLE_FOOT)",
      (name) => {
        const s = sheet(name);
        const back = sheet(
          `wall_back_plain_${name.slice(-1) === "x" ? "y" : "x"}`,
        );
        const VPX = (32 / Math.SQRT1_2) * Math.cos(Math.PI / 6);
        // its origin is its foot on the ground, like a wall piece's; its top edge starts at the
        // back wall's height (3.6) and climbs one rise (0.7) across its tile to the ridge side
        expect(above(s)).toBeGreaterThan(above(back) + 0.5 * 0.7 * VPX);
        expect(above(s)).toBeLessThan(above(back) + (0.7 + 0.1) * VPX + 16);
      },
    );
  });

  describe("a wall's ground shadow is painted by the client, not baked (FS-V8FT3 §B)", () => {
    type Sheet = {
      frameWidth: number;
      anchor: { x: number; y: number };
    };
    const sheet = (name: string): Sheet => baked.sheets[name];
    const AXES = ["x", "y"];
    const each = (prefix: string, variants: string[]) =>
      variants.flatMap((v) => AXES.map((a) => `${prefix}_${v}_${a}`));
    /** R4 and R5: wall pieces and posts of both materials, exterior pieces and door heads. */
    const SHADOWLESS = [
      ...each("wall_back", ["plain", "brace", "window", "torch"]),
      ...each("wall_front", ["plain", "brace", "window", "torch"]),
      "post_back",
      "post_front",
      ...each("tower_wall_back", ["plain", "pillar", "sconce", "banner", "cobweb"]),
      ...each("tower_wall_front", ["plain", "pillar"]),
      "tower_post_back",
      "tower_post_front",
      ...each("wall_exterior", ["plain", "brace", "window"]),
      ...each("tower_wall_exterior", ["plain", "pillar"]),
      ...AXES.map((a) => `door_head_${a}`),
      ...AXES.map((a) => `tower_door_head_${a}`),
    ];
    /** Things that keep their baked shadow (R3): a door leaf, a chest. */
    const SHADOWED = ["door_x", "door_y", "chest"];

    // The light throws a shadow due screen-right, so a baked ground shadow widens a sheet's frame
    // on the right of its anchor only: the shortest piece named (a front wall, 1.1 tall) by about
    // 25 px. A piece is about as wide either side of its origin, give or take its relief.
    const shortest = castOffset(BAKE.WALL_FRONT);
    const cast = worldToScreen(shortest.x, shortest.y).x;
    const RELIEF = 6;
    const lean = (s: Sheet) => {
      const left = s.anchor.x * s.frameWidth;
      return s.frameWidth - left - left;
    };

    it("measures a shadow wider than a piece's relief", () => {
      expect(cast).toBeGreaterThan(4 * RELIEF);
    });

    it.each(SHADOWLESS)(
      "%s is baked with no ground shadow: it reaches no further right of its anchor than left",
      (name) => {
        expect(sheet(name), name).toBeDefined();
        expect(lean(sheet(name))).toBeLessThanOrEqual(RELIEF);
      },
    );

    it.each(SHADOWED)("%s keeps its baked shadow, falling screen-right", (name) => {
      expect(lean(sheet(name))).toBeGreaterThan(RELIEF);
    });
  });

  // ── FS-RSRDG §F R39-R45 (I-RSRDG-12..16): the Ashmar Sands' and the tombs' art ──────────────
  describe("the Ashmar Sands' and the tombs' art (FS-RSRDG §F R39-R45)", () => {
    type Sheet = {
      atlas: string;
      directions: number;
      frameWidth: number;
      frameHeight: number;
      length?: number;
      light?: unknown;
      source: string;
      animations: Record<string, { fps: number; loop: boolean; frames: unknown[][] }>;
    };
    const AXES = ["x", "y"];
    /** Each FS-RSRDG sheet, by its group (§F R44; Ishra on the town's folk group, §G R45). */
    const GROUPS: Record<string, string[]> = {
      desert: [
        "desert_mastaba", "desert_obelisk", "desert_statue", "desert_stele", "desert_well_stone", "desert_palm",
        "desert_reeds", "desert_scrub", "desert_dune", "desert_dune_ripple", "desert_outcrop", "desert_bones",
      ],
      tomb_kit: [
        ...["plain", "pillar", "glyph"].flatMap((v) => AXES.map((a) => `tomb_wall_back_${v}_${a}`)),
        ...["plain", "pillar"].flatMap((v) => AXES.map((a) => `tomb_wall_front_${v}_${a}`)),
        "tomb_post_back", "tomb_post_front", "sarcophagus", "tomb_canopic", "tomb_urn", "tomb_gold", "tomb_glyph_panel", "tomb_rubble",
        // §Change: Owner review 2026-12-06 OR11: the tombs' own floor
        "ground_tomb_floor",
      ],
      sands: ["creature_sun_husk_base", "creature_jackal_base", "creature_dust_ghost_base"],
      tomb: ["creature_mummy_base", "creature_mummy_elite"],
      mummy_king: ["creature_mummy_king_base"],
      folk: ["folk_lantern_bearer"],
    };
    const ALL = Object.values(GROUPS).flat();
    const sheet = (name: string): Sheet => baked.sheets[name];
    const groupOf = (s: Sheet) => s.atlas.replace(/-\d+$/, "");

    // baked by the zones' group bake (BAKE_GROUPS, 2026-12-06)
    describe("as baked", () => {
      it("has every sheet in the manifest", () => {
        expect(ALL.filter((name) => !(name in baked.sheets))).toEqual([]);
      });

      it.each(Object.entries(GROUPS).flatMap(([group, names]) => names.map((n) => [n, group])))(
        "%s is on group %s, authored in code",
        (name, group) => {
          expect(groupOf(sheet(name))).toBe(group);
          expect(sheet(name).source).toMatch(/^authored: tools\/bake\/page\//);
        },
      );

      it("packs nothing else into the desert, tomb_kit, sands, tomb and mummy_king groups, so no existing atlas reflows", () => {
        for (const group of ["desert", "tomb_kit", "sands", "tomb", "mummy_king"]) {
          const on = Object.entries(baked.sheets as Record<string, Sheet>).filter(([, s]) => groupOf(s) === group).map(([n]) => n);
          expect(on.sort(), group).toEqual([...GROUPS[group]].sort());
        }
      });

      it("lights none of the kits: braziers reuse the run's", () => {
        for (const name of [...GROUPS.desert, ...GROUPS.tomb_kit]) expect(sheet(name).light, name).toBeUndefined();
      });

      it("bakes the sarcophagus's shut and open framed together, and the lid's ~0.6 s slide between them (sarcophagus.ts)", () => {
        const s = sheet("sarcophagus");
        expect(Object.keys(s.animations)).toEqual(["shut", "open", "opening"]);
        expect(s.animations.opening.loop).toBe(false);
        expect(s.animations.opening.frames[0].length / s.animations.opening.fps).toBeCloseTo(0.6, 1);
      });

      it("bakes the tombs' floor as a ground tile in four variants, authored in ground.js (OR11)", () => {
        const s = sheet("ground_tomb_floor") as Sheet & { kind?: string };
        expect(s.source).toMatch(/ground\.js/);
        expect(s.animations.variants.frames[0]).toHaveLength(4);
      });

      it("bakes the burial urn with the sack's states", () => {
        expect(Object.keys(sheet("tomb_urn").animations)).toEqual(["closed", "open"]);
      });

      it("bakes every creature and Ishra in eight facings, the mummies with rise and the king with call", () => {
        for (const name of [...GROUPS.sands, ...GROUPS.tomb, ...GROUPS.mummy_king, ...GROUPS.folk]) expect(sheet(name).directions, name).toBe(8);
        for (const name of GROUPS.sands) expect(Object.keys(sheet(name).animations), name).toEqual(["idle", "walk", "attack", "death"]);
        for (const name of GROUPS.tomb) expect(Object.keys(sheet(name).animations), name).toEqual(["idle", "walk", "attack", "death", "rise"]);
        expect(Object.keys(sheet("creature_mummy_king_base").animations)).toEqual(["idle", "walk", "attack", "death", "rise", "call"]);
        expect(Object.keys(sheet("folk_lantern_bearer").animations)).toEqual(["idle", "walk"]);
      });

      it("measures the jackal by its length, a quadruped's", () => {
        expect(sheet("creature_jackal_base").length).toBeGreaterThan(0);
      });

      it("frames the tombs' wall pieces and posts on the tower's", () => {
        for (const name of [...GROUPS.tomb_kit.filter((n) => /^tomb_(wall|post)_/.test(n))]) {
          const tower = sheet(name.replace(/^tomb_/, "tower_").replace(/_glyph_/, "_plain_"));
          expect([sheet(name).frameWidth, sheet(name).frameHeight], name).toEqual([tower.frameWidth, tower.frameHeight]);
        }
      });
    });
  });
});
