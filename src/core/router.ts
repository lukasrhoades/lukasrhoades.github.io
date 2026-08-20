export type Route =
  | { kind: 'space' }
  | { kind: 'map' }
  | { kind: 'content'; slug: string };

export function parsePath(path: string): Route {
  const p = path.replace(/\/$/, '') || '/';
  if (p === '/') return { kind: 'space' };
  if (p === '/map') return { kind: 'map' };
  return { kind: 'content', slug: p.slice(1) };
}

export function hrefFor(slug: string): string {
  return slug === '/' ? '/' : slug;
}
