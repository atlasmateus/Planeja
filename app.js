import { db } from './db.js';

const form = document.getElementById('form-item');
const titleInput = document.getElementById('title');
const dateInput = document.getElementById('date');
const costInput = document.getElementById('cost');
const linkInput = document.getElementById('link');
const notesInput = document.getElementById('notes');
const lista = document.getElementById('lista');

function criarItem(item) {
  const li = document.createElement('li');

  const titulo = document.createElement('strong');
  titulo.textContent = item.title;
  li.appendChild(titulo);

  const meta = document.createElement('div');
  meta.className = 'meta';
  const partes = [];
  if (item.date) partes.push(item.date);
  if (item.cost) partes.push(`R$ ${Number(item.cost).toFixed(2)}`);
  meta.textContent = partes.join(' — ');
  li.appendChild(meta);

  if (item.notes) {
    const notas = document.createElement('p');
    notas.textContent = item.notes;
    li.appendChild(notas);
  }

  if (item.link) {
    const a = document.createElement('a');
    a.href = item.link;
    a.textContent = 'Abrir link';
    a.target = '_blank';
    a.rel = 'noopener';
    li.appendChild(a);
  }

  const btn = document.createElement('button');
  btn.textContent = 'Excluir';
  btn.className = 'excluir';
  btn.addEventListener('click', async () => {
    await db.itinerary.delete(item.id);
    await render();
  });
  li.appendChild(btn);

  return li;
}

async function render() {
  const items = await db.itinerary.orderBy('date').toArray();
  lista.innerHTML = '';
  if (items.length === 0) {
    const li = document.createElement('li');
    li.textContent = 'Nenhum item ainda. Adicione o primeiro acima.';
    lista.appendChild(li);
    return;
  }
  for (const item of items) {
    lista.appendChild(criarItem(item));
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = titleInput.value.trim();
  if (!title) return;

  await db.itinerary.add({
    title,
    date: dateInput.value || '',
    cost: costInput.value ? Number(costInput.value) : null,
    link: linkInput.value.trim() || '',
    notes: notesInput.value.trim() || '',
  });

  form.reset();
  await render();
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./service-worker.js');
}

render();
