/**
 * The notice board window (FS-S7HGK §Change: The notice board window, W6–W13, W18): a window on the UI scene
 * (ADR-0084; ADR-0086 rule 1.1), drawn from `noticeBoardModel`'s view into `noticeBoardLayout`'s frame, all in
 * code: no baked art (W6). Every window's frame and title (`drawPanelFrame`, `drawPanelTitle`), titled
 * "Notice Board", with its ×.
 *
 * At its top the Daily and Weekly tabs, drawn as the bag's Bag | Quest tabs (FS-JSMBB R15): the one shown in
 * the bright frame ink and underlined, the other faint, a tab's mark ("?" or "!") after its word in the quest
 * marks' amber; the countdown beside them, at the board's right (W9). Under them the wooden board (W7) with the
 * shown tab's notices pinned on it, six to a page, three across and two down, in R22's order, a page turn at the
 * board's foot past six (W10); an empty tab's faint line on the board in place of notices (W12).
 *
 * Each notice ({@link drawNotice}, the one drawing the gallery's card reads too, W19): an old, worn paper (owner,
 * 2026-12-12), torn, stained and creased, in one of three hues of one brightness, tilted and worn by its quest
 * id; its name in its rarity's colour with a dark ink stroke, fitted to the paper; its summary under it in faded
 * ink, wrapped within the paper; its pin head, wax seal and border in its rarity's colour (W8), the paper never
 * filled with it. Its state (W11): a "Taken" stamp across it, a glow round the paper and a "?" on it in the quest
 * marks' colour when ready, faded with a "Done" stamp when done. The chosen notice is outlined in brass, a notice
 * under the pointer faintly (W13); no other is dimmed for it. The board ({@link drawBoard}) is old and dirty wood.
 *
 * On the right, the details pane (W13, W14), the chosen notice's, top to bottom: its name and its rarity in words,
 * each in its rarity's colour (W8); "Posted by" its poster; its time left while held; its description; its
 * objectives, while held each with `n / count` at the right, a met one in the safe tone and a collecting one's source
 * line under it in smaller type, as the quest log's pane draws them; its rewards: the coins icon and its gold, then
 * each reward item's icon in its look, in a well, with its quantity past one, the bag's item tip beside it on hover
 * at the tips' depth ({@link buildItemTip} for a sized potion; any other item, `generic` too, its name's tip). The
 * details stand in one Layer masked once by their rect (ADR-0057 §Masks, as the quest log's pane), so details
 * longer than it are clipped there and the wheel over them scrolls them, kept to their ends, a slim scroll mark down
 * their right edge while there is more; the scroll goes back to the top as another notice is chosen and holds while
 * the same one is redrawn. Under them, fixed, its action (W15): Accept or Turn in, drawn inert while a command
 * waits, and a refusal's words under it; none while in progress or done.
 *
 * It stands in the windows' band at 1450 (ADR-0086 Decision 4): over the quest log (1400), under the
 * settlement record (1600) and the letter panel (1800), with its own interactive ground over its rect
 * (`uiGround`), so a press, a hover or the wheel on it never reaches the world or a piece under it (W18). Its
 * pointer is handed in by the UI scene in logical units (`uiSceneNoticeBoard.ts`), hit-tested by hand; what a
 * press does is the slot's, through its wiring. It is built again whenever what it shows changes. Every colour
 * is a palette token (ADR-0013, ADR-0025).
 */

import type Phaser from "phaser";
import type { ArtLibrary } from "@/render/art/library";
import { iconSheet } from "@/render/art/itemIcons";
import { artSprite } from "@/render/art/phaser";
import { wearLook } from "@/render/art/potionLooks";
import { fillMaskArea, maskInView, viewport } from "@/render/viewport";
import { CANVAS_FONT, mix, palette, shade, toCss } from "@/utils/canvasPalette";
import { canvasFontLoaded, canvasFontReady } from "@/render/canvasFont";
import { INVENTORY_TAB_GAP } from "./gearOverlayLayout";
import type { Rect } from "./hudCornerLayout";
import { buildItemTip, buildNameTip, type ItemTip } from "./itemTip";
import { bodyScrollThumb } from "./letterPanelLayout";
import { drawPanelFrame, drawPanelTitle, lightClose, type FrameRect } from "./panelFrame";
import { listPage } from "./questLogModel";
import { DETAIL_STEP, detailScroll, detailWrap } from "./questLogLayout";
import { between, PARCHMENT_PAD, seeded } from "./noticeBoardArt";
import { NOTICES_PER_PAGE, noticeBoardFrame, paperIn, type NoticeBoardFrame } from "./noticeBoardLayout";
import { noticeArt, noticePin, type NoticeTextures } from "./noticeBoardTextures";
import {
  noticeBoardKey,
  noticeSeed,
  type BoardTab,
  type Notice,
  type NoticeBoardView,
  type NoticeCommand,
  type NoticeDetails,
  type NoticeRewardItem,
} from "./noticeBoardModel";
import { uiGround } from "./uiGround";
import type { NoticeBoardPiece, NoticeBoardWiring, NoticeWarmer } from "./uiSceneNoticeBoard";

/** The window's depths (ADR-0086 Decision 4): its ground and frame, then the board, its notices and words over them. */
export const NOTICE_BOARD_DEPTH = 1450;
const CONTENT_DEPTH = NOTICE_BOARD_DEPTH + 1;

/** The window's title (W6). */
export const NOTICE_BOARD_TITLE = "Notice Board";

/** A tab's mark: its gap after the word; the underline's gap under it. */
const TAB_MARK_GAP = 4;
const TAB_UNDERLINE_GAP = 2;

/** The item tips' depth, over every window (W18). */
const TIP_DEPTH = 2200;
const TIP_GAP = 8;
/** Between the pane's lines, and before its parts (objectives, rewards). */
const LINE_GAP = 4;
const PART_GAP = 10;
/** A reward's icon well, and the gap between two. */
const REWARD = 30;
const REWARD_GAP = 8;
/** The coins icon beside the gold, and the gap to its amount. */
const COIN = 22;
const COIN_GAP = 6;

type Text = Phaser.GameObjects.Text;
type Kind = "tab" | "notice" | "previous" | "next" | "action";

/** A press target: what pressing it does, where it stands, and what lights under the pointer. */
interface Hit {
  kind: Kind;
  box: Rect;
  tab?: BoardTab;
  questId?: string;
  /** A page turn's mark, brightened under the pointer. */
  label?: Text;
  /** A notice, lit faintly under the pointer. */
  notice?: DrawnNotice;
  /** The pane's action: its command for its quest. */
  command?: NoticeCommand;
}

/** The pane's details as built: their objects at their unscrolled places, their height, their mask, and the reward wells. */
interface Pane {
  rect: Rect;
  content: number;
  /** Each object in the details with the y it stands at unscrolled (a Graphics at 0: it draws in place). */
  placed: { object: { setY(y: number): unknown }; y: number }[];
  /** Each reward item's well, at the details' top scroll, for its tip on hover. */
  rewards: { box: Rect; item: NoticeRewardItem }[];
  bar: Phaser.GameObjects.Graphics;
  shape: Phaser.GameObjects.Graphics;
  /** The render scale the shape was last drawn on. */
  scale: number;
}

export class NoticeBoardPanel implements NoticeBoardPiece {
  private shown = false;
  private view?: NoticeBoardView;
  private drawnKey = "";
  /** The board's page shown, kept across redraws and held to the pages there are. */
  private page = 0;
  /** The notice and tab last built: a new chosen notice or tab turns to its page. */
  private shownChosen: string | null | undefined;
  private shownTab: BoardTab | undefined;
  private pointer = { x: -1, y: -1 };
  private frame?: NoticeBoardFrame;
  private parts: Phaser.GameObjects.GameObject[] = [];
  private ground?: { destroy(): void };
  private closeMark?: { box: FrameRect; glyph: Text; lit: boolean };
  private hits: Hit[] = [];
  /** The target under the pointer, so a control's hover sounds once as the pointer comes onto it. */
  private lit?: Hit;
  /** Which target that is, kept across rebuilds: one built again under a resting pointer is no new coming. */
  private litKey?: string;
  /** The details pane as built; none on an empty tab. */
  private pane?: Pane;
  /** Px the details are scrolled down; kept across redraws of the same notice. */
  private scroll = 0;
  /** The reward under the pointer, and its item tip. */
  private tipped?: { item: NoticeRewardItem; tip: ItemTip };
  private unwatchScale?: () => void;
  /** The render scale the window was last built at, and its watch on the view while open. */
  private builtScale = 0;
  private unwatchView?: () => void;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly art: () => ArtLibrary,
    private readonly wiring: NoticeBoardWiring,
  ) {}

  isOpen(): boolean {
    return this.shown;
  }

  open(): void {
    if (this.shown) return;
    this.shown = true;
    this.page = 0;
    this.scroll = 0;
    this.shownChosen = undefined;
    this.shownTab = undefined;
    // the papers and the wood are painted at the render scale: built again at a new one
    this.unwatchView = viewport.onChange((now) => {
      if (this.shown && this.drawnKey && now.renderScale !== this.builtScale) this.rebuild();
    });
    this.build();
    // the notices are written in a face no DOM text loads: drawn again once it has come (owner, 2026-12-12)
    if (!canvasFontLoaded(CANVAS_FONT.notice))
      void canvasFontReady(CANVAS_FONT.notice).then((ready) => {
        if (ready && this.shown) this.rebuild();
      });
  }

  close(): void {
    if (!this.shown) return;
    this.shown = false;
    this.unwatchView?.();
    this.unwatchView = undefined;
    this.teardown();
    this.litKey = undefined;
  }

  show(view: NoticeBoardView): void {
    this.view = view;
    if (this.shown && noticeBoardKey(view) !== this.drawnKey) this.rebuild();
  }

  pointerMove(x: number, y: number): void {
    this.pointer = { x, y };
    this.updateHover();
  }

  /** A press: the × closes it, a tab or a notice or the page turn does its part, and every press on the window is its own. */
  pointerDown(x: number, y: number): boolean {
    if (!this.shown || !this.frame) return false;
    if (this.closeMark && inside(this.closeMark.box, x, y)) {
      this.wiring.dismiss();
      return true;
    }
    if (!inside(this.frame.panel, x, y)) return false;
    const hit = this.hitAt(x, y);
    if (hit?.kind === "tab" && hit.tab) this.wiring.tab(hit.tab);
    else if (hit?.kind === "notice" && hit.questId) this.wiring.choose(hit.questId);
    else if (hit?.kind === "previous" || hit?.kind === "next") this.turn(hit.kind === "next" ? 1 : -1);
    else if (hit?.kind === "action" && hit.command && hit.questId) this.wiring.act(hit.command, hit.questId);
    return true;
  }

  /** The wheel on the window is its own; over the pane's details it scrolls them (W14). */
  pointerWheel(x: number, y: number, dy = 0): boolean {
    if (!this.shown || !this.frame || !inside(this.frame.panel, x, y)) return false;
    if (dy && this.pane && inside(this.pane.rect, x, y)) {
      this.scrollTo(this.scroll + Math.sign(dy) * DETAIL_STEP);
      this.updateHover();
    }
    return true;
  }

  owns(object: unknown): boolean {
    return !!this.ground && object === this.ground;
  }

  relayout(): void {
    if (this.shown) this.rebuild();
  }

  destroy(): void {
    this.shown = false;
    this.unwatchView?.();
    this.unwatchView = undefined;
    this.teardown();
  }

  private turn(by: number): void {
    this.page += by;
    this.wiring.paged();
    this.rebuild();
  }

  private rebuild(): void {
    this.teardown();
    this.build();
  }

  private build(): void {
    const view = this.view;
    if (!view) return;
    this.drawnKey = noticeBoardKey(view);
    this.builtScale = viewport.renderScale;
    this.parts = [];
    this.hits = [];
    const frame = noticeBoardFrame(viewport);
    this.frame = frame;
    const { panel } = frame;
    this.ground = uiGround(this.scene, NOTICE_BOARD_DEPTH)(panel);
    const chromeGraphics = this.scene.add.graphics();
    const { close, glyph } = drawPanelFrame(this.scene, chromeGraphics, panel);
    this.closeMark = { box: close, glyph, lit: false };
    const wood = drawBoard(this.scene, frame.board);
    const chrome = this.scene.add.container(0, 0, [chromeGraphics, wood, drawPanelTitle(this.scene, panel, NOTICE_BOARD_TITLE), glyph]);
    chrome.setDepth(NOTICE_BOARD_DEPTH).setScrollFactor(0);
    this.parts.push(chrome);

    const words: Phaser.GameObjects.GameObject[] = [];
    const ink = this.scene.add.graphics();
    words.push(ink);
    this.buildTabs(frame, view, ink, words);
    if (view.countdown)
      words.push(
        // red in its last 30 minutes (owner, 2026-12-12)
        this.text(frame.countdown.x, frame.countdown.y, view.countdown, { px: 12, ink: view.countdownUrgent ? palette.timeLeftUrgent : palette.hudLabel }).setOrigin(1, 0.5),
      );
    if (view.empty)
      words.push(
        this.text(frame.empty.x, frame.empty.y, view.empty, { px: 13, ink: palette.hudFaint, italic: true }).setOrigin(0.5, 0.5),
      );

    // a new chosen notice or a tab flipped turns the board to the chosen notice's page; a redraw keeps the page
    const moved = view.chosen !== this.shownChosen || view.tab !== this.shownTab;
    if (view.chosen !== this.shownChosen) this.scroll = 0;
    const showing = moved ? view.notices.findIndex((n) => n.id === view.chosen) : undefined;
    const at = listPage(view.notices.length, NOTICES_PER_PAGE, this.page, showing);
    this.page = at.page;
    this.shownChosen = view.chosen;
    this.shownTab = view.tab;
    const pinned: Phaser.GameObjects.GameObject[] = [];
    for (let i = 0; i < at.count; i++) {
      const notice = view.notices[at.first + i];
      const cell = frame.cells[i];
      const paper = paperIn(cell);
      const drawn = drawNotice(this.scene, { x: paper.x + paper.width / 2, y: paper.y + paper.height / 2 }, paper, notice, notice.id === view.chosen);
      pinned.push(drawn.container);
      this.hits.push({ kind: "notice", box: cell, questId: notice.id, notice: drawn });
    }
    if (at.pages > 1) this.buildPageTurn(frame, at.pages, ink, words);
    if (view.details) this.buildAction(frame, view.details, ink, words);

    const content = this.scene.add.container(0, 0, [...pinned, ...words]);
    content.setDepth(CONTENT_DEPTH).setScrollFactor(0);
    this.parts.push(content);
    if (view.details) this.pane = this.buildPane(frame.details, view.details);
    this.scrollTo(this.scroll);
    this.lit = undefined;
    this.updateHover();
  }

  /**
   * The Daily and Weekly tabs (W9, X22), as the bag's Bag | Quest tabs (FS-JSMBB R15): each word in the panel
   * header's type, the one shown bright and underlined, the other faint, a tab's mark after its word in the
   * quest marks' amber; each a press target over its word and mark.
   */
  private buildTabs(frame: NoticeBoardFrame, view: NoticeBoardView, ink: Phaser.GameObjects.Graphics, words: Phaser.GameObjects.GameObject[]): void {
    const mid = frame.tabs.y + frame.tabs.height / 2;
    let at = frame.tabs.x;
    for (const tab of view.tabs) {
      const word = this.text(at, mid, tab.label.toUpperCase(), { px: 12, ink: tab.chosen ? palette.frameBright : palette.hudFaint, spacing: 3 }).setOrigin(0, 0.5);
      words.push(word);
      let width = word.width;
      if (tab.mark) {
        const mark = this.text(at + width + TAB_MARK_GAP, mid, tab.mark, { px: 12, ink: palette.markerFunction, bold: true }).setOrigin(0, 0.5);
        words.push(mark);
        width += TAB_MARK_GAP + mark.width;
      }
      if (tab.chosen) {
        const under = Math.round(mid + word.height / 2 + TAB_UNDERLINE_GAP);
        ink.lineStyle(1, palette.frameBright, 0.9);
        ink.lineBetween(at, under, at + word.width, under);
      }
      this.hits.push({ kind: "tab", tab: tab.tab, box: { x: at - 4, y: frame.tabs.y, width: width + 8, height: frame.tabs.height } });
      at += width + INVENTORY_TAB_GAP;
    }
  }

  /** The page turn at the board's foot (W10): the page count between its two marks, each live while there is a page that way. */
  private buildPageTurn(frame: NoticeBoardFrame, pages: number, ink: Phaser.GameObjects.Graphics, words: Phaser.GameObjects.GameObject[]): void {
    words.push(this.text(frame.page.x, frame.page.y, `${this.page + 1} / ${pages}`, { px: 11, ink: palette.hudText }).setOrigin(0.5, 0.5));
    const turns: [Kind, Rect, string, boolean][] = [
      ["previous", frame.previous, "‹", this.page > 0],
      ["next", frame.next, "›", this.page < pages - 1],
    ];
    for (const [kind, box, mark, live] of turns) {
      if (!live) continue;
      ink.fillStyle(palette.hudPanelDeep, 0.85);
      ink.fillRoundedRect(box.x, box.y, box.width, box.height, 3);
      ink.lineStyle(1, palette.frame, 0.8);
      ink.strokeRoundedRect(box.x + 0.5, box.y + 0.5, box.width - 1, box.height - 1, 3);
      const label = this.text(box.x + box.width / 2, box.y + box.height / 2, mark, { px: 13, ink: palette.interactable }).setOrigin(0.5, 0.5);
      words.push(label);
      this.hits.push({ kind, box, label });
    }
  }

  /**
   * The chosen notice's details (W14), in one Layer masked by their rect, top to bottom: its name and its rarity in
   * words in its rarity's colour (W8), "Posted by", its time left, its description, its objectives, its rewards.
   */
  private buildPane(rect: Rect, details: NoticeDetails): Pane {
    const scene = this.scene;
    const wrap = detailWrap(rect);
    const right = rect.x + wrap;
    const colour = palette.rarity[details.rarity];
    const shape = scene.make.graphics({}, false).setScrollFactor(0);
    const layer = Object.assign(scene.add.layer(), { scrollFactorX: 0, scrollFactorY: 0 }).setDepth(CONTENT_DEPTH);
    maskInView(layer, shape, scene.cameras.main);
    const wells = scene.add.graphics().setScrollFactor(0);
    layer.add(wells);
    const placed: Pane["placed"] = [{ object: wells, y: 0 }];
    const rewards: Pane["rewards"] = [];
    let y = rect.y + 4;
    const line = (words: string, look: TextLook, x = rect.x, origin: [number, number] = [0, 0], at = y) => {
      const t = this.text(x, at, words, look).setOrigin(...origin).setScrollFactor(0);
      layer.add(t);
      placed.push({ object: t, y: at });
      return t;
    };
    const icon = (x: number, mid: number, sheet: string) => {
      const sprite = artSprite(scene, this.art(), x, mid, sheet).setOrigin(0.5).setScrollFactor(0);
      layer.add(sprite);
      placed.push({ object: sprite, y: mid });
      return sprite;
    };

    y += line(details.name, { px: 16, ink: colour, bold: true, wrap }).height + 2;
    y += line(details.rarityWord.toUpperCase(), { px: 11, ink: colour, spacing: 2 }).height + LINE_GAP;
    // who pinned it (R21), and while it is held its time left (X20)
    if (details.postedBy) y += line(details.postedBy, { px: 12, ink: palette.hudLabel, italic: true, wrap }).height + LINE_GAP;
    if (details.timeLeft)
      y += line(details.timeLeft, { px: 12, ink: details.timeLeftUrgent ? palette.timeLeftUrgent : palette.hudLabel, wrap }).height + LINE_GAP;
    y += PART_GAP - LINE_GAP;
    y += line(details.description, { px: 12, ink: palette.hudLabel, italic: true, wrap }).height + PART_GAP;
    // its objectives, as the quest log's pane draws them: n / count at the right while held, a met one in the safe tone
    for (const objective of details.objectives) {
      const progress = objective.progress
        ? line(objective.progress, { px: 12, ink: objective.met ? palette.safe : palette.frameBright }, right, [1, 0])
        : undefined;
      const label = line(objective.label, { px: 12, ink: palette.hudText, wrap: wrap - (progress ? progress.width + 12 : 0) });
      y += Math.max(label.height, progress?.height ?? 0) + LINE_GAP;
      // where a collecting objective's item comes from, in smaller type, until it is met (FS-JSMBB R27)
      if (objective.source) y += line(objective.source, { px: 11, ink: palette.hudLabel, italic: true, wrap }).height + LINE_GAP;
    }
    // its rewards: the coins icon and its gold, then each item's icon in a well, its quantity past one (W14)
    if (details.gold > 0 || details.experience > 0 || details.items.length > 0) {
      y += PART_GAP;
      y += line("REWARDS", { px: 11, ink: palette.hudLabel, spacing: 2 }).height + LINE_GAP + 2;
      let x = rect.x;
      if (details.gold > 0) {
        const mid = y + REWARD / 2;
        const coin = icon(x + COIN / 2, mid, iconSheet("coins"));
        coin.setScale(COIN / (Math.max(coin.width, coin.height) || 1));
        const amount = line(`${details.gold}`, { px: 13, ink: palette.hudText }, x + COIN + COIN_GAP, [0, 0.5], mid);
        x += COIN + COIN_GAP + amount.width + REWARD_GAP * 2;
      }
      for (const item of details.items) {
        if (x > rect.x && x + REWARD > right) {
          x = rect.x;
          y += REWARD + REWARD_GAP;
        }
        const box = { x, y, width: REWARD, height: REWARD };
        wells.fillStyle(palette.hudPanelDeep, 0.85);
        wells.fillRoundedRect(box.x, box.y, box.width, box.height, 3);
        wells.lineStyle(1, palette.frame, 0.6);
        wells.strokeRoundedRect(box.x + 0.5, box.y + 0.5, box.width - 1, box.height - 1, 3);
        const sprite = icon(x + REWARD / 2, y + REWARD / 2, iconSheet(item.icon));
        wearLook(sprite, item.look, (REWARD - 6) / (Math.max(sprite.width, sprite.height) || 1));
        if (item.quantity > 1)
          line(`x${item.quantity}`, { px: 10, ink: palette.hudText, bold: true }, x + REWARD - 2, [1, 1], y + REWARD - 1);
        rewards.push({ box, item });
        x += REWARD + REWARD_GAP;
      }
      if (details.gold > 0 || details.items.length > 0) y += REWARD + LINE_GAP;
      if (details.experience > 0) y += line(`${details.experience} experience`, { px: 12, ink: palette.hudText }).height + LINE_GAP;
    }
    // over the Layer, unmasked: the scroll mark down the details' right edge
    const bar = scene.add.graphics().setScrollFactor(0).setDepth(CONTENT_DEPTH);
    this.parts.push(layer, bar);
    const pane: Pane = { rect, content: y - LINE_GAP - rect.y, placed, rewards, bar, shape, scale: 0 };
    this.shapeMask(pane);
    this.unwatchScale = viewport.onChange((now) => {
      if (this.pane && now.renderScale !== this.pane.scale) this.shapeMask(this.pane);
    });
    return pane;
  }

  /**
   * The pane's action under the details, fixed (W15): Accept or Turn in in the HUD button's brass hairline, drawn
   * inert and taking no press while a command waits; a refusal's words under it. None in progress or done.
   */
  private buildAction(frame: NoticeBoardFrame, details: NoticeDetails, ink: Phaser.GameObjects.Graphics, words: Phaser.GameObjects.GameObject[]): void {
    const action = details.action;
    if (action) {
      const box = frame.action;
      const live = !action.waiting;
      ink.lineStyle(1, live ? palette.frame : palette.hudFaint, live ? 0.8 : 0.5);
      ink.strokeRoundedRect(box.x + 0.5, box.y + 0.5, box.width - 1, box.height - 1, 3);
      const label = this.text(box.x + box.width / 2, box.y + box.height / 2, action.label, { px: 12, ink: live ? palette.interactable : palette.hudFaint }).setOrigin(0.5, 0.5);
      words.push(label);
      if (live) this.hits.push({ kind: "action", box, label, command: action.command, questId: details.id });
    }
    if (details.refusal)
      words.push(this.text(frame.refusal.x, frame.refusal.y, details.refusal, { px: 11, ink: palette.hudLabel, wrap: frame.refusal.width }));
  }

  /** Fills the details' mask shape on the backing px grid of the render scale now (`fillMaskArea`). */
  private shapeMask(pane: Pane): void {
    pane.scale = viewport.renderScale;
    pane.shape.clear();
    // a mask's colour is never drawn, only its alpha; any token keeps the fence's literal ban
    fillMaskArea(pane.shape, pane.rect, palette.hudText, pane.scale);
  }

  /** The details `offset` px up, kept to their ends, and their scroll mark with them. */
  private scrollTo(offset: number): void {
    const pane = this.pane;
    if (!pane || !this.frame) {
      this.scroll = 0;
      return;
    }
    this.scroll = detailScroll(offset, pane.content, pane.rect.height);
    for (const { object, y } of pane.placed) object.setY(y - this.scroll);
    const g = pane.bar;
    g.clear();
    const { track } = this.frame;
    const thumb = bodyScrollThumb(track, pane.content, this.scroll, pane.rect.height);
    if (!thumb) return;
    g.fillStyle(palette.frame, 0.18);
    g.fillRoundedRect(track.x, track.y, track.width, track.height, 2);
    g.fillStyle(palette.frame, 0.75);
    g.fillRoundedRect(thumb.x, thumb.y, thumb.width, thumb.height, 2);
  }

  /** The reward well under a point, in view inside the details; none. */
  private rewardAt(x: number, y: number): Pane["rewards"][number] | undefined {
    const pane = this.pane;
    if (!pane || !inside(pane.rect, x, y)) return undefined;
    return pane.rewards.find((r) => inside({ ...r.box, y: r.box.y - this.scroll }, x, y));
  }

  /**
   * A reward's item tip while the pointer is over its well (W14): the bag's item tip, or an unplaced item's name, at
   * the tips' depth, right of the well, or left where it would leave the view.
   */
  private updateTip(x: number, y: number): void {
    const over = this.rewardAt(x, y);
    if (over?.item === this.tipped?.item) return;
    this.hideTip();
    if (!over) return;
    const { box, item } = over;
    const tip = item.tip ? buildItemTip(this.scene, item.tip) : buildNameTip(this.scene, item.name, item.quantity);
    const top = box.y - this.scroll;
    const rightOf = box.x + box.width + TIP_GAP;
    const tx = rightOf + tip.width <= viewport.width ? rightOf : box.x - TIP_GAP - tip.width;
    const ty = Math.max(4, Math.min(top, viewport.height - tip.height - 4));
    tip.container.setPosition(tx, ty).setDepth(TIP_DEPTH).setScrollFactor(0);
    this.tipped = { item, tip };
  }

  private hideTip(): void {
    this.tipped?.tip.container.destroy();
    this.tipped = undefined;
  }

  private text(x: number, y: number, words: string, look: TextLook): Text {
    return this.scene.add.text(x, y, words, textStyle(look));
  }

  /** The target at a point. */
  private hitAt(x: number, y: number): Hit | undefined {
    return this.hits.find((h) => inside(h.box, x, y));
  }

  /**
   * The × and the target under the pointer lit: a page turn's mark brightens and its hover sounds as the
   * pointer comes onto it; a notice is lit faintly, silently (the paper sounds only as it is chosen). A rebuild
   * under a resting pointer (a page turned, a refusal landing, the minute's redraw) lights the same target
   * again without its sound: it is no new coming.
   */
  private updateHover(): void {
    if (!this.shown) return;
    const { x, y } = this.pointer;
    const mark = this.closeMark;
    if (mark) {
      const lit = inside(mark.box, x, y);
      if (lit !== mark.lit) lightClose(mark.glyph, (mark.lit = lit));
    }
    this.updateTip(x, y);
    const hit = this.hitAt(x, y);
    if (hit === this.lit) return;
    this.lit?.label?.setColor(toCss(palette.interactable));
    this.lit?.notice?.hover(false);
    this.lit = hit;
    const key = hit && hitKey(hit);
    const fresh = key !== this.litKey;
    this.litKey = key;
    if (!hit) return;
    if (hit.notice) return hit.notice.hover(true);
    if (!hit.label) return;
    hit.label.setColor(toCss(palette.interactableBright));
    if (fresh) this.wiring.hovered();
  }

  private teardown(): void {
    this.hideTip();
    this.unwatchScale?.();
    this.unwatchScale = undefined;
    for (const p of this.parts) p.destroy();
    this.parts = [];
    // the masked Layer went first, so its mask's shape is never destroyed under it
    this.pane?.shape.destroy();
    this.pane = undefined;
    this.ground?.destroy();
    this.ground = undefined;
    this.closeMark = undefined;
    this.hits = [];
    this.lit = undefined;
    this.frame = undefined;
    this.drawnKey = "";
  }
}

// ---- the board and its notices (W7, W8, W11; owner 2026-12-12: old dark wood, real nails, parchment, a hand) ----

/**
 * The wooden board (W7): its old dark wood painted once per size and render scale (`noticeBoardArt.ts`, owner
 * 2026-12-12: real grain flowing round its knots, planks a shade apart with dark gaps between, weathered, chipped,
 * a knot hole and worm holes, a broken corner, hand-forged nails rusting into it), laid over `board`.
 */
export function drawBoard(scene: NoticeStage, board: Rect): Phaser.GameObjects.Image {
  const key = noticeArt(scene.textures).wood(board, viewport.renderScale);
  return scene.add.image(board.x, board.y, key).setOrigin(0, 0).setDisplaySize(Math.round(board.width), Math.round(board.height));
}

/** What a notice is drawn with: a scene's factory and its textures, the UI scene's or the gallery's. */
export type NoticeStage = {
  add: Pick<Phaser.GameObjects.GameObjectFactory, "graphics" | "text" | "container" | "image">;
  textures: NoticeTextures;
};

/** A notice drawn: its container, tilted about the paper's middle, and its faint light under the pointer. */
export interface DrawnNotice {
  container: Phaser.GameObjects.Container;
  /** Lit faintly under the pointer, or not; a chosen notice keeps its brass outline. */
  hover(on: boolean): void;
}

/** The pin's head, the wax seal's body and how far it stands in from the paper's corner. */
const PIN_R = 5;
const SEAL_R = 10;
const SEAL_IN = 22;
/** A done notice's fade. */
const DONE_ALPHA = 0.5;
/** A stamp's slant, in radians, and where it stands down the paper. */
const STAMP_SLANT = -0.22;
const STAMP_AT = 0.2;

/**
 * One notice (W7, W8, W11), centred on `at`, `size` its paper, tilted by its quest id. Its parchment (owner,
 * 2026-12-12: aged, mottled, foxed, burnt at its torn edges, wrinkled and creased, a corner curled up off the board,
 * its border ruled in its rarity's ink) painted once per quest and render scale (`noticeBoardTextures.ts`); in its
 * own hue, one brightness for every paper, so none reads dimmer than another, and never filled with a rarity colour.
 * Its words written on it by hand (the notice hand, `CANVAS_FONT.notice`): its name in its rarity's ink with a fine
 * dark edge, fitted to the paper, and its summary wrapped under it in brown-black ink, each line its own slight
 * wander and strength, the ink bled a hair into the paper and the paper's grain (its tooth) showing through it; a
 * blot of ink on some. Pinned by a domed tack whose head is its rarity's colour, a wax seal of that colour pressed
 * at its foot (W8). Its state on it: a Taken stamp, the ready glow and "?" in the quest marks' colour, or faded with a
 * Done stamp. `chosen` outlines it in brass (W13). The gallery's notices card draws with it too (W19).
 */
export function drawNotice(scene: NoticeStage, at: { x: number; y: number }, size: { width: number; height: number }, notice: Notice, chosen: boolean): DrawnNotice {
  const ink = palette.noticeBoard;
  const rarity = palette.rarity[notice.rarity];
  const w = Math.round(size.width);
  const h = Math.round(size.height);
  const left = -w / 2;
  const top = -h / 2;
  const light = scene.add.graphics();
  const glow = scene.add.graphics();

  // the ready glow round the paper, in the quest marks' colour (W11)
  if (notice.state === "ready")
    for (const [pad, width, alpha] of [
      [7, 6, 0.16],
      [4, 3, 0.32],
      [1.5, 1.5, 0.85],
    ]) {
      glow.lineStyle(width, palette.markerFunction, alpha);
      glow.strokeRect(left - pad, top - pad, w + 2 * pad, h + 2 * pad);
    }
  // the parchment, its shadow on the wood with it, and its words written on it by hand
  const art = noticeArt(scene.textures);
  const scale = viewport.renderScale;
  const paper = scene.add
    .image(left - PARCHMENT_PAD, top - PARCHMENT_PAD, art.paper(notice, { width: w, height: h }, scale))
    .setOrigin(0, 0)
    .setDisplaySize(w + 2 * PARCHMENT_PAD, h + 2 * PARCHMENT_PAD);
  const hand = CANVAS_FONT.notice;
  const writing = scene.add
    .image(left, top, art.words(notice, { width: w, height: h }, scale, hand, canvasFontLoaded(hand)))
    .setOrigin(0, 0)
    .setDisplaySize(w, h);
  // a blot of ink dropped on some, below the words
  const blot = scene.add.graphics();
  const rnd = seeded(noticeSeed(notice.id) ^ 0x626c6f74);
  if (rnd() < 0.6) inkBlot(blot, rnd, left + w * between(rnd, 0.18, 0.5), top + h * between(rnd, 0.78, 0.86));
  const words: Phaser.GameObjects.GameObject[] = [writing];
  if (notice.state === "taken") words.push(stamp(scene, "TAKEN", h * STAMP_AT));
  if (notice.state === "done") words.push(stamp(scene, "DONE", h * STAMP_AT));
  // what stands on the paper: the tack and the seal
  const pins = scene.add.graphics();
  const pin = noticePin({ width: w, height: h });
  tack(pins, left + pin.x, top + pin.y, rarity);
  seal(pins, rnd, left + w - SEAL_IN, top + h - SEAL_IN, rarity);

  const parts: Phaser.GameObjects.GameObject[] = [light, glow, paper, blot, ...words, pins];
  if (notice.state === "ready")
    parts.push(
      scene.add
        .text(left + w - 16, top + 18, "?", {
          fontFamily: CANVAS_FONT.body,
          fontSize: "24px",
          fontStyle: "bold",
          color: toCss(palette.markerFunction),
          stroke: toCss(ink.ink),
          strokeThickness: 4,
        })
        .setOrigin(0.5, 0.5),
    );
  const container = scene.add.container(at.x, at.y, parts).setAngle(notice.tilt);
  if (notice.state === "done") container.setAlpha(DONE_ALPHA);
  // the chosen notice outlined in brass, a bright line on a darker band, clear of the paper; the one under the
  // pointer a faint line; no other notice is dimmed for it (owner, 2026-12-12)
  const lightUp = (hover: boolean) => {
    light.clear();
    if (chosen) {
      light.lineStyle(5, palette.frame, 0.75);
      light.strokeRect(left - 6, top - 6, w + 12, h + 12);
      light.lineStyle(2, palette.frameBright, 1);
      light.strokeRect(left - 6, top - 6, w + 12, h + 12);
      return;
    }
    if (!hover) return;
    light.lineStyle(1.5, palette.frameBright, 0.45);
    light.strokeRect(left - 4, top - 4, w + 8, h + 8);
  };
  lightUp(false);
  return { container, hover: lightUp };
}

/** A blot of the summary's ink: a drop, its spatter round it, and the wash it soaked into the paper. */
function inkBlot(g: Phaser.GameObjects.Graphics, rnd: () => number, x: number, y: number): void {
  const ink = palette.noticeBoard.inkFaded;
  const r = between(rnd, 1.4, 2.4);
  g.fillStyle(ink, 0.12);
  g.fillCircle(x + 0.4, y + 0.3, r * 2);
  g.fillStyle(ink, 0.62);
  g.fillCircle(x, y, r);
  g.fillCircle(x + between(rnd, -1, 1) * r * 0.6, y + between(rnd, -1, 1) * r * 0.5, r * 0.7);
  for (let k = 0, n = 3 + Math.floor(rnd() * 3); k < n; k++) {
    const turn = rnd() * Math.PI * 2;
    const far = between(rnd, 1.6, 3.6) * r;
    g.fillCircle(x + Math.cos(turn) * far, y + Math.sin(turn) * far, between(rnd, 0.35, 0.8));
  }
}

/**
 * A domed tack pushed through the paper (W8: its head in its rarity's colour): its soft shadow cast down and right,
 * its rim dark, its dome lit toward the top left, a glint, the light thrown back along its lower edge.
 */
function tack(g: Phaser.GameObjects.Graphics, x: number, y: number, rarity: number): void {
  const ink = palette.noticeBoard;
  for (const [dx, dy, grow, alpha] of [
    [2.6, 3.2, 1.4, 0.12],
    [2.1, 2.6, 0.6, 0.18],
    [1.6, 2, -0.4, 0.28],
  ]) {
    g.fillStyle(ink.shadow, alpha);
    g.fillCircle(x + dx, y + dy, PIN_R + grow);
  }
  g.fillStyle(shade(rarity, 0.55), 1);
  g.fillCircle(x, y, PIN_R);
  g.fillStyle(rarity, 1);
  g.fillCircle(x - 0.35, y - 0.35, PIN_R - 0.8);
  g.fillStyle(mix(rarity, ink.paperLit, 0.35), 0.85);
  g.fillCircle(x - 1.1, y - 1.1, PIN_R * 0.56);
  g.fillStyle(mix(rarity, ink.paperLit, 0.75), 0.85);
  g.fillCircle(x - 1.7, y - 1.8, PIN_R * 0.26);
  g.fillStyle(ink.paperLit, 0.95);
  g.fillCircle(x - 1.9, y - 2.1, 0.75);
  g.lineStyle(0.8, mix(rarity, ink.paperLit, 0.3), 0.55);
  g.beginPath();
  g.arc(x, y, PIN_R - 1, 0.1 * Math.PI, 0.62 * Math.PI);
  g.strokePath();
}

/**
 * A wax seal of its rarity's colour pressed at the paper's foot (W8): its shadow, the wax spread unevenly with its
 * drips, dark at its edges, the die's ring and cross pressed into it, lit at their lower lips, a sheen on the wax.
 */
function seal(g: Phaser.GameObjects.Graphics, rnd: () => number, x: number, y: number, rarity: number): void {
  const ink = palette.noticeBoard;
  const drips = Array.from({ length: 3 + Math.floor(rnd() * 2) }, () => {
    const turn = rnd() * Math.PI * 2;
    const far = between(rnd, 0.82, 1.02) * SEAL_R;
    return { x: x + Math.cos(turn) * far, y: y + Math.sin(turn) * far, r: between(rnd, 2, 3.4) };
  });
  g.fillStyle(ink.shadow, 0.28);
  g.fillCircle(x + 1.6, y + 2, SEAL_R + 0.8);
  g.fillStyle(shade(rarity, 0.4), 1);
  g.fillCircle(x, y, SEAL_R + 0.6);
  for (const d of drips) g.fillCircle(d.x, d.y, d.r + 0.6);
  g.fillStyle(rarity, 1);
  g.fillCircle(x - 0.5, y - 0.5, SEAL_R - 0.6);
  for (const d of drips) g.fillCircle(d.x - 0.4, d.y - 0.4, d.r - 0.2);
  // the die pressed in: the sunken ring and cross in shade, their lower lips lit
  g.lineStyle(1.5, shade(rarity, 0.45), 0.9);
  g.strokeCircle(x, y, SEAL_R - 3.8);
  g.lineBetween(x - 3, y, x + 3, y);
  g.lineBetween(x, y - 3, x, y + 3);
  g.lineStyle(0.8, mix(rarity, ink.paperLit, 0.4), 0.7);
  g.beginPath();
  g.arc(x, y, SEAL_R - 2.9, 0.05 * Math.PI, 0.7 * Math.PI);
  g.strokePath();
  g.fillStyle(mix(rarity, ink.paperLit, 0.45), 0.5);
  g.fillCircle(x - 3.8, y - 4, 2.2);
}

/** A stamp across a notice (W11): its word in the stamps' dried red ink in a ruled box, slanted, `y` down from the middle. */
function stamp(scene: NoticeStage, word: string, y: number): Phaser.GameObjects.Container {
  const ink = palette.noticeBoard.stamp;
  const label = scene.add
    .text(0, 0, word, { fontFamily: CANVAS_FONT.body, fontSize: "16px", fontStyle: "bold", color: toCss(ink), letterSpacing: 3 })
    .setOrigin(0.5, 0.5);
  const box = scene.add.graphics();
  box.lineStyle(2, ink, 0.85);
  box.strokeRect(-label.width / 2 - 8, -label.height / 2 - 3, label.width + 16, label.height + 6);
  return scene.add.container(0, y, [box, label]).setRotation(STAMP_SLANT).setAlpha(0.9);
}

interface TextLook {
  px: number;
  ink: number;
  italic?: boolean;
  bold?: boolean;
  wrap?: number;
  spacing?: number;
}

function textStyle(look: TextLook): Phaser.Types.GameObjects.Text.TextStyle {
  const style = [look.bold ? "bold" : "", look.italic ? "italic" : ""].filter(Boolean).join(" ");
  return {
    fontFamily: CANVAS_FONT.body,
    fontSize: `${look.px}px`,
    color: toCss(look.ink),
    fontStyle: style || undefined,
    ...(look.spacing ? { letterSpacing: look.spacing } : {}),
    wordWrap: look.wrap ? { width: look.wrap, useAdvancedWrap: true } : undefined,
  };
}

/** A target's identity across rebuilds: what it is and what it stands for, never the objects drawn for it. */
function hitKey(hit: Hit): string {
  return [hit.kind, hit.tab ?? "", hit.questId ?? "", hit.command ?? ""].join("|");
}

function inside(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
}

/**
 * The board's art painted ahead on `scene` (the UI scene): the wood at the window's board and each notice wanted at
 * its paper, at the render scale now, a few ms each frame `work` is called (`noticeBoardTextures.ts`).
 */
export function noticeBoardWarmer(scene: Pick<Phaser.Scene, "textures">): NoticeWarmer {
  // the scene's textures are read as the work comes, not as the scene is made
  const art = () => noticeArt(scene.textures);
  return {
    want(notices) {
      const frame = noticeBoardFrame(viewport);
      art().warm(frame.board, paperIn(frame.cells[0]), notices, viewport.renderScale);
    },
    work() {
      if (art().pending()) art().work();
    },
  };
}

/** The notice board window on `scene` (the UI scene), as `uiSceneNoticeBoard.ts` keeps it. */
export function mountNoticeBoard(scene: Phaser.Scene, art: () => ArtLibrary, wiring: NoticeBoardWiring): NoticeBoardPiece {
  return new NoticeBoardPanel(scene, art, wiring);
}
