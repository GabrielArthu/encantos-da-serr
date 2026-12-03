const express = require('express');
const db = require('../db');
const rules = require('../businessRules');
const { ah, HttpError, toInt } = require('../http');
const { can, isInternal, optionalAuth } = require('../auth');

const router = express.Router();
router.use(optionalAuth);

const ORDENACAO = {
  loja: 'p.id ASC',
  nome_asc: 'p.nome ASC',
  nome_desc: 'p.nome DESC',
  preco_asc: 'p.preco_varejo_centavos ASC, p.nome',
  preco_desc: 'p.preco_varejo_centavos DESC, p.nome',
  desconto_desc: 'desconto_percentual DESC NULLS LAST, p.nome',
};

// "Liberado" = saldo disponível (sem reservas) em lotes fora do bloqueio de validade.
const SELECT_PRODUTO = `
  WITH estoque AS (
    SELECT produto_id,
      SUM(saldo_milesimos)::INTEGER AS saldo_milesimos,
      SUM(CASE WHEN dias_para_vencer IS NULL OR dias_para_vencer > ${rules.EXPIRY_BLOCK_DAYS} THEN GREATEST(disponivel_milesimos, 0) ELSE 0 END)::INTEGER AS liberado_milesimos
    FROM vw_lotes_disponibilidade GROUP BY produto_id
  )
  SELECT p.*, c.nome AS categoria_nome, c.slug AS categoria_slug,
    COALESCE(e.saldo_milesimos, 0) AS saldo_milesimos,
    COALESCE(e.liberado_milesimos, 0) AS liberado_milesimos,
    CASE WHEN p.preco_comparacao_centavos > p.preco_varejo_centavos
      THEN ROUND(100.0 * (p.preco_comparacao_centavos - p.preco_varejo_centavos) / p.preco_comparacao_centavos, 1) END AS desconto_percentual,
    (SELECT json_agg(json_build_object('id', cc.id, 'nome', cc.nome, 'slug', cc.slug) ORDER BY cc.nome)
       FROM produtos_categorias pc JOIN categorias cc ON cc.id = pc.categoria_id WHERE pc.produto_id = p.id) AS categorias,
    (SELECT json_agg(json_build_object('produtor_id', pp.produtor_id, 'produtor', pr.nome, 'custo_referencia_centavos', pp.custo_referencia_centavos))
       FROM produtos_produtores pp JOIN produtores pr ON pr.id = pp.produtor_id WHERE pp.produto_id = p.id) AS fornecimento
  FROM produtos p
  JOIN categorias c ON c.id = p.categoria_id
  LEFT JOIN estoque e ON e.produto_id = p.id`;

function present(p, user) {
  const out = {
    id: p.id,
    sku: p.sku,
    slug: p.slug,
    nome: p.nome,
    descricao: p.descricao,
    apresentacao: p.apresentacao,
    marca: p.marca,
    categoria: { id: p.categoria_id, nome: p.categoria_nome, slug: p.categoria_slug },
    categorias: p.categorias || [],
    unidade: p.unidade,
    preco_centavos: p.preco_varejo_centavos,
    preco_comparacao_centavos: p.preco_comparacao_centavos,
    desconto_percentual: p.desconto_percentual,
    imagens: p.imagens,
    url_origem: p.url_origem,
    verificado_em: p.verificado_em,
    perecivel: p.perecivel,
    refrigerado: p.refrigerado,
    maior_idade: p.maior_idade,
    disponivel: p.liberado_milesimos > 0,
  };
  if (isInternal(user)) {
    Object.assign(out, {
      instrucao_embalagem: p.instrucao_embalagem,
      estoque_minimo_milesimos: p.estoque_minimo_milesimos,
      saldo_milesimos: p.saldo_milesimos,
      liberado_milesimos: p.liberado_milesimos,
      abaixo_minimo: p.liberado_milesimos < p.estoque_minimo_milesimos,
      fornecimento: (p.fornecimento || []).map((f) => (can(user, 'catalogo:custos') ? f : { produtor_id: f.produtor_id, produtor: f.produtor })),
    });
  }
  return out;
}

router.get('/produtos', ah(async (req, res) => {
  const where = ['p.ativo = TRUE'];
  const params = [];
  const param = (value) => { params.push(value); return `$${params.length}`; };

  const busca = String(req.query.busca || '').trim();
  if (busca) {
    const b = param(`%${busca}%`);
    where.push(`(p.nome ILIKE ${b} OR p.descricao ILIKE ${b} OR p.sku ILIKE ${b} OR p.slug ILIKE ${b})`);
  }
  if (req.query.categoria && req.query.categoria !== 'todos') {
    const c = param(String(req.query.categoria));
    where.push(`EXISTS (SELECT 1 FROM produtos_categorias pc JOIN categorias cc ON cc.id = pc.categoria_id WHERE pc.produto_id = p.id AND (cc.slug = ${c} OR cc.id::text = ${c}))`);
  }
  if (req.query.preco_min) where.push(`p.preco_varejo_centavos >= ${param(Math.round(Number(req.query.preco_min) * 100))}`);
  if (req.query.preco_max) where.push(`p.preco_varejo_centavos <= ${param(Math.round(Number(req.query.preco_max) * 100))}`);
  if (req.query.disponivel === 'true') where.push('COALESCE(e.liberado_milesimos, 0) > 0');
  if (req.query.disponivel === 'false') where.push('COALESCE(e.liberado_milesimos, 0) = 0');
  if (req.query.promocao === 'true') where.push('p.preco_comparacao_centavos > p.preco_varejo_centavos');
  if (req.query.abaixo_minimo === 'true') where.push('COALESCE(e.liberado_milesimos, 0) < p.estoque_minimo_milesimos');

  const ordem = ORDENACAO[req.query.ordenar] || ORDENACAO.nome_asc;
  const pagina = Math.max(1, toInt(req.query.pagina, 1));
  const limite = Math.min(100, Math.max(1, toInt(req.query.limite, 20)));

  const base = `${SELECT_PRODUTO} WHERE ${where.join(' AND ')}`;
  const [{ rows: totalRows }, { rows }] = await Promise.all([
    db.query(`SELECT COUNT(*)::INTEGER AS total FROM (${base}) t`, params),
    db.query(`${base} ORDER BY ${ordem} LIMIT ${limite} OFFSET ${(pagina - 1) * limite}`, params),
  ]);
  const total = totalRows[0].total;
  const totalPaginas = Math.max(1, Math.ceil(total / limite));
  res.json({ total, pagina, limite, total_paginas: totalPaginas, tem_proxima: pagina < totalPaginas, tem_anterior: pagina > 1, itens: rows.map((p) => present(p, req.user)) });
}));

async function findProduto(identificador) {
  const isId = /^\d+$/.test(identificador);
  const { rows } = await db.query(`${SELECT_PRODUTO} WHERE ${isId ? 'p.id = $1' : 'p.slug = $1'}`, [isId ? Number(identificador) : identificador]);
  if (!rows[0]) throw new HttpError(404, `Produto '${identificador}' não encontrado.`);
  return rows[0];
}

router.get('/produtos/:identificador', ah(async (req, res) => {
  const p = await findProduto(req.params.identificador);
  const out = present(p, req.user);
  if (can(req.user, 'estoque:ver') && isInternal(req.user)) {
    const { rows } = await db.query('SELECT id, codigo, validade_em, dias_para_vencer, localizacao, saldo_milesimos, reservado_milesimos, disponivel_milesimos FROM vw_lotes_disponibilidade WHERE produto_id = $1 AND saldo_milesimos > 0 ORDER BY validade_em NULLS LAST, recebido_em', [p.id]);
    out.lotes = rows.map((l) => ({ ...l, status_validade: rules.expiryStatus(l.dias_para_vencer ?? Infinity) }));
  }
  res.json(out);
}));

router.get('/produtos/:identificador/preco', ah(async (req, res) => {
  const p = await findProduto(req.params.identificador);
  res.json({ produto_id: p.id, slug: p.slug, nome: p.nome, preco_comparacao_centavos: p.preco_comparacao_centavos, ...rules.simulateInstallments(p.preco_varejo_centavos) });
}));

router.get('/categorias', ah(async (req, res) => {
  const { rows } = await db.query(`
    SELECT c.id, c.nome, c.slug, COUNT(pc.produto_id)::INTEGER AS total_produtos
    FROM categorias c
    LEFT JOIN produtos_categorias pc ON pc.categoria_id = c.id
    LEFT JOIN produtos p ON p.id = pc.produto_id AND p.ativo = TRUE
    GROUP BY c.id ORDER BY c.nome`);
  res.json(rows);
}));

router.get('/canais', ah(async (req, res) => {
  res.json((await db.query('SELECT id, nome FROM canais WHERE ativo = TRUE ORDER BY id')).rows);
}));

module.exports = router;
