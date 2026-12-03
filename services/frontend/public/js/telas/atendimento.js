/* Atendimento da loja: caixa de entrada, selos do quadro, cotação de frete e conversa do pedido. */
'use strict';

// ---------------------------------------------------------------------------
// Selos compartilhados com o quadro e o detalhe do pedido
// ---------------------------------------------------------------------------
const SELO_PAGAMENTO = {
  pago: ['✓ Pago', 'green'], parcial: ['Pago em parte', 'blue'], vencido: ['Pagamento vencido', 'red'],
  a_prazo: ['A prazo', 'gray'], aguardando: ['Aguardando pagamento', 'amber'],
};
const seloPagamento = (s) => (SELO_PAGAMENTO[s] ? badge(...SELO_PAGAMENTO[s]) : '');

function duracao(min) {
  const m = Math.abs(min);
  if (m < 60) return `${m} min`;
  if (m < 60 * 24) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
  return plural(Math.floor(m / (60 * 24)), 'dia', 'dias');
}
/** Prazo da cotação em linguagem de fila: quanto falta ou há quanto tempo passou. */
function seloPrazo(prazo) {
  if (!prazo) return '';
  if (prazo.nivel === 'atrasado') return badge(`Frete atrasado há ${duracao(prazo.minutos)}`, 'red');
  return badge(`Cotar frete em ${duracao(prazo.minutos)}`, prazo.nivel === 'perto' ? 'amber' : 'blue');
}

/** Selos do cartão no quadro para pedidos feitos na loja. */
function selosLoja(o) {
  if (o.origem !== 'loja') return '';
  const out = o.canal_nome === 'Loja online' ? [] : [badge('Loja online', 'purple')]; // o canal já aparece no topo do cartão
  if (o.frete_pendente) out.push(seloPrazo(o.prazo_cotacao) || badge('Frete a cotar', 'amber'));
  else if (o.cotacao_status === 'publicada') out.push(badge('Cotação enviada', 'blue'));
  else if (o.cotacao_status === 'expirada') out.push(badge('Cotação expirou', 'gray'));
  if (o.estoque_pendente) out.push(badge('Falta estoque', 'red'));
  if (o.nao_lidas) out.push(`<span class="badge unread">${icon('message')}${plural(o.nao_lidas, 'mensagem nova', 'mensagens novas')}</span>`);
  return out.join('');
}

// ---------------------------------------------------------------------------
// Caixa de entrada
// ---------------------------------------------------------------------------
const FILAS = [
  ['cotacoes', 'Cotar frete', 'Pedidos esperando o frete, do prazo mais curto para o mais longo.'],
  ['mensagens', 'Mensagens', 'Clientes que escreveram e ainda não tiveram resposta.'],
  ['excecoes', 'Exceções', 'Pagos sem estoque ou pagamentos que não bateram com a cobrança.'],
  ['aguardando_cliente', 'Com o cliente', 'Cotação ou pagamento dependendo do cliente. Nada a fazer agora.'],
  ['meus', 'Meus atendimentos', 'Pedidos da loja que estão no seu nome.'],
];

/** Horário de atendimento da API ({ inicio, fim } em minutos e dias da semana) em texto: "seg a sex, 09:00 às 18:00". */
function horarioTexto(h) {
  if (!h || typeof h !== 'object') return String(h || '');
  const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const nomes = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const dias = [...(h.dias || [])].sort((a, b) => a - b);
  const seguidos = dias.length > 2 && dias.every((d, i) => i === 0 || d === dias[i - 1] + 1);
  const quando = seguidos ? `${nomes[dias[0]]} a ${nomes[dias.at(-1)]}` : dias.map((d) => nomes[d]).join(', ');
  return `${quando}${quando ? ', ' : ''}${hhmm(h.inicio)} às ${hhmm(h.fim)}`;
}

function linhaCaixa(p, fila) {
  const u = p.ultima_mensagem;
  let situacao = '';
  if (fila === 'cotacoes') situacao = seloPrazo(p.prazo) || badge('Frete a cotar', 'amber');
  else if (fila === 'excecoes') situacao = (p.estoque_pendente ? badge('Pago · falta estoque', 'red') : '') + (p.conciliacao ? badge('Pagamento a conciliar', 'red') : '');
  else if (fila === 'aguardando_cliente') situacao = p.cotacao?.status === 'publicada' ? badge(`Cotação válida até ${datetime(p.cotacao.valida_ate)}`, 'blue') : seloPagamento(p.pagamento_selo);
  else situacao = statusBadge(p.status) + (p.frete_pendente ? seloPrazo(p.prazo) : seloPagamento(p.pagamento_selo));
  return `<button class="inbox-row${p.prazo?.nivel === 'atrasado' && fila === 'cotacoes' ? ' late' : ''}" data-action="order" data-id="${p.id}">
    <span class="inbox-main"><strong>${esc(p.numero)} · ${esc(p.cliente_nome)}</strong>
      <span class="inbox-flags">${situacao}${p.nao_lidas ? `<span class="badge unread">${icon('message')}${p.nao_lidas}</span>` : ''}${p.tipo === 'personalizado' ? badge('Personalizado', 'purple') : ''}</span>
      ${u ? `<span class="inbox-last">${u.autor_tipo === 'cliente' ? 'Cliente' : 'Equipe'}: ${esc(u.texto)}</span>` : ''}</span>
    <span class="inbox-side"><b>${brl(p.cotacao?.total_centavos ?? p.subtotal_centavos)}${p.frete_pendente ? ' + frete' : ''}</b>
      <small>${plural(p.total_itens, 'item', 'itens')} · ${datetime(p.criado_em)}</small>
      <small>${p.atendente_nome ? `Com ${esc(p.atendente_nome)}` : 'Sem responsável'}</small></span>
  </button>`;
}

async function viewInbox() {
  const d = await api('/api/atendimento/caixa');
  ui.caixa = d;
  const c = d.contagem;
  // Abre na fila com trabalho a fazer: frete primeiro, depois mensagens e exceções.
  if (!ui.caixaFila) ui.caixaFila = c.cotacoes ? 'cotacoes' : c.mensagens ? 'mensagens' : c.excecoes ? 'excecoes' : 'cotacoes';
  const fila = FILAS.find(([id]) => id === ui.caixaFila) || FILAS[0];
  const itens = d.filas[fila[0]] || [];
  const m = d.metricas_30_dias;
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
  return pageHeading('ATENDIMENTO · LOJA ONLINE', 'Caixa de entrada',
    `Cotação de frete em até ${d.atendimento.prazo_horas} h úteis (${esc(horarioTexto(d.atendimento.horario))}). ${d.atendimento.pagamento === 'demonstracao' ? 'Demonstração: o aceite do cliente aprova o pedido na hora, sem pagamento' : `Pagamento ${d.atendimento.pagamento === 'infinitepay' ? 'pela InfinitePay, confirmado automaticamente' : 'combinado na conversa e confirmado pelo Financeiro'}`}.`,
    `<a class="btn soft" href="loja.html" target="_blank" rel="noopener">${icon('link')}Abrir a loja</a>`)
    + `<div class="metrics">
      ${metric('Fretes a cotar', c.cotacoes, c.atrasadas ? `<b>${plural(c.atrasadas, 'fora do prazo', 'fora do prazo')}</b>` : 'Todos dentro do prazo', 'clock')}
      ${metric('Mensagens sem resposta', c.mensagens, 'Conversas dos pedidos, separadas do assistente', 'message')}
      ${metric('Exceções', c.excecoes, 'Pago sem estoque ou pagamento a conciliar', 'alert')}
      ${metric('Tempo até a cotação', m.horas_ate_cotacao == null ? '—' : m.horas_ate_cotacao < 1 ? '< 1 h' : `${String(m.horas_ate_cotacao).replace('.', ',')} h`, `30 dias: ${m.pedidos} enviados · ${pct(m.cotados, m.pedidos)} cotados · ${pct(m.pagos, m.pedidos)} pagos`, 'chart')}
    </div>
    <div class="panel inbox">
      <div class="tabs" role="group" aria-label="Filas de atendimento">
        ${FILAS.map(([id, rotulo]) => `<button class="tab ${id === fila[0] ? 'active' : ''}" data-action="inbox-tab" data-filter="${id}" aria-pressed="${id === fila[0]}">${rotulo}${c[id] ? ` <span class="tab-count">${c[id]}</span>` : ''}</button>`).join('')}
      </div>
      <p class="subtitle inbox-hint">${fila[2]}</p>
      <div class="inbox-list">${itens.map((p) => linhaCaixa(p, fila[0])).join('') || empty('Fila vazia. Bom trabalho.')}</div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Bloco da loja no detalhe do pedido: responsável, cotação, cobrança e conversa
// ---------------------------------------------------------------------------
const COTACAO_STATUS = { publicada: ['Aguardando o cliente', 'blue'], aceita: ['Aceita pelo cliente', 'green'], substituida: ['Substituída', 'gray'], expirada: ['Expirada', 'gray'], recusada: ['Cliente pediu outra', 'amber'] };
const COBRANCA_STATUS = { criada: ['Link enviado', 'blue'], paga: ['Paga', 'green'], cancelada: ['Cancelada', 'gray'], conciliacao: ['Conferir pagamento', 'red'] };
const reais = (c) => (c ? (c / 100).toFixed(2) : '');

function lojaSection(o) {
  if (o.origem !== 'loja' || !o.loja || isSupplier() || isClient()) return '';
  const atende = can('pedidos:criar');
  const cot = o.loja.cotacoes[0];
  const subtotal = o.itens.reduce((s, i) => s + i.subtotal_centavos, 0);
  const podeCotar = atende && ['novo', 'analise', 'orcamento', 'aguardando_pagamento'].includes(o.status) && !['pago', 'parcial'].includes(o.pagamento_selo);
  const cobranca = o.loja.cobrancas[0];
  const meu = o.atendente_id === state.user.id;
  // O detalhe traz só a data-limite; o nível (no prazo, perto, atrasado) é calculado aqui como na listagem.
  const min = o.frete_pendente && o.cotacao_prazo_em ? Math.round((new Date(o.cotacao_prazo_em) - Date.now()) / 60000) : null;
  const prazo = min === null ? null : { minutos: min, nivel: min < 0 ? 'atrasado' : min <= 60 ? 'perto' : 'ok' };
  return `<div class="modal-section store-section">
    <h3>Loja online</h3>
    <div class="actions store-flags">
      ${o.frete_pendente ? (seloPrazo(prazo) || badge('Frete a cotar', 'amber')) : ''}
      ${cot ? badge(`Cotação rev. ${cot.revisao}: ${COTACAO_STATUS[cot.status]?.[0] || cot.status}`, COTACAO_STATUS[cot.status]?.[1] || 'gray') : ''}
      ${seloPagamento(o.pagamento_selo)}
      ${o.estoque_pendente ? badge('Pago · falta estoque para separar', 'red') : ''}
      ${cobranca ? badge(`Cobrança: ${COBRANCA_STATUS[cobranca.status]?.[0] || cobranca.status}`, COBRANCA_STATUS[cobranca.status]?.[1] || 'gray') : ''}
    </div>
    <p class="subtitle store-owner">${o.loja.atendente_nome ? `Responsável: <strong>${esc(o.loja.atendente_nome)}</strong>` : 'Sem responsável pelo atendimento.'}
      ${atende && !meu ? `<button class="text-link" data-action="assumir" data-id="${o.id}">Assumir atendimento ${icon('arrow')}</button>` : ''}</p>
    ${o.estoque_pendente ? '<div class="note red">O cliente já pagou, mas o estoque não cobriu a reserva. Reponha o lote e avance para a separação, ou combine a troca pela conversa.</div>' : ''}
    ${cobranca?.status === 'conciliacao' ? `<div class="note red">Chegou um pagamento que não bate com a cobrança (valor ou cotação antiga). O Financeiro precisa conferir antes de liberar.${cobranca.erro ? ` Detalhe: ${esc(cobranca.erro)}` : ''}</div>` : ''}
    ${cot ? `<div class="table-wrap"><table><thead><tr><th>Rev.</th><th>Frete</th><th>Total</th><th>Entrega</th><th>Validade</th><th>Situação</th></tr></thead><tbody>
      ${o.loja.cotacoes.map((q) => `<tr><td>${q.revisao}</td><td>${brl(q.frete_centavos)}${q.desconto_centavos ? `<span class="cell-muted">desc. −${brl(q.desconto_centavos)}</span>` : ''}${q.adicional_centavos ? `<span class="cell-muted">pers. +${brl(q.adicional_centavos)}</span>` : ''}</td><td>${brl(q.total_centavos)}</td>
        <td class="wrap">${esc(q.modalidade)}${q.prazo_entrega_dias != null ? ` · ${plural(q.prazo_entrega_dias, 'dia', 'dias')}` : ''}</td><td>${datetime(q.valida_ate)}</td><td>${badge(...(COTACAO_STATUS[q.status] || [q.status, 'gray']))}</td></tr>`).join('')}
      </tbody></table></div>` : ''}
    ${podeCotar ? `<form id="freight-form" class="inline-form freight-form" data-id="${o.id}" data-subtotal="${subtotal}" novalidate>
      <label>Frete (R$)<input name="frete" type="number" step="0.01" min="0" required inputmode="decimal" value="${cot ? reais(cot.frete_centavos) || '0.00' : ''}"></label>
      <label>Modalidade<input name="modalidade" required maxlength="80" list="freight-modes" placeholder="Correios Sedex" value="${esc(cot?.modalidade || '')}"></label>
      <label>Entrega em (dias)<input name="prazo" type="number" min="0" max="90" step="1" inputmode="numeric" value="${cot?.prazo_entrega_dias ?? ''}"></label>
      <label>Desconto (R$)<input name="desconto" type="number" step="0.01" min="0" inputmode="decimal" value="${cot ? reais(cot.desconto_centavos) : ''}"></label>
      ${o.tipo === 'personalizado' ? `<label>Personalização (R$)<input name="adicional" type="number" step="0.01" min="0" inputmode="decimal" value="${cot ? reais(cot.adicional_centavos) : ''}"></label>` : ''}
      <label>Validade (horas)<input name="validade" type="number" min="1" max="360" step="1" inputmode="numeric" placeholder="Padrão"></label>
      <label class="wide">Recado ao cliente junto da cotação<input name="observacao" maxlength="1000" placeholder="Ex.: segue com gelo reciclável; itens sob encomenda saem na sexta."></label>
      <datalist id="freight-modes"><option value="Correios PAC"><option value="Correios Sedex"><option value="Transportadora"><option value="Entrega própria"><option value="Retirada na loja"></datalist>
      <div class="wide freight-total" aria-live="polite">Produtos ${brl(subtotal)} + frete = <strong id="freight-total">—</strong></div>
      <div class="form-error wide" role="alert"></div>
      <div class="wide actions"><button class="btn primary small" type="submit">${icon('receipt')}${cot ? 'Enviar nova cotação' : 'Enviar cotação ao cliente'}</button>
        <span class="micro">O cliente recebe o aviso, confere o total e aceita antes de o pedido seguir. Uma nova cotação substitui a anterior.</span></div>
    </form>` : ''}
    <div class="order-chat" id="order-chat" data-id="${o.id}"><p class="subtitle">Carregando a conversa…</p></div>
  </div>`;
}

function atualizarTotalCotacao(form) {
  const el = form.querySelector('#freight-total');
  if (!el) return;
  const n = (nome) => (form[nome] ? Math.round(Number(String(form[nome].value || 0).replace(',', '.')) * 100) : 0);
  const [frete, desconto, adicional] = [n('frete'), n('desconto'), n('adicional')];
  if (form.frete.value === '' || [frete, desconto, adicional].some((v) => !Number.isFinite(v))) { el.textContent = '—'; return; }
  if (frete < 0 || desconto < 0 || adicional < 0) { el.textContent = 'valores não podem ser negativos'; return; }
  el.textContent = brl(Number(form.dataset.subtotal) + frete + adicional - desconto);
}

function conversaEquipeHtml(d) {
  const msgs = d.mensagens.map((m) => `<li class="chat-msg ${m.interna ? 'interna' : m.autor_tipo}">
    ${m.autor_tipo === 'sistema' ? '' : `<span class="chat-author">${m.interna ? 'Nota interna · ' : ''}${esc(m.autor_nome || (m.autor_tipo === 'cliente' ? 'Cliente' : 'Equipe'))}</span>`}
    <p>${esc(m.texto)}</p><time>${datetime(m.criado_em)}</time></li>`).join('');
  return `<h4>${icon('message')}Conversa com o cliente</h4>
    <ol class="chat-list" id="order-chat-list">${msgs || '<li class="chat-msg sistema"><p>Nenhuma mensagem ainda.</p></li>'}</ol>
    ${d.pode_responder ? `<form id="order-chat-form" data-id="${d.pedido_id}" novalidate>
      <label class="screen-reader" for="order-chat-text">Mensagem</label>
      <textarea id="order-chat-text" name="texto" rows="2" maxlength="2000" required placeholder="Responder ao cliente…"></textarea>
      <div class="order-chat-actions">
        <label class="check"><input type="checkbox" name="interna"> Nota interna (o cliente não vê)</label>
        <button class="btn primary small" type="submit">Enviar</button>
      </div>
      <div class="form-error" role="alert"></div>
    </form>` : '<p class="micro">Somente o atendimento responde ao cliente.</p>'}`;
}

function pintarConversa(d, rascunho = '') {
  const box = $('#order-chat');
  if (!box || Number(box.dataset.id) !== Number(d.pedido_id)) return;
  box.innerHTML = conversaEquipeHtml(d);
  const lista = $('#order-chat-list');
  if (lista) lista.scrollTop = lista.scrollHeight;
  if (rascunho && $('#order-chat-text')) $('#order-chat-text').value = rascunho;
}

async function carregarConversa(id) {
  const box = $('#order-chat');
  if (!box) return;
  try {
    pintarConversa(await api(`/api/pedidos/${id}/mensagens`));
  } catch (err) {
    box.innerHTML = `<p class="subtitle">${esc(err.message)}</p>`;
  }
}
