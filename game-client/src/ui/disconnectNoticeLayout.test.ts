import { describe, expect, it } from "vitest";
import { PANEL_TITLE_BAND } from "./panelFrame";
import { NOTICE_BUTTON, disconnectNoticeFrame } from "./disconnectNoticeLayout";

describe("disconnectNoticeFrame (FS-R6EYZ R9; FS-ZAJMH R12, R13)", () => {
  it("should stack the line and the button down the panel's middle under the title band, the button inside it", () => {
    const f = disconnectNoticeFrame({ width: 1280, height: 720 });
    const middle = f.panel.x + f.panel.width / 2;
    expect([f.line.x, f.button.x + f.button.width / 2]).toEqual([middle, middle]);
    // the title is the shared frame's (drawPanelTitle, FS-3EBCA R20): nothing of the notice's own
    // stands in its band, the line's top (14 px words) below its foot
    expect("title" in f).toBe(false);
    expect(f.line.y - 10).toBeGreaterThanOrEqual(f.panel.y + PANEL_TITLE_BAND);
    expect(f.line.y).toBeLessThan(f.button.y);
    expect(f.button.width).toBe(NOTICE_BUTTON.width);
    expect(f.button.y + f.button.height).toBeLessThanOrEqual(f.panel.y + f.panel.height - 16);
  });

});
