#!/usr/bin/env node
// Gera docker/postgres/02-catalogo-oficial.sql a partir do official.js do repositório legado.
// Uso: node scripts/gerar-catalogo-oficial.js <caminho-do-repo-legado>
const fs = require('node:fs');
const path = require('node:path');

const legado = process.argv[2];
if (!legado) {
  console.error('Uso: node scripts/gerar-catalogo-oficial.js <caminho-do-repo-legado>');
  process.exit(1);
}
const official = require(path.resolve(legado, 'prototipo/dist/official.js'));

const CATEGORIAS = {
  'Bebidas': 1, 'Biscoitos e Desidratados': 2, 'Carnes e Defumados': 3, 'Doces': 4,
  'Geléias e Molhos': 5, 'Kits': 6, 'Mel': 7, 'Muçarela': 8, 'Queijos e Iguarias': 9,
};
const REFRIGERADOS = new Set(['Queijos e Iguarias', 'Muçarela', 'Carnes e Defumados']);
const PRODUTOR_NAO_INFORMADO = official.producers.length + 1;

const q = (v) => (v === null || v === undefined ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);
const centavos = (reais) => Math.round(Number(reais) * 100);

const produtorPorProduto = {};
const produtores = official.producers.map((p, i) => {
  const id = i + 1;
  p.productIds.forEach((pid) => { produtorPorProduto[pid] = id; });
  const [cidade] = p.city.split(',');
  const ficticio = p.evidence === 'ficticio';
  return `(${id}, ${q(p.name)}, ${q(ficticio ? 'Exemplo fictício' : cidade.trim())}, 'MG', ${q(p.note)})`;
});
produtores.push(`(${PRODUTOR_NAO_INFORMADO}, 'Produtor não informado no site', 'A confirmar', 'MG', 'Agrupa produtos cuja origem não consta na loja oficial; usado para registrar lotes até o levantamento com a empresa.')`);

const certificacoes = official.producers
  .map((p, i) => (p.certification ? `(${i + 1}, ${q(p.certification)}, 'pendente')` : null))
  .filter(Boolean);

const produtos = [];
const categoriasExtras = [];
const vinculos = [];
for (const p of official.products) {
  const id = Number(p.id.slice(1));
  const categoriaId = CATEGORIAS[p.category];
  if (!categoriaId) throw new Error(`Categoria desconhecida: ${p.category}`);
  const imagens = JSON.stringify(p.images && p.images.length ? p.images : [p.imageSource]);
  const comparacao = p.compareAtPrice || p.compare_at_price;
  produtos.push(`(${id}, ${q('ES-' + p.id.toUpperCase())}, ${q(p.slug)}, ${q(p.name)}, ${q(p.description)}, ${q(p.presentation)}, 'Encantos da Serra', ${categoriaId}, ${q(p.unit)}, ${centavos(p.price)}, ${comparacao ? centavos(comparacao) : 'NULL'}, ${Number(p.minimum || 0) * 1000}, ${p.perishable && REFRIGERADOS.has(p.category) ? 'TRUE' : 'FALSE'}, ${q(p.packing)}, ${p.perishable ? 'TRUE' : 'FALSE'}, ${q(imagens)}::jsonb, ${q(p.sourceUrl)}, ${q(p.verifiedAt)})`);
  for (const cat of p.categories || []) {
    if (CATEGORIAS[cat]) categoriasExtras.push(`(${id}, ${CATEGORIAS[cat]})`);
  }
  const produtorId = produtorPorProduto[p.id] || PRODUTOR_NAO_INFORMADO;
  vinculos.push(`(${id}, ${produtorId}, 0, ${centavos(p.cost)}, 0)`);
}

const sql = `-- GERADO por scripts/gerar-catalogo-oficial.js a partir do repositório legado (revisão ${official.revision}).
-- Não editar manualmente. Preços e fotos: loja oficial em ${official.checkedAt}. Custos de referência são fictícios (costIsDemo).

INSERT INTO produtores (id, nome, municipio, uf, observacoes) VALUES
${produtores.join(',\n')};

INSERT INTO certificacoes_produtor (produtor_id, tipo, status) VALUES
${certificacoes.join(',\n')};

INSERT INTO produtos (id, sku, slug, nome, descricao, apresentacao, marca, categoria_id, unidade, preco_varejo_centavos, preco_comparacao_centavos, estoque_minimo_milesimos, refrigerado, instrucao_embalagem, perecivel, imagens, url_origem, verificado_em) VALUES
${produtos.join(',\n')};

INSERT INTO produtos_categorias (produto_id, categoria_id) VALUES
${[...new Set(categoriasExtras)].join(',\n')}
ON CONFLICT DO NOTHING;

INSERT INTO produtos_produtores (produto_id, produtor_id, capacidade_mensal_milesimos, custo_referencia_centavos, prazo_producao_dias) VALUES
${vinculos.join(',\n')};
`;

const destino = path.join(__dirname, '..', 'docker', 'postgres', '02-catalogo-oficial.sql');
fs.writeFileSync(destino, sql);
console.log(`Gerado ${destino}: ${official.products.length} produtos, ${produtores.length} produtores.`);
