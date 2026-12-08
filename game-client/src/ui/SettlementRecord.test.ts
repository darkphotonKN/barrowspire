import { EventEmitter } from "events";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type Phaser from "phaser";

import type { SettlementPayload } from "@/assets/types/client";
import {
  SettlementRecord,
  recordAreaHeight,
  recordColumnRows,
  recordContentHeight,
  recordRowSpot,
  recordScroll,
  recordThumb,
} from "./SettlementRecord";

import { settlementRecord } from "./settlement";
import { fillMaskArea, maskInView, viewport } from "@/render/viewport";

// The record's one mask, watched: laid on a stand-in, it is only counted (ADR-0057 §Masks).
vi.mock("@/render/viewport", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/render/viewport")>();
  return {
    ...real,
    maskInView: vi.fn(),
    fillMaskArea: vi.fn(real.fillMaskArea),
  };
});

// FS-GV8WN §G R21: the record as a scene draws it, on a recording stand-in for the Phaser scene.

interface Made {
  kind: string;
  args: unknown[];
  destroyed: boolean;
  /** Each method's last call. */
  calls: Record<string, unknown[]>;
  /** Every call, in order. */
  log: [string, unknown[]][];
  handlers: Record<string, (...a: unknown[]) => void>;
  name?: string;
  /** What a Layer holds (`add`). */
  children: unknown[];
  /** The object the record holds: the stand-in itself. */
  self?: unknown;
}

function fakeScene() {
  const made: Made[] = [];
  const make = (kind: string, args: unknown[]): unknown => {
    const rec: Made = {
      kind,
      args,
      destroyed: false,
      calls: {},
      log: [],
      handlers: {},
      children: [],
    };
    made.push(rec);
    const proxy: unknown = new Proxy(rec, {
      get(target, prop) {
        if (prop in target) return target[prop as keyof Made];
        if (prop === "then") return undefined;
        if (prop === "destroy")
          return () => {
            target.destroyed = true;
            if (kind === "container")
              (target.args[2] as Made[] | undefined)?.forEach(
                (c) => (c.destroyed = true),
              );
            // a Layer destroys what it holds (Phaser 4.2.1 Layer#destroy)
            if (kind === "layer")
              (target.children as Made[]).forEach((c) => (c.destroyed = true));
          };
        if (prop === "on")
          return (event: string, fn: (...a: unknown[]) => void) => {
            target.handlers[event] = fn;
            return proxy;
          };
        if (prop === "add" && kind === "layer")
          return (child: unknown) => {
            target.children.push(child);
            return proxy;
          };
        if (prop === "setText")
          return (content: string) => {
            target.args[2] = content;
            target.calls.setText = [content];
            return proxy;
          };
        if (prop === "setName")
          return (name: string) => {
            target.name = name;
            return proxy;
          };
        return (...a: unknown[]) => {
          target.calls[String(prop)] = a;
          target.log.push([String(prop), a]);
          return proxy;
        };
      },
    });
    rec.self = proxy;
    return proxy;
  };
  const add = new Proxy(
    {},
    {
      get:
        (_, kind) =>
        (...a: unknown[]) =>
          make(String(kind), a),
    },
  );
  const events = new EventEmitter();
  const camera = { originX: 0, originY: 0 };
  const scene = {
    add,
    make: { graphics: (...a: unknown[]) => make("maskShape", a) },
    cameras: { main: camera },
    events,
  } as unknown as Phaser.Scene;
  const live = () => made.filter((m) => !m.destroyed);
  const texts = () =>
    live()
      .filter((m) => m.kind === "text")
      .map((m) => String(m.args[2]));
  const textMade = (content: string) =>
    live().find((m) => m.kind === "text" && m.args[2] === content);
  const hit = (name: string) => live().find((m) => m.name === name);
  const layers = () => live().filter((m) => m.kind === "layer");
  /** Where an object stands on the screen now: in its container, or where it was put. */
  const at = (m: Made): [number, number] => {
    const [x, y] = (m.calls.setPosition ?? m.args.slice(0, 2)) as number[];
    const holder = live().find(
      (c) =>
        c.kind === "container" && (c.args[2] as unknown[]).includes(m.self),
    );
    if (!holder) return [x, y];
    const [hx, hy] = holder.args as number[];
    return [hx + x, hy + y];
  };
  /** Every live text and where it stands, in a fixed order. */
  const placed = () =>
    live()
      .filter((m) => m.kind === "text")
      .map((m) => [String(m.args[2]), ...at(m)] as const)
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  /** A wheel over a hit area: `dy` down, and whether the event was stopped. */
  const wheel = (name: string, dy: number) => {
    const stop = vi.fn();
    hit(name)!.handlers.wheel?.({ x: 0, y: 0 }, 0, dy, 0, {
      stopPropagation: stop,
    });
    return stop;
  };
  return {
    scene,
    made,
    live,
    texts,
    textMade,
    hit,
    layers,
    at,
    placed,
    wheel,
    events,
    camera,
  };
}

const item = (name: string) => ({
  item_id: name,
  entity_id: name,
  name,
  quantity: 1,
});

const pending: SettlementPayload = {
  outcome: "died",
  carried: [item("Iron Blade"), { ...item("Bone Ring"), found: true }],
  lost: [
    { ...item("Runed Axe"), reason: "unsafe" },
    { ...item("Health Potion"), reason: "consumed" },
  ],
  experience_gained: 40,
  level_before: 2,
  level_after: 3,
  kills: 4,
  seconds_in_run: 95,
  status: "pending",
};
const confirmed: SettlementPayload = { ...pending, status: "confirmed" };

// Every record a test builds, closed after it: an open record keeps a listener on the one
// `viewport`, and would hear the next test's render scale.
const built: SettlementRecord[] = [];
afterEach(() => {
  built.splice(0).forEach((record) => record.close());
});

function tracked(...args: ConstructorParameters<typeof SettlementRecord>) {
  const record = new SettlementRecord(...args);
  built.push(record);
  return record;
}

function opened(onClose = vi.fn()) {
  const stage = fakeScene();
  const record = tracked(stage.scene, { x: 540, bottom: 454 }, onClose);
  record.set(settlementRecord(pending));
  record.open();
  return { ...stage, record, onClose };
}

describe("SettlementRecord (FS-GV8WN R21)", () => {
  it("should show the carried and lost items by name", () => {
    const { texts, record } = opened();
    expect(record.isOpen()).toBe(true);
    for (const name of ["Iron Blade", "Bone Ring", "Runed Axe", "Health Potion"]) expect(texts()).toContain(name);
  });

  it("should take its height from its content, its bottom on the anchor", () => {
    const { live } = opened();
    const panel = live().find((m) => m.kind === "container")!;
    const blocker = live().find((m) => m.name === "settlement-record")!;
    const [, centreY, , height] = blocker.args as number[];
    expect(centreY - height / 2).toBe(panel.args[1]);
    expect(centreY + height / 2).toBe(454);
  });

  it("should close on its amber Close button, and tell its owner", () => {
    const { hit, record, onClose, live } = opened();
    const close = hit("close-the-record")!;
    close.handlers.pointerdown();
    expect(onClose).toHaveBeenCalledTimes(1);
    record.close();
    expect(record.isOpen()).toBe(false);
    expect(live()).toHaveLength(0);
  });

  // R20: confirmation re-sends the same content; only the status line moves
  it("should change only the status line when the confirmed copy arrives while open", () => {
    const { record, made, texts, textMade } = opened();
    const before = made.length;
    const status = textMade("Settling…")!;
    record.set(settlementRecord(confirmed));
    expect(made.length).toBe(before);
    expect(status.args[2]).toBe("Settled");
    expect(texts()).not.toContain("Settling…");
  });

  it("should draw nothing while closed, and the latest copy when opened again", () => {
    const { record, texts } = opened();
    record.close();
    record.set(settlementRecord(confirmed));
    expect(texts()).toHaveLength(0);
    record.open();
    expect(texts()).toContain("Settled");
    expect(texts()).toContain("Iron Blade");
  });

  it("should open once, not stack a second panel", () => {
    const { record, live } = opened();
    record.open();
    expect(live().filter((m) => m.kind === "container")).toHaveLength(1);
  });

  it("should say so when nothing came home, and leave out an empty lost list", () => {
    const stage = fakeScene();
    const record = tracked(stage.scene, { x: 540, bottom: 454 }, vi.fn());
    record.set(settlementRecord({ ...pending, carried: [], lost: [] }));
    record.open();
    expect(stage.texts()).toContain("Nothing came home");
    expect(stage.texts().some((t) => /^LOST$/.test(t))).toBe(false);
  });
});

describe("SettlementRecord at another logical width (FS-ZAJMH R13)", () => {
  it("should stand an open record, and its hit areas, at its new anchor, still open with the same content", () => {
    const { record, live, texts } = opened();
    const before = texts();
    record.relayout({ x: 640, bottom: 454 });
    expect(record.isOpen()).toBe(true);
    expect(texts()).toEqual(before);
    const panel = live().filter((m) => m.kind === "container");
    expect(panel).toHaveLength(1);
  });

  it("should take the new anchor while closed, and open there", () => {
    const { record } = opened();
    record.close();
    record.relayout({ x: 640, bottom: 454 });
    expect(record.isOpen()).toBe(false);
    record.open();
    expect(record.isOpen()).toBe(true);
  });
});

// FS-GV8WN §Change: The settlement record scrolls S2–S4, S7: where the rows stand, how tall the
// scroll area is, and the thumb.
describe("the settlement record's layout (FS-GV8WN §Change: The settlement record scrolls)", () => {
  it.each([
    [0, 4],
    [3, 4],
    [8, 4],
    [9, 5],
    [11, 6],
    [20, 10],
  ])("should put %i rows' first column at %i rows", (n, first) => {
    expect(recordColumnRows(n)).toBe(first);
  });

  it("should fill the columns top to bottom, then the second", () => {
    const spots = (n: number) =>
      Array.from({ length: n }, (_, i) => recordRowSpot(i, n));
    expect(spots(9).map((s) => s.column)).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1]);
    expect(spots(9).map((s) => s.row)).toEqual([0, 1, 2, 3, 4, 0, 1, 2, 3]);
    expect(spots(11).filter((s) => s.column === 0)).toHaveLength(6);
    expect(spots(11).filter((s) => s.column === 1)).toHaveLength(5);
    expect(spots(6).map((s) => [s.column, s.row])).toEqual([
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 0],
      [1, 1],
    ]);
  });

  it("should leave an empty LOST out of the content, and keep the carried line", () => {
    const rows = (n: number) =>
      Array.from({ length: n }, () => ({ name: "x" }));
    expect(recordContentHeight({ carried: [], lost: [] })).toBe(48);
    expect(recordContentHeight({ carried: rows(8), lost: rows(8) })).toBe(216);
    expect(recordContentHeight({ carried: rows(11), lost: rows(3) })).toBe(
      148 + 88,
    );
  });

  it.each([
    // content, anchor bottom, area
    [48, 454, 48],
    [216, 454, 216],
    [400, 454, 216],
    // the panel would rise past 8 px from the top: 300 − 8 − 198
    [400, 300, 94],
    // never less than a row
    [400, 100, 20],
  ])(
    "should make the area of %i px content over an anchor at %i px %i px tall",
    (content, bottom, area) => {
      expect(recordAreaHeight(content, bottom)).toBe(area);
    },
  );

  it.each([
    [-24, 0],
    [0, 0],
    [24, 24],
    [100, 84],
    [500, 84],
  ])(
    "should clamp an offset of %i to %i, the content 300 in a 216 area",
    (offset, kept) => {
      expect(recordScroll(offset, 300, 216)).toBe(kept);
    },
  );

  it("should keep a fitting area at 0 whatever is asked", () => {
    expect(recordScroll(48, 216, 216)).toBe(0);
    expect(recordScroll(24, 48, 48)).toBe(0);
  });

  it("should draw no thumb while the content fits", () => {
    expect(recordThumb(216, 216, 0)).toBeNull();
    expect(recordThumb(48, 48, 0)).toBeNull();
  });

  it("should never draw the thumb under 16 px, and keep it on its track", () => {
    expect(recordThumb(216, 216 * 40, 0)!.height).toBe(16);
    expect(recordThumb(216, 216 * 40, 216 * 39)!.y).toBe(200);
  });
});

/** A settlement of `carried` items home (every other one found) and `lost` left in the barrow. */
const listed = (carried: number, lost: number): SettlementPayload => ({
  ...pending,
  carried: Array.from({ length: carried }, (_, i) => ({
    ...item(`Carried ${i}`),
    found: i % 2 === 1,
  })),
  lost: Array.from({ length: lost }, (_, i) => ({
    ...item(`Lost ${i}`),
    reason: i % 2 === 0 ? ("unsafe" as const) : ("consumed" as const),
  })),
});

describe("SettlementRecord of a long list (FS-GV8WN §Change: The settlement record scrolls S1–S3)", () => {
  function long(
    carried: number,
    lost: number,
    anchor = { x: 540, bottom: 454 },
  ) {
    const stage = fakeScene();
    const onClose = vi.fn();
    const record = tracked(stage.scene, anchor, onClose);
    record.set(settlementRecord(listed(carried, lost)));
    record.open();
    return { ...stage, record, onClose };
  }

  it("should draw all 14 names of 11 carried and 3 lost, their marks, and no count of the rest", () => {
    const { texts } = long(11, 3);
    for (let i = 0; i < 11; i++) expect(texts()).toContain(`Carried ${i}`);
    for (let i = 0; i < 3; i++) expect(texts()).toContain(`Lost ${i}`);
    expect(texts().some((t) => /and \d+ more/.test(t))).toBe(false);
  });
});

describe("SettlementRecord's scroll area (FS-GV8WN §Change: The settlement record scrolls S4, S5)", () => {
  function long(
    carried: number,
    lost: number,
    anchor = { x: 540, bottom: 454 },
  ) {
    const stage = fakeScene();
    const record = tracked(stage.scene, anchor, vi.fn());
    record.set(settlementRecord(listed(carried, lost)));
    record.open();
    const blocker = stage.hit("settlement-record")!;
    const [, centreY, , height] = blocker.args as number[];
    return { ...stage, record, top: centreY - height / 2, height };
  }

  it("should take the Layer, its texts and the mask's shape down on close", () => {
    const { record, live } = long(11, 3);
    record.close();
    expect(live()).toHaveLength(0);
  });
});

describe("SettlementRecord under the wheel (FS-GV8WN §Change: The settlement record scrolls S6, S7)", () => {
  // 11 carried and 8 lost: 148 + 108 = 256 px of content in a 216 px area, 40 px to scroll
  function long(carried = 11, lost = 8) {
    const stage = fakeScene();
    const record = tracked(stage.scene, { x: 540, bottom: 454 }, vi.fn());
    record.set(settlementRecord(listed(carried, lost)));
    record.open();
    const thumb = () =>
      stage
        .live()
        .find((m) => m.kind === "graphics" && m.calls.setDepth !== undefined)!;
    const where = (t: string) => stage.at(stage.textMade(t)!);
    return { ...stage, record, thumb, where };
  }
  const fixed = [
    "FALLEN IN THE BARROW",
    "Settling…",
    "Experience +40 · Risen to level 3",
    "Slain 4 · 1:35 in the delve",
    "CLOSE",
  ];

  it("should move the headings and rows up 24 px a notch down, and leave the fixed parts", () => {
    const { wheel, where } = long();
    const rowsBefore = ["CARRIED HOME", "Carried 0", "LOST", "Lost 7"].map(
      where,
    );
    const fixedBefore = fixed.map(where);
    wheel("settlement-record", 100);
    expect(["CARRIED HOME", "Carried 0", "LOST", "Lost 7"].map(where)).toEqual(
      rowsBefore.map(([x, y]) => [x, y - 24]),
    );
    expect(fixed.map(where)).toEqual(fixedBefore);
  });

  it("should stop at the content's end and at the top", () => {
    const { wheel, where } = long();
    const [, y0] = where("Carried 0");
    wheel("settlement-record", 1);
    wheel("settlement-record", 1);
    wheel("settlement-record", 1);
    expect(where("Carried 0")[1]).toBe(y0 - 40);
    wheel("close-the-record", -1);
    expect(where("Carried 0")[1]).toBe(y0 - 16);
    wheel("settlement-record", -3);
    wheel("settlement-record", -3);
    expect(where("Carried 0")[1]).toBe(y0);
  });

  it.each([
    ["settlement-record", 1],
    ["close-the-record", 1],
    ["settlement-record", 0],
    ["close-the-record", -1],
  ])(
    "should stop every wheel on %s (dy %i), so nothing under the panel answers",
    (name, dy) => {
      const { wheel } = long();
      expect(wheel(name, dy)).toHaveBeenCalledTimes(1);
    },
  );

  it("should move nothing in a record that fits, and draw no thumb, but still stop the wheel", () => {
    const { wheel, placed, thumb } = long(4, 4);
    const before = placed();
    expect(wheel("settlement-record", 1)).toHaveBeenCalledTimes(1);
    expect(placed()).toEqual(before);
    expect(thumb().calls.fillRoundedRect).toBeUndefined();
  });
});

describe("SettlementRecord's offset across updates (FS-GV8WN §Change: The settlement record scrolls S8)", () => {
  function scrolled(bottom = 454) {
    const stage = fakeScene();
    const record = tracked(stage.scene, { x: 540, bottom }, vi.fn());
    record.set(settlementRecord(listed(11, 8)));
    record.open();
    const y = () => stage.at(stage.textMade("Carried 0")!)[1];
    const top = y();
    return { ...stage, record, y, top };
  }

  it("should keep the offset when the confirmed copy lands", () => {
    const { record, wheel, y, top } = scrolled();
    wheel("settlement-record", 1);
    record.set(settlementRecord({ ...listed(11, 8), status: "confirmed" }));
    expect(y()).toBe(top - 24);
  });

  it("should open a settlement with new content at the top", () => {
    const { record, wheel, y, top } = scrolled();
    wheel("settlement-record", 1);
    record.set(settlementRecord({ ...listed(11, 8), kills: 9 }));
    expect(y()).toBe(top);
  });

  it("should keep the offset across a relayout, clamped to the new area", () => {
    const { record, wheel, at, textMade } = scrolled(300);
    const head = () => at(textMade("CARRIED HOME")!)[1];
    // 256 px in a 94 px area: 162 to scroll
    for (let i = 0; i < 3; i++) wheel("settlement-record", 1);
    record.relayout({ x: 640, bottom: 300 });
    expect(head()).toBe(8 + 90 - 72);
    for (let i = 0; i < 5; i++) wheel("settlement-record", 1);
    expect(head()).toBe(8 + 90 - 162);
    // back to a 216 px area: only 40 to scroll
    record.relayout({ x: 540, bottom: 454 });
    expect(head()).toBe(40 + 90 - 40);
  });

  it("should open at the top once closed and opened again", () => {
    const { record, wheel, y, top } = scrolled();
    wheel("settlement-record", 1);
    record.close();
    record.open();
    expect(y()).toBe(top);
  });
});

describe("SettlementRecord's clip at a new render scale (FS-GV8WN §Change: The settlement record scrolls S5)", () => {
  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

  function opened11() {
    const stage = fakeScene();
    const record = tracked(stage.scene, { x: 540, bottom: 454 }, vi.fn());
    record.set(settlementRecord(listed(11, 3)));
    record.open();
    vi.mocked(maskInView).mockClear();
    vi.mocked(fillMaskArea).mockClear();
    const shape = stage.live().find((m) => m.kind === "maskShape")!;
    return { ...stage, record, shape };
  }

  it("should stop watching the render scale once closed", () => {
    // close() also drops the area a leaked listener would redraw, so a quiet redraw alone
    // can't tell a removed listener from one left on the `viewport`: each `onChange` the
    // record makes hands back an unsubscribe that is watched here.
    const unsubscribes: (() => void)[] = [];
    const onChange = viewport.onChange.bind(viewport);
    const spy = vi.spyOn(viewport, "onChange").mockImplementation((listener) => {
      const unsubscribe = vi.fn(onChange(listener));
      unsubscribes.push(unsubscribe);
      return unsubscribe;
    });
    onTestFinished(() => spy.mockRestore());
    const { record } = opened11();
    expect(unsubscribes).toHaveLength(1);
    record.close();
    expect(unsubscribes[0]).toHaveBeenCalledTimes(1);
    viewport.set({ width: 1080, height: 720, renderScale: 1.5 });
    expect(fillMaskArea).not.toHaveBeenCalled();
  });

  it.each(["shutdown", "destroy"])(
    "should stop watching the render scale at the scene's %s, which drops the record unclosed",
    (end) => {
      const { events } = opened11();
      events.emit(end);
      viewport.set({ width: 1080, height: 720, renderScale: 1.5 });
      expect(fillMaskArea).not.toHaveBeenCalled();
    },
  );

  it("should leave no scene-end hook behind once closed", () => {
    const { record, events } = opened11();
    record.close();
    expect(
      events.listenerCount("shutdown") + events.listenerCount("destroy"),
    ).toBe(0);
  });
});
