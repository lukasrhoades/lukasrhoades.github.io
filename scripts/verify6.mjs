import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const R = [];

async function aimAt(id) {
  for (let i = 0; i < 8; i++) {
    const p = await page.evaluate(() => window.__dsh.getScreenPositions());
    await page.mouse.move(p[id].x, p[id].y);
    await page.waitForTimeout(250);
    if ((await page.evaluate((x) => window.__dsh.getHovered(), id)) === id) return true;
  }
  return false;
}

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1400);
await aimAt('writing');
const w = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.click(w.writing.x, w.writing.y);
// sample at cruise (pan 950 + boost 650 = 1600ms) and late cruise (2000ms)
for (const t of [1750, 2100]) {
  await page.waitForTimeout(t - (t === 1750 ? 0 : 350));
  const s = await page.evaluate(() => {
    const p = window.__dsh.getScreenPositions();
    return { d: Math.round(Math.hypot(p.writing.x - 720, p.writing.y - 450)), speed: +window.__dsh.getState().warpSpeed.toFixed(2) };
  });
  R.push({ check: 'mid-warp pin t=' + t, ...s });
}
await page.waitForTimeout(3000);
// text well: computed style of the ::before
R.push({ check: 'text well', state: await page.evaluate(() => {
  const art = document.querySelector('.page__article');
  const cs = getComputedStyle(art, '::before');
  return { content: cs.content, bg: cs.backgroundImage.slice(0, 60), z: cs.zIndex };
}) });
console.log(JSON.stringify(R, null, 1));
await browser.close();
