/* Loja do cliente: assistente de produtos (receitas, combinações, preparo e dúvidas). Respostas automáticas, separado da conversa com a equipe. */
'use strict';

const assistente = {
  aberto: false,
  mensagens: ler(CHAVE_ASSISTENTE, sessionStorage) || [],
  produtoId: null, familia: null, esperando: false,
};
const SUGESTOES_INICIAIS = ['Sugere uma receita com queijo Canastra?', 'O que combina com provolone?', 'O que levar para um churrasco?', 'Como conservar o queijo?'];

function guardarConversa() {
  gravar(CHAVE_ASSISTENTE, assistente.mensagens.slice(-20), sessionStorage);
}

function respostaHtml(m) {
  const itens = (m.relacionados || []).map((p) => `
    <a class="mini-produto" href="#/produto/${esc(p.slug)}" data-acao="fechar-assistente-e-ir">
      <span>${esc(p.nome)}</span><b>${brl(p.preco_centavos)}${p.unidade === 'kg' ? '/kg' : ''}</b><small>${p.disponivel ? 'Pronta entrega' : 'Sob encomenda'}</small></a>`).join('');
  return `<li class="msg equipe assistente-msg"><p>${esc(m.texto)}</p>${itens ? `<div class="mini-produtos">${itens}</div>` : ''}</li>`;
}

function assistenteHtml() {
  const a = assistente;
  const ultima = [...a.mensagens].reverse().find((m) => m.de === 'assistente');
  const sugestoes = a.mensagens.length ? (ultima?.sugestoes || []) : SUGESTOES_INICIAIS;
  const contexto = a.produtoId ? produtoPorId(a.produtoId) : null;
  return `<div class="folha-fundo" data-acao="fechar-assistente"></div>
    <section class="folha" role="dialog" aria-modal="true" aria-labelledby="t-assist">
      <header><div><h2 id="t-assist">${icone('faisca')}Assistente de produtos</h2>
        <p>Respostas automáticas sobre receitas, combinações e produtos. Para falar com a equipe, use a conversa do pedido.</p></div>
        <button class="icone-botao" data-acao="fechar-assistente" aria-label="Fechar assistente">${icone('fechar')}</button></header>
      ${contexto ? `<p class="contexto">Falando sobre: <b>${esc(contexto.nome)}</b></p>` : ''}
      <ol class="mensagens" id="assistente-mensagens" aria-live="polite">
        ${a.mensagens.length ? a.mensagens.map((m) => (m.de === 'cliente' ? `<li class="msg cliente"><p>${esc(m.texto)}</p></li>` : respostaHtml(m))).join('')
    : '<li class="msg sistema"><p>Pergunte como preparar, o que combina ou como guardar um produto. Não dou orientação de saúde nem informo ingredientes que não estejam no rótulo.</p></li>'}
        ${a.esperando ? '<li class="msg equipe digitando" aria-label="Procurando a resposta"><span></span><span></span><span></span></li>' : ''}
      </ol>
      ${sugestoes.length ? `<div class="trilho sugestoes">${sugestoes.map((s) => `<button class="ficha" data-acao="perguntar" data-texto="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}
      <form data-form="assistente" class="escrever">
        <label class="so-leitor" for="pergunta">Sua pergunta</label>
        <input id="pergunta" name="pergunta" maxlength="400" placeholder="Ex.: posso fritar o provolone?" autocomplete="off" enterkeyhint="send" required>
        <button class="botao" type="submit" aria-label="Enviar pergunta" ${a.esperando ? 'disabled' : ''}>${icone('enviar')}</button>
      </form>
    </section>`;
}

function pintarAssistente({ foco = false } = {}) {
  const raiz = $('#folha-root');
  if (!assistente.aberto) { raiz.innerHTML = ''; document.body.classList.remove('com-folha'); return; }
  raiz.innerHTML = assistenteHtml();
  document.body.classList.add('com-folha');
  // Depois de uma resposta, a leitura começa na pergunta que a originou — e não no fim de uma receita longa.
  const lista = $('#assistente-mensagens');
  const perguntas = lista.querySelectorAll('.msg.cliente');
  const ultima = perguntas[perguntas.length - 1];
  lista.scrollTop = ultima && !assistente.esperando ? ultima.offsetTop - lista.offsetTop - 4 : lista.scrollHeight;
  if (foco) $('#pergunta')?.focus();
}

function abrirAssistente(produtoId = null) {
  assistente.aberto = true;
  if (produtoId) { assistente.produtoId = Number(produtoId); assistente.familia = null; }
  else if (rota().nome !== 'produto') assistente.produtoId = null;
  pintarAssistente({ foco: !('ontouchstart' in window) }); // no celular, não abre o teclado por cima das sugestões
}
function fecharAssistente() {
  assistente.aberto = false;
  pintarAssistente();
  $('#botao-assistente')?.focus();
}

async function perguntar(texto) {
  const pergunta = String(texto || '').trim();
  if (pergunta.length < 2 || assistente.esperando) return;
  assistente.mensagens.push({ de: 'cliente', texto: pergunta });
  assistente.esperando = true;
  pintarAssistente();
  try {
    const r = await api('/api/loja/assistente', { method: 'POST', body: { pergunta, produto_id: assistente.produtoId, familia: assistente.familia } });
    assistente.mensagens.push({ de: 'assistente', texto: r.answer, relacionados: r.produtos_relacionados || [], sugestoes: r.sugestoes || [] });
    // A resposta vira o contexto da próxima pergunta ("e como conservar?").
    if (r.produto?.id) assistente.produtoId = r.produto.id;
    else if (r.familia) { assistente.familia = r.familia; if (rota().nome !== 'produto') assistente.produtoId = null; }
  } catch (err) {
    assistente.mensagens.push({ de: 'assistente', texto: err.status === 429 ? 'Muitas perguntas em pouco tempo. Aguarde um minuto e tente de novo.' : 'O assistente está indisponível agora. Tente de novo em instantes.', sugestoes: [] });
  }
  assistente.esperando = false;
  guardarConversa();
  pintarAssistente({ foco: !('ontouchstart' in window) });
}
