/* Console da API. */
'use strict';

let ROTAS = [];
async function viewApiConsole() {
  if (!ROTAS.length) ROTAS = (await api('/api/rotas')).endpoints;
  const exemplos = ROTAS.filter((r) => r.method === 'GET' && !r.path.includes(':') && !r.path.includes('exportacao'))
    .concat([{ method: 'GET', path: '/api/produtos/1/preco', descricao: 'Preço, parcelas e Pix do produto 1' }, { method: 'POST', path: '/api/estoque/conferencia-peso', descricao: 'Conferência de peso (1000 g esperado, 1045 g aferido)', body: { peso_esperado_gramas: 1000, peso_aferido_gramas: 1045 } }]);
  ui.apiExemplos = exemplos;
  const last = ui.apiLast;
  return pageHeading('INTEGRAÇÃO & SERVIÇOS RESTFUL', 'Console & rotas da API', `Chamadas reais à API em <code>${esc(API)}</code> com o token da sua sessão: o resultado respeita o seu perfil.`,
    can('exportacao') ? `<button class="btn" data-action="export" data-path="/api/exportacao/completo.json" data-nome="encantos_export.json">${icon('box')} Baixar JSON</button><button class="btn" data-action="export" data-path="/api/exportacao/produtos.csv" data-nome="encantos_produtos.csv">${icon('receipt')} Baixar CSV</button>` : '')
    + `<div class="api-status online" role="status">${icon('check')}<span>API conectada · ${ROTAS.length} rotas publicadas em <code>/api/rotas</code>.</span></div>
    <div class="api-console-layout">
      <section class="panel"><div class="panel-head"><div><h2>Endpoints de exemplo</h2><p class="subtitle">${exemplos.length} chamadas prontas</p></div></div>
        <ul class="api-endpoints-list">${exemplos.map((ep, i) => `<li class="api-endpoint">${badge(ep.method, ep.method === 'GET' ? 'blue' : 'amber')}<div class="api-endpoint-main"><code>${esc(ep.path)}</code><span>${esc(ep.descricao)}</span></div><button class="btn soft small" data-action="run-api" data-idx="${i}">${icon('play')}Executar</button></li>`).join('')}</ul>
      </section>
      <section class="panel api-result-panel"><div class="panel-head"><div><h2>Resposta da API</h2><p class="subtitle" id="api-result-sub">${last ? `Última chamada: <code>${esc(`${last.method} ${last.path}`)}</code>` : 'Nenhuma requisição executada ainda'}</p></div><div id="api-result-badge">${last ? apiBadge(last) : ''}</div></div>
        <div class="api-terminal-window"><pre id="api-result-output" class="api-json-viewer">${esc(last ? last.text : JSON.stringify({ mensagem: 'Escolha um endpoint e clique em Executar.' }, null, 2))}</pre></div>
      </section>
    </div>`;
}
const apiBadge = (r) => `<span class="badge ${r.ok ? 'green' : 'red'}">${r.status} · ${r.latency} ms</span>`;
async function runApi(ep) {
  const t0 = performance.now();
  const res = await api(ep.path, { method: ep.method, body: ep.body, raw: true }).catch(() => null);
  const latency = Math.round(performance.now() - t0);
  const text = res ? await res.text() : 'Falha de conexão com a API.';
  let pretty = text;
  try { pretty = JSON.stringify(JSON.parse(text), null, 2); } catch { /* resposta não-JSON */ }
  ui.apiLast = { method: ep.method, path: ep.path, status: res?.status || 0, ok: Boolean(res?.ok), latency, text: pretty.length > 20000 ? `${pretty.slice(0, 20000)}\n…` : pretty };
  $('#api-result-sub').innerHTML = `Última chamada: <code>${esc(`${ep.method} ${ep.path}`)}</code>`;
  $('#api-result-badge').innerHTML = apiBadge(ui.apiLast);
  $('#api-result-output').textContent = ui.apiLast.text;
}
