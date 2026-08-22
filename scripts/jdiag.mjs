import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('PAGE[' + m.type() + ']', m.text().slice(0, 200)); });
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1400);
const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.move(pos.writing.x, pos.writing.y);
await page.waitForTimeout(400);
console.log('hovered:', await page.evaluate(() => window.__dsh.getHovered()));
await page.mouse.click(pos.writing.x, pos.writing.y);
for (const t of [500, 1500, 2600, 3600, 4600]) {
  await page.waitForTimeout(t - (t === 500 ? 0 : [500,1500,2600,3600,4600][[500,1500,2600,3600,4600].indexOf(t) - 1]));
  const s = await page.evaluate(() => ({
    path: location.pathname,
    speed: +window.__dsh.getState().warpSpeed.toFixed(2),
    jumping: window.__dsh.getState().jumping,
    appJump: window.__dsh.getState().appJumping,
    lastClick: window.__lastClick,
    lastTravel: window.__lastTravel,
    paused: window.__dsh.getState().paused,
    hasPage: !!document.querySelector('.page'),
  }));
  console.log('t=' + t, JSON.stringify(s));
}
await browser.close();
