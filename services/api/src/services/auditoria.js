async function audit(client, entidade, entidadeId, acao, usuario, detalhes) {
  await client.query(
    'INSERT INTO auditoria (entidade, entidade_id, acao, usuario_id, detalhes) VALUES ($1, $2, $3, $4, $5)',
    [entidade, String(entidadeId), acao, usuario?.id || null, detalhes ? JSON.stringify(detalhes) : null],
  );
}

module.exports = { audit };
