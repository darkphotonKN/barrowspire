import { EventEmitter } from "eventemitter3";
import { afterEach, describe, expect, it } from "vitest";
import { viewport } from "@/render/viewport";
import type Phaser from "phaser";
import { createChatStore, type ChatLinePayload } from "@/stores/chatStore";
import { ChatWindow, type ChatWindowOptions } from "./ChatWindow";
import { snapshotItemView, type ItemSnapshot } from "@/chat/itemLinks";
import { itemTipRow } from "./gearOverlayLayout";
import { buildItemTip } from "./itemTip";
import { buttonWidth, resolvedRowY, rowLefts } from "./resolvedRow";
import {
  CHAT_WINDOW_MARGIN,
  CHAT_FOLD_OPEN,
  CHAT_FOLD_SHUT,
  CHAT_VISIBLE_LINES,
  CHAT_PAD,
  CHAT_SCROLL_W,
  CHAT_LINES_GAP,
  CHAT_TAG_PAD_Y,
  CHAT_TAG_PAD,
  CHAT_TAG_SPACE,
  chatFieldRect,
  chatFoldButton,
  chatPickerList,
  chatPickerRect,
  chatScrollThumb,
  chatScrollTrack,
  chatWindowFrame,
} from "./chatWindowLayout";

// FS-WJGFJ §Requirements C17–C23, C29, C31. I-WJGFJ-3: the window as a scene draws it, on a
// recording stand-in for the Phaser scene.

interface FakeText {
  content: string;
  color: string;
  x: number;
  y: number;
  height: number;
  depth?: number;
  scroll?: number;
  alpha: number;
  originX: number;
  fontSize?: string;
  destroyed: boolean;
  /** The handler a toggle registered for pointerdown, if it is interactive. */
  onPress?: () => void;
  /** The handler a button registered for pointerup, if it acts on release. */
  onRelease?: () => void;
  /** The shape the text is masked by itself, if it is (Phaser 4's mask filter, `maskInView`). */
  mask?: FakeMask;
  /** The holder (a Phaser Layer) the text was moved into, if any. */
  holder?: FakeHolder;
  /** The object the window holds, as Phaser lists it under the pointer (`currentlyOver`). */
  obj?: object;
}

/** A ground the window stands on the UI scene (a Phaser Zone): its rect, depth and input. */
interface FakeZone {
  x: number;
  y: number;
  width: number;
  height: number;
  depth?: number;
  scroll?: number;
  interactive: boolean;
  handCursor: boolean;
  destroyed: boolean;
  obj: object;
}

interface FakeMask {
  destroyed: boolean;
  destroy(): void;
  /** What the shape draws now: its filled rects. */
  rects(): number[][];
  /** The alpha each of those rects is filled at. */
  alphas(): number[];
}

/** A graphics layer the window draws shapes in: the panel, the scrollbar, the link tags' grounds. */
interface FakePanel {
  depth?: number;
  scroll?: number;
  destroyed: boolean;
  /** Each filled rect, and the colour and alpha each fill was set to. */
  rects: number[][];
  fills: [number, number][];
  /** The holder (a Phaser Layer) it was moved into, if any. */
  holder?: FakeHolder;
}

/** A Phaser Layer as the window holds its lines in it. */
interface FakeHolder {
  depth?: number;
  destroyed: boolean;
  /** The shape the holder is masked by, if it is. */
  mask?: FakeMask;
  /** How often it was moved to the top of the scene's display list. */
  raised: number;
}

/** A container the window made: a hovered link tag's item tip (FS-KBA4Q R37). */
interface FakeTip {
  x: number;
  y: number;
  depth?: number;
  scroll?: number;
  destroyed: boolean;
  /** How often it was placed. */
  placed: number;
  /** The words drawn in it. */
  texts: FakeText[];
}

/** The mask a drawn text shows through: its own, or its holder's while it sits in one. */
const maskOver = (t: FakeText): FakeMask | undefined =>
  t.mask ?? (t.holder && !t.holder.destroyed ? t.holder.mask : undefined);

/** `heightOf` sets a text's drawn height by its words, as a wrapped line's would be. */
function fakeScene(heightOf: (content: string) => number = () => 18) {
  const texts: FakeText[] = [];
  const maskRecords: FakeMask[] = [];
  /** Each mask shape made, by the object the window holds. */
  const shapes = new Map<object, FakeMask>();
  /** Each text, by the object the window holds. */
  const textOf = new Map<object, FakeText>();
  const holders: FakeHolder[] = [];
  /** Every mask laid, on a text or a holder (`filters.external.addMask`). */
  let masksLaid = 0;
  const panels: FakePanel[] = [];
  /** Each graphics layer, by the object the window holds. */
  const panelOf = new Map<object, FakePanel>();
  const keys = Object.assign(new EventEmitter(), {
    enabled: true,
    resetKeys: () => undefined,
  });
  /** What Phaser's own hit test finds under the still pointer now, top-most first: nothing, by default. */
  let under: object[] = [];
  const input = Object.assign(new EventEmitter(), {
    keyboard: keys,
    activePointer: { x: 0, y: 0 },
    hitTestPointer: () => [...under],
    sortGameObjects: (list: object[]) => list,
  });
  const tips: FakeTip[] = [];
  // a Phaser Container: destroying it destroys what it holds
  const container = (x: number, y: number, children: { destroy(): void }[]) => {
    const tip: FakeTip = {
      x,
      y,
      destroyed: false,
      placed: 0,
      texts: children.flatMap((child) => textOf.get(child) ?? []),
    };
    tips.push(tip);
    const self: Record<string, unknown> = {
      setDepth: (d: number) => ((tip.depth = d), self),
      setScrollFactor: (sf: number) => ((tip.scroll = sf), self),
      setPosition: (nx: number, ny: number) => ((tip.x = nx), (tip.y = ny), tip.placed++, self),
      destroy: () => {
        tip.destroyed = true;
        children.forEach((child) => child.destroy());
      },
    };
    return self;
  };
  const zones: FakeZone[] = [];
  const zone = (x: number, y: number, width: number, height: number) => {
    const self: Record<string, unknown> = {};
    const z: FakeZone = { x, y, width, height, interactive: false, handCursor: false, destroyed: false, obj: self };
    zones.push(z);
    Object.assign(self, {
      setOrigin: () => self,
      setScrollFactor: (sf: number) => ((z.scroll = sf), self),
      setDepth: (d: number) => ((z.depth = d), self),
      setInteractive: (config?: { useHandCursor?: boolean }) => (
        (z.interactive = true), (z.handCursor = !!config?.useHandCursor), self
      ),
      setPosition: (nx: number, ny: number) => ((z.x = nx), (z.y = ny), self),
      setSize: (w: number, h: number) => ((z.width = w), (z.height = h), self),
      destroy: () => void (z.destroyed = true),
    });
    return self;
  };

  const graphics = (masks = false) => {
    const g: FakePanel = {
      destroyed: false,
      rects: [],
      fills: [],
    };
    if (!masks) panels.push(g);
    // a mask shape: alive until destroyed, as the lines masked by it read it
    const mask: FakeMask | undefined = masks
      ? {
          destroyed: false,
          destroy: () => void (mask!.destroyed = true),
          rects: () => g.rects,
          alphas: () => g.fills.map(([, alpha]) => alpha),
        }
      : undefined;
    if (mask) maskRecords.push(mask);
    const self: Record<string, unknown> = {
      setScrollFactor: (s: number) => ((g.scroll = s), self),
      setDepth: (d: number) => ((g.depth = d), self),
      clear: () => ((g.rects = []), (g.fills = []), self),
      fillStyle: (colour: number, alpha = 1) => (
        g.fills.push([colour, alpha]),
        self
      ),
      lineStyle: () => self,
      fillRect: (...r: number[]) => (g.rects.push(r), self),
      fillRoundedRect: (...r: number[]) => (g.rects.push(r.slice(0, 4)), self),
      strokeRect: () => self,
      strokeRoundedRect: () => self,
      lineBetween: () => self,
      fillTriangle: () => self,
      fillCircle: () => self,
      destroy: () => {
        g.destroyed = true;
        mask?.destroy();
      },
    };
    if (mask) shapes.set(self, mask);
    panelOf.set(self, g);
    return self;
  };
  const text = (
    x: number,
    y: number,
    content: string,
    style: { color?: string; fontSize?: string } = {},
  ) => {
    const t: FakeText = {
      content,
      color: style.color ?? "",
      fontSize: style.fontSize,
      x,
      y,
      height: heightOf(content),
      alpha: 1,
      originX: 0,
      destroyed: false,
    };
    texts.push(t);
    const self: Record<string, unknown> = {
      setScrollFactor: (s: number) => ((t.scroll = s), self),
      setDepth: (d: number) => ((t.depth = d), self),
      setOrigin: (ox: number) => ((t.originX = ox), self),
      setAlpha: (a: number) => ((t.alpha = a), self),
      setInteractive: () => self,
      on: (event: string, cb: () => void) => {
        if (event === "pointerdown") t.onPress = cb;
        if (event === "pointerup") t.onRelease = cb;
        return self;
      },
      get width() {
        return t.content.length * 7;
      },
      // the canvas context a text measures words with, at the same 7 a character
      context: {
        measureText: (words: string) => ({ width: words.length * 7 }),
      },
      setVisible: () => self,
      scrollFactorX: 0,
      scrollFactorY: 0,
      filtersFocusContext: false,
      enableFilters: () => self,
      filters: {
        external: {
          addMask: (shape: object) => (
            masksLaid++,
            (t.mask = shapes.get(shape)),
            {}
          ),
        },
      },
      setPosition: (nx: number, ny: number) => ((t.x = nx), (t.y = ny), self),
      destroy: () => {
        t.destroyed = true;
        t.holder = undefined;
      },
      get height() {
        return t.height;
      },
    };
    textOf.set(self, t);
    t.obj = self;
    return self;
  };
  // a Phaser Layer: no transform and no size, so its filters focus the camera's context
  const layer = () => {
    const h: FakeHolder = { destroyed: false, raised: 0 };
    holders.push(h);
    const self: Record<string, unknown> = {
      setDepth: (d: number) => ((h.depth = d), self),
      setToTop: () => (h.raised++, self),
      add: (child: object) => {
        const held = textOf.get(child) ?? panelOf.get(child);
        if (held) held.holder = h;
        return self;
      },
      filtersFocusContext: true,
      filterCamera: { setOrigin: () => undefined },
      enableFilters: () => self,
      filters: {
        external: {
          addMask: (shape: object) => (
            masksLaid++,
            (h.mask = shapes.get(shape)),
            {}
          ),
        },
      },
      destroy: () => void (h.destroyed = true),
    };
    return self;
  };

  const events = new EventEmitter();
  const scene = {
    events,
    add: { graphics: () => graphics(), text, layer, zone, container },
    make: { graphics: () => graphics(true) },
    cameras: { main: { originX: 0, originY: 0 } },
    input,
  } as unknown as Phaser.Scene;

  // top to bottom, as the player reads them
  const shown = () =>
    texts.filter((t) => !t.destroyed).sort((a, b) => a.y - b.y);
  // only the message area's lines, not the filter row's or the input row's words
  const messageTexts = (bottom = BOTTOM) => {
    const m = chatWindowFrame(X, bottom).messages;
    return shown().filter((t) => t.y >= m.y && t.y < m.y + m.height);
  };
  /** A wheel over (x, y), with what Phaser lists top-most there (`currentlyOver`): nothing, by default. */
  const wheel = (x: number, y: number, dy: number, over: object[] = []) =>
    input.emit("wheel", { x, y }, over, 0, dy);
  const press = (key: string) => keys.emit(`keydown-${key}`);
  return {
    scene,
    shown,
    messageTexts,
    panels,
    zones,
    tips,
    /** The item tips showing now. */
    tipsShown: () => tips.filter((tip) => !tip.destroyed),
    /** Sets what Phaser's own hit test finds under the still pointer from now on. */
    coverPointer: (list: object[]) => void (under = list),
    maskRecords,
    holders,
    masksLaid: () => masksLaid,
    input,
    keys,
    events,
    wheel,
    press,
    /** One frame: the window re-reads who owns the keys. */
    frame: () => events.emit("postupdate"),
  };
}

let minted = 0;
const stamped = (
  text: string,
  extra: Partial<ChatLinePayload> = {},
): ChatLinePayload => ({
  message_id: `id-${++minted}`,
  sender_id: "s",
  sender_name: "Wren",
  channel: "area",
  scope: "pod",
  sent_at: "2026-10-31T09:30:15.250Z",
  text,
  ...extra,
});

const BOTTOM = 700;
const X = 10;

function rig() {
  const store = createChatStore();
  const s = fakeScene();
  const window = new ChatWindow(s.scene, store, X, BOTTOM);
  const say = (text: string, extra: Partial<ChatLinePayload> = {}) =>
    store.getState().receive(stamped(text, extra));
  const contents = () =>
    s.messageTexts().map((t) => t.content.replace(/^Wren: /, ""));
  return { ...s, store, window, say, contents };
}

describe("ChatWindow (C20, C22, C29: the stream drawn)", () => {
  it("should draw a line the moment the store gets it", () => {
    const { say, messageTexts } = rig();

    say("hello");

    const [t] = messageTexts();
    expect(t.content).toBe("Wren: hello");
  });

  // FS-KCQ06 C14, C16: a whisper reads From or To by who sent it, in the whisper colour, under the
  // Whisper tab; its notices are system lines with the server's words
  it("should draw a received whisper as From Name and the echo as To Name, and hide both with the Whisper tab", () => {
    const store = createChatStore();
    const s = fakeScene();
    new ChatWindow(s.scene, store, X, BOTTOM, { selfId: () => "p-wren" });
    const whisper = {
      channel: "whisper" as const,
      scope: "p-kaelen",
      target_id: "p-kaelen",
      target_name: "Kaelen",
    };
    store
      .getState()
      .receive(stamped("ho there", { ...whisper, sender_id: "p-wren" }));
    store.getState().receive(
      stamped("well met", {
        ...whisper,
        sender_id: "p-kaelen",
        sender_name: "Kaelen",
        scope: "p-wren",
        target_id: "p-wren",
        target_name: "Wren",
      }),
    );

    const [echo, received] = s.messageTexts();
    expect(echo.content).toBe("To Kaelen: ho there");
    expect(received.content).toBe("From Kaelen: well met");

    toggleOf(s, "Whisper").onPress!();
    expect(s.messageTexts()).toEqual([]);
    toggleOf(s, "Whisper").onPress!();
    expect(s.messageTexts()).toHaveLength(2);
  });

  it("should show only the newest eight lines while following", () => {
    const { say, contents } = rig();

    for (let i = 1; i <= 12; i++) say(`l${i}`);

    expect(contents()).toEqual([
      "l5",
      "l6",
      "l7",
      "l8",
      "l9",
      "l10",
      "l11",
      "l12",
    ]);
    expect(contents()).toHaveLength(CHAT_VISIBLE_LINES);
  });
});

describe("ChatWindow (C21: scrolling)", () => {
  const frame = chatWindowFrame(X, BOTTOM);
  const overMessages = { x: frame.messages.x + 20, y: frame.messages.y + 20 };

  it("should scroll one line back per wheel notch over the messages, and back down to following", () => {
    const { say, wheel, contents } = rig();
    for (let i = 1; i <= 12; i++) say(`l${i}`);

    wheel(overMessages.x, overMessages.y, -100);
    expect(contents()).toEqual([
      "l4",
      "l5",
      "l6",
      "l7",
      "l8",
      "l9",
      "l10",
      "l11",
    ]);

    wheel(overMessages.x, overMessages.y, 100);
    expect(contents()).toEqual([
      "l5",
      "l6",
      "l7",
      "l8",
      "l9",
      "l10",
      "l11",
      "l12",
    ]);
  });

  describe("at a render scale (FS-ZAJMH R15: Phaser's pointer.x/y are backing px)", () => {
    afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

    it("should scroll on a wheel over the messages at render scale 1.5, and not beside them", () => {
      const rs = 1.5;
      viewport.set({ width: 1080, height: 720, renderScale: rs });
      const { say, wheel, contents } = rig();
      for (let i = 1; i <= 12; i++) say(`l${i}`);
      // backing px that read as logical units would be over the messages: above them, really
      expect(overMessages.y / rs).toBeLessThan(frame.messages.y);
      wheel(overMessages.x, overMessages.y, -100);
      expect(contents().at(-1)).toBe("l12");
      wheel(overMessages.x * rs, overMessages.y * rs, -100);
      expect(contents().at(-1)).toBe("l11");
    });
  });

  it("should hold still while scrolled back when a new line arrives, and follow again at the bottom", () => {
    const { say, wheel, contents } = rig();
    for (let i = 1; i <= 12; i++) say(`l${i}`);
    wheel(overMessages.x, overMessages.y, -100);
    const held = contents();

    say("l13");
    expect(contents()).toEqual(held);

    wheel(overMessages.x, overMessages.y, 100);
    wheel(overMessages.x, overMessages.y, 100);
    expect(contents()).toContain("l13");
    say("l14");
    expect(contents()[contents().length - 1]).toBe("l14");
  });
});

describe("ChatWindow teardown", () => {
  it("should stop listening to the store and the wheel and destroy what it drew", () => {
    const { window, say, shown, input, panels } = rig();
    say("before");

    window.destroy();
    say("after");

    expect(shown()).toHaveLength(0);
    expect(panels.every((p) => p.destroyed)).toBe(true);
    expect(input.listenerCount("wheel")).toBe(0);
  });
});

// ── The input row (I-WJGFJ-4, FS-WJGFJ R26–R28) ─────────────────────────────────────────────

interface FakeField {
  value: string;
  /** Whether the DOM row is shown; it is hidden while the player is not typing. */
  visible: boolean;
  channel: import("@/stores/chatStore").ChatChannel;
  focused: boolean;
  rect: { x: number; y: number; width: number; height: number };
  destroyed: boolean;
  events?: import("./chatInputField").ChatInputFieldEvents;
}

function inputRig(
  mayOpen = () => true,
  selfId?: () => string | undefined,
  heightOf?: (content: string) => number,
  open?: ReadonlySet<import("@/stores/chatStore").ChatChannel>,
  extra: Partial<ChatWindowOptions> = {},
) {
  const store = createChatStore();
  const s = fakeScene(heightOf);
  const fields: FakeField[] = [];
  const sent: unknown[] = [];
  const window = new ChatWindow(s.scene, store, X, BOTTOM, {
    ...extra,
    selfId,
    input: {
      mayOpen,
      open,
      send: (line) => sent.push(line),
      makeField: (_scene, rect, events) => {
        const f: FakeField = {
          value: "",
          // as a DOM element might start: the window must show it itself
          visible: false,
          channel: "area",
          focused: false,
          rect,
          destroyed: false,
          events,
        };
        fields.push(f);
        return {
          get value() {
            return f.value;
          },
          set value(v: string) {
            f.value = v;
          },
          get channel() {
            return f.channel;
          },
          set channel(c) {
            f.channel = c;
          },
          focus: () => {
            f.focused = true;
            events.focused();
          },
          blur: () => {
            f.focused = false;
            events.blurred();
          },
          moveTo: (r) => void (f.rect = r),
          show: () => void (f.visible = true),
          hide: () => void (f.visible = false),
          destroy: () => void (f.destroyed = true),
        };
      },
    },
  });
  const field = () => fields[0];
  return { ...s, store, window, field, sent };
}

describe("ChatWindow input (C26: Enter opens, Enter sends)", () => {
  it("should open on Enter in the scene, send on Enter in the field and stay open, close on Enter again", () => {
    const { press, field, sent, keys, window } = inputRig();

    press("ENTER");
    expect(field().focused).toBe(true);
    expect(keys.enabled).toBe(false);
    expect(window.isTyping()).toBe(true);

    field().value = "hello";
    field().events!.keyDown("Enter", false);

    expect(sent).toEqual([{ channel: "area", text: "hello" }]);
    expect(field().focused).toBe(true);
    expect(keys.enabled).toBe(false);

    field().events!.keyDown("Enter", false);
    expect(field().focused).toBe(false);
    expect(keys.enabled).toBe(true);
  });

  it("should drop the draft and close when the keys are taken (the run's end, FS-TQZ5J § Change: Batch 6, R128)", () => {
    let may = true;
    const { press, field, window, keys } = inputRig(() => may);
    press("ENTER");
    field().value = "half";

    may = false;
    window.sync();

    expect(field().value).toBe("");
    expect(window.isTyping()).toBe(false);
    expect(keys.enabled).toBe(true);
  });
});

// ── The filter row (I-WJGFJ-5, FS-WJGFJ R24, R25) ──────────────────────────────────────────

const toggleOf = (s: ReturnType<typeof fakeScene>, label: string) => {
  const t = s.shown().find((x) => x.content === label);
  expect(t, `a toggle reading ${label}`).toBeDefined();
  return t!;
};

describe("ChatWindow filter row (R24)", () => {
  it("should hide a channel's lines when its toggle is pressed, and bring them back on the next press", () => {
    const s = rig();
    s.say("in town");
    s.say("far away", { channel: "world" });

    toggleOf(s, "Area").onPress!();
    expect(s.contents()).toEqual(["far away"]);
    expect(s.store.getState().lines).toHaveLength(2);

    toggleOf(s, "Area").onPress!();
    expect(s.contents()).toEqual(["in town", "far away"]);
  });

  it("should not move a scrolled-back view when a hidden channel's line arrives", () => {
    const s = rig();
    for (let i = 1; i <= 12; i++) s.say(`l${i}`);
    toggleOf(s, "World").onPress!();
    const frame = chatWindowFrame(X, BOTTOM);
    s.wheel(frame.messages.x + 20, frame.messages.y + 20, -100);
    const held = s.contents();

    s.say("ignored", { channel: "world" });

    expect(s.contents()).toEqual(held);
  });
});

describe("ChatWindow covers (R31)", () => {
  it("should say a point inside the panel is its own and one beside it is not", () => {
    const { window } = rig();
    const panel = chatWindowFrame(X, BOTTOM).panel;

    expect(window.holds(panel.x + 5, panel.y + 5)).toBe(true);
    expect(window.holds(panel.x + panel.width + 5, panel.y + 5)).toBe(false);
    expect(window.holds(panel.x + 5, panel.y - 5)).toBe(false);
  });
});

// ── The look, the picker and folding (I-WJGFJ-6, FS-WJGFJ Amendment 2026-10-31) ─────────────

const foldButtonOf = (s: ReturnType<typeof fakeScene>) => {
  const t = s
    .shown()
    .find((x) => x.content === CHAT_FOLD_OPEN || x.content === CHAT_FOLD_SHUT);
  expect(t, "a fold button").toBeDefined();
  return t!;
};

/** A whole click on the fold button: the press, then the release over it. */
const clickFold = (s: ReturnType<typeof fakeScene>) => {
  const button = foldButtonOf(s);
  button.onPress?.();
  button.onRelease?.();
};

describe("ChatWindow folding", () => {
  // asked 2026-11-02 (Nick): folding on the press shrank the window before the scene's attack
  // handler asked whether the press was the window's, so the press at the old corner attacked.
  it("should fold on the release, so the press at the corner is still the window's", () => {
    const s = rig();
    const button = foldButtonOf(s);
    const corner = chatFoldButton(chatWindowFrame(X, BOTTOM));

    button.onPress?.();

    expect(s.store.getState().folded).toBe(false);
    expect(s.window.holds(corner.x + 2, corner.y + 2)).toBe(true);

    button.onRelease!();
    expect(s.store.getState().folded).toBe(true);
  });

  it("should fold down to the input row and stop drawing lines and tabs, then unfold", () => {
    const s = rig();
    s.say("hello");

    clickFold(s);

    expect(s.store.getState().folded).toBe(true);
    expect(s.messageTexts()).toHaveLength(0);
    expect(s.shown().some((t) => t.content === "Area")).toBe(false);

    clickFold(s);
    expect(s.store.getState().folded).toBe(false);
    expect(s.contents()).toEqual(["hello"]);
  });
});

describe("ChatWindow canvas channel picker (FS-J267Q, I-J267Q-1)", () => {
  const frame = chatWindowFrame(X, BOTTOM);
  const picker = chatPickerRect(frame);
  const list = chatPickerList(frame);
  const mid = (r: { x: number; y: number; width: number; height: number }) => ({
    x: r.x + r.width / 2,
    y: r.y + r.height / 2,
  });
  const rowOf = (channel: string) =>
    list.rows.find((r) => r.channel === channel)!;
  const listTexts = (s: ReturnType<typeof inputRig>) =>
    s
      .shown()
      .filter(
        (t) =>
          t.y >= list.box.y - 4 &&
          t.y < list.box.y + list.box.height &&
          t.x < list.box.x + list.box.width,
      );
  const click = (
    s: ReturnType<typeof inputRig>,
    at: { x: number; y: number },
  ) => {
    s.input.emit("pointerdown", at);
    s.input.emit("pointerup", at);
  };

  it("should open the input and the list upward on a press on the picker, every shown channel", () => {
    const s = inputRig();
    click(s, mid(picker));

    expect(s.field().focused).toBe(true);
    const rows = listTexts(s);
    expect(rows.map((t) => t.content)).toEqual([
      "Area",
      "World",
      "Party",
      "Whisper",
    ]);
  });

  it("should pick the channel released on, write its prefix, shut the list and keep the field focused", () => {
    const s = inputRig();
    click(s, mid(picker));
    s.field().value = "hi";

    click(s, mid(rowOf("world")));

    expect(s.field().channel).toBe("world");
    expect(s.field().value).toBe("#hi");
    expect(s.field().focused).toBe(true);
    expect(listTexts(s).map((t) => t.content)).not.toContain("Whisper");
  });

  // FS-DQ0VV R10 (review nit): a gear drag begins with a press on the overlay, which lets go of the field
  // and so shuts the list (FS-J267Q R6): the drag's release over where the list was picks no channel
  it("should shut the open list on a press on a piece drawn over the window, so its release there picks nothing", () => {
    const s = inputRig();
    click(s, mid(picker));
    const before = s.field().channel;
    const bagItem = {};
    s.input.emit("pointerdown", { x: 5, y: 5 }, [bagItem]);
    expect(listTexts(s).map((t) => t.content), "the list is shut").not.toContain("World");
    s.input.emit("pointermove", mid(rowOf("world")));
    s.input.emit("pointerup", mid(rowOf("world")));
    expect(s.field().channel).toBe(before);
    // the picker opens it again, and a release of its own on a row picks
    click(s, mid(picker));
    click(s, mid(rowOf("world")));
    expect(s.field().channel).toBe("world");
  });

  it("should shut the list on a press outside it and keep typing when the press is on the panel", () => {
    const s = inputRig();
    click(s, mid(picker));
    s.input.emit("pointerdown", {
      x: frame.messages.x + frame.messages.width - 40,
      y: frame.messages.y + 10,
    });

    expect(listTexts(s).map((t) => t.content)).not.toContain("Whisper");
    expect(s.field().focused).toBe(true);
  });

  it("should redraw the picker on the channel Tab picks, and walk the open list with the arrows (I-J267Q-2)", () => {
    const s = inputRig();
    s.press("ENTER");
    s.field().events!.keyDown("Tab", false, false);
    expect(s.field().channel).toBe("world");
    expect(
      s.shown().some((t) => t.content === "World" && t.y >= frame.input.y - 4),
    ).toBe(true);

    click(s, mid(picker));
    s.field().events!.keyDown("ArrowDown", false);
    s.field().events!.keyDown("Enter", false);
    expect(s.field().channel).toBe("party");
    expect(s.sent).toEqual([]);
    expect(listTexts(s)).toHaveLength(0);

    click(s, mid(picker));
    s.field().events!.keyDown("Escape", false);
    expect(listTexts(s)).toHaveLength(0);
    expect(s.window.isTyping()).toBe(true);
  });

  it("should unfold a folded window and open the list over its lines when the picker is pressed", () => {
    const s = inputRig();
    s.store.getState().toggleFolded();
    const shut = chatPickerRect(chatWindowFrame(X, BOTTOM, true));
    click(s, mid(shut));
    expect(s.store.getState().folded).toBe(false);
    expect(listTexts(s).map((t) => t.content)).toEqual([
      "Area",
      "World",
      "Party",
      "Whisper",
    ]);
  });

  it("should hide the picker and shut the list while an overlay owns the keys", () => {
    let overlay = false;
    const s = inputRig(() => !overlay);
    click(s, mid(picker));

    overlay = true;
    s.frame();

    expect(listTexts(s)).toHaveLength(0);
    expect(
      s.shown().some((t) => t.content === "Area" && t.y >= frame.input.y - 4),
    ).toBe(false);

    overlay = false;
    s.frame();
    expect(
      s.shown().some((t) => t.content === "Area" && t.y >= frame.input.y - 4),
    ).toBe(true);
  });
});

// ── Clicking back into the game (asked 2026-10-31) ──────────────────────────────────────────
// Phaser prevents the default on a canvas mousedown, so the browser never moves focus off the
// text field by itself: the window lets go of it on any press outside the panel.

// Leaving /game destroys the game: Phaser's GameObjectFactory (`scene.add`) has destroyed itself
// before the scene lets its chat window go, and making a Text then throws. Closing the input as the
// window goes redrew the picker, and with the channel list open that drew new Texts (asked 2026-11-06).
describe("ChatWindow destroyed with its channel list open", () => {
  it("should draw nothing more while it goes, so a game destroy's dead factory is never asked", () => {
    const s = inputRig();
    const picker = chatPickerRect(chatWindowFrame(X, BOTTOM));
    const at = { x: picker.x + picker.width / 2, y: picker.y + picker.height / 2 };
    s.input.emit("pointerdown", at);
    s.input.emit("pointerup", at);
    expect(s.field().focused, "the list is open, the input with it").toBe(true);
    s.scene.add.text = () => {
      throw new TypeError("Cannot read properties of null (reading 'add')");
    };

    expect(() => s.window.destroy()).not.toThrow();
    expect(s.field().destroyed).toBe(true);
  });
});

describe("ChatWindow letting go of the input on a press in the world", () => {
  it("should close the input, keep the draft and give the keyboard back on a press outside the panel", () => {
    const { press, field, keys, window, input } = inputRig();
    press("ENTER");
    field().value = "half a thought";

    const panel = chatWindowFrame(X, BOTTOM).panel;
    input.emit("pointerdown", {
      x: panel.x + panel.width + 100,
      y: panel.y - 50,
    });

    expect(field().focused).toBe(false);
    expect(window.isTyping()).toBe(false);
    expect(keys.enabled).toBe(true);
    expect(field().value).toBe("half a thought");
  });
});

describe("ChatWindow unfolding to type (asked 2026-10-31)", () => {
  it("should unfold when the input opens while folded, and stay unfolded after sending", () => {
    const { press, field, store } = inputRig();
    store.getState().toggleFolded();

    press("ENTER");

    expect(store.getState().folded).toBe(false);
    expect(field().focused).toBe(true);

    field().value = "hi";
    field().events!.keyDown("Enter", false);
    expect(store.getState().folded).toBe(false);
  });
});

// ── The scrollbar (asked 2026-10-31) ────────────────────────────────────────────────────────

// FS-TQZ5J § Change: Batch 6, R130 (batch 4's R106): the window acts on a scene-wide event only with
// nothing or one of its own objects top-most under the pointer; any other UI piece drawn above it is its cover
describe("ChatWindow under a UI piece drawn over it (FS-TQZ5J § Change: Batch 6, R130)", () => {
  const frame = chatWindowFrame(X, BOTTOM);
  const overMessages = { x: frame.messages.x + 20, y: frame.messages.y + 20 };
  /** Another UI piece's object, as Phaser lists it top-most (the letter panel's ground, the record's). */
  const OTHER = {};

  function covered() {
    const store = createChatStore();
    const s = fakeScene();
    new ChatWindow(s.scene, store, X, BOTTOM);
    for (let i = 1; i <= 20; i++) store.getState().receive(stamped(`l${i}`));
    const contents = () =>
      s.messageTexts().map((t) => t.content.replace(/^Wren: /, ""));
    const ground = () => s.zones.find((z) => !z.destroyed)!.obj;
    return { ...s, contents, ground };
  }

  it("should not scroll the lines on a wheel under another piece, and scroll on its own ground or on nothing", () => {
    const s = covered();
    const before = s.contents();
    s.wheel(overMessages.x, overMessages.y, -100, [OTHER]);
    expect(s.contents()).toEqual(before);

    s.wheel(overMessages.x, overMessages.y, -100, [s.ground()]);
    const once = s.contents();
    expect(once).not.toEqual(before);
    s.wheel(overMessages.x, overMessages.y, -100);
    expect(s.contents()).not.toEqual(once);
  });
});

describe("ChatWindow keeping the draft when the letter panel takes the keys (FS-1GZGD R40)", () => {
  it("should keep the draft and give it back once the panel closes", () => {
    let panelOpen = false;
    const store = createChatStore();
    const s = fakeScene();
    const fields: { value: string; visible: boolean }[] = [];
    new ChatWindow(s.scene, store, X, BOTTOM, {
      input: {
        mayOpen: () => !panelOpen,
        keepsDraft: () => panelOpen,
        send: () => undefined,
        makeField: (_scene, _rect, events) => {
          const f = { value: "", visible: false };
          fields.push(f);
          return {
            get value() {
              return f.value;
            },
            set value(v: string) {
              f.value = v;
            },
            channel: "area",
            focus: () => events.focused(),
            blur: () => events.blurred(),
            moveTo: () => undefined,
            show: () => void (f.visible = true),
            hide: () => void (f.visible = false),
            destroy: () => undefined,
          };
        },
      },
    });
    s.press("ENTER");
    fields[0].value = "half a thought";

    panelOpen = true;
    s.frame();
    expect(fields[0].visible).toBe(false);
    expect(fields[0].value).toBe("half a thought");

    panelOpen = false;
    s.frame();
    expect(fields[0].visible).toBe(true);
    expect(fields[0].value).toBe("half a thought");
  });
});

describe("ChatWindow scrollbar", () => {
  const frame = chatWindowFrame(X, BOTTOM);
  const track = chatScrollTrack(frame);
  const midX = track.x + track.width / 2;

  function filled(n: number) {
    const s = rig();
    for (let i = 1; i <= n; i++) s.say(`l${i}`);
    return s;
  }

  it("should jump to the oldest lines on a press at the track's head", () => {
    const s = filled(20);
    s.input.emit("pointerdown", { x: midX, y: track.y + 1 });
    s.input.emit("pointerup", { x: midX, y: track.y + 1 });
    expect(s.contents()).toEqual([
      "l1",
      "l2",
      "l3",
      "l4",
      "l5",
      "l6",
      "l7",
      "l8",
    ]);
  });

  it("should follow a dragged thumb up and back down to the newest", () => {
    const s = filled(20);
    const thumb = chatScrollThumb(track, 20, 0)!;
    const grabY = thumb.y + thumb.height / 2;

    s.input.emit("pointerdown", { x: midX, y: grabY });
    s.input.emit("pointermove", { x: midX + 40, y: track.y - 100 });
    expect(s.contents()[0]).toBe("l1");

    s.input.emit("pointermove", { x: midX, y: track.y + track.height + 100 });
    expect(s.contents().at(-1)).toBe("l20");
    s.input.emit("pointerup", { x: midX, y: 0 });

    // released: moving the pointer scrolls nothing
    s.input.emit("pointermove", { x: midX, y: track.y - 100 });
    expect(s.contents().at(-1)).toBe("l20");
  });
});

// ── The mask a drawn line wears must be alive (the freeze on cmd-tab, 2026-10-31) ──────────
// Phaser's GeometryMask.destroy nulls its graphics, and the next render of any text still
// wearing it dereferences that null: the render loop throws and the whole game stops. The window
// rebuilt its mask on every panel redraw, including the opacity flip when the input lost focus,
// without re-dressing the lines already drawn.

describe("ChatWindow mask lifetime", () => {
  const liveMasks = (s: ReturnType<typeof inputRig>) =>
    s.messageTexts().every((t) => {
      const mask = maskOver(t);
      return mask !== undefined && !mask.destroyed;
    });

  it("should leave every drawn line wearing a live mask after the input gains and loses focus", () => {
    const s = inputRig();
    s.store.getState().receive(stamped("one"));
    s.store.getState().receive(stamped("two"));
    expect(liveMasks(s)).toBe(true);

    s.press("ENTER");
    expect(liveMasks(s)).toBe(true);

    // cmd-tab away: the browser blurs the field without a press anywhere
    s.field().focused = false;
    s.field().events!.blurred();
    expect(liveMasks(s)).toBe(true);
  });
});

// ── One mask for the message area (ADR-0057 §Masks, I-ADR0057-3) ───────────────────────────
// Phaser 4 masks by a filter, a render pass per masked object: the lines share one holder that is
// masked once, not a mask each.

describe("ChatWindow lines share one mask (ADR-0057)", () => {
  const messageRect = (bottom = BOTTOM) => {
    const m = chatWindowFrame(X, bottom).messages;
    return [m.x, m.y, m.width, m.height];
  };

  describe("at a fractional render scale (clipped as Phaser 3.90 clipped, I-ADR0057-3)", () => {
    afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

    it("should stop following the render scale once the window is destroyed", () => {
      const s = rig();
      s.say("one");
      s.window.destroy();
      expect(() =>
        viewport.set({ width: 1080, height: 720, renderScale: 1.25 }),
      ).not.toThrow();
      // a window still listening would lay a new holder and mask for its gone ones
      expect(s.masksLaid()).toBe(1);
      expect(s.holders).toHaveLength(1);
      expect(s.holders[0].mask!.rects()).toEqual([messageRect()]);
    });
  });
});

// ── The DOM row shows only while typing (review 2026-10-31: Phaser's DOM layer always sits above
// the canvas, so a visible field would draw over the end-of-run card and the overlays) ───────

describe("ChatWindow DOM row visibility", () => {
  it("should hide the row while an overlay owns the keys, dropping a half-typed line, and show it again after", () => {
    let overlay = false;
    const s = inputRig(() => !overlay);
    s.press("ENTER");
    s.field().value = "half";

    overlay = true;
    s.frame();
    expect(s.field().visible).toBe(false);
    expect(s.window.isTyping()).toBe(false);
    expect(s.field().value).toBe("");

    overlay = false;
    s.frame();
    expect(s.field().visible).toBe(true);
  });
});

describe("ChatWindow scrolled-back offset at a full buffer (review 2026-10-31)", () => {
  it("should keep showing eight lines when lines arrive into a full channel while scrolled to the oldest", () => {
    const s = rig();
    for (let i = 1; i <= 100; i++) s.say(`l${i}`);
    const frame = chatWindowFrame(X, BOTTOM);
    for (let i = 0; i < 200; i++)
      s.wheel(frame.messages.x + 20, frame.messages.y + 20, -100);
    expect(s.contents()[0]).toBe("l1");

    for (let i = 101; i <= 110; i++) s.say(`l${i}`);

    expect(s.contents()).toHaveLength(CHAT_VISIBLE_LINES);
    expect(s.contents()[0]).toBe("l11");
  });
});

describe("ChatWindow built under an overlay (code review 2026-10-31)", () => {
  it("should never show the row, not even for a frame, when built while something else owns the keys", () => {
    const { field } = inputRig(() => false);
    expect(field().visible).toBe(false);
  });
});

// FS-KCQ06 C15, I-KCQ06-4: a sender's name in a drawn line is a hit area as wide as the name is
// drawn; a click on it (on the release) fills `@Name ` and opens the input. The stand-in font draws
// every character 7px wide and every line 18px tall.
describe("ChatWindow clicking a name (FS-KCQ06 C15)", () => {
  const CHAR = 7;
  const whisper = {
    channel: "whisper" as const,
    scope: "p-kaelen",
    target_id: "p-kaelen",
    target_name: "Kaelen",
  };
  const click = (s: ReturnType<typeof inputRig>, x: number, y: number) => {
    s.input.emit("pointerdown", { x, y });
    s.input.emit("pointerup", { x, y });
  };
  /** The point in the middle of characters `from`..`to` of a drawn line. */
  const at = (t: FakeText, from: number, to: number) =>
    [t.x + ((from + to) / 2) * CHAR, t.y + 9] as const;

  it("should fill @Name and one space, pick whisper and focus the input when the sender's name is clicked", () => {
    const s = inputRig(
      () => true,
      () => "p-me",
    );
    s.store.getState().receive(stamped("well met"));

    const [line] = s.messageTexts();
    click(s, ...at(line, 0, "Wren".length));

    expect(s.field().value).toBe("@Wren ");
    expect(s.field().channel).toBe("whisper");
    expect(s.field().focused).toBe(true);
    expect(s.window.isTyping()).toBe(true);
  });

  it("should fill the target of a To Name echo, and the sender of a From Name whisper", () => {
    const s = inputRig(
      () => true,
      () => "p-wren",
    );
    s.store
      .getState()
      .receive(stamped("ho there", { ...whisper, sender_id: "p-wren" }));
    s.store.getState().receive(
      stamped("well met", {
        ...whisper,
        sender_id: "p-orla",
        sender_name: "Orla",
        scope: "p-wren",
        target_id: "p-wren",
        target_name: "Wren",
      }),
    );
    const [echo, received] = s.messageTexts();
    expect(echo.content).toBe("To Kaelen: ho there");
    expect(received.content).toBe("From Orla: well met");

    click(s, ...at(echo, "To ".length, "To Kaelen".length));
    expect(s.field().value).toBe("@Kaelen ");

    click(s, ...at(received, "From ".length, "From Orla".length));
    expect(s.field().value).toBe("@Orla ");
  });

  it("should do nothing for a click on the line outside the name", () => {
    const s = inputRig(
      () => true,
      () => "p-me",
    );
    s.store.getState().receive(stamped("well met"));
    s.store.getState().receive(
      stamped("hi", {
        ...whisper,
        sender_id: "p-kaelen",
        sender_name: "Kaelen",
      }),
    );
    const [area, received] = s.messageTexts();

    click(s, ...at(area, "Wren: ".length, "Wren: well met".length));
    // the From before a whisper's name is the line's, not the name's
    click(s, ...at(received, 0, "From".length));

    expect(s.field().value).toBe("");
    expect(s.field().focused).toBe(false);
  });

  it("should act on the release, not the press, and only when both land on the name", () => {
    const s = inputRig(
      () => true,
      () => "p-me",
    );
    s.store.getState().receive(stamped("well met"));
    const [line] = s.messageTexts();
    const [nx, ny] = at(line, 0, 4);

    s.input.emit("pointerdown", { x: nx, y: ny });
    expect(s.field().value).toBe("");
    expect(s.field().focused).toBe(false);
    // pressed on the name, let go on the line's words
    s.input.emit("pointerup", { x: nx + 10 * CHAR, y: ny });
    expect(s.field().value).toBe("");

    // pressed on the words, let go on the name
    s.input.emit("pointerdown", { x: nx + 10 * CHAR, y: ny });
    s.input.emit("pointerup", { x: nx, y: ny });
    expect(s.field().value).toBe("");
  });

  it("should follow the lines as they move: a scrolled line's name is where it is drawn now", () => {
    const s = inputRig(
      () => true,
      () => "p-me",
    );
    s.store.getState().receive(stamped("first", { sender_name: "Orla" }));
    s.store.getState().receive(stamped("second"));
    const [, second] = s.messageTexts();
    const [x, y] = at(second, 0, 4);
    s.store.getState().receive(stamped("third", { sender_name: "Brann" }));

    // "second" moved up a line; what is drawn at its old place now is Brann's line
    click(s, x, y);

    expect(s.field().value).toBe("@Brann ");
  });

  it("should not take a click on a name cut off above the message area", () => {
    // the oldest line wraps so tall its first row sits under the tab row
    const tall = (content: string) => (content.startsWith("Orla:") ? 200 : 18);
    const s = inputRig(
      () => true,
      () => "p-me",
      tall,
    );
    s.store.getState().receive(stamped("a long tale", { sender_name: "Orla" }));
    s.store.getState().receive(stamped("hi"));
    const orla = s.shown().find((t) => t.content.startsWith("Orla:"))!;
    const m = chatWindowFrame(X, BOTTOM).messages;
    expect(orla.y).toBeLessThan(m.y);

    click(s, orla.x + 2 * CHAR, orla.y + 9);

    expect(s.field().value).toBe("");
  });
});

// ── The chat's sounds (FS-WDM0X § Pass 2: the chat, C1–C5) ─────────────────────────────────

describe("ChatWindow sounds (FS-WDM0X § Pass 2: the chat)", () => {
  const frame = chatWindowFrame(X, BOTTOM);
  const picker = chatPickerRect(frame);
  const list = chatPickerList(frame);
  const mid = (r: { x: number; y: number; width: number; height: number }) => ({
    x: r.x + r.width / 2,
    y: r.y + r.height / 2,
  });
  const rowAt = (channel: string) => mid(list.rows.find((r) => r.channel === channel)!);

  function heard() {
    const played: string[] = [];
    const s = inputRig(undefined, undefined, undefined, undefined, {
      play: (effect) => void played.push(effect),
    });
    const click = (at: { x: number; y: number }) => {
      s.input.emit("pointerdown", at);
      s.input.emit("pointerup", at);
    };
    return { ...s, played, click };
  }

  it("should play menu_dropdown_open as the picker is pressed shut, menu_dropdown_close as it is pressed open (C2, C3)", () => {
    const s = heard();
    s.click(mid(picker));
    s.click(mid(picker));
    expect(s.played).toEqual(["menu_dropdown_open", "menu_dropdown_close"]);
  });

  it("should play menu_dropdown_close once for a press outside the open list, in the world or on the panel (C3)", () => {
    const world = heard();
    world.click(mid(picker));
    world.played.length = 0;
    world.click({ x: 900, y: 100 });
    expect(world.played).toEqual(["menu_dropdown_close"]);

    const panel = heard();
    panel.click(mid(picker));
    panel.played.length = 0;
    panel.click({ x: frame.messages.x + frame.messages.width - 20, y: frame.messages.y + 4 });
    expect(panel.played).toEqual(["menu_dropdown_close"]);
  });

  // FS-TQZ5J § Change: Batch 6, R135 (MED1): one press, one sound: the tab's wins, the list shuts silently
  it("should play menu_tab alone for a tab press with the list open, and shut the list (C1, C3)", () => {
    const s = heard();
    s.click(mid(picker));
    expect(s.field().channel).toBe("area");
    s.played.length = 0;
    const tab = toggleOf(s, "World");
    const at = { x: tab.x + 3, y: tab.y + 8 };
    // Phaser runs the tab's own pointerdown first, then the scene's, with the tab top-most
    tab.onPress!();
    s.input.emit("pointerdown", at, [tab.obj]);
    s.input.emit("pointerup", at, [tab.obj]);
    expect(s.played).toEqual(["menu_tab"]);
    // shut: a row's place picks nothing now
    s.input.emit("pointerup", rowAt("world"));
    expect(s.field().channel).toBe("area");
  });

  it("should play menu_error for Enter on a whisper with a name and no message, sending nothing (C5)", () => {
    const s = heard();
    s.press("ENTER");
    const f = s.field();
    f.value = "@Wenna";
    f.channel = "whisper";
    f.events!.keyDown("Enter", false, false);
    expect(s.played).toEqual(["menu_error"]);
    expect(s.sent).toEqual([]);
  });
});

// FS-TQZ5J § Change: Batch 6, R127, R129–R131: the window on the UI scene stands on grounds of its own, is
// its own top-most hit even through a redraw, keeps its field for a press on itself, and reports typing
describe("ChatWindow on the UI scene (FS-TQZ5J § Change: Batch 6, R127, R129–R131)", () => {
  const frame = chatWindowFrame(X, BOTTOM);
  const live = (s: ReturnType<typeof fakeScene>) => s.zones.filter((z) => !z.destroyed);

  it("should keep typing for a press on its own tab, the tab drawn again by that press (its own, redrawn)", () => {
    const s = inputRig();
    s.press("ENTER");
    const tab = toggleOf(s, "World");
    const at = { x: tab.x + 3, y: tab.y + 8 };
    tab.onPress!();
    // Phaser hands the scene's pointerdown the tab it hit, destroyed by now: still the window's own
    s.input.emit("pointerdown", at, [tab.obj]);
    expect(s.field().focused).toBe(true);
  });

  it("should let go of its field for a press whose top-most hit is another UI piece (A1 R26)", () => {
    const s = inputRig();
    s.press("ENTER");
    s.input.emit("pointerdown", { x: frame.messages.x + 20, y: frame.messages.y + 20 }, [{}]);
    expect(s.field().focused).toBe(false);
  });

  // batch 6 review (LOW): keepsField was its place alone; it is the press's own and the field's focus too,
  // as the party panel's (R130, R131)
  it("should keep no field for a press on the window's rect whose top-most hit is the letter panel or the record (R130)", () => {
    const s = inputRig();
    s.press("ENTER");
    /** The letter panel's ground, drawn over the window's rect, as Phaser lists it top-most. */
    const letterPanel = {};
    const on = { x: frame.panel.x + 5, y: frame.panel.y + 5 };
    expect(s.window.keepsField(on.x, on.y, [letterPanel, live(s)[0].obj])).toBe(false);
    expect(s.window.keepsField(on.x, on.y, [])).toBe(false);
  });

  it("should re-read who owns the keys when asked, between frames (R128)", () => {
    let may = true;
    const s = inputRig(() => may);
    s.press("ENTER");
    s.field().value = "half a line";
    may = false;
    s.window.sync();
    expect(s.field().focused).toBe(false);
    expect(s.field().value).toBe("");
  });
});

// FS-TQZ5J § Change: Batch 6, R136 (MED2): the run's end row no longer meets the window, so the pointer on
// any of its buttons, at any width the row is laid at, lights no tab and plays no chat hover
describe("ChatWindow beside the run's end row (FS-TQZ5J § Change: Batch 6, R136)", () => {
  it("should play no hover with the pointer anywhere on WATCH, LEAVE or SETTLEMENT, open list or not", () => {
    const store = createChatStore();
    const s = fakeScene();
    const played: string[] = [];
    const bottom = 720 - CHAT_WINDOW_MARGIN;
    new ChatWindow(s.scene, store, X, bottom, { play: (effect) => void played.push(effect) });
    const widths = [56, 46, 96].map(buttonWidth);
    const y = resolvedRowY({ height: 720 });
    for (const width of [1080, 1180, 1280]) {
      for (const set of [[0], [1], [2], [0, 1], [1, 2], [0, 2], [0, 1, 2]]) {
        const ws = set.map((i) => widths[i]);
        rowLefts(ws, { width }).forEach((left, i) => {
          for (const x of [left, left + ws[i] / 2, left + ws[i]])
            for (const dy of [-19, 0, 19]) s.input.emit("pointermove", { x, y: y + dy }, []);
        });
      }
    }
    expect(played).toEqual([]);
  });
});

describe("ChatWindow link tags (FS-KBA4Q §E: a received line draws its item links as tags)", () => {
  const CHAR = 7;
  const ROW = 18;
  /** A row that holds a tag: a plain row and the room above and below its words. */
  const TAG_ROW = ROW + CHAT_TAG_PAD_Y * 2;
  const blade = { name: "Rusty Blade", item_type: "weapon", rarity: "rare", attack_power: 4 };
  const m = chatWindowFrame(X, BOTTOM).messages;
  const left = m.x + CHAT_PAD;
  const foot = m.y + m.height - CHAT_LINES_GAP;
  /** A tag's whole width in a row. */
  const tagW = (label: string) => label.length * CHAR + (CHAT_TAG_PAD + CHAT_TAG_SPACE) * 2;

  it("should start a tag that does not fit the rest of a row on the next row, and keep the words around it", () => {
    const s = rig();
    const room = m.width - CHAT_PAD * 2 - CHAT_SCROLL_W;
    // words that leave less than the tag's width on the first row
    const words = "a".repeat(Math.floor(room / CHAR) - "Wren: ".length - 6);

    s.say("older");
    s.say(`${words} [Rusty Blade] ok`, { items: [blade] });

    const texts = s.messageTexts().map((t) => t.content);
    expect(texts).toEqual(expect.arrayContaining([`Wren: ${words} `, "[Rusty Blade]", " ok", "Wren: older"]));
    // the tag's row stands taller than a plain row: its words sit lower in it
    expect(s.messageTexts().find((t) => t.content === "[Rusty Blade]")!.y).toBeGreaterThan(
      s.messageTexts().find((t) => t.content === `Wren: ${words} `)!.y,
    );
  });

  it("should draw a tag wider than a row on a row of its own, cut with an ellipsis", () => {
    const s = rig();
    const room = m.width - CHAT_PAD * 2 - CHAT_SCROLL_W;
    const name = "N".repeat(Math.ceil(room / CHAR) + 5);

    s.say(`see [${name}] it`, { items: [{ name, item_type: "weapon" }] });

    const rows = s.messageTexts();
    const cut = rows.find((t) => t.content.endsWith("…]"))!;
    expect(cut.content).toMatch(/^\[N+…\]$/);
    expect(tagW(cut.content)).toBeLessThanOrEqual(room);
    expect(rows.filter((t) => t.y === cut.y)).toEqual([cut]);
    expect(rows.find((t) => t.content === "Wren: see ")!.y).toBe(cut.y - CHAT_TAG_PAD_Y - ROW);
    expect(rows.find((t) => t.content === "it")!.y).toBe(cut.y + ROW + CHAT_TAG_PAD_Y);
    // the tag still carries the whole item
    expect(s.window.linkTagAt(cut.x, cut.y + ROW / 2)?.item.name).toBe(name);
  });

  it.each([
    ["a snapshot that cannot be read", [{ name: 4 }]],
  ])("should draw a line with %s as text, and throw nothing", (_what, items) => {
    const s = rig();

    expect(() => s.say("look [Rusty Blade] here", { items })).not.toThrow();

    expect(s.messageTexts().map((t) => t.content)).toEqual([
      "Wren: look [Rusty Blade] here",
    ]);
    expect(s.window.linkTagAt(left + 100, foot - ROW / 2)).toBeNull();
  });

  it("should say which item a tag carries and where it was drawn, and nothing off a tag", () => {
    const s = rig();

    s.say("look [Rusty Blade] here", { items: [blade] });

    const x = left + "Wren: look ".length * CHAR + CHAT_TAG_SPACE;
    const width = "[Rusty Blade]".length * CHAR + CHAT_TAG_PAD * 2;
    expect(s.window.linkTagAt(x + 10, foot - ROW / 2)?.item).toEqual(blade);
    // the sender's name, the words after the tag, the row above
    expect(s.window.linkTagAt(left + 5, foot - ROW / 2)).toBeNull();
    expect(s.window.linkTagAt(x + width + 20, foot - ROW / 2)).toBeNull();
    expect(s.window.linkTagAt(x + 10, foot - TAG_ROW - 2)).toBeNull();
  });

  it("should carry each tag's own item when a line links two of one name", () => {
    const s = rig();
    const keen = { ...blade, attack_power: 9 };

    s.say("[Rusty Blade] or [Rusty Blade]", { items: [blade, keen] });

    const [first, second] = s
      .messageTexts()
      .filter((t) => t.content === "[Rusty Blade]")
      .sort((a, b) => a.x - b.x);
    expect(s.window.linkTagAt(first.x, first.y + 9)?.item).toEqual(blade);
    expect(s.window.linkTagAt(second.x, second.y + 9)?.item).toEqual(keen);
  });

  it("should follow the tag as the line moves, and forget it once the line is scrolled or filtered away", () => {
    const s = rig();
    s.say("look [Rusty Blade] here", { items: [blade], channel: "world" });
    const x = left + "Wren: look ".length * CHAR + CHAT_TAG_SPACE + 10;
    expect(s.window.linkTagAt(x, foot - ROW / 2)).not.toBeNull();

    s.say("newer");
    expect(s.window.linkTagAt(x, foot - ROW / 2)).toBeNull();
    expect(s.window.linkTagAt(x, foot - ROW * 1.5)?.item).toEqual(blade);

    s.store.getState().toggleChannel("world");
    expect(s.window.linkTagAt(x, foot - ROW * 1.5)).toBeNull();

    // hidden, not gone: the line and its link come back with its channel
    s.store.getState().toggleChannel("world");
    expect(s.window.linkTagAt(x, foot - ROW * 1.5)?.item).toEqual(blade);
  });

  it("should carry no tag cut off above the message area", () => {
    const s = rig();
    s.say("look [Rusty Blade] here", { items: [blade] });
    for (let i = 0; i < CHAT_VISIBLE_LINES; i++) s.say(`line ${i}`);

    // 8 lines in view, 18 high in 172 of room: the linked line is the ninth back, out of view
    const x = left + "Wren: look ".length * CHAR + CHAT_TAG_SPACE + 10;
    for (let y = m.y - 60; y < m.y; y += 3) expect(s.window.linkTagAt(x, y)).toBeNull();
  });
});

describe("ChatWindow clicks on a line with links (FS-KBA4Q R36, R39)", () => {
  const CHAR = 7;
  const blade = { name: "Rusty Blade", item_type: "weapon", rarity: "rare" };
  const click = (s: ReturnType<typeof inputRig>, x: number, y: number) => {
    s.input.emit("pointerdown", { x, y });
    s.input.emit("pointerup", { x, y });
  };
  const linked = () => {
    const s = inputRig(
      () => true,
      () => "p-me",
    );
    s.store.getState().receive(stamped("look [Rusty Blade] here", { items: [blade] }));
    const byContent = (content: string) => s.messageTexts().find((t) => t.content === content)!;
    return { s, byContent };
  };

  it("should still start a whisper when the sender's name is clicked", () => {
    const { s, byContent } = linked();
    const head = byContent("Wren: look ");

    click(s, head.x + 2 * CHAR, head.y + 9);

    expect(s.field().value).toBe("@Wren ");
    expect(s.field().channel).toBe("whisper");
  });

  it("should do nothing for a click on a tag: no whisper, no channel picked, the input left closed", () => {
    const { s, byContent } = linked();
    const tag = byContent("[Rusty Blade]");

    click(s, tag.x + 3 * CHAR, tag.y + 9);

    expect(s.field().value).toBe("");
    expect(s.field().channel).toBe("area");
    expect(s.window.isTyping()).toBe(false);
    expect(s.sent).toEqual([]);
  });

  it("should keep the player typing and their draft when they click a tag while the input is open", () => {
    const { s, byContent } = linked();
    s.press("ENTER");
    s.field().value = "half a line";
    const tag = byContent("[Rusty Blade]");

    click(s, tag.x + 3 * CHAR, tag.y + 9);

    expect(s.field().value).toBe("half a line");
    expect(s.field().focused).toBe(true);
  });
});

// I-KBA4Q-4: hovering a link tag shows the bag's item tip for its snapshot.
describe("ChatWindow link tag tip (FS-KBA4Q R37, R38: hovering a tag shows the item tip)", () => {
  const CHAR = 7;
  const ROW = 18;
  const TIP_DEPTH = 2200;
  const blade: ItemSnapshot = {
    name: "Rusty Blade",
    item_type: "weapon",
    rarity: "rare",
    attack_power: 4,
    item_level: 12,
    required_level: 60,
    affixes: [{ stat: "strength", tier: 2, value: 5 }],
    unique_effect: "Bleeds.",
    description: "Old.",
  };
  const m = chatWindowFrame(X, BOTTOM).messages;
  const left = m.x + CHAT_PAD;
  const foot = m.y + m.height - CHAT_LINES_GAP;
  /** A point on the tag of `look [Rusty Blade] here`, the newest line, and one on the words before it. */
  const onTag = { x: left + "Wren: look ".length * CHAR + CHAT_TAG_SPACE + 10, y: foot - ROW / 2 };
  const offTag = { x: left + 5, y: foot - ROW / 2 };
  /** Another UI piece's object, as Phaser lists it top-most. */
  const OTHER = {};
  const move = (s: ReturnType<typeof fakeScene>, at: { x: number; y: number }, over: object[] = []) =>
    s.input.emit("pointermove", at, over);
  const linked = (extra: Partial<ChatLinePayload> = {}) => {
    const s = rig();
    s.say("look [Rusty Blade] here", { items: [blade], ...extra });
    return s;
  };
  const words = (s: ReturnType<typeof fakeScene>) => s.tipsShown()[0].texts.map((t) => t.content);

  it("should show one tip above every panel when the pointer comes onto a tag, and take it away when it leaves", () => {
    const s = linked();
    expect(s.tips).toEqual([]);

    move(s, onTag);

    expect(s.tipsShown()).toHaveLength(1);
    expect(s.tipsShown()[0]).toMatchObject({ depth: TIP_DEPTH, scroll: 0 });
    expect(words(s)).toContain("Rusty Blade");

    move(s, offTag);

    expect(s.tipsShown()).toEqual([]);
    // what the tip drew went with it
    expect(s.tips[0].texts.every((t) => t.destroyed)).toBe(true);
  });

  it("should show no tip while another UI piece is top-most under the pointer, and show it on its own ground", () => {
    const s = linked();

    move(s, onTag, [OTHER]);
    expect(s.tips).toEqual([]);

    move(s, onTag, [s.zones[0].obj]);
    expect(s.tipsShown()).toHaveLength(1);

    // a panel sliding over the hovered tag takes the tip
    move(s, onTag, [OTHER, s.zones[0].obj]);
    expect(s.tipsShown()).toEqual([]);
  });

  it("should draw the bag's tip for the snapshot: name, rarity, kind, stats, item level, requirement, affixes, effect and lore", () => {
    const s = linked();

    move(s, onTag);

    // word for word what the bag's tip draws for that view
    const bag = fakeScene();
    buildItemTip(bag.scene, snapshotItemView(blade));
    expect(words(s)).toEqual(words(bag));
    expect(words(s)).toEqual(
      expect.arrayContaining([
        "Rusty Blade",
        "RARE",
        "WEAPON",
        "Item level 12",
        "Requires level 60",
        "Bleeds.",
        "Old.",
      ]),
    );
  });

  it("should stand the tip beside the pointer, inside the view", () => {
    const s = linked();
    const size = tipSize(blade);

    move(s, onTag);

    const tip = s.tipsShown()[0];
    expect({ x: tip.x, y: tip.y }).toEqual(itemTipRow([size], onTag, viewport)[0]);
    expect(tip.x).toBeGreaterThanOrEqual(0);
    expect(tip.y).toBeGreaterThanOrEqual(0);
    expect(tip.x + size.width).toBeLessThanOrEqual(viewport.width);
    expect(tip.y + size.height).toBeLessThanOrEqual(viewport.height);
  });

  it("should read the pointer in logical units at a render scale (FS-ZAJMH R15)", () => {
    viewport.set({ width: 1080, height: 720, renderScale: 2 });
    try {
      const s = linked();

      move(s, { x: onTag.x * 2, y: onTag.y * 2 });

      expect(s.tipsShown()).toHaveLength(1);
      expect({ x: s.tips[0].x, y: s.tips[0].y }).toEqual(itemTipRow([tipSize(blade)], onTag, viewport)[0]);
    } finally {
      viewport.set({ width: 1080, height: 720, renderScale: 1 });
    }
  });

  it("should change to the other item's tip when the pointer goes from one tag to another", () => {
    const s = rig();
    const helm: ItemSnapshot = { name: "Iron Helm", item_type: "armor" };
    s.say("[Rusty Blade] or [Iron Helm]", { items: [blade, helm] });
    const [first, second] = ["[Rusty Blade]", "[Iron Helm]"].map(
      (label) => s.messageTexts().find((t) => t.content === label)!,
    );

    move(s, { x: first.x + 5, y: first.y + 9 });
    move(s, { x: second.x + 5, y: second.y + 9 });

    expect(s.tipsShown()).toHaveLength(1);
    expect(words(s)).toContain("Iron Helm");
    expect(words(s)).not.toContain("Rusty Blade");
  });

  it("should take the tip away when the line scrolls from under the pointer", () => {
    const s = rig();
    for (let i = 0; i < 20; i++) s.say(`line ${i}`);
    s.say("look [Rusty Blade] here", { items: [blade] });
    move(s, onTag);
    expect(s.tipsShown()).toHaveLength(1);

    s.wheel(onTag.x, onTag.y, -100);

    expect(s.tipsShown()).toEqual([]);
  });

  it("should take the tip away when the window folds", () => {
    const s = linked();
    move(s, onTag);

    s.store.getState().toggleFolded();

    expect(s.tipsShown()).toEqual([]);
  });

  it("should take the tip away when a UI piece comes over the tag under a still pointer, until the pointer moves onto a free tag again", () => {
    const s = linked();
    move(s, onTag);
    s.frame();
    expect(s.tipsShown()).toHaveLength(1);

    // the character panel opens by its key: no pointer event says so
    s.coverPointer([OTHER, s.zones[0].obj]);
    s.frame();
    expect(s.tipsShown()).toEqual([]);

    // a redraw under the covered pointer brings nothing back
    s.say("newer");
    s.store.getState().toggleChannel("world");
    expect(s.tipsShown()).toEqual([]);

    s.coverPointer([]);
    move(s, { x: onTag.x, y: onTag.y - ROW });
    expect(s.tipsShown()).toHaveLength(1);
  });

  it("should stand the tip clear of the field where it would lie over it, still inside the view", () => {
    const field = chatFieldRect(chatWindowFrame(X, BOTTOM), false);
    /** A short tip, so that it fits under the pointer on the window's lower lines and reaches the field. */
    const plain: ItemSnapshot = { name: "Rusty Blade", item_type: "weapon" };
    const size = tipSize(plain);
    const covers = (at: { x: number; y: number }) =>
      at.x < field.x + field.width &&
      at.x + size.width > field.x &&
      at.y < field.y + field.height &&
      at.y + size.height > field.y;
    /** A window with its field, the tagged line pushed up until its tip, beside the pointer, would lie over the field. */
    const overField = () => {
      const s = inputRig();
      s.store.getState().receive(stamped("look [Rusty Blade] here", { items: [plain] }));
      for (let above = 0; above < CHAT_VISIBLE_LINES; above++) {
        const at = { x: onTag.x, y: onTag.y - above * ROW };
        if (covers(itemTipRow([size], at, viewport)[0])) return { s, at };
        s.store.getState().receive(stamped("and on"));
      }
      throw new Error("no line of the window puts the tip over the field");
    };
    const { s, at } = overField();

    move(s, at);

    const tip = s.tipsShown()[0];
    expect(covers(tip)).toBe(false);
    expect({ x: tip.x, y: tip.y }).toEqual(itemTipRow([size], at, viewport, field)[0]);
    expect(tip.y + size.height).toBeLessThanOrEqual(field.y);
    expect(tip.y).toBeGreaterThanOrEqual(0);
  });

  // review round 1: the open channel list is drawn over the lines, so a tag under it is not hovered
  describe("under the open channel list", () => {
    const frame = chatWindowFrame(X, BOTTOM);
    const list = chatPickerList(frame).box;
    const picker = chatPickerRect(frame);
    const press = (s: ReturnType<typeof inputRig>, at: { x: number; y: number }) => {
      s.input.emit("pointerdown", at);
      s.input.emit("pointerup", at);
    };
    const pickerMid = { x: picker.x + picker.width / 2, y: picker.y + picker.height / 2 };
    /** A window whose every line begins with a tag, so tags stand under the list's box and right of it. */
    const tagged = () => {
      const s = inputRig();
      for (let i = 0; i < CHAT_VISIBLE_LINES; i++)
        s.store.getState().receive(stamped("[Rusty Blade] and so [Rusty Blade]", { items: [blade, blade] }));
      const tags = s.messageTexts().filter((t) => t.content === "[Rusty Blade]");
      const under = tags
        .map((t) => ({ x: t.x + 5, y: t.y + ROW / 2 }))
        .find((at) => at.x < list.x + list.width && at.x >= list.x && at.y >= list.y && at.y < list.y + list.height);
      const beside = tags
        .map((t) => ({ x: t.x + 5, y: t.y + ROW / 2 }))
        .find((at) => at.x >= list.x + list.width && at.y >= list.y && at.y < list.y + list.height);
      if (!under || !beside) throw new Error("no tag under the list's box and one beside it");
      return { s, under, beside };
    };

    it("should find no tag at a point the open list covers, and find it again once the list is shut", () => {
      const { s, under, beside } = tagged();
      expect(s.window.linkTagAt(under.x, under.y)?.item).toEqual(blade);

      press(s, pickerMid);

      expect(s.window.linkTagAt(under.x, under.y)).toBeNull();
      expect(s.window.linkTagAt(beside.x, beside.y)?.item).toEqual(blade);

      press(s, pickerMid);

      expect(s.window.linkTagAt(under.x, under.y)?.item).toEqual(blade);
    });

    it("should show no tip for a tag the open list covers, and take away the one showing as the list opens over it", () => {
      const { s, under, beside } = tagged();
      move(s, under);
      expect(s.tipsShown()).toHaveLength(1);

      // the list opened with the pointer still: a press Phaser reports at the picker without a move before it
      press(s, pickerMid);
      expect(s.tipsShown()).toEqual([]);

      move(s, under);
      expect(s.tipsShown()).toEqual([]);

      move(s, beside);
      expect(s.tipsShown()).toHaveLength(1);
    });
  });

  /** The size of the tip the bag would build for the snapshot. */
  function tipSize(snapshot: ItemSnapshot) {
    const { width, height } = buildItemTip(fakeScene().scene, snapshotItemView(snapshot));
    return { width, height };
  }
});

// FS-KBA4Q §A (I-KBA4Q-6): a link press on the gear overlay hands its item to the window's input, and is
// the one press on a piece over the window that does not let go of the field (R4, amending FS-TQZ5J R130–R131)
describe("ChatWindow taking an item link (FS-KBA4Q R3, R4, R7, R11)", () => {
  const blade = { entity_id: "e-1", name: "Rusty Blade", item_type: "weapon" } as import("@/types/gameState").ItemState;
  const frame = chatWindowFrame(X, BOTTOM);
  /** A press on another UI piece drawn over the window's lines, the gear overlay's ground top-most. */
  const overlayPress = (s: ReturnType<typeof inputRig>, extra: object) =>
    s.input.emit("pointerdown", { x: frame.messages.x + 20, y: frame.messages.y + 20, button: 0, ...extra }, [{}]);
  const systemLines = (s: ReturnType<typeof inputRig>) =>
    s.store.getState().lines.filter((l) => l.kind === "system").map((l) => l.text);

  it("should open the closed input with the token in it, the field focused (R3)", () => {
    const s = inputRig();
    s.window.link(blade);
    expect(s.field().value).toBe("[Rusty Blade]");
    expect(s.field().focused).toBe(true);
    expect(s.window.isTyping()).toBe(true);
  });

  it.each([
    ["Ctrl+Alt", { ctrlKey: true, altKey: true }],
  ])("should keep its field through a %s left-press on a piece drawn over it, whichever of the press and the link comes first (R4)", (_name, event) => {
    const s = inputRig();
    s.press("ENTER");
    s.field().value = "look ";
    // the window hears the press before the overlay links
    overlayPress(s, { event });
    expect(s.field().focused).toBe(true);
    s.window.link(blade);
    // and after it
    s.window.link(blade);
    overlayPress(s, { event });
    expect(s.field().focused).toBe(true);
    expect(s.window.isTyping()).toBe(true);
    expect(s.field().value).toBe("look [Rusty Blade][Rusty Blade]");
  });

  it.each([
    ["no modifier", {}],
  ])("should still let go of its field for a press on a piece drawn over it with %s (FS-TQZ5J R130)", (_name, extra) => {
    const s = inputRig();
    s.press("ENTER");
    overlayPress(s, extra);
    expect(s.field().focused).toBe(false);
  });

  it("should do nothing while chat may not open (R7)", () => {
    const s = inputRig(() => false);
    s.window.link(blade);
    expect(s.field().value).toBe("");
    expect(s.field().focused).toBe(false);
    expect(systemLines(s)).toEqual([]);
  });

  it("should refuse a fourth link with a system line in the stream and menu_error, and send nothing (R11)", () => {
    const played: string[] = [];
    const s = inputRig(undefined, undefined, undefined, undefined, { play: (e) => played.push(e) });
    for (let i = 0; i < 4; i++) s.window.link(blade);
    expect(s.field().value).toBe("[Rusty Blade][Rusty Blade][Rusty Blade]");
    expect(systemLines(s)).toEqual(["Three items to a line, no more."]);
    expect(played).toContain("menu_error");
    expect(s.sent).toEqual([]);
  });
});
