const { Pool, types } = require('pg');

// DATE como 'YYYY-MM-DD' (sem conversão para meia-noite no fuso do processo) e contagens como número.
types.setTypeParser(1082, (v) => v);
types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://erp_user:erp_password@localhost:5432/encantos_da_serra',
});

pool.on('connect', (client) => {
  client.query("SET TIME ZONE 'America/Sao_Paulo'");
});

async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  query: (text, params) => pool.query(text, params),
  getClient: () => pool.connect(),
  withTransaction,
  pool,
};
