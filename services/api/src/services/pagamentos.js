/**
 * Cobrança dos pedidos da loja.
 *
 * Com INFINITEPAY_HANDLE configurada, a cobrança vira um link do Checkout Integrado da InfinitePay (Pix e cartão na
 * página dela). Sem a InfiniteTag, a cobrança fica em modo manual e o recebimento é registrado no Financeiro.
 * Em demonstração (LOJA_MODO_DEMO=true e sem InfiniteTag) não há cobrança: o aceite da cotação aprova o pedido na hora.
 *
 * O que a API da InfinitePay não oferece, e por isso não existe aqui: código Pix ou QR Code para exibir na loja,
 * cancelamento de link, estorno e ambiente de teste. O webhook dela não é assinado: nenhum aviso é aceito sem a
 * consulta a /payment_check feita por este servidor.
 */
const db = require('../db');
const { HttpError } = require('../http');
const { audit } = require('./auditoria');
const pedidos = require('./pedidos');
const eventos = require('./lojaEventos');

const config = (env = process.env) => ({
  handle: String(env.INFINITEPAY_HANDLE || '').trim().replace(/^\$/, ''),
  apiKey: String(env.INFINITEPAY_API_KEY || '').trim(),
  base: String(env.INFINITEPAY_API_URL || 'https://api.checkout.infinitepay.io').replace(/\/+$/, ''),
  apiPublica: String(env.API_PUBLIC_URL || '').trim().replace(/\/+$/, ''),
  prazoHoras: Math.max(1, Number(env.PAGAMENTO_PRAZO_HORAS) || 72),
});
/** A cobrança de verdade sempre vence: com a InfiniteTag configurada, o modo demonstração não dispensa o pagamento. */
const modo = (env = process.env) => {
  if (config(env).handle) return 'infinitepay';
  return env.LOJA_MODO_DEMO === 'true' ? 'demonstracao' : 'manual';
};
const MEIO_DEMONSTRACAO = 'demonstracao';
const MEIO = { pix: 'pix', credit_card: 'cartao' };

async function chamar(caminho, corpo, { fetchImpl = fetch, env = process.env } = {}) {
  const c = config(env);
  const res = await fetchImpl(`${c.base}${caminho}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(c.apiKey ? { 'X-Api-Key': c.apiKey } : {}) },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`InfinitePay respondeu ${res.status}${data.message ? `: ${String(data.message).slice(0, 200)}` : ''}`);
  return data;
}

/** Corpo de POST /links. Um item só, com o total da cobrança, para o valor cobrado ser exatamente o da cotação aceita. */
function corpoDoLink({ cobranca, pedido, cliente }, env = process.env) {
  const c = config(env);
  const endereco = pedido.endereco_entrega_snapshot || null;
  const telefone = String(cliente.telefone || '').replace(/\D/g, '');
  const corpo = {
    handle: c.handle,
    order_nsu: cobranca.order_nsu,
    items: [{ quantity: 1, price: cobranca.valor_centavos, description: `Pedido ${pedido.numero} · Encantos da Serra` }],
    // Sem query nem âncora: a InfinitePay acrescenta order_nsu, slug e transaction_nsu a esta URL no retorno.
    redirect_url: eventos.LOJA_URL(),
    customer: { name: cliente.nome, ...(cliente.email ? { email: cliente.email } : {}), ...(telefone.length >= 10 ? { phone_number: `+55${telefone}` } : {}) },
  };
  if (endereco) {
    corpo.address = {
      cep: String(endereco.cep || '').replace(/\D/g, ''), street: endereco.logradouro, number: endereco.numero || 'S/N',
      neighborhood: endereco.bairro || '', city: endereco.cidade, state: endereco.uf, ...(endereco.complemento ? { complement: endereco.complemento } : {}),
    };
  }
  if (c.apiPublica) corpo.webhook_url = `${c.apiPublica}/api/loja/pagamentos/infinitepay/webhook`;
  // Validade e pagamento único exigem a API Key; sem ela o link não expira e um pagamento tardio cai em conciliação.
  if (c.apiKey) {
    corpo.options = { single_payment: true, valid_until: new Date(new Date(cobranca.criado_em).getTime() + c.prazoHoras * 3600000).toISOString() };
  }
  return corpo;
}

/** Gera o link da cobrança, fora de transação (a chamada ao provedor pode demorar). Falha fica registrada e pode ser repetida. */
async function gerarLink(cobrancaId, opcoes = {}) {
  const { rows } = await db.query(`
    SELECT c.*, row_to_json(p) AS pedido, json_build_object('nome', cl.nome, 'email', cl.email, 'telefone', cl.telefone) AS cliente
    FROM cobrancas c JOIN pedidos p ON p.id = c.pedido_id JOIN clientes cl ON cl.id = p.cliente_id WHERE c.id = $1`, [cobrancaId]);
  const c = rows[0];
  if (!c || c.provedor !== 'infinitepay' || c.status !== 'criada' || c.checkout_url) return c || null;
  try {
    const data = await chamar('/links', corpoDoLink({ cobranca: c, pedido: c.pedido, cliente: c.cliente }, opcoes.env), opcoes);
    const url = [data.url, data.link, data.checkout_url].find((u) => /^https:\/\//.test(String(u || '')));
    if (!url) throw new Error('A InfinitePay não devolveu o endereço do link.');
    await db.query("UPDATE cobrancas SET checkout_url = $1, erro = NULL WHERE id = $2 AND status = 'criada'", [url, c.id]);
    return { ...c, checkout_url: url };
  } catch (err) {
    console.error(`[pagamentos] link da cobrança ${c.order_nsu} falhou:`, err.message);
    await db.query('UPDATE cobrancas SET erro = $1 WHERE id = $2', [String(err.message).slice(0, 300), c.id]);
    return { ...c, erro: err.message };
  }
}

/**
 * Depois de um recebimento: se o pedido da loja ficou quitado, avisa o cliente e tenta levar o card para a separação.
 * Sem estoque liberado, o pedido continua pago e entra na caixa de entrada como pendência de estoque.
 */
async function aposPagamento(client, pedidoId, { demonstracao = false } = {}) {
  const pedido = await pedidos.lockPedido(client, pedidoId);
  if (pedido.origem !== 'loja') return { avancou: false };
  const fin = await pedidos.financeiroDoPedido(client, pedido.id);
  if (!fin || fin.saldo_centavos > 0) return { avancou: false };

  await client.query("UPDATE cobrancas SET status = 'paga', pago_em = COALESCE(pago_em, CURRENT_TIMESTAMP) WHERE pedido_id = $1 AND status = 'criada'", [pedido.id]);
  await eventos.sistema(client, pedido.id, demonstracao
    ? 'Pedido aprovado. Esta loja está em modo demonstração: nenhum pagamento é cobrado.'
    : 'Pagamento confirmado. Obrigado pela compra!');
  await eventos.notificarCliente(client, pedido, demonstracao ? {
    tipo: 'pagamento_confirmado', chave: `pagamento_confirmado:${pedido.id}`,
    titulo: `Pedido ${pedido.numero} aprovado sem pagamento (demonstração)`, detalhe: 'Aprovação automática no aceite da cotação; o cliente foi avisado.',
    tituloExterno: `Pedido ${pedido.numero} aprovado`,
    detalheExterno: `Olá, {nome}! Seu pedido ${pedido.numero} foi aprovado. Acompanhe a separação e o envio em ${eventos.LOJA_URL()}`,
  } : {
    tipo: 'pagamento_confirmado', chave: `pagamento_confirmado:${pedido.id}`,
    titulo: `Pedido ${pedido.numero} pago pela loja`, detalhe: 'Pagamento confirmado; o cliente foi avisado.',
    tituloExterno: `Pagamento do pedido ${pedido.numero} confirmado`,
    detalheExterno: `Olá, {nome}! Recebemos o pagamento do pedido ${pedido.numero}. Acompanhe a separação e o envio em ${eventos.LOJA_URL()}`,
  });
  if (pedido.status !== 'aguardando_pagamento') return { avancou: false };

  await client.query('SAVEPOINT separacao_automatica');
  try {
    await pedidos.transicionar(client, pedido.id, 'separacao', pedidos.SISTEMA, { comentario: demonstracao ? 'Aprovação automática da demonstração: separação liberada' : 'Pagamento confirmado: separação liberada' });
    await client.query('RELEASE SAVEPOINT separacao_automatica');
    return { avancou: true };
  } catch (err) {
    await client.query('ROLLBACK TO SAVEPOINT separacao_automatica');
    if (!err.status || err.status >= 500) throw err;
    await client.query('UPDATE pedidos SET estoque_pendente = TRUE WHERE id = $1', [pedido.id]);
    await eventos.sistema(client, pedido.id, `Pedido ${demonstracao ? 'aprovado' : 'pago'}, mas a separação não foi liberada: ${err.message}`, true);
    return { avancou: false, pendencia: err.message };
  }
}

/**
 * Modo demonstração: o aceite da cotação aprova o pedido sem cobrança. A conta é quitada com um lançamento marcado como
 * demonstração (nenhum valor entrou), para a regra "à vista só separa com a conta quitada" continuar valendo sem exceção
 * e o Financeiro enxergar de onde veio a baixa. Repetir a chamada não gera segundo lançamento.
 */
async function aprovarSemCobranca(client, pedidoId, chave) {
  const fin = await pedidos.financeiroDoPedido(client, pedidoId);
  if (!fin) throw new HttpError(409, 'Pedido sem conta aberta para aprovar.');
  // Cobrança manual aberta antes de a loja entrar em demonstração: deixa de valer, para não aparecer como paga.
  await client.query("UPDATE cobrancas SET status = 'cancelada' WHERE pedido_id = $1 AND status = 'criada'", [pedidoId]);
  if (fin.saldo_centavos > 0) {
    const { rows } = await client.query(`
      INSERT INTO pagamentos (conta_receber_id, chave_idempotencia, valor_centavos, meio, referencia)
      VALUES ($1, $2, $3, $4, 'Aprovação automática da demonstração: nenhum valor foi recebido')
      ON CONFLICT (chave_idempotencia) DO NOTHING RETURNING id`, [fin.id, chave, fin.saldo_centavos, MEIO_DEMONSTRACAO]);
    if (rows[0]) await audit(client, 'pagamento', rows[0].id, 'aprovacao_demonstracao', null, { pedido_id: pedidoId, valor_centavos: fin.saldo_centavos });
  }
  return aposPagamento(client, pedidoId, { demonstracao: true });
}

/** Pagamento que não pode entrar sozinho: fica para o financeiro decidir (estornar no app da InfinitePay ou aproveitar). */
async function conciliar(client, cobranca, pedido, motivo, dados) {
  await client.query(`
    UPDATE cobrancas SET status = CASE WHEN status = 'paga' THEN status ELSE 'conciliacao' END, erro = $2,
      transacao_nsu = COALESCE(transacao_nsu, $3), slug = COALESCE(slug, $4), valor_pago_centavos = COALESCE(valor_pago_centavos, $5), recibo_url = COALESCE(recibo_url, $6)
    WHERE id = $1`, [cobranca.id, motivo, dados.transaction_nsu, dados.slug, dados.paid_amount ?? null, dados.receipt_url || null]);
  await eventos.sistema(client, pedido.id, `Pagamento recebido pela InfinitePay em conciliação (${cobranca.order_nsu}): ${motivo}`, true);
  await eventos.avisarEquipe(client, pedido, {
    tipo: 'pagamento_conciliar', chave: `pagamento_conciliar:${cobranca.id}:${dados.transaction_nsu}`, severidade: 'critico', perfis: ['financeiro', 'atendimento'],
    titulo: `Pagamento do pedido ${pedido.numero} precisa de conciliação`, detalhe: `${motivo} Cobrança ${cobranca.order_nsu}.`,
  });
  await audit(client, 'cobranca', cobranca.id, 'conciliacao', null, { motivo, transaction_nsu: dados.transaction_nsu });
  return { status: 'conciliacao', pago: true, motivo };
}

/**
 * Confirma uma cobrança a partir do retorno do checkout ou do webhook. Só a resposta de /payment_check vale como prova.
 * Repetir a chamada não gera segundo recebimento.
 */
async function confirmar({ order_nsu, transaction_nsu, slug, receipt_url }, { clienteId = null, ...opcoes } = {}) {
  const achada = (await db.query('SELECT c.*, p.cliente_id FROM cobrancas c JOIN pedidos p ON p.id = c.pedido_id WHERE c.order_nsu = $1', [String(order_nsu || '')])).rows[0];
  if (!achada || (clienteId && achada.cliente_id !== clienteId)) throw new HttpError(404, 'Cobrança não encontrada.');
  if (achada.provedor !== 'infinitepay') throw new HttpError(422, 'Esta cobrança é confirmada pelo financeiro.');
  if (achada.status === 'paga' && achada.transacao_nsu === transaction_nsu) return { status: 'paga', pago: true, repetido: true, pedido_id: achada.pedido_id };
  if (!transaction_nsu || !slug) throw new HttpError(400, 'Dados do pagamento incompletos.');

  let check;
  try {
    check = await chamar('/payment_check', { handle: config(opcoes.env).handle, order_nsu: achada.order_nsu, transaction_nsu, slug }, opcoes);
  } catch (err) {
    console.error('[pagamentos] payment_check falhou:', err.message);
    throw new HttpError(503, 'Não foi possível confirmar o pagamento agora. Tente de novo em instantes.');
  }
  if (check.paid !== true) return { status: achada.status, pago: false, pedido_id: achada.pedido_id };

  const dados = { transaction_nsu, slug, receipt_url, paid_amount: Number(check.paid_amount) || null };
  const resultado = await db.withTransaction(async (client) => {
    const c = (await client.query('SELECT * FROM cobrancas WHERE id = $1 FOR UPDATE', [achada.id])).rows[0];
    if (c.status === 'paga' && c.transacao_nsu === transaction_nsu) return { status: 'paga', pago: true, repetido: true };
    const jaVista = await client.query('SELECT 1 FROM cobrancas WHERE transacao_nsu = $1 AND id <> $2', [transaction_nsu, c.id]);
    if (jaVista.rows[0]) throw new HttpError(409, 'Esta transação já foi usada em outra cobrança.');
    const pedido = await pedidos.lockPedido(client, c.pedido_id);
    const fin = await pedidos.financeiroDoPedido(client, pedido.id);

    if (Number(check.amount) !== c.valor_centavos) return conciliar(client, c, pedido, `Valor confirmado (${eventos.brl(check.amount)}) diferente do valor da cobrança (${eventos.brl(c.valor_centavos)}).`, dados);
    if (c.status === 'paga') return conciliar(client, c, pedido, 'A cobrança já estava paga: possível pagamento em duplicidade.', dados);
    if (c.status === 'cancelada') return conciliar(client, c, pedido, 'Pagamento feito no link de uma cotação substituída ou de um pedido cancelado.', dados);
    if (pedido.status === 'cancelado') return conciliar(client, c, pedido, 'Pagamento feito depois do cancelamento do pedido.', dados);
    if (!fin || fin.saldo_centavos !== c.valor_centavos) return conciliar(client, c, pedido, 'O saldo do pedido não corresponde mais ao valor da cobrança.', dados);

    await client.query(`
      INSERT INTO pagamentos (conta_receber_id, chave_idempotencia, valor_centavos, meio, referencia)
      VALUES ($1, $2, $3, $4, $5) ON CONFLICT (chave_idempotencia) DO NOTHING`,
    [fin.id, `cobranca-${c.id}`, c.valor_centavos, MEIO[check.capture_method] || 'cartao', String(transaction_nsu).slice(0, 100)]);
    await client.query(`
      UPDATE cobrancas SET status = 'paga', pago_em = CURRENT_TIMESTAMP, transacao_nsu = $2, slug = $3, meio = $4, parcelas = $5,
        valor_pago_centavos = $6, recibo_url = $7, erro = NULL WHERE id = $1`,
    [c.id, transaction_nsu, slug, MEIO[check.capture_method] || 'cartao', Number(check.installments) || 1, dados.paid_amount, /^https:\/\//.test(String(receipt_url || '')) ? receipt_url : null]);
    await audit(client, 'cobranca', c.id, 'pagamento_confirmado', null, { order_nsu: c.order_nsu, transaction_nsu, meio: check.capture_method, valor_centavos: c.valor_centavos });
    const apos = await aposPagamento(client, pedido.id);
    return { status: 'paga', pago: true, ...apos };
  });
  return { ...resultado, pedido_id: achada.pedido_id };
}

module.exports = { config, modo, MEIO_DEMONSTRACAO, corpoDoLink, gerarLink, confirmar, aposPagamento, aprovarSemCobranca };
