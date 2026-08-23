import { chromium } from 'playwright';

const BASE = 'http://localhost:5199';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 1400 } });
page.on('console', (m) => { if (m.type() === 'error') console.log('[console.error]', m.text()); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));

// --- rest of site unaffected ---
for (const route of ['/', '/about', '/vin']) {
  await page.goto(BASE + route, { waitUntil: 'networkidle' });
  const h1 = await page.locator('h1').first().textContent().catch(() => null);
  console.log(`route ${route}: h1=${JSON.stringify(h1)}`);
}

// --- vin demo ---
await page.goto(BASE + '/vin', { waitUntil: 'networkidle' });
await page.waitForSelector('.vin-demo__term .xterm-rows', { timeout: 30000 });
await page.waitForTimeout(3000);
await page.screenshot({ path: '/tmp/vin-1-boot.png' });

const termText = () => page.evaluate(() => {
  const rows = document.querySelectorAll('.vin-demo__term .xterm-rows > div');
  return Array.from(rows).map((r) => r.textContent ?? '').join('\n');
});

console.log('--- boot ---\n' + (await termText()));

await page.click('.vin-demo__term');
await page.keyboard.type('i', { delay: 50 });
await page.waitForTimeout(400);
await page.keyboard.type('-- typed by Playwright', { delay: 20 });
await page.waitForTimeout(800);
await page.screenshot({ path: '/tmp/vin-2-insert.png' });
let t = await termText();
if (!t.includes('-- typed by Playwright')) throw new Error('typed text did not render');
console.log('insert-mode typing renders ✓');

await page.keyboard.press('Escape');
await page.waitForTimeout(400);
await page.keyboard.press('h');
await page.keyboard.press('l');
await page.waitForTimeout(500);
await page.screenshot({ path: '/tmp/vin-3-normal.png' });
t = await termText();
console.log('--- normal mode ---\n' + t);

// scripted playback button
await page.click('[data-vin="demo"]');
await page.waitForTimeout(6000);
await page.screenshot({ path: '/tmp/vin-4-playback.png' });
t = await termText();
console.log('--- after playback ---\n' + t.slice(0, 600));
if (!t.includes('int answer = 42;')) throw new Error('playback text missing');

await page.click('[data-vin="reset"]');
await page.waitForTimeout(2500);
t = await termText();
// Reset reboots the editor, which re-opens demo.c — the rebooted screen shows
// the file's first line and the status bar (not the empty-file welcome tildes).
if (!t.includes('/*** includes ***/') || !t.includes('demo.c')) {
  throw new Error('reset did not reboot editor into demo.c');
}
console.log('VIN DEMO OK');
await browser.close();
