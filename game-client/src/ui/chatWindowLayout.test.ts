import { describe, expect, it } from "vitest";
import type { ChatEntry, ChatLine } from "@/stores/chatStore";
import { contrastRatio } from "@/render/lighting/lighting";
import { palette } from "@/utils/canvasPalette";
import {
  CHAT_CHANNEL_COLOUR,
  chatEntrySegments,
  chatNameSpan,
  CHAT_FOLD_W,
  CHAT_SCROLL_THUMB_MIN,
  chatPickerList,
  chatPickerRect,
  chatScrollOffsetAt,
  chatScrollThumb,
  chatScrollTrack,
  chatTabSegments,
  wrapChatText,
  wrapChatSegments,
  chatTagColour,
  CHAT_TAG_CUT,
  CHAT_TAG_PAD,
  CHAT_TAG_SPACE,
  type ChatRowPiece,
  type ChatSegment,
  chatWindowFrame,
  formatChatEntry,
  scrolledOffset,
  visibleEntries,
} from "./chatWindowLayout";
import { CHAT_SHOWN_CHANNELS } from "./chatInput";

// FS-WJGFJ §Requirements C18, C19, C21, C22, C29. I-WJGFJ-3: the window's geometry and the
// stream's presentation, as pure functions the Phaser class draws from.

const line = (text: string, i = 1): ChatEntry => ({
  kind: "line",
  message_id: `m${i}`,
  sender_id: "s",
  sender_name: "Wren",
  channel: "area",
  scope: "pod",
  sent_at: "2026-10-31T09:30:15.250Z",
  text,
});
const system = (text: string): ChatEntry => ({
  kind: "system",
  code: "too_fast",
  text,
});

describe("formatChatEntry (C22 as amended 2026-10-31, C29)", () => {
  it("should leave markup in the text as characters", () => {
    expect(formatChatEntry(line("<b>x</b>"))).toContain("<b>x</b>");
  });
});

// FS-KCQ06 C14, I-KCQ06-3: a whisper reads From or To, by whether this player sent it
describe("formatChatEntry for a whisper (FS-KCQ06 C14)", () => {
  const whisper = (sender_id: string): ChatEntry => ({
    ...(line("meet me at the gate") as ChatLine),
    channel: "whisper",
    sender_id,
    sender_name: "Wren",
    scope: "p-kaelen",
    target_id: "p-kaelen",
    target_name: "Kaelen",
  });

  it("should read a whisper received as From Name: text", () => {
    expect(formatChatEntry(whisper("p-wren"), "p-kaelen")).toBe(
      "From Wren: meet me at the gate",
    );
  });

  it("should read this player's own whisper, the echo, as To Name: text", () => {
    expect(formatChatEntry(whisper("p-wren"), "p-wren")).toBe(
      "To Kaelen: meet me at the gate",
    );
  });
});

// FS-KCQ06 C15, I-KCQ06-4: where a line's clickable name sits, measured from its drawn text
describe("chatNameSpan (FS-KCQ06 C15)", () => {
  // a stand-in font: every character 7px wide
  const measure = (s: string) => s.length * 7;
  const whisper = (sender_id: string): ChatEntry => ({
    ...(line("meet me at the gate") as ChatLine),
    channel: "whisper",
    sender_id,
    sender_name: sender_id === "p-wren" ? "Wren" : "Kaelen",
    scope: "x",
    target_id: sender_id === "p-wren" ? "p-kaelen" : "p-wren",
    target_name: sender_id === "p-wren" ? "Kaelen" : "Wren",
  });

  it("should put the sender's name at the start of a line, as wide as it is drawn", () => {
    const entry = { ...(line("hi") as ChatLine), channel: "area" as const };
    expect(chatNameSpan(entry, "p-me", measure)).toEqual({
      name: "Wren",
      x: 0,
      width: 28,
    });
  });

  it("should put a received whisper's sender after From", () => {
    expect(chatNameSpan(whisper("p-kaelen"), "p-wren", measure)).toEqual({
      name: "Kaelen",
      x: measure("From "),
      width: measure("Kaelen"),
    });
  });

  it("should give this player's own line, and a system line, no name to click", () => {
    expect(chatNameSpan(line("hi"), "s", measure)).toBeNull();
    expect(chatNameSpan(system("That player is not online."), "s", measure)).toBeNull();
  });
});

describe("visibleEntries and scrolledOffset (C21: following and scrolling)", () => {
  const stream = Array.from({ length: 20 }, (_, i) => line(`l${i + 1}`, i + 1));

  it("should show the newest lines while following (offset 0)", () => {
    expect(visibleEntries(stream, 0).map((e) => e.text)).toEqual([
      "l13",
      "l14",
      "l15",
      "l16",
      "l17",
      "l18",
      "l19",
      "l20",
    ]);
  });

  it("should show what there is when the stream is shorter than the window", () => {
    expect(visibleEntries(stream.slice(0, 3), 0).map((e) => e.text)).toEqual([
      "l1",
      "l2",
      "l3",
    ]);
  });

  it("should scroll back on wheel up and forward on wheel down, clamped to the stream", () => {
    expect(scrolledOffset(0, -100, stream.length)).toBe(1);
    expect(scrolledOffset(1, 100, stream.length)).toBe(0);
    expect(scrolledOffset(0, 100, stream.length)).toBe(0);
    expect(scrolledOffset(12, -100, stream.length)).toBe(12);
    expect(scrolledOffset(0, -100, 5)).toBe(0);
  });

  it("should keep a scrolled-back window still when a new line arrives, and keep following at the bottom", () => {
    const before = visibleEntries(stream, 3).map((e) => e.text);
    const longer = [...stream, line("l21", 21)];

    // scrolled back: the same offset from the end now shows newer lines, so the window must
    // move its offset by one to stay on the same lines
    expect(visibleEntries(longer, 4).map((e) => e.text)).toEqual(before);
    // following: the newest line is in view
    expect(visibleEntries(longer, 0).map((e) => e.text)).toContain("l21");
  });
});

describe("chat colours (C30: every channel reads on the panel)", () => {
  it("should clear 4.5:1 against the chat panel for every channel and the system line", () => {
    const colours = { ...CHAT_CHANNEL_COLOUR, system: palette.chatSystem };
    for (const [name, colour] of Object.entries(colours)) {
      expect(
        contrastRatio(colour, palette.chatPanel),
        `${name} on the panel`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("chatTabSegments (R24 as amended 2026-10-31: tab segments)", () => {
  it("should stop short of the fold button at the row's right end", () => {
    const row = chatWindowFrame(10, 500).filterRow;
    const last = chatTabSegments(row, (label) => label.length * 7).at(-1)!;
    expect(last.x + last.width).toBeLessThanOrEqual(
      row.x + row.width - CHAT_FOLD_W,
    );
  });
});

describe("wrapChatText (asked 2026-10-31: fill a line before breaking)", () => {
  const measure = (s: string) => s.length * 10;

  it("should fill the first line with Chinese before breaking, not throw the sentence to the next line", () => {
    const lines = wrapChatText(
      "Wren: 這是一句很長很長而且沒有空白的中文訊息",
      120,
      measure,
    );
    // 12 characters at 10 each fill the 120 exactly; the sentence starts on the first line
    expect(lines[0]).toBe("Wren: 這是一句很長");
    expect(lines.every((l) => measure(l) <= 120)).toBe(true);
    expect(lines.join("")).toBe("Wren: 這是一句很長很長而且沒有空白的中文訊息");
  });

  it("should break latin text at the last space that fits", () => {
    expect(wrapChatText("Wren: one two three four", 120, measure)).toEqual([
      "Wren: one",
      "two three",
      "four",
    ]);
  });
});

describe("chat scrollbar (asked 2026-10-31: drag back through old lines)", () => {
  const frame = chatWindowFrame(10, 600);
  const track = chatScrollTrack(frame);

  it("should have no thumb while every line fits", () => {
    expect(chatScrollThumb(track, 8, 0)).toBeNull();
    expect(chatScrollThumb(track, 3, 0)).toBeNull();
  });

  it("should never make the thumb too small to grab", () => {
    const thumb = chatScrollThumb(track, 1000, 0)!;
    expect(thumb.height).toBeGreaterThanOrEqual(CHAT_SCROLL_THUMB_MIN);
  });

  it("should turn a dragged thumb's top back into an offset, oldest at the top, following at the bottom", () => {
    const total = 32;
    const thumb = chatScrollThumb(track, total, 0)!;
    expect(chatScrollOffsetAt(track, total, track.y)).toBe(total - 8);
    expect(
      chatScrollOffsetAt(track, total, track.y + track.height - thumb.height),
    ).toBe(0);
    expect(chatScrollOffsetAt(track, total, track.y - 50)).toBe(total - 8);
    expect(chatScrollOffsetAt(track, total, track.y + track.height + 50)).toBe(
      0,
    );
    const mid = chatScrollOffsetAt(
      track,
      total,
      track.y + (track.height - thumb.height) / 2,
    );
    expect(mid).toBeGreaterThan(8);
    expect(mid).toBeLessThan(16);
  });
});

describe("the canvas channel picker (FS-J267Q R1, R3)", () => {
  const frame = chatWindowFrame(10, 700);
  const input = frame.input;

  it("should list the shown channels top to bottom, above the input row, and never the trade channel", () => {
    const list = chatPickerList(frame);
    expect(list.rows.map((r) => r.channel)).toEqual([...CHAT_SHOWN_CHANNELS]);
    expect(list.rows.map((r) => r.channel)).not.toContain("trade");
    // upward: the list ends above the input row, never over the field
    expect(list.box.y + list.box.height).toBeLessThanOrEqual(input.y);
    expect(list.box.x).toBe(chatPickerRect(frame).x);
  });
});

describe("chatTagColour (FS-KBA4Q R33: the item tip's rarity tokens)", () => {
  it.each([
    ["normal", palette.rarity.common],
    ["runed", palette.rarity.epic],
  ])("should draw a %s item in its rarity token", (rarity, colour) => {
    expect(chatTagColour({ name: "X", item_type: "weapon", rarity })).toBe(colour);
  });
});

describe("chatEntrySegments (FS-KBA4Q R32: a paired token becomes a tag)", () => {
  const blade = { name: "Rusty Blade", item_type: "weapon", rarity: "rare" };
  const linked = (text: string, items: ChatLine["items"], extra: Partial<ChatLine> = {}): ChatEntry => ({
    ...(line(text) as ChatLine),
    items,
    ...extra,
  });

  it("should have none for a line with no items, a system line, or a line whose items pair with nothing", () => {
    expect(chatEntrySegments(line("look [Rusty Blade] here"))).toBeNull();
    expect(chatEntrySegments(system("[Rusty Blade]"))).toBeNull();
    expect(chatEntrySegments(linked("look here", [blade]))).toBeNull();
    expect(chatEntrySegments(linked("look [Rusty Blad] here", [blade]))).toBeNull();
  });

  it("should put the tag in place of the token, the words around it as they were", () => {
    expect(chatEntrySegments(linked("look [Rusty Blade] here", [blade]))).toEqual([
      { kind: "text", text: "Wren: look " },
      { kind: "tag", item: blade },
      { kind: "text", text: " here" },
    ]);
  });

  it("should leave an unpaired token as text beside a paired one", () => {
    const ring = { name: "Ring", item_type: "ring" };

    expect(chatEntrySegments(linked("[Gone] [Ring]", [{ name: "Lost", item_type: "ring" }, ring]))).toEqual([
      { kind: "text", text: "Wren: [Gone] " },
      { kind: "tag", item: ring },
    ]);
  });

  it("should draw two links that touch as two tags with no text between", () => {
    const ring = { name: "Ring", item_type: "ring" };

    expect(chatEntrySegments(linked("[Rusty Blade][Ring]", [blade, ring]))).toEqual([
      { kind: "text", text: "Wren: " },
      { kind: "tag", item: blade },
      { kind: "tag", item: ring },
    ]);
  });

  it("should never read a token out of the sender's name", () => {
    const entry = linked("hi [Rusty Blade]", [blade], { sender_name: "[Rusty Blade]" });

    expect(chatEntrySegments(entry)).toEqual([
      { kind: "text", text: "[Rusty Blade]: hi " },
      { kind: "tag", item: blade },
    ]);
  });
});

describe("wrapChatSegments (FS-KBA4Q R35, R36: text wraps around tags, a tag never splits)", () => {
  const measure = (s: string) => s.length * 10;
  /** A tag's whole width in a row: its bracketed name as drawn, its inner padding and the space outside it. */
  const tagW = (label: string) => measure(label) + (CHAT_TAG_PAD + CHAT_TAG_SPACE) * 2;
  /** What the brackets add to a name's width; each row width below grows by it, so a case lays out as before. */
  const B = measure("[]");
  const text = (t: string): ChatSegment => ({ kind: "text", text: t });
  const tag = (name: string): ChatSegment => ({ kind: "tag", item: { name, item_type: "weapon" } });
  /** Each row as words: a tag as its name drawn, brackets and all. */
  const words = (rows: ChatRowPiece[][]) =>
    rows.map((row) => row.map((p) => (p.kind === "tag" ? p.name : p.text)).join(""));

  it("should move a tag that does not fit the rest of the row whole to the next row", () => {
    // "Wren: look " is 110 wide; the tag needs 130 + 12 more and the row is 200 + B
    const rows = wrapChatSegments([text("Wren: look "), tag("Rusty Blade"), text(" here")], 200 + B, measure);

    expect(words(rows)).toEqual(["Wren: look ", "[Rusty Blade] here"]);
    expect(rows[1][0]).toMatchObject({ kind: "tag", x: CHAT_TAG_SPACE, name: "[Rusty Blade]" });
  });

  it("should fill the row after a tag with Chinese before breaking", () => {
    const rows = wrapChatSegments([tag("Blade"), text("這是一句很長的中文")], 122 + B, measure);

    expect(words(rows)).toEqual(["[Blade]這是一句很長", "的中文"]);
  });

  it("should put two tags that do not fit one row on a row each", () => {
    const rows = wrapChatSegments([tag("Rusty Blade"), tag("Iron Helm")], 200 + B, measure);

    expect(words(rows)).toEqual(["[Rusty Blade]", "[Iron Helm]"]);
  });

  it("should draw a tag wider than a row on a row of its own, cut at the row's width with an ellipsis", () => {
    const name = "Averylongitemnameindeed";
    const rows = wrapChatSegments([text("see "), tag(name), text(" ok")], 150 + B, measure);

    expect(rows).toHaveLength(3);
    expect(words([rows[0]])).toEqual(["see "]);
    const [cut] = rows[1];
    expect(rows[1]).toHaveLength(1);
    if (cut.kind !== "tag") throw new Error("expected a tag");
    expect(cut.name.endsWith(`${CHAT_TAG_CUT}]`)).toBe(true);
    expect(cut.name.startsWith("[")).toBe(true);
    expect(name.startsWith(cut.name.slice(1, -CHAT_TAG_CUT.length - 1))).toBe(true);
    expect(tagW(cut.name)).toBeLessThanOrEqual(150 + B);
    // the item is whole: the tip still shows its full name
    expect(cut.item.name).toBe(name);
    expect(words([rows[2]])).toEqual(["ok"]);
  });

  it("should keep every row within the width", () => {
    const rows = wrapChatSegments(
      [text("Wren: 看看這個 "), tag("Rusty Blade"), text(" and this "), tag("Iron Helm"), text(" 還有一句很長很長的中文訊息")],
      200,
      measure,
    );

    for (const row of rows) {
      const last = row[row.length - 1];
      const right = last.kind === "tag" ? last.x + last.width + CHAT_TAG_SPACE : last.x + measure(last.text);
      expect(right).toBeLessThanOrEqual(200);
    }
    expect(words(rows).join("").replace(/ /g, "")).toBe(
      "Wren:看看這個[RustyBlade]andthis[IronHelm]還有一句很長很長的中文訊息",
    );
  });

  it.each([
    "Wren: one two three four",
    "",
  ])("should wrap text with no tag exactly as wrapChatText does: %j", (plain) => {
    const rows = wrapChatSegments([text(plain)], 120, measure);

    expect(words(rows)).toEqual(wrapChatText(plain, 120, measure));
    expect(rows.every((row) => row.every((p) => p.x === 0))).toBe(true);
  });
});
