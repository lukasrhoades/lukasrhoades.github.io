import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const R = [];

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1400);
await page.mouse.move(720, 450);
await page.waitForTimeout(400);

const cam = () => page.evaluate(() => {
  const q = window.__dsh.getCameraQ();
  const st = window.__dsh.getState();
  // camera up in world space
  return { qx: q.x, qy: q.y, qz: q.z, qw: q.w, vx: q.vx, vy: q.vy, vz: q.vz, roll: st.rollDeg };
});

// Hold top-right for 3s, then swap to bottom-left
await page.mouse.move(1420, 15);
await page.waitForTimeout(3000);
const s1 = await cam();
await page.mouse.move(40, 885); // swap to bottom-left
await page.waitForTimeout(1200);
const s2 = await cam();
await page.waitForTimeout(1200);
const s3 = await cam();

// up vectors from quats
const upOf = (q) => {
  // rotate (0,1,0) by q
  const x = q.qx, y = q.qy, z = q.qz, w = q.qw;
  const ux = 1 - 2 * (y * y + z * z), uy = 2 * (x * y + z * w), uz = 2 * (x * z - y * w);
  return { x: ux, y: uy, z: uz };
};
const u1 = upOf(s1), u2 = upOf(s2), u3 = upOf(s3);
const flip = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z < -0.5;
const viewReversal = (a, b) => a.vx * b.vx + a.vy * b.vy + a.vz * b.vz < -0.3;

R.push({
  check: 'swap top-right -> bottom-left',
  upFlip1to2: flip(u1, u2),
  upFlip2to3: flip(u2, u3),
  viewReversed: viewReversal(s1, s2) || viewReversal(s2, s3),
  rolls: [s1.roll, s2.roll, s3.roll].map((r) => +r.toFixed(1)),
  up1: [u1.x, u1.y, u1.z].map((v) => +v.toFixed(2)),
  up2: [u2.x, u2.y, u2.z].map((v) => +v.toFixed(2)),
  up3: [u3.x, u3.y, u3.z].map((v) => +v.toFixed(2)),
});

// Also the simple case: hold RIGHT 2s, swap to LEFT
await page.mouse.move(1420, 450);
await page.waitForTimeout(2000);
const l0 = await cam();
await page.mouse.move(40, 450);
await page.waitForTimeout(1000);
const l1 = await cam();
const uL0 = upOf(l0), uL1 = upOf(l1);
R.push({
  check: 'swap right -> left',
  upFlip: flip(uL0, uL1),
  viewReversed: viewReversal(l0, l1),
  rolls: [+l0.roll.toFixed(1), +l1.roll.toFixed(1)],
});
console.log(JSON.stringify(R, null, 1));
await browser.close();
