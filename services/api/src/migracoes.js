const db = require('./db');

const PERFIS = "('administrador','atendimento','operacoes','financeiro','cliente_b2b','produtor','cliente_b2c')";

/**
 * Ajustes aplicados na subida da API, para bancos criados antes de cada mudança.
 * Os comandos são idempotentes e rodam a cada subida; os marcados com `umaVez` rodam só na primeira (carga de dados).
 */
const MIGRACOES = [
  ['perfis-operacoes', [
    'ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_perfil_check',
    "UPDATE usuarios SET perfil = 'operacoes' WHERE perfil IN ('estoque', 'compras')",
    `ALTER TABLE usuarios ADD CONSTRAINT usuarios_perfil_check CHECK (perfil IN ${PERFIS})`,
  ]],
  ['avisos', [
    `CREATE TABLE IF NOT EXISTS avisos (
      id SERIAL PRIMARY KEY,
      chave VARCHAR(150) NOT NULL,
      tipo VARCHAR(40) NOT NULL,
      severidade VARCHAR(10) NOT NULL CHECK (severidade IN ('info','atencao','critico')),
      titulo VARCHAR(200) NOT NULL,
      detalhe TEXT NOT NULL,
      titulo_externo VARCHAR(200),
      detalhe_externo TEXT,
      entidade VARCHAR(30) NOT NULL,
      entidade_id INTEGER NOT NULL,
      perfis TEXT[] NOT NULL DEFAULT '{}',
      cliente_id INTEGER REFERENCES clientes(id),
      produtor_id INTEGER REFERENCES produtores(id),
      criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      resolvido_em TIMESTAMPTZ
    )`,
    // Uma condição (ex.: "fatura 12 vencida") gera um único aviso enquanto estiver ativa; resolvida, pode voltar a gerar.
    'CREATE UNIQUE INDEX IF NOT EXISTS avisos_chave_ativa ON avisos (chave) WHERE resolvido_em IS NULL',
    'CREATE INDEX IF NOT EXISTS avisos_criado_em ON avisos (criado_em DESC)',
    `CREATE TABLE IF NOT EXISTS avisos_leituras (
      aviso_id INTEGER NOT NULL REFERENCES avisos(id) ON DELETE CASCADE,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
      lido_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (aviso_id, usuario_id)
    )`,
    `CREATE TABLE IF NOT EXISTS avisos_envios (
      id SERIAL PRIMARY KEY,
      aviso_id INTEGER NOT NULL REFERENCES avisos(id) ON DELETE CASCADE,
      canal VARCHAR(20) NOT NULL CHECK (canal IN ('email','whatsapp')),
      destino VARCHAR(255) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','enviado','falhou','sem_provedor')),
      tentativas INTEGER NOT NULL DEFAULT 0,
      erro TEXT,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      enviado_em TIMESTAMPTZ,
      UNIQUE (aviso_id, canal)
    )`,
    // Os avisos da loja (cotação pronta, pagamento confirmado, pedido enviado) nascem de eventos, não das regras periódicas.
    'ALTER TABLE avisos DROP CONSTRAINT IF EXISTS avisos_tipo_check',
    `ALTER TABLE avisos ADD CONSTRAINT avisos_tipo_check CHECK (tipo IN ('fatura_vencendo','fatura_vencida','lote_validade','estoque_minimo','pedido_pronto',
      'cotacao_pronta','pagamento_confirmado','pedido_enviado','cotacao_atrasada','pagamento_conciliar'))`,
  ]],
  ['loja-b2c', [
    // Conta do consumidor: sem acesso ao ERP, com e-mail verificado antes de virar cliente no CRM.
    'ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS email_verificado_em TIMESTAMPTZ',
    'ALTER TABLE clientes ADD COLUMN IF NOT EXISTS nascimento_em DATE',
    // NULL = cadastro antigo, nunca perguntado; a loja grava TRUE ou FALSE de forma explícita.
    'ALTER TABLE clientes ADD COLUMN IF NOT EXISTS aceita_whatsapp BOOLEAN',
    'ALTER TABLE clientes ADD COLUMN IF NOT EXISTS aceita_whatsapp_em TIMESTAMPTZ',
    "ALTER TABLE clientes ADD COLUMN IF NOT EXISTS preferencias_loja JSONB NOT NULL DEFAULT '{}'::jsonb",
    'ALTER TABLE produtos ADD COLUMN IF NOT EXISTS maior_idade BOOLEAN NOT NULL DEFAULT FALSE',
    "INSERT INTO canais (nome) SELECT 'Loja Online' WHERE NOT EXISTS (SELECT 1 FROM canais WHERE nome = 'Loja Online')",

    `CREATE TABLE IF NOT EXISTS loja_verificacoes (
      id UUID PRIMARY KEY,
      finalidade VARCHAR(20) NOT NULL CHECK (finalidade IN ('cadastro','senha')),
      email VARCHAR(255) NOT NULL,
      codigo_hash VARCHAR(100) NOT NULL,
      dados JSONB,
      tentativas INTEGER NOT NULL DEFAULT 0,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      expira_em TIMESTAMPTZ NOT NULL,
      usado_em TIMESTAMPTZ
    )`,
    'CREATE INDEX IF NOT EXISTS loja_verificacoes_email ON loja_verificacoes (lower(email), criado_em DESC)',
    `CREATE TABLE IF NOT EXISTS loja_sessoes (
      id SERIAL PRIMARY KEY,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      token_hash CHAR(64) NOT NULL UNIQUE,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      expira_em TIMESTAMPTZ NOT NULL,
      revogado_em TIMESTAMPTZ
    )`,
    'CREATE INDEX IF NOT EXISTS loja_sessoes_usuario ON loja_sessoes (usuario_id) WHERE revogado_em IS NULL',

    // Pedido da loja: frete cotado pela equipe, com prazo de resposta e atendente responsável.
    "ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS origem VARCHAR(20) NOT NULL DEFAULT 'interno'",
    'ALTER TABLE pedidos DROP CONSTRAINT IF EXISTS pedidos_origem_check',
    "ALTER TABLE pedidos ADD CONSTRAINT pedidos_origem_check CHECK (origem IN ('interno','loja','formulario'))",
    'ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS frete_pendente BOOLEAN NOT NULL DEFAULT FALSE',
    'ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS cotacao_prazo_em TIMESTAMPTZ',
    'ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS atendente_id INTEGER REFERENCES usuarios(id)',
    'ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS cliente_leu_em TIMESTAMPTZ',
    'ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS equipe_leu_em TIMESTAMPTZ',
    'ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS maioridade_declarada_em TIMESTAMPTZ',
    'ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS estoque_pendente BOOLEAN NOT NULL DEFAULT FALSE',
    "CREATE INDEX IF NOT EXISTS pedidos_loja_abertos ON pedidos (cotacao_prazo_em) WHERE origem = 'loja' AND status NOT IN ('entregue','cancelado')",

    `CREATE TABLE IF NOT EXISTS cotacoes_frete (
      id SERIAL PRIMARY KEY,
      pedido_id INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
      revisao INTEGER NOT NULL CHECK (revisao > 0),
      frete_centavos INTEGER NOT NULL CHECK (frete_centavos >= 0),
      adicional_centavos INTEGER NOT NULL DEFAULT 0 CHECK (adicional_centavos >= 0),
      desconto_centavos INTEGER NOT NULL DEFAULT 0 CHECK (desconto_centavos >= 0),
      total_centavos INTEGER NOT NULL CHECK (total_centavos > 0),
      modalidade VARCHAR(80) NOT NULL,
      prazo_entrega_dias INTEGER CHECK (prazo_entrega_dias BETWEEN 0 AND 90),
      observacao TEXT,
      valida_ate TIMESTAMPTZ NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'publicada' CHECK (status IN ('publicada','aceita','recusada','substituida','expirada')),
      criado_por INTEGER REFERENCES usuarios(id),
      criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      decidido_em TIMESTAMPTZ,
      UNIQUE (pedido_id, revisao)
    )`,
    // No máximo uma cotação aguardando o cliente e uma aceita por pedido.
    "CREATE UNIQUE INDEX IF NOT EXISTS cotacoes_frete_vigente ON cotacoes_frete (pedido_id) WHERE status = 'publicada'",
    "CREATE UNIQUE INDEX IF NOT EXISTS cotacoes_frete_aceita ON cotacoes_frete (pedido_id) WHERE status = 'aceita'",

    `CREATE TABLE IF NOT EXISTS mensagens_pedido (
      id SERIAL PRIMARY KEY,
      pedido_id INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
      autor_tipo VARCHAR(10) NOT NULL CHECK (autor_tipo IN ('cliente','equipe','sistema')),
      autor_id INTEGER REFERENCES usuarios(id),
      texto TEXT NOT NULL CHECK (length(texto) BETWEEN 1 AND 2000),
      interna BOOLEAN NOT NULL DEFAULT FALSE,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT chk_mensagem_interna CHECK (NOT interna OR autor_tipo <> 'cliente')
    )`,
    'CREATE INDEX IF NOT EXISTS mensagens_pedido_ordem ON mensagens_pedido (pedido_id, id)',

    `CREATE TABLE IF NOT EXISTS cobrancas (
      id SERIAL PRIMARY KEY,
      pedido_id INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
      cotacao_id INTEGER REFERENCES cotacoes_frete(id),
      provedor VARCHAR(20) NOT NULL CHECK (provedor IN ('infinitepay','manual')),
      order_nsu VARCHAR(60) NOT NULL UNIQUE,
      valor_centavos INTEGER NOT NULL CHECK (valor_centavos > 0),
      status VARCHAR(20) NOT NULL DEFAULT 'criada' CHECK (status IN ('criada','paga','cancelada','conciliacao')),
      checkout_url TEXT,
      transacao_nsu VARCHAR(100),
      slug VARCHAR(100),
      meio VARCHAR(20),
      parcelas INTEGER,
      valor_pago_centavos INTEGER,
      recibo_url TEXT,
      erro TEXT,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      pago_em TIMESTAMPTZ
    )`,
    'CREATE INDEX IF NOT EXISTS cobrancas_pedido ON cobrancas (pedido_id, id DESC)',
  ]],
  ['pagamento-demonstracao', [
    // Loja em modo demonstração: o aceite da cotação quita a conta com um lançamento marcado, sem recebimento real.
    'ALTER TABLE pagamentos DROP CONSTRAINT IF EXISTS pagamentos_meio_check',
    "ALTER TABLE pagamentos ADD CONSTRAINT pagamentos_meio_check CHECK (meio IN ('pix','dinheiro','cartao','transferencia','boleto','demonstracao'))",
  ]],
  ['loja-b2c-dados', [
    // Bebidas alcoólicas pedem declaração de maioridade no envio do pedido.
    "UPDATE produtos SET maior_idade = TRUE WHERE nome ILIKE '%cachaça%' OR nome ILIKE '%cachaca%'",
  ], { umaVez: true }],
];

async function migrar() {
  await db.query('CREATE TABLE IF NOT EXISTS migracoes_aplicadas (nome VARCHAR(80) PRIMARY KEY, aplicada_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP)');
  for (const [nome, comandos, opcoes = {}] of MIGRACOES) {
    try {
      await db.withTransaction(async (client) => {
        if (opcoes.umaVez) {
          const feita = await client.query('INSERT INTO migracoes_aplicadas (nome) VALUES ($1) ON CONFLICT DO NOTHING', [nome]);
          if (!feita.rowCount) return;
        }
        for (const sql of comandos) await client.query(sql);
      });
    } catch (err) {
      console.error(`[migracao ${nome}] falhou:`, err.message);
    }
  }
}

module.exports = { migrar, MIGRACOES };
