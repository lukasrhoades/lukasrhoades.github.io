#!/usr/bin/env node
// Local test runner: builds the production bundle, serves it on port 5199,
// and runs the Playwright harnesses from scripts/ against it. `npm test` runs all
// of them; pass specific scripts to run a subset, e.g.
// `node scripts/run-tests.mjs verify-vin-demo.mjs`.
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = 5199; // the harnesses' expected base port
const BASE = 'http://localhost:' + PORT;

// The harnesses exercise the production build — build it first.
console.log('building production bundle…');
const buildCode = await run('npm', ['run', 'build']);
if (buildCode !== 0) {
  console.error('build failed — aborting tests');
  process.exit(buildCode);
}

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  stdio: 'ignore',
});

let up = false;
for (let i = 0; i < 60; i++) {
  try {
    const r = await fetch(BASE + '/');
    if (r.ok) {
      up = true;
      break;
    }
  } catch {
    /* not up yet */
  }
  await sleep(250);
}
if (!up) {
  console.error('preview server did not come up on port ' + PORT);
  server.kill();
  process.exit(1);
}
console.log('preview up at ' + BASE);

const requested = process.argv.slice(2);
const harnesses = requested.length ? requested : ['verify-vin-demo.mjs'];

let failed = 0;
for (const h of harnesses) {
  const code = await run('node', ['scripts/' + h]);
  if (code !== 0) {
    failed++;
    console.error('FAILED: ' + h);
  }
}
server.kill();
process.exit(failed ? 1 : 0);

function run(cmd, args) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: 'inherit' });
    p.on('exit', (c) => resolve(c ?? 1));
  });
}
