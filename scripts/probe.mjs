import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', (m) => console.log('PAGE[' + m.type() + ']', m.text().slice(0, 200)));
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);

async function snap(label) {
  const state = await page.evaluate(() => ({
    hasCanvas: !!document.querySelector('canvas#space-canvas'),
    noCanvas: document.body.classList.contains('no-canvas'),
    intro: !!document.querySelector('.intro'),
  }));
  console.log(label, JSON.stringify(state));
  await page.screenshot({ path: 'shots/probe-' + label + '.png' });
}

await snap('idle');
await page.evaluate(() => window.__dsh.setWarp(1, 1));
await page.waitForTimeout(500);
await snap('speed1');
await page.evaluate(() => window.__dsh.setWarp(0.5, 1));
await page.waitForTimeout(500);
await snap('speed05');
await page.evaluate(() => window.__dsh.setWarp(0, 1));
await page.waitForTimeout(300);
await snap('speed0');
await browser.close();
