/* Catálogo. */
'use strict';

// ---------------------------------------------------------------------------
// Catálogo
// ---------------------------------------------------------------------------
const CATALOG_SORTS = [['loja', 'Ordem da loja'], ['nome_asc', 'Nome (A–Z)'], ['preco_asc', 'Menor preço'], ['preco_desc', 'Maior preço'], ['desconto_desc', 'Maior desconto']];

function catalogCard(p) {
  return `<article class="catalog-product">
    <button class="catalog-image" data-action="product" data-id="${p.id}" aria-label="Ver ${esc(p.nome)}" tabindex="-1">${productImg(p)}</button>
    <div class="catalog-product-body">
      <span class="catalog-category-name">${esc(p.categoria?.nome)}</span>
      <h2><button data-action="product" data-id="${p.id}">${esc(p.nome)}</button></h2>
      <p class="catalog-presentation">${esc(p.apresentacao || p.unidade)}${p.refrigerado ? ' · Refrigerado' : ''}${p.saldo_milesimos !== undefined ? ` · ${p.disponivel ? 'com estoque liberado' : 'sem estoque liberado'}` : ''}</p>
      <div class="catalog-price">${p.preco_comparacao_centavos ? `<del>${brl(p.preco_comparacao_centavos)}</del>` : ''}<strong>${brl(p.preco_centavos)}</strong><small>Preço publicado em ${short(p.verificado_em)}</small></div>
      <div class="catalog-card-actions">
        <button class="text-link" data-action="product" data-id="${p.id}">Detalhes ${icon('arrow')}</button>
        <button class="btn soft small" data-action="request-product" data-id="${p.id}">${can('pedidos:criar') ? 'Fazer pedido' : 'Solicitar'}</button>
      </div>
    </div>
  </article>`;
}

async function viewCatalog() {
  const c = ui.catalogo;
  const qs = new URLSearchParams({ ordenar: c.ordenar, limite: String(c.limite) });
  if (c.busca.trim()) qs.set('busca', c.busca.trim());
  if (c.categoria !== 'todos') qs.set('categoria', c.categoria);
  if (c.extra) qs.set(c.extra, 'true');
  const dados = await api(`/api/produtos?${qs}`);
  const chips = [['todos', 'Todos', state.produtos.length], ...state.categorias.map((x) => [x.slug, x.nome, x.total_produtos])].filter((x) => x[2] > 0);
  const extras = [['promocao', 'Em promoção'], ...(isInternal() ? [['disponivel', 'Com estoque liberado'], ['abaixo_minimo', 'Abaixo do mínimo']] : [])];
  const e = state.empresa;
  const titulo = isClient() ? 'Catálogo atacado com a sua tabela.' : 'Iguarias com a cara da Canastra.';
  return pageHeading('O EMPÓRIO NA VITRINE', titulo, `${state.produtos.length} produtos com fotos, nomes e preços consultados na loja oficial em ${date(e?.verificado_em)}.`, e ? extLink(e.site, 'Abrir loja oficial', 'btn') : '')
    + `<div class="catalog-source-bar">${badge(`${state.produtos.length} produtos verificados`, 'green')}<span>Preços podem mudar na loja · frete calculado no atendimento</span><a class="text-link" href="#/empresa">Ver informações e fontes ${icon('arrow')}</a></div>
    <div class="catalog-toolbar">
      <label class="search">${icon('search')}<span class="screen-reader">Buscar no catálogo</span><input id="catalog-search" type="search" placeholder="Buscar iguaria, categoria, ingrediente ou SKU" value="${esc(c.busca)}" autocomplete="off"></label>
      <label class="catalog-filter">Ordenar<select id="catalog-sort">${CATALOG_SORTS.map(([v, t]) => `<option value="${v}" ${c.ordenar === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    </div>
    <div class="chip-row catalog-chips" role="group" aria-label="Filtrar por categoria">
      ${chips.map(([v, l, n]) => `<button class="chip${c.categoria === v ? ' active' : ''}" data-action="catalog-chip" data-filter="${esc(v)}" aria-pressed="${c.categoria === v}">${esc(l)} <span>${n}</span></button>`).join('')}
      ${extras.map(([v, l]) => `<button class="chip${c.extra === v ? ' active' : ''}" data-action="catalog-extra" data-filter="${v}" aria-pressed="${c.extra === v}">${esc(l)}</button>`).join('')}
    </div>
    <p class="micro catalog-count" role="status">${dados.total ? `Mostrando ${dados.itens.length} de ${plural(dados.total, 'produto', 'produtos')}` : 'Nenhum produto encontrado'}${c.busca.trim() ? ` para “${esc(c.busca.trim())}”` : ''}.</p>
    <div class="catalog-grid">${dados.itens.map(catalogCard).join('') || `<div class="empty catalog-empty">Nenhum produto nesta busca.<br>Experimente outro nome ou categoria.<br><button class="btn soft small" data-action="catalog-clear">Limpar filtros</button></div>`}</div>
    ${dados.total > dados.itens.length ? `<div class="catalog-more"><button class="btn" data-action="catalog-more">Mostrar mais ${Math.min(20, dados.total - dados.itens.length)} ${icon('down')}</button></div>` : ''}
    <section class="official-categories"><h2>As categorias da loja</h2><p class="subtitle">Explore o catálogo completo no site da empresa.</p>
      <div class="category-links">${e ? state.categorias.map((x) => extLink(`${e.site}${x.slug}/`, esc(x.nome), 'category-link')).join('') : ''}</div></section>`;
}

async function productModal(id) {
  const [p, preco] = await Promise.all([api(`/api/produtos/${id}`), api(`/api/produtos/${id}/preco`)]).catch((e) => { toast(e.message); return []; });
  if (!p) return;
  const gallery = p.imagens.map((_, i) => productSrc(p, i));
  openModal(modalHead('CATÁLOGO DO SITE OFICIAL', esc(p.nome))
    + `<div class="official-product-hero">
      <div class="product-gallery">
        <div class="product-gallery-main">${productImg(p, gallery[0])}</div>
        ${gallery.length > 1 ? `<div class="product-gallery-thumbs">${gallery.map((src, i) => `<button data-action="product-image" data-src="${esc(src)}" data-id="${p.id}" aria-label="Ver foto ${i + 1} de ${gallery.length}" aria-pressed="${i === 0}">${productImg(p, src)}</button>`).join('')}</div>` : ''}
      </div>
      <div>
        ${badge('Informação publicada', 'green')} ${p.refrigerado ? badge('Refrigerado', 'blue') : ''} ${!p.perecivel ? badge('Validade indeterminada', 'gray') : ''}
        <span class="catalog-category-name product-categories">${esc(p.categorias.map((x) => x.nome).join(' · '))} · SKU ${esc(p.sku)}</span>
        <p class="catalog-presentation">${esc(p.apresentacao || p.unidade)}</p>
        <div class="catalog-price">${p.preco_comparacao_centavos ? `<del>${brl(p.preco_comparacao_centavos)}</del>` : ''}<strong>${brl(p.preco_centavos)}</strong><small>${preco.parcelas.map((x) => esc(x.texto)).join(' · ')} · ${esc(preco.pix_texto)}</small></div>
      </div>
    </div>
    <div class="modal-section"><h3>Sobre o produto</h3>
      ${p.descricao ? `<p class="field-value product-description" style="white-space:pre-line">${esc(p.descricao)}</p>` : '<p class="field-value muted-text">A página do produto não traz descrição além do nome.</p>'}
      ${p.fornecimento?.length ? `<span class="field-label">Produção citada</span><p class="field-value">${p.fornecimento.map((f) => `${esc(f.produtor)}${f.custo_referencia_centavos !== undefined ? ` · custo de referência ${brl(f.custo_referencia_centavos)}` : ''}`).join('<br>')}</p>` : ''}
      ${p.instrucao_embalagem && isInternal() ? `<span class="field-label">Embalagem & conservação</span><p class="field-value">${esc(p.instrucao_embalagem)}</p>` : ''}
    </div>
    ${p.liberado_milesimos !== undefined ? `<div class="modal-section"><h3>Estoque</h3>
      <div class="details-grid"><div><span class="field-label">Liberado para venda</span><div class="field-value">${qtd(p.liberado_milesimos, p.unidade)}</div></div>
      <div><span class="field-label">Saldo físico · mínimo</span><div class="field-value">${qtd(p.saldo_milesimos, p.unidade)} · ${qtd(p.estoque_minimo_milesimos, p.unidade)} ${p.abaixo_minimo ? badge('Abaixo do mínimo', 'red') : ''}</div></div></div>
      ${p.lotes?.length ? `<div class="table-wrap"><table><thead><tr><th>Lote</th><th>Validade</th><th>Livre</th><th>Situação</th></tr></thead><tbody>${p.lotes.map((l) => `<tr><td><code>${esc(l.codigo)}</code></td><td>${l.validade_em ? date(l.validade_em) : 'Indeterminada'}</td><td>${qtd(l.disponivel_milesimos)}</td><td>${validadeBadge(l.status_validade)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="subtitle">Nenhum lote com saldo.</p>'}
    </div>` : ''}
    <div class="modal-footer">${extLink(p.url_origem, 'Ver página oficial', 'btn')}<button class="btn primary" data-action="request-product" data-id="${p.id}">${can('pedidos:criar') ? 'Fazer pedido' : 'Solicitar'} ${icon('arrow')}</button></div>`);
}
