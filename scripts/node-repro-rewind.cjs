// Node repro: boot vin like the browser does, then feed a keystroke through
// the custom get_char to see the rewind crash with assertions enabled.
const fs = require('fs');
const base = '/Users/lukas/projects/dusty/site-vin-wasm/public/wasm-vin/';
fs.writeFileSync('/tmp/vin-cjs.js', fs.readFileSync(base + 'vin.js', 'utf8') + '\nmodule.exports = createVinModule;');
const createVinModule = require('/tmp/vin-cjs.js');

const inputQueue = [];
let wakeStdin = null;

process.on('unhandledRejection', (e) => { console.log('[unhandled]', e); });

createVinModule({
  locateFile: (p) => base + p,
  arguments: ['demo.c'],
  print: () => {},
  printErr: (s) => console.log('[err]', s),
  preRun: [
    (mod) => {
      mod.TTY.default_tty_ops.get_char = () => {
        if (inputQueue.length) { console.log('[get_char] returning', inputQueue[0]); return inputQueue.shift(); }
        mod.Asyncify.handleSleep((wake) => { console.log('[get_char] sleeping'); wakeStdin = wake; });
        return 0;
      };
      mod.TTY.default_tty_ops.put_char = () => {};
    },
  ],
}).then((mod) => {
  console.log('booted; feeding "i"');
  setTimeout(() => {
    inputQueue.push(105);
    if (wakeStdin) { const w = wakeStdin; wakeStdin = null; console.log('waking'); w(); }
    setTimeout(() => { console.log('feeding more'); inputQueue.push(104);
      if (wakeStdin) { const w = wakeStdin; wakeStdin = null; w(); } }, 500);
    setTimeout(() => process.exit(0), 1500);
  }, 300);
});
