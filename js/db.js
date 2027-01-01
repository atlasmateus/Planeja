import Dexie from '../dexie.mjs';

export const db = new Dexie('ViagemDB');

db.version(1).stores({
  itinerary: '++id, date, title',
  goals: '++id, category, deadline',
  expenses: '++id, groupId, paidBy',
});

db.version(2).stores({
  itinerary: '++id, date, title',
  goals: '++id, category, deadline',
  expenses: '++id, groupId, paidBy',
  groups: '++id, name',
});

db.version(3).stores({
  itinerary: '++id, date, title',
  goals: '++id, category, deadline',
  expenses: '++id, groupId, paidBy',
  groups: '++id, name',
  payments: '++id, groupId, from, to',
});

db.version(4).stores({
  trips: '++id, name',
  itinerary: '++id, tripId, date, title',
  goals: '++id, tripId, category, deadline',
  groups: '++id, tripId, name',
  expenses: '++id, groupId, paidBy',
  payments: '++id, groupId, from, to',
}).upgrade(async (tx) => {
  const tripsTable = tx.table('trips');
  const existing = await tripsTable.toArray();
  if (existing.length > 0) return;

  const tripId = await tripsTable.add({ name: 'Minha Viagem', startDate: '', endDate: '' });

  await tx.table('itinerary').toCollection().modify((item) => { item.tripId = tripId; });
  await tx.table('goals').toCollection().modify((goal) => { goal.tripId = tripId; });
  await tx.table('groups').toCollection().modify((group) => { group.tripId = tripId; });
});

db.version(5).stores({
  trips: '++id, name',
  itinerary: '++id, tripId, date, title',
  goals: '++id, tripId, category, deadline',
  groups: '++id, tripId, name',
  expenses: '++id, groupId, paidBy',
  payments: '++id, groupId, from, to',
}).upgrade(async (tx) => {
  await tx.table('itinerary').toCollection().modify((item) => {
    if (item.done === undefined) item.done = false;
    if (item.time === undefined) item.time = '';
  });
  await tx.table('expenses').toCollection().modify((exp) => {
    if (!exp.currency) exp.currency = 'BRL';
    if (!exp.date) exp.date = (exp.createdAt || new Date().toISOString()).slice(0, 10);
  });
});

db.version(6).stores({
  trips: '++id, name',
  itinerary: '++id, tripId, date, title',
  goals: '++id, tripId, category, deadline',
  groups: '++id, tripId, name',
  expenses: '++id, groupId, paidBy',
  payments: '++id, groupId, from, to',
  trash: '++id, deletedAt, entity',
}).upgrade(async (tx) => {
  await tx.table('itinerary').toCollection().modify((item) => {
    if (!Array.isArray(item.subitems)) item.subitems = [];
  });
});
