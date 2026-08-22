import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const R = [];

async function aimAt(id) {
  for (let i = 0; i < 12; i++) {
    const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
    await page.mouse.move(pos[id].x, pos[id].y);
    await page.waitForTimeout(180);
    if ((await page.evaluate((x) => window.__dsh.getHovered(), id)) === id) return true;
  }
  return false;
}

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1400);

// sticky ring: hover writing, then nudge the cursor off — ring persists within 72px
const ok1 = await aimAt('writing');
R.push({ check: 'hover writing', ok1 });
if (ok1) {
  const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
  await page.mouse.move(pos.writing.x + 45, pos.writing.y + 20); // within 72px
  await page.waitForTimeout(300);
  const still = await page.evaluate(() => window.__dsh.getHovered());
  R.push({ check: 'ring sticky after nudge', still, ok: still === 'writing' });
  await page.mouse.move(pos.writing.x + 120, pos.writing.y + 90); // beyond 72px
  await page.waitForTimeout(300);
  const gone = await page.evaluate(() => window.__dsh.getHovered());
  R.push({ check: 'ring releases beyond radius', gone, ok: gone !== 'writing' });
}

// full jump
await aimAt('writing');
const w = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.click(w.writing.x, w.writing.y);
await page.waitForTimeout(4600);
R.push({ check: 'jump arrives', state: await page.evaluate(() => ({ path: location.pathname, paused: window.__dsh.getState().paused })) });

// roll after a long mixed glide
await page.click('.hud-btn--return');
await page.waitForTimeout(1500);
await page.mouse.move(1420, 15);
await page.waitForTimeout(3000);
const roll = await page.evaluate(() => window.__dsh.getState().rollDeg);
await page.waitForTimeout(900);
const roll2 = await page.evaluate(() => window.__dsh.getState().rollDeg);
R.push({ check: 'roll stays low', roll: +roll.toFixed(1), roll2: +roll2.toFixed(1) });

// zero-input still
const z0 = await page.evaluate(() => window.__dsh.getCameraQ());
await page.waitForTimeout(1500);
const z1 = await page.evaluate(() => window.__dsh.getCameraQ());
R.push({ check: 'zero input still', dq: +Math.hypot(z1.x - z0.x, z1.y - z0.y, z1.z - z0.z).toFixed(5) });

console.log(JSON.stringify(R, null, 1));
await browser.close();
