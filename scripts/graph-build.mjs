#!/usr/bin/env node
// ---------------------------------------------------------------------------
// Knowledge-graph build. The design follows the graph-memory-starter pattern:
//   - a CLOSED ontology: types and predicates are fixed here, before content;
//   - content-addressed identity: uuid5(type + normalised id), so the same
//     entity mentioned in different docs resolves to one node;
//   - typed relations carrying their source doc;
//   - aliases for search variants;
//   - a fully deterministic build: same inputs -> same db, same galaxy.
// Inputs: repo site structure (content/*.md) + publish-flagged notes from the
// Obsidian vault (content-config.json). Outputs: data/graph.db (agent-
// queryable store) and src/generated/graph.json (what the site consumes —
// derived FROM the db, so the front end always matches the graph).
// ---------------------------------------------------------------------------
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync, rmSync, copyFileSync, unlinkSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { load } from 'js-yaml';
import { marked } from 'marked';
import createDOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';
import { DatabaseSync } from 'node:sqlite';

const ROOT = new URL('..', import.meta.url).pathname;
const CONFIG = JSON.parse(readFileSync(join(ROOT, 'content-config.json'), 'utf8'));
const VAULT = process.env.GRAPH_VAULT ?? CONFIG.vaultPath;

// ---- closed ontology ------------------------------------------------------
const TYPES = new Set(['hub', 'section', 'essay', 'note', 'project', 'topic']);
const CONTENT_TYPES = new Set(['hub', 'section', 'essay', 'note', 'project']);
const PREDICATES = new Set(['part_of', 'related_to', 'about']);
const SECTION_OF = { essay: 'writing', note: 'writing', project: 'projects' };
const DEFAULT_THEME = { essay: 'dusk', note: 'dusk', project: 'forge' };
const DEFAULT_SIZE = { essay: 0.019, note: 0.016, project: 0.02 };
const THEMES = new Set(['hub', 'home', 'formal', 'forge', 'dusk']);

// ---- identity (RFC 4122 uuid5, SHA-1 — as in the reference repo) ----------
const NS_OID = Buffer.from('6ba7b8129dad11d180b400c04fd430c8', 'hex');
const normalise = (s) => String(s).toLowerCase().trim().replace(/\s+/g, '_');
function uuid5(name) {
  const h = createHash('sha1').update(NS_OID).update(Buffer.from(name, 'utf8')).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
const entityId = (type, id) => uuid5(`${type}:${normalise(id)}`);

// ---- doc collection -------------------------------------------------------
const problems = [];
const warnings = [];

function listMd(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const e of readdirSync(dir).sort()) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out.push(...listMd(p));
    else if (e.endsWith('.md')) out.push(p);
  }
  return out;
}

function parseDoc(path) {
  const raw = readFileSync(path, 'utf8');
  const m = raw.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return null;
  let fm;
  try {
    fm = load(m[1]) ?? {};
  } catch (e) {
    problems.push(`${path}: bad YAML frontmatter: ${e.message}`);
    return null;
  }
  const body = raw.slice(m[0].length);
  // Obsidian wiki-links -> potential related_to edges.
  const wiki = [];
  for (const w of body.matchAll(/\[\[([^\[\]|#]+)(?:#[^\[\]|]*)?(?:\|[^\[\]]*)?\]\]/g)) {
    wiki.push(w[1].trim());
  }
  // Obsidian #tags -> topics.
  const bodyTags = new Set();
  for (const t of body.matchAll(/(?:^|[\s>])#([a-zA-Z][\w/-]*)/g)) bodyTags.add(t[1]);
  return { fm, body, wiki, bodyTags };
}

// ---- vault sync: refresh the committed snapshot of published notes ----
// content/published/ is what CI builds from when the vault isn't present.
// Locally, graph:build first mirrors the vault's publish-flagged notes into
// it, then builds from the snapshot — so local and CI are identical.
const PUBLISHED_DIR = join(ROOT, 'content', 'published');
mkdirSync(PUBLISHED_DIR, { recursive: true });
if (existsSync(VAULT)) {
  const vaultPublished = listMd(VAULT).filter((p) => {
    const parsed = parseDoc(p);
    if (!parsed) return false;
    const flag = parsed.fm[CONFIG.publishFlag];
    return flag === 'publish' || flag === true;
  });
  const snapshotRel = new Set();
  for (const vp of vaultPublished) {
    const rel = relative(VAULT, vp);
    const dst = join(PUBLISHED_DIR, rel);
    mkdirSync(join(PUBLISHED_DIR, rel.split(sep).slice(0, -1).join(sep)), { recursive: true });
    copyFileSync(vp, dst);
    snapshotRel.add(rel);
  }
  // Remove snapshot files whose vault note is no longer published.
  for (const sp of listMd(PUBLISHED_DIR)) {
    const rel = relative(PUBLISHED_DIR, sp);
    if (!snapshotRel.has(rel)) unlinkSync(sp);
  }
}

const repoDocs = listMd(join(ROOT, 'content')).map((p) => ({ path: p, source: 'repo' }));
const docs = repoDocs.sort((a, b) => a.path.localeCompare(b.path));

// ---- model assembly -------------------------------------------------------
const entities = new Map(); // id -> entity record
const aliases = new Map(); // entity id -> Set<string>
const relations = new Map(); // "src|tgt|pred" -> {source, target, predicate, sourceDoc}
const pendingLinks = []; // {source, target, src} — related_to, resolved late
const docsToEntity = new Map(); // doc path -> entity uuid
const pendingPartOf = []; // {child, section, src} — part_of, resolved late

function addEntity(type, id, fields) {
  if (!TYPES.has(type)) problems.push(`unknown type "${type}" (closed ontology)`);
  const eid = entityId(type, id);
  entities.set(eid, { id: eid, sid: id, name: fields.name, type, description: fields.description ?? '', sourceDoc: fields.sourceDoc, slug: fields.slug ?? null, theme: fields.theme ?? null, size: fields.size ?? null, date: fields.date ?? null });
  return eid;
}
function addAlias(eid, a) {
  if (!a) return;
  const s = aliases.get(eid) ?? new Set();
  s.add(String(a));
  aliases.set(eid, s);
}
function addRelation(source, target, predicate, sourceDoc) {
  if (!PREDICATES.has(predicate)) problems.push(`unknown predicate "${predicate}" (closed ontology)`);
  relations.set(`${source}|${target}|${predicate}`, { source, target, predicate, sourceDoc });
}

for (const d of docs) {
  const parsed = parseDoc(d.path);
  if (!parsed) continue;
  const { fm, wiki } = parsed;
  const src = d.source === 'repo' ? `content/${relative(join(ROOT, 'content'), d.path)}` : `vault/${relative(VAULT, d.path)}`;
  const type = fm.type;
  const id = String(fm.id ?? fm.title ?? '').trim();
  if (!id) { problems.push(`${src}: missing id`); continue; }
  if (!CONTENT_TYPES.has(type)) { problems.push(`${src}: type must be one of ${[...CONTENT_TYPES].join(', ')}`); continue; }

  const name = String(fm.title ?? id).trim();
  const description = String(fm.summary ?? '').trim();
  if (!description) problems.push(`${src}: missing summary`);
  if (type === 'hub' && id !== 'hub') problems.push(`${src}: the hub entity must have id "hub"`);
  if (type !== 'hub' && !fm.slug && type !== 'essay' && type !== 'note' && type !== 'project') problems.push(`${src}: missing slug (required for sections)`);

  const slug = fm.slug
    ? String(fm.slug)
    : type === 'project' ? `/${id}` : `/writing/${id}`;
  if (!slug.startsWith('/')) problems.push(`${src}: slug must start with "/"`);

  const theme = fm.theme ?? DEFAULT_THEME[type];
  if (theme && !THEMES.has(theme)) problems.push(`${src}: unknown theme "${theme}"`);
  const size = fm.size ?? DEFAULT_SIZE[type];

  const eid = addEntity(type, id, { name, description, sourceDoc: src, slug, theme, size, date: fm.date ? String(fm.date) : null });
  docsToEntity.set(d.path, eid);
  for (const k of fm.keywords ?? []) addAlias(eid, k);

  // part_of: type-derived, with explicit override. Resolved once every entity
  // exists (sections may be declared in any order).
  const section = fm.section ?? SECTION_OF[type];
  if (type === 'essay' || type === 'note' || type === 'project') {
    if (!section) problems.push(`${src}: could not determine section (closed ontology: ${type} -> ${SECTION_OF[type] ?? '?'})`);
    else pendingPartOf.push({ child: eid, section: String(section), src });
  }

  // related_to from explicit links + wiki-links (resolved after collection).
  for (const l of fm.links ?? []) pendingLinks.push({ source: eid, target: String(l), src });
  for (const w of wiki) pendingLinks.push({ source: eid, target: w, src });

  // about: tags -> topics.
  const tags = new Set([...(fm.tags ?? []), ...parsed.bodyTags]);
  for (const t of tags) {
    const topicId = addEntity('topic', String(t), { name: String(t), sourceDoc: src });
    addAlias(topicId, String(t));
    addRelation(eid, topicId, 'about', src);
  }
}

// Resolve link + part_of targets now that every entity exists.
// Targets match an entity by sid, display name, or alias.
const byName = new Map();
const byAlias = new Map();
for (const [eid, e] of entities) {
  byName.set(normalise(e.sid), eid);
  byName.set(normalise(e.name), eid);
  for (const a of aliases.get(eid) ?? []) byAlias.set(normalise(a), eid);
}
for (const p of pendingPartOf) {
  const t = byName.get(normalise(p.section));
  if (!t || entities.get(t)?.type !== 'section') {
    problems.push(`${p.src}: part_of section "${p.section}" is not a published section`);
    continue;
  }
  addRelation(p.child, t, 'part_of', p.src);
}
for (const p of pendingLinks) {
  const t = byName.get(normalise(p.target)) ?? byAlias.get(normalise(p.target));
  if (!t) {
    warnings.push(`unresolved link "${p.target}" in ${p.src} (no published node with that name)`);
    continue;
  }
  if (t === p.source) {
    warnings.push(`self-link "${p.target}" in ${p.src} ignored`);
    continue;
  }
  if (!CONTENT_TYPES.has(entities.get(t)?.type)) {
    warnings.push(`link "${p.target}" in ${p.src} points at a non-content entity, ignored`);
    continue;
  }
  addRelation(p.source, t, 'related_to', p.src);
}

// ---- validation -----------------------------------------------------------
const hubs = [...entities.values()].filter((e) => e.type === 'hub');
if (hubs.length !== 1) problems.push(`expected exactly one hub, found ${hubs.length}`);
const slugs = new Map();
for (const e of entities.values()) {
  if (!CONTENT_TYPES.has(e.type)) continue;
  if (slugs.has(e.slug)) problems.push(`duplicate slug "${e.slug}" (${e.sourceDoc})`);
  slugs.set(e.slug, e);
}
for (const [k, r] of relations) {
  if (r.predicate === 'part_of') {
    const tgt = entities.get(r.target);
    if (!tgt || tgt.type !== 'section') problems.push(`part_of target "${r.target}" is not a section (${r.sourceDoc})`);
  }
  if (r.predicate === 'about') {
    const tgt = entities.get(r.target);
    if (!tgt || tgt.type !== 'topic') problems.push(`about target is not a topic (${r.sourceDoc})`);
  }
}

if (problems.length) {
  console.error('graph build failed:');
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
for (const w of warnings) console.warn('warn: ' + w);

// ---- write the db (deterministic order everywhere) ------------------------
mkdirSync(join(ROOT, 'data'), { recursive: true });
const DB_PATH = join(ROOT, CONFIG.graphDb);
if (existsSync(DB_PATH)) rmSync(DB_PATH);
const db = new DatabaseSync(DB_PATH);
db.exec(`
  CREATE TABLE entities (
    id TEXT PRIMARY KEY,        -- uuid5(type + normalised id)
    sid TEXT,                   -- the human-facing stable id (e.g. 'vin')
    name TEXT, type TEXT,
    description TEXT, source_doc TEXT,
    slug TEXT, theme TEXT, size REAL, date TEXT
  );
  CREATE TABLE relations (
    source_id TEXT, target_id TEXT,
    predicate TEXT, source_doc TEXT
  );
  CREATE TABLE aliases (entity_id TEXT, alias TEXT);
`);
const insE = db.prepare('INSERT INTO entities VALUES (?,?,?,?,?,?,?,?,?,?)');
for (const e of [...entities.values()].sort((a, b) => a.id.localeCompare(b.id))) {
  insE.run(e.id, e.sid, e.name, e.type, e.description, e.sourceDoc, e.slug, e.theme, e.size, e.date);
}
const insR = db.prepare('INSERT INTO relations VALUES (?,?,?,?)');
for (const r of [...relations.values()].sort((a, b) => `${a.source}|${a.target}|${a.predicate}`.localeCompare(`${b.source}|${b.target}|${b.predicate}`))) {
  insR.run(r.source, r.target, r.predicate, r.sourceDoc);
}
const insA = db.prepare('INSERT INTO aliases VALUES (?,?)');
for (const [eid, set] of [...aliases.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  for (const a of [...set].sort()) insA.run(eid, a);
}
db.close();

// ---- derive the site projection FROM the graph ----------------------------
const db2 = new DatabaseSync(DB_PATH);
const rows = db2.prepare(
  `SELECT id, sid, name, type, description AS summary, slug, theme, size, date
   FROM entities WHERE type IN ('hub','section','essay','note','project')
   ORDER BY sid`
).all();
// Navigation neighbours = related_to AND part_of (parents/children), so the
// one-hop travel matches the original site's graph semantics.
const relatedEdges = db2.prepare(`SELECT source_id, target_id FROM relations WHERE predicate IN ('related_to','part_of')`).all();
const aboutEdges = db2.prepare(`SELECT source_id, target_id FROM relations WHERE predicate = 'about'`).all();
const topicNames = new Map(db2.prepare(`SELECT id, name FROM entities WHERE type = 'topic'`).all().map((r) => [r.id, r.name]));
const aliasRows = db2.prepare(`SELECT entity_id, alias FROM aliases`).all();
const keywordsOf = new Map();
for (const r of aliasRows) {
  const s = keywordsOf.get(r.entity_id) ?? [];
  s.push(r.alias);
  keywordsOf.set(r.entity_id, s);
}
db2.close();

const related = new Map();
for (const e of relatedEdges) {
  for (const [a, b] of [[e.source_id, e.target_id], [e.target_id, e.source_id]]) {
    const s = related.get(a) ?? new Set();
    s.add(b);
    related.set(a, s);
  }
}
const topics = new Map();
for (const e of aboutEdges) {
  const s = topics.get(e.source_id) ?? new Set();
  s.add(topicNames.get(e.target_id) ?? e.target_id);
  topics.set(e.source_id, s);
}

const byUuid = new Map(rows.map((r) => [r.id, r.sid]));
// Sanitizer: markdown -> HTML passes through DOMPurify before it reaches
// graph.json. Strips script/event-handler/javascript: URLs from doc bodies,
// so the front end's innerHTML rendering can never execute injected markup.
const DOMPURIFY = createDOMPurify(new JSDOM('').window);
// Escape a string for safe interpolation into HTML (the build-side twin of
// src/core/escape.ts — used for frontmatter values that bypass DOMPurify).
const escHtml = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
// Strip '#' from inline hashtags, but only in prose text: parse the HTML and
// rewrite text nodes outside <pre>/<code>. A regex over the raw HTML string
// would also mangle fragment anchors (href="#..."), hex colors in inline
// styles, and '#' inside code samples (Python comments, #include, ...).
function stripHashtags(html) {
  const doc = new JSDOM('<div>' + html + '</div>').window.document;
  const { NodeFilter } = doc.defaultView;
  const walker = doc.createTreeWalker(doc.querySelector('div'), NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      for (let el = node.parentElement; el; el = el.parentElement) {
        const tag = el.tagName;
        if (tag === 'PRE' || tag === 'CODE') return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let n;
  while ((n = walker.nextNode())) {
    n.nodeValue = n.nodeValue.replace(/#([a-zA-Z][\w/-]*)/g, '$1');
  }
  return doc.querySelector('div').innerHTML;
}
// Render each content doc's body to HTML: markdown via marked, then
// wiki-links resolved against published entities.
const slugOf = new Map([...entities.values()].map((e) => [e.id, e.slug]));
const htmlOf = new Map();
{
  const resolveByName = new Map();
  for (const [eid, e] of entities) {
    resolveByName.set(normalise(e.sid), e);
    resolveByName.set(normalise(e.name), e);
    for (const a of aliases.get(eid) ?? []) resolveByName.set(normalise(a), e);
  }
  for (const d of docs) {
    const parsed = parseDoc(d.path);
    if (!parsed) continue;
    let html = marked.parse(parsed.body);
    // wiki-link resolution happens on sanitized HTML: our own replacements
    // emit fixed-shape anchors, everything hostile was already stripped.
    html = DOMPURIFY.sanitize(html, { ADD_ATTR: ['data-jump'] });
    html = html.replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_, target, alias) => {
      const e = resolveByName.get(normalise(target));
      const label = alias ?? (e ? e.name : target);
      // Graph-derived values (slug, id, name) and body text interpolated into
      // HTML here come from frontmatter, which DOMPurify never saw — escape
      // everything at this boundary so a hostile value can't break out of the
      // attributes or inject markup (matches the esc() used on the render side).
      if (e && slugOf.has(e.id) && CONTENT_TYPES.has(e.type)) {
        return '<a href="' + escHtml(e.slug) + '" data-jump="' + escHtml(e.sid) + '">' + escHtml(label) + '</a>';
      }
      return '<span class="broken-link">' + escHtml(label) + '</span>';
    });
    // Inline hashtags become plain words — text nodes only, so anchors,
    // hex colors, and code samples keep their '#'.
    html = stripHashtags(html);
    const node = docsToEntity.get(d.path);
    if (node) htmlOf.set(node, html);
  }
}
const nodes = rows.map((r) => ({
  id: r.sid,
  name: r.name,
  slug: r.slug,
  type: r.type,
  summary: r.summary,
  theme: r.theme,
  size: r.size,
  keywords: (keywordsOf.get(r.id) ?? []).sort(),
  related: [...(related.get(r.id) ?? new Set())].map((x) => byUuid.get(x) ?? x).sort(),
  topics: [...(topics.get(r.id) ?? new Set())].sort(),
  html: htmlOf.get(r.id) ?? '',
  ...(r.date ? { date: r.date } : {}),
}));

const GEN_PATH = join(ROOT, CONFIG.generated);
mkdirSync(join(ROOT, 'src/generated'), { recursive: true });
writeFileSync(GEN_PATH, JSON.stringify({ nodes }, null, 2) + '\n');

console.log(`built ${DB_PATH.replace(ROOT, '')}: ${entities.size} entities, ${relations.size} relations, ${[...aliases.values()].reduce((n, s) => n + s.size, 0)} aliases from ${docs.length} docs`);
console.log(`wrote ${CONFIG.generated}: ${nodes.length} site nodes`);
