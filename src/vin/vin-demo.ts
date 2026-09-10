/**
 * In-browser Vin editor demo.
 *
 * Loads the Emscripten build of vin.c (prebuilt under /wasm-vin/) and wires
 * its stdin/stdout to an embedded xterm.js terminal.
 *
 * Stdin architecture (matches wasm-src/vin-shim.c + vin-async.js):
 *   vin blocks in read(0, &c, 1); the link-time shim routes fd-0 reads
 *   through the Asyncify-aware import `vin_read_stdin`, which suspends the
 *   wasm callstack when our byte queue is empty and exposes Module.vinWake.
 *   The embedder protocol is:
 *     - set mod.vinInput = number[]  (byte queue) BEFORE callMain
 *     - callMain(['demo.c']) starts the editor; it immediately sleeps on an
 *       empty queue and sets mod.vinWake
 *     - push bytes, then call mod.vinWake() once (it self-nulls; re-pump on a
 *       timer while bytes remain)
 *   Stdout: Emscripten's default TTY put_char batches lines through print();
 *   we capture every chunk and write it to xterm — vin speaks ANSI.
 */
import '@xterm/xterm/css/xterm.css';
import { Terminal } from '@xterm/xterm';
import type { ITheme } from '@xterm/xterm';

const WASM_BASE = '/wasm-vin/';
const COLS = 80;
const ROWS = 24;
/** Double-Esc window: a second Escape within this many ms leaves the terminal. */
const ESC_EXIT_MS = 600;

interface VinModule {
  /** byte queue consumed by the vin_read_stdin import */
  vinInput?: number[];
  /** armed by the import while the wasm callstack is suspended; one-shot */
  vinWake?: () => void;
  callMain(args?: string[]): void;
  FS: { readFile(path: string, opts?: { encoding?: string }): Uint8Array | string; open(path: string, flags: number): { tty: { ops: { fsync(tty: unknown): void } }; }; close(stream: unknown): void };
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

export async function mountVinDemo(root: HTMLElement): Promise<() => void> {
  root.classList.add('vin-demo');

  root.innerHTML = `
    <div class="vin-demo__panel">
      <div class="vin-demo__bar">
        <span class="vin-demo__title">vin · WebAssembly · 80×24</span>
        <span class="vin-demo__actions">
          <button type="button" class="btn btn--ghost" data-vin="reset">Reset</button>
        </span>
      </div>
      <div class="vin-demo__term" data-vin-term></div>
      <p class="vin-demo__hint label">
        Click the terminal and type freely — <code>i</code> insert · <code>Esc</code> normal ·
        <code>Space</code>-<code>w</code> write · <code>Space</code>-<code>/</code> search ·
        <code>Esc</code> <code>Esc</code> leaves the terminal.
      </p>
    </div>
  `;

  const termHost = root.querySelector<HTMLElement>('[data-vin-term]')!;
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

  let disposed = false;

  // Focus only on user activation — never yank focus when the WASM chunk
  // finishes loading (A-H4).
  const focusOnClick = () => {
    if (!disposed) term.focus();
  };
  termHost.addEventListener('click', focusOnClick);

  // Escape is vin's normal-mode key, so a single Escape must reach the
  // editor. Two Escapes in quick succession blur back to the page (A-H4).
  let lastEscAt = 0;
  term.attachCustomKeyEventHandler((e) => {
    if (e.type === 'keydown' && e.key === 'Escape') {
      const now = performance.now();
      if (now - lastEscAt < ESC_EXIT_MS) {
        lastEscAt = 0;
        term.blur();
        return false; // swallow the second Escape — it was the exit gesture
      }
      lastEscAt = now;
    }
    return true;
  });

  // --- keystroke queue + pump: xterm -> wasm stdin ------------------------
  const inputQueue: number[] = [];
  let mod: VinModule | null = null;
  /** Boot generation: a reset invalidates any in-flight boot (C-M7). */
  let generation = 0;

  /**
   * Push bytes then run the wake/pump loop. The import arms exactly one
   * vinWake per suspension; after waking it we re-pump on a short timer so
   * any remaining queued bytes are handed over as further reads suspend.
   */
  const pump = (): void => {
    if (!mod) return;
    if (inputQueue.length && mod.vinWake) {
      const wake = mod.vinWake;
      mod.vinWake = undefined;
      wake();
      setTimeout(pump, 10);
    }
  };

  const feedKeys = (data: string | Uint8Array): void => {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    for (const b of bytes) inputQueue.push(b);
    pump();
  };
  term.onData(feedKeys);

  // --- stdout batching -----------------------------------------------------
  let outBuf: number[] = [];
  let outScheduled = false;
  const stdoutChunk = (text: string): void => {
    // Emscripten's TTY strips the \n when it splits output into lines, so
    // each line arrives CR-only. xterm treats a bare \r as CR-without-LF,
    // which would collapse every screen row onto one line — restore CRLF.
    const normalized = text.replace(/\r(?!\n)/g, '\r\n');
    // Encode as UTF-8 bytes: charCodeAt would keep only the low byte of
    // UTF-16 code units and corrupt non-ASCII output (C-M5).
    for (const b of new TextEncoder().encode(normalized)) outBuf.push(b);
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

  /**
   * Emscripten's TTY buffers stdout until a newline, but the editor's refresh
   * ends with unterminated escapes (cursor position + show-cursor). Without a
   * flush those never reach the terminal while idle, so the cursor stays
   * hidden and the mode line lags. We flush the TTY from JS (the C fsync path
   * can't run while the wasm callstack is Asyncify-suspended): opening
   * /dev/stdout yields the live TTY stream, whose ops.fsync flushes the
   * pending output buffer.
   */
  function flushStdout(): void {
    if (!mod) return;
    try {
      const stream = mod.FS.open('/dev/stdout', 1);
      stream.tty.ops.fsync(stream.tty);
      mod.FS.close(stream);
    } catch {
      /* ignore — flush is best-effort */
    }
  }
  const flushTimer = window.setInterval(flushStdout, 150);

  function bootFailed(gen: number, err: unknown): void {
    if (gen !== generation || disposed) return; // superseded or torn down
    console.error(err);
    term.reset();
    term.writeln(`\x1b[31mfailed to start vin.wasm: ${err}\x1b[0m`);
  }

  function boot(): Promise<void> {
    const gen = ++generation;
    resetBtn.disabled = true; // no reset-during-boot double editor (C-M7)
    term.reset();
    term.write('\x1b[2mloading vin.wasm …\x1b[0m\r\n');
    return loadGlue()
      .then((factory) =>
        factory({
          locateFile: (path: string) => `${WASM_BASE}${path}`,
          arguments: ['demo.c'],
          print: stdoutChunk,
          printErr: () => {},
        }),
      )
      .then((instance) => {
        // A reset landed while this boot was in flight: drop the instance
        // instead of running two editors on one stdin queue.
        if (gen !== generation || disposed) return;
        mod = instance;
        // The queue must exist before callMain: the editor's first read finds
        // it empty, suspends via ASYNCIFY, and arms instance.vinWake.
        instance.vinInput = inputQueue;
        instance.callMain(['demo.c']);
        flushStdout(); // deliver the boot screen's cursor position + show-cursor
      })
      .catch((err) => bootFailed(gen, err))
      .finally(() => {
        if (gen === generation) resetBtn.disabled = false;
      });
  }

  function restart(): void {
    generation++; // invalidate any in-flight boot
    inputQueue.length = 0;
    outBuf = []; // don't let the old instance's output interleave (C-M7)
    mod = null;
    void boot();
  }

  resetBtn.addEventListener('click', restart);

  void boot();

  /** Tear down the demo: stop the flush interval and dispose the terminal
   *  so navigating away doesn't leak a 150 ms timer per visit (P-M1/C-M6). */
  function dispose(): void {
    if (disposed) return;
    disposed = true;
    generation++; // invalidate any in-flight boot
    window.clearInterval(flushTimer);
    resetBtn.removeEventListener('click', restart);
    termHost.removeEventListener('click', focusOnClick);
    term.dispose();
  }

  return dispose;
}
