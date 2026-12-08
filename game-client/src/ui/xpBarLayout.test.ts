import { describe, expect, it } from "vitest";
import { LOGICAL_HEIGHT, LOGICAL_MAX_WIDTH, LOGICAL_MIN_WIDTH } from "@/render/viewport";
import {
  CHAT_WINDOW_MARGIN,
  CHAT_WINDOW_X,
  chatPickerList,
  chatWindowFrame,
} from "./chatWindowLayout";
import {
  CORNER_ICONS,
  controlsBadgeFrame,
  cornerIconFrame,
  cornerLabelAt,
} from "./hudCornerLayout";
import { rectsMeet } from "./partyPanelLayout";
import { xpBarFrame } from "./xpBarLayout";

// FS-77DVN §A: the XP bar piece's place along the bottom middle, a pure function of the view.

const view = (width: number) => ({ width, height: LOGICAL_HEIGHT });

// The owner, 2026-11-14 (「經驗條在底部 如果會重疊 就把其他往上移動一些」): the XP bar keeps its place and
// whatever would meet it moves up. Merged onto the UI scene (FS-TQZ5J § Change: Merge with main,
// 2026-11-14), nothing at the bottom meets it at any logical width, so nothing moved; this pins it. The
// run's end row and the spectate row and switcher are swept in `resolvedRow.test.ts`.
describe("xpBarFrame against the other bottom pieces (FS-77DVN §A; the owner, 2026-11-14)", () => {
  /** A hover label as wide as the corner's widest and more, 12 px words with 3 px padding (cornerLabel.ts). */
  const LABEL_W = 160;
  const LABEL_H = 22;
  it("should meet neither the chat window open or folded nor its picker list, the corner row or its labels, nor the controls badge, at every width (the ability bar's own sweep is abilityBarLayout.test.ts)", () => {
    const bottom = LOGICAL_HEIGHT - CHAT_WINDOW_MARGIN;
    const open = chatWindowFrame(CHAT_WINDOW_X, bottom);
    const folded = chatWindowFrame(CHAT_WINDOW_X, bottom, true);
    const chat = [open.panel, chatPickerList(open).box, folded.panel, chatPickerList(folded).box];
    for (let width = LOGICAL_MIN_WIDTH; width <= LOGICAL_MAX_WIDTH; width++) {
      const v = view(width);
      const { piece } = xpBarFrame(v);
      const plates = CORNER_ICONS.map((icon) => cornerIconFrame(icon, v));
      const labels = plates.map((plate) => {
        const at = cornerLabelAt(plate, LABEL_W, v);
        return { x: at.x - LABEL_W / 2, y: at.bottom - LABEL_H, width: LABEL_W, height: LABEL_H };
      });
      for (const other of [...chat, ...plates, ...labels, controlsBadgeFrame(v)]) {
        expect(rectsMeet(piece, other), `at ${width}`).toBe(false);
      }
    }
  });
});
