/* Relatórios: prévia em tabela, CSV pela API e PDF pela impressão do navegador. */
'use strict';

const isoDia = (d) => d.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
function periodoPreset(nome) {
  const hoje = todayISO();
  const [y, m] = hoje.split('-').map(Number);
  if (nome === 'mes') return [`${hoje.slice(0, 8)}01`, hoje];
  if (nome === 'mes-passado') return [isoDia(new Date(y, m - 2, 1, 12)), isoDia(new Date(y, m - 1, 0, 12))];
  if (nome === '30d') return [isoDia(new Date(Date.parse(`${hoje}T12:00:00`) - 29 * 86400000)), hoje];
  if (nome === 'ano') return [`${y}-01-01`, hoje];
  return [ui.relatorio.ini, ui.relatorio.fim];
}
const PRESETS = [['mes', 'Este mês'], ['mes-passado', 'Mês passado'], ['30d', 'Últimos 30 dias'], ['ano', 'Este ano']];

function celula(v, tipo) {
  if (v === null || v === undefined || v === '') return '<span class="cell-muted">—</span>';
  if (tipo === 'moeda') return brl(v);
  if (tipo === 'qtd') return qtdNum(v);
  if (tipo === 'pct') return `${(Number(v) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
  if (tipo === 'decimal' || tipo === 'inteiro') return Number(v).toLocaleString('pt-BR');
  if (tipo === 'data') return date(v);
  return esc(v);
}
const numerica = (tipo) => ['moeda', 'qtd', 'pct', 'decimal', 'inteiro'].includes(tipo);

async function viewReports() {
  if (!ui.relatorio) { const [ini, fim] = periodoPreset('mes'); ui.relatorio = { tipo: null, ini, fim, preset: 'mes' }; }
  const r = ui.relatorio;
  const lista = await api('/api/relatorios');
  const heading = pageHeading(isClient() ? 'PORTAL B2B · HISTÓRICO' : 'RELATÓRIOS GERENCIAIS', isClient() ? 'Minhas compras e faturas.' : 'Relatórios para exportar.',
    isClient() ? 'Compras entregues por produto e faturas em aberto da sua empresa.' : 'Prévia na tela, CSV para planilhas (separado por ponto e vírgula, com acentos) e PDF pela impressão do navegador.');
  if (!lista.length) return heading + empty('Nenhum relatório disponível para este perfil.');
  if (!lista.some((x) => x.id === r.tipo)) r.tipo = lista[0].id;
  const def = lista.find((x) => x.id === r.tipo);
  const qs = new URLSearchParams(def.usa_periodo ? { ini: r.ini, fim: r.fim } : {});
  const d = await api(`/api/relatorios/${r.tipo}?${qs}`);
  const nomeArquivo = `encantos_${r.tipo}_${def.usa_periodo ? `${r.ini}_${r.fim}` : todayISO()}.csv`;
  const temTotais = Object.keys(d.totais || {}).length > 0;
  const periodoTxt = d.periodo ? `${date(d.periodo.ini)} a ${date(d.periodo.fim)}` : `posição em ${date(todayISO())}`;

  return heading + `
    <div class="report-picker no-print" role="tablist" aria-label="Escolher relatório">${lista.map((x) => `<button class="report-card${x.id === r.tipo ? ' active' : ''}" role="tab" aria-selected="${x.id === r.tipo}" data-action="report-tipo" data-id="${x.id}">
      <strong>${esc(x.titulo)}</strong><span>${esc(x.descricao)}</span></button>`).join('')}</div>
    <section class="panel report">
      <div class="report-controls no-print">
        ${def.usa_periodo ? `<form id="report-form" class="report-period" novalidate>
          <div class="chip-row">${PRESETS.map(([id, t]) => `<button type="button" class="chip${r.preset === id ? ' active' : ''}" data-action="report-preset" data-filter="${id}" aria-pressed="${r.preset === id}">${t}</button>`).join('')}</div>
          <label>De<input type="date" name="ini" value="${r.ini}" max="${todayISO()}" required></label>
          <label>Até<input type="date" name="fim" value="${r.fim}" max="${todayISO()}" required></label>
          <button class="btn soft small" type="submit">${icon('refresh')}Atualizar</button>
        </form>` : `<p class="micro">Este relatório mostra a posição de hoje e não usa período.</p>`}
        <div class="actions">
          <button class="btn soft" data-action="export" data-path="/api/relatorios/${r.tipo}?${qs}${qs.toString() ? '&' : ''}formato=csv" data-nome="${nomeArquivo}" ${d.linhas.length ? '' : 'disabled'}>${icon('download')}Baixar CSV</button>
          <button class="btn primary" data-action="print" ${d.linhas.length ? '' : 'disabled'}>${icon('printer')}Imprimir ou salvar PDF</button>
        </div>
      </div>
      <header class="print-head">${officialLogo('print-logo')}<div><span class="eyebrow">ENCANTOS DA SERRA · ${esc(isClient() ? state.user.nome : 'RELATÓRIO GERENCIAL')}</span>
        <h2>${esc(d.titulo)}</h2><p class="subtitle">${periodoTxt} · gerado em ${datetime(d.gerado_em)} por ${esc(state.user.nome)}</p></div></header>
      <p class="subtitle report-desc">${esc(d.descricao)} ${plural(d.linhas.length, 'linha', 'linhas')} · ${periodoTxt}.</p>
      ${d.linhas.length ? `<div class="table-wrap"><table class="report-table">
        <thead><tr>${d.colunas.map((c) => `<th${numerica(c.tipo) ? ' class="num"' : ''}>${esc(c.rotulo)}</th>`).join('')}</tr></thead>
        <tbody>${d.linhas.map((l) => `<tr>${d.colunas.map((c) => `<td${numerica(c.tipo) ? ' class="num"' : ''}>${celula(l[c.id], c.tipo)}</td>`).join('')}</tr>`).join('')}</tbody>
        ${temTotais ? `<tfoot><tr>${d.colunas.map((c, i) => `<td${numerica(c.tipo) ? ' class="num"' : ''}>${i === 0 ? '<strong>Total</strong>' : d.totais[c.id] !== undefined ? `<strong>${celula(d.totais[c.id], c.tipo)}</strong>` : ''}</td>`).join('')}</tr></tfoot>` : ''}
      </table></div>` : empty(def.usa_periodo ? 'Nenhum dado no período escolhido. Experimente ampliar as datas.' : 'Nada em aberto no momento.')}
    </section>`;
}

/** Segunda via: documento de cobrança (sem valor fiscal) com itens, pagamentos e como pagar. */
async function viewInvoice() {
  const id = new URLSearchParams(location.hash.split('?')[1] || '').get('id');
  if (!id) return empty('Fatura não informada.');
  const f = await api(`/api/financeiro/contas-receber/${encodeURIComponent(id)}/fatura`);
  const { emitente: e, conta: c, pedido: p, itens, cliente: cl } = f;
  const end = cl.endereco;
  const subtotal = itens.reduce((s, i) => s + i.subtotal_centavos, 0);
  const pago = c.saldo_centavos === 0;
  return `<div class="invoice-actions no-print">
      <a class="btn" href="#/financeiro">${icon('arrow')}Voltar às faturas</a>
      <button class="btn primary" data-action="print">${icon('printer')}Imprimir ou salvar PDF</button>
    </div>
    <article class="invoice panel" aria-label="Segunda via da fatura ${esc(p.numero)}">
      <header class="invoice-head">
        <div class="invoice-brand">${officialLogo('print-logo')}<div><strong>${esc(e.nome)}</strong><span>${esc(e.subtitulo)}</span><span>${esc(e.telefone)} · ${esc(e.email)}</span></div></div>
        <div class="invoice-id"><span class="eyebrow">SEGUNDA VIA DE FATURA</span><h1>${esc(p.numero)}</h1>${finBadge(c.status_financeiro)}</div>
      </header>
      <div class="invoice-grid">
        <div><span class="field-label">Cliente</span><strong>${esc(cl.nome)}</strong>
          ${cl.documento ? `<span>${esc(cl.documento)}</span>` : ''}
          ${end ? `<span>${esc(end.logradouro)}${end.numero ? `, ${esc(end.numero)}` : ''}${end.complemento ? ` · ${esc(end.complemento)}` : ''}</span><span>${esc(end.bairro || '')}${end.bairro ? ' · ' : ''}${esc(end.cidade)}/${esc(end.uf)} · CEP ${esc(end.cep)}</span>` : ''}</div>
        <div><span class="field-label">Pedido</span><span>Feito em ${date(p.criado_em)}</span><span>${p.concluido_em ? `Entregue em ${date(p.concluido_em)}` : `Entrega prevista em ${date(p.entrega_prevista_em)}`}</span>${p.tabela_nome_snapshot ? `<span>Tabela ${esc(p.tabela_nome_snapshot)}</span>` : ''}</div>
        <div class="invoice-due"><span class="field-label">Vencimento</span><strong>${date(c.vencimento_em)}</strong><span>Emitida em ${date(c.emitida_em)}</span>${c.dias_atraso > 0 && !pago ? `<span class="balance-open">${plural(c.dias_atraso, 'dia de atraso', 'dias de atraso')}</span>` : ''}</div>
      </div>
      <div class="table-wrap"><table class="report-table">
        <thead><tr><th>Item</th><th class="num">Quantidade</th><th class="num">Preço unitário</th><th class="num">Desconto</th><th class="num">Subtotal</th></tr></thead>
        <tbody>${itens.map((i) => `<tr><td>${esc(i.nome)}</td><td class="num">${qtd(i.quantidade_milesimos, i.unidade)}</td><td class="num">${brl(i.preco_unitario_centavos)}</td><td class="num">${i.desconto_centavos ? brl(i.desconto_centavos) : '—'}</td><td class="num">${brl(i.subtotal_centavos)}</td></tr>`).join('')}</tbody>
      </table></div>
      <dl class="invoice-totals">
        <div><dt>Itens</dt><dd>${brl(subtotal)}</dd></div>
        ${p.personalizacao_centavos ? `<div><dt>Personalização</dt><dd>${brl(p.personalizacao_centavos)}</dd></div>` : ''}
        ${p.frete_centavos ? `<div><dt>Frete</dt><dd>${brl(p.frete_centavos)}</dd></div>` : ''}
        ${p.desconto_centavos ? `<div><dt>Desconto</dt><dd>− ${brl(p.desconto_centavos)}</dd></div>` : ''}
        <div class="strong"><dt>Valor da fatura</dt><dd>${brl(c.valor_centavos)}</dd></div>
        ${c.pagamentos.map((pg) => `<div><dt>Pago em ${date(pg.recebido_em)} · ${esc(MEIOS[pg.meio] || pg.meio)}</dt><dd>− ${brl(pg.valor_centavos)}</dd></div>`).join('')}
        <div class="due"><dt>${pago ? 'Fatura quitada' : 'Saldo a pagar'}</dt><dd>${brl(c.saldo_centavos)}</dd></div>
      </dl>
      ${pago ? '' : `<section class="invoice-pay"><h3>Como pagar</h3>
        <p>Pague por Pix ou transferência e envie o comprovante para o financeiro da ${esc(e.nome)}: WhatsApp ${esc(e.whatsapp)} ou ${esc(e.email)}. Informe o número ${esc(p.numero)} na mensagem. A baixa é feita pela equipe após a confirmação.</p></section>`}
      <footer class="invoice-foot">Documento de cobrança sem valor fiscal · emitido em ${datetime(new Date().toISOString())} · ${esc(e.site)}</footer>
    </article>`;
}
