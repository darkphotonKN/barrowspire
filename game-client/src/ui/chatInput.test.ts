import { describe, expect, it, vi } from "vitest";
import type { ChatChannel } from "@/stores/chatStore";
import {
  CHAT_TEXT_MAX,
  ChatInput,
  clampChatText,
  whisperOf,
  type ChatInputField,
} from "./chatInput";
import type { SceneKeyboard } from "./worldKeyboard";

// FS-WJGFJ §Requirements C26–C28. I-WJGFJ-4: the chat input's rules, on stand-ins for the
// text field and the scene's keyboard. The DOM field itself is a thin adapter over these.

function fakeField(): ChatInputField & { focused: boolean } {
  return {
    value: "",
    channel: "area",
    focused: false,
    focus() {
      this.focused = true;
    },
    blur() {
      this.focused = false;
    },
  };
}

function rig(mayOpen = () => true, open: ChatChannel[] = ["area"]) {
  const field = fakeField();
  const keyboard: SceneKeyboard = { enabled: true, resetKeys: vi.fn() };
  const send = vi.fn();
  const changed = vi.fn();
  const sent: string[] = [];
  const recall = {
    lines: () => sent,
    remember: (line: string) => void sent.push(line),
  };
  const input = new ChatInput({
    field,
    keyboard: () => keyboard,
    mayOpen,
    send,
    changed,
    open: new Set(open),
    recall,
  });
  return { field, keyboard, send, changed, input, sent };
}

describe("ChatInput opening (C26, C27)", () => {
  it("should focus the field, disable the scene's keyboard and clear held presses when nothing owns Enter", () => {
    const { input, field, keyboard } = rig();

    expect(input.requestOpen()).toBe(true);
    input.focused();

    expect(field.focused).toBe(true);
    expect(input.isOpen()).toBe(true);
    expect(keyboard.enabled).toBe(false);
    expect(keyboard.resetKeys).toHaveBeenCalled();
  });
});

describe("ChatInput refusing to open (C27)", () => {
  it("should not open while something else owns Enter, and should give back a focus it took by click", () => {
    const { input, field, keyboard } = rig(() => false);

    expect(input.requestOpen()).toBe(false);
    expect(field.focused).toBe(false);

    // a click focuses the field directly; the input hands focus straight back
    field.focus();
    input.focused();
    expect(field.focused).toBe(false);
    expect(input.isOpen()).toBe(false);
    expect(keyboard.enabled).toBe(true);
  });
});

describe("ChatInput sending (C26, C28)", () => {
  function opened() {
    const r = rig();
    r.input.requestOpen();
    r.input.focused();
    return r;
  }

  // Revised by the user 2026-10-31: the input stays open after a line is sent, so the next one can
  // follow straight away; Enter on nothing, Esc, or a press in the world closes it.
  it("should send the draft on the area channel, clear it and stay open for the next line on Enter", () => {
    const { input, field, keyboard, send } = opened();
    field.value = "w";

    input.keyDown("Enter", false);

    expect(send).toHaveBeenCalledWith({ channel: "area", text: "w" });
    expect(field.value).toBe("");
    expect(field.focused).toBe(true);
    expect(input.isOpen()).toBe(true);
    expect(keyboard.enabled).toBe(false);
  });

  it("should close without sending on Enter with nothing typed", () => {
    const { input, field, send } = opened();
    field.value = "   ";

    input.keyDown("Enter", false);

    expect(send).not.toHaveBeenCalled();
    expect(input.isOpen()).toBe(false);
    expect(field.value).toBe("");
  });

  it("should close and throw the draft away on Esc", () => {
    const { input, field, send } = opened();
    field.value = "never mind";

    input.keyDown("Escape", false);

    expect(send).not.toHaveBeenCalled();
    expect(field.value).toBe("");
    expect(input.isOpen()).toBe(false);
  });

  it("should leave Enter to the input method while it is composing, so picking a character never sends", () => {
    const { input, field, send } = opened();
    field.value = "你好";

    input.keyDown("Enter", true);

    expect(send).not.toHaveBeenCalled();
    expect(input.isOpen()).toBe(true);
    expect(field.value).toBe("你好");
  });
});

describe("ChatInput keeping the keyboard as it found it (C27, edge state: run ends while typing)", () => {
  it("should close and drop the draft when the scene cancels it, so the overlay can take the keys", () => {
    const { input, field, keyboard, send } = rig();
    input.requestOpen();
    input.focused();
    field.value = "half a thought";

    input.cancel();

    expect(input.isOpen()).toBe(false);
    expect(field.value).toBe("");
    expect(field.focused).toBe(false);
    expect(keyboard.enabled).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("clampChatText (C26: 200 code points, as the server counts)", () => {
  it("should keep 200 and cut the 201st", () => {
    expect(Array.from(clampChatText("a".repeat(201)))).toHaveLength(
      CHAT_TEXT_MAX,
    );
    expect(clampChatText("a".repeat(200))).toBe("a".repeat(200));
  });

  it("should count a CJK character and an emoji as one each", () => {
    expect(clampChatText("字".repeat(200))).toBe("字".repeat(200));
    const emoji = "😀".repeat(201);
    expect(Array.from(clampChatText(emoji))).toHaveLength(200);
    expect(clampChatText(emoji)).toBe("😀".repeat(200));
  });
});

describe("ChatInput typing (C26)", () => {
  it("should cut the draft to 200 code points once the input method has committed", () => {
    const { input, field } = rig();
    input.requestOpen();
    input.focused();

    field.value = "a".repeat(205);
    input.typed(true);
    expect(field.value).toHaveLength(205);

    input.typed(false);
    expect(field.value).toHaveLength(200);
  });

  it("should cut a whisper's message to 200 code points, @Name and the space after it aside", () => {
    const { input, field, send } = rig(() => true, ["area", "whisper"]);
    input.requestOpen();
    input.focused();

    field.value = "@Kaelen  " + "😀".repeat(205);
    input.typed(false);

    expect(field.value).toBe("@Kaelen  " + "😀".repeat(200));
    expect(field.channel).toBe("whisper");
    input.keyDown("Enter", false);
    expect(send).toHaveBeenCalledWith({
      channel: "whisper",
      target: "Kaelen",
      text: "😀".repeat(200),
    });
  });
});

// ── The channel picker and prefixes (I-WJGFJ-6; FS-WJGFJ Amendment 2026-10-31, R28 replaced) ──

function openOn(...open: ChatChannel[]) {
  const r = rig(() => true, ["area", ...open]);
  r.input.requestOpen();
  r.input.focused();
  return r;
}

describe("ChatInput channel picker", () => {
  it("should write an open channel's prefix at the start of the draft when it is picked", () => {
    const { input, field } = openOn("world");
    field.value = "hello";

    input.pick("world");

    expect(field.channel).toBe("world");
    expect(field.value).toBe("#hello");
  });

  it("should swap one prefix for another, and drop it when Area is picked", () => {
    const { input, field } = openOn("world", "trade");
    field.value = "#hello";

    input.pick("trade");
    expect(field.value).toBe("$hello");

    input.pick("area");
    expect(field.value).toBe("hello");
    expect(field.channel).toBe("area");
  });

  it("should not pick a channel the server does not relay yet", () => {
    const { input, field } = openOn();
    field.value = "hello";

    input.pick("world");

    expect(field.channel).toBe("area");
    expect(field.value).toBe("hello");
  });
});

describe("ChatInput prefixes typed", () => {
  it("should pick an open channel when its prefix is typed at the start", () => {
    const { input, field } = openOn("world");

    field.value = "#hi";
    input.typed(false);

    expect(field.channel).toBe("world");
  });

  it("should go back to Area when the prefix is deleted", () => {
    const { input, field } = openOn("world");
    field.value = "#hi";
    input.typed(false);

    field.value = "hi";
    input.typed(false);

    expect(field.channel).toBe("area");
  });

  it("should leave a closed channel's prefix as plain text on Area", () => {
    const { input, field, send } = openOn();

    field.value = "#hi";
    input.typed(false);
    expect(field.channel).toBe("area");

    input.keyDown("Enter", false);
    expect(send).toHaveBeenCalledWith({ channel: "area", text: "#hi" });
  });
});

describe("ChatInput sending on a picked channel", () => {
  it("should send the picked channel and the text without its prefix", () => {
    const { input, field, send } = openOn("world");
    input.pick("world");
    field.value = "# hello everyone";
    input.typed(false);

    input.keyDown("Enter", false);

    expect(send).toHaveBeenCalledWith({
      channel: "world",
      text: "hello everyone",
    });
  });

  it("should send nothing when only the prefix is there", () => {
    const { input, field, send } = openOn("world");
    input.pick("world");
    expect(field.value).toBe("#");

    input.keyDown("Enter", false);

    expect(send).not.toHaveBeenCalled();
    expect(input.isOpen()).toBe(false);
  });
});

// ── Recalling sent lines with the arrow keys, as a terminal does (asked 2026-10-31) ──────────

describe("ChatInput history", () => {
  function speak(r: ReturnType<typeof openOn>, ...lines: string[]) {
    for (const line of lines) {
      r.field.value = line;
      r.input.typed(false);
      r.input.keyDown("Enter", false);
    }
  }

  it("should remember each sent line as it was typed", () => {
    const r = openOn();
    speak(r, "one", "  two  ");
    expect(r.sent).toEqual(["one", "two"]);
  });

  it("should walk back through sent lines with ArrowUp and forward with ArrowDown", () => {
    const r = openOn();
    speak(r, "one", "two", "three");

    r.input.keyDown("ArrowUp", false);
    expect(r.field.value).toBe("three");
    r.input.keyDown("ArrowUp", false);
    expect(r.field.value).toBe("two");
    r.input.keyDown("ArrowDown", false);
    expect(r.field.value).toBe("three");
  });

  it("should give back the half-typed draft when ArrowDown walks past the newest line", () => {
    const r = openOn();
    speak(r, "sent before");
    r.field.value = "half typ";

    r.input.keyDown("ArrowUp", false);
    expect(r.field.value).toBe("sent before");
    r.input.keyDown("ArrowDown", false);
    expect(r.field.value).toBe("half typ");
  });

  it("should pick the channel a recalled line's prefix names", () => {
    const r = openOn("world");
    speak(r, "#hello world");
    r.input.pick("area");

    r.input.keyDown("ArrowUp", false);

    expect(r.field.value).toBe("#hello world");
    expect(r.field.channel).toBe("world");
  });
});

// ── Who owns the keys, re-read once a frame (code review 2026-10-31) ───────────────────────
// The rule "an overlay took the keys: the draft goes" belongs to the input, not the window.

describe("ChatInput sync", () => {
  it("should drop a half-typed line and close when the keys are taken mid-line", () => {
    let allowed = true;
    const { input, field, keyboard } = rig(() => allowed);
    input.sync();
    input.requestOpen();
    input.focused();
    field.value = "half";

    allowed = false;
    input.sync();

    expect(input.isOpen()).toBe(false);
    expect(field.value).toBe("");
    expect(keyboard.enabled).toBe(true);
  });
});

describe("ChatInput keys taken by a press elsewhere (the letter panel, FS-1GZGD R40)", () => {
  function keptRig() {
    let allowed = true;
    const field = fakeField();
    const keyboard: SceneKeyboard = { enabled: true, resetKeys: vi.fn() };
    const input = new ChatInput({
      field,
      keyboard: () => keyboard,
      mayOpen: () => allowed,
      keepsDraft: () => !allowed,
      send: vi.fn(),
    });
    input.sync();
    return {
      field,
      keyboard,
      input,
      take: () => {
        allowed = false;
        input.sync();
      },
      giveBack: () => {
        allowed = true;
        return input.sync();
      },
    };
  }

  it("should close mid-line but keep the draft, as any press elsewhere does", () => {
    const { input, field, keyboard, take, giveBack } = keptRig();
    input.requestOpen();
    input.focused();
    field.value = "half";

    take();
    expect(input.isOpen()).toBe(false);
    expect(field.focused).toBe(false);
    expect(keyboard.enabled).toBe(true);
    expect(field.value).toBe("half");

    expect(giveBack()).toBe(true);
    expect(field.value).toBe("half");
  });
});

// ── Whisper from the input (FS-KCQ06 C11–C13, I-KCQ06-3) ────────────────────────────────────

/** An open input on the server's open channels, remembering what it sends. */
function whisperRig() {
  const field = fakeField();
  const send = vi.fn();
  const sent: string[] = [];
  const input = new ChatInput({
    field,
    keyboard: () => ({ enabled: true, resetKeys: () => undefined }),
    mayOpen: () => true,
    send,
    recall: {
      lines: () => sent,
      remember: (line: string) => void sent.push(line),
    },
  });
  input.requestOpen();
  input.focused();
  return { field, send, input, sent };
}

describe("ChatInput whispering (FS-KCQ06 C11, C12)", () => {
  it("should send @Name hello as a whisper to Name", () => {
    const { field, send, input } = whisperRig();
    field.value = "@Name hello";
    input.typed(false);

    input.keyDown("Enter", false);

    expect(send).toHaveBeenCalledWith({
      channel: "whisper",
      target: "Name",
      text: "hello",
    });
  });

  it("should not send @Name alone, and keep it in the open input", () => {
    const { field, send, input } = whisperRig();
    field.value = "@Name";
    input.typed(false);

    input.keyDown("Enter", false);
    expect(send).not.toHaveBeenCalled();
    expect(input.isOpen()).toBe(true);
    expect(field.value).toBe("@Name");

    field.value = "@Name   ";
    input.keyDown("Enter", false);
    expect(send).not.toHaveBeenCalled();
    expect(field.value).toBe("@Name   ");
  });

  it("should bring back a sent whisper with its @Name and pick whisper", () => {
    const { field, input, sent } = whisperRig();
    field.value = "@Kaelen hello";
    input.typed(false);
    input.keyDown("Enter", false);
    expect(sent).toEqual(["@Kaelen hello"]);

    input.pick("area");
    input.keyDown("ArrowUp", false);

    expect(field.value).toBe("@Kaelen hello");
    expect(field.channel).toBe("whisper");
  });
});

describe("whisperOf (FS-KCQ06 R12: the name runs to the first whitespace)", () => {
  it.each([
    ["Name hello there", { target: "Name", text: "hello there" }],
    ["Name   hello  ", { target: "Name", text: "hello" }],
    ["Name", null],
  ])("should read %j as %j", (body, parts) => {
    expect(whisperOf(body)).toEqual(parts);
  });
});

// FS-KCQ06 C15, I-KCQ06-4: a clicked name fills the input, the draft's prefix gives way to it
describe("ChatInput whisperTo (FS-KCQ06 C15)", () => {
  const open: ChatChannel[] = ["area", "world", "party", "whisper"];

  it("should fill an empty draft with @Name and one space, pick whisper and open the input", () => {
    const { field, input, changed } = rig(() => true, open);

    input.whisperTo("Kaelen");

    expect(field.value).toBe("@Kaelen ");
    expect(field.channel).toBe("whisper");
    expect(field.focused).toBe(true);
    expect(changed).toHaveBeenCalled();
  });

  it.each([
    ["an area draft", "hello there", "@Kaelen hello there"],
    ["a whisper to someone else", "@Wren meet me at the gate", "@Kaelen meet me at the gate"],
  ])("should replace %s's prefix and keep its words", (_label, draft, want) => {
    const { field, input } = rig(() => true, open);
    field.value = draft;
    input.typed(false);

    input.whisperTo("Kaelen");

    expect(field.value).toBe(want);
    expect(field.channel).toBe("whisper");
  });

  it("should keep the filled message within the server's limit, @Name and its space aside", () => {
    const { field, input } = rig(() => true, open);
    field.value = "😀".repeat(CHAT_TEXT_MAX);
    input.typed(false);

    input.whisperTo("Kaelen");

    expect(field.value).toBe("@Kaelen " + "😀".repeat(CHAT_TEXT_MAX));
  });
});

// ── The canvas picker's list (FS-J267Q R3, R4, R6; I-J267Q-1) ─────────

describe("ChatInput picker list (FS-J267Q)", () => {
  const OPEN: ChatChannel[] = ["area", "world", "whisper"];

  /** A field that tells the input of its focus as a browser field does, at once. */
  function liveRig(mayOpen = () => true) {
    const r = rig(mayOpen, OPEN);
    const focus = r.field.focus.bind(r.field);
    const blur = r.field.blur.bind(r.field);
    r.field.focus = () => {
      focus();
      r.input.focused();
    };
    r.field.blur = () => {
      blur();
      r.input.blurred();
    };
    return r;
  }

  it("should open the input and the list on the current channel when the picker is pressed, and shut only the list on the next press", () => {
    const { input, field, changed } = liveRig();
    field.channel = "area";

    input.togglePicker();
    expect(field.focused).toBe(true);
    expect(input.isOpen()).toBe(true);
    expect(input.pickerOpen()).toBe(true);
    expect(input.highlighted()).toBe("area");
    expect(changed).toHaveBeenCalled();

    input.togglePicker();
    expect(input.pickerOpen()).toBe(false);
    expect(input.isOpen()).toBe(true);
    expect(field.focused).toBe(true);
  });

  it("should pick an open channel from the list, write its prefix, shut the list and keep the field focused", () => {
    const { input, field } = liveRig();
    input.togglePicker();
    field.value = "hi";

    input.pick("world");

    expect(field.value).toBe("#hi");
    expect(field.channel).toBe("world");
    expect(input.pickerOpen()).toBe(false);
    expect(field.focused).toBe(true);
    expect(input.isOpen()).toBe(true);
  });

  it("should leave the list open and the draft alone when a closed channel is released on", () => {
    const { input, field } = liveRig();
    input.togglePicker();
    field.value = "hi";

    input.pick("party");

    expect(field.value).toBe("hi");
    expect(field.channel).toBe("area");
    expect(input.pickerOpen()).toBe(true);
  });

  it("should highlight the open channel under the pointer and pass over a closed one", () => {
    const { input } = liveRig();
    input.togglePicker();

    input.hover("whisper");
    expect(input.highlighted()).toBe("whisper");
    input.hover("party");
    expect(input.highlighted()).toBe("whisper");
  });

  it.each<[string, (r: ReturnType<typeof liveRig>) => void]>([
    ["the input lets go (a press in the world)", (r) => r.field.blur()],
    ["the keys are taken", (r) => r.input.cancel()],
  ])("should shut the list when %s", (_, act) => {
    const r = liveRig();
    r.input.togglePicker();
    expect(r.input.pickerOpen()).toBe(true);

    act(r);

    expect(r.input.pickerOpen()).toBe(false);
  });
});

// ── The picker's keys (FS-J267Q R5; I-J267Q-2) ─────────────────────────

describe("ChatInput picker keys (FS-J267Q R5)", () => {
  function typing(open: ChatChannel[] = ["area", "world", "party", "whisper"]) {
    const r = rig(() => true, open);
    const focus = r.field.focus.bind(r.field);
    const blur = r.field.blur.bind(r.field);
    r.field.focus = () => {
      focus();
      r.input.focused();
    };
    r.field.blur = () => {
      blur();
      r.input.blurred();
    };
    r.input.requestOpen();
    return r;
  }

  it("should pick the next open channel on Tab, in the list's order, wrapping, and write its prefix", () => {
    const { input, field } = typing();
    field.value = "hi";
    const seen: ChatChannel[] = [];
    for (let i = 0; i < 4; i++) {
      input.keyDown("Tab", false);
      seen.push(field.channel);
    }
    expect(seen).toEqual(["world", "party", "whisper", "area"]);
    expect(field.value).toBe("hi");
    expect(input.isOpen()).toBe(true);
  });

  it("should pick the previous open channel on Shift+Tab, wrapping", () => {
    const { input, field } = typing();
    input.keyDown("Tab", false, true);
    expect(field.channel).toBe("whisper");
    input.keyDown("Tab", false, true);
    expect(field.channel).toBe("party");
  });

  it("should pass over closed channels", () => {
    const { input, field } = typing(["area", "whisper"]);
    input.keyDown("Tab", false);
    expect(field.channel).toBe("whisper");
  });

  it("should move the highlight over the open rows with the arrows, stopping at the ends, and pick on Enter without sending", () => {
    const { input, field, send } = typing(["area", "world", "whisper"]);
    field.value = "hi";
    input.togglePicker();
    expect(input.highlighted()).toBe("area");

    input.keyDown("ArrowUp", false);
    expect(input.highlighted()).toBe("area");
    input.keyDown("ArrowDown", false);
    expect(input.highlighted()).toBe("world");
    // party is closed: the highlight passes over it
    input.keyDown("ArrowDown", false);
    expect(input.highlighted()).toBe("whisper");
    input.keyDown("ArrowDown", false);
    expect(input.highlighted()).toBe("whisper");
    // the arrows walked the list, not the sent lines
    expect(field.value).toBe("hi");

    input.keyDown("Enter", false);
    expect(send).not.toHaveBeenCalled();
    expect(field.channel).toBe("whisper");
    expect(field.value).toBe("@hi");
    expect(input.pickerOpen()).toBe(false);
    expect(input.isOpen()).toBe(true);
  });

  it("should shut only the list on Esc, the input left open with its draft", () => {
    const { input, field, keyboard } = typing();
    field.value = "half";
    input.togglePicker();

    input.keyDown("Escape", false);

    expect(input.pickerOpen()).toBe(false);
    expect(input.isOpen()).toBe(true);
    expect(field.focused).toBe(true);
    expect(field.value).toBe("half");
    expect(keyboard.enabled).toBe(false);
  });

  it("should shut the list and pick the next channel on Tab while the list is open", () => {
    const { input, field } = typing();
    input.togglePicker();
    input.keyDown("Tab", false);
    expect(input.pickerOpen()).toBe(false);
    expect(field.channel).toBe("world");
  });
});
