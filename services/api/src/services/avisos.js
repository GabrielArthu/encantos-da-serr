const db = require('../db');
const rules = require('../businessRules');

const brl = rules.formatBRL;
const dia = (iso) => String(iso).slice(0, 10).split('-').reverse().join('/');
const diasTxt = (n) => (n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`);

const TIPOS_CLIENTE = ['fatura_vencendo', 'fatura_vencida', 'pedido_pronto'];
const MAX_TENTATIVAS = 3;

/**
 * Cada regra devolve as condições ativas agora. A chave identifica a condição: enquanto ela existir há um único aviso
 * aberto; quando some, o aviso é marcado como resolvido.
 */
const REGRAS = {
  async fatura_vencendo(c) {
    const { rows } = await c.query(`
      SELECT crs.id, crs.cliente_id, crs.vencimento_em, crs.saldo_centavos, (crs.vencimento_em - CURRENT_DATE)::INTEGER AS dias, p.numero, cl.nome
      FROM vw_contas_receber_saldos crs JOIN pedidos p ON p.id = crs.pedido_id JOIN clientes cl ON cl.id = crs.cliente_id
      WHERE crs.saldo_centavos > 0 AND crs.vencimento_em BETWEEN CURRENT_DATE AND CURRENT_DATE + 3`);
    return rows.map((r) => ({
      chave: `fatura_vencendo:${r.id}:${r.vencimento_em}`, severidade: 'atencao', entidade: 'conta', entidade_id: r.id,
      perfis: ['financeiro'], cliente_id: r.cliente_id,
      titulo: `Fatura ${r.numero} vence ${diasTxt(r.dias)}`,
      detalhe: `${r.nome} · saldo de ${brl(r.saldo_centavos)} com vencimento em ${dia(r.vencimento_em)}.`,
      titulo_externo: `Sua fatura ${r.numero} vence ${diasTxt(r.dias)}`,
      detalhe_externo: `Saldo de ${brl(r.saldo_centavos)} com vencimento em ${dia(r.vencimento_em)}. A segunda via está no portal.`,
    }));
  },
  async fatura_vencida(c) {
    const { rows } = await c.query(`
      SELECT crs.id, crs.cliente_id, crs.vencimento_em, crs.saldo_centavos, crs.dias_atraso, p.numero, cl.nome
      FROM vw_contas_receber_saldos crs JOIN pedidos p ON p.id = crs.pedido_id JOIN clientes cl ON cl.id = crs.cliente_id
      WHERE crs.status_financeiro = 'vencida'`);
    return rows.map((r) => ({
      chave: `fatura_vencida:${r.id}`, severidade: 'critico', entidade: 'conta', entidade_id: r.id,
      perfis: ['financeiro'], cliente_id: r.cliente_id,
      titulo: `Fatura ${r.numero} vencida`,
      detalhe: `${r.nome} · saldo de ${brl(r.saldo_centavos)}, venceu em ${dia(r.vencimento_em)}.`,
      titulo_externo: `Sua fatura ${r.numero} está vencida`,
      detalhe_externo: `Saldo de ${brl(r.saldo_centavos)}, vencido em ${dia(r.vencimento_em)}. Fale com o financeiro da Encantos da Serra para regularizar.`,
    }));
  },
  async lote_validade(c) {
    const { rows } = await c.query(`
      SELECT l.id, l.codigo, l.validade_em, l.dias_para_vencer AS dias, l.saldo_milesimos, l.localizacao, l.produtor_id, p.nome
      FROM vw_lotes_disponibilidade l JOIN produtos p ON p.id = l.produto_id
      WHERE l.saldo_milesimos > 0 AND l.dias_para_vencer <= $1`, [rules.EXPIRY_ALERT_DAYS]);
    return rows.map((r) => {
      const bloqueio = r.dias <= rules.EXPIRY_BLOCK_DAYS;
      return {
        chave: `lote_validade:${r.id}:${bloqueio ? 'bloqueio' : 'alerta'}`, severidade: bloqueio ? 'critico' : 'atencao',
        entidade: 'lote', entidade_id: r.id, perfis: ['operacoes'], produtor_id: r.produtor_id,
        titulo: r.dias < 0 ? `Lote ${r.codigo} vencido` : `Lote ${r.codigo} vence ${diasTxt(r.dias)}`,
        detalhe: `${r.nome} · ${r.saldo_milesimos / 1000} em estoque (${r.localizacao}). ${bloqueio ? 'Bloqueado para novos pedidos.' : 'Priorize na separação (FEFO).'}`,
      };
    });
  },
  async estoque_minimo(c) {
    const { rows } = await c.query(`
      SELECT p.id, p.nome, p.unidade, p.estoque_minimo_milesimos, COUNT(l.id)::INTEGER AS lotes,
        COALESCE(SUM(CASE WHEN l.dias_para_vencer IS NULL OR l.dias_para_vencer > $1 THEN GREATEST(l.disponivel_milesimos, 0) END), 0)::INTEGER AS liberado
      FROM produtos p LEFT JOIN vw_lotes_disponibilidade l ON l.produto_id = p.id
      WHERE p.ativo AND p.estoque_minimo_milesimos > 0
      GROUP BY p.id
      HAVING COALESCE(SUM(CASE WHEN l.dias_para_vencer IS NULL OR l.dias_para_vencer > $1 THEN GREATEST(l.disponivel_milesimos, 0) END), 0) < p.estoque_minimo_milesimos`,
    [rules.EXPIRY_BLOCK_DAYS]);
    // Itens do catálogo que nunca tiveram lote viram um aviso só, para não soterrar os produtos realmente estocados.
    const nuncaEstocados = rows.filter((r) => !r.lotes);
    const resumo = nuncaEstocados.length ? [{
      chave: 'estoque_minimo:nunca_estocados', severidade: 'info', entidade: 'produto', entidade_id: 0, perfis: ['operacoes'],
      titulo: `${nuncaEstocados.length} produtos do catálogo sem nenhum lote`,
      detalhe: `Têm estoque mínimo definido, mas nunca receberam lote: ${nuncaEstocados.slice(0, 4).map((r) => r.nome).join(', ')}${nuncaEstocados.length > 4 ? '…' : ''}. Revise o mínimo ou programe a primeira compra.`,
    }] : [];
    return resumo.concat(rows.filter((r) => r.lotes).map((r) => ({
      chave: `estoque_minimo:${r.id}`, severidade: r.liberado === 0 ? 'critico' : 'atencao', entidade: 'produto', entidade_id: r.id,
      perfis: ['operacoes'],
      titulo: r.liberado === 0 ? `${r.nome} sem estoque liberado` : `${r.nome} abaixo do mínimo`,
      detalhe: `Liberado ${r.liberado / 1000} ${r.unidade} · mínimo ${r.estoque_minimo_milesimos / 1000} ${r.unidade}. Sugestão: comprar ${(r.estoque_minimo_milesimos * 2 - r.liberado) / 1000} ${r.unidade}.`,
    })));
  },
  async pedido_pronto(c) {
    const { rows } = await c.query(`
      SELECT p.id, p.numero, p.cliente_id, p.entrega_prevista_em, cl.nome
      FROM pedidos p JOIN clientes cl ON cl.id = p.cliente_id WHERE p.status = 'pronto'`);
    return rows.map((r) => ({
      chave: `pedido_pronto:${r.id}`, severidade: 'info', entidade: 'pedido', entidade_id: r.id,
      perfis: ['atendimento'], cliente_id: r.cliente_id,
      titulo: `Pedido ${r.numero} pronto para entrega`,
      detalhe: `${r.nome} · entrega prevista em ${dia(r.entrega_prevista_em)}. Combine a retirada ou o envio.`,
      titulo_externo: `Seu pedido ${r.numero} está pronto`,
      detalhe_externo: `Entrega prevista em ${dia(r.entrega_prevista_em)}. A equipe vai combinar o envio com você.`,
    }));
  },
};

/** Avisos com texto externo também vão para o contato do cliente (e-mail e WhatsApp) pela fila de envios. */
async function enfileirar(c, avisoId, clienteId) {
  const cl = (await c.query('SELECT email, telefone, aceita_whatsapp FROM clientes WHERE id = $1', [clienteId])).rows[0];
  if (!cl) return 0;
  let n = 0;
  for (const [canal, destino] of [['email', cl.email], ['whatsapp', cl.telefone]]) {
    if (!destino) continue;
    // Quem recusou o WhatsApp no cadastro da loja não recebe por esse canal.
    if (canal === 'whatsapp' && cl.aceita_whatsapp === false) continue;
    const r = await c.query('INSERT INTO avisos_envios (aviso_id, canal, destino) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [avisoId, canal, destino]);
    n += r.rowCount;
  }
  return n;
}

let rodando = false;
async function gerarAvisos() {
  if (rodando) return { ignorado: true };
  rodando = true;
  const resumo = { novos: 0, resolvidos: 0, envios: 0, por_tipo: {} };
  try {
    for (const [tipo, regra] of Object.entries(REGRAS)) {
      await db.withTransaction(async (c) => {
        const ativos = await regra(c);
        let novos = 0;
        for (const a of ativos) {
          const { rows } = await c.query(`
            INSERT INTO avisos (chave, tipo, severidade, titulo, detalhe, titulo_externo, detalhe_externo, entidade, entidade_id, perfis, cliente_id, produtor_id)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
            ON CONFLICT (chave) WHERE resolvido_em IS NULL DO NOTHING RETURNING id`,
          [a.chave, tipo, a.severidade, a.titulo, a.detalhe, a.titulo_externo || null, a.detalhe_externo || null,
            a.entidade, a.entidade_id, a.perfis, a.cliente_id || null, a.produtor_id || null]);
          if (!rows[0]) continue;
          novos++;
          if (a.titulo_externo && a.cliente_id) resumo.envios += await enfileirar(c, rows[0].id, a.cliente_id);
        }
        const res = await c.query(
          'UPDATE avisos SET resolvido_em = CURRENT_TIMESTAMP WHERE resolvido_em IS NULL AND tipo = $1 AND NOT (chave = ANY($2::text[]))',
          [tipo, ativos.map((a) => a.chave)],
        );
        resumo.novos += novos;
        resumo.resolvidos += res.rowCount;
        resumo.por_tipo[tipo] = { ativos: ativos.length, novos, resolvidos: res.rowCount };
      });
    }
    // Avisos da loja nascem de eventos; os que ficaram abertos por mais de uma semana são encerrados aqui.
    await db.query(`UPDATE avisos SET resolvido_em = CURRENT_TIMESTAMP WHERE resolvido_em IS NULL AND criado_em < CURRENT_TIMESTAMP - interval '7 days'
      AND tipo IN ('cotacao_pronta','pagamento_confirmado','pedido_enviado')`);
    resumo.despacho = await despacharEnvios();
    return resumo;
  } finally {
    rodando = false;
  }
}

/**
 * Entrega pela URL de AVISOS_WEBHOOK_URL (ex.: um fluxo no n8n/Zapier que fala com o provedor de e-mail e WhatsApp).
 * Sem a URL, nada sai do sistema e o envio fica como "sem_provedor" para o administrador ver.
 */
async function despacharEnvios() {
  const url = process.env.AVISOS_WEBHOOK_URL;
  const pendentes = (await db.query(`
    SELECT e.*, COALESCE(a.titulo_externo, a.titulo) AS titulo, COALESCE(a.detalhe_externo, a.detalhe) AS mensagem, a.resolvido_em
    FROM avisos_envios e JOIN avisos a ON a.id = e.aviso_id
    WHERE e.status IN ('pendente', 'falhou') AND e.tentativas < $1 ORDER BY e.id LIMIT 50`, [MAX_TENTATIVAS])).rows;
  const out = { enviados: 0, falhas: 0, sem_provedor: 0 };
  for (const e of pendentes) {
    if (!url) {
      await db.query("UPDATE avisos_envios SET status = 'sem_provedor', erro = 'AVISOS_WEBHOOK_URL não configurada' WHERE id = $1", [e.id]);
      out.sem_provedor++;
      continue;
    }
    if (e.resolvido_em) {
      await db.query("UPDATE avisos_envios SET status = 'falhou', tentativas = $2, erro = 'Condição resolvida antes do envio' WHERE id = $1", [e.id, MAX_TENTATIVAS]);
      continue;
    }
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(process.env.AVISOS_WEBHOOK_TOKEN ? { Authorization: `Bearer ${process.env.AVISOS_WEBHOOK_TOKEN}` } : {}) },
        body: JSON.stringify({ envio_id: e.id, canal: e.canal, destino: e.destino, titulo: e.titulo, mensagem: e.mensagem }),
        signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      await db.query("UPDATE avisos_envios SET status = 'enviado', tentativas = tentativas + 1, enviado_em = CURRENT_TIMESTAMP, erro = NULL WHERE id = $1", [e.id]);
      out.enviados++;
    } catch (err) {
      await db.query("UPDATE avisos_envios SET status = 'falhou', tentativas = tentativas + 1, erro = $2 WHERE id = $1", [e.id, String(err.message).slice(0, 300)]);
      out.falhas++;
    }
  }
  return out;
}

function agendarAvisos() {
  const minutos = Number(process.env.AVISOS_INTERVALO_MIN || 15);
  if (!(minutos > 0)) return;
  const rodar = () => gerarAvisos()
    .then((r) => { if (r.novos || r.resolvidos) console.log(`[avisos] ${r.novos} novo(s), ${r.resolvidos} resolvido(s), ${r.envios} envio(s) na fila`); })
    .catch((err) => console.error('[avisos] falhou:', err.message));
  setTimeout(rodar, 5000);
  setInterval(rodar, minutos * 60 * 1000).unref();
}

/** Quem vê cada aviso: perfis internos listados no aviso; cliente e produtor só os próprios, com o texto externo. */
function escopo(user, params) {
  if (user.perfil === 'administrador') return 'TRUE';
  if (user.perfil === 'cliente_b2b') {
    params.push(user.cliente_id);
    return `a.cliente_id = $${params.length} AND a.titulo_externo IS NOT NULL AND a.tipo = ANY('{${TIPOS_CLIENTE.join(',')}}')`;
  }
  if (user.perfil === 'produtor') {
    params.push(user.produtor_id);
    return `a.produtor_id = $${params.length} AND a.tipo = 'lote_validade'`;
  }
  params.push(user.perfil);
  return `$${params.length} = ANY(a.perfis)`;
}

module.exports = { gerarAvisos, despacharEnvios, agendarAvisos, escopo, REGRAS };
