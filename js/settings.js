import { db } from './db.js';
import { t, getLangSetting, setLang, LANGS } from './i18n.js';
import { h, toast, confirmDialog } from './ui.js';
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

let openSection = null;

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
    db.trips, db.itinerary, db.goals, db.groups, db.expenses, db.payments,
    async () => {
      await db.itinerary.clear();
      await db.goals.clear();
      await db.groups.clear();
      await db.expenses.clear();
      await db.payments.clear();
      await db.trips.clear();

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
    }
  );

  localStorage.removeItem('planeja.viagemAtiva');
  for (const k of Object.keys(localStorage)) {
    if (k.startsWith('planeja.grupoAtivo.')) localStorage.removeItem(k);
  }

  toast(t('eraseDone'));
  refreshAll();
}

async function checkUpdates() {
  toast(t('checking'), 2000);
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.update();
    if (reg?.waiting) toast(t('updateAvailable'), 4000);
    else toast(t('upToDate'), 3000);
  } catch {
    toast(t('upToDate'), 3000);
  }
}

function renderAccount(content) {
  content.appendChild(innerCard(null,
    h('p', { class: 'muted' }, t('accountSoon'))
  ));
}

function renderLangCurrency(content) {
  const langOptions = [
    { value: 'system', label: t('languageSystem') },
    ...LANGS.map((l) => ({ value: l, label: LANG_LABELS[l] || l })),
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
    onchange: (e) => setAlertDaysBefore(e.target.value),
  });
  const afterInput = h('input', {
    type: 'number', min: '0', max: '60',
    value: String(getAlertDaysAfter()),
    onchange: (e) => setAlertDaysAfter(e.target.value),
  });

  content.appendChild(innerCard(t('alertsTitle'),
    h('div', { class: 'row' },
      h('label', { class: 'field' },
        h('span', { class: 'field-label' }, t('daysBefore')),
        beforeInput
      ),
      h('label', { class: 'field' },
        h('span', { class: 'field-label' }, t('daysAfter')),
        afterInput
      )
    ),
    h('button', {
      type: 'button',
      class: 'btn ' + (enabled ? 'btn-primary' : ''),
      onclick: () => {
        setAlertsEnabled(!enabled);
        renderSettingsView(document.getElementById('view'));
      },
    }, enabled ? t('alertsEnabled') : t('alertsDisabled'))
  ));

  content.appendChild(innerCard(t('historyTitle'),
    h('button', {
      type: 'button', class: 'btn',
      onclick: () => openHistoryModal(refreshAll),
    }, t('openHistory')),
    h('label', { class: 'field' },
      h('span', { class: 'field-label' }, t('historyRetention')),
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
  content.appendChild(innerCard(t('exportSpreadsheet'),
    h('button', {
      type: 'button', class: 'btn',
      onclick: exportSpreadsheet,
    }, t('exportSpreadsheet'))
  ));

  const fileInput = h('input', {
    type: 'file', accept: 'application/json',
    onchange: async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      await importBackup(file);
      e.target.value = '';
    },
  });

  content.appendChild(innerCard(t('importBackup'),
    h('label', { class: 'file-label' }, t('importBackup'), fileInput)
  ));

  content.appendChild(innerCard(t('eraseData'),
    h('button', {
      type: 'button', class: 'btn btn-danger',
      onclick: eraseAllData,
    }, t('eraseData'))
  ));
}

function renderUpdateCredits(content) {
  content.appendChild(innerCard(t('currentVersion'),
    h('p', { class: 'muted' }, `Planeja v${APP_VERSION}`),
    h('button', {
      type: 'button', class: 'btn',
      onclick: checkUpdates,
    }, t('checkUpdates'))
  ));

  content.appendChild(innerCard(t('credits'),
    h('p', { class: 'muted' }, t('creditsText')),
    h('div', { class: 'btn-grid' },
      h('a', { href: CREDITS.linkedin, target: '_blank', rel: 'noopener', class: 'opt-btn' }, 'in ' + t('linkedin')),
      h('a', { href: CREDITS.instagram, target: '_blank', rel: 'noopener', class: 'opt-btn' }, '📷 ' + t('instagram')),
      h('a', { href: CREDITS.email, class: 'opt-btn' }, '✉️ ' + t('email'))
    )
  ));
}

export function renderSettingsView(container) {
  container.innerHTML = '';

  container.appendChild(h('div', { class: 'view-head' }, h('h2', {}, t('menuSettings'))));

  const sections = [
    { id: 'account', icon: '☁️', title: t('settingsAccount'), render: renderAccount },
    { id: 'langCurrency', icon: '🌐', title: t('settingsLangCurrency'), render: renderLangCurrency },
    { id: 'appearance', icon: '🎨', title: t('settingsAppearance'), render: renderAppearance },
    { id: 'alertsHistory', icon: '🔔', title: t('settingsAlertsHistory'), render: renderAlertsHistory },
    { id: 'data', icon: '🛡️', title: t('settingsData'), render: renderDataSecurity },
    { id: 'update', icon: '🚀', title: t('settingsUpdate'), render: renderUpdateCredits },
  ];

  for (const sec of sections) {
    const isOpen = openSection === sec.id;
    const header = h('button', {
      type: 'button',
      class: 'card accordion-header' + (isOpen ? ' open' : ''),
      onclick: () => {
        openSection = isOpen ? null : sec.id;
        renderSettingsView(container);
      },
    },
      h('span', { class: 'accordion-icon' }, sec.icon),
      h('span', { class: 'accordion-title' }, sec.title),
      h('span', { class: 'accordion-chevron' }, isOpen ? '▾' : '▸')
    );

    container.appendChild(header);

    if (isOpen) {
      const content = h('div', { class: 'card accordion-content' });
      sec.render(content);
      container.appendChild(content);
    }
  }
}
