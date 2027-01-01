import { db } from './db.js';
import { t } from './i18n.js';
import { h, field, openModal, toast, formatDate, todayISO } from './ui.js';
import { createMoneyInput, formatMoney, unitsToCents } from './currency.js';
import { deleteWithToast } from './trash.js';
import { getAlertsEnabled, getAlertDaysBefore, getAlertDaysAfter } from './prefs.js';

function diasAte(dateStr) {
  if (!dateStr) return null;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const alvo = new Date(dateStr + 'T00:00:00');
  return Math.round((alvo - hoje) / 86400000);
}

function reminderText(meta) {
  if (!getAlertsEnabled()) return null;

  const totalCents = unitsToCents(meta.target);
  const savedCents = unitsToCents(meta.saved);
  const remaining = Math.max(0, totalCents - savedCents);
  if (totalCents > 0 && savedCents >= totalCents) return null;

  const d = diasAte(meta.deadline);
  if (d === null) return null;

  const before = getAlertDaysBefore();
  const after = getAlertDaysAfter();
  const amount = formatMoney(remaining);

  if (d < 0) {
    const overdue = Math.abs(d);
    if (overdue < after) return null;
    return t('goalReminderOverdue', { name: meta.name, d: overdue, amount });
  }
  if (d === 0) return t('goalReminderToday', { name: meta.name, amount });
  if (d > 0 && d <= before) return t('goalReminderSoon', { name: meta.name, d, amount });
  return null;
}

export async function checkGoalNotifications() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const metas = await db.goals.toArray();
  const hoje = todayISO();
  for (const meta of metas) {
    const msg = reminderText(meta);
    if (!msg) continue;
    const key = 'planeja.notif.' + meta.id;
    if (localStorage.getItem(key) === hoje) continue;
    try {
      new Notification(t('goalReminderNotifTitle'), { body: msg, icon: 'icon-192.png' });
      localStorage.setItem(key, hoje);
    } catch { /* ignore */ }
  }
}

export function openGoalModal(tripId, goal, refresh) {
  const nameInput = h('input', { type: 'text', value: goal?.name || '' });
  const targetInput = createMoneyInput(unitsToCents(goal?.target));
  const savedInput = createMoneyInput(unitsToCents(goal?.saved));
  const deadlineInput = h('input', { type: 'date', value: goal?.deadline || '' });

  openModal({
    title: goal ? t('goalEdit') : t('goalNew'),
    body: [
      field(t('goalName'), nameInput),
      field(t('goalTarget'), targetInput.el),
      field(t('goalSaved'), savedInput.el),
      field(t('goalDeadline'), deadlineInput),
    ],
    onSave: async () => {
      const name = nameInput.value.trim();
      const targetCents = targetInput.getCents();
      const savedCents = savedInput.getCents();
      if (!name || targetCents <= 0) { toast(t('toastRequired')); return false; }

      if (goal) {
        await db.goals.update(goal.id, {
          name,
          target: targetCents / 100,
          saved: savedCents / 100,
          deadline: deadlineInput.value,
        });
      } else {
        await db.goals.add({
          tripId,
          name,
          target: targetCents / 100,
          saved: savedCents / 100,
          deadline: deadlineInput.value,
          deposits: [],
        });
      }
      refresh();
      return true;
    },
  });
}

export async function renderGoals(container, tripId) {
  container.innerHTML = '';
  const refresh = () => renderGoals(container, tripId);

  const metas = await db.goals.where('tripId').equals(tripId).toArray();

  const avisos = metas.map(reminderText).filter(Boolean);
  if (avisos.length) {
    const banner = h('div', { class: 'banner' });
    for (const texto of avisos) banner.appendChild(h('p', {}, '⏰ ' + texto));
    if ('Notification' in window && Notification.permission === 'default') {
      banner.appendChild(h('button', {
        type: 'button', class: 'btn',
        onclick: async () => {
          const p = await Notification.requestPermission();
          if (p === 'granted') {
            toast(t('notificationsOn'));
            await checkGoalNotifications();
            refresh();
          }
        },
      }, t('enableNotifications')));
    }
    container.appendChild(banner);
  }

  if (!metas.length) {
    container.appendChild(h('p', { class: 'muted' }, t('goalsEmpty')));
    return;
  }

  for (const meta of metas) {
    const totalCents = unitsToCents(meta.target);
    const savedCents = unitsToCents(meta.saved);
    const pct = totalCents > 0 ? Math.min(100, Math.round((savedCents / totalCents) * 100)) : 0;
    const remaining = Math.max(0, totalCents - savedCents);

    const bar = h('div', { class: 'barra' },
      h('div', { class: 'barra-preenchida', style: { width: pct + '%' } })
    );

    const info = h('div', { class: 'meta' },
      t('goalSavedOf', { saved: formatMoney(savedCents), target: formatMoney(totalCents) }) + ` (${pct}%)`
    );

    const status = remaining > 0
      ? h('div', { class: 'remaining' }, t('goalRemaining', { amount: formatMoney(remaining) }))
      : h('div', { class: 'reached' }, '🎉 ' + t('goalReached'));

    let prazoEl = null;
    if (meta.deadline) {
      const d = diasAte(meta.deadline);
      let rel = '';
      if (d !== null) {
        if (d < 0) rel = ' · ' + t('overdue', { d: Math.abs(d) });
        else if (d === 0) rel = ' · ' + t('dueToday');
        else rel = ' · ' + t('dueIn', { d });
      }
      prazoEl = h('div', { class: 'meta' }, t('deadlineLabel', { date: formatDate(meta.deadline) }) + rel);
    }

    const depositInput = createMoneyInput(0);
    depositInput.el.placeholder = t('goalDepositPlaceholder');
    const depositRow = h('div', { class: 'deposit-row' },
      depositInput.el,
      h('button', {
        type: 'button', class: 'btn btn-primary',
        onclick: async () => {
          const dep = depositInput.getCents();
          if (!dep || dep <= 0) return;
          const deposits = Array.isArray(meta.deposits) ? meta.deposits : [];
          deposits.push({ amount: dep / 100, date: new Date().toISOString() });
          await db.goals.update(meta.id, {
            saved: (savedCents + dep) / 100,
            deposits,
          });
          refresh();
        },
      }, t('goalDepositBtn'))
    );

    const card = h('div', { class: 'card' },
      h('strong', {}, meta.name),
      bar,
      info,
      status,
      prazoEl,
      h('div', { class: 'goal-actions' },
        depositRow,
        h('div', { class: 'card-actions' },
          h('button', { type: 'button', class: 'icon-btn', title: t('edit'), onclick: () => openGoalModal(tripId, meta, refresh) }, '✏️'),
          h('button', {
            type: 'button', class: 'icon-btn', title: t('delete'),
            onclick: async () => {
              await deleteWithToast([{ entity: 'goals', record: meta }], meta.name, refresh);
            },
          }, '🗑️')
        )
      )
    );
    container.appendChild(card);
  }
}
