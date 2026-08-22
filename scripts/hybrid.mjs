import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const R = [];

const frontSystem = async () => {
  return page.evaluate(() => {
    const s = window.__dsh.getScreenPositions();
    let best = null, bd = Infinity;
    for (const [id, p] of Object.entries(s)) {
      if (p.z < 1 && p.z > -1) {
        const d = Math.hypot(p.x - 720, p.y - 450);
        if (d < bd) { bd = d; best = id; }
      }
    }
    return best;
  });
};

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1400);

// 0. Zero input: camera must be perfectly still (no drift)
const q0 = await page.evaluate(() => window.__dsh.getCameraQ());
await page.waitForTimeout(2000);
const q1 = await page.evaluate(() => window.__dsh.getCameraQ());
const dq = Math.hypot(q1.x - q0.x, q1.y - q0.y, q1.z - q0.z, q1.w - q0.w);
R.push({ check: 'zero input: camera still', quatDelta: +dq.toFixed(5), ok: dq < 0.001 });

// 1. Edge hold: hold cursor at the right edge -> view keeps turning right
let id = await frontSystem();
const hx1 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
await page.mouse.move(1420, 450);
await page.waitForTimeout(1500); // glide for 1.5s
const hx2 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
R.push({ check: 'edge hold right: scene keeps sliding left', x1: Math.round(hx1.x), x2: Math.round(hx2.x), ok: hx2.x < hx1.x });

// 2. Edge hold is proportional: deeper into the edge -> faster
await page.mouse.move(1100, 450); // shallow edge
const s1 = await page.evaluate(() => window.__dsh.getCameraQ());
await page.waitForTimeout(800);
const s2 = await page.evaluate(() => window.__dsh.getCameraQ());
const rateShallow = Math.hypot(s2.x - s1.x, s2.y - s1.y, s2.z - s1.z);
await page.mouse.move(1420, 450); // deep edge
const s3 = await page.evaluate(() => window.__dsh.getCameraQ());
await page.waitForTimeout(800);
const s4 = await page.evaluate(() => window.__dsh.getCameraQ());
const rateDeep = Math.hypot(s4.x - s3.x, s4.y - s3.y, s4.z - s3.z);
R.push({ check: 'edge glide proportional to depth', shallow: +rateShallow.toFixed(4), deep: +rateDeep.toFixed(4), ok: rateDeep > rateShallow * 1.5 });

// 3. Dead zone: cursor at center -> no glide
const c1 = await page.evaluate(() => window.__dsh.getCameraQ());
await page.mouse.move(720, 450);
await page.waitForTimeout(1000);
const c2 = await page.evaluate(() => window.__dsh.getCameraQ());
const dc = Math.hypot(c2.x - c1.x, c2.y - c1.y, c2.z - c1.z);
R.push({ check: 'dead zone: still at center', quatDelta: +dc.toFixed(5), ok: dc < 0.001 });

// 4. Deltas still work: quick right move pans right (scene left)
id = await frontSystem();
const d1 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
await page.mouse.move(900, 450);
await page.waitForTimeout(300);
const d2 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
R.push({ check: 'delta pan still works', x1: Math.round(d1.x), x2: Math.round(d2.x), ok: d2.x < d1.x });

// 5. Roll stays near zero after edge-hold turns (roll cancellation)
await page.mouse.move(1420, 60); // corner
await page.waitForTimeout(2500);
const roll = await page.evaluate(() => window.__dsh.getState().rollDeg);
await page.waitForTimeout(1000);
const roll2 = await page.evaluate(() => window.__dsh.getState().rollDeg);
R.push({ check: 'roll stays low through edge turns', rollMid: +roll.toFixed(1), rollSettled: +roll2.toFixed(1), ok: roll2 < 4 });

// 6. Full jump still works
const w = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.move(720, 450);
await page.waitForTimeout(400);
let okH = false;
for (let i = 0; i < 8; i++) {
  const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
  await page.mouse.move(pos.writing.x, pos.writing.y);
  await page.waitForTimeout(200);
  if ((await page.evaluate((x) => window.__dsh.getHovered(), 'writing')) === 'writing') { okH = true; break; }
}
const w2 = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.click(w2.writing.x, w2.writing.y);
await page.waitForTimeout(4600);
R.push({ check: 'jump arrives', hover: okH, state: await page.evaluate(() => ({ path: location.pathname, paused: window.__dsh.getState().paused })) });

console.log(JSON.stringify(R, null, 1));
await browser.close();
