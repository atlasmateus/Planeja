import { db } from './db.js';
import { updateRates } from './currency.js';
import { t, getLang } from './i18n.js';
import { h, toast } from './ui.js';
import { APP_VERSION } from './config.js';
import { renderTripsView, showPanel } from './trips.js';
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

let returnTo = null;

function updateNav() {
  for (const btn of navEl.querySelectorAll('.nav-btn')) {
    const item = NAV.find((n) => n.id === btn.dataset.id);
    const active = item.id === currentMenu;
    btn.classList.toggle('active', active);
    btn.title = t(item.label);
    btn.setAttribute('aria-label', t(item.label));
    if (active) document.getElementById('page-title').textContent = t(item.label);
  }
  requestAnimationFrame(positionIndicator);
}

function renderNav() {
  if (navEl.children.length) return updateNav();
  const indicator = document.createElement('span');
  indicator.className = 'nav-indicator';
  navEl.appendChild(indicator);

  for (const item of NAV) {
    const active = currentMenu === item.id;
    navEl.appendChild(h('button', {
      type: 'button',
      'data-id': item.id,
      class: 'nav-btn' + (active ? ' active' : ''),
      'aria-label': t(item.label),
      title: t(item.label),
      'aria-current': active ? 'page' : false,
      onclick: () => {
        returnTo = null;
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
        renderNav();
        renderView();
      },
    }, makeNavIcon(item.icon)));
  }

  updateNav();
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
  returnTo = target === 'trips' && currentMenu === 'expenses' ? 'expenses' : null;
  currentMenu = target;
  renderNav();
  await renderView();
});

window.addEventListener('planeja:trip-selected', async (e) => {
  if (!returnTo) return;
  e.preventDefault();
  currentMenu = returnTo;
  returnTo = null;
  renderNav();
  await renderView();
});

// Tocar fora do cartão aberto = voltar
document.addEventListener('click', (e) => {
  const el = e.target;
  if (!el.isConnected || el.closest('.trip-card.active, button, a, input, select, label')) return;
  if (el !== document.body && el !== document.documentElement && !el.closest('#view')) return;
  viewEl.querySelector('.trip-card.active .back-btn')?.click();
});

window.addEventListener('planeja:open-alert', async (e) => {
  returnTo = null;
  currentMenu = 'trips';
  showPanel(e.detail.startsWith('goal') ? 'goals' : 'planning');
  renderNav();
  await renderView();
  const el = viewEl.querySelector(`[data-alert="${e.detail}"]`);
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.classList.add('highlight');
  setTimeout(() => el.classList.remove('highlight'), 2000);
});

window.addEventListener('resize', positionIndicator);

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
  initBell(openAlertsPopup);
  renderNav();
  await renderView();
  await refreshAlerts();
  updateRates().then((ok) => { if (ok) window.dispatchEvent(new CustomEvent('planeja:refresh')); });

  setTimeout(() => {
    const sp = document.getElementById('splash');
    if (!sp) return;
    sp.classList.add('hide');
    setTimeout(() => sp.remove(), 450);
  }, 500);

  if ('serviceWorker' in navigator) {
    // Aviso de "atualizado" só depois de recarregar
    if (sessionStorage.getItem('planeja.updated')) {
      sessionStorage.removeItem('planeja.updated');
      toast(t('toastUpdated'), 4500);
    }
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (sessionStorage.getItem('planeja.updated')) location.reload();
    });
    navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  }
}

init();
