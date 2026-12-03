const express = require('express');
const db = require('../db');
const { ah, HttpError, toInt } = require('../http');
const { authenticate } = require('../auth');
const avisos = require('../services/avisos');

const router = express.Router();
router.use(authenticate);

const externo = (user) => ['cliente_b2b', 'produtor'].includes(user.perfil);

router.get('/', ah(async (req, res) => {
  const params = [req.user.id];
  const where = [avisos.escopo(req.user, params)];
  if (req.query.todos !== 'true') where.push('a.resolvido_em IS NULL');
  const titulo = externo(req.user) ? 'COALESCE(a.titulo_externo, a.titulo)' : 'a.titulo';
  const detalhe = externo(req.user) ? 'COALESCE(a.detalhe_externo, a.detalhe)' : 'a.detalhe';
  const { rows } = await db.query(`
    SELECT a.id, a.tipo, a.severidade, ${titulo} AS titulo, ${detalhe} AS detalhe, a.entidade, a.entidade_id, a.criado_em, a.resolvido_em,
      (l.aviso_id IS NOT NULL) AS lido
    FROM avisos a LEFT JOIN avisos_leituras l ON l.aviso_id = a.id AND l.usuario_id = $1
    WHERE ${where.join(' AND ')} AND a.criado_em >= CURRENT_DATE - 60
    ORDER BY (l.aviso_id IS NOT NULL), CASE a.severidade WHEN 'critico' THEN 0 WHEN 'atencao' THEN 1 ELSE 2 END, a.criado_em DESC
    LIMIT 100`, params);
  res.json(rows);
}));

router.get('/contagem', ah(async (req, res) => {
  const params = [req.user.id];
  const { rows } = await db.query(`
    SELECT COUNT(*) FILTER (WHERE l.aviso_id IS NULL)::INTEGER AS nao_lidos, COUNT(*)::INTEGER AS abertos
    FROM avisos a LEFT JOIN avisos_leituras l ON l.aviso_id = a.id AND l.usuario_id = $1
    WHERE ${avisos.escopo(req.user, params)} AND a.resolvido_em IS NULL`, params);
  res.json(rows[0]);
}));

router.post('/lidos', ah(async (req, res) => {
  const params = [req.user.id];
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map((v) => toInt(v)) : null;
  let filtro = '';
  if (ids) { params.push(ids); filtro = `AND a.id = ANY($${params.length}::int[])`; }
  const { rowCount } = await db.query(`
    INSERT INTO avisos_leituras (aviso_id, usuario_id)
    SELECT a.id, $1 FROM avisos a WHERE ${avisos.escopo(req.user, params)} AND a.resolvido_em IS NULL ${filtro}
    ON CONFLICT DO NOTHING`, params);
  res.json({ marcados: rowCount });
}));

router.post('/gerar', ah(async (req, res) => {
  if (req.user.perfil !== 'administrador') throw new HttpError(403, 'Somente o administrador gera avisos manualmente.');
  res.json(await avisos.gerarAvisos());
}));

router.get('/envios', ah(async (req, res) => {
  if (req.user.perfil !== 'administrador') throw new HttpError(403, 'A fila de envios é restrita ao administrador.');
  const { rows } = await db.query(`
    SELECT e.id, e.canal, e.destino, e.status, e.tentativas, e.erro, e.criado_em, e.enviado_em, a.tipo, COALESCE(a.titulo_externo, a.titulo) AS titulo
    FROM avisos_envios e JOIN avisos a ON a.id = e.aviso_id ORDER BY e.id DESC LIMIT 100`);
  res.json({ provedor_configurado: Boolean(process.env.AVISOS_WEBHOOK_URL), envios: rows });
}));

module.exports = router;
