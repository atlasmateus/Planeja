import { db } from './db.js';
import { t, getLang } from './i18n.js';
import { h, openModal, toast, toastWithActions, formatDate } from './ui.js';
import { getHistoryDays } from './prefs.js';
import { iconHtml } from './icons.js';

export async function purgeOldTrash() {
  const days = getHistoryDays();
  const cutoff = Date.now() - days * 86400000;
  try {
    await db.trash.where('deletedAt').below(cutoff).delete();
  } catch { /* ignore */ }
}

export async function softDeleteMany(items, label = '') {
  if (!items || !items.length) return null;
  const entry = {
    deletedAt: Date.now(),
    label,
    entity: items[0].entity,
    items,
  };
  const id = await db.trash.add(entry);
  for (const it of items) {
    await db[it.entity].delete(it.record.id);
  }
  await purgeOldTrash();
  return id;
}

export async function softDelete(entity, record, label = '') {
  return softDeleteMany([{ entity, record }], label);
}

export async function restoreTrash(id) {
  const entry = await db.trash.get(id);
  if (!entry) return;
  for (const it of entry.items) {
    await db[it.entity].put(it.record);
  }
  await db.trash.delete(id);
}

export async function restoreAllTrash() {
  const all = await db.trash.toArray();
  for (const e of all) {
    await restoreTrash(e.id);
  }
}

const TYPES = {
  pt: { trips: 'Viagem', itinerary: 'Item do roteiro', goals: 'Meta', groups: 'Grupo', expenses: 'Despesa', payments: 'Pagamento' },
  en: { trips: 'Trip', itinerary: 'Itinerary item', goals: 'Goal', groups: 'Group', expenses: 'Expense', payments: 'Payment' },
  fr: { trips: 'Voyage', itinerary: 'Élément de l’itinéraire', goals: 'Objectif', groups: 'Groupe', expenses: 'Dépense', payments: 'Paiement' },
  es: { trips: 'Viaje', itinerary: 'Elemento del itinerario', goals: 'Meta', groups: 'Grupo', expenses: 'Gasto', payments: 'Pago' },
};

function trashType(e) {
  return (TYPES[getLang().slice(0, 2)] || TYPES.pt)[e.entity] || 'Item';
}

function trashLabel(e) {
  if (e.label) return e.label;
  return e.entity || 'Item';
}

export async function openHistoryModal(onRestore) {
  const entries = await db.trash.toArray();
  entries.sort((a, b) => b.deletedAt - a.deletedAt);

  const selected = new Set();
  const listEl = h('div', { class: 'history-list' });

  if (!entries.length) {
    listEl.appendChild(h('p', { class: 'muted' }, t('historyEmpty')));
  } else {
    for (const e of entries) {
      const cb = h('input', {
        type: 'checkbox',
        onchange: (ev) => {
          if (ev.target.checked) selected.add(e.id);
          else selected.delete(e.id);
        },
      });
      const row = h('label', { class: 'history-row' },
        cb,
        h('div', { class: 'history-info' },
          h('strong', {}, trashLabel(e)),
          h('div', { class: 'meta' }, `${trashType(e)} · ${formatDate(new Date(e.deletedAt))}`)
        )
      );
      listEl.appendChild(row);
    }
  }

  const body = h('div', {},
    entries.length ? h('button', {
      type: 'button',
      class: 'btn',
      onclick: async () => {
        await restoreAllTrash();
        if (onRestore) onRestore();
        const close = document.querySelector('.modal-close');
        if (close) close.click();
      },
    }, t('restoreAll')) : null,
    listEl
  );

  await openModal({
    title: t('historyTitle'),
    body,
    saveLabel: t('restoreSelected'),
    cancelLabel: t('close'),
    hideSave: entries.length === 0,
    onSave: async () => {
      if (selected.size === 0) {
        toast(t('selectItems'));
        return false;
      }
      for (const id of selected) {
        await restoreTrash(id);
      }
      if (onRestore) onRestore();
      return true;
    },
  });
}

export async function deleteWithToast(items, label, after) {
  const id = await softDeleteMany(items, label);
  toastWithActions(t('toastDeleted'), [
    {
      label: t('undo'),
      iconHtml: iconHtml('undo'),
      onClick: async () => {
        await restoreTrash(id);
        window.dispatchEvent(new CustomEvent('planeja:refresh'));
      },
    },
    {
      label: t('history'),
      iconHtml: iconHtml('history'),
      onClick: async () => {
        await openHistoryModal(() => window.dispatchEvent(new CustomEvent('planeja:refresh')));
      },
    },
  ], 5000);
  if (after) after();
}
