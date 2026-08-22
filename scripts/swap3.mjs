import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const R = [];

const cam = () => page.evaluate(() => {
  const q = window.__dsh.getCameraQ();
  return { vx: q.vx, vy: q.vy, vz: q.vz };
});
// azimuth: angle of the view around the world Y axis (atan2 of horizontal comp)
const azim = (c) => Math.atan2(c.vx, -c.vz) * 180 / Math.PI;

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1400);
await page.mouse.move(720, 450);
await page.waitForTimeout(400);

// Case 1: hold top-right 3s (not past pole), swap to top-left
await page.mouse.move(1420, 15);
await page.waitForTimeout(3000);
const a1 = await cam();
await page.waitForTimeout(600);
const a2 = await cam();
await page.mouse.move(40, 15); // swap to top-left
await page.waitForTimeout(500);
const b1 = await cam();
await page.waitForTimeout(1000);
const b2 = await cam();
R.push({
  check: 'swap top-right -> top-left (before pole)',
  azimRight: [azim(a1), azim(a2)].map((v) => +v.toFixed(0)),
  azimLeft: [azim(b1), azim(b2)].map((v) => +v.toFixed(0)),
  rightThenLeft: azim(a2) - azim(a1) > 0 && azim(b2) - azim(b1) < 0,
});

// Case 2: hold top-right 7s (PAST the pole), swap to top-left
await page.mouse.move(1420, 15);
await page.waitForTimeout(7000);
const c1 = await cam();
await page.waitForTimeout(500);
const c2 = await cam();
await page.mouse.move(40, 15);
await page.waitForTimeout(500);
const d1 = await cam();
await page.waitForTimeout(1000);
const d2 = await cam();
R.push({
  check: 'swap top-right -> top-left (after pole)',
  vyBefore: [+c1.vy.toFixed(2), +c2.vy.toFixed(2)],
  vyAfter: [+d1.vy.toFixed(2), +d2.vy.toFixed(2)],
  azimRight: [azim(c1), azim(c2)].map((v) => +v.toFixed(0)),
  azimLeft: [azim(d1), azim(d2)].map((v) => +v.toFixed(0)),
  rightThenLeft: azim(c2) - azim(c1) > 0 && azim(d2) - azim(d1) < 0,
});
console.log(JSON.stringify(R, null, 1));
await browser.close();
