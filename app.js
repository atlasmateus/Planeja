import { db } from './db.js';

/* ---------- Abas ---------- */
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.remove('ativo'));
    document.querySelectorAll('.painel').forEach((p) => p.classList.remove('ativo'));
    btn.classList.add('ativo');
    document.getElementById(btn.dataset.alvo).classList.add('ativo');
  });
});

/* ---------- Itinerário ---------- */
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
    await renderItinerario();
  });
  li.appendChild(btn);

  return li;
}

async function renderItinerario() {
  const items = await db.itinerary.orderBy('date').toArray();
  lista.innerHTML = '';
  if (items.length === 0) {
    const li = document.createElement('li');
    li.textContent = 'Nenhum item ainda. Adicione o primeiro acima.';
    lista.appendChild(li);
    return;
  }
  for (const item of items) lista.appendChild(criarItem(item));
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
  await renderItinerario();
});

/* ---------- Metas ---------- */
const formMeta = document.getElementById('form-meta');
const metaNome = document.getElementById('meta-nome');
const metaValor = document.getElementById('meta-valor');
const metaPrazo = document.getElementById('meta-prazo');
const listaMetas = document.getElementById('lista-metas');
const banner = document.getElementById('banner-lembretes');

function diasAte(dateStr) {
  if (!dateStr) return null;
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const alvo = new Date(dateStr + 'T00:00:00');
  return Math.round((alvo - hoje) / 86400000);
}

function criarCardMeta(meta) {
  const total = Number(meta.target) || 0;
  const guardado = Number(meta.saved) || 0;
  const pct = total > 0 ? Math.min(100, Math.round((guardado / total) * 100)) : 0;
  const faltam = Math.max(0, total - guardado);

  const div = document.createElement('div');
  div.className = 'card-meta';

  const titulo = document.createElement('strong');
  titulo.textContent = meta.name;
  div.appendChild(titulo);

  const barra = document.createElement('div');
  barra.className = 'barra';
  const preenchido = document.createElement('div');
  preenchido.className = 'barra-preenchida';
  preenchido.style.width = pct + '%';
  barra.appendChild(preenchido);
  div.appendChild(barra);

  const info = document.createElement('div');
  info.className = 'meta';
  info.textContent =
    `R$ ${guardado.toFixed(2)} de R$ ${total.toFixed(2)} (${pct}%)` +
    (faltam > 0 ? ` — faltam R$ ${faltam.toFixed(2)}` : ' — meta atingida 🎉');
  div.appendChild(info);

  if (meta.deadline) {
    const d = diasAte(meta.deadline);
    const prazo = document.createElement('div');
    prazo.className = 'meta';
    let txt = `Prazo: ${meta.deadline}`;
    if (d < 0) txt += ` (venceu há ${Math.abs(d)} dia${Math.abs(d) === 1 ? '' : 's'})`;
    else if (d === 0) txt += ' (hoje)';
    else txt += ` (em ${d} dia${d === 1 ? '' : 's'})`;
    prazo.textContent = txt;
    div.appendChild(prazo);
  }

  const linha = document.createElement('div');
  linha.className = 'linha-deposito';
  const input = document.createElement('input');
  input.type = 'number';
  input.step = '0.01';
  input.min = '0.01';
  input.placeholder = 'Guardar quanto?';
  const btnGuardar = document.createElement('button');
  btnGuardar.textContent = 'Guardar';
  btnGuardar.addEventListener('click', async () => {
    const valor = Number(input.value);
    if (!valor || valor <= 0) return;
    const depositos = Array.isArray(meta.deposits) ? meta.deposits : [];
    depositos.push({ amount: valor, date: new Date().toISOString() });
    await db.goals.update(meta.id, {
      saved: (Number(meta.saved) || 0) + valor,
      deposits: depositos,
    });
    await renderMetas();
  });
  linha.appendChild(input);
  linha.appendChild(btnGuardar);
  div.appendChild(linha);

  const rodape = document.createElement('div');
  rodape.className = 'rodape';
  const btnExcluir = document.createElement('button');
  btnExcluir.textContent = 'Excluir';
  btnExcluir.className = 'excluir';
  btnExcluir.addEventListener('click', async () => {
    await db.goals.delete(meta.id);
    await renderMetas();
  });
  rodape.appendChild(btnExcluir);
  div.appendChild(rodape);

  return div;
}

function renderLembretes(metas) {
  const avisos = [];
  for (const meta of metas) {
    const total = Number(meta.target) || 0;
    const guardado = Number(meta.saved) || 0;
    const faltam = Math.max(0, total - guardado);
    if (total > 0 && guardado >= total) continue;
    const d = diasAte(meta.deadline);
    if (d === null) continue;
    if (d < 0) {
      avisos.push(`Meta "${meta.name}" venceu há ${Math.abs(d)} dia(s) e ainda faltam R$ ${faltam.toFixed(2)}.`);
    } else if (d <= 7) {
      avisos.push(`Meta "${meta.name}" vence em ${d} dia(s) — faltam R$ ${faltam.toFixed(2)}.`);
    }
  }

  banner.innerHTML = '';
  if (avisos.length === 0) {
    banner.classList.add('oculto');
    return;
  }
  banner.classList.remove('oculto');
  for (const texto of avisos) {
    const p = document.createElement('p');
    p.textContent = '⏰ ' + texto;
    banner.appendChild(p);
  }
}

async function renderMetas() {
  const metas = await db.goals.toArray();
  listaMetas.innerHTML = '';
  if (metas.length === 0) {
    const p = document.createElement('p');
    p.textContent = 'Nenhuma meta ainda. Crie a primeira acima.';
    listaMetas.appendChild(p);
  } else {
    for (const meta of metas) listaMetas.appendChild(criarCardMeta(meta));
  }
  renderLembretes(metas);
}

formMeta.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = metaNome.value.trim();
  const target = Number(metaValor.value);
  if (!name || !target || target <= 0) return;

  await db.goals.add({
    name,
    target,
    saved: 0,
    deadline: metaPrazo.value || '',
    deposits: [],
  });

  formMeta.reset();
  await renderMetas();
});

/* ---------- Inicialização ---------- */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./service-worker.js');
}

renderItinerario();
renderMetas();
