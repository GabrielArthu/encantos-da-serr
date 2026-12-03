const express = require('express');
const crypto = require('node:crypto');
const db = require('../db');
const rules = require('../businessRules');
const { audit } = require('../services/auditoria');
const { ah, HttpError, toInt } = require('../http');
const { authenticate, requirePermission } = require('../auth');
const { EMPRESA } = require('./publico');
const cobrancas = require('../services/pagamentos');
const { despacharEnvios } = require('../services/avisos');

const router = express.Router();
router.use(authenticate, requirePermission('financeiro:ver'));

function scope(user, params) {
  if (user.perfil !== 'cliente_b2b') return 'TRUE';
  params.push(user.cliente_id);
  return `crs.cliente_id = $${params.length}`;
}

const SELECT_CONTAS = `
  SELECT crs.*, p.numero AS pedido_numero, p.status AS pedido_status, p.condicao_pagamento, c.nome AS cliente_nome, c.tipo AS cliente_tipo,
    (SELECT json_agg(json_build_object('id', pg.id, 'valor_centavos', pg.valor_centavos, 'meio', pg.meio, 'recebido_em', pg.recebido_em,
        'referencia', pg.referencia, 'estornado_em', pg.estornado_em, 'motivo_estorno', pg.motivo_estorno) ORDER BY pg.recebido_em)
       FROM pagamentos pg WHERE pg.conta_receber_id = crs.id) AS pagamentos
  FROM vw_contas_receber_saldos crs
  JOIN pedidos p ON p.id = crs.pedido_id
  JOIN clientes c ON c.id = crs.cliente_id`;

router.get('/contas-receber', ah(async (req, res) => {
  const params = [];
  const where = [scope(req.user, params)];
  if (req.query.status) { params.push(req.query.status); where.push(`crs.status_financeiro = $${params.length}`); }
  if (req.query.cliente_id) { params.push(toInt(req.query.cliente_id)); where.push(`crs.cliente_id = $${params.length}`); }
  const { rows } = await db.query(`${SELECT_CONTAS} WHERE ${where.join(' AND ')} ORDER BY (crs.saldo_centavos = 0), crs.vencimento_em ASC`, params);
  res.json(rows);
}));

router.get('/contas-receber/:id', ah(async (req, res) => {
  const params = [toInt(req.params.id)];
  const { rows } = await db.query(`${SELECT_CONTAS} WHERE crs.id = $1 AND ${scope(req.user, params)}`, params);
  if (!rows[0]) throw new HttpError(404, 'Conta não encontrada.');
  res.json(rows[0]);
}));

/** Segunda via: fatura com emitente, cliente, itens do pedido e pagamentos válidos. */
router.get('/contas-receber/:id/fatura', ah(async (req, res) => {
  const params = [toInt(req.params.id)];
  const conta = (await db.query(`${SELECT_CONTAS} WHERE crs.id = $1 AND ${scope(req.user, params)}`, params)).rows[0];
  if (!conta) throw new HttpError(404, 'Conta não encontrada.');
  const [emissao, pedido, itens, cliente, endereco] = await Promise.all([
    db.query('SELECT emitida_em FROM contas_receber WHERE id = $1', [conta.id]),
    db.query('SELECT numero, criado_em, entrega_prevista_em, concluido_em, frete_centavos, desconto_centavos, personalizacao_centavos, total_centavos, meio_pagamento_previsto, tabela_nome_snapshot FROM pedidos WHERE id = $1', [conta.pedido_id]),
    db.query('SELECT nome_snapshot AS nome, unidade_snapshot AS unidade, quantidade_milesimos, preco_unitario_centavos, desconto_centavos, subtotal_centavos FROM itens_pedido WHERE pedido_id = $1 ORDER BY id', [conta.pedido_id]),
    db.query('SELECT nome, documento, email, telefone, tipo FROM clientes WHERE id = $1', [conta.cliente_id]),
    db.query('SELECT logradouro, numero, complemento, bairro, cidade, uf, cep FROM enderecos_clientes WHERE cliente_id = $1 ORDER BY principal DESC, id LIMIT 1', [conta.cliente_id]),
  ]);
  await audit(db, 'conta_receber', conta.id, 'segunda_via', req.user, null);
  res.json({
    emitente: EMPRESA,
    conta: { ...conta, emitida_em: emissao.rows[0].emitida_em, pagamentos: (conta.pagamentos || []).filter((p) => !p.estornado_em) },
    pedido: pedido.rows[0],
    itens: itens.rows,
    cliente: { ...cliente.rows[0], endereco: endereco.rows[0] || null },
  });
}));

/** Recebimento total ou parcial. A mesma chave de idempotência devolve o pagamento já registrado. */
router.post('/pagamentos', requirePermission('financeiro:receber'), ah(async (req, res) => {
  const { conta_receber_id, valor_centavos, meio, referencia } = req.body;
  const chave = req.body.chave_idempotencia || crypto.randomUUID();
  if (!conta_receber_id || !meio) throw new HttpError(400, 'Informe a conta e o meio de pagamento.');
  // "demonstracao" é a baixa automática da loja em modo demonstração; nunca um recebimento lançado por pessoa.
  if (meio === cobrancas.MEIO_DEMONSTRACAO) throw new HttpError(400, 'Meio de pagamento inválido.');

  const result = await db.withTransaction(async (client) => {
    const existente = await client.query('SELECT * FROM pagamentos WHERE chave_idempotencia = $1', [chave]);
    if (existente.rows[0]) return { pagamento: existente.rows[0], reaproveitado: true };

    await client.query('SELECT id FROM contas_receber WHERE id = $1 FOR UPDATE', [conta_receber_id]);
    const conta = (await client.query('SELECT * FROM vw_contas_receber_saldos WHERE id = $1', [conta_receber_id])).rows[0];
    if (!conta) throw new HttpError(404, 'Conta não encontrada ou cancelada.');
    const erro = rules.validatePaymentAmount(valor_centavos, conta.saldo_centavos);
    if (erro) throw new HttpError(422, `${erro} Saldo atual: ${rules.formatBRL(conta.saldo_centavos)}.`);

    const { rows } = await client.query(`
      INSERT INTO pagamentos (conta_receber_id, chave_idempotencia, valor_centavos, meio, referencia, usuario_id)
      VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`, [conta_receber_id, chave, valor_centavos, meio, referencia || null, req.user.id]);
    await audit(client, 'pagamento', rows[0].id, 'receber', req.user, { conta_receber_id, valor_centavos, meio });
    // Pedido da loja quitado: o cliente é avisado e o card segue sozinho para a separação.
    const loja = await cobrancas.aposPagamento(client, conta.pedido_id);
    return { pagamento: rows[0], reaproveitado: false, loja };
  });
  if (result.loja?.avancou !== undefined) despacharEnvios().catch(() => null);
  const conta = (await db.query(`${SELECT_CONTAS} WHERE crs.id = $1`, [conta_receber_id])).rows[0];
  res.status(result.reaproveitado ? 200 : 201).json({ ...result, conta });
}));

/** Estorno preserva o lançamento original e exige justificativa auditada. */
router.post('/pagamentos/:id/estorno', requirePermission('financeiro:estornar'), ah(async (req, res) => {
  const id = toInt(req.params.id);
  const motivo = String(req.body.motivo || '').trim();
  if (!motivo) throw new HttpError(400, 'Informe o motivo do estorno.');
  const pagamento = await db.withTransaction(async (client) => {
    const { rows } = await client.query('SELECT * FROM pagamentos WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) throw new HttpError(404, 'Pagamento não encontrado.');
    if (rows[0].estornado_em) throw new HttpError(422, 'Pagamento já estornado.');
    const upd = await client.query('UPDATE pagamentos SET estornado_em = CURRENT_TIMESTAMP, motivo_estorno = $1 WHERE id = $2 RETURNING *', [motivo, id]);
    await audit(client, 'pagamento', id, 'estornar', req.user, { motivo, valor_centavos: rows[0].valor_centavos });
    return upd.rows[0];
  });
  res.json(pagamento);
}));

/** Resumo para o painel financeiro: aging de vencidos e previsão de entrada. */
router.get('/resumo', ah(async (req, res) => {
  const params = [];
  const where = scope(req.user, params);
  const { rows } = await db.query(`
    SELECT
      COALESCE(SUM(saldo_centavos), 0)::INTEGER AS a_receber_centavos,
      COALESCE(SUM(recebido_centavos), 0)::INTEGER AS recebido_centavos,
      COALESCE(SUM(saldo_centavos) FILTER (WHERE status_financeiro = 'vencida'), 0)::INTEGER AS vencido_centavos,
      COUNT(*) FILTER (WHERE status_financeiro = 'vencida')::INTEGER AS contas_vencidas,
      COALESCE(SUM(saldo_centavos) FILTER (WHERE status_financeiro <> 'vencida' AND vencimento_em <= CURRENT_DATE + 7), 0)::INTEGER AS previsto_7_dias_centavos,
      COALESCE(SUM(saldo_centavos) FILTER (WHERE status_financeiro <> 'vencida' AND vencimento_em <= CURRENT_DATE + 30), 0)::INTEGER AS previsto_30_dias_centavos,
      COALESCE(SUM(saldo_centavos) FILTER (WHERE dias_atraso BETWEEN 1 AND 30), 0)::INTEGER AS atraso_1_30_centavos,
      COALESCE(SUM(saldo_centavos) FILTER (WHERE dias_atraso BETWEEN 31 AND 60), 0)::INTEGER AS atraso_31_60_centavos,
      COALESCE(SUM(saldo_centavos) FILTER (WHERE dias_atraso > 60), 0)::INTEGER AS atraso_60_mais_centavos
    FROM vw_contas_receber_saldos crs WHERE ${where}`, params);
  res.json(rows[0]);
}));

module.exports = router;
