export function showIntro(container: HTMLElement): void {
  const box = document.createElement('div');
  box.className = 'intro';
  box.innerHTML = `
    <p class="intro__title label">DEEP SPACE</p>
    <p class="intro__body">You are drifting forward. Move your cursor to look around — ringed systems are one hop away on the knowledge graph; hover one and click to jump.</p>
    <p class="intro__hint label"><kbd>⌘K</kbd> opens the star map · <kbd>esc</kbd> closes it</p>
  `;
  container.appendChild(box);

  let dismissed = false;
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    box.classList.add('is-out');
    window.setTimeout(() => box.remove(), 700);
    window.removeEventListener('pointerdown', dismiss);
    window.removeEventListener('keydown', dismiss);
  };
  window.addEventListener('pointerdown', dismiss);
  window.addEventListener('keydown', dismiss);
  window.setTimeout(dismiss, 9000);
}
