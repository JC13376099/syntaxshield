// SPDX-License-Identifier: GPL-3.0-or-later
// Runs a TypeScript tool script: bundles it with esbuild into .cache/ and executes it.
// Avoids an extra TS runtime dependency.
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const [, , entry, ...args] = process.argv;
if (!entry) {
  console.error('usage: node tools/run.mjs <script.ts> [args]');
  process.exit(2);
}
const outfile = path.resolve('.cache', 'tools', path.basename(entry).replace(/\.ts$/, '.mjs'));
await build({
  entryPoints: [entry],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  packages: 'external',
  logLevel: 'error',
  banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" },
});
process.argv = [process.argv[0], outfile, ...args];
await import(pathToFileURL(outfile).href);
