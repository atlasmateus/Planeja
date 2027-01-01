import { db } from './db.js';
import { t, getLang } from './i18n.js';
import { h, toast } from './ui.js';
import { APP_VERSION } from './config.js';
import { renderTripsView } from './trips.js';
import { renderExpensesView, resetExpensesSelection } from './expenses.js';
import { renderSettingsView } from './settings.js';
import { initFab, hideFab } from './fab.js';
import { initTheme } from './prefs.js';
import { purgeOldTrash } from './trash.js';
import { setActiveTripId } from './state.js';
import { initBell, refreshAlerts, openAlertsPopup } from './alerts.js';
import { iconHtml } from './icons.js';

const NAV = [
  { id: 'trips', icon: 'navTrips', label: 'menuTrips' },
  { id: 'expenses', icon: 'navExpenses', label: 'menuExpenses' },
  { id: 'settings', icon: 'navSettings', label: 'menuSettings' },
];

let currentMenu = 'trips';
const navEl = document.getElementById('bottom-nav');
const viewEl = document.getElementById('view');

function makeNavIcon(name) {
  const span = document.createElement('span');
  span.className = 'nav-icon';
  span.innerHTML = iconHtml(name);
  return span;
}

function positionIndicator() {
  const indicator = navEl.querySelector('.nav-indicator');
  const activeBtn = navEl.querySelector('.nav-btn.active');
  if (!indicator || !activeBtn) return;
  const navRect = navEl.getBoundingClientRect();
  const btnRect = activeBtn.getBoundingClientRect();
  indicator.style.width = btnRect.width + 'px';
  indicator.style.height = btnRect.height + 'px';
  indicator.style.transform =
    `translate(${btnRect.left - navRect.left - navEl.clientLeft}px, ${btnRect.top - navRect.top - navEl.clientTop}px)`;
}

function renderNav() {
  navEl.innerHTML = '';
  const indicator = document.createElement('span');
  indicator.className = 'nav-indicator';
  navEl.appendChild(indicator);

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
          } else if (item.id === 'expenses') {
            resetExpensesSelection();
            renderView();
          }
          return;
        }
        currentMenu = item.id;
        if (item.id === 'expenses') resetExpensesSelection();
        renderNav();
        renderView();
      },
    }, makeNavIcon(item.icon)));
  }

  requestAnimationFrame(positionIndicator);
}

async function renderView() {
  viewEl.innerHTML = '';
  hideFab();

  if (currentMenu === 'trips') await renderTripsView(viewEl);
  else if (currentMenu === 'expenses') await renderExpensesView(viewEl);
  else renderSettingsView(viewEl);

  refreshAlerts().catch(() => {});
}

function applyDocumentMeta() {
  document.documentElement.lang = getLang();
  document.title = t('appName');
}

window.addEventListener('planeja:refresh', async () => {
  applyDocumentMeta();
  renderNav();
  await renderView();
  refreshAlerts().catch(() => {});
});

window.addEventListener('planeja:alerts-refresh', () => {
  refreshAlerts().catch(() => {});
});

window.addEventListener('planeja:go-menu', async (e) => {
  const target = e.detail;
  if (!['trips', 'expenses', 'settings'].includes(target)) return;
  currentMenu = target;
  if (target === 'expenses') resetExpensesSelection();
  renderNav();
  await renderView();
});

window.addEventListener('resize', positionIndicator);

async function init() {
  initTheme();
  localStorage.removeItem('planeja.updateReady');

  document.getElementById('splash-version').textContent = 'v' + APP_VERSION;
  applyDocumentMeta();

  try {
    await db.open();
    await purgeOldTrash();
  } catch (e) {
    console.error(e);
  }

  initFab();
  initBell(openAlertsPopup);
  renderNav();
  await renderView();
  await refreshAlerts();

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
