import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1300);

// From the hub: example-note must NOT be hoverable (one-hop rule)
const p0 = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.move(p0['example-note'].x, p0['example-note'].y);
await page.waitForTimeout(300);
console.log('hub -> example-note hovered (should be null):', await page.evaluate(() => window.__dsh.getHovered()));

// Teleport to Writing (Cmd-K), then return to space -> current node = writing
await page.keyboard.press('Meta+k');
await page.waitForTimeout(300);
await page.fill('.palette__input', 'writing');
await page.waitForTimeout(300);
await page.keyboard.press('Enter');
await page.waitForTimeout(800);
await page.click('.hud-btn--return');
await page.waitForTimeout(1400);

// Now at writing: example-note must be hoverable, vin must not
let ok = false;
for (let i = 0; i < 12; i++) {
  const p = await page.evaluate(() => window.__dsh.getScreenPositions());
  await page.mouse.move(p['example-note'].x, p['example-note'].y);
  await page.waitForTimeout(200);
  if ((await page.evaluate(() => window.__dsh.getHovered())) === 'example-note') { ok = true; break; }
}
console.log('writing -> example-note hovered:', ok);
const pv = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.move(pv.vin.x, pv.vin.y);
await page.waitForTimeout(300);
console.log('writing -> vin hovered (should be null):', await page.evaluate(() => window.__dsh.getHovered()));
await browser.close();
