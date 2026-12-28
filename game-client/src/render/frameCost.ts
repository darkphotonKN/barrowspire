/**
 * What keeps a frame cheap on a laptop's GPU, measured with `tools/perf/frameCost.mjs` (2026-12-28:
 * a frame was 14–16 ms on an M3 Max, 3 of them JS, the rest fill rate).
 */

/**
 * The game's render settings, shared with the frame-cost tool so it measures what ships.
 *
 * `antialiasGL` is the canvas's multisampling, not the textures' smoothing (`antialias`, which stays:
 * baked art is drawn smoothed). Every sprite's edge is alpha in its texture and lands on backing px
 * (ADR-0057), so 4x multisampling smoothed only drawn shapes' slanted edges, for a third of the frame.
 */
export const RENDER_CONFIG = {
  roundPixels: true,
  antialias: true,
  antialiasGL: false,
  pixelArt: false,
} as const;

/**
 * The least time between two game steps, ms. A 120 Hz screen's frames come 8.3 ms apart, so every
 * second one is drawn (60 a second, evenly); a 60, 75 or 90 Hz screen's all pass. Under half a 60 Hz
 * frame's worth of slack is needed either way, so an early or late frame is not misjudged. Not
 * Phaser's `fps.limit`: at 60 it drops a 60 Hz screen's frame whenever one comes a hair early.
 */
export const MIN_STEP_MS = 10.5;

/** What of Phaser's `TimeStep` the pacing wraps. */
export interface PacedLoop {
  step(time: number): void;
}

/**
 * Steps `loop` at most once every {@link MIN_STEP_MS}. Call before the loop starts (`preBoot`): Phaser
 * binds `step` as it starts. A skipped frame leaves the loop untouched, so the next step's delta
 * covers it.
 */
export function paceSteps(loop: PacedLoop): void {
  const step = loop.step;
  let last = -Infinity;
  loop.step = function (this: PacedLoop, time: number) {
    // a clock that went back is a new start, never a wait
    if (time >= last && time - last < MIN_STEP_MS) return;
    last = time;
    step.call(this, time);
  };
}
