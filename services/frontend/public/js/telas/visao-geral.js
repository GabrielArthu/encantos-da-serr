/* Visão geral por perfil. */
'use strict';

// ---------------------------------------------------------------------------
// Visão geral
// ---------------------------------------------------------------------------
function orderRows(orders) {
  return orders.map((o) => {
    const nome = isSupplier() ? 'Cliente protegido' : o.cliente_nome;
    return `<tr>
      <td><button class="text-link" data-action="order" data-id="${o.id}"><strong>${esc(o.numero)}</strong></button></td>
      <td><div class="customer-cell"><div class="avatar">${isSupplier() ? icon('lock') : esc(initials(nome))}</div><div><strong>${esc(nome)}</strong><span class="cell-muted">${isSupplier() ? 'Dados do cliente ocultos' : esc(o.tipo === 'personalizado' ? 'Personalizado' : 'Pedido do catálogo')}</span></div></div></td>
      <td><span class="ticket-channel">${esc(o.canal_nome)}</span></td>
      <td>${statusBadge(o.status)}</td>
      <td class="money"><strong>${o.total_centavos == null ? '—' : brl(o.total_centavos)}</strong></td>
      <td>${short(o.entrega_prevista_em)}</td>
    </tr>`;
  }).join('');
}

function replenishmentTable(list) {
  if (!list?.length) return empty('Nenhum produto estocado abaixo do mínimo.');
  return `<div class="table-wrap"><table>
    <thead><tr><th>Produto</th><th>Saldo liberado</th><th>Mínimo</th><th>Produtor sugerido</th><th>Sugestão</th></tr></thead>
    <tbody>${list.map((r) => `<tr><td><div class="customer-cell">${productThumb(r.id, r.nome)}<strong class="product-label">${esc(r.nome)}</strong></div></td>
      <td>${qtd(r.liberado_milesimos, r.unidade)}</td><td>${qtd(r.estoque_minimo_milesimos, r.unidade)}</td><td>${esc(r.produtor_sugerido || '—')}</td>
      <td><span class="badge amber">Comprar ${qtd(r.sugestao_compra_milesimos, r.unidade)}</span></td></tr>`).join('')}</tbody>
  </table></div>`;
}

const BANNER_OFF = 'es_banner_off';
function officialBanner() {
  if (localStorage.getItem(BANNER_OFF)) return '';
  return `<section class="official-banner"><button class="banner-close" data-action="dismiss-banner" aria-label="Ocultar a apresentação do empório" title="Ocultar (volta em Sobre a empresa)">${icon('close')}</button>
    <div class="official-banner-brand">${officialLogo()}<div><span class="eyebrow">ENCANTOS DA SERRA</span><h2>Empório delivery</h2><p>Catálogo, fotos e preços do site oficial. Pedidos, lotes e financeiro registrados neste ERP.</p></div></div>
    <div class="actions"><a class="btn" href="#/empresa">Sobre a empresa</a><a class="btn primary" href="#/catalogo">Conhecer o catálogo ${icon('arrow')}</a></div>
  </section>`;
}

const venceTxt = (dias) => (dias < 0 ? `vencida há ${plural(-dias, 'dia', 'dias')}` : dias === 0 ? 'vence hoje' : dias === 1 ? 'vence amanhã' : `vence em ${dias} dias`);

/** Portal B2B: crédito, próximas faturas com segunda via, pedidos para repetir e itens mais comprados. */
function portalB2B(pt) {
  const c = pt.cliente;
  const limite = Math.max(1, c.limite_credito_centavos);
  const usado = Math.min(100, (c.saldo_aberto_centavos / limite) * 100);
  const credito = c.fiado_autorizado
    ? `<div class="credit-box ${c.credito_disponivel_centavos > 0 ? 'good' : 'bad'}">${icon('wallet')}<div><strong>${brl(c.credito_disponivel_centavos)} disponíveis para comprar a prazo</strong>
        <div class="credit-meter" role="img" aria-label="Em aberto ${brl(c.saldo_aberto_centavos)} de um limite de ${brl(c.limite_credito_centavos)}"><i class="used" style="width:${usado}%"></i></div>
        <p>Em aberto ${brl(c.saldo_aberto_centavos)} · limite ${brl(c.limite_credito_centavos)}${c.tabela_nome ? ` · tabela ${esc(c.tabela_nome)}` : ''}</p>
        ${c.vencido_centavos ? `<p class="credit-reason">${brl(c.vencido_centavos)} em fatura vencida. Fale com o financeiro para regularizar.</p>` : ''}</div></div>`
    : `<div class="credit-box neutral">${icon('wallet')}<div><strong>Compras à vista</strong><p>A sua empresa ainda não tem crédito para comprar a prazo. Peça a análise ao atendimento da Encantos da Serra.</p></div></div>`;
  const faturas = pt.faturas.length ? `<ul class="portal-list">${pt.faturas.map((f) => `<li>
      <div><strong>${esc(f.pedido_numero)}</strong><span class="cell-muted">${date(f.vencimento_em)} · ${venceTxt(f.dias)}</span></div>
      <div class="portal-list-end"><strong class="${f.status_financeiro === 'vencida' ? 'balance-open' : ''}">${brl(f.saldo_centavos)}</strong>
        <a class="btn soft small" href="#/fatura?id=${f.id}">${icon('receipt')}2ª via</a></div></li>`).join('')}</ul>`
    : empty('Nenhuma fatura em aberto.');
  const resumoItens = (itens) => itens.slice(0, 2).map((i) => `${qtdNum(i.quantidade_milesimos)} × ${esc(i.nome)}`).join(' · ') + (itens.length > 2 ? ` · +${itens.length - 2}` : '');
  const repetir = pt.pedidos_para_repetir.length ? `<div class="repeat-list">${pt.pedidos_para_repetir.map((o) => `<article class="repeat-card">
      <div class="repeat-thumbs">${o.itens.slice(0, 3).map((i) => productThumb(i.produto_id, i.nome)).join('')}</div>
      <div class="repeat-body"><strong>${esc(o.numero)}</strong><span class="cell-muted">${o.concluido_em ? `Entregue em ${date(o.concluido_em)}` : 'Entregue'} · ${brl(o.total_centavos)}</span><p>${resumoItens(o.itens)}</p></div>
      <div class="repeat-actions"><button class="btn primary small" data-action="repeat-order" data-id="${o.id}">${icon('repeat')}Repetir no carrinho</button>
        <button class="text-link" data-action="order" data-id="${o.id}">Ver pedido</button></div></article>`).join('')}</div>`
    : empty('Quando um pedido for entregue, ele aparece aqui para repetir com um clique.');
  const frequentes = pt.mais_comprados.filter((i) => produto(i.produto_id));
  return `<div class="portal-grid">
      <section class="panel"><div class="panel-head"><div><h2>Crédito e faturas</h2><p class="subtitle">Limite para comprar a prazo e próximos vencimentos</p></div><a class="text-link" href="#/financeiro">Todas as faturas ${icon('arrow')}</a></div>
        ${credito}${faturas}</section>
      <section class="panel"><div class="panel-head"><div><h2>Comprar de novo</h2><p class="subtitle">Abre o carrinho com os mesmos itens e os preços de hoje; ajuste antes de confirmar</p></div>${icon('repeat')}</div>${repetir}</section>
    </div>
    ${frequentes.length ? `<section class="panel"><div class="panel-head"><div><h2>Os mais pedidos pela sua empresa</h2><p class="subtitle">Adicione direto ao carrinho</p></div></div>
      <div class="frequent-row">${frequentes.map((i) => `<button class="frequent-chip" data-action="new-order-product" data-id="${i.produto_id}">${productThumb(i.produto_id, i.nome)}<span><strong>${esc(produto(i.produto_id).nome)}</strong><small>em ${plural(i.pedidos, 'pedido', 'pedidos')} · preço da sua tabela no carrinho</small></span>${icon('plus')}</button>`).join('')}</div></section>` : ''}`;
}

async function viewDashboard() {
  const [d, a] = await Promise.all([api('/api/dashboard'), state.alertsP]);
  const extras = {};
  await Promise.all([
    can('estoque:ver') ? api('/api/estoque/lotes').then((l) => { extras.lotes = l; }) : null,
    can('clientes:ver') && perfil() === 'atendimento' ? api('/api/clientes').then((c) => { extras.clientes = c; }) : null,
    can('produtores:ver') && perfil() === 'operacoes' ? api('/api/produtores').then((p) => { extras.produtores = p; }) : null,
    perfil() === 'operacoes' ? api('/api/pedidos?status=separacao').then((p) => { extras.separacao = p; }) : null,
    isClient() ? api('/api/portal/resumo').then((r) => { extras.portal = r; ui.portal = r; }) : null,
  ].map((p) => p && p.catch(() => null)));
  const t = d.tendencias;
  const tr = (k, label, fmt) => (t ? { serie: t.serie.map((s) => s[k === 'pedidos' ? 'pedidos' : `${k}_centavos`] || 0), atual: t.comparativo_30d[`${k}_atual`], anterior: t.comparativo_30d[`${k}_anterior`], label, fmt } : null);
  const nPed = (n) => plural(n, 'pedido', 'pedidos');
  const porStatus = Object.fromEntries(d.pedidos_por_status.map((s) => [s.status, s]));
  const count = (...ss) => ss.reduce((n, s) => n + (porStatus[s]?.total_pedidos || 0), 0);
  const sum = (...ss) => ss.reduce((n, s) => n + (porStatus[s]?.total_centavos || 0), 0);
  const fin = d.financeiro;
  const lotes = extras.lotes || [];
  const pecas = lotes.reduce((n, l) => n + l.saldo_milesimos, 0);
  const reservadas = lotes.reduce((n, l) => n + l.reservado_milesimos, 0);
  const atencao = a.blocked.length + a.attention.length;
  let banner = '';
  let metrics = '';
  const p = perfil();

  if (p === 'cliente_b2b') {
    banner = `<div class="portal-welcome-card"><div class="portal-welcome-head"><h2>Área do parceiro comercial B2B · ${esc(state.user.nome)}</h2>${badge('Portal B2B', 'green')}</div>
      <p>Você acompanha os pedidos da sua empresa, o catálogo com a sua tabela comercial e as faturas com vencimento acordado. Dados de fornecedores, estoques internos e outros clientes ficam resguardados.</p></div>`;
    const cl = extras.portal?.cliente;
    metrics = [metric('Meus pedidos ativos', d.pedidos_ativos, `${plural(count('novo'), 'pedido', 'pedidos')} no Marco Zero aguardando confirmação`, 'board'),
      metric('Total já entregue', brl(sum('entregue')), plural(count('entregue'), 'pedido concluído', 'pedidos concluídos'), 'chart', tr('faturado', 'Entregue', brl)),
      metric('Minhas faturas a pagar', brl(fin?.total_a_receber_centavos), `<b>${plural(fin?.contas_vencidas || 0, 'fatura vencida', 'faturas vencidas')}</b>`, 'wallet'),
      metric('Crédito disponível', cl ? (cl.fiado_autorizado ? brl(cl.credito_disponivel_centavos) : 'À vista') : '—', cl?.fiado_autorizado ? `de ${brl(cl.limite_credito_centavos)} para comprar a prazo` : 'Sem crédito a prazo liberado', 'leaf')].join('');
  } else if (p === 'produtor') {
    banner = `<div class="portal-welcome-card"><div class="portal-welcome-head"><h2>Extranet do produtor · ${esc(state.user.nome)}</h2>${badge('Produtor fictício', 'amber')}</div>
      <p>Visão restrita aos lotes e pedidos com os seus produtos. Estoque de outros produtores, clientes, valores de venda e o financeiro do empório ficam inacessíveis.</p></div>`
      + segregated(`<strong>Privacidade e segregação de dados ativas:</strong> ${plural(lotes.length, 'lote seu', 'lotes seus')} no empório. A API filtra pelo seu cadastro de produtor.`);
    metrics = [metric('Remessas em andamento', d.pedidos_ativos, 'Pedidos com o seu produto', 'board'),
      metric('Minhas peças no empório', qtdNum(pecas), 'Saldo físico dos seus lotes', 'box'),
      metric('Alocadas em pedidos', qtdNum(reservadas), 'Reservadas na separação (FEFO)', 'lock'),
      metric('Lotes em atenção', atencao, `${plural(a.blocked.length, 'lote', 'lotes')} no limite de 7 dias`, 'alert')].join('');
  } else if (p === 'operacoes') {
    const rep = a.reposicao || [];
    metrics = [metric('Pedidos em separação', count('separacao', 'pronto', 'transito'), 'Separação, porteira e estrada', 'board'),
      metric('Peças no almoxarifado', qtdNum(pecas), `${qtdNum(reservadas)} reservadas para pedidos (FEFO)`, 'box'),
      metric('Abaixo do mínimo', rep.length, rep.length ? rep.slice(0, 3).map((r) => esc(r.nome)).join(', ') + (rep.length > 3 ? '…' : '') : 'Nenhum produto abaixo do mínimo', 'chart'),
      metric('Atenção ao vencimento', atencao, `${plural(a.blocked.length, 'lote', 'lotes')} com até 7 dias de validade`, 'alert')].join('');
  } else if (p === 'atendimento') {
    const clientes = extras.clientes || [];
    metrics = [metric('Pedidos em andamento', d.pedidos_ativos, `${plural(count('novo'), 'pedido', 'pedidos')} no Marco Zero aguardando contato`, 'board', tr('pedidos', 'Pedidos criados', nPed)),
      metric('Orçamentos pendentes', a.pendingCustom.length, 'Personalizados sem aprovação', 'spark'),
      metric('Prontos para entrega', count('pronto'), 'Aguardando a expedição', 'check'),
      metric('Clientes na carteira', clientes.length, plural(clientes.filter((c) => c.tipo === 'B2B').length, 'cliente comercial (B2B)', 'clientes comerciais (B2B)'), 'users')].join('');
  } else if (p === 'financeiro') {
    metrics = [metric('A receber (fiado/prazo)', brl(fin.total_a_receber_centavos), 'Saldo de todas as contas abertas', 'wallet'),
      metric('Em atraso', brl(fin.total_vencido_centavos), `<b>${plural(fin.contas_vencidas, 'conta vencida', 'contas vencidas')}</b>`, 'alert'),
      metric('Recebimentos registrados', brl(fin.total_recebido_centavos), 'Pix, cartão, dinheiro e transferência', 'check', tr('recebido', 'Recebido', brl)),
      metric('Entregue hoje', brl(d.entregas_hoje.total_centavos), plural(d.entregas_hoje.pedidos, 'pedido entregue', 'pedidos entregues'), 'chart', tr('faturado', 'Faturado', brl))].join('');
  } else {
    metrics = [metric('Pedidos em andamento', d.pedidos_ativos, `${plural(count('novo'), 'pedido', 'pedidos')} no Marco Zero aguardando curadoria`, 'board', tr('pedidos', 'Pedidos criados', nPed)),
      metric('Entregue hoje', brl(d.entregas_hoje.total_centavos), plural(d.entregas_hoje.pedidos, 'pedido entregue', 'pedidos entregues'), 'chart', tr('faturado', 'Faturado', brl)),
      metric('A receber (fiado/prazo)', brl(fin?.total_a_receber_centavos), `<b>${plural(fin?.contas_vencidas || 0, 'conta vencida', 'contas vencidas')}</b> · vendas a prazo acompanhadas`, 'wallet', tr('recebido', 'Recebido', brl)),
      metric('Atenção ao estoque', a.blocked.length + (a.reposicao || []).length, `${plural(a.blocked.length, 'lote', 'lotes')} no limite de 7 dias · ${plural((a.reposicao || []).length, 'produto', 'produtos')} abaixo do mínimo`, 'box')].join('');
  }

  const etapas = STAGES.filter((s) => s !== 'orcamento' || porStatus.orcamento);
  const valores = etapas.map((s) => (isSupplier() ? count(s) : sum(s)));
  const max = Math.max(1, ...valores);
  const fmt = (v) => (isSupplier() ? plural(v, 'pedido', 'pedidos') : brl(v));
  const rows = alertRows(a);
  const atividades = d.atividades
    ? d.atividades.map((x) => ({ title: `Pedido ${x.numero} · ${STATUS[x.status_novo]?.[0] || x.status_novo}`, detail: [x.comentario, x.usuario_nome].filter(Boolean).join(' · ') || 'Atualização registrada', when: x.data }))
    : d.pedidos_recentes.map((o) => ({ title: `Pedido ${o.numero} · ${STATUS[o.status]?.[0] || o.status}`, detail: isSupplier() ? 'Pedido com o seu produto' : brl(o.total_centavos), when: o.criado_em }));

  return pageHeading('CIRCUITO ESTRADA REAL · GESTÃO INTEGRADA', 'Um bom dia para encantar.',
    `Sessão: <strong>${esc(state.user.nome)}</strong> · ${esc(state.user.perfil_nome)}.`,
    can('pedidos:criar') ? (isInternal() ? button('Compartilhar formulário', 'share-form', 'share', '') : '') + button('Novo pedido', 'new-order', 'plus', 'terracota') : '')
    + banner + (isInternal() ? officialBanner() : '')
    + `<div class="metrics lead-first">${metrics}</div>
    ${extras.portal ? portalB2B(extras.portal) : ''}
    <div class="dashboard-grid">
      <div>
        ${extras.separacao ? `<section class="panel"><div class="panel-head"><div><h2>Fila de separação</h2><p class="subtitle">Pedidos com lotes reservados (FEFO) aguardando conferência</p></div><a class="btn primary small" href="#/separacao">${icon('check')}Abrir separação guiada</a></div>
          ${extras.separacao.length ? `<div class="pick-queue">${extras.separacao.map(pickQueueCard).join('')}</div>` : empty('Nenhum pedido aguardando separação.')}</section>` : ''}
        <section class="panel">
          <div class="panel-head"><div><h2>${isSupplier() ? 'Seus pedidos em cada etapa' : 'Etapas do Caminho Real'}</h2><p class="subtitle">${isSupplier() ? 'Pedidos com o seu produto por marco do percurso' : 'Valor total dos pedidos em cada marco do percurso'}</p></div>${badge('Posição na rota', 'gray')}</div>
          <div class="chart${etapas.length > 5 ? ' stages-8' : ''}" role="img" aria-label="${etapas.map((s, i) => `${STAGE_SHORT[s]}: ${fmt(valores[i])}`).join('; ')}">
            ${valores.map((v, i) => `<div class="chart-col"><b>${fmt(v)}</b><div class="bar" data-stage="${etapas[i]}" style="height:${Math.max(5, (v / max) * 112)}px"></div><small>${STAGE_SHORT[etapas[i]]}</small></div>`).join('')}
          </div>
          <div class="chart-legend stages"><span>Cada barra usa a cor da etapa no quadro de pedidos.</span></div>
        </section>
        <section class="panel">
          <div class="panel-head"><h2>${isSupplier() ? 'Pedidos com o seu produto' : 'Pedidos recentes na rota'}</h2>${can('pedidos:ver') ? `<a class="text-link" href="#/pedidos">Ver todos os pedidos ${icon('arrow')}</a>` : ''}</div>
          <div class="table-wrap"><table>
            <thead><tr><th>Pedido</th><th>Cliente</th><th>Origem</th><th>Etapa</th><th>Valor</th><th>Entrega</th></tr></thead>
            <tbody>${orderRows(d.pedidos_recentes) || `<tr><td colspan="6">${empty('Nenhum pedido para este perfil.')}</td></tr>`}</tbody>
          </table></div>
        </section>
        ${p === 'operacoes' || p === 'administrador' ? `<section class="panel"><div class="panel-head"><div><h2>Reposição sugerida</h2><p class="subtitle">Saldo liberado (fora do bloqueio FEFO) abaixo do mínimo</p></div><a class="text-link" href="#/estoque">Abrir estoque ${icon('arrow')}</a></div>${replenishmentTable((a.reposicao || []).slice(0, 8))}</section>` : ''}
      </div>
      <div>
        <section class="panel">
          <div class="panel-head"><h2>${isSupplier() ? 'Alertas das suas remessas' : 'Alertas da Estrada Real'}</h2><span class="badge ${rows.length ? 'amber' : 'green'}">${alertCount(a)}</span></div>
          ${rows.join('') || empty('Nenhum alerta para este perfil.')}
        </section>
        <section class="panel">
          <div class="panel-head"><h2>${isInternal() ? 'Livro de registros da rota' : 'Andamento dos seus pedidos'}</h2>${icon('clock')}</div>
          <div class="activity">${atividades.slice(0, 6).map((x) => `<div class="activity-item"><i class="activity-point"></i><div><p>${esc(x.title)}</p><small>${esc(x.detail)} · ${datetime(x.when)}</small></div></div>`).join('') || empty('Sem registros para exibir.')}</div>
        </section>
      </div>
    </div>`;
}
