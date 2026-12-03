/* Central de avisos: gerados pela API a cada 15 minutos (faturas, validade, estoque mínimo e pedidos prontos). */
'use strict';

const AVISO_ICONE = { fatura_vencendo: 'wallet', fatura_vencida: 'wallet', lote_validade: 'clock', estoque_minimo: 'box', pedido_pronto: 'check' };
const AVISO_TOM = { critico: 'red', atencao: 'amber', info: '' };

function avisoLink(a) {
  if (a.entidade === 'conta') return `<button class="text-link" data-action="aviso-abrir" data-id="${a.id}" data-go="conta" data-ref="${a.entidade_id}">Ver fatura ${icon('arrow')}</button>`;
  if (a.entidade === 'pedido') return `<button class="text-link" data-action="aviso-abrir" data-id="${a.id}" data-go="order" data-ref="${a.entidade_id}">Abrir pedido ${icon('arrow')}</button>`;
  if (can('estoque:ver')) return `<button class="text-link" data-action="aviso-abrir" data-id="${a.id}" data-go="estoque">${a.entidade === 'lote' ? 'Conferir lote' : 'Abrir estoque'} ${icon('arrow')}</button>`;
  return '';
}

function avisoRow(a) {
  return `<div class="alert-row aviso${a.lido ? ' lido' : ''}"><div class="alert-symbol ${AVISO_TOM[a.severidade]}">${icon(AVISO_ICONE[a.tipo] || 'bell')}</div>
    <div><strong>${a.lido ? '' : '<i class="aviso-novo" aria-label="Não lido"></i>'}${esc(a.titulo)}</strong><p>${esc(a.detalhe)}</p>
      <small class="cell-muted">${datetime(a.criado_em)}</small>${avisoLink(a)}</div></div>`;
}

async function avisosModal() {
  const lista = await guard(() => api('/api/avisos'));
  if (!lista) return;
  const novos = lista.filter((a) => !a.lido);
  const lidos = lista.filter((a) => a.lido);
  const admin = perfil() === 'administrador';
  openModal(modalHead('CENTRAL DE AVISOS', esc(state.user.perfil_nome))
    + `<div class="aviso-toolbar">
        <span class="micro">${novos.length ? plural(novos.length, 'aviso novo', 'avisos novos') : 'Nenhum aviso novo'} · atualizados a cada 15 minutos</span>
        <span class="actions">${novos.length ? `<button class="btn soft small" data-action="avisos-lidos">${icon('check')}Marcar todos como lidos</button>` : ''}
        ${admin ? `<button class="btn soft small" data-action="avisos-gerar">${icon('clock')}Verificar agora</button><button class="btn soft small" data-action="avisos-envios">${icon('message')}Fila de envios</button>` : ''}</span>
      </div>
      ${novos.length ? `<div class="alert-list">${novos.map(avisoRow).join('')}</div>` : ''}
      ${lidos.length ? `<div class="modal-section"><h3>Já lidos</h3><div class="alert-list">${lidos.map(avisoRow).join('')}</div></div>` : ''}
      ${lista.length ? '' : empty('Nenhum aviso aberto para este perfil. Quando uma fatura estiver para vencer, um lote chegar perto da validade ou um pedido ficar pronto, ele aparece aqui.')}
      ${isClient() ? '<p class="subtitle">Os avisos da sua empresa também podem chegar por e-mail e WhatsApp, pelos contatos do cadastro.</p>' : ''}`);
}

async function marcarAvisos(ids) {
  const r = await guard(() => api('/api/avisos/lidos', { method: 'POST', body: ids ? { ids } : {} }));
  if (!r) return;
  state.avisos = await api('/api/avisos/contagem').catch(() => state.avisos);
  const sino = $('.header-button.bell');
  if (sino) sino.outerHTML = bellButton();
}

async function avisosEnviosModal() {
  const r = await guard(() => api('/api/avisos/envios'));
  if (!r) return;
  const STATUS_ENVIO = { pendente: ['Na fila', 'gray'], enviado: ['Enviado', 'green'], falhou: ['Falhou', 'red'], sem_provedor: ['Sem provedor', 'amber'] };
  openModal(modalHead('AVISOS PARA CLIENTES', 'Fila de e-mail e WhatsApp')
    + (r.provedor_configurado ? '' : '<div class="note amber">Nenhum provedor configurado: os envios ficam registrados aqui, mas nada sai do sistema. Defina <code>AVISOS_WEBHOOK_URL</code> na API (por exemplo, um fluxo do n8n ou Zapier ligado ao e-mail e ao WhatsApp).</div>')
    + (r.envios.length ? `<div class="table-wrap"><table class="envios-table"><thead><tr><th>Aviso</th><th>Para</th><th>Situação</th></tr></thead><tbody>
      ${r.envios.map((e) => `<tr><td>${esc(e.titulo)}<span class="cell-muted">${datetime(e.enviado_em || e.criado_em)}${e.erro && e.status === 'falhou' ? ` · ${esc(e.erro)}` : ''}</span></td>
        <td>${e.canal === 'email' ? 'E-mail' : 'WhatsApp'}<span class="cell-muted envio-destino">${esc(e.destino)}</span></td>
        <td>${badge(...(STATUS_ENVIO[e.status] || [e.status, 'gray']))}</td></tr>`).join('')}
    </tbody></table></div>` : empty('Nenhum envio gerado ainda.'))
    + `<div class="modal-footer"><button class="btn" data-action="alerts">${icon('arrow')}Voltar aos avisos</button></div>`);
}

const bellButton = () => {
  const n = state.avisos?.nao_lidos || 0;
  return `<button class="header-button bell" data-action="alerts" aria-label="${n ? plural(n, 'aviso novo', 'avisos novos') : 'Central de avisos, nenhum aviso novo'}">${icon('bell')}${n ? `<span class="bell-count" aria-hidden="true">${n > 99 ? '99+' : n}</span>` : ''}</button>`;
};
