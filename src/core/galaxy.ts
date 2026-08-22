import type { SystemNode } from './data';
import { hashStr, mulberry32 } from './rand';

export interface MapPoint {
  x: number;
  y: number;
  depth: number;
}

let cache: Map<string, MapPoint> | null = null;

/** Deterministic 2D layout of the knowledge graph: hub at centre, sections on
 *  a ring, children (essays/projects) orbiting their section outward. Same
 *  content always yields the same galaxy. */
export function computeLayout(nodes: SystemNode[]): Map<string, MapPoint> {
  if (cache) return cache;
  const rnd = mulberry32(hashStr('galaxy-layout-v2'));
  const pts = new Map<string, MapPoint>();

  const hub = nodes.find((n) => n.type === 'hub');
  if (hub) pts.set(hub.id, { x: 0, y: 0, depth: 0.5 });

  const sections = nodes.filter((n) => n.type === 'section');
  const sAngle = new Map<string, number>();
  sections.forEach((s, i) => {
    const base = (i / Math.max(1, sections.length)) * Math.PI * 2 + (rnd() - 0.5) * 0.7;
    sAngle.set(s.id, base);
    pts.set(s.id, { x: Math.cos(base), y: Math.sin(base), depth: 0.8 + rnd() * 0.7 });
  });

  const children = nodes.filter((n) => n.type === 'essay' || n.type === 'project' || n.type === 'note');
  children.forEach((c) => {
    const parent = nodes.find((n) => n.related.includes(c.id)) ?? hub ?? nodes[0];
    const siblings = children.filter((x) => x.related.includes(parent.id));
    const j = Math.max(0, siblings.indexOf(c));
    const n = Math.max(1, siblings.length);
    const off = n > 1 ? (j - (n - 1) / 2) * 0.75 : (rnd() - 0.5) * 0.6;
    const angle = (sAngle.get(parent.id) ?? 0) + off + (rnd() - 0.5) * 0.5;
    const radius = 1.85 + rnd() * 0.4;
    pts.set(c.id, { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, depth: 1.5 + rnd() * 1.1 });
  });

  // A few relaxation passes so same-ring neighbours don't overlap.
  const MIN_D = 0.38;
  const ids = nodes.map((n) => n.id);
  for (let iter = 0; iter < 5; iter++) {
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = pts.get(ids[i])!;
        const b = pts.get(ids[j])!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.001 && d < MIN_D) {
          const push = (MIN_D - d) / 2;
          const ux = dx / d;
          const uy = dy / d;
          a.x -= ux * push;
          a.y -= uy * push;
          b.x += ux * push;
          b.y += uy * push;
        }
      }
    }
  }

  cache = pts;
  return pts;
}

/** Map a node id to its 3D position in space. The graph layout drives the
 *  space: neighbours sit near each other in both views. */
export function spacePos(id: string, p: MapPoint): [number, number, number] {
  const rnd = mulberry32(hashStr(id + ':space'));
  const x = p.x * 27 + (rnd() - 0.5) * 5;
  const y = p.y * 21 + (rnd() - 0.5) * 4;
  const z = -(38 + p.depth * 15 + rnd() * 2);
  return [x, y, z];
}
