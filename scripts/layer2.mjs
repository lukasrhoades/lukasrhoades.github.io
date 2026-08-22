import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:5173/writing', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const diag = await page.evaluate(() => {
  const p = document.querySelector('.page');
  const pos = window.__dsh.getScreenPositions();
  const w = pos.writing;
  const stack = document.elementsFromPoint(w.x, w.y).map((el) => el.tagName + '.' + String(el.className).split(' ').slice(0, 2).join('.'));
  return {
    pageOpacity: p ? getComputedStyle(p).opacity : null,
    pageZ: p ? getComputedStyle(p).zIndex : null,
    pageBg: p ? getComputedStyle(p).backgroundColor : null,
    canvasZ: getComputedStyle(document.querySelector('#space-canvas')).zIndex,
    pagesZ: getComputedStyle(document.querySelector('#pages')).zIndex,
    appZ: getComputedStyle(document.querySelector('#app')).zIndex,
    topAtSystem: stack.slice(0, 5),
  };
});
console.log(JSON.stringify(diag, null, 1));
await browser.close();
