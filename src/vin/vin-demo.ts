/**
 * In-browser Vin editor demo.
 *
 * Loads the Emscripten build of vin.c (prebuilt under /wasm-vin/) and wires
 * its stdin/stdout to an embedded xterm.js terminal. The C editor blocks
 * reading stdin byte-by-byte, so the build uses ASYNCIFY: our stdin handler
 * suspends the whole wasm callstack (Asyncify.handleSleep) until xterm feeds
 * us a keystroke, then wakes it. Stdout bytes are batched per macrotask and
 * written straight to the terminal — vin speaks ANSI, xterm renders it.
 */
import '@xterm/xterm/css/xterm.css';
import { Terminal } from '@xterm/xterm';
import type { ITheme } from '@xterm/xterm';

const WASM_BASE = '/wasm-vin/';
const COLS = 80;
const ROWS = 24;

interface VinModule {
  Asyncify: { handleSleep(startAsync: (wake: () => void) => void): void };
  TTY: {
    default_tty_ops: {
      get_char: () => number;
      put_char: (tty: unknown, val: number) => void;
    };
  };
}

type VinFactory = (opts: Record<string, unknown>) => Promise<VinModule>;

declare global {
  interface Window {
    createVinModule?: VinFactory;
  }
}

let loadPromise: Promise<VinFactory> | null = null;

/** Lazily inject the Emscripten glue script (MODULARIZE exposes a factory). */
function loadGlue(): Promise<VinFactory> {
  if (window.createVinModule) return Promise.resolve(window.createVinModule);
  if (!loadPromise) {
    loadPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `${WASM_BASE}vin.js`;
      s.async = true;
      s.onload = () =>
        window.createVinModule
          ? resolve(window.createVinModule)
          : reject(new Error('vin.js loaded but createVinModule missing'));
      s.onerror = () => reject(new Error('Failed to load /wasm-vin/vin.js'));
      document.head.appendChild(s);
    });
  }
  return loadPromise;
}

const THEME: ITheme = {
  background: '#101418',
  foreground: '#d8dee9',
  cursor: '#8fbcbb',
  selectionBackground: '#434c5ecc',
  black: '#3b4252',
  red: '#bf616a',
  green: '#a3be8c',
  yellow: '#ebcb8b',
  blue: '#81a1c1',
  magenta: '#b48ead',
  cyan: '#88c0d0',
  white: '#e5e9f0',
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function mountVinDemo(root: HTMLElement): Promise<void> {
  root.classList.add('vin-demo');

  root.innerHTML = `
    <div class="vin-demo__panel">
      <div class="vin-demo__bar">
        <span class="vin-demo__title">vin · WebAssembly · 80×24</span>
        <span class="vin-demo__actions">
          <button type="button" class="btn btn--ghost" data-vin="demo">Watch demo</button>
          <button type="button" class="btn btn--ghost" data-vin="reset">Reset</button>
        </span>
      </div>
      <div class="vin-demo__term" data-vin-term></div>
      <p class="vin-demo__hint label">
        Click the terminal and type freely — <code>i</code> insert · <code>Esc</code> normal ·
        <code>Space</code>-<code>:</code> command · <code>Space</code>-<code>/</code> search.
      </p>
    </div>
  `;

  const termHost = root.querySelector<HTMLElement>('[data-vin-term]')!;
  const demoBtn = root.querySelector<HTMLButtonElement>('[data-vin="demo"]')!;
  const resetBtn = root.querySelector<HTMLButtonElement>('[data-vin="reset"]')!;

  const term = new Terminal({
    cols: COLS,
    rows: ROWS,
    fontSize: 13,
    fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
    cursorBlink: true,
    theme: THEME,
  });
  term.open(termHost);
  term.writeln('\x1b[2mloading vin.wasm …\x1b[0m');

  // --- keystroke queue: xterm -> wasm stdin -------------------------------
  const inputQueue: number[] = [];
  let wakeStdin: (() => void) | null = null;

  const feedKeys = (data: string | Uint8Array): void => {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    for (const b of bytes) inputQueue.push(b);
    if (wakeStdin) {
      const wake = wakeStdin;
      wakeStdin = null;
      wake();
    }
  };
  term.onData(feedKeys);

  // --- stdout batching -----------------------------------------------------
  let outBuf: number[] = [];
  let outScheduled = false;
  const stdoutByte = (byte: number): void => {
    if (!byte) return;
    outBuf.push(byte);
    if (!outScheduled) {
      outScheduled = true;
      setTimeout(() => {
        outScheduled = false;
        const chunk = new Uint8Array(outBuf);
        outBuf = [];
        term.write(chunk);
      }, 0);
    }
  };

  let starting: Promise<void> | null = null;
  let playing = false;

  function boot(): Promise<void> {
    term.reset();
    term.write('\x1b[2mloading vin.wasm …\x1b[0m\r\n');
    return loadGlue()
      .then((factory) =>
        factory({
          locateFile: (path: string) => `${WASM_BASE}${path}`,
          // NB: Emscripten's callMain prepends the program name as argv[0],
          // so the first entry here IS the file vin opens.
          arguments: ['demo.c'],
          // Keep Emscripten's default /dev/tty devices (so termios +
          // TIOCGWINSZ ioctls work) and just swap the byte-level
          // input/output handlers.
          preRun: [
            (mod: VinModule) => {
              mod.TTY.default_tty_ops.get_char = (): number => {
                if (inputQueue.length) return inputQueue.shift()!;
                // Nothing buffered: suspend the wasm callstack until a
                // keystroke arrives. Requires the ASYNCIFY build.
                mod.Asyncify.handleSleep((wake) => {
                  wakeStdin = wake;
                });
                return 0;
              };
              mod.TTY.default_tty_ops.put_char = (_tty: unknown, val: number): void => {
                stdoutByte(val);
              };
            },
          ],
        })
      )
      .then(() => {
        term.focus();
      });
  }

  function restart(): void {
    playing = false;
    inputQueue.length = 0;
    starting = boot().catch((err) => {
      console.error(err);
      term.reset();
      term.writeln(`\x1b[31mfailed to start vin.wasm: ${err}\x1b[0m`);
    });
  }

  /** Scripted playback: insert mode, type lines, back to normal, wander. */
  async function playDemo(): Promise<void> {
    if (playing) return;
    playing = true;
    demoBtn.disabled = true;
    await starting;
    if (!playing) return;
    const script: Array<[string, number]> = [
      ['i', 400],
      ['/* edited live in your browser */\n', 24],
      ['int answer = 42;\n', 24],
      ['\x1b', 500],
      ['gg', 200],
      ['j', 120],
      ['j', 120],
      ['$', 250],
      [':w', 400],
      ['\x1b', 300],
    ];
    for (const [keys, delay] of script) {
      if (!playing) break;
      feedKeys(keys);
      await sleep(delay);
    }
    playing = false;
    demoBtn.disabled = false;
  }

  demoBtn.addEventListener('click', playDemo);
  resetBtn.addEventListener('click', restart);

  starting = boot().catch((err) => {
    console.error(err);
    term.reset();
    term.writeln(`\x1b[31mfailed to start vin.wasm: ${err}\x1b[0m`);
  });
}
