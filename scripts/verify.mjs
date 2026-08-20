import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const results = [];

for (let run = 1; run <= 3; run++) {
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1400);
  const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
  await page.mouse.move(pos.writing.x, pos.writing.y);
  await page.waitForTimeout(400);
  for (let i = 0; i < 6; i++) {
    if ((await page.evaluate(() => window.__dsh.getHovered())) === 'writing') break;
    const p2 = await page.evaluate(() => window.__dsh.getScreenPositions());
    await page.mouse.move(p2.writing.x, p2.writing.y);
    await page.waitForTimeout(200);
  }
  const before = await page.evaluate(() => window.__dsh.getScreenPositions());
  await page.mouse.click(pos.writing.x, pos.writing.y);

  // Sample the target's screen position through the pan (should converge to centre)
  const samples = [];
  for (const t of [300, 600, 900, 1250]) {
    await page.waitForTimeout(t - (samples.length ? [300,600,900,1250][samples.length - 1] : 0));
    const p = await page.evaluate(() => {
      const s = window.__dsh.getScreenPositions();
      const st = window.__dsh.getState();
      return { w: s.writing, speed: st.warpSpeed, quad: st.quadOpacity };
    });
    samples.push({ t, ...p });
  }
  const centerDist = Math.hypot(samples[2].w.x - 720, samples[2].w.y - 450);
  results.push({
    run,
    before: { x: Math.round(before.writing.x), y: Math.round(before.writing.y) },
    panSamples: samples.map((s) => ({ t: s.t, x: Math.round(s.w.x), y: Math.round(s.w.y), speed: +s.speed.toFixed(2) })),
    centerDistAtPanEnd: Math.round(centerDist),
    warpStarted: samples.some((s) => s.speed > 0.5),
  });
}
console.log(JSON.stringify(results, null, 1));

// One full loop with arrival + return assertions
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1400);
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
await page.waitForTimeout(950); // pan
await page.screenshot({ path: 'shots/v-pan-end.png' });
await page.waitForTimeout(700);
await page.screenshot({ path: 'shots/v-warp.png' });
await page.waitForTimeout(1600);
const arrived = await page.evaluate(() => ({ path: location.pathname, opacity: getComputedStyle(document.querySelector('.page')).opacity }));
console.log('ARRIVED', JSON.stringify(arrived));
await page.screenshot({ path: 'shots/v-arrived.png' });
await page.waitForTimeout(800);
await page.screenshot({ path: 'shots/v-page.png' });
await page.click('.hud-btn--return');
await page.waitForTimeout(1800);
const returned = await page.evaluate(() => ({ path: location.pathname, hasPage: !!document.querySelector('.page') }));
console.log('RETURNED', JSON.stringify(returned));
await page.screenshot({ path: 'shots/v-returned.png' });
await browser.close();
