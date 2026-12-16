import { describe, expect, it } from "vitest";
import golden from "./ainVeshan.golden.json";
import { AIN_VESHAN_DRESSING, AIN_VESHAN_PATCHES } from "./ainVeshan";

// FS-R1SG7 §C R15, §G R26: the town's golden, read as the Sands' is.

describe("Ain Veshan's golden (FS-R1SG7 §C R15)", () => {
  it("should read every dressing entry and ground patch the server lays, in the golden's order", () => {
    expect(AIN_VESHAN_DRESSING).toEqual(golden.dressing.map(({ x, y, look }) => ({ at: { x, y }, look })));
    expect(AIN_VESHAN_PATCHES).toEqual(golden.ground.map(({ x, y, w, h, look }) => ({ x, y, width: w, height: h, look })));
    expect(new Set(AIN_VESHAN_PATCHES.map((p) => p.look))).toEqual(new Set(["paving", "tilled"]));
  });
});
