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

// 1. Basic: move right 400px -> scene slides left (view turned right)
let id = await frontSystem();
let p1 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
await page.mouse.move(1120, 450);
await page.waitForTimeout(300);
let p2 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
R.push({ check: 'right pan moves scene left', x1: Math.round(p1.x), x2: Math.round(p2.x), ok: p2.x < p1.x });

// 2. Move up 300px -> scene slides down
p1 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
await page.mouse.move(1120, 150);
await page.waitForTimeout(300);
p2 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
R.push({ check: 'up pan moves scene down', y1: Math.round(p1.y), y2: Math.round(p2.y), ok: p2.y > p1.y });

// 3. Corner: move diagonally up-right -> scene moves down-left
p1 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
await page.mouse.move(1420, 80);
await page.waitForTimeout(400);
p2 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
R.push({ check: 'corner pan: scene down-left', x1: Math.round(p1.x), x2: Math.round(p2.x), y1: Math.round(p1.y), y2: Math.round(p2.y), okX: p2.x < p1.x, okY: p2.y > p1.y });

// 4. Roll stays near zero through a wild path (up-right alternations)
for (let i = 0; i < 12; i++) {
  await page.mouse.move(i % 2 ? 200 : 1300, i % 3 === 0 ? 120 : 780);
  await page.waitForTimeout(120);
}
const roll1 = await page.evaluate(() => window.__dsh.getState().rollDeg);
await page.waitForTimeout(1200); // let the correction settle
const roll2 = await page.evaluate(() => window.__dsh.getState().rollDeg);
R.push({ check: 'roll stays near zero after wild path', rollAfter: +roll1.toFixed(1), rollSettled: +roll2.toFixed(1) });

// 5. View is stationary when the cursor is stationary (no drift, no rates)
id = await frontSystem();
p1 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
await page.waitForTimeout(1500);
p2 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
R.push({ check: 'view still when cursor still', dx: Math.round(p2.x - p1.x), dy: Math.round(p2.y - p1.y) });

// 6. Hover ring still works and does NOT freeze: hover a system, then keep
//    moving the mouse — the view keeps panning
await page.evaluate(() => { window.__panProbe = { x: 720, y: 450 }; });
let hovered = null;
for (let i = 0; i < 10; i++) {
  const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
  // scan for a hoverable system in the middle band
  for (const [k, v] of Object.entries(pos)) {
    if (v.z < 1 && v.z > -1 && Math.abs(v.x - 720) < 500 && Math.abs(v.y - 450) < 320) {
      await page.mouse.move(v.x, v.y);
      await page.waitForTimeout(120);
      hovered = await page.evaluate((x) => window.__dsh.getHovered(), k);
      if (hovered === k) break;
    }
  }
  if (hovered) break;
  await page.mouse.move(720, 450);
  await page.waitForTimeout(100);
}
R.push({ check: 'hover engaged', hovered });
// now, WITHOUT moving off the system, does the view stay still (no freeze bug:
// the ring should not lock the camera — move slightly and the view pans)
const sysPos = hovered ? await page.evaluate((x) => window.__dsh.getScreenPositions()[x], hovered) : null;
const h1 = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.move(sysPos ? sysPos.x + 60 : 780, sysPos ? sysPos.y + 40 : 450); // small move over/off the ring
await page.waitForTimeout(200);
const h2 = await page.evaluate(() => window.__dsh.getScreenPositions());
R.push({ check: 'view pans while near/over hover (no freeze)', hubDx: Math.round(h2.hub.x - h1.hub.x) });

// 7. Jump still works end to end
const ok = await (async () => {
  for (let i = 0; i < 8; i++) {
    const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
    await page.mouse.move(pos.writing.x, pos.writing.y);
    await page.waitForTimeout(200);
    if ((await page.evaluate((x) => window.__dsh.getHovered(), 'writing')) === 'writing') return true;
  }
  return false;
})();
const w = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.click(w.writing.x, w.writing.y);
await page.waitForTimeout(4600);
R.push({ check: 'jump arrives', state: await page.evaluate(() => ({ path: location.pathname, paused: window.__dsh.getState().paused })) });

console.log(JSON.stringify(R, null, 1));
await browser.close();
