import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const shot = (n) => page.screenshot({ path: 'shots/f-' + n + '.png' }).then(() => console.log('shot', n));

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await shot('01-idle');

// aim with verification: move until the system is hovered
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
console.log('hovered:', await page.evaluate(() => window.__dsh.getHovered()));
await shot('02-hover');

await page.mouse.click(w.x, w.y);
await page.waitForTimeout(1000);
await shot('03-boost');
await page.waitForTimeout(900);
await shot('04-cruise');
await page.waitForTimeout(1100);
await shot('05-arrived');
await page.waitForTimeout(700);
await shot('06-page');
console.log('page state:', JSON.stringify(await page.evaluate(() => ({ path: location.pathname, hasPage: !!document.querySelector('.page') }))));

await page.click('.hud-btn--return');
await page.waitForTimeout(1700);
await shot('07-returned');
await browser.close();
