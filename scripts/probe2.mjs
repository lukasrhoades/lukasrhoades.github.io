import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const q1 = await page.evaluate(() => window.__dsh.getState());
// NO input at all — sample the camera over 3 seconds
const samples = [];
for (let i = 0; i < 7; i++) {
  await page.waitForTimeout(500);
  samples.push(await page.evaluate(() => window.__dsh.getCameraQ()));
}
console.log(JSON.stringify({ q1: { roll: q1.rollDeg }, samples }, null, 1));
await browser.close();
