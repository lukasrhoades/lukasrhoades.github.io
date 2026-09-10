// GitHub Pages SPA fallback + sitemap/robots derived from the graph.
import { copyFileSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const indexHtml = readFileSync('dist/index.html', 'utf8');
copyFileSync('dist/index.html', 'dist/404.html');
const graph = JSON.parse(readFileSync('src/generated/graph.json', 'utf8'));
const slugs = graph.nodes.map((n) => n.slug).filter((s) => s && s !== '/');
// Slugs are author-controlled, but a stray '&' or '<' would corrupt the XML.
const xmlEsc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
const url = (s) => 'https://lukasrhoades.github.io' + s;
writeFileSync('dist/sitemap.xml',
  '<?xml version="1.0" encoding="UTF-8"?>' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
  ['/'].concat(slugs).map((s) => '<url><loc>' + xmlEsc(url(s)) + '</loc></url>').join('') +
  '</urlset>');
writeFileSync('dist/robots.txt', 'User-agent: *\nAllow: /\nSitemap: https://lukasrhoades.github.io/sitemap.xml\n');

// Per-route static <head> for no-JS scrapers (E-C1): GitHub Pages serves
// dist/<slug>/index.html for /<slug>, so link unfurls read the right meta
// even though the page itself still boots as an SPA. The body is identical
// to index.html — only the head tags differ.
const attrEsc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function setMeta(html, attr, key, content) {
  const re = new RegExp(`(<meta\\s+${attr}="${key}"\\s+content=")[^"]*(")`);
  if (re.test(html)) return html.replace(re, '$1' + attrEsc(content) + '$2');
  return html.replace('</head>', `<meta ${attr}="${key}" content="${attrEsc(content)}" />\n</head>`);
}

function setCanonical(html, href) {
  const re = /(<link\s+rel="canonical"\s+href=")[^"]*(")/;
  if (re.test(html)) return html.replace(re, '$1' + attrEsc(href) + '$2');
  return html.replace('</head>', `<link rel="canonical" href="${attrEsc(href)}" />\n</head>`);
}

function setTitle(html, title) {
  return html.replace(/<title>[^<]*<\/title>/, '<title>' + attrEsc(title) + '</title>');
}

// Author-controlled slugs: only emit for safe path-shaped ones.
const SAFE_PATH = /^[A-Za-z0-9][A-Za-z0-9/_\-.]*$/;
let prerendered = 0;
for (const n of graph.nodes) {
  if (!n.slug || n.slug === '/') continue; // home is dist/index.html itself
  const path = n.slug.replace(/^\//, '');
  if (!SAFE_PATH.test(path)) {
    console.warn('skipping prerender for unsafe slug: ' + n.slug);
    continue;
  }
  const pageUrl = url(n.slug);
  let h = indexHtml;
  h = setTitle(h, n.name + ' — Lukas Rhoades');
  h = setMeta(h, 'name', 'description', n.summary + ' — Lukas Rhoades');
  h = setMeta(h, 'property', 'og:title', n.name);
  h = setMeta(h, 'property', 'og:type', 'article');
  h = setMeta(h, 'property', 'og:description', n.summary);
  h = setMeta(h, 'property', 'og:url', pageUrl);
  h = setMeta(h, 'name', 'twitter:title', n.name);
  h = setMeta(h, 'name', 'twitter:description', n.summary);
  h = setCanonical(h, pageUrl);
  const out = join('dist', path, 'index.html');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, h);
  prerendered++;
}
console.log('wrote dist/404.html, sitemap.xml, robots.txt, ' + prerendered + ' per-route heads');
