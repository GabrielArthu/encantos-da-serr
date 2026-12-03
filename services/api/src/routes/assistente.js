const express = require('express');
const { ah, HttpError } = require('../http');
const { PROFILES, authenticate, requirePermission } = require('../auth');
const { audit } = require('../services/auditoria');
const db = require('../db');

const router = express.Router();
const RAG_URL = process.env.RAG_SERVICE_URL || 'http://localhost:8001';
const RAG_TOKEN = process.env.RAG_INTERNAL_TOKEN || '';

async function chamarRag(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(RAG_URL + path, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Internal-Token': RAG_TOKEN },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(60000),
    });
  } catch {
    throw new HttpError(503, 'Assistente indisponível no momento.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(res.status >= 500 ? 502 : res.status, data.detail || 'Falha no assistente.');
  return data;
}

// Janela deslizante por usuário: o assistente consulta o banco a cada pergunta.
const LIMITE_POR_MINUTO = Number(process.env.ASSISTENTE_LIMITE_MINUTO || 20);
const janelas = new Map();
function limitarTaxa(req, res, next) {
  const agora = Date.now();
  const recentes = (janelas.get(req.user.id) || []).filter((t) => agora - t < 60000);
  if (recentes.length >= LIMITE_POR_MINUTO) {
    res.set('Retry-After', String(Math.ceil((60000 - (agora - recentes[0])) / 1000)));
    return next(new HttpError(429, 'Muitas perguntas em sequência. Aguarde um instante e tente de novo.'));
  }
  recentes.push(agora);
  janelas.set(req.user.id, recentes);
  next();
}

function corpoRag(req, pergunta) {
  return { question: pergunta, session_id: req.body.sessao_id || null, usuario_id: req.user.id, permissoes: PROFILES[req.user.perfil]?.permissoes || [] };
}

const metaAuditoria = (r) => ({ intents: r.intents, llm: r.llm_used, fontes: r.sources?.length || 0, guardrail: r.guardrail?.status, motivos: r.guardrail?.motivos });

router.use(authenticate, requirePermission('chat'));

router.get('/status', ah(async (req, res) => {
  res.json(await chamarRag('/health'));
}));

/** Revisão assistida do financeiro. Os achados são iguais para quem tem o mesmo perfil, então ficam em cache por 5 minutos. */
const INSIGHTS_TTL_MS = 5 * 60 * 1000;
const insightsCache = new Map();
router.get('/insights', requirePermission('financeiro:ver'), ah(async (req, res) => {
  const chave = req.user.perfil;
  const guardado = insightsCache.get(chave);
  if (guardado && req.query.atualizar !== 'true' && Date.now() - guardado.em < INSIGHTS_TTL_MS) return res.json({ ...guardado.dados, cache: true });
  const dados = await chamarRag('/api/rag/insights', { method: 'POST', body: { permissoes: PROFILES[req.user.perfil]?.permissoes || [] } });
  insightsCache.set(chave, { em: Date.now(), dados });
  await audit(db, 'assistente', 'insights', 'revisao_financeiro', req.user, { llm: dados.resumo?.llm, guardrail: dados.resumo?.guardrail?.status, achados: dados.achados?.map((a) => `${a.id}:${a.severidade}`) });
  res.json({ ...dados, cache: false });
}));

router.post('/chat', limitarTaxa, ah(async (req, res) => {
  const pergunta = String(req.body.pergunta || '').trim();
  if (pergunta.length < 2 || pergunta.length > 600) throw new HttpError(400, 'Pergunta deve ter entre 2 e 600 caracteres.');
  const resposta = await chamarRag('/api/rag/chat', {
    method: 'POST',
    body: corpoRag(req, pergunta),
  });
  await audit(db, 'assistente', resposta.session_id || '-', 'consulta', req.user, metaAuditoria(resposta));
  res.json(resposta);
}));

/** Repassa os eventos SSE do RAG (uma etapa por nó do grafo e a resposta final) e audita a consulta. */
router.post('/chat/stream', limitarTaxa, ah(async (req, res) => {
  const pergunta = String(req.body.pergunta || '').trim();
  if (pergunta.length < 2 || pergunta.length > 600) throw new HttpError(400, 'Pergunta deve ter entre 2 e 600 caracteres.');
  let upstream;
  try {
    upstream = await fetch(`${RAG_URL}/api/rag/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Token': RAG_TOKEN },
      body: JSON.stringify(corpoRag(req, pergunta)),
      signal: AbortSignal.timeout(90000),
    });
  } catch {
    throw new HttpError(503, 'Assistente indisponível no momento.');
  }
  if (!upstream.ok || !upstream.body) {
    const data = await upstream.json().catch(() => ({}));
    throw new HttpError(upstream.status >= 500 ? 502 : upstream.status, data.detail || 'Falha no assistente.');
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for await (const chunk of upstream.body) {
      res.write(chunk);
      buffer += decoder.decode(chunk, { stream: true });
    }
  } catch {
    res.write(`event: erro\ndata: ${JSON.stringify({ detail: 'Conexão com o assistente interrompida.' })}\n\n`);
  }
  res.end();
  const final = buffer.split('\n\n').find((b) => b.startsWith('event: final'));
  if (final) {
    const r = JSON.parse(final.slice(final.indexOf('data: ') + 6));
    await audit(db, 'assistente', r.session_id || '-', 'consulta', req.user, { ...metaAuditoria(r), stream: true }).catch(() => null);
  }
}));

module.exports = router;
