import { chromium } from 'playwright';
const browser = await chromium.launch();
const errs = [];
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 120)); });

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1600);
const root = await page.evaluate(() => ({
  canvas: !!document.querySelector('#space-canvas'),
  visibleMarkers: [...document.querySelectorAll('.sys-marker')].filter((m) => parseFloat(m.style.opacity) > 0.05).length,
  hud: !!document.querySelector('.hud-btn[data-action="map"]'),
  hasDsh: typeof window.__dsh !== 'undefined', // must be absent in prod
}));
console.log('ROOT', JSON.stringify(root));

await page.goto('http://localhost:4173/about', { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
const about = await page.evaluate(() => ({
  page: !!document.querySelector('.page'),
  title: document.title,
  op: document.querySelector('.page') ? getComputedStyle(document.querySelector('.page')).opacity : null,
}));
console.log('ABOUT', JSON.stringify(about));

await page.keyboard.press('Meta+k');
await page.waitForTimeout(300);
await page.fill('.palette__input', 'resume');
await page.waitForTimeout(300);
console.log('PALETTE', JSON.stringify({ open: await page.evaluate(() => !document.querySelector('.palette').hidden), items: await page.evaluate(() => document.querySelectorAll('.palette__item').length) }));

console.log(errs.length ? 'ERR:\n' + errs.join('\n') : 'NO ERRORS');
await browser.close();
