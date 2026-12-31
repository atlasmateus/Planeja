import { db } from './db.js';
import { t } from './i18n.js';
import { h, field, openModal, confirmDialog, toast, formatDate } from './ui.js';
import { getActiveTripId, setActiveTripId } from './state.js';
import { renderPlanning, openItemModal } from './planning.js';
import { renderGoals, openGoalModal } from './goals.js';
import { setFab } from './fab.js';

let currentPanel = 'planning';

function tripDates(trip) {
  const parts = [];
  if (trip.startDate) parts.push(formatDate(trip.startDate));
  if (trip.endDate) parts.push(formatDate(trip.endDate));
  return parts.join(' – ');
}

async function deleteTrip(id) {
  const grupos = await db.groups.where('tripId').equals(id).toArray();
  for (const g of grupos) {
    await db.expenses.where('groupId').equals(g.id).delete();
    await db.payments.where('groupId').equals(g.id).delete();
  }
  await db.groups.where('tripId').equals(id).delete();
  await db.itinerary.where('tripId').equals(id).delete();
  await db.goals.where('tripId').equals(id).delete();
  await db.trips.delete(id);

  if (getActiveTripId() === id) {
    setActiveTripId(null);
  }
}

function openTripModal(trip, refresh) {
  const nameInput = h('input', { type: 'text', value: trip?.name || '' });
  const startInput = h('input', { type: 'date', value: trip?.startDate || '' });
  const endInput = h('input', { type: 'date', value: trip?.endDate || '' });
  const descInput = h('textarea', {}, trip?.description || '');

  openModal({
    title: trip ? t('tripEdit') : t('tripNew'),
    body: [
      field(t('tripName'), nameInput),
      h('div', { class: 'row' }, field(t('tripStart'), startInput), field(t('tripEnd'), endInput)),
      field(t('tripDescription'), descInput),
    ],
    onSave: async () => {
      const name = nameInput.value.trim();
      if (!name) { toast(t('toastRequired')); return false; }
      const data = {
        name,
        startDate: startInput.value,
        endDate: endInput.value,
        description: descInput.value.trim(),
      };
      if (trip) {
        await db.trips.update(trip.id, data);
      } else {
        const id = await db.trips.add(data);
        setActiveTripId(id);
        currentPanel = 'planning';
      }
      refresh();
      return true;
    },
  });
}

export async function renderTripsView(container) {
  container.innerHTML = '';
  const refresh = () => renderTripsView(container);

  container.appendChild(h('div', { class: 'view-head' }, h('h2', {}, t('menuTrips'))));

  const trips = await db.trips.toArray();
  let activeId = getActiveTripId();
  if (!trips.some((tr) => tr.id === activeId)) {
    activeId = null;
    setActiveTripId(null);
  }

  if (!trips.length) {
    container.appendChild(h('p', { class: 'muted' }, t('tripsEmpty')));
    setFab({ action: () => openTripModal(null, refresh), ariaLabel: t('tripNew') });
    return;
  }

  if (!activeId) {
    const list = h('div', { class: 'trip-list' });
    for (const trip of trips) {
      const card = h('div', {
        class: 'trip-card',
        onclick: () => {
          setActiveTripId(trip.id);
          currentPanel = 'planning';
          refresh();
        },
      },
        h('div', { class: 'trip-card-main' },
          h('strong', {}, trip.name),
          tripDates(trip) ? h('div', { class: 'meta' }, tripDates(trip)) : null,
          trip.description ? h('p', { class: 'notes' }, trip.description) : null
        ),
        h('div', { class: 'card-actions' },
          h('button', {
            type: 'button', class: 'icon-btn', title: t('edit'),
            onclick: (e) => { e.stopPropagation(); openTripModal(trip, refresh); },
          }, '✏️'),
          h('button', {
            type: 'button', class: 'icon-btn', title: t('delete'),
            onclick: async (e) => {
              e.stopPropagation();
              if (await confirmDialog(t('deleteTitle'), t('tripDeleteConfirm', { name: trip.name }), t('delete'))) {
                await deleteTrip(trip.id);
                refresh();
              }
            },
          }, '🗑️')
        )
      );
      list.appendChild(card);
    }
    container.appendChild(list);
    setFab({ action: () => openTripModal(null, refresh), ariaLabel: t('tripNew') });
    return;
  }

  const activeTrip = trips.find((tr) => tr.id === activeId);
  if (!activeTrip) {
    setActiveTripId(null);
    refresh();
    return;
  }

  const back = () => {
    setActiveTripId(null);
    currentPanel = 'planning';
    refresh();
  };

  const hero = h('div', { class: 'trip-hero' },
    h('button', {
      type: 'button', class: 'icon-btn back-btn',
      'aria-label': t('back'), title: t('back'),
      onclick: back,
    }, '←'),
    h('div', { class: 'trip-hero-main' },
      h('h3', {}, activeTrip.name),
      tripDates(activeTrip) ? h('div', { class: 'trip-dates' }, tripDates(activeTrip)) : null,
      activeTrip.description ? h('p', { class: 'notes' }, activeTrip.description) : null
    ),
    h('div', { class: 'card-actions' },
      h('button', { type: 'button', class: 'icon-btn', title: t('edit'), onclick: () => openTripModal(activeTrip, refresh) }, '✏️'),
      h('button', {
        type: 'button', class: 'icon-btn', title: t('delete'),
        onclick: async () => {
          if (await confirmDialog(t('deleteTitle'), t('tripDeleteConfirm', { name: activeTrip.name }), t('delete'))) {
            await deleteTrip(activeTrip.id);
            refresh();
          }
        },
      }, '🗑️')
    )
  );
  container.appendChild(hero);

  const btnPlan = h('button', {
    type: 'button',
    class: 'toggle-btn' + (currentPanel === 'planning' ? ' active' : ''),
    onclick: () => setPanel('planning'),
  }, t('planning'));

  const btnGoals = h('button', {
    type: 'button',
    class: 'toggle-btn' + (currentPanel === 'goals' ? ' active' : ''),
    onclick: () => setPanel('goals'),
  }, t('goals'));

  container.appendChild(h('div', { class: 'trip-toggle' }, btnPlan, btnGoals));

  const panels = h('div', {
    class: 'trip-panels ' + (currentPanel === 'planning' ? 'show-planning' : 'show-goals'),
  });
  const planPanel = h('div', { class: 'panel panel-planning' });
  const goalsPanel = h('div', { class: 'panel panel-goals' });
  panels.append(planPanel, goalsPanel);
  container.appendChild(panels);

  function updateFab() {
    if (currentPanel === 'planning') {
      setFab({
        action: () => openItemModal(activeTrip.id, null, () => renderPlanning(planPanel, activeTrip.id)),
        ariaLabel: t('itemNew'),
      });
    } else {
      setFab({
        action: () => openGoalModal(activeTrip.id, null, () => renderGoals(goalsPanel, activeTrip.id)),
        ariaLabel: t('goalNew'),
      });
    }
  }

  function setPanel(which) {
    currentPanel = which;
    panels.classList.toggle('show-planning', which === 'planning');
    panels.classList.toggle('show-goals', which === 'goals');
    btnPlan.classList.toggle('active', which === 'planning');
    btnGoals.classList.toggle('active', which === 'goals');
    updateFab();
  }

  await renderPlanning(planPanel, activeTrip.id);
  await renderGoals(goalsPanel, activeTrip.id);
  updateFab();
}
