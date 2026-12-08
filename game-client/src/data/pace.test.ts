import { describe, expect, it } from "vitest";
import golden from "./pace.golden.json";
import { BASE_MOVE_SPEED, BLOCK_PUSH_SPEED_SHARE, PACE_SCALE } from "./pace";

/** FS-TAGWA R9, ADR-0099: the client's pace is the server's, read from the golden its Go test writes. */
describe("pace (FS-TAGWA R9)", () => {
  it("should be the golden's numbers", () => {
    expect(PACE_SCALE).toBe(golden.paceScale);
    expect(BASE_MOVE_SPEED).toBe(golden.defaultSpeed);
    expect(BLOCK_PUSH_SPEED_SHARE).toBe(golden.blockPushSpeedShare);
  });
});
