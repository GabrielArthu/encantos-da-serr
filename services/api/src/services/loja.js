/**
 * Fluxo do pedido da loja: carrinho → cotação de frete pela equipe → aceite do cliente → cobrança → Kanban.
 * Em modo demonstração não há cobrança: o aceite aprova o pedido e ele segue direto para a separação.
 * O card é o mesmo pedido do ERP; aqui ficam as regras que só existem para a loja.
 */
const db = require('../db');
const rules = require('../businessRules');
const { HttpError } = require('../http');
const { audit } = require('./auditoria');
const pedidos = require('./pedidos');
const pagamentos = require('./pagamentos');
const eventos = require('./lojaEventos');

const { brl, quando } = eventos;
const LIMITES = { itens: 30, quantidade: 99, cotacoesAbertas: 3 };
const prazoHoras = () => Math.max(0.5, Number(process.env.COTACAO_PRAZO_HORAS) || 4);
const validadeHoras = () => Math.max(1, Number(process.env.COTACAO_VALIDADE_HORAS) || 48);
const prazoCotacao = (agora = new Date()) => rules.businessDeadline(agora, prazoHoras(), rules.businessHoursFromEnv());

function idade(nascimentoISO, hojeISO) {
  if (!nascimentoISO) return null;
  const [a, m, d] = String(nascimentoISO).slice(0, 10).split('-').map(Number);
  const [ha, hm, hd] = String(hojeISO).slice(0, 10).split('-').map(Number);
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
}

// ---------------------------------------------------------------------------
// Pedido enviado pelo cliente
// ---------------------------------------------------------------------------
async function criarPedido(client, user, dados) {
  const itens = Array.isArray(dados.itens) ? dados.itens : [];
  if (!itens.length) throw new HttpError(400, 'Seu carrinho está vazio.');
  if (itens.length > LIMITES.itens) throw new HttpError(422, `O pedido aceita até ${LIMITES.itens} produtos diferentes. Para quantidades maiores, fale com a equipe.`);
  const chave = String(dados.chave_idempotencia || '').trim();
  if (!/^[\w-]{8,64}$/.test(chave)) throw new HttpError(400, 'Identificador do envio inválido.');
  const chaveCompleta = `loja-${user.id}-${chave}`;
  const repetido = (await client.query('SELECT id FROM pedidos WHERE chave_idempotencia = $1', [chaveCompleta])).rows[0];
  if (repetido) return { id: repetido.id, reaproveitado: true };

  const cliente = (await client.query('SELECT * FROM clientes WHERE id = $1 AND ativo FOR UPDATE', [user.cliente_id])).rows[0];
  if (!cliente) throw new HttpError(401, 'Conta não encontrada.');
  const endereco = (await client.query('SELECT 1 FROM enderecos_clientes WHERE cliente_id = $1 AND principal', [cliente.id])).rows[0];
  if (!endereco) throw new HttpError(422, 'Cadastre o endereço de entrega antes de enviar o pedido.');
  const abertos = (await client.query("SELECT COUNT(*)::INTEGER AS n FROM pedidos WHERE cliente_id = $1 AND origem = 'loja' AND frete_pendente AND status NOT IN ('entregue','cancelado')", [cliente.id])).rows[0].n;
  if (abertos >= LIMITES.cotacoesAbertas) throw new HttpError(422, `Você já tem ${abertos} pedidos aguardando o cálculo do frete. Aguarde a resposta da equipe antes de enviar outro.`);

  const ids = [...new Set(itens.map((i) => Number(i.produto_id)))];
  if (ids.some((id) => !Number.isInteger(id))) throw new HttpError(400, 'Produto inválido no carrinho.');
  if (ids.length !== itens.length) throw new HttpError(400, 'O mesmo produto aparece duas vezes no carrinho.');
  const produtos = (await client.query('SELECT id, nome, unidade, maior_idade FROM produtos WHERE id = ANY($1::int[]) AND ativo', [ids])).rows;
  const porId = new Map(produtos.map((p) => [p.id, p]));
  const linhas = itens.map((i) => {
    const p = porId.get(Number(i.produto_id));
    if (!p) throw new HttpError(422, 'Um produto do carrinho não está mais à venda. Atualize o carrinho.');
    const q = Number(i.quantidade);
    if (!(q > 0) || q > LIMITES.quantidade) throw new HttpError(422, `Quantidade inválida para ${p.nome} (de 1 a ${LIMITES.quantidade}).`);
    if (p.unidade !== 'kg' && !Number.isInteger(q)) throw new HttpError(422, `${p.nome} é vendido por unidade inteira.`);
    return { produto_id: p.id, quantidade_milesimos: Math.round(q * 1000) };
  });

  const alcool = produtos.some((p) => p.maior_idade);
  if (alcool) {
    const anos = idade(cliente.nascimento_em, await pedidos.today(client));
    if (anos === null || anos < 18 || dados.maioridade !== true) {
      throw new HttpError(422, 'Bebidas alcoólicas são vendidas apenas para maiores de 18 anos, com a declaração de maioridade marcada.');
    }
  }

  const personalizacao = String(dados.personalizacao || '').trim();
  if (personalizacao.length > 1000) throw new HttpError(400, 'A descrição da personalização passa de 1.000 caracteres.');
  const recado = String(dados.recado || '').trim();
  const canal = (await client.query("SELECT id FROM canais WHERE nome = 'Loja Online'")).rows[0];
  const prazo = prazoCotacao();

  const criado = await pedidos.criarPedido(client, {
    cliente_id: cliente.id,
    canal_id: canal?.id || cliente.canal_origem_id,
    tipo: personalizacao ? 'personalizado' : 'padrao',
    personalizado: personalizacao ? { descricao: personalizacao, ocasiao: String(dados.ocasiao || '').trim().slice(0, 100) || null, texto_cartao: String(dados.texto_cartao || '').trim().slice(0, 300) || null } : undefined,
    itens: linhas,
    origem: 'loja',
    cotacao_prazo_em: prazo,
    maioridade_declarada: alcool,
    observacoes: recado ? eventos.limparTexto(recado).slice(0, 500) : null,
    chave_idempotencia: chaveCompleta,
    comentario: 'Pedido enviado pela loja',
  }, null);
  await client.query('UPDATE pedidos SET cliente_leu_em = CURRENT_TIMESTAMP WHERE id = $1', [criado.id]);
  if (recado) await eventos.mensagem(client, criado.id, { autor_tipo: 'cliente', autor_id: user.id, texto: recado });
  await eventos.sistema(client, criado.id, `Pedido recebido. A equipe vai calcular o frete${personalizacao ? ' e o valor da personalização' : ''} e responder até ${quando(prazo)}. Você acompanha tudo por aqui.`);
  await audit(client, 'pedido', criado.id, 'loja:enviar', user, { itens: linhas.length, personalizado: Boolean(personalizacao) });
  return criado;
}

// ---------------------------------------------------------------------------
// Cotação de frete (exclusiva da equipe)
// ---------------------------------------------------------------------------
async function subtotalItens(client, pedidoId) {
  return (await client.query('SELECT COALESCE(SUM(subtotal_centavos), 0)::INTEGER AS v FROM itens_pedido WHERE pedido_id = $1', [pedidoId])).rows[0].v;
}

function lerCotacao(b, pedido, subtotal) {
  const valores = {
    frete_centavos: Number(b.frete_centavos ?? NaN),
    adicional_centavos: Number(b.adicional_centavos || 0),
    desconto_centavos: Number(b.desconto_centavos || 0),
  };
  const erro = rules.validateOrderAmounts(valores, subtotal);
  if (erro) throw new HttpError(422, erro);
  if (valores.adicional_centavos > 0 && pedido.tipo !== 'personalizado') throw new HttpError(422, 'Adicional de personalização só vale para pedido personalizado.');
  const modalidade = String(b.modalidade || '').trim();
  if (modalidade.length < 2 || modalidade.length > 80) throw new HttpError(400, 'Informe a modalidade de entrega (ex.: Correios Sedex, transportadora, retirada).');
  const prazoDias = b.prazo_entrega_dias === '' || b.prazo_entrega_dias == null ? null : Number(b.prazo_entrega_dias);
  if (prazoDias !== null && (!Number.isInteger(prazoDias) || prazoDias < 0 || prazoDias > 90)) throw new HttpError(400, 'Prazo de entrega inválido (0 a 90 dias).');
  const horas = b.validade_horas == null || b.validade_horas === '' ? validadeHoras() : Number(b.validade_horas);
  if (!(horas >= 1 && horas <= 24 * 15)) throw new HttpError(400, 'Validade da cotação inválida (de 1 hora a 15 dias).');
  const total = subtotal + valores.frete_centavos + valores.adicional_centavos - valores.desconto_centavos;
  if (total < 100) throw new HttpError(422, 'O total do pedido precisa ser de pelo menos R$ 1,00.');
  const observacao = String(b.observacao || '').trim();
  if (observacao.length > 1000) throw new HttpError(400, 'Observação muito longa (até 1.000 caracteres).');
  return { ...valores, modalidade, prazoDias, horas, total, observacao: observacao || null };
}

async function publicarCotacao(client, pedidoId, corpo, usuario) {
  const pedido = await pedidos.lockPedido(client, pedidoId);
  if (pedido.origem !== 'loja') throw new HttpError(422, 'Cotação de frete vale para pedidos feitos pela loja. Nos demais, informe o frete no próprio pedido.');
  if (!['novo', 'analise', 'orcamento', 'aguardando_pagamento'].includes(pedido.status)) throw new HttpError(422, 'Este pedido já passou da fase de cotação.');
  const fin = await pedidos.financeiroDoPedido(client, pedido.id);
  if (fin && fin.recebido_centavos > 0) throw new HttpError(422, 'O pedido já tem pagamento registrado: a cotação não pode mais mudar.');
  const c = lerCotacao(corpo, pedido, await subtotalItens(client, pedido.id));

  await client.query("UPDATE cotacoes_frete SET status = 'substituida', decidido_em = CURRENT_TIMESTAMP WHERE pedido_id = $1 AND status IN ('publicada','aceita')", [pedido.id]);
  // Não existe cancelamento de link na InfinitePay: a cobrança antiga fica marcada e um pagamento nela vai para conciliação.
  await client.query("UPDATE cobrancas SET status = 'cancelada' WHERE pedido_id = $1 AND status = 'criada'", [pedido.id]);
  const { rows } = await client.query(`
    INSERT INTO cotacoes_frete (pedido_id, revisao, frete_centavos, adicional_centavos, desconto_centavos, total_centavos, modalidade, prazo_entrega_dias, observacao, valida_ate, criado_por)
    VALUES ($1, (SELECT COALESCE(MAX(revisao), 0) + 1 FROM cotacoes_frete WHERE pedido_id = $1), $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP + ($9 || ' hours')::interval, $10)
    RETURNING *`, [pedido.id, c.frete_centavos, c.adicional_centavos, c.desconto_centavos, c.total, c.modalidade, c.prazoDias, c.observacao, String(c.horas), usuario.id]);
  const cot = rows[0];
  await client.query('UPDATE pedidos SET frete_pendente = FALSE, cotacao_prazo_em = NULL, atendente_id = COALESCE(atendente_id, $2), equipe_leu_em = CURRENT_TIMESTAMP WHERE id = $1', [pedido.id, usuario.id]);
  if (pedido.status === 'novo') await pedidos.transicionar(client, pedido.id, 'analise', usuario, { comentario: `Cotação de frete rev. ${cot.revisao} enviada ao cliente` });

  const partes = [`Frete: ${brl(cot.frete_centavos)} (${cot.modalidade}${cot.prazo_entrega_dias != null ? `, entrega em até ${cot.prazo_entrega_dias} dia(s) após o envio` : ''})`];
  if (cot.adicional_centavos) partes.push(`personalização: ${brl(cot.adicional_centavos)}`);
  if (cot.desconto_centavos) partes.push(`desconto: ${brl(cot.desconto_centavos)}`);
  await eventos.sistema(client, pedido.id, `${cot.revisao > 1 ? 'Nova cotação' : 'Cotação'} pronta. ${partes.join('; ')}. Total do pedido: ${brl(cot.total_centavos)}. Válida até ${quando(cot.valida_ate)}.${cot.observacao ? ` ${cot.observacao}` : ''}`);
  await eventos.resolverAvisos(client, pedido.id, ['cotacao_pronta', 'cotacao_atrasada']);
  await eventos.notificarCliente(client, pedido, {
    tipo: 'cotacao_pronta', chave: `cotacao_pronta:${pedido.id}:${cot.revisao}`, whatsapp: true,
    titulo: `Cotação do pedido ${pedido.numero} enviada ao cliente`, detalhe: `Rev. ${cot.revisao}: total de ${brl(cot.total_centavos)}, válida até ${quando(cot.valida_ate)}.`,
    tituloExterno: `O frete do seu pedido ${pedido.numero} foi calculado`,
    detalheExterno: `Olá, {nome}! O frete do pedido ${pedido.numero} foi calculado: total de ${brl(cot.total_centavos)}. Confira e confirme até ${quando(cot.valida_ate)} em ${eventos.LOJA_URL()}`,
  });
  await audit(client, 'cotacao_frete', cot.id, 'publicar', usuario, { pedido_id: pedido.id, revisao: cot.revisao, frete_centavos: cot.frete_centavos, total_centavos: cot.total_centavos });
  return cot;
}

/** Aceite pelo cliente: grava os valores no pedido, abre a conta a receber e cria a cobrança (ou aprova na hora, em demonstração). */
async function aceitarCotacao(client, pedidoId, revisao, user) {
  const pedido = await pedidos.lockPedido(client, pedidoId);
  const cot = (await client.query('SELECT *, (valida_ate < CURRENT_TIMESTAMP) AS vencida FROM cotacoes_frete WHERE pedido_id = $1 AND revisao = $2 FOR UPDATE', [pedido.id, revisao])).rows[0];
  if (!cot) throw new HttpError(404, 'Cotação não encontrada.');
  if (cot.status === 'aceita') return { ok: true, repetido: true };
  if (cot.status !== 'publicada') return { ok: false, motivo: 'Esta cotação foi substituída. Confira a mais recente.' };
  if (cot.vencida) {
    await expirar(client, pedido, cot);
    return { ok: false, motivo: 'A cotação expirou. Peça uma nova para continuar.' };
  }
  if (!['novo', 'analise', 'orcamento', 'aguardando_pagamento'].includes(pedido.status)) throw new HttpError(422, 'Este pedido não aceita mais cotação.');
  const fin = await pedidos.financeiroDoPedido(client, pedido.id);
  if (fin && fin.recebido_centavos > 0) throw new HttpError(422, 'O pedido já tem pagamento registrado.');

  await client.query("UPDATE cotacoes_frete SET status = 'aceita', decidido_em = CURRENT_TIMESTAMP WHERE id = $1", [cot.id]);
  await client.query(`
    UPDATE pedidos SET frete_centavos = $2, desconto_centavos = $3, personalizacao_centavos = $4, frete_pendente = FALSE, cotacao_prazo_em = NULL,
      entrega_prevista_em = CASE WHEN $5::int IS NULL THEN entrega_prevista_em ELSE CURRENT_DATE + 2 + $5::int END
    WHERE id = $1`, [pedido.id, cot.frete_centavos, cot.desconto_centavos, cot.adicional_centavos, cot.prazo_entrega_dias]);

  if (pedido.tipo === 'personalizado') {
    // O aceite na loja é a evidência de aprovação do orçamento do personalizado.
    const pers = (await client.query('SELECT id FROM personalizados WHERE pedido_id = $1', [pedido.id])).rows[0];
    await client.query("UPDATE orcamentos_personalizados SET status = 'substituido' WHERE personalizado_id = $1 AND status IN ('rascunho','enviado','aprovado')", [pers.id]);
    await client.query(`
      INSERT INTO orcamentos_personalizados (personalizado_id, revisao, valor_centavos, detalhes, valido_ate, status, aprovado_em, evidencia_aprovacao)
      VALUES ($1, (SELECT COALESCE(MAX(revisao), 0) + 1 FROM orcamentos_personalizados WHERE personalizado_id = $1), $2, $3, CURRENT_DATE + 7, 'aprovado', CURRENT_TIMESTAMP, $4)`,
    [pers.id, cot.adicional_centavos, cot.observacao || 'Personalização cotada junto com o frete.', `Aceito pelo cliente na loja (cotação rev. ${cot.revisao}).`]);
  }

  const comentario = `Cotação rev. ${cot.revisao} aceita pelo cliente na loja`;
  if (pedido.status === 'novo') await pedidos.transicionar(client, pedido.id, 'analise', pedidos.SISTEMA, { comentario });
  if (pedido.status === 'aguardando_pagamento') {
    // Nova cotação depois do primeiro aceite: a conta aberta passa a valer o novo total.
    const total = await pedidos.recalcularTotal(client, { ...pedido, frete_centavos: cot.frete_centavos, desconto_centavos: cot.desconto_centavos, personalizacao_centavos: cot.adicional_centavos });
    await client.query('UPDATE contas_receber SET valor_centavos = $2 WHERE pedido_id = $1 AND cancelada_em IS NULL', [pedido.id, total]);
    await pedidos.registrarHistorico(client, pedido.id, pedido.status, pedido.status, null, comentario);
  } else {
    await pedidos.transicionar(client, pedido.id, 'aguardando_pagamento', pedidos.SISTEMA, { comentario });
  }

  const conta = await pedidos.financeiroDoPedido(client, pedido.id);
  if (conta.valor_centavos !== cot.total_centavos) throw new HttpError(409, 'O total do pedido mudou depois da cotação. Peça uma nova cotação.');
  await client.query("UPDATE cobrancas SET status = 'cancelada' WHERE pedido_id = $1 AND status = 'criada'", [pedido.id]);
  const provedor = pagamentos.modo();
  await eventos.resolverAvisos(client, pedido.id, ['cotacao_pronta']);
  if (provedor === 'demonstracao') {
    await eventos.sistema(client, pedido.id, `Cotação aceita. Total: ${brl(cot.total_centavos)}.`);
    await audit(client, 'cotacao_frete', cot.id, 'aceitar', user, { pedido_id: pedido.id, revisao: cot.revisao, cobranca: null });
    const aprovacao = await pagamentos.aprovarSemCobranca(client, pedido.id, `aprovacao-demo-${pedido.id}-r${cot.revisao}`);
    return { ok: true, cobranca_id: null, aprovado: true, ...aprovacao };
  }
  const cobranca = (await client.query(`
    INSERT INTO cobrancas (pedido_id, cotacao_id, provedor, order_nsu, valor_centavos) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
  [pedido.id, cot.id, provedor, `${pedido.numero}-r${cot.revisao}`, cot.total_centavos])).rows[0];

  await eventos.sistema(client, pedido.id, provedor === 'infinitepay'
    ? `Cotação aceita. Total: ${brl(cot.total_centavos)}. O pagamento é feito por Pix ou cartão na página segura da InfinitePay.`
    : `Cotação aceita. Total: ${brl(cot.total_centavos)}. A equipe vai enviar os dados para pagamento por aqui.`);
  await audit(client, 'cotacao_frete', cot.id, 'aceitar', user, { pedido_id: pedido.id, revisao: cot.revisao, cobranca: cobranca.order_nsu });
  return { ok: true, cobranca_id: cobranca.id };
}

async function expirar(client, pedido, cot) {
  await client.query("UPDATE cotacoes_frete SET status = 'expirada', decidido_em = CURRENT_TIMESTAMP WHERE id = $1 AND status = 'publicada'", [cot.id]);
  await eventos.resolverAvisos(client, pedido.id, ['cotacao_pronta']);
  await eventos.sistema(client, pedido.id, `A cotação rev. ${cot.revisao} expirou sem confirmação. Se ainda quiser o pedido, peça uma nova cotação.`);
}

/** O cliente não aceita a cotação (endereço mudou, quer outra modalidade…): a fila da equipe ganha um novo prazo. */
async function pedirNovaCotacao(client, pedidoId, motivo, user) {
  const pedido = await pedidos.lockPedido(client, pedidoId);
  if (!['novo', 'analise', 'orcamento'].includes(pedido.status)) throw new HttpError(422, 'Depois do aceite, combine a mudança com a equipe pela conversa do pedido.');
  if (pedido.frete_pendente) throw new HttpError(422, 'A equipe já está calculando o frete deste pedido.');
  const texto = eventos.limparTexto(motivo);
  await client.query("UPDATE cotacoes_frete SET status = 'recusada', decidido_em = CURRENT_TIMESTAMP WHERE pedido_id = $1 AND status = 'publicada'", [pedido.id]);
  const prazo = prazoCotacao();
  await client.query('UPDATE pedidos SET frete_pendente = TRUE, cotacao_prazo_em = $2 WHERE id = $1', [pedido.id, prazo]);
  await eventos.resolverAvisos(client, pedido.id, ['cotacao_pronta']);
  await eventos.mensagem(client, pedido.id, { autor_tipo: 'cliente', autor_id: user.id, texto: `Pedi uma nova cotação: ${texto}` });
  await eventos.sistema(client, pedido.id, `Pedido de nova cotação recebido. Resposta até ${quando(prazo)}.`);
  await audit(client, 'pedido', pedido.id, 'loja:nova_cotacao', user, { motivo: texto.slice(0, 200) });
}

/** Sem pagamento, o cliente cancela sozinho; com pagamento, o pedido de cancelamento vai para a equipe decidir o estorno. */
async function cancelarPeloCliente(client, pedidoId, motivo, user) {
  const pedido = await pedidos.lockPedido(client, pedidoId);
  const texto = eventos.limparTexto(motivo);
  if (['entregue', 'cancelado', 'transito'].includes(pedido.status)) throw new HttpError(422, 'Este pedido não pode mais ser cancelado por aqui. Fale com a equipe na conversa do pedido.');
  const fin = await pedidos.financeiroDoPedido(client, pedido.id);
  const pago = fin && fin.recebido_centavos > 0;
  if (pago || !['novo', 'analise', 'orcamento', 'aguardando_pagamento'].includes(pedido.status)) {
    await eventos.mensagem(client, pedido.id, { autor_tipo: 'cliente', autor_id: user.id, texto: `Quero cancelar este pedido: ${texto}` });
    await eventos.sistema(client, pedido.id, 'Pedido de cancelamento recebido. Como já existe pagamento ou separação, a equipe vai responder por aqui.');
    return { cancelado: false, solicitado: true };
  }
  await client.query("UPDATE cotacoes_frete SET status = 'recusada', decidido_em = CURRENT_TIMESTAMP WHERE pedido_id = $1 AND status = 'publicada'", [pedido.id]);
  await client.query("UPDATE cobrancas SET status = 'cancelada' WHERE pedido_id = $1 AND status = 'criada'", [pedido.id]);
  await pedidos.transicionar(client, pedido.id, 'cancelado', pedidos.SISTEMA, { motivo: `Cancelado pelo cliente: ${texto}` });
  await audit(client, 'pedido', pedido.id, 'loja:cancelar', user, null);
  return { cancelado: true, solicitado: false };
}

// ---------------------------------------------------------------------------
// Conversa do pedido
// ---------------------------------------------------------------------------
async function mensagemDoCliente(client, pedidoId, texto, user) {
  const pedido = await pedidos.lockPedido(client, pedidoId);
  const m = await eventos.mensagem(client, pedido.id, { autor_tipo: 'cliente', autor_id: user.id, texto });
  await client.query('UPDATE pedidos SET cliente_leu_em = CURRENT_TIMESTAMP WHERE id = $1', [pedido.id]);
  return m;
}

async function mensagemDaEquipe(client, pedidoId, { texto, interna }, usuario) {
  const pedido = await pedidos.lockPedido(client, pedidoId);
  if (pedido.origem !== 'loja') throw new HttpError(422, 'A conversa do pedido existe para pedidos feitos pela loja.');
  const m = await eventos.mensagem(client, pedido.id, { autor_tipo: 'equipe', autor_id: usuario.id, texto, interna });
  await client.query('UPDATE pedidos SET equipe_leu_em = CURRENT_TIMESTAMP, atendente_id = COALESCE(atendente_id, $2) WHERE id = $1', [pedido.id, usuario.id]);
  return m;
}

async function mensagens(client, pedidoId, { internas }) {
  const { rows } = await client.query(`
    SELECT m.id, m.autor_tipo, m.texto, m.interna, m.criado_em, CASE WHEN m.autor_tipo = 'equipe' THEN split_part(u.nome, ' ', 1) END AS autor_nome
    FROM mensagens_pedido m LEFT JOIN usuarios u ON u.id = m.autor_id
    WHERE m.pedido_id = $1 ${internas ? '' : 'AND NOT m.interna'} ORDER BY m.id`, [pedidoId]);
  return rows;
}

// ---------------------------------------------------------------------------
// Leitura para a loja
// ---------------------------------------------------------------------------
const ETAPAS_CLIENTE = [['enviado', 'Pedido enviado'], ['cotacao', 'Frete calculado'], ['pagamento', 'Pagamento'], ['separacao', 'Separação'], ['envio', 'Envio'], ['entrega', 'Entrega']];
const ETAPA_SEM_COBRANCA = { pagamento: 'Aprovação' };
const ORDEM_STATUS = ['novo', 'analise', 'orcamento', 'aguardando_pagamento', 'separacao', 'pronto', 'transito', 'entregue'];

/**
 * Traduz a etapa interna para o que o cliente precisa saber e fazer. Função pura.
 * `semCobranca`: pedido aprovado sem pagamento (demonstração); a loja não fala em pagamento que não existiu.
 */
function situacao(pedido, { cotacao, selo, modoPagamento, semCobranca = false }) {
  const s = (codigo, rotulo, descricao, etapa, tom = 'info') => ({ codigo, rotulo, descricao, etapa, tom });
  if (pedido.status === 'cancelado') return s('cancelado', 'Cancelado', pedido.motivo_cancelamento || 'Pedido cancelado.', -1, 'cinza');
  if (pedido.status === 'entregue') return s('entregue', 'Entregue', 'Pedido entregue. Bom proveito!', 6, 'ok');
  if (pedido.status === 'transito') return s('transito', 'A caminho', 'Seu pedido saiu para entrega.', 4, 'info');
  if (pedido.status === 'pronto') return s('pronto', 'Pronto para envio', 'Embalado e aguardando a coleta.', 4, 'info');
  if (pedido.status === 'separacao') {
    return semCobranca ? s('separacao', 'Aprovado · em separação', 'Pedido aprovado. Estamos separando os produtos.', 3, 'ok')
      : s('separacao', 'Pago · em separação', 'Pagamento confirmado. Estamos separando os produtos.', 3, 'ok');
  }
  if (selo === 'pago') {
    return semCobranca ? s('pago', 'Pedido aprovado', 'Pedido aprovado. A equipe está liberando a separação.', 3, 'ok')
      : s('pago', 'Pagamento confirmado', 'Recebemos o pagamento. A equipe está liberando a separação.', 3, 'ok');
  }
  if (pedido.status === 'aguardando_pagamento' && cotacao?.status === 'publicada') return s('cotacao_pronta', 'Nova cotação: confirme', 'A equipe enviou uma nova cotação para este pedido.', 1, 'acao');
  if (pedido.status === 'aguardando_pagamento') {
    return s('aguardando_pagamento', 'Aguardando pagamento', modoPagamento === 'infinitepay'
      ? 'Pague por Pix ou cartão na página segura da InfinitePay.' : 'A equipe envia os dados para pagamento pela conversa do pedido.', 2, 'acao');
  }
  if (pedido.frete_pendente) return s('cotando', 'Calculando o frete', pedido.cotacao_prazo_em ? `A equipe responde até ${quando(pedido.cotacao_prazo_em)}.` : 'A equipe está calculando o frete.', 0, 'info');
  if (cotacao?.status === 'publicada') return s('cotacao_pronta', 'Frete calculado: confirme', `Confira o total e confirme até ${quando(cotacao.valida_ate)}.`, 1, 'acao');
  if (cotacao?.status === 'expirada') return s('cotacao_expirada', 'Cotação expirada', 'O prazo para confirmar passou. Peça uma nova cotação.', 0, 'alerta');
  return s('cotando', 'Em análise', 'A equipe está analisando o seu pedido.', 0, 'info');
}

const SELECT_PEDIDO_LOJA = `
  SELECT p.id, p.numero, p.status, p.tipo, p.criado_em, p.entrega_prevista_em, p.frete_pendente, p.cotacao_prazo_em, p.motivo_cancelamento,
    p.frete_centavos, p.desconto_centavos, p.personalizacao_centavos, p.total_centavos, p.condicao_pagamento, p.endereco_entrega_snapshot, p.observacoes,
    (SELECT COALESCE(SUM(i.subtotal_centavos), 0)::INTEGER FROM itens_pedido i WHERE i.pedido_id = p.id) AS subtotal_centavos,
    (SELECT COUNT(*)::INTEGER FROM itens_pedido i WHERE i.pedido_id = p.id) AS total_itens,
    (SELECT COUNT(*)::INTEGER FROM mensagens_pedido m WHERE m.pedido_id = p.id AND NOT m.interna AND m.autor_tipo <> 'cliente'
        AND m.criado_em > COALESCE(p.cliente_leu_em, '-infinity')) AS nao_lidas,
    (SELECT row_to_json(c) FROM (SELECT revisao, frete_centavos, adicional_centavos, desconto_centavos, total_centavos, modalidade, prazo_entrega_dias, observacao, valida_ate, status
        FROM cotacoes_frete c WHERE c.pedido_id = p.id ORDER BY (c.status = 'publicada') DESC, c.revisao DESC LIMIT 1) c) AS cotacao,
    (SELECT row_to_json(f) FROM (SELECT saldo_centavos, recebido_centavos, status_financeiro FROM vw_contas_receber_saldos s WHERE s.pedido_id = p.id) f) AS financeiro,
    EXISTS (SELECT 1 FROM pagamentos pg JOIN contas_receber cr ON cr.id = pg.conta_receber_id
        WHERE cr.pedido_id = p.id AND cr.cancelada_em IS NULL AND pg.meio = '${pagamentos.MEIO_DEMONSTRACAO}' AND pg.estornado_em IS NULL) AS aprovado_sem_cobranca
  FROM pedidos p`;

function apresentar(p) {
  const modoPagamento = pagamentos.modo();
  const selo = rules.paymentBadge(p, p.financeiro);
  const antesDoAceite = ['novo', 'analise', 'orcamento'].includes(p.status);
  // Sem cobrança: o pedido já foi aprovado assim, ou ainda vai ser aceito com a loja em modo demonstração.
  const semCobranca = Boolean(p.aprovado_sem_cobranca) || (modoPagamento === 'demonstracao' && antesDoAceite);
  const sit = situacao(p, { cotacao: p.cotacao, selo, modoPagamento, semCobranca });
  const valoresDefinidos = p.cotacao && ['publicada', 'aceita'].includes(p.cotacao.status);
  const antesDoPagamento = ['novo', 'analise', 'orcamento', 'aguardando_pagamento'].includes(p.status) && !(p.financeiro?.recebido_centavos > 0);
  return {
    id: p.id, numero: p.numero, status: p.status, tipo: p.tipo, criado_em: p.criado_em, entrega_prevista_em: p.entrega_prevista_em,
    situacao: sit,
    etapas: ETAPAS_CLIENTE.map(([id, rotulo], i) => ({ id, rotulo: (semCobranca && ETAPA_SEM_COBRANCA[id]) || rotulo, feita: sit.etapa > i, atual: sit.etapa === i })),
    sem_cobranca: semCobranca,
    subtotal_centavos: p.subtotal_centavos,
    // Enquanto a equipe não cota, o total é só o dos produtos: a loja nunca mostra frete estimado.
    frete_centavos: valoresDefinidos ? p.cotacao.frete_centavos : null,
    adicional_centavos: valoresDefinidos ? p.cotacao.adicional_centavos : null,
    desconto_centavos: valoresDefinidos ? p.cotacao.desconto_centavos : null,
    total_centavos: valoresDefinidos ? p.cotacao.total_centavos : null,
    total_itens: p.total_itens,
    frete_pendente: p.frete_pendente, cotacao_prazo_em: p.cotacao_prazo_em,
    cotacao: p.cotacao,
    pagamento_selo: selo,
    nao_lidas: p.nao_lidas,
    pode: {
      aceitar: p.cotacao?.status === 'publicada' && antesDoPagamento,
      pedir_nova_cotacao: ['novo', 'analise', 'orcamento'].includes(p.status) && !p.frete_pendente && ['publicada', 'expirada'].includes(p.cotacao?.status),
      cancelar: !['entregue', 'cancelado', 'transito'].includes(p.status),
      pagar: p.status === 'aguardando_pagamento' && selo !== 'pago' && p.cotacao?.status === 'aceita',
    },
  };
}

async function listarDoCliente(clienteId) {
  const { rows } = await db.query(`${SELECT_PEDIDO_LOJA} WHERE p.cliente_id = $1 AND p.origem = 'loja' ORDER BY (p.status IN ('entregue','cancelado')), p.criado_em DESC LIMIT 60`, [clienteId]);
  return rows.map(apresentar);
}

/** Detalhe para o cliente. A posse é conferida aqui: pedido de outro cliente responde como inexistente. */
async function detalharDoCliente(clienteId, pedidoId, { marcarLido = true } = {}) {
  const p = (await db.query(`${SELECT_PEDIDO_LOJA} WHERE p.id = $1 AND p.cliente_id = $2 AND p.origem = 'loja'`, [pedidoId, clienteId])).rows[0];
  if (!p) throw new HttpError(404, 'Pedido não encontrado.');
  const [itens, pers, cobranca, msgs] = await Promise.all([
    db.query(`SELECT i.produto_id, i.nome_snapshot AS nome, i.unidade_snapshot AS unidade, i.quantidade_milesimos, i.preco_unitario_centavos, i.subtotal_centavos, pr.slug, pr.imagens->>0 AS imagem
              FROM itens_pedido i JOIN produtos pr ON pr.id = i.produto_id WHERE i.pedido_id = $1 ORDER BY i.id`, [p.id]),
    db.query('SELECT descricao, ocasiao, texto_cartao FROM personalizados WHERE pedido_id = $1', [p.id]),
    db.query("SELECT id, provedor, status, valor_centavos, checkout_url, recibo_url, meio, erro FROM cobrancas WHERE pedido_id = $1 AND status IN ('criada','paga') ORDER BY id DESC LIMIT 1", [p.id]),
    mensagens(db, p.id, { internas: false }),
  ]);
  if (marcarLido) await db.query('UPDATE pedidos SET cliente_leu_em = CURRENT_TIMESTAMP WHERE id = $1', [p.id]);
  const out = apresentar(p);
  const c = cobranca.rows[0];
  const e = p.endereco_entrega_snapshot;
  return {
    ...out,
    itens: itens.rows,
    personalizacao: pers.rows[0] || null,
    recado: p.observacoes,
    endereco: e ? { cep: e.cep, logradouro: e.logradouro, numero: e.numero, complemento: e.complemento, bairro: e.bairro, cidade: e.cidade, uf: e.uf } : null,
    pagamento: {
      modo: c?.provedor || pagamentos.modo(), selo: out.pagamento_selo,
      cobranca: c ? { id: c.id, status: c.status, valor_centavos: c.valor_centavos, checkout_url: c.status === 'criada' ? c.checkout_url : null, recibo_url: c.recibo_url, meio: c.meio, link_indisponivel: c.provedor === 'infinitepay' && c.status === 'criada' && !c.checkout_url } : null,
    },
    mensagens: msgs,
  };
}

// ---------------------------------------------------------------------------
// Caixa de entrada da equipe
// ---------------------------------------------------------------------------
function prazoStatus(prazoEm, agora = new Date()) {
  if (!prazoEm) return null;
  const min = Math.round((new Date(prazoEm).getTime() - agora.getTime()) / 60000);
  return { minutos: min, nivel: min < 0 ? 'atrasado' : min <= 60 ? 'perto' : 'ok' };
}

async function caixaDeEntrada(usuario) {
  const { rows } = await db.query(`
    SELECT p.id, p.numero, p.status, p.tipo, p.criado_em, p.frete_pendente, p.cotacao_prazo_em, p.atendente_id, p.estoque_pendente, p.condicao_pagamento,
      c.nome AS cliente_nome, u.nome AS atendente_nome,
      (SELECT COUNT(*)::INTEGER FROM itens_pedido i WHERE i.pedido_id = p.id) AS total_itens,
      (SELECT COALESCE(SUM(i.subtotal_centavos), 0)::INTEGER FROM itens_pedido i WHERE i.pedido_id = p.id) AS subtotal_centavos,
      (SELECT COUNT(*)::INTEGER FROM mensagens_pedido m WHERE m.pedido_id = p.id AND m.autor_tipo = 'cliente' AND m.criado_em > COALESCE(p.equipe_leu_em, '-infinity')) AS nao_lidas,
      (SELECT row_to_json(m) FROM (SELECT autor_tipo, left(texto, 140) AS texto, criado_em FROM mensagens_pedido m WHERE m.pedido_id = p.id AND NOT (m.autor_tipo = 'sistema') ORDER BY m.id DESC LIMIT 1) m) AS ultima_mensagem,
      (SELECT row_to_json(q) FROM (SELECT revisao, status, valida_ate, total_centavos FROM cotacoes_frete q WHERE q.pedido_id = p.id ORDER BY q.revisao DESC LIMIT 1) q) AS cotacao,
      (SELECT row_to_json(f) FROM (SELECT saldo_centavos, recebido_centavos, status_financeiro FROM vw_contas_receber_saldos s WHERE s.pedido_id = p.id) f) AS financeiro,
      EXISTS (SELECT 1 FROM cobrancas b WHERE b.pedido_id = p.id AND b.status = 'conciliacao') AS conciliacao
    FROM pedidos p JOIN clientes c ON c.id = p.cliente_id LEFT JOIN usuarios u ON u.id = p.atendente_id
    WHERE p.origem = 'loja' AND (p.status NOT IN ('entregue','cancelado')
      OR EXISTS (SELECT 1 FROM cobrancas b WHERE b.pedido_id = p.id AND b.status = 'conciliacao')
      OR EXISTS (SELECT 1 FROM mensagens_pedido m WHERE m.pedido_id = p.id AND m.autor_tipo = 'cliente' AND m.criado_em > COALESCE(p.equipe_leu_em, '-infinity')))
    ORDER BY p.cotacao_prazo_em NULLS LAST, p.criado_em`);
  const agora = new Date();
  const itens = rows.map(({ financeiro, ...p }) => ({ ...p, pagamento_selo: rules.paymentBadge(p, financeiro), prazo: prazoStatus(p.frete_pendente ? p.cotacao_prazo_em : null, agora) }));
  const filas = {
    cotacoes: itens.filter((p) => p.frete_pendente),
    mensagens: itens.filter((p) => p.nao_lidas > 0).sort((a, b) => new Date(a.ultima_mensagem?.criado_em || 0) - new Date(b.ultima_mensagem?.criado_em || 0)),
    excecoes: itens.filter((p) => p.estoque_pendente || p.conciliacao),
    aguardando_cliente: itens.filter((p) => !p.frete_pendente && (p.cotacao?.status === 'publicada' || (p.status === 'aguardando_pagamento' && p.pagamento_selo !== 'pago'))),
    meus: itens.filter((p) => p.atendente_id === usuario.id),
  };
  const m = (await db.query(`
    WITH base AS (
      SELECT p.id, p.criado_em, p.status,
        (SELECT MIN(q.criado_em) FROM cotacoes_frete q WHERE q.pedido_id = p.id) AS cotado_em,
        EXISTS (SELECT 1 FROM cotacoes_frete q WHERE q.pedido_id = p.id AND q.status = 'aceita') AS aceito,
        EXISTS (SELECT 1 FROM vw_contas_receber_saldos s WHERE s.pedido_id = p.id AND s.saldo_centavos = 0) AS pago
      FROM pedidos p WHERE p.origem = 'loja' AND p.criado_em >= CURRENT_DATE - 30)
    SELECT COUNT(*)::INTEGER AS pedidos, COUNT(cotado_em)::INTEGER AS cotados, COUNT(*) FILTER (WHERE aceito)::INTEGER AS aceitos, COUNT(*) FILTER (WHERE pago)::INTEGER AS pagos,
      ROUND(AVG(EXTRACT(EPOCH FROM (cotado_em - criado_em)) / 3600)::numeric, 1) AS horas_ate_cotacao
    FROM base`)).rows[0];
  return {
    atendimento: { prazo_horas: prazoHoras(), validade_horas: validadeHoras(), horario: rules.businessHoursFromEnv(), pagamento: pagamentos.modo() },
    contagem: { cotacoes: filas.cotacoes.length, atrasadas: filas.cotacoes.filter((p) => p.prazo?.nivel === 'atrasado').length, mensagens: filas.mensagens.length, excecoes: filas.excecoes.length, aguardando_cliente: filas.aguardando_cliente.length, meus: filas.meus.length },
    filas,
    metricas_30_dias: { ...m, horas_ate_cotacao: m.horas_ate_cotacao === null ? null : Number(m.horas_ate_cotacao) },
  };
}

async function assumir(client, pedidoId, usuario) {
  const pedido = await pedidos.lockPedido(client, pedidoId);
  if (pedido.origem !== 'loja') throw new HttpError(422, 'Somente pedidos da loja entram na fila de atendimento.');
  await client.query('UPDATE pedidos SET atendente_id = $2 WHERE id = $1', [pedido.id, usuario.id]);
  await audit(client, 'pedido', pedido.id, 'atendimento:assumir', usuario, { anterior: pedido.atendente_id });
}

// ---------------------------------------------------------------------------
// Rotina periódica: cotações que expiram, cotações fora do prazo e, em demonstração, aceites que ficaram sem aprovação
// ---------------------------------------------------------------------------
async function rotina() {
  const vencidas = (await db.query("SELECT id, pedido_id FROM cotacoes_frete WHERE status = 'publicada' AND valida_ate < CURRENT_TIMESTAMP")).rows;
  for (const v of vencidas) {
    await db.withTransaction(async (client) => {
      const pedido = await pedidos.lockPedido(client, v.pedido_id);
      const cot = (await client.query("SELECT * FROM cotacoes_frete WHERE id = $1 AND status = 'publicada' FOR UPDATE", [v.id])).rows[0];
      if (cot) await expirar(client, pedido, cot);
    });
  }
  const atrasados = (await db.query(`
    SELECT p.id, p.numero, p.cotacao_prazo_em, c.nome FROM pedidos p JOIN clientes c ON c.id = p.cliente_id
    WHERE p.origem = 'loja' AND p.frete_pendente AND p.cotacao_prazo_em < CURRENT_TIMESTAMP AND p.status NOT IN ('entregue','cancelado')`)).rows;
  for (const p of atrasados) {
    await eventos.avisarEquipe(db, p, {
      tipo: 'cotacao_atrasada', chave: `cotacao_atrasada:${p.id}`, severidade: 'critico', perfis: ['atendimento'],
      titulo: `Cotação do pedido ${p.numero} fora do prazo`, detalhe: `${p.nome} aguarda o frete desde ${quando(p.cotacao_prazo_em)}. Responda pela caixa de entrada.`,
    });
  }
  return { expiradas: vencidas.length, atrasadas: atrasados.length, aprovados: await aprovarParados() };
}

/**
 * Demonstração: pedido aceito enquanto a loja ainda cobrava (antes de o modo ser ligado) não fica esperando um pagamento
 * que ninguém vai fazer. Só entra quem tem a última cotação aceita e nenhum valor recebido.
 */
async function aprovarParados() {
  if (pagamentos.modo() !== 'demonstracao') return 0;
  const parados = (await db.query(`
    SELECT p.id FROM pedidos p JOIN vw_contas_receber_saldos s ON s.pedido_id = p.id
    WHERE p.origem = 'loja' AND p.status = 'aguardando_pagamento' AND s.recebido_centavos = 0 AND s.saldo_centavos > 0
      AND (SELECT c.status FROM cotacoes_frete c WHERE c.pedido_id = p.id ORDER BY c.revisao DESC LIMIT 1) = 'aceita'`)).rows;
  for (const { id } of parados) {
    await db.withTransaction(async (client) => {
      const pedido = await pedidos.lockPedido(client, id);
      if (pedido.status === 'aguardando_pagamento') await pagamentos.aprovarSemCobranca(client, id, `aprovacao-demo-${id}-rotina`);
    });
  }
  return parados.length;
}

function agendar() {
  const rodar = () => rotina().catch((err) => console.error('[loja] rotina falhou:', err.message));
  setTimeout(rodar, 8000);
  setInterval(rodar, 5 * 60 * 1000).unref();
}

module.exports = {
  LIMITES, prazoCotacao, idade, situacao, prazoStatus, lerCotacao,
  criarPedido, publicarCotacao, aceitarCotacao, pedirNovaCotacao, cancelarPeloCliente,
  mensagemDoCliente, mensagemDaEquipe, mensagens, listarDoCliente, detalharDoCliente,
  caixaDeEntrada, assumir, rotina, agendar,
};
