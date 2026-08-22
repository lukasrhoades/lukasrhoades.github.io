import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1800);
await page.screenshot({ path: 'shots/bs-front.png' });
// spin ~180 degrees (max yaw rate 0.62 rad/s, 180 deg = pi rad -> ~5.1s)
await page.mouse.move(1420, 450);
await page.waitForTimeout(5300);
await page.screenshot({ path: 'shots/bs-back.png' });
await browser.close();
