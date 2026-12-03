const express = require('express');
const db = require('../db');
const { audit } = require('../services/auditoria');
const { ah, HttpError, toInt } = require('../http');
const { authenticate, requirePermission, can } = require('../auth');

const router = express.Router();
router.use(authenticate, requirePermission('clientes:ver'));

const RESUMO = `
  SELECT c.*, can.nome AS canal_origem_nome, t.nome AS tabela_comercial_nome,
    (SELECT COUNT(*) FROM pedidos p WHERE p.cliente_id = c.id AND p.status <> 'cancelado')::INTEGER AS total_pedidos,
    (SELECT COALESCE(SUM(total_centavos), 0) FROM pedidos p WHERE p.cliente_id = c.id AND p.status = 'entregue')::INTEGER AS total_comprado_centavos,
    (SELECT MAX(criado_em) FROM pedidos p WHERE p.cliente_id = c.id) AS ultimo_pedido_em,
    (SELECT COALESCE(SUM(saldo_centavos), 0) FROM vw_contas_receber_saldos s WHERE s.cliente_id = c.id)::INTEGER AS saldo_aberto_centavos,
    (SELECT cidade || '/' || uf FROM enderecos_clientes e WHERE e.cliente_id = c.id ORDER BY principal DESC, id LIMIT 1) AS cidade
  FROM clientes c
  JOIN canais can ON can.id = c.canal_origem_id
  LEFT JOIN tabelas_comerciais t ON t.id = c.tabela_comercial_id`;

function present(c, user) {
  const out = { ...c, credito_disponivel_centavos: c.fiado_autorizado ? Math.max(0, c.limite_credito_centavos - c.saldo_aberto_centavos) : 0 };
  if (!can(user, 'financeiro:ver')) delete out.saldo_aberto_centavos;
  return out;
}

function validar(b) {
  if (!String(b.nome || '').trim()) throw new HttpError(400, 'Nome do cliente é obrigatório.');
  if (!b.telefone && !b.email) throw new HttpError(400, 'Informe telefone ou e-mail para contato.');
  if (b.tipo && !['B2C', 'B2B'].includes(b.tipo)) throw new HttpError(400, 'Tipo deve ser B2C ou B2B.');
}

router.get('/', ah(async (req, res) => {
  const params = [];
  const param = (v) => { params.push(v); return `$${params.length}`; };
  const where = ['c.ativo = TRUE'];
  if (req.query.tipo) where.push(`c.tipo = ${param(req.query.tipo)}`);
  if (req.query.busca) {
    const b = param(`%${req.query.busca}%`);
    where.push(`(c.nome ILIKE ${b} OR c.telefone ILIKE ${b} OR c.email ILIKE ${b} OR c.documento ILIKE ${b})`);
  }
  const { rows } = await db.query(`${RESUMO} WHERE ${where.join(' AND ')} ORDER BY c.nome`, params);
  res.json(rows.map((c) => present(c, req.user)));
}));

router.get('/:id', ah(async (req, res) => {
  const id = toInt(req.params.id);
  const { rows } = await db.query(`${RESUMO} WHERE c.id = $1`, [id]);
  if (!rows[0]) throw new HttpError(404, 'Cliente não encontrado.');
  const [enderecos, pedidos, contas] = await Promise.all([
    db.query('SELECT * FROM enderecos_clientes WHERE cliente_id = $1 ORDER BY principal DESC, id', [id]),
    db.query(`SELECT p.id, p.numero, p.status, p.tipo, p.criado_em, p.total_centavos, p.condicao_pagamento, can.nome AS canal_nome
              FROM pedidos p JOIN canais can ON can.id = p.canal_id WHERE p.cliente_id = $1 ORDER BY p.criado_em DESC`, [id]),
    can(req.user, 'financeiro:ver')
      ? db.query('SELECT s.*, p.numero AS pedido_numero FROM vw_contas_receber_saldos s JOIN pedidos p ON p.id = s.pedido_id WHERE s.cliente_id = $1 ORDER BY s.vencimento_em', [id])
      : { rows: undefined },
  ]);
  res.json({ ...present(rows[0], req.user), enderecos: enderecos.rows, pedidos: pedidos.rows, contas_receber: contas.rows });
}));

router.post('/', requirePermission('clientes:editar'), ah(async (req, res) => {
  const b = req.body;
  validar(b);
  const definirCredito = can(req.user, 'clientes:credito');
  const cliente = await db.withTransaction(async (client) => {
    const { rows } = await client.query(`
      INSERT INTO clientes (tipo, nome, documento, telefone, email, canal_origem_id, tabela_comercial_id, preferencias, fiado_autorizado, limite_credito_centavos)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`, [
      b.tipo || 'B2C', b.nome.trim(), b.documento || null, b.telefone || null, b.email || null, b.canal_origem_id || 1,
      b.tabela_comercial_id || ((b.tipo || 'B2C') === 'B2B' ? 2 : 1), b.preferencias || null,
      definirCredito ? Boolean(b.fiado_autorizado) : false, definirCredito ? Number(b.limite_credito_centavos || 0) : 0,
    ]);
    const novo = rows[0];
    if (b.endereco?.cep && b.endereco?.logradouro && b.endereco?.cidade) {
      const e = b.endereco;
      await client.query(`INSERT INTO enderecos_clientes (cliente_id, descricao, cep, logradouro, numero, complemento, bairro, cidade, uf, principal)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE)`, [novo.id, e.descricao || 'Principal', e.cep, e.logradouro, e.numero || null, e.complemento || null, e.bairro || null, e.cidade, (e.uf || 'MG').toUpperCase()]);
    }
    await audit(client, 'cliente', novo.id, 'criar', req.user, { nome: novo.nome, tipo: novo.tipo });
    return novo;
  });
  res.status(201).json(cliente);
}));

router.patch('/:id', requirePermission('clientes:editar'), ah(async (req, res) => {
  const id = toInt(req.params.id);
  const b = req.body;
  const campos = ['nome', 'documento', 'telefone', 'email', 'preferencias', 'tipo', 'tabela_comercial_id'];
  const credito = ['fiado_autorizado', 'limite_credito_centavos'];
  if (credito.some((c) => c in b) && !can(req.user, 'clientes:credito')) {
    throw new HttpError(403, 'Somente o administrador altera fiado e limite de crédito.');
  }
  const sets = [];
  const params = [];
  for (const c of [...campos, ...credito]) {
    if (c in b) { params.push(b[c]); sets.push(`${c} = $${params.length}`); }
  }
  if (!sets.length) throw new HttpError(400, 'Nada para atualizar.');
  params.push(id);
  const cliente = await db.withTransaction(async (client) => {
    const { rows } = await client.query(`UPDATE clientes SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING *`, params);
    if (!rows[0]) throw new HttpError(404, 'Cliente não encontrado.');
    if (!rows[0].telefone && !rows[0].email) throw new HttpError(400, 'Cliente precisa manter telefone ou e-mail.');
    await audit(client, 'cliente', id, 'atualizar', req.user, b);
    return rows[0];
  });
  res.json(cliente);
}));

router.post('/:id/enderecos', requirePermission('clientes:editar'), ah(async (req, res) => {
  const id = toInt(req.params.id);
  const e = req.body;
  if (!e.cep || !e.logradouro || !e.cidade) throw new HttpError(400, 'CEP, logradouro e cidade são obrigatórios.');
  const endereco = await db.withTransaction(async (client) => {
    if (e.principal) await client.query('UPDATE enderecos_clientes SET principal = FALSE WHERE cliente_id = $1', [id]);
    const { rows } = await client.query(`INSERT INTO enderecos_clientes (cliente_id, descricao, cep, logradouro, numero, complemento, bairro, cidade, uf, principal)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`, [id, e.descricao || null, e.cep, e.logradouro, e.numero || null, e.complemento || null, e.bairro || null, e.cidade, (e.uf || 'MG').toUpperCase(), Boolean(e.principal)]);
    return rows[0];
  });
  res.status(201).json(endereco);
}));

module.exports = router;
