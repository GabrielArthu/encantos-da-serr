// Testes de integração contra a API rodando (docker-compose up). Criam dados no banco de desenvolvimento.
// Uso: API_URL=http://localhost:4000 npm run test:api
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const API = process.env.API_URL || 'http://localhost:4000';
const tokens = {};
const LOGINS = {
  admin: ['admin@encantosdaserra.com.br', 'admin123'],
  atendimento: ['atendimento@encantosdaserra.com.br', 'operador123'],
  estoque: ['estoque@encantosdaserra.com.br', 'operador123'],
  financeiro: ['financeiro@encantosdaserra.com.br', 'operador123'],
  compras: ['compras@encantosdaserra.com.br', 'operador123'],
  b2b: ['compras@emporioraizes.com.br', 'operador123'],
  produtor: ['contato@familiaoliveira.com.br', 'operador123'],
};

async function call(method, path, { as, body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(as ? { Authorization: `Bearer ${tokens[as]}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}
const get = (path, as) => call('GET', path, { as });
const post = (path, body, as) => call('POST', path, { body, as });
const mover = (id, status, as, motivo) => post(`/api/pedidos/${id}/transicao`, { status, motivo }, as);
const lote = async (id) => (await get('/api/estoque/lotes?com_saldo=false', 'admin')).data.find((l) => l.id === id);

before(async () => {
  for (const [k, [email, senha]] of Object.entries(LOGINS)) {
    const r = await post('/api/auth/login', { email, senha });
    assert.equal(r.status, 200, `login ${k}: ${JSON.stringify(r.data)}`);
    tokens[k] = r.data.token;
  }
});

test('health, rotas e os 6 perfis RBAC', async () => {
  assert.equal((await get('/health')).data.status, 'ok');
  assert.ok((await get('/api/rotas')).data.endpoints.length >= 40);
  const perfis = (await get('/api/perfis')).data.map((p) => p.id);
  assert.deepEqual(perfis.sort(), ['administrador', 'atendimento', 'cliente_b2b', 'financeiro', 'operacoes', 'produtor']);
});

test('login inválido e rota protegida sem token', async () => {
  assert.equal((await post('/api/auth/login', { email: 'admin@encantosdaserra.com.br', senha: 'errada' })).status, 401);
  assert.equal((await get('/api/pedidos')).status, 401);
  assert.equal((await get('/api/auth/me', 'b2b')).data.cliente_id, 2);
});

test('catálogo oficial com busca, filtro, ordenação, paginação, ficha e parcelas', async () => {
  const todos = (await get('/api/produtos?limite=100')).data;
  assert.equal(todos.total, 69);
  const pag = (await get('/api/produtos?limite=10&pagina=2&ordenar=preco_asc')).data;
  assert.equal(pag.itens.length, 10);
  assert.ok(pag.itens[0].preco_centavos <= pag.itens[9].preco_centavos);
  assert.ok((await get('/api/produtos?busca=cachaça')).data.itens.every((p) => /cacha/i.test(p.nome + p.descricao)));
  assert.ok((await get('/api/produtos?categoria=bebidas&limite=100')).data.total >= 7);
  assert.equal((await get('/api/produtos?promocao=true')).data.itens[0].id, 8);
  const ficha = (await get('/api/produtos/provolone-recheado-com-picanha-suina-defumada-400g')).data;
  assert.equal(ficha.id, 1);
  assert.equal(ficha.fornecimento, undefined, 'visitante não vê fornecimento/custo');
  assert.equal((await get('/api/produtos/1', 'b2b')).data.fornecimento, undefined, 'cliente B2B não vê custo');
  assert.ok((await get('/api/produtos/1', 'admin')).data.fornecimento[0].custo_referencia_centavos > 0);
  assert.equal((await get('/api/produtos/1/preco')).data.pix_centavos, 4076);
  assert.equal((await get('/api/categorias')).data.length, 9);
});

test('RBAC bloqueia módulos fora do perfil', async () => {
  assert.equal((await get('/api/financeiro/contas-receber', 'atendimento')).status, 403);
  assert.equal((await get('/api/financeiro/contas-receber', 'estoque')).status, 403);
  assert.equal((await get('/api/clientes', 'estoque')).status, 403);
  assert.equal((await get('/api/clientes', 'b2b')).status, 403);
  assert.equal((await get('/api/estoque/lotes', 'b2b')).status, 403);
  assert.equal((await get('/api/financeiro/contas-receber', 'compras')).status, 403);
  assert.equal((await get('/api/auth/me', 'compras')).data.perfil, 'operacoes');
  assert.equal((await get('/api/exportacao/produtos.csv', 'financeiro')).status, 403);
  assert.equal((await get('/api/financeiro/contas-receber', 'produtor')).status, 403);
});

test('cliente B2B vê só os próprios pedidos e faturas; produtor só os próprios lotes', async () => {
  const pedidos = (await get('/api/pedidos', 'b2b')).data;
  assert.ok(pedidos.length > 0 && pedidos.every((p) => p.cliente_id === 2));
  const contas = (await get('/api/financeiro/contas-receber', 'b2b')).data;
  assert.ok(contas.length > 0 && contas.every((c) => c.cliente_id === 2));
  const outro = (await get('/api/pedidos', 'admin')).data.find((p) => p.cliente_id !== 2);
  assert.equal((await get(`/api/pedidos/${outro.id}`, 'b2b')).status, 404);

  const lotes = (await get('/api/estoque/lotes', 'produtor')).data;
  assert.ok(lotes.length > 0 && lotes.every((l) => l.produtor_id === 6));
  assert.equal(lotes[0].custo_unitario_centavos, undefined);
  for (const p of (await get('/api/pedidos', 'produtor')).data) assert.equal(p.cliente_nome, undefined);
});

test('fluxo completo à vista: pagamento antes da separação, reserva FEFO e baixa única na entrega', async () => {
  const chave = crypto.randomUUID();
  const novo = await post('/api/pedidos', { cliente_id: 1, canal_id: 1, itens: [{ produto_id: 3, quantidade: 1 }], chave_idempotencia: chave }, 'atendimento');
  assert.equal(novo.status, 201);
  const id = novo.data.id;
  const repetido = await post('/api/pedidos', { cliente_id: 1, itens: [{ produto_id: 3, quantidade: 1 }], chave_idempotencia: chave }, 'atendimento');
  assert.equal(repetido.status, 200);
  assert.equal(repetido.data.id, id, 'mesma chave não duplica pedido');

  assert.equal((await mover(id, 'separacao', 'admin')).status, 422, 'não pula etapas');
  assert.equal((await mover(id, 'analise', 'estoque')).status, 422, 'estoque não opera atendimento');
  assert.equal((await mover(id, 'analise', 'atendimento')).status, 200);
  const cobranca = await mover(id, 'aguardando_pagamento', 'atendimento');
  assert.equal(cobranca.status, 200);
  assert.equal(cobranca.data.financeiro, undefined, 'atendimento não vê detalhe financeiro');

  const detalhe = (await get(`/api/pedidos/${id}`, 'financeiro')).data;
  const conta = detalhe.financeiro;
  assert.equal(conta.valor_centavos, 4900);
  assert.equal((await mover(id, 'separacao', 'financeiro')).status, 422, 'à vista exige pagamento');

  const pg1 = await post('/api/financeiro/pagamentos', { conta_receber_id: conta.id, valor_centavos: 900, meio: 'pix' }, 'financeiro');
  assert.equal(pg1.status, 201);
  assert.equal(pg1.data.conta.status_financeiro, 'parcial');
  assert.equal((await post('/api/financeiro/pagamentos', { conta_receber_id: conta.id, valor_centavos: 4001, meio: 'pix' }, 'financeiro')).status, 422, 'não excede o saldo');
  const chavePg = crypto.randomUUID();
  await post('/api/financeiro/pagamentos', { conta_receber_id: conta.id, valor_centavos: 4000, meio: 'pix', chave_idempotencia: chavePg }, 'financeiro');
  const pgRepetido = await post('/api/financeiro/pagamentos', { conta_receber_id: conta.id, valor_centavos: 4000, meio: 'pix', chave_idempotencia: chavePg }, 'financeiro');
  assert.equal(pgRepetido.status, 200, 'pagamento idempotente');
  assert.equal(pgRepetido.data.conta.status_financeiro, 'quitada');

  const antes = await lote(4);
  const sep = await mover(id, 'separacao', 'financeiro');
  assert.equal(sep.status, 200);
  assert.equal(sep.data.alocacoes[0].lote_id, 4);
  assert.equal((await lote(4)).reservado_milesimos, antes.reservado_milesimos + 1000);
  assert.equal((await lote(4)).saldo_milesimos, antes.saldo_milesimos, 'reserva não baixa saldo');

  assert.equal((await mover(id, 'pronto', 'estoque')).status, 200);
  assert.equal((await mover(id, 'transito', 'estoque')).status, 200);
  const entregue = await mover(id, 'entregue', 'estoque');
  assert.equal(entregue.status, 200);
  assert.ok(entregue.data.concluido_em);
  const depois = await lote(4);
  assert.equal(depois.saldo_milesimos, antes.saldo_milesimos - 1000);
  assert.equal(depois.reservado_milesimos, antes.reservado_milesimos);
  assert.equal((await mover(id, 'entregue', 'estoque')).status, 422, 'não baixa duas vezes');
  assert.equal((await lote(4)).saldo_milesimos, depois.saldo_milesimos);
  assert.equal((await mover(id, 'cancelado', 'admin', 'teste')).status, 422, 'entregue não cancela');
});

test('venda a prazo exige fiado autorizado e respeita o limite de crédito', async () => {
  const semFiado = (await post('/api/pedidos', { cliente_id: 1, condicao_pagamento: 'prazo', vencimento_em: '2099-01-01', itens: [{ produto_id: 2, quantidade: 1 }] }, 'atendimento')).data;
  await mover(semFiado.id, 'analise', 'atendimento');
  const r = await mover(semFiado.id, 'aguardando_pagamento', 'atendimento');
  assert.equal(r.status, 422);
  assert.match(r.data.error, /autorização/);

  const acimaLimite = (await post('/api/pedidos', { cliente_id: 4, condicao_pagamento: 'prazo', vencimento_em: '2099-01-01', itens: [{ produto_id: 3, quantidade: 100 }] }, 'atendimento')).data;
  await mover(acimaLimite.id, 'analise', 'atendimento');
  const r2 = await mover(acimaLimite.id, 'aguardando_pagamento', 'atendimento');
  assert.equal(r2.status, 422);
  assert.match(r2.data.error, /Limite de crédito/);
  await mover(acimaLimite.id, 'cancelado', 'atendimento', 'Teste de limite');
  await mover(semFiado.id, 'cancelado', 'atendimento', 'Teste sem fiado');
});

test('estoque insuficiente impede a separação sem reserva parcial', async () => {
  const p = (await post('/api/pedidos', { cliente_id: 2, condicao_pagamento: 'prazo', vencimento_em: '2099-01-01', itens: [{ produto_id: 6, quantidade: 1 }, { produto_id: 2, quantidade: 1 }] }, 'atendimento')).data;
  await mover(p.id, 'analise', 'atendimento');
  await mover(p.id, 'aguardando_pagamento', 'atendimento');
  const goiabadaAntes = (await lote(3)).reservado_milesimos;
  const r = await mover(p.id, 'separacao', 'financeiro');
  assert.equal(r.status, 409);
  assert.match(r.data.error, /insuficiente/);
  assert.equal((await lote(3)).reservado_milesimos, goiabadaAntes, 'nada reservado');
  assert.equal((await mover(p.id, 'cancelado', 'atendimento', 'Sem estoque')).status, 200);
});

test('cancelamento libera reserva e cancela a conta sem pagamentos', async () => {
  const p = (await post('/api/pedidos', { cliente_id: 2, condicao_pagamento: 'prazo', vencimento_em: '2099-01-01', itens: [{ produto_id: 5, quantidade: 1 }] }, 'b2b')).data;
  assert.equal(p.cliente_id, 2);
  await mover(p.id, 'analise', 'atendimento');
  await mover(p.id, 'aguardando_pagamento', 'atendimento');
  const antes = (await lote(6)).reservado_milesimos;
  await mover(p.id, 'separacao', 'financeiro');
  assert.equal((await lote(6)).reservado_milesimos, antes + 1000);
  assert.equal((await mover(p.id, 'cancelado', 'atendimento')).status, 422, 'motivo obrigatório');
  const c = await mover(p.id, 'cancelado', 'atendimento', 'Cliente desistiu');
  assert.equal(c.status, 200);
  assert.equal((await lote(6)).reservado_milesimos, antes);
  assert.equal((await get(`/api/pedidos/${p.id}`, 'financeiro')).data.financeiro, null, 'conta cancelada sai do contas a receber');
});

test('personalizado: orçamento com evidência antes da cobrança', async () => {
  const p = (await post('/api/pedidos', { cliente_id: 3, tipo: 'personalizado', personalizado: { descricao: 'Kit teste' }, itens: [{ produto_id: 4, quantidade: 1 }] }, 'atendimento')).data;
  await mover(p.id, 'analise', 'atendimento');
  assert.equal((await mover(p.id, 'aguardando_pagamento', 'atendimento')).status, 422);
  const orc = await post(`/api/pedidos/${p.id}/orcamentos`, { valor_centavos: 1500, detalhes: 'Caixa kraft' }, 'atendimento');
  assert.equal(orc.status, 201);
  assert.equal(orc.data.status, 'orcamento');
  assert.equal((await post(`/api/pedidos/${p.id}/orcamentos/1/aprovar`, {}, 'atendimento')).status, 400, 'exige evidência');
  const ap = await post(`/api/pedidos/${p.id}/orcamentos/1/aprovar`, { evidencia: 'WhatsApp 10:32' }, 'atendimento');
  assert.equal(ap.status, 200);
  assert.equal(ap.data.total_centavos, 3000 + 1500);
  assert.equal((await mover(p.id, 'aguardando_pagamento', 'atendimento')).status, 200);
  await mover(p.id, 'cancelado', 'atendimento', 'Limpeza do teste');
});

test('entrada de lote com pesagem e perda justificada', async () => {
  const base = { produto_id: 7, produtor_id: 7, localizacao: 'Teste', quantidade: 5, validade_em: '2099-01-01', peso_esperado_gramas: 2500, peso_aferido_gramas: 2300 };
  const divergente = await post('/api/estoque/lotes', { ...base, codigo: `T-${Date.now()}` }, 'estoque');
  assert.equal(divergente.status, 422);
  assert.equal((await post('/api/estoque/lotes', { ...base, codigo: 'X' }, 'financeiro')).status, 403);
  const ok = await post('/api/estoque/lotes', { ...base, codigo: `T-${Date.now()}`, divergencia_justificativa: 'Desidratação no transporte' }, 'estoque');
  assert.equal(ok.status, 201);
  assert.equal(ok.data.pesagem.valido, false);
  assert.equal((await post(`/api/estoque/lotes/${ok.data.id}/perdas`, { quantidade: 1 }, 'estoque')).status, 400, 'motivo obrigatório');
  assert.equal((await post(`/api/estoque/lotes/${ok.data.id}/perdas`, { quantidade: 6, motivo: 'x' }, 'estoque')).status, 422, 'não excede saldo livre');
  const perda = await post(`/api/estoque/lotes/${ok.data.id}/perdas`, { quantidade: 1, motivo: 'Avaria na embalagem' }, 'estoque');
  assert.equal(perda.status, 201);
  assert.equal(perda.data.saldo_milesimos, 4000);
  assert.deepEqual((await post('/api/estoque/conferencia-peso', { peso_esperado_gramas: 1000, peso_aferido_gramas: 1045 })).status, 401);
  assert.equal((await post('/api/estoque/conferencia-peso', { peso_esperado_gramas: 1000, peso_aferido_gramas: 1045 }, 'estoque')).data.valido, true);
});

test('formulário público cria cliente e pedido com protocolo', async () => {
  const r = await post('/api/publico/pedidos', { nome: 'Visitante Teste', telefone: `(31) 9${Date.now() % 100000000}`, canal_id: 2, itens: [{ produto_id: 6, quantidade: 2 }], personalizacao: 'Embrulho para presente' });
  assert.equal(r.status, 201);
  assert.match(r.data.protocolo, /^ES-\d+$/);
  const pedido = (await get(`/api/pedidos?busca=${r.data.protocolo}`, 'atendimento')).data[0];
  assert.equal(pedido.canal_nome, 'Instagram');
  assert.equal(pedido.tipo, 'personalizado');
  assert.equal((await post('/api/publico/pedidos', { nome: 'Sem contato', itens: [{ produto_id: 1, quantidade: 1 }] })).status, 400);
});

test('recompra B2B cria novo pedido com preços atuais; B2C não tem recompra', async () => {
  const meus = (await get('/api/pedidos?status=entregue', 'b2b')).data;
  const r = await post(`/api/pedidos/${meus[0].id}/recompra`, {}, 'b2b');
  assert.equal(r.status, 201);
  assert.equal(r.data.status, 'novo');
  assert.equal(r.data.pedido_origem_id, meus[0].id);
  const b2c = (await get('/api/pedidos', 'admin')).data.find((p) => p.cliente_tipo === 'B2C');
  assert.equal((await post(`/api/pedidos/${b2c.id}/recompra`, {}, 'admin')).status, 422);
});

test('estorno exige motivo e devolve o saldo', async () => {
  const vencida = (await get('/api/financeiro/contas-receber?status=vencida', 'financeiro')).data[0];
  const pg = (await post('/api/financeiro/pagamentos', { conta_receber_id: vencida.id, valor_centavos: 500, meio: 'dinheiro' }, 'financeiro')).data.pagamento;
  const conta = (await get(`/api/financeiro/contas-receber/${vencida.id}`, 'financeiro')).data;
  assert.equal((await post(`/api/financeiro/pagamentos/${pg.id}/estorno`, {}, 'financeiro')).status, 400);
  assert.equal((await post(`/api/financeiro/pagamentos/${pg.id}/estorno`, { motivo: 'Pix devolvido' }, 'atendimento')).status, 403);
  assert.equal((await post(`/api/financeiro/pagamentos/${pg.id}/estorno`, { motivo: 'Pix devolvido' }, 'financeiro')).status, 200);
  const depois = (await get(`/api/financeiro/contas-receber/${conta.id}`, 'financeiro')).data;
  assert.equal(depois.saldo_centavos, conta.saldo_centavos + pg.valor_centavos);
  assert.equal((await post(`/api/financeiro/pagamentos/${pg.id}/estorno`, { motivo: 'de novo' }, 'financeiro')).status, 422);
});

test('painel respeita o perfil e exportação CSV tem BOM', async () => {
  const admin = (await get('/api/dashboard', 'admin')).data;
  assert.ok(admin.financeiro && admin.alertas && admin.atividades);
  const atendimento = (await get('/api/dashboard', 'atendimento')).data;
  assert.equal(atendimento.financeiro, undefined);
  const b2b = (await get('/api/dashboard', 'b2b')).data;
  assert.ok(b2b.pedidos_recentes.every((p) => p.cliente_nome === 'Empório Raízes'));
  const csv = await fetch(`${API}/api/exportacao/produtos.csv`, { headers: { Authorization: `Bearer ${tokens.admin}` } });
  assert.deepEqual([...new Uint8Array(await csv.arrayBuffer()).slice(0, 3)], [0xef, 0xbb, 0xbf]);
});
