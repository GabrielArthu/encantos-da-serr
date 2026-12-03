const express = require('express');
const db = require('../db');
const { ah, HttpError } = require('../http');
const { authenticate, can, isInternal } = require('../auth');

const router = express.Router();
router.use(authenticate);

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const hojeSP = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

function periodo(q) {
  const fim = ISO.test(q.fim || '') ? q.fim : hojeSP();
  const ini = ISO.test(q.ini || '') ? q.ini : `${fim.slice(0, 8)}01`;
  if (ini > fim) throw new HttpError(400, 'A data inicial deve ser anterior à final.');
  const dias = Math.round((Date.parse(fim) - Date.parse(ini)) / 86400000) + 1;
  if (dias > 731) throw new HttpError(400, 'Período máximo de 2 anos.');
  return { ini, fim, dias };
}

const col = (id, rotulo, tipo = 'texto') => ({ id, rotulo, tipo });
const somar = (linhas, ...ids) => Object.fromEntries(ids.map((id) => [id, linhas.reduce((s, l) => s + (Number(l[id]) || 0), 0)]));
const b2b = (u) => u.perfil === 'cliente_b2b';

/** Cliente B2B vê só os próprios números; produtor não tem relatórios. */
const RELATORIOS = {
  'contas-receber': {
    titulo: 'Contas a receber em aberto',
    descricao: 'Posição de hoje: saldo por fatura, atraso e faixa de aging.',
    cliente: { titulo: 'Minhas faturas em aberto', descricao: 'Posição de hoje: saldo de cada fatura e dias de atraso.' },
    usaPeriodo: false,
    pode: (u) => can(u, 'financeiro:ver'),
    async gerar(u) {
      const params = [];
      let filtro = '';
      if (b2b(u)) { params.push(u.cliente_id); filtro = 'AND crs.cliente_id = $1'; }
      const { rows } = await db.query(`
        SELECT p.numero AS pedido, cl.nome AS cliente, cr.emitida_em::date AS emitida, crs.vencimento_em AS vencimento,
          crs.valor_centavos AS valor, crs.recebido_centavos AS recebido, crs.saldo_centavos AS saldo, crs.dias_atraso,
          CASE WHEN crs.dias_atraso = 0 THEN 'A vencer' WHEN crs.dias_atraso <= 30 THEN '1–30 dias' WHEN crs.dias_atraso <= 60 THEN '31–60 dias' ELSE '60+ dias' END AS faixa
        FROM vw_contas_receber_saldos crs
        JOIN contas_receber cr ON cr.id = crs.id JOIN pedidos p ON p.id = crs.pedido_id JOIN clientes cl ON cl.id = crs.cliente_id
        WHERE crs.saldo_centavos > 0 ${filtro}
        ORDER BY crs.dias_atraso DESC, crs.vencimento_em`, params);
      const colunas = [col('pedido', 'Pedido'), ...(b2b(u) ? [] : [col('cliente', 'Cliente')]), col('emitida', 'Emitida', 'data'), col('vencimento', 'Vencimento', 'data'),
        col('valor', 'Valor', 'moeda'), col('recebido', 'Recebido', 'moeda'), col('saldo', 'Saldo', 'moeda'), col('dias_atraso', 'Dias de atraso', 'inteiro'), col('faixa', 'Faixa')];
      return { colunas, linhas: rows, totais: somar(rows, 'valor', 'recebido', 'saldo') };
    },
  },

  'vendas-produto': {
    titulo: 'Vendas por produto',
    descricao: 'Pedidos entregues no período: quantidade, faturamento e preço médio por produto.',
    cliente: { titulo: 'Minhas compras por produto', descricao: 'Pedidos entregues no período: quantidade, valor e preço médio pago por produto.' },
    usaPeriodo: true,
    pode: (u) => can(u, 'pedidos:ver') && (isInternal(u) || b2b(u)),
    async gerar(u, per) {
      const custos = can(u, 'catalogo:custos');
      const params = [per.ini, per.fim];
      let filtro = '';
      if (b2b(u)) { params.push(u.cliente_id); filtro = 'AND p.cliente_id = $3'; }
      const { rows } = await db.query(`
        SELECT pr.nome AS produto, pr.sku, ip.unidade_snapshot AS unidade, SUM(ip.quantidade_milesimos)::INTEGER AS quantidade,
          COUNT(DISTINCT p.id)::INTEGER AS pedidos, SUM(ip.subtotal_centavos)::INTEGER AS faturamento,
          ROUND(SUM(ip.subtotal_centavos) * 1000.0 / NULLIF(SUM(ip.quantidade_milesimos), 0))::INTEGER AS preco_medio
          ${custos ? `, COALESCE(SUM((SELECT SUM(a.quantidade_milesimos * a.custo_unitario_snapshot_centavos / 1000.0) FROM alocacoes_lotes a
              WHERE a.item_pedido_id = ip.id AND a.status = 'baixada')), 0)::INTEGER AS custo` : ''}
        FROM itens_pedido ip JOIN pedidos p ON p.id = ip.pedido_id JOIN produtos pr ON pr.id = ip.produto_id
        WHERE p.status = 'entregue' AND p.concluido_em >= $1::date AND p.concluido_em < $2::date + 1 ${filtro}
        GROUP BY pr.id, pr.nome, pr.sku, ip.unidade_snapshot
        ORDER BY faturamento DESC`, params);
      const linhas = rows.map((r) => (custos ? { ...r, margem: r.faturamento - r.custo, margem_pct: r.faturamento ? (r.faturamento - r.custo) / r.faturamento : null } : r));
      const colunas = [col('produto', 'Produto'), col('sku', 'SKU'), col('quantidade', 'Quantidade', 'qtd'), col('unidade', 'Unidade'), col('pedidos', 'Pedidos', 'inteiro'),
        col('faturamento', b2b(u) ? 'Valor comprado' : 'Faturamento', 'moeda'), col('preco_medio', 'Preço médio', 'moeda'),
        ...(custos ? [col('custo', 'Custo (FEFO)', 'moeda'), col('margem', 'Margem', 'moeda'), col('margem_pct', 'Margem %', 'pct')] : [])];
      const totais = somar(linhas, 'faturamento', ...(custos ? ['custo', 'margem'] : []));
      if (custos && totais.faturamento) totais.margem_pct = totais.margem / totais.faturamento;
      return { colunas, linhas, totais };
    },
  },

  'vendas-cliente': {
    titulo: 'Vendas por cliente',
    descricao: 'Pedidos entregues no período por cliente: faturamento, ticket médio e última compra.',
    usaPeriodo: true,
    pode: (u) => can(u, 'clientes:ver'),
    async gerar(u, per) {
      const fin = can(u, 'financeiro:ver');
      const { rows } = await db.query(`
        SELECT cl.nome AS cliente, cl.tipo, COUNT(*)::INTEGER AS pedidos, SUM(p.total_centavos)::INTEGER AS faturamento,
          ROUND(AVG(p.total_centavos))::INTEGER AS ticket_medio, MAX(p.concluido_em)::date AS ultima_compra
          ${fin ? ', (SELECT COALESCE(SUM(s.saldo_centavos), 0) FROM vw_contas_receber_saldos s WHERE s.cliente_id = cl.id)::INTEGER AS saldo_aberto' : ''}
        FROM pedidos p JOIN clientes cl ON cl.id = p.cliente_id
        WHERE p.status = 'entregue' AND p.concluido_em >= $1::date AND p.concluido_em < $2::date + 1
        GROUP BY cl.id, cl.nome, cl.tipo
        ORDER BY faturamento DESC`, [per.ini, per.fim]);
      const colunas = [col('cliente', 'Cliente'), col('tipo', 'Tipo'), col('pedidos', 'Pedidos', 'inteiro'), col('faturamento', 'Faturamento', 'moeda'),
        col('ticket_medio', 'Ticket médio', 'moeda'), col('ultima_compra', 'Última compra', 'data'), ...(fin ? [col('saldo_aberto', 'Saldo em aberto', 'moeda')] : [])];
      return { colunas, linhas: rows, totais: somar(rows, 'pedidos', 'faturamento', ...(fin ? ['saldo_aberto'] : [])) };
    },
  },

  'giro-estoque': {
    titulo: 'Giro de estoque',
    descricao: 'Entradas, vendas e perdas no período, giro sobre o estoque médio e dias de cobertura.',
    usaPeriodo: true,
    pode: (u) => can(u, 'estoque:ver') && isInternal(u),
    async gerar(u, per) {
      const { rows } = await db.query(`
        WITH mov AS (
          SELECT l.produto_id,
            SUM(m.quantidade_milesimos) FILTER (WHERE m.tipo IN ('entrada', 'ajuste_entrada', 'estorno')) AS entradas,
            SUM(m.quantidade_milesimos) FILTER (WHERE m.tipo = 'venda') AS vendas,
            SUM(m.quantidade_milesimos) FILTER (WHERE m.tipo IN ('perda', 'ajuste_saida')) AS perdas
          FROM movimentos_estoque m JOIN lotes l ON l.id = m.lote_id
          WHERE m.criado_em >= $1::date AND m.criado_em < $2::date + 1
          GROUP BY l.produto_id
        )
        SELECT pr.nome AS produto, pr.unidade, COALESCE((SELECT SUM(saldo_milesimos) FROM lotes l WHERE l.produto_id = pr.id), 0)::INTEGER AS saldo,
          COALESCE(mov.entradas, 0)::INTEGER AS entradas, COALESCE(mov.vendas, 0)::INTEGER AS vendas, COALESCE(mov.perdas, 0)::INTEGER AS perdas
        FROM produtos pr LEFT JOIN mov ON mov.produto_id = pr.id
        WHERE pr.ativo AND (mov.produto_id IS NOT NULL OR EXISTS (SELECT 1 FROM lotes l WHERE l.produto_id = pr.id AND l.saldo_milesimos > 0))
        ORDER BY COALESCE(mov.vendas, 0) DESC, pr.nome`, [per.ini, per.fim]);
      const linhas = rows.map((r) => {
        const inicial = r.saldo - r.entradas + r.vendas + r.perdas;
        const medio = (inicial + r.saldo) / 2;
        const porDia = r.vendas / per.dias;
        return {
          ...r,
          giro: medio > 0 ? Math.round((r.vendas / medio) * 100) / 100 : null,
          cobertura_dias: porDia > 0 ? Math.round(r.saldo / porDia) : null,
          perda_pct: r.vendas + r.perdas > 0 ? r.perdas / (r.vendas + r.perdas) : null,
        };
      });
      const colunas = [col('produto', 'Produto'), col('unidade', 'Unidade'), col('saldo', 'Saldo atual', 'qtd'), col('entradas', 'Entradas', 'qtd'), col('vendas', 'Vendas', 'qtd'),
        col('perdas', 'Perdas', 'qtd'), col('perda_pct', 'Perda %', 'pct'), col('giro', 'Giro no período', 'decimal'), col('cobertura_dias', 'Cobertura (dias)', 'inteiro')];
      return { colunas, linhas, totais: {} };
    },
  },
};

function celulaCsv(v, tipo) {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  if (tipo === 'moeda') return (n / 100).toFixed(2).replace('.', ',');
  if (tipo === 'qtd') return String(n / 1000).replace('.', ',');
  if (tipo === 'pct') return `${(n * 100).toFixed(1).replace('.', ',')}%`;
  if (tipo === 'decimal' || tipo === 'inteiro') return String(n).replace('.', ',');
  if (tipo === 'data') return String(v).slice(0, 10).split('-').reverse().join('/');
  return `"${String(v).replace(/"/g, '""')}"`;
}

function csv(r) {
  const head = r.colunas.map((c) => `"${c.rotulo}"`).join(';');
  const linhas = r.linhas.map((l) => r.colunas.map((c) => celulaCsv(l[c.id], c.tipo)).join(';'));
  if (Object.keys(r.totais).length) linhas.push(r.colunas.map((c, i) => (i === 0 ? '"Total"' : celulaCsv(r.totais[c.id], c.tipo))).join(';'));
  return `\ufeff${head}\n${linhas.join('\n')}\n`;
}

const textos = (def, user) => (b2b(user) && def.cliente ? def.cliente : { titulo: def.titulo, descricao: def.descricao });

router.get('/', (req, res) => {
  res.json(Object.entries(RELATORIOS).filter(([, r]) => r.pode(req.user))
    .map(([id, r]) => ({ id, ...textos(r, req.user), usa_periodo: r.usaPeriodo })));
});

router.get('/:tipo', ah(async (req, res) => {
  const def = RELATORIOS[req.params.tipo];
  if (!def) throw new HttpError(404, 'Relatório não encontrado.');
  if (!def.pode(req.user)) throw new HttpError(403, `Perfil ${req.user.perfil} sem acesso a este relatório.`);
  const per = periodo(req.query);
  const r = await def.gerar(req.user, per);
  const out = { id: req.params.tipo, ...textos(def, req.user), usa_periodo: def.usaPeriodo, periodo: def.usaPeriodo ? per : null, gerado_em: new Date().toISOString(), ...r };
  if (req.query.formato === 'csv') {
    const sufixo = def.usaPeriodo ? `${per.ini}_${per.fim}` : hojeSP();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename=encantos_${req.params.tipo}_${sufixo}.csv`);
    return res.send(csv(out));
  }
  res.json(out);
}));

module.exports = router;
module.exports.RELATORIOS = RELATORIOS;
module.exports.interno = { periodo, csv };
