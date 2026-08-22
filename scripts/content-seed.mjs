#!/usr/bin/env node
// Copy docs/vault-seeds/*.md into the configured Obsidian vault (skips
// existing files). Run from your terminal — this is the only step that
// writes into the vault.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const CONFIG = JSON.parse(readFileSync(join(ROOT, 'content-config.json'), 'utf8'));
const VAULT = CONFIG.vaultPath;
const SEEDS = join(ROOT, 'docs', 'vault-seeds');

if (!existsSync(VAULT)) {
  console.error('vault not found at ' + VAULT + ' — check content-config.json');
  process.exit(1);
}
function listMd(dir) {
  const out = [];
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out.push(...listMd(p));
    else if (e.endsWith('.md')) out.push(p);
  }
  return out;
}
let n = 0;
for (const src of listMd(SEEDS)) {
  const rel = relative(SEEDS, src);
  const dst = join(VAULT, rel);
  if (existsSync(dst)) { console.log('skip (exists): ' + rel); continue; }
  mkdirSync(join(VAULT, rel.split('/').slice(0, -1).join('/')), { recursive: true });
  writeFileSync(dst, readFileSync(src));
  console.log('seeded: ' + rel);
  n++;
}
console.log('done — ' + n + ' files seeded into ' + VAULT);
