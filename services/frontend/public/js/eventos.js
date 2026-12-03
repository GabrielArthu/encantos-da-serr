/* Eventos globais, arraste do quadro e início. */
'use strict';

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------
async function afterChange(okMsg, reopen) {
  palette.carregadoEm = 0;
  if (okMsg) toast(okMsg);
  await render();
  if (reopen) await reopen();
}

document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;
  const id = el.dataset.id;
  if (a === 'backdrop' && ev.target !== el) return;
  switch (a) {
    case 'close': case 'backdrop': closeModal(); break;
    case 'skip': $('#conteudo')?.focus(); break;
    case 'retry': render(); break;
    case 'menu': { const open = $('#main-menu').classList.toggle('open'); el.setAttribute('aria-expanded', String(open)); break; }
    case 'toggle-theme': toggleTheme(); break;
    case 'palette': openPalette(); break;
    case 'palette-item': runPalette(Number(el.dataset.idx)); break;
    case 'assistant-drawer': openAssistantDrawer(); break;
    case 'cart-add': setCartQty(id, (ui.cart.itens[id] || 0) + qtyStep(produto(id))); break;
    case 'cart-inc': setCartQty(id, (ui.cart.itens[id] || 0) + qtyStep(produto(id))); break;
    case 'cart-dec': setCartQty(id, (ui.cart.itens[id] || 0) - qtyStep(produto(id))); break;
    case 'cart-remove': setCartQty(id, 0); break;
    case 'cart-cat':
      ui.cart.categoria = el.dataset.filter;
      document.querySelectorAll('.cart-chips .chip').forEach((c) => { c.classList.toggle('active', c === el); c.setAttribute('aria-pressed', String(c === el)); });
      renderCartGrid();
      break;
    case 'cart-step': cartStep(Number(el.dataset.step)); break;
    case 'cart-submit': submitCart(el); break;
    case 'pick-scan': startScanner(Number(id)); break;
    case 'pick-undo': delete ui.picking.s[id]; savePick(); redrawPicking(); break;
    case 'pick-finish': finishPick(el); break;
    case 'demo-login': doLogin(el.dataset.email, el.dataset.senha); break;
    case 'logout': logout(); break;
    case 'session': sessionModal(); break;
    case 'alerts': avisosModal(); break;
    case 'avisos-lidos': await marcarAvisos(); avisosModal(); break;
    case 'avisos-envios': avisosEnviosModal(); break;
    case 'avisos-gerar': {
      el.disabled = true;
      const r = await guard(() => api('/api/avisos/gerar', { method: 'POST' }));
      if (r) { toast(r.ignorado ? 'Uma verificação já está em andamento.' : `${plural(r.novos, 'aviso novo', 'avisos novos')} · ${plural(r.resolvidos, 'resolvido', 'resolvidos')}.`); await marcarAvisos([]); avisosModal(); }
      else el.disabled = false;
      break;
    }
    case 'aviso-abrir': {
      marcarAvisos([Number(id)]);
      if (el.dataset.go === 'conta') paymentModal(el.dataset.ref);
      else if (el.dataset.go === 'order') orderDetail(el.dataset.ref);
      else { closeModal(); location.hash = '#/estoque'; }
      break;
    }
    case 'repeat-order': {
      const o = ui.portal?.pedidos_para_repetir.find((x) => x.id === Number(id));
      if (!o) break;
      const itens = Object.fromEntries(o.itens.map((i) => [i.produto_id, i.quantidade_milesimos / 1000]));
      const fora = o.itens.filter((i) => !produto(i.produto_id)).length;
      await newOrderModal(null, itens);
      if (fora) toast(`${plural(fora, 'item saiu', 'itens saíram')} do catálogo e ficou de fora.`);
      break;
    }
    case 'new-order-product': newOrderModal(id); break;
    case 'print': window.print(); break;
    case 'insights-refresh': carregarInsights(true); break;
    case 'ask-assistant': openAssistantDrawer(el.dataset.text); break;
    case 'report-tipo': ui.relatorio.tipo = id; render(); break;
    case 'report-preset': {
      const [ini, fim] = periodoPreset(el.dataset.filter);
      Object.assign(ui.relatorio, { ini, fim, preset: el.dataset.filter });
      render();
      break;
    }
    case 'view-rbac': rbacModal(); break;
    case 'share-form': shareFormModal(); break;
    case 'copy-link': toast((await copyText(el.dataset.url)) ? 'Link copiado. Cole na conversa com o cliente.' : 'Não foi possível copiar; selecione o link manualmente.'); break;
    case 'order': orderDetail(id); break;
    case 'conta': paymentModal(id); break;
    case 'client': clientModal(id); break;
    case 'product': productModal(id); break;
    case 'product-image': {
      const main = $('.product-gallery-main');
      if (main) main.innerHTML = productImg(produto(id) || { nome: 'Produto' }, el.dataset.src);
      document.querySelectorAll('.product-gallery-thumbs button').forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
      break;
    }
    case 'request-product':
      if (can('pedidos:criar')) newOrderModal(id);
      else { closeModal(); location.hash = `#/solicitar?produto=${id}`; }
      break;
    case 'new-order': newOrderModal(); break;
    case 'new-client': newClientModal(); break;
    case 'stock-entry': stockModal(); break;
    case 'loss': lossModal(el); break;
    case 'add-item': {
      const form = el.closest('form');
      form.querySelector('#form-items').insertAdjacentHTML('beforeend', itemRow(state.produtos[0]?.id));
      updateItemsTotal(form);
      break;
    }
    case 'remove-item': {
      const form = el.closest('form');
      if (form.querySelectorAll('.form-item').length > 1) el.closest('.form-item').remove();
      updateItemsTotal(form);
      break;
    }
    case 'fefo': fefoGuide(id); break;
    case 'advance': {
      el.disabled = true;
      const ok = await guard(() => api(`/api/pedidos/${id}/transicao`, { method: 'POST', body: { status: el.dataset.status } }));
      if (ok) await afterChange(`Pedido avançou para ${STATUS[el.dataset.status][0]}.`, () => orderDetail(id));
      else el.disabled = false;
      break;
    }
    case 'cancel-order': cancelModal(id); break;
    case 'approve-quote': approveModal(id, el.dataset.rev); break;
    case 'refuse-quote': {
      const ok = await guard(() => api(`/api/pedidos/${id}/orcamentos/${el.dataset.rev}/recusar`, { method: 'POST', body: {} }));
      if (ok) await afterChange('Recusa registrada. Envie uma nova revisão ou cancele o pedido.', () => orderDetail(id));
      break;
    }
    case 'reorder': {
      const novo = await guard(() => api(`/api/pedidos/${id}/recompra`, { method: 'POST', body: { chave_idempotencia: uuid() } }));
      if (novo) await afterChange('Recompra criada com os preços atuais da tabela do cliente.', () => orderDetail(novo.id));
      break;
    }
    case 'reverse': reverseModal(id, el.dataset.conta); break;
    case 'order-filter': ui.pedidoFiltro = el.dataset.filter; render(); break;
    case 'inbox-tab': ui.caixaFila = el.dataset.filter; render(); break;
    case 'assumir': {
      el.disabled = true;
      const ok = await guard(() => api(`/api/pedidos/${id}/assumir`, { method: 'POST', body: {} }));
      if (ok) await afterChange('Atendimento no seu nome.', () => orderDetail(id));
      else el.disabled = false;
      break;
    }
    case 'finance-filter': ui.financeFiltro = el.dataset.filter; render(); break;
    case 'client-type': ui.clienteTipo = el.dataset.filter; render(); break;
    case 'catalog-chip': ui.catalogo.categoria = el.dataset.filter; ui.catalogo.limite = 20; render(); break;
    case 'catalog-extra': ui.catalogo.extra = ui.catalogo.extra === el.dataset.filter ? '' : el.dataset.filter; ui.catalogo.limite = 20; render(); break;
    case 'catalog-more': ui.catalogo.limite = Math.min(100, ui.catalogo.limite + 20); render(); break;
    case 'catalog-clear': ui.catalogo = { busca: '', categoria: 'todos', ordenar: 'loja', limite: 20, extra: '' }; render(); break;
    case 'export': {
      const res = await api(el.dataset.path, { raw: true }).catch(() => null);
      if (!res?.ok) { toast('Falha na exportação.'); return; }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await res.blob());
      link.download = el.dataset.nome;
      link.click();
      break;
    }
    case 'run-api': runApi(ui.apiExemplos[Number(el.dataset.idx)]); break;
    case 'chat-suggest': sendChat(el.dataset.text); break;
    case 'dismiss-banner': {
      localStorage.setItem(BANNER_OFF, '1');
      const b = el.closest('.official-banner');
      if (REDUCED()) b.remove(); else { b.classList.add('is-leaving'); b.addEventListener('animationend', () => b.remove(), { once: true }); }
      toast('Apresentação oculta. Ela continua em Sobre a empresa.');
      break;
    }
    case 'chat-reset':
      ui.chat = []; ui.chatSessao = null;
      sessionStorage.removeItem('es_chat'); sessionStorage.removeItem('es_chat_sessao');
      if (modalVariant() === 'drawer') refreshChat(); else render();
      break;
    case 'public-again': render(); break;
    default: break;
  }
});

let searchTimer;
document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.id === 'order-search') {
    ui.pedidoBusca = t.value;
    const board = $('#board');
    const cols = boardColumns(board.dataset.custom === 'true');
    board.style.gridTemplateColumns = `repeat(${cols.count}, minmax(232px, 1fr))`;
    board.innerHTML = cols.html;
  }
  if (t.id === 'catalog-search') {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { ui.catalogo.busca = t.value; ui.catalogo.limite = 20; ui.focus = 'catalog-search'; render(); }, 350);
  }
  if (t.id === 'palette-input') { palette.sel = 0; renderPalette(t.value); }
  if (t.id === 'cart-search') { ui.cart.busca = t.value; renderCartGrid(); }
  if (t.dataset.cartField) {
    const campo = t.dataset.cartField;
    if (campo.startsWith('pers.')) ui.cart.pers[campo.slice(5)] = t.value; else ui.cart[campo] = t.value;
    if (['vencimento_em', 'frete', 'desconto'].includes(campo)) simulateCart(350);
  }
  if (t.matches('[data-pick-weight]')) {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => checkPickWeight(t.closest('form')), 300);
  }
  const form = t.closest('form');
  if (form && form.id === 'public-form') updateItemsTotal(form);
  if (form && form.id === 'freight-form') atualizarTotalCotacao(form);
  if (t.matches('[data-weight]')) {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      const esperado = Number(form.peso_esperado_gramas.value);
      const aferido = Number(form.peso_aferido_gramas.value);
      const box = $('#weight-result');
      if (!esperado || !aferido) { box.innerHTML = ''; return; }
      const r = await api('/api/estoque/conferencia-peso', { method: 'POST', body: { peso_esperado_gramas: esperado, peso_aferido_gramas: aferido } }).catch(() => null);
      if (r) box.innerHTML = `<div class="note ${r.valido ? '' : 'red'}">${r.valido ? '✓' : '⚠️'} ${esc(r.mensagem)} · diferença de ${r.diffPercent}% (${r.divergenciaGramas} g)</div>`;
    }, 300);
  }
});

document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.id === 'catalog-sort') { ui.catalogo.ordenar = t.value; render(); }
  if (t.id === 'cart-cliente') { ui.cart.cliente_id = Number(t.value); ui.cart.sim = null; simulateCart(0); }
  if (t.dataset.cartQty) setCartQty(t.dataset.cartQty, String(t.value).replace(',', '.'));
  if (t.dataset.cartField && ['condicao', 'tipo'].includes(t.dataset.cartField)) { renderCartSide(); simulateCart(0); }
  const form = t.closest('form');
  if (form && form.id === 'public-form') updateItemsTotal(form);
});

document.addEventListener('submit', async (ev) => {
  const form = ev.target;
  ev.preventDefault();
  const f = formData(form);
  const submit = form.querySelector('[type=submit]');
  if (submit) submit.disabled = true;
  try {
    switch (form.id) {
      case 'login-form': await doLogin(f.email, f.senha, form); break;
      case 'public-form': await submitPublic(form); break;
      case 'client-search-form': ui.clienteBusca = f.busca || ''; await render(); break;
      case 'report-form':
        if (!f.ini || !f.fim || f.ini > f.fim) { toast('Escolha um período válido: a data inicial vem antes da final.'); break; }
        Object.assign(ui.relatorio, { ini: f.ini, fim: f.fim, preset: '' });
        await render();
        break;
      case 'quote-form': {
        const ok = await api(`/api/pedidos/${form.dataset.id}/orcamentos`, { method: 'POST', body: { valor_centavos: Math.round(Number(f.valor) * 100), detalhes: f.detalhes } }).catch((e) => formError(form, e.message));
        if (ok) await afterChange('Revisão de orçamento enviada ao cliente.', () => orderDetail(form.dataset.id));
        break;
      }
      case 'freight-form': {
        const c = (v) => Math.round(Number(String(v || 0).replace(',', '.')) * 100);
        if (f.frete === undefined || f.frete === '') { formError(form, 'Informe o frete. Para retirada ou frete grátis, use 0.'); break; }
        const body = { frete_centavos: c(f.frete), desconto_centavos: c(f.desconto), adicional_centavos: c(f.adicional), modalidade: f.modalidade, prazo_entrega_dias: f.prazo === undefined || f.prazo === '' ? null : Number(f.prazo), validade_horas: f.validade || null, observacao: f.observacao || null };
        const ok = await api(`/api/pedidos/${form.dataset.id}/cotacoes`, { method: 'POST', body }).catch((e) => formError(form, e.message));
        if (ok) await afterChange('Cotação enviada. O cliente foi avisado.', () => orderDetail(form.dataset.id));
        break;
      }
      case 'order-chat-form': {
        const interna = form.interna.checked;
        const d = await api(`/api/pedidos/${form.dataset.id}/mensagens`, { method: 'POST', body: { texto: f.texto, interna } }).catch((e) => formError(form, e.message));
        if (d) { pintarConversa(d); toast(interna ? 'Nota interna registrada.' : 'Mensagem enviada ao cliente.'); $('#order-chat-text')?.focus(); }
        break;
      }
      case 'approve-form': {
        const ok = await api(`/api/pedidos/${form.dataset.id}/orcamentos/${form.dataset.rev}/aprovar`, { method: 'POST', body: { evidencia: f.evidencia } }).catch((e) => formError(form, e.message));
        if (ok) await afterChange('Orçamento aprovado; valor incluído no total.', () => orderDetail(form.dataset.id));
        break;
      }
      case 'cancel-form': {
        const ok = await api(`/api/pedidos/${form.dataset.id}/transicao`, { method: 'POST', body: { status: 'cancelado', motivo: f.motivo } }).catch((e) => formError(form, e.message));
        if (ok) await afterChange('Pedido cancelado; reservas liberadas.', () => orderDetail(form.dataset.id));
        break;
      }
      case 'payment-form': {
        const conta = form.dataset.conta;
        const ok = await api('/api/financeiro/pagamentos', { method: 'POST', body: { conta_receber_id: Number(conta), valor_centavos: Math.round(Number(f.valor) * 100), meio: f.meio, referencia: f.referencia || null, chave_idempotencia: f.chave_idempotencia } }).catch((e) => formError(form, e.message));
        if (ok) await afterChange('Recebimento registrado.', () => paymentModal(conta));
        break;
      }
      case 'reverse-form': {
        const ok = await api(`/api/financeiro/pagamentos/${form.dataset.id}/estorno`, { method: 'POST', body: { motivo: f.motivo } }).catch((e) => formError(form, e.message));
        if (ok) await afterChange('Pagamento estornado; saldo reaberto.', () => paymentModal(form.dataset.conta));
        break;
      }
      case 'client-form': {
        const body = { nome: f.nome, tipo: f.tipo, telefone: f.telefone || null, email: f.email || null, documento: f.documento || null, preferencias: f.preferencias || null, canal_origem_id: Number(f.canal_origem_id),
          endereco: f.cep && f.logradouro ? { cep: f.cep, logradouro: f.logradouro, numero: f.numero, bairro: f.bairro, cidade: f.cidade, uf: f.uf } : null };
        const ok = await api('/api/clientes', { method: 'POST', body }).catch((e) => formError(form, e.message));
        if (ok) { closeModal(); await afterChange('Cliente cadastrado.', () => clientModal(ok.id)); }
        break;
      }
      case 'credit-form': {
        const ok = await api(`/api/clientes/${form.dataset.id}`, { method: 'PATCH', body: { fiado_autorizado: form.fiado_autorizado.checked, limite_credito_centavos: Math.round(Number(f.limite || 0) * 100) } }).catch((e) => toast(e.message));
        if (ok) await afterChange('Política de crédito atualizada.', () => clientModal(form.dataset.id));
        break;
      }
      case 'stock-form': {
        const body = {
          produto_id: Number(f.produto_id), produtor_id: Number(f.produtor_id), codigo: f.codigo, localizacao: f.localizacao,
          quantidade: Number(String(f.quantidade).replace(',', '.')), custo_unitario_centavos: Math.round(Number(f.custo || 0) * 100),
          fabricado_em: f.fabricado_em || null, validade_em: f.validade_em || null,
          peso_esperado_gramas: f.peso_esperado_gramas ? Number(f.peso_esperado_gramas) : null,
          peso_aferido_gramas: f.peso_aferido_gramas ? Number(f.peso_aferido_gramas) : null,
          divergencia_justificativa: f.divergencia_justificativa || null,
        };
        const ok = await api('/api/estoque/lotes', { method: 'POST', body }).catch((e) => formError(form, e.message));
        if (ok) { closeModal(); await afterChange(`Lote ${f.codigo} cadastrado e liberado.`); }
        break;
      }
      case 'loss-form': {
        const body = { quantidade: Number(String(f.quantidade).replace(',', '.')), motivo: `${f.motivo_tipo}: ${f.notas}`, chave_idempotencia: uuid() };
        const ok = await api(`/api/estoque/lotes/${form.dataset.id}/perdas`, { method: 'POST', body }).catch((e) => formError(form, e.message));
        if (ok) { closeModal(); await afterChange('Perda registrada para auditoria.'); }
        break;
      }
      case 'chat-form': { const input = $('#chat-input'); const text = input.value; input.value = ''; await sendChat(text); $('#chat-input')?.focus(); break; }
      default:
        if (form.classList.contains('pick-form')) await confirmPick(form);
        break;
    }
  } finally {
    if (submit?.isConnected) submit.disabled = false;
  }
});

document.addEventListener('keydown', (ev) => {
  if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k' && state.token && $('.site-header')) {
    ev.preventDefault();
    if (modalVariant() === 'palette') closeModal(); else openPalette();
    return;
  }
  if (ev.target.id === 'palette-input' && palette.items.length) {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      palette.sel = (palette.sel + (ev.key === 'ArrowDown' ? 1 : -1) + palette.items.length) % palette.items.length;
      renderPalette(ev.target.value);
      return;
    }
    if (ev.key === 'Enter') { ev.preventDefault(); runPalette(palette.sel); return; }
  }
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches?.('.ticket[role="button"]')) { ev.preventDefault(); ev.target.click(); return; }
  if (ev.key === 'Escape' && $('.modal')) closeModal();
});

// Quadro: arrastar o cartão para uma etapa permitida (atualização otimista; a API decide e o quadro volta se recusar).
let drag = null;
function endDrag() {
  if (!drag) return;
  drag.el.classList.remove('is-dragging');
  $('#board')?.classList.remove('is-dragging');
  document.querySelectorAll('#board .column').forEach((c) => c.classList.remove('drop-ok', 'drop-no', 'drop-origin', 'drop-hover'));
  drag = null;
}
function redrawBoard() {
  const board = $('#board');
  if (!board) return;
  const cols = boardColumns(board.dataset.custom === 'true');
  board.style.gridTemplateColumns = `repeat(${cols.count}, minmax(232px, 1fr))`;
  board.innerHTML = cols.html;
}
function confirmDelivery(o) {
  openModal(modalHead('ENTREGA COM ENCANTO', `Confirmar entrega de ${esc(o.numero)}`)
    + `<p class="subtitle modal-intro">${esc(o.cliente_nome)} · ${o.total_centavos != null ? brl(o.total_centavos) : ''}</p>
    <div class="note amber">A baixa final dos lotes reservados acontece agora, uma única vez. Confirme somente com o pedido entregue ao cliente.</div>
    <div class="modal-footer"><button class="btn" data-action="close">Voltar</button><button class="btn primary" data-action="advance" data-id="${o.id}" data-status="entregue">${icon('check')}Confirmar entrega e dar baixa</button></div>`);
}
async function moveOrder(o, para, el, col) {
  if (para === 'entregue') { confirmDelivery(o); return; }
  col.querySelector('.empty')?.remove();
  col.querySelector('.column-head').after(el);
  el.classList.add('is-moving');
  document.querySelectorAll('#board .column').forEach((c) => { c.querySelector('.column-head small').textContent = c.querySelectorAll('.ticket').length; });
  try {
    await api(`/api/pedidos/${o.id}/transicao`, { method: 'POST', body: { status: para } });
    await afterChange(`${o.numero} avançou para ${STATUS[para][0]}.`);
  } catch (err) {
    toast(err.message);
    redrawBoard();
    const volta = $(`#board .ticket[data-id="${o.id}"]`);
    volta?.classList.add('shake');
  }
}
document.addEventListener('dragstart', (ev) => {
  const el = ev.target.closest?.('.ticket[draggable="true"]');
  if (!el) return;
  const o = ui.pedidos.find((x) => x.id === Number(el.dataset.id));
  if (!o) return;
  drag = { o, el, targets: dropTargets(o) };
  ev.dataTransfer.effectAllowed = 'move';
  ev.dataTransfer.setData('text/plain', o.numero);
  requestAnimationFrame(() => el.classList.add('is-dragging'));
  $('#board')?.classList.add('is-dragging');
  document.querySelectorAll('#board .column').forEach((c) => {
    c.classList.add(drag.targets.includes(c.dataset.stage) ? 'drop-ok' : c.dataset.stage === o.status ? 'drop-origin' : 'drop-no');
  });
});
document.addEventListener('dragover', (ev) => {
  if (!drag) return;
  const col = ev.target.closest?.('.column.drop-ok');
  if (!col) return;
  ev.preventDefault();
  ev.dataTransfer.dropEffect = 'move';
  document.querySelectorAll('#board .drop-hover').forEach((c) => c !== col && c.classList.remove('drop-hover'));
  col.classList.add('drop-hover');
});
document.addEventListener('dragleave', (ev) => {
  const col = ev.target.closest?.('.column');
  if (col && !col.contains(ev.relatedTarget)) col.classList.remove('drop-hover');
});
document.addEventListener('drop', (ev) => {
  if (!drag) return;
  const col = ev.target.closest?.('.column.drop-ok');
  if (!col) return;
  ev.preventDefault();
  const { o, el } = drag;
  endDrag();
  moveOrder(o, col.dataset.stage, el, col);
});
document.addEventListener('dragend', endDrag);

// Fotos remotas indisponíveis (sem internet ou bloqueio do CDN) viram um marcador com a inicial do produto.
document.addEventListener('error', (ev) => {
  const img = ev.target;
  if (!(img instanceof HTMLImageElement) || !img.dataset.fallback) return;
  const holder = document.createElement('span');
  holder.className = 'img-fallback';
  holder.setAttribute('role', 'img');
  holder.setAttribute('aria-label', `${img.alt || 'Produto'} · foto indisponível`);
  holder.innerHTML = `<b>${esc(img.dataset.fallback)}</b><small>Foto indisponível</small>`;
  img.replaceWith(holder);
}, true);

window.addEventListener('hashchange', () => {
  closeModal();
  ui.pedidoBusca = '';
  ui.pedidoFiltro = 'todos';
  if (location.hash.startsWith('#/painel')) { location.hash = '#/visao-geral'; return; }
  render();
  window.scrollTo(0, 0);
});

render();
