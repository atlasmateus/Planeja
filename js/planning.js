import { db } from './db.js';
import { t } from './i18n.js';
import { h, field, openModal, toast, formatDate, todayISO } from './ui.js';
import { createMoneyInput, formatMoney, unitsToCents, toBaseCents, convertCents, getBaseCurrency } from './currency.js';
import { deleteWithToast } from './trash.js';
import { iconEl } from './icons.js';

export function openItemModal(tripId, item, refresh) {
  const nameInput = h('input', { type: 'text', value: item?.title || '' });
  const dateInput = h('input', { type: 'date', value: item?.date || todayISO() });
  const doneInput = h('input', { type: 'checkbox', checked: !!item?.done });
  const timeInput = h('input', { type: 'time', value: item?.time || '' });
  const costInput = createMoneyInput(toBaseCents(unitsToCents(item?.cost), item?.currency || 'BRL'));
  const initialCost = costInput.getCents();
  const linkInput = h('input', { type: 'url', value: item?.link || '' });
  const notesInput = h('textarea', {}, item?.notes || '');

  let subitems = Array.isArray(item?.subitems)
    ? item.subitems.map((s) => ({ ...s }))
    : [];

  const subInput = h('input', { type: 'text', placeholder: t('subitemPlaceholder') });
  const subAddBtn = h('button', { type: 'button', class: 'btn btn-plus', title: t('addSubitem'), 'aria-label': t('addSubitem'), onclick: addSub }, '+');
  const subChips = h('div', { class: 'chips' });

  function addSub() {
    const title = subInput.value.trim();
    if (!title) return;
    subitems.push({
      id: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      title,
      done: false,
    });
    subInput.value = '';
    renderSubChips();
  }

  subInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addSub();
    }
  });

  function renderSubChips() {
    subChips.innerHTML = '';
    subitems.forEach((s, idx) => {
      subChips.appendChild(h('span', { class: 'chip' }, s.title,
        h('button', {
          type: 'button',
          class: 'chip-x',
          'aria-label': t('delete'),
          onclick: () => {
            subitems.splice(idx, 1);
            renderSubChips();
          },
        }, '×')
      ));
    });
    doneInput.disabled = subitems.length > 0;
  }
  renderSubChips();

  openModal({
    title: item ? t('itemEdit') : t('itemNew'),
    body: [
      field(t('itemName'), nameInput),
      h('div', { class: 'row' }, field(t('itemDate'), dateInput), field(t('itemTime'), timeInput)),
      h('label', { class: 'field-check' }, doneInput, h('span', {}, t('itemDone'))),
      field(t('subitemsTitle'), h('div', {},
        h('div', { class: 'add-row' }, subInput, subAddBtn),
        subChips
      )),
      field(t('itemCost'), costInput.el),
      field(t('itemLink'), linkInput),
      field(t('itemComments'), notesInput),
    ],
    onSave: async () => {
      const title = nameInput.value.trim();
      const date = dateInput.value;
      if (!title || !date) { toast(t('toastRequired')); return false; }

      const done = subitems.length > 0
        ? subitems.every((s) => s.done)
        : doneInput.checked;

      const cents = costInput.getCents();
      const data = {
        tripId,
        title,
        date,
        done,
        time: timeInput.value,
        cost: cents > 0 ? cents / 100 : null,
        currency: getBaseCurrency(),
        ...(item && cents === initialCost ? { cost: item.cost, currency: item.currency || 'BRL' } : {}),
        link: linkInput.value.trim(),
        notes: notesInput.value.trim(),
        subitems,
      };

      if (item) await db.itinerary.update(item.id, data);
      else await db.itinerary.add(data);
      refresh();
      return true;
    },
  });
}

export async function renderPlanning(container, ...args) {
  const scroller = container.parentElement;
  const y = scroller?.scrollTop || 0;
  await draw(container, ...args);
  if (scroller) scroller.scrollTop = y;
}

async function draw(container, tripId) {
  container.innerHTML = '';
  const refresh = () => {
    window.dispatchEvent(new CustomEvent('planeja:alerts-refresh'));
    return renderPlanning(container, tripId);
  };

  const items = await db.itinerary.where('tripId').equals(tripId).toArray();
  items.sort((a, b) =>
    (a.date || '').localeCompare(b.date || '') ||
    (a.time || '').localeCompare(b.time || '')
  );

  if (!items.length) {
    container.appendChild(h('p', { class: 'muted' }, t('itemsEmpty')));
    return;
  }

  for (const item of items) {
    const subs = Array.isArray(item.subitems) ? item.subitems : [];
    const allSubsDone = subs.length > 0 && subs.every((s) => s.done);
    const rootDone = subs.length > 0 ? allSubsDone : !!item.done;

    const checkbox = h('input', {
      type: 'checkbox',
      checked: rootDone,
      onchange: async (e) => {
        if (subs.length > 0) {
          const updated = subs.map((s) => ({ ...s, done: e.target.checked }));
          await db.itinerary.update(item.id, { subitems: updated, done: e.target.checked });
        } else {
          await db.itinerary.update(item.id, { done: e.target.checked });
        }
        refresh();
      },
    });

    const metaParts = [];
    if (item.date) metaParts.push(formatDate(item.date));
    if (item.time) metaParts.push(item.time);
    if (item.cost) metaParts.push(formatMoney(toBaseCents(unitsToCents(item.cost), item.currency || 'BRL')));

    let linkEl = null;
    if (item.link) {
      const href = /^https?:\/\//i.test(item.link) ? item.link : 'https://' + item.link;
      linkEl = h('a', { href, target: '_blank', rel: 'noopener', class: 'link' }, item.link);
    }

    const subEl = subs.length ? h('div', { class: 'subitems' }) : null;
    if (subEl) {
      for (const s of subs) {
        const scb = h('input', {
          type: 'checkbox',
          checked: !!s.done,
          onchange: async (ev) => {
            const updated = subs.map((x) => x.id === s.id ? { ...x, done: ev.target.checked } : x);
            const doneAll = updated.every((x) => x.done);
            await db.itinerary.update(item.id, { subitems: updated, done: doneAll });
            refresh();
          },
        });
        subEl.appendChild(h('label', { class: 'subitem' },
          scb,
          h('span', { class: 'subitem-title' + (s.done ? ' done' : '') }, s.title)
        ));
      }
    }

    const card = h('div', { class: 'card item-card' + (rootDone ? ' done' : '') },
      h('div', { class: 'item-row' },
        h('label', { class: 'check' }, checkbox),
        h('div', { class: 'item-main' },
          h('div', { class: 'item-title' + (rootDone ? ' done' : '') }, item.title),
          metaParts.length ? h('div', { class: 'meta' }, metaParts.join(' · ')) : null,
          item.notes ? h('p', { class: 'notes' }, item.notes) : null,
          subEl,
          linkEl
        )
      ),
      h('div', { class: 'card-actions' },
        h('button', { type: 'button', class: 'icon-btn', title: t('edit'), onclick: () => openItemModal(tripId, item, refresh) }, iconEl('edit')),
        h('button', {
          type: 'button', class: 'icon-btn', title: t('delete'),
          onclick: async () => {
            await deleteWithToast([{ entity: 'itinerary', record: item }], item.title, refresh);
          },
        }, iconEl('trash'))
      )
    );
    container.appendChild(card);
  }
}
