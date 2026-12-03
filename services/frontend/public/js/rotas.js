/* Carregamento (esqueletos) e roteamento. */
'use strict';

// ---------------------------------------------------------------------------
// Carregamento (esqueletos) e roteamento
// ---------------------------------------------------------------------------
function skeleton(r) {
  const sk = (cls) => `<div class="sk ${cls}"></div>`;
  const quadro = ['pedidos', 'personalizados'].includes(r);
  const corpo = quadro
    ? `<div class="sk-board">${`<div class="sk-col">${sk('sk-line short')}${sk('sk-card')}${sk('sk-card short')}</div>`.repeat(5)}</div>`
    : `<div class="metrics">${`<div class="metric">${sk('sk-line short')}${sk('sk-value')}${sk('sk-line')}</div>`.repeat(4)}</div>
       <div class="panel sk-panel">${sk('sk-line short')}${sk('sk-row').repeat(5)}</div>`;
  return `<div class="skeleton-page" aria-busy="true"><span class="screen-reader" role="status">Carregando ${esc(ROUTE_LABELS[r] || 'a página')}…</span>
    ${sk('sk-kicker')}${sk('sk-title')}${sk('sk-sub')}${corpo}</div>`;
}

const VIEWS = {
  'visao-geral': viewDashboard, catalogo: viewCatalog, pedidos: () => viewBoard(false), personalizados: () => viewBoard(true),
  clientes: viewClients, estoque: viewInventory, financeiro: viewFinance, fornecedores: viewProducers,
  empresa: viewCompany, assistente: viewAssistant, api: viewApiConsole, separacao: viewPicking,
  relatorios: viewReports, fatura: viewInvoice, atendimento: viewInbox,
};

async function bootPublic() {
  if (state.produtos.length && state.empresa && state.canais.length) return;
  const [empresa, produtos, canais, categorias] = await Promise.all([api('/api/publico/empresa', { auth: false }), api('/api/produtos?limite=100&ordenar=loja', { auth: false }), api('/api/canais', { auth: false }), api('/api/categorias', { auth: false })]);
  Object.assign(state, { empresa, produtos: produtos.itens, canais, categorias });
}

let renderSeq = 0;
async function render() {
  const seq = ++renderSeq;
  const app = $('#app');
  const r = route();
  try {
    await bootPublic();
  } catch {
    app.innerHTML = `<main class="login-page"><section class="login-card">${empty('Não foi possível conectar à API. Verifique se o serviço está em execução na porta 4000.')}<button class="btn primary submit-wide" data-action="retry">Tentar novamente</button></section></main>`;
    return;
  }
  if (r === 'solicitar') {
    app.innerHTML = publicPage();
    ui.lastRoute = r;
    document.title = 'Encantos da Serra · Seu pedido';
    updateItemsTotal($('#public-form'));
    return;
  }
  if (!state.token || r === 'login') {
    if (state.token) { location.hash = '#/visao-geral'; return; }
    app.innerHTML = loginPage();
    ui.lastRoute = r;
    document.title = 'Encantos da Serra · Acesso';
    return;
  }
  if (!state.perfis.length) state.perfis = await api('/api/perfis').catch(() => []);
  if (!VIEWS[r]) { location.hash = '#/visao-geral'; return; }
  const mudouRota = ui.lastRoute !== r;
  // Esqueleto só se a tela demorar: evita piscar em carregamentos rápidos.
  const skeletonTimer = mudouRota && $('.site-header') ? setTimeout(() => {
    const area = $('#conteudo .content');
    if (!area || seq !== renderSeq) return;
    area.innerHTML = skeleton(r);
    document.querySelectorAll('.site-nav [aria-current="page"]').forEach((a) => a.removeAttribute('aria-current'));
    $(`.site-nav a[href="#/${r}"]`)?.setAttribute('aria-current', 'page');
  }, 120) : null;
  state.alertsP = loadAlerts();
  const avisosP = api('/api/avisos/contagem').catch(() => null);
  const allowed = navFor().some(([id]) => id === r) || (r === 'api' && isInternal()) || (r === 'separacao' && can('estoque:movimentar'))
    || (r === 'fatura' && can('financeiro:ver'));
  let content;
  try {
    content = allowed ? await VIEWS[r]() : forbiddenPage(r);
  } catch (err) {
    content = `<div class="note red">${esc(err.message)}</div>`;
  }
  state.alerts = await state.alertsP;
  state.avisos = (await avisosP) || state.avisos;
  clearTimeout(skeletonTimer);
  if (seq !== renderSeq) return;
  const boardScroll = mudouRota ? 0 : $('#board')?.scrollLeft || 0;
  const paint = () => { app.innerHTML = shell(content, r); };
  if (mudouRota && ui.lastRoute && document.startViewTransition && !REDUCED()) {
    await document.startViewTransition(paint).updateCallbackDone.catch(paint);
  } else paint();
  ui.lastRoute = r;
  if (boardScroll && $('#board')) $('#board').scrollLeft = boardScroll;
  document.title = `Encantos da Serra · ${allowed ? ROUTE_LABELS[r] : 'Acesso restrito'}`;
  if (r === 'assistente') refreshChat();
  if (r === 'financeiro' && verInsights()) carregarInsights();
  if (ui.focus) {
    const el = document.getElementById(ui.focus);
    if (el) { el.focus(); const v = el.value; el.value = ''; el.value = v; }
    ui.focus = null;
  }
}
