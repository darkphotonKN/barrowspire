/**
 * The quest tracker (FS-VHYYH §G, owner 2026-12-11): the tracked quests on the screen in every world, a UI-
 * scene HUD piece (ADR-0086 rules 1.1, 1.2) drawn from `questTrackerModel`'s view into `questTrackerLayout`'s
 * room, a block against the top-right column's right edge, its words left-aligned inside it (owner,
 * 2026-12-11, at the browser check: quest trackers read from the left). Its header, `Quests` and its fold mark, then each tracked
 * quest's name, a board quest's time left under it (FS-S7HGK §Change X20), and under them its lines: an
 * objective's label and `n / count` (a met one in the safe tone), or whom to return to, or the paying-out line. Light HUD type over one faint backing of a fixed width, the room's
 * whole width whatever the quests say (owner, 2026-12-11, at the browser check); a name too long for the width
 * is cut, a line wraps inside it, and lines past the room it has are dropped whole.
 *
 * It takes presses only on its header (folding it) and on the names (opening the log on that quest), each
 * over an interactive ground of its own (`uiGround`) at the corner row's depth (ADR-0086 Decision 4: 1000),
 * so a press there never reaches the world, while the rest of its rect leaves the world's presses alone. Its
 * pointer is handed in by the UI scene in logical units (`uiSceneTracker.ts`), hit-tested by hand; what a
 * press does is the slot's. It is built again whenever what it shows or where it stands changes. Every
 * colour is a palette token (ADR-0013, ADR-0025).
 */

import type Phaser from "phaser";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import type { Rect } from "./hudCornerLayout";
import { linesThatFit } from "./questTrackerLayout";
import { TRACKER_FOLD_OPEN, TRACKER_FOLD_SHUT, type QuestTrackerView } from "./questTrackerModel";
import { fitTextWidth } from "./fitText";
import { uiGround } from "./uiGround";
import type { QuestTrackerPiece, QuestTrackerWiring } from "./uiSceneTracker";

/** With the corner row (ADR-0086 Decision 4): under every window. */
export const QUEST_TRACKER_DEPTH = 1000;
/** The words' inset from the backing's edges, and the gap over a quest's name. */
const PAD = 6;
/** How far a quest's lines stand in from its name: none, every line flush left (owner, 2026-12-11). */
export const TRACKER_LINE_INDENT = 0;
const QUEST_GAP = 4;
/**
 * Between one quest and the next: a wider gap, a thin rule across its middle, so each quest reads as its
 * own block (owner, 2026-12-11, at the browser check).
 */
const QUEST_SEPARATION = 13;
const RULE_ALPHA = 0.35;
const BACKING_ALPHA = 0.55;

type Text = Phaser.GameObjects.Text;

/** A line as laid out: its words, and what a press on it does. */
interface Line {
  text: Text;
  height: number;
  gap: number;
  /** A rule across the middle of the gap over it: the line opens a quest after another. */
  rule?: boolean;
  press?: { kind: "fold" } | { kind: "reveal"; questId: string };
}

interface Hit {
  box: Rect;
  text: Text;
  ink: number;
  press: NonNullable<Line["press"]>;
}

export class QuestTracker implements QuestTrackerPiece {
  private parts: { destroy(): void }[] = [];
  private grounds: unknown[] = [];
  private hits: Hit[] = [];
  private lit?: Hit;
  private drawnKey = "";

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly wiring: QuestTrackerWiring,
  ) {}

  show(view: QuestTrackerView | null, frame: Rect): void {
    const key = JSON.stringify({ view, frame });
    if (key === this.drawnKey) return;
    this.teardown();
    this.drawnKey = key;
    if (view && frame.height > 0) this.build(view, frame);
  }

  pointerMove(x: number, y: number): void {
    const hit = this.hits.find((h) => inside(h.box, x, y));
    if (hit === this.lit) return;
    this.lit?.text.setColor(toCss(this.lit.ink));
    this.lit = hit;
    hit?.text.setColor(toCss(palette.interactableBright));
  }

  /** A press: on the header it folds, on a name it opens the log there; whether it was the tracker's. */
  pointerDown(x: number, y: number): boolean {
    const hit = this.hits.find((h) => inside(h.box, x, y));
    if (!hit) return false;
    if (hit.press.kind === "fold") this.wiring.fold();
    else this.wiring.reveal(hit.press.questId);
    return true;
  }

  owns(object: unknown): boolean {
    return this.grounds.includes(object);
  }

  destroy(): void {
    this.teardown();
    this.drawnKey = "";
  }

  private build(view: QuestTrackerView, frame: Rect): void {
    const right = frame.x + frame.width - PAD;
    const room = frame.width - 2 * PAD;
    // drawn at the room's left, the block's left: it holds the room's whole width
    const backing = this.scene.add.graphics().setScrollFactor(0).setDepth(QUEST_TRACKER_DEPTH);
    this.parts.push(backing);
    const write = (words: string, px: number, ink: number, look: { italic?: boolean; bold?: boolean; wrap?: boolean; indent?: boolean } = {}) => {
      const style = [look.bold ? "bold" : "", look.italic ? "italic" : ""].filter(Boolean).join(" ");
      const text = this.scene.add
        .text(frame.x + PAD, frame.y, words, {
          fontFamily: CANVAS_FONT.body,
          fontSize: `${px}px`,
          color: toCss(ink),
          fontStyle: style || undefined,
          align: "left",
          wordWrap: look.wrap ? { width: room - (look.indent ? TRACKER_LINE_INDENT : 0), useAdvancedWrap: true } : undefined,
        })
        .setOrigin(0, 0)
        .setScrollFactor(0)
        .setDepth(QUEST_TRACKER_DEPTH);
      this.parts.push(text);
      return text;
    };

    const lines: Line[] = [];
    const indented = new Set<Phaser.GameObjects.Text>();
    // the title at the block's left, the fold mark at its far right (owner, 2026-12-11)
    const header = write(view.title, 12, palette.frameBright);
    const mark = write(view.folded ? TRACKER_FOLD_SHUT : TRACKER_FOLD_OPEN, 12, palette.frameBright);
    lines.push({ text: header, height: header.height, gap: 0, press: { kind: "fold" } });
    view.quests.forEach((quest, q) => {
      const name = write(quest.name, 13, palette.hudText, { bold: true });
      fitTextWidth(name, quest.name, room);
      const after = q > 0;
      lines.push({ text: name, height: name.height, gap: after ? QUEST_SEPARATION : QUEST_GAP, rule: after, press: { kind: "reveal", questId: quest.id } });
      // a board quest's time left, under its name (FS-S7HGK §Change X20); it takes no press
      if (quest.timeLeft) {
        // red in its last 30 minutes (owner, 2026-12-12)
        const left = write(quest.timeLeft, 11, quest.timeLeftUrgent ? palette.timeLeftUrgent : palette.hudLabel, { italic: true });
        lines.push({ text: left, height: left.height, gap: 0 });
      }
      for (const line of quest.lines) {
        const text = write(line.text, 11, line.met ? palette.safe : palette.hudLabel, { wrap: true, indent: true });
        indented.add(text);
        lines.push({ text, height: text.height, gap: 0 });
      }
    });

    // what fits the room, top down; the rest goes
    const kept = linesThatFit(
      lines.map((l) => l.height + l.gap),
      frame.height - 2 * PAD,
    );
    // the block holds the room's whole width, whatever its quests say (owner, 2026-12-11, at the browser check)
    const widest = room;
    const left = right - widest;
    let y = frame.y + PAD;
    const rules = this.scene.add.graphics().setScrollFactor(0).setDepth(QUEST_TRACKER_DEPTH);
    this.parts.push(rules);
    rules.lineStyle(1, palette.hudLabel, RULE_ALPHA);
    lines.forEach((line, i) => {
      if (i >= kept) return line.text.destroy();
      if (line.rule) rules.lineBetween(left, y + line.gap / 2, left + widest, y + line.gap / 2);
      y += line.gap;
      const x = left + (indented.has(line.text) ? TRACKER_LINE_INDENT : 0);
      line.text.setX(x);
      line.text.setY(y);
      if (line.text === header) mark.setX(right - mark.width).setY(y);
      if (line.press) {
        // the header's press is its whole row, the mark at its right included
        const box = { x, y, width: line.text === header ? widest : line.text.width, height: line.height };
        const ink = line.press.kind === "fold" ? palette.frameBright : palette.hudText;
        this.hits.push({ box, text: line.text, ink, press: line.press });
        const ground = uiGround(this.scene, QUEST_TRACKER_DEPTH)(box);
        this.grounds.push(ground);
        this.parts.push(ground);
      }
      y += line.height;
    });
    this.parts = this.parts.filter((p) => !lines.slice(kept).some((l) => l.text === p));
    backing.fillStyle(palette.hudPanel, BACKING_ALPHA);
    backing.fillRoundedRect(left - PAD, frame.y, widest + 2 * PAD, y - frame.y + PAD, 3);
  }

  private teardown(): void {
    for (const p of this.parts) p.destroy();
    this.parts = [];
    this.grounds = [];
    this.hits = [];
    this.lit = undefined;
  }
}

function inside(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
}

/** The quest tracker on `scene` (the UI scene), as `uiSceneTracker.ts` keeps it. */
export function mountQuestTracker(scene: Phaser.Scene, wiring: QuestTrackerWiring): QuestTrackerPiece {
  return new QuestTracker(scene, wiring);
}
