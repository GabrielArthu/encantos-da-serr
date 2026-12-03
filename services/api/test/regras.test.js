const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/businessRules');

const HOJE = '2026-11-03';
const lote = (id, validade, saldo, extra = {}) => ({ id, codigo: id, validade_em: validade, recebido_em: '2026-10-01', saldo_milesimos: saldo, reservado_milesimos: 0, custo_unitario_centavos: 2900, ...extra });

test('dias até o vencimento ignoram fuso e validade nula é indeterminada', () => {
  assert.equal(R.getDaysUntilExpiry('2026-11-10', HOJE), 7);
  assert.equal(R.getDaysUntilExpiry('2026-11-03', HOJE), 0);
  assert.equal(R.getDaysUntilExpiry(null, HOJE), Infinity);
  assert.equal(R.expiryStatus(7), 'bloqueado');
  assert.equal(R.expiryStatus(8), 'alerta');
  assert.equal(R.expiryStatus(15), 'alerta');
  assert.equal(R.expiryStatus(16), 'ok');
});

test('FEFO usa menor validade liberada e exclui o limite de sete dias (inclusive)', () => {
  const lotes = [lote('l2', '2026-11-24', 26000), lote('seven', '2026-11-10', 50000), lote('early', '2026-11-11', 2000, { recebido_em: '2026-11-01' })];
  const plano = R.planFefoAllocation(lotes, 4000, HOJE);
  assert.deepEqual(plano.map((a) => [a.lote_id, a.quantidade_milesimos]), [['early', 2000], ['l2', 2000]]);
  assert(!plano.some((a) => a.lote_id === 'seven'));
});

test('FEFO desempata pela data de recebimento e deixa validade indeterminada por último', () => {
  const lotes = [lote('sem-validade', null, 5000), lote('b', '2026-12-01', 1000, { recebido_em: '2026-10-10' }), lote('a', '2026-12-01', 1000, { recebido_em: '2026-10-05' })];
  assert.deepEqual(R.planFefoAllocation(lotes, 3000, HOJE).map((a) => a.lote_id), ['a', 'b', 'sem-validade']);
});

test('produto com validade indeterminada permanece elegível', () => {
  const plano = R.planFefoAllocation([lote('cachaca', null, 19000)], 1000, HOJE);
  assert.equal(plano[0].lote_id, 'cachaca');
  assert.equal(plano[0].dias_para_vencer, null);
});

test('FEFO desconta reservas de outros pedidos', () => {
  const plano = R.planFefoAllocation([lote('l1', '2026-12-30', 10000, { reservado_milesimos: 8000 }), lote('l2', '2027-01-30', 10000)], 5000, HOJE);
  assert.deepEqual(plano.map((a) => [a.lote_id, a.quantidade_milesimos]), [['l1', 2000], ['l2', 3000]]);
});

test('estoque insuficiente lança erro sem alocação parcial', () => {
  assert.throws(() => R.planFefoAllocation([lote('l1', '2026-12-30', 1000), lote('vence', '2026-11-05', 9000)], 2000, HOJE, 'Queijo'), /insuficiente para Queijo/);
});

test('conferência de pesagem valida tolerância de ±5% e rejeita pesos ausentes', () => {
  const ok = R.checkWeightTolerance(1000, 1045);
  assert.equal(ok.valido, true);
  assert.equal(ok.diffPercent, 4.5);
  assert.equal(R.checkWeightTolerance(1000, 950).valido, true);
  const excesso = R.checkWeightTolerance(1000, 1065);
  assert.equal(excesso.valido, false);
  assert.equal(excesso.diffPercent, 6.5);
  assert.equal(R.checkWeightTolerance(null, 1000).valido, false);
  assert.equal(R.checkWeightTolerance(0, 1000).valido, false);
});

test('fluxo do pedido só permite transições previstas', () => {
  const p = { status: 'novo', tipo: 'padrao', condicao_pagamento: 'avista' };
  assert.equal(R.validateTransition(p, 'analise', 'atendimento'), null);
  assert.match(R.validateTransition(p, 'entregue', 'administrador'), /não é permitida/);
  assert.match(R.validateTransition({ ...p, status: 'entregue' }, 'cancelado', 'administrador'), /não é permitida/);
  assert.match(R.validateTransition({ ...p, status: 'analise' }, 'orcamento', 'atendimento'), /personalizados/);
});

test('perfis só operam as etapas que lhes cabem', () => {
  const pronto = { status: 'separacao', tipo: 'padrao', condicao_pagamento: 'prazo' };
  assert.equal(R.validateTransition(pronto, 'pronto', 'operacoes'), null);
  assert.match(R.validateTransition(pronto, 'pronto', 'financeiro'), /não pode/);
  assert.match(R.validateTransition({ status: 'novo', tipo: 'padrao' }, 'analise', 'cliente_b2b'), /não pode/);
  assert.equal(R.validateTransition(pronto, 'pronto', 'administrador'), null);
});

test('personalizado exige orçamento aprovado antes da cobrança', () => {
  const p = { status: 'orcamento', tipo: 'personalizado', condicao_pagamento: 'avista' };
  assert.match(R.validateTransition(p, 'aguardando_pagamento', 'atendimento', { orcamentoAprovado: false }), /Aprove o orçamento/);
  assert.equal(R.validateTransition(p, 'aguardando_pagamento', 'atendimento', { orcamentoAprovado: true }), null);
});

test('pedido à vista só separa após pagamento integral; a prazo separa com crédito aprovado', () => {
  const avista = { status: 'aguardando_pagamento', tipo: 'padrao', condicao_pagamento: 'avista' };
  assert.match(R.validateTransition(avista, 'separacao', 'financeiro', { financeiro: { saldo_centavos: 100 } }), /pagamento integral/);
  assert.equal(R.validateTransition(avista, 'separacao', 'financeiro', { financeiro: { saldo_centavos: 0 } }), null);
  assert.equal(R.validateTransition({ ...avista, condicao_pagamento: 'prazo' }, 'separacao', 'financeiro', { financeiro: { saldo_centavos: 5000 } }), null);
});

test('cancelamento exige motivo', () => {
  const p = { status: 'analise', tipo: 'padrao' };
  assert.match(R.validateTransition(p, 'cancelado', 'atendimento', { motivo: ' ' }), /motivo/);
  assert.equal(R.validateTransition(p, 'cancelado', 'atendimento', { motivo: 'Cliente desistiu' }), null);
});

test('venda a prazo exige autorização, vencimento válido e limite', () => {
  const cliente = { fiado_autorizado: true, limite_credito_centavos: 50000 };
  assert.equal(R.evaluateCredit({ cliente, totalCentavos: 20000, saldoAbertoCentavos: 30000, vencimentoEm: '2026-11-15', hojeISO: HOJE }).aprovado, true);
  assert.match(R.evaluateCredit({ cliente, totalCentavos: 20001, saldoAbertoCentavos: 30000, vencimentoEm: '2026-11-15', hojeISO: HOJE }).motivo, /Limite/);
  assert.match(R.evaluateCredit({ cliente, totalCentavos: 100, vencimentoEm: '2026-10-31', hojeISO: HOJE }).motivo, /vencimento/);
  assert.match(R.evaluateCredit({ cliente: { ...cliente, fiado_autorizado: false }, totalCentavos: 100, vencimentoEm: '2026-11-15', hojeISO: HOJE }).motivo, /autorização/);
});

test('recebimento recusa valor inválido ou acima do saldo', () => {
  for (const v of [0, -1, NaN, 10.5, 22001]) assert.ok(R.validatePaymentAmount(v, 22000), `valor ${v}`);
  assert.equal(R.validatePaymentAmount(22000, 22000), null);
  assert.equal(R.validatePaymentAmount(1, 22000), null);
});

test('totais em centavos com quantidade em milésimos', () => {
  assert.equal(R.itemSubtotal(2500, 3500), 8750); // 2,5 kg de goiabada a R$ 35,00
  assert.equal(R.orderTotal({ itens: [{ subtotal_centavos: 8750 }, { subtotal_centavos: 4290 }], frete_centavos: 1500, desconto_centavos: 540, personalizacao_centavos: 2500 }), 16500);
});

test('tabela comercial aplica a maior faixa atingida', () => {
  const faixas = [{ quantidade_minima_milesimos: 6000, preco_centavos: 3900 }, { quantidade_minima_milesimos: 12000, preco_centavos: 3700 }];
  assert.equal(R.resolveUnitPrice(4290, faixas, 1000), 4290);
  assert.equal(R.resolveUnitPrice(4290, faixas, 6000), 3900);
  assert.equal(R.resolveUnitPrice(4290, faixas, 20000), 3700);
});

test('simulação de parcelas e Pix com 5% de desconto', () => {
  const s = R.simulateInstallments(4290);
  assert.equal(s.pix_centavos, 4076);
  assert.deepEqual(s.parcelas.map((p) => p.valor_parcela_centavos), [4290, 1430, 715]);
});
