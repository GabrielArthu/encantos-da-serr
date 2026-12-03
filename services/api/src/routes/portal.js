const express = require('express');
const db = require('../db');
const { ah, HttpError } = require('../http');
const { authenticate } = require('../auth');

const router = express.Router();
router.use(authenticate, (req, res, next) => {
  if (req.user.perfil !== 'cliente_b2b' || !req.user.cliente_id) return next(new HttpError(403, 'Portal exclusivo de clientes comerciais (B2B).'));
  next();
});

/** Painel do parceiro: crédito, próximas faturas, pedidos para repetir e itens mais comprados. */
router.get('/resumo', ah(async (req, res) => {
  const id = req.user.cliente_id;
  const [cliente, faturas, pedidos, frequentes] = await Promise.all([
    db.query(`
      SELECT c.nome, c.fiado_autorizado, c.limite_credito_centavos, t.nome AS tabela_nome, t.minimo_centavos AS pedido_minimo_centavos,
        (SELECT COALESCE(SUM(saldo_centavos), 0) FROM vw_contas_receber_saldos s WHERE s.cliente_id = c.id)::INTEGER AS saldo_aberto_centavos,
        (SELECT COALESCE(SUM(saldo_centavos), 0) FROM vw_contas_receber_saldos s WHERE s.cliente_id = c.id AND s.status_financeiro = 'vencida')::INTEGER AS vencido_centavos
      FROM clientes c LEFT JOIN tabelas_comerciais t ON t.id = c.tabela_comercial_id WHERE c.id = $1`, [id]),
    db.query(`
      SELECT s.id, p.numero AS pedido_numero, s.pedido_id, s.vencimento_em, s.valor_centavos, s.saldo_centavos, s.status_financeiro,
        (s.vencimento_em - CURRENT_DATE)::INTEGER AS dias
      FROM vw_contas_receber_saldos s JOIN pedidos p ON p.id = s.pedido_id
      WHERE s.cliente_id = $1 AND s.saldo_centavos > 0 ORDER BY s.vencimento_em LIMIT 6`, [id]),
    db.query(`
      SELECT p.id, p.numero, p.concluido_em, p.total_centavos,
        json_agg(json_build_object('produto_id', ip.produto_id, 'nome', ip.nome_snapshot, 'unidade', ip.unidade_snapshot, 'quantidade_milesimos', ip.quantidade_milesimos) ORDER BY ip.id) AS itens
      FROM pedidos p JOIN itens_pedido ip ON ip.pedido_id = p.id
      WHERE p.cliente_id = $1 AND p.status = 'entregue'
      GROUP BY p.id ORDER BY p.concluido_em DESC NULLS LAST, p.id DESC LIMIT 4`, [id]),
    db.query(`
      SELECT ip.produto_id, MAX(ip.nome_snapshot) AS nome, MAX(ip.unidade_snapshot) AS unidade,
        SUM(ip.quantidade_milesimos)::INTEGER AS quantidade_milesimos, COUNT(DISTINCT p.id)::INTEGER AS pedidos
      FROM itens_pedido ip JOIN pedidos p ON p.id = ip.pedido_id
      WHERE p.cliente_id = $1 AND p.status <> 'cancelado'
      GROUP BY ip.produto_id ORDER BY pedidos DESC, quantidade_milesimos DESC LIMIT 6`, [id]),
  ]);
  const c = cliente.rows[0];
  if (!c) throw new HttpError(404, 'Cadastro do cliente não encontrado.');
  res.json({
    cliente: { ...c, credito_disponivel_centavos: c.fiado_autorizado ? Math.max(0, c.limite_credito_centavos - c.saldo_aberto_centavos) : 0 },
    faturas: faturas.rows,
    pedidos_para_repetir: pedidos.rows,
    mais_comprados: frequentes.rows,
  });
}));

module.exports = router;
