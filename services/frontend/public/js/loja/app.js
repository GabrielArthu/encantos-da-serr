/* Loja do cliente: desenho da tela por rota, eventos e inicialização. */
'use strict';

const TITULOS = { inicio: 'Loja', produto: 'Produto', carrinho: 'Carrinho', entrar: 'Entrar', cadastro: 'Criar conta', senha: 'Trocar a senha', pedidos: 'Meus pedidos', pedido: 'Pedido', conta: 'Minha conta' };

function pintar({ manterRolagem = false } = {}) {
  const r = rota();
  const telas = {
    inicio: telaInicio, produto: () => telaProduto(r.parametro), carrinho: telaCarrinho, entrar: telaEntrar, cadastro: telaCadastro, senha: telaSenha,
    pedidos: telaPedidos, pedido: () => telaPedido(r.parametro), conta: telaConta,
  };
  const tela = telas[r.nome] || (() => '<div class="vazio"><p>Página não encontrada.</p><a class="botao" href="#/">Ir para a loja</a></div>');
  $('#conteudo').innerHTML = `${tela()}<button class="flutuante" id="botao-assistente" data-acao="abrir-assistente" aria-label="Abrir o assistente de produtos">${icone('faisca')}<span>Assistente</span></button>`;
  $('#conteudo').dataset.tela = r.nome;
  const p = r.nome === 'produto' ? produtoPorSlug(r.parametro) : null;
  document.title = `${p ? p.nome : TITULOS[r.nome] || 'Loja'} · Encantos da Serra`;
  renderTopo(); renderBarra();
  if (!manterRolagem) window.scrollTo(0, 0);
}

/** Troca de rota: confere acesso, pinta e busca o que a tela precisa. */
function render() {
  const r = rota();
  if (PRIVADAS.includes(r.nome) && !logado()) {
    loja.voltarPara = location.hash.slice(1);
    ir('/entrar');
    return;
  }
  if (['entrar', 'cadastro'].includes(r.nome) && logado()) { ir(loja.voltarPara || '/pedidos'); loja.voltarPara = null; return; }
  if (assistente.aberto) { assistente.aberto = false; pintarAssistente(); }
  pintar();
  $('#conteudo').focus({ preventScroll: true });
  const falha = (err) => avisar(err.message);
  if (r.nome === 'pedidos') carregarPedidos().catch(falha);
  if (r.nome === 'pedido') carregarPedido(r.parametro).catch((err) => { falha(err); if (err.status === 404) ir('/pedidos'); });
  if (['conta', 'carrinho'].includes(r.nome) && logado() && !loja.conta) api('/api/loja/conta').then((c) => { loja.conta = c; if (['conta', 'carrinho'].includes(rota().nome)) pintar({ manterRolagem: true }); }).catch(falha);
}

/** Atualiza só o controle de quantidade do produto, sem redesenhar a lista (a rolagem e as fotos ficam onde estão). */
function atualizarControles(id) {
  const p = produtoPorId(id);
  if (rota().nome === 'carrinho') { guardarRascunhoDoEnvio(); pintar({ manterRolagem: true }); return; }
  document.querySelectorAll(`[data-controle="${id}"]`).forEach((el) => {
    el.innerHTML = controleQuantidade(p, el.classList.contains('comprar') ? 'cheio grande' : 'cheio');
  });
  const ver = $('[data-ver-carrinho]');
  if (ver) ver.hidden = !quantidadeNoCarrinho(id);
  renderTopo(); renderBarra();
}

function guardarRascunhoDoEnvio() {
  const f = $('form[data-form="pedido"]');
  if (!f) return;
  const d = new FormData(f);
  Object.assign(loja.envio, {
    recado: String(d.get('recado') || ''), personalizar: d.get('personalizar') === 'on', personalizacao: String(d.get('personalizacao') || ''),
    ocasiao: String(d.get('ocasiao') || ''), texto_cartao: String(d.get('texto_cartao') || ''), maioridade: d.get('maioridade') === 'on',
  });
}

async function aposEntrar(sessao) {
  salvarSessao(sessao);
  loja.conta = null;
  const destino = loja.voltarPara || (ler(CHAVE_RETORNO, sessionStorage) ? null : totalDeItens() ? '/carrinho' : '/pedidos');
  loja.voltarPara = null;
  carregarResumo();
  api('/api/loja/recomendacoes').then((r) => { loja.recomendados = r; }).catch(() => {});
  if (ler(CHAVE_RETORNO, sessionStorage)) await tratarRetornoDoPagamento();
  else ir(destino);
}

// ---------------------------------------------------------------------------
// Cliques
// ---------------------------------------------------------------------------
const ACOES = {
  adicionar: (el) => { const p = produtoPorId(el.dataset.id); definirQuantidade(p.id, passo(p)); atualizarControles(p.id); avisar(`${p.nome} foi para o carrinho.`); },
  mais: (el) => { const p = produtoPorId(el.dataset.id); definirQuantidade(p.id, quantidadeNoCarrinho(p.id) + passo(p)); atualizarControles(p.id); },
  menos: (el) => { const p = produtoPorId(el.dataset.id); definirQuantidade(p.id, quantidadeNoCarrinho(p.id) - passo(p)); atualizarControles(p.id); },
  esvaziar: () => { if (confirm('Tirar todos os produtos do carrinho?')) { esvaziarCarrinho(); pintar(); } },
  categoria: (el) => { loja.filtro.categoria = el.dataset.slug; document.querySelectorAll('[data-acao="categoria"]').forEach((b) => b.setAttribute('aria-pressed', String(b === el))); pintar({ manterRolagem: true }); },
  'limpar-filtros': () => { loja.filtro = { busca: '', categoria: 'todos', pronta: false, ordenar: 'loja' }; pintar(); },
  'abrir-assistente': () => abrirAssistente(rota().nome === 'produto' ? produtoPorSlug(rota().parametro)?.id : null),
  'fechar-assistente': () => fecharAssistente(),
  'fechar-assistente-e-ir': () => { assistente.aberto = false; pintarAssistente(); },
  perguntar: (el) => { if (!assistente.aberto) abrirAssistente(el.dataset.produto || null); perguntar(el.dataset.texto); },
  'conta-demo': () => { $('#email').value = 'clara.almeida@email.com'; $('#senha').value = 'cliente123'; $('#senha').focus(); },
  'cadastro-voltar': () => { loja.cadastro.passo = Math.max(1, loja.cadastro.passo - 1); pintar(); },
  'cadastro-reenviar': (el) => tentar(async () => { await enviarCadastro(); avisar('Enviamos um novo código.'); pintar(); }, el),
  sair: (el) => tentar(async () => {
    const renovacao = loja.sessao?.renovacao;
    encerrarSessao();
    if (renovacao) fetch(`${API}/api/loja/sessao/sair`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ renovacao }) }).catch(() => {});
    avisar('Você saiu da conta.');
    ir('/');
  }, el),
  aceitar: (el) => tentar(async () => {
    loja.pedido = await api(`/api/loja/pedidos/${el.dataset.id}/cotacao/${el.dataset.revisao}/aceitar`, { method: 'POST' });
    avisar(loja.pedido?.sem_cobranca ? 'Cotação aceita. Pedido aprovado!' : 'Cotação aceita. Agora é só pagar.');
    pintar(); carregarResumo();
  }, el),
  'nova-cotacao': (el) => {
    const motivo = prompt('O que a equipe deve rever na cotação? (ex.: outra forma de envio, tirar um item)');
    if (motivo === null) return;
    tentar(async () => {
      loja.pedido = await api(`/api/loja/pedidos/${el.dataset.id}/cotacao/nova`, { method: 'POST', body: { motivo } });
      avisar('Pedido de nova cotação enviado para a equipe.');
      pintar(); carregarResumo();
    }, el);
  },
  'gerar-link': (el) => tentar(async () => { loja.pedido = await api(`/api/loja/pedidos/${el.dataset.id}/pagamento/link`, { method: 'POST' }); pintar({ manterRolagem: true }); }, el),
  'atualizar-pedido': (el) => tentar(async () => { await carregarPedido(el.dataset.id); if (loja.pedido?.pagamento?.selo !== 'pago') avisar('O pagamento ainda não foi confirmado. Se já pagou, aguarde alguns instantes.'); }, el),
  'cancelar-pedido': (el) => {
    const motivo = prompt('Conte o motivo do cancelamento:');
    if (motivo === null) return;
    tentar(async () => {
      const r = await api(`/api/loja/pedidos/${el.dataset.id}/cancelar`, { method: 'POST', body: { motivo } });
      loja.pedido = r;
      avisar(r.cancelamento?.cancelado ? 'Pedido cancelado.' : 'Pedido de cancelamento enviado. A equipe responde pela conversa.');
      pintar(); carregarResumo();
    }, el);
  },
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-acao]');
  if (!el) return;
  const acao = ACOES[el.dataset.acao];
  if (!acao) return;
  if (el.tagName !== 'A') ev.preventDefault();
  acao(el);
});

// ---------------------------------------------------------------------------
// Formulários
// ---------------------------------------------------------------------------
const dadosDe = (form) => {
  const out = {};
  const d = new FormData(form);
  for (const k of new Set(d.keys())) { const v = d.getAll(k).map((x) => String(x).trim()); out[k] = v.length > 1 ? v : v[0]; }
  return out;
};
const listaDe = (form, nome) => new FormData(form).getAll(nome).map(String);
const enderecoDe = (d) => ({ cep: d.cep, uf: d.uf, logradouro: d.logradouro, numero: d.numero, complemento: d.complemento || '', bairro: d.bairro, cidade: d.cidade });
const preferenciasDe = (form) => ({ categorias: listaDe(form, 'categorias'), ocasioes: listaDe(form, 'ocasioes'), evitar: listaDe(form, 'evitar'), origem: new FormData(form).get('origem') || null });

function enviarCadastro() {
  return api('/api/loja/conta', { method: 'POST', auth: false, body: loja.cadastro.dados }).then((v) => { loja.cadastro.verificacao = v; loja.cadastro.passo = 4; });
}

const FORMULARIOS = {
  busca: () => { $('#busca')?.blur(); },
  entrar: async (d) => aposEntrar(await api('/api/loja/sessao', { method: 'POST', auth: false, body: { email: d.email, senha: d.senha } })),
  'cadastro-1': async (d) => {
    if (!d.nome || d.nome.split(/\s+/).length < 2) throw new Error('Informe nome e sobrenome.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email || '')) throw new Error('E-mail inválido.');
    if ((d.telefone || '').replace(/\D/g, '').length < 10) throw new Error('Telefone inválido: informe DDD e número.');
    if (!d.nascimento_em) throw new Error('Informe a data de nascimento.');
    if ((d.senha || '').length < 8 || !/[A-Za-zÀ-ÿ]/.test(d.senha) || !/\d/.test(d.senha)) throw new Error('A senha precisa ter pelo menos 8 caracteres, com letras e números.');
    Object.assign(loja.cadastro.dados, d);
    loja.cadastro.passo = 2; pintar();
  },
  'cadastro-2': async (d) => {
    if ((d.cep || '').replace(/\D/g, '').length !== 8) throw new Error('CEP inválido: informe os 8 números.');
    for (const [campo, rotulo] of [['uf', 'a UF'], ['logradouro', 'a rua ou avenida'], ['numero', 'o número'], ['bairro', 'o bairro'], ['cidade', 'a cidade']]) if (!d[campo]) throw new Error(`Informe ${rotulo}.`);
    loja.cadastro.dados.endereco = enderecoDe(d);
    loja.cadastro.passo = 3; pintar();
  },
  'cadastro-3': async (d, form) => {
    Object.assign(loja.cadastro.dados, { preferencias: preferenciasDe(form), aceita_whatsapp: d.aceita_whatsapp === 'on', aceita_termos: d.aceita_termos === 'on' });
    if (!loja.cadastro.dados.aceita_termos) throw new Error('Para criar a conta, confirme que leu como os seus dados são usados.');
    await enviarCadastro(); pintar();
  },
  'cadastro-codigo': async (d) => {
    const sessao = await api('/api/loja/conta/verificar', { method: 'POST', auth: false, body: { verificacao_id: loja.cadastro.verificacao.verificacao_id, codigo: d.codigo } });
    loja.cadastro = { passo: 1, dados: { preferencias: { categorias: [], ocasioes: [], evitar: [] } }, verificacao: null };
    avisar('Conta criada. Boas compras!');
    await aposEntrar(sessao);
  },
  'senha-codigo': async (d) => {
    loja.senha.email = d.email;
    loja.senha.verificacao = await api('/api/loja/senha/codigo', { method: 'POST', auth: false, body: { email: d.email } });
    pintar();
  },
  'senha-trocar': async (d) => {
    await api('/api/loja/senha/trocar', { method: 'POST', auth: false, body: { verificacao_id: loja.senha.verificacao.verificacao_id, codigo: d.codigo, senha: d.senha } });
    loja.senha = { verificacao: null, email: '' };
    avisar('Senha trocada. Entre com a nova senha.');
    ir('/entrar');
  },
  pedido: async (d) => {
    guardarRascunhoDoEnvio();
    if (!logado()) { loja.voltarPara = '/carrinho'; ir('/entrar'); return; }
    const itens = itensDoCarrinho();
    if (itens.some((i) => i.produto.maior_idade) && d.maioridade !== 'on') throw new Error('Marque a declaração de maioridade para pedir bebida alcoólica.');
    if (d.personalizar === 'on' && !d.personalizacao) throw new Error('Descreva a personalização ou desmarque a opção.');
    const pedido = await api('/api/loja/pedidos', {
      method: 'POST',
      body: {
        chave_idempotencia: chaveDoEnvio(), itens: itens.map((i) => ({ produto_id: i.id, quantidade: i.q })), recado: d.recado || '', maioridade: d.maioridade === 'on',
        ...(d.personalizar === 'on' ? { personalizacao: d.personalizacao, ocasiao: d.ocasiao || '', texto_cartao: d.texto_cartao || '' } : {}),
      },
    });
    esvaziarCarrinho();
    loja.pedido = pedido; loja.pedidos = null;
    avisar(`Pedido ${pedido.numero} enviado. A equipe vai calcular o frete.`);
    ir(`/pedido/${pedido.id}`);
  },
  mensagem: async (d, form) => {
    if (!d.texto) return;
    loja.pedido = await api(`/api/loja/pedidos/${form.dataset.id}/mensagens`, { method: 'POST', body: { texto: d.texto } });
    pintar({ manterRolagem: true });
    const lista = $('#mensagens');
    if (lista) lista.scrollTop = lista.scrollHeight;
    $('#texto')?.focus();
  },
  assistente: async (d, form) => { form.reset(); await perguntar(d.pergunta); },
  'conta-contato': async (d) => { loja.conta = await api('/api/loja/conta', { method: 'PATCH', body: { telefone: d.telefone, aceita_whatsapp: d.aceita_whatsapp === 'on' } }); avisar('Contato atualizado.'); pintar({ manterRolagem: true }); },
  'conta-endereco': async (d) => { loja.conta = await api('/api/loja/conta', { method: 'PATCH', body: { endereco: enderecoDe(d) } }); avisar('Endereço atualizado.'); pintar({ manterRolagem: true }); },
  'conta-preferencias': async (d, form) => {
    loja.conta = await api('/api/loja/conta', { method: 'PATCH', body: { preferencias: preferenciasDe(form) } });
    loja.recomendados = await api('/api/loja/recomendacoes').catch(() => loja.recomendados);
    avisar('Preferências atualizadas.'); pintar({ manterRolagem: true });
  },
};

document.addEventListener('submit', async (ev) => {
  const form = ev.target.closest('form[data-form]');
  if (!form) return;
  ev.preventDefault();
  const acao = FORMULARIOS[form.dataset.form];
  if (!acao || loja.ocupado) return;
  const erro = form.querySelector('.erro');
  const botao = form.querySelector('button[type="submit"]');
  if (erro) erro.textContent = '';
  loja.ocupado = true;
  if (botao) { botao.disabled = true; botao.setAttribute('aria-busy', 'true'); }
  try {
    await acao(dadosDe(form), form);
  } catch (err) {
    if (erro?.isConnected) { erro.textContent = err.message; erro.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } else avisar(err.message);
  } finally {
    loja.ocupado = false;
    if (botao?.isConnected) { botao.disabled = false; botao.removeAttribute('aria-busy'); }
  }
});

// Busca e filtros: redesenha só a grade, com uma pequena espera enquanto a pessoa digita.
let buscaTimer = null;
document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.id === 'busca') {
    clearTimeout(buscaTimer);
    buscaTimer = setTimeout(() => { loja.filtro.busca = el.value.trim(); const g = $('#grade'); if (g) g.innerHTML = gradeHtml(); }, 180);
  }
  if (el.id === 'cep') el.value = el.value.replace(/\D/g, '').slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2');
  if (el.id === 'codigo') el.value = el.value.replace(/\D/g, '').slice(0, 6);
  if (el.id === 'texto') { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 120)}px`; }
});
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset.campo === 'pronta') { loja.filtro.pronta = el.checked; pintar({ manterRolagem: true }); }
  if (el.dataset.campo === 'ordenar') { loja.filtro.ordenar = el.value; $('#grade').innerHTML = gradeHtml(); }
  if (el.dataset.campoEnvio === 'personalizar') { guardarRascunhoDoEnvio(); pintar({ manterRolagem: true }); }
});
// Enter envia a mensagem; Shift+Enter quebra a linha.
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && !ev.shiftKey && ev.target.id === 'texto') { ev.preventDefault(); ev.target.form.requestSubmit(); }
  if (ev.key === 'Escape' && assistente.aberto) fecharAssistente();
});
// Foto que não carrega vira a inicial do produto, sem ícone quebrado.
document.addEventListener('error', (ev) => {
  const img = ev.target;
  if (img.tagName !== 'IMG' || !img.dataset.letra) return;
  const troca = document.createElement('span');
  troca.className = 'sem-foto';
  troca.setAttribute('role', 'img');
  troca.setAttribute('aria-label', `${img.alt}, foto indisponível`);
  troca.innerHTML = `<b>${esc(img.dataset.letra)}</b>`;
  img.replaceWith(troca);
}, true);

window.addEventListener('hashchange', render);
// Outra aba entrou, saiu ou renovou a sessão: esta acompanha.
window.addEventListener('storage', (ev) => {
  if (ev.key === CHAVE_SESSAO) { loja.sessao = ler(CHAVE_SESSAO); if (!loja.sessao) encerrarSessao(); render(); }
  if (ev.key === CHAVE_CARRINHO) { loja.carrinho = ler(CHAVE_CARRINHO) || []; pintar({ manterRolagem: true }); }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !logado()) return;
  const r = rota();
  if (r.nome === 'pedido') carregarPedido(r.parametro, { silencioso: true }).catch(() => {});
  else carregarResumo();
});

// ---------------------------------------------------------------------------
// Início
// ---------------------------------------------------------------------------
async function iniciar() {
  // Volta do checkout: guarda os dados do pagamento e limpa a URL antes de qualquer outra coisa.
  const qs = new URLSearchParams(location.search);
  if (qs.get('order_nsu')) {
    gravar(CHAVE_RETORNO, { order_nsu: qs.get('order_nsu'), transaction_nsu: qs.get('transaction_nsu'), slug: qs.get('slug'), receipt_url: qs.get('receipt_url') }, sessionStorage);
    history.replaceState(null, '', location.pathname + (PORTA_ENSAIO ? `?api=${PORTA_ENSAIO}` : '') + location.hash);
  }
  $('#conteudo').innerHTML = '<div class="carregando" aria-busy="true">Abrindo a loja…</div>';
  renderTopo(); renderBarra();
  try {
    const [config, produtos, categorias] = await Promise.all([
      api('/api/loja/config', { auth: false }), api('/api/produtos?limite=100&ordenar=loja', { auth: false }), api('/api/categorias', { auth: false }),
    ]);
    loja.config = config; loja.produtos = produtos.itens; loja.categorias = categorias;
  } catch (err) {
    $('#conteudo').innerHTML = `<div class="vazio">${icone('alerta')}<p>Não foi possível abrir a loja agora. ${esc(err.message)}</p><button class="botao" onclick="location.reload()">Tentar de novo</button></div>`;
    return;
  }
  // Produto que saiu do catálogo sai do carrinho.
  loja.carrinho = loja.carrinho.filter((i) => produtoPorId(i.id));
  gravar(CHAVE_CARRINHO, loja.carrinho);
  render();
  agendarRonda();
  api('/api/loja/recomendacoes').then((r) => { loja.recomendados = r; if (rota().nome === 'inicio') pintar({ manterRolagem: true }); }).catch(() => {});
  if (logado()) {
    carregarResumo();
    if (ler(CHAVE_RETORNO, sessionStorage)) tratarRetornoDoPagamento();
  } else if (ler(CHAVE_RETORNO, sessionStorage)) {
    avisar('Entre na sua conta para confirmarmos o pagamento.');
    ir('/entrar');
  }
}
iniciar();
