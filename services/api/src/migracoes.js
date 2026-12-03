const db = require('./db');

/** Ajustes idempotentes aplicados na subida da API, para bancos criados antes de cada mudança. */
const MIGRACOES = [
  ['perfis-operacoes', [
    'ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_perfil_check',
    "UPDATE usuarios SET perfil = 'operacoes' WHERE perfil IN ('estoque', 'compras')",
    `ALTER TABLE usuarios ADD CONSTRAINT usuarios_perfil_check
      CHECK (perfil IN ('administrador','atendimento','operacoes','financeiro','cliente_b2b','produtor'))`,
  ]],
  ['avisos', [
    `CREATE TABLE IF NOT EXISTS avisos (
      id SERIAL PRIMARY KEY,
      chave VARCHAR(150) NOT NULL,
      tipo VARCHAR(40) NOT NULL CHECK (tipo IN ('fatura_vencendo','fatura_vencida','lote_validade','estoque_minimo','pedido_pronto')),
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
  ]],
];

async function migrar() {
  for (const [nome, comandos] of MIGRACOES) {
    try {
      await db.withTransaction(async (client) => {
        for (const sql of comandos) await client.query(sql);
      });
    } catch (err) {
      console.error(`[migracao ${nome}] falhou:`, err.message);
    }
  }
}

module.exports = { migrar };
