import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);

const out = {};
// 1. yaw direction: cursor far right should move systems LEFT on screen
const p0 = await page.evaluate(() => window.__dsh.getScreenPositions());
out.hubBefore = Math.round(p0.hub.x);
await page.mouse.move(1420, 450);
await page.waitForTimeout(900);
const p1 = await page.evaluate(() => window.__dsh.getScreenPositions());
out.hubAfter = Math.round(p1.hub.x);
out.yawCorrect = p1.hub.x < p0.hub.x; // scene should slide left when looking right

// 2. look all the way around: stars present behind (turn 180-ish)
await page.mouse.move(1420, 450);
await page.waitForTimeout(4500); // ~2.2 rad at max rate
const back = await page.evaluate(() => window.__dsh.getScreenPositions());
out.backView = { hub: Math.round(back.hub.x), writing: Math.round(back.writing.x) };

// 3. markers: count visible markers
out.markers = await page.evaluate(() => {
  const els = [...document.querySelectorAll('.sys-marker')];
  return els.map((el) => ({ op: el.style.opacity, w: Math.round(parseFloat(el.style.width || '0')) })).filter((m) => parseFloat(m.op) > 0.05);
});

// 4. spread: angular positions of systems
out.spread = await page.evaluate(() => {
  const s = window.__dsh.getScreenPositions();
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, [Math.round(v.x), Math.round(v.y)]]));
});
console.log(JSON.stringify(out, null, 1));
await page.screenshot({ path: 'shots/check2-spread.png' });
await browser.close();
