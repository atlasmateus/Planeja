import { db } from './db.js';
import { t } from './i18n.js';
import { h, field, openModal, toast, formatDate } from './ui.js';
import { createMoneyInput, formatMoney, unitsToCents, toBaseCents, convertCents, getBaseCurrency } from './currency.js';
import { deleteWithToast } from './trash.js';
import { iconEl } from './icons.js';

function diasAte(dateStr) {
  if (!dateStr) return null;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const alvo = new Date(dateStr + 'T00:00:00');
  return Math.round((alvo - hoje) / 86400000);
}

export function openGoalModal(tripId, goal, refresh) {
  const cur = goal ? goal.currency || 'BRL' : getBaseCurrency();
  const nameInput = h('input', { type: 'text', value: goal?.name || '' });
  const targetInput = createMoneyInput(toBaseCents(unitsToCents(goal?.target), cur));
  const initial_target = targetInput.getCents();
  const savedInput = createMoneyInput(toBaseCents(unitsToCents(goal?.saved), cur));
  const initial_saved = savedInput.getCents();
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
          target: targetCents === initial_target ? goal.target : targetCents / 100,
          saved: savedCents === initial_saved ? goal.saved : savedCents / 100,
          currency: targetCents === initial_target && savedCents === initial_saved ? cur : getBaseCurrency(),
          ...(targetCents === initial_target && savedCents !== initial_saved ? { target: targetCents / 100 } : {}),
          ...(savedCents === initial_saved && targetCents !== initial_target ? { saved: savedCents / 100 } : {}),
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
          currency: cur,
        });
      }
      refresh();
      return true;
    },
  });
}

export async function renderGoals(container, ...args) {
  const scroller = container.parentElement;
  const y = scroller?.scrollTop || 0;
  await draw(container, ...args);
  if (scroller) scroller.scrollTop = y;
}

async function draw(container, tripId) {
  container.innerHTML = '';
  const refresh = () => renderGoals(container, tripId);

  const metas = await db.goals.where('tripId').equals(tripId).toArray();

  if (!metas.length) {
    container.appendChild(h('p', { class: 'muted' }, t('goalsEmpty')));
    return;
  }

  for (const meta of metas) {
    const cur = meta.currency || 'BRL';
    const totalCents = toBaseCents(unitsToCents(meta.target), cur);
    const savedCents = toBaseCents(unitsToCents(meta.saved), cur);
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
          deposits.push({ amount: convertCents(dep, getBaseCurrency(), cur) / 100, date: new Date().toISOString() });
          await db.goals.update(meta.id, {
            saved: (unitsToCents(meta.saved) + convertCents(dep, getBaseCurrency(), cur)) / 100,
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
          h('button', { type: 'button', class: 'icon-btn', title: t('edit'), onclick: () => openGoalModal(tripId, meta, refresh) }, iconEl('edit')),
          h('button', {
            type: 'button', class: 'icon-btn', title: t('delete'),
            onclick: async () => {
              await deleteWithToast([{ entity: 'goals', record: meta }], meta.name, refresh);
            },
          }, iconEl('trash'))
        )
      )
    );
    container.appendChild(card);
  }
}
