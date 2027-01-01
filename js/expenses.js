import { db } from './db.js';
import { t } from './i18n.js';
import { h, field, makeSelect, openModal, toast, formatDate, todayISO } from './ui.js';
import {
  CURRENCIES, createMoneyInput, formatMoney, getBaseCurrency,
  toBaseCents, unitsToCents,
} from './currency.js';
import { getActiveTripId } from './state.js';
import { deleteWithToast } from './trash.js';

function activeGroupKey(tripId) { return 'planeja.grupoAtivo.' + tripId; }

export function computeBalances(participants, expenses, payments) {
  const bal = Object.fromEntries(participants.map((p) => [p, 0]));

  for (const exp of expenses) {
    const totalCents = unitsToCents(exp.amount);
    const among = exp.splitAmong || [];
    if (!among.length) continue;

    let parts;
    if (exp.splitAmounts) {
      parts = among.map((p) => [p, unitsToCents(exp.splitAmounts[p] || 0)]);
    } else {
      const base = Math.floor(totalCents / among.length);
      const rest = totalCents - base * among.length;
      parts = among.map((p, i) => [p, base + (i < rest ? 1 : 0)]);
    }

    let paidBase = 0;
    for (const [p, partCents] of parts) {
      const partBase = toBaseCents(partCents, exp.currency || 'BRL');
      paidBase += partBase;
      if (bal[p] !== undefined) bal[p] -= partBase;
    }
    if (bal[exp.paidBy] !== undefined) bal[exp.paidBy] += paidBase;
  }

  for (const pay of payments) {
    const v = unitsToCents(pay.amount);
    if (bal[pay.from] !== undefined) bal[pay.from] += v;
    if (bal[pay.to] !== undefined) bal[pay.to] -= v;
  }

  return bal;
}

export function computeSettlements(balances) {
  const credores = [];
  const devedores = [];
  for (const [nome, cents] of Object.entries(balances)) {
    if (cents > 0) credores.push({ nome, valor: cents });
    else if (cents < 0) devedores.push({ nome, valor: -cents });
  }
  credores.sort((a, b) => b.valor - a.valor);
  devedores.sort((a, b) => b.valor - a.valor);

  const acertos = [];
  let i = 0, j = 0;
  while (i < credores.length && j < devedores.length) {
    const pagar = Math.min(credores[i].valor, devedores[j].valor);
    acertos.push({ de: devedores[j].nome, para: credores[i].nome, cents: pagar });
    credores[i].valor -= pagar;
    devedores[j].valor -= pagar;
    if (credores[i].valor === 0) i++;
    if (devedores[j].valor === 0) j++;
  }
  return acertos;
}

function openGroupModal(tripId, group, refresh) {
  let parts = group ? [...group.participants] : [];
  const nameInput = h('input', { type: 'text', value: group?.name || '' });
  const personInput = h('input', { type: 'text', placeholder: t('groupPersonPlaceholder') });
  const chips = h('div', { class: 'chips' });

  function renderChips() {
    chips.innerHTML = '';
    parts.forEach((p, idx) => {
      chips.appendChild(h('span', { class: 'chip' }, p,
        h('button', {
          type: 'button', class: 'chip-x', 'aria-label': t('delete'),
          onclick: () => { parts.splice(idx, 1); renderChips(); },
        }, '×')
      ));
    });
  }
  renderChips();

  function addPerson() {
    const nome = personInput.value.trim();
    if (!nome) return;
    if (parts.some((p) => p.toLowerCase() === nome.toLowerCase())) {
      toast(t('toastDuplicate', { name: nome }));
      return;
    }
    parts.push(nome);
    personInput.value = '';
    renderChips();
  }

  personInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addPerson(); }
  });

  openModal({
    title: group ? t('groupEdit') : t('groupNew'),
    body: [
      field(t('groupName'), nameInput),
      field(t('groupParticipants'), h('div', {},
        h('div', { class: 'row' }, personInput,
          h('button', { type: 'button', class: 'btn', onclick: addPerson }, t('groupAddPerson'))
        ),
        chips
      )),
    ],
    onSave: async () => {
      const name = nameInput.value.trim();
      if (!name) { toast(t('toastRequired')); return false; }
      if (parts.length < 2) { toast(t('toastMinParticipants')); return false; }

      if (group) {
        const despesas = await db.expenses.where('groupId').equals(group.id).toArray();
        const pagamentos = await db.payments.where('groupId').equals(group.id).toArray();
        const usados = new Set();
        for (const d of despesas) {
          usados.add(d.paidBy);
          (d.splitAmong || []).forEach((p) => usados.add(p));
          if (d.splitAmounts) Object.keys(d.splitAmounts).forEach((p) => usados.add(p));
        }
        for (const p of pagamentos) { usados.add(p.from); usados.add(p.to); }
        const removidos = group.participants.filter((p) => !parts.includes(p));
        for (const r of removidos) {
          if (usados.has(r)) {
            toast(t('groupParticipantInUse', { name: r }));
            return false;
          }
        }
        await db.groups.update(group.id, { name, participants: parts });
      } else {
        const id = await db.groups.add({ tripId, name, participants: parts });
        localStorage.setItem(activeGroupKey(tripId), String(id));
      }
      refresh();
      return true;
    },
  });
}

function openExpenseModal(group, expense, refresh) {
  const participants = group.participants;

  const descInput = h('input', { type: 'text', value: expense?.description || '' });
  const amountMoney = createMoneyInput(unitsToCents(expense?.amount));
  const currencySel = makeSelect(
    CURRENCIES.map((c) => ({ value: c, label: c })),
    expense?.currency || getBaseCurrency()
  );
  const paidBySel = makeSelect(
    participants.map((p) => ({ value: p, label: p })),
    expense?.paidBy || participants[0]
  );
  const dateInput = h('input', { type: 'date', value: expense?.date || todayISO() });
  const modeSel = makeSelect(
    [
      { value: 'equal', label: t('expenseSplitEqual') },
      { value: 'custom', label: t('expenseSplitCustom') },
    ],
    expense?.splitAmounts ? 'custom' : 'equal'
  );

  const checks = {};
  for (const p of participants) {
    const cb = h('input', {
      type: 'checkbox',
      checked: expense ? (expense.splitAmong || []).includes(p) : true,
    });
    checks[p] = cb;
  }

  const customInputs = {};
  const customRows = {};
  for (const p of participants) {
    const mi = createMoneyInput(unitsToCents(expense?.splitAmounts?.[p] || 0));
    customInputs[p] = mi;
    customRows[p] = h('label', { class: 'field custom-row' },
      h('span', { class: 'field-label' }, t('expenseSplitFor', { name: p })),
      mi.el
    );
  }

  const sumInfo = h('div', { class: 'meta sum-info' });
  const customArea = h('div', { class: 'custom-area' });

  function updateCustomVisibility() {
    const custom = modeSel.value === 'custom';
    customArea.style.display = custom ? '' : 'none';
    for (const p of participants) {
      customRows[p].style.display = checks[p].checked ? '' : 'none';
    }
    updateSum();
  }

  function updateSum() {
    if (modeSel.value !== 'custom') { sumInfo.textContent = ''; return; }
    const total = amountMoney.getCents();
    let sum = 0;
    for (const p of participants) {
      if (checks[p].checked) sum += customInputs[p].getCents();
    }
    sumInfo.textContent = `${formatMoney(sum, currencySel.value)} / ${formatMoney(total, currencySel.value)}`;
  }

  for (const p of participants) {
    checks[p].addEventListener('change', updateCustomVisibility);
    customInputs[p].el.addEventListener('input', updateSum);
  }
  amountMoney.el.addEventListener('input', updateSum);
  currencySel.addEventListener('change', updateSum);
  modeSel.addEventListener('change', updateCustomVisibility);

  customArea.append(...participants.map((p) => customRows[p]), sumInfo);

  const splitArea = h('div', {},
    h('div', { class: 'split-grid' },
      ...participants.map((p) =>
        h('label', { class: 'check-chip' }, checks[p], h('span', {}, p))
      )
    )
  );

  openModal({
    title: expense ? t('expenseEdit') : t('expenseNew'),
    body: [
      field(t('expenseDesc'), descInput),
      h('div', { class: 'row' },
        field(t('expenseAmount'), amountMoney.el),
        field(t('expenseCurrency'), currencySel)
      ),
      h('div', { class: 'row' },
        field(t('expensePaidBy'), paidBySel),
        field(t('expenseDate'), dateInput)
      ),
      field(t('expenseSplitAmong'), splitArea),
      field(t('expenseSplitMode'), modeSel),
      customArea,
    ],
    onSave: async () => {
      const description = descInput.value.trim();
      const amountCents = amountMoney.getCents();
      if (!description || amountCents <= 0) { toast(t('toastRequired')); return false; }

      const paidBy = paidBySel.value;
      const among = participants.filter((p) => checks[p].checked);
      if (!among.length) { toast(t('toastRequired')); return false; }

      let splitAmounts = null;
      if (modeSel.value === 'custom') {
        let sum = 0;
        const map = {};
        for (const p of among) {
          const cents = customInputs[p].getCents();
          sum += cents;
          map[p] = cents / 100;
        }
        if (sum !== amountCents) { toast(t('expenseSplitMismatch')); return false; }
        splitAmounts = map;
      }

      const data = {
        groupId: group.id,
        description,
        amount: amountCents / 100,
        currency: currencySel.value,
        paidBy,
        splitAmong: among,
        splitAmounts,
        date: dateInput.value,
      };

      if (expense) await db.expenses.update(expense.id, data);
      else await db.expenses.add(data);

      refresh();
      return true;
    },
  });

  updateCustomVisibility();
}

export async function renderExpensesView(container) {
  container.innerHTML = '';
  const refresh = () => renderExpensesView(container);

  container.appendChild(h('h2', {}, t('menuExpenses')));

  const tripId = getActiveTripId();
  if (!tripId) {
    container.appendChild(h('p', { class: 'muted' }, t('tripSelectHint')));
    return;
  }
  const trip = await db.trips.get(tripId);
  if (!trip) return;
  container.appendChild(h('div', { class: 'trip-name' }, trip.name));

  const groups = await db.groups.where('tripId').equals(tripId).toArray();
  let groupId = Number(localStorage.getItem(activeGroupKey(tripId))) || (groups[0]?.id ?? null);
  if (!groups.some((g) => g.id === groupId)) groupId = groups[0]?.id ?? null;

  const bar = h('div', { class: 'groups-bar' });

  if (groups.length) {
    const groupSel = makeSelect(groups.map((g) => ({ value: g.id, label: g.name })), groupId, {
      onchange: (e) => {
        localStorage.setItem(activeGroupKey(tripId), e.target.value);
        refresh();
      },
    });
    bar.appendChild(groupSel);
    const group = groups.find((g) => g.id === groupId);
    bar.appendChild(h('button', { type: 'button', class: 'icon-btn', title: t('edit'), onclick: () => openGroupModal(tripId, group, refresh) }, '✏️'));
    bar.appendChild(h('button', {
      type: 'button', class: 'icon-btn', title: t('delete'),
      onclick: async () => {
        const exps = await db.expenses.where('groupId').equals(group.id).toArray();
        const pays = await db.payments.where('groupId').equals(group.id).toArray();
        const items = [
          { entity: 'groups', record: group },
          ...exps.map((e) => ({ entity: 'expenses', record: e })),
          ...pays.map((p) => ({ entity: 'payments', record: p })),
        ];
        await deleteWithToast(items, group.name, () => {
          localStorage.removeItem(activeGroupKey(tripId));
          refresh();
        });
      },
    }, '🗑️'));
  } else {
    bar.appendChild(h('span', { class: 'muted' }, t('groupsEmpty')));
  }

  bar.appendChild(h('button', { type: 'button', class: 'btn', onclick: () => openGroupModal(tripId, null, refresh) }, '+ ' + t('groupNew')));
  container.appendChild(bar);

  if (!groups.length) return;

  const group = groups.find((g) => g.id === groupId);
  if (!group) return;

  const expenses = await db.expenses.where('groupId').equals(group.id).toArray();
  expenses.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const payments = await db.payments.where('groupId').equals(group.id).toArray();
  payments.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  container.appendChild(h('div', { class: 'view-head' },
    h('h3', {}, t('menuExpenses')),
    h('button', { type: 'button', class: 'btn btn-primary', onclick: () => openExpenseModal(group, null, refresh) }, '+ ' + t('expenseNew'))
  ));

  if (!expenses.length) {
    container.appendChild(h('p', { class: 'muted' }, t('expensesEmpty')));
  } else {
    for (const exp of expenses) {
      const cents = unitsToCents(exp.amount);
      const baseCents = toBaseCents(cents, exp.currency || 'BRL');
      let amountText = formatMoney(cents, exp.currency || 'BRL');
      if ((exp.currency || 'BRL') !== getBaseCurrency()) {
        amountText += ` (≈ ${formatMoney(baseCents)})`;
      }
      const splitText = exp.splitAmounts
        ? t('expenseSplitCustom')
        : t('expenseSplitEqual');

      const card = h('div', { class: 'card expense-card' },
        h('div', {},
          h('div', {}, h('strong', {}, exp.description)),
          h('div', { class: 'expense-amount' }, amountText),
          h('div', { class: 'meta' },
            `${t('expensePaidBy')}: ${exp.paidBy} · ${formatDate(exp.date)} · ${t('expenseSplitAmong')}: ${(exp.splitAmong || []).join(', ')} · ${splitText}`
          )
        ),
        h('div', { class: 'card-actions' },
          h('button', { type: 'button', class: 'icon-btn', title: t('edit'), onclick: () => openExpenseModal(group, exp, refresh) }, '✏️'),
          h('button', {
            type: 'button', class: 'icon-btn', title: t('delete'),
            onclick: async () => {
              await deleteWithToast([{ entity: 'expenses', record: exp }], exp.description, refresh);
            },
          }, '🗑️')
        )
      );
      container.appendChild(card);
    }
  }

  const balances = computeBalances(group.participants, expenses, payments);
  container.appendChild(h('h3', {}, t('balances')));
  for (const p of group.participants) {
    const cents = balances[p] || 0;
    let text;
    if (cents > 0) text = `${p}: ${t('balanceReceive', { amount: formatMoney(cents) })}`;
    else if (cents < 0) text = `${p}: ${t('balancePay', { amount: formatMoney(-cents) })}`;
    else text = `${p}: ${t('balanceZero')}`;
    container.appendChild(h('div', { class: 'card' }, text));
  }

  const settlements = computeSettlements(balances);
  container.appendChild(h('h3', {}, t('settlements')));
  if (!settlements.length) {
    if (expenses.length) container.appendChild(h('p', { class: 'muted' }, '🎉 ' + t('settledAll')));
  } else {
    for (const a of settlements) {
      const row = h('div', { class: 'card settlement-row' },
        h('span', {}, t('settlementLine', { from: a.de, amount: formatMoney(a.cents), to: a.para })),
        h('button', {
          type: 'button', class: 'btn btn-primary',
          onclick: async () => {
            await db.payments.add({
              groupId: group.id,
              from: a.de,
              to: a.para,
              amount: a.cents / 100,
              date: new Date().toISOString(),
            });
            refresh();
          },
        }, t('registerPaid'))
      );
      container.appendChild(row);
    }
  }

  container.appendChild(h('h3', {}, t('paymentsTitle')));

  const fromSel = makeSelect(group.participants.map((p) => ({ value: p, label: t('paymentFrom') + ': ' + p })));
  const toSel = makeSelect(group.participants.map((p) => ({ value: p, label: t('paymentTo') + ': ' + p })), group.participants[1]);
  const payMoney = createMoneyInput(0);
  payMoney.el.placeholder = t('paymentAmount');

  const payForm = h('div', { class: 'pay-form' },
    fromSel, toSel, payMoney.el,
    h('button', {
      type: 'button', class: 'btn',
      onclick: async () => {
        if (fromSel.value === toSel.value) { toast(t('paymentSamePerson')); return; }
        const cents = payMoney.getCents();
        if (!cents || cents <= 0) { toast(t('toastRequired')); return; }
        await db.payments.add({
          groupId: group.id,
          from: fromSel.value,
          to: toSel.value,
          amount: cents / 100,
          date: new Date().toISOString(),
        });
        refresh();
      },
    }, t('paymentAdd'))
  );
  container.appendChild(payForm);

  if (!payments.length) {
    container.appendChild(h('p', { class: 'muted' }, t('paymentsEmpty')));
  } else {
    for (const pag of payments) {
      const row = h('div', { class: 'card payment-row' },
        h('span', {}, t('paymentLine', {
          from: pag.from,
          to: pag.to,
          amount: formatMoney(unitsToCents(pag.amount)),
          date: formatDate(pag.date),
        })),
        h('button', {
          type: 'button', class: 'icon-btn', title: t('delete'),
          onclick: async () => {
            await deleteWithToast([{ entity: 'payments', record: pag }], `${pag.from} → ${pag.to}`, refresh);
          },
        }, '🗑️')
      );
      container.appendChild(row);
    }
  }
}
