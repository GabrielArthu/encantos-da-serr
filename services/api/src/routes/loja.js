/**
 * API da loja para o consumidor (B2C). Só aceita o token emitido para a loja; o cliente enxerga apenas a própria
 * conta e os próprios pedidos. O frete nunca é calculado aqui: quem cota é a equipe, pelo ERP.
 */
const express = require('express');
const db = require('../db');
const rules = require('../businessRules');
const { ah, HttpError, toInt } = require('../http');
const { authenticateLoja, optionalLoja } = require('../auth');
const { audit } = require('../services/auditoria');
const conta = require('../services/contaLoja');
const loja = require('../services/loja');
const pagamentos = require('../services/pagamentos');
const { despacharEnvios } = require('../services/avisos');
const { EMPRESA } = require('./publico');

const router = express.Router();
const RAG_URL = process.env.RAG_SERVICE_URL || 'http://localhost:8001';
const RAG_TOKEN = process.env.RAG_INTERNAL_TOKEN || '';

/** Limite simples em memória, por chave (IP, usuário ou e-mail). */
function limitar(nome, { max, janelaMs, chave }) {
  const usos = new Map();
  return (req, res, next) => {
    const k = `${nome}:${chave(req)}`;
    const agora = Date.now();
    const lista = (usos.get(k) || []).filter((t) => agora - t < janelaMs);
    if (lista.length >= max) {
      res.set('Retry-After', String(Math.ceil((janelaMs - (agora - lista[0])) / 1000)));
      return next(new HttpError(429, 'Muitas tentativas em sequência. Aguarde um pouco e tente de novo.'));
    }
    lista.push(agora);
    usos.set(k, lista);
    if (usos.size > 5000) for (const [key, v] of usos) if (!v.some((t) => agora - t < janelaMs)) usos.delete(key);
    next();
  };
}
const porIp = (req) => req.ip;
const porUsuario = (req) => req.user?.id || req.ip;
const MIN = 60 * 1000;
const aposCommit = () => despacharEnvios().catch((err) => console.error('[loja] despacho de avisos falhou:', err.message));

// ---------------------------------------------------------------------------
// Público
// ---------------------------------------------------------------------------
router.get('/config', (req, res) => {
  const h = rules.businessHoursFromEnv();
  const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  res.json({
    empresa: { nome: EMPRESA.nome, whatsapp: EMPRESA.whatsapp, whatsapp_url: EMPRESA.whatsapp_url, email: EMPRESA.email, instagram: EMPRESA.instagram, instagram_url: EMPRESA.instagram_url },
    pagamento: pagamentos.modo(),
    cotacao: { prazo_horas: Math.max(0.5, Number(process.env.COTACAO_PRAZO_HORAS) || 4), validade_horas: Math.max(1, Number(process.env.COTACAO_VALIDADE_HORAS) || 48) },
    atendimento: { inicio: hhmm(h.inicio), fim: hhmm(h.fim), dias: h.dias },
    preferencias: conta.PREFERENCIAS,
    ufs: conta.UFS,
    limites: loja.LIMITES,
    demo: conta.modoDemo(),
  });
});

router.post('/conta', limitar('cadastro', { max: 6, janelaMs: 15 * MIN, chave: porIp }), ah(async (req, res) => {
  res.status(202).json(await conta.iniciarCadastro(req.body));
}));

router.post('/conta/verificar', limitar('verificar', { max: 20, janelaMs: 15 * MIN, chave: porIp }), ah(async (req, res) => {
  res.status(201).json(await conta.concluirCadastro(req.body.verificacao_id, req.body.codigo));
}));

router.post('/sessao', limitar('entrar', { max: 10, janelaMs: 15 * MIN, chave: (req) => `${req.ip}:${String(req.body?.email || '').toLowerCase().slice(0, 120)}` }), ah(async (req, res) => {
  res.json(await conta.entrar(req.body.email, req.body.senha));
}));

router.post('/sessao/renovar', limitar('renovar', { max: 60, janelaMs: 15 * MIN, chave: porIp }), ah(async (req, res) => {
  res.json(await conta.renovar(req.body.renovacao));
}));

router.post('/sessao/sair', ah(async (req, res) => {
  await conta.sair(req.body.renovacao);
  res.json({ ok: true });
}));

router.post('/senha/codigo', limitar('senha', { max: 5, janelaMs: 15 * MIN, chave: porIp }), ah(async (req, res) => {
  res.status(202).json(await conta.pedirTrocaDeSenha(req.body.email));
}));

router.post('/senha/trocar', limitar('trocar', { max: 20, janelaMs: 15 * MIN, chave: porIp }), ah(async (req, res) => {
  res.json(await conta.trocarSenha(req.body.verificacao_id, req.body.codigo, req.body.senha));
}));

// ---------------------------------------------------------------------------
// Recomendações: categorias favoritas, ocasiões e compras anteriores (regras fixas, sem modelo de linguagem)
// ---------------------------------------------------------------------------
const OCASIAO_CATEGORIAS = {
  presentear: ['kits', 'doces', 'bebidas'], churrasco: ['carnes-e-defumados', 'geleias-e-molhos'], cafe_da_tarde: ['doces', 'biscoitos-e-desidratados'],
  receber_amigos: ['queijos-e-iguarias', 'bebidas', 'carnes-e-defumados'], dia_a_dia: ['mucarela', 'queijos-e-iguarias'],
};
const EVITAR_NOME = { carne_suina: /su[ií]n|salam|bacon|carne na lata|picanha/i, pimenta: /pimenta/i };

function recomendar(produtos, preferencias = {}) {
  const fav = new Set(preferencias.categorias || []);
  const ocasioes = (preferencias.ocasioes || []).flatMap((o) => (OCASIAO_CATEGORIAS[o] || []).map((c) => [c, o]));
  const evitar = preferencias.evitar || [];
  return produtos
    .filter((p) => !(evitar.includes('alcool') && p.maior_idade) && !evitar.some((e) => EVITAR_NOME[e]?.test(p.nome)))
    .map((p) => {
      const motivos = [];
      let pontos = p.disponivel ? 1 : 0;
      if (p.vezes_comprado > 0) { pontos += 3; motivos.push('Você já comprou'); }
      if (fav.has(p.categoria_slug)) { pontos += 3; motivos.push(`Você gosta de ${p.categoria_nome}`); }
      const oc = ocasioes.find(([c]) => c === p.categoria_slug);
      if (oc) { pontos += 2; motivos.push(`Bom para ${conta.PREFERENCIAS.ocasioes[oc[1]].toLowerCase()}`); }
      if (evitar.includes('lactose') && /sem lactose/i.test(p.nome)) { pontos += 4; motivos.push('Sem lactose'); }
      if (!motivos.length && p.vendidos > 0) motivos.push('Entre os mais pedidos');
      return { ...p, pontos: pontos + Math.min(2, p.vendidos / 10), motivo: motivos[0] || null };
    })
    .filter((p) => p.motivo)
    .sort((a, b) => b.pontos - a.pontos || a.nome.localeCompare(b.nome))
    .slice(0, 8)
    .map(({ pontos, vendidos, vezes_comprado, ...p }) => p);
}

router.get('/recomendacoes', optionalLoja, ah(async (req, res) => {
  const clienteId = req.user?.cliente_id || null;
  const [{ rows: produtos }, pref] = await Promise.all([
    db.query(`
      SELECT p.id, p.slug, p.nome, p.unidade, p.preco_varejo_centavos AS preco_centavos, p.imagens, p.maior_idade, c.slug AS categoria_slug, c.nome AS categoria_nome,
        COALESCE((SELECT SUM(CASE WHEN l.dias_para_vencer IS NULL OR l.dias_para_vencer > ${rules.EXPIRY_BLOCK_DAYS} THEN GREATEST(l.disponivel_milesimos, 0) ELSE 0 END)
                  FROM vw_lotes_disponibilidade l WHERE l.produto_id = p.id), 0) > 0 AS disponivel,
        (SELECT COUNT(*)::INTEGER FROM itens_pedido i JOIN pedidos pe ON pe.id = i.pedido_id WHERE i.produto_id = p.id AND pe.status <> 'cancelado') AS vendidos,
        (SELECT COUNT(*)::INTEGER FROM itens_pedido i JOIN pedidos pe ON pe.id = i.pedido_id WHERE i.produto_id = p.id AND pe.status <> 'cancelado' AND pe.cliente_id = $1) AS vezes_comprado
      FROM produtos p JOIN categorias c ON c.id = p.categoria_id WHERE p.ativo`, [clienteId]),
    clienteId ? db.query('SELECT preferencias_loja FROM clientes WHERE id = $1', [clienteId]) : { rows: [] },
  ]);
  const preferencias = pref.rows[0]?.preferencias_loja || {};
  res.json({ personalizado: Boolean(clienteId), itens: recomendar(produtos, preferencias) });
}));

// ---------------------------------------------------------------------------
// Assistente de produtos (receitas, harmonizações e dúvidas). Não consulta pedidos, clientes nem financeiro.
// ---------------------------------------------------------------------------
router.post('/assistente', optionalLoja,
  limitar('assistente-ip', { max: 30, janelaMs: 10 * MIN, chave: porIp }),
  limitar('assistente-usuario', { max: 12, janelaMs: MIN, chave: porUsuario }),
  ah(async (req, res) => {
    const pergunta = String(req.body.pergunta || '').trim();
    if (pergunta.length < 2 || pergunta.length > 400) throw new HttpError(400, 'Escreva uma pergunta de até 400 caracteres.');
    const produtoId = req.body.produto_id == null ? null : toInt(req.body.produto_id);
    // Contexto da conversa: a família de produto da resposta anterior ("e como conservar?").
    const familia = /^[a-z_]{2,40}$/.test(String(req.body.familia || '')) ? req.body.familia : null;
    // O que o cliente marcou como "prefiro evitar" no cadastro orienta as sugestões; nada mais da conta vai para o assistente.
    const evitar = req.user?.cliente_id
      ? ((await db.query('SELECT preferencias_loja FROM clientes WHERE id = $1', [req.user.cliente_id])).rows[0]?.preferencias_loja?.evitar || [])
      : [];
    let r;
    try {
      r = await fetch(`${RAG_URL}/api/rag/produtos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Internal-Token': RAG_TOKEN },
        body: JSON.stringify({ question: pergunta, produto_id: produtoId, familia, evitar }),
        signal: AbortSignal.timeout(45000),
      });
    } catch {
      throw new HttpError(503, 'O assistente está indisponível agora. Tente de novo em instantes.');
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new HttpError(r.status >= 500 ? 502 : r.status, data.detail || 'Falha no assistente.');
    await audit(db, 'assistente', 'loja', 'consulta_produto', req.user || null, { intencao: data.intencao, produto_id: data.produto?.id || null, guardrail: data.guardrail?.status, llm: data.llm_used }).catch(() => null);
    res.json(data);
  }));

// ---------------------------------------------------------------------------
// Pagamento: aviso da InfinitePay (sem assinatura) — só vale depois da consulta feita pelo servidor
// ---------------------------------------------------------------------------
router.post('/pagamentos/infinitepay/webhook', limitar('webhook', { max: 120, janelaMs: MIN, chave: porIp }), ah(async (req, res) => {
  const b = req.body || {};
  try {
    const r = await pagamentos.confirmar({ order_nsu: b.order_nsu, transaction_nsu: b.transaction_nsu, slug: b.invoice_slug || b.slug, receipt_url: b.receipt_url });
    if (r.pago) aposCommit();
    res.json({ ok: true, status: r.status });
  } catch (err) {
    // Fora de 2xx a InfinitePay reenvia o aviso; 400 é o que a documentação pede para erro.
    res.status(400).json({ ok: false, error: err.status && err.status < 500 ? err.message : 'Falha ao processar o aviso.' });
  }
}));

// ---------------------------------------------------------------------------
// Área do cliente
// ---------------------------------------------------------------------------
router.use(authenticateLoja);

router.get('/conta', ah(async (req, res) => res.json(await conta.minhaConta(req.user))));
router.patch('/conta', limitar('conta', { max: 20, janelaMs: 10 * MIN, chave: porUsuario }), ah(async (req, res) => res.json(await conta.atualizarConta(req.user, req.body))));

router.get('/resumo', ah(async (req, res) => {
  const lista = await loja.listarDoCliente(req.user.cliente_id);
  res.json({
    nao_lidas: lista.reduce((n, p) => n + p.nao_lidas, 0),
    acoes: lista.filter((p) => p.situacao.tom === 'acao').length,
    abertos: lista.filter((p) => !['entregue', 'cancelado'].includes(p.status)).length,
  });
}));

router.get('/pedidos', ah(async (req, res) => res.json(await loja.listarDoCliente(req.user.cliente_id))));

router.post('/pedidos', limitar('pedido', { max: 8, janelaMs: 10 * MIN, chave: porUsuario }), ah(async (req, res) => {
  const criado = await db.withTransaction((client) => loja.criarPedido(client, req.user, req.body));
  res.status(criado.reaproveitado ? 200 : 201).json(await loja.detalharDoCliente(req.user.cliente_id, criado.id));
}));

router.get('/pedidos/:id', ah(async (req, res) => res.json(await loja.detalharDoCliente(req.user.cliente_id, toInt(req.params.id)))));

/** Toda ação começa conferindo a posse: pedido de outro cliente responde 404, como se não existisse. */
async function meuPedido(req) {
  const id = toInt(req.params.id);
  const { rows } = await db.query("SELECT id FROM pedidos WHERE id = $1 AND cliente_id = $2 AND origem = 'loja'", [id, req.user.cliente_id]);
  if (!rows[0]) throw new HttpError(404, 'Pedido não encontrado.');
  return id;
}
const detalhe = (req, id) => loja.detalharDoCliente(req.user.cliente_id, id);

router.post('/pedidos/:id/mensagens', limitar('mensagem', { max: 20, janelaMs: 10 * MIN, chave: porUsuario }), ah(async (req, res) => {
  const id = await meuPedido(req);
  await db.withTransaction((client) => loja.mensagemDoCliente(client, id, req.body.texto, req.user));
  res.status(201).json(await detalhe(req, id));
}));

router.post('/pedidos/:id/cotacao/:revisao/aceitar', limitar('aceitar', { max: 10, janelaMs: 10 * MIN, chave: porUsuario }), ah(async (req, res) => {
  const id = await meuPedido(req);
  const r = await db.withTransaction((client) => loja.aceitarCotacao(client, id, toInt(req.params.revisao), req.user));
  if (!r.ok) throw new HttpError(409, r.motivo);
  // O link é pedido ao provedor depois do commit; se falhar, o cliente pode tentar de novo na tela do pedido.
  if (r.cobranca_id) await pagamentos.gerarLink(r.cobranca_id);
  res.json(await detalhe(req, id));
}));

router.post('/pedidos/:id/cotacao/nova', limitar('nova-cotacao', { max: 6, janelaMs: 10 * MIN, chave: porUsuario }), ah(async (req, res) => {
  const id = await meuPedido(req);
  await db.withTransaction((client) => loja.pedirNovaCotacao(client, id, req.body.motivo, req.user));
  res.json(await detalhe(req, id));
}));

router.post('/pedidos/:id/cancelar', limitar('cancelar', { max: 6, janelaMs: 10 * MIN, chave: porUsuario }), ah(async (req, res) => {
  const id = await meuPedido(req);
  const r = await db.withTransaction((client) => loja.cancelarPeloCliente(client, id, req.body.motivo, req.user));
  res.json({ ...(await detalhe(req, id)), cancelamento: r });
}));

router.post('/pedidos/:id/pagamento/link', limitar('link', { max: 10, janelaMs: 10 * MIN, chave: porUsuario }), ah(async (req, res) => {
  const id = await meuPedido(req);
  const c = (await db.query("SELECT id FROM cobrancas WHERE pedido_id = $1 AND status = 'criada' AND provedor = 'infinitepay' ORDER BY id DESC LIMIT 1", [id])).rows[0];
  if (!c) throw new HttpError(422, 'Não há cobrança em aberto para este pedido.');
  await pagamentos.gerarLink(c.id);
  res.json(await detalhe(req, id));
}));

/** Retorno do checkout: a loja repassa os parâmetros da URL e o servidor confirma na InfinitePay. */
router.post('/pagamentos/retorno', limitar('retorno', { max: 20, janelaMs: 10 * MIN, chave: porUsuario }), ah(async (req, res) => {
  const b = req.body || {};
  const r = await pagamentos.confirmar({ order_nsu: b.order_nsu, transaction_nsu: b.transaction_nsu, slug: b.slug, receipt_url: b.receipt_url }, { clienteId: req.user.cliente_id });
  if (r.pago) aposCommit();
  res.json({ pago: r.pago, status: r.status, pedido_id: r.pedido_id });
}));

module.exports = router;
module.exports.recomendar = recomendar;
