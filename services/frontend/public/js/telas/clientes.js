/* Clientes. */
'use strict';

// ---------------------------------------------------------------------------
// Clientes
// ---------------------------------------------------------------------------
async function viewClients() {
  const qs = new URLSearchParams();
  if (ui.clienteBusca) qs.set('busca', ui.clienteBusca);
  if (ui.clienteTipo) qs.set('tipo', ui.clienteTipo);
  const clientes = await api(`/api/clientes?${qs}`);
  const verFin = can('financeiro:ver');
  return pageHeading('RELACIONAMENTO COM CLIENTES', 'Carteira de consumidores e parceiros B2B', 'Contato, canal de origem, crédito (fiado) e histórico de compras e recompras.',
    can('clientes:editar') ? button('Novo cliente', 'new-client', 'plus', 'terracota') : '')
    + `<div class="toolbar">
      <div class="tabs" role="group" aria-label="Filtrar clientes">${[['', 'Todos'], ['B2C', 'Consumidor varejo'], ['B2B', 'Comercial B2B']].map(([v, t]) => `<button class="tab ${ui.clienteTipo === v ? 'active' : ''}" data-action="client-type" data-filter="${v}" aria-pressed="${ui.clienteTipo === v}">${t}</button>`).join('')}</div>
      <form id="client-search-form" class="search" role="search">${icon('search')}<span class="screen-reader">Buscar cliente</span><input name="busca" type="search" placeholder="Nome, telefone, e-mail ou documento" value="${esc(ui.clienteBusca)}"></form>
    </div>
    <section class="panel"><div class="table-wrap"><table>
      <thead><tr><th>Cliente</th><th>Perfil</th><th>Canal de entrada</th><th>Cidade</th><th>Pedidos</th><th>Comprado</th><th>Crédito</th>${verFin ? '<th>Saldo em aberto</th>' : ''}<th>Ação</th></tr></thead>
      <tbody>${clientes.map((c) => `<tr>
        <td><div class="customer-cell"><div class="avatar">${esc(initials(c.nome))}</div><div><strong>${esc(c.nome)}</strong><span class="cell-muted">${esc(c.telefone || c.email || '')}</span></div></div></td>
        <td>${badge(c.tipo === 'B2B' ? 'Comercial B2B' : 'Consumidor varejo', c.tipo === 'B2B' ? 'amber' : 'green')}</td>
        <td>${esc(c.canal_origem_nome)}</td><td>${esc(c.cidade || 'Minas Gerais')}</td>
        <td><strong>${c.total_pedidos}</strong></td><td>${brl(c.total_comprado_centavos)}</td>
        <td>${c.fiado_autorizado ? `${brl(c.limite_credito_centavos)}<span class="cell-muted">disponível ${brl(c.credito_disponivel_centavos)}</span>` : '<span class="cell-muted">À vista</span>'}</td>
        ${verFin ? `<td><strong class="${c.saldo_aberto_centavos ? 'balance-open' : 'balance-paid'}">${brl(c.saldo_aberto_centavos)}</strong></td>` : ''}
        <td><button class="text-link" data-action="client" data-id="${c.id}">Ficha do cliente ${icon('arrow')}</button></td>
      </tr>`).join('') || `<tr><td colspan="9">${empty('Nenhum cliente encontrado.')}</td></tr>`}</tbody>
    </table></div></section>`;
}

async function clientModal(id) {
  const c = await guard(() => api(`/api/clientes/${id}`));
  if (!c) return;
  openModal(modalHead('HISTÓRICO DO CLIENTE', esc(c.nome))
    + `<div class="actions">${badge(c.tipo === 'B2B' ? 'Comercial B2B' : 'Consumidor varejo', c.tipo === 'B2B' ? 'amber' : 'green')}${c.fiado_autorizado ? badge('Fiado autorizado', 'blue') : ''}</div>
    <div class="modal-section details-grid">
      <div><span class="field-label">Contato cadastrado</span><div class="field-value">${esc(c.telefone || '—')}<br>${esc(c.email || '')}</div></div>
      <div><span class="field-label">Canal · tabela</span><div class="field-value">${esc(c.canal_origem_nome)} · ${esc(c.tabela_comercial_nome || '—')}</div></div>
      <div><span class="field-label">Crédito (fiado)</span><div class="field-value">${c.fiado_autorizado ? `Limite ${brl(c.limite_credito_centavos)} · disponível ${brl(c.credito_disponivel_centavos)}` : 'Não autorizado: compra à vista'}</div></div>
      <div><span class="field-label">Documento</span><div class="field-value">${esc(c.documento || '—')}</div></div>
      ${c.preferencias ? `<div class="wide"><span class="field-label">Preferências</span><div class="field-value">${esc(c.preferencias)}</div></div>` : ''}
      <div class="wide"><span class="field-label">Endereços</span><div class="field-value">${c.enderecos.map((e) => `${e.principal ? '★ ' : ''}${esc(e.descricao ? `${e.descricao}: ` : '')}${esc(e.logradouro)}, ${esc(e.numero || 's/n')} · ${esc(e.bairro || '')} · ${esc(e.cidade)}/${esc(e.uf)} · ${esc(e.cep)}`).join('<br>') || '—'}</div></div>
    </div>
    ${perfil() === 'administrador' ? `<div class="modal-section"><h3>Política de crédito</h3><form id="credit-form" class="inline-form" data-id="${c.id}">
      <label class="check-label"><input type="checkbox" name="fiado_autorizado" ${c.fiado_autorizado ? 'checked' : ''}> Fiado autorizado</label>
      <label>Limite (R$)<input name="limite" type="number" step="0.01" min="0" value="${c.limite_credito_centavos / 100}"></label>
      <button class="btn soft small" type="submit">Salvar crédito</button></form></div>` : ''}
    <div class="modal-section"><h3>Histórico de compras e recompras</h3>
      ${c.pedidos.map((o) => `<div class="note"><div class="actions spread"><strong>${esc(o.numero)} · ${brl(o.total_centavos)}</strong>${statusBadge(o.status)}</div>
        <p class="micro">${datetime(o.criado_em)} · ${esc(o.canal_nome)}</p>
        <div class="actions"><button class="text-link" data-action="order" data-id="${o.id}">Ver pedido ${icon('arrow')}</button>
        ${c.tipo === 'B2B' && o.status === 'entregue' && can('pedidos:criar') ? `<button class="btn terracota small" data-action="reorder" data-id="${o.id}">Recompra rápida</button>` : ''}</div></div>`).join('') || empty('Nenhum pedido anterior localizado.')}
    </div>
    ${c.contas_receber?.length ? `<div class="modal-section"><h3>Contas a receber</h3><div class="table-wrap"><table><thead><tr><th>Pedido</th><th>Vencimento</th><th>Saldo</th><th>Situação</th></tr></thead><tbody>
      ${c.contas_receber.map((r) => `<tr><td><button class="text-link" data-action="conta" data-id="${r.id}">${esc(r.pedido_numero)}</button></td><td>${date(r.vencimento_em)}</td><td>${brl(r.saldo_centavos)}</td><td>${finBadge(r.status_financeiro)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`);
}

function newClientModal() {
  openModal(modalHead('CADASTRO DE CLIENTE', 'Novo cliente ou estabelecimento')
    + `<form id="client-form" novalidate>
      <div class="form-grid">
        <label class="wide">Nome ou razão social<input name="nome" required maxlength="100" placeholder="Ex.: Empório Serra Viva ou Ana Maria" autocomplete="off"></label>
        <label>Perfil<select name="tipo"><option value="B2C">Consumidor varejo (B2C)</option><option value="B2B">Comercial / lojista (B2B)</option></select></label>
        <label>Canal de origem<select name="canal_origem_id">${state.canais.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select></label>
        <label>Telefone<input name="telefone" maxlength="30" placeholder="(31) 99999-9999"></label>
        <label>E-mail<input name="email" type="email" maxlength="120"></label>
        <label>CPF/CNPJ<input name="documento" maxlength="20"></label>
        <label>CEP<input name="cep" maxlength="9"></label>
        <label class="wide">Logradouro<input name="logradouro" maxlength="150"></label>
        <label>Número<input name="numero" maxlength="20"></label>
        <label>Bairro<input name="bairro" maxlength="80"></label>
        <label>Cidade<input name="cidade" maxlength="80"></label>
        <label>UF<input name="uf" value="MG" maxlength="2"></label>
        <label class="wide">Preferências<input name="preferencias" maxlength="300" placeholder="Ex.: prefere queijos mais curados"></label>
      </div>
      <div class="note">Informe telefone ou e-mail. Fiado e limite de crédito são liberados pelo administrador.</div>
      <div class="form-error" role="alert"></div>
      <div class="modal-footer"><button class="btn" type="button" data-action="close">Voltar</button><button class="btn primary" type="submit">Cadastrar cliente</button></div>
    </form>`);
}
