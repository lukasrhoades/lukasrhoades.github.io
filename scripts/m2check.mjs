import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const R = [];

// deep links for every node type
for (const slug of ['/vin', '/sicp-learning', '/advent-of-code', '/writing/example-note', '/about']) {
  await page.goto('http://localhost:5173' + slug, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  R.push(await page.evaluate((s) => ({
    slug: s, page: !!document.querySelector('.page'),
    title: document.title, op: document.querySelector('.page') ? getComputedStyle(document.querySelector('.page')).opacity : null,
  }), slug));
}

// gating from writing: example-note reachable, vin not
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1300);
const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.move(pos.writing.x, pos.writing.y);
await page.waitForTimeout(300);
if ((await page.evaluate((x) => window.__dsh.getHovered(), 'writing')) === 'writing') {
  const p2 = await page.evaluate(() => window.__dsh.getScreenPositions());
  await page.mouse.move(p2['example-note'].x, p2['example-note'].y);
  await page.waitForTimeout(300);
  R.push({ check: 'writing -> example-note hoverable', hovered: await page.evaluate(() => window.__dsh.getHovered()) });
  const p3 = await page.evaluate(() => window.__dsh.getScreenPositions());
  await page.mouse.move(p3.vin.x, p3.vin.y);
  await page.waitForTimeout(300);
  R.push({ check: 'writing -> vin NOT hoverable', hovered: await page.evaluate(() => window.__dsh.getHovered()) });
} else {
  R.push({ check: 'writing hover', failed: true });
}

// map + palette
await page.click('.hud-btn[data-action="map"]');
await page.waitForTimeout(400);
R.push({ map: await page.evaluate(() => !document.querySelector('.map').hidden) });
await page.keyboard.press('Escape');
await page.keyboard.press('Meta+k');
await page.waitForTimeout(300);
await page.fill('.palette__input', 'sicp');
await page.waitForTimeout(300);
R.push({ paletteItems: await page.evaluate(() => document.querySelectorAll('.palette__item').length) });
console.log(JSON.stringify(R, null, 1));
await browser.close();
