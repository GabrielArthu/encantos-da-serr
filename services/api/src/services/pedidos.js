const crypto = require('node:crypto');
const rules = require('../businessRules');
const { HttpError } = require('../http');
const { audit } = require('./auditoria');
const eventos = require('./lojaEventos');

// Passos automáticos da loja (aceite da cotação, pagamento confirmado) entram no histórico sem usuário.
const SISTEMA = { id: null, perfil: 'administrador', nome: 'Sistema' };

async function today(client) {
  const { rows } = await client.query('SELECT CURRENT_DATE::text AS hoje');
  return rows[0].hoje;
}

async function lockPedido(client, id) {
  const { rows } = await client.query('SELECT * FROM pedidos WHERE id = $1 FOR UPDATE', [id]);
  if (!rows[0]) throw new HttpError(404, 'Pedido não encontrado.');
  return rows[0];
}

async function loadItens(client, pedidoId) {
  const { rows } = await client.query('SELECT * FROM itens_pedido WHERE pedido_id = $1 ORDER BY id', [pedidoId]);
  return rows;
}

async function financeiroDoPedido(client, pedidoId) {
  const { rows } = await client.query('SELECT * FROM vw_contas_receber_saldos WHERE pedido_id = $1', [pedidoId]);
  return rows[0] || null;
}

async function saldoAbertoCliente(client, clienteId) {
  const { rows } = await client.query('SELECT COALESCE(SUM(saldo_centavos), 0)::INTEGER AS saldo FROM vw_contas_receber_saldos WHERE cliente_id = $1', [clienteId]);
  return rows[0].saldo;
}

async function orcamentoAprovado(client, pedidoId) {
  const { rows } = await client.query(`
    SELECT o.* FROM orcamentos_personalizados o
    JOIN personalizados p ON p.id = o.personalizado_id
    WHERE p.pedido_id = $1 AND o.status = 'aprovado'
    ORDER BY o.revisao DESC LIMIT 1`, [pedidoId]);
  return rows[0] || null;
}

async function registrarHistorico(client, pedidoId, anterior, novo, usuario, comentario) {
  await client.query(
    'INSERT INTO historico_pedidos (pedido_id, status_anterior, status_novo, usuario_id, comentario) VALUES ($1, $2, $3, $4, $5)',
    [pedidoId, anterior, novo, usuario?.id || null, comentario || null],
  );
}

async function recalcularTotal(client, pedido) {
  const itens = await loadItens(client, pedido.id);
  const total = rules.orderTotal({ ...pedido, itens });
  await client.query('UPDATE pedidos SET total_centavos = $1 WHERE id = $2', [total, pedido.id]);
  return total;
}

// ---------------------------------------------------------------------------
// Criação
// ---------------------------------------------------------------------------
/** Preço unitário pela tabela comercial do cliente (faixa por quantidade) ou varejo. */
async function precificarItens(client, cliente, itensEntrada) {
  const itens = [];
  for (const item of itensEntrada) {
    const qtd = Math.round(Number(item.quantidade_milesimos ?? Number(item.quantidade) * 1000));
    if (!Number.isInteger(qtd) || qtd <= 0) throw new HttpError(400, 'Quantidade inválida em um dos itens.');
    const prodRes = await client.query('SELECT * FROM produtos WHERE id = $1 AND ativo = TRUE', [item.produto_id]);
    const produto = prodRes.rows[0];
    if (!produto) throw new HttpError(422, `Produto ${item.produto_id} não encontrado ou inativo.`);
    const faixas = cliente.tabela_comercial_id
      ? (await client.query('SELECT * FROM precos_comerciais WHERE tabela_id = $1 AND produto_id = $2', [cliente.tabela_comercial_id, produto.id])).rows
      : [];
    const preco = rules.resolveUnitPrice(produto.preco_varejo_centavos, faixas, qtd);
    itens.push({ produto, qtd, preco, subtotal: rules.itemSubtotal(qtd, preco), observacoes: item.observacoes || null });
  }
  return itens;
}

/** Prévia do carrinho: preços da tabela do cliente, total e análise de crédito, sem gravar nada. */
async function simularPedido(client, dados) {
  const cliRes = await client.query(`
    SELECT c.*, t.nome AS tabela_nome,
      (SELECT COALESCE(SUM(saldo_centavos), 0) FROM vw_contas_receber_saldos s WHERE s.cliente_id = c.id)::INTEGER AS saldo_aberto_centavos
    FROM clientes c LEFT JOIN tabelas_comerciais t ON t.id = c.tabela_comercial_id
    WHERE c.id = $1 AND c.ativo = TRUE`, [dados.cliente_id]);
  const cliente = cliRes.rows[0];
  if (!cliente) throw new HttpError(422, 'Cliente não encontrado ou inativo.');
  const itens = await precificarItens(client, cliente, Array.isArray(dados.itens) ? dados.itens : []);
  const subtotal = itens.reduce((n, i) => n + i.subtotal, 0);
  const valores = { frete_centavos: Number(dados.frete_centavos || 0), desconto_centavos: Number(dados.desconto_centavos || 0) };
  const erroValores = rules.validateOrderAmounts(valores, subtotal);
  if (erroValores) throw new HttpError(422, erroValores);
  const total = rules.orderTotal({ itens: itens.map((i) => ({ subtotal_centavos: i.subtotal })), ...valores });
  const limite = Number(cliente.limite_credito_centavos || 0);
  const disponivel = cliente.fiado_autorizado ? Math.max(0, limite - cliente.saldo_aberto_centavos) : 0;
  let credito = null;
  if (dados.condicao_pagamento === 'prazo') {
    credito = rules.evaluateCredit({ cliente, totalCentavos: total, saldoAbertoCentavos: cliente.saldo_aberto_centavos, vencimentoEm: dados.vencimento_em || null, hojeISO: await today(client) });
  }
  return {
    cliente: { id: cliente.id, nome: cliente.nome, tipo: cliente.tipo, tabela_nome: cliente.tabela_nome, fiado_autorizado: cliente.fiado_autorizado, limite_credito_centavos: limite, saldo_aberto_centavos: cliente.saldo_aberto_centavos, credito_disponivel_centavos: disponivel },
    itens: itens.map((i) => ({ produto_id: i.produto.id, quantidade_milesimos: i.qtd, preco_unitario_centavos: i.preco, preco_varejo_centavos: i.produto.preco_varejo_centavos, subtotal_centavos: i.subtotal })),
    subtotal_centavos: subtotal,
    total_centavos: total,
    credito,
  };
}

async function criarPedido(client, dados, usuario) {
  const chave = dados.chave_idempotencia || crypto.randomUUID();
  const existente = await client.query('SELECT id FROM pedidos WHERE chave_idempotencia = $1', [chave]);
  if (existente.rows[0]) return { id: existente.rows[0].id, reaproveitado: true };

  if (!Array.isArray(dados.itens) || dados.itens.length === 0) throw new HttpError(400, 'Informe ao menos um item no pedido.');
  const tipo = dados.tipo === 'personalizado' ? 'personalizado' : 'padrao';
  if (tipo === 'personalizado' && !String(dados.personalizado?.descricao || '').trim()) {
    throw new HttpError(400, 'Descreva a personalização (cesta, kit, cartão...).');
  }
  const condicao = dados.condicao_pagamento === 'prazo' ? 'prazo' : 'avista';
  if (condicao === 'prazo' && !dados.vencimento_em) throw new HttpError(400, 'Venda a prazo exige data de vencimento.');

  const cliRes = await client.query('SELECT * FROM clientes WHERE id = $1 AND ativo = TRUE', [dados.cliente_id]);
  const cliente = cliRes.rows[0];
  if (!cliente) throw new HttpError(422, 'Cliente não encontrado ou inativo.');

  const enderecoRes = await client.query('SELECT * FROM enderecos_clientes WHERE cliente_id = $1 ORDER BY principal DESC, id LIMIT 1', [cliente.id]);
  const tabelaRes = cliente.tabela_comercial_id
    ? await client.query('SELECT nome FROM tabelas_comerciais WHERE id = $1', [cliente.tabela_comercial_id])
    : { rows: [] };

  const itens = await precificarItens(client, cliente, dados.itens);

  const frete = Number(dados.frete_centavos || 0);
  const desconto = Number(dados.desconto_centavos || 0);
  const erroValores = rules.validateOrderAmounts({ frete_centavos: frete, desconto_centavos: desconto }, itens.reduce((n, i) => n + i.subtotal, 0));
  if (erroValores) throw new HttpError(422, erroValores);
  const total = rules.orderTotal({ itens: itens.map((i) => ({ subtotal_centavos: i.subtotal })), frete_centavos: frete, desconto_centavos: desconto });
  // Pedido da loja nasce sem frete: a equipe cota e o prazo de resposta conta em horas de atendimento.
  const origem = ['loja', 'formulario'].includes(dados.origem) ? dados.origem : 'interno';

  const { rows } = await client.query(`
    INSERT INTO pedidos (numero, chave_idempotencia, cliente_id, canal_id, tipo, status, entrega_prevista_em,
      condicao_pagamento, vencimento_em, responsavel_id, endereco_entrega_snapshot, tabela_nome_snapshot,
      frete_centavos, desconto_centavos, total_centavos, meio_pagamento_previsto, observacoes, pedido_origem_id,
      origem, frete_pendente, cotacao_prazo_em, maioridade_declarada_em)
    VALUES ('ES-' || nextval('seq_pedido_numero'), $1, $2, $3, $4, 'novo', COALESCE($5::date, CURRENT_DATE + 2),
      $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
    RETURNING *`, [
    chave, cliente.id, dados.canal_id || cliente.canal_origem_id, tipo, dados.entrega_prevista_em || null,
    condicao, condicao === 'prazo' ? dados.vencimento_em : null, usuario?.id || null,
    enderecoRes.rows[0] ? JSON.stringify(enderecoRes.rows[0]) : null, tabelaRes.rows[0]?.nome || null,
    frete, desconto, total, dados.meio_pagamento_previsto || null, dados.observacoes || null, dados.pedido_origem_id || null,
    origem, origem === 'loja', origem === 'loja' ? (dados.cotacao_prazo_em || null) : null, dados.maioridade_declarada ? new Date() : null,
  ]);
  const pedido = rows[0];

  for (const i of itens) {
    await client.query(`
      INSERT INTO itens_pedido (pedido_id, produto_id, nome_snapshot, unidade_snapshot, quantidade_milesimos, preco_unitario_centavos, subtotal_centavos, observacoes)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [pedido.id, i.produto.id, i.produto.nome, i.produto.unidade, i.qtd, i.preco, i.subtotal, i.observacoes]);
  }

  if (tipo === 'personalizado') {
    const p = dados.personalizado;
    await client.query(
      'INSERT INTO personalizados (pedido_id, descricao, ocasiao, instrucao_embalagem, texto_cartao, referencia_uri) VALUES ($1, $2, $3, $4, $5, $6)',
      [pedido.id, p.descricao, p.ocasiao || null, p.instrucao_embalagem || null, p.texto_cartao || null, p.referencia_uri || null],
    );
  }

  await registrarHistorico(client, pedido.id, null, 'novo', usuario, dados.comentario || 'Pedido criado');
  await audit(client, 'pedido', pedido.id, 'criar', usuario, { numero: pedido.numero, total_centavos: total });
  return { id: pedido.id, reaproveitado: false };
}

// ---------------------------------------------------------------------------
// Estoque: reserva FEFO (soft-lock), liberação e baixa idempotente
// ---------------------------------------------------------------------------
async function lotesDisponiveis(client, produtoId) {
  // Trava os lotes do produto antes de ler a disponibilidade para evitar dupla reserva concorrente.
  await client.query('SELECT id FROM lotes WHERE produto_id = $1 FOR UPDATE', [produtoId]);
  const { rows } = await client.query('SELECT * FROM vw_lotes_disponibilidade WHERE produto_id = $1', [produtoId]);
  return rows;
}

async function reservar(client, pedido) {
  const ja = await client.query(`
    SELECT 1 FROM alocacoes_lotes a JOIN itens_pedido i ON i.id = a.item_pedido_id
    WHERE i.pedido_id = $1 AND a.status IN ('reservada','baixada') LIMIT 1`, [pedido.id]);
  if (ja.rows[0]) return;

  const hoje = await today(client);
  const itens = await loadItens(client, pedido.id);
  const produtos = [...new Set(itens.map((i) => i.produto_id))].sort((a, b) => a - b);
  const lotesPorProduto = {};
  for (const pid of produtos) lotesPorProduto[pid] = await lotesDisponiveis(client, pid);

  for (const item of itens) {
    const lotes = lotesPorProduto[item.produto_id];
    const alocacoes = rules.planFefoAllocation(lotes, item.quantidade_milesimos, hoje, item.nome_snapshot);
    for (const a of alocacoes) {
      await client.query(`
        INSERT INTO alocacoes_lotes (item_pedido_id, lote_id, quantidade_milesimos, custo_unitario_snapshot_centavos, status)
        VALUES ($1, $2, $3, $4, 'reservada')`, [item.id, a.lote_id, a.quantidade_milesimos, a.custo_unitario_centavos]);
      const lote = lotes.find((l) => l.id === a.lote_id);
      lote.disponivel_milesimos -= a.quantidade_milesimos;
    }
  }
}

async function liberarReserva(client, pedidoId) {
  await client.query(`
    UPDATE alocacoes_lotes SET status = 'estornada'
    WHERE status = 'reservada' AND item_pedido_id IN (SELECT id FROM itens_pedido WHERE pedido_id = $1)`, [pedidoId]);
}

async function baixar(client, pedido, usuario) {
  await reservar(client, pedido);
  const { rows: alocacoes } = await client.query(`
    SELECT a.* FROM alocacoes_lotes a JOIN itens_pedido i ON i.id = a.item_pedido_id
    WHERE i.pedido_id = $1 AND a.status = 'reservada' ORDER BY a.id`, [pedido.id]);

  for (const a of alocacoes) {
    await client.query('UPDATE lotes SET saldo_milesimos = saldo_milesimos - $1 WHERE id = $2', [a.quantidade_milesimos, a.lote_id]);
    await client.query("UPDATE alocacoes_lotes SET status = 'baixada' WHERE id = $1", [a.id]);
    await client.query(`
      INSERT INTO movimentos_estoque (chave_idempotencia, lote_id, tipo, quantidade_milesimos, item_pedido_id, usuario_id)
      VALUES ($1, $2, 'venda', $3, $4, $5)`, [`venda-alocacao-${a.id}`, a.lote_id, a.quantidade_milesimos, a.item_pedido_id, usuario?.id || null]);
  }
}

// ---------------------------------------------------------------------------
// Financeiro do pedido
// ---------------------------------------------------------------------------
async function abrirContaReceber(client, pedido, usuario) {
  const existente = await client.query('SELECT id FROM contas_receber WHERE pedido_id = $1 AND cancelada_em IS NULL', [pedido.id]);
  if (existente.rows[0]) return;
  const total = await recalcularTotal(client, pedido);
  if (total <= 0) throw new HttpError(422, 'Pedido sem valor a cobrar.');

  if (pedido.condicao_pagamento === 'prazo') {
    const cliente = (await client.query('SELECT * FROM clientes WHERE id = $1 FOR UPDATE', [pedido.cliente_id])).rows[0];
    const credito = rules.evaluateCredit({
      cliente,
      totalCentavos: total,
      saldoAbertoCentavos: await saldoAbertoCliente(client, cliente.id),
      vencimentoEm: pedido.vencimento_em,
      hojeISO: await today(client),
    });
    if (!credito.aprovado) throw new HttpError(422, credito.motivo);
    await client.query('UPDATE pedidos SET aprovador_credito_id = $1 WHERE id = $2', [usuario?.id || null, pedido.id]);
  }

  await client.query(
    'INSERT INTO contas_receber (pedido_id, valor_centavos, vencimento_em) VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE))',
    [pedido.id, total, pedido.condicao_pagamento === 'prazo' ? pedido.vencimento_em : null],
  );
}

async function cancelarContaReceber(client, pedidoId, motivo) {
  const fin = await financeiroDoPedido(client, pedidoId);
  if (!fin) return;
  if (fin.recebido_centavos > 0) {
    throw new HttpError(422, 'Pedido com recebimentos registrados: estorne os pagamentos antes de cancelar.');
  }
  await client.query('UPDATE contas_receber SET cancelada_em = CURRENT_TIMESTAMP, motivo_cancelamento = $1 WHERE id = $2', [motivo, fin.id]);
}

// ---------------------------------------------------------------------------
// Máquina de estados
// ---------------------------------------------------------------------------
async function transicionar(client, pedidoId, para, usuario, { motivo, comentario } = {}) {
  const pedido = await lockPedido(client, pedidoId);
  const contexto = {
    motivo,
    orcamentoAprovado: pedido.tipo === 'personalizado' ? Boolean(await orcamentoAprovado(client, pedido.id)) : true,
    financeiro: await financeiroDoPedido(client, pedido.id),
    cotacaoAceita: pedido.origem === 'loja' && para === 'aguardando_pagamento'
      ? (await client.query("SELECT 1 FROM cotacoes_frete WHERE pedido_id = $1 AND status = 'aceita' LIMIT 1", [pedido.id])).rowCount > 0
      : true,
  };
  const erro = rules.validateTransition(pedido, para, usuario.perfil, contexto);
  if (erro) throw new HttpError(422, erro);

  if (para === 'aguardando_pagamento') await abrirContaReceber(client, pedido, usuario);
  if (para === 'separacao') await reservar(client, pedido);
  if (para === 'entregue') await baixar(client, pedido, usuario);
  if (para === 'cancelado') {
    await cancelarContaReceber(client, pedido.id, motivo);
    await liberarReserva(client, pedido.id);
  }

  await client.query(`
    UPDATE pedidos SET status = $1::varchar,
      concluido_em = CASE WHEN $1::varchar = 'entregue' THEN CURRENT_TIMESTAMP ELSE concluido_em END,
      cancelado_em = CASE WHEN $1::varchar = 'cancelado' THEN CURRENT_TIMESTAMP ELSE cancelado_em END,
      motivo_cancelamento = CASE WHEN $1::varchar = 'cancelado' THEN $2::text ELSE motivo_cancelamento END
    WHERE id = $3`, [para, motivo || null, pedido.id]);

  await registrarHistorico(client, pedido.id, pedido.status, para, usuario, comentario || motivo);
  await audit(client, 'pedido', pedido.id, `status:${para}`, usuario, { de: pedido.status, motivo });
  if (pedido.origem === 'loja') await eventos.aoMudarEtapa(client, pedido, para, { motivo, comentario });
}

// ---------------------------------------------------------------------------
// Personalizados: revisões de orçamento com evidência de aprovação
// ---------------------------------------------------------------------------
async function personalizadoDoPedido(client, pedidoId) {
  const { rows } = await client.query('SELECT * FROM personalizados WHERE pedido_id = $1', [pedidoId]);
  if (!rows[0]) throw new HttpError(422, 'Pedido não é personalizado.');
  return rows[0];
}

async function enviarOrcamento(client, pedidoId, { valor_centavos, detalhes, valido_ate }, usuario) {
  const pedido = await lockPedido(client, pedidoId);
  if (!['analise', 'orcamento'].includes(pedido.status)) throw new HttpError(422, 'Orçamento só pode ser enviado em análise ou orçamento.');
  const valor = Number(valor_centavos);
  if (!Number.isInteger(valor) || valor < 0) throw new HttpError(400, 'Valor do orçamento inválido.');
  if (!String(detalhes || '').trim()) throw new HttpError(400, 'Descreva o que o orçamento inclui.');
  const pers = await personalizadoDoPedido(client, pedido.id);

  await client.query("UPDATE orcamentos_personalizados SET status = 'substituido' WHERE personalizado_id = $1 AND status IN ('rascunho','enviado')", [pers.id]);
  const { rows } = await client.query(`
    INSERT INTO orcamentos_personalizados (personalizado_id, revisao, valor_centavos, detalhes, valido_ate, status)
    VALUES ($1, (SELECT COALESCE(MAX(revisao), 0) + 1 FROM orcamentos_personalizados WHERE personalizado_id = $1), $2, $3, COALESCE($4::date, CURRENT_DATE + 7), 'enviado')
    RETURNING *`, [pers.id, valor, detalhes, valido_ate || null]);

  if (pedido.status === 'analise') await transicionar(client, pedido.id, 'orcamento', usuario, { comentario: `Orçamento rev. ${rows[0].revisao} enviado` });
  await audit(client, 'orcamento', rows[0].id, 'enviar', usuario, { pedido_id: pedido.id, valor_centavos: valor });
  return rows[0];
}

async function decidirOrcamento(client, pedidoId, revisao, decisao, { evidencia }, usuario) {
  const pedido = await lockPedido(client, pedidoId);
  const pers = await personalizadoDoPedido(client, pedido.id);
  const { rows } = await client.query('SELECT * FROM orcamentos_personalizados WHERE personalizado_id = $1 AND revisao = $2 FOR UPDATE', [pers.id, revisao]);
  const orc = rows[0];
  if (!orc) throw new HttpError(404, 'Revisão de orçamento não encontrada.');
  if (orc.status !== 'enviado') throw new HttpError(422, `Revisão está "${orc.status}" e não pode mais ser decidida.`);

  if (decisao === 'aprovar') {
    if (!String(evidencia || '').trim()) throw new HttpError(400, 'Registre a evidência da aprovação do cliente (ex.: print do WhatsApp).');
    const hoje = await today(client);
    if (rules.daysBetween(hoje, orc.valido_ate) < 0) throw new HttpError(422, 'Orçamento expirado; envie uma nova revisão.');
    await client.query("UPDATE orcamentos_personalizados SET status = 'aprovado', aprovado_em = CURRENT_TIMESTAMP, evidencia_aprovacao = $1 WHERE id = $2", [evidencia, orc.id]);
    await client.query('UPDATE pedidos SET personalizacao_centavos = $1 WHERE id = $2', [orc.valor_centavos, pedido.id]);
    await recalcularTotal(client, { ...pedido, personalizacao_centavos: orc.valor_centavos });
  } else {
    await client.query("UPDATE orcamentos_personalizados SET status = 'recusado' WHERE id = $1", [orc.id]);
  }
  await registrarHistorico(client, pedido.id, pedido.status, pedido.status, usuario, `Orçamento rev. ${revisao} ${decisao === 'aprovar' ? 'aprovado' : 'recusado'}`);
  await audit(client, 'orcamento', orc.id, decisao, usuario, { pedido_id: pedido.id, evidencia });
}

// ---------------------------------------------------------------------------
// Recompra: novo pedido com preços atuais; não reaproveita baixa nem cobrança anteriores
// ---------------------------------------------------------------------------
async function recomprar(client, pedidoId, usuario, dados = {}) {
  const { rows } = await client.query('SELECT * FROM pedidos WHERE id = $1', [pedidoId]);
  const origem = rows[0];
  if (!origem) throw new HttpError(404, 'Pedido não encontrado.');
  const itens = await loadItens(client, origem.id);
  const condicao = dados.condicao_pagamento || origem.condicao_pagamento;
  let vencimento = dados.vencimento_em || null;
  if (condicao === 'prazo' && !vencimento) {
    // Mantém o prazo concedido no pedido original (política B2B: padrão de 15 dias).
    const prazoOriginal = origem.vencimento_em ? rules.daysBetween(rules.toISODate(origem.criado_em), origem.vencimento_em) : 0;
    const { rows: v } = await client.query('SELECT (CURRENT_DATE + $1::int)::text AS venc', [prazoOriginal > 0 ? prazoOriginal : 15]);
    vencimento = v[0].venc;
  }
  return criarPedido(client, {
    cliente_id: origem.cliente_id,
    canal_id: origem.canal_id,
    tipo: 'padrao',
    condicao_pagamento: condicao,
    vencimento_em: vencimento,
    entrega_prevista_em: dados.entrega_prevista_em || null,
    itens: itens.map((i) => ({ produto_id: i.produto_id, quantidade_milesimos: i.quantidade_milesimos })),
    observacoes: `Recompra de ${origem.numero}. Condições sujeitas a confirmação.`,
    pedido_origem_id: origem.id,
    chave_idempotencia: dados.chave_idempotencia,
    comentario: `Recompra de ${origem.numero}`,
  }, usuario);
}

// ---------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------
async function detalhar(client, pedidoId) {
  const { rows } = await client.query(`
    SELECT p.*, c.nome AS cliente_nome, c.tipo AS cliente_tipo, c.telefone AS cliente_telefone, c.email AS cliente_email,
      can.nome AS canal_nome, po.numero AS pedido_origem_numero
    FROM pedidos p
    JOIN clientes c ON c.id = p.cliente_id
    JOIN canais can ON can.id = p.canal_id
    LEFT JOIN pedidos po ON po.id = p.pedido_origem_id
    WHERE p.id = $1`, [pedidoId]);
  const pedido = rows[0];
  if (!pedido) throw new HttpError(404, 'Pedido não encontrado.');

  const [itens, historico, alocacoes, personalizado, financeiro] = await Promise.all([
    client.query(`
      SELECT i.*, pr.instrucao_embalagem, pr.refrigerado, pr.imagens->>0 AS imagem
      FROM itens_pedido i JOIN produtos pr ON pr.id = i.produto_id WHERE i.pedido_id = $1 ORDER BY i.id`, [pedidoId]),
    client.query(`
      SELECT h.*, u.nome AS usuario_nome FROM historico_pedidos h LEFT JOIN usuarios u ON u.id = h.usuario_id
      WHERE h.pedido_id = $1 ORDER BY h.alterado_em, h.id`, [pedidoId]),
    client.query(`
      SELECT a.*, l.codigo, l.validade_em, l.localizacao, i.produto_id, i.nome_snapshot
      FROM alocacoes_lotes a JOIN lotes l ON l.id = a.lote_id JOIN itens_pedido i ON i.id = a.item_pedido_id
      WHERE i.pedido_id = $1 ORDER BY a.id`, [pedidoId]),
    client.query('SELECT * FROM personalizados WHERE pedido_id = $1', [pedidoId]),
    client.query('SELECT * FROM vw_contas_receber_saldos WHERE pedido_id = $1', [pedidoId]),
  ]);

  let orcamentos = [];
  if (personalizado.rows[0]) {
    orcamentos = (await client.query('SELECT * FROM orcamentos_personalizados WHERE personalizado_id = $1 ORDER BY revisao', [personalizado.rows[0].id])).rows;
  }
  let pagamentos = [];
  if (financeiro.rows[0]) {
    pagamentos = (await client.query('SELECT * FROM pagamentos WHERE conta_receber_id = $1 ORDER BY recebido_em', [financeiro.rows[0].id])).rows;
  }
  let loja = null;
  if (pedido.origem === 'loja') {
    const [cotacoes, cobrancas, atendente] = await Promise.all([
      client.query('SELECT c.*, u.nome AS criado_por_nome FROM cotacoes_frete c LEFT JOIN usuarios u ON u.id = c.criado_por WHERE c.pedido_id = $1 ORDER BY c.revisao DESC', [pedidoId]),
      client.query('SELECT id, cotacao_id, provedor, order_nsu, valor_centavos, status, meio, parcelas, valor_pago_centavos, recibo_url, erro, criado_em, pago_em, (checkout_url IS NOT NULL) AS tem_link FROM cobrancas WHERE pedido_id = $1 ORDER BY id DESC', [pedidoId]),
      pedido.atendente_id ? client.query('SELECT nome FROM usuarios WHERE id = $1', [pedido.atendente_id]) : { rows: [] },
    ]);
    loja = { cotacoes: cotacoes.rows, cobrancas: cobrancas.rows, atendente_nome: atendente.rows[0]?.nome || null };
  }

  return {
    ...pedido,
    loja,
    pagamento_selo: rules.paymentBadge(pedido, financeiro.rows[0] || null),
    itens: itens.rows,
    historico: historico.rows,
    alocacoes: alocacoes.rows,
    personalizado: personalizado.rows[0] ? { ...personalizado.rows[0], orcamentos } : null,
    financeiro: financeiro.rows[0] ? { ...financeiro.rows[0], pagamentos } : null,
    proximas_etapas: rules.TRANSITIONS[pedido.status],
  };
}

module.exports = {
  SISTEMA,
  lockPedido,
  loadItens,
  financeiroDoPedido,
  registrarHistorico,
  recalcularTotal,
  today,
  simularPedido,
  criarPedido,
  transicionar,
  reservar,
  liberarReserva,
  baixar,
  enviarOrcamento,
  decidirOrcamento,
  recomprar,
  detalhar,
};
