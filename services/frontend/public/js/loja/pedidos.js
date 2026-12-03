/* Loja do cliente: meus pedidos, acompanhamento, cotação do frete, pagamento e conversa com a equipe. */
'use strict';

const TOM = { acao: 'ambar', ok: 'verde', info: 'azul', alerta: 'vermelho', cinza: 'cinza' };
const seloSituacao = (s) => `<span class="selo ${TOM[s.tom] || 'azul'}">${esc(s.rotulo)}</span>`;

function telaPedidos() {
  const lista = loja.pedidos;
  if (!lista) return '<h1>Meus pedidos</h1><div class="carregando" aria-busy="true">Carregando seus pedidos…</div>';
  if (!lista.length) return `<h1>Meus pedidos</h1><div class="vazio">${icone('pedidos')}<p>Você ainda não fez pedidos.</p><a class="botao" href="#/">Ver produtos</a></div>`;
  return `<h1>Meus pedidos</h1><ul class="pedidos">${lista.map((p) => `
    <li><a class="pedido-cartao ${p.situacao.tom === 'acao' ? 'destaque' : ''}" href="#/pedido/${p.id}">
      <div class="pedido-topo"><b>${esc(p.numero)}</b>${seloSituacao(p.situacao)}</div>
      <p>${esc(p.situacao.descricao)}</p>
      <div class="pedido-rodape">
        <span>${dataCurta(p.criado_em)} · ${plural(p.total_itens, 'item', 'itens')}</span>
        <strong>${p.total_centavos == null ? `${brl(p.subtotal_centavos)} + frete` : brl(p.total_centavos)}</strong>
      </div>
      ${p.nao_lidas ? `<span class="nao-lidas">${icone('conversa')}${plural(p.nao_lidas, 'mensagem nova', 'mensagens novas')}</span>` : ''}
    </a></li>`).join('')}</ul>`;
}

function trilhaDoPedido(p) {
  if (p.status === 'cancelado') return '';
  return `<ol class="trilha" aria-label="Andamento do pedido">${p.etapas.map((e) => `
    <li class="${e.feita ? 'feita' : ''}" ${e.atual ? 'aria-current="step"' : ''}><span class="ponto">${e.feita ? icone('ok') : ''}</span><span>${esc(e.rotulo)}</span></li>`).join('')}</ol>`;
}

function blocoCotacao(p) {
  const c = p.cotacao;
  if (!c || !['publicada', 'aceita'].includes(c.status)) {
    if (c?.status === 'expirada' && p.pode.pedir_nova_cotacao) {
      return `<section class="bloco acao"><h2>Cotação expirada</h2><p>O prazo para confirmar passou. Peça uma nova cotação e a equipe recalcula o frete.</p>
        <button class="botao cheio" data-acao="nova-cotacao" data-id="${p.id}">Pedir nova cotação</button></section>`;
    }
    return '';
  }
  const linhas = [
    ['Produtos', brl(p.subtotal_centavos)],
    [`Frete · ${esc(c.modalidade)}`, c.frete_centavos ? brl(c.frete_centavos) : 'Grátis'],
    c.adicional_centavos ? ['Personalização', brl(c.adicional_centavos)] : null,
    c.desconto_centavos ? ['Desconto', `− ${brl(c.desconto_centavos)}`] : null,
  ].filter(Boolean);
  return `<section class="bloco ${p.pode.aceitar ? 'acao' : ''}" aria-labelledby="t-cot">
    <h2 id="t-cot">${c.status === 'aceita' ? 'Valores do pedido' : 'Cotação da equipe'}</h2>
    <dl class="totais">${linhas.map(([r, v]) => `<div><dt>${r}</dt><dd>${v}</dd></div>`).join('')}
      <div class="total"><dt>Total</dt><dd>${brl(c.total_centavos)}</dd></div></dl>
    ${c.prazo_entrega_dias != null ? `<p class="apoio">${icone('caminhao')}Entrega em até ${plural(c.prazo_entrega_dias, 'dia útil', 'dias úteis')} depois ${p.sem_cobranca ? 'da aprovação' : 'do pagamento'}.</p>` : ''}
    ${c.observacao ? `<p class="nota-equipe">${esc(c.observacao)}</p>` : ''}
    ${p.pode.aceitar ? `
      <p class="apoio">${icone('relogio')}Válida até ${dataHora(c.valida_ate)}.</p>
      ${p.sem_cobranca ? '<p class="apoio">Demonstração: ao aceitar, o pedido é aprovado na hora e nenhum pagamento é cobrado.</p>' : ''}
      <button class="botao cheio grande" data-acao="aceitar" data-id="${p.id}" data-revisao="${c.revisao}">${p.sem_cobranca ? 'Aceitar e confirmar o pedido' : 'Aceitar e ir para o pagamento'}</button>
      ${p.pode.pedir_nova_cotacao ? `<button class="botao texto" data-acao="nova-cotacao" data-id="${p.id}">Pedir outra cotação</button>` : ''}` : ''}
  </section>`;
}

function blocoPagamento(p) {
  const pg = p.pagamento;
  const c = pg?.cobranca;
  if (p.sem_cobranca) {
    // Demonstração: não houve pagamento. O bloco só aparece depois do aceite, para registrar a aprovação.
    return pg?.selo === 'pago' ? `<section class="bloco pago"><h2>${icone('ok')}Pedido aprovado</h2>
      <p>Aprovação automática da demonstração: nenhum pagamento foi cobrado. Obrigado pela compra!</p></section>` : '';
  }
  if (pg?.selo === 'pago' || c?.status === 'paga') {
    return `<section class="bloco pago"><h2>${icone('ok')}Pagamento confirmado</h2>
      <p>${c?.meio ? `Recebido por ${c.meio === 'pix' ? 'Pix' : 'cartão'}. ` : ''}Obrigado pela compra!</p>
      ${c?.recibo_url ? `<a class="botao suave pequeno" href="${esc(c.recibo_url)}" target="_blank" rel="noopener noreferrer">${icone('recibo')}Ver comprovante</a>` : ''}</section>`;
  }
  if (!p.pode.pagar) return '';
  if (pg.modo === 'infinitepay') {
    if (c?.checkout_url) {
      return `<section class="bloco acao"><h2>Pagamento</h2>
        <p>Pague ${brl(c.valor_centavos)} por <b>Pix</b> ou <b>cartão</b> na página segura da InfinitePay. Você volta para cá no fim.</p>
        <a class="botao cheio grande" href="${esc(c.checkout_url)}" rel="noopener">${icone('cadeado')}Pagar ${brl(c.valor_centavos)}</a>
        <p class="apoio">A confirmação aparece aqui em instantes. Se pagou e o pedido não mudou, toque em “Já paguei”.</p>
        <button class="botao texto" data-acao="atualizar-pedido" data-id="${p.id}">Já paguei</button></section>`;
    }
    return `<section class="bloco acao"><h2>Pagamento</h2><p>Não conseguimos gerar o link de pagamento agora.</p>
      <button class="botao cheio" data-acao="gerar-link" data-id="${p.id}">Tentar de novo</button>
      <p class="apoio">Se continuar, avise a equipe pela conversa abaixo.</p></section>`;
  }
  return `<section class="bloco acao"><h2>Pagamento</h2>
    <p>Total a pagar: <b>${brl(p.total_centavos)}</b>. A equipe envia a chave Pix ou o link do cartão pela conversa abaixo e confirma o recebimento aqui.</p></section>`;
}

function conversaHtml(p) {
  const msgs = p.mensagens || [];
  return `<section class="bloco conversa" aria-labelledby="t-conv">
    <h2 id="t-conv">${icone('conversa')}Conversa com a equipe</h2>
    <p class="apoio">Atendimento por pessoas da loja${loja.config?.atendimento ? `, de segunda a sexta, das ${loja.config.atendimento.inicio} às ${loja.config.atendimento.fim}` : ''}. Para receitas e dicas, use o assistente.</p>
    <ol class="mensagens" id="mensagens" aria-live="polite">${msgs.length ? msgs.map((m) => `
      <li class="msg ${m.autor_tipo}">
        ${m.autor_tipo === 'sistema' ? '' : `<span class="msg-autor">${m.autor_tipo === 'cliente' ? 'Você' : `${esc(m.autor_nome || 'Equipe')} · Encantos da Serra`}</span>`}
        <p>${esc(m.texto)}</p><time datetime="${esc(m.criado_em)}">${dataHora(m.criado_em)}</time>
      </li>`).join('') : '<li class="msg sistema"><p>Nenhuma mensagem ainda.</p></li>'}</ol>
    <form data-form="mensagem" data-id="${p.id}" class="escrever">
      <label class="so-leitor" for="texto">Mensagem para a equipe</label>
      <textarea id="texto" name="texto" rows="1" maxlength="2000" placeholder="Escreva para a equipe…" required></textarea>
      <button class="botao" type="submit" aria-label="Enviar mensagem">${icone('enviar')}</button></form>
  </section>`;
}

function telaPedido(id) {
  const p = loja.pedido;
  if (!p || p.id !== Number(id)) return '<a class="voltar" href="#/pedidos">' + icone('voltar') + 'Meus pedidos</a><div class="carregando" aria-busy="true">Carregando o pedido…</div>';
  const e = p.endereco;
  return `
    <a class="voltar" href="#/pedidos">${icone('voltar')}Meus pedidos</a>
    <header class="pedido-cabeca">
      <div><h1>Pedido ${esc(p.numero)}</h1><span class="apoio">Feito em ${dataHora(p.criado_em)}</span></div>
      ${seloSituacao(p.situacao)}
    </header>
    <p class="situacao ${TOM[p.situacao.tom] || ''}">${esc(p.situacao.descricao)}</p>
    ${trilhaDoPedido(p)}
    ${blocoPagamento(p)}
    ${blocoCotacao(p)}
    ${conversaHtml(p)}
    <section class="bloco" aria-labelledby="t-itens">
      <h2 id="t-itens">Itens</h2>
      <ul class="itens">${p.itens.map((i) => `<li><span>${esc(String(i.quantidade_milesimos / 1000).replace('.', ','))}${i.unidade === 'kg' ? ' kg' : '×'} ${esc(i.nome)}</span><b>${brl(i.subtotal_centavos)}</b></li>`).join('')}</ul>
      ${p.total_centavos == null ? `<dl class="totais"><div><dt>Produtos</dt><dd>${brl(p.subtotal_centavos)}</dd></div><div><dt>Frete</dt><dd class="pendente">A calcular pela equipe</dd></div></dl>` : ''}
      ${p.personalizacao ? `<p class="nota-equipe"><b>Personalização:</b> ${esc(p.personalizacao.descricao)}${p.personalizacao.texto_cartao ? ` · Cartão: “${esc(p.personalizacao.texto_cartao)}”` : ''}</p>` : ''}
      ${e ? `<p class="apoio">${icone('caminhao')}${esc(e.logradouro)}, ${esc(e.numero)}${e.complemento ? `, ${esc(e.complemento)}` : ''} · ${esc(e.bairro)} · ${esc(e.cidade)}/${esc(e.uf)} · CEP ${esc(e.cep)}</p>` : ''}
    </section>
    ${p.pode.cancelar ? `<button class="botao texto perigo" data-acao="cancelar-pedido" data-id="${p.id}">${p.pagamento?.selo === 'pago' ? 'Pedir cancelamento' : 'Cancelar pedido'}</button>` : ''}`;
}

// ---------------------------------------------------------------------------
// Carga e atualização periódica (a conversa e a etapa mudam sem o cliente recarregar)
// ---------------------------------------------------------------------------
async function carregarResumo() {
  if (!logado()) { loja.resumo = null; return; }
  try { loja.resumo = await api('/api/loja/resumo'); } catch { /* o contador é acessório */ }
  renderTopo(); renderBarra();
}

async function carregarPedidos() {
  loja.pedidos = await api('/api/loja/pedidos');
  if (rota().nome === 'pedidos') pintar();
}

/** Recarrega o pedido aberto. Sem mudança no conteúdo, a tela não é redesenhada (o texto em digitação fica intacto). */
async function carregarPedido(id, { silencioso = false } = {}) {
  const novo = await api(`/api/loja/pedidos/${Number(id)}`);
  const mudou = JSON.stringify(novo) !== JSON.stringify(loja.pedido);
  loja.pedido = novo;
  if (!mudou && silencioso) return;
  if (rota().nome === 'pedido' && Number(rota().parametro) === novo.id) {
    const campo = $('#texto');
    const rascunho = campo?.value || '';
    const focado = document.activeElement === campo;
    pintar({ manterRolagem: silencioso });
    const depois = $('#texto');
    if (depois && rascunho) { depois.value = rascunho; if (focado) depois.focus(); }
    const lista = $('#mensagens');
    if (lista) lista.scrollTop = lista.scrollHeight;
  }
  carregarResumo();
}

let rondaTimer = null;
function agendarRonda() {
  clearInterval(rondaTimer);
  rondaTimer = setInterval(() => {
    if (document.hidden || !logado()) return;
    const r = rota();
    if (r.nome === 'pedido') carregarPedido(r.parametro, { silencioso: true }).catch(() => {});
    else if (r.nome === 'pedidos') carregarPedidos().catch(() => {});
    else carregarResumo();
  }, 20000);
}

/** Volta do checkout da InfinitePay: os dados da URL só valem depois que o servidor confirma o pagamento. */
async function tratarRetornoDoPagamento() {
  const retorno = ler(CHAVE_RETORNO, sessionStorage);
  if (!retorno || !logado()) return;
  gravar(CHAVE_RETORNO, null, sessionStorage);
  try {
    const r = await api('/api/loja/pagamentos/retorno', { method: 'POST', body: retorno });
    avisar(r.pago ? 'Pagamento confirmado. Obrigado!' : 'Ainda não recebemos a confirmação do pagamento. Ela aparece no pedido assim que chegar.');
    if (r.pedido_id) ir(`/pedido/${r.pedido_id}`);
  } catch (err) {
    avisar(err.status === 404 ? 'Não encontramos este pagamento na sua conta.' : err.message);
    ir('/pedidos');
  }
}
