const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const db = require('./db');
const { HttpError } = require('./http');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret';
const TOKEN_TTL = '8h';

// Perfis portados do protótipo legado (core.js PROFILES), agora aplicados no servidor.
const PROFILES = {
  administrador: {
    nome: 'Administrador Geral',
    tipo: 'interno',
    descricao: 'Visão executiva total, relatórios gerenciais e auditoria completa',
    permissoes: ['*'],
    restricoes: ['Ações críticas e estornos ficam registrados na auditoria'],
  },
  atendimento: {
    nome: 'Atendimento & Comercial',
    tipo: 'interno',
    descricao: 'Quadro de pedidos, orçamentos e CRM de clientes',
    permissoes: ['dashboard', 'catalogo:ver', 'pedidos:ver', 'pedidos:criar', 'personalizados:gerir', 'clientes:ver', 'clientes:editar'],
    restricoes: [
      'Sem acesso ao módulo financeiro global',
      'Sem alteração de saldo de estoque ou registro de perdas',
      'Sem alteração de limite de crédito (fiado)',
    ],
  },
  operacoes: {
    nome: 'Operações (Estoque & Compras)',
    tipo: 'interno',
    descricao: 'Lotes FEFO, pesagem, perdas, separação, expedição, produtores e reposição',
    permissoes: ['dashboard', 'catalogo:ver', 'catalogo:custos', 'pedidos:ver', 'estoque:ver', 'estoque:movimentar', 'produtores:ver', 'produtores:editar'],
    restricoes: [
      'Sem acesso ao financeiro e contas a receber',
      'Sem acesso a dados cadastrais de clientes',
      'Sem alteração de preços de venda',
      'Perdas e baixas de lote ficam registradas na auditoria',
    ],
  },
  financeiro: {
    nome: 'Gestão Financeira',
    tipo: 'interno',
    descricao: 'Contas a receber, vendas a prazo (fiado) e conciliação',
    permissoes: ['dashboard', 'catalogo:ver', 'catalogo:custos', 'pedidos:ver', 'clientes:ver', 'financeiro:ver', 'financeiro:receber', 'financeiro:estornar', 'chat'],
    restricoes: [
      'Sem movimentação física de lotes',
      'Sem alteração de etapas de separação/expedição',
      'Estornos exigem justificativa auditada',
    ],
  },
  cliente_b2b: {
    nome: 'Cliente Comercial (B2B)',
    tipo: 'cliente',
    descricao: 'Portal B2B: pedidos próprios, recompra e faturas a prazo',
    permissoes: ['dashboard', 'catalogo:ver', 'pedidos:ver', 'pedidos:criar', 'financeiro:ver'],
    restricoes: [
      'Vê apenas os próprios pedidos e faturas',
      'Sem acesso a estoque, custos, outros clientes ou financeiro global',
    ],
  },
  produtor: {
    nome: 'Produtor Parceiro',
    tipo: 'fornecedor',
    descricao: 'Portal do Produtor: lotes fornecidos, capacidade e certificações',
    permissoes: ['dashboard', 'catalogo:ver', 'estoque:ver', 'produtores:ver', 'pedidos:ver'],
    restricoes: [
      'Vê apenas os próprios lotes e pedidos que contêm seus produtos',
      'Sem acesso a financeiro, clientes ou lotes de outros produtores',
    ],
  },
};

function can(user, permissao) {
  if (!user) return false;
  const perms = PROFILES[user.perfil]?.permissoes || [];
  return perms.includes('*') || perms.includes(permissao);
}

function isInternal(user) {
  return Boolean(user) && PROFILES[user.perfil]?.tipo === 'interno';
}

// Cada token vale para um público só: o do ERP não entra na loja e o da loja não entra no ERP.
const AUD_ERP = 'erp';
const AUD_LOJA = 'loja';
const PERFIL_LOJA = 'cliente_b2c';
const TOKEN_TTL_LOJA = '15m';

function sign(usuario, { aud = AUD_ERP, ttl = TOKEN_TTL } = {}) {
  return jwt.sign(
    { sub: usuario.id, perfil: usuario.perfil, nome: usuario.nome, cliente_id: usuario.cliente_id, produtor_id: usuario.produtor_id, aud },
    JWT_SECRET,
    { expiresIn: ttl },
  );
}

/** Tokens emitidos antes da separação não têm `aud` e continuam valendo só para o ERP até expirarem. */
function decode(req, aud = AUD_ERP) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  try {
    const p = jwt.verify(token, JWT_SECRET);
    if ((p.aud || AUD_ERP) !== aud) return null;
    if ((p.perfil === PERFIL_LOJA) !== (aud === AUD_LOJA)) return null;
    return { id: p.sub, perfil: p.perfil, nome: p.nome, cliente_id: p.cliente_id, produtor_id: p.produtor_id };
  } catch {
    return null;
  }
}

/** Sessão da loja: exige token da loja e um cliente vinculado; toda consulta filtra por esse cliente. */
function authenticateLoja(req, res, next) {
  const user = decode(req, AUD_LOJA);
  if (!user || !user.cliente_id) return next(new HttpError(401, 'Entre na sua conta para continuar.'));
  req.user = user;
  next();
}

function optionalLoja(req, res, next) {
  req.user = decode(req, AUD_LOJA);
  next();
}

function authenticate(req, res, next) {
  const user = decode(req);
  if (!user) return next(new HttpError(401, 'Autenticação necessária.'));
  req.user = user;
  next();
}

function optionalAuth(req, res, next) {
  req.user = decode(req);
  next();
}

function requirePermission(permissao) {
  return (req, res, next) => {
    if (!can(req.user, permissao)) return next(new HttpError(403, `Perfil ${req.user?.perfil} sem permissão (${permissao}).`));
    next();
  };
}

async function login(email, senha) {
  const { rows } = await db.query('SELECT * FROM usuarios WHERE lower(email) = lower($1) AND ativo = TRUE', [email || '']);
  const usuario = rows[0];
  // Conta de consumidor não entra no ERP; a resposta é a mesma de senha errada para não revelar que o e-mail existe.
  if (!usuario || usuario.perfil === PERFIL_LOJA || !(await bcrypt.compare(String(senha || ''), usuario.senha_hash))) {
    throw new HttpError(401, 'E-mail ou senha inválidos.');
  }
  return { token: sign(usuario), usuario: publicUser(usuario) };
}

function publicUser(u) {
  const perfil = PROFILES[u.perfil];
  return {
    id: u.id,
    nome: u.nome,
    email: u.email,
    perfil: u.perfil,
    perfil_nome: perfil?.nome,
    tipo: perfil?.tipo,
    cliente_id: u.cliente_id,
    produtor_id: u.produtor_id,
    permissoes: perfil?.permissoes || [],
  };
}

module.exports = { PROFILES, AUD_LOJA, PERFIL_LOJA, TOKEN_TTL_LOJA, can, isInternal, sign, authenticate, authenticateLoja, optionalAuth, optionalLoja, requirePermission, login, publicUser };
