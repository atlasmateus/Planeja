import { db } from './db.js';
import { t, locale } from './i18n.js';
import { smooth, h, field, makeSelect, openModal, toast, formatDate, todayISO } from './ui.js';
import {
  CURRENCIES, createMoneyInput, formatMoney, getBaseCurrency,
  toBaseCents, unitsToCents,
} from './currency.js';
import { getActiveTripId } from './state.js';
import { deleteWithToast } from './trash.js';
import { setFab, hideFab } from './fab.js';
import { iconEl } from './icons.js';

const GROUP_KEY = 'planeja.grupoAtivo';
let selectedGroupId = Number(localStorage.getItem(GROUP_KEY)) || null;
let currentTab = 'gastos';
const expandedExpenses = new Set();
const expandedFriends = new Set();

export function resetExpensesSelection() {
  localStorage.removeItem(GROUP_KEY);
  selectedGroupId = null;
  currentTab = 'gastos';
  expandedExpenses.clear();
  expandedFriends.clear();
}

function meKey(groupId) { return 'planeja.me.' + groupId; }

function getMe(groupId, participants) {
  const v = localStorage.getItem(meKey(groupId));
  if (v && participants.includes(v)) return v;
  return participants[0] || '';
}

function setMe(groupId, name) {
  localStorage.setItem(meKey(groupId), name);
}

function formatMonthDay(dateStr) {
  if (!dateStr) return [];
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d)) return [];
  const month = new Intl.DateTimeFormat(locale(), { month: 'short' })
    .format(d).replace('.', '').toUpperCase();
  const day = String(d.getDate()).padStart(2, '0');
  return [h('span', { class: 'exp-month' }, month), h('span', { class: 'exp-day' }, day)];
}

function expensePartsCents(exp) {
  const total = unitsToCents(exp.amount);
  const among = exp.splitAmong || [];
  if (!among.length) return {};
  const out = {};
  if (exp.splitAmounts) {
    for (const p of among) out[p] = unitsToCents(exp.splitAmounts[p] || 0);
  } else {
    const base = Math.floor(total / among.length);
    const rest = total - base * among.length;
    among.forEach((p, i) => { out[p] = base + (i < rest ? 1 : 0); });
  }
  return out;
}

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
    const v = toBaseCents(unitsToCents(pay.amount), pay.currency || 'BRL');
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
        h('div', { class: 'add-row' }, personInput,
          h('button', { type: 'button', class: 'btn btn-plus', title: t('groupAddPerson'), 'aria-label': t('groupAddPerson'), onclick: addPerson }, '+')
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
        selectedGroupId = id;
        currentTab = 'gastos';
      }
      refresh();
      return true;
    },
  });
}

function openExpenseModal(group, expense, refresh) {
  const participants = group.participants;
  const me = getMe(group.id, participants);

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
        date: dateInput.value || expense?.createdAt?.slice(0, 10) || todayISO(),
        createdAt: expense?.createdAt || new Date().toISOString(),
        createdBy: expense?.createdBy || me,
      };

      if (expense) await db.expenses.update(expense.id, data);
      else await db.expenses.add(data);

      refresh();
      return true;
    },
  });

  updateCustomVisibility();
}

async function openSettlementModal(group, refresh) {
  const expenses = await db.expenses.where('groupId').equals(group.id).toArray();
  const payments = await db.payments.where('groupId').equals(group.id).toArray();
  const balances = computeBalances(group.participants, expenses, payments);
  const settlements = computeSettlements(balances);

  const body = h('div', { class: 'settlement-modal' });
  if (!settlements.length) {
    body.appendChild(h('p', { class: 'muted' }, t('acertoEmpty')));
  }

  for (const a of settlements) {
    const mi = createMoneyInput(a.cents);
    const row = h('div', { class: 'card settlement-row' },
      h('div', { class: 'settlement-info' }, `${a.de} → ${a.para}`),
      h('div', { class: 'settlement-actions' },
        h('span', { class: 'meta' }, getBaseCurrency()),
        mi.el,
        h('button', {
          type: 'button', class: 'btn btn-primary', title: t('registerPayment'), 'aria-label': t('registerPayment'),
          onclick: async () => {
            const cents = mi.getCents();
            if (!cents || cents <= 0) return;
            await db.payments.add({
              groupId: group.id,
              from: a.de,
              to: a.para,
              amount: cents / 100,
              currency: getBaseCurrency(),
              date: new Date().toISOString(),
            });
            toast(t('paymentRegistered'));
            const closeBtn = document.querySelector('.modal-close');
            if (closeBtn) closeBtn.click();
            refresh();
          },
        },
          h('span', { class: 'btn-text' }, t('registerPayment')),
          h('span', { class: 'btn-ico', 'aria-hidden': 'true' }, '✓'))
      )
    );
    body.appendChild(row);
  }

  await openModal({
    title: t('acertoTitle'),
    body,
    hideSave: true,
  });
}

async function renderGastosPanel(container, group, refreshAll) {
  container.innerHTML = '';
  const rerenderPanel = () => renderGastosPanel(container, group, refreshAll);
  const me = getMe(group.id, group.participants);

  const expenses = await db.expenses.where('groupId').equals(group.id).toArray();
  expenses.sort((a, b) =>
    (b.date || '').localeCompare(a.date || '') || (b.id || 0) - (a.id || 0)
  );

  if (!expenses.length) {
    container.appendChild(h('p', { class: 'muted' }, t('expensesEmpty')));
    return;
  }

  for (const exp of expenses) {
    const isExpanded = expandedExpenses.has(exp.id);
    const cur = exp.currency || 'BRL';
    const parts = expensePartsCents(exp);
    const myPart = parts[me] || 0;

    let userLine;
    if (me && exp.paidBy === me) {
      userLine = t('youPaidYourPart', { amount: formatMoney(myPart, cur) });
    } else if (me && (exp.splitAmong || []).includes(me)) {
      userLine = t('youOwe', { amount: formatMoney(myPart, cur) });
    } else {
      userLine = t('youNotInvolved');
    }

    const card = h('div', { class: 'card exp-card' + (isExpanded ? ' expanded' : '') });

    const main = h('div', { class: 'exp-main' },
      h('div', { class: 'exp-title' }, exp.description),
      h('div', { class: 'meta' }, t('expensePaidLine', {
        name: exp.paidBy,
        amount: formatMoney(unitsToCents(exp.amount), cur),
      })),
      h('div', { class: 'exp-user-line' }, userLine)
    );

    if (isExpanded) {
      const partsEl = h('div', { class: 'exp-parts' });
      if (exp.createdBy) {
        partsEl.appendChild(h('div', { class: 'meta' }, t('addedBy', { name: exp.createdBy })));
      }
      partsEl.appendChild(h('div', { class: 'meta' }, t('participantsLabel')));
      for (const p of exp.splitAmong || []) {
        partsEl.appendChild(h('div', { class: 'part-row' + (p === me ? ' me' : '') },
          h('span', {}, p),
          h('span', {}, formatMoney(parts[p] || 0, cur))
        ));
      }
      main.appendChild(partsEl);
    }

    card.appendChild(h('div', { class: 'exp-date' }, ...formatMonthDay(exp.date)));
    card.appendChild(main);
    card.appendChild(h('div', { class: 'card-actions' },
      h('button', {
        type: 'button', class: 'icon-btn', title: t('edit'),
        onclick: (e) => { e.stopPropagation(); openExpenseModal(group, exp, refreshAll); },
      }, iconEl('edit')),
      h('button', {
        type: 'button', class: 'icon-btn', title: t('delete'),
        onclick: async (e) => {
          e.stopPropagation();
          await deleteWithToast([{ entity: 'expenses', record: exp }], exp.description, refreshAll);
        },
      }, iconEl('trash'))
    ));

    card.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      if (expandedExpenses.has(exp.id)) expandedExpenses.delete(exp.id);
      else expandedExpenses.add(exp.id);
      rerenderPanel();
    });

    container.appendChild(card);
  }
}

async function renderAmigosPanel(container, group, refreshAll) {
  container.innerHTML = '';
  const rerenderPanel = () => renderAmigosPanel(container, group, refreshAll);

  const expenses = await db.expenses.where('groupId').equals(group.id).toArray();
  const payments = await db.payments.where('groupId').equals(group.id).toArray();
  payments.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const balances = computeBalances(group.participants, expenses, payments);
  const settlements = computeSettlements(balances);

  for (const p of group.participants) {
    const cents = balances[p] || 0;
    let statusText;
    if (cents > 0) statusText = t('balanceReceive', { amount: formatMoney(cents) });
    else if (cents < 0) statusText = t('balancePay', { amount: formatMoney(-cents) });
    else statusText = t('balanceZero');

    const isExpanded = expandedFriends.has(group.id + ':' + p);

    const card = h('div', { class: 'card friend-card' + (isExpanded ? ' expanded' : '') },
      h('div', { class: 'friend-head' },
        h('strong', {}, p),
        h('div', { class: 'meta' }, statusText)
      )
    );

    if (isExpanded) {
      const rel = settlements.filter((s) => s.de === p || s.para === p);
      const details = h('div', { class: 'friend-details' });
      if (!rel.length) details.appendChild(h('div', { class: 'meta' }, t('acertoEmpty')));
      for (const s of rel) {
        details.appendChild(h('div', { class: 'meta' },
          t('settlementLine', { from: s.de, amount: formatMoney(s.cents), to: s.para })
        ));
      }
      card.appendChild(details);
    }

    card.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      const key = group.id + ':' + p;
      if (expandedFriends.has(key)) expandedFriends.delete(key);
      else expandedFriends.add(key);
      rerenderPanel();
    });

    container.appendChild(card);
  }

  container.appendChild(h('h3', {}, t('paymentsHistory')));

  if (!payments.length) {
    container.appendChild(h('p', { class: 'muted' }, t('paymentsEmpty')));
    return;
  }

  for (const pag of payments) {
    const row = h('div', { class: 'card payment-row' },
      h('div', {},
        h('div', {}, t('paymentLine', {
          from: pag.from,
          to: pag.to,
          amount: formatMoney(unitsToCents(pag.amount), pag.currency || 'BRL'),
          date: formatDate(pag.date),
        }))
      ),
      h('div', { class: 'card-actions' },
        h('button', {
          type: 'button', class: 'icon-btn', title: t('delete'),
          onclick: async () => {
            await deleteWithToast([{ entity: 'payments', record: pag }],
              `${pag.from} → ${pag.to}`, refreshAll);
          },
        }, iconEl('trash'))
      )
    );
    container.appendChild(row);
  }
}

export async function renderExpensesView(container) {
  const scrollY = window.scrollY;
  container.innerHTML = '';
  const refresh = () => renderExpensesView(container);

  container.appendChild(h('div', { class: 'view-head' }, h('h2', {}, t('menuExpenses'))));

  const tripId = getActiveTripId();
  if (!tripId) {
    container.appendChild(h('p', { class: 'muted' }, t('expensesNeedTrip')));
    container.appendChild(h('button', {
      type: 'button', class: 'btn btn-primary',
      onclick: () => window.dispatchEvent(new CustomEvent('planeja:go-menu', { detail: 'trips' })),
    }, t('goToTrips')));
    hideFab();
    return;
  }

  const trip = await db.trips.get(tripId);
  if (!trip) { hideFab(); return; }

  const groups = await db.groups.where('tripId').equals(tripId).toArray();
  if (selectedGroupId && !groups.some((g) => g.id === selectedGroupId)) selectedGroupId = null;
  if (selectedGroupId) localStorage.setItem(GROUP_KEY, selectedGroupId);
  else localStorage.removeItem(GROUP_KEY);

  if (!groups.length) {
    container.appendChild(h('p', { class: 'muted' }, t('groupsEmpty')));
    setFab({ action: () => openGroupModal(tripId, null, refresh), ariaLabel: t('groupNew') });
    return;
  }

  const list = h('div', { class: 'trip-list group-list' });
  let activeCtx = null;

  for (const group of groups) {
    const isActive = group.id === selectedGroupId;
    const isFaded = !!selectedGroupId && !isActive;

    const card = h('div', {
      class: 'trip-card group-card' + (isActive ? ' active expanded' : '') + (isFaded ? ' faded' : ''),
    });
    card.style.viewTransitionName = `group-${group.id}`;
    const head = h('div', { class: 'trip-card-head' });

    if (isActive) {
      head.appendChild(h('button', {
        type: 'button', class: 'icon-btn back-btn',
        title: t('back'), 'aria-label': t('back'),
        onclick: () => {
          selectedGroupId = null;
          currentTab = 'gastos';
          smooth(refresh);
        },
      }, iconEl('back')));
    }

    const main = h('div', { class: 'trip-card-main' });
    main.appendChild(h('strong', {}, group.name));
    if (isActive) {
      main.appendChild(h('div', { class: 'meta' }, t('groupTripLabel', { name: trip.name })));
    }
    head.appendChild(main);

    head.appendChild(h('div', { class: 'card-actions' },
      h('button', {
        type: 'button', class: 'icon-btn', title: t('edit'),
        onclick: (e) => { e.stopPropagation(); openGroupModal(tripId, group, refresh); },
      }, iconEl('edit')),
      h('button', {
        type: 'button', class: 'icon-btn', title: t('delete'),
        onclick: async (e) => {
          e.stopPropagation();
          const exps = await db.expenses.where('groupId').equals(group.id).toArray();
          const pays = await db.payments.where('groupId').equals(group.id).toArray();
          const items = [
            { entity: 'groups', record: group },
            ...exps.map((x) => ({ entity: 'expenses', record: x })),
            ...pays.map((x) => ({ entity: 'payments', record: x })),
          ];
          await deleteWithToast(items, group.name, () => {
            if (selectedGroupId === group.id) { selectedGroupId = null; currentTab = 'gastos'; }
            refresh();
          });
        },
      }, iconEl('trash'))
    ));

    card.appendChild(head);

    if (!isActive) {
      card.addEventListener('click', () => {
        if (selectedGroupId) return;
        selectedGroupId = group.id;
        currentTab = 'gastos';
        window.scrollTo(0, 0);
        smooth(refresh);
      });
    }

    if (isActive) {
      const me = getMe(group.id, group.participants);
      const meSel = makeSelect(group.participants.map((p) => ({ value: p, label: p })), me, {
        onchange: (e) => { setMe(group.id, e.target.value); refresh(); },
      });
      card.appendChild(h('label', { class: 'me-row' },
        h('span', { class: 'field-label' }, t('youAre')),
        meSel
      ));

      const btnG = h('button', {
        type: 'button',
        class: 'toggle-btn' + (currentTab === 'gastos' ? ' active' : ''),
        onclick: () => setTab('gastos'),
      }, t('expensesTabGastos'));
      const btnA = h('button', {
        type: 'button',
        class: 'toggle-btn' + (currentTab === 'amigos' ? ' active' : ''),
        onclick: () => setTab('amigos'),
      }, t('expensesTabAmigos'));

      const toggle = h('div', { class: 'trip-toggle' }, btnG, btnA);
      const panels = h('div', {
        class: 'trip-panels ' + (currentTab === 'gastos' ? 'show-gastos' : 'show-amigos'),
      });
      const gastosPanel = h('div', { class: 'panel panel-gastos' });
      const amigosPanel = h('div', { class: 'panel panel-amigos' });
      panels.append(gastosPanel, amigosPanel);
      const sticky = h('div', { class: 'card-sticky' });
      sticky.append(...card.children, toggle);
      card.append(sticky, panels);

      function updateFab() {
        if (currentTab === 'gastos') {
          setFab({ action: () => openExpenseModal(group, null, refresh), ariaLabel: t('expenseNew') });
        } else {
          setFab({ action: () => openSettlementModal(group, refresh), ariaLabel: t('acertoTitle') });
        }
      }

      function setTab(which) {
        currentTab = which;
        panels.classList.toggle('show-gastos', which === 'gastos');
        panels.classList.toggle('show-amigos', which === 'amigos');
        btnG.classList.toggle('active', which === 'gastos');
        btnA.classList.toggle('active', which === 'amigos');
        updateFab();
      }

      activeCtx = { group, gastosPanel, amigosPanel, updateFab };
    }

    if (isActive) list.prepend(card);
    else list.appendChild(card);
  }

  container.appendChild(list);

  if (activeCtx) {
    await renderGastosPanel(activeCtx.gastosPanel, activeCtx.group, refresh);
    await renderAmigosPanel(activeCtx.amigosPanel, activeCtx.group, refresh);
    activeCtx.updateFab();
    window.scrollTo(0, scrollY);
  } else {
    setFab({ action: () => openGroupModal(tripId, null, refresh), ariaLabel: t('groupNew') });
  }
}
