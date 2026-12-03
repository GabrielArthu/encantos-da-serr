/* Assistente. */
'use strict';

const SUGESTOES = ['Quanto temos a receber?', 'Quem está com conta vencida?', 'Qual o limite de crédito do Empório Raízes?', 'Quanto faturamos este mês?', 'Quais lotes vencem logo?', 'Posso cancelar um pedido que já tem pagamento?', 'Como funciona o fiado?', 'O que precisa repor?'];

const ETAPAS_RAG = [['guardrail_entrada', 'Verificando a pergunta'], ['router', 'Entendendo a pergunta'], ['sql_executor', 'Consultando o banco'], ['retrieval', 'Buscando nas políticas'], ['answer_generator', 'Redigindo a resposta'], ['guardrail', 'Conferindo a resposta']];

/** Atalhos a partir dos dados da resposta: contas viram "Registrar recebimento", lotes levam ao estoque etc. */
function chatActions(m) {
  const rows = m.rows || [];
  const intents = m.intents || [];
  const out = [];
  const contas = [...new Map(rows.filter((r) => r.conta_id).map((r) => [r.conta_id, r])).values()].slice(0, 3);
  contas.forEach((r) => out.push(`<button class="btn soft small" data-action="conta" data-id="${r.conta_id}">${icon('wallet')}${can('financeiro:receber') ? 'Registrar recebimento' : 'Ver conta'} ${esc(r.numero)}</button>`));
  const cliente = m.cliente && rows.find((r) => r.cliente_id && r.nome === m.cliente);
  if (cliente && can('clientes:ver')) out.push(`<button class="btn soft small" data-action="client" data-id="${cliente.cliente_id}">${icon('users')}Abrir cadastro de ${esc(cliente.nome)}</button>`);
  const link = (href, ico, t) => out.push(`<a class="btn soft small" href="${href}">${icon(ico)}${t}</a>`);
  if (intents.includes('validade') && can('estoque:ver')) link('#/estoque', 'box', 'Abrir lotes no estoque');
  else if (intents.includes('reposicao') && can('estoque:ver')) link('#/estoque', 'box', 'Ver reposição sugerida');
  if (intents.includes('pedidos_status') && can('pedidos:ver')) link('#/pedidos', 'board', 'Abrir quadro de pedidos');
  if (!contas.length && ['faturamento', 'aging', 'recebimentos', 'contas_abertas'].some((i) => intents.includes(i)) && can('financeiro:ver')) link('#/financeiro', 'wallet', 'Abrir financeiro');
  return out.length ? `<div class="chat-actions">${out.join('')}</div>` : '';
}

const GUARDRAIL = {
  bloqueado: ['Guardrail: pergunta bloqueada', 'red'],
  ajustado: ['Guardrail: resposta ajustada', 'amber'],
  restrito: ['Guardrail: limitado ao seu perfil', 'amber'],
  fora_do_escopo: ['Fora do escopo do assistente', 'gray'],
};
function chatMessage(m) {
  if (m.role === 'user') return `<div class="chat-msg user">${esc(m.text)}</div>`;
  if (m.pending) {
    const feitas = m.etapas || [];
    const atual = ETAPAS_RAG.findIndex(([k]) => !feitas.includes(k));
    return `<div class="chat-msg bot pending" aria-live="polite"><ol class="chat-steps">${ETAPAS_RAG.map(([k, t], i) => `<li class="${feitas.includes(k) ? 'done' : i === atual ? 'current' : ''}">${feitas.includes(k) ? icon('check') : '<i></i>'}${t}</li>`).join('')}</ol></div>`;
  }
  if (m.error) return `<div class="chat-msg bot error">${esc(m.text)}</div>`;
  const meta = [
    ...(m.intents || []).map((i) => badge(i.replace(/_/g, ' '), 'blue')),
    ...(m.sources || []).map((s) => badge(`📄 ${s.titulo}`, 'amber')),
    m.cliente ? badge(`Cliente: ${m.cliente}`, 'purple') : '',
    GUARDRAIL[m.guardrail?.status] ? badge(...GUARDRAIL[m.guardrail.status]) : '',
    badge(m.llm ? `Gemini · fidelidade ${Math.round((m.faithfulness || 0) * 100)}%` : 'Resposta montada dos dados', m.llm ? 'green' : 'gray'),
    m.latency != null ? badge(`${m.latency} ms`, 'gray') : '',
  ].join('');
  return `<div class="chat-msg bot"><div class="chat-text">${esc(m.text)}</div>${chatActions(m)}<div class="chat-meta">${meta}</div></div>`;
}

function openAssistantDrawer(pergunta) {
  if (route() === 'assistente') {
    closeModal();
    if (pergunta) sendChat(pergunta);
    $('#chat-input')?.focus();
    return;
  }
  openModal(modalHead('INTELIGÊNCIA OPERACIONAL · RAG', 'Assistente financeiro')
    + `<div class="drawer-chat">
      <div class="chat-log" id="chat-log"></div>
      <div class="chip-row drawer-suggest">${SUGESTOES.slice(0, 4).map((s) => `<button class="chip" data-action="chat-suggest" data-text="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <form class="chat-form" id="chat-form"><input id="chat-input" name="pergunta" maxlength="600" placeholder="Pergunte sobre contas, crédito, estoque…" autocomplete="off"><button class="btn primary" type="submit">${icon('arrow')}Perguntar</button></form>
      <div class="drawer-foot"><a class="text-link" href="#/assistente">Abrir a página do assistente ${icon('arrow')}</a><button class="text-link" data-action="chat-reset">${icon('refresh')}Nova conversa</button></div>
    </div>`, 'drawer');
  refreshChat();
  $('#chat-input').focus();
  if (pergunta) sendChat(pergunta);
}

async function viewAssistant() {
  const status = await api('/api/assistente/status').catch(() => null);
  return pageHeading('INTELIGÊNCIA OPERACIONAL · RAG', 'Assistente financeiro', 'Perguntas em português sobre recebíveis, crédito, faturamento, estoque e as regras do empório. As respostas citam os dados e as políticas usadas.',
    ui.chat.length ? button('Nova conversa', 'chat-reset', 'refresh', '') : '')
    + `<div class="assistant-layout">
      <section class="panel">
        <div class="panel-head"><div><h2>Conversa</h2><p class="subtitle">Consultas somente leitura · histórico salvo por usuário</p></div>${status ? badge(status.modo === 'gemini' ? `Gemini (${status.modelo})` : 'Modo local', status.modo === 'gemini' ? 'green' : 'amber') : badge('Indisponível', 'red')}</div>
        <div class="chat-log" id="chat-log">${ui.chat.map(chatMessage).join('') || empty('Escolha uma sugestão ao lado ou escreva sua pergunta.')}</div>
        <form class="chat-form" id="chat-form"><input id="chat-input" name="pergunta" maxlength="600" placeholder="Ex.: Quanto a Pousada Ipê está devendo?" autocomplete="off" ${status ? '' : 'disabled'}><button class="btn primary" type="submit" ${status ? '' : 'disabled'}>${icon('arrow')}Perguntar</button></form>
      </section>
      <div class="assistant-side">
        <section class="panel"><div class="panel-head"><h2>Sugestões</h2>${icon('spark')}</div>
          <div class="chip-row">${SUGESTOES.map((s) => `<button class="chip" data-action="chat-suggest" data-text="${esc(s)}">${esc(s)}</button>`).join('')}</div></section>
        <section class="panel provenance-panel"><div class="panel-head"><h2>Como responde</h2>${icon('shield')}</div>
          <div class="provenance-content">
            <p><strong>Roteador → consultas SQL → documentos → redação → guardrail.</strong> As consultas são modelos fixos sobre as views do banco; o modelo de linguagem nunca escreve SQL.</p>
            <p>${status?.modo === 'gemini' ? `Busca vetorial (pgvector, ${status.documentos_com_embedding}/${status.documentos} documentos indexados) e redação pelo Gemini. Respostas com valores que não aparecem nos dados são descartadas.` : `Sem <code>GEMINI_API_KEY</code>: busca textual em ${status?.documentos ?? '—'} políticas e respostas montadas diretamente dos dados.`}</p>
            <p>Acesso restrito aos perfis com permissão <code>chat</code>; o serviço RAG só aceita chamadas da API.</p>
          </div></section>
      </div>
    </div>`;
}

/** Lê os eventos SSE do assistente: uma "etapa" por nó do grafo e o "final" com a resposta já validada pelo guardrail. */
async function streamChat(pergunta, onEtapa) {
  const res = await fetch(`${API}/api/assistente/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.token}` },
    body: JSON.stringify({ pergunta, sessao_id: ui.chatSessao }),
  });
  if (!res.ok || !res.body) {
    const d = await res.json().catch(() => ({}));
    if (res.status === 401) { logout(); throw new Error('Sessão expirada. Entre novamente.'); }
    throw new Error(d.error || `Erro ${res.status}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let fim;
    while ((fim = buffer.indexOf('\n\n')) >= 0) {
      const bloco = buffer.slice(0, fim);
      buffer = buffer.slice(fim + 2);
      const evento = /^event: (.+)$/m.exec(bloco)?.[1];
      const dados = JSON.parse(/^data: (.+)$/m.exec(bloco)?.[1] || '{}');
      if (evento === 'etapa') onEtapa(dados.no);
      if (evento === 'erro') throw new Error(dados.detail || 'Falha no assistente.');
      if (evento === 'final') return dados;
    }
  }
  throw new Error('O assistente não concluiu a resposta.');
}

async function sendChat(text) {
  const pergunta = String(text || '').trim();
  if (pergunta.length < 2 || ui.chatBusy) return;
  ui.chatBusy = true;
  const msg = { role: 'bot', pending: true, etapas: [] };
  ui.chat.push({ role: 'user', text: pergunta }, msg);
  refreshChat();
  try {
    const r = await streamChat(pergunta, (no) => { msg.etapas.push(no); refreshChat(); });
    ui.chatSessao = r.session_id;
    Object.assign(msg, {
      pending: false, reveal: true, text: r.answer, intents: r.intents, sources: r.sources, cliente: r.cliente,
      llm: r.llm_used, faithfulness: r.faithfulness_score, latency: r.latency_ms, guardrail: r.guardrail,
      rows: (r.query_result || []).filter((x) => x.conta_id || x.cliente_id).slice(0, 12).map(({ conta_id, numero, cliente_id, nome }) => ({ conta_id, numero, cliente_id, nome })),
    });
  } catch (err) {
    Object.assign(msg, { pending: false, error: true, text: err.message });
  }
  delete msg.etapas;
  ui.chatBusy = false;
  sessionStorage.setItem('es_chat', JSON.stringify(ui.chat.filter((m) => !m.pending).slice(-30).map(({ reveal, ...m }) => m)));
  if (ui.chatSessao) sessionStorage.setItem('es_chat_sessao', ui.chatSessao);
  refreshChat();
}

function refreshChat() {
  const log = $('#chat-log');
  if (!log) return;
  log.innerHTML = ui.chat.map(chatMessage).join('') || empty('Escolha uma sugestão ou escreva sua pergunta.');
  log.scrollTop = log.scrollHeight;
  const ultima = ui.chat.at(-1);
  if (!ultima?.reveal) return;
  delete ultima.reveal;
  const el = log.querySelector('.chat-msg.bot:last-child .chat-text');
  if (!el || REDUCED()) return;
  // A resposta só chega depois do guardrail; aqui ela é exibida aos poucos, sem alterar o texto validado.
  const partes = ultima.text.split(/(\s+)/);
  const passo = Math.max(1, Math.ceil(partes.length / 45));
  let n = 0;
  el.textContent = '';
  const timer = setInterval(() => {
    n += passo;
    el.textContent = partes.slice(0, n).join('');
    log.scrollTop = log.scrollHeight;
    if (n >= partes.length || !el.isConnected) { clearInterval(timer); el.textContent = ultima.text; }
  }, 22);
}
