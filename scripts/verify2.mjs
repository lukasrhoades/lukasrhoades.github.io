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

// 1. Reachability from hub
R.push({ check: 'hub->writing hoverable', ok: await aimAt('writing') });
const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.move(pos.vin.x, pos.vin.y);
await page.waitForTimeout(400);
R.push({ check: 'hub->vin NOT hoverable', hovered: await page.evaluate(() => window.__dsh.getHovered()) });
const markers = await page.evaluate(() => [...document.querySelectorAll('.sys-marker')].filter((el) => parseFloat(el.style.opacity) > 0.05).length);
R.push({ check: 'markers visible from hub (expect 5: hub+4 sections)', count: markers });

// 2. Unbounded pitch: keep steering up, pitch must keep increasing
const p0 = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.move(720, 60); // near top edge -> pitch up hard
await page.waitForTimeout(2500);
const p1 = await page.evaluate(() => window.__dsh.getScreenPositions());
R.push({ check: 'pitch keeps going (no top clamp)', hubYBefore: Math.round(p0.hub.y), hubYAfter: Math.round(p1.hub.y) });

// 3. Jump to writing
await page.mouse.move(720, 450); // reset center
await page.waitForTimeout(600);
const ok = await aimAt('writing');
R.push({ check: 'aim at writing again', ok });
const w = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.click(w.writing.x, w.writing.y);
await page.waitForTimeout(4600);
const onPage = await page.evaluate(() => ({
  path: location.pathname,
  paused: window.__dsh.getState().paused,
  systemsAlpha: window.__dsh.getState().systemsAlpha,
  pageOpacity: document.querySelector('.page') ? getComputedStyle(document.querySelector('.page')).opacity : null,
}));
R.push({ check: 'page shown + space paused + systems hidden', ...onPage });

// 4. Reachability from writing: essay-systems yes, about no
R.push({ check: 'current is writing', current: await page.evaluate(() => window.__dsh.getCurrent()) });
R.push({ check: 'writing->essay hoverable', ok: await aimAt('essay-systems') });
const pp = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.move(pp.about.x, pp.about.y);
await page.waitForTimeout(400);
R.push({ check: 'writing->about NOT hoverable', hovered: await page.evaluate(() => window.__dsh.getHovered()) });

// 5. Return: unpaused
await page.click('.hud-btn--return');
await page.waitForTimeout(2400);
R.push({ check: 'returned + unpaused', state: await page.evaluate(() => ({ path: location.pathname, paused: window.__dsh.getState().paused })) });

// 6. Star map: open, paused, canvas present; Esc closes, unpaused
await page.click('.hud-btn[data-action="map"]');
await page.waitForTimeout(600);
R.push({ check: 'map open + paused', state: await page.evaluate(() => ({ mapOpen: !document.querySelector('.map').hidden, paused: window.__dsh.getState().paused, canvas: !!document.querySelector('.map__canvas') })) });
await page.screenshot({ path: 'shots/map-open.png' });
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
R.push({ check: 'map closed + unpaused', state: await page.evaluate(() => ({ mapHidden: document.querySelector('.map').hidden, paused: window.__dsh.getState().paused })) });

console.log(JSON.stringify(R, null, 1));
await browser.close();
