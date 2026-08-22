import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1800);
await page.screenshot({ path: 'shots/idle-3d.png' });
// steer the view to the right to prove parallax/free look changes the field
const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.move(1380, 450);
await page.waitForTimeout(700);
await page.screenshot({ path: 'shots/idle-3d-lookright.png' });
const st = await page.evaluate(() => {
  const s = window.__dsh.getScreenPositions();
  return { hub: s.hub, writing: s.writing };
});
console.log('after look-right, hub screen pos:', JSON.stringify(st.hub));
await browser.close();
