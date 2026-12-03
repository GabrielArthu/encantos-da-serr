/**
 * Registro do que acontece com um pedido da loja: mensagens no chat do pedido e avisos para o contato do cliente.
 * Não depende de services/pedidos.js, para poder ser chamado de dentro da máquina de estados.
 */
const rules = require('../businessRules');
const { HttpError } = require('../http');

const brl = rules.formatBRL;
const LOJA_URL = () => (process.env.LOJA_PUBLIC_URL || 'http://localhost:3001/loja.html').replace(/[?#].*$/, '');
const primeiroNome = (nome) => String(nome || '').trim().split(/\s+/)[0] || 'cliente';

/** Data e hora de Brasília, por extenso curto: "05/12 às 14:30". */
function quando(d) {
  const partes = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(d)).reduce((o, p) => ({ ...o, [p.type]: p.value }), {});
  return `${partes.day}/${partes.month} às ${partes.hour}:${partes.minute}`;
}

function limparTexto(texto) {
  // Remove caracteres de controle; o conteúdo é sempre exibido como texto, nunca como HTML.
  const t = String(texto ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (!t) throw new HttpError(400, 'Escreva a mensagem.');
  if (t.length > 2000) throw new HttpError(400, 'Mensagem muito longa: o limite é de 2.000 caracteres.');
  return t;
}

async function mensagem(client, pedidoId, { autor_tipo, autor_id = null, texto, interna = false }) {
  const { rows } = await client.query(
    'INSERT INTO mensagens_pedido (pedido_id, autor_tipo, autor_id, texto, interna) VALUES ($1, $2, $3, $4, $5) RETURNING *',
    [pedidoId, autor_tipo, autor_id, limparTexto(texto), Boolean(interna)],
  );
  return rows[0];
}

const sistema = (client, pedidoId, texto, interna = false) => mensagem(client, pedidoId, { autor_tipo: 'sistema', texto, interna });

/**
 * Aviso para o contato do cliente. O e-mail sai para todo aviso; o WhatsApp só quando o aviso pede
 * e o cliente autorizou de forma explícita no cadastro.
 */
async function notificarCliente(client, pedido, { tipo, chave, titulo, detalhe, tituloExterno, detalheExterno, whatsapp = false }) {
  const cl = (await client.query('SELECT nome, email, telefone, aceita_whatsapp FROM clientes WHERE id = $1', [pedido.cliente_id])).rows[0];
  if (!cl) return null;
  const { rows } = await client.query(`
    INSERT INTO avisos (chave, tipo, severidade, titulo, detalhe, titulo_externo, detalhe_externo, entidade, entidade_id, perfis, cliente_id)
    VALUES ($1, $2, 'info', $3, $4, $5, $6, 'pedido', $7, '{}', $8)
    ON CONFLICT (chave) WHERE resolvido_em IS NULL DO NOTHING RETURNING id`,
  [chave, tipo, titulo, detalhe, tituloExterno, detalheExterno.replace('{nome}', primeiroNome(cl.nome)), pedido.id, pedido.cliente_id]);
  if (!rows[0]) return null;
  const canais = [['email', cl.email]];
  if (whatsapp && cl.aceita_whatsapp === true) canais.push(['whatsapp', cl.telefone]);
  for (const [canal, destino] of canais) {
    if (destino) await client.query('INSERT INTO avisos_envios (aviso_id, canal, destino) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [rows[0].id, canal, destino]);
  }
  return rows[0].id;
}

/** Encerra avisos do pedido que deixaram de valer (ex.: cotação aceita ou substituída), para não sair mensagem atrasada. */
async function resolverAvisos(client, pedidoId, tipos) {
  await client.query(
    "UPDATE avisos SET resolvido_em = CURRENT_TIMESTAMP WHERE resolvido_em IS NULL AND entidade = 'pedido' AND entidade_id = $1 AND tipo = ANY($2::text[])",
    [pedidoId, tipos],
  );
}

/** Aviso para a equipe (aparece no sino do ERP para os perfis indicados). */
async function avisarEquipe(client, pedido, { tipo, chave, severidade = 'atencao', titulo, detalhe, perfis }) {
  await client.query(`
    INSERT INTO avisos (chave, tipo, severidade, titulo, detalhe, entidade, entidade_id, perfis)
    VALUES ($1, $2, $3, $4, $5, 'pedido', $6, $7)
    ON CONFLICT (chave) WHERE resolvido_em IS NULL DO NOTHING`, [chave, tipo, severidade, titulo, detalhe, pedido.id, perfis]);
}

const TEXTO_ETAPA = {
  separacao: () => 'Seu pedido entrou em separação.',
  pronto: () => 'Pedido embalado e pronto para envio.',
  transito: (p, ctx) => `Seu pedido saiu para entrega.${ctx.comentario ? ` ${ctx.comentario}` : ''}`,
  entregue: () => 'Pedido entregue. Bom proveito!',
  cancelado: (p, ctx) => `Pedido cancelado.${ctx.motivo ? ` Motivo: ${ctx.motivo}` : ''}`,
};

/** Chamado pela máquina de estados a cada mudança de etapa de um pedido da loja. */
async function aoMudarEtapa(client, pedido, para, ctx = {}) {
  const texto = TEXTO_ETAPA[para];
  if (!texto) return;
  await sistema(client, pedido.id, texto(pedido, ctx));
  if (para === 'transito') {
    await notificarCliente(client, pedido, {
      tipo: 'pedido_enviado', chave: `pedido_enviado:${pedido.id}`,
      titulo: `Pedido ${pedido.numero} enviado ao cliente da loja`, detalhe: 'O cliente foi avisado do envio.',
      tituloExterno: `Seu pedido ${pedido.numero} está a caminho`,
      detalheExterno: `Olá, {nome}! Seu pedido ${pedido.numero} saiu para entrega. Acompanhe em ${LOJA_URL()}`,
    });
  }
  if (para === 'separacao') {
    // O estoque foi reservado: a pendência de "pago sem estoque" deixa de existir.
    await client.query('UPDATE pedidos SET estoque_pendente = FALSE WHERE id = $1 AND estoque_pendente', [pedido.id]);
  }
  if (['entregue', 'cancelado'].includes(para)) {
    await resolverAvisos(client, pedido.id, ['cotacao_pronta', 'pagamento_confirmado', 'pedido_enviado', 'cotacao_atrasada']);
    await client.query('UPDATE pedidos SET frete_pendente = FALSE, cotacao_prazo_em = NULL, estoque_pendente = FALSE WHERE id = $1', [pedido.id]);
  }
}

module.exports = { brl, quando, LOJA_URL, limparTexto, mensagem, sistema, notificarCliente, avisarEquipe, resolverAvisos, aoMudarEtapa };
