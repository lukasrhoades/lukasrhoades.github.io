import { PNG } from 'pngjs';
import { readFileSync } from 'node:fs';

// Pixel-level verification of the warp visuals:
//   - density: fraction of pixels brighter than background
//   - streak continuity: runs of bright pixels along rows — long runs = smooth
//     streaks; short runs = the "breaks" the captain saw before
//   - centre hollow: brightness profile vs radius (should have no empty disc)
//   - lighting: mean/stddev of star luminance

const file = process.argv[2];
const png = PNG.sync.read(readFileSync(file));
const { width: W, height: H, data } = png;

const lum = new Float32Array(W * H);
let sum = 0;
for (let i = 0; i < W * H; i++) {
  const o = i * 4;
  const l = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
  lum[i] = l;
  sum += l;
}
const mean = sum / (W * H);

// Background floor from the darkest 5% of pixels.
const sorted = Array.from(lum).sort((a, b) => a - b);
const floor = sorted[Math.floor(sorted.length * 0.05)];

// Bright pixels: > floor + 12 (out of 255) — visible stars/streaks.
const bright = new Uint8Array(W * H);
let nBright = 0;
for (let i = 0; i < W * H; i++) {
  if (lum[i] > floor + 12) { bright[i] = 1; nBright++; }
}
const density = nBright / (W * H);

// Horizontal streak-run analysis on bright pixels: long runs = continuous streaks.
let runs = [];
let cur = 0;
for (let y = 0; y < H; y += 2) {
  for (let x = 0; x < W; x++) {
    if (bright[y * W + x]) cur++;
    else { if (cur >= 4) runs.push(cur); cur = 0; }
  }
  if (cur >= 4) runs.push(cur);
  cur = 0;
}
runs.sort((a, b) => a - b);
const medRun = runs.length ? runs[Math.floor(runs.length / 2)] : 0;
const longRuns = runs.filter((r) => r >= 40).length;
const totalRuns = runs.length;

// Radial profile around the image centre (the vanishing point sits near centre).
const cx = W / 2, cy = H / 2;
const buckets = Array.from({ length: 12 }, () => ({ n: 0, s: 0 }));
const maxR = Math.hypot(W / 2, H / 2);
for (let y = 0; y < H; y += 2) {
  for (let x = 0; x < W; x += 2) {
    const r = Math.hypot(x - cx, y - cy) / maxR;
    const b = Math.min(11, Math.floor(r * 12));
    buckets[b].n++;
    buckets[b].s += lum[y * W + x];
  }
}
const profile = buckets.map((b) => (b.n ? +(b.s / b.n).toFixed(2) : 0));

console.log(JSON.stringify({
  file,
  meanLum: +mean.toFixed(2),
  floorLum: +floor.toFixed(2),
  starDensity: +density.toFixed(4),
  streakRuns: { count: totalRuns, medianLen: medRun, runsOver40px: longRuns },
  radialProfile: profile,
}, null, 1));
