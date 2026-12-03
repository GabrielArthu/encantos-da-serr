const express = require('express');
const db = require('../db');
const rules = require('../businessRules');
const service = require('../services/pedidos');
const { ah, HttpError, toInt } = require('../http');
const { authenticate, requirePermission, can, isInternal } = require('../auth');

const router = express.Router();
router.use(authenticate, requirePermission('pedidos:ver'));

/** Restrição de linhas por perfil externo: cliente vê os próprios; produtor vê pedidos com seus produtos. */
function scope(user, params, alias = 'p') {
  if (user.perfil === 'cliente_b2b') {
    params.push(user.cliente_id);
    return `${alias}.cliente_id = $${params.length}`;
  }
  if (user.perfil === 'produtor') {
    params.push(user.produtor_id);
    return `EXISTS (SELECT 1 FROM itens_pedido si JOIN produtos_produtores spp ON spp.produto_id = si.produto_id
                    WHERE si.pedido_id = ${alias}.id AND spp.produtor_id = $${params.length})`;
  }
  return 'TRUE';
}

async function assertVisible(user, pedidoId) {
  const params = [pedidoId];
  const { rows } = await db.query(`SELECT 1 FROM pedidos p WHERE p.id = $1 AND ${scope(user, params)}`, params);
  if (!rows[0]) throw new HttpError(404, 'Pedido não encontrado.');
}

/** Externos não veem dados internos: produtor só enxerga os itens dos próprios produtos; cliente não vê custos. */
async function redact(pedido, user) {
  if (user.perfil === 'produtor') {
    const { rows } = await db.query('SELECT produto_id FROM produtos_produtores WHERE produtor_id = $1', [user.produtor_id]);
    const meus = new Set(rows.map((r) => r.produto_id));
    return {
      id: pedido.id, numero: pedido.numero, status: pedido.status, tipo: pedido.tipo,
      entrega_prevista_em: pedido.entrega_prevista_em, criado_em: pedido.criado_em,
      itens: pedido.itens.filter((i) => meus.has(i.produto_id)).map((i) => ({
        produto_id: i.produto_id, nome_snapshot: i.nome_snapshot, quantidade_milesimos: i.quantidade_milesimos, unidade_snapshot: i.unidade_snapshot,
      })),
      historico: [],
      alocacoes: [],
      proximas_etapas: [],
    };
  }
  if (!can(user, 'financeiro:ver')) delete pedido.financeiro;
  if (user.perfil === 'cliente_b2b') {
    pedido.alocacoes = pedido.alocacoes.map(({ custo_unitario_snapshot_centavos, ...a }) => a);
    pedido.proximas_etapas = [];
  }
  return pedido;
}

router.get('/', ah(async (req, res) => {
  const params = [];
  const param = (v) => { params.push(v); return `$${params.length}`; };
  const where = [scope(req.user, params)];
  if (req.query.status) where.push(`p.status = ${param(req.query.status)}`);
  if (req.query.tipo) where.push(`p.tipo = ${param(req.query.tipo)}`);
  if (req.query.cliente_id) where.push(`p.cliente_id = ${param(toInt(req.query.cliente_id))}`);
  if (req.query.busca) {
    const b = param(`%${req.query.busca}%`);
    where.push(`(p.numero ILIKE ${b} OR c.nome ILIKE ${b})`);
  }
  if (req.query.ativos === 'true') where.push("p.status NOT IN ('entregue','cancelado')");

  const verFinanceiro = can(req.user, 'financeiro:ver') || req.user.perfil === 'atendimento';
  const { rows } = await db.query(`
    SELECT p.id, p.numero, p.status, p.tipo, p.criado_em, p.entrega_prevista_em, p.condicao_pagamento, p.vencimento_em,
      p.total_centavos, p.cliente_id, c.nome AS cliente_nome, c.tipo AS cliente_tipo, can.nome AS canal_nome,
      (SELECT json_agg(json_build_object('produto_id', ip.produto_id, 'nome', ip.nome_snapshot, 'quantidade_milesimos', ip.quantidade_milesimos, 'subtotal_centavos', ip.subtotal_centavos) ORDER BY ip.id)
         FROM itens_pedido ip WHERE ip.pedido_id = p.id) AS itens,
      EXISTS (SELECT 1 FROM alocacoes_lotes a JOIN itens_pedido i ON i.id = a.item_pedido_id WHERE i.pedido_id = p.id AND a.status = 'reservada') AS tem_reserva,
      (SELECT o.status FROM orcamentos_personalizados o JOIN personalizados ps ON ps.id = o.personalizado_id
         WHERE ps.pedido_id = p.id ORDER BY o.revisao DESC LIMIT 1) AS orcamento_status,
      ${verFinanceiro ? `(SELECT json_build_object('status', crs.status_financeiro, 'saldo_centavos', crs.saldo_centavos, 'recebido_centavos', crs.recebido_centavos, 'vencimento_em', crs.vencimento_em)
         FROM vw_contas_receber_saldos crs WHERE crs.pedido_id = p.id)` : 'NULL'} AS financeiro
    FROM pedidos p
    JOIN clientes c ON c.id = p.cliente_id
    JOIN canais can ON can.id = p.canal_id
    WHERE ${where.join(' AND ')}
    ORDER BY p.criado_em DESC, p.id DESC`, params);
  res.json(req.user.perfil === 'produtor' ? rows.map(({ cliente_nome, cliente_id, total_centavos, ...r }) => r) : rows);
}));

router.post('/', requirePermission('pedidos:criar'), ah(async (req, res) => {
  const dados = { ...req.body };
  if (req.user.perfil === 'cliente_b2b') {
    dados.cliente_id = req.user.cliente_id;
    dados.desconto_centavos = 0;
    dados.frete_centavos = 0;
    dados.tipo = 'padrao';
  }
  const result = await db.withTransaction((client) => service.criarPedido(client, dados, req.user));
  const pedido = await service.detalhar(db, result.id);
  res.status(result.reaproveitado ? 200 : 201).json(await redact(pedido, req.user));
}));

router.post('/simular', requirePermission('pedidos:criar'), ah(async (req, res) => {
  const dados = { ...req.body };
  if (req.user.perfil === 'cliente_b2b') {
    dados.cliente_id = req.user.cliente_id;
    dados.frete_centavos = 0;
    dados.desconto_centavos = 0;
  }
  if (!dados.cliente_id) throw new HttpError(400, 'Informe o cliente.');
  res.json(await service.simularPedido(db, dados));
}));

router.get('/:id', ah(async (req, res) => {
  const id = toInt(req.params.id);
  await assertVisible(req.user, id);
  res.json(await redact(await service.detalhar(db, id), req.user));
}));

/** Guia de separação: sugestão FEFO e instruções de embalagem sem reservar estoque. */
router.get('/:id/sugestao-separacao', ah(async (req, res) => {
  if (!isInternal(req.user)) throw new HttpError(403, 'Guia de separação é restrita à equipe interna.');
  const id = toInt(req.params.id);
  const pedido = await service.detalhar(db, id);
  const hoje = await service.today(db);
  const sugestao = [];
  for (const item of pedido.itens) {
    const { rows: lotes } = await db.query('SELECT * FROM vw_lotes_disponibilidade WHERE produto_id = $1', [item.produto_id]);
    try {
      sugestao.push({ item_id: item.id, produto: item.nome_snapshot, instrucao_embalagem: item.instrucao_embalagem, refrigerado: item.refrigerado, lotes: rules.planFefoAllocation(lotes, item.quantidade_milesimos, hoje, item.nome_snapshot) });
    } catch (err) {
      sugestao.push({ item_id: item.id, produto: item.nome_snapshot, erro: err.message, lotes: [] });
    }
  }
  res.json({ pedido_id: id, numero: pedido.numero, ja_reservado: pedido.alocacoes.some((a) => a.status === 'reservada'), sugestao });
}));

async function transicao(req, res) {
  const id = toInt(req.params.id);
  const { status, motivo, comentario } = req.body;
  await db.withTransaction((client) => service.transicionar(client, id, status, req.user, { motivo, comentario }));
  res.json(await redact(await service.detalhar(db, id), req.user));
}
router.post('/:id/transicao', ah(transicao));
router.patch('/:id/status', ah(transicao));

router.post('/:id/orcamentos', requirePermission('personalizados:gerir'), ah(async (req, res) => {
  const id = toInt(req.params.id);
  await db.withTransaction((client) => service.enviarOrcamento(client, id, req.body, req.user));
  res.status(201).json(await redact(await service.detalhar(db, id), req.user));
}));

router.post('/:id/orcamentos/:revisao/:decisao(aprovar|recusar)', requirePermission('personalizados:gerir'), ah(async (req, res) => {
  const id = toInt(req.params.id);
  await db.withTransaction((client) => service.decidirOrcamento(client, id, toInt(req.params.revisao), req.params.decisao, req.body, req.user));
  res.json(await redact(await service.detalhar(db, id), req.user));
}));

router.post('/:id/recompra', requirePermission('pedidos:criar'), ah(async (req, res) => {
  const id = toInt(req.params.id);
  await assertVisible(req.user, id);
  const { rows } = await db.query('SELECT c.tipo FROM pedidos p JOIN clientes c ON c.id = p.cliente_id WHERE p.id = $1', [id]);
  if (rows[0].tipo !== 'B2B') throw new HttpError(422, 'Recompra rápida é exclusiva de clientes comerciais (B2B).');
  const result = await db.withTransaction((client) => service.recomprar(client, id, req.user, req.body));
  res.status(result.reaproveitado ? 200 : 201).json(await redact(await service.detalhar(db, result.id), req.user));
}));

module.exports = router;
