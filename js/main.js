import { db } from './db.js';
import { t, getLang } from './i18n.js';
import { h, toast } from './ui.js';
import { APP_VERSION } from './config.js';
import { renderTripsView } from './trips.js';
import { renderExpensesView } from './expenses.js';
import { renderSettingsView } from './settings.js';
import { checkGoalNotifications } from './goals.js';
import { initFab, hideFab } from './fab.js';
import { initTheme } from './prefs.js';
import { purgeOldTrash } from './trash.js';
import { setActiveTripId } from './state.js';

const ICONS = {
  trips: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 12h18"/></svg>`,
  expenses: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z"/><path d="M9 8h6M9 12h6"/></svg>`,
  settings: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2" fill="currentColor" stroke="none"/><circle cx="16" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="10" cy="18" r="2" fill="currentColor" stroke="none"/></svg>`,
};

const NAV = [
  { id: 'trips', icon: ICONS.trips, label: 'menuTrips' },
  { id: 'expenses', icon: ICONS.expenses, label: 'menuExpenses' },
  { id: 'settings', icon: ICONS.settings, label: 'menuSettings' },
];

let currentMenu = 'trips';
const navEl = document.getElementById('bottom-nav');
const viewEl = document.getElementById('view');

function makeNavIcon(svg) {
  const span = document.createElement('span');
  span.className = 'nav-icon';
  span.innerHTML = svg;
  return span;
}

function renderNav() {
  navEl.innerHTML = '';
  for (const item of NAV) {
    const active = currentMenu === item.id;
    navEl.appendChild(h('button', {
      type: 'button',
      class: 'nav-btn' + (active ? ' active' : ''),
      'aria-label': t(item.label),
      title: t(item.label),
      'aria-current': active ? 'page' : false,
      onclick: () => {
        if (currentMenu === item.id) {
          if (item.id === 'trips') {
            setActiveTripId(null);
            renderView();
          }
          return;
        }
        currentMenu = item.id;
        renderNav();
        renderView();
      },
    }, makeNavIcon(item.icon)));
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
  initTheme();

  document.getElementById('splash-version').textContent = 'v' + APP_VERSION;
  applyDocumentMeta();

  try {
    await db.open();
    await purgeOldTrash();
  } catch (e) {
    console.error(e);
  }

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
