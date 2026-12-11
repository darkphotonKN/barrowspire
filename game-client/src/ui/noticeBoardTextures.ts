/**
 * The notice board's painted textures (FS-S7HGK §Change: The notice board window, W7, W8; owner 2026-12-12): the
 * board's wood and each notice's parchment, painted by `noticeBoardArt.ts`, and each notice's words, written by
 * hand into a texture of their own (`noticeHand.ts`) and worn into the paper (`wearInk`): canvas textures at the
 * render scale, once per size and scale and kept (a quest's paper and words are the same on every redraw, W7), so
 * a redraw of the window paints nothing. The words are one texture a notice, not a Phaser Text a line: many small
 * overlapping Texts lost patches of their ink on Chrome's software WebGL (SwiftShader) beside the painted papers.
 *
 * Painting is a few hundred ms at render scale 2 the first time, so it is spread over frames before it is needed:
 * while the player is in the town with the window shut, the UI scene hands the board's notices (both tabs) to
 * `warm`, and each frame `work` paints a few ms of what is missing. What the window needs and is not yet painted
 * is finished at once as it is drawn (`wood`, `paper`). Textures of another size or render scale than the one now
 * asked for are let go as the new ones land, so a resize or a change of screen never piles them up.
 */

import type Phaser from "phaser";
import { palette, toCss } from "@/utils/canvasPalette";
import { parchmentSteps, wearInk, woodSteps, type Painted, type ParchmentSpec } from "./noticeBoardArt";
import { noticeSeed, type Notice } from "./noticeBoardModel";
import { handFont, handLines, writeHand, type HandContext } from "./noticeHand";

/** What of the scene's texture manager the art reaches. */
export type NoticeTextures = Pick<Phaser.Textures.TextureManager, "exists" | "createCanvas" | "getTextureKeys" | "remove">;

type Size = { width: number; height: number };

/** The board's wear is the same on every redraw: its seed, mixed with its size. */
const BOARD_SEED = 1802461554;

/** Where a notice's pin stands on its paper, paper-local: at the middle of its top. */
export const noticePin = (size: Size) => ({ x: size.width / 2, y: 9 });

/** Where a notice's words stand on its paper, paper-local: its name and its summary under it, clear of its border. */
export const noticeWords = (size: Size) => ({ x: 10, y: 14, width: size.width - 20, height: Math.round(size.height * 0.68) - 14 });

const sizeTag = (size: Size, scale: number) => `${Math.round(size.width)}x${Math.round(size.height)}@${scale}`;

/** The wood's key at `size` and `scale`. */
export const woodKey = (size: Size, scale: number) => `notice-wood:${sizeTag(size, scale)}`;

/** A notice's parchment's key: by its quest id and what it is painted in, at `size` and `scale`. */
export const paperKey = (notice: Pick<Notice, "id" | "rarity" | "paper">, size: Size, scale: number) =>
  `notice-paper:${notice.id}:${notice.rarity}:${notice.paper}:${sizeTag(size, scale)}`;

/** A notice's words' key: by its quest id and its rarity's ink, at `size` and `scale`, and whether the hand had come (`~` while it had not). */
export const wordsKey = (notice: Pick<Notice, "id" | "rarity">, size: Size, scale: number, handReady: boolean) =>
  `notice-words:${notice.id}:${notice.rarity}:${sizeTag(size, scale)}${handReady ? "" : "~"}`;

/** A notice as its words are written: its quest's id, rarity, name and summary. */
export type WrittenNotice = Pick<Notice, "id" | "rarity" | "name" | "summary">;

/** The parchment a notice is painted on (W7): its hue, its border in its rarity's ink (W8), seeded by its quest id. */
export function parchmentOf(notice: Pick<Notice, "id" | "rarity" | "paper">, size: Size, scale: number): ParchmentSpec & { inks: Parameters<typeof parchmentSteps>[1] } {
  const nb = palette.noticeBoard;
  const tone = { pale: nb.paperPale, warm: nb.paperWarm, ashen: nb.paperAshen }[notice.paper];
  return {
    width: Math.round(size.width),
    height: Math.round(size.height),
    scale,
    seed: noticeSeed(notice.id),
    words: noticeWords(size),
    pin: noticePin(size),
    inks: { tone, stain: nb.paperStain, burn: nb.paperBurn, lit: nb.paperLit, shadow: nb.shadow, border: palette.rarity[notice.rarity] },
  };
}

interface Job {
  keys: string[];
  steps: Generator<void, Painted[], void>;
}

/** The clock the work's budget is kept by, in ms. */
const clock = () => (typeof performance === "undefined" ? Date.now() : performance.now());

/** The most `work` paints in one frame, in ms. */
export const WARM_BUDGET_MS = 3;

/** The board's art on one game's textures. */
export class NoticeArt {
  private readonly jobs = new Map<string, Job>();

  constructor(private readonly textures: NoticeTextures) {}

  /** The wood's texture at `size` and `scale`: painted now if it is not yet. */
  wood(size: Size, scale: number): string {
    const key = woodKey(size, scale);
    this.finish(this.job([key], () => wrap(woodSteps({ width: Math.round(size.width), height: Math.round(size.height) }, scale, woodSeed(size), palette.noticeBoard))));
    return key;
  }

  /** A notice's parchment texture at `size` and `scale`: painted now if it is not yet. */
  paper(notice: Pick<Notice, "id" | "rarity" | "paper">, size: Size, scale: number): string {
    const key = paperKey(notice, size, scale);
    this.finish(this.job([key], () => parchment(notice, size, scale)));
    return key;
  }

  /**
   * A notice's words texture, the paper's own size at `scale`: written now in the hand `family` if not yet (a few
   * ms), worn into the paper (`wearInk`). `handReady` says whether the hand had come; written again once it has.
   */
  words(notice: WrittenNotice, size: Size, scale: number, family: string, handReady: boolean): string {
    const key = wordsKey(notice, size, scale, handReady);
    if (this.textures.exists(key)) return key;
    const width = Math.round(size.width);
    const px = { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(Math.round(size.height) * scale)) };
    this.prune(key);
    const texture = this.textures.createCanvas(key, px.width, px.height);
    if (!texture) return key;
    const ctx = texture.getContext();
    const nb = palette.noticeBoard;
    const measure = (words: string, size: number) => {
      ctx.font = handFont(size, family);
      return ctx.measureText(words).width;
    };
    const seed = noticeSeed(notice.id);
    const lines = handLines(notice, width, { name: palette.rarity[notice.rarity], edge: nb.ink, summary: nb.inkFaded }, measure, seed);
    writeHand(ctx as HandContext, lines, width, scale, family, toCss);
    const image = ctx.getImageData(0, 0, px.width, px.height);
    wearInk({ width: px.width, height: px.height, data: image.data }, scale, seed);
    ctx.putImageData(image, 0, 0);
    texture.refresh();
    return key;
  }

  /** Queues what is not yet painted of the board at `board` and these notices at `paper`, at `scale`, for `work`. */
  warm(board: Size, paper: Size, notices: readonly Pick<Notice, "id" | "rarity" | "paper">[], scale: number): void {
    this.job([woodKey(board, scale)], () => wrap(woodSteps({ width: Math.round(board.width), height: Math.round(board.height) }, scale, woodSeed(board), palette.noticeBoard)));
    for (const notice of notices) this.job([paperKey(notice, paper, scale)], () => parchment(notice, paper, scale));
  }

  /** Whether anything queued is still to paint. */
  pending(): boolean {
    return this.jobs.size > 0;
  }

  /** Paints what is queued for at most `budget` ms (a step past it at most); whether anything is left. */
  work(budget = WARM_BUDGET_MS, now: () => number = clock): boolean {
    const until = now() + budget;
    for (const job of this.jobs.values()) {
      for (;;) {
        const step = job.steps.next();
        if (step.done) {
          this.land(job, step.value);
          break;
        }
        if (now() >= until) return true;
      }
    }
    return this.jobs.size > 0;
  }

  /** The job painting `keys`: the one queued, or a new one, or none if they are painted already. */
  private job(keys: string[], make: () => Generator<void, Painted[], void>): Job | undefined {
    if (keys.every((k) => this.textures.exists(k))) return undefined;
    let job = this.jobs.get(keys[0]);
    if (!job) this.jobs.set(keys[0], (job = { keys, steps: make() }));
    return job;
  }

  private finish(job: Job | undefined): void {
    if (!job) return;
    for (;;) {
      const step = job.steps.next();
      if (step.done) return this.land(job, step.value);
    }
  }

  /** Lets go of every texture of `key`'s kind at another size, scale or hand than `key`'s. */
  private prune(key: string): void {
    const kind = key.slice(0, key.indexOf(":") + 1);
    const tag = key.slice(key.lastIndexOf(":"));
    for (const old of this.textures.getTextureKeys()) if (old.startsWith(kind) && !old.endsWith(tag)) this.textures.remove(old);
  }

  /** A job's paintings laid into their textures; any of their kind at another size or scale let go. */
  private land(job: Job, painted: Painted[]): void {
    this.jobs.delete(job.keys[0]);
    job.keys.forEach((key, n) => {
      this.prune(key);
      if (this.textures.exists(key)) return;
      const { width, height, data } = painted[n];
      const texture = this.textures.createCanvas(key, width, height);
      if (!texture) return;
      const ctx = texture.getContext();
      const image = ctx.createImageData(width, height);
      image.data.set(data);
      ctx.putImageData(image, 0, 0);
      texture.refresh();
    });
  }
}

const woodSeed = (size: Size) => (BOARD_SEED ^ Math.imul(Math.round(size.width), 73856093) ^ Math.imul(Math.round(size.height), 19349663)) >>> 0;

function* wrap(steps: Generator<void, Painted, void>): Generator<void, Painted[], void> {
  return [yield* steps];
}

function* parchment(notice: Pick<Notice, "id" | "rarity" | "paper">, size: Size, scale: number): Generator<void, Painted[], void> {
  const { inks, ...spec } = parchmentOf(notice, size, scale);
  return [yield* parchmentSteps(spec, inks)];
}

const arts = new WeakMap<object, NoticeArt>();

/** The board's art on `textures` (one game's): made the first time it is asked for. */
export function noticeArt(textures: NoticeTextures): NoticeArt {
  let art = arts.get(textures);
  if (!art) arts.set(textures, (art = new NoticeArt(textures)));
  return art;
}
