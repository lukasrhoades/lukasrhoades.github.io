import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const R = [];

const cam = () => page.evaluate(() => {
  const q = window.__dsh.getCameraQ();
  const st = window.__dsh.getState();
  const x = q.qx, y = q.qy, z = q.qz, w = q.qw;
  // camera up in world
  const ux = 1 - 2 * (y * y + z * z), uy = 2 * (x * y + z * w), uz = 2 * (x * z - y * w);
  return { vx: q.vx, vy: q.vy, vz: q.vz, up: [ux, uy, uz], roll: st.rollDeg };
});

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1400);
await page.mouse.move(720, 450);
await page.waitForTimeout(400);

// Hold top-right LONG enough to cross the pole (~2.5s to vertical, keep going)
await page.mouse.move(1420, 15);
await page.waitForTimeout(7000); // well past the pole — looking down the back
const a = await cam();
// worldUp alignment of the camera up: dot(up, (0,1,0))
const dotUpWorld = (c) => c.up[1];
R.push({ check: 'after pole-crossing hold', upDotWorld: +dotUpWorld(a).toFixed(2), viewVy: +a.vy.toFixed(2), roll: +a.roll.toFixed(1) });

// Swap to bottom-left
await page.mouse.move(40, 885);
await page.waitForTimeout(600);
const b = await cam();
await page.waitForTimeout(1500);
const c = await cam();
R.push({
  check: 'swap after pole crossing',
  upDotWorldAfterSwap: [+dotUpWorld(b).toFixed(2), +dotUpWorld(c).toFixed(2)],
  viewVyAfterSwap: [+b.vy.toFixed(2), +c.vy.toFixed(2)],
  roll: [+b.roll.toFixed(1), +c.roll.toFixed(1)],
});
console.log(JSON.stringify(R, null, 1));
await browser.close();
