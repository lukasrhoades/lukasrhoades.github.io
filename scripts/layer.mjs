import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
const w = pos.writing;
await page.mouse.move(w.x, w.y);
await page.waitForTimeout(400);
for (let i = 0; i < 5; i++) {
  const h = await page.evaluate(() => window.__dsh.getHovered());
  if (h === 'writing') break;
  const p2 = await page.evaluate(() => window.__dsh.getScreenPositions());
  await page.mouse.move(p2.writing.x, p2.writing.y);
  await page.waitForTimeout(200);
}
await page.mouse.click(w.x, w.y);
await page.waitForTimeout(2800);
const d = await page.evaluate(() => {
  const p = document.querySelector('.page');
  const cs = p ? getComputedStyle(p) : null;
  return {
    path: location.pathname,
    classes: p?.className ?? null,
    opacity: cs?.opacity ?? null,
    zIndex: cs?.zIndex ?? null,
    position: cs?.position ?? null,
    rect: p ? p.getBoundingClientRect().toJSON() : null,
    inDom: !!p?.isConnected,
  };
});
console.log('DIAG', JSON.stringify(d, null, 1));
await page.screenshot({ path: 'shots/layer-01-with-canvas.png' });
await page.evaluate(() => document.querySelector('#space-canvas')?.remove());
await page.waitForTimeout(100);
await page.screenshot({ path: 'shots/layer-02-no-canvas.png' });
await browser.close();
