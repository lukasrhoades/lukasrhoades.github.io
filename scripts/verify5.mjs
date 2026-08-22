import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const R = [];

async function aimAt(id) {
  for (let i = 0; i < 8; i++) {
    const p = await page.evaluate(() => window.__dsh.getScreenPositions());
    await page.mouse.move(p[id].x, p[id].y);
    await page.waitForTimeout(250);
    if ((await page.evaluate((x) => window.__dsh.getHovered(), id)) === id) return true;
  }
  return false;
}

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1400);

// 1. Hover shows ring AND the view keeps steering (no freeze): while hovered,
//    move the cursor far right — steering must still rotate the view
await aimAt('writing');
R.push({ check: 'ring on hover', ring: await page.evaluate(() => document.querySelector('.hover-layer').classList.contains('is-visible')) });
const before = await page.evaluate(() => window.__dsh.getScreenPositions());
// move from the system toward the right edge while keeping the ring... the move
// may clear the hover if the system leaves the cursor — that's expected. The
// important part: steering applies while hovered. Steer right:
await page.mouse.move(1420, 450);
await page.waitForTimeout(800);
const after = await page.evaluate(() => window.__dsh.getScreenPositions());
R.push({ check: 'view steers while mouse moves (no freeze)', hubBefore: Math.round(before.hub.x), hubAfter: Math.round(after.hub.x) });

// 2. Click still jumps (click hit-tests at click coords)
await page.mouse.move(720, 450);
await page.waitForTimeout(500);
const ok = await aimAt('writing');
const w = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.click(w.writing.x, w.writing.y);
await page.waitForTimeout(400);
// during the warp: camera frozen — writing stays at centre through cruise
const cruise = await page.evaluate(() => {
  const p = window.__dsh.getScreenPositions();
  return { d: Math.round(Math.hypot(p.writing.x - 720, p.writing.y - 450)), speed: +window.__dsh.getState().warpSpeed.toFixed(2) };
});
R.push({ check: 'mid-warp: target pinned to centre', cruise });
await page.waitForTimeout(4200);
R.push({ check: 'arrived', state: await page.evaluate(() => ({ path: location.pathname, paused: window.__dsh.getState().paused })) });

// 3. On the page: moving the mouse must NOT raise the hover ring
const p = await page.evaluate(() => window.__dsh.getScreenPositions());
await page.mouse.move(p.writing.x, p.writing.y);
await page.waitForTimeout(400);
R.push({ check: 'no hover ring on page', state: await page.evaluate(() => ({ hovered: window.__dsh.getHovered(), ring: document.querySelector('.hover-layer').classList.contains('is-visible') })) });

// 4. Page sun dimmed + text well present
R.push({ check: 'page contrast', state: await page.evaluate(() => {
  const sun = document.querySelector('.sun');
  const well = document.querySelector('.page__article::before');
  return { sunOpacity: sun ? getComputedStyle(sun).opacity : null, hasWell: !!well, title: document.querySelector('.page__title')?.textContent };
}) });

console.log(JSON.stringify(R, null, 1));
await browser.close();
