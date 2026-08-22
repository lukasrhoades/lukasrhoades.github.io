import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const [, , OUT = 'space-shots'] = process.argv;
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
const poses = [
  ['forward-level', 0.0, 0.0],
  ['band-center', 0.35, 0.6],
  ['up-to-band', 0.55, 0.2],
  ['along-band', 0.25, 1.55],
  ['off-plane-perp', 0.62, 3.14],
  ['off-plane-up', 1.1, 0.1],
];
for (const [name, pitch, yaw] of poses) {
  await page.evaluate(([p, y]) => window.__dsh.setPose(p, y), [pitch, yaw]);
  await page.waitForTimeout(350);
  await page.screenshot({ path: OUT + '/' + name + '.png' });
}
console.log('captured ' + poses.length + ' poses');
await browser.close();
