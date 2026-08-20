import { hashStr, mulberry32 } from './rand';

export type ThemeKey = 'hub' | 'home' | 'formal' | 'forge' | 'dusk';

export interface Theme {
  /** Sky gradient stops, top -> horizon (2 or 3). */
  sky: string[];
  /** Light sources: position in % of the sky box, radius in % of width. */
  suns: { color: string; x: number; y: number; size: number }[];
  /** Silhouette ridge fills, back -> front. Front is near-black. */
  ridges: [string, string, string];
  /** Accent for labels / links. */
  accent: string;
  /** Body text colour. */
  text: string;
}

export const THEMES: Record<ThemeKey, Theme> = {
  hub: {
    sky: ['#05060b', '#0a0e1a'],
    suns: [{ color: '#ffd9a0', x: 50, y: 62, size: 26 }],
    ridges: ['#0d1220', '#070a12', '#04060b'],
    accent: '#e8c98f',
    text: '#e8e4da',
  },
  home: {
    sky: ['#1c1008', '#38200e'],
    suns: [{ color: '#ffb066', x: 74, y: 68, size: 22 }],
    ridges: ['#241407', '#160c04', '#0a0603'],
    accent: '#ffb066',
    text: '#efe7d8',
  },
  formal: {
    sky: ['#0a1120', '#16233c'],
    suns: [{ color: '#cdd9f2', x: 30, y: 44, size: 16 }],
    ridges: ['#101a2e', '#0a1220', '#050a13'],
    accent: '#9fb6e8',
    text: '#dde3ef',
  },
  forge: {
    sky: ['#080d18', '#101a2c'],
    suns: [{ color: '#8fa9e6', x: 62, y: 40, size: 12 }],
    ridges: ['#0e1626', '#070c17', '#04070d'],
    accent: '#8fa9e6',
    text: '#d7dde8',
  },
  dusk: {
    sky: ['#17091f', '#3a1426', '#6b2d16'],
    suns: [
      { color: '#e08ab0', x: 38, y: 40, size: 18 },
      { color: '#ffb066', x: 62, y: 36, size: 12 },
    ],
    ridges: ['#2a0e1c', '#180812', '#0b0408'],
    accent: '#e8a08a',
    text: '#ecdfd4',
  },
};

/** Deterministic silhouette ridge paths for a slug, in a 1440x360 space. */
export function ridgePaths(slug: string, seedSalt = 'ridges'): [string, string, string] {
  const rand = mulberry32(hashStr(slug + seedSalt));
  const W = 1440;
  const H = 360;
  const paths: string[] = [];
  for (let layer = 0; layer < 3; layer++) {
    const amp = 34 - layer * 7;
    const base = 120 + layer * 84;
    const step = 26 + layer * 9;
    let d = `M 0 ${H} L 0 ${base.toFixed(1)}`;
    for (let x = 0; x <= W; x += step) {
      const y = base - Math.abs(rand() * 2 - 1) * amp - Math.sin(x * 0.004 + layer * 3.1 + rand() * 6) * amp * 0.35;
      d += ` L ${x} ${y.toFixed(1)}`;
    }
    d += ` L ${W} ${H} Z`;
    paths.push(d);
  }
  return [paths[0]!, paths[1]!, paths[2]!];
}

/** Mild deterministic hue drift for child nodes of a themed section. */
export function themeFor(node: { theme: ThemeKey; id: string }): Theme {
  return THEMES[node.theme];
}
