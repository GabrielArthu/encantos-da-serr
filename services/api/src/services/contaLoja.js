/**
 * Conta do consumidor da loja: cadastro com e-mail verificado, sessão própria (token curto + renovação revogável)
 * e dados para entrega e recomendação. Nada daqui dá acesso ao ERP.
 */
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { HttpError } = require('../http');
const { audit } = require('./auditoria');
const { sign, AUD_LOJA, PERFIL_LOJA, TOKEN_TTL_LOJA } = require('../auth');

const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
// Vocabulário fechado: o que o cadastro pergunta para recomendar produtos e para a análise agregada do negócio.
const PREFERENCIAS = {
  ocasioes: { dia_a_dia: 'Para o dia a dia', receber_amigos: 'Receber amigos', presentear: 'Presentear', churrasco: 'Churrasco', cafe_da_tarde: 'Café da tarde' },
  evitar: { alcool: 'Bebidas alcoólicas', lactose: 'Lactose', carne_suina: 'Carne suína', pimenta: 'Pimenta' },
  origem: { instagram: 'Instagram', whatsapp: 'WhatsApp', indicacao: 'Indicação', busca: 'Busca na internet', loja_fisica: 'Loja física', outro: 'Outro' },
};
const CODIGO_MINUTOS = 15;
const MAX_TENTATIVAS = 5;
const SESSAO_DIAS = 30;
const modoDemo = () => process.env.LOJA_MODO_DEMO === 'true';
// Hash usado quando o e-mail não existe, para a comparação levar o mesmo tempo.
const HASH_FALSO = bcrypt.hashSync(crypto.randomBytes(12).toString('hex'), 10);

const sha256 = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
const hashCodigo = (id, codigo) => crypto.createHmac('sha256', process.env.JWT_SECRET || 'dev-only-secret').update(`${id}:${codigo}`).digest('hex');
const so = (v, max) => String(v ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function hojeSaoPaulo() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
}

function anos(nascimentoISO, hojeISO = hojeSaoPaulo()) {
  const [a, m, d] = nascimentoISO.split('-').map(Number);
  const [ha, hm, hd] = hojeISO.split('-').map(Number);
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
}

function formatarTelefone(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return null;
  return `(${d.slice(0, 2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}`;
}

function validarSenha(senha) {
  const s = String(senha || '');
  if (s.length < 8 || s.length > 72) throw new HttpError(400, 'A senha precisa ter de 8 a 72 caracteres.');
  if (!/[A-Za-zÀ-ÿ]/.test(s) || !/\d/.test(s)) throw new HttpError(400, 'A senha precisa ter letras e números.');
  return s;
}

function validarEndereco(e = {}) {
  const cep = String(e.cep || '').replace(/\D/g, '');
  if (cep.length !== 8) throw new HttpError(400, 'CEP inválido: informe os 8 números.');
  const out = {
    cep: `${cep.slice(0, 5)}-${cep.slice(5)}`,
    logradouro: so(e.logradouro, 255), numero: so(e.numero, 50), complemento: so(e.complemento, 100) || null,
    bairro: so(e.bairro, 100), cidade: so(e.cidade, 100), uf: so(e.uf, 2).toUpperCase(),
  };
  if (out.logradouro.length < 3) throw new HttpError(400, 'Informe a rua ou avenida.');
  if (!out.numero) throw new HttpError(400, 'Informe o número do endereço (ou S/N).');
  if (!out.bairro) throw new HttpError(400, 'Informe o bairro.');
  if (out.cidade.length < 2) throw new HttpError(400, 'Informe a cidade.');
  if (!UFS.includes(out.uf)) throw new HttpError(400, 'UF inválida.');
  return out;
}

function validarPreferencias(p = {}) {
  const unicos = (v) => [...new Set((Array.isArray(v) ? v : []).map(String))];
  const lista = (v, permitidos) => unicos(v).filter((x) => permitidos.includes(x)).slice(0, 12);
  return {
    // Slugs das categorias do catálogo; um slug desconhecido só não gera recomendação.
    categorias: unicos(p.categorias).filter((s) => /^[a-z0-9-]{2,60}$/.test(s)).slice(0, 12),
    ocasioes: lista(p.ocasioes, Object.keys(PREFERENCIAS.ocasioes)),
    evitar: lista(p.evitar, Object.keys(PREFERENCIAS.evitar)),
    origem: Object.keys(PREFERENCIAS.origem).includes(p.origem) ? p.origem : null,
  };
}

function validarCadastro(b = {}, hojeISO = hojeSaoPaulo()) {
  const nome = so(b.nome, 120);
  if (nome.split(' ').filter((w) => w.length >= 2).length < 2) throw new HttpError(400, 'Informe nome e sobrenome.');
  const email = so(b.email, 255).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, 'E-mail inválido.');
  const telefone = formatarTelefone(b.telefone);
  if (!telefone) throw new HttpError(400, 'Telefone inválido: informe DDD e número.');
  const nascimento = String(b.nascimento_em || '');
  const dataValida = /^\d{4}-\d{2}-\d{2}$/.test(nascimento) && !Number.isNaN(Date.parse(`${nascimento}T12:00:00Z`)) && new Date(`${nascimento}T12:00:00Z`).toISOString().slice(0, 10) === nascimento;
  if (!dataValida) throw new HttpError(400, 'Data de nascimento inválida.');
  const idade = anos(nascimento, hojeISO);
  if (idade < 18) throw new HttpError(422, 'O cadastro na loja é para maiores de 18 anos.');
  if (idade > 120) throw new HttpError(400, 'Data de nascimento inválida.');
  if (b.aceita_termos !== true) throw new HttpError(400, 'Para criar a conta, confirme que leu como os seus dados são usados.');
  return {
    nome, email, telefone, nascimento_em: nascimento, senha: validarSenha(b.senha),
    endereco: validarEndereco(b.endereco), aceita_whatsapp: b.aceita_whatsapp === true, preferencias: validarPreferencias(b.preferencias),
  };
}

// ---------------------------------------------------------------------------
// Código por e-mail
// ---------------------------------------------------------------------------
/** Envia o código pelo mesmo webhook dos avisos. No modo de demonstração (sem provedor), o código volta na resposta. */
async function entregarCodigo(email, codigo, finalidade) {
  const url = process.env.AVISOS_WEBHOOK_URL;
  if (!url) {
    if (modoDemo()) return { demo: true };
    throw new HttpError(503, 'O envio de e-mail não está configurado. Fale com a equipe pelo WhatsApp para concluir o cadastro.');
  }
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(process.env.AVISOS_WEBHOOK_TOKEN ? { Authorization: `Bearer ${process.env.AVISOS_WEBHOOK_TOKEN}` } : {}) },
      body: JSON.stringify({
        canal: 'email', destino: email, titulo: finalidade === 'senha' ? 'Código para trocar a senha · Encantos da Serra' : 'Seu código de confirmação · Encantos da Serra',
        mensagem: `Seu código é ${codigo}. Ele vale por ${CODIGO_MINUTOS} minutos. Se você não pediu, ignore esta mensagem.`,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return { demo: false };
  } catch (err) {
    console.error('[loja] envio do código falhou:', err.message);
    throw new HttpError(503, 'Não conseguimos enviar o código agora. Tente de novo em instantes.');
  }
}

async function abrirVerificacao(finalidade, email, dados) {
  const id = crypto.randomUUID();
  const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const entrega = await entregarCodigo(email, codigo, finalidade);
  // Um pedido novo invalida os códigos anteriores do mesmo e-mail e finalidade.
  await db.query('UPDATE loja_verificacoes SET usado_em = CURRENT_TIMESTAMP WHERE lower(email) = $1 AND finalidade = $2 AND usado_em IS NULL', [email, finalidade]);
  await db.query(`INSERT INTO loja_verificacoes (id, finalidade, email, codigo_hash, dados, expira_em) VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP + interval '${CODIGO_MINUTOS} minutes')`,
    [id, finalidade, email, hashCodigo(id, codigo), dados ? JSON.stringify(dados) : null]);
  return { verificacao_id: id, email, validade_minutos: CODIGO_MINUTOS, ...(entrega.demo ? { codigo_demo: codigo } : {}) };
}

/** Confere o código dentro da transação; a tentativa errada é contada mesmo quando a resposta é erro. */
async function conferirCodigo(finalidade, id, codigo) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) throw new HttpError(400, 'Pedido de verificação inválido.');
  const v = (await db.query('SELECT *, (expira_em < CURRENT_TIMESTAMP) AS vencido FROM loja_verificacoes WHERE id = $1 AND finalidade = $2', [id, finalidade])).rows[0];
  if (!v || v.usado_em) throw new HttpError(410, 'Este código não vale mais. Peça um novo.');
  if (v.vencido) throw new HttpError(410, 'O código expirou. Peça um novo.');
  if (v.tentativas >= MAX_TENTATIVAS) throw new HttpError(429, 'Muitas tentativas. Peça um novo código.');
  const esperado = Buffer.from(v.codigo_hash, 'hex');
  const recebido = Buffer.from(hashCodigo(v.id, String(codigo || '').replace(/\D/g, '')), 'hex');
  if (esperado.length !== recebido.length || !crypto.timingSafeEqual(esperado, recebido)) {
    await db.query('UPDATE loja_verificacoes SET tentativas = tentativas + 1 WHERE id = $1', [v.id]);
    const restam = MAX_TENTATIVAS - v.tentativas - 1;
    throw new HttpError(422, restam > 0 ? `Código incorreto. ${restam} tentativa(s) restante(s).` : 'Código incorreto. Peça um novo código.');
  }
  return v;
}

// ---------------------------------------------------------------------------
// Cadastro
// ---------------------------------------------------------------------------
async function iniciarCadastro(corpo) {
  const d = validarCadastro(corpo);
  const existe = await db.query('SELECT 1 FROM usuarios WHERE lower(email) = $1', [d.email]);
  if (existe.rows[0]) throw new HttpError(409, 'Já existe uma conta com este e-mail. Entre ou use "Esqueci a senha".');
  const { senha, ...resto } = d;
  return abrirVerificacao('cadastro', d.email, { ...resto, senha_hash: await bcrypt.hash(senha, 10) });
}

async function concluirCadastro(verificacaoId, codigo) {
  const v = await conferirCodigo('cadastro', verificacaoId, codigo);
  const d = v.dados;
  const usuario = await db.withTransaction(async (client) => {
    const usada = await client.query('UPDATE loja_verificacoes SET usado_em = CURRENT_TIMESTAMP WHERE id = $1 AND usado_em IS NULL', [v.id]);
    if (!usada.rowCount) throw new HttpError(410, 'Este código já foi usado.');
    const existe = await client.query('SELECT 1 FROM usuarios WHERE lower(email) = $1', [d.email]);
    if (existe.rows[0]) throw new HttpError(409, 'Já existe uma conta com este e-mail.');
    const canal = (await client.query("SELECT id FROM canais WHERE nome = 'Loja Online'")).rows[0];

    // Só depois do e-mail confirmado um cadastro B2C antigo (WhatsApp, formulário) com o mesmo e-mail é reaproveitado.
    let cliente = (await client.query(`
      SELECT c.* FROM clientes c WHERE c.tipo = 'B2C' AND c.ativo AND lower(c.email) = $1
        AND NOT EXISTS (SELECT 1 FROM usuarios u WHERE u.cliente_id = c.id) ORDER BY c.id LIMIT 1 FOR UPDATE`, [d.email])).rows[0];
    const consentimento = [d.nascimento_em, d.aceita_whatsapp, JSON.stringify(d.preferencias)];
    if (cliente) {
      await client.query(`UPDATE clientes SET nome = $2, telefone = $3, nascimento_em = $4, aceita_whatsapp = $5, aceita_whatsapp_em = CURRENT_TIMESTAMP, preferencias_loja = $6 WHERE id = $1`,
        [cliente.id, d.nome, d.telefone, ...consentimento]);
    } else {
      cliente = (await client.query(`
        INSERT INTO clientes (tipo, nome, telefone, email, canal_origem_id, nascimento_em, aceita_whatsapp, aceita_whatsapp_em, preferencias_loja)
        VALUES ('B2C', $1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP, $7) RETURNING *`, [d.nome, d.telefone, d.email, canal.id, ...consentimento])).rows[0];
    }
    await salvarEndereco(client, cliente.id, d.endereco);
    const u = (await client.query(`
      INSERT INTO usuarios (nome, email, senha_hash, perfil, cliente_id, email_verificado_em) VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP) RETURNING *`,
    [d.nome, d.email, d.senha_hash, PERFIL_LOJA, cliente.id])).rows[0];
    await audit(client, 'usuario', u.id, 'loja:cadastro', u, { cliente_id: cliente.id, aceita_whatsapp: d.aceita_whatsapp });
    return u;
  });
  return abrirSessao(usuario);
}

async function salvarEndereco(client, clienteId, e) {
  const atual = (await client.query('SELECT id FROM enderecos_clientes WHERE cliente_id = $1 AND principal', [clienteId])).rows[0];
  if (atual) {
    await client.query('UPDATE enderecos_clientes SET cep = $2, logradouro = $3, numero = $4, complemento = $5, bairro = $6, cidade = $7, uf = $8 WHERE id = $1',
      [atual.id, e.cep, e.logradouro, e.numero, e.complemento, e.bairro, e.cidade, e.uf]);
  } else {
    await client.query("INSERT INTO enderecos_clientes (cliente_id, descricao, cep, logradouro, numero, complemento, bairro, cidade, uf, principal) VALUES ($1, 'Entrega', $2, $3, $4, $5, $6, $7, $8, TRUE)",
      [clienteId, e.cep, e.logradouro, e.numero, e.complemento, e.bairro, e.cidade, e.uf]);
  }
}

// ---------------------------------------------------------------------------
// Sessão
// ---------------------------------------------------------------------------
async function abrirSessao(usuario, client = db) {
  const renovacao = crypto.randomBytes(32).toString('base64url');
  await client.query(`INSERT INTO loja_sessoes (usuario_id, token_hash, expira_em) VALUES ($1, $2, CURRENT_TIMESTAMP + interval '${SESSAO_DIAS} days')`, [usuario.id, sha256(renovacao)]);
  return {
    token: sign(usuario, { aud: AUD_LOJA, ttl: TOKEN_TTL_LOJA }),
    renovacao,
    cliente: { id: usuario.cliente_id, nome: usuario.nome, email: usuario.email },
  };
}

async function entrar(email, senha) {
  const u = (await db.query('SELECT * FROM usuarios WHERE lower(email) = lower($1) AND ativo AND perfil = $2', [String(email || ''), PERFIL_LOJA])).rows[0];
  // Compara sempre, para o tempo de resposta não revelar se o e-mail existe.
  const ok = await bcrypt.compare(String(senha || ''), u?.senha_hash || HASH_FALSO);
  if (!u || !ok) throw new HttpError(401, 'E-mail ou senha inválidos.');
  return abrirSessao(u);
}

/** Troca o token de renovação por um novo. Um token já trocado que reaparece indica cópia: todas as sessões caem. */
async function renovar(renovacao) {
  const hash = sha256(String(renovacao || ''));
  return db.withTransaction(async (client) => {
    const s = (await client.query('SELECT s.*, (s.expira_em < CURRENT_TIMESTAMP) AS vencida FROM loja_sessoes s WHERE s.token_hash = $1 FOR UPDATE', [hash])).rows[0];
    if (!s) throw new HttpError(401, 'Sessão encerrada. Entre novamente.');
    if (s.revogado_em) {
      await client.query('UPDATE loja_sessoes SET revogado_em = CURRENT_TIMESTAMP WHERE usuario_id = $1 AND revogado_em IS NULL', [s.usuario_id]);
      return { reuso: true };
    }
    if (s.vencida) throw new HttpError(401, 'Sessão expirada. Entre novamente.');
    const u = (await client.query('SELECT * FROM usuarios WHERE id = $1 AND ativo AND perfil = $2', [s.usuario_id, PERFIL_LOJA])).rows[0];
    if (!u) throw new HttpError(401, 'Conta desativada.');
    await client.query('UPDATE loja_sessoes SET revogado_em = CURRENT_TIMESTAMP WHERE id = $1', [s.id]);
    return abrirSessao(u, client);
  }).then((r) => {
    if (r.reuso) throw new HttpError(401, 'Sessão encerrada por segurança. Entre novamente.');
    return r;
  });
}

async function sair(renovacao) {
  await db.query('UPDATE loja_sessoes SET revogado_em = CURRENT_TIMESTAMP WHERE token_hash = $1 AND revogado_em IS NULL', [sha256(String(renovacao || ''))]);
}

// ---------------------------------------------------------------------------
// Senha esquecida
// ---------------------------------------------------------------------------
async function pedirTrocaDeSenha(email) {
  const e = so(email, 255).toLowerCase();
  if (!process.env.AVISOS_WEBHOOK_URL && !modoDemo()) throw new HttpError(503, 'O envio de e-mail não está configurado. Fale com a equipe pelo WhatsApp.');
  const u = (await db.query('SELECT id FROM usuarios WHERE lower(email) = $1 AND ativo AND perfil = $2', [e, PERFIL_LOJA])).rows[0];
  // Mesma resposta com ou sem conta, para não revelar quais e-mails têm cadastro.
  if (!u) return { verificacao_id: crypto.randomUUID(), email: e, validade_minutos: CODIGO_MINUTOS };
  return abrirVerificacao('senha', e, null);
}

async function trocarSenha(verificacaoId, codigo, senha) {
  const nova = validarSenha(senha);
  const v = await conferirCodigo('senha', verificacaoId, codigo);
  const hash = await bcrypt.hash(nova, 10);
  const u = await db.withTransaction(async (client) => {
    const usada = await client.query('UPDATE loja_verificacoes SET usado_em = CURRENT_TIMESTAMP WHERE id = $1 AND usado_em IS NULL', [v.id]);
    if (!usada.rowCount) throw new HttpError(410, 'Este código já foi usado.');
    const { rows } = await client.query('UPDATE usuarios SET senha_hash = $1, atualizado_em = CURRENT_TIMESTAMP WHERE lower(email) = $2 AND perfil = $3 AND ativo RETURNING *', [hash, v.email, PERFIL_LOJA]);
    if (!rows[0]) throw new HttpError(404, 'Conta não encontrada.');
    await client.query('UPDATE loja_sessoes SET revogado_em = CURRENT_TIMESTAMP WHERE usuario_id = $1 AND revogado_em IS NULL', [rows[0].id]);
    await audit(client, 'usuario', rows[0].id, 'loja:trocar_senha', rows[0], null);
    return rows[0];
  });
  return abrirSessao(u);
}

// ---------------------------------------------------------------------------
// Dados da conta
// ---------------------------------------------------------------------------
async function minhaConta(user) {
  const c = (await db.query('SELECT id, nome, email, telefone, nascimento_em, aceita_whatsapp, preferencias_loja FROM clientes WHERE id = $1 AND ativo', [user.cliente_id])).rows[0];
  if (!c) throw new HttpError(401, 'Conta não encontrada.');
  const e = (await db.query('SELECT cep, logradouro, numero, complemento, bairro, cidade, uf FROM enderecos_clientes WHERE cliente_id = $1 AND principal', [c.id])).rows[0];
  return { ...c, aceita_whatsapp: c.aceita_whatsapp === true, preferencias: c.preferencias_loja || {}, preferencias_loja: undefined, endereco: e || null, opcoes: PREFERENCIAS };
}

async function atualizarConta(user, b = {}) {
  await db.withTransaction(async (client) => {
    const atual = (await client.query('SELECT * FROM clientes WHERE id = $1 AND ativo FOR UPDATE', [user.cliente_id])).rows[0];
    if (!atual) throw new HttpError(401, 'Conta não encontrada.');
    const campos = {};
    if (b.telefone !== undefined) {
      campos.telefone = formatarTelefone(b.telefone);
      if (!campos.telefone) throw new HttpError(400, 'Telefone inválido: informe DDD e número.');
    }
    if (b.aceita_whatsapp !== undefined) campos.aceita_whatsapp = b.aceita_whatsapp === true;
    if (b.preferencias !== undefined) campos.preferencias_loja = JSON.stringify(validarPreferencias(b.preferencias));
    const nomes = Object.keys(campos);
    if (nomes.length) {
      const extra = 'aceita_whatsapp' in campos && campos.aceita_whatsapp !== atual.aceita_whatsapp ? ', aceita_whatsapp_em = CURRENT_TIMESTAMP' : '';
      await client.query(`UPDATE clientes SET ${nomes.map((n, i) => `${n} = $${i + 2}`).join(', ')}${extra} WHERE id = $1`, [atual.id, ...nomes.map((n) => campos[n])]);
    }
    if (b.endereco !== undefined) await salvarEndereco(client, atual.id, validarEndereco(b.endereco));
    await audit(client, 'cliente', atual.id, 'loja:atualizar_conta', user, { campos: [...nomes, ...(b.endereco !== undefined ? ['endereco'] : [])] });
  });
  return minhaConta(user);
}

module.exports = {
  PREFERENCIAS, UFS, modoDemo, anos, formatarTelefone, validarCadastro, validarEndereco, validarPreferencias, validarSenha,
  iniciarCadastro, concluirCadastro, entrar, renovar, sair, pedirTrocaDeSenha, trocarSenha, minhaConta, atualizarConta,
};
