const express = require('express');
const db = require('../db');
const service = require('../services/pedidos');
const { ah, HttpError } = require('../http');

const router = express.Router();

// Dados institucionais da loja oficial (consulta de 03/11/2026, mesma fonte do legado).
const EMPRESA = {
  nome: 'Encantos da Serra',
  subtitulo: 'Empório delivery',
  site: 'https://encantosdaserra.lojavirtualnuvem.com.br/',
  telefone: '(31) 98302-9276',
  whatsapp: '(31) 98878-8769',
  whatsapp_url: 'https://wa.me/5531988788769',
  email: 'encantosdaserra2023@gmail.com',
  instagram: '@encantos.daserra',
  instagram_url: 'https://www.instagram.com/encantos.daserra/',
  posicionamento: 'Empório delivery com catálogo de 69 iguarias: queijos Canastra, doces artesanais, cachaças e carnes defumadas.',
  entrega: 'Entrega em todo o país via transportadora e Correios.',
  pagamentos: 'Cartão de crédito, Pix e parcelamento.',
  verificado_em: '2026-11-03',
};

// Limite simples por IP para o formulário aberto (sem login).
const JANELA_MS = 10 * 60 * 1000;
const MAX_ENVIOS = 10;
const envios = new Map();
function rateLimit(req, res, next) {
  const agora = Date.now();
  const lista = (envios.get(req.ip) || []).filter((t) => agora - t < JANELA_MS);
  if (lista.length >= MAX_ENVIOS) return next(new HttpError(429, 'Muitas solicitações. Tente novamente em alguns minutos.'));
  lista.push(agora);
  envios.set(req.ip, lista);
  next();
}

router.get('/empresa', (req, res) => res.json(EMPRESA));

/**
 * Formulário compartilhado pelo WhatsApp/Instagram: cria (ou reaproveita) o cliente pelo contato
 * e abre um pedido "novo" preservando o canal de origem.
 */
router.post('/pedidos', rateLimit, ah(async (req, res) => {
  const b = req.body;
  const nome = String(b.nome || '').trim();
  const telefone = String(b.telefone || '').trim() || null;
  const email = String(b.email || '').trim().toLowerCase() || null;
  if (!nome) throw new HttpError(400, 'Informe seu nome.');
  if (!telefone && !email) throw new HttpError(400, 'Informe telefone ou e-mail para contato.');
  if (!Array.isArray(b.itens) || !b.itens.length) throw new HttpError(400, 'Selecione ao menos um produto.');

  const result = await db.withTransaction(async (client) => {
    const canal = (await client.query('SELECT id FROM canais WHERE id = $1 AND ativo', [b.canal_id || 3])).rows[0];
    if (!canal) throw new HttpError(400, 'Canal de origem inválido.');
    let cliente = (await client.query(
      'SELECT * FROM clientes WHERE ($1::text IS NOT NULL AND telefone = $1) OR ($2::text IS NOT NULL AND lower(email) = $2) ORDER BY id LIMIT 1',
      [telefone, email],
    )).rows[0];
    if (!cliente) {
      const b2b = b.tipo === 'B2B';
      cliente = (await client.query(
        'INSERT INTO clientes (tipo, nome, telefone, email, canal_origem_id, tabela_comercial_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
        [b2b ? 'B2B' : 'B2C', nome, telefone, email, canal.id, b2b ? 2 : 1],
      )).rows[0];
    }
    const personalizado = String(b.personalizacao || '').trim();
    // Fiado nunca é concedido pelo formulário: o pedido entra à vista e o pedido de prazo fica para a análise de crédito.
    const observacoes = [b.meio_pagamento === 'prazo' ? 'Cliente solicita pagamento a prazo (sujeito à aprovação de crédito).' : null, b.observacoes]
      .filter(Boolean).join('\n') || null;
    const { id } = await service.criarPedido(client, {
      cliente_id: cliente.id,
      canal_id: canal.id,
      tipo: personalizado ? 'personalizado' : 'padrao',
      personalizado: personalizado ? { descricao: personalizado, ocasiao: b.ocasiao, texto_cartao: b.texto_cartao } : null,
      condicao_pagamento: 'avista',
      meio_pagamento_previsto: ['pix', 'cartao', 'dinheiro'].includes(b.meio_pagamento) ? b.meio_pagamento : 'pix',
      entrega_prevista_em: b.entrega_desejada_em || null,
      itens: b.itens.map((i) => ({ produto_id: i.produto_id, quantidade: i.quantidade })),
      observacoes,
      chave_idempotencia: b.chave_idempotencia,
      origem: 'formulario',
      comentario: 'Solicitação recebida pelo formulário público',
    }, null);
    return (await client.query('SELECT numero, total_centavos, entrega_prevista_em FROM pedidos WHERE id = $1', [id])).rows[0];
  });
  res.status(201).json({ protocolo: result.numero, total_estimado_centavos: result.total_centavos, entrega_prevista_em: result.entrega_prevista_em, mensagem: 'Recebemos sua solicitação! A equipe confirmará valores, frete e pagamento pelo seu contato.' });
}));

module.exports = { router, EMPRESA };
