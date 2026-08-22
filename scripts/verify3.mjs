import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const R = [];

async function aimAt(id) {
  for (let i = 0; i < 8; i++) {
    const p = await page.evaluate(() => window.__dsh.getScreenPositions());
    await page.mouse.move(p[id].x, p[id].y);
    await page.waitForTimeout(300);
    if ((await page.evaluate((x) => window.__dsh.getHovered(), id)) === id) return true;
  }
  return false;
}

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1400);
R.push({ check: 'aim writing', ok: await aimAt('writing') });
const w = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.click(w.writing.x, w.writing.y);
await page.waitForTimeout(1750); // mid-cruise
const cruise = await page.evaluate(() => window.__dsh.getState());
R.push({ check: 'mid-warp speed', speed: +cruise.warpSpeed.toFixed(2) });
await page.screenshot({ path: 'shots/warp-cruise.png' });
await page.waitForTimeout(2900);
R.push({ check: 'arrived', state: await page.evaluate(() => ({ path: location.pathname, paused: window.__dsh.getState().paused, op: getComputedStyle(document.querySelector('.page')).opacity })) });

// Return: NO warp — speed must stay 0 throughout, page fades, systems fade in
await page.click('.hud-btn--return');
await page.waitForTimeout(200);
const retEarly = await page.evaluate(() => ({ speed: +window.__dsh.getState().warpSpeed.toFixed(3), alpha: +window.__dsh.getState().systemsAlpha.toFixed(2) }));
await page.waitForTimeout(600);
const retLate = await page.evaluate(() => ({ speed: +window.__dsh.getState().warpSpeed.toFixed(3), alpha: +window.__dsh.getState().systemsAlpha.toFixed(2), path: location.pathname, paused: window.__dsh.getState().paused }));
R.push({ check: 'return: no warp, systems fade in', retEarly, retLate });
await page.waitForTimeout(800);
R.push({ check: 'returned fully', state: await page.evaluate(() => ({ path: location.pathname, paused: window.__dsh.getState().paused })) });

console.log(JSON.stringify(R, null, 1));
await browser.close();
