import { SYSTEMS, byId, type SystemNode } from '../core/data';
import { computeLayout } from '../core/galaxy';
import { THEMES } from '../core/theme';
import { hashStr } from '../core/rand';

export interface MapApi {
  open(): void;
  close(): void;
  isOpen(): boolean;
  setCurrent(id: string): void;
  destroy(): void;
}

interface Pt {
  x: number;
  y: number;
}

export function createMap(container: HTMLElement, onJump: (n: SystemNode) => void, opts?: { onOpen?: () => void; onClose?: () => void }): MapApi {
  const layout = computeLayout(SYSTEMS);
  const root = document.createElement('div');
  root.className = 'map';
  root.hidden = true;
  root.innerHTML =
    '<div class="map__toolbar">' +
    '<div class="map__field">' +
    '<span class="label map__hint">&#8995;</span>' +
    '<input class="map__search" type="text" placeholder="Search the galaxy — name, topic, tool…" autocomplete="off" spellcheck="false" />' +
    '</div>' +
    '<button class="map__close label">esc — close</button>' +
    '</div>' +
    '<canvas class="map__canvas"></canvas>' +
    '<div class="map__readout label"></div>';
  container.appendChild(root);

  const canvas = root.querySelector<HTMLCanvasElement>('.map__canvas')!;
  const ctx = canvas.getContext('2d')!;
  const input = root.querySelector<HTMLInputElement>('.map__search')!;
  const readout = root.querySelector<HTMLElement>('.map__readout')!;
  const closeBtn = root.querySelector<HTMLElement>('.map__close')!;

  let open = false;
  let currentId = 'hub';
  let hoverId: string | null = null;
  let searchMatches = new Set<string>();
  let searchTerm = '';

  // ---- view transform -----------------------------------------------------
  let vx = 0, vy = 0, vs = 1, s0 = 1;
  let w = 0, h = 0;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  function fit() {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const n of SYSTEMS) {
      const p = layout.get(n.id)!;
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    const spanX = Math.max(0.001, maxX - minX);
    const spanY = Math.max(0.001, maxY - minY);
    const cxp = (minX + maxX) / 2;
    const cyp = (minY + maxY) / 2;
    s0 = Math.min((w - 220) / spanX, (h - 260) / spanY);
    vs = s0;
    vx = w / 2 - cxp * vs;
    vy = h / 2 + 30 - cyp * vs;
  }

  function resize() {
    w = root.clientWidth;
    h = root.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fit();
  }

  const toScreen = (p: Pt): Pt => ({ x: p.x * vs + vx, y: p.y * vs + vy });

  // ---- drawing ------------------------------------------------------------
  function nodeCore(n: SystemNode): number {
    return n.type === 'hub' ? 8 : n.type === 'section' ? 6 : n.type === 'note' ? 3 : 4;
  }

  function draw() {
    ctx.clearRect(0, 0, w, h);

    // Graticule: survey rings around the hub.
    ctx.strokeStyle = 'rgba(239,233,219,0.05)';
    ctx.lineWidth = 1;
    for (const r of [1, 2]) {
      const c = toScreen({ x: 0, y: 0 });
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * vs, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Edges: graph routes between connected systems.
    ctx.lineWidth = 1;
    for (const n of SYSTEMS) {
      for (const rid of n.related) {
        if (rid <= n.id) continue; // dedupe
        const t = byId.get(rid);
        if (!t) continue;
        const a = toScreen(layout.get(n.id)!);
        const b = toScreen(layout.get(t.id)!);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dl = Math.hypot(dx, dy) || 1;
        const n1 = -dy / dl;
        const n2 = dx / dl;
        const seed = (hashStr(n.id + '>' + rid) / 0xffffffff) * 2 - 1;
        const bend = dl * 0.16 * seed;
        ctx.strokeStyle =
          n.type === 'hub' || t.type === 'hub'
            ? 'rgba(232,201,143,0.16)'
            : 'rgba(239,233,219,0.1)';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(mx + n1 * bend, my + n2 * bend, b.x, b.y);
        ctx.stroke();
      }
    }

    // Nodes.
    for (const n of SYSTEMS) {
      const p = toScreen(layout.get(n.id)!);
      const core = nodeCore(n);
      const isHover = hoverId === n.id;
      const isCurrent = n.id === currentId;
      const isMatch = searchMatches.has(n.id);
      if (p.x < -80 || p.x > w + 80 || p.y < -80 || p.y > h + 80) continue;

      const accent = n.type === 'hub' ? '#e8c98f' : THEMES[n.theme].accent;
      const r = core * (isHover ? 1.9 : 1);

      // Glow.
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4);
      g.addColorStop(0, hexA(accent, isHover ? 0.5 : 0.3));
      g.addColorStop(1, hexA(accent, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 4, 0, Math.PI * 2);
      ctx.fill();

      // Search highlight ring.
      if (isMatch) {
        ctx.strokeStyle = 'rgba(255,155,82,0.85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 2.6, 0, Math.PI * 2);
        ctx.stroke();
      }

      // You-are-here dashed ring.
      if (isCurrent) {
        ctx.strokeStyle = 'rgba(239,233,219,0.5)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 2.4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Core + ring.
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = hexA(accent, isHover ? 0.9 : 0.45);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 1.9, 0, Math.PI * 2);
      ctx.stroke();

      // Label: sections always, children once zoomed in.
      const showLabel =
        n.type === 'section' || n.type === 'hub' || isHover || isMatch || vs > s0 * 1.7;
      if (showLabel) {
        ctx.font = '500 10px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = isHover ? 'rgba(239,233,219,1)' : 'rgba(239,233,219,0.78)';
        ctx.fillText(n.name.toUpperCase(), p.x, p.y - r * 2.2 - 4);
        if (isHover || isMatch) {
          ctx.font = '400 9px "IBM Plex Mono", monospace';
          ctx.fillStyle = 'rgba(139,138,130,0.9)';
          ctx.fillText(n.slug, p.x, p.y - r * 2.2 + 10);
        }
      }
    }

    // Readout.
    readout.textContent =
      'HUB SECTOR · ' + SYSTEMS.length + ' SYSTEMS · ' + linkCount() + ' ROUTES' +
      (searchTerm ? ' · ' + searchMatches.size + ' MATCHES' : '');
  }

  function linkCount(): number {
    let c = 0;
    for (const n of SYSTEMS) for (const r of n.related) if (r > n.id) c++;
    return c;
  }

  function hexA(hex: string, a: number): string {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }

  // ---- interaction --------------------------------------------------------
  function hit(x: number, y: number): string | null {
    let best: string | null = null;
    let bestD = Infinity;
    for (const n of SYSTEMS) {
      const p = toScreen(layout.get(n.id)!);
      const d = Math.hypot(x - p.x, y - p.y);
      const limit = Math.max(16, nodeCore(n) * 2.4);
      if (d < limit && d < bestD) {
        best = n.id;
        bestD = d;
      }
    }
    return best;
  }

  let dragging = false;
  let moved = 0;
  let lastX = 0, lastY = 0;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchDist = 0;

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    if (pointers.size === 1) {
      dragging = true;
      moved = 0;
      lastX = e.clientX;
      lastY = e.clientY;
    } else if (pointers.size === 2) {
      const pts = [...pointers.values()];
      pinchDist = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
      dragging = false;
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (pointers.has(e.pointerId)) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (pointers.size === 2) {
      const pts = [...pointers.values()];
      const d = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
      if (pinchDist > 0) {
        const k = d / pinchDist;
        zoomAt((pts[0]!.x + pts[1]!.x) / 2, (pts[0]!.y + pts[1]!.y) / 2, k);
      }
      pinchDist = d;
      return;
    }
    if (dragging) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      moved += Math.abs(dx) + Math.abs(dy);
      vx += dx;
      vy += dy;
      lastX = e.clientX;
      lastY = e.clientY;
      draw();
      return;
    }
    hoverId = hit(e.clientX, e.clientY);
    canvas.style.cursor = hoverId ? 'pointer' : 'grab';
    draw();
  };

  const onPointerUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchDist = 0;
    if (dragging && pointers.size === 0) {
      dragging = false;
      if (moved < 6) {
        const id = hit(e.clientX, e.clientY);
        if (id) {
          const node = byId.get(id);
          if (node) onJump(node);
        }
      }
    }
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const k = Math.exp(-e.deltaY * 0.0012);
    zoomAt(e.clientX, e.clientY, k);
  };

  function zoomAt(cx: number, cy: number, k: number) {
    const ns = Math.min(Math.max(vs * k, s0 * 0.25), s0 * 16);
    const k2 = ns / vs;
    vx = cx - (cx - vx) * k2;
    vy = cy - (cy - vy) * k2;
    vs = ns;
    draw();
  }

  const onKey = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') close();
  };

  const onInput = () => {
    searchTerm = input.value.trim().toLowerCase();
    searchMatches = new Set<string>();
    if (searchTerm) {
      for (const n of SYSTEMS) {
        if (
          n.name.toLowerCase().includes(searchTerm) ||
          n.slug.includes(searchTerm) ||
          n.keywords.some((k) => k.includes(searchTerm))
        ) {
          searchMatches.add(n.id);
        }
      }
      const first = SYSTEMS.find((n) => searchMatches.has(n.id));
      if (first) {
        const p = layout.get(first.id)!;
        const target = Math.max(vs, s0 * 3.2);
        vs = target;
        vx = w / 2 - p.x * vs;
        vy = h / 2 - 50 - p.y * vs;
      }
    }
    draw();
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  input.addEventListener('input', onInput);
  window.addEventListener('keydown', onKey);
  closeBtn.addEventListener('click', close);

  function openIt() {
    if (open) return;
    opts?.onOpen?.();
    open = true;
    root.hidden = false;
    resize();
    draw();
  }

  function close() {
    if (!open) return;
    open = false;
    root.hidden = true;
    input.value = '';
    searchTerm = '';
    searchMatches = new Set();
    hoverId = null;
    opts?.onClose?.();
  }

  const ro = new ResizeObserver(() => {
    if (open) {
      resize();
      draw();
    }
  });
  ro.observe(root);

  return {
    open: openIt,
    close,
    isOpen() {
      return open;
    },
    setCurrent(id: string) {
      currentId = id;
      if (open) draw();
    },
    destroy() {
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      input.removeEventListener('input', onInput);
      window.removeEventListener('keydown', onKey);
      root.remove();
    },
  };
}
