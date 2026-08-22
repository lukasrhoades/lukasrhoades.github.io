import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const createVinModule = require('./public/wasm-vin/vin.js');

const mod = await createVinModule({
  arguments: ['./vin', 'demo.c'],
  print: (s) => process.stdout.write('[out] ' + s + '\n'),
});
setTimeout(() => {
  console.log('analyze /demo.c:', JSON.stringify(mod.FS.analyzePath('/demo.c')).slice(0, 200));
  console.log('cwd:', mod.FS.cwd());
  process.exit(0);
}, 1500);
