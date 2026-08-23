import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

// vin.js is a plain script (MODULARIZE assigns a global var); wrap for CJS.
// Resolve the wasm artifacts relative to this repo — not a hardcoded checkout.
const base = new URL('../public/wasm-vin/', import.meta.url).pathname;
const src = readFileSync(base + 'vin.js', 'utf8');
writeFileSync('/tmp/vin-cjs.js', src + '\nmodule.exports = createVinModule;');
const createVinModule = require('/tmp/vin-cjs.js');

let stdout = '';
const mod = await createVinModule({
  noInitialRun: true,
  locateFile: (p) => base + p,
  print: (s) => {
    stdout += s + '\n';
    process.stdout.write('[out] ' + s + '\n');
  },
});

// The browser boots with the relative path 'demo.c' (cwd is '/'); the editor
// must open the embedded file and render its first lines + the status bar.
const fileExists = mod.FS.analyzePath('/demo.c').exists;
if (!fileExists) {
  console.error('FAIL: /demo.c is not present in the embedded filesystem');
  process.exit(1);
}
mod.callMain(['demo.c']);
setTimeout(() => {
  const ok =
    stdout.includes('/*** includes ***/') && // first content line rendered
    stdout.includes('demo.c'); // status bar shows the opened filename
  if (!ok) {
    console.error('FAIL: editor did not open demo.c (stdout below)');
    console.error(stdout.slice(0, 800));
    process.exit(1);
  }
  console.log('node-test-vin OK: editor booted and opened demo.c');
  process.exit(0);
}, 1500);
