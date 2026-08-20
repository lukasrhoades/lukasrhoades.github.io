import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:5173/about', { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
const info = await page.evaluate(() => {
  const p = document.querySelector('.page');
  const anims = (p ? p.getAnimations() : []).map((a) => {
    const t = a.effect ? a.effect.getTiming() : null;
    return { playState: a.playState, currentTime: String(a.currentTime), duration: t ? String(t.duration) : null, delay: t ? String(t.delay) : null };
  });
  return { anims, opacity: getComputedStyle(p).opacity, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches };
});
console.log('DEEPLINK', JSON.stringify(info));
await page.waitForTimeout(1500);
const info2 = await page.evaluate(() => {
  const p = document.querySelector('.page');
  const anims = (p ? p.getAnimations() : []).map((a) => ({ playState: a.playState, currentTime: String(a.currentTime) }));
  return { anims, opacity: getComputedStyle(p).opacity };
});
console.log('1.5s later', JSON.stringify(info2));
await browser.close();
