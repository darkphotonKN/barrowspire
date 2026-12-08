import { describe, expect, it } from "vitest";
import { LOGICAL_HEIGHT, LOGICAL_MAX_WIDTH, LOGICAL_MIN_WIDTH } from "@/render/viewport";
import { ABILITY_BAR_SQUARES, abilityBarFrame } from "./abilityBarLayout";
import { CHAT_WINDOW_MARGIN, CHAT_WINDOW_X, chatPickerList, chatWindowFrame } from "./chatWindowLayout";
import { CORNER_ICONS, controlsBadgeFrame, cornerIconFrame, cornerLabelAt, cornerRowLeft, type Rect } from "./hudCornerLayout";
import { rectsMeet } from "./partyPanelLayout";
import { xpBarFrame } from "./xpBarLayout";

// FS-Q18Q3 §B R8, R9: the bar's squares, the pouch counter, and the chat window, corner row and XP piece
// they must never meet, at every width

const view = (width: number) => ({ width, height: LOGICAL_HEIGHT });
const WIDTHS = Array.from({ length: LOGICAL_MAX_WIDTH - LOGICAL_MIN_WIDTH + 1 }, (_, i) => LOGICAL_MIN_WIDTH + i);

/** Every rect the bar draws in: each square's well, plaque and cost slot, and the pouch counter's reach. */
function parts(width: number): Rect[] {
  const { squares, pouch } = abilityBarFrame(view(width));
  return [...ABILITY_BAR_SQUARES.flatMap((s) => [squares[s].well, squares[s].plaque, squares[s].cost]), pouch.reach];
}

describe("abilityBarFrame: the bar's place (FS-Q18Q3 §B)", () => {
  it("should meet neither the chat window open or folded nor its picker list, the corner row or its labels, the controls badge nor the XP piece, at every width (R9)", () => {
    const bottom = LOGICAL_HEIGHT - CHAT_WINDOW_MARGIN;
    const open = chatWindowFrame(CHAT_WINDOW_X, bottom);
    const folded = chatWindowFrame(CHAT_WINDOW_X, bottom, true);
    const chat = [open.panel, chatPickerList(open).box, folded.panel, chatPickerList(folded).box];
    for (const width of WIDTHS) {
      const v = view(width);
      const plates = CORNER_ICONS.map((icon) => cornerIconFrame(icon, v));
      const labels = plates.map((plate) => {
        const at = cornerLabelAt(plate, 160, v);
        return { x: at.x - 80, y: at.bottom - 22, width: 160, height: 22 };
      });
      const { row } = abilityBarFrame(v);
      expect(row.x, `at ${width}`).toBeGreaterThan(open.panel.x + open.panel.width);
      expect(row.x + row.width, `at ${width}`).toBeLessThan(cornerRowLeft(v));
      for (const part of parts(width))
        for (const other of [...chat, ...plates, ...labels, controlsBadgeFrame(v), xpBarFrame(v).piece])
          expect(rectsMeet(part, other), `at ${width}`).toBe(false);
    }
  });
});
