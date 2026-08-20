import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const R = [];

const frontSystem = async () => {
  // system nearest screen centre with a valid (in-front) projection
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

// Pitch over the top twice, tracking the front-most system through the turn
await page.mouse.move(720, 20);
await page.waitForTimeout(6000); // ~2.5 rad, past the pole
let id = await frontSystem();
let p1 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
await page.waitForTimeout(700);
let p2 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
R.push({ check: 'past pole: steering up keeps moving the scene down', id, y1: Math.round(p1.y), y2: Math.round(p2.y), correct: p2.y > p1.y });

await page.waitForTimeout(6000); // another 2.5 rad
id = await frontSystem();
p1 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
await page.waitForTimeout(700);
p2 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
R.push({ check: 'over two poles: still monotonic, no inversion', id, y1: Math.round(p1.y), y2: Math.round(p2.y), correct: p2.y > p1.y });

// Yaw: spin ~3 full turns, then verify steering right still slides the scene left
await page.mouse.move(1420, 450);
await page.waitForTimeout(9000); // ~5.6 rad
await page.waitForTimeout(9000); // another ~5.6 rad — well over 2 full turns total
id = await frontSystem();
p1 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
await page.waitForTimeout(700);
p2 = await page.evaluate((x) => window.__dsh.getScreenPositions()[x], id);
R.push({ check: 'yaw after 3+ turns: scene slides left while steering right', id, x1: Math.round(p1.x), x2: Math.round(p2.x), correct: p2.x < p1.x });

// Shortest-path pan from a far orientation via the map: click hub on the map
await page.mouse.move(720, 450);
await page.waitForTimeout(500);
await page.click('.hud-btn[data-action="map"]');
await page.waitForTimeout(600);
// use search to pan the map to the hub, then click it (click always lands)
await page.fill('.map__search', 'hub');
await page.waitForTimeout(400);
const c = await page.evaluate(() => {
  const r = document.querySelector('.map__canvas').getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 - 50 };
});
await page.mouse.click(c.x, c.y);
await page.waitForTimeout(200);
const samples = [];
for (const t of [350, 700, 1000]) {
  await page.waitForTimeout(t - (samples.length ? [350, 700, 1000][samples.length - 1] : 0));
  const s = await page.evaluate(() => {
    const p = window.__dsh.getScreenPositions();
    const st = window.__dsh.getState();
    return { d: Math.round(Math.hypot(p.hub.x - 720, p.hub.y - 450)), speed: +st.warpSpeed.toFixed(2) };
  });
  samples.push({ t, ...s });
}
R.push({ check: 'slerp pan from far orientation (hub to centre, shortest path)', samples });

await page.waitForTimeout(3500);
R.push({ check: 'arrived at hub map?', state: await page.evaluate(() => ({ mapHidden: document.querySelector('.map').hidden, path: location.pathname })) });
console.log(JSON.stringify(R, null, 1));
await browser.close();
