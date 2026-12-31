import { db } from './db.js';
import { t, getLang } from './i18n.js';
import { h, toast } from './ui.js';
import { APP_VERSION } from './config.js';
import { renderTripsView } from './trips.js';
import { renderExpensesView } from './expenses.js';
import { renderSettingsView } from './settings.js';
import { checkGoalNotifications } from './goals.js';
import { initFab, hideFab } from './fab.js';

const NAV = [
  { id: 'trips', icon: '🧳', label: 'menuTrips' },
  { id: 'expenses', icon: '💸', label: 'menuExpenses' },
  { id: 'settings', icon: '⚙️', label: 'menuSettings' },
];

let currentMenu = 'trips';
const navEl = document.getElementById('bottom-nav');
const viewEl = document.getElementById('view');

function renderNav() {
  navEl.innerHTML = '';
  for (const item of NAV) {
    const active = currentMenu === item.id;
    navEl.appendChild(h('button', {
      type: 'button',
      class: 'nav-btn' + (active ? ' active' : ''),
      'aria-current': active ? 'page' : false,
      onclick: () => {
        if (currentMenu === item.id) return;
        currentMenu = item.id;
        renderNav();
        renderView();
      },
    },
      h('span', { class: 'nav-icon' }, item.icon),
      h('span', { class: 'nav-label' }, t(item.label))
    ));
  }
}

async function renderView() {
  viewEl.innerHTML = '';
  hideFab();
  if (currentMenu === 'trips') await renderTripsView(viewEl);
  else if (currentMenu === 'expenses') await renderExpensesView(viewEl);
  else renderSettingsView(viewEl);
}

function applyDocumentMeta() {
  document.documentElement.lang = getLang();
  document.title = t('appName');
}

window.addEventListener('planeja:refresh', async () => {
  applyDocumentMeta();
  renderNav();
  await renderView();
});

async function init() {
  document.getElementById('splash-version').textContent = 'v' + APP_VERSION;
  applyDocumentMeta();

  try { await db.open(); } catch (e) { console.error(e); }

  initFab();
  renderNav();
  await renderView();
  await checkGoalNotifications();

  setTimeout(() => {
    const sp = document.getElementById('splash');
    if (!sp) return;
    sp.classList.add('hide');
    setTimeout(() => sp.remove(), 450);
  }, 500);

  if ('serviceWorker' in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) toast(t('toastUpdated'), 4500);
    });
    navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  }
}

init();
