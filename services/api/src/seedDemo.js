const db = require('./db');
const service = require('./services/pedidos');

// Usuários do seed SQL (docker/postgres/seed.sql).
const ATENDIMENTO = { id: 2, perfil: 'atendimento' };
const ESTOQUE = { id: 3, perfil: 'operacoes' };
const FINANCEIRO = { id: 4, perfil: 'financeiro' };

const ate = {
  analise: [['analise', ATENDIMENTO]],
  aguardando_pagamento: [['analise', ATENDIMENTO], ['aguardando_pagamento', ATENDIMENTO]],
  separacao: [['analise', ATENDIMENTO], ['aguardando_pagamento', ATENDIMENTO], ['separacao', FINANCEIRO]],
  pronto: [['analise', ATENDIMENTO], ['aguardando_pagamento', ATENDIMENTO], ['separacao', FINANCEIRO], ['pronto', ESTOQUE]],
  entregue: [['analise', ATENDIMENTO], ['aguardando_pagamento', ATENDIMENTO], ['separacao', FINANCEIRO], ['pronto', ESTOQUE], ['transito', ESTOQUE], ['entregue', ESTOQUE]],
};

const addDays = (isoDate, n) => new Date(Date.parse(`${isoDate}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/**
 * Recria o cenário de pedidos do protótipo legado (ES-1041 a ES-1048) passando pelas regras reais
 * de crédito, reserva FEFO, baixa e financeiro. Só roda com a tabela de pedidos vazia.
 */
async function seedDemo() {
  await db.withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(20261103)');
    const { rows } = await client.query('SELECT COUNT(*)::INTEGER AS n FROM pedidos');
    if (rows[0].n > 0) return;
    const hoje = await service.today(client);
    const dias = (n) => addDays(hoje, n);

    const criar = async (dados) => (await service.criarPedido(client, { chave_idempotencia: `seed-${dados.ref}`, ...dados }, ATENDIMENTO)).id;
    const mover = async (id, passos) => { for (const [status, user] of passos) await service.transicionar(client, id, status, user); };
    const pagar = async (pedidoId, valor, meio) => {
      const conta = (await client.query('SELECT id, valor_centavos FROM contas_receber WHERE pedido_id = $1', [pedidoId])).rows[0];
      await client.query("INSERT INTO pagamentos (conta_receber_id, chave_idempotencia, valor_centavos, meio, usuario_id) VALUES ($1, $2, $3, $4, $5)",
        [conta.id, `seed-pg-${pedidoId}`, valor ?? conta.valor_centavos, meio, FINANCEIRO.id]);
    };

    // ES-1041 · Pousada Ipê · a prazo, entregue, sem pagamento
    const p1041 = await criar({ ref: 1041, cliente_id: 4, canal_id: 1, condicao_pagamento: 'prazo', vencimento_em: dias(5), itens: [{ produto_id: 3, quantidade: 4 }], observacoes: 'Pedido anterior de demonstração.' });
    await mover(p1041, ate.entregue);

    // ES-1042 · Empório Raízes · a prazo, entregue, pagamento parcial e vencida
    const p1042 = await criar({ ref: 1042, cliente_id: 2, canal_id: 1, condicao_pagamento: 'prazo', vencimento_em: dias(3), itens: [{ produto_id: 2, quantidade: 10 }], observacoes: 'Pedido anterior de demonstração.' });
    await mover(p1042, ate.entregue);
    await pagar(p1042, 10000, 'pix');

    // ES-1043 · Luiza Ferreira · personalizado aprovado e pago, em separação
    const p1043 = await criar({
      ref: 1043, cliente_id: 6, canal_id: 2, tipo: 'personalizado', meio_pagamento_previsto: 'pix', entrega_prevista_em: dias(3),
      itens: [{ produto_id: 1, quantidade: 2 }, { produto_id: 2, quantidade: 2 }, { produto_id: 4, quantidade: 2 }],
      personalizado: { descricao: 'Cesta de boas-vindas com cartão personalizado.', ocasiao: 'Boas-vindas', instrucao_embalagem: 'Cesta rústica da Estrada Real' },
      observacoes: 'Montar em cesta rústica da Estrada Real.',
    });
    await mover(p1043, ate.analise);
    await service.enviarOrcamento(client, p1043, { valor_centavos: 2500, detalhes: 'Cesta rústica, laço em fita artesanal e cartão.' }, ATENDIMENTO);
    await service.decidirOrcamento(client, p1043, 1, 'aprovar', { evidencia: 'Aprovado pela cliente no Instagram (direct).' }, ATENDIMENTO);
    await mover(p1043, [['aguardando_pagamento', ATENDIMENTO]]);
    await pagar(p1043, null, 'pix');
    await mover(p1043, [['separacao', FINANCEIRO]]);

    // ES-1044 · Rafael Nunes · novo, cartão
    await criar({ ref: 1044, cliente_id: 5, canal_id: 3, meio_pagamento_previsto: 'cartao', entrega_prevista_em: dias(3), itens: [{ produto_id: 3, quantidade: 1 }], observacoes: 'Retirada na loja.' });

    // ES-1045 · Pousada Ipê · a prazo, pronto
    const p1045 = await criar({ ref: 1045, cliente_id: 4, canal_id: 1, condicao_pagamento: 'prazo', vencimento_em: dias(9), entrega_prevista_em: dias(0), itens: [{ produto_id: 1, quantidade: 4 }, { produto_id: 5, quantidade: 2 }], observacoes: 'Recepção da pousada até 17h.' });
    await mover(p1045, ate.pronto);

    // ES-1046 · Clara Almeida · personalizado aguardando aprovação do orçamento
    const p1046 = await criar({
      ref: 1046, cliente_id: 3, canal_id: 2, tipo: 'personalizado', meio_pagamento_previsto: 'pix', entrega_prevista_em: dias(7),
      itens: [{ produto_id: 2, quantidade: 3 }, { produto_id: 4, quantidade: 3 }],
      personalizado: { descricao: '3 kits com doces, cartão manuscrito e laço em fita artesanal.', ocasiao: 'Aniversário', texto_cartao: 'Com carinho, da serra para você.' },
      observacoes: 'Presente de aniversário com toque mineiro.',
    });
    await mover(p1046, ate.analise);
    await service.enviarOrcamento(client, p1046, { valor_centavos: 4500, detalhes: '3 caixas kraft, cartões manuscritos e laços.' }, ATENDIMENTO);

    // ES-1047 · Empório Raízes · a prazo, em separação (reserva FEFO)
    const p1047 = await criar({ ref: 1047, cliente_id: 2, canal_id: 1, condicao_pagamento: 'prazo', vencimento_em: dias(12), entrega_prevista_em: dias(1), itens: [{ produto_id: 1, quantidade: 6 }, { produto_id: 3, quantidade: 2 }], observacoes: 'Entrega no empório parceiro da Estrada Real.' });
    await mover(p1047, ate.separacao);

    // ES-1048 · Marina Costa · novo, Pix
    await criar({ ref: 1048, cliente_id: 1, canal_id: 1, meio_pagamento_previsto: 'pix', entrega_prevista_em: dias(2), itens: [{ produto_id: 1, quantidade: 2 }, { produto_id: 2, quantidade: 1 }], observacoes: 'Retirada na loja, no período da tarde.' });

    // Retroage datas dos pedidos antigos para o cenário ter histórico e uma conta vencida.
    await client.query(`UPDATE pedidos SET criado_em = criado_em - interval '9 days', concluido_em = concluido_em - interval '7 days', entrega_prevista_em = CURRENT_DATE - 7, vencimento_em = CURRENT_DATE - 3 WHERE id = $1`, [p1042]);
    await client.query('UPDATE contas_receber SET emitida_em = emitida_em - interval \'9 days\', vencimento_em = CURRENT_DATE - 3 WHERE pedido_id = $1', [p1042]);
    await client.query("UPDATE pagamentos SET recebido_em = recebido_em - interval '4 days' WHERE chave_idempotencia = $1", [`seed-pg-${p1042}`]);
    await client.query(`UPDATE pedidos SET criado_em = criado_em - interval '6 days', concluido_em = concluido_em - interval '5 days', entrega_prevista_em = CURRENT_DATE - 5 WHERE id = $1`, [p1041]);
    await client.query("UPDATE historico_pedidos SET alterado_em = alterado_em - interval '9 days' WHERE pedido_id = $1", [p1042]);
    await client.query("UPDATE historico_pedidos SET alterado_em = alterado_em - interval '6 days' WHERE pedido_id = $1", [p1041]);
    console.log('[seed-demo] Cenário de pedidos ES-1041 a ES-1048 criado.');
  });
}

module.exports = { seedDemo };
