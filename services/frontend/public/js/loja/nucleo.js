/* Loja do cliente: configuração, utilitários, estado, sessão própria (separada do ERP), carrinho e rotas. */
'use strict';

// Ensaio local: loja.html?api=4010 usa a API de teste de scripts/loja-ensaio.sh. Só vale em localhost, com sessão e carrinho próprios.
const PORTA_ENSAIO = (() => {
  const p = new URLSearchParams(location.search).get('api') || '';
  return ['localhost', '127.0.0.1'].includes(location.hostname) && /^\d{4,5}$/.test(p) ? p : null;
})();
if (PORTA_ENSAIO) document.documentElement.dataset.ensaio = PORTA_ENSAIO;
const API = window.API_URL || `${location.protocol}//${location.hostname}:${PORTA_ENSAIO || 4000}`;
const LOGO = 'assets/official/logo.webp';
const FOTOS_LOCAIS = 13; // p1..p13.webp ficam no projeto; as demais vêm do CDN da loja
// Chaves próprias: a sessão da loja nunca reaproveita o token do ERP (es_token), nem o contrário.
const SUFIXO = PORTA_ENSAIO ? `_${PORTA_ENSAIO}` : '';
const CHAVE_SESSAO = `es_loja_sessao${SUFIXO}`;
const CHAVE_CARRINHO = `es_loja_carrinho${SUFIXO}`;
const CHAVE_ENVIO = `es_loja_envio${SUFIXO}`;
const CHAVE_RETORNO = `es_loja_retorno${SUFIXO}`;
const CHAVE_ASSISTENTE = `es_loja_assistente${SUFIXO}`;

// ---------------------------------------------------------------------------
// Utilitários
// ---------------------------------------------------------------------------
const $ = (s, raiz = document) => raiz.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (c) => (Number(c || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const dataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' às') : '');
const dataCurta = (d) => (d ? new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`);
const ler = (chave, armazem = localStorage) => { try { return JSON.parse(armazem.getItem(chave) || 'null'); } catch { return null; } };
const gravar = (chave, valor, armazem = localStorage) => { try { valor == null ? armazem.removeItem(chave) : armazem.setItem(chave, JSON.stringify(valor)); } catch { /* armazenamento cheio ou bloqueado: segue só em memória */ } };

const tracos = {
  loja: 'M3 10 5 4h14l2 6M4 10v10h16V10M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M9 20v-6h6v6',
  carrinho: 'M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6M10 21a1 1 0 1 1-2 0 1 1 0 0 1 2 0M19 21a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
  pedidos: 'M5 3h14v18l-3-2-4 2-4-2-3 2V3Zm4 5h6M9 12h6',
  conta: 'M20 21a8 8 0 0 0-16 0M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  busca: 'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  mais: 'M12 5v14M5 12h14',
  menos: 'M5 12h14',
  voltar: 'M20 12H4m5 5-5-5 5-5',
  seta: 'M4 12h16m-5-5 5 5-5 5',
  fechar: 'm6 6 12 12M6 18 18 6',
  ok: 'm5 12 4 4L19 6',
  alerta: 'm12 3 10 18H2L12 3Zm0 6v5M12 17v.2',
  relogio: 'M12 7v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  faisca: 'm12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z',
  conversa: 'M21 12a9 9 0 0 1-9 9c-2 0-3-.5-4.5-1L3 21l1-4.5A9 9 0 1 1 21 12Z',
  enviar: 'm4 12 16-8-6 16-2-7-8-1Z',
  caminhao: 'M3 6h11v10H3zM14 9h4l3 3v4h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  cadeado: 'M19 11H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2Zm-7 4v3M7 11V7a5 5 0 0 1 10 0v4',
  lixo: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  sair: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  recibo: 'M5 3h14v18l-3-2-4 2-4-2-3 2V3Zm4 5h6M9 12h6M9 16h3',
};
const icone = (nome) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${tracos[nome] || tracos.loja}"/></svg>`;

function avisar(texto) {
  const el = $('#aviso');
  el.textContent = texto;
  el.classList.add('visivel');
  clearTimeout(window.avisoTimer);
  window.avisoTimer = setTimeout(() => el.classList.remove('visivel'), 5000);
}

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
const loja = {
  config: null, produtos: [], categorias: [], recomendados: null,
  sessao: ler(CHAVE_SESSAO),
  carrinho: (ler(CHAVE_CARRINHO) || []).filter((i) => Number.isInteger(i?.id) && i.q > 0),
  resumo: null, conta: null, pedidos: null, pedido: null,
  filtro: { busca: '', categoria: 'todos', pronta: false, ordenar: 'loja' },
  cadastro: { passo: 1, dados: { preferencias: { categorias: [], ocasioes: [], evitar: [] } }, verificacao: null },
  senha: { verificacao: null, email: '' },
  envio: { recado: '', personalizar: false, personalizacao: '', ocasiao: '', texto_cartao: '', maioridade: false },
  voltarPara: null, ocupado: false,
};
const logado = () => Boolean(loja.sessao?.token);
// Modo demonstração: o aceite da cotação aprova o pedido e nenhum pagamento é cobrado.
const semCobranca = () => loja.config?.pagamento === 'demonstracao';
const produtoPorId = (id) => loja.produtos.find((p) => p.id === Number(id));
const produtoPorSlug = (slug) => loja.produtos.find((p) => p.slug === slug);

// ---------------------------------------------------------------------------
// Sessão: token curto (15 min) e renovação de uso único, guardada só neste navegador
// ---------------------------------------------------------------------------
function salvarSessao(s) {
  loja.sessao = s ? { token: s.token, renovacao: s.renovacao, cliente: s.cliente } : null;
  gravar(CHAVE_SESSAO, loja.sessao);
}
function encerrarSessao() {
  salvarSessao(null);
  loja.resumo = null; loja.conta = null; loja.pedidos = null; loja.pedido = null; loja.recomendados = null;
}
function expiraEm(token) {
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000; } catch { return 0; }
}
let renovando = null;
/** Troca a renovação por um token novo. Uma aba por vez: a renovação é de uso único e o reuso encerra todas as sessões. */
function renovarSessao() {
  if (!loja.sessao?.renovacao) return Promise.resolve(false);
  if (renovando) return renovando;
  const usada = loja.sessao.renovacao;
  const trocar = async () => {
    const atual = ler(CHAVE_SESSAO);
    if (!atual) { loja.sessao = null; return false; }
    if (atual.renovacao !== usada) { loja.sessao = atual; return true; } // outra aba já renovou
    try {
      const r = await fetch(`${API}/api/loja/sessao/renovar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ renovacao: usada }) });
      if (!r.ok) return false;
      salvarSessao(await r.json());
      return true;
    } catch { return false; }
  };
  renovando = (navigator.locks ? navigator.locks.request('es-loja-renovar', trocar) : trocar()).finally(() => { renovando = null; });
  return renovando;
}

async function api(caminho, { method = 'GET', body, auth = true, repetida = false } = {}) {
  if (auth && loja.sessao?.token && expiraEm(loja.sessao.token) - Date.now() < 20000) await renovarSessao();
  let res;
  try {
    res = await fetch(API + caminho, {
      method,
      headers: { 'Content-Type': 'application/json', ...(auth && loja.sessao?.token ? { Authorization: `Bearer ${loja.sessao.token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Sem conexão com a loja. Confira a internet e tente de novo.');
  }
  const dados = await res.json().catch(() => ({}));
  if (res.status === 401 && auth && loja.sessao && !repetida && !caminho.startsWith('/api/loja/sessao')) {
    if (await renovarSessao()) return api(caminho, { method, body, auth, repetida: true });
    encerrarSessao();
    loja.voltarPara = location.hash.slice(1) || '/';
    ir('/entrar');
    throw new Error('Sua sessão terminou. Entre novamente.');
  }
  if (!res.ok) {
    const erro = new Error(dados.error || (res.status === 429 ? 'Muitas tentativas. Aguarde um pouco e tente de novo.' : `Erro ${res.status}`));
    erro.status = res.status;
    throw erro;
  }
  return dados;
}

/** Executa uma ação com o botão travado; erro vira aviso na tela. */
async function tentar(fn, botao) {
  if (loja.ocupado) return undefined;
  loja.ocupado = true;
  botao?.setAttribute('aria-busy', 'true');
  if (botao) botao.disabled = true;
  try {
    return await fn();
  } catch (err) {
    avisar(err.message);
    return undefined;
  } finally {
    loja.ocupado = false;
    if (botao?.isConnected) { botao.disabled = false; botao.removeAttribute('aria-busy'); }
  }
}

// ---------------------------------------------------------------------------
// Carrinho (fica no aparelho; o preço que vale é o do envio do pedido)
// ---------------------------------------------------------------------------
const passo = (p) => (p?.unidade === 'kg' ? 0.5 : 1);
const quantidadeNoCarrinho = (id) => loja.carrinho.find((i) => i.id === Number(id))?.q || 0;
const totalDeItens = () => loja.carrinho.length;
function itensDoCarrinho() {
  return loja.carrinho.map((i) => ({ ...i, produto: produtoPorId(i.id) })).filter((i) => i.produto);
}
const subtotalDoCarrinho = () => itensDoCarrinho().reduce((s, i) => s + Math.round(i.produto.preco_centavos * i.q), 0);
function definirQuantidade(id, q) {
  const p = produtoPorId(id);
  if (!p) return;
  const max = loja.config?.limites?.quantidade || 99;
  const valor = Math.min(max, Math.round(q / passo(p)) * passo(p));
  const item = loja.carrinho.find((i) => i.id === p.id);
  if (valor <= 0) loja.carrinho = loja.carrinho.filter((i) => i.id !== p.id);
  else if (item) item.q = valor;
  else {
    if (loja.carrinho.length >= (loja.config?.limites?.itens || 30)) { avisar('O carrinho chegou ao limite de produtos diferentes. Para pedidos maiores, fale com a equipe.'); return; }
    loja.carrinho.push({ id: p.id, q: valor });
  }
  gravar(CHAVE_CARRINHO, loja.carrinho);
  gravar(CHAVE_ENVIO, null, sessionStorage); // carrinho mudou: o próximo envio é outro pedido
}
function esvaziarCarrinho() {
  loja.carrinho = [];
  gravar(CHAVE_CARRINHO, null);
  gravar(CHAVE_ENVIO, null, sessionStorage);
  loja.envio = { recado: '', personalizar: false, personalizacao: '', ocasiao: '', texto_cartao: '', maioridade: false };
}
/** Mesmo identificador enquanto o carrinho não muda: tocar duas vezes em "Enviar" não cria dois pedidos. */
function chaveDoEnvio() {
  let chave = ler(CHAVE_ENVIO, sessionStorage);
  if (!chave) { chave = uuid(); gravar(CHAVE_ENVIO, chave, sessionStorage); }
  return chave;
}
const qtdTexto = (q, p) => (p?.unidade === 'kg' ? `${String(q).replace('.', ',')} kg` : String(q));

// ---------------------------------------------------------------------------
// Imagens
// ---------------------------------------------------------------------------
function fotoDe(p, i = 0) {
  if (!p) return '';
  if (i === 0 && p.id <= FOTOS_LOCAIS) return `assets/official/p${p.id}.webp`;
  return p.imagens?.[i] || p.imagens?.[0] || '';
}
function imagem(p, src = fotoDe(p), tamanho = 320, prioridade = false) {
  const nome = p?.nome || 'Produto';
  const letra = esc(nome.trim().charAt(0).toUpperCase());
  if (!src) return `<span class="sem-foto" role="img" aria-label="${esc(nome)}, foto indisponível"><b>${letra}</b></span>`;
  return `<img src="${esc(src)}" alt="${esc(nome)}" width="${tamanho}" height="${tamanho}" ${prioridade ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" referrerpolicy="no-referrer" data-letra="${letra}">`;
}

// ---------------------------------------------------------------------------
// Rotas (hash): #/ · #/produto/slug · #/carrinho · #/entrar · #/cadastro · #/senha · #/pedidos · #/pedido/id · #/conta
// ---------------------------------------------------------------------------
function rota() {
  const [, nome = '', parametro = ''] = (location.hash.replace(/^#/, '') || '/').split('/');
  return { nome: nome || 'inicio', parametro: decodeURIComponent(parametro) };
}
function ir(caminho) {
  if (location.hash === `#${caminho}`) render();
  else location.hash = caminho;
}
const PRIVADAS = ['pedidos', 'pedido', 'conta'];
