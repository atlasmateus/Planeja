import Dexie from 'https://unpkg.com/dexie@4/dist/modern/dexie.mjs';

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
