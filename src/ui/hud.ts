export interface HudApi {
  setView(v: 'space' | 'content'): void;
  setSpeed(s: number): void;
  setRegion(label: string): void;
  toast(msg: string): void;
  destroy(): void;
}

export function createHud(container: HTMLElement, onMap: () => void, onReturn: () => void): HudApi {
  const hud = document.createElement('div');
  hud.className = 'hud';
  hud.innerHTML = `
    <div class="hud__readout label"><span data-region>DEEP SPACE</span> · <span data-speed>0.00 c</span></div>
    <div class="hud__right">
      <button class="hud-btn label" data-action="map">Star map <kbd>⌘K</kbd></button>
      <button class="hud-btn hud-btn--return label" data-action="return" hidden>Return to space ↑</button>
    </div>
  `;
  container.appendChild(hud);

  const regionEl = hud.querySelector<HTMLElement>('[data-region]')!;
  const speedEl = hud.querySelector<HTMLElement>('[data-speed]')!;
  const mapBtn = hud.querySelector<HTMLElement>('[data-action="map"]')!;
  const returnBtn = hud.querySelector<HTMLElement>('[data-action="return"]')!;
  mapBtn.addEventListener('click', onMap);
  returnBtn.addEventListener('click', onReturn);

  let toastTimer = 0;
  let toastEl: HTMLElement | null = null;

  return {
    setView(v) {
      returnBtn.hidden = v !== 'content';
    },
    setSpeed(s) {
      speedEl.textContent = `${Math.min(99, Math.round(s * 100)) / 100} c`;
    },
    setRegion(label) {
      regionEl.textContent = label;
    },
    toast(msg) {
      if (!toastEl) {
        toastEl = document.createElement('div');
        toastEl.className = 'toast label';
        document.body.appendChild(toastEl);
      }
      toastEl.textContent = msg;
      toastEl.classList.add('is-on');
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toastEl?.classList.remove('is-on'), 3600);
    },
    destroy() {
      hud.remove();
      toastEl?.remove();
    },
  };
}
