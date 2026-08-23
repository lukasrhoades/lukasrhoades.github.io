// Escape a string for safe interpolation into innerHTML template literals.
// Graph-derived strings (names, summaries, slugs) are self-authored today,
// but escaping at the render boundary keeps the site safe if content sources
// ever widen.
export function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
