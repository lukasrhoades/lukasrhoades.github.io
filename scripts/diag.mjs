import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
console.log('reduced-motion matches:', await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
const w = pos.writing;
await page.mouse.move(w.x, w.y);
await page.waitForTimeout(400);
await page.mouse.click(w.x, w.y);
await page.waitForTimeout(2600);
const diag = await page.evaluate(() => {
  const p = document.querySelector('.page');
  const cs = p ? getComputedStyle(p) : null;
  return {
    path: location.pathname,
    hasPage: !!p,
    pageClasses: p?.className ?? null,
    pageOpacity: cs?.opacity ?? null,
    pageDisplay: cs?.display ?? null,
    animName: cs?.animationName ?? null,
    animDur: cs?.animationDuration ?? null,
    animFill: cs?.animationFillMode ?? null,
  };
});
console.log('ARRIVED DIAG:', JSON.stringify(diag, null, 1));
await page.screenshot({ path: 'shots/diag-arrived.png' });
await browser.close();
