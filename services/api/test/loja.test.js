// Regras da loja B2C que não dependem do banco: valores, prazo de cotação, selo de pagamento,
// situação mostrada ao cliente, cadastro, recomendações, separação de tokens e corpo da cobrança.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const R = require('../src/businessRules');
const auth = require('../src/auth');
const conta = require('../src/services/contaLoja');
const loja = require('../src/services/loja');
const pagamentos = require('../src/services/pagamentos');
const { recomendar } = require('../src/routes/loja');

const sp = (iso) => new Date(`${iso}-03:00`); // horário de Brasília
const emSP = (d) => new Date(d.getTime() - 3 * 3600000).toISOString().slice(0, 16);

test('frete, desconto e adicional negativos são recusados com mensagem clara', () => {
  assert.match(R.validateOrderAmounts({ frete_centavos: -500 }), /Frete não pode ser negativo/);
  assert.match(R.validateOrderAmounts({ desconto_centavos: -1 }), /Desconto não pode ser negativo/);
  assert.match(R.validateOrderAmounts({ adicional_centavos: -1 }), /Adicional não pode ser negativo/);
  assert.match(R.validateOrderAmounts({ frete_centavos: 10.5 }), /Frete inválido/);
  assert.match(R.validateOrderAmounts({ frete_centavos: NaN }), /Frete inválido/);
  assert.equal(R.validateOrderAmounts({ frete_centavos: 0, desconto_centavos: 0 }), null);
});

test('desconto não pode passar do valor do pedido (itens + frete + adicional)', () => {
  assert.equal(R.validateOrderAmounts({ frete_centavos: 1000, desconto_centavos: 6000 }, 5000), null);
  assert.match(R.validateOrderAmounts({ frete_centavos: 1000, desconto_centavos: 6001 }, 5000), /maior que o valor do pedido/);
});

test('prazo de cotação conta só horas de atendimento', () => {
  const h = R.ATENDIMENTO_PADRAO;
  assert.equal(emSP(R.businessDeadline(sp('2026-12-03T10:00:00'), 4, h)), '2026-12-03T14:00'); // quinta de manhã
  assert.equal(emSP(R.businessDeadline(sp('2026-12-03T16:00:00'), 4, h)), '2026-12-04T11:00'); // vira o dia
  assert.equal(emSP(R.businessDeadline(sp('2026-12-04T17:30:00'), 4, h)), '2026-12-07T12:30'); // sexta → segunda
  assert.equal(emSP(R.businessDeadline(sp('2026-12-05T11:00:00'), 4, h)), '2026-12-07T13:00'); // sábado
  assert.equal(emSP(R.businessDeadline(sp('2026-12-03T22:15:00'), 2, h)), '2026-12-04T11:00'); // fora do horário
  assert.equal(emSP(R.businessDeadline(sp('2026-12-03T06:00:00'), 1, h)), '2026-12-03T10:00'); // antes de abrir
  assert.equal(emSP(R.businessDeadline(sp('2026-12-03T14:00:00'), 4, h)), '2026-12-03T18:00'); // termina no fechamento
  assert.equal(emSP(R.businessDeadline(sp('2026-12-03T10:00:00'), 20, h)), '2026-12-07T12:00'); // mais de dois dias úteis
});

test('horário de atendimento vem do ambiente e cai no padrão quando inválido', () => {
  assert.deepEqual(R.businessHoursFromEnv({ ATENDIMENTO_HORARIO: '08:30-17:00', ATENDIMENTO_DIAS: '1,2,3,4,5,6' }), { inicio: 510, fim: 1020, dias: [1, 2, 3, 4, 5, 6], offsetMin: -180 });
  assert.deepEqual(R.businessHoursFromEnv({ ATENDIMENTO_HORARIO: '18:00-09:00', ATENDIMENTO_DIAS: 'x,9' }), R.ATENDIMENTO_PADRAO);
  const sabado = R.businessHoursFromEnv({ ATENDIMENTO_DIAS: '1,2,3,4,5,6' });
  assert.equal(emSP(R.businessDeadline(sp('2026-12-04T17:00:00'), 3, sabado)), '2026-12-05T11:00');
});

test('selo de pagamento não depende da coluna do Kanban', () => {
  const p = { status: 'aguardando_pagamento', condicao_pagamento: 'avista' };
  assert.equal(R.paymentBadge(p, null), null);
  assert.equal(R.paymentBadge(p, { saldo_centavos: 5000, recebido_centavos: 0, status_financeiro: 'pendente' }), 'aguardando');
  assert.equal(R.paymentBadge(p, { saldo_centavos: 2000, recebido_centavos: 3000, status_financeiro: 'parcial' }), 'parcial');
  assert.equal(R.paymentBadge(p, { saldo_centavos: 0, recebido_centavos: 5000, status_financeiro: 'quitada' }), 'pago');
  assert.equal(R.paymentBadge({ status: 'entregue', condicao_pagamento: 'prazo' }, { saldo_centavos: 5000, recebido_centavos: 0, status_financeiro: 'pendente' }), 'a_prazo');
  assert.equal(R.paymentBadge({ status: 'entregue', condicao_pagamento: 'prazo' }, { saldo_centavos: 5000, recebido_centavos: 0, status_financeiro: 'vencida' }), 'vencido');
  assert.equal(R.paymentBadge({ status: 'cancelado' }, { saldo_centavos: 0, recebido_centavos: 5000 }), null);
});

test('situação do pedido para o cliente', () => {
  const s = (pedido, ctx = {}) => loja.situacao({ status: 'novo', frete_pendente: false, ...pedido }, { cotacao: null, selo: null, modoPagamento: 'manual', ...ctx }).codigo;
  assert.equal(s({ frete_pendente: true }), 'cotando');
  assert.equal(s({ status: 'analise' }, { cotacao: { status: 'publicada', valida_ate: '2026-12-05T12:00:00Z' } }), 'cotacao_pronta');
  assert.equal(s({ status: 'analise' }, { cotacao: { status: 'expirada' } }), 'cotacao_expirada');
  assert.equal(s({ status: 'aguardando_pagamento' }, { cotacao: { status: 'aceita' }, selo: 'aguardando' }), 'aguardando_pagamento');
  // Pago e ainda na coluna de pagamento (sem estoque liberado): o cliente vê "pago", não "aguardando".
  assert.equal(s({ status: 'aguardando_pagamento' }, { cotacao: { status: 'aceita' }, selo: 'pago' }), 'pago');
  assert.equal(s({ status: 'aguardando_pagamento' }, { cotacao: { status: 'publicada', valida_ate: '2026-12-05T12:00:00Z' }, selo: 'aguardando' }), 'cotacao_pronta');
  assert.equal(s({ status: 'separacao' }, { selo: 'pago' }), 'separacao');
  assert.equal(s({ status: 'transito' }, { selo: 'pago' }), 'transito');
  // Demonstração: aprovado sem cobrança. O código da situação é o mesmo; o texto não fala em pagamento.
  const texto = (pedido, ctx) => { const r = loja.situacao(pedido, { cotacao: { status: 'aceita' }, selo: 'pago', modoPagamento: 'demonstracao', ...ctx }); return `${r.rotulo} ${r.descricao}`; };
  assert.match(texto({ status: 'separacao' }, { semCobranca: true }), /^Aprovado · em separação Pedido aprovado/);
  assert.doesNotMatch(texto({ status: 'separacao' }, { semCobranca: true }), /pag/i);
  assert.doesNotMatch(texto({ status: 'aguardando_pagamento' }, { semCobranca: true }), /pag/i);
  assert.match(texto({ status: 'separacao' }, { semCobranca: false }), /^Pago · em separação/);
  assert.equal(s({ status: 'cancelado' }), 'cancelado');
});

test('prazo da fila: atrasado, perto do fim e dentro do prazo', () => {
  const agora = new Date('2026-12-03T15:00:00Z');
  assert.equal(loja.prazoStatus(null, agora), null);
  assert.equal(loja.prazoStatus('2026-12-03T14:00:00Z', agora).nivel, 'atrasado');
  assert.equal(loja.prazoStatus('2026-12-03T15:40:00Z', agora).nivel, 'perto');
  assert.deepEqual(loja.prazoStatus('2026-12-03T18:00:00Z', agora), { minutos: 180, nivel: 'ok' });
});

test('cotação: frete é obrigatório, adicional só em personalizado e total mínimo de R$ 1,00', () => {
  const ok = { frete_centavos: 2500, modalidade: 'Correios PAC', prazo_entrega_dias: 5 };
  const c = loja.lerCotacao(ok, { tipo: 'padrao' }, 10000);
  assert.equal(c.total, 12500);
  assert.equal(c.horas, 48);
  assert.throws(() => loja.lerCotacao({ modalidade: 'PAC' }, { tipo: 'padrao' }, 10000), /Frete inválido/);
  assert.throws(() => loja.lerCotacao({ ...ok, frete_centavos: -1 }, { tipo: 'padrao' }, 10000), /negativo/);
  assert.throws(() => loja.lerCotacao({ ...ok, adicional_centavos: 500 }, { tipo: 'padrao' }, 10000), /personalizado/);
  assert.equal(loja.lerCotacao({ ...ok, adicional_centavos: 500 }, { tipo: 'personalizado' }, 10000).total, 13000);
  assert.throws(() => loja.lerCotacao({ ...ok, modalidade: '' }, { tipo: 'padrao' }, 10000), /modalidade/);
  assert.throws(() => loja.lerCotacao({ frete_centavos: 0, desconto_centavos: 950, modalidade: 'Retirada' }, { tipo: 'padrao' }, 1000), /pelo menos R\$ 1,00/);
  assert.throws(() => loja.lerCotacao({ ...ok, validade_horas: 0 }, { tipo: 'padrao' }, 10000), /Validade/);
});

test('idade para venda de bebida alcoólica', () => {
  assert.equal(loja.idade('2008-12-03', '2026-12-03'), 18);
  assert.equal(loja.idade('2008-12-04', '2026-12-03'), 17);
  assert.equal(loja.idade(null, '2026-12-03'), null);
});

test('cadastro: valida contato, idade, endereço e aceite; guarda o consentimento do WhatsApp', () => {
  const base = {
    nome: 'Ana  Paula Reis', email: ' Ana@Exemplo.com ', senha: 'queijo2026', telefone: '31 98888-7777', nascimento_em: '1990-02-28', aceita_termos: true,
    endereco: { cep: '30140000', logradouro: 'Av. Afonso Pena', numero: '1500', bairro: 'Centro', cidade: 'Belo Horizonte', uf: 'mg' },
    preferencias: { categorias: ['doces', 'DROP TABLE'], ocasioes: ['presentear', 'invalida'], evitar: ['alcool'], origem: 'instagram' },
  };
  const d = conta.validarCadastro(base, '2026-12-03');
  assert.equal(d.nome, 'Ana Paula Reis');
  assert.equal(d.email, 'ana@exemplo.com');
  assert.equal(d.telefone, '(31) 98888-7777');
  assert.equal(d.endereco.cep, '30140-000');
  assert.equal(d.endereco.uf, 'MG');
  assert.equal(d.aceita_whatsapp, false);
  assert.deepEqual(d.preferencias, { categorias: ['doces'], ocasioes: ['presentear'], evitar: ['alcool'], origem: 'instagram' });
  const erro = (mudanca, re) => assert.throws(() => conta.validarCadastro({ ...base, ...mudanca }, '2026-12-03'), re);
  erro({ nome: 'Ana' }, /nome e sobrenome/);
  erro({ email: 'ana@' }, /E-mail inválido/);
  erro({ senha: 'curta1' }, /8 a 72/);
  erro({ senha: 'somenteletras' }, /letras e números/);
  erro({ telefone: '999' }, /Telefone inválido/);
  erro({ nascimento_em: '2010-01-01' }, /maiores de 18/);
  erro({ nascimento_em: '1990-02-30' }, /nascimento inválida/);
  erro({ aceita_termos: false }, /confirme/);
  erro({ endereco: { ...base.endereco, cep: '123' } }, /CEP inválido/);
  erro({ endereco: { ...base.endereco, uf: 'XX' } }, /UF inválida/);
});

test('recomendações respeitam o que o cliente evita e explicam o motivo', () => {
  const p = (id, nome, categoria_slug, extra = {}) => ({ id, nome, categoria_slug, categoria_nome: categoria_slug, disponivel: true, vendidos: 0, vezes_comprado: 0, maior_idade: false, ...extra });
  const produtos = [
    p(1, 'Cachaça Ouro', 'bebidas', { maior_idade: true, vendidos: 9 }), p(2, 'Goiabada Cascão', 'doces'), p(3, 'Picanha Suína Defumada', 'carnes-e-defumados'),
    p(4, 'Queijo Minas sem lactose', 'queijos-e-iguarias'), p(5, 'Kit provoleto', 'kits'), p(6, 'Geleia de Pimenta', 'geleias-e-molhos', { vezes_comprado: 1 }),
  ];
  const r = recomendar(produtos, { categorias: ['doces'], ocasioes: ['presentear'], evitar: ['alcool', 'carne_suina', 'lactose'] });
  // Goiabada soma categoria favorita + ocasião; o sem lactose vem logo depois.
  assert.deepEqual(r.map((x) => x.id), [2, 4, 6, 5]);
  assert.equal(r.find((x) => x.id === 4).motivo, 'Sem lactose');
  assert.equal(r.find((x) => x.id === 6).motivo, 'Você já comprou');
  assert.ok(!r.some((x) => x.id === 1 || x.id === 3));
  // Visitante sem preferências recebe só os mais pedidos.
  assert.deepEqual(recomendar(produtos, {}).map((x) => x.id), [6, 1]);
});

test('token da loja não entra no ERP e token do ERP não entra na loja', () => {
  const req = (token) => ({ headers: { authorization: `Bearer ${token}` } });
  const roda = (mw, token) => { const r = req(token); let erro = null; mw(r, {}, (e) => { erro = e || null; }); return { erro, user: r.user }; };
  const cliente = { id: 50, perfil: 'cliente_b2c', nome: 'Ana', cliente_id: 9 };
  const funcionario = { id: 2, perfil: 'atendimento', nome: 'Bia' };
  const tLoja = auth.sign(cliente, { aud: auth.AUD_LOJA, ttl: auth.TOKEN_TTL_LOJA });
  const tErp = auth.sign(funcionario);

  assert.equal(roda(auth.authenticateLoja, tLoja).user.cliente_id, 9);
  assert.equal(roda(auth.authenticate, tLoja).erro.status, 401);
  assert.equal(roda(auth.authenticateLoja, tErp).erro.status, 401);
  assert.equal(roda(auth.authenticate, tErp).user.perfil, 'atendimento');
  // Token antigo (sem aud) continua valendo só no ERP; perfil de consumidor com aud do ERP é recusado.
  const antigo = jwt.sign({ sub: 2, perfil: 'atendimento', nome: 'Bia' }, process.env.JWT_SECRET || 'dev-only-secret');
  assert.equal(roda(auth.authenticate, antigo).user.id, 2);
  assert.equal(roda(auth.authenticateLoja, antigo).erro.status, 401);
  assert.equal(roda(auth.authenticate, auth.sign(cliente)).erro.status, 401);
  // O token da loja dura 15 minutos e o consumidor não tem nenhuma permissão do ERP.
  const { exp, iat } = jwt.decode(tLoja);
  assert.equal(exp - iat, 900);
  assert.equal(auth.can(cliente, 'pedidos:ver'), false);
  assert.equal(auth.PROFILES.cliente_b2c, undefined);
});

test('cobrança InfinitePay: um item com o total, sem chave no corpo e opções só com API Key', () => {
  const dados = {
    cobranca: { order_nsu: 'ES-1050-r2', valor_centavos: 15280, criado_em: '2026-12-03T15:00:00Z' },
    pedido: { numero: 'ES-1050', endereco_entrega_snapshot: { cep: '30140-000', logradouro: 'Av. Afonso Pena', numero: '1500', bairro: 'Centro', cidade: 'Belo Horizonte', uf: 'MG' } },
    cliente: { nome: 'Ana Reis', email: 'ana@exemplo.com', telefone: '(31) 98888-7777' },
  };
  const semChave = pagamentos.corpoDoLink(dados, { INFINITEPAY_HANDLE: '$encantos', LOJA_PUBLIC_URL: 'https://loja.exemplo.com/loja.html#/x' });
  assert.equal(semChave.handle, 'encantos');
  assert.deepEqual(semChave.items, [{ quantity: 1, price: 15280, description: 'Pedido ES-1050 · Encantos da Serra' }]);
  assert.equal(semChave.order_nsu, 'ES-1050-r2');
  assert.equal(semChave.customer.phone_number, '+5531988887777');
  assert.equal(semChave.address.cep, '30140000');
  assert.equal(semChave.options, undefined);
  assert.equal(semChave.webhook_url, undefined);
  assert.ok(!JSON.stringify(semChave).includes('inchk_'));

  const comChave = pagamentos.corpoDoLink(dados, { INFINITEPAY_HANDLE: 'encantos', INFINITEPAY_API_KEY: 'inchk_teste', API_PUBLIC_URL: 'https://api.exemplo.com/', PAGAMENTO_PRAZO_HORAS: '24' });
  assert.deepEqual(comChave.options, { single_payment: true, valid_until: '2026-12-04T15:00:00.000Z' });
  assert.equal(comChave.webhook_url, 'https://api.exemplo.com/api/loja/pagamentos/infinitepay/webhook');
  assert.ok(!JSON.stringify(comChave).includes('inchk_'));
  assert.equal(pagamentos.modo({}), 'manual');
  assert.equal(pagamentos.modo({ INFINITEPAY_HANDLE: 'encantos' }), 'infinitepay');
  // Demonstração dispensa a cobrança só enquanto não há cobrança de verdade configurada.
  assert.equal(pagamentos.modo({ LOJA_MODO_DEMO: 'true' }), 'demonstracao');
  assert.equal(pagamentos.modo({ LOJA_MODO_DEMO: 'false' }), 'manual');
  assert.equal(pagamentos.modo({ LOJA_MODO_DEMO: 'true', INFINITEPAY_HANDLE: 'encantos' }), 'infinitepay');
});

test('respostas JSON grandes saem em gzip só para quem aceita; as pequenas ficam como estão', async () => {
  const zlib = require('node:zlib');
  const { comprimirJson } = require('../src/http');
  const simular = (aceita, corpo) => new Promise((resolve) => {
    const cabecalhos = {};
    const res = {
      headersSent: false,
      getHeader: (k) => cabecalhos[k],
      set(h) { Object.assign(cabecalhos, h); return res; },
      json(c) { resolve({ cabecalhos, json: c }); return res; },
      send(buf) { resolve({ cabecalhos, buf }); return res; },
    };
    comprimirJson({ headers: aceita ? { 'accept-encoding': 'gzip, deflate, br' } : {} }, res, () => res.json(corpo));
  });
  const grande = { itens: Array.from({ length: 80 }, (_, i) => ({ id: i, nome: `Queijo Canastra ${i}`, descricao: 'Curado na Serra da Canastra.' })) };

  const comprimida = await simular(true, grande);
  assert.equal(comprimida.cabecalhos['Content-Encoding'], 'gzip');
  assert.equal(comprimida.cabecalhos.Vary, 'Accept-Encoding');
  assert.deepEqual(JSON.parse(zlib.gunzipSync(comprimida.buf).toString('utf8')), grande);
  assert.ok(comprimida.buf.length < JSON.stringify(grande).length / 3);

  assert.deepEqual((await simular(false, grande)).json, grande, 'sem Accept-Encoding, o JSON sai sem compressão');
  assert.deepEqual((await simular(true, { ok: true })).json, { ok: true }, 'resposta pequena não é comprimida');
});

test('pedido da loja só vai para o pagamento depois que o cliente aceita a cotação', () => {
  const daLoja = { status: 'analise', tipo: 'padrao', origem: 'loja', condicao_pagamento: 'avista' };
  assert.match(R.validateTransition(daLoja, 'aguardando_pagamento', 'atendimento', { cotacaoAceita: false }), /aceitar a cotação/);
  assert.match(R.validateTransition(daLoja, 'aguardando_pagamento', 'administrador', {}), /aceitar a cotação/, 'nem o administrador pula o aceite');
  assert.equal(R.validateTransition(daLoja, 'aguardando_pagamento', 'administrador', { cotacaoAceita: true }), null);
  // Pedidos de outros canais continuam como antes.
  assert.equal(R.validateTransition({ ...daLoja, origem: 'interno' }, 'aguardando_pagamento', 'atendimento', {}), null);
});
