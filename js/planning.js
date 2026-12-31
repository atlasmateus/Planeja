import { db } from './db.js';
import { t } from './i18n.js';
import { h, field, openModal, confirmDialog, toast, formatDate, todayISO } from './ui.js';
import { createMoneyInput, formatMoney, unitsToCents } from './currency.js';

function openItemModal(tripId, item, refresh) {
  const nameInput = h('input', { type: 'text', value: item?.title || '' });
  const dateInput = h('input', { type: 'date', value: item?.date || todayISO() });
  const doneInput = h('input', { type: 'checkbox', checked: !!item?.done });
  const timeInput = h('input', { type: 'time', value: item?.time || '' });
  const costInput = createMoneyInput(unitsToCents(item?.cost));
  const linkInput = h('input', { type: 'url', value: item?.link || '' });
  const notesInput = h('textarea', {}, item?.notes || '');

  openModal({
    title: item ? t('itemEdit') : t('itemNew'),
    body: [
      field(t('itemName'), nameInput),
      h('div', { class: 'row' }, field(t('itemDate'), dateInput), field(t('itemTime'), timeInput)),
      h('label', { class: 'field-check' }, doneInput, h('span', {}, t('itemDone'))),
      field(t('itemCost'), costInput.el),
      field(t('itemLink'), linkInput),
      field(t('itemComments'), notesInput),
    ],
    onSave: async () => {
      const title = nameInput.value.trim();
      const date = dateInput.value;
      if (!title || !date) { toast(t('toastRequired')); return false; }
      const cents = costInput.getCents();
      const data = {
        tripId,
        title,
        date,
        done: doneInput.checked,
        time: timeInput.value,
        cost: cents > 0 ? cents / 100 : null,
        link: linkInput.value.trim(),
        notes: notesInput.value.trim(),
      };
      if (item) await db.itinerary.update(item.id, data);
      else await db.itinerary.add(data);
      refresh();
      return true;
    },
  });
}

export async function renderPlanning(container, tripId) {
  container.innerHTML = '';
  const refresh = () => renderPlanning(container, tripId);
  const trip = await db.trips.get(tripId);
  if (!trip) return;

  container.appendChild(h('div', { class: 'panel-head' },
    h('span', { class: 'panel-title' }, t('planning')),
    h('span', { class: 'panel-trip' }, trip.name),
    h('button', { type: 'button', class: 'btn btn-primary', onclick: () => openItemModal(tripId, null, refresh) }, '+ ' + t('itemNew'))
  ));

  const items = await db.itinerary.where('tripId').equals(tripId).toArray();
  items.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || ''));

  if (!items.length) {
    container.appendChild(h('p', { class: 'muted' }, t('itemsEmpty')));
    return;
  }

  for (const item of items) {
    const checkbox = h('input', {
      type: 'checkbox', checked: !!item.done,
      onchange: async (e) => {
        await db.itinerary.update(item.id, { done: e.target.checked });
        refresh();
      },
    });

    const metaParts = [];
    if (item.date) metaParts.push(formatDate(item.date));
    if (item.time) metaParts.push(item.time);
    if (item.cost) metaParts.push(formatMoney(unitsToCents(item.cost)));

    let linkEl = null;
    if (item.link) {
      const href = /^https?:\/\//i.test(item.link) ? item.link : 'https://' + item.link;
      linkEl = h('a', { href, target: '_blank', rel: 'noopener', class: 'link' }, item.link);
    }

    const card = h('div', { class: 'card item-card' + (item.done ? ' done' : '') },
      h('div', { class: 'item-row' },
        h('label', { class: 'check' }, checkbox),
        h('div', { class: 'item-main' },
          h('div', { class: 'item-title' + (item.done ? ' done' : '') }, item.title),
          metaParts.length ? h('div', { class: 'meta' }, metaParts.join(' · ')) : null,
          item.notes ? h('p', { class: 'notes' }, item.notes) : null,
          linkEl
        )
      ),
      h('div', { class: 'card-actions' },
        h('button', { type: 'button', class: 'icon-btn', title: t('edit'), onclick: () => openItemModal(tripId, item, refresh) }, '✏️'),
        h('button', {
          type: 'button', class: 'icon-btn', title: t('delete'),
          onclick: async () => {
            if (await confirmDialog(t('deleteTitle'), t('itemDeleteConfirm'), t('delete'))) {
              await db.itinerary.delete(item.id);
              refresh();
            }
          },
        }, '🗑️')
      )
    );
    container.appendChild(card);
  }
}
