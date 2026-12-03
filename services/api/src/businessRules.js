/**
 * Encantos da Serra v2 - Business Rules Core
 * Funções puras (sem banco) para FEFO, validade, pesagem, fluxo de pedidos, crédito e recebimentos.
 * Datas de negócio trafegam como 'YYYY-MM-DD' para não depender do fuso do processo.
 */

const WEIGHT_TOLERANCE_PERCENT = 5; // ±5%
const EXPIRY_BLOCK_DAYS = 7;        // Bloqueia lotes com validade <= 7 dias (inclui o 7º dia)
const EXPIRY_ALERT_DAYS = 15;       // Alerta para lotes com validade <= 15 dias
const PIX_DISCOUNT_PERCENT = 5;
const DAY_MS = 86400000;

function toISODate(value) {
  if (!value) return null;
  if (typeof value === 'string') return value.slice(0, 10);
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysBetween(fromISO, toISO) {
  return Math.round((Date.parse(`${toISODate(toISO)}T12:00:00Z`) - Date.parse(`${toISODate(fromISO)}T12:00:00Z`)) / DAY_MS);
}

/** Dias até o vencimento; validade nula (indeterminada) retorna Infinity. */
function getDaysUntilExpiry(validadeEm, hojeISO = toISODate(new Date())) {
  if (!validadeEm) return Infinity;
  return daysBetween(hojeISO, validadeEm);
}

function expiryStatus(dias) {
  if (dias <= EXPIRY_BLOCK_DAYS) return 'bloqueado';
  if (dias <= EXPIRY_ALERT_DAYS) return 'alerta';
  return 'ok';
}

/** Conferência de pesagem no recebimento (±5%). Pesos ausentes ou não positivos são inválidos. */
function checkWeightTolerance(expectedGrams, measuredGrams) {
  const exp = Number(expectedGrams);
  const act = Number(measuredGrams);
  if (!Number.isFinite(exp) || !Number.isFinite(act) || exp <= 0 || act <= 0) {
    return { valido: false, diffPercent: 0, divergenciaGramas: 0, mensagem: 'Pesos inválidos' };
  }
  const diffPercent = Math.round((Math.abs(act - exp) / exp) * 1000) / 10;
  const valido = diffPercent <= WEIGHT_TOLERANCE_PERCENT;
  return {
    valido,
    diffPercent,
    divergenciaGramas: act - exp,
    esperadoGramas: exp,
    aferidoGramas: act,
    mensagem: valido
      ? `Pesagem dentro da tolerância de ±${WEIGHT_TOLERANCE_PERCENT}%`
      : `Divergência acima de ±${WEIGHT_TOLERANCE_PERCENT}% (exige justificativa)`,
  };
}

function sortFefo(a, b) {
  const va = a.validade_em ? toISODate(a.validade_em) : '9999-12-31';
  const vb = b.validade_em ? toISODate(b.validade_em) : '9999-12-31';
  if (va !== vb) return va.localeCompare(vb);
  return toISODate(a.recebido_em).localeCompare(toISODate(b.recebido_em));
}

/**
 * Alocação FEFO (First-Expired, First-Out) para um produto.
 * `lotes` devem trazer saldo_milesimos e reservado_milesimos (ou disponivel_milesimos).
 * Lotes com validade <= 7 dias são ignorados. Falta de saldo lança erro (sem alocação parcial).
 */
function planFefoAllocation(lotes, qtdSolicitadaMilesimos, hojeISO = toISODate(new Date()), nomeProduto = 'produto') {
  let restante = Number(qtdSolicitadaMilesimos);
  const alocacoes = [];

  for (const lote of [...lotes].sort(sortFefo)) {
    if (restante <= 0) break;
    const dias = getDaysUntilExpiry(lote.validade_em, hojeISO);
    if (dias <= EXPIRY_BLOCK_DAYS) continue;

    const disponivel = lote.disponivel_milesimos !== undefined
      ? Number(lote.disponivel_milesimos)
      : Number(lote.saldo_milesimos) - Number(lote.reservado_milesimos || 0);
    if (disponivel <= 0) continue;

    const alocar = Math.min(disponivel, restante);
    alocacoes.push({
      lote_id: lote.id,
      codigo: lote.codigo,
      quantidade_milesimos: alocar,
      custo_unitario_centavos: lote.custo_unitario_centavos,
      dias_para_vencer: dias === Infinity ? null : dias,
      alerta_vencimento: dias <= EXPIRY_ALERT_DAYS,
    });
    restante -= alocar;
  }

  if (restante > 0) {
    const err = new Error(`Estoque liberado insuficiente para ${nomeProduto}: faltam ${restante / 1000} unidade(s) após o bloqueio de ${EXPIRY_BLOCK_DAYS} dias.`);
    err.status = 409;
    throw err;
  }
  return alocacoes;
}

// ---------------------------------------------------------------------------
// Fluxo do pedido (8 etapas + cancelado). Pagamento tem ciclo próprio em contas_receber.
// ---------------------------------------------------------------------------
const ORDER_STATUSES = ['novo', 'analise', 'orcamento', 'aguardando_pagamento', 'separacao', 'pronto', 'transito', 'entregue', 'cancelado'];

const TRANSITIONS = {
  novo: ['analise', 'cancelado'],
  analise: ['orcamento', 'aguardando_pagamento', 'cancelado'],
  orcamento: ['aguardando_pagamento', 'cancelado'],
  aguardando_pagamento: ['separacao', 'cancelado'],
  separacao: ['pronto', 'cancelado'],
  pronto: ['transito', 'cancelado'],
  transito: ['entregue'],
  entregue: [],
  cancelado: [],
};

// Perfis que operam cada etapa de destino (administrador opera todas).
const TRANSITION_ROLES = {
  analise: ['atendimento'],
  orcamento: ['atendimento'],
  aguardando_pagamento: ['atendimento'],
  separacao: ['financeiro', 'atendimento'],
  pronto: ['operacoes'],
  transito: ['operacoes'],
  entregue: ['operacoes'],
  cancelado: ['atendimento'],
};

/**
 * Valida uma transição. `contexto` traz o que a regra precisa saber do banco:
 *   orcamentoAprovado, financeiro { saldo_centavos } e motivo (cancelamento).
 * Retorna mensagem de erro ou null.
 */
function validateTransition(pedido, para, perfil, contexto = {}) {
  if (!ORDER_STATUSES.includes(para)) return 'Status inválido.';
  const permitidas = TRANSITIONS[pedido.status] || [];
  if (!permitidas.includes(para)) return `Transição de "${pedido.status}" para "${para}" não é permitida.`;
  if (perfil !== 'administrador' && !(TRANSITION_ROLES[para] || []).includes(perfil)) {
    return `O perfil ${perfil} não pode mover pedidos para "${para}".`;
  }
  if (para === 'orcamento' && pedido.tipo !== 'personalizado') return 'Somente pedidos personalizados passam por orçamento.';
  if (para === 'aguardando_pagamento' && pedido.tipo === 'personalizado' && !contexto.orcamentoAprovado) {
    return 'Aprove o orçamento do pedido personalizado primeiro.';
  }
  // Na loja, quem leva o pedido ao pagamento é o aceite do cliente: sem ele a conta nasceria sem o frete.
  if (para === 'aguardando_pagamento' && pedido.origem === 'loja' && !contexto.cotacaoAceita) {
    return 'Pedido da loja: o cliente precisa aceitar a cotação do frete antes do pagamento. Envie a cotação e aguarde o aceite em Meus pedidos.';
  }
  if (para === 'separacao' && pedido.condicao_pagamento === 'avista') {
    const saldo = contexto.financeiro ? Number(contexto.financeiro.saldo_centavos) : null;
    if (saldo === null || saldo > 0) return 'Pedido à vista só vai para separação após o pagamento integral.';
  }
  if (para === 'cancelado' && !String(contexto.motivo || '').trim()) return 'Informe o motivo do cancelamento.';
  return null;
}

/**
 * Venda a prazo (fiado): exige cliente autorizado, vencimento válido e limite disponível.
 * O limite considera o saldo já em aberto do cliente mais o novo pedido.
 */
function evaluateCredit({ cliente, totalCentavos, saldoAbertoCentavos = 0, vencimentoEm, hojeISO = toISODate(new Date()) }) {
  if (!cliente.fiado_autorizado) return { aprovado: false, motivo: 'Cliente sem autorização para venda a prazo.' };
  if (!vencimentoEm || daysBetween(hojeISO, vencimentoEm) < 0) {
    return { aprovado: false, motivo: 'Informe um vencimento válido (hoje ou futuro) para a venda a prazo.' };
  }
  const comprometido = Number(saldoAbertoCentavos) + Number(totalCentavos);
  const limite = Number(cliente.limite_credito_centavos);
  if (comprometido > limite) {
    return {
      aprovado: false,
      motivo: `Limite de crédito excedido: em aberto + pedido = ${formatBRL(comprometido)}, limite ${formatBRL(limite)}.`,
    };
  }
  return { aprovado: true, disponivelAposPedido: limite - comprometido };
}

function validatePaymentAmount(valorCentavos, saldoCentavos) {
  const v = Number(valorCentavos);
  if (!Number.isInteger(v) || v <= 0) return 'Informe um valor maior que zero.';
  if (v > Number(saldoCentavos)) return 'Valor acima do saldo em aberto.';
  return null;
}

function orderTotal({ itens, frete_centavos = 0, desconto_centavos = 0, personalizacao_centavos = 0 }) {
  const itensTotal = itens.reduce((acc, i) => acc + Number(i.subtotal_centavos), 0);
  return Math.max(0, itensTotal + Number(frete_centavos) + Number(personalizacao_centavos) - Number(desconto_centavos));
}

/** Subtotal de item: quantidade em milésimos × preço unitário em centavos, arredondado ao centavo. */
function itemSubtotal(quantidadeMilesimos, precoUnitarioCentavos) {
  return Math.round((Number(quantidadeMilesimos) * Number(precoUnitarioCentavos)) / 1000);
}

/** Preço aplicado: maior faixa de quantidade mínima atendida na tabela comercial, senão varejo. */
function resolveUnitPrice(precoVarejoCentavos, faixas, quantidadeMilesimos) {
  const aplicavel = (faixas || [])
    .filter((f) => Number(quantidadeMilesimos) >= Number(f.quantidade_minima_milesimos))
    .sort((a, b) => b.quantidade_minima_milesimos - a.quantidade_minima_milesimos)[0];
  return aplicavel ? Number(aplicavel.preco_centavos) : Number(precoVarejoCentavos);
}

function formatBRL(centavos) {
  return (Number(centavos) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function simulateInstallments(precoCentavos) {
  const p = Number(precoCentavos);
  const pix = Math.round(p * (100 - PIX_DISCOUNT_PERCENT) / 100);
  return {
    preco_centavos: p,
    parcelas: [1, 3, 6].map((n) => ({ vezes: n, valor_parcela_centavos: Math.ceil(p / n), texto: `${n}x de ${formatBRL(Math.ceil(p / n))}` })),
    pix_centavos: pix,
    pix_texto: `${formatBRL(pix)} no Pix (-${PIX_DISCOUNT_PERCENT}%)`,
  };
}

// ---------------------------------------------------------------------------
// Valores informados pela equipe (frete, adicional e desconto)
// ---------------------------------------------------------------------------
/** Frete, adicional e desconto são inteiros em centavos, nunca negativos; o desconto não passa do valor do pedido. */
function validateOrderAmounts({ frete_centavos = 0, desconto_centavos = 0, adicional_centavos = 0 }, subtotalCentavos = null) {
  const campos = [['Frete', frete_centavos], ['Desconto', desconto_centavos], ['Adicional', adicional_centavos]];
  for (const [rotulo, valor] of campos) {
    const v = Number(valor);
    if (!Number.isFinite(v) || !Number.isInteger(v)) return `${rotulo} inválido: informe um valor em reais com até dois decimais.`;
    if (v < 0) return `${rotulo} não pode ser negativo. Para abater do pedido, use o campo de desconto.`;
  }
  if (subtotalCentavos !== null) {
    const bruto = Number(subtotalCentavos) + Number(frete_centavos) + Number(adicional_centavos);
    if (Number(desconto_centavos) > bruto) return `Desconto (${formatBRL(desconto_centavos)}) maior que o valor do pedido (${formatBRL(bruto)}).`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Prazo de resposta em horas de atendimento (cotação de frete da loja)
// ---------------------------------------------------------------------------
const ATENDIMENTO_PADRAO = { inicio: 9 * 60, fim: 18 * 60, dias: [1, 2, 3, 4, 5], offsetMin: -180 };

/** Lê ATENDIMENTO_HORARIO ("09:00-18:00") e ATENDIMENTO_DIAS ("1,2,3,4,5"; 0 = domingo). Valores inválidos caem no padrão. */
function businessHoursFromEnv(env = process.env) {
  const h = { ...ATENDIMENTO_PADRAO };
  const m = /^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/.exec(String(env.ATENDIMENTO_HORARIO || '').trim());
  if (m) {
    const inicio = Number(m[1]) * 60 + Number(m[2]);
    const fim = Number(m[3]) * 60 + Number(m[4]);
    if (inicio < fim && fim <= 24 * 60) Object.assign(h, { inicio, fim });
  }
  const dias = String(env.ATENDIMENTO_DIAS || '').split(',').map((d) => d.trim()).filter(Boolean).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (dias.length) h.dias = [...new Set(dias)];
  return h;
}

/**
 * Soma `horas` de atendimento a partir de `inicio`, pulando noites e dias sem expediente.
 * O horário comercial é o de Brasília (UTC-3, sem horário de verão desde 2019).
 */
function businessDeadline(inicio, horas, horario = ATENDIMENTO_PADRAO) {
  let restante = Math.max(0, Math.round(Number(horas) * 60));
  // "local" guarda o relógio de Brasília nos campos UTC do Date.
  let local = new Date(new Date(inicio).getTime() + horario.offsetMin * 60000);
  const abertura = (d, somaDias) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + somaDias, 0, horario.inicio));
  for (let i = 0; i < 800; i++) {
    const minuto = local.getUTCHours() * 60 + local.getUTCMinutes();
    if (!horario.dias.includes(local.getUTCDay()) || minuto >= horario.fim) { local = abertura(local, 1); continue; }
    if (minuto < horario.inicio) { local = abertura(local, 0); continue; }
    const disponivel = horario.fim - minuto;
    if (restante <= disponivel) { local = new Date(local.getTime() + restante * 60000); break; }
    restante -= disponivel;
    local = abertura(local, 1);
  }
  return new Date(local.getTime() - horario.offsetMin * 60000);
}

// ---------------------------------------------------------------------------
// Selo de pagamento: separado da coluna do Kanban e sem valores
// ---------------------------------------------------------------------------
/** `financeiro` = { saldo_centavos, recebido_centavos, status_financeiro } da conta a receber, ou null se ainda não há cobrança. */
function paymentBadge(pedido, financeiro) {
  if (pedido.status === 'cancelado') return null;
  if (!financeiro) return null;
  if (Number(financeiro.saldo_centavos) === 0) return 'pago';
  if (Number(financeiro.recebido_centavos) > 0) return 'parcial';
  if (financeiro.status_financeiro === 'vencida') return 'vencido';
  return pedido.condicao_pagamento === 'prazo' ? 'a_prazo' : 'aguardando';
}

module.exports = {
  ATENDIMENTO_PADRAO,
  validateOrderAmounts,
  businessHoursFromEnv,
  businessDeadline,
  paymentBadge,
  WEIGHT_TOLERANCE_PERCENT,
  EXPIRY_BLOCK_DAYS,
  EXPIRY_ALERT_DAYS,
  ORDER_STATUSES,
  TRANSITIONS,
  TRANSITION_ROLES,
  toISODate,
  daysBetween,
  getDaysUntilExpiry,
  expiryStatus,
  checkWeightTolerance,
  planFefoAllocation,
  validateTransition,
  evaluateCredit,
  validatePaymentAmount,
  orderTotal,
  itemSubtotal,
  resolveUnitPrice,
  formatBRL,
  simulateInstallments,
};
