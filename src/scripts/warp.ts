/**
 * Warp field host.
 *
 * Raw WebGL on a fullscreen triangle: three vertices, one program, one draw
 * call per frame. There is no scene graph here, so there is nothing for a 3D
 * library to manage — the whole scene lives in the fragment shader.
 *
 * Responsibilities kept on this side of the boundary:
 *   - resolution budget (viewport, DPR, and a hard pixel cap per device class)
 *   - the throttle: a spring from coasting to lightspeed and smoothly back
 *   - exact fp32 travel wrapping, so the shader never sees a large float
 *   - pausing whenever the canvas is off-screen or the tab is hidden
 *   - degrading to the CSS gradient underneath on any failure
 */

import vertSource from '../shaders/warp.vert.glsl?raw';
import fragSource from '../shaders/warp.frag.glsl?raw';

/** One entry per rung of the shader's octave ladder, in the same order.
 *  `cellH` must match the shader — it sets where a layer's travel can wrap
 *  without the grid jumping. `parallax` is keyed to star size in the shader:
 *  the rungs with the biggest stars are the nearest, so they move fastest. */
const LAYERS_FULL = [
  { cellH: 0.8, parallax: 0.62 }, // na 28  — reaches the vanishing point
  { cellH: 0.58, parallax: 1.35 }, // na 64  — the near, bright ones
  { cellH: 0.44, parallax: 1.0 }, // na 128
  { cellH: 0.33, parallax: 0.75 }, // na 256
  { cellH: 0.26, parallax: 0.48 }, // na 512 — distant dust, edges only
];
const LAYERS_LOW = [
  { cellH: 0.8, parallax: 0.62 }, // na 28
  { cellH: 0.5, parallax: 1.35 }, // na 96
  { cellH: 0.3, parallax: 0.8 }, // na 320
];

/** Travel wraps after this many cells. The grid is periodic in whole cells, so
 *  wrapping there is seamless — and it keeps the value the shader sees small
 *  enough that fp32 still resolves far below a frame's worth of movement. */
const WRAP_CELLS = 2048;

/** Log-radius units per second. A star crosses the field in ~55s at rest and
 *  a little over a second at full speed. */
const DRIFT_RATE = 0.055;
const WARP_RATE = 3.0;

/** Throttle response. Acceleration spools up; release takes longer to settle,
 *  which is what makes it feel like mass rather than a toggle. */
const TAU_ACCEL = 1.0;
const TAU_DECEL = 1.75;

export type WarpHandle = {
  /** 0 while coasting, approaching 1 at lightspeed. */
  readonly speed: number;
  destroy(): void;
};

type Options = {
  canvas: HTMLCanvasElement;
  /** The element that receives press-and-hold. */
  surface: HTMLElement;
  /** Called each frame with the current speed, for the throttle readout. */
  onSpeed?: (speed: number) => void;
  /** Called if the scene stands down because the device cannot keep up. */
  onRetire?: () => void;
  /** Called once the shader is linked and the field is actually animating. */
  onReady?: () => void;
};

/** Kick off a compile. Deliberately does NOT read COMPILE_STATUS — that call
 *  blocks until the driver finishes, which for this shader is the single most
 *  expensive thing on the page. Status is checked once, after linking. */
function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  return sh;
}

export function createWarpField(opts: Options): WarpHandle | null {
  const { canvas, surface } = opts;

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const lowPower = coarse || Math.min(window.innerWidth, window.innerHeight) < 620;

  let gl: WebGLRenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'low-power',
      desynchronized: true,
    }) as WebGLRenderingContext | null;
  } catch {
    return null;
  }
  if (!gl) return null;

  const frag = compile(
    gl,
    gl.FRAGMENT_SHADER,
    (lowPower ? '#define LOW_POWER 1\n' : '') + fragSource
  );
  const vert = compile(gl, gl.VERTEX_SHADER, vertSource);
  if (!frag || !vert) return null;

  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vert);
  gl.attachShader(prog, frag);
  gl.linkProgram(prog);

  // Linking is started but NOT awaited. Reading LINK_STATUS blocks the main
  // thread until the driver has compiled everything, and this fragment shader
  // is large — five layers of nine inlined samples. Where the driver supports
  // it, `KHR_parallel_shader_compile` lets us poll a non-blocking completion
  // flag instead and keep the thread free for the page.
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const COMPLETION = parallel?.COMPLETION_STATUS_KHR;

  const u = {
    res: null as WebGLUniformLocation | null,
    time: null as WebGLUniformLocation | null,
    speed: null as WebGLUniformLocation | null,
    travel: null as WebGLUniformLocation | null,
    center: null as WebGLUniformLocation | null,
    dust: null as WebGLUniformLocation | null,
    still: null as WebGLUniformLocation | null,
  };

  let linked = false;

  /** Finish setup once the program is ready. Returns false if it failed. */
  function finishLink(): boolean {
    if (!gl!.getProgramParameter(prog!, gl!.LINK_STATUS)) {
      if (import.meta.env.DEV) console.error(gl!.getProgramInfoLog(prog!));
      return false;
    }
    gl!.deleteShader(vert!);
    gl!.deleteShader(frag!);
    gl!.useProgram(prog!);

    // A single triangle that overhangs the viewport. Cheaper than a quad and
    // avoids the diagonal seam two triangles produce in derivative-heavy
    // shaders.
    const buf = gl!.createBuffer();
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buf);
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl!.STATIC_DRAW);
    const aPos = gl!.getAttribLocation(prog!, 'aPos');
    gl!.enableVertexAttribArray(aPos);
    gl!.vertexAttribPointer(aPos, 2, gl!.FLOAT, false, 0, 0);

    u.res = gl!.getUniformLocation(prog!, 'uRes');
    u.time = gl!.getUniformLocation(prog!, 'uTime');
    u.speed = gl!.getUniformLocation(prog!, 'uSpeed');
    u.travel = gl!.getUniformLocation(prog!, 'uTravel[0]');
    u.center = gl!.getUniformLocation(prog!, 'uCenter');
    u.dust = gl!.getUniformLocation(prog!, 'uDust');
    u.still = gl!.getUniformLocation(prog!, 'uStill');
    gl!.uniform1f(u.still, still ? 1 : 0);

    linked = true;
    width = 0; // force the pending size through
    resize();
    canvas.classList.add('is-live');
    return true;
  }

  /** How long to leave the driver alone before the one unavoidable blocking
   *  read, on drivers with no completion flag to poll. */
  const BLIND_LINK_WAIT_MS = 300;

  /** Wait for the program without ever asking the driver from the task that
   *  started the link. With the extension, poll the completion flag, which
   *  never blocks. Without it the status read itself is the blocking call, so
   *  it is pushed past first paint and a further wait: by the time the thread
   *  asks, the driver has been compiling in the background all along. */
  function whenLinked(then: () => void, fail: () => void) {
    const tick = () => {
      if (disposed) return;
      if (COMPLETION && !gl!.getProgramParameter(prog!, COMPLETION)) {
        setTimeout(tick, 16);
        return;
      }
      finishLink() ? then() : fail();
    };
    if (COMPLETION) tick();
    else requestAnimationFrame(() => setTimeout(tick, BLIND_LINK_WAIT_MS));
  }

  const layers = lowPower ? LAYERS_LOW : LAYERS_FULL;
  // Each layer wraps at its own period, chosen so the wrap lands on a whole
  // number of that layer's cells and the field is unchanged across it.
  const periods = layers.map((l) => WRAP_CELLS * l.cellH);

  // ---- state ---------------------------------------------------------------
  let raf = 0;
  let running = false;
  let disposed = false;
  let visible = true;
  let onScreen = true;

  let width = 0;
  let height = 0;
  let travel = 0; // log-radius units, kept as a JS double
  let rawSpeed = 0;
  let target = 0;
  let held = false;
  let last = 0;
  let clock = 0;

  // Vanishing point. Offset toward the upper right on wide screens so the
  // headline in the lower left and the point of convergence form the frame's
  // diagonal; centred horizontally when the viewport is portrait.
  let baseCx = 0;
  let baseCy = 0;
  let ptrX = 0;
  let ptrY = 0;
  let ptrTargetX = 0;
  let ptrTargetY = 0;

  let dust = 1;

  /* Adaptive resolution. Start at the budget, and if frames are consistently
     slow, step down. A phone or a software rasteriser gets a smaller buffer
     rather than a stuttering one; if even the floor is too slow the scene
     retires entirely and the composed gradient underneath takes over. */
  let quality = 1;
  const QUALITY_STEPS = [1, 0.7, 0.5, 0.35];
  let qualityIndex = 0;
  let slowFrames = 0;
  let fastFrames = 0;
  /** Frames left out of the measurement. The first frames after a resume or a
   *  resolution change have nothing meaningful to compare against. */
  let costSkip = 2;

  /** Frame interval, in ms, that counts as slow whatever the display is doing.
   *  Deliberately well past a 30Hz display's 33ms: a refresh cap is not the
   *  scene being too expensive, and stepping down for it would punish a device
   *  that is coping fine. */
  const SLOW_FRAME_MS = 42;
  /** The rhythm the display actually keeps, learned from the frames it
   *  delivers, so a device pinned at 30fps is judged against its own 33ms
   *  rather than against 60Hz. Held inside the range of real refresh cadences:
   *  a steadier interval than this is a fast panel, a slower one is the scene
   *  failing to keep up rather than a panel to defer to. */
  let cadenceMs = 16.7;
  const CADENCE_MIN = 7;
  const CADENCE_MAX = 34;
  /** How far past the cadence a frame lands before it counts against the
   *  scene, and how close it stays to count as comfortable. */
  const SLOW_RATIO = 1.4;
  const EASY_RATIO = 1.25;
  /** Submit cost that means the driver is doing the rasterising on the CPU. */
  const SLOW_SUBMIT_MS = 12;
  /** Longer than any frame this scene can produce: a hidden tab, a GC pause,
   *  or the debugger. Says nothing about how fast the scene draws. */
  const STALL_MS = 250;

  function resetCost(skip = 2) {
    slowFrames = 0;
    fastFrames = 0;
    costSkip = skip;
  }

  // Sized to the shader's array; unused rungs stay zero on the low-power path.
  const travelVec = new Float32Array(5);

  function resize() {
    if (!linked) return;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width));
    const cssH = Math.max(1, Math.round(rect.height));

    // Budget: never render a desktop-scale buffer on a phone, and never more
    // than 2x DPR anywhere. Then cap total pixels outright.
    const maxPixels = (lowPower ? 1_150_000 : 2_600_000) * quality;
    let dpr = Math.min(window.devicePixelRatio || 1, 2) * Math.sqrt(quality);
    const wanted = cssW * cssH * dpr * dpr;
    if (wanted > maxPixels) dpr *= Math.sqrt(maxPixels / wanted);
    // Below this the field stops reading as stars at all; bail out instead.
    dpr = Math.max(dpr, 0.4);

    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    if (w === width && h === height) return;

    width = w;
    height = h;
    canvas.width = w;
    canvas.height = h;
    resetCost();
    gl!.viewport(0, 0, w, h);
    gl!.uniform2f(u.res, w, h);

    const portrait = cssH > cssW * 1.05;
    baseCx = portrait ? 0 : 0.15;
    baseCy = portrait ? 0.1 : 0.06;
  }

  function draw(now: number) {
    raf = 0;
    if (disposed) return;

    const frameMs = last ? now - last : 0;
    const dt = last ? Math.min(frameMs / 1000, 0.05) : 0.016;
    last = now;
    clock += dt;

    // Throttle spring. Different time constants each way.
    const tau = target > rawSpeed ? TAU_ACCEL : TAU_DECEL;
    rawSpeed += (target - rawSpeed) * (1 - Math.exp(-dt / tau));
    if (!held && rawSpeed < 0.0015) rawSpeed = 0;

    // Rate curve: the first part of the press should register immediately, the
    // last part should feel like it is running out of room.
    const rate = DRIFT_RATE + Math.pow(rawSpeed, 1.45) * WARP_RATE;
    travel += rate * dt;

    for (let i = 0; i < layers.length; i++) {
      travelVec[i] = (travel * layers[i]!.parallax) % periods[i]!;
    }

    // Pointer parallax, heavily damped — a course correction, not a follow.
    const ease = 1 - Math.exp(-dt / 0.55);
    ptrX += (ptrTargetX - ptrX) * ease;
    ptrY += (ptrTargetY - ptrY) * ease;

    // A slow Lissajous keeps the vanishing point from ever sitting perfectly
    // still, which is the difference between a scene and a screensaver.
    const wander = still ? 0 : 1;
    const cx = baseCx + ptrX + Math.sin(clock * 0.043) * 0.018 * wander;
    const cy = baseCy + ptrY + Math.cos(clock * 0.031) * 0.014 * wander;

    const t0 = performance.now();

    gl!.uniform1f(u.time, clock);
    gl!.uniform1f(u.speed, rawSpeed);
    gl!.uniform1fv(u.travel, travelVec);
    gl!.uniform2f(u.center, cx, cy);
    gl!.uniform1f(u.dust, dust);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);

    // Two signals, because either can be the bottleneck. Submit time catches a
    // driver that rasterises on the CPU; the interval between frames catches a
    // GPU that is drowning in fragments, where submit stays sub-millisecond
    // because the commands are only being queued.
    governQuality(performance.now() - t0, frameMs);

    opts.onSpeed?.(rawSpeed);

    if (running) raf = requestAnimationFrame(draw);
  }

  /**
   * Keep the scene inside its frame budget, or give up gracefully.
   *
   * The landing must stay responsive on hardware this shader was not written
   * for. Rather than assume a device class, measure: sustained slow frames
   * step the resolution down, and if the lowest step is still slow the scene
   * removes itself and the composed gradient underneath becomes the design.
   * A run of comfortably fast frames earns one step back.
   *
   * Only sustained cost counts, and only relative to the rhythm the display is
   * keeping. A frame that follows a pause, a resolution change or a stall is
   * discarded rather than counted; a frame in step with the display pays one
   * earlier slow frame back, so a scattering of hitches can never add up over a
   * session into a stand-down. Nothing retires the scene except the device
   * genuinely failing to keep up with it.
   */
  function governQuality(submitMs: number, frameMs: number) {
    if (costSkip > 0) {
      costSkip--;
      return;
    }
    // A stall is the loop not running — a hidden tab, a GC pause, the
    // debugger — and it says nothing about how fast the scene draws, so it is
    // discarded. But a long frame is only a stall if the time went somewhere
    // else: when our own submit was expensive, the frame was slow because this
    // scene is too costly for the device, which is exactly the signal the
    // governor exists to act on. Discarding those was letting a machine that
    // could not draw a single frame inside 250ms look idle forever.
    const stalled = frameMs > STALL_MS && submitMs <= SLOW_SUBMIT_MS;
    if (frameMs <= 0 || stalled) {
      resetCost(0);
      return;
    }

    // Follows quick frames readily and slow ones grudgingly, so the estimate
    // settles on the cadence the display holds rather than on a hitch.
    const follow = frameMs < cadenceMs ? 0.1 : 0.02;
    cadenceMs = Math.min(
      CADENCE_MAX,
      Math.max(CADENCE_MIN, cadenceMs + (frameMs - cadenceMs) * follow)
    );

    if (frameMs > Math.max(SLOW_FRAME_MS, cadenceMs * SLOW_RATIO) || submitMs > SLOW_SUBMIT_MS) {
      slowFrames++;
      fastFrames = 0;
    } else {
      if (slowFrames > 0) slowFrames--;
      if (frameMs <= cadenceMs * EASY_RATIO && submitMs < 4) fastFrames++;
      else fastFrames = 0;
    }

    if (slowFrames >= 12) {
      if (qualityIndex < QUALITY_STEPS.length - 1) {
        step(qualityIndex + 1);
      } else {
        // Out of headroom. Retire rather than stutter.
        retire();
      }
    } else if (fastFrames >= 240 && qualityIndex > 0) {
      step(qualityIndex - 1);
    }
  }

  /** Move to another resolution step. The measurement starts over with it:
   *  frames drawn at the old size say nothing about the new one. */
  function step(next: number) {
    qualityIndex = next;
    quality = QUALITY_STEPS[qualityIndex]!;
    width = 0;
    resetCost();
    resize();
  }

  /** Stand down permanently and hand the frame back to the static gradient.
   *  The press-and-hold goes with the field: there is nothing left for it to
   *  accelerate, so the hero must not keep reacting to it. */
  function retire() {
    if (disposed) return;
    disposed = true;
    running = false;
    stop();
    releaseInput();
    canvas.classList.remove('is-live');
    canvas.classList.add('is-lost');
    opts.onRetire?.();
  }

  function start() {
    if (still || disposed || raf || !running || !linked) return;
    last = 0;
    resetCost();
    raf = requestAnimationFrame(draw);
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function sync() {
    const shouldRun = visible && onScreen && !disposed;
    if (shouldRun === running) return;
    running = shouldRun;
    if (running) start();
    else stop();
  }

  // ---- input ---------------------------------------------------------------
  // Holding anywhere on the hero accelerates, except on things that are
  // themselves interactive — a link press must stay a link press.
  function isInteractive(t: EventTarget | null) {
    return t instanceof Element && !!t.closest('a, button, input, [role="button"]');
  }

  function hold(on: boolean) {
    if (still) return;
    held = on;
    target = on ? 1 : 0;
    surface.classList.toggle('is-accelerating', on);
    if (on) sync();
  }

  const onDown = (e: PointerEvent) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (isInteractive(e.target)) return;
    hold(true);
  };
  const onUp = () => hold(false);

  const onPointerMove = (e: PointerEvent) => {
    if (still || coarse) return;
    ptrTargetX = ((e.clientX / window.innerWidth) * 2 - 1) * 0.045;
    ptrTargetY = -((e.clientY / window.innerHeight) * 2 - 1) * 0.035;
  };

  surface.addEventListener('pointerdown', onDown);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('blur', onUp);
  if (!coarse && !still) window.addEventListener('pointermove', onPointerMove, { passive: true });

  /** Detach press-and-hold and undo whatever a press in progress left behind. */
  function releaseInput() {
    held = false;
    target = 0;
    rawSpeed = 0;
    surface.classList.remove('is-accelerating');
    surface.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    window.removeEventListener('blur', onUp);
    window.removeEventListener('pointermove', onPointerMove);
  }

  // ---- lifecycle -----------------------------------------------------------
  const onVisibility = () => {
    visible = !document.hidden;
    sync();
  };
  document.addEventListener('visibilitychange', onVisibility);

  const io = new IntersectionObserver(
    ([entry]) => {
      onScreen = !!entry?.isIntersecting;
      sync();
    },
    { threshold: 0 }
  );
  io.observe(canvas);

  const ro = new ResizeObserver(() => {
    resize();
    if (still) renderStill();
  });
  ro.observe(canvas);

  // Scroll drives two things: the canvas fades out under the star chart, and
  // the dust thins so the chart's hairlines stay legible over it.
  let scrollQueued = false;
  const applyScroll = () => {
    scrollQueued = false;
    const p = Math.min(1, window.scrollY / Math.max(1, window.innerHeight * 0.85));
    dust = 1 - p * 0.72;
    // The chart has to be legible over whatever the field is doing behind it,
    // so the scene recedes further than a pure crossfade would need.
    (canvas.parentElement ?? canvas).style.setProperty('--scene-fade', String(1 - p * 0.78));
    // The throttle and the scroll cue only mean anything while the hero is on
    // screen. Fading them out keeps them from sliding up under the nav.
    surface.style.setProperty('--chrome', String(Math.max(0, 1 - p * 2.2)));
    if (still) renderStill();
  };
  const onScroll = () => {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(applyScroll);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  // Deep links land on `/#chart`, and reloads restore the previous offset, so
  // the page can start anywhere. Take the current position as the first state
  // rather than waiting for a scroll that may never come.
  applyScroll();

  // A lost context is not recoverable here: the program, the buffer and every
  // uniform went with it. Stand down the same way an unaffordable scene does,
  // so the throttle withdraws rather than freezing over a static gradient.
  const onLost = (e: Event) => {
    e.preventDefault();
    retire();
  };
  canvas.addEventListener('webglcontextlost', onLost);

  /** Reduced motion: one frame, no loop, no twinkle, no drift. */
  function renderStill() {
    if (!linked) return;
    travel = 4.1; // an arbitrary but pleasant slice of the field
    for (let i = 0; i < layers.length; i++) {
      travelVec[i] = (travel * layers[i]!.parallax) % periods[i]!;
    }
    gl!.uniform1f(u.time, 0);
    gl!.uniform1f(u.speed, 0);
    gl!.uniform1fv(u.travel, travelVec);
    gl!.uniform2f(u.center, baseCx, baseCy);
    gl!.uniform1f(u.dust, dust);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }

  // Nothing above this point touched the GPU beyond queueing a compile. The
  // scene only starts once the driver says the program is ready.
  whenLinked(
    () => {
      if (still) {
        renderStill();
        opts.onSpeed?.(0);
      } else {
        running = true;
        opts.onReady?.();
        start();
      }
    },
    () => retire()
  );

  return {
    get speed() {
      return rawSpeed;
    },
    destroy() {
      disposed = true;
      running = false;
      stop();
      releaseInput();
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onLost);
    },
  };
}
