import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
const w = pos.writing;
await page.mouse.move(w.x, w.y);
await page.waitForTimeout(400);
for (let i = 0; i < 5; i++) {
  if ((await page.evaluate(() => window.__dsh.getHovered())) === 'writing') break;
  const p2 = await page.evaluate(() => window.__dsh.getScreenPositions());
  await page.mouse.move(p2.writing.x, p2.writing.y);
  await page.waitForTimeout(200);
}
await page.mouse.click(w.x, w.y);
await page.waitForTimeout(2400);
const info = await page.evaluate(() => {
  const p = document.querySelector('.page');
  const anims = (p ? p.getAnimations() : []).map((a) => ({ playState: a.playState, currentTime: String(a.currentTime) }));
  return { path: location.pathname, hasPage: !!p, anims, opacity: p ? getComputedStyle(p).opacity : null };
});
console.log('AT ARRIVAL', JSON.stringify(info));
await page.waitForTimeout(1500);
const info2 = await page.evaluate(() => {
  const p = document.querySelector('.page');
  const anims = (p ? p.getAnimations() : []).map((a) => ({ playState: a.playState, currentTime: String(a.currentTime) }));
  return { anims, opacity: p ? getComputedStyle(p).opacity : null };
});
console.log('1.5s later', JSON.stringify(info2));
await browser.close();
