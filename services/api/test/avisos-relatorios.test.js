const test = require('node:test');
const assert = require('node:assert/strict');
const relatorios = require('../src/routes/relatorios');
const { escopo } = require('../src/services/avisos');

const { periodo, csv } = relatorios.interno;
const U = {
  admin: { perfil: 'administrador' },
  financeiro: { perfil: 'financeiro' },
  operacoes: { perfil: 'operacoes' },
  atendimento: { perfil: 'atendimento' },
  b2b: { perfil: 'cliente_b2b', cliente_id: 7 },
  produtor: { perfil: 'produtor', produtor_id: 3 },
};

test('período: padrão é do dia 1 do mês até a data final, com contagem de dias inclusiva', () => {
  assert.deepEqual(periodo({ fim: '2026-11-20' }), { ini: '2026-11-01', fim: '2026-11-20', dias: 20 });
  assert.equal(periodo({ ini: '2026-01-01', fim: '2026-12-31' }).dias, 365);
});

test('período: rejeita data inicial depois da final e intervalos acima de 2 anos', () => {
  assert.throws(() => periodo({ ini: '2026-12-05', fim: '2026-12-01' }), /anterior à final/);
  assert.throws(() => periodo({ ini: '2023-01-01', fim: '2026-01-01' }), /2 anos/);
});

test('período: datas mal formadas caem no padrão em vez de chegar ao SQL', () => {
  const p = periodo({ ini: "2026-01-01'; DROP TABLE pedidos;--", fim: '2026-11-20' });
  assert.equal(p.ini, '2026-11-01');
});

test('CSV: BOM, ponto e vírgula, vírgula decimal, datas no padrão brasileiro e linha de total', () => {
  const out = csv({
    colunas: [{ id: 'nome', rotulo: 'Produto', tipo: 'texto' }, { id: 'qtd', rotulo: 'Qtd', tipo: 'qtd' }, { id: 'v', rotulo: 'Valor', tipo: 'moeda' },
      { id: 'p', rotulo: 'Margem %', tipo: 'pct' }, { id: 'd', rotulo: 'Data', tipo: 'data' }, { id: 'n', rotulo: 'Pedidos', tipo: 'inteiro' }],
    linhas: [{ nome: 'Queijo "Canastra"', qtd: 1500, v: 123456, p: 0.4857, d: '2026-11-25', n: 3 }],
    totais: { v: 123456, n: 3 },
  });
  const [cab, linha, total] = out.replace('\ufeff', '').trim().split('\n');
  assert.ok(out.startsWith('\ufeff'));
  assert.equal(cab, '"Produto";"Qtd";"Valor";"Margem %";"Data";"Pedidos"');
  assert.equal(linha, '"Queijo ""Canastra""";1,5;1234,56;48,6%;25/11/2026;3');
  assert.equal(total, '"Total";;1234,56;;;3');
});

test('CSV: sem totais não gera linha de total', () => {
  const out = csv({ colunas: [{ id: 'a', rotulo: 'A', tipo: 'texto' }], linhas: [{ a: 'x' }], totais: {} });
  assert.equal(out.replace('\ufeff', '').trim().split('\n').length, 2);
});

test('relatórios por perfil: cliente vê só os próprios, produtor nenhum, operações sem financeiro', () => {
  const ids = (u) => Object.entries(relatorios.RELATORIOS).filter(([, r]) => r.pode({ ...u, id: 1 })).map(([id]) => id);
  assert.deepEqual(ids(U.admin), ['contas-receber', 'vendas-produto', 'vendas-cliente', 'giro-estoque']);
  assert.deepEqual(ids(U.financeiro), ['contas-receber', 'vendas-produto', 'vendas-cliente']);
  assert.deepEqual(ids(U.operacoes), ['vendas-produto', 'giro-estoque']);
  assert.deepEqual(ids(U.b2b), ['contas-receber', 'vendas-produto']);
  assert.deepEqual(ids(U.produtor), []);
});

test('avisos: administrador vê tudo; perfis internos pelo perfil; externos só os próprios e do tipo certo', () => {
  const de = (u) => { const params = []; return { where: escopo(u, params), params }; };
  assert.equal(de(U.admin).where, 'TRUE');
  assert.deepEqual(de(U.financeiro), { where: '$1 = ANY(a.perfis)', params: ['financeiro'] });
  const b2b = de(U.b2b);
  assert.deepEqual(b2b.params, [7]);
  assert.match(b2b.where, /a\.cliente_id = \$1/);
  assert.match(b2b.where, /titulo_externo IS NOT NULL/);
  assert.doesNotMatch(b2b.where, /lote_validade|estoque_minimo/);
  const prod = de(U.produtor);
  assert.deepEqual(prod.params, [3]);
  assert.match(prod.where, /a\.produtor_id = \$1 AND a\.tipo = 'lote_validade'/);
});

test('avisos: o índice do parâmetro segue os parâmetros já existentes na consulta', () => {
  const params = [99];
  assert.equal(escopo(U.atendimento, params), '$2 = ANY(a.perfis)');
  assert.deepEqual(params, [99, 'atendimento']);
});
