import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const R = [];

const cam = () => page.evaluate(() => {
  const q = window.__dsh.getCameraQ();
  const st = window.__dsh.getState();
  return { vy: q.vy, upY: q.uy, nan: !isFinite(q.x) || !isFinite(q.w), roll: st.rollDeg };
});

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1400);
await page.mouse.move(720, 450);
await page.waitForTimeout(400);

// Hold top-right across the pole (10s)
await page.mouse.move(1420, 15);
const s = [];
let nanFrames = 0;
for (let i = 0; i < 40; i++) {
  await page.waitForTimeout(250);
  const c = await cam();
  s.push(c);
  if (c.nan) nanFrames++;
}
let reversals = 0;
for (let i = 2; i < s.length; i++) {
  const d1 = s[i].vy - s[i - 1].vy, d2 = s[i - 1].vy - s[i - 2].vy;
  if (d1 * d2 < 0 && Math.abs(d1) > 0.02) reversals++;
}
let maxUpStep = 0;
for (let i = 1; i < s.length; i++) {
  maxUpStep = Math.max(maxUpStep, Math.abs(s[i].upY - s[i - 1].upY));
}
R.push({ check: 'pole crossing', nanFrames, reversals, maxUpStep: +maxUpStep.toFixed(3), upYAtEnd: +s[s.length - 1].upY.toFixed(2), rollMax: +Math.max(...s.map((x) => x.roll)).toFixed(1) });

// Righting: keep holding — the scene should approach world-up (upY -> 1)
await page.waitForTimeout(8000);
const right = await cam();
R.push({ check: 'scene rights toward world up', upY: +right.upY.toFixed(2), roll: +right.roll.toFixed(1) });

// Swap to bottom-left: no inversion
await page.mouse.move(40, 885);
await page.waitForTimeout(1500);
const sw = await cam();
R.push({ check: 'swap after pole', upY: +sw.upY.toFixed(2), roll: +sw.roll.toFixed(1), nan: sw.nan });

// Still at rest
await page.mouse.move(720, 450);
await page.waitForTimeout(400);
const z0 = await page.evaluate(() => window.__dsh.getCameraQ());
await page.waitForTimeout(1200);
const z1 = await page.evaluate(() => window.__dsh.getCameraQ());
R.push({ check: 'still at rest', dq: +Math.hypot(z1.x - z0.x, z1.y - z0.y, z1.z - z0.z).toFixed(5) });

// Jump
let okH = false;
for (let i = 0; i < 12; i++) {
  const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
  await page.mouse.move(pos.writing.x, pos.writing.y);
  await page.waitForTimeout(150);
  if ((await page.evaluate((x) => window.__dsh.getHovered(), 'writing')) === 'writing') { okH = true; break; }
}
const w = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.click(w.writing.x, w.writing.y);
await page.waitForTimeout(4600);
R.push({ check: 'jump', okH, state: await page.evaluate(() => ({ path: location.pathname })) });

console.log(JSON.stringify(R, null, 1));
await browser.close();
