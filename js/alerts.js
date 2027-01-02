import { db } from './db.js';
import { t, getLang } from './i18n.js';
import { h, openModal, formatDate, todayISO, toast } from './ui.js';
import { getAlertsEnabled, getAlertDaysBefore, getAlertDaysAfter } from './prefs.js';
import { iconEl } from './icons.js';
import { setActiveTripId } from './state.js';

const DISMISSED = 'planeja.dismissed';
function getDismissed() {
  try { return JSON.parse(localStorage.getItem(DISMISSED)) || []; } catch { return []; }
}
function dismiss(ids) {
  localStorage.setItem(DISMISSED, JSON.stringify([...getDismissed(), ...ids]));
}

function diasAte(dateStr) {
  if (!dateStr) return null;
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const alvo = new Date(dateStr + 'T00:00:00');
  return Math.round((alvo - hoje) / 86400000);
}

export async function computeAlerts() {
  if (!getAlertsEnabled()) return [];
  const before = getAlertDaysBefore();
  const after = getAlertDaysAfter();

  const trips = await db.trips.toArray();
  const tripById = Object.fromEntries(trips.map((tr) => [tr.id, tr]));
  const items = await db.itinerary.toArray();

  const goals = (await db.goals.toArray())
    .filter((g) => g.deadline && !(Number(g.saved) >= Number(g.target) && Number(g.target) > 0))
    .map((g) => ({ id: g.id, tripId: g.tripId, date: g.deadline, title: `${t('goals')}: ${g.name}`, kind: 'goal' }));

  const alerts = [];
  for (const item of [...items, ...goals]) {
    if (item.done || !item.date) continue;
    const d = diasAte(item.date);
    if (d === null) continue;

    const tripName = tripById[item.tripId]?.name || '';
    const tripSuffix = tripName ? ' — ' + tripName : '';

    if (d < 0) {
      if (Math.abs(d) >= after) {
        alerts.push({
          id: `${item.kind || 'item'}-${item.id}-${item.date}`,
          target: `${item.kind || 'item'}-${item.id}`,
          tripId: item.tripId,
          date: item.date,
          text: t('alertOverdueItem', { title: item.title, trip: tripSuffix, d: Math.abs(d) }),
        });
      }
    } else if (d === 0) {
      alerts.push({
        id: `${item.kind || 'item'}-${item.id}-${item.date}`,
          target: `${item.kind || 'item'}-${item.id}`,
          tripId: item.tripId,
        date: item.date,
        text: t('alertTodayItem', { title: item.title, trip: tripSuffix }),
      });
    } else if (d <= before) {
      alerts.push({
        id: `${item.kind || 'item'}-${item.id}-${item.date}`,
          target: `${item.kind || 'item'}-${item.id}`,
          tripId: item.tripId,
        date: item.date,
        text: t('alertSoonItem', { title: item.title, trip: tripSuffix, d }),
      });
    }
  }

  alerts.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const dismissed = new Set(getDismissed());
  return alerts.filter((a) => !dismissed.has(a.id));
}

async function notifyAlertsIfAllowed(alerts) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const hoje = todayISO();
  for (const a of alerts) {
    const key = 'planeja.alertNotif.' + a.id;
    if (localStorage.getItem(key) === hoje) continue;
    try {
      new Notification(t('notificationAlertTitle'), { body: a.text, icon: 'icon-192.png' });
      localStorage.setItem(key, hoje);
    } catch { /* ignore */ }
  }
}

let bellEl = null;
let badgeEl = null;
let wasVisible = false;

export function initBell(onOpen) {
  const slot = document.getElementById('bell-slot');
  if (!slot || bellEl) return;

  bellEl = h('button', {
    type: 'button',
    class: 'bell-btn',
    'aria-label': t('alertsBellAria'),
    title: t('alertsBellAria'),
    onclick: onOpen,
  },
    iconEl('bell', 'bell-ico'),
    h('span', { class: 'bell-badge oculto' }, '0')
  );
  slot.appendChild(bellEl);
  badgeEl = bellEl.querySelector('.bell-badge');

  setInterval(() => {
    if (!bellEl || !wasVisible) return;
    bellEl.classList.add('shake');
    setTimeout(() => bellEl && bellEl.classList.remove('shake'), 900);
  }, 20000);
}

export async function refreshAlerts() {
  const alerts = await computeAlerts();
  const count = alerts.length;

  if (badgeEl) {
    badgeEl.textContent = String(count);
    badgeEl.classList.toggle('oculto', !count);
  }

  if (bellEl) {
    if (count > 0) {
      if (!wasVisible) {
        bellEl.classList.add('pop-in');
        setTimeout(() => bellEl && bellEl.classList.remove('pop-in'), 500);
        toast(count === 1
          ? t('alertCountOne', { n: count })
          : t('alertCountMany', { n: count }));
      }
    }
    wasVisible = count > 0;
  }

  await notifyAlertsIfAllowed(alerts);
  return alerts;
}

export async function openAlertsPopup() {
  const list = await computeAlerts();
  const body = h('div', { class: 'alerts-list' });

  if (!list.length) body.appendChild(h('p', { class: 'muted' }, t('alertsEmpty')));

  const close = () => document.querySelector('.modal-close')?.click();

  for (const a of list) {
    const row = h('div', { class: 'card alert-row' },
      h('button', {
        type: 'button', class: 'alert-open',
        onclick: () => {
          close();
          setActiveTripId(a.tripId);
          window.dispatchEvent(new CustomEvent('planeja:open-alert', { detail: a.target }));
        },
      },
        h('div', { class: 'alert-text' }, a.text),
        h('div', { class: 'meta' }, formatDate(a.date))),
      h('button', {
        type: 'button', class: 'icon-btn', title: t('delete'), 'aria-label': t('delete'),
        onclick: async () => {
          dismiss([a.id]);
          row.remove();
          if (!body.querySelector('.alert-row')) close();
          await refreshAlerts();
        },
      }, iconEl('trash')));
    body.appendChild(row);
  }

  if (list.length > 1) {
    body.appendChild(h('button', {
      type: 'button', class: 'btn btn-danger',
      onclick: async () => {
        dismiss(list.map((a) => a.id));
        close();
        await refreshAlerts();
      },
    }, ({ en: 'Clear all', fr: 'Tout effacer', es: 'Borrar todo' }[getLang().slice(0, 2)] || 'Apagar todos')));
  }

  if ('Notification' in window) {
    if (Notification.permission === 'default') {
      body.appendChild(h('button', {
        type: 'button',
        class: 'btn',
        onclick: async () => {
          const p = await Notification.requestPermission();
          if (p === 'granted') {
            toast(t('notificationsGranted'));
            await refreshAlerts();
          } else {
            toast(t('notificationsDenied'));
          }
        },
      }, t('allowNotifications')));
    }
  }

  await openModal({
    title: t('alertsTitle'),
    body,
    hideSave: true,
  });
}
