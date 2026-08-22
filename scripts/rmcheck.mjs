import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
const res = await page.evaluate(() => ({
  still: matchMedia('(prefers-reduced-motion: reduce)').matches,
  visibleMarkers: [...document.querySelectorAll('.sys-marker')].filter((m) => parseFloat(m.style.opacity) > 0.05).length,
  intro: !!document.querySelector('.intro'),
}));
console.log('REDUCED-MOTION', JSON.stringify(res));
await browser.close();
