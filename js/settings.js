import { db } from './db.js';
import { t, getLangSetting, setLang, LANGS } from './i18n.js';
import { h, field, toast, confirmDialog } from './ui.js';
import { CURRENCIES, getBaseCurrency, setBaseCurrency } from './currency.js';
import { APP_VERSION, CREDITS } from './config.js';
import {
  getThemeSetting, setThemeSetting,
  getAlertsEnabled, setAlertsEnabled,
  getAlertDaysBefore, setAlertDaysBefore,
  getAlertDaysAfter, setAlertDaysAfter,
  getHistoryDays, setHistoryDays,
} from './prefs.js';
import { openHistoryModal, purgeOldTrash } from './trash.js';
import { iconEl } from './icons.js';

const openSections = new Set();

const LANG_LABELS = {
  pt: 'Português',
  en: 'English',
  fr: 'Français',
  es: 'Español',
};

function refreshAll() {
  window.dispatchEvent(new CustomEvent('planeja:refresh'));
}

function innerCard(title, ...children) {
  return h('div', { class: 'inner-card' },
    title ? h('h4', {}, title) : null,
    ...children
  );
}

function optionButtons(options, value, onSelect) {
  const wrap = h('div', { class: 'btn-grid' });
  for (const o of options) {
    wrap.appendChild(h('button', {
      type: 'button',
      class: 'opt-btn' + (o.value === value ? ' active' : ''),
      onclick: () => onSelect(o.value),
    }, o.label));
  }
  return wrap;
}

async function exportSpreadsheet() {
  const trips = await db.trips.toArray();
  const groups = await db.groups.toArray();
  const expenses = await db.expenses.toArray();

  const tripById = Object.fromEntries(trips.map((tr) => [tr.id, tr]));
  const groupById = Object.fromEntries(groups.map((g) => [g.id, g]));

  const headers = [
    'Viagem', 'Grupo', 'Descrição', 'Valor', 'Moeda',
    'Pago por', 'Dividido entre', 'Data',
  ];

  const rows = expenses.map((e) => {
    const g = groupById[e.groupId];
    const tr = g ? tripById[g.tripId] : null;
    return [
      tr?.name || '',
      g?.name || '',
      e.description || '',
      e.amount ?? '',
      e.currency || 'BRL',
      e.paidBy || '',
      (e.splitAmong || []).join('; '),
      e.date || '',
    ];
  });

  const csv = [headers, ...rows]
    .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `planeja-despesas-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast(t('spreadsheetExported'));
}

async function exportBackup() {
  const data = {};
  for (const name of ['trips', 'itinerary', 'goals', 'groups', 'expenses', 'payments']) {
    data[name] = await db[name].toArray();
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `planeja-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function importBackup(file) {
  let dados;
  try {
    dados = JSON.parse(await file.text());
  } catch {
    toast(t('invalidBackup'));
    return;
  }

  if (!dados || (!Array.isArray(dados.trips) && !Array.isArray(dados.itinerary) && !Array.isArray(dados.groups))) {
    toast(t('invalidBackup'));
    return;
  }

  const ok = await confirmDialog(t('importBackup'), t('importConfirm'), t('confirm'), false);
  if (!ok) return;

  await db.transaction(
    'rw',
    db.trips, db.itinerary, db.goals, db.groups, db.expenses, db.payments, db.trash,
    async () => {
      await db.itinerary.clear();
      await db.goals.clear();
      await db.groups.clear();
      await db.expenses.clear();
      await db.payments.clear();
      await db.trips.clear();
      await db.trash.clear();
      localStorage.removeItem('planeja.dismissed');

      if (dados.trips?.length) await db.trips.bulkAdd(dados.trips);
      if (dados.itinerary?.length) await db.itinerary.bulkAdd(dados.itinerary);
      if (dados.goals?.length) await db.goals.bulkAdd(dados.goals);
      if (dados.groups?.length) await db.groups.bulkAdd(dados.groups);
      if (dados.expenses?.length) await db.expenses.bulkAdd(dados.expenses);
      if (dados.payments?.length) await db.payments.bulkAdd(dados.payments);

      const trips = await db.trips.toArray();
      let fallbackTripId;
      if (!trips.length) {
        fallbackTripId = await db.trips.add({
          name: 'Minha Viagem', startDate: '', endDate: '', description: '',
        });
      } else {
        fallbackTripId = trips[0].id;
      }

      await db.trips.toCollection().modify((tr) => {
        if (!tr.startDate) tr.startDate = '';
        if (!tr.endDate) tr.endDate = '';
        if (!tr.description) tr.description = '';
      });
      await db.itinerary.toCollection().modify((item) => {
        if (!item.tripId) item.tripId = fallbackTripId;
        if (item.done === undefined) item.done = false;
        if (item.time === undefined) item.time = '';
        if (!Array.isArray(item.subitems)) item.subitems = [];
      });
      await db.goals.toCollection().modify((goal) => {
        if (!goal.tripId) goal.tripId = fallbackTripId;
        if (goal.saved === undefined) goal.saved = 0;
        if (!Array.isArray(goal.deposits)) goal.deposits = [];
      });
      await db.groups.toCollection().modify((group) => {
        if (!group.tripId) group.tripId = fallbackTripId;
      });
      await db.expenses.toCollection().modify((exp) => {
        if (!exp.currency) exp.currency = 'BRL';
        if (!exp.date) exp.date = (exp.createdAt || new Date().toISOString()).slice(0, 10);
      });
      await db.payments.toCollection().modify((pay) => {
        if (!pay.date) pay.date = new Date().toISOString();
      });
    }
  );

  toast(t('importDone'));
  refreshAll();
}

async function eraseAllData() {
  const ok = await confirmDialog(t('eraseData'), t('eraseConfirm'), t('delete'));
  if (!ok) return;

  await db.transaction(
    'rw',
    db.trips, db.itinerary, db.goals, db.groups, db.expenses, db.payments, db.trash,
    async () => {
      await db.itinerary.clear();
      await db.goals.clear();
      await db.groups.clear();
      await db.expenses.clear();
      await db.payments.clear();
      await db.trips.clear();
      await db.trash.clear();
      localStorage.removeItem('planeja.dismissed');
    }
  );

  localStorage.removeItem('planeja.viagemAtiva');
  for (const k of Object.keys(localStorage)) {
    if (k.startsWith('planeja.grupoAtivo.') || k.startsWith('planeja.me.')) {
      localStorage.removeItem(k);
    }
  }

  toast(t('eraseDone'));
  refreshAll();
}

async function doCheckUpdates(btn, labelEl) {
  if (btn.classList.contains('update-ready')) {
    const reg = await navigator.serviceWorker.getRegistration();
    sessionStorage.setItem('planeja.updated', '1');
    if (reg?.waiting) reg.waiting.postMessage('SKIP_WAITING');
    else location.reload();
    return;
  }

  btn.disabled = true;
  btn.classList.add('spinning');
  labelEl.textContent = t('checking');

  let found = false;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.update();
      const sw = reg.installing;
      if (sw) {
        // espera o download terminar
        await new Promise((resolve) => {
          const check = () => { if (sw.state !== 'installing') resolve(); };
          sw.addEventListener('statechange', check);
          check();
        });
      }
      found = !!reg.waiting;
    }
  } catch { /* ignore */ }

  btn.classList.remove('spinning');
  btn.disabled = false;

  if (found) {
    toast(t('newVersionFound'));
    labelEl.textContent = t('clickToUpdate');
    btn.classList.add('update-ready');
  } else {
    toast(t('upToDateMessage'));
    labelEl.textContent = t('checkUpdates');
  }
}

function renderAccount(content) {
  content.appendChild(innerCard(null,
    h('p', { class: 'muted' }, t('accountSoon'))
  ));
}

function renderLangCurrency(content) {
  const langOptions = [
    ...LANGS.map((l) => ({ value: l, label: LANG_LABELS[l] || l })),
    { value: 'system', label: t('languageSystem') },
  ];

  content.appendChild(innerCard(t('language'),
    optionButtons(langOptions, getLangSetting(), (v) => {
      setLang(v);
      refreshAll();
    })
  ));

  content.appendChild(innerCard(t('baseCurrency'),
    optionButtons(
      CURRENCIES.map((c) => ({ value: c, label: c })),
      getBaseCurrency(),
      (v) => {
        setBaseCurrency(v);
        refreshAll();
      }
    )
  ));
}

function renderAppearance(content) {
  content.appendChild(innerCard(t('settingsAppearance'),
    optionButtons([
      { value: 'light', label: t('themeLight') },
      { value: 'dark', label: t('themeDark') },
      { value: 'black', label: t('themeBlack') },
      { value: 'system', label: t('themeSystem') },
    ], getThemeSetting(), (v) => {
      setThemeSetting(v);
      renderSettingsView(document.getElementById('view'));
    })
  ));
}

function renderAlertsHistory(content) {
  const enabled = getAlertsEnabled();

  const beforeInput = h('input', {
    type: 'number', min: '0', max: '60',
    value: String(getAlertDaysBefore()),
    onchange: (e) => {
      setAlertDaysBefore(e.target.value);
      window.dispatchEvent(new CustomEvent('planeja:alerts-refresh'));
    },
  });
  const afterInput = h('input', {
    type: 'number', min: '0', max: '60',
    value: String(getAlertDaysAfter()),
    onchange: (e) => {
      setAlertDaysAfter(e.target.value);
      window.dispatchEvent(new CustomEvent('planeja:alerts-refresh'));
    },
  });

  const alertsCardChildren = [
    h('button', {
      type: 'button',
      class: 'btn ' + (enabled ? 'btn-primary' : ''),
      onclick: () => {
        setAlertsEnabled(!enabled);
        window.dispatchEvent(new CustomEvent('planeja:alerts-refresh'));
        renderSettingsView(document.getElementById('view'));
      },
    }, enabled ? t('alertsEnabled') : t('alertsDisabled')),
    h('div', { class: 'row' },
      field(t('daysBefore'), beforeInput),
      field(t('daysAfter'), afterInput)
    ),
  ];

  if ('Notification' in window) {
    if (Notification.permission === 'default') {
      alertsCardChildren.unshift(h('button', {
        type: 'button', class: 'btn',
        onclick: async () => {
          const p = await Notification.requestPermission();
          if (p === 'granted') {
            toast(t('notificationsGranted'));
            window.dispatchEvent(new CustomEvent('planeja:alerts-refresh'));
          } else {
            toast(t('notificationsDenied'));
          }
          renderSettingsView(document.getElementById('view'));
        },
      }, t('allowNotifications')));
    }
  }

  content.appendChild(innerCard(t('alertsTitle'), ...alertsCardChildren));

  content.appendChild(innerCard(t('historyTitle'),
    h('button', {
      type: 'button', class: 'btn',
      onclick: () => openHistoryModal(refreshAll),
    }, t('openHistory')),
    field(t('historyRetention'),
      optionButtons([
        { value: 30, label: t('days30') },
        { value: 60, label: t('days60') },
        { value: 90, label: t('days90') },
      ], getHistoryDays(), (v) => {
        setHistoryDays(v);
        purgeOldTrash();
        renderSettingsView(document.getElementById('view'));
      })
    )
  ));
}

function renderDataSecurity(content) {
  const fileInput = h('input', {
    type: 'file', accept: 'application/json',
    onchange: async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      await importBackup(file);
      e.target.value = '';
    },
  });

  content.appendChild(innerCard(null,
    h('div', { class: 'btn-stack' },
      h('div', { class: 'export-row' },
        h('button', { type: 'button', class: 'btn btn-green', onclick: exportSpreadsheet }, t('exportSpreadsheet')),
        h('button', { type: 'button', class: 'btn btn-green', onclick: exportBackup }, t('exportBackup'))),
      h('label', { class: 'file-label btn-purple' }, t('importBackup'), fileInput),
      h('button', {
        type: 'button', class: 'btn btn-danger',
        onclick: eraseAllData,
      }, t('eraseData'))
    )
  ));
}

function renderUpdateCredits(content) {
  const labelEl = h('span', {}, t('checkUpdates'));
  const btn = h('button', {
    type: 'button',
    class: 'btn btn-purple update-btn',
    onclick: () => doCheckUpdates(btn, labelEl),
  }, iconEl('refresh', 'spin-icon'), labelEl);

  // já existe uma versão baixada aguardando?
  navigator.serviceWorker?.getRegistration().then((reg) => {
    if (!reg?.waiting) return;
    labelEl.textContent = t('clickToUpdate');
    btn.classList.add('update-ready');
  });

  content.appendChild(innerCard(null,
    h('div', { class: 'version-row' },
      h('div', {},
        h('div', { class: 'meta' }, t('currentVersionLabel')),
        h('div', { class: 'version-big' }, `v${APP_VERSION}`)
      ),
      btn
    )
  ));

  content.appendChild(innerCard(null,
    h('div', { class: 'credit-head' },
      h('div', {},
        h('div', { class: 'credit-label' }, t('createdBy')),
        h('div', { class: 'credit-name' }, t('creatorName'))
      ),
      h('div', { class: 'credit-links' },
        h('a', { href: CREDITS.linkedin, target: '_blank', rel: 'noopener', class: 'credit-link', title: t('linkedin'), 'aria-label': t('linkedin') }, iconEl('linkedin')),
        h('a', { href: CREDITS.instagram, target: '_blank', rel: 'noopener', class: 'credit-link', title: t('instagram'), 'aria-label': t('instagram') }, iconEl('instagram')),
        h('a', { href: CREDITS.email, class: 'credit-link', title: t('email'), 'aria-label': t('email') }, iconEl('mail'))
      )
    )
  ));
}

export function renderSettingsView(container) {
  container.innerHTML = '';

  container.appendChild(h('div', { class: 'view-head' }, h('h2', {}, t('menuSettings'))));

  const sections = [
    { id: 'account', icon: 'cloud', title: t('settingsAccount'), render: renderAccount },
    { id: 'langCurrency', icon: 'globe', title: t('settingsLangCurrency'), render: renderLangCurrency },
    { id: 'appearance', icon: 'palette', title: t('settingsAppearance'), render: renderAppearance },
    { id: 'alertsHistory', icon: 'bell', title: t('settingsAlertsHistory'), render: renderAlertsHistory },
    { id: 'data', icon: 'shield', title: t('settingsData'), render: renderDataSecurity },
    { id: 'update', icon: 'rocket', title: t('settingsUpdate'), render: renderUpdateCredits },
  ];

  for (const sec of sections) {
    const isOpen = openSections.has(sec.id);
    const chevron = h('span', { class: 'accordion-chevron' }, '▾');
    const content = h('div', { class: 'card accordion-content' });
    sec.render(content);
    const wrap = h('div', { class: 'collapse' + (isOpen ? ' open' : '') }, h('div', {}, content));
    const header = h('button', {
      type: 'button',
      class: 'card accordion-header' + (isOpen ? ' open' : ''),
      'aria-expanded': String(isOpen),
      onclick: () => {
        const open = wrap.classList.toggle('open');
        header.classList.toggle('open', open);
        header.setAttribute('aria-expanded', String(open));
        openSections[open ? 'add' : 'delete'](sec.id);
      },
    },
      h('span', { class: 'accordion-icon' }, iconEl(sec.icon)),
      h('span', { class: 'accordion-title' }, sec.title),
      chevron
    );
    container.append(header, wrap);
  }
}
