import { byId, SYSTEMS, type SystemNode } from '../core/data';
import { esc } from '../core/escape';
import { THEMES, ridgePaths } from '../core/theme';

const TYPE_LABEL: Record<SystemNode['type'], string> = {
  hub: 'HUB',
  section: 'SECTION',
  essay: 'ESSAY',
  note: 'NOTE',
  project: 'CASE STUDY',
};

/** Per-page teardown hooks (e.g. the vin demo's dispose). Registered during
 *  render, run by disposeContentPage before the page is removed. */
const pageTeardown = new WeakMap<HTMLElement, Array<() => void>>();

export function disposeContentPage(el: HTMLElement): void {
  const hooks = pageTeardown.get(el);
  pageTeardown.delete(el);
  if (!hooks) return;
  for (const hook of hooks) {
    try {
      hook();
    } catch (err) {
      console.error('page teardown failed', err);
    }
  }
}

export function renderContentPage(node: SystemNode, onJump: (n: SystemNode) => void): HTMLElement {
  const t = THEMES[node.theme];  const [r1, r2, r3] = ridgePaths(node.id);
  const root = document.createElement('main');
  root.className = 'page';
  const teardownHooks: Array<() => void> = [];
  pageTeardown.set(root, teardownHooks);
  root.style.setProperty('--sky-a', t.sky[0]!);
  root.style.setProperty('--sky-b', t.sky[t.sky.length - 1]!);
  root.style.setProperty('--sky-c', t.sky.length > 2 ? t.sky[1]! : t.sky[0]!);
  root.style.setProperty('--accent', t.accent);
  root.style.setProperty('--text-c', t.text);
  root.style.setProperty('--ridge-back', t.ridges[0]!);
  root.style.setProperty('--ridge-mid', t.ridges[1]!);
  root.style.setProperty('--ridge-front', t.ridges[2]!);

  const suns = t.suns
    .map((s) => `<span class="sun" style="left:${s.x}%;top:${s.y}%;--sun-size:${s.size}%;--sun-c:${s.color}"></span>`)
    .join('');

  const related = node.related
    .map((id) => byId.get(id))
    .filter((n): n is SystemNode => !!n)
    .map(
      (n) =>
        `<li><a href="${esc(n.slug)}" data-jump="${esc(n.id)}"><span class="rel-name">${esc(n.name)}</span><span class="rel-path">${esc(n.slug)}</span></a></li>`
    )
    .join('');

  const body = node.html ? node.html : placeholderBody(node);

  // Section landings list their children (essays/notes/projects), straight
  // from the graph: part_of edges become related neighbours at build time.
  const children = SYSTEMS.filter(
    (n) =>
      (n.type === 'essay' || n.type === 'note' || n.type === 'project') &&
      n.related.includes(node.id)
  );
  const childList =
    children.length && node.type === 'section'
      ? `<section class="page__children">
          <h2>In this system</h2>
          <ul class="child-list">
            ${children
              .map(
                (n) =>
                  `<li><a href="${esc(n.slug)}" data-jump="${esc(n.id)}">
                     <span class="rel-name">${esc(n.name)}</span>
                     <span class="rel-path">${n.type.toUpperCase()} · ${esc(n.slug)}</span>
                     <span class="child-summary">${esc(n.summary)}</span>
                   </a></li>`
              )
              .join('')}
          </ul>
        </section>`
      : '';

  root.innerHTML = `
    <div class="page__scene" aria-hidden="true">
      <div class="sky"></div>
      <div class="suns">${suns}</div>
      <svg class="ridges" viewBox="0 0 1440 360" preserveAspectRatio="none">
        <path class="ridge ridge--back" d="${r1}"></path>
        <path class="ridge ridge--mid" d="${r2}"></path>
        <path class="ridge ridge--front" d="${r3}"></path>
      </svg>
    </div>
    <div class="page__scrim" aria-hidden="true"></div>
    <article class="page__article">
      <header class="page__head">
        <p class="label page__eyebrow">${TYPE_LABEL[node.type]} · ${esc(node.id.toUpperCase())} · SECTOR ${Math.abs(node.pos[2]).toFixed(0)}</p>
        <h1 class="page__title">${esc(node.name)}</h1>
        <p class="page__summary">${esc(node.summary)}</p>
        ${node.topics && node.topics.length ? `<p class="page__topics label">${node.topics.map((t) => `<span class="topic-chip">${esc(t)}</span>`).join(' ')}</p>` : ''}
      </header>
      <div class="page__body">${body}</div>
      ${childList}
      <footer class="page__related">
        <p class="label">Related systems</p>
        <ul class="rel-list">${related}</ul>
      </footer>
    </article>
  `;

  root.querySelectorAll<HTMLElement>('[data-jump]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      const n = byId.get(el.dataset.jump!);
      if (n) onJump(n);
    });
  });

  // Vin page: mount the live WebAssembly editor demo below the body copy.
  if (node.id === 'vin') {
    const demoMount = document.createElement('div');
    demoMount.className = 'vin-demo-mount';
    root.querySelector('.page__body')?.after(demoMount);
    let disposeDemo: (() => void) | null = null;
    let cancelled = false;
    import('../vin/vin-demo')
      .then((m) => {
        // The visitor may have navigated away while the chunk loaded — never
        // mount into a detached subtree (P-M1/C-M6).
        if (cancelled || !demoMount.isConnected) return null;
        return m.mountVinDemo(demoMount);
      })
      .then((dispose) => {
        if (typeof dispose === 'function') {
          disposeDemo = dispose;
          if (cancelled) disposeDemo(); // navigated away mid-load: tear down now
        }
      })
      .catch((err) => {
        console.error('vin demo failed to load', err);
        if (demoMount.isConnected) {
          demoMount.innerHTML =
            '<p class="label">The live editor demo could not be loaded.</p>';
        }
      });
    teardownHooks.push(() => {
      cancelled = true;
      disposeDemo?.();
      disposeDemo = null;
    });
  }

  return root;
}

function placeholderBody(node: SystemNode): string {
  const typeLine: Record<SystemNode['type'], string> = {
    hub: 'The hub is where the map lives: every system, every route, one search away.',
    section:
      'A section landing. Its children orbit as smaller systems nearby — hover them in space, or follow the related systems below.',
    essay: 'An essay planet. The subject sets the sky; the writing lands where this placeholder stands.',
    note: 'A short note — the subject sets the sky; the writing lands where this placeholder stands.',
    project: 'A case study, told problem → approach → result. The shell is ready; the story is coming.',
  };
  return `
    <p>${typeLine[node.type]} This page is a shell — copy lands here from content/<node-id>.md once the content layer is populated.</p>
    <p>Everything around the text is derived from this page's theme: the sky, the light sources, the ridges below the horizon are all deterministic from the slug. Same page, same world, every time.</p>
    <h2>How this fits together</h2>
    <p>This page is a plain, stable URL — a recruiter with forty seconds lands here directly, no travel to replay. The related systems at the foot of the page are real graph neighbours: they come from the same knowledge graph that decides where the stars sit.</p>
  `;
}
