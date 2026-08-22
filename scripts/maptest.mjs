import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page.click('.hud-btn[data-action="map"]');
await page.waitForTimeout(500);

// search "vin": pans the view so vin sits at (w/2, h/2-50)
await page.fill('.map__search', 'vin');
await page.waitForTimeout(500);
const pos = await page.evaluate(() => {
  const r = document.querySelector('.map__canvas').getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 - 50 };
});
await page.mouse.click(pos.x, pos.y);
await page.waitForTimeout(300);
const afterClick = await page.evaluate(() => ({
  mapHidden: document.querySelector('.map').hidden,
  paused: window.__dsh.getState().paused,
  travel: window.__lastTravel,
}));
console.log('CLICK-VIN', JSON.stringify(afterClick));
await page.waitForTimeout(2000);
console.log('AFTER', JSON.stringify(await page.evaluate(() => ({ path: location.pathname }))));
await browser.close();
