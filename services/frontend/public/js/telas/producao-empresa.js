/* Produção e empresa. */
'use strict';

// ---------------------------------------------------------------------------
// Produção e empresa
// ---------------------------------------------------------------------------
async function viewProducers() {
  const produtores = await api('/api/produtores');
  return pageHeading('PRODUÇÃO CITADA NOS PRODUTOS', isSupplier() ? 'Sua capacidade e seus produtos.' : 'A origem que o catálogo informa.',
    'Marcas e locais de produção citados nas páginas da loja. Capacidades e certificações dependem de levantamento com a empresa.')
    + `<div class="producer-grid">${produtores.map((pr) => {
      const ficticio = /fict/i.test(`${pr.municipio} ${pr.observacoes}`);
      const certs = pr.certificacoes || [];
      return `<section class="producer${ficticio ? ' fictional' : ''}">
        <div class="producer-top"><div class="avatar">${esc(initials(pr.nome))}</div><div><h3>${esc(pr.nome)}</h3><p class="subtitle">${esc(pr.municipio)}${pr.uf ? `/${esc(pr.uf)}` : ''}</p></div></div>
        ${badge(ficticio ? 'Exemplo fictício da simulação' : 'Produção citada no catálogo', ficticio ? 'amber' : 'green')}
        <p class="field-value">${esc(pr.observacoes || '')}</p>
        <div class="details-grid">
          <div><span class="field-label">Lotes ativos · entregue no mês</span><div class="field-value">${pr.lotes_ativos} · ${qtdNum(pr.entregue_mes_milesimos)} un.</div></div>
          <div><span class="field-label">Certificações</span><div class="field-value">${certs.length ? certs.map((c) => `${esc(c.tipo)} (${esc(c.status)})`).join(', ') : 'Não informadas'}</div></div>
        </div>
        <span class="field-label">${(pr.produtos || []).length === 1 ? 'Produto relacionado' : 'Produtos relacionados'}</span>
        <div class="chip-row">${(pr.produtos || []).map((p) => `<button class="chip" data-action="product" data-id="${p.produto_id}" title="${p.capacidade_mensal_milesimos ? `Capacidade: ${qtdNum(p.capacidade_mensal_milesimos)}/mês` : 'Capacidade não informada'}">${esc(p.nome)}</button>`).join('')}</div>
      </section>`;
    }).join('')}</div>
    <div class="note amber">As produções acima aparecem no nome ou na descrição dos produtos. A Família Oliveira é um produtor inventado para demonstrar o perfil Produtor. Capacidade e custo de referência são atualizados por Compras via API.</div>`;
}

async function viewCompany() {
  const e = state.empresa;
  const strip = [1, 4, 9].map(produto).filter(Boolean);
  return pageHeading('A EMPRESA DO PROJETO', 'Encantos da Serra', 'Informações públicas da empresa, reunidas para o projeto acadêmico de Engenharia da Computação.', extLink(e.site, 'Visitar site oficial', 'btn primary'))
    + `<section class="company-hero">
      <div class="company-intro">${officialLogo('company-logo')}<div><span class="eyebrow">IDENTIDADE PUBLICADA NA LOJA</span><h2>${esc(e.nome)}<br><em>${esc(e.subtitulo)}</em></h2><p>${esc(e.posicionamento)}</p><span class="company-date">Consulta às páginas públicas em ${date(e.verificado_em)}</span></div></div>
      <div class="company-product-strip">${strip.map((p) => `<button data-action="product" data-id="${p.id}" aria-label="Ver ${esc(p.nome)}">${productImg(p)}</button>`).join('')}</div>
    </section>
    <div class="company-facts">
      <div><span class="field-label">O que o site anuncia</span><h3>Envio para todo o Brasil</h3><p>${esc(e.entrega)}</p></div>
      <div><span class="field-label">Pagamento publicado</span><h3>Crédito, Pix ou à vista</h3><p>${esc(e.pagamentos)} O fiado é uma regra comercial do ERP para clientes B2B.</p></div>
      <div><span class="field-label">Origem no catálogo</span><h3>Serra da Canastra</h3><p>A região aparece na apresentação e em descrições de produtos. Isso não define o endereço da empresa.</p></div>
    </div>
    <div class="company-grid">
      <section class="panel"><div class="panel-head"><div><h2>Canais publicados</h2><p class="subtitle">Os contatos abaixo são os que aparecem no site consultado.</p></div></div>
        <div class="official-contact-list">${contactItems()}</div>
        <div class="contact-note">O cabeçalho e a página de contato exibem um número diferente do link de WhatsApp. Os dois foram preservados conforme publicados.</div></section>
      <section class="panel provenance-panel"><div class="panel-head"><h2>Dados oficiais e operação</h2></div>
        <div class="provenance-content">
          <h3>Informações verificadas na loja</h3><p>Nome, logotipo, categorias, fotos, preços do catálogo e contatos. Cada produto tem acesso à sua página de origem.</p>
          <h3>Operação no ERP</h3><p>Clientes, pedidos, recebimentos, lotes, custos e capacidades são dados de demonstração gravados no PostgreSQL, com regras validadas pela API.</p>
          <h3>Dados ainda não confirmados</h3><p>Endereço físico, horários, CNPJ, capacidade dos fornecedores e condições reais de atacado não constam nas páginas consultadas.</p>
          ${can('exportacao') ? `<h3>Exportação</h3><div class="actions"><button class="btn small" data-action="export" data-path="/api/exportacao/produtos.csv" data-nome="encantos_produtos.csv">${icon('receipt')}Produtos (CSV)</button><button class="btn small" data-action="export" data-path="/api/exportacao/completo.json" data-nome="encantos_export.json">${icon('box')}Exportação completa (JSON)</button></div>` : ''}
        </div></section>
    </div>
    <section class="official-categories"><h2>${state.categorias.length} categorias no site</h2>
      <div class="category-links">${state.categorias.map((x) => extLink(`${e.site}${x.slug}/`, esc(x.nome), 'category-link')).join('')}</div></section>`;
}
