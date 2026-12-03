/* Separação guiada (picking FEFO no celular). */
'use strict';

// ---------------------------------------------------------------------------
// Separação guiada (picking FEFO no celular)
// ---------------------------------------------------------------------------
const pickKey = (id) => `es_picking_${id}`;
const pickState = (id) => { try { return JSON.parse(localStorage.getItem(pickKey(id)) || '{}'); } catch { return {}; } };
const savePick = () => localStorage.setItem(pickKey(ui.picking.id), JSON.stringify(ui.picking.s));
const normCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function pickQueueCard(o) {
  const feitos = Object.values(pickState(o.id)).filter((x) => x.ok).length;
  const atrasado = o.entrega_prevista_em && String(o.entrega_prevista_em).slice(0, 10) <= todayISO();
  return `<a class="pick-card" href="#/separacao?pedido=${o.id}">
    <div class="ticket-top"><span class="ticket-id">${esc(o.numero)}</span>${badge(`Entrega ${short(o.entrega_prevista_em)}`, atrasado ? 'red' : 'amber')}</div>
    <strong>${esc(o.cliente_nome || 'Pedido')}</strong>
    <span class="cell-muted">${plural((o.itens || []).length, 'item', 'itens')}${feitos ? ` · ${plural(feitos, 'lote conferido', 'lotes conferidos')}` : ''}</span>
    <span class="pick-card-go">${feitos ? 'Continuar' : 'Iniciar'} separação ${icon('arrow')}</span>
  </a>`;
}

/** Peso esperado em gramas: itens vendidos em kg usam a própria quantidade; os demais, a gramatura da apresentação ("400 g"). */
function pesoEsperado(p, quantidadeMilesimos) {
  if (!p) return null;
  if (p.unidade === 'kg') return Math.round(quantidadeMilesimos);
  const m = /(\d+(?:[.,]\d+)?)\s*(kg|g)\b/i.exec(`${p.apresentacao || ''} ${p.nome}`);
  if (!m) return null;
  const gramas = Number(m[1].replace(',', '.')) * (m[2].toLowerCase() === 'kg' ? 1000 : 1);
  return Math.round((gramas * quantidadeMilesimos) / 1000);
}

async function viewPicking() {
  const id = Number(new URLSearchParams(location.hash.split('?')[1] || '').get('pedido'));
  if (!id) {
    ui.picking = null;
    const fila = await api('/api/pedidos?status=separacao');
    return pageHeading('ALMOXARIFADO · NA TULHA', 'Separação guiada', 'Confira cada lote reservado pelo código da etiqueta e pela balança antes de liberar o pedido para a porteira. Pensado para o celular.')
      + (fila.length ? `<div class="pick-queue">${fila.map(pickQueueCard).join('')}</div>` : empty('Nenhum pedido em Na Tulha (Separação) agora.'))
      + `<div class="note">${icon('compass')} Os lotes vêm da reserva FEFO feita quando o pedido entrou em Na Tulha. O progresso fica salvo neste aparelho até o pedido seguir para a porteira.</div>`;
  }
  const o = await api(`/api/pedidos/${id}`);
  ui.picking = { id, o, aloc: (o.alocacoes || []).filter((a) => a.status === 'reservada'), s: pickState(id) };
  return `<div class="pick-page" id="pick-root">${pickingHtml()}</div>`;
}

function pickItem(a, i) {
  const st = ui.picking.s[a.id] || {};
  const item = ui.picking.o.itens.find((x) => x.id === a.item_pedido_id);
  const esperado = pesoEsperado(produto(a.produto_id), a.quantidade_milesimos);
  const dias = a.validade_em ? Math.round((new Date(`${String(a.validade_em).slice(0, 10)}T12:00:00`) - new Date(`${todayISO()}T12:00:00`)) / 864e5) : null;
  const peso = st.peso ? ` · ${st.peso.aferido} g ${st.peso.valido ? '(dentro de ±5%)' : `(divergência de ${st.peso.diff}%: ${esc(st.peso.justificativa)})`}` : ' · sem pesagem';
  return `<li class="pick-item${st.ok ? ' done' : ''}" id="pick-${a.id}">
    <div class="pick-item-head">${productThumb(a.produto_id, a.nome_snapshot)}
      <div><strong>${esc(a.nome_snapshot)}</strong><span class="cell-muted">${qtd(a.quantidade_milesimos, item?.unidade_snapshot)}${item?.refrigerado ? ' · ❄ refrigerado' : ''}</span></div>
      ${st.ok ? `<span class="pick-step ok">${icon('check')}</span>` : `<span class="pick-step">${i + 1}</span>`}</div>
    <div class="pick-lot">
      <div><span class="field-label">Lote reservado</span><code class="pick-code">${esc(a.codigo)}</code></div>
      <div><span class="field-label">Local</span><b>${esc(a.localizacao || '—')}</b></div>
      <div><span class="field-label">Validade</span><b>${a.validade_em ? `${date(a.validade_em)} · ${plural(dias, 'dia', 'dias')}` : 'Indeterminada'}</b></div>
    </div>
    ${st.ok ? `<p class="pick-done-note">${icon('check')} Lote conferido${peso} <button class="text-link" data-action="pick-undo" data-id="${a.id}">Desfazer</button></p>` : `
    <form class="pick-form" data-pick="${a.id}" novalidate>
      <div class="pick-scan">
        <label>Código da etiqueta<input name="codigo" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Leia ou digite o código"></label>
        <button type="button" class="btn soft" data-action="pick-scan" data-id="${a.id}">${icon('camera')}Ler pela câmera</button>
      </div>
      <details class="pick-weight"${esperado ? ' open' : ''}><summary>${icon('scale')}Conferir peso${esperado ? '' : ' (opcional)'}</summary>
        <div class="form-grid">
          <label>Esperado (g)<input name="esperado" type="number" min="1" inputmode="numeric" value="${esperado || ''}" data-pick-weight></label>
          <label>Aferido na balança (g)<input name="aferido" type="number" min="1" inputmode="numeric" data-pick-weight></label>
          <label class="wide" data-just hidden>Justificativa da divergência<input name="justificativa" maxlength="200" placeholder="Ex.: peça maior, cliente avisado"></label>
        </div>
        <div class="pick-weight-result" aria-live="polite"></div>
      </details>
      <div class="form-error" role="alert"></div>
      <button class="btn primary submit-wide" type="submit">${icon('check')}Confirmar lote</button>
    </form>`}
  </li>`;
}

function pickingHtml() {
  const { o, aloc, s } = ui.picking;
  const feitos = aloc.filter((a) => s[a.id]?.ok).length;
  const pct = aloc.length ? Math.round((feitos / aloc.length) * 100) : 0;
  const pode = o.status === 'separacao' && aloc.length > 0 && feitos === aloc.length && canMove('pronto');
  return `
    <div class="pick-head">
      <a class="text-link" href="#/separacao">← Fila de separação</a>
      <div class="eyebrow">NA TULHA · SEPARAÇÃO GUIADA</div>
      <h1>${esc(o.numero)} · ${esc(o.cliente_nome)}</h1>
      <p class="subtitle">Entrega em ${date(o.entrega_prevista_em)} · ${plural(aloc.length, 'lote reservado', 'lotes reservados')} pela regra FEFO</p>
      <div class="pick-progress" role="progressbar" aria-label="Lotes conferidos" aria-valuemin="0" aria-valuemax="${aloc.length}" aria-valuenow="${feitos}"><i style="width:${pct}%"></i></div>
    </div>
    ${o.status !== 'separacao' ? `<div class="note amber">Este pedido está em <strong>${esc(STATUS[o.status]?.[0] || o.status)}</strong>. A separação guiada vale para pedidos em Na Tulha (Separação).</div>` : ''}
    ${o.status === 'separacao' && !aloc.length ? '<div class="note red">Nenhum lote reservado para este pedido. Abra o pedido no quadro para conferir a reserva.</div>' : ''}
    <ol class="pick-list">${aloc.map(pickItem).join('')}</ol>
    <div class="pick-bar">
      <span><b>${feitos}</b> de ${aloc.length} ${aloc.length === 1 ? 'lote conferido' : 'lotes conferidos'}</span>
      <button class="btn primary" data-action="pick-finish" ${pode ? '' : 'disabled'}>${icon('check')}Pronto na Porteira</button>
    </div>`;
}

function redrawPicking(focusNext = false) {
  const root = $('#pick-root');
  if (!root) return;
  root.innerHTML = pickingHtml();
  if (focusNext) {
    const next = root.querySelector('.pick-form input[name=codigo]');
    if (next) { next.closest('.pick-item').scrollIntoView({ block: 'center', behavior: REDUCED() ? 'auto' : 'smooth' }); next.focus({ preventScroll: true }); }
  }
}

async function checkPickWeight(form) {
  const esperado = Number(form.esperado.value);
  const aferido = Number(form.aferido.value);
  const box = form.querySelector('.pick-weight-result');
  const just = form.querySelector('[data-just]');
  if (!esperado || !aferido) { box.innerHTML = ''; just.hidden = true; return null; }
  const r = await api('/api/estoque/conferencia-peso', { method: 'POST', body: { peso_esperado_gramas: esperado, peso_aferido_gramas: aferido } }).catch(() => null);
  if (!r) return null;
  box.innerHTML = `<div class="note ${r.valido ? '' : 'red'}">${r.valido ? '✓' : '⚠️'} ${esc(r.mensagem)} · diferença de ${r.diffPercent}% (${r.divergenciaGramas} g)</div>`;
  just.hidden = r.valido;
  return r;
}

function pickError(form, msg) {
  formError(form, msg);
  form.codigo.focus({ preventScroll: true });
  form.querySelector('.form-error')?.scrollIntoView({ block: 'center', behavior: REDUCED() ? 'auto' : 'smooth' });
}
async function confirmPick(form) {
  const aid = Number(form.dataset.pick);
  const a = ui.picking.aloc.find((x) => x.id === aid);
  const f = formData(form);
  if (!f.codigo) return pickError(form, 'Leia ou digite o código da etiqueta do lote.');
  if (normCode(f.codigo) !== normCode(a.codigo)) {
    form.classList.remove('shake');
    void form.offsetWidth;
    form.classList.add('shake');
    return pickError(form, `A etiqueta lida (${f.codigo}) não é do lote reservado. Pela regra FEFO, separe o lote ${a.codigo} em ${a.localizacao || 'local não informado'}.`);
  }
  let peso = null;
  if (f.aferido) {
    if (!f.esperado) return pickError(form, 'Informe o peso esperado para conferir na balança.');
    const r = await checkPickWeight(form);
    if (!r) return pickError(form, 'Não foi possível conferir o peso agora.');
    if (!r.valido && !f.justificativa) return pickError(form, 'Peso fora da tolerância de ±5%. Justifique a divergência para confirmar.');
    peso = { esperado: Number(f.esperado), aferido: Number(f.aferido), valido: r.valido, diff: r.diffPercent, justificativa: f.justificativa || '' };
  }
  ui.picking.s[aid] = { ok: true, peso, em: new Date().toISOString() };
  savePick();
  if (navigator.vibrate) navigator.vibrate(30);
  redrawPicking(true);
}

async function finishPick(btn) {
  const { id, o, aloc, s } = ui.picking;
  const resumo = aloc.map((a) => {
    const p = s[a.id]?.peso;
    return `${a.codigo}${p ? (p.valido ? ` ${p.aferido} g ok` : ` ${p.aferido} g (${p.diff}%: ${p.justificativa})`) : ''}`;
  }).join('; ');
  btn.disabled = true;
  const ok = await guard(() => api(`/api/pedidos/${id}/transicao`, { method: 'POST', body: { status: 'pronto', comentario: `Separação guiada conferida: ${resumo}`.slice(0, 500) } }));
  if (!ok) { btn.disabled = false; return; }
  localStorage.removeItem(pickKey(id));
  toast(`${o.numero} conferido e pronto na porteira.`);
  location.hash = '#/separacao';
}

// Leitura de etiqueta pela câmera (BarcodeDetector, nativo no Chrome/Android; sem envio de imagem para servidores).
let scanner = null;
function stopScanner() {
  if (!scanner) return;
  scanner.stream?.getTracks().forEach((t) => t.stop());
  cancelAnimationFrame(scanner.raf);
  scanner = null;
}
async function startScanner(aid) {
  const formFor = () => document.querySelector(`.pick-form[data-pick="${aid}"]`);
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
    toast('Este navegador não lê etiquetas pela câmera. Digite o código do lote.');
    formFor()?.codigo.focus();
    return;
  }
  let formats = ['qr_code', 'code_128', 'code_39', 'ean_13', 'data_matrix'];
  try { const sup = await window.BarcodeDetector.getSupportedFormats(); formats = formats.filter((f) => sup.includes(f)); } catch { /* usa a lista padrão */ }
  openModal(modalHead('LEITURA DO LOTE', 'Aponte para a etiqueta')
    + `<div class="scanner"><video id="scan-video" playsinline muted></video><i class="scanner-frame"></i></div>
    <p class="subtitle">QR Code ou código de barras do lote. A leitura acontece no próprio aparelho.</p>
    <div class="modal-footer"><button class="btn" data-action="close">Digitar o código</button></div>`, 'drawer');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    const video = $('#scan-video');
    if (!video) { stream.getTracks().forEach((t) => t.stop()); return; }
    scanner = { stream, raf: 0 };
    video.srcObject = stream;
    await video.play();
    const detector = new window.BarcodeDetector({ formats });
    const tick = async () => {
      if (!scanner) return;
      try {
        const [code] = await detector.detect(video);
        if (code?.rawValue) {
          closeModal();
          const form = formFor();
          if (form) { form.codigo.value = code.rawValue; form.requestSubmit(); }
          return;
        }
      } catch { /* quadro sem leitura */ }
      if (scanner) scanner.raf = requestAnimationFrame(tick);
    };
    tick();
  } catch {
    closeModal();
    toast('Não foi possível acessar a câmera. Verifique a permissão ou digite o código.');
  }
}
