#!/usr/bin/env node
// The build-time bake (ADR-0020 §5, FS-2325V §B): renders the 3D models in tools/bake/page/
// through the isometric camera and writes public/art/<group>-<n>.png atlases + manifest.json.
//
//   npm run bake              bake and write public/art/, plus the review contact sheets of
//                             the cast and the tower interior in tools/bake/review/ (gitignored; lib/contact.mjs)
//                             and the building exteriors laid as a mock building (lib/building.mjs),
//                             and each baked spec look beside its class with its dark-room strip
//                             (FS-1J1CB R12) and its outline strip (FS-1J1CB §Change: Looks v2 R70)
//   npm run bake -- --check   bake, write nothing, exit 1 if the output would change
//   BAKE_GROUPS=fen,hut npm run bake
//                             bake those atlas groups alone, write their pages and merge them into
//                             manifest.json; every other page and entry stays byte for byte (lib/groups.mjs)
//
// Characters and creatures (FS-2325V §E, ADR-0021) are authored in page/characters/: one
// skinned rig, hand-keyed clips, baked in the 8 facings of page/facing.js, whose order the
// manifest records as `facings`.
//
// A catalogue entry with `trim: true` (today the four classes, FS-HF0WW, FS-3V7GC) has each frame cut
// to the box that holds its pixels before packing (lib/trim.mjs); the manifest marks the sheet
// `trimmed` and records each frame's cut, which the client puts back where it was.
//
// A layered player figure (FS-4X983 §B, ADR-0105; cast.js `layeredRows`) is baked as a body sheet
// and its head layers, each from the whole figure's frame box with the other held out
// (page/characters/layers.js), and each with a recolour mask: one byte a pixel, packed onto a
// one-channel twin of every page the layer sits on (`<page>_mask.png`), at its colour frame's spot
// and cut, so the client's shader reads both at one UV. The manifest marks the layers and records
// what a mask byte means (`masks`, src/render/art/manifest.ts `MASK_ENCODING`).
//
// The bake streams (FS-4X983 R45, Kranti's "Shrink, then bake"): sheets are baked in several
// browsers at once (BAKE_WORKERS, default 3: each SwiftShader GPU process keeps four or five cores busy), each frame of a layered sheet becomes a Buffer on
// arrival, cut to its trim and deduped by hash (lib/stream.mjs), and each atlas group is packed,
// encoded and its pixels let go the moment its last sheet is in. Which browser bakes a sheet is a
// fixed function of the catalogue (`assign`: every sheet that is not a layered figure's on the
// first, in catalogue order as one page baked them before; each layered family whole on one), so
// a --check bakes exactly what the bake did. A head layer's page is quantized to 256 colours
// (lib/quantize.mjs) and written as an indexed PNG. Before anything is written, the size of
// public/art is projected (du's 4 KiB blocks); past ART_CAP_MIB (Kranti's E5 call, ~300 MiB, raised
// to 400 MiB by the owner on 2026-12-06 for the zones' art) the bake
// stops and writes nothing.
//
// Determinism. A re-bake with unchanged inputs must produce no git diff (FS-2325V §B.3):
//  - all randomness is seeded (page/noise.js); nothing calls Math.random();
//  - WebGL runs on SwiftShader (software), never the GPU, whose output varies by driver; the
//    bake refuses to run on anything else;
//  - frames are box-filtered and PNGs encoded here, with no metadata chunks (lib/png.mjs);
//  - each atlas records the sha256 of its raw pixels, and an atlas whose PNG on disk already
//    holds those pixels keeps it, so a different zlib build cannot churn files either. The PNG
//    itself is read back, not the old manifest's hash: a merge can pair one branch's manifest
//    with another's atlases, and trusting the hash would leave those atlases stale.
// Pixels can still differ across Chrome versions (SwiftShader changes); re-bake and review.
//
// Browser: the installed Google Chrome (playwright-core `channel: "chrome"`), else a Playwright
// Chromium if one is installed (`npx playwright-core install chromium`). BAKE_BROWSER=<path>
// overrides both.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { decodePng, encodeIndexedPng, encodePng } from "./lib/png.mjs";
import { quantize } from "./lib/quantize.mjs";
import { meanColour } from "./lib/mean.mjs";
import { crownHeight } from "./lib/crown.mjs";
import { SIDE_ON, bodyLength } from "./lib/length.mjs";
import { packAtlases } from "./lib/pack.mjs";
import { downscale } from "./lib/downscale.mjs";
import { cropFrame, trimGrid, trimRect } from "./lib/trim.mjs";
import { borrowedHeads, compactSheet, framePixels, isCompact, maskPixels } from "./lib/stream.mjs";
import { startServer } from "./lib/server.mjs";
import { CLIENT_ROOT, loadLighting, loadManifestValidator, loadRaceAppearance, loadTheme } from "./lib/source.mjs";
import { WARE_ICONS, labelTexts, lineupSets, lookSets, outlineTexts, recolour, writeReview } from "./lib/contact.mjs";
import { layeredReviewTexts, writeLayeredReview } from "./lib/layeredReview.mjs";
import { darkRoom, darkestGround, framesLuminance } from "./lib/darkRoom.mjs";
import { composite, holdToWhole } from "./lib/layers.mjs";
import { buildingReviewTexts, writeBuildingReview } from "./lib/building.mjs";
import { groupRows, mergeManifest, parseGroups } from "./lib/groups.mjs";

const OUT_DIR = join(CLIENT_ROOT, "public", "art");
const MANIFEST = join(OUT_DIR, "manifest.json");
/**
 * BAKE_ONLY=<regex>: a trial bake of the matching sheets alone (a new build's first look): writes
 * nothing, and judges no drift and no dark-room floor.
 */
const ONLY = process.env.BAKE_ONLY ? new RegExp(process.env.BAKE_ONLY) : null;
/**
 * BAKE_GROUPS=<group>,<group>: a group-scoped bake (lib/groups.mjs): the named atlas groups alone are
 * baked, their pages written and their sheets and pages merged into the manifest.json on disk; every
 * other page and manifest entry is left as it stands. With --check it writes nothing and exits 1 if
 * those groups' output would change. It judges no dark-room floor (the class backs are not baked)
 * and writes no layered review; a layered figure's group bakes with the whole catalogue only.
 */
const GROUPS = parseGroups(process.env.BAKE_GROUPS);
if (GROUPS && ONLY) throw new Error("bake: BAKE_ONLY and BAKE_GROUPS are two different bakes: set one");
const CHECK = process.argv.includes("--check") || Boolean(ONLY);
/** Only the layered review, from the atlases on disk: no bake (a quick re-read after one). */
const REVIEW_ONLY = process.argv.includes("--layered-review");
const GL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
/** How many browsers bake at once. */
const WORKERS = Math.max(1, Number(process.env.BAKE_WORKERS ?? 3));
/** The most public/art may take, in MiB as du measures it (4 KiB blocks): Kranti's E5 call. */
const ART_CAP_MIB = 400;
/** What one non-layered sheet weighs against a layered one when the families are dealt out. */
const SOLO_LOAD = 0.22;

async function launch() {
  const attempts = process.env.BAKE_BROWSER
    ? [{ executablePath: process.env.BAKE_BROWSER }]
    : [{ channel: "chrome" }, {}];
  const failures = [];
  for (const opts of attempts) {
    try {
      return await chromium.launch({ ...opts, headless: true, args: GL_ARGS });
    } catch (err) {
      failures.push(err.message.split("\n")[0]);
    }
  }
  throw new Error(
    `bake: no browser. Install Google Chrome, or run \`npx playwright-core install chromium\`, or set BAKE_BROWSER.\n  ${failures.join("\n  ")}`,
  );
}

/**
 * What the review contact sheets show: the cast, then the tower interior (FS-8RBQY §D.7), then the
 * Spire's facade (FS-0XMCP §R15), then the Forlorn Forest's trees and dressing (FS-3QHQZ §C R30),
 * then the Forlorn Fen's kit (FS-T1V3G §C R28), then the town buildings' furniture and fittings (FS-B0H2D §G R30), then the building exteriors
 * (FS-9PN7X §F.1), then the enlarged Inn's great hall and taproom, then the chapel and its graveyard
 * (FS-R4MYX §H R36), then the sealed floor's props (FS-5FZ4J §K R57), then the Greywold Barrens' props
 * and Castle Varnhold's pieces (FS-94CK3 §J R52, R55–R57), then the wild edge's new pieces (FS-J08ZC
 * §E R29), then Ain Veshan's props (FS-R1SG7 §J R41) and its adobe hut kit (§J R42), then the icons of the
 * wandering merchant's wares (FS-9JV5K §G R26; he is in the cast, in eight facings).
 */
const reviewSheets = (sheets) => [
  // a layered figure's sheets are reviewed composited (lib/layeredReview.mjs), not alone
  ...sheets.filter((x) => x.directions === 8 && !x.layer),
  ...sheets.filter((x) => x.group === "tower"),
  ...sheets.filter((x) => x.group === "spire"),
  ...sheets.filter((x) => x.group === "forest"),
  ...sheets.filter((x) => x.group === "fen"),
  ...sheets.filter((x) => x.group === "interior"),
  // a field hut's kit (FS-6J5F3 §C R23)
  ...sheets.filter((x) => x.group === "hut"),
  ...sheets.filter((x) => x.group === "building"),
  ...sheets.filter((x) => x.group === "hall"),
  ...sheets.filter((x) => x.group === "chapel"),
  ...sheets.filter((x) => x.group === "sealed"),
  // the Ashmar Sands' desert kit and the tombs' kit (FS-RSRDG §F R39, R40)
  ...sheets.filter((x) => x.group === "desert"),
  ...sheets.filter((x) => x.group === "tomb_kit"),
  // FS-94CK3: the Greywold Barrens' props and Castle Varnhold's exterior and dressing (the
  // Gatewarden and the knights, in eight facings, are in the cast above)
  ...sheets.filter((x) => ["barrens_kit", "castle_exterior", "castle"].includes(x.group) && x.directions !== 8),
  // FS-J08ZC §E R29: the wild edge's new pieces, every `wilds_*` group
  ...sheets.filter((x) => x.group.startsWith("wilds_")),
  // FS-R1SG7 §J R41: Ain Veshan's props, the fountain's `flow` laid out frame by frame
  ...sheets.filter((x) => x.group === "veshan"),
  // FS-R1SG7 §J R42: Ain Veshan's adobe hut kit
  ...sheets.filter((x) => x.group === "adobe"),
  ...sheets.filter((x) => WARE_ICONS.includes(x.name)),
];

/**
 * Which browser bakes each sheet: a fixed function of the catalogue, so a --check bakes as the bake
 * did. Every sheet that is no layered figure's goes to the first, in catalogue order; each layered
 * family (cast.js `layeredRows`: its bodies, heads and R41 proof) goes whole to the browser with
 * the least work dealt so far, in catalogue order, ties to the lowest. Returns a list of sheet
 * names per browser, each in catalogue order.
 */
export function assign(sheets, workers) {
  const lists = Array.from({ length: workers }, () => []);
  const load = new Array(workers).fill(0);
  const families = new Map();
  for (const s of sheets) {
    if (!s.layers) {
      lists[0].push(s.name);
      load[0] += SOLO_LOAD;
    } else (families.get(s.layers.family) ?? families.set(s.layers.family, []).get(s.layers.family)).push(s.name);
  }
  for (const names of families.values()) {
    let w = 0;
    for (let k = 1; k < workers; k++) if (load[k] < load[w]) w = k;
    lists[w].push(...names);
    load[w] += names.length;
  }
  return lists;
}

/** A browser on the bake page, its WebGL proved SwiftShader. */
async function openWorker(server) {
  const browser = await launch();
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(server.url);
  await page.waitForFunction(() => window.bakeReady === true, null, { timeout: 30000 }).catch(() => {
    throw new Error(`bake: page failed to start\n  ${errors.join("\n  ")}`);
  });
  const init = await page.evaluate(() => window.bakeInit());
  if (!/swiftshader/i.test(init.renderer))
    throw new Error(`bake: WebGL is on "${init.renderer}", not SwiftShader; output would not be deterministic`);
  return { browser, page, errors, init };
}

/**
 * The bake's heap, sampled after each sheet. Logged, so each slice can record it.
 */
const HEAP = {
  peak: 0,
  rss: 0,
  sample() {
    const m = process.memoryUsage();
    this.peak = Math.max(this.peak, m.heapUsed);
    this.rss = Math.max(this.rss, m.rss);
  },
};

/**
 * Bakes every sheet, streaming: `start(init)` sees the catalogue first, then `onSheet(sheet)` takes
 * each sheet as it arrives (from any browser). Then `finish(page, init)` runs with the first browser still up (the review's labels), and its result is
 * returned.
 */
async function bakeAll(onSheet, finish, start) {
  const server = await startServer();
  const workers = [];
  try {
    workers.push(await openWorker(server));
    const { init } = workers[0];
    if (ONLY) init.sheets = init.sheets.filter((s) => ONLY.test(s.name));
    if (GROUPS) init.sheets = groupRows(init.sheets, GROUPS);
    start(init);
    console.log(`bake: ${workers[0].browser.version()} · ${init.renderer} · ${WORKERS} browsers`);
    const lists = assign(init.sheets, WORKERS);
    for (let k = 1; k < WORKERS; k++) workers.push(await openWorker(server));
    await Promise.all(
      workers.map(async (w, k) => {
        for (const name of lists[k]) {
          const t0 = Date.now();
          const sheet = await w.page.evaluate((n) => window.bakeSheet(n), name);
          const frames = Object.values(sheet.animations).reduce((n, a) => n + a.frames.flat().length, 0);
          console.log(`  [${k}] ${name.padEnd(44)} ${String(frames).padStart(3)} × ${sheet.frameWidth}×${sheet.frameHeight}  ${Date.now() - t0}ms`);
          onSheet(sheet);
          HEAP.sample();
        }
        if (w.errors.length) throw new Error(`bake: page errors\n  ${w.errors.join("\n  ")}`);
      }),
    );
    return await finish(workers[0].page, init);
  } finally {
    for (const w of workers) await w.browser.close();
    server.close();
  }
}

/** Every frame of a sheet in manifest order: animation, then direction, then frame. */
const frameList = (s) => Object.values(s.animations).flatMap((a) => a.frames.flat());

/**
 * Packs one atlas group's sheets into pages and builds each page's RGBA (a head page quantized to
 * 256 colours, FS-4X983 R45), each mask twin's one byte a pixel, and the group's manifest sheets.
 * `maskEncoding` is the client's (src/render/art/manifest.ts `MASK_ENCODING`). A layered sheet's
 * frames are compact records (lib/stream.mjs); every other sheet's are base64, cut here.
 */
function assemble({ facings, sheets }) {
  // A trimmed sheet's frames (FS-HF0WW, lib/trim.mjs), each cut to its pixels on its trim grid
  // (whole screen px; two at 1.5, ADR-0076), by sheet and then by the frame's pixels as baked. The atlas holds the cut and the
  // manifest says where it sits in the frame; the measures (crown, length, mean) still read the
  // whole frames. A compact sheet's frames are cut already.
  const cuts = new Map();
  for (const s of sheets.filter((x) => x.trim && !isCompact(x))) {
    const own = new Map();
    for (const b64 of frameList(s)) {
      if (own.has(b64)) continue;
      const px = Buffer.from(b64, "base64");
      const rect = trimRect(px, s.frameWidth, s.frameHeight, { grid: trimGrid(s.scale ?? 1) });
      own.set(b64, { rect, px: cropFrame(px, s.frameWidth, rect), empty: !px.some((v) => v !== 0) });
    }
    cuts.set(s.name, own);
  }
  const cutOf = (s, f) => (isCompact(s) ? f : cuts.get(s.name)?.get(f));
  const pages = packAtlases(
    sheets.map((s) => ({
      name: s.name,
      group: s.group,
      frameWidth: s.frameWidth,
      frameHeight: s.frameHeight,
      frameCount: frameList(s).length,
      animations: Object.entries(s.animations).map(([name, a]) => ({ name, frameCount: a.frames.flat().length })),
      ...(s.trim ? { frames: frameList(s).map((f) => ({ w: cutOf(s, f).rect.w, h: cutOf(s, f).rect.h })) } : {}),
      ...(s.appendPage ? { appendPage: s.appendPage } : {}),
    })),
  );
  const byName = new Map(sheets.map((s) => [s.name, s]));
  const atlasOf = {};
  const partsOf = {};
  const images = {};
  const maskImages = {};
  const indexed = {};
  const atlases = {};
  const blit = (rgba, width, s, frames, spots) =>
    frames.forEach((f, i) => {
      const cut = cutOf(s, f);
      const px = cut ? cut.px : Buffer.from(f, "base64");
      const w = cut ? cut.rect.w : s.frameWidth;
      const h = cut ? cut.rect.h : s.frameHeight;
      const { x, y } = spots[i];
      for (let row = 0; row < h; row++) px.copy(rgba, ((y + row) * width + x) * 4, row * w * 4, (row + 1) * w * 4);
    });
  // a layered sheet's mask frames (FS-4X983 R9, one byte a pixel, cut by its colour frame's cut)
  // onto its page's mask twin, each at its colour frame's spot, so one UV reads both
  const blitMask = (grey, width, frames, spots) =>
    frames.forEach((f, i) => {
      const { x, y } = spots[i];
      for (let row = 0; row < f.rect.h; row++) f.mask.copy(grey, (y + row) * width + x, row * f.rect.w, (row + 1) * f.rect.w);
    });
  const placed = (s, f, spot) => (s.trim ? { ...spot, trim: cutOf(s, f).rect, ...(s.layer && cutOf(s, f).empty ? { empty: true } : {}) } : spot);
  for (const p of pages) {
    const rgba = Buffer.alloc(p.width * p.height * 4);
    const on = [...Object.keys(p.placements), ...Object.keys(p.parts)].map((n) => byName.get(n));
    // the page's mask twin, when a layered sheet is on it (FS-4X983 R9): one byte a pixel
    const masked = on.some((s) => s.layer);
    if (masked && !on.every((s) => s.layer)) throw new Error(`bake: page ${p.key} mixes layered and other sheets`);
    // a head page holds head layers only (lib/pack.mjs tiers), and is quantized (R45)
    const headPage = on.every((s) => s.layer === "head");
    if (!headPage && on.some((s) => s.layer === "head")) throw new Error(`bake: page ${p.key} mixes head layers and other sheets`);
    const grey = masked ? Buffer.alloc(p.width * p.height) : null;
    for (const [name, spots] of Object.entries(p.placements)) {
      atlasOf[name] = { key: p.key, spots };
      const s = byName.get(name);
      blit(rgba, p.width, s, frameList(s), spots);
      if (s.layer) blitMask(grey, p.width, frameList(s), spots);
    }
    for (const [name, parts] of Object.entries(p.parts))
      for (const [anim, spots] of Object.entries(parts)) {
        (partsOf[name] ??= {})[anim] = { key: p.key, spots };
        const s = byName.get(name);
        blit(rgba, p.width, s, s.animations[anim].frames.flat(), spots);
        if (s.layer) blitMask(grey, p.width, s.animations[anim].frames.flat(), spots);
      }
    let pixels = rgba;
    if (headPage) {
      const q = quantize(rgba);
      pixels = q.rgba;
      indexed[p.key] = { indices: q.indices, palette: q.palette };
    }
    images[p.key] = pixels;
    atlases[p.key] = {
      image: `${p.key}.png`,
      width: p.width,
      height: p.height,
      sha256: createHash("sha256").update(pixels).digest("hex"),
      ...(grey ? { mask: { image: `${p.key}_mask.png`, sha256: createHash("sha256").update(grey).digest("hex") } } : {}),
    };
    if (grey) maskImages[p.key] = grey;
  }

  const manifestSheets = {};
  for (const s of sheets) {
    const animations = {};
    let key;
    if (atlasOf[s.name]) {
      const { spots } = atlasOf[s.name];
      key = atlasOf[s.name].key;
      let k = 0;
      for (const [anim, a] of Object.entries(s.animations))
        animations[anim] = { fps: a.fps, loop: a.loop, frames: a.frames.map((dir) => dir.map((f) => placed(s, f, spots[k++]))) };
    } else {
      // split: the sheet's atlas is its first animation's page; any animation on another page
      // names it (and only those, so a sheet that fits one page never carries the field)
      const parts = partsOf[s.name];
      key = parts[Object.keys(s.animations)[0]].key;
      for (const [anim, a] of Object.entries(s.animations)) {
        const { key: page, spots } = parts[anim];
        let k = 0;
        animations[anim] = {
          fps: a.fps,
          loop: a.loop,
          ...(page !== key ? { atlas: page } : {}),
          frames: a.frames.map((dir) => dir.map((f) => placed(s, f, spots[k++]))),
        };
      }
    }
    // the ground's measured colour, which lighting's readability floor is judged against
    const mean = s.group === "ground" || s.name.startsWith("ground_") ? meanColour(frameList(s).map((b64) => Buffer.from(b64, "base64"))) : undefined;
    // crown and length are screen px: a sheet baked at `scale` px per screen px (FS-HF0WW)
    // is measured back at 1×, so its head height means what any other sheet's does; a compact
    // sheet's crown was measured as it arrived (lib/stream.mjs)
    const scale = s.scale ?? 1;
    const at1x = (b64) => downscale(Buffer.from(b64, "base64"), s.frameWidth, s.frameHeight, scale);
    const width1x = s.frameWidth / scale;
    // a standing sheet's head height over every facing's idle, where name plates and HP bars sit
    const crown = isCompact(s) ? s.crown : s.animations.idle ? crownHeight(s.animations.idle.frames.flat().map(at1x), width1x, Math.round((s.anchor.y * s.frameHeight) / scale)) : undefined;
    // a quadruped's body length, side-on over its idle: the measure its size tier is taken by
    const length = s.quadruped
      ? bodyLength(SIDE_ON.flatMap((f) => s.animations.idle.frames[facings.indexOf(f)]).map(at1x), width1x)
      : undefined;
    manifestSheets[s.name] = {
      atlas: key,
      frameWidth: s.frameWidth,
      frameHeight: s.frameHeight,
      ...(scale !== 1 ? { scale } : {}),
      ...(s.trim ? { trimmed: true } : {}),
      anchor: s.anchor,
      directions: s.directions,
      // a layered player figure's sheet (FS-4X983 §B R8, R9, R11): its layer, a head's body, a body's
      // heads when it draws another look's (cast.js HEAD_OWNERS), and that its mask is on its pages'
      // mask twins (src/render/art/manifest.ts)
      ...(s.layer ? { layer: s.layer } : {}),
      ...(s.body ? { body: s.body } : {}),
      ...(s.heads ? { heads: s.heads } : {}),
      ...(s.layer ? { masked: true } : {}),
      animations,
      ...(s.light ? { light: s.light } : {}),
      ...(mean ? { mean } : {}),
      ...(crown ? { crown } : {}),
      ...(length ? { length } : {}),
      source: s.source,
      licence: s.licence,
    };
  }
  return { pages, atlases, sheets: manifestSheets, images, maskImages, indexed };
}

/** The sha256 of the raw pixels in the PNG at `file`, or undefined when it is missing or unreadable. */
function pixelsOnDisk(file) {
  if (!existsSync(file)) return undefined;
  try {
    return createHash("sha256").update(decodePng(readFileSync(file)).rgba).digest("hex");
  } catch {
    return undefined;
  }
}

/** A file's size as du counts it: whole 4 KiB blocks. */
const blocks = (bytes) => Math.ceil(bytes / 4096) * 4096;

/**
 * The bake's output, group by group: each group packed and encoded once its last sheet is in, its
 * layered sheets' pixels let go. Keeps what the end needs: the manifest's pieces, the encoded PNGs
 * that changed (written only after the size is projected), the pages the dark-room floor reads, and
 * each layered figure's back for its composite's floor (R12).
 */
function createStream({ init, facings, tile, maskEncoding }) {
  const groupLeft = new Map();
  for (const s of init.sheets) groupLeft.set(s.group, (groupLeft.get(s.group) ?? 0) + 1);
  const sheets = [];
  const byGroup = new Map();
  const proofs = new Map();
  const atlases = {};
  const pageOrder = [];
  const manifestSheets = {};
  const writes = new Map();
  const sizes = new Map();
  const changed = [];
  const darkImages = {};
  const backs = new Map();
  const n = facings.indexOf("n");
  // pages the dark-room floor reads: the four classes' and the spec looks' whole figures
  const darkSheet = (name) => /^char_(knight|archer|wizard|mercenary)_[a-z_]+$/.test(name) && !/_[mf]$/.test(name);
  let maskTwins = 0;

  const packGroup = (group) => {
    const list = byGroup.get(group) ?? [];
    byGroup.delete(group);
    if (!list.length) return;
    const out = assemble({ facings, sheets: list });
    for (const p of out.pages) pageOrder.push({ group, key: p.key });
    Object.assign(manifestSheets, out.sheets);
    for (const [key, atlas] of Object.entries(out.atlases)) {
      atlases[key] = atlas;
      const file = join(OUT_DIR, atlas.image);
      if (pixelsOnDisk(file) === atlas.sha256) sizes.set(atlas.image, statSync(file).size);
      else {
        const ix = out.indexed[key];
        const png = ix ? encodeIndexedPng(atlas.width, atlas.height, ix.indices, ix.palette) : encodePng(atlas.width, atlas.height, out.images[key]);
        writes.set(atlas.image, png);
        sizes.set(atlas.image, png.length);
        changed.push(atlas.image);
      }
      if (atlas.mask) {
        maskTwins++;
        const mfile = join(OUT_DIR, atlas.mask.image);
        if (pixelsOnDisk(mfile) === atlas.mask.sha256) sizes.set(atlas.mask.image, statSync(mfile).size);
        else {
          const png = encodePng(atlas.width, atlas.height, out.maskImages[key], { channels: 1 });
          writes.set(atlas.mask.image, png);
          sizes.set(atlas.mask.image, png.length);
          changed.push(atlas.mask.image);
        }
      }
    }
    for (const p of out.pages) if ([...Object.keys(p.placements), ...Object.keys(p.parts)].some(darkSheet)) darkImages[p.key] = out.images[p.key];
    // a layered sheet's frames are done with: keep its name, links and appearance for the review
    for (const s of list) if (isCompact(s)) for (const a of Object.values(s.animations)) a.frames = null;
    const kb = (b) => (b / 1024).toFixed(0);
    console.log(`  packed ${group}: ${out.pages.map((p) => `${p.key} ${kb(sizes.get(atlases[p.key].image))} KiB${out.indexed[p.key] ? " (256 colours)" : ""}`).join(", ")}`);
  };

  /** The R41 proof of `head`, once its whole figure and body are in. */
  const tryProof = (head) => {
    const whole = sheets.find((x) => x.name === head.proof.whole);
    const body = proofs.get(head.proof.body);
    if (!whole || !body) return false;
    const line = holdToWhole(whole, body, head, head.proof.family);
    console.log(`  R41 ${whole.name}: Human's default at today's tones matches, ${line}`);
    return true;
  };
  const pendingProofs = [];

  const done = (group) => {
    groupLeft.set(group, groupLeft.get(group) - 1);
    if (groupLeft.get(group) === 0) packGroup(group);
  };

  return {
    onSheet(sheet) {
      if (sheet.layer) compactSheet(sheet);
      if (sheet.proof) {
        proofs.set(sheet.name, sheet);
        if (sheet.layer === "head" && !tryProof(sheet)) pendingProofs.push(sheet);
        for (const p of [...pendingProofs]) if (tryProof(p)) pendingProofs.splice(pendingProofs.indexOf(p), 1);
        // a proof's rows count toward their group, which waits for them
        done(sheet.group);
        return;
      }
      sheets.push(sheet);
      (byGroup.get(sheet.group) ?? byGroup.set(sheet.group, []).get(sheet.group)).push(sheet);
      // a layered figure's back, kept for its composite's dark-room floor (R12): its n idle frames
      if (sheet.layer && sheet.animations.idle) {
        const idle = sheet.animations.idle.frames[n];
        backs.set(sheet.name, { sheet: { ...sheet, animations: { idle: { frames: Object.assign([], { [n]: idle }) } } }, count: idle.length });
      }
      for (const p of [...pendingProofs]) if (tryProof(p)) pendingProofs.splice(pendingProofs.indexOf(p), 1);
      done(sheet.group);
    },
    finish() {
      if (pendingProofs.length) throw new Error(`bake: R41 proofs never met their whole figure: ${pendingProofs.map((p) => p.name).join(", ")}`);
      const left = [...groupLeft].filter(([, k]) => k !== 0);
      if (left.length) throw new Error(`bake: groups never filled: ${left.map(([g, k]) => `${g} (${k})`).join(", ")}`);
      // the atlases in the order one packing of every group lays them (lib/pack.mjs: groups sorted)
      const ordered = {};
      for (const { key } of [...pageOrder].sort((a, b) => (a.group < b.group ? -1 : a.group > b.group ? 1 : 0))) ordered[key] = atlases[key];
      // a borrowing body's heads under its own look's names (R11; I-4X983-10 resolves a figure's
      // head by its sheet name): each the owner's head, its frames on the owner's pages, its body
      // the owner's (cast.js HEAD_OWNERS), so no pixel is baked or stored twice
      Object.assign(manifestSheets, borrowedHeads(sheets, manifestSheets));
      const sortedSheets = {};
      for (const name of Object.keys(manifestSheets).sort((a, b) => (a < b ? -1 : 1))) sortedSheets[name] = manifestSheets[name];
      // what a mask byte means (FS-4X983 R9), recorded wherever a page has a mask twin
      const twinned = Object.values(ordered).some((a) => a.mask);
      return { manifest: { version: 1, tile, facings, ...(twinned ? { masks: maskEncoding } : {}), atlases: ordered, sheets: sortedSheets }, sheets, writes, sizes, changed, darkImages, backs, maskTwins };
    },
  };
}

/**
 * Each layered body's back on the dark-room floor (FS-4X983 R12, FS-1J1CB R10): its `n` idle
 * frames with each race's default head over them, both recoloured to that race's default, as the
 * client draws a player of that race. Returns one line per body and race, the darkest first.
 */
function compositeBacks(backs, manifest, table, values) {
  const out = [];
  const all = [...backs.values()].map((b) => b.sheet);
  const n = manifest.facings.indexOf("n");
  for (const [name, { sheet: body, count }] of backs) {
    if (body.layer !== "body") continue;
    const owner = body.heads ?? body.name;
    for (const race of table.RACE_IDS) {
      const r = table.RACE_APPEARANCE[race];
      const g = body.appearance.gender;
      const style = r.hairstyles[r.defaults[g].hairstyle];
      // the race's default head (a gear look's one head is baked as its default, cast.js)
      const head = all.find((h) => h.layer === "head" && h.body === owner && h.appearance.race === race && h.appearance.style === style);
      if (!head) continue;
      const d = r.defaults[g];
      const target = { skin: table.toneRgb(table.toneFor(r.skinShades[d.skinShade], g)), hair: table.toneRgb(table.toneFor(r.hairColours[d.hairColour], g)) };
      const rgb = (t) => ({ skin: table.toneRgb(t.skin), hair: table.toneRgb(t.hair) });
      const frames = [];
      for (let i = 0; i < count; i++) {
        const k = { anim: "idle", d: n, i };
        const b = recolour(framePixels(body, k), maskPixels(body, k), rgb(body.appearance.tones), { skin: target.skin }, values);
        const h = recolour(framePixels(head, k), maskPixels(head, k), rgb(head.appearance.tones), target, values);
        frames.push(composite(b, h));
      }
      out.push({ sheet: `${name} + ${race}`, luminance: framesLuminance(frames) });
    }
  }
  return out.sort((a, b) => a.luminance - b.luminance);
}

async function main() {
  const { validateManifest, MASK_ENCODING } = await loadManifestValidator();
  const table = await loadRaceAppearance();
  const t0 = Date.now();
  if (REVIEW_ONLY) return layeredReviewOnly(table);
  let stream;
  const { result, labels } = await bakeAll(
    (sheet) => {
      stream.onSheet(sheet);
    },
    async (page, init) => {
      const result = stream.finish();
      // review labels for the contact sheets, rendered while the page is up
      const labels = new Map();
      const review = reviewSheets(result.sheets);
      if (!CHECK && review.length)
        for (const l of await page.evaluate(
          (t) => window.bakeLabels(t),
          [
            ...labelTexts([...review, ...lineupSets(result.sheets).flatMap((l) => l.sheets)], init.facings),
            ...lookSets(result.sheets).flatMap((set) => outlineTexts(set, init.facings)),
            ...buildingReviewTexts(),
            // a group bake writes no layered review (its figures are not baked)
            ...(GROUPS ? [] : layeredReviewTexts(result.manifest, init.sheets, table, init.facings)),
          ],
        ))
          labels.set(l.text, { w: l.w, h: l.h, px: Buffer.from(l.rgba, "base64") });
      result.meta = init.sheets;
      return { result, labels };
    },
    (init) => (stream = createStream({ init, facings: init.facings, tile: init.tile, maskEncoding: MASK_ENCODING })),
  );
  // a group bake's manifest holds its groups alone: merged into the one on disk, every other entry kept
  let { manifest } = result;
  let groupStale = [];
  if (GROUPS) {
    if (!existsSync(MANIFEST)) throw new Error("bake: BAKE_GROUPS merges into public/art/manifest.json, and there is none: bake the whole catalogue");
    ({ manifest, stale: groupStale } = mergeManifest(JSON.parse(readFileSync(MANIFEST, "utf8")), result.manifest, GROUPS));
    console.log(`bake: groups ${[...GROUPS].join(", ")}: ${Object.keys(result.manifest.sheets).length} sheets on ${Object.keys(result.manifest.atlases).length} pages, merged into manifest.json`);
  }

  const validated = validateManifest(manifest);
  if (!validated.ok) throw new Error(`bake: the manifest fails the client's validator\n  ${validated.errors.join("\n  ")}`);

  // the dark-room floor (FS-1J1CB R10): each spec look's back against the darkest class back, as
  // the bake test (lib/darkRoom.test.mjs) holds it on the committed sheets; and each layered body's
  // composite with every race's default head (FS-4X983 R12)
  // a trial bake (BAKE_ONLY) holds only its own sheets, rarely the four class backs the floor is
  // taken from, so it judges no floor, as it judges no drift; nor does a group bake (BAKE_GROUPS)
  let room = null;
  if (!ONLY && !GROUPS) {
    room = darkRoom(manifest, (k) => ({ width: manifest.atlases[k].width, height: manifest.atlases[k].height, rgba: result.darkImages[k] }));
    console.log(`bake: dark-room floor ${room.floor.toFixed(4)} (${room.darkest})`);
    for (const l of room.looks) console.log(`  ${l.sheet.padEnd(28)} back ${l.luminance.toFixed(4)}${l.luminance < room.floor ? "  DARKER THAN THE FLOOR" : ""}`);
    const composites = compositeBacks(result.backs, manifest, table, MASK_ENCODING.values);
    const under = composites.filter((c) => c.luminance < room.floor);
    console.log(`bake: layered composites' backs: ${composites.length}, darkest ${composites[0]?.sheet} ${composites[0]?.luminance.toFixed(4)}${under.length ? `; DARKER THAN THE FLOOR: ${under.map((c) => c.sheet).join(", ")}` : "; none under the floor"}`);
  }
  // each look's outline against its base and its sibling (FS-1J1CB §Change: Looks v2 R51): logged, not gated
  console.log("bake: outline figures (XOR over union of the n, e, s, w idles at 1x)");
  for (const set of lookSets(result.sheets)) for (const t of outlineTexts(set, manifest.facings)) console.log(`  ${t}`);

  const json = `${JSON.stringify(manifest, null, 2)}\n`;
  const keep = new Set(["manifest.json", ...Object.values(manifest.atlases).flatMap((a) => [a.image, ...(a.mask ? [a.mask.image] : [])])]);
  // a group bake deletes only its own groups' pages it no longer has, never another group's file
  const stale = GROUPS
    ? groupStale.filter((f) => existsSync(join(OUT_DIR, f)) && !keep.has(f))
    : existsSync(OUT_DIR)
      ? readdirSync(OUT_DIR).filter((f) => f.endsWith(".png") && !keep.has(f))
      : [];
  const manifestChanged = !existsSync(MANIFEST) || readFileSync(MANIFEST, "utf8") !== json;

  // the size public/art will take, projected before anything is written (R45, E5: ~300 MiB)
  // (a group bake's other pages at their size on disk)
  const sizeOf = (f) => result.sizes.get(f) ?? (existsSync(join(OUT_DIR, f)) ? statSync(join(OUT_DIR, f)).size : 0);
  let projected = blocks(Buffer.byteLength(json));
  for (const a of Object.values(manifest.atlases)) projected += blocks(sizeOf(a.image)) + (a.mask ? blocks(sizeOf(a.mask.image)) : 0);
  const heads = Object.values(manifest.sheets).filter((s) => s.layer === "head").length;
  const headKeys = new Set(Object.values(manifest.sheets).filter((s) => s.layer === "head").flatMap((s) => [s.atlas, ...Object.values(s.animations).flatMap((a) => (a.atlas ? [a.atlas] : []))]));
  const headPages = [...headKeys].map((k) => manifest.atlases[k]);
  const headBytes = headPages.reduce((n, a) => n + blocks(sizeOf(a.image)) + (a.mask ? blocks(sizeOf(a.mask.image)) : 0), 0);
  const mib = (b) => (b / 2 ** 20).toFixed(1);
  console.log(`bake: public/art projected ${mib(projected)} MiB (du, 4 KiB blocks; cap ${ART_CAP_MIB} MiB) · ${heads} head layers on ${headPages.length} pages, ${mib(headBytes)} MiB with their masks`);
  if (projected > ART_CAP_MIB * 2 ** 20) {
    console.error(`bake: public/art would take ${mib(projected)} MiB, past the ${ART_CAP_MIB} MiB cap: nothing written`);
    process.exit(1);
  }
  if (!CHECK) {
    mkdirSync(OUT_DIR, { recursive: true });
    for (const [file, png] of result.writes) writeFileSync(join(OUT_DIR, file), png);
    for (const f of stale) rmSync(join(OUT_DIR, f));
    if (manifestChanged) writeFileSync(MANIFEST, json);
  }

  const bytes = existsSync(OUT_DIR) ? readdirSync(OUT_DIR).reduce((n, f) => n + blocks(statSync(join(OUT_DIR, f)).size), 0) : 0;
  HEAP.sample();
  console.log(
    `bake: ${Object.keys(manifest.sheets).length} sheets in ${Object.keys(manifest.atlases).length} atlases · ` +
      `public/art ${mib(bytes)} MiB (du) · ${((Date.now() - t0) / 1000).toFixed(1)}s · ` +
      `heap peak ${(HEAP.peak / 2 ** 20).toFixed(0)} MiB, rss ${(HEAP.rss / 2 ** 20).toFixed(0)} MiB`,
  );
  // what the layered figures' mask twins hold on the GPU, one byte a pixel (FS-4X983 R14)
  const masked = Object.values(manifest.atlases).filter((a) => a.mask);
  if (masked.length)
    console.log(`bake: ${masked.length} mask twins, ${(masked.reduce((n, a) => n + a.width * a.height, 0) / 2 ** 20).toFixed(1)} MiB as R8 textures`);
  for (const a of Object.values(manifest.atlases)) console.log(`  ${a.image.padEnd(44)} ${a.width}×${a.height}  ${a.sha256.slice(0, 12)}`);

  if (!CHECK) {
    const review = reviewSheets(result.sheets);
    const files = [];
    if (review.length) {
      const theme = (await loadTheme()).BARROW;
      const lineups = lineupSets(result.sheets);
      // each spec look beside its class, and the backs on the run's darkest floor under its ambient
      const looks = lookSets(result.sheets);
      const lit = looks.length ? (await loadLighting()).AMBIENT.run : 0;
      const dark = looks.length && room
        ? { sheet: result.sheets.find((x) => x.name === room.darkest), floor: darkestGround(manifest).rgb, ambient: [(lit >> 16) & 255, (lit >> 8) & 255, lit & 255] }
        : null;
      files.push(...writeReview({ sheets: review, facings: manifest.facings, labels, manifest, theme, lineups, looks, darkRoom: dark, layered: [], ambient: null }));
      // the building exteriors laid as a mock building beside today's pieces (FS-9PN7X §F.1)
      if (review.some((s) => s.group === "building")) files.push(...writeBuildingReview({ sheets: result.sheets, labels, theme }));
      // the layered figures, from the atlases just written (FS-4X983 R13); a group bake bakes none
      const run = (await loadLighting()).AMBIENT.run;
      if (!GROUPS) files.push(...writeLayeredReview({ manifest, meta: result.meta, dir: OUT_DIR, table, facings: manifest.facings, labels, theme, ambient: [(run >> 16) & 255, (run >> 8) & 255, run & 255] }));
      console.log(`bake: ${files.length} review contact sheets (not committed) in tools/bake/review/`);
    }
  }

  const drift = [...result.changed, ...stale.map((f) => `${f} (stale)`), ...(manifestChanged ? ["manifest.json"] : [])];
  if (CHECK && !ONLY && drift.length) {
    console.error(`bake --check: output would change:\n  ${drift.join("\n  ")}`);
    process.exit(1);
  }
  console.log(drift.length ? `bake: wrote ${drift.length} files: ${drift.slice(0, 40).join(", ")}${drift.length > 40 ? ", ..." : ""}` : "bake: no changes");
}

/** `--layered-review`: the layered review alone, from public/art as it stands (no bake). */
async function layeredReviewOnly(table) {
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  const server = await startServer();
  const w = await openWorker(server);
  try {
    const labels = new Map();
    for (const l of await w.page.evaluate((t) => window.bakeLabels(t), layeredReviewTexts(manifest, w.init.sheets, table, manifest.facings)))
      labels.set(l.text, { w: l.w, h: l.h, px: Buffer.from(l.rgba, "base64") });
    const theme = (await loadTheme()).BARROW;
    const run = (await loadLighting()).AMBIENT.run;
    const files = writeLayeredReview({ manifest, meta: w.init.sheets, dir: OUT_DIR, table, facings: manifest.facings, labels, theme, ambient: [(run >> 16) & 255, (run >> 8) & 255, run & 255] });
    console.log(`bake: ${files.length} layered review sheets (not committed) in tools/bake/review/`);
  } finally {
    await w.browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err.stack ?? err.message ?? err);
  process.exit(1);
});
