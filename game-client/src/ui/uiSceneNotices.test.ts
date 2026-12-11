import { afterEach, describe, expect, it } from "vitest";
import { viewport } from "@/render/viewport";
import { palette } from "@/utils/canvasPalette";
import { GameUiBridge, NO_FACTS, type Notice, type WorldReport } from "./uiBridge";
import { UiNoticeLayer, drawNotice, type NoticeStage } from "./uiSceneNotices";

// FS-TQZ5J Amendment A2 R28, R33, R34 (I-TQZ5J-8): the worlds' screen notices are the UI scene's, said
// through the bridge as plain data (its words and its look) and drawn with today's look, place, depth
// and timing on the UI scene's own clock; a world's notices go as it leaves.

/** A drawn line as the stage made it, and what was done to it since. */
interface Line {
  x: number;
  y: number;
  words: string;
  style: Record<string, unknown>;
  origin?: number;
  scrollFactor?: number;
  depth?: number;
  alpha: number;
  destroyed: boolean;
}

/** A stage over a fake clock: lines kept, timers fired and tweens run as the clock moves on. */
function aStage() {
  const lines: Line[] = [];
  let now = 0;
  const timers: { at: number; run: () => void; removed: boolean }[] = [];
  const tweens: {
    target: Line;
    from: number;
    alpha: number;
    delay: number;
    duration: number;
    done: () => void;
    removed: boolean;
    finished: boolean;
  }[] = [];
  /** The icons and glints drawn, each a pen that keeps no strokes: only whether it still stands. */
  const drawings: Line[] = [];
  const stage: NoticeStage = {
    add: {
      graphics: () => {
        const line: Line = { x: 0, y: 0, words: "", style: {}, alpha: 1, destroyed: false };
        drawings.push(line);
        const self = {
          setScrollFactor: () => self,
          setDepth: (d: number) => ((line.depth = d), self),
          setPosition: (x: number, y: number) => ((line.x = x), (line.y = y), self),
          setAlpha: (a: number) => ((line.alpha = a), self),
          setScale: () => self,
          fillStyle: () => self,
          fillPoints: () => self,
          destroy: () => void (line.destroyed = true),
          line,
        };
        return self as never;
      },
      text: (x: number, y: number, words: string | string[], style: object) => {
        const line: Line = { x, y, words: String(words), style: style as Record<string, unknown>, alpha: 1, destroyed: false };
        lines.push(line);
        const self = {
          setOrigin: (o: number) => ((line.origin = o), self),
          setScrollFactor: (f: number) => ((line.scrollFactor = f), self),
          setDepth: (d: number) => ((line.depth = d), self),
          destroy: () => void (line.destroyed = true),
          line,
        };
        return self as never;
      },
    },
    time: {
      delayedCall: (delay: number, run: () => void) => {
        const timer = { at: now + delay, run, removed: false };
        timers.push(timer);
        return { remove: () => void (timer.removed = true) } as never;
      },
    },
    tweens: {
      add: (config: { targets: { line: Line }; alpha: number; delay: number; duration: number; onComplete?: () => void }) => {
        const tween = {
          target: config.targets.line,
          from: config.targets.line.alpha,
          alpha: config.alpha,
          delay: config.delay,
          duration: config.duration,
          done: config.onComplete ?? (() => {}),
          removed: false,
          finished: false,
          start: now,
        };
        tweens.push(tween);
        return { remove: () => void (tween.removed = true) } as never;
      },
    },
  };
  /** The clock moved on to `ms`: timers due fire, tweens take their alpha, a finished one completes. */
  const at = (ms: number) => {
    now = ms;
    for (const t of timers) if (!t.removed && t.at <= now && t.at >= 0) ((t.at = -1), t.run());
    for (const t of tweens as (typeof tweens[number] & { start: number })[]) {
      if (t.removed || t.finished) continue;
      const p = Math.min(1, Math.max(0, (now - t.start - t.delay) / t.duration));
      t.target.alpha = t.from + (t.alpha - t.from) * p;
      if (p === 1) ((t.finished = true), t.done());
    }
  };
  const live = () => lines.filter((l) => !l.destroyed);
  const drawn = () => drawings.filter((d) => !d.destroyed);
  return { stage, lines, live, drawn, at, timers, tweens };
}

const town = (text: string): Notice => ({ text, look: { world: "hub" } });const run = (text: string, backing: number): Notice => ({ text, look: { world: "run", backing } });

afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

describe("a notice drawn with today's look, place, depth and timing (FS-TQZ5J A2 R28, R33)", () => {
  // FS-T60CR §F R28 (I-T60CR-9): a gem's notice carries its icon, which glints once
  it("should draw a gem notice's icon and glint beside its words, gone with it at 3 s; a notice with no gem draws none", () => {
    const s = aStage();

    drawNotice(s.stage, run("No gem here.", palette.safe), () => {});
    expect(s.drawn()).toEqual([]);
    drawNotice(s.stage, { ...run("A diamond glints in the dark. It is yours.", palette.safe), gem: "diamond" }, () => {});

    const line = s.live()[1];
    expect(line.style.padding).not.toEqual({ x: 20, y: 10 });
    expect(s.drawn()).toHaveLength(2);
    expect(s.drawn().every((d) => (d.depth ?? 0) > 2000)).toBe(true);
    s.at(3000);
    expect(s.live()).toEqual([]);
    expect(s.drawn()).toEqual([]);
  });

  it("should take a gem notice's icon and glint down with it early", () => {
    const s = aStage();
    const drawn = drawNotice(s.stage, { ...run("Grimm has found fulgurite.", palette.safe), gem: "fulgurite" }, () => {});

    drawn.takeDown();

    expect(s.drawn()).toEqual([]);
    expect(s.tweens.every((t) => t.removed)).toBe(true);
  });

  // the owner's quests browser check, 2026-12-11: the dev gallery draws the quest notices on a canvas of its own
  it("should centre a notice on the logical view, or on the view it is given", () => {
    const s = aStage();
    viewport.set({ width: 1280, height: 720, renderScale: 1 });

    drawNotice(s.stage, town("Logical."), () => {});
    drawNotice(s.stage, run("Logical.", palette.safe), () => {});
    drawNotice(s.stage, town("Own."), () => {}, { centerX: 300 });
    drawNotice(s.stage, { ...run("Own.", palette.safe), gem: "diamond" }, () => {}, { centerX: 300 });

    expect(s.lines.map((l) => l.x)).toEqual([640, 640, 300, 300]);
  });

  it("should say it has gone on its own, and take it down early with its timer or tween", () => {
    const s = aStage();
    const gone: string[] = [];
    const a = drawNotice(s.stage, town("A line."), () => void gone.push("town"));
    const b = drawNotice(s.stage, run("A notice.", palette.safe), () => void gone.push("run"));

    a.takeDown();
    b.takeDown();
    s.at(5000);

    expect(s.live()).toEqual([]);
    expect(gone).toEqual([]);
    expect(s.timers.every((t) => t.removed)).toBe(true);
    expect(s.tweens.every((t) => t.removed)).toBe(true);
  });
});

describe("a line said in a run (FS-VHYYH R57: quest notices look the same everywhere, owner 2026-12-11)", () => {
  it("should draw the town's line, lower to clear the run's top frames, and take it down at 3.2 s", () => {
    const s = aStage();
    drawNotice(s.stage, town("In town."), () => {});
    drawNotice(s.stage, { text: "In the Spire.", look: { world: "run", line: true } }, () => {});

    const [inTown, inRun] = s.live();
    expect(inRun.style).toEqual(inTown.style);
    expect(inRun.depth).toBe(inTown.depth);
    expect(inRun.y).toBeGreaterThan(inTown.y);
    s.at(3199);
    expect(s.live()).toHaveLength(2);
    s.at(3200);
    expect(s.live()).toEqual([]);
  });
});

describe("the UI scene's notices, said by the world reported (FS-TQZ5J A2 R33, R34)", () => {
  /** A world as it reports itself. */
  const aWorld = (world: "hub" | "field" | "run"): WorldReport => ({
    world,
    windows: () => ({ letter: false, party: false, inventory: false, character: false }),
    blockers: () => ({ dialogue: false }),
    facts: () => NO_FACTS,
    answer: () => {},
  });

  function onBridge() {
    const bridge = new GameUiBridge();
    const s = aStage();
    const layer = new UiNoticeLayer(bridge, (notice, gone) => drawNotice(s.stage, notice, gone));
    bridge.onScreen({ notice: (notice) => layer.say(notice) });
    bridge.onWorld(() => layer.sync());
    return { bridge, layer, ...s };
  }

  it("should draw each notice the world says, several standing at once", () => {
    const t = onBridge();
    t.bridge.report(aWorld("hub"));

    t.bridge.notice(town("One."));
    t.bridge.notice(town("Two."));

    expect(t.live().map((l) => l.words)).toEqual(["One.", "Two."]);
  });

  it("should draw nothing while no world is reported", () => {
    const t = onBridge();

    t.bridge.notice(town("One."));

    expect(t.lines).toEqual([]);
  });

  it("should take a world's notices down as it leaves, a run's mid-fade too, and draw the next world's", () => {
    const t = onBridge();
    t.bridge.report(aWorld("run"));
    t.bridge.notice(run("Escape door opened!", palette.safe));
    t.at(1500);

    t.bridge.left("run");
    t.bridge.report(aWorld("hub"));
    t.bridge.notice(town("A line."));
    t.at(5000);

    expect(t.lines.map((l) => [l.words, l.destroyed])).toEqual([
      ["Escape door opened!", true],
      ["A line.", true],
    ]);
    expect(t.tweens[0].removed).toBe(true);
  });

  it("should take them down as another world reports, and keep them while the same world reports a change", () => {
    const t = onBridge();
    t.bridge.report(aWorld("hub"));
    t.bridge.notice(town("A line."));
    t.bridge.changed();
    expect(t.live()).toHaveLength(1);

    t.bridge.report(aWorld("field"));

    expect(t.live()).toEqual([]);
  });

  it("should forget a notice gone on its own, so a world leaving takes nothing down twice", () => {
    const t = onBridge();
    t.bridge.report(aWorld("hub"));
    t.bridge.notice(town("A line."));
    t.at(3200);

    t.layer.clear();

    expect(t.timers.filter((x) => x.removed)).toEqual([]);
  });
});

// FS-WDM0X § Change: Menu, dialog and notice sounds, owner listening check 2026-11-14: a notice
// plays no sound again, as before pass 1; `notify` is the town's envelope's alone, and
// `notify_important` waits for the party invite (pass 2) and the server's system warnings.
