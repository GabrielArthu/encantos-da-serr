/* Configuração, tema, utilitários, vocabulário do fluxo, estado, chamada à API e componentes. */
'use strict';

const API = window.API_URL || `${location.protocol}//${location.hostname}:4000`;
const THEME_KEY = 'encantos-erp-tema';
const LOGO = 'assets/official/logo.webp';
const LOCAL_PHOTOS = 13; // p1..p13.webp ficam no projeto; os demais vêm do CDN da loja

// ---------------------------------------------------------------------------
// Tema
// ---------------------------------------------------------------------------
const readTheme = () => { try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; } catch { return 'light'; } };
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#1d140e' : '#523420');
}
applyTheme(readTheme());

// ---------------------------------------------------------------------------
// Utilitários
// ---------------------------------------------------------------------------
const $ = (s, root = document) => root.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (c) => (Number(c || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const qtdNum = (m) => (Number(m || 0) / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const qtd = (m, u = '') => `${qtdNum(m)}${u ? ` ${esc(u)}` : ''}`;
const date = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR') : 'A combinar');
const short = (d) => (d ? date(d).slice(0, 5) : '—');
const datetime = (d) => (d ? new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const todayISO = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const REDUCED = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const paths = {
  mountain: 'M2 18 9 5l5 9 3-5 5 9H2Zm5-9 2 3 2-3',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  board: 'M3 4h18v16H3zM9 4v16M15 4v16M5 8h2M11 8h2M17 8h2',
  spark: 'm12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3a4 4 0 0 1 0 8M22 21v-2a4 4 0 0 0-3-3.8M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  box: 'm3 7 9-5 9 5v10l-9 5-9-5V7Zm0 0 9 5 9-5M12 12v10M7.5 4.5l9 5',
  wallet: 'M3 6h17v15H3V6Zm0 0V3h14v3M16 11h5v5h-5z',
  leaf: 'M20 3c-12-2-18 4-14 12s17 3 14-12ZM4 21l12-13',
  arrow: 'M4 12h16m-5-5 5 5-5 5',
  plus: 'M12 5v14M5 12h14',
  search: 'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
  down: 'm6 9 6 6 6-6',
  clock: 'M12 7v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  check: 'm5 12 4 4L19 6',
  alert: 'm12 3 10 18H2L12 3Zm0 6v5M12 17v.2',
  link: 'm10 13 4-4M8 16l-1 1a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m0 2 1-1a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0',
  close: 'm6 6 12 12M6 18 18 6',
  play: 'm8 4 13 8-13 8V4Z',
  refresh: 'M20 7v5h-5M4 17v-5h5M20 12a8 8 0 0 0-14-6M4 12a8 8 0 0 0 14 6',
  menu: 'M3 6h18M3 12h18M3 18h18',
  chart: 'M4 19V5M4 19h17M9 15v-4M14 15V7M19 15v-7',
  message: 'M21 12a9 9 0 0 1-9 9c-2 0-3-.5-4.5-1L3 21l1-4.5A9 9 0 1 1 21 12Z',
  receipt: 'M5 3h14v18l-3-2-4 2-4-2-3 2V3Zm4 5h6M9 12h6',
  download: 'M12 4v11m-4-4 4 4 4-4M5 19h14',
  printer: 'M7 9V4h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v6H7z',
  repeat: 'M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4',
  lock: 'M19 11H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2Zm-7 4v3M7 11V7a5 5 0 0 1 10 0v4',
  compass: 'm14.8 9.2-2.3 5.6-5.6 2.3 2.3-5.6 5.6-2.3ZM12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  terminal: 'M4 17l6-5-6-5m8 10h8',
  share: 'M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z',
  sun: 'M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  cart: 'M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6M10 21a1 1 0 1 1-2 0 1 1 0 0 1 2 0M19 21a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
  camera: 'M3 8h4l2-3h6l2 3h4v12H3V8Zm9 9a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  scale: 'M12 3v18M5 21h14M6 7h12M6 7l-3 7a3 3 0 0 0 6 0L6 7Zm12 0-3 7a3 3 0 0 0 6 0l-3-7',
  minus: 'M5 12h14',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  route: 'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM6 15V9a4 4 0 0 1 4-4h6M18 9v6a4 4 0 0 1-4 4H8',
};
const icon = (name) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[name] || paths.box}"/></svg>`;

// ---------------------------------------------------------------------------
// Vocabulário do fluxo (Estrada Real)
// ---------------------------------------------------------------------------
const STATUS = {
  novo: ['Marco Zero (Novo)', 'blue'],
  analise: ['Curadoria (Análise)', 'amber'],
  orcamento: ['Orçamento (Personalizado)', 'purple'],
  aguardando_pagamento: ['Acerto (Aguard. pagamento)', 'amber'],
  separacao: ['Na Tulha (Separação)', 'purple'],
  pronto: ['Pronto na Porteira', 'green'],
  transito: ['Na Estrada (Em trânsito)', 'blue'],
  entregue: ['Entregue com Encanto', 'gray'],
  cancelado: ['Cancelado', 'red'],
};
const STAGES = ['novo', 'analise', 'orcamento', 'aguardando_pagamento', 'separacao', 'pronto', 'transito', 'entregue'];
const STAGE_SHORT = { novo: 'Marco Zero', analise: 'Curadoria', orcamento: 'Orçamento', aguardando_pagamento: 'Acerto', separacao: 'Na Tulha', pronto: 'Na Porteira', transito: 'Na Estrada', entregue: 'Entregue' };
const STAGE_TITLES = { novo: '🚩 Marco Zero', analise: '⚖️ Curadoria', orcamento: '✧ Orçamento', aguardando_pagamento: '💰 Acerto', separacao: '🧺 Na Tulha', pronto: '📦 Na Porteira', transito: '🐎 Na Estrada', entregue: '🏡 Entregue' };
// Espelham TRANSITIONS e TRANSITION_ROLES da API só para exibir botões e destinos de arraste; quem valida é a API.
const TRANSITIONS = {
  novo: ['analise', 'cancelado'], analise: ['orcamento', 'aguardando_pagamento', 'cancelado'], orcamento: ['aguardando_pagamento', 'cancelado'],
  aguardando_pagamento: ['separacao', 'cancelado'], separacao: ['pronto', 'cancelado'], pronto: ['transito', 'cancelado'], transito: ['entregue'],
};
const TRANSITION_ROLES = {
  analise: ['atendimento'], orcamento: ['atendimento'], aguardando_pagamento: ['atendimento'],
  separacao: ['financeiro', 'atendimento'], pronto: ['operacoes'], transito: ['operacoes'], entregue: ['operacoes'], cancelado: ['atendimento'],
};
const FIN = { pendente: ['A vencer', 'amber'], parcial: ['Parcial', 'blue'], vencida: ['Vencido', 'red'], quitada: ['Quitado', 'green'] };
const VALIDADE = { bloqueado: ['Bloqueado (≤ 7 dias)', 'red'], alerta: ['Atenção (≤ 15 dias)', 'amber'], ok: ['Liberado', 'green'] };
const MEIOS = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', transferencia: 'Transferência', boleto: 'Boleto' };
// Baixa automática da loja em modo demonstração: aparece no histórico, mas não é um meio que alguém escolhe.
const meioNome = (m) => MEIOS[m] || (m === 'demonstracao' ? 'Demonstração' : m);

const badge = (text, tone = 'gray') => `<span class="badge ${tone}">${esc(text)}</span>`;
const statusBadge = (s) => (STATUS[s] ? `<span class="badge stage" data-stage="${s}">${esc(STATUS[s][0])}</span>` : badge(s, 'gray'));
const finBadge = (s) => (FIN[s] ? badge(...FIN[s]) : '');
const validadeBadge = (s) => (VALIDADE[s] ? badge(...VALIDADE[s]) : '');

const DEMO_USERS = [
  ['administrador', 'admin@encantosdaserra.com.br', 'admin123', 'Administrador Geral'],
  ['atendimento', 'atendimento@encantosdaserra.com.br', 'operador123', 'Atendimento & Comercial'],
  ['operacoes', 'estoque@encantosdaserra.com.br', 'operador123', 'Operações (Estoque & Compras)'],
  ['financeiro', 'financeiro@encantosdaserra.com.br', 'operador123', 'Gestão Financeira'],
  ['cliente_b2b', 'compras@emporioraizes.com.br', 'operador123', 'Empório Raízes (B2B)'],
  ['produtor', 'contato@familiaoliveira.com.br', 'operador123', 'Família Oliveira (Produtor)'],
];

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
const state = {
  token: localStorage.getItem('es_token'),
  user: JSON.parse(localStorage.getItem('es_user') || 'null'),
  canais: [], categorias: [], perfis: [], produtos: [], empresa: null,
  alerts: null,
};
const ui = {
  pedidoFiltro: 'todos', pedidoBusca: '', pedidos: [],
  financeFiltro: 'abertas',
  catalogo: { busca: '', categoria: 'todos', ordenar: 'loja', limite: 20, extra: '' },
  clienteBusca: '', clienteTipo: '',
  apiLast: null,
  chat: JSON.parse(sessionStorage.getItem('es_chat') || '[]'),
  chatSessao: sessionStorage.getItem('es_chat_sessao') || null,
};

const can = (perm) => { const p = state.user?.permissoes || []; return p.includes('*') || p.includes(perm); };
const perfil = () => state.user?.perfil;
const isInternal = () => state.user?.tipo === 'interno';
const isClient = () => perfil() === 'cliente_b2b';
const isSupplier = () => perfil() === 'produtor';
const canMove = (para) => perfil() === 'administrador' || (TRANSITION_ROLES[para] || []).includes(perfil());
const perfilNome = (id) => state.perfis.find((p) => p.id === id)?.nome || id;

async function api(path, { method = 'GET', body, raw, auth = true } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth && state.token ? { Authorization: `Bearer ${state.token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (raw) return res;
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && state.token && path !== '/api/auth/login') {
    logout();
    throw new Error('Sessão expirada. Entre novamente.');
  }
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  return data;
}

function toast(t) {
  const el = $('#toast');
  el.textContent = t;
  el.classList.add('show');
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => el.classList.remove('show'), 4500);
}

async function guard(fn, okMsg) {
  try {
    const r = await fn();
    if (okMsg) toast(okMsg);
    return r;
  } catch (err) {
    toast(err.message);
    return undefined;
  }
}

function formData(form) {
  const out = {};
  for (const [k, v] of new FormData(form).entries()) out[k] = typeof v === 'string' ? v.trim() : v;
  return out;
}
function formError(form, msg) {
  const el = form.querySelector('.form-error');
  if (el) el.textContent = msg; else toast(msg);
}

// ---------------------------------------------------------------------------
// Imagens e marca
// ---------------------------------------------------------------------------
const produto = (id) => state.produtos.find((p) => p.id === Number(id));
function productSrc(p, i = 0) {
  if (!p) return '';
  if (i === 0 && p.id <= LOCAL_PHOTOS) return `assets/official/p${p.id}.webp`;
  return p.imagens?.[i] || p.imagens?.[0] || '';
}
function productImg(p, src = productSrc(p), cls = '') {
  const nome = p?.nome || 'Produto';
  const letter = nome.trim().charAt(0).toUpperCase();
  if (!src) return `<span class="img-fallback" role="img" aria-label="${esc(nome)} · foto indisponível"><b>${esc(letter)}</b><small>Foto indisponível</small></span>`;
  return `<img${cls ? ` class="${cls}"` : ''} src="${esc(src)}" alt="${esc(nome)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-fallback="${esc(letter)}">`;
}
const productThumb = (pid, nome) => `<div class="product-icon official-thumb">${productImg(produto(pid) || { nome })}</div>`;
const officialLogo = (cls = 'official-logo') => `<img class="${cls}" src="${LOGO}" alt="Logotipo oficial do Empório Encantos da Serra">`;
const extLink = (url, text, cls = 'text-link') => `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${text} ${icon('arrow')}</a>`;

// ---------------------------------------------------------------------------
// Componentes do protótipo
// ---------------------------------------------------------------------------
const pageHeading = (kicker, title, sub, buttons = '') =>
  `<div class="page-heading"><div><div class="eyebrow">${kicker}</div><h1>${title}</h1><p class="subtitle">${sub}</p></div>${buttons ? `<div class="actions">${buttons}</div>` : ''}</div>`;
const button = (text, action, ico = 'plus', cls = 'primary', extra = '') => `<button class="btn ${cls}" data-action="${action}" ${extra}>${icon(ico)}${text}</button>`;
function sparkline(values) {
  if (!values?.length || values.every((v) => !v)) return '';
  const w = 120;
  const h = 32;
  const max = Math.max(...values);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - 3 - (v / max) * (h - 6)).toFixed(1)}`).join(' ');
  return `<svg class="sparkline" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,${h} ${pts} ${w},${h}"/><polyline points="${pts}"/></svg>`;
}
/** trend: { serie, atual, anterior, label, fmt } — série de 14 dias e comparação dos últimos 30 dias com os 30 anteriores. */
function trendLine(t) {
  if (!t || t.atual == null) return '';
  const fmt = t.fmt || String;
  let delta = '<span class="delta flat">sem período anterior para comparar</span>';
  if (t.anterior) {
    const pct = Math.round(((t.atual - t.anterior) / t.anterior) * 100);
    delta = `<span class="delta ${pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat'}">${pct > 0 ? '▲' : pct < 0 ? '▼' : '='} ${Math.abs(pct)}% vs. 30 dias anteriores</span>`;
  } else if (!t.atual) delta = '';
  return `<div class="metric-trend" title="Últimos 14 dias">${sparkline(t.serie)}<div><span class="trend-value">${esc(t.label)} em 30 dias: <b>${fmt(t.atual)}</b></span>${delta}</div></div>`;
}
const metric = (title, value, foot, ico, trend) =>
  `<div class="metric"><div class="metric-top">${title}${icon(ico)}</div><div class="metric-value money">${value}</div>${trendLine(trend)}<div class="metric-foot">${foot}</div></div>`;
const segregated = (html) => `<div class="segregated-banner">${icon('shield')}<div>${html}</div></div>`;
const empty = (t) => `<div class="empty">${t}</div>`;

/** variant: 'palette' (centralizado), 'cart' (largo) ou 'drawer' (estreito); sem variante é o painel lateral do protótipo. */
function openModal(content, variant = '') {
  stopScanner();
  $('#modal-root').innerHTML = `<div class="modal-backdrop${variant ? ` is-${variant}` : ''}" data-action="backdrop"><section class="modal${variant ? ` modal-${variant}` : ''}" role="dialog" aria-modal="true" aria-labelledby="dialog-title" tabindex="-1">${content}</section></div>`;
  document.body.style.overflow = 'hidden';
  $('.modal').focus();
}
function closeModal() {
  stopScanner();
  if (!$('#modal-root').innerHTML) return;
  $('#modal-root').innerHTML = '';
  document.body.style.overflow = '';
}
const modalVariant = () => ['palette', 'cart', 'drawer'].find((v) => $(`.modal-${v}`)) || '';
const modalHead = (eyebrow, title) =>
  `<div class="modal-header"><div><span class="eyebrow">${eyebrow}</span><h2 id="dialog-title">${title}</h2></div><button class="icon-button" data-action="close" aria-label="Fechar">${icon('close')}</button></div>`;
