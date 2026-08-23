// Node repro of the browser keystroke protocol: boot vin like the demo does,
// then feed bytes through the async stdin shim (Module.vinInput + vinWake)
// to exercise the Asyncify wake/rewind path. The shim's async import is what
// suspends the wasm callstack when the queue is empty; waking it with a byte
// must resume the editor cleanly (the historical "keystroke wake trap").
const fs = require('fs');
const path = require('path');
const base = path.join(__dirname, '..', 'public', 'wasm-vin') + path.sep;
fs.writeFileSync('/tmp/vin-cjs.js', fs.readFileSync(base + 'vin.js', 'utf8') + '\nmodule.exports = createVinModule;');
const createVinModule = require('/tmp/vin-cjs.js');

let stdout = '';
createVinModule({
  locateFile: (p) => base + p,
  arguments: ['demo.c'],
  print: (s) => { stdout += s + '\n'; },
  printErr: (s) => console.log('[err]', s),
}).then((mod) => {
  // The queue must exist before callMain: the editor's first read finds it
  // empty, suspends via ASYNCIFY, and arms mod.vinWake.
  mod.vinInput = [];
  mod.callMain(['demo.c']);
  console.log('booted; editor suspended waiting for stdin');

  const feed = (byte, label) => {
    mod.vinInput.push(byte);
    if (mod.vinWake) {
      const wake = mod.vinWake;
      mod.vinWake = null;
      wake();
    }
    console.log('fed ' + label + ' (queue now ' + mod.vinInput.length + ')');
  };

  setTimeout(() => feed(105, "'i' (insert mode)"), 300);
  setTimeout(() => feed(104, "'h'"), 900);
  setTimeout(() => {
    const ok = stdout.includes('/*** includes ***/') && stdout.includes('demo.c');
    if (!ok) {
      console.error('FAIL: editor did not respond (stdout below)');
      console.error(stdout.slice(0, 800));
      process.exit(1);
    }
    console.log('repro OK: wake/rewind path fed keystrokes without crashing');
    process.exit(0);
  }, 2000);
}).catch((e) => {
  console.error('boot failed:', e.message);
  process.exit(1);
});
