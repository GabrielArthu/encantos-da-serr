const express = require('express');
const crypto = require('node:crypto');
const db = require('../db');
const rules = require('../businessRules');
const { audit } = require('../services/auditoria');
const { ah, HttpError, toInt } = require('../http');
const { authenticate, requirePermission, can } = require('../auth');

const router = express.Router();
router.use(authenticate, requirePermission('estoque:ver'));

function withStatus(lote, user) {
  const dias = lote.dias_para_vencer === null ? Infinity : lote.dias_para_vencer;
  const out = { ...lote, status_validade: rules.expiryStatus(dias), bloqueado_fefo: dias <= rules.EXPIRY_BLOCK_DAYS, alerta_vencimento: dias <= rules.EXPIRY_ALERT_DAYS };
  if (!can(user, 'catalogo:custos')) delete out.custo_unitario_centavos;
  return out;
}

router.get('/lotes', ah(async (req, res) => {
  const params = [];
  const param = (v) => { params.push(v); return `$${params.length}`; };
  const where = [];
  if (req.user.perfil === 'produtor') where.push(`l.produtor_id = ${param(req.user.produtor_id)}`);
  if (req.query.produto_id) where.push(`l.produto_id = ${param(toInt(req.query.produto_id))}`);
  if (req.query.com_saldo !== 'false') where.push('l.saldo_milesimos > 0');
  if (req.query.status === 'bloqueado') where.push(`l.dias_para_vencer <= ${rules.EXPIRY_BLOCK_DAYS}`);
  if (req.query.status === 'alerta') where.push(`l.dias_para_vencer > ${rules.EXPIRY_BLOCK_DAYS} AND l.dias_para_vencer <= ${rules.EXPIRY_ALERT_DAYS}`);

  const { rows } = await db.query(`
    SELECT l.*, p.nome AS produto_nome, p.unidade, p.imagens->>0 AS produto_imagem, prod.nome AS produtor_nome
    FROM vw_lotes_disponibilidade l
    JOIN produtos p ON p.id = l.produto_id
    JOIN produtores prod ON prod.id = l.produtor_id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY l.validade_em ASC NULLS LAST, l.recebido_em ASC`, params);
  res.json(rows.map((l) => withStatus(l, req.user)));
}));

router.post('/conferencia-peso', ah(async (req, res) => {
  res.json(rules.checkWeightTolerance(req.body.peso_esperado_gramas, req.body.peso_aferido_gramas));
}));

/** Entrada de lote com conferência de pesagem: divergência acima de ±5% exige justificativa. */
router.post('/lotes', requirePermission('estoque:movimentar'), ah(async (req, res) => {
  const b = req.body;
  const qtd = Math.round(Number(b.quantidade_milesimos ?? Number(b.quantidade) * 1000));
  if (!b.produto_id || !b.produtor_id || !b.codigo || !b.localizacao || !Number.isInteger(qtd) || qtd <= 0) {
    throw new HttpError(400, 'Informe produto, produtor, código, localização e quantidade do lote.');
  }
  let pesagem = null;
  if (b.peso_esperado_gramas || b.peso_aferido_gramas) {
    pesagem = rules.checkWeightTolerance(b.peso_esperado_gramas, b.peso_aferido_gramas);
    if (!pesagem.valido && !String(b.divergencia_justificativa || '').trim()) {
      throw new HttpError(422, `${pesagem.mensagem}. Diferença de ${pesagem.diffPercent}%.`, { pesagem });
    }
  }

  const lote = await db.withTransaction(async (client) => {
    const { rows } = await client.query(`
      INSERT INTO lotes (produto_id, produtor_id, codigo, fabricado_em, validade_em, recebido_em, localizacao, custo_unitario_centavos, saldo_milesimos, refrigerado)
      VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5, COALESCE($6::date, CURRENT_DATE), $7, $8, $9,
        COALESCE($10, (SELECT refrigerado FROM produtos WHERE id = $1)))
      RETURNING *`, [b.produto_id, b.produtor_id, b.codigo, b.fabricado_em || null, b.validade_em || null, b.recebido_em || null,
      b.localizacao, Number(b.custo_unitario_centavos || 0), qtd, b.refrigerado ?? null]);
    const novo = rows[0];
    await client.query(`
      INSERT INTO movimentos_estoque (chave_idempotencia, lote_id, tipo, quantidade_milesimos, motivo, usuario_id)
      VALUES ($1, $2, 'entrada', $3, $4, $5)`,
    [`entrada-${novo.id}`, novo.id, qtd, pesagem && !pesagem.valido ? `Divergência de pesagem ${pesagem.diffPercent}%: ${b.divergencia_justificativa}` : (b.motivo || null), req.user.id]);
    await audit(client, 'lote', novo.id, 'entrada', req.user, { quantidade_milesimos: qtd, pesagem, justificativa: b.divergencia_justificativa });
    return novo;
  });
  res.status(201).json({ ...lote, pesagem });
}));

/** Perda justificada: só consome saldo livre (não reservado). */
router.post('/lotes/:id/perdas', requirePermission('estoque:movimentar'), ah(async (req, res) => {
  const id = toInt(req.params.id);
  const qtd = Math.round(Number(req.body.quantidade_milesimos ?? Number(req.body.quantidade) * 1000));
  const motivo = String(req.body.motivo || '').trim();
  if (!Number.isInteger(qtd) || qtd <= 0) throw new HttpError(400, 'Quantidade inválida.');
  if (!motivo) throw new HttpError(400, 'Informe o motivo da perda (avaria, transporte, vencimento...).');

  const lote = await db.withTransaction(async (client) => {
    await client.query('SELECT id FROM lotes WHERE id = $1 FOR UPDATE', [id]);
    const { rows } = await client.query('SELECT * FROM vw_lotes_disponibilidade WHERE id = $1', [id]);
    const l = rows[0];
    if (!l) throw new HttpError(404, 'Lote não encontrado.');
    if (qtd > l.disponivel_milesimos) throw new HttpError(422, `Quantidade acima do saldo livre do lote (${l.disponivel_milesimos / 1000}); há ${l.reservado_milesimos / 1000} reservado para pedidos.`);
    await client.query('UPDATE lotes SET saldo_milesimos = saldo_milesimos - $1 WHERE id = $2', [qtd, id]);
    await client.query(`
      INSERT INTO movimentos_estoque (chave_idempotencia, lote_id, tipo, quantidade_milesimos, motivo, usuario_id)
      VALUES ($1, $2, 'perda', $3, $4, $5)`, [req.body.chave_idempotencia || crypto.randomUUID(), id, qtd, motivo, req.user.id]);
    await audit(client, 'lote', id, 'perda', req.user, { quantidade_milesimos: qtd, motivo });
    return (await client.query('SELECT * FROM vw_lotes_disponibilidade WHERE id = $1', [id])).rows[0];
  });
  res.status(201).json(withStatus(lote, req.user));
}));

router.get('/movimentos', ah(async (req, res) => {
  const params = [];
  const param = (v) => { params.push(v); return `$${params.length}`; };
  const where = [];
  if (req.user.perfil === 'produtor') where.push(`l.produtor_id = ${param(req.user.produtor_id)}`);
  if (req.query.lote_id) where.push(`m.lote_id = ${param(toInt(req.query.lote_id))}`);
  const { rows } = await db.query(`
    SELECT m.*, l.codigo AS lote_codigo, p.nome AS produto_nome, u.nome AS usuario_nome, pe.numero AS pedido_numero
    FROM movimentos_estoque m
    JOIN lotes l ON l.id = m.lote_id
    JOIN produtos p ON p.id = l.produto_id
    LEFT JOIN usuarios u ON u.id = m.usuario_id
    LEFT JOIN itens_pedido ip ON ip.id = m.item_pedido_id
    LEFT JOIN pedidos pe ON pe.id = ip.pedido_id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY m.criado_em DESC, m.id DESC LIMIT 200`, params);
  res.json(rows);
}));

/** Alertas de validade e reposição (estoque liberado abaixo do mínimo). */
router.get('/alertas', ah(async (req, res) => {
  const produtorFiltro = req.user.perfil === 'produtor' ? 'AND l.produtor_id = $1' : '';
  const params = req.user.perfil === 'produtor' ? [req.user.produtor_id] : [];
  const [validade, reposicao] = await Promise.all([
    db.query(`
      SELECT l.id, l.codigo, l.validade_em, l.dias_para_vencer, l.saldo_milesimos, l.localizacao, p.nome AS produto_nome
      FROM vw_lotes_disponibilidade l JOIN produtos p ON p.id = l.produto_id
      WHERE l.saldo_milesimos > 0 AND l.dias_para_vencer <= ${rules.EXPIRY_ALERT_DAYS} ${produtorFiltro}
      ORDER BY l.validade_em`, params),
    req.user.perfil === 'produtor' ? { rows: [] } : db.query(`
      SELECT p.id, p.nome, p.unidade, p.estoque_minimo_milesimos,
        COALESCE(SUM(CASE WHEN l.dias_para_vencer IS NULL OR l.dias_para_vencer > ${rules.EXPIRY_BLOCK_DAYS} THEN GREATEST(l.disponivel_milesimos, 0) END), 0)::INTEGER AS liberado_milesimos,
        (SELECT pr.nome FROM produtos_produtores pp JOIN produtores pr ON pr.id = pp.produtor_id WHERE pp.produto_id = p.id LIMIT 1) AS produtor_sugerido
      FROM produtos p LEFT JOIN vw_lotes_disponibilidade l ON l.produto_id = p.id
      WHERE p.ativo = TRUE AND p.estoque_minimo_milesimos > 0
      GROUP BY p.id
      HAVING COALESCE(SUM(CASE WHEN l.dias_para_vencer IS NULL OR l.dias_para_vencer > ${rules.EXPIRY_BLOCK_DAYS} THEN GREATEST(l.disponivel_milesimos, 0) END), 0) < p.estoque_minimo_milesimos
      ORDER BY p.nome`),
  ]);
  res.json({
    validade: validade.rows.map((l) => ({ ...l, status_validade: rules.expiryStatus(l.dias_para_vencer) })),
    reposicao: reposicao.rows.map((r) => ({ ...r, sugestao_compra_milesimos: r.estoque_minimo_milesimos * 2 - r.liberado_milesimos })),
  });
}));

module.exports = router;
