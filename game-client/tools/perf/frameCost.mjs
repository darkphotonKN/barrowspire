#!/usr/bin/env node
// What a frame of each world costs, on this machine's GPU: the real scenes (HubScene, FieldScene,
// BarrowspireScene, with the UI scene over them) on scripted states, stepped by hand. One browser, one world at a time.
//
//   node tools/perf/frameCost.mjs                 all worlds
//   node tools/perf/frameCost.mjs hub --profile   one world, with the CPU's top functions
//   ... --ablate                                  also what each layer costs
//   ... --render='{"maxTextures":4}'            with Phaser render settings overridden
//   ... --dpr=1                                     on a screen of another density
//   ... --shot=<dir>                              also a screenshot of each world
//
// burst = a frame's share of an unbroken run, the number to compare; cpu = JS per frame; total = JS + GPU,
// each frame waited for. Look at the --shot pictures too: a broken draw is a fast one. Compare runs on the same machine and power source.

import { createReadStream, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright-core";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const args = process.argv.slice(2);
const profile = args.includes("--profile");
const shot = args.find((a) => a.startsWith("--shot="))?.slice(7);
const render = args.find((a) => a.startsWith("--render="))?.slice(9);
const frames = Number(args.find((a) => a.startsWith("--frames="))?.slice(9) ?? 120);
const named = args.filter((a) => !a.startsWith("--"));
const worlds = named.length ? named : ["hub", "field", "run"];
const MIME = { ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".html": "text/html" };

const dir = mkdtempSync(join(tmpdir(), "frame-cost-"));
let server, browser;
try {
  await build({
    entryPoints: [join(HERE, "entry.ts")], bundle: true, outfile: join(dir, "bundle.js"), format: "iife",
    tsconfig: join(ROOT, "tsconfig.json"), alias: { "@": join(ROOT, "src") }, logLevel: "error",
    define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
  });
  writeFileSync(join(dir, "index.html"), '<!doctype html><body style="margin:0;background:#000"><div id="host"></div><script src="/bundle.js"></script>');
  server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
    const file = [join(dir, path === "/" ? "index.html" : path), join(ROOT, "public", path)].find((f) => path !== ".." && existsSync(f));
    if (!file) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
  for (const world of worlds) {
    const page = await browser.newPage({ viewport: { width: 1512, height: 860 }, deviceScaleFactor: Number(args.find((a) => a.startsWith("--dpr="))?.slice(6) ?? 2) });
    const problems = [];
    page.on("pageerror", (e) => problems.push(e.message.split("\n")[0]));
    await page.goto(`http://127.0.0.1:${server.address().port}/${render ? `?render=${encodeURIComponent(render)}` : ""}`);
    await page.waitForFunction(() => window.booted, null, { timeout: 90000 });
    await page.evaluate((w) => window.enter(w), world);
    await page.waitForFunction((w) => window.ready(w), world, { timeout: 90000 });
    await page.evaluate(() => window.say(0));
    await page.waitForTimeout(400);
    await page.evaluate(() => window.say(0));
    await page.waitForFunction((w) => window.settled(w), world, { polling: 400, timeout: 30000 });
    if (world === worlds[0]) console.log(await page.evaluate(() => { const g = window.game.renderer.gl; const e = g.getExtension("WEBGL_debug_renderer_info"); return `${g.getParameter(e.UNMASKED_RENDERER_WEBGL)} ${g.drawingBufferWidth}x${g.drawingBufferHeight}`; }));
    await page.evaluate(() => window.measure(30, false)); // warm the JIT
    const cdp = profile ? await page.context().newCDPSession(page) : undefined;
    if (cdp) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.start"); }
    const moving = await page.evaluate((n) => window.measure(n, false), frames);
    if (cdp) {
      const { profile: p } = await cdp.send("Profiler.stop");
      const self = new Map();
      const by = new Map(p.nodes.map((n) => [n.id, n]));
      p.samples.forEach((id, i) => { const c = by.get(id).callFrame; const k = `${c.functionName || "(anon)"}:${c.lineNumber + 1}`; self.set(k, (self.get(k) ?? 0) + p.timeDeltas[i]); });
      const all = [...self.values()].reduce((a, b) => a + b, 0);
      console.log([...self].sort((a, b) => b[1] - a[1]).slice(0, 18).map(([k, v]) => `   ${((100 * v) / all).toFixed(1)}% ${k}`).join("\n"));
    }
    console.log(world, JSON.stringify(moving));
    if (args.includes("--ablate")) for (const [k, v] of Object.entries(await page.evaluate((w) => window.ablate(w), world))) console.log(`   ${k}: ${v}`);
    if (shot) await page.screenshot({ path: join(shot, `${world}.png`) });
    for (const p of new Set(problems)) console.log("   page error:", p);
    await page.close();
  }
} finally {
  await browser?.close();
  server?.close();
  rmSync(dir, { recursive: true, force: true });
}
