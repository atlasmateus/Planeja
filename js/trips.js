import { db } from './db.js';
import { t } from './i18n.js';
import { smooth, h, field, openModal, toast, formatDate } from './ui.js';
import { getActiveTripId, setActiveTripId } from './state.js';
import { renderPlanning, openItemModal } from './planning.js';
import { renderGoals, openGoalModal } from './goals.js';
import { setFab } from './fab.js';
import { deleteWithToast } from './trash.js';
import { iconEl } from './icons.js';

let currentPanel = 'planning';

export function showPanel(panel) {
  currentPanel = panel;
}

function tripDates(trip) {
  const parts = [];
  if (trip.startDate) parts.push(formatDate(trip.startDate));
  if (trip.endDate) parts.push(formatDate(trip.endDate));
  return parts.join(' – ');
}

async function deleteTrip(trip, refresh) {
  const groups = await db.groups.where('tripId').equals(trip.id).toArray();
  const groupIds = groups.map((g) => g.id);
  const expenses = groupIds.length
    ? await db.expenses.where('groupId').anyOf(groupIds).toArray()
    : [];
  const payments = groupIds.length
    ? await db.payments.where('groupId').anyOf(groupIds).toArray()
    : [];
  const itinerary = await db.itinerary.where('tripId').equals(trip.id).toArray();
  const goals = await db.goals.where('tripId').equals(trip.id).toArray();

  const items = [
    { entity: 'trips', record: trip },
    ...groups.map((g) => ({ entity: 'groups', record: g })),
    ...expenses.map((e) => ({ entity: 'expenses', record: e })),
    ...payments.map((p) => ({ entity: 'payments', record: p })),
    ...itinerary.map((i) => ({ entity: 'itinerary', record: i })),
    ...goals.map((g) => ({ entity: 'goals', record: g })),
  ];

  await deleteWithToast(items, trip.name, () => {
    if (getActiveTripId() === trip.id) setActiveTripId(null);
    refresh();
  });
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
      const ev = new CustomEvent('planeja:trip-selected', { cancelable: true });
      if (trip || window.dispatchEvent(ev)) refresh();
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

  const list = h('div', { class: 'trip-list' });
  let activeRefs = null;

  for (const trip of trips) {
    const isActive = trip.id === activeId;
    const isFaded = !!activeId && !isActive;

    const card = h('div', {
      class: 'trip-card' + (isActive ? ' active expanded' : '') + (isFaded ? ' faded' : ''),
    });

    card.style.viewTransitionName = `trip-${trip.id}`;
    const head = h('div', { class: 'trip-card-head' });

    if (isActive) {
      head.appendChild(h('button', {
        type: 'button',
        class: 'icon-btn back-btn',
        title: t('back'),
        'aria-label': t('back'),
        onclick: () => {
          setActiveTripId(null);
          currentPanel = 'planning';
          smooth(refresh);
        },
      }, iconEl('back')));
    }

    const main = h('div', { class: 'trip-card-main' });
    main.appendChild(h('strong', {}, trip.name));

    const dates = tripDates(trip);
    if (dates) main.appendChild(h('div', { class: 'meta' }, dates));

    if (isActive && trip.description) {
      main.appendChild(h('p', { class: 'notes' }, trip.description));
    }

    head.appendChild(main);
    head.appendChild(h('div', { class: 'card-actions' },
      h('button', {
        type: 'button', class: 'icon-btn', title: t('edit'),
        onclick: (e) => { e.stopPropagation(); openTripModal(trip, refresh); },
      }, iconEl('edit')),
      h('button', {
        type: 'button', class: 'icon-btn', title: t('delete'),
        onclick: async (e) => {
          e.stopPropagation();
          await deleteTrip(trip, refresh);
        },
      }, iconEl('trash'))
    ));

    card.appendChild(head);

    if (!isActive) {
      card.addEventListener('click', () => {
        if (activeId) return;
        setActiveTripId(trip.id);
        currentPanel = 'planning';
        const ev = new CustomEvent('planeja:trip-selected', { cancelable: true });
        if (window.dispatchEvent(ev)) { window.scrollTo(0, 0); smooth(refresh); }
      });
    }

    if (isActive) {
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

      const toggle = h('div', { class: 'trip-toggle' }, btnPlan, btnGoals);
      const panels = h('div', {
        class: 'trip-panels ' + (currentPanel === 'planning' ? 'show-planning' : 'show-goals'),
      });
      const planPanel = h('div', { class: 'panel panel-planning' });
      const goalsPanel = h('div', { class: 'panel panel-goals' });
      panels.append(planPanel, goalsPanel);

      const sticky = h('div', { class: 'card-sticky' });
      sticky.append(...card.children, toggle);
      card.append(sticky, panels);

      function updateFab() {
        if (currentPanel === 'planning') {
          setFab({
            action: () => openItemModal(trip.id, null, () => renderPlanning(planPanel, trip.id)),
            ariaLabel: t('itemNew'),
          });
        } else {
          setFab({
            action: () => openGoalModal(trip.id, null, () => renderGoals(goalsPanel, trip.id)),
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

      activeRefs = { trip, planPanel, goalsPanel, updateFab };
    }

    if (isActive) list.prepend(card);
    else list.appendChild(card);
  }

  container.appendChild(list);

  if (activeRefs) {
    await renderPlanning(activeRefs.planPanel, activeRefs.trip.id);
    await renderGoals(activeRefs.goalsPanel, activeRefs.trip.id);
    activeRefs.updateFab();
  } else {
    setFab({ action: () => openTripModal(null, refresh), ariaLabel: t('tripNew') });
  }
}
