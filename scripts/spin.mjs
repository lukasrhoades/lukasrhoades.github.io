import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const R = [];
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1400);

const hubX = async () => (await page.evaluate(() => window.__dsh.getScreenPositions())).hub.x;
const hubY = async () => (await page.evaluate(() => window.__dsh.getScreenPositions())).hub.y;

// 1. Spin right ~4 full turns, then check steering right still moves scene LEFT
await page.mouse.move(1420, 450);
await page.waitForTimeout(8500); // ~5.3 rad — almost a full turn
let x1 = await hubX();
await page.waitForTimeout(700);
let x2 = await hubX();
R.push({ check: 'yaw stateless after ~1 turn (scene slides left while steering right)', x1: Math.round(x1), x2: Math.round(x2), correct: x2 < x1 });

// 2. Continue: another full turn+ — still correct
await page.waitForTimeout(7000); // another ~4.3 rad
x1 = await hubX();
await page.waitForTimeout(700);
x2 = await hubX();
R.push({ check: 'yaw still correct after 2+ turns', x1: Math.round(x1), x2: Math.round(x2), correct: x2 < x1 });

// 3. Pitch over the top repeatedly: steer up long, then verify steering up STILL
//    moves the scene down (no inversion past the pole)
await page.mouse.move(720, 20);
await page.waitForTimeout(6000); // ~2.5 rad — over the top
let y1 = await hubY();
await page.waitForTimeout(700);
let y2 = await hubY();
R.push({ check: 'pitch past the pole: scene keeps moving down while steering up', y1: Math.round(y1), y2: Math.round(y2), correct: y2 > y1 });

// 4. Keep going: two poles crossed — still monotonic
await page.waitForTimeout(6000);
y1 = await hubY();
await page.waitForTimeout(700);
y2 = await hubY();
R.push({ check: 'pitch over two poles: no inversion', y1: Math.round(y1), y2: Math.round(y2), correct: y2 > y1 });

// 5. Shortest-path pan: view is far away; click writing; sample its distance to
//    centre during the pan — must decrease monotonically and land near centre
await page.mouse.move(720, 450);
await page.waitForTimeout(400);
const pos = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.click(pos.writing.x, pos.writing.y);
const samples = [];
for (const t of [300, 600, 900]) {
  await page.waitForTimeout(t - (samples.length ? [300, 600, 900][samples.length - 1] : 0));
  const s = await page.evaluate(() => {
    const p = window.__dsh.getScreenPositions();
    const st = window.__dsh.getState();
    return { x: p.writing.x, y: p.writing.y, speed: st.warpSpeed };
  });
  samples.push({ t, d: Math.round(Math.hypot(s.x - 720, s.y - 450)), speed: +s.speed.toFixed(2) });
}
R.push({ check: 'pan to centre (shortest path)', samples });
await page.waitForTimeout(3200);
const arrived = await page.evaluate(() => ({ path: location.pathname, paused: window.__dsh.getState().paused }));
R.push({ check: 'arrived + paused', ...arrived });

// 6. Labels: star map button has no Cmd-K; Cmd-K opens palette
const hudText = await page.evaluate(() => document.querySelector('.hud-btn[data-action="map"]').textContent.trim());
R.push({ check: 'HUD button label', hudText });
await page.keyboard.press('Meta+k');
await page.waitForTimeout(300);
const pal = await page.evaluate(() => ({ open: !document.querySelector('.palette').hidden, mapHidden: document.querySelector('.map').hidden }));
R.push({ check: 'Cmd-K opens quick search, not the map', ...pal });
console.log(JSON.stringify(R, null, 1));
await browser.close();
