/* Formulário público. */
'use strict';

// ---------------------------------------------------------------------------
// Formulário público
// ---------------------------------------------------------------------------
function publicPage() {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const canal = Number(params.get('canal')) || 1;
  const e = state.empresa;
  return `
  <main class="public" id="conteudo" tabindex="-1">
    <header class="public-header">
      <a class="public-brand" href="#/solicitar">${officialLogo('public-logo')}<span>encantos da serra<small>CIRCUITO ESTRADA REAL</small></span></a>
      ${e ? `<address class="header-contacts" aria-label="Contato do Empório">${contactItems()}</address>` : ''}
      <a class="text-link" href="#/${state.token ? 'visao-geral' : 'login'}">Área da equipe ${icon('arrow')}</a>
    </header>
    <div class="public-content" id="public-content">
      <div class="eyebrow">DA NOSSA SERRA PARA SUA MESA</div>
      <h1>O seu próximo encanto começa aqui.</h1>
      <p class="subtitle">Escolha suas iguarias mineiras ou encomende uma cesta personalizada. Recebemos sua solicitação e combinamos valores, frete e pagamento no canal que você preferir.</p>
      <p class="subtitle"><a class="text-link" href="loja.html">Ver todos os produtos na loja ${icon('arrow')}</a></p>
      <form id="public-form" class="public-form" novalidate>
        <div class="form-grid">
          <label class="wide">Seu nome ou razão social<input name="nome" required maxlength="100" placeholder="Como podemos chamar você?" autocomplete="name"></label>
          <label>Telefone / WhatsApp<input name="telefone" maxlength="30" placeholder="(31) 99999-9999" autocomplete="tel"></label>
          <label>E-mail<input name="email" type="email" maxlength="120" placeholder="Opcional se informar telefone" autocomplete="email"></label>
          <label>Tipo de compra<select name="tipo"><option value="B2C">Consumo ou presente (varejo)</option><option value="B2B">Para o meu negócio (empório / pousada)</option></select></label>
          <label>Canal de atendimento<select name="canal_id">${state.canais.map((c) => `<option value="${c.id}" ${c.id === canal ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>
          <label>Data desejada para entrega<input type="date" name="entrega_desejada_em" min="${todayISO()}"></label>
          <label>Tipo de pedido<select name="kind"><option value="padrao">Iguarias do catálogo oficial</option><option value="personalizado">Cesta ou kit personalizado artesanal</option></select></label>
        </div>
        <div class="modal-section"><h3 class="form-section-title">Quais iguarias você deseja?</h3>
          <div id="form-items">${itemRow(params.get('produto') || state.produtos[0]?.id)}</div>
          <button type="button" class="text-link" data-action="add-item">${icon('plus')} Adicionar outro produto</button></div>
        <div class="form-grid form-gap">
          <label class="wide" data-custom-field hidden>Detalhes da personalização<textarea name="personalizacao" maxlength="1000" placeholder="Conte sobre a ocasião, embalagem, cartão manuscrito ou cuidados especiais"></textarea></label>
          <label>Forma de pagamento sugerida<select name="meio_pagamento"><option value="pix">Pix</option><option value="cartao">Cartão de crédito</option><option value="dinheiro">Dinheiro</option><option value="prazo">A prazo comercial (B2B, sob aprovação)</option></select></label>
          <label class="wide">Observações<textarea name="observacoes" maxlength="1000" placeholder="Detalhes para a entrega ou instruções especiais"></textarea></label>
        </div>
        <div class="form-total"><span>Subtotal estimado (preços de varejo)</span><strong data-total>${brl(0)}</strong></div>
        <div class="form-error" role="alert"></div>
        <button class="btn primary submit-wide" type="submit">Enviar solicitação ao empório ${icon('arrow')}</button>
        <p class="form-disclaimer">A equipe confirma disponibilidade, frete e pagamento pelo seu contato antes de qualquer cobrança.</p>
      </form>
    </div>
  </main>`;
}

async function submitPublic(form) {
  const f = formData(form);
  const itens = readItems(form);
  if (!f.nome) return formError(form, 'Informe seu nome.');
  if (!f.telefone && !f.email) return formError(form, 'Informe telefone ou e-mail para contato.');
  if (!itens.length) return formError(form, 'Selecione ao menos um produto.');
  if (f.kind === 'personalizado' && !f.personalizacao) return formError(form, 'Descreva a personalização desejada.');
  form.dataset.chave ||= uuid();
  try {
    const r = await api('/api/publico/pedidos', {
      method: 'POST', auth: false,
      body: { nome: f.nome, telefone: f.telefone, email: f.email, tipo: f.tipo, canal_id: Number(f.canal_id), entrega_desejada_em: f.entrega_desejada_em || null, meio_pagamento: f.meio_pagamento, personalizacao: f.kind === 'personalizado' ? f.personalizacao : '', observacoes: f.observacoes, itens, chave_idempotencia: form.dataset.chave },
    });
    $('#public-content').innerHTML = `<div class="success-card"><div class="success-icon">${icon('check')}</div><div class="eyebrow">SOLICITAÇÃO RECEBIDA</div><h2>Protocolo ${esc(r.protocolo)}</h2>
      <p>${esc(r.mensagem)}</p><p class="micro">Total estimado ${brl(r.total_estimado_centavos)}${r.entrega_prevista_em ? ` · entrega desejada em ${date(r.entrega_prevista_em)}` : ''}</p>
      <div class="actions"><a class="btn primary" href="#/solicitar" data-action="public-again">Fazer outro pedido</a>${state.empresa ? extLink(state.empresa.whatsapp_url, 'Falar no WhatsApp', 'btn') : ''}</div></div>`;
    window.scrollTo(0, 0);
  } catch (err) { formError(form, err.message); }
}
