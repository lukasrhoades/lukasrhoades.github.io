import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1300);
const pos = await page.evaluate(() => {
  const p = window.__dsh.getScreenPositions();
  return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, [Math.round(v.x), Math.round(v.y), +v.z.toFixed(3)]]));
});
console.log(JSON.stringify(pos, null, 1));
await browser.close();
