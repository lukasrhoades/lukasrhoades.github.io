#!/usr/bin/env node
// Recursive multi-hop recall over data/graph.db - the graph walks the hops,
// no model call anywhere in this file (the graph-memory-starter pattern).
//   node scripts/graph-query.mjs "query"          -> seeds + walk
//   node scripts/graph-query.mjs --path vin hub    -> shortest path
//   node scripts/graph-query.mjs --all             -> full dump
//   node scripts/graph-query.mjs "query" --hops 3 -> walk depth
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const CONFIG = JSON.parse(readFileSync(join(ROOT, 'content-config.json'), 'utf8'));
const DB = join(ROOT, CONFIG.graphDb);
if (!existsSync(DB)) {
  console.error('no graph.db - run npm run graph:build first');
  process.exit(1);
}
const db = new DatabaseSync(DB);

const [, , ...args] = process.argv;
let mode = 'query';
let hops = 2;
let pathA = null;
let pathB = null;
let query = '';
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--path') { mode = 'path'; pathA = args[++i]; pathB = args[++i]; }
  else if (a === '--all') mode = 'all';
  else if (a === '--hops') hops = Math.max(1, parseInt(args[++i], 10) || 2);
  else query += (query ? ' ' : '') + a;
}

const norm = (s) => String(s).toLowerCase().trim();

function resolve(term) {
  const sql = 'SELECT id FROM entities WHERE lower(name) = ? OR lower(sid) = ? OR lower(id) LIKE ? ' +
    'UNION SELECT entity_id FROM aliases WHERE lower(alias) = ?';
  return db.prepare(sql).all(norm(term), norm(term), '%' + norm(term) + '%', norm(term)).map((r) => r.id);
}

function entityName(id) {
  return db.prepare('SELECT name FROM entities WHERE id = ?').get(id)?.name ?? id;
}

function entityDesc(id) {
  return db.prepare('SELECT description FROM entities WHERE id = ?').get(id)?.description ?? '';
}

if (mode === 'all') {
  console.log('== entities ==');
  for (const r of db.prepare('SELECT * FROM entities ORDER BY id').all()) {
    console.log('  [' + r.type + '] ' + r.name + (r.description ? ' - ' + r.description : '') + ' (' + r.source_doc + ')');
  }
  console.log('');
  console.log('== relations ==');
  for (const r of db.prepare('SELECT * FROM relations ORDER BY source_id, target_id, predicate').all()) {
    console.log('  ' + entityName(r.source_id) + ' --[' + r.predicate + ']--> ' + entityName(r.target_id) + ' (' + r.source_doc + ')');
  }
  console.log('');
  console.log('== aliases ==');
  for (const r of db.prepare('SELECT * FROM aliases ORDER BY entity_id, alias').all()) {
    console.log('  ' + entityName(r.entity_id) + ' aka ' + r.alias);
  }
  process.exit(0);
}

if (mode === 'path') {
  const a = resolve(pathA)[0];
  const b = resolve(pathB)[0];
  if (!a || !b) {
    console.error('could not resolve ' + (!a ? pathA : pathB));
    process.exit(1);
  }
  const t0 = performance.now();
  const sql = 'WITH RECURSIVE edges AS (' +
    'SELECT source_id AS a, target_id AS b, predicate FROM relations ' +
    'UNION ALL SELECT target_id, source_id, predicate FROM relations), ' +
    'path(a, b, hops, route) AS (' +
    'SELECT a, b, 1, a || char(124) || b FROM edges ' +
    'UNION ALL ' +
    'SELECT p.a, e.b, p.hops + 1, p.route || char(124) || e.b ' +
    'FROM path p JOIN edges e ON e.a = p.b ' +
    'WHERE p.hops < 8 AND instr(char(124) || p.route || char(124), char(124) || e.b || char(124)) = 0) ' +
    'SELECT route FROM path WHERE a = ? AND b = ? ORDER BY hops LIMIT 1';
  const row = db.prepare(sql).get(a, b);
  if (!row) {
    console.log('no path from ' + pathA + ' to ' + pathB + ' within 8 hops');
  } else {
    const nodes = row.route.split('|').map(entityName);
    console.log('path (in ' + (performance.now() - t0).toFixed(0) + ' ms): ' + nodes.join(' -> '));
  }
  process.exit(0);
}

// ---- free-text recall: seed from the question, walk k hops ----------------
const t0 = performance.now();
const seeds = new Set();
for (const tok of query.split(/\s+/).filter((t) => t.length > 1)) {
  for (const id of resolve(tok)) seeds.add(id);
}
if (!seeds.size) {
  console.log('(no memory matches for this query)');
  process.exit(0);
}
const placeholders = [...seeds].map(() => '?').join(',');
const sql = 'WITH RECURSIVE walk(entity_id, depth) AS (' +
  'SELECT id, 0 FROM entities WHERE id IN (' + placeholders + ') ' +
  'UNION ' +
  'SELECT CASE WHEN r.source_id = w.entity_id THEN r.target_id ELSE r.source_id END, ' +
  'w.depth + 1 ' +
  'FROM relations r JOIN walk w ON w.entity_id IN (r.source_id, r.target_id) ' +
  'WHERE w.depth < ?) ' +
  'SELECT e1.name AS s, r.predicate AS p, e2.name AS t, r.source_doc AS doc, ' +
  'MIN((SELECT MIN(depth) FROM walk WHERE entity_id = r.source_id), ' +
      '(SELECT MIN(depth) FROM walk WHERE entity_id = r.target_id)) AS near ' +
  'FROM relations r ' +
  'JOIN entities e1 ON e1.id = r.source_id ' +
  'JOIN entities e2 ON e2.id = r.target_id ' +
  'WHERE r.source_id IN (SELECT entity_id FROM walk) ' +
  'AND r.target_id IN (SELECT entity_id FROM walk) ' +
  'ORDER BY near, s, t';
const triples = db.prepare(sql).all(...seeds, hops);
const ms = (performance.now() - t0).toFixed(0);
console.log('memory: ' + triples.length + ' facts recalled in ' + ms + ' ms');
if (!triples.length) process.exit(0);
for (const tr of triples) console.log('  ' + tr.s + ' --[' + tr.p + ']--> ' + tr.t + '   (' + tr.doc + ')');
const names = new Set();
for (const tr of triples) { names.add(tr.s); names.add(tr.t); }
const descs = [...names]
  .map((n) => ({ n: n, d: db.prepare('SELECT description FROM entities WHERE name = ?').get(n)?.description }))
  .filter((x) => x.d);
if (descs.length) {
  console.log('');
  console.log('where:');
  for (const x of descs) console.log('  ' + x.n + ': ' + x.d);
}
db.close();
