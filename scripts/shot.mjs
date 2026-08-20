// Screenshot harness: capture the site at various moments.
// Usage: node scripts/shot.mjs <out-dir> <scenario>
// scenarios: idle | warp | hover | page | warp-mid | warp-end | return
import { chromium } from 'playwright';

const [, , OUT = 'shots', SCENARIO = 'idle'] = process.argv;
const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
import { mkdirSync } from 'node:fs';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

await page.goto(BASE + '/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);

async function shot(name) {
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log('saved', `${OUT}/${name}.png`);
}

switch (SCENARIO) {
  case 'idle': {
    await shot('01-idle');
    break;
  }
  case 'hover': {
    // Move pointer to the hub system (center of screen, slight up).
    await page.mouse.move(720, 430);
    await page.waitForTimeout(700);
    await shot('02-hover');
    break;
  }
  case 'warp': {
    // Click the hub to start a jump; capture mid-warp.
    await page.mouse.move(720, 430);
    await page.waitForTimeout(400);
    await page.mouse.click(720, 430);
    await page.waitForTimeout(1400); // boost + cruise
    await shot('03-warp-mid');
    await page.waitForTimeout(700);
    await shot('04-warp-late');
    await page.waitForTimeout(900);
    await shot('05-page');
    break;
  }
  case 'page': {
    await page.goto(BASE + '/about', { waitUntil: 'networkidle' });
    await page.waitForTimeout(900);
    await shot('06-page-about');
    break;
  }
}

console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no page errors');
await browser.close();
