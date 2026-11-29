// The bake reuses these client modules rather than copying them:
//  - src/utils/theme.ts (BARROW), so every authored colour is a palette token (ADR-0013);
//  - src/data/raceAppearance.ts, the races' skin shades, hair colours and hairstyles, which the
//    bake page builds the player heads from and bakes their base tones in (FS-4X983 R10, R16);
//  - src/render/art/manifest.ts (validateManifest), so the bake refuses to write a manifest the
//    client would reject;
//  - src/render/lighting/lighting.ts (AMBIENT), so the spec looks' dark-room strip is lit by the
//    run's own ambient (FS-1J1CB R12).
// None runs in Node or the browser as TypeScript, so they are transpiled on the fly with the
// project's own `typescript` into node_modules/.cache (gitignored).

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

export const CLIENT_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function transpile(relPath, rewrite = (s) => s) {
  const source = readFileSync(join(CLIENT_ROOT, relPath), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
    fileName: relPath,
  });
  return rewrite(outputText);
}

/** BARROW as a browser-loadable ES module. */
export const themeModule = () => transpile("src/utils/theme.ts");

/** The client data modules the bake page imports as `/data/<name>.js` (FS-4X983 R16). */
export const DATA_MODULES = ["raceAppearance"];

/** A client data module (src/data/<name>.ts) as a browser-loadable ES module, reading /theme.js. */
export const dataModule = (name) => {
  if (!DATA_MODULES.includes(name)) throw new Error(`source: no data module "${name}" (one of ${DATA_MODULES.join(", ")})`);
  return transpile(`src/data/${name}.ts`, (s) => s.replace(/["']@\/utils\/theme["']/g, '"/theme.js"'));
};

/** Imports BARROW in Node (the review contact sheet's colours). */
export async function loadTheme() {
  const dir = join(CLIENT_ROOT, "node_modules", ".cache", "barrowspire-bake");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "theme.mjs"), themeModule());
  return import(pathToFileURL(join(dir, "theme.mjs")).href);
}

/** Imports the client's manifest validator. */
export async function loadManifestValidator() {
  const dir = join(CLIENT_ROOT, "node_modules", ".cache", "barrowspire-bake");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "theme.mjs"), themeModule());
  writeFileSync(
    join(dir, "manifest.mjs"),
    transpile("src/render/art/manifest.ts", (s) => s.replace(/["']@\/utils\/theme["']/g, '"./theme.mjs"')),
  );
  return import(pathToFileURL(join(dir, "manifest.mjs")).href);
}

/** Imports the client's race appearance table in Node (the layered review's recolour, FS-4X983 R13). */
export async function loadRaceAppearance() {
  const dir = join(CLIENT_ROOT, "node_modules", ".cache", "barrowspire-bake");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "theme.mjs"), themeModule());
  writeFileSync(join(dir, "raceAppearance.mjs"), transpile("src/data/raceAppearance.ts", (s) => s.replace(/["']@\/utils\/theme["']/g, '"./theme.mjs"')));
  return import(pathToFileURL(join(dir, "raceAppearance.mjs")).href);
}

/** Imports the client's lighting (its ambients) in Node, with the palette it reads. */
export async function loadLighting() {
  const dir = join(CLIENT_ROOT, "node_modules", ".cache", "barrowspire-bake");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "theme.mjs"), themeModule());
  writeFileSync(join(dir, "canvasPalette.mjs"), transpile("src/utils/canvasPalette.ts", (s) => s.replace(/["']\.\/theme["']/g, '"./theme.mjs"')));
  writeFileSync(
    join(dir, "lighting.mjs"),
    transpile("src/render/lighting/lighting.ts", (s) =>
      s.replace(/["']@\/utils\/canvasPalette["']/g, '"./canvasPalette.mjs"').replace(/["']@\/utils\/theme["']/g, '"./theme.mjs"'),
    ),
  );
  return import(pathToFileURL(join(dir, "lighting.mjs")).href);
}
