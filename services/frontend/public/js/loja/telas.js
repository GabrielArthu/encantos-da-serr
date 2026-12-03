/* Loja do cliente: cabeçalho, navegação, catálogo, produto, carrinho, entrada, cadastro em etapas e conta. */
'use strict';

// ---------------------------------------------------------------------------
// Cabeçalho e navegação
// ---------------------------------------------------------------------------
function pendencias() {
  return (loja.resumo?.acoes || 0) + (loja.resumo?.nao_lidas || 0);
}
function renderTopo() {
  const r = rota().nome;
  const link = (nome, caminho, rotulo, extra = '') => `<a href="#${caminho}" ${r === nome ? 'aria-current="page"' : ''}>${rotulo}${extra}</a>`;
  $('#topo').innerHTML = `
    <a class="marca" href="#/" aria-label="Encantos da Serra, início da loja"><img src="${LOGO}" alt="" width="40" height="40"><span>Encantos da Serra<small>Empório mineiro</small></span></a>
    <nav class="topo-links" aria-label="Seções">
      ${link('inicio', '/', 'Loja')}
      ${link('pedidos', '/pedidos', 'Meus pedidos', pendencias() ? `<b class="conta-bolha">${pendencias()}</b>` : '')}
      ${link('conta', logado() ? '/conta' : '/entrar', logado() ? esc(loja.sessao.cliente.nome.split(' ')[0]) : 'Entrar')}
      <a class="botao pequeno" href="#/carrinho">${icone('carrinho')}Carrinho${totalDeItens() ? ` (${totalDeItens()})` : ''}</a>
    </nav>`;
}
function renderBarra() {
  const r = rota().nome;
  const item = (nomes, caminho, ico, rotulo, bolha = 0) => `
    <a href="#${caminho}" ${nomes.includes(r) ? 'aria-current="page"' : ''}>${icone(ico)}<span>${rotulo}</span>${bolha ? `<b class="conta-bolha" aria-label="${bolha} pendência(s)">${bolha}</b>` : ''}</a>`;
  $('#barra').innerHTML = item(['inicio', 'produto'], '/', 'loja', 'Loja')
    + item(['carrinho'], '/carrinho', 'carrinho', 'Carrinho', totalDeItens())
    + item(['pedidos', 'pedido'], '/pedidos', 'pedidos', 'Pedidos', pendencias())
    + item(['conta', 'entrar', 'cadastro', 'senha'], logado() ? '/conta' : '/entrar', 'conta', logado() ? 'Conta' : 'Entrar');
}

// ---------------------------------------------------------------------------
// Catálogo
// ---------------------------------------------------------------------------
const selos = (p) => `<span class="selo ${p.disponivel ? 'verde' : 'ambar'}">${p.disponivel ? 'Pronta entrega' : 'Sob encomenda'}</span>${p.maior_idade ? '<span class="selo cinza" title="Venda só para maiores de 18 anos">18+</span>' : ''}`;
const precoDe = (p) => `<strong class="preco">${brl(p.preco_centavos)}</strong>${p.unidade === 'kg' ? '<small> /kg</small>' : ''}${p.preco_comparacao_centavos > p.preco_centavos ? `<s>${brl(p.preco_comparacao_centavos)}</s>` : ''}`;

function controleQuantidade(p, classe = '') {
  const q = quantidadeNoCarrinho(p.id);
  if (!q) return `<button class="botao ${classe}" data-acao="adicionar" data-id="${p.id}">${icone('mais')}Adicionar</button>`;
  return `<div class="contador ${classe}" role="group" aria-label="Quantidade de ${esc(p.nome)}">
    <button data-acao="menos" data-id="${p.id}" aria-label="Diminuir">${icone(q <= passo(p) ? 'lixo' : 'menos')}</button>
    <output aria-live="polite">${qtdTexto(q, p)}</output>
    <button data-acao="mais" data-id="${p.id}" aria-label="Aumentar">${icone('mais')}</button></div>`;
}

function cartaoProduto(p, motivo = '', prioridade = false) {
  return `<article class="produto-cartao">
    <a class="produto-foto" href="#/produto/${esc(p.slug)}" tabindex="-1" aria-hidden="true">${imagem(p, fotoDe(p), 320, prioridade)}</a>
    <div class="produto-corpo">
      ${motivo ? `<span class="motivo">${esc(motivo)}</span>` : ''}
      <h3><a href="#/produto/${esc(p.slug)}">${esc(p.nome)}</a></h3>
      <div class="selos">${selos(p)}</div>
      <div class="produto-preco">${precoDe(p)}</div>
      <div data-controle="${p.id}">${controleQuantidade(p, 'cheio')}</div>
    </div></article>`;
}

function produtosFiltrados() {
  const f = loja.filtro;
  const termos = fold(f.busca).split(/\s+/).filter(Boolean);
  let lista = loja.produtos.filter((p) => {
    if (f.categoria !== 'todos' && !(p.categorias || []).some((c) => c.slug === f.categoria) && p.categoria?.slug !== f.categoria) return false;
    if (f.pronta && !p.disponivel) return false;
    if (termos.length) {
      const texto = fold(`${p.nome} ${p.categoria?.nome || ''} ${p.descricao || ''}`);
      if (!termos.every((t) => texto.includes(t))) return false;
    }
    return true;
  });
  const ordem = {
    preco_asc: (a, b) => a.preco_centavos - b.preco_centavos,
    preco_desc: (a, b) => b.preco_centavos - a.preco_centavos,
    nome: (a, b) => a.nome.localeCompare(b.nome, 'pt-BR'),
    loja: (a, b) => Number(b.disponivel) - Number(a.disponivel) || a.id - b.id,
  }[f.ordenar];
  lista = [...lista].sort(ordem);
  return lista;
}

function gradeHtml() {
  const lista = produtosFiltrados();
  if (!lista.length) {
    return `<div class="vazio"><p>Nenhum produto encontrado${loja.filtro.busca ? ` para “${esc(loja.filtro.busca)}”` : ''}.</p>
      <button class="botao suave" data-acao="limpar-filtros">Limpar filtros</button></div>`;
  }
  return `<p class="contagem" aria-live="polite">${plural(lista.length, 'produto', 'produtos')}</p><div class="grade">${lista.map((p, i) => cartaoProduto(p, '', i < 2)).join('')}</div>`;
}

function telaInicio() {
  const f = loja.filtro;
  const rec = loja.recomendados?.itens || [];
  const prazo = loja.config?.cotacao?.prazo_horas;
  return `
    <section class="vitrine">
      <h1>Sabores da Serra da Canastra</h1>
      <p>Monte o pedido. A equipe calcula o frete para o seu endereço${prazo ? ` em até ${plural(prazo, 'hora útil', 'horas úteis')}` : ''} e você ${semCobranca() ? 'confirma o total antes de fechar. Demonstração: nenhum pagamento é cobrado.' : 'só paga depois de aprovar.'}</p>
    </section>
    <form class="busca" role="search" data-form="busca">
      <label class="so-leitor" for="busca">Buscar produto</label>
      ${icone('busca')}<input id="busca" name="busca" type="search" inputmode="search" enterkeyhint="search" placeholder="Buscar queijo, doce, cachaça…" value="${esc(f.busca)}" autocomplete="off">
    </form>
    <div class="trilho" role="group" aria-label="Categorias">
      <button class="ficha" data-acao="categoria" data-slug="todos" aria-pressed="${f.categoria === 'todos'}">Tudo</button>
      ${loja.categorias.filter((c) => c.total_produtos > 0).map((c) => `<button class="ficha" data-acao="categoria" data-slug="${esc(c.slug)}" aria-pressed="${f.categoria === c.slug}">${esc(c.nome)}</button>`).join('')}
    </div>
    <div class="filtros">
      <label class="alternar"><input type="checkbox" data-campo="pronta" ${f.pronta ? 'checked' : ''}><span>Só pronta entrega</span></label>
      <label class="ordenar"><span class="so-leitor">Ordenar por</span>
        <select data-campo="ordenar">
          <option value="loja" ${f.ordenar === 'loja' ? 'selected' : ''}>Destaques</option>
          <option value="preco_asc" ${f.ordenar === 'preco_asc' ? 'selected' : ''}>Menor preço</option>
          <option value="preco_desc" ${f.ordenar === 'preco_desc' ? 'selected' : ''}>Maior preço</option>
          <option value="nome" ${f.ordenar === 'nome' ? 'selected' : ''}>Nome (A a Z)</option>
        </select></label>
    </div>
    ${rec.length && !f.busca && f.categoria === 'todos' && !f.pronta ? `
      <section class="para-voce" aria-labelledby="t-rec">
        <h2 id="t-rec">${loja.recomendados.personalizado ? 'Para você' : 'Mais pedidos'}</h2>
        <div class="trilho cartoes">${rec.map((r) => { const p = produtoPorId(r.id); return p ? cartaoProduto(p, r.motivo) : ''; }).join('')}</div>
      </section>` : ''}
    <section aria-labelledby="t-cat"><h2 id="t-cat" class="so-leitor">Produtos</h2><div id="grade">${gradeHtml()}</div></section>`;
}

// ---------------------------------------------------------------------------
// Produto
// ---------------------------------------------------------------------------
function telaProduto(slug) {
  const p = produtoPorSlug(slug);
  if (!p) return `<div class="vazio"><p>Produto não encontrado.</p><a class="botao" href="#/">Ver a loja</a></div>`;
  const fotos = [fotoDe(p), ...(p.imagens || []).slice(1, 4)].filter(Boolean);
  const semPeso = ['unidade', 'peso não informado', 'peso a confirmar', 'composição publicada'].includes(String(p.apresentacao || '').toLowerCase());
  return `
    <a class="voltar" href="#/">${icone('voltar')}Loja</a>
    <article class="produto-pagina">
      <div class="galeria" ${fotos.length > 1 ? 'tabindex="0" aria-label="Fotos do produto, deslize para ver mais"' : ''}>
        ${fotos.length ? fotos.map((src, i) => `<div class="galeria-item">${imagem(p, src, 640, i === 0)}</div>`).join('') : `<div class="galeria-item">${imagem(p, '')}</div>`}
      </div>
      <div class="produto-info">
        <span class="sobretitulo">${esc(p.categoria?.nome || '')}</span>
        <h1>${esc(p.nome)}</h1>
        <div class="selos">${selos(p)}${p.refrigerado ? '<span class="selo azul">Refrigerado</span>' : ''}</div>
        <div class="produto-preco grande">${precoDe(p)}</div>
        ${p.apresentacao && !semPeso ? `<p class="apoio">Apresentação: ${esc(p.apresentacao)}</p>` : ''}
        <p class="apoio">${p.disponivel ? `Pronta entrega: sai na separação assim que ${semCobranca() ? 'você aceita a cotação do frete' : 'o pagamento é confirmado'}.` : 'Sob encomenda: você pode pedir normalmente e a equipe confirma o prazo junto com a cotação do frete.'}</p>
        ${p.maior_idade ? '<p class="nota">Bebida alcoólica. Venda só para maiores de 18 anos.</p>' : ''}
        <div class="comprar" data-controle="${p.id}">${controleQuantidade(p, 'cheio grande')}</div>
        <a class="botao suave cheio" href="#/carrinho" ${quantidadeNoCarrinho(p.id) ? '' : 'hidden'} data-ver-carrinho>Ver carrinho${icone('seta')}</a>
        <section class="perguntar" aria-labelledby="t-perg">
          <h2 id="t-perg">${icone('faisca')}Pergunte ao assistente</h2>
          <div class="fichas">
            ${['Tem receita com este produto?', 'O que combina com ele?', 'Como conservar?'].map((q) => `<button class="ficha" data-acao="perguntar" data-produto="${p.id}" data-texto="${esc(q)}">${esc(q)}</button>`).join('')}
          </div>
        </section>
        ${p.descricao ? `<section class="descricao"><h2>Sobre o produto</h2><p>${esc(p.descricao)}</p></section>` : ''}
      </div>
    </article>`;
}

// ---------------------------------------------------------------------------
// Carrinho
// ---------------------------------------------------------------------------
function linhaCarrinho(i) {
  const p = i.produto;
  return `<li class="linha">
    <a class="linha-foto" href="#/produto/${esc(p.slug)}" tabindex="-1" aria-hidden="true">${imagem(p, fotoDe(p), 96)}</a>
    <div class="linha-corpo">
      <a href="#/produto/${esc(p.slug)}">${esc(p.nome)}</a>
      <div class="selos">${selos(p)}</div>
      <div class="linha-rodape"><span data-controle="${p.id}">${controleQuantidade(p)}</span><strong>${brl(Math.round(p.preco_centavos * i.q))}</strong></div>
    </div></li>`;
}

function telaCarrinho() {
  const itens = itensDoCarrinho();
  if (!itens.length) {
    return `<h1>Carrinho</h1><div class="vazio">${icone('carrinho')}<p>Seu carrinho está vazio.</p><a class="botao" href="#/">Ver produtos</a></div>`;
  }
  const e = loja.envio;
  const alcool = itens.some((i) => i.produto.maior_idade);
  const encomenda = itens.some((i) => !i.produto.disponivel);
  const end = loja.conta?.endereco;
  const prazo = loja.config?.cotacao?.prazo_horas;
  return `
    <h1>Carrinho</h1>
    <ul class="linhas">${itens.map(linhaCarrinho).join('')}</ul>
    <form data-form="pedido" class="bloco" novalidate>
      <label for="recado">Recado para a equipe <small>(opcional)</small></label>
      <textarea id="recado" name="recado" rows="2" maxlength="500" placeholder="Ex.: entregar na portaria; prefiro o queijo mais curado">${esc(e.recado)}</textarea>

      <label class="alternar"><input type="checkbox" name="personalizar" data-campo-envio="personalizar" ${e.personalizar ? 'checked' : ''}><span>Quero personalizar (presente, cesta, cartão)</span></label>
      <div class="extra" ${e.personalizar ? '' : 'hidden'}>
        <label for="personalizacao">O que você quer personalizar?</label>
        <textarea id="personalizacao" name="personalizacao" rows="3" maxlength="1000" placeholder="Ex.: montar em cesta de palha com laço">${esc(e.personalizacao)}</textarea>
        <div class="dupla">
          <div><label for="ocasiao">Ocasião <small>(opcional)</small></label><input id="ocasiao" name="ocasiao" maxlength="100" value="${esc(e.ocasiao)}" placeholder="Aniversário"></div>
          <div><label for="texto_cartao">Texto do cartão <small>(opcional)</small></label><input id="texto_cartao" name="texto_cartao" maxlength="300" value="${esc(e.texto_cartao)}"></div>
        </div>
        <p class="apoio">O valor da personalização vem junto com a cotação do frete, para você aprovar antes de ${semCobranca() ? 'fechar o pedido' : 'pagar'}.</p>
      </div>

      ${alcool ? `<label class="alternar obrigatorio"><input type="checkbox" name="maioridade" ${e.maioridade ? 'checked' : ''}><span>Declaro que tenho 18 anos ou mais (o carrinho tem bebida alcoólica).</span></label>` : ''}

      <dl class="totais">
        <div><dt>Produtos</dt><dd>${brl(subtotalDoCarrinho())}</dd></div>
        <div><dt>Frete</dt><dd class="pendente">A calcular pela equipe</dd></div>
      </dl>
      <div class="nota">${icone('caminhao')}<p>O frete não entra agora. Depois do envio, a equipe calcula para o seu endereço${prazo ? ` em até ${plural(prazo, 'hora útil', 'horas úteis')}` : ''} e você confirma o total${semCobranca() ? '. Demonstração: nenhum pagamento é cobrado.' : ' antes de pagar.'}${encomenda ? ' Itens sob encomenda têm o prazo confirmado na mesma cotação.' : ''}</p></div>
      ${logado() && end ? `<p class="apoio">Entrega em: ${esc(end.logradouro)}, ${esc(end.numero)} · ${esc(end.bairro)} · ${esc(end.cidade)}/${esc(end.uf)}. <a href="#/conta">Alterar</a></p>` : ''}
      <p class="erro" role="alert"></p>
      <button class="botao cheio grande" type="submit">${logado() ? 'Enviar pedido para cotação' : 'Entrar para enviar o pedido'}${icone('seta')}</button>
      <button class="botao texto" type="button" data-acao="esvaziar">Esvaziar carrinho</button>
    </form>`;
}

// ---------------------------------------------------------------------------
// Entrar, cadastro e senha
// ---------------------------------------------------------------------------
function telaEntrar() {
  return `
    <section class="estreito">
      <h1>Entrar</h1>
      <p class="apoio">Acompanhe seus pedidos, converse com a equipe e pague com segurança.</p>
      <form data-form="entrar" class="bloco" novalidate>
        <label for="email">E-mail</label><input id="email" name="email" type="email" autocomplete="username" inputmode="email" required>
        <label for="senha">Senha</label><input id="senha" name="senha" type="password" autocomplete="current-password" required>
        <p class="erro" role="alert"></p>
        <button class="botao cheio grande" type="submit">Entrar</button>
      </form>
      <p class="centro"><a href="#/senha">Esqueci a senha</a></p>
      <a class="botao suave cheio" href="#/cadastro">Criar conta</a>
      ${loja.config?.demo ? `<div class="demo"><b>Ambiente de demonstração</b><p>Use a conta de exemplo para ver pedidos em andamento.</p><button class="botao pequeno suave" data-acao="conta-demo">Preencher conta de exemplo</button></div>` : ''}
    </section>`;
}

const marcado = (lista, valor) => (lista || []).includes(valor);
function fichasDeEscolha(nome, opcoes, escolhidas) {
  return `<div class="fichas" role="group">${Object.entries(opcoes).map(([valor, rotulo]) => `
    <label class="ficha escolha"><input type="checkbox" name="${nome}" value="${esc(valor)}" ${marcado(escolhidas, valor) ? 'checked' : ''}><span>${esc(rotulo)}</span></label>`).join('')}</div>`;
}
function camposEndereco(e = {}) {
  const ufs = loja.config?.ufs || [];
  return `
    <div class="dupla curta"><div><label for="cep">CEP</label><input id="cep" name="cep" inputmode="numeric" autocomplete="postal-code" maxlength="9" placeholder="00000-000" value="${esc(e.cep || '')}" required></div>
      <div><label for="uf">UF</label><select id="uf" name="uf" autocomplete="address-level1" required><option value="">UF</option>${ufs.map((u) => `<option ${e.uf === u ? 'selected' : ''}>${u}</option>`).join('')}</select></div></div>
    <label for="logradouro">Rua ou avenida</label><input id="logradouro" name="logradouro" autocomplete="address-line1" maxlength="255" value="${esc(e.logradouro || '')}" required>
    <div class="dupla curta"><div><label for="numero">Número</label><input id="numero" name="numero" inputmode="text" maxlength="30" value="${esc(e.numero || '')}" required></div>
      <div><label for="complemento">Complemento <small>(opcional)</small></label><input id="complemento" name="complemento" autocomplete="address-line2" maxlength="100" value="${esc(e.complemento || '')}"></div></div>
    <label for="bairro">Bairro</label><input id="bairro" name="bairro" autocomplete="address-level3" maxlength="100" value="${esc(e.bairro || '')}" required>
    <label for="cidade">Cidade</label><input id="cidade" name="cidade" autocomplete="address-level2" maxlength="100" value="${esc(e.cidade || '')}" required>`;
}
function camposPreferencias(pref = {}) {
  const op = loja.config?.preferencias || {};
  const categorias = Object.fromEntries(loja.categorias.filter((c) => c.total_produtos > 0).map((c) => [c.slug, c.nome]));
  return `
    <fieldset><legend>O que você mais gosta?</legend>${fichasDeEscolha('categorias', categorias, pref.categorias)}</fieldset>
    <fieldset><legend>Costuma comprar para…</legend>${fichasDeEscolha('ocasioes', op.ocasioes || {}, pref.ocasioes)}</fieldset>
    <fieldset><legend>Prefere evitar</legend>${fichasDeEscolha('evitar', op.evitar || {}, pref.evitar)}</fieldset>
    <label for="origem">Como conheceu a loja? <small>(opcional)</small></label>
    <select id="origem" name="origem"><option value="">Selecione</option>${Object.entries(op.origem || {}).map(([v, r]) => `<option value="${esc(v)}" ${pref.origem === v ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>`;
}

function telaCadastro() {
  const c = loja.cadastro;
  const d = c.dados;
  const passos = ['Você', 'Endereço', 'Preferências', 'Confirmação'];
  const trilha = `<ol class="passos" aria-label="Etapas do cadastro">${passos.map((p, i) => `<li ${c.passo === i + 1 ? 'aria-current="step"' : ''} class="${c.passo > i + 1 ? 'feito' : ''}"><span>${i + 1}</span>${p}</li>`).join('')}</ol>`;
  let corpo = '';
  if (c.passo === 1) {
    corpo = `
      <form data-form="cadastro-1" class="bloco" novalidate>
        <label for="nome">Nome completo</label><input id="nome" name="nome" autocomplete="name" maxlength="120" value="${esc(d.nome || '')}" required>
        <label for="email">E-mail</label><input id="email" name="email" type="email" inputmode="email" autocomplete="email" value="${esc(d.email || '')}" required>
        <label for="telefone">Celular com DDD</label><input id="telefone" name="telefone" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(31) 90000-0000" value="${esc(d.telefone || '')}" required>
        <label for="nascimento_em">Data de nascimento</label><input id="nascimento_em" name="nascimento_em" type="date" autocomplete="bday" value="${esc(d.nascimento_em || '')}" required>
        <p class="apoio">A loja vende bebidas alcoólicas, por isso o cadastro é para maiores de 18 anos.</p>
        <label for="senha">Crie uma senha</label><input id="senha" name="senha" type="password" autocomplete="new-password" minlength="8" maxlength="72" value="${esc(d.senha || '')}" required>
        <p class="apoio">Pelo menos 8 caracteres, com letras e números.</p>
        <p class="erro" role="alert"></p>
        <button class="botao cheio grande" type="submit">Continuar${icone('seta')}</button>
      </form>`;
  } else if (c.passo === 2) {
    corpo = `
      <form data-form="cadastro-2" class="bloco" novalidate>
        <p class="apoio">É para este endereço que a equipe calcula o frete.</p>
        ${camposEndereco(d.endereco)}
        <p class="erro" role="alert"></p>
        <div class="acoes"><button class="botao suave" type="button" data-acao="cadastro-voltar">Voltar</button><button class="botao grande" type="submit">Continuar${icone('seta')}</button></div>
      </form>`;
  } else if (c.passo === 3) {
    corpo = `
      <form data-form="cadastro-3" class="bloco" novalidate>
        <p class="apoio">Opcional. Ajuda a loja a sugerir produtos do seu gosto.</p>
        ${camposPreferencias(d.preferencias)}
        <label class="alternar"><input type="checkbox" name="aceita_whatsapp" ${d.aceita_whatsapp ? 'checked' : ''}><span>Quero receber os avisos do pedido também pelo WhatsApp.</span></label>
        <label class="alternar obrigatorio"><input type="checkbox" name="aceita_termos" ${d.aceita_termos ? 'checked' : ''} required><span>Li e concordo: meus dados são usados para entregar os pedidos, avisar sobre eles e sugerir produtos. Não são vendidos nem compartilhados fora da operação da loja.</span></label>
        <p class="erro" role="alert"></p>
        <div class="acoes"><button class="botao suave" type="button" data-acao="cadastro-voltar">Voltar</button><button class="botao grande" type="submit">Criar conta</button></div>
      </form>`;
  } else {
    const v = c.verificacao || {};
    corpo = `
      <form data-form="cadastro-codigo" class="bloco" novalidate>
        <p>Enviamos um código de 6 números para <b>${esc(v.email || d.email)}</b>. Ele vale por ${v.validade_minutos || 15} minutos.</p>
        ${v.codigo_demo ? `<div class="demo"><b>Ambiente de demonstração</b><p>Sem envio de e-mail configurado, o código aparece aqui: <strong class="codigo">${esc(v.codigo_demo)}</strong></p></div>` : ''}
        <label for="codigo">Código</label><input id="codigo" name="codigo" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" class="codigo-campo" required>
        <p class="erro" role="alert"></p>
        <button class="botao cheio grande" type="submit">Confirmar e entrar</button>
        <button class="botao texto" type="button" data-acao="cadastro-reenviar">Enviar outro código</button>
      </form>`;
  }
  return `<section class="estreito"><h1>Criar conta</h1>${trilha}${corpo}<p class="centro">Já tem conta? <a href="#/entrar">Entrar</a></p></section>`;
}

function telaSenha() {
  const v = loja.senha.verificacao;
  return `<section class="estreito"><h1>Trocar a senha</h1>${!v ? `
      <form data-form="senha-codigo" class="bloco" novalidate>
        <p class="apoio">Informe o e-mail da conta. Se ele estiver cadastrado, enviamos um código.</p>
        <label for="email">E-mail</label><input id="email" name="email" type="email" inputmode="email" autocomplete="email" value="${esc(loja.senha.email)}" required>
        <p class="erro" role="alert"></p>
        <button class="botao cheio grande" type="submit">Enviar código</button>
      </form>` : `
      <form data-form="senha-trocar" class="bloco" novalidate>
        <p>Se <b>${esc(v.email)}</b> tiver conta, o código chegou por e-mail e vale por ${v.validade_minutos || 15} minutos.</p>
        ${v.codigo_demo ? `<div class="demo"><b>Ambiente de demonstração</b><p>Código: <strong class="codigo">${esc(v.codigo_demo)}</strong></p></div>` : ''}
        <label for="codigo">Código</label><input id="codigo" name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="6" class="codigo-campo" required>
        <label for="senha">Nova senha</label><input id="senha" name="senha" type="password" autocomplete="new-password" minlength="8" maxlength="72" required>
        <p class="erro" role="alert"></p>
        <button class="botao cheio grande" type="submit">Trocar a senha</button>
      </form>`}<p class="centro"><a href="#/entrar">Voltar para a entrada</a></p></section>`;
}

// ---------------------------------------------------------------------------
// Conta
// ---------------------------------------------------------------------------
function telaConta() {
  const c = loja.conta;
  if (!c) return '<div class="carregando" aria-busy="true">Carregando sua conta…</div>';
  return `
    <h1>Minha conta</h1>
    <section class="bloco resumo-conta"><div><b>${esc(c.nome)}</b><span>${esc(c.email)}</span></div><button class="botao suave pequeno" data-acao="sair">${icone('sair')}Sair</button></section>
    <form data-form="conta-contato" class="bloco" novalidate>
      <h2>Contato</h2>
      <label for="telefone">Celular com DDD</label><input id="telefone" name="telefone" type="tel" inputmode="tel" autocomplete="tel-national" value="${esc(c.telefone || '')}" required>
      <label class="alternar"><input type="checkbox" name="aceita_whatsapp" ${c.aceita_whatsapp ? 'checked' : ''}><span>Receber os avisos do pedido também pelo WhatsApp.</span></label>
      <p class="erro" role="alert"></p>
      <button class="botao" type="submit">Salvar contato</button>
    </form>
    <form data-form="conta-endereco" class="bloco" novalidate>
      <h2>Endereço de entrega</h2>
      ${camposEndereco(c.endereco || {})}
      <p class="apoio">Vale para os próximos pedidos. Pedidos já enviados mantêm o endereço de quando foram feitos.</p>
      <p class="erro" role="alert"></p>
      <button class="botao" type="submit">Salvar endereço</button>
    </form>
    <form data-form="conta-preferencias" class="bloco" novalidate>
      <h2>Preferências</h2>
      ${camposPreferencias(c.preferencias || {})}
      <p class="erro" role="alert"></p>
      <button class="botao" type="submit">Salvar preferências</button>
    </form>`;
}
