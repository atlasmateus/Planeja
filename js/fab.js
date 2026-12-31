let fabEl = null;

export function initFab() {
  if (fabEl) return;
  fabEl = document.createElement('button');
  fabEl.id = 'fab';
  fabEl.type = 'button';
  fabEl.className = 'fab oculto';
  fabEl.addEventListener('click', () => {
    if (typeof fabEl._action === 'function') fabEl._action();
  });
  document.body.appendChild(fabEl);
}

export function setFab({ action, ariaLabel = '' } = {}) {
  if (!fabEl) return;
  fabEl.textContent = '+';
  fabEl.setAttribute('aria-label', ariaLabel);
  fabEl._action = action;
  fabEl.classList.remove('oculto');
}

export function hideFab() {
  if (fabEl) fabEl.classList.add('oculto');
}
