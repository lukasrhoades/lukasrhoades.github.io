import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));

const state = () => page.evaluate(() => ({
  path: location.pathname,
  hasPage: !!document.querySelector('.page'),
  title: document.title,
  ...window.__dsh.getState(),
  ring: document.querySelector('.hover-layer')?.classList.contains('is-visible') ?? false,
  label: document.querySelector('.jump-label')?.textContent ?? '',
  palette: !document.querySelector('.palette')?.hidden,
}));

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
console.log('SYSTEM POSITIONS', JSON.stringify(pos));

// hover the writing system precisely
const w = pos.writing;
await page.mouse.move(w.x, w.y);
await page.waitForTimeout(600);
console.log('HOVER-WRITING', JSON.stringify(await state()));
await page.screenshot({ path: 'shots/jump-03-hover.png' });

await page.mouse.click(w.x, w.y);
await page.waitForTimeout(750);
console.log('BOOST-750ms', JSON.stringify(await state()));
await page.screenshot({ path: 'shots/jump-04-boost.png' });
await page.waitForTimeout(1100);
console.log('CRUISE-1850ms', JSON.stringify(await state()));
await page.screenshot({ path: 'shots/jump-05-cruise.png' });
await page.waitForTimeout(1300);
console.log('ARRIVED-3150ms', JSON.stringify(await state()));
await page.screenshot({ path: 'shots/jump-06-arrived.png' });
await page.waitForTimeout(700);
console.log('SETTLED', JSON.stringify(await state()));

// return to space
await page.click('.hud-btn--return');
await page.waitForTimeout(1600);
console.log('RETURNED', JSON.stringify(await state()));
await page.screenshot({ path: 'shots/jump-07-returned.png' });
await browser.close();
