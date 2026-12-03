const express = require('express');
const db = require('../db');
const { audit } = require('../services/auditoria');
const { ah, HttpError, toInt } = require('../http');
const { authenticate, requirePermission } = require('../auth');

const router = express.Router();
router.use(authenticate, requirePermission('produtores:ver'));

router.get('/', ah(async (req, res) => {
  const params = [];
  const filtro = req.user.perfil === 'produtor' ? (params.push(req.user.produtor_id), 'WHERE pr.id = $1') : '';
  const { rows } = await db.query(`
    SELECT pr.*,
      (SELECT json_agg(c ORDER BY c.id) FROM certificacoes_produtor c WHERE c.produtor_id = pr.id) AS certificacoes,
      (SELECT json_agg(json_build_object('produto_id', p.id, 'nome', p.nome, 'capacidade_mensal_milesimos', pp.capacidade_mensal_milesimos, 'prazo_producao_dias', pp.prazo_producao_dias) ORDER BY p.nome)
         FROM produtos_produtores pp JOIN produtos p ON p.id = pp.produto_id WHERE pp.produtor_id = pr.id) AS produtos,
      (SELECT COUNT(*) FROM lotes l WHERE l.produtor_id = pr.id AND l.saldo_milesimos > 0)::INTEGER AS lotes_ativos,
      (SELECT COALESCE(SUM(m.quantidade_milesimos), 0) FROM movimentos_estoque m JOIN lotes l ON l.id = m.lote_id
         WHERE l.produtor_id = pr.id AND m.tipo = 'entrada' AND m.criado_em >= date_trunc('month', CURRENT_DATE))::INTEGER AS entregue_mes_milesimos
    FROM produtores pr ${filtro}
    ORDER BY pr.nome`, params);
  res.json(rows);
}));

router.post('/', requirePermission('produtores:editar'), ah(async (req, res) => {
  const b = req.body;
  if (!b.nome || !b.municipio) throw new HttpError(400, 'Nome e município são obrigatórios.');
  const produtor = await db.withTransaction(async (client) => {
    const { rows } = await client.query(
      'INSERT INTO produtores (nome, documento, contato, municipio, uf, observacoes) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
      [b.nome, b.documento || null, b.contato || null, b.municipio, (b.uf || 'MG').toUpperCase(), b.observacoes || null],
    );
    await audit(client, 'produtor', rows[0].id, 'criar', req.user, { nome: b.nome });
    return rows[0];
  });
  res.status(201).json(produtor);
}));

router.post('/:id/certificacoes', requirePermission('produtores:editar'), ah(async (req, res) => {
  const id = toInt(req.params.id);
  const b = req.body;
  if (!b.tipo) throw new HttpError(400, 'Informe o tipo da certificação (SIM, SIF, IMA, Orgânico...).');
  const { rows } = await db.query(`
    INSERT INTO certificacoes_produtor (produtor_id, tipo, numero, orgao_emissor, emitida_em, valida_ate, arquivo_uri, status)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
  [id, b.tipo, b.numero || null, b.orgao_emissor || null, b.emitida_em || null, b.valida_ate || null, b.arquivo_uri || null, b.status || 'pendente']);
  res.status(201).json(rows[0]);
}));

router.put('/:id/produtos/:produtoId', requirePermission('produtores:editar'), ah(async (req, res) => {
  const b = req.body;
  const { rows } = await db.query(`
    INSERT INTO produtos_produtores (produto_id, produtor_id, capacidade_mensal_milesimos, custo_referencia_centavos, prazo_producao_dias)
    VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (produto_id, produtor_id) DO UPDATE SET capacidade_mensal_milesimos = EXCLUDED.capacidade_mensal_milesimos,
      custo_referencia_centavos = EXCLUDED.custo_referencia_centavos, prazo_producao_dias = EXCLUDED.prazo_producao_dias
    RETURNING *`, [toInt(req.params.produtoId), toInt(req.params.id), Number(b.capacidade_mensal_milesimos || 0), Number(b.custo_referencia_centavos || 0), Number(b.prazo_producao_dias || 0)]);
  res.json(rows[0]);
}));

module.exports = router;
