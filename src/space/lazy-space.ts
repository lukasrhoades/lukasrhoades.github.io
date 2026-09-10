import type { SpaceApi } from './space';

/**
 * Deferred SpaceApi.
 *
 * Starts loading the three.js module on first use and queues calls until the
 * real scene is ready, then replays them in order. Lets non-space routes skip
 * the three.js download/parse/WebGL-init entirely (P-H1) while every call
 * site in app.ts keeps using `space.` unchanged.
 *
 * If the module fails to load, queued calls are dropped and a console error
 * is emitted — the app degrades to the no-space state instead of hanging.
 */
export function createLazySpace(
  start: () => Promise<SpaceApi>,
  opts?: { eager?: boolean }
): SpaceApi {
  let real: SpaceApi | null = null;
  let started = false;
  const pending: Array<(s: SpaceApi) => void> = [];

  const kick = (): void => {
    if (started) return;
    started = true;
    start().then(
      (s) => {
        real = s;
        for (const fn of pending.splice(0)) fn(s);
      },
      (err) => {
        console.error('space failed to load', err);
        pending.length = 0;
      }
    );
  };

  const call = (fn: (s: SpaceApi) => void): void => {
    if (real) fn(real);
    else {
      kick();
      pending.push(fn);
    }
  };

  if (opts?.eager) kick();

  return {
    get jumping(): boolean {
      return real?.jumping ?? false;
    },
    set jumping(v: boolean) {
      call((s) => {
        s.jumping = v;
      });
    },
    setWarp: (speed, quadOpacity) => call((s) => s.setWarp(speed, quadOpacity)),
    setSystemsAlpha: (a, grow) => call((s) => s.setSystemsAlpha(a, grow)),
    panToSystem: (id, durMs, onDone) => call((s) => s.panToSystem(id, durMs, onDone)),
    focusOn: (id) => call((s) => s.focusOn(id)),
    setReachable: (ids) => call((s) => s.setReachable(ids)),
    setPaused: (p) => call((s) => s.setPaused(p)),
    setPose: (pitch, yaw) => call((s) => s.setPose(pitch, yaw)),
    dispose: () => call((s) => s.dispose()),
    getState: () =>
      real?.getState() ?? {
        warpSpeed: 0,
        quadOpacity: 0,
        systemsAlpha: 0,
        jumping: false,
        disposed: false,
        qualityIndex: 0,
        hasCanvas: false,
        paused: true,
      },
    getScreenPositions: () => real?.getScreenPositions() ?? {},
    getHovered: () => real?.getHovered() ?? null,
    getCameraQ: () =>
      real?.getCameraQ() ?? {
        x: 0, y: 0, z: 0, w: 1,
        vx: 0, vy: 0, vz: 0,
        ux: 0, uy: 1, uz: 0,
        steerX: 0, steerY: 0,
      },
  };
}
