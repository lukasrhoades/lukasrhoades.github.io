import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const R = [];

const q = () => page.evaluate(() => window.__dsh.getCameraQ());
const frontSys = () => page.evaluate(() => {
  const s = window.__dsh.getScreenPositions();
  let best = null, bd = 1e9;
  for (const [id, p] of Object.entries(s)) {
    if (p.z < 1 && p.z > -1) {
      const d = Math.hypot(p.x - 720, p.y - 450);
      if (d < bd) { bd = d; best = id; }
    }
  }
  return best;
});

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1400);

// 1. Zero input: perfectly still
const a0 = await q();
await page.waitForTimeout(1500);
const a1 = await q();
R.push({ check: 'zero input: camera still', dq: +Math.hypot(a1.x - a0.x, a1.y - a0.y, a1.z - a0.z, a1.w - a0.w).toFixed(5) });

// 2. Switch direction instantly: glide right then left, track a system
let sys = await frontSys();
const r0 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], sys);
await page.mouse.move(1420, 450);
await page.waitForTimeout(900);
const r1 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], sys);
await page.mouse.move(60, 450); // switch to left edge — no waiting
await page.waitForTimeout(500);
const l1 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], sys);
await page.waitForTimeout(900);
const l2 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], sys);
R.push({ check: 'right glide -> instant left glide (scene reverses)', right: [Math.round(r0.x), Math.round(r1.x)], left: [Math.round(l1.x), Math.round(l2.x)], ok: r1.x < r0.x && l2.x > l1.x });

// 3. Up always pans up: track a system while gliding up
sys = await frontSys();
const u1 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], sys);
await page.mouse.move(720, 15);
await page.waitForTimeout(900);
const u2 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], sys);
R.push({ check: 'glide up: scene moves down', y1: Math.round(u1.y), y2: Math.round(u2.y), ok: u2.y > u1.y });

// 4. Roll stays near zero after mixed glides
await page.mouse.move(1420, 15);
await page.waitForTimeout(2500);
const roll = await page.evaluate(() => window.__dsh.getState().rollDeg);
await page.waitForTimeout(1000);
const roll2 = await page.evaluate(() => window.__dsh.getState().rollDeg);
R.push({ check: 'roll low after mixed glides', roll: +roll.toFixed(2), roll2: +roll2.toFixed(2) });

// 5. Hover while gliding + jump
await page.mouse.move(720, 450);
await page.waitForTimeout(600);
let okH = false;
for (let i = 0; i < 10; i++) {
  const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
  await page.mouse.move(pos.writing.x, pos.writing.y);
  await page.waitForTimeout(150);
  if ((await page.evaluate((x) => window.__dsh.getHovered(), 'writing')) === 'writing') { okH = true; break; }
}
const ringOn = await page.evaluate(() => document.querySelector('.hover-layer').classList.contains('is-visible'));
const w = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.click(w.writing.x, w.writing.y);
await page.waitForTimeout(4600);
R.push({ check: 'hover + jump', okH, ringOn, state: await page.evaluate(() => ({ path: location.pathname })) });

console.log(JSON.stringify(R, null, 1));
await browser.close();
