// Cenários de aceite da loja B2C contra uma API em execução, com um servidor falso no lugar da InfinitePay.
// Grava no banco para onde a API aponta: rode só contra um banco de teste (ver scripts/teste-loja.sh).
//   API_URL=http://api-de-teste:4000 FAKE_PORT=4010 DATABASE_URL=postgresql://.../encantos_teste node --test test/loja.api.test.js
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const { Pool } = require('pg');

const API = process.env.API_URL || 'http://localhost:4000';
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// --- InfinitePay de mentira: guarda os links criados e só confirma o que o teste marcou como pago ---
const fake = { links: [], pagos: new Map(), consultas: 0 };
const servidor = http.createServer((req, res) => {
  let corpo = '';
  req.on('data', (c) => { corpo += c; });
  req.on('end', () => {
    const b = JSON.parse(corpo || '{}');
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/links') {
      fake.links.push(b);
      return res.end(JSON.stringify({ url: `https://checkout.infinitepay.io/teste/${b.order_nsu}` }));
    }
    if (req.url === '/payment_check') {
      fake.consultas++;
      const p = fake.pagos.get(b.order_nsu);
      const ok = Boolean(p) && p.transaction_nsu === b.transaction_nsu && p.slug === b.slug;
      return res.end(JSON.stringify(ok ? { success: true, paid: true, amount: p.amount, paid_amount: p.paid_amount ?? p.amount, installments: 1, capture_method: p.capture_method || 'pix' } : { success: false, paid: false }));
    }
    res.statusCode = 404;
    res.end('{}');
  });
});

async function call(method, path, { token, body } = {}) {
  const res = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}
const get = (path, token) => call('GET', path, { token });
const post = (path, body, token) => call('POST', path, { body, token });

const equipe = {};
const sufixo = crypto.randomBytes(3).toString('hex');
const cadastro = (nome, extra = {}) => ({
  nome, email: `${nome.split(' ')[0].toLowerCase()}.${sufixo}@teste.dev`, senha: 'queijo2026', telefone: '31 98888-7777', nascimento_em: '1988-04-12', aceita_termos: true, aceita_whatsapp: true,
  endereco: { cep: '30140-000', logradouro: 'Av. Afonso Pena', numero: '1500', bairro: 'Centro', cidade: 'Belo Horizonte', uf: 'MG' },
  preferencias: { categorias: ['doces'], ocasioes: ['presentear'], evitar: [], origem: 'instagram' }, ...extra,
});
async function criarConta(dados) {
  const inicio = await post('/api/loja/conta', dados);
  assert.equal(inicio.status, 202, JSON.stringify(inicio.data));
  const fim = await post('/api/loja/conta/verificar', { verificacao_id: inicio.data.verificacao_id, codigo: inicio.data.codigo_demo });
  assert.equal(fim.status, 201, JSON.stringify(fim.data));
  return { ...fim.data, dados };
}
const novoPedido = (token, itens, extra = {}) => post('/api/loja/pedidos', { itens, chave_idempotencia: crypto.randomUUID(), ...extra }, token);
const cotar = (id, corpo, como = 'atendimento') => post(`/api/pedidos/${id}/cotacoes`, { frete_centavos: 2500, modalidade: 'Correios PAC', prazo_entrega_dias: 5, ...corpo }, equipe[como]);
const pagar = (orderNsu, amount, extra = {}) => {
  const p = { transaction_nsu: crypto.randomUUID(), slug: `slug-${crypto.randomBytes(4).toString('hex')}`, amount, ...extra };
  fake.pagos.set(orderNsu, p);
  return { order_nsu: orderNsu, transaction_nsu: p.transaction_nsu, slug: p.slug, receipt_url: 'https://recibo.infinitepay.io/teste' };
};
const naLista = async (id, como) => (await get('/api/pedidos', equipe[como])).data.find((p) => p.id === id);

let ana;
let bruno;

before(async () => {
  await new Promise((ok) => servidor.listen(Number(process.env.FAKE_PORT || 4010), '0.0.0.0', ok));
  for (const [k, email, senha] of [['admin', 'admin@encantosdaserra.com.br', 'admin123'], ['atendimento', 'atendimento@encantosdaserra.com.br', 'operador123'],
    ['operacoes', 'estoque@encantosdaserra.com.br', 'operador123'], ['financeiro', 'financeiro@encantosdaserra.com.br', 'operador123'], ['b2b', 'compras@emporioraizes.com.br', 'operador123']]) {
    const r = await post('/api/auth/login', { email, senha });
    assert.equal(r.status, 200, `login ${k}`);
    equipe[k] = r.data.token;
  }
  assert.equal((await get('/api/loja/config')).data.pagamento, 'infinitepay');
});

after(async () => {
  servidor.close();
  await pool.end();
});

test('cadastro: valida os dados, exige o código do e-mail e não duplica conta', async () => {
  assert.equal((await post('/api/loja/conta', cadastro('Ana Reis', { nascimento_em: '2012-01-01' }))).status, 422);
  assert.equal((await post('/api/loja/conta', cadastro('Ana Reis', { aceita_termos: false }))).status, 400);
  const dados = cadastro('Ana Reis');
  const inicio = await post('/api/loja/conta', dados);
  assert.equal(inicio.status, 202);
  assert.match(inicio.data.codigo_demo, /^\d{6}$/);
  // Antes da confirmação não existe conta nem cliente.
  assert.equal((await post('/api/loja/sessao', { email: dados.email, senha: dados.senha })).status, 401);
  const errado = await post('/api/loja/conta/verificar', { verificacao_id: inicio.data.verificacao_id, codigo: inicio.data.codigo_demo === '000000' ? '111111' : '000000' });
  assert.equal(errado.status, 422);
  assert.match(errado.data.error, /4 tentativa/);
  const ok = await post('/api/loja/conta/verificar', { verificacao_id: inicio.data.verificacao_id, codigo: inicio.data.codigo_demo });
  assert.equal(ok.status, 201);
  ana = { ...ok.data, dados };
  assert.equal((await post('/api/loja/conta/verificar', { verificacao_id: inicio.data.verificacao_id, codigo: inicio.data.codigo_demo })).status, 410);
  assert.equal((await post('/api/loja/conta', dados)).status, 409);
  const conta = await get('/api/loja/conta', ana.token);
  assert.equal(conta.data.aceita_whatsapp, true);
  assert.equal(conta.data.endereco.cidade, 'Belo Horizonte');
  assert.deepEqual(conta.data.preferencias.categorias, ['doces']);
  bruno = await criarConta(cadastro('Bruno Lima', { aceita_whatsapp: false }));
});

test('sessões separadas: loja não entra no ERP, ERP não entra na loja, e a renovação é de uso único', async () => {
  assert.equal((await get('/api/pedidos', ana.token)).status, 401);
  assert.equal((await get('/api/clientes', ana.token)).status, 401);
  assert.equal((await get('/api/financeiro/resumo', ana.token)).status, 401);
  assert.equal((await get('/api/loja/pedidos', equipe.admin)).status, 401);
  assert.equal((await get('/api/loja/pedidos', equipe.b2b)).status, 401);
  assert.equal((await post('/api/auth/login', { email: ana.dados.email, senha: ana.dados.senha })).status, 401);
  assert.equal((await post('/api/loja/sessao', { email: 'admin@encantosdaserra.com.br', senha: 'admin123' })).status, 401);

  const entrada = await post('/api/loja/sessao', { email: ana.dados.email, senha: ana.dados.senha });
  assert.equal(entrada.status, 200);
  const nova = await post('/api/loja/sessao/renovar', { renovacao: entrada.data.renovacao });
  assert.equal(nova.status, 200);
  assert.notEqual(nova.data.renovacao, entrada.data.renovacao);
  // Reapresentar o token já trocado derruba também a sessão nova.
  assert.equal((await post('/api/loja/sessao/renovar', { renovacao: entrada.data.renovacao })).status, 401);
  assert.equal((await post('/api/loja/sessao/renovar', { renovacao: nova.data.renovacao })).status, 401);
  const outra = await post('/api/loja/sessao', { email: ana.dados.email, senha: ana.dados.senha });
  ana.token = outra.data.token;
  assert.equal((await post('/api/loja/sessao/sair', { renovacao: outra.data.renovacao })).status, 200);
  assert.equal((await post('/api/loja/sessao/renovar', { renovacao: outra.data.renovacao })).status, 401);
});

test('senha esquecida: troca com código e encerra as sessões antigas', async () => {
  const antes = await post('/api/loja/sessao', { email: bruno.dados.email, senha: bruno.dados.senha });
  const pedido = await post('/api/loja/senha/codigo', { email: bruno.dados.email });
  assert.equal(pedido.status, 202);
  assert.equal((await post('/api/loja/senha/codigo', { email: 'ninguem@teste.dev' })).status, 202);
  assert.equal((await post('/api/loja/senha/trocar', { verificacao_id: pedido.data.verificacao_id, codigo: pedido.data.codigo_demo, senha: 'fraca' })).status, 400);
  const troca = await post('/api/loja/senha/trocar', { verificacao_id: pedido.data.verificacao_id, codigo: pedido.data.codigo_demo, senha: 'canastra2027' });
  assert.equal(troca.status, 200);
  assert.equal((await post('/api/loja/sessao/renovar', { renovacao: antes.data.renovacao })).status, 401);
  assert.equal((await post('/api/loja/sessao', { email: bruno.dados.email, senha: bruno.dados.senha })).status, 401);
  bruno.token = troca.data.token;
});

test('carrinho interno recusa frete e desconto negativos', async () => {
  const itens = [{ produto_id: 1, quantidade: 1 }];
  const sim = await post('/api/pedidos/simular', { cliente_id: 1, itens, frete_centavos: -500 }, equipe.atendimento);
  assert.equal(sim.status, 422);
  assert.match(sim.data.error, /Frete não pode ser negativo/);
  const criar = await post('/api/pedidos', { cliente_id: 1, itens, desconto_centavos: -100, chave_idempotencia: crypto.randomUUID() }, equipe.atendimento);
  assert.equal(criar.status, 422);
  assert.match(criar.data.error, /Desconto não pode ser negativo/);
  assert.equal((await post('/api/pedidos/simular', { cliente_id: 1, itens, desconto_centavos: 999999 }, equipe.atendimento)).status, 422);
  assert.equal((await post('/api/pedidos/simular', { cliente_id: 1, itens, frete_centavos: 1500, desconto_centavos: 500 }, equipe.atendimento)).status, 200);
});

let pedidoAna;

test('pedido da loja: nasce no Kanban sem frete, com prazo de cotação, e só o dono enxerga', async () => {
  const semDeclaracao = await novoPedido(ana.token, [{ produto_id: 3, quantidade: 1 }]);
  assert.equal(semDeclaracao.status, 422);
  assert.match(semDeclaracao.data.error, /maiores de 18/);
  assert.equal((await novoPedido(ana.token, [{ produto_id: 1, quantidade: 1.5 }])).status, 422);
  assert.equal((await novoPedido(ana.token, [])).status, 400);

  const chave = crypto.randomUUID();
  const corpo = { itens: [{ produto_id: 1, quantidade: 2 }, { produto_id: 3, quantidade: 1 }], maioridade: true, recado: 'Pode entregar à tarde?', chave_idempotencia: chave };
  const r = await post('/api/loja/pedidos', corpo, ana.token);
  assert.equal(r.status, 201, JSON.stringify(r.data));
  pedidoAna = r.data;
  assert.equal(pedidoAna.situacao.codigo, 'cotando');
  assert.equal(pedidoAna.frete_centavos, null);
  assert.equal(pedidoAna.total_centavos, null);
  assert.equal(pedidoAna.subtotal_centavos, 2 * 4290 + 4900);
  assert.ok(new Date(pedidoAna.cotacao_prazo_em) > new Date());
  assert.deepEqual(pedidoAna.mensagens.map((m) => m.autor_tipo), ['cliente', 'sistema']);
  const repetido = await post('/api/loja/pedidos', corpo, ana.token);
  assert.equal(repetido.status, 200);
  assert.equal(repetido.data.id, pedidoAna.id);

  // Outro cliente não vê nem age sobre o pedido.
  assert.equal((await get(`/api/loja/pedidos/${pedidoAna.id}`, bruno.token)).status, 404);
  assert.equal((await post(`/api/loja/pedidos/${pedidoAna.id}/mensagens`, { texto: 'oi' }, bruno.token)).status, 404);
  assert.equal((await post(`/api/loja/pedidos/${pedidoAna.id}/cancelar`, { motivo: 'x' }, bruno.token)).status, 404);
  assert.equal((await get('/api/loja/pedidos', bruno.token)).data.length, 0);

  const card = await naLista(pedidoAna.id, 'atendimento');
  assert.equal(card.status, 'novo');
  assert.equal(card.origem, 'loja');
  assert.equal(card.frete_pendente, true);
  assert.equal(card.nao_lidas, 1);
  assert.equal(card.prazo_cotacao.nivel, 'ok');
  const caixa = await get('/api/atendimento/caixa', equipe.atendimento);
  assert.ok(caixa.data.filas.cotacoes.some((p) => p.id === pedidoAna.id));
  assert.ok(caixa.data.filas.mensagens.some((p) => p.id === pedidoAna.id));
  assert.equal((await get('/api/atendimento/caixa', equipe.b2b)).status, 403);
});

test('cotação: só o atendimento publica, valores negativos são recusados e o WhatsApp respeita o consentimento', async () => {
  assert.equal((await cotar(pedidoAna.id, {}, 'operacoes')).status, 403);
  assert.equal((await cotar(pedidoAna.id, {}, 'financeiro')).status, 403);
  assert.equal((await cotar(pedidoAna.id, { frete_centavos: -100 })).status, 422);
  assert.equal((await cotar(pedidoAna.id, { desconto_centavos: -1 })).status, 422);
  assert.equal((await cotar(pedidoAna.id, { adicional_centavos: 500 })).status, 422);
  const r = await cotar(pedidoAna.id, { frete_centavos: 3210, observacao: 'Garrafa com proteção extra.' });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.status, 'analise');
  assert.equal(r.data.loja.cotacoes[0].total_centavos, pedidoAna.subtotal_centavos + 3210);

  const visto = (await get(`/api/loja/pedidos/${pedidoAna.id}`, ana.token)).data;
  assert.equal(visto.situacao.codigo, 'cotacao_pronta');
  assert.equal(visto.frete_centavos, 3210);
  assert.equal(visto.total_centavos, pedidoAna.subtotal_centavos + 3210);
  assert.equal(visto.pode.aceitar, true);
  assert.ok(visto.nao_lidas === 1 && visto.mensagens.at(-1).texto.includes('Cotação pronta'));

  const envios = (await get('/api/avisos/envios', equipe.admin)).data.envios.filter((e) => e.tipo === 'cotacao_pronta' && e.titulo.includes(pedidoAna.numero));
  assert.deepEqual(envios.map((e) => e.canal).sort(), ['email', 'whatsapp']);

  // Bruno recusou o WhatsApp: a cotação dele só gera e-mail.
  const pb = (await novoPedido(bruno.token, [{ produto_id: 2, quantidade: 1 }])).data;
  await cotar(pb.id, {});
  const enviosB = (await get('/api/avisos/envios', equipe.admin)).data.envios.filter((e) => e.tipo === 'cotacao_pronta' && e.titulo.includes(pb.numero));
  assert.deepEqual(enviosB.map((e) => e.canal), ['email']);
  bruno.pedido = pb;
});

test('conversa do pedido: mensagens chegam aos dois lados e a nota interna não sai para a loja', async () => {
  assert.equal((await post(`/api/loja/pedidos/${pedidoAna.id}/mensagens`, { texto: '   ' }, ana.token)).status, 400);
  await post(`/api/loja/pedidos/${pedidoAna.id}/mensagens`, { texto: 'O PAC chega antes do dia 20?' }, ana.token);
  assert.equal((await naLista(pedidoAna.id, 'operacoes')).nao_lidas, 1); // o recado inicial foi lido quando a equipe cotou
  assert.equal((await post(`/api/pedidos/${pedidoAna.id}/mensagens`, { texto: 'oi' }, equipe.operacoes)).status, 403);

  const lida = await get(`/api/pedidos/${pedidoAna.id}/mensagens`, equipe.operacoes);
  assert.equal(lida.data.pode_responder, false);
  assert.equal((await naLista(pedidoAna.id, 'atendimento')).nao_lidas, 1); // consulta de quem não atende não marca como lida
  await get(`/api/pedidos/${pedidoAna.id}/mensagens`, equipe.atendimento);
  assert.equal((await naLista(pedidoAna.id, 'atendimento')).nao_lidas, 0);

  await post(`/api/pedidos/${pedidoAna.id}/mensagens`, { texto: 'Cliente pediu urgência; ver Sedex.', interna: true }, equipe.atendimento);
  const resp = await post(`/api/pedidos/${pedidoAna.id}/mensagens`, { texto: 'Chega sim, a previsão é dia 15.' }, equipe.atendimento);
  assert.equal(resp.status, 201);
  assert.ok(resp.data.mensagens.some((m) => m.interna));

  const resumo = await get('/api/loja/resumo', ana.token);
  assert.equal(resumo.data.nao_lidas, 1);
  assert.equal(resumo.data.acoes, 1);
  const visto = (await get(`/api/loja/pedidos/${pedidoAna.id}`, ana.token)).data;
  assert.ok(!visto.mensagens.some((m) => m.interna || m.texto.includes('urgência')));
  assert.equal(visto.mensagens.at(-1).autor_tipo, 'equipe');
  assert.equal((await get('/api/loja/resumo', ana.token)).data.nao_lidas, 0);
});

test('aceite e pagamento: cobrança no valor da cotação, confirmação só pelo servidor e sem duplicar recebimento', async () => {
  // A equipe não leva o pedido ao pagamento por conta própria: sem o aceite, a conta nasceria sem o frete.
  const pulo = await post(`/api/pedidos/${pedidoAna.id}/transicao`, { status: 'aguardando_pagamento' }, equipe.atendimento);
  assert.equal(pulo.status, 422, JSON.stringify(pulo.data));
  assert.match(pulo.data.error, /aceitar a cotação/);
  assert.equal((await naLista(pedidoAna.id, 'atendimento')).status, 'analise');

  const aceito = await post(`/api/loja/pedidos/${pedidoAna.id}/cotacao/1/aceitar`, {}, ana.token);
  assert.equal(aceito.status, 200, JSON.stringify(aceito.data));
  assert.equal(aceito.data.situacao.codigo, 'aguardando_pagamento');
  const total = pedidoAna.subtotal_centavos + 3210;
  assert.equal(aceito.data.pagamento.cobranca.valor_centavos, total);
  assert.equal(aceito.data.pagamento.cobranca.checkout_url, `https://checkout.infinitepay.io/teste/${pedidoAna.numero}-r1`);
  const link = fake.links.find((l) => l.order_nsu === `${pedidoAna.numero}-r1`);
  assert.deepEqual(link.items, [{ quantity: 1, price: total, description: `Pedido ${pedidoAna.numero} · Encantos da Serra` }]);
  assert.equal(link.handle, 'lojateste');
  assert.equal((await post(`/api/loja/pedidos/${pedidoAna.id}/cotacao/1/aceitar`, {}, ana.token)).status, 200); // repetir o aceite não muda nada

  // Selo para toda a equipe, valores só para quem vê o financeiro.
  const cardOp = await naLista(pedidoAna.id, 'operacoes');
  assert.equal(cardOp.status, 'aguardando_pagamento');
  assert.equal(cardOp.pagamento_selo, 'aguardando');
  assert.equal(cardOp.financeiro, null);
  assert.equal((await naLista(pedidoAna.id, 'financeiro')).financeiro.saldo_centavos, total);

  // Parâmetros inventados não confirmam nada.
  const falso = await post('/api/loja/pagamentos/retorno', { order_nsu: `${pedidoAna.numero}-r1`, transaction_nsu: 'inventado', slug: 'inventado' }, ana.token);
  assert.deepEqual([falso.status, falso.data.pago], [200, false]);
  assert.equal((await post('/api/loja/pagamentos/retorno', pagar(`${pedidoAna.numero}-r1`, total), bruno.token)).status, 404); // cobrança de outro cliente
  assert.equal((await naLista(pedidoAna.id, 'operacoes')).pagamento_selo, 'aguardando');

  const retorno = pagar(`${pedidoAna.numero}-r1`, total, { paid_amount: total + 180, capture_method: 'credit_card' });
  const pago = await post('/api/loja/pagamentos/retorno', retorno, ana.token);
  assert.deepEqual([pago.status, pago.data.pago, pago.data.status], [200, true, 'paga']);
  // O aviso da InfinitePay e um segundo retorno chegam depois: nada é lançado de novo.
  assert.equal((await post('/api/loja/pagamentos/infinitepay/webhook', { order_nsu: retorno.order_nsu, transaction_nsu: retorno.transaction_nsu, invoice_slug: retorno.slug })).status, 200);
  assert.equal((await post('/api/loja/pagamentos/retorno', retorno, ana.token)).data.pago, true);
  const pagamentos = (await pool.query('SELECT pg.valor_centavos, pg.meio FROM pagamentos pg JOIN contas_receber cr ON cr.id = pg.conta_receber_id WHERE cr.pedido_id = $1', [pedidoAna.id])).rows;
  assert.deepEqual(pagamentos, [{ valor_centavos: total, meio: 'cartao' }]);

  const card = await naLista(pedidoAna.id, 'operacoes');
  assert.equal(card.status, 'separacao'); // subiu sozinho
  assert.equal(card.pagamento_selo, 'pago');
  assert.equal(card.tem_reserva, true);
  const visto = (await get(`/api/loja/pedidos/${pedidoAna.id}`, ana.token)).data;
  assert.equal(visto.situacao.codigo, 'separacao');
  assert.equal(visto.pagamento.cobranca.status, 'paga');
  assert.ok(visto.mensagens.some((m) => m.texto.startsWith('Pagamento confirmado')));
  assert.equal((await post('/api/loja/pagamentos/infinitepay/webhook', { order_nsu: 'ES-0-r9', transaction_nsu: 'x', invoice_slug: 'y' })).status, 400);
});

test('nova cotação depois do aceite: pagamento no link antigo vai para conciliação e não libera o pedido', async () => {
  const p = bruno.pedido;
  const subtotal = p.subtotal_centavos;
  await post(`/api/loja/pedidos/${p.id}/cotacao/1/aceitar`, {}, bruno.token);
  const r2 = await cotar(p.id, { frete_centavos: 1800, modalidade: 'Transportadora' });
  assert.equal(r2.status, 201, JSON.stringify(r2.data));
  let visto = (await get(`/api/loja/pedidos/${p.id}`, bruno.token)).data;
  assert.equal(visto.situacao.codigo, 'cotacao_pronta');
  assert.equal(visto.pode.pagar, false);
  assert.equal(visto.pagamento.cobranca, null); // o link antigo deixa de ser oferecido

  const antigo = await post('/api/loja/pagamentos/retorno', pagar(`${p.numero}-r1`, subtotal + 2500), bruno.token);
  assert.deepEqual([antigo.data.pago, antigo.data.status], [true, 'conciliacao']);
  assert.notEqual((await naLista(p.id, 'financeiro')).pagamento_selo, 'pago');
  const caixa = (await get('/api/atendimento/caixa', equipe.atendimento)).data;
  assert.ok(caixa.filas.excecoes.some((x) => x.id === p.id && x.conciliacao));
  assert.ok((await get('/api/avisos', equipe.financeiro)).data.some((a) => a.tipo === 'pagamento_conciliar'));
  // A nota de conciliação é interna.
  visto = (await get(`/api/loja/pedidos/${p.id}`, bruno.token)).data;
  assert.ok(!visto.mensagens.some((m) => m.texto.includes('conciliação')));

  // Valor diferente do cobrado também não entra sozinho.
  const aceito = await post(`/api/loja/pedidos/${p.id}/cotacao/2/aceitar`, {}, bruno.token);
  assert.equal(aceito.data.pagamento.cobranca.valor_centavos, subtotal + 1800);
  const menor = await post('/api/loja/pagamentos/retorno', pagar(`${p.numero}-r2`, subtotal), bruno.token);
  assert.equal(menor.data.status, 'conciliacao');
  assert.notEqual((await naLista(p.id, 'financeiro')).pagamento_selo, 'pago');
});

test('pago sem estoque liberado: continua pago, aparece como pendência e o cliente vê "pagamento confirmado"', async () => {
  const semEstoque = (await get('/api/produtos?disponivel=false&limite=1')).data.itens[0];
  const p = (await novoPedido(ana.token, [{ produto_id: semEstoque.id, quantidade: 1 }])).data;
  await cotar(p.id, { frete_centavos: 1500 });
  await post(`/api/loja/pedidos/${p.id}/cotacao/1/aceitar`, {}, ana.token);
  const pago = await post('/api/loja/pagamentos/retorno', pagar(`${p.numero}-r1`, p.subtotal_centavos + 1500), ana.token);
  assert.equal(pago.data.status, 'paga');
  const card = await naLista(p.id, 'atendimento');
  assert.deepEqual([card.status, card.pagamento_selo, card.estoque_pendente], ['aguardando_pagamento', 'pago', true]);
  assert.equal((await get(`/api/loja/pedidos/${p.id}`, ana.token)).data.situacao.codigo, 'pago');
  assert.ok((await get('/api/atendimento/caixa', equipe.atendimento)).data.filas.excecoes.some((x) => x.id === p.id && x.estoque_pendente));
  // Com pagamento, o cliente não cancela sozinho: vira pedido para a equipe.
  const cancel = await post(`/api/loja/pedidos/${p.id}/cancelar`, { motivo: 'Demorou' }, ana.token);
  assert.deepEqual(cancel.data.cancelamento, { cancelado: false, solicitado: true });
  assert.equal((await naLista(p.id, 'atendimento')).status, 'aguardando_pagamento');
});

test('cotação expirada, nova cotação a pedido do cliente e cancelamento antes de pagar', async () => {
  const p = (await novoPedido(ana.token, [{ produto_id: 4, quantidade: 1 }])).data;
  await cotar(p.id, { frete_centavos: 1200 });
  await pool.query("UPDATE cotacoes_frete SET valida_ate = CURRENT_TIMESTAMP - interval '1 minute' WHERE pedido_id = $1", [p.id]);
  const tarde = await post(`/api/loja/pedidos/${p.id}/cotacao/1/aceitar`, {}, ana.token);
  assert.equal(tarde.status, 409);
  assert.match(tarde.data.error, /expirou/);
  let visto = (await get(`/api/loja/pedidos/${p.id}`, ana.token)).data;
  assert.equal(visto.situacao.codigo, 'cotacao_expirada');
  assert.equal(visto.total_centavos, null);
  assert.equal(visto.pode.pedir_nova_cotacao, true);

  const nova = await post(`/api/loja/pedidos/${p.id}/cotacao/nova`, { motivo: 'Mudei de ideia sobre a entrega.' }, ana.token);
  assert.equal(nova.status, 200);
  assert.equal(nova.data.situacao.codigo, 'cotando');
  assert.ok((await naLista(p.id, 'atendimento')).frete_pendente);
  assert.equal((await post(`/api/loja/pedidos/${p.id}/cotacao/nova`, { motivo: 'de novo' }, ana.token)).status, 422);

  const cancel = await post(`/api/loja/pedidos/${p.id}/cancelar`, { motivo: 'Vou comprar depois.' }, ana.token);
  assert.deepEqual(cancel.data.cancelamento, { cancelado: true, solicitado: false });
  assert.equal(cancel.data.situacao.codigo, 'cancelado');
  assert.equal((await naLista(p.id, 'atendimento')).status, 'cancelado');
  assert.equal((await cotar(p.id, {})).status, 422);
});

test('personalizado: o adicional entra na cotação e o aceite vale como aprovação do orçamento', async () => {
  const p = (await novoPedido(ana.token, [{ produto_id: 2, quantidade: 1 }], { personalizacao: 'Montar em cesta com laço e cartão.', texto_cartao: 'Feliz aniversário!' })).data;
  assert.equal(p.tipo, 'personalizado');
  await cotar(p.id, { frete_centavos: 2000, adicional_centavos: 3500 });
  const aceito = await post(`/api/loja/pedidos/${p.id}/cotacao/1/aceitar`, {}, ana.token);
  assert.equal(aceito.status, 200, JSON.stringify(aceito.data));
  assert.equal(aceito.data.total_centavos, p.subtotal_centavos + 2000 + 3500);
  const interno = (await get(`/api/pedidos/${p.id}`, equipe.atendimento)).data;
  assert.equal(interno.status, 'aguardando_pagamento');
  assert.equal(interno.personalizacao_centavos, 3500);
  assert.equal(interno.personalizado.orcamentos.at(-1).status, 'aprovado');
  assert.match(interno.personalizado.orcamentos.at(-1).evidencia_aprovacao, /Aceito pelo cliente na loja/);
});

test('recebimento registrado no Financeiro também avisa o cliente e leva o pedido para a separação', async () => {
  const p = (await novoPedido(bruno.token, [{ produto_id: 5, quantidade: 1 }])).data;
  await cotar(p.id, { frete_centavos: 900 });
  await post(`/api/loja/pedidos/${p.id}/cotacao/1/aceitar`, {}, bruno.token);
  const conta = (await get('/api/financeiro/contas-receber', equipe.financeiro)).data.find((c) => c.pedido_numero === p.numero);
  const rec = await post('/api/financeiro/pagamentos', { conta_receber_id: conta.id, valor_centavos: conta.saldo_centavos, meio: 'pix', chave_idempotencia: crypto.randomUUID() }, equipe.financeiro);
  assert.equal(rec.status, 201, JSON.stringify(rec.data));
  const card = await naLista(p.id, 'atendimento');
  assert.deepEqual([card.status, card.pagamento_selo], ['separacao', 'pago']);
  const visto = (await get(`/api/loja/pedidos/${p.id}`, bruno.token)).data;
  assert.equal(visto.pagamento.cobranca.status, 'paga');
  assert.ok(visto.mensagens.some((m) => m.texto.startsWith('Pagamento confirmado')));
});

test('conta de demonstração: três pedidos em pontos diferentes do fluxo', async () => {
  const s = await post('/api/loja/sessao', { email: 'clara.almeida@email.com', senha: 'cliente123' });
  assert.equal(s.status, 200);
  const lista = (await get('/api/loja/pedidos', s.data.token)).data;
  assert.deepEqual(lista.map((p) => p.situacao.codigo).sort(), ['cotacao_pronta', 'cotando', 'separacao']);
  const rec = await get('/api/loja/recomendacoes', s.data.token);
  assert.ok(rec.data.personalizado && rec.data.itens.length > 0 && rec.data.itens.every((i) => i.motivo));
});
