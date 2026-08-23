import { createSpace, type SpaceApi } from './space/space';
import { byId, bySlug, type SystemNode } from './core/data';
import { parsePath, type Route } from './core/router';
import { tween, easeOutCubic, easeInOutCubic, type Tween } from './core/tween';
import { renderContentPage } from './pages/content';
import { createHud } from './ui/hud';
import { createPalette } from './ui/palette';
import { createMap } from './ui/map';
import { showIntro } from './ui/intro';
import { showTitleIntro, shouldPlayTitleIntro } from './ui/title-intro';

const BOOST_MS = 650; // coast -> lightspeed
const CRUISE_MS = 1150; // at speed
const ARRIVE_MS = 750; // decel + fade into the page

export function boot(root: HTMLElement) {
  const canvas = root.querySelector<HTMLCanvasElement>('canvas#space-canvas')!;
  const ui = root.querySelector<HTMLElement>('#ui')!;
  const pages = root.querySelector<HTMLElement>('#pages')!;

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- state ---------------------------------------------------------------
  let route: Route = parsePath(location.pathname);
  let pageEl: HTMLElement | null = null;
  let pageNode: SystemNode | null = null;
  let lastSystemId: string | null = null;
  let currentId = 'hub'; // where the visitor is on the graph
  let jumping = false;
  let skipSpaceFocus = false; // arrival at a system is not a "return to space" pan
  let tweens: Tween[] = [];
  let sequence = 0; // guards stale timelines
  let pageOpen = false; // content page covering the space scene
  let overlayCount = 0; // star map / palette open

  const hud = createHud(ui, () => openMap(), () => leaveToSpace());
  // The ⌘K quick-jump palette manages itself (its own key handler); we only
  // wire its open/close into the overlay pause and the map.
  createPalette(ui, (n) => quickTravel(n), {
    onOpen: () => {
      map.close();
      overlayOpen();
    },
    onClose: overlayClose,
  });
  let closingMapForJump = false; // suppress the onClose route reset when a jump follows
  const map = createMap(
    ui,
    (n) => {
      closingMapForJump = true;
      map.close();
      closingMapForJump = false;
      travelTo(n);
    },
    {
      onOpen: overlayOpen,
      onClose: () => {
        overlayClose();
        // Closing the map because a jump was chosen must not navigate('/'),
        // which would start a focus pan that blocks the travel pan.
        if (route.kind === 'map' && !closingMapForJump) navigate('/');
      },
    }
  );

  function openMap() {
    map.open();
  }

  function overlayOpen() {
    overlayCount++;
    space.setPaused(true);
  }

  function overlayClose() {
    overlayCount = Math.max(0, overlayCount - 1);
    if (overlayCount === 0) space.setPaused(pageOpen);
  }

  function refreshReachable() {
    const node = byId.get(currentId);
    space.setReachable(node ? node.related : []);
  }

  const space: SpaceApi = createSpace(canvas, {
    onJump: (n) => travelTo(n),
    onHover: (n) => {
      document.body.classList.toggle('is-hovering', !!n);
    },
    onSpeed: (s) => hud.setSpeed(s),
  });

  // Dev hook: lets a screenshot harness drive the scene directly.
  // Exposed only in development; the production bundle doesn't ship it.
  if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__dsh = {
    setWarp: (s: number, o: number) => space.setWarp(s, o),
    setSystemsAlpha: (a: number) => space.setSystemsAlpha(a),
    getJumping: () => jumping,
    getState: () => ({ ...space.getState(), appJumping: jumping }),
    getScreenPositions: () => space.getScreenPositions(),
    getHovered: () => space.getHovered(),
    getCameraQ: () => space.getCameraQ(),
    getCurrent: () => currentId,
    setPose: (pitch: number, yaw: number) => space.setPose(pitch, yaw),
  };
  }

  // ---- timeline helpers ----------------------------------------------------
  function killTweens() {
    for (const t of tweens) t.cancel();
    tweens = [];
  }

  /** Append tweens, discarding any that already finished — keeps the array
   *  bounded to active timelines over a long session. */
  function keepTween(...ts: Tween[]): Tween {
    tweens = [...tweens.filter((x) => !x.done), ...ts];
    return ts[0]!;
  }

  /** Reveal a page by tweening opacity/translate — driven by the same rAF
   *  loop as the warp, so it can never freeze on a compositor stall. */
  function revealPage(el: HTMLElement, done?: () => void) {
    if (still) {
      el.style.opacity = '1';
      el.style.transform = 'none';
      done?.();
      return;
    }
    el.style.opacity = '0';
    el.style.transform = 'translateY(16px)';
    keepTween(
      tween(0, 1, 700, easeOutCubic, (v) => {
        el.style.opacity = String(v);
        el.style.transform = v < 1 ? 'translateY(' + (1 - v) * 16 + 'px)' : 'none';
      }, done)
    );
  }

  /** Fade a page out over `ms` then remove it. */
  function fadeOutPage(el: HTMLElement, ms: number, done?: () => void) {
    if (still) {
      el.remove();
      done?.();
      return;
    }
    keepTween(
      tween(1, 0, ms, easeOutCubic, (v) => {
        el.style.opacity = String(v);
      }, () => {
        el.remove();
        done?.();
      })
    );
  }

  function showPage(node: SystemNode) {
    pageEl?.remove();
    pageEl = renderContentPage(node, (n) => travelTo(n));
    pages.appendChild(pageEl);
    revealPage(pageEl);
    pageNode = node;
    currentId = node.id;
    refreshReachable();
    map.setCurrent(node.id);
    hud.setView('content');
    hud.setRegion(node.name.toUpperCase() + ' · SECTOR ' + Math.abs(node.pos[2]).toFixed(0));
    document.title = node.name + ' — Lukas Rhoades';
    lastSystemId = node.id;
    // The space scene stands still and hides its systems behind the page.
    pageOpen = true;
    space.setSystemsAlpha(0);
    space.setPaused(true);
    window.scrollTo(0, 0);
  }

  function hidePage() {
    pageEl?.remove();
    pageEl = null;
    pageNode = null;
    pageOpen = false;
    if (overlayCount === 0) space.setPaused(false);
    hud.setView('space');
    hud.setRegion('DEEP SPACE');
    document.title = 'Lukas Rhoades';
  }

  // ---- teleport (Cmd-K): instant, no hyperspace ----------------------------
  function quickTravel(node: SystemNode) {
    sequence++; // invalidate any in-flight warp timeline
    killTweens();
    jumping = false;
    space.jumping = false;
    space.setWarp(0, 1);
    space.setSystemsAlpha(1, 1);
    if (pageEl) {
      pageEl.remove();
      pageEl = null;
      pageNode = null;
    }
    pageOpen = false;
    space.setPaused(overlayCount > 0);
    if (node.type === 'hub') {
      currentId = 'hub';
      refreshReachable();
      map.setCurrent('hub');
      // The camera is where it is; don't let applyRoute re-pan to lastSystemId.
      skipSpaceFocus = true;
      navigate('/');
      skipSpaceFocus = false;
    } else {
      navigate(node.slug); // showPage tracks current
    }
  }

  // ---- travel: space -> hyperspace -> page ---------------------------------
  function travelTo(node: SystemNode) {
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__lastTravel = node.id;
    if (jumping) return;
    if (still) {
      navigate(node.slug);
      return;
    }
    jumping = true;
    space.jumping = true;
    const seq = ++sequence;

    // Page -> page jumps start with a quick page fade.
    if (pageEl) {
      const el = pageEl;
      fadeOutPage(el, 220);
      pageEl = null;
      pageNode = null;
    }
    pageOpen = false;
    space.setPaused(overlayCount > 0);

    // 1. Steady pan: align the target system with screen centre.
    // 2. Warp: boost, cruise, decelerate; the streaks converge where the
    //    system was centred, so the jump flies INTO the clicked star.
    space.panToSystem(node.id, 950, () => {
      if (seq !== sequence) return;
      keepTween(
        tween(0, 1, BOOST_MS, easeOutCubic, (v) => space.setWarp(v, 1)),
        tween(1, 0, BOOST_MS + 120, easeOutCubic, (v) => space.setSystemsAlpha(v, 1 - 0.22 * (1 - v)))
      );

      window.setTimeout(() => {
        if (seq !== sequence) return;
        // Arrival: decelerate while the warp quad and the page crossfade.
        const t0 = performance.now();
        const arrive = () => {
          if (seq !== sequence) return;
          const p = Math.min(1, (performance.now() - t0) / ARRIVE_MS);
          space.setWarp(1 - easeInOutCubic(p), Math.max(0, 1 - p * 1.6));
          if (p < 0.62) {
            requestAnimationFrame(arrive);
            return;
          }
          finish();
        };
        arrive();
      }, BOOST_MS + CRUISE_MS);
    });

    function finish() {
      if (seq !== sequence) return;
      killTweens();
      space.setWarp(0, 1);
      space.jumping = false;
      jumping = false;
      if (node.type === 'hub') {
        // The hub is a star like any other: arriving there is landing back in
        // space, looking at the hub. The star map is a button away.
        currentId = 'hub';
        refreshReachable();
        map.setCurrent('hub');
        // The warp tween left the systems dark — fade them back in so the
        // galaxy (and its overlays) are visible again at the hub.
        keepTween(tween(0, 1, 520, easeOutCubic, (v) => space.setSystemsAlpha(v)));
        // The camera is already centred on the hub — arriving is not a
        // "return to space", so don't let applyRoute re-pan to lastSystemId.
        skipSpaceFocus = true;
        navigate('/');
        skipSpaceFocus = false;
      } else navigate(node.slug);
    }
  }

  // ---- leave: page -> space near the system --------------------------------
  // Deliberately NO hyperspace: leaving a planet is a quiet fade back to the
  // void, not a jump. Warp belongs to travelling to the NEXT system.
  function leaveToSpace() {
    if (jumping || !pageNode) return;
    if (still) {
      navigate('/');
      return;
    }
    const origin = pageNode;
    jumping = true;
    const seq = ++sequence;

    pageOpen = false;
    space.setPaused(false);
    // Orient toward the system we came from (slerp pan, no streaks).
    space.focusOn(origin.id);
    if (pageEl) {
      const el = pageEl;
      fadeOutPage(el, 260);
      pageEl = null;
      pageNode = null;
    }
    // The systems fade back in as the page lifts.
    keepTween(tween(0, 1, 520, easeOutCubic, (v) => space.setSystemsAlpha(v)));

    window.setTimeout(() => {
      if (seq !== sequence) return;
      jumping = false;
      navigate('/');
      hud.toast('Returned to space near ' + origin.name);
    }, 640);
  }

  // ---- routing -------------------------------------------------------------
  function applyRoute(next: Route) {
    route = next;
    if (next.kind === 'space') {
      hidePage();
      // Pan toward the last system only on genuine returns to space (leave /
      // back / map close) — not on arrivals, where the camera is already aimed.
      if (!skipSpaceFocus) space.focusOn(lastSystemId ?? 'hub');
    } else if (next.kind === 'content') {
      const node = bySlug.get(next.slug);
      if (node) showPage(node);
      else hud.toast('Unknown destination');
    } else if (next.kind === 'map') {
      openMap();
    }
  }

  function navigate(path: string) {
    history.pushState({}, '', path);
    applyRoute(parsePath(path));
  }

  window.addEventListener('popstate', () => {
    applyRoute(parsePath(location.pathname));
  });

  // ---- start ---------------------------------------------------------------
  refreshReachable();
  applyRoute(route);
  if (route.kind === 'space') {
    if (shouldPlayTitleIntro()) {
      showTitleIntro(ui, { reducedMotion: still, onDone: () => showIntro(ui) });
    } else {
      showIntro(ui);
    }
  }
}
