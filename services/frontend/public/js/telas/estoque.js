/* Estoque. */
'use strict';

// ---------------------------------------------------------------------------
// Estoque
// ---------------------------------------------------------------------------
async function viewInventory() {
  const [lotes, alertas, movimentos] = await Promise.all([api('/api/estoque/lotes'), api('/api/estoque/alertas'), api('/api/estoque/movimentos')]);
  const mov = can('estoque:movimentar');
  const custos = can('catalogo:custos');
  const fisico = lotes.reduce((n, l) => n + l.saldo_milesimos, 0);
  const liberadas = lotes.filter((l) => l.status_validade !== 'bloqueado').reduce((n, l) => n + l.disponivel_milesimos, 0);
  const reservadas = lotes.reduce((n, l) => n + l.reservado_milesimos, 0);
  const atencao = lotes.filter((l) => l.status_validade !== 'ok').length;
  return pageHeading('ALMOXARIFADO & RASTREABILIDADE', isSupplier() ? `Remessas de ${esc(state.user.nome)}` : 'Lotes artesanais da Canastra & Estrada Real',
    isSupplier() ? 'Acompanhamento das peças entregues e armazenadas no empório.' : 'Validade FEFO, conferência de pesagem (±5%), perdas justificadas e reposição.',
    mov ? button('Receber novo lote', 'stock-entry', 'plus', 'primary') : '')
    + (isSupplier() ? segregated('<strong>Isolamento de segurança ativo:</strong> você vê somente os seus lotes. O estoque de outros produtores e os custos internos do empório ficam bloqueados.') : '')
    + `<div class="metrics">
      ${metric(isSupplier() ? 'Minhas peças no empório' : 'Unidades em estoque', qtdNum(fisico), 'Saldo físico nas câmaras e prateleiras', 'box')}
      ${metric('Liberadas (FEFO > 7 dias)', qtdNum(liberadas), 'Disponíveis para novos pedidos', 'check')}
      ${metric('Alocadas em reserva', qtdNum(reservadas), 'Reservadas para pedidos em separação', 'lock')}
      ${metric('Lotes em atenção/bloqueio', atencao, 'Vencimento em até 15 dias', 'alert')}
    </div>
    <section class="panel">
      <div class="panel-head"><div><h2>${isSupplier() ? 'Lotes atribuídos a você' : 'Inventário detalhado por lote'}</h2><p class="subtitle">Menor validade primeiro; lotes com até 7 dias ficam bloqueados para novos pedidos; sem validade vão por último</p></div>${badge('FEFO ativo', 'green')}</div>
      <div class="table-wrap"><table>
        <thead><tr><th>Produto / origem do lote</th><th>Lote</th><th>Validade</th><th>Físico</th><th>Reservado</th><th>Livre</th><th>Situação</th><th>Localização</th>${custos ? '<th>Custo</th>' : ''}${mov ? '<th>Ações</th>' : ''}</tr></thead>
        <tbody>${lotes.map((l) => `<tr>
          <td><div class="customer-cell">${productThumb(l.produto_id, l.produto_nome)}<div><strong class="product-label">${esc(l.produto_nome)}</strong><span class="cell-muted">${esc(l.produtor_nome)}${l.refrigerado ? ' · ❄ refrigerado' : ''}</span></div></div></td>
          <td><code>${esc(l.codigo)}</code></td>
          <td>${l.validade_em ? date(l.validade_em) : 'Indeterminada'}<span class="cell-muted">${l.validade_em ? (l.dias_para_vencer < 0 ? 'Vencido' : plural(l.dias_para_vencer, 'dia restante', 'dias restantes')) : 'Sem data de vencimento'}</span></td>
          <td><strong>${qtd(l.saldo_milesimos, l.unidade)}</strong></td>
          <td>${l.reservado_milesimos > 0 ? `<span class="badge reserve">🔒 ${qtdNum(l.reservado_milesimos)}</span>` : '0'}</td>
          <td><strong class="strong-value">${qtdNum(l.disponivel_milesimos)}</strong>${l.status_validade === 'bloqueado' && l.disponivel_milesimos > 0 ? '<span class="cell-muted">fora da venda</span>' : ''}</td>
          <td>${validadeBadge(l.status_validade)}</td>
          <td>${esc(l.localizacao || '—')}</td>
          ${custos ? `<td>${brl(l.custo_unitario_centavos)}</td>` : ''}
          ${mov ? `<td><button class="text-link" data-action="loss" data-id="${l.id}" data-codigo="${esc(l.codigo)}" data-produto="${esc(l.produto_nome)}" data-livre="${l.disponivel_milesimos}" ${l.disponivel_milesimos > 0 ? '' : 'disabled'}>Registrar perda</button></td>` : ''}
        </tr>`).join('') || `<tr><td colspan="10">${empty('Nenhum lote para este perfil.')}</td></tr>`}</tbody>
      </table></div>
    </section>
    ${!isSupplier() ? `<section class="panel"><div class="panel-head"><div><h2>Reposição sugerida</h2><p class="subtitle">Saldo liberado abaixo do mínimo, com o produtor de referência e a quantidade sugerida</p></div><span class="badge ${alertas.reposicao.length ? 'amber' : 'green'}">${plural(alertas.reposicao.length, 'produto', 'produtos')}</span></div>${replenishmentTable(alertas.reposicao)}</section>` : ''}
    <section class="panel"><div class="panel-head"><div><h2>Movimentações recentes</h2><p class="subtitle">Entradas, vendas (baixa na entrega), perdas e ajustes, com responsável</p></div>${icon('clock')}</div>
      <div class="table-wrap"><table><thead><tr><th>Data</th><th>Tipo</th><th>Produto</th><th>Lote</th><th>Qtd.</th><th>Pedido</th><th>Motivo</th><th>Usuário</th></tr></thead>
      <tbody>${movimentos.slice(0, 30).map((m) => `<tr><td>${datetime(m.criado_em)}</td><td>${badge(m.tipo, m.tipo === 'entrada' ? 'green' : m.tipo === 'venda' ? 'blue' : m.tipo === 'perda' ? 'red' : 'gray')}</td><td class="wrap">${esc(m.produto_nome)}</td><td><code>${esc(m.lote_codigo)}</code></td><td>${m.tipo === 'entrada' ? '+' : '−'}${qtdNum(m.quantidade_milesimos)}</td><td>${esc(m.pedido_numero || '—')}</td><td class="wrap">${esc(m.motivo || '')}</td><td>${esc(m.usuario_nome || '—')}</td></tr>`).join('') || `<tr><td colspan="8">${empty('Sem movimentações.')}</td></tr>`}</tbody></table></div>
    </section>`;
}

async function stockModal() {
  const produtores = await guard(() => api('/api/produtores'));
  if (!produtores) return;
  openModal(modalHead('RECEBIMENTO DE PRODUTORES', 'Novo lote de iguarias')
    + `<form id="stock-form" novalidate>
      <div class="form-grid">
        <label class="wide">Produto<select name="produto_id">${productOptions(null, false)}</select></label>
        <label class="wide">Produtor<select name="produtor_id">${produtores.map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</select></label>
        <label>Código do lote<input name="codigo" required maxlength="40" placeholder="Ex.: QMC-1105" autocomplete="off"></label>
        <label>Quantidade<input name="quantidade" type="number" required min="0.001" step="0.001" inputmode="decimal"></label>
        <label>Peso esperado total (g)<input name="peso_esperado_gramas" type="number" min="1" placeholder="Ex.: 1000" inputmode="numeric" data-weight></label>
        <label>Peso aferido na balança (g)<input name="peso_aferido_gramas" type="number" min="1" placeholder="Ex.: 1040" inputmode="numeric" data-weight></label>
        <label>Data de fabricação<input type="date" name="fabricado_em" max="${todayISO()}"></label>
        <label>Data de validade<input type="date" name="validade_em" min="${todayISO()}"></label>
        <label>Custo unitário de referência (R$)<input name="custo" type="number" min="0" step="0.01" inputmode="decimal"></label>
        <label>Local de armazenamento<input name="localizacao" required maxlength="80" placeholder="Câmara A · 02"></label>
        <div class="wide weight-check" id="weight-result"></div>
        <label class="wide">Justificativa de divergência (obrigatória fora de ±5%)<input name="divergencia_justificativa" maxlength="300"></label>
      </div>
      <div class="note"><strong>Tolerância de pesagem:</strong> queijos artesanais têm margem aceita de até ±5%. Acima disso, a divergência fica registrada para auditoria. Produtos sem validade (como cachaças) podem ficar sem data de vencimento.</div>
      <div class="form-error" role="alert"></div>
      <div class="modal-footer"><button class="btn" type="button" data-action="close">Voltar</button><button class="btn primary" type="submit">Cadastrar e liberar lote</button></div>
    </form>`);
}

function lossModal(el) {
  const { id, codigo, produto: nome, livre } = el.dataset;
  openModal(modalHead('REGISTRO DE PERDAS JUSTIFICADAS', esc(codigo))
    + `<p class="subtitle">${esc(nome)} · saldo livre (não reservado) de ${qtdNum(livre)}</p>
    <form id="loss-form" data-id="${id}" novalidate>
      <div class="form-grid form-gap">
        <label>Quantidade a baixar<input name="quantidade" type="number" min="0.001" max="${Number(livre) / 1000}" step="0.001" required inputmode="decimal"></label>
        <label>Motivo da perda<select name="motivo_tipo"><option>Avaria no transporte</option><option>Validade expirada</option><option>Falha de refrigeração</option><option>Aferição de pesagem divergente</option></select></label>
        <label class="wide">Justificativa técnica<textarea name="notas" required maxlength="500" placeholder="Descreva a ocorrência para auditoria"></textarea></label>
      </div>
      <div class="form-error" role="alert"></div>
      <div class="modal-footer"><button class="btn" type="button" data-action="close">Voltar</button><button class="btn primary" type="submit">Confirmar baixa de perda</button></div>
    </form>`);
}
