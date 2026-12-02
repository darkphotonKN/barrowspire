import { describe, expect, it } from "vitest";
import { REVEAL_TINT } from "@/render/world/revealLook";
import { RUN_ACTIONS } from "@/scenes/runActions";
import { palette } from "@/utils/canvasPalette";
import {
  PICTURE_SIZE,
  keyCapLegend,
  revealKeyPicture,
  spirePicture,
  type PictureBox,
  type PictureGraphics,
  type PicturePoint,
  type PictureStage,
  type TutorialPicture,
} from "./tutorialPictures";

// FS-PG5A4 R3, R32, R36 (I-PG5A4-3): each card's picture is drawn in code into its fixed box, through a
// stage, so it is judged here without a canvas: what it reaches past its box, the reveal's amber on the
// chest, the key's legend read off the run's own binding.

/** A stage that keeps the extent of every mark, each fill's colour, and the words drawn. */
function recordingStage() {
  const xs: number[] = [];
  const ys: number[] = [];
  const fills: number[] = [];
  const words: { text: string; x: number; y: number }[] = [];
  const mark = (x: number, y: number, w = 0, h = 0) => {
    xs.push(x, x + w);
    ys.push(y, y + h);
  };
  const g: PictureGraphics = {
    fillStyle(color) {
      fills.push(color);
      return this;
    },
    fillRect(x, y, w, h) {
      mark(x, y, w, h);
      return this;
    },
    fillRoundedRect(x, y, w, h) {
      mark(x, y, w, h);
      return this;
    },
    fillPoints(points: PicturePoint[]) {
      for (const p of points) mark(p.x, p.y);
      return this;
    },
    fillCircle(x, y, r) {
      mark(x - r, y - r, 2 * r, 2 * r);
      return this;
    },
    fillEllipse(x, y, w, h) {
      mark(x - w / 2, y - h / 2, w, h);
      return this;
    },
    lineStyle() {
      return this;
    },
    lineBetween(x1, y1, x2, y2) {
      mark(x1, y1);
      mark(x2, y2);
      return this;
    },
    strokeRoundedRect(x, y, w, h) {
      mark(x, y, w, h);
      return this;
    },
  };
  const stage: PictureStage = {
    graphics: () => g,
    text: (x, y, text) => {
      mark(x, y);
      words.push({ text, x, y });
    },
  };
  const extent = () => ({
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  });
  return { stage, fills, words, extent };
}

const box: PictureBox = { x: 100, y: 200, ...PICTURE_SIZE };

describe("a tutorial card's picture stays in its box (FS-PG5A4 R3)", () => {
  it.each([
    ["the reveal key", revealKeyPicture],
    ["the Spire", spirePicture],
  ] as [string, TutorialPicture][])("should draw %s inside the box it is given", (_name, picture) => {
    const t = recordingStage();
    picture(t.stage, box);
    const { left, right, top, bottom } = t.extent();
    expect(left).toBeGreaterThanOrEqual(box.x);
    expect(right).toBeLessThanOrEqual(box.x + box.width);
    expect(top).toBeGreaterThanOrEqual(box.y);
    expect(bottom).toBeLessThanOrEqual(box.y + box.height);
  });
});

describe("the Left Alt card's picture (FS-PG5A4 R32)", () => {
  it("should outline the chest in the reveal's own amber, laid under the chest's wood", () => {
    const t = recordingStage();
    revealKeyPicture(t.stage, box);
    expect(REVEAL_TINT).toBe(palette.interactable);
    const outline = t.fills.indexOf(REVEAL_TINT);
    expect(outline).toBeGreaterThan(-1);
    expect(t.fills.indexOf(palette.coffer, outline)).toBeGreaterThan(outline);
  });

  it("should read the key cap's legend off the run's reveal binding", () => {
    const t = recordingStage();
    revealKeyPicture(t.stage, box);
    const legend = keyCapLegend(RUN_ACTIONS.reveal.label);
    expect(t.words.map((w) => w.text)).toEqual(expect.arrayContaining([legend.key, legend.side!.toUpperCase()]));
  });
});

describe("the key cap's legend (FS-PG5A4 R32)", () => {
  it("should read a label's last word as the key and any word before it as the side", () => {
    expect(keyCapLegend("Left Alt")).toEqual({ key: "Alt", side: "Left" });
    expect(keyCapLegend("Space")).toEqual({ key: "Space" });
  });
});
