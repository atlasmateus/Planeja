import { db } from './db.js';
import { t, getLang, setLang } from './i18n.js';
import { h, field, makeSelect, toast, confirmDialog } from './ui.js';
import { CURRENCIES, getBaseCurrency, setBaseCurrency } from './currency.js';
import { APP_VERSION } from './config.js';

const LANG_LABELS = { pt: 'Português', en: 'English', fr: 'Français', es: 'Español' };

async function exportBackup() {
  const dados = {
    app: 'Planeja',
    version: APP_VERSION,
    exportedAt: new Date().toISOString(),
    settings: { lang: getLang(), baseCurrency: getBaseCurrency() },
    trips: await db.trips.toArray(),
    itinerary: await db.itinerary.toArray(),
    goals: await db.goals.toArray(),
    groups: await db.groups.toArray(),
    expenses: await db.expenses.toArray(),
    payments: await db.payments.toArray(),
  };
  const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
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

  await db.transaction('rw', db.trips, db.itinerary, db.goals, db.groups, db.expenses, db.payments, async () => {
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
    if (!trips.length) fallbackTripId = await db.trips.add({ name: 'Minha Viagem', startDate: '', endDate: '', description: '' });
    else fallbackTripId = trips[0].id;

    await db.trips.toCollection().modify((tr) => {
      if (!tr.startDate) tr.startDate = '';
      if (!tr.endDate) tr.endDate = '';
      if (!tr.description) tr.description = '';
    });
    await db.itinerary.toCollection().modify((item) => {
      if (!item.tripId) item.tripId = fallbackTripId;
      if (item.done === undefined) item.done = false;
      if (item.time === undefined) item.time = '';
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
  });

  if (dados.settings?.lang) setLang(dados.settings.lang);
  if (dados.settings?.baseCurrency) setBaseCurrency(dados.settings.baseCurrency);

  toast(t('importDone'));
  window.dispatchEvent(new CustomEvent('planeja:refresh'));
}

export function renderSettingsView(container) {
  container.innerHTML = '';
  container.appendChild(h('h2', {}, t('menuSettings')));

  // Conta
  container.appendChild(h('section', { class: 'card settings-card' },
    h('h3', {}, t('cardAccount')),
    h('p', { class: 'muted' }, t('accountSoon'))
  ));

  // Idioma e moeda
  const langSel = makeSelect(
    Object.entries(LANG_LABELS).map(([v, l]) => ({ value: v, label: l })),
    getLang()
  );
  langSel.addEventListener('change', () => {
    setLang(langSel.value);
    window.dispatchEvent(new CustomEvent('planeja:refresh'));
  });

  const currSel = makeSelect(CURRENCIES.map((c) => ({ value: c, label: c })), getBaseCurrency());
  currSel.addEventListener('change', () => {
    setBaseCurrency(currSel.value);
    window.dispatchEvent(new CustomEvent('planeja:refresh'));
  });

  container.appendChild(h('section', { class: 'card settings-card' },
    h('h3', {}, t('cardLangCurrency')),
    h('div', { class: 'row' }, field(t('language'), langSel), field(t('baseCurrency'), currSel))
  ));

  // Tema
  container.appendChild(h('section', { class: 'card settings-card' },
    h('h3', {}, t('cardTheme')),
    h('p', { class: 'muted' }, t('themeSoon'))
  ));

  // Dados e segurança
  const fileInput = h('input', {
    type: 'file', accept: 'application/json',
    onchange: async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      await importBackup(file);
      e.target.value = '';
    },
  });

  container.appendChild(h('section', { class: 'card settings-card' },
    h('h3', {}, t('cardData')),
    h('p', { class: 'muted' }, t('backupHint')),
    h('div', { class: 'backup-actions' },
      h('button', { type: 'button', class: 'btn', onclick: exportBackup }, t('exportBackup')),
      h('label', { class: 'file-label' }, t('importBackup'), fileInput),
      h('p', { class: 'muted' }, `Planeja v${APP_VERSION}`)
    )
  ));
}
