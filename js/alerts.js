import { db } from './db.js';
import { t } from './i18n.js';
import { h, openModal, formatDate, todayISO, toast } from './ui.js';
import { getAlertsEnabled, getAlertDaysBefore, getAlertDaysAfter } from './prefs.js';
import { iconEl } from './icons.js';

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

  const alerts = [];
  for (const item of items) {
    if (item.done || !item.date) continue;
    const d = diasAte(item.date);
    if (d === null) continue;

    const tripName = tripById[item.tripId]?.name || '';
    const tripSuffix = tripName ? ' — ' + tripName : '';

    if (d < 0) {
      if (Math.abs(d) >= after) {
        alerts.push({
          id: 'item-' + item.id,
          date: item.date,
          text: t('alertOverdueItem', { title: item.title, trip: tripSuffix, d: Math.abs(d) }),
        });
      }
    } else if (d === 0) {
      alerts.push({
        id: 'item-' + item.id,
        date: item.date,
        text: t('alertTodayItem', { title: item.title, trip: tripSuffix }),
      });
    } else if (d <= before) {
      alerts.push({
        id: 'item-' + item.id,
        date: item.date,
        text: t('alertSoonItem', { title: item.title, trip: tripSuffix, d }),
      });
    }
  }

  alerts.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  return alerts;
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
    class: 'bell-btn oculto',
    'aria-label': t('alertsBellAria'),
    title: t('alertsBellAria'),
    onclick: onOpen,
  },
    iconEl('bell', 'bell-ico'),
    h('span', { class: 'bell-badge' }, '0')
  );
  slot.appendChild(bellEl);
  badgeEl = bellEl.querySelector('.bell-badge');

  setInterval(() => {
    if (!bellEl || bellEl.classList.contains('oculto')) return;
    bellEl.classList.add('shake');
    setTimeout(() => bellEl && bellEl.classList.remove('shake'), 900);
  }, 20000);
}

export async function refreshAlerts() {
  const alerts = await computeAlerts();
  const count = alerts.length;

  if (badgeEl) badgeEl.textContent = String(count);

  if (bellEl) {
    if (count > 0) {
      bellEl.classList.remove('oculto');
      if (!wasVisible) {
        bellEl.classList.add('pop-in');
        setTimeout(() => bellEl && bellEl.classList.remove('pop-in'), 500);
        toast(count === 1
          ? t('alertCountOne', { n: count })
          : t('alertCountMany', { n: count }));
      }
    } else {
      bellEl.classList.add('oculto');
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

  for (const a of list) {
    body.appendChild(h('div', { class: 'card alert-row' },
      h('div', { class: 'alert-text' }, a.text),
      h('div', { class: 'meta' }, formatDate(a.date))
    ));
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
    } else if (Notification.permission === 'granted') {
      body.appendChild(h('p', { class: 'meta' }, t('notificationsGranted')));
    }
  }

  await openModal({
    title: t('alertsTitle'),
    body,
    hideSave: true,
  });
}
