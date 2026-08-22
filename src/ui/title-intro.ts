// Title-card intro: a Star-Wars-style cold open on first visit to space.
// Beats of text recede into the live starfield, then release into the scene.
// - Plays only when arriving at `/` (space) with no session flag.
// - Any key / click / 6s timeout skips; `sessionStorage` prevents replays
//   within a browsing session (use localStorage if you want once-ever).
// - prefers-reduced-motion: static card, fade only.

const SEEN_KEY = 'dsh-intro-seen-v1';

export function shouldPlayTitleIntro(): boolean {
  try {
    return !sessionStorage.getItem(SEEN_KEY);
  } catch {
    return true;
  }
}

export function showTitleIntro(
  container: HTMLElement,
  opts: { reducedMotion: boolean; onDone: () => void }
): void {
  try {
    sessionStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* private mode — fine, it just replays */
  }

  const wrap = document.createElement('div');
  wrap.className = 'title-crawl' + (opts.reducedMotion ? ' is-still' : '');
  wrap.setAttribute('aria-label', 'Lukas Rhoades — a personal site you travel through');

  // Three receding beats + the name card. In still mode they crossfade.
  const beats = [
    { cls: 'crawl__line', text: 'A small galaxy, quietly traveled.' },
    { cls: 'crawl__line', text: 'Every page is a star system. Every link, a route.' },
    { cls: 'crawl__line', text: 'You arrive in deep space.' },
    { cls: 'crawl__name', text: 'LUKAS RHOADES' },
  ];

  let i = 0;
  let skipped = false;
  let timer = 0;

  function showBeat(n: number) {
    [...wrap.children].forEach((el, idx) => {
      el.classList.toggle('is-live', idx === n);
    });
  }

  function finish() {
    if (skipped) return;
    skipped = true;
    window.clearTimeout(timer);
    window.removeEventListener('keydown', skip);
    window.removeEventListener('pointerdown', skip);
    wrap.classList.add('is-out');
    window.setTimeout(() => {
      wrap.remove();
      opts.onDone();
    }, opts.reducedMotion ? 600 : 1100);
  }

  function skip() {
    finish();
  }

  beats.forEach((b) => {
    const p = document.createElement('p');
    p.className = b.cls;
    p.textContent = b.text;
    wrap.appendChild(p);
  });
  container.appendChild(wrap);

  if (opts.reducedMotion) {
    // Static name card, fade out.
    wrap.classList.add('is-still');
    showBeat(beats.length - 1);
    timer = window.setTimeout(finish, 3200);
  } else {
    const STEP_MS = 1500; // per beat
    showBeat(0);
    const next = () => {
      i++;
      if (i < beats.length) {
        showBeat(i);
        timer = window.setTimeout(next, i === beats.length - 1 ? 1900 : STEP_MS);
      } else {
        timer = window.setTimeout(finish, 400);
      }
    };
    timer = window.setTimeout(next, STEP_MS);
  }

  window.addEventListener('keydown', skip);
  window.addEventListener('pointerdown', skip);
}
