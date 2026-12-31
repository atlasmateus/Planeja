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
    a.href = item.link; a.textContent = 'Abrir link';
    a.target = '_blank'; a.rel = 'noopener';
    li.appendChild(a);
  }
  const btn = document.createElement('button');
  btn.textContent = 'Excluir'; btn.className = 'excluir';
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
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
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
  input.type = 'number'; input.step = '0.01'; input.min = '0.01';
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
  linha.appendChild(input); linha.appendChild(btnGuardar);
  div.appendChild(linha);

  const rodape = document.createElement('div');
  rodape.className = 'rodape';
  const btnExcluir = document.createElement('button');
  btnExcluir.textContent = 'Excluir'; btnExcluir.className = 'excluir';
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
    if (d < 0) avisos.push(`Meta "${meta.name}" venceu há ${Math.abs(d)} dia(s) e ainda faltam R$ ${faltam.toFixed(2)}.`);
    else if (d <= 7) avisos.push(`Meta "${meta.name}" vence em ${d} dia(s) — faltam R$ ${faltam.toFixed(2)}.`);
  }
  banner.innerHTML = '';
  if (avisos.length === 0) { banner.classList.add('oculto'); return; }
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
    name, target, saved: 0,
    deadline: metaPrazo.value || '',
    deposits: [],
  });
  formMeta.reset();
  await renderMetas();
});

/* ---------- Despesas (modo local + pagamentos) ---------- */
const formGrupo = document.getElementById('form-grupo');
const grupoNome = document.getElementById('grupo-nome');
const grupoParticipantes = document.getElementById('grupo-participantes');
const areaGrupo = document.getElementById('area-grupo');
const seletorGrupo = document.getElementById('seletor-grupo');
const detalhesGrupo = document.getElementById('detalhes-grupo');

function calcularSaldos(participantes, despesas, pagamentos = []) {
  const saldos = {};
  for (const p of participantes) saldos[p] = 0;

  for (const exp of despesas) {
    const valor = Number(exp.amount) || 0;
    const entre = exp.splitAmong || [];
    if (entre.length === 0) continue;
    saldos[exp.paidBy] = (saldos[exp.paidBy] || 0) + valor;
    const parte = valor / entre.length;
    for (const p of entre) saldos[p] = (saldos[p] || 0) - parte;
  }

  for (const pag of pagamentos) {
    const valor = Number(pag.amount) || 0;
    if (saldos[pag.from] !== undefined) saldos[pag.from] += valor;
    if (saldos[pag.to] !== undefined) saldos[pag.to] -= valor;
  }

  return saldos;
}

function calcularAcertos(saldos) {
  const credores = [];
  const devedores = [];
  for (const [nome, s] of Object.entries(saldos)) {
    const r = Math.round(s * 100) / 100;
    if (r > 0.009) credores.push({ nome, valor: r });
    else if (r < -0.009) devedores.push({ nome, valor: -r });
  }
  credores.sort((a, b) => b.valor - a.valor);
  devedores.sort((a, b) => b.valor - a.valor);

  const acertos = [];
  let i = 0, j = 0;
  while (i < credores.length && j < devedores.length) {
    const pagar = Math.min(credores[i].valor, devedores[j].valor);
    acertos.push({
      de: devedores[j].nome,
      para: credores[i].nome,
      valor: Math.round(pagar * 100) / 100,
    });
    credores[i].valor = Math.round((credores[i].valor - pagar) * 100) / 100;
    devedores[j].valor = Math.round((devedores[j].valor - pagar) * 100) / 100;
    if (credores[i].valor <= 0.009) i++;
    if (devedores[j].valor <= 0.009) j++;
  }
  return acertos;
}

async function renderSeletorGrupos() {
  const grupos = await db.groups.toArray();
  const atual = seletorGrupo.value;
  seletorGrupo.innerHTML = '';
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

  /* Participantes */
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
  valor.type = 'number'; valor.step = '0.01'; valor.min = '0.01';
  valor.placeholder = 'Valor (R$)';
  valor.required = true;

  const selPagador = document.createElement('select');
  for (const p of grupo.participants) {
    const opt = document.createElement('option');
    opt.value = p; opt.textContent = 'Pagou: ' + p;
    selPagador.appendChild(opt);
  }

  const divSplit = document.createElement('div');
  divSplit.className = 'split';
  const checks = {};
  for (const p of grupo.participants) {
    const label = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = true; cb.value = p;
    label.appendChild(cb);
    label.appendChild(document.createTextNode(' ' + p));
    divSplit.appendChild(label);
    checks[p] = cb;
  }

  const btnAdd = document.createElement('button');
  btnAdd.type = 'submit'; btnAdd.textContent = 'Adicionar despesa';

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
      btnX.className = 'excluir'; btnX.textContent = 'Excluir';
      btnX.addEventListener('click', async () => {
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
    const r = Math.round(s * 100) / 100;
    const li = document.createElement('li');
    if (r > 0.009) li.textContent = `${nome}: deve receber R$ ${r.toFixed(2)}`;
    else if (r < -0.009) li.textContent = `${nome}: deve pagar R$ ${Math.abs(r).toFixed(2)}`;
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
  const selDe = document.createElement('select');
  const selPara = document.createElement('select');
  for (const p of grupo.participants) {
    const o1 = document.createElement('option');
    o1.value = p; o1.textContent = 'De: ' + p;
    selDe.appendChild(o1);
    const o2 = document.createElement('option');
    o2.value = p; o2.textContent = 'Para: ' + p;
    selPara.appendChild(o2);
  }
  if (grupo.participants.length > 1) selPara.value = grupo.participants[1];

  const inpPagValor = document.createElement('input');
  inpPagValor.type = 'number'; inpPagValor.step = '0.01'; inpPagValor.min = '0.01';
  inpPagValor.placeholder = 'Valor (R$)'; inpPagValor.required = true;

  const btnPagAdd = document.createElement('button');
  btnPagAdd.type = 'submit'; btnPagAdd.textContent = 'Registrar pagamento';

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
      from, to, amount: v,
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
      btnX.className = 'excluir'; btnX.textContent = 'Excluir';
      btnX.addEventListener('click', async () => {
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
  const name = grupoNome.value.trim();
  const parts = grupoParticipantes.value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!name || parts.length < 2) {
    alert('Informe o nome do grupo e ao menos 2 participantes.');
    return;
  }
  const id = await db.groups.add({ name, participants: parts });
  formGrupo.reset();
  await renderSeletorGrupos();
  seletorGrupo.value = id;
  await renderDetalhesGrupo();
});

seletorGrupo.addEventListener('change', renderDetalhesGrupo);

/* ---------- Inicialização ---------- */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./service-worker.js');
}

renderItinerario();
renderMetas();
renderSeletorGrupos().then(renderDetalhesGrupo);
