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

// A. Cmd-K teleport: no warp, instant page
await page.keyboard.press('Meta+k');
await page.waitForTimeout(300);
await page.fill('.palette__input', 'vin');
await page.waitForTimeout(300);
await page.keyboard.press('Enter');
await page.waitForTimeout(800);
const tele = await page.evaluate(() => ({
  path: location.pathname,
  speed: +window.__dsh.getState().warpSpeed.toFixed(3),
  jumping: window.__dsh.getState().jumping,
  current: window.__dsh.getCurrent(),
  pageOp: document.querySelector('.page') ? getComputedStyle(document.querySelector('.page')).opacity : null,
}));
R.push({ check: 'Cmd-K teleports without warp', ...tele });

// B. Hub arrival via warp lands in SPACE (no map auto-open)
// from vin, hub is 2 hops — use the map? No: use writing (hub is 1 hop from writing).
// We're on /vin now; quickTravel to writing (teleport), then warp to hub from writing.
await page.keyboard.press('Meta+k');
await page.waitForTimeout(300);
await page.fill('.palette__input', 'writing');
await page.waitForTimeout(300);
await page.keyboard.press('Enter');
await page.waitForTimeout(800);
R.push({ check: 'teleported to writing', state: await page.evaluate(() => ({ path: location.pathname, current: window.__dsh.getCurrent() })) });

// return to space near writing first
await page.click('.hud-btn--return');
await page.waitForTimeout(1200);
const ok = await aimAt('hub');
R.push({ check: 'hub hoverable from writing', ok });
const h = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.click(h.hub.x, h.hub.y);
await page.waitForTimeout(4600);
const hubArrival = await page.evaluate(() => ({
  path: location.pathname,
  mapOpen: !document.querySelector('.map').hidden,
  paused: window.__dsh.getState().paused,
  current: window.__dsh.getCurrent(),
}));
R.push({ check: 'warp to hub -> space, map NOT auto-opened', ...hubArrival });

// C. Map via button still opens; map node click still warps
await page.click('.hud-btn[data-action="map"]');
await page.waitForTimeout(500);
R.push({ check: 'map opens via button', state: await page.evaluate(() => ({ mapOpen: !document.querySelector('.map').hidden, paused: window.__dsh.getState().paused })) });
await page.fill('.map__search', 'vin');
await page.waitForTimeout(400);
const c = await page.evaluate(() => {
  const r = document.querySelector('.map__canvas').getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 - 50 };
});
await page.mouse.click(c.x, c.y);
await page.waitForTimeout(1200);
R.push({ check: 'map click warps', state: await page.evaluate(() => ({ mapClosed: document.querySelector('.map').hidden, speed: +window.__dsh.getState().warpSpeed.toFixed(2), jumping: window.__dsh.getState().jumping })) });
await page.waitForTimeout(3400);
R.push({ check: 'map jump arrived', state: await page.evaluate(() => ({ path: location.pathname })) });

console.log(JSON.stringify(R, null, 1));
await browser.close();
