import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1400);
await page.mouse.move(720, 450);
await page.waitForTimeout(400);
// hold the top-right corner long enough to glide over the pole and back
// (corner rates ~0.93 rad/s combined; pole is at ~1.57 rad of elevation —
// the view needs ~2.5s to reach vertical; hold 9s to cross it fully)
await page.mouse.move(1420, 15);
const samples = [];
for (let i = 0; i < 36; i++) {
  await page.waitForTimeout(250);
  const s = await page.evaluate(() => {
    const q = window.__dsh.getCameraQ();
    const st = window.__dsh.getState();
    return { vx: +q.vx.toFixed(4), vy: +q.vy.toFixed(4), vz: +q.vz.toFixed(4), roll: +st.rollDeg.toFixed(1) };
  });
  samples.push({ t: ((i + 1) * 0.25).toFixed(2), ...s });
}
// elevation = angle of the view from the +Y pole; azim = atan2(vz, vx)
const elev = samples.map((s) => ((Math.acos(Math.min(1, Math.max(-1, s.vy))) * 180) / Math.PI).toFixed(0));
// reversals: dot of successive view deltas
let reversals = 0;
for (let i = 2; i < samples.length; i++) {
  const d1 = { x: samples[i].vx - samples[i - 1].vx, y: samples[i].vy - samples[i - 1].vy, z: samples[i].vz - samples[i - 1].vz };
  const d2 = { x: samples[i - 1].vx - samples[i - 2].vx, y: samples[i - 1].vy - samples[i - 2].vy, z: samples[i - 1].vz - samples[i - 2].vz };
  if (d1.x * d2.x + d1.y * d2.y + d1.z * d2.z < -0.3) reversals++;
}
// max roll relative to the transported reference
const maxRoll = Math.max(...samples.map((s) => s.roll));
// smoothness of the up vector: no sample-to-sample jump > 15deg
let maxUpJump = 0;
for (let i = 1; i < samples.length; i++) {
  const a = { x: samples[i - 1].vx, y: samples[i - 1].vy, z: samples[i - 1].vz };
  const b = { x: samples[i].vx, y: samples[i].vy, z: samples[i].vz };
  const dot = Math.min(1, Math.max(-1, a.x * b.x + a.y * b.y + a.z * b.z));
  maxUpJump = Math.max(maxUpJump, Math.acos(dot) * 180 / Math.PI / 0.25);
}
console.log(JSON.stringify({ reversals, maxRoll, maxUpJump, elev, vzTrail: samples.map((s) => +s.vz.toFixed(2)).join(',') }, null, 1));
await browser.close();
