// The page side of tools/perf/frameCost.mjs: the real world scenes on scripted server states.
import * as Phaser from "phaser";
import { HubScene } from "@/scenes/HubScene";
import { FieldScene } from "@/scenes/FieldScene";
import { BarrowspireScene } from "@/scenes/BarrowspireScene";
import { UIScene } from "@/scenes/UIScene";
import { installRecolour } from "@/render/art/recolourNode";
import { preloadArt } from "@/render/art/phaser";
import { RESIDENT_ART } from "@/render/art/sceneArt";
import { RENDER_CONFIG } from "@/render/frameCost";
import { rotateBuffers } from "@/render/freshBuffers";
import { installCrispText } from "@/render/crispText";
import { backingSize, fitView, roundEveryObject, viewport } from "@/render/viewport";
import { VIEWPORT_FIT_PLUGIN } from "@/render/viewport/ViewportFit";
import { GameUiBridge, lendUiBridge } from "@/ui/uiBridge";
import { driveUiScene } from "@/components/uiSceneLifecycle";
import { switchWorld } from "@/components/worldRouting";
import { socketManager } from "@/utils/class/SocketManager";
import { useGameStore } from "@/stores/gameStore";
import town from "@/render/world/hubTown.golden.json";
import varnhold from "@/render/world/varnhold.golden.json";
import dungeon from "@/render/world/dungeon.fixture.json";

type Rect = { x: number; y: number; w: number; h: number };
const SESSION = "perf-session";
const wall = (id: string, r: Rect, house = id, dressing?: string) => ({
  entity_id: id, house_id: house, position: { x: r.x, y: r.y }, width: r.w, height: r.h, ...(dressing ? { dressing } : {}),
});

/** A building's outer walls, 20 px thick, its door gap left open. */
function outline(b: (typeof town.buildings)[number]): Rect[] {
  const T = 20;
  const { x, y, w, h, doorGap: g } = b;
  const n = { x, y, w, h: T };
  const west = { x, y, w: T, h };
  if (b.doorFace === "south")
    return [n, west, { x: x + w - T, y, w: T, h }, { x, y: y + h - T, w: g.x - x, h: T }, { x: g.x + g.w, y: y + h - T, w: x + w - g.x - g.w, h: T }];
  return [n, west, { x, y: y + h - T, w, h: T }, { x: x + w - T, y, w: T, h: g.y - y }, { x: x + w - T, y: g.y + g.h, w: T, h: y + h - g.y - g.h }];
}

const player = (id: string, cls: string, x: number, y: number) => ({
  id, entity_id: id, username: id, class: cls, position: { x, y }, direction: "down", escape: false,
  current_health: 90, max_health: 100, level: 5, experience: 500, level_floor: 400, next_level_at: 700,
  resource: { kind: "stamina", current: 50, max: 100 },
});
const EMPTY = { session_id: SESSION, items: [], doors: [], containers: [], escape_doors: [], switches: [], escaped_count: 0 };
const others = (x: number, y: number) => ["knight", "archer", "wizard"].map((c, i) => player(`o${i}`, c, x + 90 * i - 90, y + 70));
const monsters = (x: number, y: number) =>
  Array.from({ length: 8 }, (_, i) => ({
    entity_id: `m${i}`, archetype: i % 2 ? "ghoul" : "troll", name: "Ghoul", level: 3, elite: false, boss: false,
    position: { x: x + 160 * Math.cos(i), y: y + 160 * Math.sin(i) }, facing: { x: 1, y: 0 }, action: "walk", current_health: 50, max_health: 60,
  }));

const barrens = varnhold.worlds.find((w) => w.field === "greywold_barrens")!;
const room = [...dungeon.regions].filter((r) => r.kind === "room")
  .sort((a, b) => b.cells.reduce((n, c) => n + c.w * c.h, 0) - a.cells.reduce((n, c) => n + c.w * c.h, 0))[0];
const big = [...room.cells].sort((a, b) => b.w * b.h - a.w * a.h)[0];
const roomAt = { x: (big.x + big.w / 2) * dungeon.cell_size, y: (big.y + big.h / 2) * dungeon.cell_size };

const WORLDS = {
  hub: {
    start: { x: 1000, y: 620 }, reach: 220, entered: { world_type: "hub" },
    state: (at: { x: number; y: number }) => ({
      ...EMPTY, world_type: "hub", current_player: player("me", "mercenary", at.x, at.y), other_players: others(1000, 620),
      walls: [
        ...town.buildings.flatMap((b, i) => [...outline(b), ...b.partitions, ...b.furnishings].map((r, k) => wall(`b${i}-${k}`, r, `b${i}`))),
        wall("bell", town.bellTower),
      ],
      npcs: town.fixedResidents.map((n, i) => ({ entity_id: `n${i}`, npc_id: n.name, name: n.name, function: "", appearance: "rust_trousers", position: { x: n.x, y: n.y } })),
      gates: [
        { entity_id: "g1", destination: "spire", position: { x: 1000, y: 50 }, range: 80 },
        { entity_id: "g2", destination: "fen", position: { x: 40, y: 580 }, range: 80 },
        { entity_id: "g3", destination: "meadows", position: { x: 1960, y: 360 }, range: 80 },
      ],
    }),
  },
  field: {
    start: { x: 2800, y: 4300 }, reach: 260,
    entered: { world_type: "field", field: "greywold_barrens", walls: barrens.keepOuts.map((k, i) => wall(`k${i}`, k, `k${i}`, k.kind)) },
    state: (at: { x: number; y: number }) => ({
      ...EMPTY, world_type: "field", current_player: player("me", "mercenary", at.x, at.y), other_players: others(2800, 4300), monsters: monsters(2800, 4300),
      gates: barrens.gates.map((g, i) => ({ entity_id: `g${i}`, destination: g.destination, position: { x: g.x, y: g.y }, range: 80 })),
    }),
  },
  run: {
    start: roomAt, reach: 120, entered: { world_type: "run" },
    state: (at: { x: number; y: number }) => ({
      ...EMPTY, world_type: "run", floor: 1, floor_change: 0, stairs: [], stairs_down: [], current_player: player("me", "mercenary", at.x, at.y),
      other_players: others(roomAt.x, roomAt.y), monsters: monsters(roomAt.x, roomAt.y),
    }),
  },
} as const;

roundEveryObject(Phaser.GameObjects);
rotateBuffers((Phaser.Renderer.WebGL as any).Wrappers);
const host = document.getElementById("host")!;
viewport.set(fitView({ width: innerWidth, height: innerHeight }, devicePixelRatio));
const backing = backingSize(viewport.current());

/** Boot and Preload without the login and the socket. */
class PerfBoot extends Phaser.Scene {
  constructor() { super({ key: "PerfBoot" }); }
  init() { installRecolour(this.game); }
  preload() { preloadArt(this, RESIDENT_ART); }
  create() { (window as any).booted = true; }
}

installCrispText();
const game = new Phaser.Game({
  type: Phaser.WEBGL, parent: host,
  scale: { mode: Phaser.Scale.NONE, width: backing.width, height: backing.height, zoom: viewport.cssScale / viewport.renderScale },
  plugins: { scene: [VIEWPORT_FIT_PLUGIN] }, dom: { createContainer: true }, audio: { noAudio: true },
  render: { ...RENDER_CONFIG, ...JSON.parse(new URLSearchParams(location.search).get("render") ?? "{}") },
  physics: { default: "arcade", arcade: { gravity: { x: 0, y: 0 }, debug: false } },
  scene: [PerfBoot, HubScene, BarrowspireScene, FieldScene, UIScene],
} as Phaser.Types.Core.GameConfig);
const bridge = new GameUiBridge();
driveUiScene(bridge, game.scene);
lendUiBridge(game.registry, bridge);

const sm = socketManager as any;
let world: (typeof WORLDS)[keyof typeof WORLDS];
const say = (f: number, still = false) => {
  const a = f / 40;
  const r = still ? 0 : world.reach;
  sm.gameStateListeners.forEach((l: any) => l(world.state({ x: world.start.x + r * Math.sin(a), y: world.start.y + r * Math.sin(a * 0.7) })));
};

const KEY = { hub: "HubScene", field: "FieldScene", run: "BarrowspireScene" } as const;
Object.assign(window, {
  game,
  enter(name: keyof typeof WORLDS) {
    world = WORLDS[name];
    const payload = { session_id: SESSION, ...world.entered } as any;
    sm.handleWorldEntered(payload);
    if (name === "run") useGameStore.getState().receiveFloorMap({ ...(dungeon as any), session_id: SESSION, floor: 1, floor_change: 0, enemy_pool: ["ghoul", "troll"] });
    switchWorld(game.scene, payload, { isArrival: () => false });
  },
  ready: (name: keyof typeof WORLDS) => game.scene.isActive(KEY[name]),
  /** Nothing loading and as many objects drawn as at the last ask: the world has settled. */
  settled(name: keyof typeof WORLDS) {
    const s = game.scene.getScene(KEY[name]);
    const n = s.children.list.length;
    const same = n === (window as any).lastCount && !s.load.isLoading() && !s.cameras.main.fadeEffect.isRunning;
    (window as any).lastCount = n;
    return same;
  },
  /** Median frame cost with one layer at a time left undrawn: what each layer costs the GPU. */
  ablate(name: keyof typeof WORLDS) {
    const s = game.scene.getScene(KEY[name]) as any;
    const w = window as any;
    const of = (pick: (o: any) => boolean) => (s.children.list as any[]).filter(pick);
    const ui = game.scene.getScene("UIScene").children.list as any[];
    const key = (o: any) => String(o.texture?.key ?? "");
    const groups: Record<string, any[]> = {
      everything: [...s.children.list, ...ui],
      uiScene: ui,
      lightmapImage: of((o) => key(o) === "lightmap"),
      vignette: of((o) => key(o) === "atmoVignette"),
      ground: of((o) => o.type === "RenderTexture" && o.depth < 0),
      groundLift: of((o) => o.type === "Image" && o.depth < 0 && o.blendMode === Phaser.BlendModes.ADD),
      filtered: of((o) => !!o.filters),
      tileSprites: of((o) => o.type === "TileSprite"),
      graphics: of((o) => o.type === "Graphics"),
      sprites: of((o) => (o.type === "Sprite" || o.type === "Image" || o.type === "Container") && o.depth >= 0 && o.depth < 900),
    };
    const out: Record<string, string> = {};
    const cost = (off: () => void, on: () => void) => {
      const d: number[] = [];
      for (let i = 0; i < 3; i++) {
        const base = w.measure(12, true).total;
        off();
        d.push(base - w.measure(12, true).total);
        on();
      }
      return `${d.sort((x, y) => x - y)[1].toFixed(1)}ms`;
    };
    for (const [label, list] of Object.entries(groups))
      if (list.length > 0)
        out[label] = `${cost(() => list.forEach((o) => (o.willRender = () => false)), () => list.forEach((o) => delete o.willRender))} (${list.length})`;
    const lm = s.lightMap;
    if (lm) out.lightmapRestamp = cost(() => (lm.update = () => {}), () => delete lm.update);
    const cam = s.cameras.main;
    const v = { x: cam.scrollX, y: cam.scrollY, r: cam.scrollX + cam.displayWidth, b: cam.scrollY + cam.displayHeight };
    const shown = of((o) => o.visible && o.scrollFactorX === 1 && typeof o.getBounds === "function" && o.type !== "Graphics");
    const inView = shown.filter((o) => { const q = o.getBounds(); return q.right > v.x && q.x < v.r && q.bottom > v.y && q.y < v.b; });
    out.inView = `${inView.length} of ${shown.length} world objects drawn`;
    return out;
  },
  say,
  /** Steps `frames` frames by hand; each one waits for the GPU, so `total` is CPU + GPU. `burst` is a frame's share of an unbroken run. */
  measure(frames: number, still: boolean) {
    game.loop.stop();
    const gl = (game.renderer as Phaser.Renderer.WebGL.WebGLRenderer).gl as WebGL2RenderingContext;
    const px = new Uint8Array(4);
    const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let draws = 0, binds = 0;
    const proto = gl as any;
    const saved: Record<string, any> = {};
    for (const k of ["drawElements", "drawArrays"]) { saved[k] = proto[k]; proto[k] = function (...a: any[]) { draws++; return saved[k].apply(gl, a); }; }
    saved.bindFramebuffer = proto.bindFramebuffer; proto.bindFramebuffer = function (...a: any[]) { binds++; return saved.bindFramebuffer.apply(gl, a); };
    let kb = 0, texUploads = 0, verts = 0;
    const count = (k: string, seen: (a: any[]) => void) => { const was = saved[k] ?? proto[k]; saved[k] ??= was; const now = proto[k]; proto[k] = function (...a: any[]) { seen(a); return now.apply(gl, a); }; };
    const size = (v: any) => (typeof v === "number" ? v : (v?.byteLength ?? 0)) / 1024;
    count("bufferSubData", (a) => (kb += size(a[2]))); count("bufferData", (a) => (kb += size(a[1])));
    count("texImage2D", () => texUploads++); count("texSubImage2D", () => texUploads++);
    count("drawElements", (a) => (verts += a[1])); count("drawArrays", (a) => (verts += a[2]));
    const cpu: number[] = [], total: number[] = [], state: number[] = [];
    let t = performance.now();
    sync();
    for (let f = 0; f < frames; f++) {
      if (f % 3 === 0) { const s = performance.now(); say(f, still); state.push(performance.now() - s); }
      t += 16.67;
      const a = performance.now();
      game.step(t, 16.67);
      const b = performance.now();
      sync();
      cpu.push(b - a); total.push(performance.now() - a);
    }
    for (const k of Object.keys(saved)) delete proto[k];
    // bursts of 10 frames, the GPU waited for once a burst: it stays busy, so its clock stays up
    const burst: number[] = [];
    for (let i = 0; i < 6 && frames >= 60; i++) {
      const a = performance.now();
      for (let f = 0; f < 10; f++) { t += 16.67; if (f % 3 === 0) say(i * 10 + f, still); game.step(t, 16.67); }
      sync();
      burst.push((performance.now() - a) / 10);
    }
    const at = (v: number[], q: number) => +[...v].sort((x, y) => x - y)[Math.floor(q * (v.length - 1))].toFixed(2);
    const scenes = game.scene.getScenes(true).map((s) => {
      const list = s.children.list as any[];
      return `${s.scene.key} ${list.filter((o) => o.visible).length}/${list.length}`;
    });
    const out = { ...(burst.length ? { burst: at(burst, 0.5) } : {}), cpu: at(cpu, 0.5), cpu95: at(cpu, 0.95), total: at(total, 0.5), total95: at(total, 0.95), state: at(state, 0.5), draws: Math.round(draws / frames), binds: Math.round(binds / frames), kb: Math.round(kb / frames), texUploads: +(texUploads / frames).toFixed(1), verts: Math.round(verts / frames), scenes };
    game.loop.start(game.step.bind(game));
    return out;
  },
});
