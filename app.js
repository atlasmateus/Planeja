import { db } from './db.js';

const ACTIVE_TRIP_KEY = 'planeja.viagemAtiva';
let viagemAtivaId = Number(localStorage.getItem(ACTIVE_TRIP_KEY)) || null;

function formatarData(iso) {
  if (!iso) return '';
  const [a, m, d] = String(iso).split('-');
  if (!a || !m || !d) return iso;
  return `${d}/${m}/${a}`;
}

/* ---------- Abas ---------- */
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.remove('ativo'));
    document.querySelectorAll('.painel').forEach((p) => p.classList.remove('ativo'));
    btn.classList.add('ativo');
    document.getElementById(btn.dataset.alvo).classList.add('ativo');
  });
});

/* ---------- Viagens ---------- */
async function garantirViagemAtiva() {
  const trips = await db.trips.toArray();
  if (trips.length === 0) {
    const id = await db.trips.add({ name: 'Minha Viagem', startDate: '', endDate: '' });
    viagemAtivaId = id;
  } else if (!trips.some((t) => t.id === viagemAtivaId)) {
    viagemAtivaId = trips[0].id;
  }
  localStorage.setItem(ACTIVE_TRIP_KEY, String(viagemAtivaId));
}

async function renderSeletorViagem() {
  const trips = await db.trips.toArray();
  const seletor = document.getElementById('seletor-viagem');
  seletor.innerHTML = '';
  for (const t of trips) {
    const opt = document.createElement('option');
    opt.value = t.id;
    opt.textContent = t.name + (t.startDate ? ` (${formatarData(t.startDate)})` : '');
    seletor.appendChild(opt);
  }
  if (viagemAtivaId) seletor.value = viagemAtivaId;
}

async function renderListaViagens() {
  const trips = await db.trips.toArray();
  const container = document.getElementById('lista-viagens');
  container.innerHTML = '';

  if (trips.length === 0) {
    container.textContent = 'Nenhuma viagem. Crie a primeira acima.';
    return;
  }

  for (const t of trips) {
    const div = document.createElement('div');
    div.className = 'card-viagem';

    const strong = document.createElement('strong');
    strong.textContent = t.name + (t.id === viagemAtivaId ? ' (ativa)' : '');
    div.appendChild(strong);

    const meta = document.createElement('div');
    meta.className = 'meta';
    const partes = [];
    if (t.startDate) partes.push('Início: ' + formatarData(t.startDate));
    if (t.endDate) partes.push('Fim: ' + formatarData(t.endDate));
    meta.textContent = partes.join(' — ') || 'Sem datas definidas';
    div.appendChild(meta);

    const acoes = document.createElement('div');
    acoes.className = 'rodape';

    if (t.id !== viagemAtivaId) {
      const btnSel = document.createElement('button');
      btnSel.type = 'button';
      btnSel.textContent = 'Selecionar';
      btnSel.addEventListener('click', async () => {
        viagemAtivaId = t.id;
        localStorage.setItem(ACTIVE_TRIP_KEY, String(viagemAtivaId));
        await renderSeletorViagem();
        await renderListaViagens();
        await renderTudoDaViagem();
      });
      acoes.appendChild(btnSel);
    }

    const btnExcluir = document.createElement('button');
    btnExcluir.type = 'button';
    btnExcluir.className = 'excluir';
    btnExcluir.textContent = 'Excluir';
    btnExcluir.addEventListener('click', async () => {
      if (!confirm(`Excluir a viagem "${t.name}" e todos os dados dela?`)) return;

      const grupos = await db.groups.where('tripId').equals(t.id).toArray();
      for (const g of grupos) {
        await db.expenses.where('groupId').equals(g.id).delete();
        await db.payments.where('groupId').equals(g.id).delete();
      }
      await db.groups.where('tripId').equals(t.id).delete();
      await db.itinerary.where('tripId').equals(t.id).delete();
      await db.goals.where('tripId').equals(t.id).delete();
      await db.trips.delete(t.id);

      if (viagemAtivaId === t.id) {
        const restantes = await db.trips.toArray();
        if (restantes.length === 0) {
          const id = await db.trips.add({ name: 'Minha Viagem', startDate: '', endDate: '' });
          viagemAtivaId = id;
        } else {
          viagemAtivaId = restantes[0].id;
        }
        localStorage.setItem(ACTIVE_TRIP_KEY, String(viagemAtivaId));
      }

      await renderSeletorViagem();
      await renderListaViagens();
      await renderTudoDaViagem();
    });
    acoes.appendChild(btnExcluir);

    div.appendChild(acoes);
    container.appendChild(div);
  }
}

async function renderTudoDaViagem() {
  await renderItinerario();
  await renderMetas();
  await renderSeletorGrupos();
  await renderDetalhesGrupo();
}

document.getElementById('seletor-viagem').addEventListener('change', async (e) => {
  viagemAtivaId = Number(e.target.value);
  localStorage.setItem(ACTIVE_TRIP_KEY, String(viagemAtivaId));
  await renderListaViagens();
  await renderTudoDaViagem();
});

document.getElementById('form-viagem').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nome = document.getElementById('viagem-nome').value.trim();
  const inicio = document.getElementById('viagem-inicio').value;
  const fim = document.getElementById('viagem-fim').value;
  if (!nome) return;

  const id = await db.trips.add({ name: nome, startDate: inicio, endDate: fim });
  viagemAtivaId = id;
  localStorage.setItem(ACTIVE_TRIP_KEY, String(viagemAtivaId));
  e.target.reset();

  await renderSeletorViagem();
  await renderListaViagens();
  await renderTudoDaViagem();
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
  if (item.date) partes.push(formatarData(item.date));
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
    if (!confirm('Excluir este item do itinerário?')) return;
    await db.itinerary.delete(item.id);
    await renderItinerario();
  });
  li.appendChild(btn);

  return li;
}

async function renderItinerario() {
  lista.innerHTML = '';
  if (!viagemAtivaId) {
    const li = document.createElement('li');
    li.textContent = 'Crie uma viagem na aba Viagens.';
    lista.appendChild(li);
    return;
  }

  const items = await db.itinerary.where('tripId').equals(viagemAtivaId).toArray();
  items.sort((a, b) => (a.date || '').localeCompare(b.date || ''));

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
  if (!viagemAtivaId) {
    alert('Crie ou selecione uma viagem primeiro.');
    return;
  }

  const title = titleInput.value.trim();
  if (!title) return;

  await db.itinerary.add({
    tripId: viagemAtivaId,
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
    let txt = `Prazo: ${formatarData(meta.deadline)}`;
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
    if (!confirm('Excluir esta meta?')) return;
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
    if (d < 0) avisos.push(`Meta "${meta.name}" venceu há ${Math.abs(d)} dia(s) e ainda faltam R$ ${faltam.toFixed(2)}.`);
    else if (d <= 7) avisos.push(`Meta "${meta.name}" vence em ${d} dia(s) — faltam R$ ${faltam.toFixed(2)}.`);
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
  listaMetas.innerHTML = '';
  if (!viagemAtivaId) {
    const p = document.createElement('p');
    p.textContent = 'Crie uma viagem na aba Viagens.';
    listaMetas.appendChild(p);
    renderLembretes([]);
    return;
  }

  const metas = await db.goals.where('tripId').equals(viagemAtivaId).toArray();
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
  if (!viagemAtivaId) {
    alert('Crie ou selecione uma viagem primeiro.');
    return;
  }

  const name = metaNome.value.trim();
  const target = Number(metaValor.value);
  if (!name || !target || target <= 0) return;

  await db.goals.add({
    tripId: viagemAtivaId,
    name,
    target,
    saved: 0,
    deadline: metaPrazo.value || '',
    deposits: [],
  });

  formMeta.reset();
  await renderMetas();
});

/* ---------- Despesas ---------- */
const formGrupo = document.getElementById('form-grupo');
const grupoNome = document.getElementById('grupo-nome');
const grupoParticipantes = document.getElementById('grupo-participantes');
const areaGrupo = document.getElementById('area-grupo');
const seletorGrupo = document.getElementById('seletor-grupo');
const detalhesGrupo = document.getElementById('detalhes-grupo');

function calcularSaldos(participantes, despesas, pagamentos = []) {
  const c = Object.fromEntries(participantes.map((p) => [p, 0]));

  for (const exp of despesas) {
    const total = Math.round(Number(exp.amount) * 100);
    const entre = exp.splitAmong || [];
    if (!entre.length) continue;
    const base = Math.floor(total / entre.length);
    const resto = total % entre.length;
    c[exp.paidBy] += total;
    entre.forEach((p, i) => {
      c[p] -= base + (i < resto ? 1 : 0);
    });
  }

  for (const pag of pagamentos) {
    const v = Math.round(Number(pag.amount) * 100);
    if (c[pag.from] !== undefined) c[pag.from] += v;
    if (c[pag.to] !== undefined) c[pag.to] -= v;
  }

  return Object.fromEntries(Object.entries(c).map(([p, v]) => [p, v / 100]));
}

function calcularAcertos(saldos) {
  const credores = [];
  const devedores = [];

  for (const [nome, s] of Object.entries(saldos)) {
    const centavos = Math.round(Number(s) * 100);
    if (centavos > 0) credores.push({ nome, valor: centavos });
    else if (centavos < 0) devedores.push({ nome, valor: -centavos });
  }

  credores.sort((a, b) => b.valor - a.valor);
  devedores.sort((a, b) => b.valor - a.valor);

  const acertos = [];
  let i = 0;
  let j = 0;
  while (i < credores.length && j < devedores.length) {
    const pagar = Math.min(credores[i].valor, devedores[j].valor);
    acertos.push({
      de: devedores[j].nome,
      para: credores[i].nome,
      valor: pagar / 100,
    });
    credores[i].valor -= pagar;
    devedores[j].valor -= pagar;
    if (credores[i].valor === 0) i++;
    if (devedores[j].valor === 0) j++;
  }

  return acertos;
}

async function renderSeletorGrupos() {
  const atual = seletorGrupo.value;
  seletorGrupo.innerHTML = '';

  if (!viagemAtivaId) {
    areaGrupo.classList.add('oculto');
    return;
  }

  const grupos = await db.groups.where('tripId').equals(viagemAtivaId).toArray();
  if (grupos.length === 0) {
    areaGrupo.classList.add('oculto');
    return;
  }

  areaGrupo.classList.remove('oculto');
  for (const g of grupos) {
    const opt = document.createElement('option');
    opt.value = g.id;
    opt.textContent = g.name;
    seletorGrupo.appendChild(opt);
  }

  if (atual && grupos.some((g) => String(g.id) === String(atual))) {
    seletorGrupo.value = atual;
  }
}

async function renderDetalhesGrupo() {
  const grupoId = Number(seletorGrupo.value);
  detalhesGrupo.innerHTML = '';
  if (!grupoId) return;

  const grupo = await db.groups.get(grupoId);
  if (!grupo) return;

  const despesas = await db.expenses.where('groupId').equals(grupoId).toArray();
  const pagamentos = await db.payments.where('groupId').equals(grupoId).toArray();

  const pPart = document.createElement('p');
  pPart.className = 'meta';
  pPart.textContent = 'Participantes: ' + grupo.participants.join(', ');
  detalhesGrupo.appendChild(pPart);

  /* Formulário de despesa */
  const formDesp = document.createElement('form');

  const desc = document.createElement('input');
  desc.placeholder = 'Descrição (ex.: Hospedagem)';
  desc.required = true;

  const valor = document.createElement('input');
  valor.type = 'number';
  valor.step = '0.01';
  valor.min = '0.01';
  valor.placeholder = 'Valor (R$)';
  valor.required = true;

  const selPagador = document.createElement('select');
  for (const p of grupo.participants) {
    const opt = document.createElement('option');
    opt.value = p;
    opt.textContent = 'Pagou: ' + p;
    selPagador.appendChild(opt);
  }

  const divSplit = document.createElement('div');
  divSplit.className = 'split';
  const checks = {};
  for (const p of grupo.participants) {
    const label = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = true;
    cb.value = p;
    label.appendChild(cb);
    label.appendChild(document.createTextNode(' ' + p));
    divSplit.appendChild(label);
    checks[p] = cb;
  }

  const btnAdd = document.createElement('button');
  btnAdd.type = 'submit';
  btnAdd.textContent = 'Adicionar despesa';

  formDesp.appendChild(desc);
  formDesp.appendChild(valor);
  formDesp.appendChild(selPagador);
  formDesp.appendChild(divSplit);
  formDesp.appendChild(btnAdd);

  formDesp.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = desc.value.trim();
    const v = Number(valor.value);
    const pagou = selPagador.value;
    const entre = Object.entries(checks).filter(([, cb]) => cb.checked).map(([p]) => p);
    if (!d || !v || v <= 0 || entre.length === 0) {
      alert('Preencha descrição, valor e ao menos um participante.');
      return;
    }
    await db.expenses.add({
      groupId: grupoId,
      description: d,
      amount: v,
      paidBy: pagou,
      splitAmong: entre,
      date: new Date().toISOString(),
    });
    await renderDetalhesGrupo();
  });

  detalhesGrupo.appendChild(formDesp);

  /* Lista de despesas */
  const hDesp = document.createElement('h3');
  hDesp.textContent = 'Despesas';
  detalhesGrupo.appendChild(hDesp);

  const ulDesp = document.createElement('ul');
  if (despesas.length === 0) {
    const li = document.createElement('li');
    li.textContent = 'Nenhuma despesa ainda.';
    ulDesp.appendChild(li);
  } else {
    for (const exp of despesas) {
      const li = document.createElement('li');
      const strong = document.createElement('strong');
      strong.textContent = `${exp.description} — R$ ${Number(exp.amount).toFixed(2)}`;
      li.appendChild(strong);

      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = `Pago por ${exp.paidBy}; dividido entre: ${exp.splitAmong.join(', ')}`;
      li.appendChild(meta);

      const btnX = document.createElement('button');
      btnX.className = 'excluir';
      btnX.textContent = 'Excluir';
      btnX.addEventListener('click', async () => {
        if (!confirm('Excluir esta despesa?')) return;
        await db.expenses.delete(exp.id);
        await renderDetalhesGrupo();
      });
      li.appendChild(btnX);

      ulDesp.appendChild(li);
    }
  }
  detalhesGrupo.appendChild(ulDesp);

  /* Saldos */
  const saldos = calcularSaldos(grupo.participants, despesas, pagamentos);
  const hSaldos = document.createElement('h3');
  hSaldos.textContent = 'Saldos';
  detalhesGrupo.appendChild(hSaldos);

  const ulSaldos = document.createElement('ul');
  for (const [nome, s] of Object.entries(saldos)) {
    const centavos = Math.round(s * 100);
    const li = document.createElement('li');
    if (centavos > 0) li.textContent = `${nome}: deve receber R$ ${(centavos / 100).toFixed(2)}`;
    else if (centavos < 0) li.textContent = `${nome}: deve pagar R$ ${(Math.abs(centavos) / 100).toFixed(2)}`;
    else li.textContent = `${nome}: zerado`;
    ulSaldos.appendChild(li);
  }
  detalhesGrupo.appendChild(ulSaldos);

  /* Acerto de contas */
  const acertos = calcularAcertos(saldos);
  const hAcertos = document.createElement('h3');
  hAcertos.textContent = 'Acerto de contas';
  detalhesGrupo.appendChild(hAcertos);

  if (acertos.length > 0) {
    const ulAcertos = document.createElement('ul');
    for (const a of acertos) {
      const li = document.createElement('li');
      li.className = 'acerto-item';
      li.textContent = `${a.de} paga R$ ${a.valor.toFixed(2)} para ${a.para}`;

      const btnPago = document.createElement('button');
      btnPago.textContent = 'Registrar pago';
      btnPago.addEventListener('click', async () => {
        await db.payments.add({
          groupId: grupoId,
          from: a.de,
          to: a.para,
          amount: a.valor,
          date: new Date().toISOString(),
        });
        await renderDetalhesGrupo();
      });
      li.appendChild(btnPago);
      ulAcertos.appendChild(li);
    }
    detalhesGrupo.appendChild(ulAcertos);
  } else if (despesas.length > 0) {
    const pOk = document.createElement('p');
    pOk.className = 'ok-msg';
    pOk.textContent = 'Tudo acertado! Ninguém deve nada. 🎉';
    detalhesGrupo.appendChild(pOk);
  }

  /* Pagamentos manuais e histórico */
  const hPag = document.createElement('h3');
  hPag.textContent = 'Pagamentos feitos';
  detalhesGrupo.appendChild(hPag);

  const formPag = document.createElement('form');
  formPag.className = 'linha-pagamento';

  const selDe = document.createElement('select');
  const selPara = document.createElement('select');
  for (const p of grupo.participants) {
    const o1 = document.createElement('option');
    o1.value = p;
    o1.textContent = 'De: ' + p;
    selDe.appendChild(o1);

    const o2 = document.createElement('option');
    o2.value = p;
    o2.textContent = 'Para: ' + p;
    selPara.appendChild(o2);
  }
  if (grupo.participants.length > 1) selPara.value = grupo.participants[1];

  const inpPagValor = document.createElement('input');
  inpPagValor.type = 'number';
  inpPagValor.step = '0.01';
  inpPagValor.min = '0.01';
  inpPagValor.placeholder = 'Valor (R$)';
  inpPagValor.required = true;

  const btnPagAdd = document.createElement('button');
  btnPagAdd.type = 'submit';
  btnPagAdd.textContent = 'Registrar pagamento';

  formPag.appendChild(selDe);
  formPag.appendChild(selPara);
  formPag.appendChild(inpPagValor);
  formPag.appendChild(btnPagAdd);

  formPag.addEventListener('submit', async (e) => {
    e.preventDefault();
    const from = selDe.value;
    const to = selPara.value;
    const v = Number(inpPagValor.value);
    if (from === to) {
      alert('Quem paga e quem recebe precisam ser pessoas diferentes.');
      return;
    }
    if (!v || v <= 0) return;

    await db.payments.add({
      groupId: grupoId,
      from,
      to,
      amount: v,
      date: new Date().toISOString(),
    });
    await renderDetalhesGrupo();
  });
  detalhesGrupo.appendChild(formPag);

  const ulPag = document.createElement('ul');
  if (pagamentos.length === 0) {
    const li = document.createElement('li');
    li.textContent = 'Nenhum pagamento registrado ainda.';
    ulPag.appendChild(li);
  } else {
    for (const pag of pagamentos) {
      const li = document.createElement('li');
      const strong = document.createElement('strong');
      strong.textContent = `${pag.from} pagou R$ ${Number(pag.amount).toFixed(2)} para ${pag.to}`;
      li.appendChild(strong);

      const btnX = document.createElement('button');
      btnX.className = 'excluir';
      btnX.textContent = 'Excluir';
      btnX.addEventListener('click', async () => {
        if (!confirm('Excluir este pagamento registrado?')) return;
        await db.payments.delete(pag.id);
        await renderDetalhesGrupo();
      });
      li.appendChild(btnX);

      ulPag.appendChild(li);
    }
  }
  detalhesGrupo.appendChild(ulPag);

  /* Excluir grupo */
  const rodapeGrupo = document.createElement('div');
  rodapeGrupo.className = 'rodape';
  const btnExcluirGrupo = document.createElement('button');
  btnExcluirGrupo.className = 'excluir';
  btnExcluirGrupo.textContent = 'Excluir grupo';
  btnExcluirGrupo.addEventListener('click', async () => {
    if (!confirm('Excluir o grupo, despesas e pagamentos?')) return;
    await db.expenses.where('groupId').equals(grupoId).delete();
    await db.payments.where('groupId').equals(grupoId).delete();
    await db.groups.delete(grupoId);
    await renderSeletorGrupos();
    await renderDetalhesGrupo();
  });
  rodapeGrupo.appendChild(btnExcluirGrupo);
  detalhesGrupo.appendChild(rodapeGrupo);
}

formGrupo.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!viagemAtivaId) {
    alert('Crie ou selecione uma viagem primeiro.');
    return;
  }

  const name = grupoNome.value.trim();
  const brutos = grupoParticipantes.value.split(',').map((s) => s.trim()).filter(Boolean);
  const vistos = new Set();
  const parts = [];

  for (const nome of brutos) {
    const chave = nome.toLowerCase();
    if (vistos.has(chave)) {
      alert(`Nome repetido: ${nome}`);
      return;
    }
    vistos.add(chave);
    parts.push(nome);
  }

  if (!name || parts.length < 2) {
    alert('Informe o nome do grupo e ao menos 2 participantes com nomes diferentes.');
    return;
  }

  const id = await db.groups.add({
    tripId: viagemAtivaId,
    name,
    participants: parts,
  });
  formGrupo.reset();
  await renderSeletorGrupos();
  seletorGrupo.value = id;
  await renderDetalhesGrupo();
});

seletorGrupo.addEventListener('change', renderDetalhesGrupo);

/* ---------- Backup ---------- */
const btnExportar = document.getElementById('btn-exportar');
const inputImportar = document.getElementById('input-importar');

btnExportar.addEventListener('click', async () => {
  const dados = {
    app: 'Planeja',
    exportadoEm: new Date().toISOString(),
    version: db.verno,
    trips: await db.trips.toArray(),
    itinerary: await db.itinerary.toArray(),
    goals: await db.goals.toArray(),
    groups: await db.groups.toArray(),
    expenses: await db.expenses.toArray(),
    payments: await db.payments.toArray(),
  };

  const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `planeja-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

inputImportar.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  let dados;
  try {
    dados = JSON.parse(await file.text());
  } catch {
    alert('Arquivo inválido: não é um JSON.');
    e.target.value = '';
    return;
  }

  if (!dados || !Array.isArray(dados.itinerary)) {
    alert('Backup inválido: estrutura não reconhecida.');
    e.target.value = '';
    return;
  }

  if (!confirm('Substituir todos os dados atuais pelo backup?')) {
    e.target.value = '';
    return;
  }

  await db.transaction(
    'rw',
    db.trips, db.itinerary, db.goals, db.groups, db.expenses, db.payments,
    async () => {
      await db.itinerary.clear();
      await db.goals.clear();
      await db.groups.clear();
      await db.expenses.clear();
      await db.payments.clear();
      await db.trips.clear();

      if (dados.trips?.length) await db.trips.bulkAdd(dados.trips);
      if (dados.itinerary?.length) await db.itinerary.bulkAdd(dados.itinerary);
      if (dados.goals?.length) await db.goals.bulkAdd(dados.goals);
      if (dados.groups?.length) await db.groups.bulkAdd(dados.groups);
      if (dados.expenses?.length) await db.expenses.bulkAdd(dados.expenses);
      if (dados.payments?.length) await db.payments.bulkAdd(dados.payments);

      let trips = await db.trips.toArray();
      let fallbackTripId;
      if (trips.length === 0) {
        fallbackTripId = await db.trips.add({ name: 'Minha Viagem', startDate: '', endDate: '' });
      } else {
        fallbackTripId = trips[0].id;
      }

      await db.itinerary.toCollection().modify((item) => {
        if (!item.tripId) item.tripId = fallbackTripId;
      });
      await db.goals.toCollection().modify((goal) => {
        if (!goal.tripId) goal.tripId = fallbackTripId;
      });
      await db.groups.toCollection().modify((group) => {
        if (!group.tripId) group.tripId = fallbackTripId;
      });
    }
  );

  e.target.value = '';
  viagemAtivaId = null;
  await garantirViagemAtiva();
  await renderSeletorViagem();
  await renderListaViagens();
  await renderTudoDaViagem();
  alert('Backup importado.');
});

/* ---------- Inicialização ---------- */
(async () => {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./service-worker.js');
  }

  await garantirViagemAtiva();
  await renderSeletorViagem();
  await renderListaViagens();
  await renderTudoDaViagem();
})();
