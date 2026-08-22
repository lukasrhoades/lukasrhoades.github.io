import { chromium } from 'playwright';
const browser = await chromium.launch();
// Force WebGL to fail: block the context
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript(() => {
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...a) {
    if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') return null;
    return orig.call(this, type, ...a);
  };
});
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
const noGl = await page.evaluate(() => ({
  noCanvas: document.body.classList.contains('no-canvas'),
  fallbackShown: getComputedStyle(document.querySelector('.fallback')).display !== 'none',
  hasMapBtn: !!document.querySelector('.hud-btn[data-action="map"]'),
}));
console.log('NO-WEBGL', JSON.stringify(noGl));

// Reduced motion
const page2 = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
await page2.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page2.waitForTimeout(800);
const rm = await page2.evaluate(() => ({ still: matchMedia('(prefers-reduced-motion: reduce)').matches, intro: !!document.querySelector('.intro') }));
console.log('REDUCED-MOTION', JSON.stringify(rm));
await browser.close();
