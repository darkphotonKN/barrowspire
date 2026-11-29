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
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { decodePng, encodePng } from "./lib/png.mjs";
import { meanColour } from "./lib/mean.mjs";
import { crownHeight } from "./lib/crown.mjs";
import { SIDE_ON, bodyLength } from "./lib/length.mjs";
import { packAtlases } from "./lib/pack.mjs";
import { downscale } from "./lib/downscale.mjs";
import { cropFrame, trimGrid, trimRect } from "./lib/trim.mjs";
import { startServer } from "./lib/server.mjs";
import { CLIENT_ROOT, loadLighting, loadManifestValidator, loadRaceAppearance, loadTheme } from "./lib/source.mjs";
import { WARE_ICONS, labelTexts, layeredSets, layeredTexts, lineupSets, lookSets, outlineTexts, writeReview } from "./lib/contact.mjs";
import { darkRoom, darkestGround } from "./lib/darkRoom.mjs";
import { holdToWhole } from "./lib/layers.mjs";
import { buildingReviewTexts, writeBuildingReview } from "./lib/building.mjs";

const OUT_DIR = join(CLIENT_ROOT, "public", "art");
const MANIFEST = join(OUT_DIR, "manifest.json");
const CHECK = process.argv.includes("--check");
const GL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];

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
 * then the town buildings' furniture and fittings (FS-B0H2D §G R30), then the building exteriors
 * (FS-9PN7X §F.1), then the enlarged Inn's great hall and taproom, then the chapel and its graveyard
 * (FS-R4MYX §H R36), then the sealed floor's props (FS-5FZ4J §K R57), then the icons of the
 * wandering merchant's wares (FS-9JV5K §G R26; he is in the cast, in eight facings).
 */
const reviewSheets = (sheets) => [
  // a layered figure's sheets are reviewed composited (lib/contact.mjs layeredSets), not alone
  ...sheets.filter((x) => x.directions === 8 && !x.layer),
  ...sheets.filter((x) => x.group === "tower"),
  ...sheets.filter((x) => x.group === "spire"),
  ...sheets.filter((x) => x.group === "forest"),
  ...sheets.filter((x) => x.group === "interior"),
  ...sheets.filter((x) => x.group === "building"),
  ...sheets.filter((x) => x.group === "hall"),
  ...sheets.filter((x) => x.group === "chapel"),
  ...sheets.filter((x) => x.group === "sealed"),
  ...sheets.filter((x) => WARE_ICONS.includes(x.name)),
];

async function bakeAll() {
  const server = await startServer();
  const browser = await launch();
  try {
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
    console.log(`bake: ${browser.version()} · ${init.renderer}`);

    const sheets = [];
    // the R41 proof's sheets (cast.js `layeredRows`), held only until their head is judged
    const proofs = new Map();
    for (const { name } of init.sheets) {
      const t0 = Date.now();
      const sheet = await page.evaluate((n) => window.bakeSheet(n), name);
      const frames = Object.values(sheet.animations).reduce((n, a) => n + a.frames.flat().length, 0);
      console.log(`  ${name.padEnd(28)} ${String(frames).padStart(2)} × ${sheet.frameWidth}×${sheet.frameHeight}  ${Date.now() - t0}ms`);
      HEAP.sample();
      if (sheet.proof) {
        proofs.set(name, sheet);
        if (sheet.layer === "head") {
          proveHumanDefault(sheets.find((x) => x.name === sheet.proof.whole), proofs.get(sheet.proof.body), sheet);
          proofs.clear();
        }
        continue;
      }
      sheets.push(sheet);
    }
    if (errors.length) throw new Error(`bake: page errors\n  ${errors.join("\n  ")}`);
    // review labels for the contact sheet, rendered while the page is up
    const review = reviewSheets(sheets);
    // each layered player figure beside today's whole figure (FS-4X983 R13)
    const layered = CHECK ? [] : layeredSets(sheets, await loadRaceAppearance());
    const labels = new Map();
    if (!CHECK && review.length)
      for (const l of await page.evaluate(
        (t) => window.bakeLabels(t),
        [
          ...labelTexts([...review, ...lineupSets(sheets).flatMap((l) => l.sheets)], init.facings),
          ...lookSets(sheets).flatMap((set) => outlineTexts(set, init.facings)),
          ...buildingReviewTexts(),
          ...layeredTexts(layered, init.facings),
        ],
      ))
        labels.set(l.text, { w: l.w, h: l.h, px: Buffer.from(l.rgba, "base64") });
    return { tile: init.tile, facings: init.facings, sheets, labels, layered };
  } finally {
    await browser.close();
    server.close();
  }
}

/**
 * The bake's heap, sampled after each sheet: every frame is held as base64 in this one process
 * until the atlases are written, so a bake of many layered figures (FS-4X983) needs the heap the
 * `bake` script gives it (package.json: --max-old-space-size). Logged, so each slice can record it.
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
 * Human's default draws today's figure (FS-4X983 R41): the proof's body and Human default head,
 * baked at today's tones, composited and held to today's whole figure within the named seam
 * tolerance for its family (lib/layers.mjs `holdToWhole`, `seamTolerance`). The shipped layers are
 * baked at the light end (R10), so this test-only pass is the proof; it fails the bake when it does
 * not hold.
 */
function proveHumanDefault(whole, body, head) {
  if (!whole || !body) throw new Error(`bake: the R41 proof ${head.name} needs ${head.proof.whole} and ${head.proof.body} baked before it`);
  const line = holdToWhole(whole, body, head, head.proof.family);
  console.log(`  R41 ${whole.name}: Human's default at today's tones matches, ${line}`);
}

/**
 * Packs frames into atlas pages and builds the manifest and each page's RGBA, and each mask twin's
 * one byte a pixel. `maskEncoding` is the client's (src/render/art/manifest.ts `MASK_ENCODING`),
 * what the page's mask bytes mean (page/characters/layers.js, held to it by its test).
 */
function assemble({ tile, facings, sheets }, maskEncoding) {
  // Every frame of a sheet in manifest order: animation, then direction, then frame.
  const frameList = (s) => Object.values(s.animations).flatMap((a) => a.frames.flat());
  // A trimmed sheet's frames (FS-HF0WW, lib/trim.mjs), each cut to its pixels on its trim grid
  // (whole screen px; two at 1.5, ADR-0076), by sheet and then by the frame's pixels as baked. The atlas holds the cut and the
  // manifest says where it sits in the frame; the measures (crown, length, mean) still read the
  // whole frames.
  const cuts = new Map();
  for (const s of sheets.filter((x) => x.trim)) {
    const own = new Map();
    for (const b64 of frameList(s)) {
      if (own.has(b64)) continue;
      const px = Buffer.from(b64, "base64");
      const rect = trimRect(px, s.frameWidth, s.frameHeight, { grid: trimGrid(s.scale ?? 1) });
      // a layer's frame wholly held out (the great helm's head, FS-4X983 R8) holds no pixel: the
      // manifest records it empty. Only colour frames are cut here; a mask frame takes its colour
      // frame's cut (blitMask, below)
      own.set(b64, { rect, px: cropFrame(px, s.frameWidth, rect), empty: !px.some((v) => v !== 0) });
    }
    cuts.set(s.name, own);
  }
  const cutOf = (s, b64) => cuts.get(s.name)?.get(b64);
  const pages = packAtlases(
    sheets.map((s) => ({
      name: s.name,
      group: s.group,
      frameWidth: s.frameWidth,
      frameHeight: s.frameHeight,
      frameCount: frameList(s).length,
      animations: Object.entries(s.animations).map(([name, a]) => ({ name, frameCount: a.frames.flat().length })),
      ...(s.trim ? { frames: frameList(s).map((b64) => ({ w: cutOf(s, b64).rect.w, h: cutOf(s, b64).rect.h })) } : {}),
      ...(s.appendPage ? { appendPage: true } : {}),
    })),
  );
  // where each sheet's frames went: a whole sheet on one page, or (an oversized sheet, FS-Q14EV
  // §B.7) each animation on its own page
  const atlasOf = {};
  const partsOf = {};
  const images = {};
  const atlases = {};
  const blit = (rgba, width, s, frames, spots) =>
    frames.forEach((b64, i) => {
      const cut = cutOf(s, b64);
      const px = cut ? cut.px : Buffer.from(b64, "base64");
      const w = cut ? cut.rect.w : s.frameWidth;
      const h = cut ? cut.rect.h : s.frameHeight;
      const { x, y } = spots[i];
      for (let row = 0; row < h; row++) px.copy(rgba, ((y + row) * width + x) * 4, row * w * 4, (row + 1) * w * 4);
    });
  // a layered sheet's mask frames (FS-4X983 R9, one byte a pixel) onto its page's mask twin, each
  // cut by its colour frame's cut and set at its colour frame's spot, so one UV reads both
  const blitMask = (grey, width, s, frames, masks, spots) =>
    frames.forEach((b64, i) => {
      const rect = cutOf(s, b64)?.rect ?? { x: 0, y: 0, w: s.frameWidth, h: s.frameHeight };
      const m = Buffer.from(masks[i], "base64");
      const { x, y } = spots[i];
      for (let row = 0; row < rect.h; row++) m.copy(grey, (y + row) * width + x, (rect.y + row) * s.frameWidth + rect.x, (rect.y + row) * s.frameWidth + rect.x + rect.w);
    });
  const maskFrames = (s, anims = Object.keys(s.animations)) => anims.flatMap((anim) => s.masks[anim].flat());
  const maskImages = {};
  // a frame in the manifest: its top-left in the atlas, plus a trimmed frame's cut
  const placed = (s, b64, spot) =>
    s.trim ? { ...spot, trim: cutOf(s, b64).rect, ...(s.layer && cutOf(s, b64).empty ? { empty: true } : {}) } : spot;
  for (const p of pages) {
    const rgba = Buffer.alloc(p.width * p.height * 4);
    // the page's mask twin, when a layered sheet is on it (FS-4X983 R9): one byte a pixel
    const masked = [...Object.keys(p.placements), ...Object.keys(p.parts)].some((n) => sheets.find((x) => x.name === n).masks);
    const grey = masked ? Buffer.alloc(p.width * p.height) : null;
    for (const [name, spots] of Object.entries(p.placements)) {
      atlasOf[name] = { key: p.key, spots };
      const s = sheets.find((x) => x.name === name);
      blit(rgba, p.width, s, frameList(s), spots);
      if (s.masks) blitMask(grey, p.width, s, frameList(s), maskFrames(s), spots);
    }
    for (const [name, parts] of Object.entries(p.parts))
      for (const [anim, spots] of Object.entries(parts)) {
        (partsOf[name] ??= {})[anim] = { key: p.key, spots };
        const s = sheets.find((x) => x.name === name);
        blit(rgba, p.width, s, s.animations[anim].frames.flat(), spots);
        if (s.masks) blitMask(grey, p.width, s, s.animations[anim].frames.flat(), maskFrames(s, [anim]), spots);
      }
    images[p.key] = rgba;
    atlases[p.key] = {
      image: `${p.key}.png`,
      width: p.width,
      height: p.height,
      sha256: createHash("sha256").update(rgba).digest("hex"),
      ...(grey ? { mask: { image: `${p.key}_mask.png`, sha256: createHash("sha256").update(grey).digest("hex") } } : {}),
    };
    if (grey) maskImages[p.key] = grey;
  }

  const manifestSheets = {};
  for (const s of [...sheets].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const animations = {};
    let key;
    if (atlasOf[s.name]) {
      const { spots } = atlasOf[s.name];
      key = atlasOf[s.name].key;
      let k = 0;
      for (const [anim, a] of Object.entries(s.animations))
        animations[anim] = { fps: a.fps, loop: a.loop, frames: a.frames.map((dir) => dir.map((b64) => placed(s, b64, spots[k++]))) };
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
          frames: a.frames.map((dir) => dir.map((b64) => placed(s, b64, spots[k++]))),
        };
      }
    }
    // the ground's measured colour, which lighting's readability floor is judged against
    const mean = s.group === "ground" || s.name.startsWith("ground_") ? meanColour(frameList(s).map((b64) => Buffer.from(b64, "base64"))) : undefined;
    // crown and length are screen px: a sheet baked at `scale` px per screen px (FS-HF0WW)
    // is measured back at 1×, so its head height means what any other sheet's does
    const scale = s.scale ?? 1;
    const at1x = (b64) => downscale(Buffer.from(b64, "base64"), s.frameWidth, s.frameHeight, scale);
    const width1x = s.frameWidth / scale;
    // a standing sheet's head height over every facing's idle, where name plates and HP bars sit
    const crown = s.animations.idle
      ? crownHeight(s.animations.idle.frames.flat().map(at1x), width1x, Math.round((s.anchor.y * s.frameHeight) / scale))
      : undefined;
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
      // a layered player figure's sheet (FS-4X983 §B R8, R9, R11): its layer, the head's body, and
      // that its mask is on its pages' mask twins (src/render/art/manifest.ts)
      ...(s.layer ? { layer: s.layer } : {}),
      ...(s.body ? { body: s.body } : {}),
      ...(s.masks ? { masked: true } : {}),
      animations,
      ...(s.light ? { light: s.light } : {}),
      ...(mean ? { mean } : {}),
      ...(crown ? { crown } : {}),
      ...(length ? { length } : {}),
      source: s.source,
      licence: s.licence,
    };
  }
  // what a mask byte means (FS-4X983 R9), recorded wherever a page has a mask twin
  const masks = Object.keys(maskImages).length ? { masks: maskEncoding } : {};
  return { manifest: { version: 1, tile, facings, ...masks, atlases, sheets: manifestSheets }, images, maskImages };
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

async function main() {
  const { validateManifest, MASK_ENCODING } = await loadManifestValidator();
  const t0 = Date.now();
  const baked = await bakeAll();
  const { manifest, images, maskImages } = assemble(baked, MASK_ENCODING);

  const result = validateManifest(manifest);
  if (!result.ok) throw new Error(`bake: the manifest fails the client's validator\n  ${result.errors.join("\n  ")}`);

  // the dark-room floor (FS-1J1CB R10): each spec look's back against the darkest class back, as
  // the bake test (lib/darkRoom.test.mjs) holds it on the committed sheets
  const room = darkRoom(manifest, (k) => ({ width: manifest.atlases[k].width, height: manifest.atlases[k].height, rgba: images[k] }));
  console.log(`bake: dark-room floor ${room.floor.toFixed(4)} (${room.darkest})`);
  for (const l of room.looks) console.log(`  ${l.sheet.padEnd(28)} back ${l.luminance.toFixed(4)}${l.luminance < room.floor ? "  DARKER THAN THE FLOOR" : ""}`);
  // each look's outline against its base and its sibling (FS-1J1CB §Change: Looks v2 R51): logged, not gated
  console.log("bake: outline figures (XOR over union of the n, e, s, w idles at 1x)");
  for (const set of lookSets(baked.sheets)) for (const t of outlineTexts(set, manifest.facings)) console.log(`  ${t}`);

  const json = `${JSON.stringify(manifest, null, 2)}\n`;
  const changed = [];
  for (const [key, atlas] of Object.entries(manifest.atlases)) {
    const file = join(OUT_DIR, atlas.image);
    if (pixelsOnDisk(file) === atlas.sha256) continue;
    changed.push(atlas.image);
    if (!CHECK) {
      mkdirSync(OUT_DIR, { recursive: true });
      writeFileSync(file, encodePng(atlas.width, atlas.height, images[key]));
    }
  }
  // each mask twin (FS-4X983 R9): one channel, 8-bit greyscale
  for (const [key, atlas] of Object.entries(manifest.atlases)) {
    if (!atlas.mask) continue;
    const file = join(OUT_DIR, atlas.mask.image);
    if (pixelsOnDisk(file) === atlas.mask.sha256) continue;
    changed.push(atlas.mask.image);
    if (!CHECK) writeFileSync(file, encodePng(atlas.width, atlas.height, maskImages[key], { channels: 1 }));
  }
  const keep = new Set(["manifest.json", ...Object.values(manifest.atlases).flatMap((a) => [a.image, ...(a.mask ? [a.mask.image] : [])])]);
  const stale = existsSync(OUT_DIR) ? readdirSync(OUT_DIR).filter((f) => f.endsWith(".png") && !keep.has(f)) : [];
  const manifestChanged = !existsSync(MANIFEST) || readFileSync(MANIFEST, "utf8") !== json;
  if (!CHECK) {
    for (const f of stale) rmSync(join(OUT_DIR, f));
    if (manifestChanged) writeFileSync(MANIFEST, json);
  }

  const bytes = existsSync(OUT_DIR)
    ? readdirSync(OUT_DIR).reduce((n, f) => n + readFileSync(join(OUT_DIR, f)).length, 0)
    : 0;
  HEAP.sample();
  console.log(
    `bake: ${Object.keys(manifest.sheets).length} sheets in ${Object.keys(manifest.atlases).length} atlases · ` +
      `public/art ${(bytes / 1024).toFixed(0)} KiB · ${((Date.now() - t0) / 1000).toFixed(1)}s · ` +
      `heap peak ${(HEAP.peak / 2 ** 20).toFixed(0)} MiB, rss ${(HEAP.rss / 2 ** 20).toFixed(0)} MiB`,
  );
  // what the layered figures' mask twins hold on the GPU, one byte a pixel (FS-4X983 R14)
  const masked = Object.values(manifest.atlases).filter((a) => a.mask);
  if (masked.length)
    console.log(`bake: ${masked.length} mask twins, ${(masked.reduce((n, a) => n + a.width * a.height, 0) / 2 ** 20).toFixed(1)} MiB as R8 textures`);
  for (const a of Object.values(manifest.atlases)) console.log(`  ${a.image.padEnd(20)} ${a.width}×${a.height}  ${a.sha256.slice(0, 12)}`);

  if (!CHECK) {
    const review = reviewSheets(baked.sheets);
    if (review.length) {
      const theme = (await loadTheme()).BARROW;
      const lineups = lineupSets(baked.sheets);
      // each spec look beside its class, and the backs on the run's darkest floor under its ambient
      const looks = lookSets(baked.sheets);
      const lit = looks.length ? (await loadLighting()).AMBIENT.run : 0;
      const dark = looks.length
        ? { sheet: baked.sheets.find((x) => x.name === room.darkest), floor: darkestGround(manifest).rgb, ambient: [(lit >> 16) & 255, (lit >> 8) & 255, lit & 255] }
        : null;
      const run = (await loadLighting()).AMBIENT.run;
      const ambient = [(run >> 16) & 255, (run >> 8) & 255, run & 255];
      const files = writeReview({ sheets: review, facings: manifest.facings, labels: baked.labels, manifest, theme, lineups, looks, darkRoom: dark, layered: baked.layered, ambient });
      // the building exteriors laid as a mock building beside today's pieces (FS-9PN7X §F.1)
      if (review.some((s) => s.group === "building")) files.push(...writeBuildingReview({ sheets: baked.sheets, labels: baked.labels, theme }));
      console.log(`bake: review contact sheets (not committed):\n  ${files.join("\n  ")}`);
    }
  }

  const drift = [...changed, ...stale.map((f) => `${f} (stale)`), ...(manifestChanged ? ["manifest.json"] : [])];
  if (CHECK && drift.length) {
    console.error(`bake --check: output would change:\n  ${drift.join("\n  ")}`);
    process.exit(1);
  }
  console.log(drift.length ? `bake: wrote ${drift.join(", ")}` : "bake: no changes");
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
