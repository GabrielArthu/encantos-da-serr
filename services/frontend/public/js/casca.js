/* Navegação por perfil, alertas, casca da aplicação, login e sessão. */
'use strict';

// ---------------------------------------------------------------------------
// Navegação por perfil
// ---------------------------------------------------------------------------
const ROUTE_PERM = {
  'visao-geral': null, catalogo: null, empresa: null, api: null,
  pedidos: 'pedidos:ver', personalizados: 'personalizados:gerir', clientes: 'clientes:ver', estoque: 'estoque:ver',
  financeiro: 'financeiro:ver', fornecedores: 'produtores:ver', assistente: 'chat', separacao: 'estoque:movimentar',
  relatorios: 'pedidos:ver', fatura: 'financeiro:ver', atendimento: 'pedidos:criar',
};
const ROUTE_LABELS = {
  'visao-geral': 'Visão geral', catalogo: 'Catálogo', pedidos: 'Pedidos', personalizados: 'Personalizados', clientes: 'Clientes', estoque: 'Estoque',
  financeiro: 'Financeiro', fornecedores: 'Produção', assistente: 'Assistente', empresa: 'Sobre a empresa', api: 'Console da API', separacao: 'Separação guiada',
  relatorios: 'Relatórios', fatura: 'Segunda via da fatura', atendimento: 'Caixa de entrada',
};
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
function navFor() {
  const all = [
    ['visao-geral', 'grid', 'Visão geral'], ['atendimento', 'message', 'Caixa de entrada'], ['catalogo', 'leaf', 'Catálogo'], ['pedidos', 'board', 'Pedidos'],
    ['personalizados', 'spark', 'Personalizados'], ['clientes', 'users', 'Clientes'], ['estoque', 'box', 'Estoque'],
    ['financeiro', 'wallet', 'Financeiro'], ['relatorios', 'chart', 'Relatórios'], ['fornecedores', 'compass', 'Produção'], ['assistente', 'message', 'Assistente'],
    ['empresa', 'mountain', 'Sobre a empresa'], ['api', 'terminal', 'Console da API'],
  ];
  const by = {
    cliente_b2b: [['visao-geral', 'grid', 'Painel B2B'], ['catalogo', 'leaf', 'Catálogo Atacado'], ['pedidos', 'board', 'Meus Pedidos'], ['financeiro', 'wallet', 'Minhas Faturas & Fiado'], ['relatorios', 'chart', 'Minhas Compras'], ['empresa', 'mountain', 'Sobre a Empresa']],
    produtor: [['visao-geral', 'grid', 'Painel do Produtor'], ['estoque', 'box', 'Remessas & Lotes'], ['fornecedores', 'compass', 'Minha Capacidade'], ['catalogo', 'leaf', 'Catálogo Oficial'], ['empresa', 'mountain', 'Sobre a Empresa']],
    atendimento: [['visao-geral', 'grid', 'Visão geral'], ['atendimento', 'message', 'Caixa de entrada'], ['pedidos', 'board', 'Pedidos'], ['catalogo', 'leaf', 'Catálogo'], ['personalizados', 'spark', 'Personalizados'], ['clientes', 'users', 'Clientes'], ['relatorios', 'chart', 'Relatórios'], ['empresa', 'mountain', 'Sobre a empresa'], ['api', 'terminal', 'Console da API']],
    operacoes: [['visao-geral', 'grid', 'Visão geral'], ['separacao', 'check', 'Separação guiada'], ['estoque', 'box', 'Estoque & Reposição'], ['pedidos', 'board', 'Expedição'], ['fornecedores', 'compass', 'Produtores & Compras'], ['relatorios', 'chart', 'Relatórios'], ['catalogo', 'leaf', 'Catálogo']],
    financeiro: [['visao-geral', 'grid', 'Visão geral'], ['financeiro', 'wallet', 'Financeiro & Fiado'], ['pedidos', 'board', 'Pedidos & Faturamento'], ['clientes', 'users', 'Clientes & Crédito'], ['relatorios', 'chart', 'Relatórios'], ['assistente', 'message', 'Assistente financeiro'], ['api', 'terminal', 'Console da API']],
  };
  return (by[perfil()] || all).filter(([id]) => !ROUTE_PERM[id] || can(ROUTE_PERM[id]));
}
const route = () => (location.hash.slice(1).split('?')[0] || '/visao-geral').replace(/^\//, '');

async function loadAlerts() {
  const out = { blocked: [], attention: [], late: [], pendingCustom: [], openOrders: 0, inbox: 0, inboxLate: 0 };
  const jobs = [];
  // Fila da loja: fretes a cotar e mensagens sem resposta aparecem no menu de quem atende.
  if (isInternal() && can('pedidos:criar')) jobs.push(api('/api/atendimento/caixa').then((c) => { out.inbox = c.contagem.cotacoes + c.contagem.mensagens + c.contagem.excecoes; out.inboxLate = c.contagem.atrasadas; }));
  if (can('estoque:ver')) {
    jobs.push(api('/api/estoque/alertas').then((a) => {
      out.blocked = a.validade.filter((l) => l.status_validade === 'bloqueado');
      out.attention = a.validade.filter((l) => l.status_validade === 'alerta');
      out.reposicao = a.reposicao || [];
    }));
  }
  if (can('financeiro:ver')) jobs.push(api('/api/financeiro/contas-receber?status=vencida').then((c) => { out.late = c; }));
  if (can('pedidos:ver')) {
    jobs.push(api('/api/pedidos?ativos=true').then((p) => {
      out.openOrders = p.length;
      if (can('personalizados:gerir')) out.pendingCustom = p.filter((o) => o.tipo === 'personalizado' && ['analise', 'orcamento'].includes(o.status) && o.orcamento_status !== 'aprovado');
    }));
  }
  await Promise.all(jobs.map((j) => j.catch(() => null)));
  return out;
}
const alertCount = (a) => a.blocked.length + a.attention.length + a.late.length + a.pendingCustom.length;

function alertRows(a) {
  const rows = [];
  const lotLink = can('estoque:ver') ? `<a class="text-link" href="#/estoque">Conferir lote ${icon('arrow')}</a>` : '';
  a.blocked.forEach((l) => rows.push(`<div class="alert-row"><div class="alert-symbol red">${icon('alert')}</div><div><strong>Lote no limite de validade (até 7 dias)</strong><p>${esc(l.produto_nome)} · ${esc(l.codigo)}<br>Vence em ${short(l.validade_em)} · ${qtdNum(l.saldo_milesimos)} un. bloqueadas para novos pedidos</p>${lotLink}</div></div>`));
  a.attention.forEach((l) => rows.push(`<div class="alert-row"><div class="alert-symbol">${icon('clock')}</div><div><strong>Lote em atenção (até 15 dias)</strong><p>${esc(l.produto_nome)} · ${esc(l.codigo)}<br>Vence em ${short(l.validade_em)} · priorize na separação (FEFO)</p>${lotLink}</div></div>`));
  a.late.forEach((r) => rows.push(`<div class="alert-row"><div class="alert-symbol red">${icon('wallet')}</div><div><strong>${isClient() ? 'Fatura vencida' : 'Conta vencida'}</strong><p>Pedido ${esc(r.pedido_numero)}${isClient() ? '' : ` · ${esc(r.cliente_nome)}`}<br>Venceu em ${short(r.vencimento_em)} · saldo de ${brl(r.saldo_centavos)}</p><button class="text-link" data-action="conta" data-id="${r.id}">Ver recebimentos ${icon('arrow')}</button></div></div>`));
  a.pendingCustom.forEach((o) => rows.push(`<div class="alert-row"><div class="alert-symbol">${icon('spark')}</div><div><strong>${o.orcamento_status === 'enviado' ? 'Orçamento aguardando o cliente' : 'Personalizado sem orçamento'}</strong><p>${esc(o.numero)} · ${esc(o.cliente_nome)}<br>Entrega desejada em ${short(o.entrega_prevista_em)}</p><button class="text-link" data-action="order" data-id="${o.id}">Abrir pedido ${icon('arrow')}</button></div></div>`));
  return rows;
}

function shell(content, r) {
  const nav = navFor();
  const a = state.alerts || { blocked: [], attention: [], late: [], pendingCustom: [], openOrders: 0, inbox: 0, inboxLate: 0 };
  const dark = document.documentElement.dataset.theme === 'dark';
  const apiLink = nav.find(([id]) => id === 'api');
  const navLink = ([id, ico, label]) => `
    <a class="nav-item" href="#/${id}"${id === r ? ' aria-current="page"' : ''}>${icon(ico)}${label}
      ${id === 'pedidos' && a.openOrders ? `<span class="nav-count" title="${plural(a.openOrders, 'pedido em aberto', 'pedidos em aberto')}">${a.openOrders}</span>` : ''}
      ${id === 'atendimento' && a.inbox ? `<span class="nav-count${a.inboxLate ? ' late' : ''}" title="${plural(a.inbox, 'item aguardando', 'itens aguardando')} a equipe${a.inboxLate ? ` · ${a.inboxLate} fora do prazo` : ''}">${a.inbox}</span>` : ''}
    </a>`;
  return `
  <button class="skip-link" data-action="skip">Pular para o conteúdo</button>
  <header class="site-header">
    <div class="header-bar">
      <a class="brand" href="#/visao-geral">${officialLogo('brand-logo')}<div class="brand-name">Encantos da Serra<small>ESTRADA REAL · ERP</small></div></a>
      ${isClient() && state.empresa ? `<address class="header-contacts" aria-label="Contato do Empório">${contactItems()}</address>` : ''}
      <div class="header-actions">
        <button class="header-button palette-trigger" data-action="palette" aria-label="Buscar e executar ações (${IS_MAC ? 'Command' : 'Control'} + K)">${icon('search')}<span>Buscar</span><kbd>${IS_MAC ? '⌘' : 'Ctrl'} K</kbd></button>
        <button class="role-badge-pill" data-action="session" title="Sessão e perfil" aria-label="Sessão. Perfil ativo: ${esc(state.user.perfil_nome)}">${icon('users')}<span>${state.user.nome === state.user.perfil_nome ? esc(state.user.nome) : `${esc(state.user.nome)} · ${esc(state.user.perfil_nome)}`}</span></button>
        ${bellButton()}
        <button class="header-button menu-toggle" data-action="menu" aria-label="Menu principal" aria-expanded="false" aria-controls="main-menu">${icon('menu')}</button>
      </div>
    </div>
    <nav class="site-nav" id="main-menu" aria-label="Menu principal">
      ${nav.filter(([id]) => id !== 'api').map(navLink).join('')}
      <details class="more-options">
        <summary class="nav-item">Mais opções</summary>
        <div class="more-options-panel">
          ${can('pedidos:criar') && isInternal() ? `<button class="nav-item" data-action="share-form">${icon('share')}Compartilhar formulário</button>` : ''}
          ${apiLink ? navLink(apiLink) : ''}
          ${can('estoque:movimentar') && !nav.some(([id]) => id === 'separacao') ? navLink(['separacao', 'check', 'Separação guiada']) : ''}
          <button class="nav-item" data-action="view-rbac">${icon('shield')}Matriz de Permissões</button>
          <a class="nav-item" href="loja.html" target="_blank" rel="noopener">${icon('cart')}Loja do cliente</a>
          <a class="nav-item" href="#/solicitar">${icon('link')}Formulário público</a>
          <button class="nav-item" data-action="toggle-theme" aria-pressed="${dark}">${icon(dark ? 'sun' : 'moon')}${dark ? 'Tema claro' : 'Tema escuro'}</button>
          <button class="nav-item" data-action="logout">${icon('logout')}Sair</button>
        </div>
      </details>
    </nav>
  </header>
  <main class="main" id="conteudo" tabindex="-1">
    <div class="content">
      ${content}
      <footer class="page-footer">
        <span>Circuito da Estrada Real · Feito para valorizar quem produz e encantar quem recebe.</span>
        <span>Projeto de Engenharia da Computação · ERP Encantos da Serra v2</span>
      </footer>
    </div>
  </main>
  ${can('chat') && r !== 'assistente' ? `<button class="assistant-fab" data-action="assistant-drawer" aria-label="Abrir o assistente financeiro">${icon('message')}<span>Assistente</span></button>` : ''}`;
}

function contactItems() {
  const e = state.empresa;
  if (!e) return '';
  return `
    <div><span>Telefone</span><a href="tel:+55${esc(e.telefone.replace(/\D/g, ''))}">${esc(e.telefone)}</a></div>
    <div><span>WhatsApp</span>${extLink(e.whatsapp_url, esc(e.whatsapp))}</div>
    <div><span>E-mail</span><a href="mailto:${esc(e.email)}">${esc(e.email)}</a></div>
    <div><span>Instagram</span>${extLink(e.instagram_url, esc(e.instagram))}</div>`;
}

function forbiddenPage(r) {
  const p = state.perfis.find((x) => x.id === perfil());
  return `
  <section class="forbidden-screen">
    <div class="forbidden-icon">${icon('lock')}</div>
    <div class="eyebrow">SEGURANÇA & GOVERNANÇA DE DADOS (403)</div>
    <h2>Acesso restrito ao módulo</h2>
    <p>O perfil <strong>${esc(state.user.perfil_nome)}</strong> não possui permissão para acessar o módulo <code>#/${esc(r)}</code>. A API aplica a mesma regra: a tela apenas antecipa a resposta.</p>
    <div class="forbidden-box">
      <strong>Restrições ativas para este perfil:</strong>
      <ul>${(p?.restricoes || []).map((x) => `<li>${esc(x)}</li>`).join('') || '<li>Sem restrições cadastradas.</li>'}</ul>
      <p class="forbidden-note">Dados estratégicos de estoque, custos de terceiros e finanças do empório ficam isolados de perfis externos ou com escopo restrito.</p>
    </div>
    <div class="actions forbidden-actions">
      <a class="btn primary" href="#/visao-geral">Voltar para o painel permitido</a>
      <button class="btn soft" data-action="view-rbac">${icon('shield')} Consultar matriz de permissões</button>
    </div>
  </section>`;
}

// ---------------------------------------------------------------------------
// Acesso (login) e sessão
// ---------------------------------------------------------------------------
function loginPage() {
  return `
  <main class="login-page" id="conteudo" tabindex="-1">
    <section class="login-card">
      <div class="login-brand">${officialLogo('public-logo')}<div><small>ESTRADA REAL · ERP</small><h1>Encantos da Serra</h1></div></div>
      <form id="login-form" novalidate>
        <label>E-mail<input name="email" type="email" required autocomplete="username" placeholder="voce@encantosdaserra.com.br"></label>
        <label>Senha<input name="senha" type="password" required autocomplete="current-password"></label>
        <div class="form-error" role="alert"></div>
        <button class="btn primary submit-wide" type="submit">Entrar ${icon('arrow')}</button>
      </form>
      <div class="modal-section">
        <span class="field-label">Perfis de demonstração</span>
        <div class="demo-users">${DEMO_USERS.map(([, e, s, l]) => `<button class="btn soft small" data-action="demo-login" data-email="${e}" data-senha="${s}">${icon('users')}${esc(l)}</button>`).join('')}</div>
      </div>
      <div class="login-foot">
        <a class="text-link" href="#/solicitar">Sou cliente: fazer um pedido ${icon('arrow')}</a>
        <button class="text-link" data-action="toggle-theme">${icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}Alternar tema</button>
      </div>
    </section>
  </main>`;
}

async function doLogin(email, senha, form) {
  try {
    const r = await api('/api/auth/login', { method: 'POST', body: { email, senha }, auth: false });
    state.token = r.token;
    state.user = r.usuario;
    localStorage.setItem('es_token', r.token);
    localStorage.setItem('es_user', JSON.stringify(r.usuario));
    ui.chat = []; ui.chatSessao = null;
    sessionStorage.removeItem('es_chat'); sessionStorage.removeItem('es_chat_sessao');
    closeModal();
    if (location.hash === '#/visao-geral') render(); else location.hash = '#/visao-geral';
    toast(`Bem-vindo(a), ${r.usuario.nome}.`);
  } catch (err) {
    if (form) formError(form, err.message); else toast(err.message);
  }
}

function logout() {
  state.token = null;
  state.user = null;
  localStorage.removeItem('es_token');
  localStorage.removeItem('es_user');
  sessionStorage.removeItem('es_chat');
  sessionStorage.removeItem('es_chat_sessao');
  closeModal();
  location.hash = '#/login';
}

function sessionModal() {
  const u = state.user;
  openModal(modalHead('SESSÃO & PERFIS', 'Quem está navegando no ERP?')
    + `<p class="subtitle modal-intro">Login real com JWT: menus, dados e ações mudam conforme o perfil, e a API recusa o que o perfil não pode fazer. Para demonstrar, entre com outro perfil.</p>
    <div class="profile-list">
      ${DEMO_USERS.map(([id, email, senha, label]) => {
        const sel = email === u.email;
        const p = state.perfis.find((x) => x.id === id);
        return `<div class="profile-option${sel ? ' selected' : ''}">
          <div class="rbac-identity"><div class="avatar avatar-lg">${esc(initials(label))}</div>
            <div><strong>${esc(label)} ${sel ? badge('Sessão ativa', 'green') : ''}</strong>
              <span class="profile-role">${esc(email)} · ${p?.tipo === 'interno' ? 'Equipe interna' : id === 'cliente_b2b' ? 'Cliente B2B' : 'Produtor (fictício)'}</span>
              <p>${esc(p?.descricao || '')}</p></div></div>
          <button class="btn ${sel ? 'soft' : 'primary'}" data-action="demo-login" data-email="${email}" data-senha="${senha}" ${sel ? 'disabled' : ''}>${sel ? 'Em uso' : 'Entrar como'}</button>
        </div>`;
      }).join('')}
    </div>
    <div class="modal-footer">
      <button class="text-link" data-action="view-rbac">${icon('shield')} Ver matriz de permissões</button>
      <button class="btn danger" data-action="logout">${icon('logout')}Sair</button>
    </div>`);
}

function rbacModal() {
  openModal(modalHead('SEGURANÇA & GOVERNANÇA', 'Matriz de atribuições e permissões')
    + `<p class="subtitle modal-intro">Permissões aplicadas pela API em cada rota (não só na interface). Perfis externos têm escopo por cliente ou por produtor.</p>
    <div class="rbac-grid">
      ${state.perfis.map((p) => {
        const demo = DEMO_USERS.find(([id]) => id === p.id);
        const ativo = p.id === perfil();
        return `<div class="rbac-card">
          <div class="rbac-card-header">
            <div class="rbac-identity"><div class="avatar avatar-lg">${esc(initials(p.nome))}</div>
              <div><strong>${esc(p.nome)}</strong>${badge(p.tipo === 'interno' ? 'Equipe interna' : 'Externo', p.tipo === 'interno' ? 'green' : 'amber')}</div></div>
            ${demo ? `<button class="btn soft small" data-action="demo-login" data-email="${demo[1]}" data-senha="${demo[2]}" ${ativo ? 'disabled' : ''}>${ativo ? 'Ativo' : 'Entrar como'}</button>` : ''}
          </div>
          <p class="subtitle">${esc(p.descricao)}</p>
          <div class="rbac-columns">
            <div><span class="field-label allowed-label">✓ Permissões concedidas</span><ul class="rbac-list allowed">${p.permissoes.map((x) => `<li>${esc(x === '*' ? 'Acesso total (inclui crédito e exportação)' : x)}</li>`).join('')}</ul></div>
            <div><span class="field-label denied-label">⛔ Restrições (dados ocultos)</span><ul class="rbac-list denied">${p.restricoes.map((x) => `<li>${esc(x)}</li>`).join('') || '<li>Nenhuma</li>'}</ul></div>
          </div>
        </div>`;
      }).join('')}
    </div>
    <div class="modal-footer"><button class="btn primary" data-action="close">Fechar matriz</button></div>`);
}

function shareFormModal() {
  const link = (id) => `${location.href.split('#')[0]}#/solicitar?canal=${id}`;
  openModal(modalHead('ATENDIMENTO MULTICANAL', 'Compartilhar formulário de pedido')
    + `<p class="subtitle modal-intro">Envie o link na conversa com o cliente. O canal de origem fica registrado no pedido criado pelo formulário.</p>
    <div class="share-list">
      ${state.canais.map((c) => `<div class="share-row">
        <div class="share-info"><strong>${icon(c.nome === 'WhatsApp' ? 'message' : c.nome === 'Instagram' ? 'spark' : 'link')}${esc(c.nome)}</strong>
          <input class="share-url" value="${esc(link(c.id))}" readonly aria-label="Link do formulário para ${esc(c.nome)}"></div>
        <div class="actions"><button class="btn soft small" data-action="copy-link" data-url="${esc(link(c.id))}">${icon('copy')}Copiar</button><a class="btn small" href="#/solicitar?canal=${c.id}">Abrir</a></div>
      </div>`).join('')}
    </div>
    <div class="note">O pedido entra no Marco Zero com o canal escolhido. O cliente é reaproveitado pelo telefone ou e-mail; fiado nunca é concedido pelo formulário.</div>`);
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const area = document.createElement('textarea');
    area.value = text; area.className = 'screen-reader';
    document.body.appendChild(area); area.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* sem área de transferência */ }
    area.remove();
    return ok;
  }
}
