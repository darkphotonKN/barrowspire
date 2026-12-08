import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
  },
  // tsconfig keeps JSX as-is for Next; a test that renders a .tsx module needs it compiled.
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: [
      { find: '@', replacement: path.resolve(__dirname, './src') },
      // the bake page's client data modules (tools/bake/lib/server.mjs serves them transpiled as
      // /data/<name>.js): in a test, the TypeScript itself
      { find: /^\/data\/(\w+)\.js$/, replacement: path.resolve(__dirname, './src/data/$1.ts') },
    ],
  },
});
