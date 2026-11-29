import { describe, expect, it } from "vitest";
import { palette } from "@/utils/canvasPalette";
import { hiddenCacheLook } from "./hiddenCache";
import { SACK } from "./sack";

describe("hiddenCacheLook (FS-0CQS4 §G R39)", () => {
  it("should show a shut hidden cache as the sack's closed frame, in the wall's stone, at about 0.7", () => {
    expect(hiddenCacheLook(false)).toEqual({
      sheet: SACK.sheet,
      frame: "closed",
      placeholder: SACK.placeholder.closed,
      tint: palette.wall,
      scale: 0.7,
    });
  });

  it("should show an opened one as the looted hollow, the sack's open frame under the same stone", () => {
    expect(hiddenCacheLook(true)).toMatchObject({ frame: "open", placeholder: SACK.placeholder.open, tint: palette.wall });
  });
});
