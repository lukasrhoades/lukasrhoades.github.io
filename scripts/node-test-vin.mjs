import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

// vin.js is a plain script (MODULARIZE assigns a global var); wrap for CJS.
const base = '/Users/lukas/projects/dusty/site-vin-wasm/public/wasm-vin/';
const src = readFileSync(base + 'vin.js', 'utf8');
writeFileSync('/tmp/vin-cjs.js', src + '\nmodule.exports = createVinModule;');
const createVinModule = require('/tmp/vin-cjs.js');

const mod = await createVinModule({
  noInitialRun: true,
  locateFile: (p) => base + p,
  preRun: [
    (m) => console.log('preRun#1 deps pending, demo.c exists:', m.FS.analyzePath('/demo.c').exists),
    (m) => setTimeout(() => console.log('preRun#2 (later macrotask) demo.c exists:', m.FS.analyzePath('/demo.c').exists), 300),
  ],
  print: (s) => process.stdout.write('[out] ' + s + '\n'),
});
console.log('before callMain exists:', mod.FS.analyzePath('/demo.c').exists);
try { console.log('FS.open direct:', !!mod.FS.open('/demo.c', 0)); } catch (e) { console.log('FS.open fail errno', e.errno); }
mod.callMain(['./vin', '/demo.c']);
console.log('callMain returned');
setTimeout(() => {
  console.log('analyze /demo.c:', JSON.stringify(mod.FS.analyzePath('/demo.c').exists));
  console.log('cwd:', mod.FS.cwd());
  try { console.log('readback bytes:', mod.FS.readFile('/demo.c').length); } catch (e) { console.log('readback fail', e.message); }
  process.exit(0);
}, 1500);
