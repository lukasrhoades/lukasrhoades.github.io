import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
const rm = await page.evaluate(() => ({
  still: matchMedia('(prefers-reduced-motion: reduce)').matches,
  intro: !!document.querySelector('.intro'),
  canvas: !!document.querySelector('canvas#space-canvas'),
}));
console.log('reduced-motion state:', JSON.stringify(rm));
// click a system — should navigate instantly (no pan, no warp)
const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.move(pos.writing.x, pos.writing.y);
await page.waitForTimeout(300);
await page.mouse.click(pos.writing.x, pos.writing.y);
await page.waitForTimeout(600);
const after = await page.evaluate(() => ({ path: location.pathname, op: getComputedStyle(document.querySelector('.page')).opacity }));
console.log('after click (instant):', JSON.stringify(after));
await browser.close();
