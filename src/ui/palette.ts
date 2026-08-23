import { SYSTEMS, type SystemNode } from '../core/data';
import { esc } from '../core/escape';

export interface PaletteApi {
  open(): void;
  close(): void;
  destroy(): void;
}

export function createPalette(container: HTMLElement, onJump: (n: SystemNode) => void, opts?: { onOpen?: () => void; onClose?: () => void }): PaletteApi {
  const overlay = document.createElement('div');
  overlay.className = 'palette';
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="palette__box" role="dialog" aria-label="Jump to a page">
      <div class="palette__field">
        <span class="label palette__hint">⌘</span>
        <input class="palette__input" type="text" placeholder="Search the map — about, vin, essays…" autocomplete="off" spellcheck="false" />
        <kbd class="palette__esc">esc</kbd>
      </div>
      <ul class="palette__list"></ul>
    </div>
  `;
  container.appendChild(overlay);

  const input = overlay.querySelector<HTMLInputElement>('.palette__input')!;
  const list = overlay.querySelector<HTMLElement>('.palette__list')!;
  let open = false;
  let sel = 0;
  let results: SystemNode[] = [];

  function render(q: string) {
    const query = q.trim().toLowerCase();
    results = query
      ? SYSTEMS.filter((s) => s.name.toLowerCase().includes(query) || s.keywords.some((k) => k.includes(query)))
      : SYSTEMS;
    sel = 0;
    list.innerHTML = results
      .map(
        (n, i) =>
          `<li class="palette__item${i === 0 ? ' is-sel' : ''}" data-idx="${i}">
             <span class="palette__name">${esc(n.name)}</span>
             <span class="palette__path label">${esc(n.slug)}</span>
             <span class="palette__type label">${esc(n.type.toUpperCase())}</span>
           </li>`
      )
      .join('');
    list.querySelectorAll<HTMLElement>('.palette__item').forEach((el) => {
      el.addEventListener('mousemove', () => {
        sel = Number(el.dataset.idx);
        paint();
      });
      el.addEventListener('click', () => pick(Number(el.dataset.idx)));
    });
  }

  function paint() {
    list.querySelectorAll<HTMLElement>('.palette__item').forEach((el, i) => {
      el.classList.toggle('is-sel', i === sel);
    });
  }

  function pick(i: number) {
    const n = results[i];
    if (n) {
      close();
      onJump(n);
    }
  }

  function onKey(e: KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      open ? close() : openIt();
      return;
    }
    if (!open) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      sel = (sel + 1) % results.length;
      paint();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      sel = (sel - 1 + results.length) % results.length;
      paint();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pick(sel);
    }
  }

  function openIt() {
    opts?.onOpen?.();
    open = true;
    overlay.hidden = false;
    render(input.value);
    input.focus();
    input.select();
  }

  function close() {
    if (!open) return;
    open = false;
    overlay.hidden = true;
    input.blur();
    opts?.onClose?.();
  }

  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) close();
  });
  const onInput = () => render(input.value);
  input.addEventListener('input', onInput);
  window.addEventListener('keydown', onKey);

  return {
    open: openIt,
    close,
    destroy() {
      window.removeEventListener('keydown', onKey);
      input.removeEventListener('input', onInput);
      overlay.remove();
    },
  };
}
