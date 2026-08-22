import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1300);

// scene tilt vs WORLD: angle between the camera's up and world-up projected
// off the view axis. This is what a viewer perceives as the starfield tilting.
const tilt = () => page.evaluate(() => {
  const q = window.__dsh.getCameraQ();
  const x = q.x, y = q.y, z = q.z, w = q.w;
  const camUp = {
    x: 2 * (x * y - z * w), y: 1 - 2 * (x * x + z * z), z: 2 * (y * z + x * w),
  };
  const view = { x: q.vx, y: q.vy, z: q.vz };
  const d = camUp.x * view.x + camUp.y * view.y + camUp.z * view.z;
  const wup = { x: 0, y: 1, z: 0 };
  const dot = wup.x * view.x + wup.y * view.y + wup.z * view.z;
  const ref = { x: -dot * view.x, y: 1 - dot * view.y, z: -dot * view.z };
  const rl = Math.hypot(ref.x, ref.y, ref.z);
  if (rl < 1e-8) return -1;
  const dot2 = Math.min(1, Math.max(-1, (camUp.x * ref.x + camUp.y * ref.y + camUp.z * ref.z) / rl));
  return Math.acos(dot2) * 180 / Math.PI;
});

// Long top-right hold — enough to cross the pole and start the re-anchor
await page.mouse.move(720, 450);
await page.waitForTimeout(1200);
await page.mouse.move(1420, 15);
console.log('--- top-right hold: scene tilt (deg) vs world over 9s ---');
for (let i = 0; i < 18; i++) { await page.waitForTimeout(500); console.log(((i + 1) * 0.5).toFixed(1) + 's: ' + (await tilt()).toFixed(1)); }

console.log('--- then move to top-left: tilt over 3s ---');
await page.mouse.move(40, 15);
for (let i = 0; i < 6; i++) { await page.waitForTimeout(500); console.log('adjacent-corner: ' + (await tilt()).toFixed(1)); }
await browser.close();
