import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:5173/vin', { waitUntil: 'networkidle' });
await page.waitForTimeout(700);
console.log('vin topics:', await page.evaluate(() => [...document.querySelectorAll('.topic-chip')].map((t) => t.textContent)));
await browser.close();
