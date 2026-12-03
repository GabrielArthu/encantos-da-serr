/* Paleta de comandos (⌘K / Ctrl+K). */
'use strict';

// ---------------------------------------------------------------------------
// Paleta de comandos (⌘K / Ctrl+K)
// ---------------------------------------------------------------------------
const palette = { items: [], sel: 0, pedidos: null, clientes: null, carregadoEm: 0 };

function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(THEME_KEY, next); } catch { /* preferência só nesta sessão */ }
  applyTheme(next);
  render();
}

function paletteBase() {
  const items = [];
  const nav = navFor();
  nav.forEach(([id, ico, label]) => items.push({ grupo: 'Ir para', titulo: label, ico, run: () => { location.hash = `#/${id}`; } }));
  if (can('estoque:movimentar') && !nav.some(([id]) => id === 'separacao')) items.push({ grupo: 'Ir para', titulo: 'Separação guiada', ico: 'check', run: () => { location.hash = '#/separacao'; } });
  const acao = (titulo, ico, run) => items.push({ grupo: 'Ações', titulo, ico, run });
  if (can('pedidos:criar')) acao('Novo pedido', 'cart', () => newOrderModal());
  if (can('estoque:movimentar')) acao('Receber novo lote', 'box', () => stockModal());
  if (can('clientes:editar')) acao('Cadastrar cliente', 'users', () => newClientModal());
  if (can('pedidos:criar') && isInternal()) acao('Compartilhar formulário de pedido', 'share', () => shareFormModal());
  if (can('chat')) acao('Abrir o assistente financeiro', 'message', () => openAssistantDrawer());
  acao('Central de avisos', 'bell', avisosModal);
  acao(document.documentElement.dataset.theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro', 'moon', toggleTheme);
  acao('Matriz de permissões', 'shield', rbacModal);
  acao('Trocar de perfil', 'users', sessionModal);
  acao('Sair', 'logout', logout);
  return items;
}

function paletteData(q) {
  const nq = fold(q).trim();
  const match = (txt) => nq.split(/\s+/).every((w) => fold(txt).includes(w));
  const pedidos = (palette.pedidos || []).filter((o) => !nq || match(`${o.numero} ${o.cliente_nome || ''} ${STATUS[o.status]?.[0] || ''}`))
    .slice(0, nq ? 6 : 4).map((o) => ({
      grupo: nq ? 'Pedidos' : 'Pedidos recentes', ico: 'board', run: () => orderDetail(o.id),
      titulo: `${o.numero} · ${isSupplier() ? 'Pedido com o seu produto' : o.cliente_nome}`,
      sub: `${STATUS[o.status]?.[0] || o.status}${o.total_centavos != null ? ` · ${brl(o.total_centavos)}` : ''}`,
    }));
  const base = paletteBase().filter((i) => !nq || match(i.titulo));
  if (!nq) return [...base.filter((i) => i.grupo === 'Ações'), ...pedidos, ...base.filter((i) => i.grupo === 'Ir para')];
  const clientes = (palette.clientes || []).filter((c) => match(`${c.nome} ${c.telefone || ''} ${c.email || ''}`)).slice(0, 5)
    .map((c) => ({ grupo: 'Clientes', titulo: c.nome, sub: `${c.tipo}${c.cidade ? ` · ${c.cidade}` : ''}`, ico: 'users', run: () => clientModal(c.id) }));
  const produtos = state.produtos.filter((p) => match(`${p.nome} ${p.sku || ''} ${p.categoria?.nome || ''}`)).slice(0, 5)
    .map((p) => ({ grupo: 'Produtos', titulo: p.nome, sub: `${brl(p.preco_centavos)} · ${p.categoria?.nome || ''}`, ico: 'leaf', run: () => productModal(p.id) }));
  const perguntar = can('chat') && q.trim().length >= 6 ? [{ grupo: 'Assistente', titulo: `Perguntar: “${q.trim()}”`, ico: 'message', run: () => openAssistantDrawer(q.trim()) }] : [];
  return [...pedidos, ...clientes, ...produtos, ...base, ...perguntar];
}

async function openPalette() {
  if (!state.token || !state.user) return;
  openModal(`<h2 id="dialog-title" class="screen-reader">Buscar e executar ações</h2>
    <div class="palette">
      <label class="palette-search">${icon('search')}<input id="palette-input" type="search" placeholder="Buscar pedido, cliente, produto ou ação…" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list"><kbd>Esc</kbd></label>
      <ul class="palette-list" id="palette-list" role="listbox" aria-label="Resultados"></ul>
      <div class="palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navegar</span><span><kbd>Enter</kbd> abrir</span><span><kbd>${IS_MAC ? '⌘' : 'Ctrl'}</kbd><kbd>K</kbd> abre de qualquer tela</span></div>
    </div>`, 'palette');
  palette.sel = 0;
  $('#palette-input').focus();
  renderPalette('');
  if (Date.now() - palette.carregadoEm > 60000) {
    palette.carregadoEm = Date.now();
    await Promise.all([
      can('pedidos:ver') ? api('/api/pedidos').then((p) => { palette.pedidos = p; }).catch(() => null) : null,
      can('clientes:ver') ? api('/api/clientes').then((c) => { palette.clientes = c; }).catch(() => null) : null,
    ]);
    const input = $('#palette-input');
    if (input) renderPalette(input.value);
  }
}

function renderPalette(q) {
  const list = $('#palette-list');
  if (!list) return;
  palette.items = paletteData(q);
  palette.sel = Math.min(palette.sel, Math.max(0, palette.items.length - 1));
  let grupo = '';
  list.innerHTML = palette.items.map((it, i) => {
    const head = it.grupo !== grupo ? `<li class="palette-group" role="presentation">${esc(it.grupo)}</li>` : '';
    grupo = it.grupo;
    const ativo = i === palette.sel;
    return `${head}<li role="option" id="pal-${i}" class="palette-item${ativo ? ' active' : ''}" aria-selected="${ativo}" data-action="palette-item" data-idx="${i}">${icon(it.ico)}<span><b>${esc(it.titulo)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>${ativo ? '<kbd>↵</kbd>' : ''}</li>`;
  }).join('') || `<li class="palette-empty">Nada encontrado para “${esc(q)}”.</li>`;
  $('#palette-input').setAttribute('aria-activedescendant', `pal-${palette.sel}`);
  $(`#pal-${palette.sel}`)?.scrollIntoView({ block: 'nearest' });
}

function runPalette(i) {
  const it = palette.items[i];
  if (!it) return;
  closeModal();
  it.run();
}
