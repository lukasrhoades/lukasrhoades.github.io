/**
 * The four destinations, in one place.
 *
 * The nav, the star chart, the command palette, and each page header all read
 * from this list, so a destination can never exist in one navigation surface
 * and not another. Adding a fifth means editing this file and nothing else.
 *
 * `chart` coordinates are in the star chart's own 1000x620 space. They are
 * hand-placed, not generated: WORK and RESUME sit on the ecliptic line, with
 * WRITING above it and ABOUT below, so the chart's one strong structural line
 * actually says something about the bodies it passes.
 */

export type Destination = {
  /** Stable id; also the CSS custom-property suffix for the biome colour. */
  id: 'work' | 'writing' | 'about' | 'resume';
  /** Display name. */
  name: string;
  /** The plain, stable URL. Shown verbatim on the chart — the metaphor is not
   *  load-bearing, and printing the path is how we say so. */
  href: string;
  /** One line, sentence case. Used on the chart and in the palette. */
  note: string;
  /** Longer statement for the destination page header. */
  statement: string;
  /** Extra search terms for the command palette. */
  keywords: string[];
  /** Position and body radius in the chart's 1000x620 coordinate space. */
  chart: { x: number; y: number; r: number };
  /** Which side of the body its label hangs off. */
  labelSide: 'right' | 'left';
};

export const DESTINATIONS: Destination[] = [
  {
    id: 'work',
    name: 'Work',
    href: '/work',
    note: 'Projects and case studies',
    statement:
      'Things I have built, and what building them taught me. Each entry gets a full write-up rather than a screenshot and a link.',
    keywords: ['projects', 'portfolio', 'case studies', 'engineering', 'code'],
    chart: { x: 232, y: 250, r: 17 },
    labelSide: 'right',
  },
  {
    id: 'writing',
    name: 'Writing',
    href: '/writing',
    note: 'Essays and notes',
    statement:
      'Longer thinking about systems, tools, and the parts of computing that reward patience. Essays cluster by subject as they accumulate.',
    keywords: ['essays', 'blog', 'notes', 'posts', 'articles', 'research'],
    chart: { x: 600, y: 132, r: 11 },
    labelSide: 'right',
  },
  {
    id: 'about',
    name: 'About',
    href: '/about',
    note: 'Background and colophon',
    statement:
      'Who is behind this, what I care about in software, and an accounting of how this site was made.',
    keywords: ['bio', 'contact', 'colophon', 'me', 'background'],
    chart: { x: 372, y: 424, r: 9.5 },
    labelSide: 'right',
  },
  {
    id: 'resume',
    name: 'Resume',
    href: '/resume',
    note: 'Experience, on one page',
    statement:
      'The conventional version: education, experience, and the tools I reach for. Structured to be read in under a minute.',
    keywords: ['cv', 'experience', 'education', 'skills', 'hire', 'download'],
    chart: { x: 742, y: 356, r: 7 },
    labelSide: 'right',
  },
];

/** The ecliptic: the chart's one structural line. Threads WORK and RESUME. */
export const ECLIPTIC = { x1: -20, y1: 214, x2: 1020, y2: 404 };

/** Off-frame origin for the graticule arcs, in chart space. */
export const GRATICULE_ORIGIN = { x: -380, y: 700 };

export const CHART_VIEWBOX = { w: 1000, h: 620 };

export function findDestination(id: string): Destination | undefined {
  return DESTINATIONS.find((d) => d.id === id);
}
