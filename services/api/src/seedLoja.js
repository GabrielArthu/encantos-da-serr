const bcrypt = require('bcryptjs');
const db = require('./db');
const loja = require('./services/loja');
const pagamentos = require('./services/pagamentos');
const { PERFIL_LOJA } = require('./auth');

const ATENDIMENTO = { id: 2, perfil: 'atendimento' };
const FINANCEIRO = { id: 4, perfil: 'financeiro' };
const DEMO = { email: 'clara.almeida@email.com', senha: 'cliente123' };

/**
 * Cenário de demonstração da loja: uma conta de consumidor e três pedidos em pontos diferentes do fluxo
 * (frete a calcular, cotação aguardando o cliente e pedido pago em separação). Só roda enquanto não existe conta B2C.
 */
async function seedLoja() {
  await db.withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(20261203)');
    if ((await client.query('SELECT 1 FROM usuarios WHERE perfil = $1 LIMIT 1', [PERFIL_LOJA])).rows[0]) return;
    const canal = (await client.query("SELECT id FROM canais WHERE nome = 'Loja Online'")).rows[0];
    if (!canal) return;

    let cliente = (await client.query("SELECT * FROM clientes WHERE lower(email) = $1 AND tipo = 'B2C'", [DEMO.email])).rows[0];
    if (!cliente) {
      cliente = (await client.query("INSERT INTO clientes (tipo, nome, email, canal_origem_id) VALUES ('B2C', 'Clara Almeida', $1, $2) RETURNING *", [DEMO.email, canal.id])).rows[0];
    }
    await client.query(`
      UPDATE clientes SET telefone = COALESCE(telefone, '(31) 99777-1234'), nascimento_em = '1990-05-14', aceita_whatsapp = TRUE, aceita_whatsapp_em = CURRENT_TIMESTAMP,
        preferencias_loja = $2 WHERE id = $1`,
    [cliente.id, JSON.stringify({ categorias: ['queijos-e-iguarias', 'doces'], ocasioes: ['receber_amigos', 'presentear'], evitar: [], origem: 'instagram' })]);
    if (!(await client.query('SELECT 1 FROM enderecos_clientes WHERE cliente_id = $1 AND principal', [cliente.id])).rows[0]) {
      await client.query("INSERT INTO enderecos_clientes (cliente_id, descricao, cep, logradouro, numero, bairro, cidade, uf, principal) VALUES ($1, 'Entrega', '30140-000', 'Av. Afonso Pena', '1500', 'Centro', 'Belo Horizonte', 'MG', TRUE)", [cliente.id]);
    }
    const usuario = (await client.query(
      'INSERT INTO usuarios (nome, email, senha_hash, perfil, cliente_id, email_verificado_em) VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP) RETURNING *',
      [cliente.nome, DEMO.email, await bcrypt.hash(DEMO.senha, 10), PERFIL_LOJA, cliente.id],
    )).rows[0];
    const user = { id: usuario.id, cliente_id: cliente.id };
    const enviar = async (ref, dados) => (await loja.criarPedido(client, user, { chave_idempotencia: `seed-loja-${ref}`, ...dados })).id;

    // 1 · Frete a calcular, com recado do cliente (entra na fila de cotações).
    await enviar('a', { itens: [{ produto_id: 1, quantidade: 2 }, { produto_id: 2, quantidade: 1 }], recado: 'A entrega pode ser em horário comercial? Tem portaria.' });

    // 2 · Cotação publicada, aguardando o aceite do cliente.
    const p2 = await enviar('b', { itens: [{ produto_id: 3, quantidade: 1 }, { produto_id: 4, quantidade: 2 }], maioridade: true });
    await loja.publicarCotacao(client, p2, { frete_centavos: 2850, modalidade: 'Correios PAC', prazo_entrega_dias: 5, observacao: 'A garrafa vai com proteção extra.' }, ATENDIMENTO);

    // 3 · Cotação aceita e paga (ou aprovada sem cobrança, em modo demonstração): o card foi sozinho para a separação.
    const p3 = await enviar('c', { itens: [{ produto_id: 5, quantidade: 1 }] });
    const cot = await loja.publicarCotacao(client, p3, { frete_centavos: 1990, modalidade: 'Correios Sedex', prazo_entrega_dias: 2 }, ATENDIMENTO);
    await loja.aceitarCotacao(client, p3, cot.revisao, user);
    const conta = (await client.query('SELECT id, saldo_centavos FROM vw_contas_receber_saldos WHERE pedido_id = $1', [p3])).rows[0];
    if (conta.saldo_centavos > 0) {
      await client.query("INSERT INTO pagamentos (conta_receber_id, chave_idempotencia, valor_centavos, meio, usuario_id) VALUES ($1, $2, $3, 'pix', $4)",
        [conta.id, `seed-loja-pg-${p3}`, conta.saldo_centavos, FINANCEIRO.id]);
      await pagamentos.aposPagamento(client, p3);
    }
    console.log(`[seed-loja] Conta de demonstração ${DEMO.email} e três pedidos da loja criados.`);
  });
}

module.exports = { seedLoja, DEMO };
