import { db } from './db.js';

const form = document.getElementById('form-item');
const titleInput = document.getElementById('title');
const dateInput = document.getElementById('date');
const lista = document.getElementById('lista');

async function render() {
  const items = await db.itinerary.orderBy('date').toArray();
  lista.innerHTML = '';
  for (const item of items) {
    const li = document.createElement('li');
    li.textContent = `${item.date || 'sem data'} — ${item.title}`;
    lista.appendChild(li);
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = titleInput.value.trim();
  if (!title) return;
  await db.itinerary.add({ title, date: dateInput.value });
  titleInput.value = '';
  dateInput.value = '';
  await render();
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./service-worker.js');
}

render();
