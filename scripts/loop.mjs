import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));

async function waitFor(cond, timeoutMs = 9000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (await cond()) return true;
    await page.waitForTimeout(200);
  }
  return false;
}

const results = [];
for (let run = 1; run <= 5; run++) {
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1300);
  const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
  await page.mouse.move(pos.writing.x, pos.writing.y);
  await page.waitForTimeout(400);
  for (let i = 0; i < 6; i++) {
    if ((await page.evaluate(() => window.__dsh.getHovered())) === 'writing') break;
    const p2 = await page.evaluate(() => window.__dsh.getScreenPositions());
    await page.mouse.move(p2.writing.x, p2.writing.y);
    await page.waitForTimeout(200);
  }
  await page.mouse.click(pos.writing.x, pos.writing.y);

  const arrived = await waitFor(async () => {
    const s = await page.evaluate(() => ({
      path: location.pathname,
      op: document.querySelector('.page') ? getComputedStyle(document.querySelector('.page')).opacity : null,
    }));
    return s.path === '/writing' && s.op !== null && parseFloat(s.op) > 0.99;
  });
  const arrivedOp = await page.evaluate(() => {
    const p = document.querySelector('.page');
    return p ? getComputedStyle(p).opacity : null;
  });

  let returned = false;
  if (arrived) {
    await page.click('.hud-btn--return');
    returned = await waitFor(async () => (await page.evaluate(() => location.pathname)) === '/');
  }
  results.push({ run, arrived, arrivedOp, returned });
  console.log('run', run, JSON.stringify({ arrived, arrivedOp, returned }));
}
const bad = results.filter((r) => !r.arrived || !r.returned || (r.arrivedOp !== null && parseFloat(r.arrivedOp) < 0.99));
console.log(bad.length === 0 ? 'ALL 5 RUNS OK' : bad.length + ' RUNS FAILED');
await browser.close();
