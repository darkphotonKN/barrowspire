import { describe, expect, it } from "vitest";
import {
  afterFrameSetUp,
  boundCamera,
  centreStage,
  fitCamera,
  followWith,
  releaseStage,
  roundAtAnyZoom,
  stagePoint,
  WORLD_ZOOM,
  worldZoomOf,
  zoomWorld,
  type ViewCamera,
} from "./camera";
import { Viewport } from "./viewport";

/**
 * A camera that does Phaser 4.2.1's arithmetic where it matters here (`cameras/2d/Camera.js`):
 * display size is width ÷ zoom, `clampX/Y` assume origin 0.5, `startFollow` snaps with the
 * origin-0.5 half width and sets `roundPixels` to its argument, and `preRender` lerps scroll
 * toward a followed target and sets `renderRoundPixels` (the canvas renderer's flag) only at a
 * whole zoom. Unlike 3.90 it no longer floors scroll under `roundPixels`. `lerp` 1 is a settled
 * follow: straight onto the target.
 */
/** Phaser's `TransformMatrix`, as far as the camera's view matrices go: [a, b, c, d, e, f]. */
function affine(m = [1, 0, 0, 1, 0, 0]) {
  return {
    m,
    translate(x: number, y: number) {
      this.m[4] += this.m[0] * x + this.m[2] * y;
      this.m[5] += this.m[1] * x + this.m[3] * y;
      return this;
    },
    multiply(rhs: unknown, into: unknown) {
      const out = into as { m: number[] };
      const [a, b, c, d, e, f] = this.m;
      const [A, B, C, D, E, F] = (rhs as { m: number[] }).m;
      out.m = [a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f];
      return out;
    },
  };
}

function fakeCamera(width = 1080, height = 720) {
  const cam = {
    matrix: affine(),
    matrixExternal: affine(),
    matrixCombined: affine(),
    /** Phaser's `getViewMatrix(true)`: the camera's own matrix. */
    getViewMatrix(_forceComposite: boolean) {
      return this.matrix;
    },
    width,
    height,
    zoomX: 1,
    originX: 0.5,
    scrollX: 0,
    scrollY: 0,
    roundPixels: true,
    renderRoundPixels: true,
    useBounds: false,
    lerp: 1,
    bounds: { x: 0, y: 0, width: 0, height: 0 },
    follow: undefined as { x: number; y: number } | undefined,
    followOffset: { x: 0, y: 0 },
    get displayWidth() {
      return this.width / this.zoomX;
    },
    get displayHeight() {
      return this.height / this.zoomX;
    },
    setSize(w: number, h: number) {
      this.width = w;
      this.height = h;
      return this;
    },
    setZoom(z: number) {
      this.zoomX = z;
      return this;
    },
    setOrigin(x: number) {
      this.originX = x;
      return this;
    },
    setBounds(x: number, y: number, w: number, h: number) {
      this.bounds = { x, y, width: w, height: h };
      this.useBounds = true;
      return this;
    },
    setScroll(x: number, y: number) {
      this.scrollX = x;
      this.scrollY = y;
      return this;
    },
    setFollowOffset(x: number, y: number) {
      this.followOffset = { x, y };
      return this;
    },
    startFollow(
      t: { x: number; y: number },
      round: boolean,
      _lx: number,
      _ly: number,
      ox: number,
      oy: number,
    ) {
      this.follow = t;
      this.roundPixels = round;
      this.followOffset = { x: ox, y: oy };
      // Phaser's snap: the origin-0.5 half width, whatever the origin
      this.scrollX = t.x - ox - this.width / 2;
      this.scrollY = t.y - oy - this.height / 2;
      return this;
    },
    clampX(x: number) {
      const bx = this.bounds.x + (this.displayWidth - this.width) / 2;
      const bw = Math.max(bx, bx + this.bounds.width - this.displayWidth);
      return Math.min(Math.max(x, bx), bw);
    },
    clampY(y: number) {
      const by = this.bounds.y + (this.displayHeight - this.height) / 2;
      const bh = Math.max(by, by + this.bounds.height - this.displayHeight);
      return Math.min(Math.max(y, by), bh);
    },
    preRender() {
      this.renderRoundPixels = this.roundPixels && Number.isInteger(this.zoomX);
      let sx = this.scrollX;
      let sy = this.scrollY;
      if (this.follow) {
        const fx =
          this.follow.x - this.followOffset.x - this.width * this.originX;
        const fy =
          this.follow.y - this.followOffset.y - this.height * this.originX;
        sx += (fx - sx) * this.lerp;
        sy += (fy - sy) * this.lerp;
      }
      if (this.useBounds) {
        sx = this.clampX(sx);
        sy = this.clampY(sy);
      }
      this.scrollX = sx;
      this.scrollY = sy;
      // the view matrix, built from the scroll as it stands now (origin, zoom, then scroll)
      const ox = this.width * this.originX;
      const oy = this.height * this.originX;
      const z = this.zoomX;
      this.matrix.m = [z, 0, 0, z, ox + z * (-sx - ox), oy + z * (-sy - oy)];
      this.matrixExternal.multiply(this.matrix, this.matrixCombined);
    },
  };
  return cam;
}

const at = (renderScale: number) => {
  const v = new Viewport();
  v.set({ width: 1080, height: 720, renderScale });
  return v;
};

const view = (width: number, renderScale: number) => {
  const v = new Viewport();
  v.set({ width, height: 720, renderScale });
  return v;
};

describe("boundCamera (world bounds hold under origin 0)", () => {
  it("should keep holding the world's bounds after a re-fit to another render scale", () => {
    const cam = fakeCamera();
    const v = at(1);
    fitCamera(cam as ViewCamera, v);
    boundCamera(cam as ViewCamera, { x: 0, y: 0, width: 2400, height: 1200 });
    v.set({ width: 1080, height: 720, renderScale: 2 });
    fitCamera(cam as ViewCamera, v);
    cam.setScroll(-50, -50).preRender();
    expect([cam.scrollX, cam.scrollY]).toEqual([0, 0]);
  });
});

describe("followWith (camera follow stays centred under origin 0)", () => {
  // FS-ZAJMH R4, A1: Phaser's whole-unit floor would throw away a lerp step smaller than a unit,
  // and snapping that onto the 1/rs grid again could land back where the camera was
  it("should move every frame while the target walks left and up at render scale 1.25", () => {
    const cam = fakeCamera();
    fitCamera(cam as ViewCamera, at(1.25));
    const target = { x: 3000, y: 2000 };
    followWith(cam as ViewCamera, target);
    cam.lerp = 0.1;
    let { scrollX: x, scrollY: y } = cam;
    for (let frame = 0; frame < 120; frame++) {
      target.x -= 1.5;
      target.y -= 1;
      cam.preRender();
      expect(cam.scrollX).toBeLessThan(x);
      expect(cam.scrollY).toBeLessThan(y);
      ({ scrollX: x, scrollY: y } = cam);
    }
  });

  it.each([1.25, 1.5, 2])(
    "should hold still once the target stops at render scale %s",
    (rs) => {
      const cam = fakeCamera();
      fitCamera(cam as ViewCamera, at(rs));
      const target = { x: 3000.3, y: 2000.7 };
      followWith(cam as ViewCamera, target);
      cam.lerp = 0.1;
      for (let frame = 0; frame < 300; frame++) cam.preRender();
      const still = [cam.scrollX, cam.scrollY];
      for (let frame = 0; frame < 60; frame++) cam.preRender();
      expect([cam.scrollX, cam.scrollY]).toEqual(still);
    },
  );
});

describe("the pixel grid (FS-ZAJMH R4: roundPixels stays on at a fractional render scale)", () => {
  it("should keep the camera's roundPixels on at render scale 1.5, the flag every object's rounding reads (ADR-0057)", () => {
    const cam = fakeCamera();
    fitCamera(cam as ViewCamera, at(1.5));
    expect(cam.roundPixels).toBe(true);
    cam.preRender();
    expect(cam.roundPixels).toBe(true);
  });

  it("should leave a camera whose game asked for no rounding unrounded", () => {
    const cam = fakeCamera();
    cam.roundPixels = false;
    fitCamera(cam as ViewCamera, at(1.5));
    cam.setScroll(10.7, 3.2).preRender();
    expect([cam.scrollX, cam.scrollY, cam.renderRoundPixels]).toEqual([
      10.7,
      3.2,
      false,
    ]);
  });
});

// FS-1SEF0 §C.19: the map overlay holds itself against the screen, so it must know, before anything
// is drawn, the scroll the frame is drawn at: after the follow and the pixel grid, not before.
describe("afterFrameSetUp (the scroll a frame is drawn at, before it is drawn)", () => {
  it("should tell each listener, every frame, the scroll the frame is drawn at", () => {
    const cam = fakeCamera();
    fitCamera(cam as ViewCamera, at(1.5));
    const target = { x: 3000.3, y: 2000.7 };
    followWith(cam as ViewCamera, target);
    cam.lerp = 0.1;
    const heard: { x: number; y: number }[] = [];
    afterFrameSetUp(cam as ViewCamera, (scroll) => heard.push(scroll));
    for (let frame = 0; frame < 20; frame++) {
      target.x += 3.1;
      target.y -= 1.7;
      cam.preRender();
      expect(heard.at(-1)).toEqual({ x: cam.scrollX, y: cam.scrollY });
    }
    expect(heard).toHaveLength(20);
  });

  it("should tell a camera fitted later, and stop telling a listener once it is let go", () => {
    const cam = fakeCamera();
    const heard: number[] = [];
    const stop = afterFrameSetUp(cam as ViewCamera, (scroll) => heard.push(scroll.x));
    fitCamera(cam as ViewCamera, at(2));
    cam.setScroll(10.7, 3.2).preRender();
    expect(heard).toEqual([10.5]);
    stop();
    cam.preRender();
    expect(heard).toEqual([10.5]);
  });
});

describe("roundAtAnyZoom (ADR-0057: a render texture's camera rounds as its owner says)", () => {
  /** A render texture's camera: Phaser 4 runs its frame set-up from `DynamicTexture.render`. */
  function textureCamera() {
    return {
      zoomX: 1.5,
      roundPixels: false,
      renderRoundPixels: false,
      frames: 0,
      preRender() {
        this.frames++;
        this.renderRoundPixels = this.roundPixels && Number.isInteger(this.zoomX);
      },
    };
  }

  it("should switch the camera's roundPixels on and off with rounds(), at each frame set-up, fractional zoom too", () => {
    const cam = textureCamera();
    let rounds = true;
    roundAtAnyZoom(cam, () => rounds);
    cam.preRender();
    expect([cam.frames, cam.roundPixels, cam.renderRoundPixels]).toEqual([1, true, true]);
    rounds = false;
    cam.preRender();
    expect([cam.frames, cam.roundPixels, cam.renderRoundPixels]).toEqual([2, false, false]);
  });
});

describe("centreStage (FS-ZAJMH R11: a canvas menu, laid out 1080 wide, centred in any view)", () => {
  it("should map a pointer to the stage the menu is laid out on, at any render scale", () => {
    const cam = fakeCamera();
    const v = view(1280, 2);
    fitCamera(cam as ViewCamera, v);
    centreStage(cam as ViewCamera);
    expect(stagePoint(cam, { x: 200, y: 100 }, v)).toEqual({ x: 0, y: 50 });
  });
});

// A world scene shows the boot screen's torch bar on the stage while it downloads, then lets the
// stage go before its create (FS-C4JWH §D R17): its camera must be the one it has today.
describe("releaseStage (FS-C4JWH §D: the bar's stage does not survive into the world)", () => {
  const WORLD = { x: -900, y: -100, width: 2400, height: 1600 };
  const PLAYER = { x: 300, y: 260 };

  /** A world's camera: fitted, bounded, following, then re-fitted to another width. */
  function world(cam: ReturnType<typeof fakeCamera>, renderScale: number) {
    boundCamera(cam as ViewCamera, WORLD);
    const scrollAtCreate = [cam.scrollX, cam.scrollY];
    followWith(cam as ViewCamera, PLAYER);
    fitCamera(cam as ViewCamera, view(1280, renderScale));
    cam.preRender();
    return {
      scrollAtCreate,
      scroll: [cam.scrollX, cam.scrollY],
      zoom: cam.zoomX,
      bounds: cam.bounds,
      follow: cam.follow,
    };
  }

  it("should leave the camera as a fresh one would be at render scale 1.5", () => {
    const renderScale = 1.5;
    const fresh = fakeCamera();
    fitCamera(fresh as ViewCamera, view(1152, renderScale));

    const staged = fakeCamera();
    fitCamera(staged as ViewCamera, view(1152, renderScale));
    centreStage(staged as ViewCamera);
    expect(staged.scrollX).toBe(-36);
    releaseStage(staged as ViewCamera);

    const after = world(staged, renderScale);
    expect(after).toEqual(world(fresh, renderScale));
    expect(after.scrollAtCreate).toEqual([0, 0]);
  });

  it("should no longer centre a stage on a re-fit", () => {
    const cam = fakeCamera();
    fitCamera(cam as ViewCamera, view(1080, 2));
    centreStage(cam as ViewCamera);
    releaseStage(cam as ViewCamera);

    fitCamera(cam as ViewCamera, view(1280, 2));

    expect([cam.scrollX, cam.scrollY]).toEqual([0, 0]);
  });
});

describe("zoomWorld (FS-ZAJMH § Change: Closer world camera: a world shows the logical view ÷ WORLD_ZOOM)", () => {
  it("should zoom a world's camera by the render scale × WORLD_ZOOM at render scale 1.5, and keep it through a re-fit", () => {
    const rs = 1.5;
    const cam = fakeCamera();
    const v = at(1);
    fitCamera(cam as ViewCamera, v);
    zoomWorld(cam as ViewCamera, WORLD_ZOOM, v);
    expect(cam.zoomX).toBeCloseTo(1 * WORLD_ZOOM, 10);
    // the re-fit a view change makes (fitGame): the render scale changes, the world's zoom holds
    v.set({ width: 1280, height: 720, renderScale: rs });
    fitCamera(cam as ViewCamera, v);
    expect(cam.zoomX).toBeCloseTo(rs * WORLD_ZOOM, 10);
    expect(worldZoomOf(cam)).toBe(WORLD_ZOOM);
  });

  it("should leave any other camera at the render scale: the HUD's, a menu's", () => {
    const cam = fakeCamera();
    fitCamera(cam as ViewCamera, at(2));
    expect(cam.zoomX).toBe(2);
    expect(worldZoomOf(cam)).toBe(1);
  });

  it("should still stop the closer view at the world's corners at render scale 1.5, after a re-fit", () => {
    const cam = fakeCamera();
    const v = at(1);
    fitCamera(cam as ViewCamera, v);
    zoomWorld(cam as ViewCamera, WORLD_ZOOM, v);
    boundCamera(cam as ViewCamera, { x: -1000, y: -200, width: 2400, height: 1200 });
    v.set({ width: 1080, height: 720, renderScale: 1.5 });
    fitCamera(cam as ViewCamera, v);
    cam.setScroll(-5000, -5000).preRender();
    expect(cam.scrollX).toBeCloseTo(-1000, 6);
    expect(cam.scrollY).toBeCloseTo(-200, 6);
    cam.setScroll(5000, 5000).preRender();
    expect(cam.scrollX + 1080 / WORLD_ZOOM).toBeLessThanOrEqual(1400 + 1e-6);
    expect(cam.scrollY + 720 / WORLD_ZOOM).toBeLessThanOrEqual(1000 + 1e-6);
  });
});
