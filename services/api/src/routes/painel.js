const express = require('express');
const db = require('../db');
const rules = require('../businessRules');
const { ah } = require('../http');
const { authenticate, requirePermission, can, isInternal } = require('../auth');

const router = express.Router();

/** Painel da operação. Indicadores financeiros só aparecem para quem tem acesso ao financeiro. */
async function dashboard(user) {
  const params = [];
  let filtroPedido = 'TRUE';
  if (user.perfil === 'cliente_b2b') { params.push(user.cliente_id); filtroPedido = `p.cliente_id = $${params.length}`; }
  if (user.perfil === 'produtor') {
    params.push(user.produtor_id);
    filtroPedido = `EXISTS (SELECT 1 FROM itens_pedido i JOIN produtos_produtores pp ON pp.produto_id = i.produto_id WHERE i.pedido_id = p.id AND pp.produtor_id = $${params.length})`;
  }

  const out = {};
  const porStatus = await db.query(`
    SELECT p.status, COUNT(*)::INTEGER AS total_pedidos, COALESCE(SUM(p.total_centavos), 0)::INTEGER AS total_centavos
    FROM pedidos p WHERE ${filtroPedido} GROUP BY p.status`, params);
  out.pedidos_por_status = porStatus.rows;
  out.pedidos_ativos = porStatus.rows.filter((r) => !['entregue', 'cancelado'].includes(r.status)).reduce((a, r) => a + r.total_pedidos, 0);

  const recentes = await db.query(`
    SELECT p.id, p.numero, p.status, p.tipo, p.criado_em, p.entrega_prevista_em, ${user.perfil === 'produtor' ? 'NULL' : 'c.nome'} AS cliente_nome, can.nome AS canal_nome,
      ${user.perfil === 'produtor' ? 'NULL' : 'p.total_centavos'} AS total_centavos
    FROM pedidos p JOIN clientes c ON c.id = p.cliente_id JOIN canais can ON can.id = p.canal_id
    WHERE ${filtroPedido} ORDER BY p.criado_em DESC, p.id DESC LIMIT 6`, params);
  out.pedidos_recentes = recentes.rows;

  out.entregas_hoje = (await db.query(`
    SELECT COUNT(*)::INTEGER AS pedidos, COALESCE(SUM(total_centavos), 0)::INTEGER AS total_centavos
    FROM pedidos p WHERE ${filtroPedido} AND p.status = 'entregue' AND p.concluido_em::date = CURRENT_DATE`, params)).rows[0];

  if (can(user, 'financeiro:ver')) {
    const finParams = user.perfil === 'cliente_b2b' ? [user.cliente_id] : [];
    out.financeiro = (await db.query(`
      SELECT COALESCE(SUM(saldo_centavos), 0)::INTEGER AS total_a_receber_centavos,
        COALESCE(SUM(recebido_centavos), 0)::INTEGER AS total_recebido_centavos,
        COALESCE(SUM(saldo_centavos) FILTER (WHERE status_financeiro = 'vencida'), 0)::INTEGER AS total_vencido_centavos,
        COUNT(*) FILTER (WHERE status_financeiro = 'vencida')::INTEGER AS contas_vencidas
      FROM vw_contas_receber_saldos ${user.perfil === 'cliente_b2b' ? 'WHERE cliente_id = $1' : ''}`, finParams)).rows[0];
  }

  if (can(user, 'estoque:ver')) {
    const estParams = user.perfil === 'produtor' ? [user.produtor_id] : [];
    const filtroLote = user.perfil === 'produtor' ? 'AND produtor_id = $1' : '';
    out.alertas = (await db.query(`
      SELECT COUNT(*) FILTER (WHERE dias_para_vencer <= ${rules.EXPIRY_ALERT_DAYS})::INTEGER AS lotes_proximos_vencimento,
        COUNT(*) FILTER (WHERE dias_para_vencer <= ${rules.EXPIRY_BLOCK_DAYS})::INTEGER AS lotes_bloqueados
      FROM vw_lotes_disponibilidade WHERE saldo_milesimos > 0 ${filtroLote}`, estParams)).rows[0];
  }

  // Séries diárias (14 dias) e comparação dos últimos 30 dias com os 30 anteriores, para as tendências do painel.
  if (user.perfil !== 'produtor') {
    const verRecebimentos = can(user, 'financeiro:ver');
    const recebido = (cond) => (verRecebimentos ? `(SELECT COALESCE(SUM(pg.valor_centavos), 0) FROM pagamentos pg
        JOIN contas_receber cr ON cr.id = pg.conta_receber_id JOIN pedidos p ON p.id = cr.pedido_id
        WHERE ${filtroPedido} AND pg.estornado_em IS NULL AND ${cond.replace(/DATA/g, 'pg.recebido_em::date')})::INTEGER` : 'NULL::INTEGER');
    const serie = await db.query(`
      WITH dias AS (SELECT generate_series(CURRENT_DATE - 13, CURRENT_DATE, interval '1 day')::date AS dia)
      SELECT to_char(d.dia, 'YYYY-MM-DD') AS dia,
        (SELECT COUNT(*) FROM pedidos p WHERE ${filtroPedido} AND p.status <> 'cancelado' AND p.criado_em::date = d.dia)::INTEGER AS pedidos,
        (SELECT COALESCE(SUM(p.total_centavos), 0) FROM pedidos p WHERE ${filtroPedido} AND p.status = 'entregue' AND p.concluido_em::date = d.dia)::INTEGER AS faturado_centavos,
        ${recebido('DATA = d.dia')} AS recebido_centavos
      FROM dias d ORDER BY d.dia`, params);
    const janela = (col, cond) => `(SELECT ${col} FROM pedidos p WHERE ${filtroPedido} AND ${cond})`;
    const atual = (campo) => `${campo}::date >= CURRENT_DATE - 29`;
    const anterior = (campo) => `${campo}::date BETWEEN CURRENT_DATE - 59 AND CURRENT_DATE - 30`;
    const comp = await db.query(`SELECT
        ${janela('COUNT(*)', `p.status <> 'cancelado' AND ${atual('p.criado_em')}`)}::INTEGER AS pedidos_atual,
        ${janela('COUNT(*)', `p.status <> 'cancelado' AND ${anterior('p.criado_em')}`)}::INTEGER AS pedidos_anterior,
        ${janela('COALESCE(SUM(p.total_centavos), 0)', `p.status = 'entregue' AND ${atual('p.concluido_em')}`)}::INTEGER AS faturado_atual,
        ${janela('COALESCE(SUM(p.total_centavos), 0)', `p.status = 'entregue' AND ${anterior('p.concluido_em')}`)}::INTEGER AS faturado_anterior,
        ${recebido('DATA >= CURRENT_DATE - 29')} AS recebido_atual,
        ${recebido('DATA BETWEEN CURRENT_DATE - 59 AND CURRENT_DATE - 30')} AS recebido_anterior`, params);
    out.tendencias = { serie: serie.rows, comparativo_30d: comp.rows[0] };
  }

  if (isInternal(user)) {
    out.atividades = (await db.query(`
      SELECT h.alterado_em AS data, p.numero, h.status_anterior, h.status_novo, h.comentario, u.nome AS usuario_nome
      FROM historico_pedidos h JOIN pedidos p ON p.id = h.pedido_id LEFT JOIN usuarios u ON u.id = h.usuario_id
      ORDER BY h.alterado_em DESC, h.id DESC LIMIT 10`)).rows;
  }
  return out;
}

router.get('/dashboard', authenticate, requirePermission('dashboard'), ah(async (req, res) => {
  res.json(await dashboard(req.user));
}));

// Compatível com o painel v2 inicial.
router.get('/dashboard/kpis', authenticate, requirePermission('dashboard'), ah(async (req, res) => {
  res.json(await dashboard(req.user));
}));

router.get('/exportacao/produtos.csv', authenticate, requirePermission('exportacao'), ah(async (req, res) => {
  const { rows } = await db.query(`
    SELECT p.id, p.sku, p.nome, c.nome AS categoria, p.unidade, p.preco_varejo_centavos,
      COALESCE((SELECT SUM(saldo_milesimos) FROM lotes l WHERE l.produto_id = p.id), 0) AS saldo_milesimos
    FROM produtos p JOIN categorias c ON c.id = p.categoria_id ORDER BY p.id`);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const linhas = rows.map((r) => [r.id, esc(r.sku), esc(r.nome), esc(r.categoria), r.unidade, (r.preco_varejo_centavos / 100).toFixed(2), r.saldo_milesimos / 1000].join(';'));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename=encantos_da_serra_produtos.csv');
  res.send(`\ufeffid;sku;nome;categoria;unidade;preco;saldo\n${linhas.join('\n')}\n`);
}));

router.get('/exportacao/completo.json', authenticate, requirePermission('exportacao'), ah(async (req, res) => {
  const tabelas = ['clientes', 'enderecos_clientes', 'produtores', 'produtos', 'lotes', 'pedidos', 'itens_pedido', 'alocacoes_lotes',
    'movimentos_estoque', 'contas_receber', 'pagamentos', 'historico_pedidos', 'personalizados', 'orcamentos_personalizados'];
  const dump = { exportado_em: new Date().toISOString() };
  for (const t of tabelas) dump[t] = (await db.query(`SELECT * FROM ${t} ORDER BY id`)).rows;
  res.setHeader('Content-Disposition', 'attachment; filename=encantos_da_serra_export.json');
  res.json(dump);
}));

module.exports = router;
