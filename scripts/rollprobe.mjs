import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1300);

const roll = () => page.evaluate(() => window.__dsh.getState().rollDeg);

async function hold(x, y, ms) {
  await page.mouse.move(x, y);
  await page.waitForTimeout(ms);
}
async function sample(ms, n) {
  const r = [];
  for (let i = 0; i < n; i++) { r.push((await roll()).toFixed(1)); await page.waitForTimeout(ms); }
  return r;
}

// Reset
await page.mouse.move(720, 450);
await page.waitForTimeout(1200);

console.log('--- SINGLE AXIS: right -> left ---');
await hold(1420, 450, 2000);           // hold right
await page.mouse.move(40, 450);        // swap to left
console.log('swap roll samples:', await sample(150, 8));

// reset by holding center
await page.mouse.move(720, 450);
await page.waitForTimeout(1500);

console.log('--- DIAGONAL CORNER: top-right -> top-left ---');
await hold(1420, 15, 2000);            // hold top-right (yaw+pitch max)
await page.mouse.move(40, 15);         // swap to top-left (yaw flips, pitch stays)
console.log('swap roll samples:', await sample(150, 10));

await page.mouse.move(720, 450);
await page.waitForTimeout(1500);

console.log('--- STEADY corner hold (top-right) peak ---');
await hold(1420, 15, 4000);
const steady = [];
for (let i = 0; i < 10; i++) { steady.push(parseFloat(await roll())); await page.waitForTimeout(200); }
console.log('steady roll peak:', Math.max(...steady).toFixed(1), 'deg');

await browser.close();
