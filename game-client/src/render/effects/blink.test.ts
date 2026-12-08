import { describe, expect, it } from "vitest";
import { BLINK, BlinkLanding } from "./blink";

// FS-04EEA §H R44 (I-04EEA-9): a blink-out where the mage's body stands at the send, and a blink-in where
// the body is placed when the jump arrives (R41). Both are the own mage's only.

describe("BlinkLanding (FS-04EEA R44; Edge States: Blink at the target under the mage)", () => {
  it("should land a jump that follows a sent Blink, once", () => {
    const landing = new BlinkLanding();
    landing.arm(1000);
    expect(landing.land(1100)).toBe(true);
    expect(landing.land(1150)).toBe(false);
  });

  it("should land no jump with no Blink sent: a teammate's, a respawn's", () => {
    expect(new BlinkLanding().land(500)).toBe(false);
  });

  it("should land nothing once the wait has run out: the server refused the Blink, no blink-in follows", () => {
    const landing = new BlinkLanding();
    landing.arm(1000);
    expect(landing.land(1000 + BLINK.landWithinMs + 1)).toBe(false);
  });

  it("should land nothing after it is let go (a floor change, a teardown)", () => {
    const landing = new BlinkLanding();
    landing.arm(1000);
    landing.forget();
    expect(landing.land(1010)).toBe(false);
  });
});
