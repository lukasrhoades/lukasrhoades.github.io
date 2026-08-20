export type Ease = (t: number) => number;

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export interface Tween {
  cancel(): void;
  done: boolean;
}

export function tween(
  from: number, to: number, durMs: number, ease: Ease,
  onValue: (v: number) => void, onDone?: () => void
): Tween {
  const start = performance.now();
  let raf = 0;
  let done = false;
  const tick = (now: number) => {
    if (done) return;
    const t = Math.min(1, (now - start) / durMs);
    onValue(from + (to - from) * ease(t));
    if (t < 1) raf = requestAnimationFrame(tick);
    else {
      done = true;
      onDone?.();
    }
  };
  raf = requestAnimationFrame(tick);
  return {
    cancel() {
      done = true;
      cancelAnimationFrame(raf);
    },
    get done() { return done; },
  };
}
