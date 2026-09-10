// GitHub Pages SPA fallback + sitemap/robots derived from the graph.
import { copyFileSync, writeFileSync, readFileSync } from 'node:fs';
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
console.log('wrote dist/404.html, sitemap.xml, robots.txt');
