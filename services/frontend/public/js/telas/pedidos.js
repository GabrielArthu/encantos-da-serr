/* Pedidos: quadro, detalhe e novo pedido em carrinho. */
'use strict';

// ---------------------------------------------------------------------------
// Pedidos: quadro, cartão, detalhe
// ---------------------------------------------------------------------------
/** Etapas para onde o perfil pode arrastar o pedido; regras de pagamento e reserva continuam sendo checadas pela API. */
function dropTargets(o) {
  if (!isInternal()) return [];
  return (TRANSITIONS[o.status] || []).filter((s) => s !== 'cancelado' && canMove(s)
    && (s !== 'orcamento' || o.tipo === 'personalizado')
    && !(s === 'aguardando_pagamento' && o.origem === 'loja') // na loja, o aceite do cliente é que leva o pedido ao Acerto
    && !(s === 'aguardando_pagamento' && o.tipo === 'personalizado' && o.orcamento_status !== 'aprovado'));
}

function ticket(o) {
  const itens = o.itens || [];
  const drag = o.status !== 'cancelado' && dropTargets(o).length > 0;
  return `
  <div class="ticket${drag ? ' draggable' : ''}" role="button" tabindex="0" data-action="order" data-id="${o.id}" data-status="${o.status}"${drag ? ` draggable="true" title="Arraste para: ${esc(dropTargets(o).map((s) => STAGE_SHORT[s]).join(' ou '))}"` : ''}>
    <div class="ticket-top"><span class="ticket-id">${drag ? `<span class="grip">${icon('grip')}</span>` : ''}${esc(o.numero)}</span><span class="ticket-channel">${esc(o.canal_nome)}</span></div>
    <h3>${isSupplier() ? 'Pedido com o seu produto' : esc(o.cliente_nome)}</h3>
    ${isSupplier() ? '' : badge(o.cliente_tipo === 'B2B' ? 'Comercial B2B' : 'Consumidor varejo', o.cliente_tipo === 'B2B' ? 'amber' : 'gray')}
    ${o.tem_reserva ? '<span class="badge reserve">🔒 Lote reservado</span>' : ''}
    ${isSupplier() ? '' : o.pagamento_selo ? seloPagamento(o.pagamento_selo) : o.financeiro ? finBadge(o.financeiro.status) : ''}
    ${selosLoja(o)}
    ${o.tipo === 'personalizado' && !isSupplier() ? `<p class="ticket-custom">✧ Cesta / personalizado${o.orcamento_status === 'aprovado' ? ' · orçamento aprovado' : o.orcamento_status === 'enviado' ? ' · orçamento enviado' : ' · aguardando orçamento'}</p>` : ''}
    <p class="summary">${itens.slice(0, 2).map((i) => `${qtdNum(i.quantidade_milesimos)}× ${esc(i.nome)}`).join('<br>')}${itens.length > 2 ? `<br>+ ${plural(itens.length - 2, 'produto', 'produtos')}` : ''}</p>
    <div class="ticket-footer"><span>${short(o.entrega_prevista_em)}${o.condicao_pagamento === 'prazo' && !isSupplier() ? ' · a prazo' : ''}</span><strong>${o.total_centavos == null ? plural(itens.length, 'item', 'itens') : brl(o.total_centavos) + (o.frete_pendente ? ' + frete' : '')}</strong></div>
  </div>`;
}

function boardColumns(custom) {
  let list = ui.pedidos.filter((o) => o.status !== 'cancelado');
  if (ui.pedidoFiltro === 'b2b') list = list.filter((o) => o.cliente_tipo === 'B2B');
  if (ui.pedidoFiltro === 'whatsapp') list = list.filter((o) => o.canal_nome === 'WhatsApp');
  if (ui.pedidoFiltro === 'prazo') list = list.filter((o) => o.condicao_pagamento === 'prazo');
  if (ui.pedidoFiltro === 'loja') list = list.filter((o) => o.origem === 'loja');
  if (ui.pedidoBusca) {
    const q = fold(ui.pedidoBusca);
    list = list.filter((o) => fold(`${isSupplier() ? '' : o.cliente_nome} ${o.numero}`).includes(q));
  }
  const stages = custom ? STAGES : STAGES.filter((s) => s !== 'orcamento' || list.some((o) => o.status === 'orcamento'));
  const html = stages.map((s) => {
    const inStage = list.filter((o) => o.status === s);
    return `<section class="column" data-stage="${s}" aria-label="${STAGE_SHORT[s]}: ${plural(inStage.length, 'pedido', 'pedidos')}">
      <div class="column-head"><i class="totem-icon"></i><span>${STAGE_TITLES[s]}</span><small>${inStage.length}</small></div>
      ${inStage.map(ticket).join('') || empty('Nenhum pedido neste marco da rota.')}
    </section>`;
  }).join('');
  return { html, count: stages.length };
}

async function viewBoard(custom = false) {
  ui.pedidos = await api(`/api/pedidos${custom ? '?tipo=personalizado' : ''}`);
  const cancelados = ui.pedidos.filter((o) => o.status === 'cancelado');
  let notice = '';
  if (isClient()) notice = segregated(`<strong>Visão segregada B2B:</strong> acompanhando somente os pedidos de <strong>${esc(state.user.nome)}</strong>. Pedidos de outros estabelecimentos ficam ocultos.`);
  if (isSupplier()) notice = segregated('<strong>Visão segregada do produtor:</strong> exibindo somente pedidos que contêm os seus produtos. Clientes, outros itens e valores ficam protegidos.');
  const tabs = isInternal() ? `<div class="tabs" role="group" aria-label="Filtros de pedidos">
    ${[['todos', custom ? 'Personalizados' : 'Todos os pedidos'], ['loja', 'Loja online'], ['b2b', 'Empórios e pousadas (B2B)'], ['whatsapp', 'Canal WhatsApp'], ['prazo', 'A prazo (fiado)']].map(([f, t]) => `<button class="tab ${ui.pedidoFiltro === f ? 'active' : ''}" data-action="order-filter" data-filter="${f}" aria-pressed="${ui.pedidoFiltro === f}">${t}</button>`).join('')}
  </div>` : '<div></div>';
  const cols = boardColumns(custom);
  return pageHeading('CENTRAL DE PEDIDOS · CAMINHO DA SERRA',
    custom ? 'Curadoria de cestas & personalizados' : isClient() ? 'Meus pedidos na Estrada Real' : 'Trilha de atendimento Estrada Real',
    custom ? 'Orçamento com revisões, evidência de aprovação do cliente e só então a cobrança.' : 'Do Marco Zero até a entrega. Pagamento e entrega seguem ciclos independentes.',
    can('pedidos:criar') ? (isInternal() ? button('Compartilhar formulário', 'share-form', 'share', '') : '') + button('Novo pedido', 'new-order', 'plus', 'terracota') : '')
    + notice
    + `<div class="toolbar">${tabs}
      <label class="search">${icon('search')}<span class="screen-reader">Buscar pedido ou cliente</span><input id="order-search" type="search" placeholder="Buscar pedido${isSupplier() ? '' : ' ou cliente'}" value="${esc(ui.pedidoBusca)}" autocomplete="off"></label>
    </div>
    <p class="board-hint">${isInternal() ? `${icon('grip')} Arraste um cartão para a próxima etapa: só as colunas permitidas ao seu perfil ficam destacadas. ` : ''}Role o quadro para o lado para ver todas as etapas.</p>
    <div class="board stages-8" id="board" data-custom="${custom}" tabindex="0" aria-label="Quadro de pedidos por etapa" style="grid-template-columns:repeat(${cols.count}, minmax(232px, 1fr))">${cols.html}</div>
    ${cancelados.length ? `<details class="cancelled-list panel" style="padding:14px 18px"><summary>Cancelados (${cancelados.length})</summary><div class="ticket-grid">${cancelados.map(ticket).join('')}</div></details>` : ''}
    ${isInternal() ? `<div class="note">${icon('compass')} <strong>Garantia de origem e reserva:</strong> ao entrar em <em>Na Tulha (Separação)</em> o sistema reserva os lotes FEFO com validade acima de 7 dias. A baixa definitiva ocorre uma única vez, na confirmação da entrega. Pedidos à vista só vão para a separação quitados; a prazo, após a análise de crédito.</div>` : ''}`;
}

function orderStepper(o) {
  if (o.status === 'cancelado') return `<div class="note red">Pedido cancelado${o.motivo_cancelamento ? `: ${esc(o.motivo_cancelamento)}` : ''}. As reservas de lote foram liberadas.</div>`;
  const steps = STAGES.filter((s) => s !== 'orcamento' || o.tipo === 'personalizado');
  const idx = steps.indexOf(o.status);
  return `<ol class="stepper" aria-label="Etapas do pedido">${steps.map((s, i) => `<li data-stage="${s}" class="${i < idx ? 'done' : i === idx ? 'current' : ''}"${i === idx ? ' aria-current="step"' : ''}><span class="step-dot">${i < idx ? icon('check') : i + 1}</span><span class="step-label">${STAGE_SHORT[s]}</span></li>`).join('')}</ol>`;
}

async function orderDetail(id) {
  const o = await guard(() => api(`/api/pedidos/${id}`));
  if (!o) return;
  const fin = o.financeiro;
  const pers = o.personalizado;
  const ultimoOrc = pers?.orcamentos?.at(-1);
  const etapas = (o.proximas_etapas || []).filter((s) => s !== 'cancelado' && s !== 'orcamento' && canMove(s))
    .filter((s) => !(s === 'aguardando_pagamento' && o.tipo === 'personalizado' && o.status === 'analise'))
    .filter((s) => !(s === 'aguardando_pagamento' && o.origem === 'loja'));
  const proximas = (o.proximas_etapas || []).filter((s) => s !== 'cancelado' && s !== 'orcamento');
  const podeCancelar = (o.proximas_etapas || []).includes('cancelado') && canMove('cancelado');
  const pagamento = o.condicao_pagamento === 'prazo' ? `A prazo · vencimento em ${date(o.vencimento_em)}` : `À vista${o.meio_pagamento_previsto ? ` · ${MEIOS[o.meio_pagamento_previsto]}` : ''}`;
  const mostraValores = o.total_centavos !== undefined && o.total_centavos !== null;

  let actions = '';
  if (podeCancelar) actions += `<button class="btn danger" data-action="cancel-order" data-id="${o.id}">Cancelar pedido</button>`;
  if (o.status === 'separacao' && canMove('pronto') && can('estoque:movimentar')) actions += `<a class="btn terracota" href="#/separacao?pedido=${o.id}">${icon('check')}Separação guiada</a>`;
  actions += etapas.map((s) => `<button class="btn primary" data-action="advance" data-id="${o.id}" data-status="${s}">${s === 'entregue' ? 'Confirmar entrega e dar baixa final' : `Avançar para: ${STATUS[s][0]}`} ${icon('arrow')}</button>`).join('');
  if (o.status === 'entregue' && o.cliente_tipo === 'B2B' && can('pedidos:criar')) actions += `<button class="btn terracota" data-action="reorder" data-id="${o.id}">Solicitar recompra</button>`;

  let responsibility = '';
  if (isInternal() && !etapas.length && proximas.length) {
    const donos = [...new Set(proximas.flatMap((s) => TRANSITION_ROLES[s] || []))].map(perfilNome).join(' ou ');
    const motivo = o.origem === 'loja' && ['novo', 'analise', 'orcamento'].includes(o.status)
      ? (o.loja?.cotacoes[0]?.status === 'publicada' ? 'O próximo passo é do cliente: aceitar a cotação em Meus pedidos. O pedido segue para o Acerto sozinho.' : 'O próximo passo é enviar a cotação de frete. O pedido vai para o Acerto quando o cliente aceitar.')
      : o.tipo === 'personalizado' && o.status === 'analise' ? 'O próximo passo é enviar o orçamento ao cliente.' : `A próxima etapa é responsabilidade de <strong>${esc(donos)}</strong>.`;
    responsibility = `<div class="note">${motivo} O perfil ${esc(state.user.perfil_nome)} acompanha o pedido sem alterar a etapa.</div>`;
  }

  openModal(modalHead(esc(o.numero), isSupplier() ? 'Pedido com o seu produto' : esc(o.cliente_nome))
    + orderStepper(o)
    + `<div class="actions">${statusBadge(o.status)}${badge(o.canal_nome, 'gray')}
      ${o.alocacoes?.some((x) => x.status === 'reservada') ? '<span class="badge reserve">🔒 Lote reservado</span>' : ''}
      ${o.tipo === 'personalizado' ? badge('Cesta personalizada', 'purple') : ''}
      ${o.pagamento_selo ? seloPagamento(o.pagamento_selo) : fin ? finBadge(fin.status_financeiro) : ''}
      ${o.pedido_origem_numero ? badge(`Recompra de ${o.pedido_origem_numero}`, 'blue') : ''}</div>
    <div class="modal-section details-grid">
      <div><span class="field-label">Previsão de entrega</span><div class="field-value">${date(o.entrega_prevista_em)}</div></div>
      ${isSupplier() ? '' : `<div><span class="field-label">Condição acordada</span><div class="field-value">${pagamento}</div></div>
      <div><span class="field-label">Contato</span><div class="field-value">${esc(o.cliente_telefone || o.cliente_email || '—')} · ${esc(o.cliente_tipo)}</div></div>
      <div><span class="field-label">Entrada</span><div class="field-value">${datetime(o.criado_em)}${o.tabela_nome_snapshot ? ` · ${esc(o.tabela_nome_snapshot)}` : ''}</div></div>
      <div class="wide"><span class="field-label">Orientações do cliente</span><div class="field-value">${esc(o.observacoes || 'Sem observações adicionais.')}</div></div>`}
    </div>
    ${pers && !isSupplier() ? `<div class="note"><strong>Detalhes da personalização:</strong><br>${esc(pers.descricao)}${pers.ocasiao ? ` · ${esc(pers.ocasiao)}` : ''}${pers.texto_cartao ? `<br>Cartão: “${esc(pers.texto_cartao)}”` : ''}<br>
      ${ultimoOrc?.status === 'aprovado' ? `✓ Orçamento aprovado (rev. ${ultimoOrc.revisao}) · evidência: ${esc(ultimoOrc.evidencia_aprovacao)}` : ultimoOrc ? `Revisão ${ultimoOrc.revisao} ${ultimoOrc.status} · ${brl(ultimoOrc.valor_centavos)} · válida até ${date(ultimoOrc.valido_ate)}` : '⚠️ Aguardando o envio do orçamento.'}</div>
      ${pers.orcamentos.length > 1 ? `<div class="table-wrap"><table><thead><tr><th>Rev.</th><th>Valor</th><th>Inclui</th><th>Situação</th></tr></thead><tbody>${pers.orcamentos.map((x) => `<tr><td>${x.revisao}</td><td>${brl(x.valor_centavos)}</td><td class="wrap">${esc(x.detalhes)}</td><td>${badge(x.status, x.status === 'aprovado' ? 'green' : x.status === 'enviado' ? 'amber' : 'gray')}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${can('personalizados:gerir') && ['analise', 'orcamento'].includes(o.status) ? `
        <form id="quote-form" class="inline-form" data-id="${o.id}" novalidate>
          <label>Valor da personalização (R$)<input name="valor" type="number" step="0.01" min="0" required inputmode="decimal"></label>
          <label style="grid-column: span 2">O que inclui<input name="detalhes" required maxlength="500" placeholder="Cesta de palha, laço, cartão manuscrito..."></label>
          <div class="form-error wide" role="alert"></div>
          <div class="wide actions">
            <button class="btn soft small" type="submit">${icon('receipt')}${ultimoOrc ? 'Enviar nova revisão' : 'Enviar orçamento'}</button>
            ${ultimoOrc?.status === 'enviado' ? `<button type="button" class="btn primary small" data-action="approve-quote" data-id="${o.id}" data-rev="${ultimoOrc.revisao}">Registrar aprovação do cliente</button>
            <button type="button" class="btn danger small" data-action="refuse-quote" data-id="${o.id}" data-rev="${ultimoOrc.revisao}">Cliente recusou</button>` : ''}
          </div>
        </form>` : ''}` : ''}
    ${lojaSection(o)}
    <div class="modal-section">
      <h3>${isSupplier() ? 'Seu produto neste pedido' : 'Iguarias solicitadas'}</h3>
      <div class="table-wrap"><table>
        <thead><tr><th>Produto</th><th>Qtd.</th>${mostraValores ? '<th>Unit.</th><th>Subtotal</th>' : ''}</tr></thead>
        <tbody>${o.itens.map((i) => `<tr><td class="wrap"><div class="customer-cell">${productThumb(i.produto_id, i.nome_snapshot)}<div><strong>${esc(i.nome_snapshot)}</strong>${i.refrigerado ? '<span class="cell-muted">❄ Refrigerado</span>' : ''}</div></div></td><td>${qtd(i.quantidade_milesimos, i.unidade_snapshot)}</td>${mostraValores ? `<td>${brl(i.preco_unitario_centavos)}</td><td>${brl(i.subtotal_centavos)}</td>` : ''}</tr>`).join('')}</tbody>
      </table></div>
      ${mostraValores ? `${o.frete_centavos || o.personalizacao_centavos || o.desconto_centavos ? `<p class="subtitle" style="text-align:right;margin-top:10px">${o.frete_centavos ? `Frete ${brl(o.frete_centavos)} · ` : ''}${o.personalizacao_centavos ? `Personalização ${brl(o.personalizacao_centavos)} · ` : ''}${o.desconto_centavos ? `Desconto −${brl(o.desconto_centavos)}` : ''}</p>` : ''}
        <div class="form-total"><span>${o.frete_pendente ? 'Produtos (frete a cotar)' : o.loja?.cotacoes[0]?.status === 'publicada' ? 'Produtos (frete entra no aceite do cliente)' : 'Total do pedido'}</span><strong>${brl(o.total_centavos)}</strong></div>` : '<p class="subtitle">Outros itens, valores e dados do cliente ficam ocultos para o produtor.</p>'}
    </div>
    ${fin ? `<div class="modal-section"><h3>Financeiro</h3>
      <div class="details-grid">
        <div><span class="field-label">Valor · vencimento</span><div class="field-value">${brl(fin.valor_centavos)} · ${date(fin.vencimento_em)}</div></div>
        <div><span class="field-label">Recebido · saldo</span><div class="field-value">${brl(fin.recebido_centavos)} · <strong class="${fin.saldo_centavos ? 'balance-open' : 'balance-paid'}">${brl(fin.saldo_centavos)}</strong></div></div>
      </div>
      <button class="btn soft small" data-action="conta" data-id="${fin.id}">${icon('wallet')}${fin.saldo_centavos > 0 && can('financeiro:receber') ? 'Registrar recebimento' : 'Ver pagamentos'}</button></div>` : ''}
    ${isClient() ? '' : `<div class="modal-section"><h3>Separação técnica & conservação</h3>
      ${o.alocacoes?.length ? o.alocacoes.map((x) => `<div class="note"><strong>${qtdNum(x.quantidade_milesimos)}× ${esc(x.nome_snapshot)} · lote ${esc(x.codigo)}</strong> ${badge(x.status === 'baixada' ? 'Baixado' : x.status === 'reservada' ? 'Reservado' : 'Liberado', x.status === 'baixada' ? 'gray' : x.status === 'reservada' ? 'amber' : 'blue')}<br>
        Local: ${esc(x.localizacao)} · ${x.validade_em ? `Validade: ${date(x.validade_em)}` : 'Validade indeterminada'}</div>`).join('')
        : isInternal() && ['novo', 'analise', 'orcamento', 'aguardando_pagamento'].includes(o.status) ? `<div id="fefo-guide"><button class="btn soft small" data-action="fefo" data-id="${o.id}">${icon('box')}Prever guia de separação FEFO</button></div>` : '<p class="subtitle">Sem alocação de lote registrada.</p>'}
    </div>`}
    ${o.historico?.length && !isSupplier() ? `<div class="modal-section"><h3>Histórico</h3><div class="activity" style="padding:0">${o.historico.map((h) => `<div class="activity-item"><i class="activity-point"></i><div><p>${esc(STATUS[h.status_novo]?.[0] || h.status_novo)}</p><small>${datetime(h.alterado_em)}${h.comentario ? ` · ${esc(h.comentario)}` : ''}${h.usuario_nome ? ` · ${esc(h.usuario_nome)}` : ''}</small></div></div>`).join('')}</div></div>` : ''}
    ${responsibility}
    ${actions ? `<div class="modal-footer">${actions}</div>` : ''}`);
  if (o.origem === 'loja' && $('#order-chat')) {
    const f = $('#freight-form');
    if (f) atualizarTotalCotacao(f);
    carregarConversa(o.id);
  }
}

async function fefoGuide(id) {
  const s = await guard(() => api(`/api/pedidos/${id}/sugestao-separacao`));
  if (!s) return;
  $('#fefo-guide').innerHTML = s.sugestao.map((i) => `<div class="note${i.erro ? ' red' : ''}"><strong>${esc(i.produto)}</strong>${i.refrigerado ? ' · ❄ refrigerado' : ''}<br>
    ${i.erro ? esc(i.erro) : i.lotes.map((l) => `Lote ${esc(l.codigo)} · ${qtdNum(l.quantidade_milesimos)} · ${l.dias_para_vencer === null ? 'validade indeterminada' : `vence em ${l.dias_para_vencer} dias`}${l.alerta_vencimento ? ' ⚠️' : ''}`).join('<br>')}
    ${i.instrucao_embalagem ? `<br><span class="micro">${esc(i.instrucao_embalagem)}</span>` : ''}</div>`).join('');
}

function cancelModal(id) {
  openModal(modalHead('CANCELAMENTO', 'Cancelar pedido')
    + `<form id="cancel-form" data-id="${id}" novalidate>
      <label>Motivo do cancelamento<textarea name="motivo" required maxlength="500" placeholder="Ex.: cliente desistiu pelo WhatsApp"></textarea></label>
      <div class="note amber">As reservas de lote são liberadas e a conta a receber é cancelada. Pedidos com pagamento registrado precisam de estorno antes.</div>
      <div class="form-error" role="alert"></div>
      <div class="modal-footer"><button class="btn" type="button" data-action="order" data-id="${id}">Voltar</button><button class="btn danger" type="submit">Confirmar cancelamento</button></div>
    </form>`);
}

function approveModal(id, rev) {
  openModal(modalHead('ORÇAMENTO PERSONALIZADO', `Aprovar revisão ${esc(rev)}`)
    + `<form id="approve-form" data-id="${id}" data-rev="${esc(rev)}" novalidate>
      <label>Evidência do aceite do cliente<input name="evidencia" required maxlength="300" placeholder="Ex.: aceite no WhatsApp em 02/12 às 10h32"></label>
      <div class="note">A aprovação só vale dentro da validade do orçamento. O valor entra como personalização no total do pedido.</div>
      <div class="form-error" role="alert"></div>
      <div class="modal-footer"><button class="btn" type="button" data-action="order" data-id="${id}">Voltar</button><button class="btn primary" type="submit">Registrar aprovação</button></div>
    </form>`);
}

// Novo pedido (equipe interna e cliente B2B)
function productOptions(selected, withPrice = true) {
  const groups = {};
  for (const p of state.produtos) (groups[p.categoria?.nome || 'Outros'] ??= []).push(p);
  return Object.keys(groups).sort((a, b) => a.localeCompare(b, 'pt-BR')).map((cat) => `<optgroup label="${esc(cat)}">
    ${groups[cat].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map((p) => `<option value="${p.id}" ${p.id === Number(selected) ? 'selected' : ''}>${esc(p.nome)}${withPrice ? ` · ${brl(p.preco_centavos)}` : ''}</option>`).join('')}
  </optgroup>`).join('');
}
const itemRow = (selected) => `<div class="form-item">
  <label>Iguaria<select name="produto_id">${productOptions(selected)}</select></label>
  <label>Qtd.<input name="quantidade" type="number" min="0.001" max="9999" step="0.001" value="1" required inputmode="decimal"></label>
  <button type="button" class="icon-button" data-action="remove-item" aria-label="Remover produto">${icon('close')}</button>
</div>`;

function updateItemsTotal(form) {
  const total = [...form.querySelectorAll('.form-item')].reduce((n, row) => n + (produto(row.querySelector('select').value)?.preco_centavos || 0) * (Number(row.querySelector('input').value) || 0), 0);
  const el = form.querySelector('[data-total]');
  if (el) el.textContent = brl(total);
  const custom = (form.querySelector('[name=kind]') || form.querySelector('[name=tipo]'))?.value === 'personalizado';
  form.querySelectorAll('[data-custom-field]').forEach((f) => { f.hidden = !custom; });
  const prazo = ['prazo'].includes(form.querySelector('[name=condicao_pagamento], [name=meio_pagamento]')?.value);
  form.querySelectorAll('[data-due-field]').forEach((f) => { f.hidden = !prazo; });
}

// Novo pedido em formato de carrinho: preços, total e crédito vêm de /api/pedidos/simular (nada é gravado até confirmar).
const cents = (v) => Math.round(Number(String(v || 0).replace(',', '.')) * 100);
const cartLines = () => Object.entries(ui.cart?.itens || {}).map(([id, q]) => ({ p: produto(id), q: Number(q) })).filter((l) => l.p && l.q > 0);
const simItem = (pid) => ui.cart?.sim?.itens.find((i) => i.produto_id === Number(pid));
const qtyStep = (p) => (p.unidade === 'kg' ? 0.5 : 1);

/** itens: { produto_id: quantidade } para abrir o carrinho já montado (ex.: repetir um pedido anterior). */
async function newOrderModal(produtoId, itens) {
  const clientes = isInternal() ? await guard(() => api('/api/clientes')) : [];
  if (!clientes) return;
  ui.cart = {
    step: 1, clientes, cliente_id: clientes[0]?.id || null, itens: {}, busca: '', categoria: 'todos',
    tipo: 'padrao', canal_id: state.canais[0]?.id, condicao: 'avista', vencimento_em: '', meio: 'pix', entrega: '',
    frete: '', desconto: '', observacoes: '', pers: { descricao: '', ocasiao: '', cartao: '' }, sim: null, erro: '', chave: uuid(),
  };
  if (produtoId) ui.cart.itens[produtoId] = 1;
  if (itens) Object.entries(itens).forEach(([pid, q]) => { if (produto(pid) && q > 0) ui.cart.itens[pid] = q; });
  const chips = [['todos', 'Todas'], ...state.categorias.map((c) => [String(c.id), c.nome])];
  openModal(modalHead('NOVO PEDIDO', isClient() ? `Pedido de ${esc(state.user.nome)}` : 'Montar pedido no Marco Zero')
    + `<div class="cart-layout" id="cart-layout" data-step="1">
      <section class="cart-catalog" aria-label="Escolher iguarias">
        <label class="search">${icon('search')}<span class="screen-reader">Buscar iguaria</span><input id="cart-search" type="search" placeholder="Buscar iguaria, categoria ou SKU" autocomplete="off"></label>
        <div class="chip-row cart-chips">${chips.map(([id, nome]) => `<button class="chip${id === 'todos' ? ' active' : ''}" data-action="cart-cat" data-filter="${id}" aria-pressed="${id === 'todos'}">${esc(nome)}</button>`).join('')}</div>
        <div class="cart-grid" id="cart-grid"></div>
      </section>
      <aside class="cart-side" id="cart-side" aria-label="Carrinho"></aside>
    </div>`, 'cart');
  renderCartGrid();
  renderCartSide();
  simulateCart(0);
}

const qtyStepper = (p, q) => `<div class="qty-stepper" role="group" aria-label="Quantidade de ${esc(p.nome)}">
  <button type="button" data-action="cart-dec" data-id="${p.id}" aria-label="Diminuir">${icon('minus')}</button>
  <input type="number" min="0" step="${p.unidade === 'kg' ? '0.1' : '1'}" value="${q}" data-cart-qty="${p.id}" inputmode="decimal" aria-label="Quantidade (${esc(p.unidade)})">
  <button type="button" data-action="cart-inc" data-id="${p.id}" aria-label="Aumentar">${icon('plus')}</button></div>`;

function renderCartGrid() {
  const el = $('#cart-grid');
  if (!el) return;
  const c = ui.cart;
  const q = fold(c.busca);
  const cat = Number(c.categoria);
  const list = state.produtos.filter((p) => (c.categoria === 'todos' || p.categoria?.id === cat || (p.categorias || []).some((x) => x.id === cat))
    && (!q || fold(`${p.nome} ${p.categoria?.nome} ${p.sku}`).includes(q)));
  el.innerHTML = list.map((p) => {
    const n = c.itens[p.id];
    return `<article class="cart-card${n ? ' in-cart' : ''}">
      <button class="cart-card-img" data-action="cart-add" data-id="${p.id}" tabindex="-1" aria-hidden="true">${productImg(p)}</button>
      <div class="cart-card-body">
        <strong>${esc(p.nome)}</strong>
        <span class="cell-muted">${esc(p.apresentacao || p.unidade)}${p.disponivel ? '' : ' · <em class="no-stock">sem estoque liberado</em>'}</span>
        <div class="cart-card-foot"><b>${brl(p.preco_centavos)}</b>${n ? qtyStepper(p, n) : `<button class="btn soft small" data-action="cart-add" data-id="${p.id}" aria-label="Adicionar ${esc(p.nome)}">${icon('plus')}Adicionar</button>`}</div>
      </div>
    </article>`;
  }).join('') || empty('Nenhuma iguaria encontrada.');
}

function cartSteps() {
  const s = ui.cart.step;
  return `<ol class="cart-steps">${['Iguarias', 'Entrega & pagamento', 'Revisão'].map((t, i) => `<li class="${i + 1 < s ? 'done' : i + 1 === s ? 'current' : ''}"${i + 1 === s ? ' aria-current="step"' : ''}><span>${i + 1 < s ? icon('check') : i + 1}</span>${t}</li>`).join('')}</ol>`;
}

function creditBox() {
  const c = ui.cart;
  const sim = c.sim;
  if (!sim) return '';
  const cl = sim.cliente;
  if (c.condicao !== 'prazo') {
    return `<div class="credit-box neutral">${icon('wallet')}<div><strong>Pagamento à vista</strong><p>O pedido vai para a separação só depois de quitado.${cl.fiado_autorizado ? ` ${esc(cl.nome)} tem ${brl(cl.credito_disponivel_centavos)} de crédito para comprar a prazo.` : ''}</p></div></div>`;
  }
  if (!cl.fiado_autorizado) return `<div class="credit-box bad">${icon('alert')}<div><strong>Sem fiado autorizado</strong><p>${esc(cl.nome)} compra somente à vista. Troque a condição para À vista ou peça ao administrador para liberar crédito.</p></div></div>`;
  const limite = Math.max(1, cl.limite_credito_centavos);
  const semVenc = !c.vencimento_em;
  const ok = !semVenc && sim.credito?.aprovado;
  const pctA = Math.min(100, (cl.saldo_aberto_centavos / limite) * 100);
  const pctP = Math.min(100 - pctA, (sim.total_centavos / limite) * 100);
  return `<div class="credit-box ${semVenc ? 'neutral' : ok ? 'good' : 'bad'}">${icon(ok || semVenc ? 'wallet' : 'alert')}<div>
    <strong>${semVenc ? 'Informe o vencimento para analisar o crédito' : ok ? 'Crédito suficiente para este pedido' : 'Crédito insuficiente'}</strong>
    <div class="credit-meter" role="img" aria-label="Em aberto ${brl(cl.saldo_aberto_centavos)}, este pedido ${brl(sim.total_centavos)}, limite ${brl(cl.limite_credito_centavos)}"><i class="used" style="width:${pctA}%"></i><i class="order${!semVenc && !ok ? ' over' : ''}" style="width:${pctP}%"></i></div>
    <p>Em aberto ${brl(cl.saldo_aberto_centavos)} · este pedido ${brl(sim.total_centavos)} · limite ${brl(cl.limite_credito_centavos)}${ok ? ` · sobram ${brl(sim.credito.disponivelAposPedido)}` : ''}</p>
    ${!semVenc && !ok && sim.credito?.motivo ? `<p class="credit-reason">${esc(sim.credito.motivo)}</p>` : ''}</div></div>`;
}

function cartTotals() {
  const sim = ui.cart.sim;
  const local = cartLines().reduce((n, l) => n + Math.round(l.q * l.p.preco_centavos), 0);
  const ajustes = isInternal() && (cents(ui.cart.frete) || cents(ui.cart.desconto));
  return `<div class="cart-totals" id="cart-totals">
    ${sim?.cliente.tabela_nome ? `<div><span>Tabela aplicada</span><span>${esc(sim.cliente.tabela_nome)}</span></div>` : ''}
    <div><span>Subtotal</span><span>${brl(sim ? sim.subtotal_centavos : local)}</span></div>
    ${ajustes ? `<div><span>Frete / desconto</span><span>+${brl(cents(ui.cart.frete))} / −${brl(cents(ui.cart.desconto))}</span></div>` : ''}
    <div class="cart-total"><span>Total</span><strong>${brl(sim ? sim.total_centavos : local)}</strong></div>
  </div>`;
}

function cartLineHtml(l) {
  const si = simItem(l.p.id);
  const unit = si?.preco_unitario_centavos ?? l.p.preco_centavos;
  return `<div class="cart-line">${productThumb(l.p.id, l.p.nome)}
    <div class="cart-line-main"><strong>${esc(l.p.nome)}</strong>
      <span class="cell-muted">${brl(unit)} / ${esc(l.p.unidade)}${si && si.preco_unitario_centavos < si.preco_varejo_centavos ? ` <s>${brl(si.preco_varejo_centavos)}</s>` : ''}</span>
      ${qtyStepper(l.p, l.q)}</div>
    <div class="cart-line-end"><b>${brl(si?.subtotal_centavos ?? Math.round(l.q * unit))}</b><button class="icon-button" data-action="cart-remove" data-id="${l.p.id}" aria-label="Remover ${esc(l.p.nome)}">${icon('close')}</button></div>
  </div>`;
}

const cartField = (label, field, input, cls = '') => `<label class="${cls}">${label}${input.replace('<input', `<input data-cart-field="${field}"`).replace('<select', `<select data-cart-field="${field}"`).replace('<textarea', `<textarea data-cart-field="${field}"`)}</label>`;
const opt = (v, t, cur) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(t)}</option>`;

function renderCartSide() {
  const side = $('#cart-side');
  if (!side) return;
  const c = ui.cart;
  const lines = cartLines();
  $('#cart-layout').dataset.step = c.step;
  const erro = c.erro ? `<div class="note red" role="alert">${esc(c.erro)}</div>` : '';
  let body = '';
  if (c.step === 1) {
    const cl = c.sim?.cliente;
    body = (isInternal() ? `<label class="cart-client">Cliente<select id="cart-cliente">${c.clientes.map((x) => opt(x.id, `${x.nome} (${x.tipo})`, c.cliente_id)).join('')}</select></label>
      ${cl ? `<p class="cart-client-info">${badge(cl.tipo === 'B2B' ? 'Comercial B2B' : 'Varejo', cl.tipo === 'B2B' ? 'amber' : 'gray')} ${esc(cl.tabela_nome || 'Varejo')} · ${cl.fiado_autorizado ? `crédito disponível ${brl(cl.credito_disponivel_centavos)}` : 'compra à vista'}</p>` : ''}` : '')
      + `<div class="cart-lines">${lines.map(cartLineHtml).join('') || `<div class="cart-empty">${icon('cart')}<p>Escolha as iguarias ao lado.<br><span class="micro">O preço final segue a tabela comercial do cliente.</span></p></div>`}</div>`
      + cartTotals() + erro
      + `<div class="cart-actions"><button class="btn" data-action="close">Cancelar</button><button class="btn primary" data-action="cart-step" data-step="2" ${lines.length ? '' : 'disabled'}>Continuar ${icon('arrow')}</button></div>`;
  } else if (c.step === 2) {
    const today = todayISO();
    body = `<div class="form-grid cart-details">
        ${isInternal() ? cartField('Tipo de pedido', 'tipo', `<select>${opt('padrao', 'Iguarias do catálogo', c.tipo)}${opt('personalizado', 'Cesta ou kit personalizado', c.tipo)}</select>`)
          + cartField('Canal de origem', 'canal_id', `<select>${state.canais.map((x) => opt(x.id, x.nome, c.canal_id)).join('')}</select>`) : ''}
        ${cartField('Previsão de entrega', 'entrega', `<input type="date" min="${today}" value="${esc(c.entrega)}">`)}
        ${cartField('Condição', 'condicao', `<select>${opt('avista', 'À vista', c.condicao)}${opt('prazo', 'A prazo (fiado, sob limite)', c.condicao)}</select>`)}
        ${c.condicao === 'prazo' ? cartField('Vencimento', 'vencimento_em', `<input type="date" min="${today}" value="${esc(c.vencimento_em)}">`) : ''}
        ${cartField('Meio previsto', 'meio', `<select>${Object.entries(MEIOS).map(([k, v]) => opt(k, v, c.meio)).join('')}</select>`)}
        ${isInternal() ? cartField('Frete (R$)', 'frete', `<input type="number" step="0.01" min="0" inputmode="decimal" value="${esc(c.frete)}">`) + cartField('Desconto (R$)', 'desconto', `<input type="number" step="0.01" min="0" inputmode="decimal" value="${esc(c.desconto)}">`) : ''}
        ${c.tipo === 'personalizado' ? cartField('Descrição da personalização', 'pers.descricao', `<input maxlength="500" placeholder="Cesta, kit, embalagem térmica, cartão..." value="${esc(c.pers.descricao)}">`, 'wide')
          + cartField('Ocasião', 'pers.ocasiao', `<input maxlength="120" value="${esc(c.pers.ocasiao)}">`) + cartField('Texto do cartão', 'pers.cartao', `<input maxlength="300" value="${esc(c.pers.cartao)}">`) : ''}
        ${cartField('Observações', 'observacoes', `<textarea maxlength="1000" placeholder="Detalhes para a entrega ou instruções especiais">${esc(c.observacoes)}</textarea>`, 'wide')}
      </div>
      <div id="cart-credit">${creditBox()}</div>${cartTotals()}${erro}
      <div class="cart-actions"><button class="btn" data-action="cart-step" data-step="1">Voltar</button><button class="btn primary" data-action="cart-step" data-step="3">Revisar pedido ${icon('arrow')}</button></div>`;
  } else {
    const cl = c.sim?.cliente;
    const bloqueado = c.condicao === 'prazo' && !(c.sim?.credito?.aprovado);
    body = `<dl class="cart-review">
        <div><dt>Cliente</dt><dd>${esc(cl?.nome || state.user.nome)}${cl?.tabela_nome ? ` · ${esc(cl.tabela_nome)}` : ''}</dd></div>
        <div><dt>Iguarias</dt><dd>${lines.map((l) => `${qtdNum(l.q * 1000)} ${esc(l.p.unidade)} × ${esc(l.p.nome)} <b>${brl(simItem(l.p.id)?.subtotal_centavos ?? 0)}</b>`).join('<br>')}</dd></div>
        <div><dt>Entrega</dt><dd>${c.entrega ? date(c.entrega) : 'Em 2 dias (padrão)'}</dd></div>
        <div><dt>Pagamento</dt><dd>${c.condicao === 'prazo' ? `A prazo · vence em ${date(c.vencimento_em)}` : 'À vista'} · ${MEIOS[c.meio]}</dd></div>
        ${c.tipo === 'personalizado' ? `<div><dt>Personalização</dt><dd>${esc(c.pers.descricao)}${c.pers.ocasiao ? ` · ${esc(c.pers.ocasiao)}` : ''}</dd></div>` : ''}
        ${c.observacoes ? `<div><dt>Observações</dt><dd>${esc(c.observacoes)}</dd></div>` : ''}
      </dl>
      <div id="cart-credit">${creditBox()}</div>${cartTotals()}${erro}
      <div class="cart-actions"><button class="btn" data-action="cart-step" data-step="2">Voltar</button><button class="btn primary" data-action="cart-submit" ${bloqueado ? 'disabled title="Crédito insuficiente para venda a prazo"' : ''}>${icon('check')}Criar pedido</button></div>`;
  }
  side.innerHTML = cartSteps() + body;
}

let cartTimer;
function simulateCart(delay = 220) {
  clearTimeout(cartTimer);
  cartTimer = setTimeout(async () => {
    const c = ui.cart;
    if (!c) return;
    const itens = cartLines().map((l) => ({ produto_id: l.p.id, quantidade: l.q }));
    if (!itens.length || (isInternal() && !c.cliente_id)) { c.sim = null; refreshCartLive(); return; }
    const seq = (c.simSeq = (c.simSeq || 0) + 1);
    try {
      const sim = await api('/api/pedidos/simular', { method: 'POST', body: { cliente_id: c.cliente_id, itens, condicao_pagamento: c.condicao, vencimento_em: c.vencimento_em || null, frete_centavos: cents(c.frete), desconto_centavos: cents(c.desconto) } });
      if (ui.cart !== c || seq !== c.simSeq) return;
      c.sim = sim;
      c.erro = '';
    } catch (err) { c.erro = err.message; }
    refreshCartLive();
  }, delay);
}
function refreshCartLive() {
  const c = ui.cart;
  if (!c || !$('#cart-side')) return;
  if (c.step === 2) {
    $('#cart-credit').innerHTML = creditBox();
    $('#cart-totals').outerHTML = cartTotals();
  } else renderCartSide();
}
function setCartQty(pid, q) {
  const p = produto(pid);
  const n = Math.max(0, Math.round(Number(q) * 1000) / 1000);
  if (!p) return;
  if (n > 0) ui.cart.itens[pid] = n; else delete ui.cart.itens[pid];
  renderCartGrid();
  renderCartSide();
  simulateCart();
}
function cartStep(step) {
  const c = ui.cart;
  if (step === 3) {
    if (c.condicao === 'prazo' && !c.vencimento_em) { c.erro = 'Venda a prazo exige a data de vencimento.'; return renderCartSide(); }
    if (c.tipo === 'personalizado' && !c.pers.descricao.trim()) { c.erro = 'Descreva a personalização (cesta, kit, cartão...).'; return renderCartSide(); }
  }
  c.erro = '';
  c.step = step;
  renderCartSide();
  $('#cart-side').scrollTop = 0;
}

function readItems(form) {
  return [...form.querySelectorAll('.form-item')].map((row) => ({ produto_id: Number(row.querySelector('select').value), quantidade: Number(String(row.querySelector('input').value).replace(',', '.')) })).filter((i) => i.quantidade > 0);
}

async function submitCart(btn) {
  const c = ui.cart;
  const interno = isInternal();
  const body = {
    cliente_id: interno ? Number(c.cliente_id) : undefined,
    canal_id: interno ? Number(c.canal_id) : undefined,
    tipo: interno ? c.tipo : 'padrao',
    entrega_prevista_em: c.entrega || null,
    condicao_pagamento: c.condicao,
    vencimento_em: c.condicao === 'prazo' ? c.vencimento_em || null : null,
    meio_pagamento_previsto: c.meio,
    frete_centavos: interno ? cents(c.frete) : 0,
    desconto_centavos: interno ? cents(c.desconto) : 0,
    observacoes: c.observacoes || null,
    chave_idempotencia: c.chave,
    itens: cartLines().map((l) => ({ produto_id: l.p.id, quantidade: l.q })),
    personalizado: interno && c.tipo === 'personalizado' ? { descricao: c.pers.descricao, ocasiao: c.pers.ocasiao, texto_cartao: c.pers.cartao } : null,
  };
  btn.disabled = true;
  try {
    const p = await api('/api/pedidos', { method: 'POST', body });
    ui.cart = null;
    closeModal();
    toast(`Pedido ${p.numero || ''} criado no Marco Zero.`);
    await render();
    orderDetail(p.id);
  } catch (err) {
    c.erro = err.message;
    renderCartSide();
  }
}
