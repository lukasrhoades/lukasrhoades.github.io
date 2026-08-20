import type { ThemeKey } from './theme';

export type NodeType = 'hub' | 'section' | 'essay' | 'project';

export interface SystemNode {
  id: string;
  name: string;
  /** URL path — plain, stable, shareable. */
  slug: string;
  type: NodeType;
  summary: string;
  keywords: string[];
  theme: ThemeKey;
  /** World position (units; camera sits at origin looking -z). */
  pos: [number, number, number];
  /** Angular size as a fraction of viewport height (0.04 = 4%). */
  size: number;
  /** Graph neighbours — milestone 2 reads this from the SQLite graph. */
  related: string[];
}

const S = (
  id: string, name: string, slug: string, type: NodeType,
  theme: ThemeKey, size: number,
  summary: string, keywords: string[], related: string[] = []
): SystemNode => ({ id, name, slug, type, theme, pos: [0, 0, 0], size, summary, keywords, related });

export const SYSTEMS: SystemNode[] = [
  S('hub', 'Hub', '/', 'hub', 'hub', 0.042,
    'The centre of the map. Every route passes through here.',
    ['map', 'home', 'star map', 'navigation'],
    ['about', 'resume', 'projects', 'writing']),
  S('about', 'About', '/about', 'section', 'home', 0.030,
    'Who is behind this, and what this site is for.',
    ['bio', 'me', 'background', 'contact', 'colophon'],
    ['hub', 'writing', 'resume']),
  S('resume', 'Resume', '/resume', 'section', 'formal', 0.028,
    'Education, experience, and the tools I reach for.',
    ['cv', 'experience', 'education', 'skills', 'hire', 'download'],
    ['hub', 'about']),
  S('projects', 'Projects', '/projects', 'section', 'forge', 0.032,
    'Things built, and what building them taught.',
    ['work', 'portfolio', 'case studies', 'code', 'engineering'],
    ['hub', 'vin', 'forge']),
  S('writing', 'Writing', '/writing', 'section', 'dusk', 0.032,
    'Essays and notes. They cluster by subject as they accumulate.',
    ['essays', 'blog', 'notes', 'posts', 'articles', 'research'],
    ['hub', 'essay-systems', 'essay-craft']),
  S('vin', 'Vin', '/vin', 'project', 'forge', 0.020,
    'A modal editor in C — a subset of vi, grown from kilo.',
    ['editor', 'c', 'vi', 'kilo', 'terminal'],
    ['projects', 'forge']),
  S('forge', 'Forge', '/forge', 'project', 'forge', 0.019,
    'Placeholder case study — the second project, to be written.',
    ['project', 'case study', 'placeholder'],
    ['projects', 'vin']),
  S('essay-systems', 'The Shape of Systems', '/writing/the-shape-of-systems', 'essay', 'dusk', 0.019,
    'Placeholder essay — on how systems reveal their shape.',
    ['systems', 'essay', 'placeholder'],
    ['writing', 'essay-craft']),
  S('essay-craft', 'On Craft', '/writing/on-craft', 'essay', 'dusk', 0.018,
    'Placeholder essay — on the practice of making things well.',
    ['craft', 'essay', 'placeholder'],
    ['writing', 'essay-systems']),
];

// Positions come from the deterministic graph layout, so the 3D space and
// the 2D star map agree: neighbours are near each other in both views.
import { computeLayout, spacePos } from './galaxy';
const LAYOUT = computeLayout(SYSTEMS);
for (const s of SYSTEMS) {
  const p = LAYOUT.get(s.id)!;
  s.pos = spacePos(s.id, p);
}

export const byId = new Map(SYSTEMS.map((s) => [s.id, s]));
// Lookup keys are path segments without the leading slash ('about'), so the
// router and content pages share one map.
export const bySlug = new Map(SYSTEMS.map((s) => [s.slug.replace(/^\//, ''), s]));
