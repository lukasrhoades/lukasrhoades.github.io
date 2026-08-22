import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:5173/vin', { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
const body = await page.evaluate(() => ({
  hasH1: !!document.querySelector('.page__body h1'),
  hasLink: !!document.querySelector('.page__body a[data-jump]'),
  linkText: document.querySelector('.page__body a[data-jump]')?.textContent,
  placeholder: document.querySelector('.page__body')?.textContent.includes('shell'),
}));
console.log('VIN BODY', JSON.stringify(body));
// click the wiki-link -> should travel (warp) to /sicp-learning
await page.click('.page__body a[data-jump]');
await page.waitForTimeout(4600);
console.log('AFTER LINK CLICK', JSON.stringify(await page.evaluate(() => ({ path: location.pathname, page: !!document.querySelector('.page') }))));
await browser.close();
