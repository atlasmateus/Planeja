import { t, locale } from './i18n.js';

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class' || k === 'className') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k.includes('-') || k === 'role') el.setAttribute(k, v === true ? '' : v);
    else {
      try { el[k] = v; }
      catch { el.setAttribute(k, v === true ? '' : v); }
    }
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return el;
}

export function field(labelText, control) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, labelText), control);
}

export function makeSelect(options, value, props = {}) {
  const s = h('select', props);
  for (const o of options) s.appendChild(h('option', { value: o.value }, o.label));
  if (value !== undefined && value !== null) s.value = String(value);
  return s;
}

export function todayISO() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function formatDate(value) {
  if (!value) return '';
  let d;
  if (value instanceof Date) d = value;
  else if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, day] = value.split('-').map(Number);
    d = new Date(y, m - 1, day);
  } else d = new Date(value);
  if (isNaN(d)) return String(value);
  return new Intl.DateTimeFormat(locale(), { year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function toast(msg, ms = 3000) {
  const stack = document.getElementById('toast-stack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = 'toast-item';
  el.textContent = msg;
  stack.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 320);
  }, ms);
}

let bottomToastTimer = null;

export function toastWithActions(msg, actions = [], ms = 5000) {
  const el = document.getElementById('toast');
  if (!el) return;
  clearTimeout(bottomToastTimer);
  el.innerHTML = '';
  el.appendChild(h('span', { class: 'toast-text' }, msg));

  const wrap = h('div', { class: 'toast-actions' });
  for (const a of actions) {
    const btn = h('button', {
      type: 'button',
      class: 'toast-btn',
      title: a.label || '',
      'aria-label': a.label || '',
      onclick: async (e) => {
        e.stopPropagation();
        clearTimeout(bottomToastTimer);
        el.classList.add('oculto');
        if (a.onClick) await a.onClick();
      },
    });
    if (a.iconHtml) btn.innerHTML = a.iconHtml;
    else btn.textContent = a.icon || a.label || '';
    wrap.appendChild(btn);
  }

  el.appendChild(wrap);
  el.classList.remove('oculto');
  bottomToastTimer = setTimeout(() => el.classList.add('oculto'), ms);
}

export function openModal({ title, body, saveLabel, cancelLabel, onSave, hideSave = false, danger = false }) {
  return new Promise((resolve) => {
    let closed = false;
    const backdrop = h('div', { class: 'modal-backdrop' });
    const box = h('div', { class: 'modal-box' });
    const modal = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' }, box);
    backdrop.appendChild(modal);

    function close(val) {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      resolve(val);
    }

    function onKey(e) { if (e.key === 'Escape') close(false); }

    const closeBtn = h('button', {
      type: 'button', class: 'modal-close', 'aria-label': t('close'),
      onclick: () => close(false),
    }, '×');

    const head = h('div', { class: 'modal-head' }, h('h3', {}, title), closeBtn);

    const content = h('div', { class: 'modal-body' });
    if (Array.isArray(body)) content.append(...body);
    else content.append(body);

    box.append(head, content);

    if (!hideSave) {
      const saveBtn = h('button', {
        type: 'button',
        class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'),
        onclick: async () => {
          if (saveBtn.disabled) return;
          saveBtn.disabled = true;
          try {
            const res = onSave ? await onSave() : true;
            if (res === false) return;
            close(true);
          } finally {
            saveBtn.disabled = false;
          }
        },
      }, saveLabel || t('save'));

      const foot = h('div', { class: 'modal-foot' },
        h('button', { type: 'button', class: 'btn', onclick: () => close(false) }, cancelLabel || t('cancel')),
        saveBtn
      );
      box.appendChild(foot);
    }

    document.getElementById('modal-root').appendChild(backdrop);
    document.addEventListener('keydown', onKey);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(false); });

    const first = box.querySelector('input, select, textarea, button');
    if (first) setTimeout(() => first.focus(), 0);
  });
}

export function confirmDialog(title, message, confirmLabel, danger = true) {
  return openModal({
    title,
    body: h('p', { class: 'modal-message' }, message),
    saveLabel: confirmLabel || t('delete'),
    danger,
    onSave: () => true,
  });
}

// Transição suave ao abrir/fechar cartões (navegadores sem suporte só atualizam)
export function smooth(fn) {
  if (document.startViewTransition) document.startViewTransition(fn);
  else fn();
}
