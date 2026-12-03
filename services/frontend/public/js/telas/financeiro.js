/* Financeiro. */
'use strict';

// ---------------------------------------------------------------------------
// Financeiro
// ---------------------------------------------------------------------------
const SEV = { critico: ['Exige ação', 'red', 'alert'], atencao: ['Atenção', 'amber', 'clock'], info: ['Informativo', 'gray', 'chart'], ok: ['Em dia', 'green', 'check'] };
const verInsights = () => !isClient() && can('financeiro:ver') && can('chat');

function indicadorHtml(ind) {
  const valor = ind.formato === 'pct' ? `${ind.valor}%` : ind.formato === 'numero' ? Number(ind.valor).toLocaleString('pt-BR') : brl(ind.valor);
  const delta = ind.variacao_pct == null ? '' : `<span class="delta ${ind.variacao_pct > 0 ? 'up' : ind.variacao_pct < 0 ? 'down' : 'flat'}">${ind.variacao_pct > 0 ? '▲' : ind.variacao_pct < 0 ? '▼' : '='} ${Math.abs(ind.variacao_pct)}% em 30 dias</span>`;
  return `<div class="insight-kpi"><span>${esc(ind.rotulo)}</span><strong class="money">${valor}</strong>${delta}${ind.extra ? `<small>${esc(ind.extra)}</small>` : ''}</div>`;
}

function insightCard(a) {
  const [rotulo, tom, ico] = SEV[a.severidade] || SEV.info;
  const links = a.links.map((l) => `<button class="chip" data-action="${l.tipo === 'conta' ? 'conta' : 'client'}" data-id="${l.id}">${esc(l.rotulo)}</button>`).join('');
  return `<article class="insight-card" data-sev="${a.severidade}">
    <header><span class="insight-sev ${tom}">${icon(ico)}${rotulo}</span><h3>${esc(a.titulo)}</h3></header>
    ${indicadorHtml(a.indicador)}
    <p>${esc(a.detalhe)}</p>
    ${a.proposta ? `<p class="insight-next"><b>Próximo passo</b>${esc(a.proposta)}</p>` : ''}
    ${links ? `<div class="chip-row">${links}</div>` : ''}
    <button class="text-link" data-action="ask-assistant" data-text="${esc(a.pergunta)}">${icon('message')}${esc(a.pergunta)}</button>
  </article>`;
}

function insightsHtml(d) {
  if (!d) return `<div class="panel-head"><div><h2>Revisão assistida</h2><p class="subtitle">O assistente está lendo a carteira…</p></div></div>
    <div class="insight-grid">${'<div class="insight-card"><div class="sk sk-line short"></div><div class="sk sk-value"></div><div class="sk sk-line"></div><div class="sk sk-line"></div></div>'.repeat(4)}</div>`;
  if (d.erro) return `<div class="panel-head"><div><h2>Revisão assistida</h2><p class="subtitle">${esc(d.erro)}</p></div><button class="btn soft small" data-action="insights-refresh">${icon('refresh')}Tentar de novo</button></div>`;
  const g = d.resumo.guardrail;
  const origem = d.resumo.llm ? badge('Resumo do Gemini, conferido', 'green') : badge(d.modo === 'gemini' ? 'Resumo pelas regras (texto do modelo descartado)' : 'Resumo pelas regras', 'gray');
  return `<div class="panel-head"><div><h2>Revisão assistida</h2><p class="subtitle">Achados calculados agora sobre a carteira de ${date(d.referencia)} · ${datetime(d.gerado_em)}${d.cache ? ' (em cache)' : ''}</p></div>
      <div class="actions">${origem}${g.status === 'ajustado' ? badge(`Guardrail: ${g.motivos.join(', ')}`, 'amber') : ''}<button class="btn soft small" data-action="insights-refresh">${icon('refresh')}Atualizar</button></div></div>
    <div class="insight-summary">${icon('spark')}<p>${esc(d.resumo.texto)}</p></div>
    <div class="insight-grid">${d.achados.map(insightCard).join('')}</div>
    <div class="insight-questions"><span class="micro">Outras perguntas para o assistente:</span><div class="chip-row">${d.perguntas.filter((q) => !d.achados.some((a) => a.pergunta === q)).map((q) => `<button class="chip" data-action="ask-assistant" data-text="${esc(q)}">${esc(q)}</button>`).join('')}</div></div>`;
}

async function carregarInsights(atualizar = false) {
  const el = $('#insights-panel');
  if (!el) return;
  if (!atualizar && ui.insights && Date.now() - ui.insights.em < 5 * 60 * 1000) { el.innerHTML = insightsHtml(ui.insights.d); return; }
  if (atualizar) el.innerHTML = insightsHtml(null);
  try {
    const d = await api(`/api/assistente/insights${atualizar ? '?atualizar=true' : ''}`);
    ui.insights = { em: Date.now(), d };
  } catch (err) {
    ui.insights = null;
    if ($('#insights-panel')) $('#insights-panel').innerHTML = insightsHtml({ erro: `Revisão indisponível: ${err.message}` });
    return;
  }
  if ($('#insights-panel')) $('#insights-panel').innerHTML = insightsHtml(ui.insights.d);
}

async function viewFinance() {
  const [resumo, contas] = await Promise.all([api('/api/financeiro/resumo'), api('/api/financeiro/contas-receber')]);
  const f = ui.financeFiltro;
  const rows = contas.filter((c) => (f === 'abertas' ? c.saldo_centavos > 0 : f === 'vencidas' ? c.status_financeiro === 'vencida' : f === 'quitadas' ? c.status_financeiro === 'quitada' : true));
  const b2b = isClient();
  const receber = can('financeiro:receber');
  const clientesComSaldo = new Set(contas.filter((c) => c.saldo_centavos > 0).map((c) => c.cliente_id)).size;
  return pageHeading(b2b ? 'MINHAS FATURAS & PRAZO (B2B)' : 'FINANCEIRO & CRÉDITO',
    b2b ? `Pagamentos de ${esc(state.user.nome)}` : 'Contas a receber e vendas a prazo (fiado)',
    b2b ? 'Consulte suas faturas em aberto e as quitações registradas pela Encantos da Serra.' : 'Pagamentos à vista, fiado comercial B2B, quitações parciais e estornos com motivo.')
    + (b2b ? segregated(`<strong>Extrato financeiro B2B isolado:</strong> exibindo somente as faturas de <strong>${esc(state.user.nome)}</strong>.`) : '')
    + (verInsights() ? `<section class="panel insights" id="insights-panel" aria-live="polite">${insightsHtml(ui.insights?.d || null)}</section>` : '')
    + `<div class="metrics">
      ${metric(b2b ? 'Meu saldo a liquidar' : 'Total a receber', brl(resumo.a_receber_centavos), plural(contas.filter((c) => c.saldo_centavos > 0).length, 'conta com saldo em aberto', 'contas com saldo em aberto'), 'wallet')}
      ${metric(b2b ? 'Faturas em atraso' : 'Em atraso', brl(resumo.vencido_centavos), plural(resumo.contas_vencidas, 'conta vencida', 'contas vencidas'), 'alert')}
      ${metric(b2b ? 'Total já quitado' : 'Recebimentos liquidados', brl(resumo.recebido_centavos), 'Pagamentos válidos (sem estornos)', 'check')}
      ${metric(b2b ? 'Vence em 7 dias' : 'Clientes com saldo', b2b ? brl(resumo.previsto_7_dias_centavos) : clientesComSaldo, b2b ? 'Programe o próximo pagamento' : `Previsto em 7 dias: ${brl(resumo.previsto_7_dias_centavos)}`, 'users')}
    </div>
    ${!b2b ? `<section class="panel"><div class="panel-head"><div><h2>Envelhecimento da carteira (aging)</h2><p class="subtitle">Saldo por faixa de atraso e previsão de entrada</p></div>${icon('chart')}</div>
      <div class="table-wrap"><table><thead><tr><th>Previsto 7 dias</th><th>Previsto 30 dias</th><th>Atraso 1–30</th><th>Atraso 31–60</th><th>Atraso 60+</th></tr></thead>
      <tbody><tr><td>${brl(resumo.previsto_7_dias_centavos)}</td><td>${brl(resumo.previsto_30_dias_centavos)}</td><td><strong class="balance-open">${brl(resumo.atraso_1_30_centavos)}</strong></td><td>${brl(resumo.atraso_31_60_centavos)}</td><td>${brl(resumo.atraso_60_mais_centavos)}</td></tr></tbody></table></div></section>` : ''}
    <div class="toolbar">
      <div class="tabs" role="group" aria-label="Filtrar contas">${[['abertas', 'Em aberto'], ['vencidas', 'Vencidas'], ['quitadas', 'Quitadas'], ['todas', 'Todas as contas']].map(([v, t]) => `<button class="tab ${f === v ? 'active' : ''}" data-action="finance-filter" data-filter="${v}" aria-pressed="${f === v}">${t}</button>`).join('')}</div>
      <span class="micro">Data de referência: ${date(todayISO())}</span>
    </div>
    <section class="panel"><div class="table-wrap"><table>
      <thead><tr><th>Pedido</th>${b2b ? '' : '<th>Cliente</th>'}<th>Condição</th><th>Valor da venda</th><th>Vencimento</th><th>Já recebido</th><th>Saldo aberto</th><th>Situação</th><th>Ações</th></tr></thead>
      <tbody>${rows.map((c) => `<tr>
        <td><button class="text-link" data-action="order" data-id="${c.pedido_id}"><strong>${esc(c.pedido_numero)}</strong></button></td>
        ${b2b ? '' : `<td>${esc(c.cliente_nome)}</td>`}
        <td>${c.condicao_pagamento === 'prazo' ? 'A prazo' : 'À vista'}</td>
        <td>${brl(c.valor_centavos)}</td>
        <td>${date(c.vencimento_em)}${c.dias_atraso > 0 && c.saldo_centavos > 0 ? `<span class="cell-muted">${plural(c.dias_atraso, 'dia de atraso', 'dias de atraso')}</span>` : ''}</td>
        <td>${brl(c.recebido_centavos)}</td>
        <td><strong class="${c.saldo_centavos > 0 ? 'balance-open' : 'balance-paid'}">${brl(c.saldo_centavos)}</strong></td>
        <td>${finBadge(c.status_financeiro)}</td>
        <td class="row-actions"><button class="btn soft small" data-action="conta" data-id="${c.id}">${c.saldo_centavos > 0 && receber ? 'Registrar recebimento' : 'Ver pagamentos'}</button>
          <a class="btn small" href="#/fatura?id=${c.id}" title="Segunda via para imprimir ou salvar em PDF">${icon('receipt')}2ª via</a></td>
      </tr>`).join('') || `<tr><td colspan="9">${empty('Nenhuma fatura encontrada neste filtro.')}</td></tr>`}</tbody>
    </table></div></section>`;
}

async function paymentModal(id) {
  const c = await guard(() => api(`/api/financeiro/contas-receber/${id}`));
  if (!c) return;
  const receber = can('financeiro:receber') && c.saldo_centavos > 0;
  openModal(modalHead('RECEBIMENTOS & QUITAÇÕES', esc(c.cliente_nome))
    + `<p class="subtitle">Pedido ${esc(c.pedido_numero)} · vencimento acordado: ${date(c.vencimento_em)} · ${finBadge(c.status_financeiro)}</p>
    <div class="form-total"><span>Saldo em aberto (de ${brl(c.valor_centavos)})</span><strong>${brl(c.saldo_centavos)}</strong></div>
    ${receber ? `<form id="payment-form" data-conta="${c.id}" novalidate>
      <div class="form-grid">
        <label>Valor recebido agora (R$)<input name="valor" type="number" min="0.01" max="${c.saldo_centavos / 100}" step="0.01" value="${c.saldo_centavos / 100}" required inputmode="decimal"></label>
        <label>Meio de pagamento<select name="meio"><option value="pix">Pix com comprovante</option><option value="dinheiro">Dinheiro</option><option value="cartao">Cartão de débito/crédito</option><option value="transferencia">Transferência bancária</option><option value="boleto">Boleto</option></select></label>
        <label class="wide">Referência (ID Pix, NSU, comprovante)<input name="referencia" maxlength="120"></label>
      </div>
      <input type="hidden" name="chave_idempotencia" value="${uuid()}">
      <div class="form-error" role="alert"></div>
      <div class="modal-footer"><button class="btn primary" type="submit">Registrar recebimento</button></div>
    </form>` : c.saldo_centavos > 0 ? `<div class="note">${isClient() ? 'Os pagamentos são registrados pela equipe financeira da Encantos da Serra após a confirmação.' : 'Recebimentos são registrados pelo perfil Gestão Financeira.'}</div>` : ''}
    <div class="modal-section"><h3>Histórico de pagamentos</h3>
      ${c.pagamentos?.length ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Meio</th><th>Valor</th><th></th></tr></thead><tbody>
        ${c.pagamentos.map((p) => `<tr class="${p.estornado_em ? 'payment-reversed' : ''}"><td>${datetime(p.recebido_em)}${p.referencia ? `<span class="cell-muted">${esc(p.referencia)}</span>` : ''}</td><td>${badge(meioNome(p.meio), p.meio === 'demonstracao' ? 'gray' : 'green')}</td><td><strong>${brl(p.valor_centavos)}</strong></td>
          <td>${p.estornado_em ? `<span class="badge red" title="${esc(p.motivo_estorno)}">Estornado</span>` : can('financeiro:estornar') ? `<button class="text-link" data-action="reverse" data-id="${p.id}" data-conta="${c.id}">Estornar</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>` : empty('Nenhum pagamento registrado até o momento.')}
    </div>
    <div class="modal-footer"><a class="btn soft" href="#/fatura?id=${c.id}">${icon('receipt')}Segunda via</a><button class="text-link" data-action="order" data-id="${c.pedido_id}">Abrir pedido ${esc(c.pedido_numero)} ${icon('arrow')}</button></div>`);
}

function reverseModal(id, conta) {
  openModal(modalHead('ESTORNO DE PAGAMENTO', 'Estornar recebimento')
    + `<form id="reverse-form" data-id="${id}" data-conta="${conta}" novalidate>
      <label>Motivo do estorno<textarea name="motivo" required maxlength="300" placeholder="Ex.: Pix devolvido pelo banco"></textarea></label>
      <div class="note amber">O valor volta para o saldo da conta. O pagamento original permanece no histórico, marcado como estornado.</div>
      <div class="form-error" role="alert"></div>
      <div class="modal-footer"><button class="btn" type="button" data-action="conta" data-id="${conta}">Voltar</button><button class="btn danger" type="submit">Confirmar estorno</button></div>
    </form>`);
}
