const express = require('express');
const cors = require('cors');
const db = require('./db');
const { PROFILES, authenticate, login, publicUser } = require('./auth');
const { ah, errorHandler, HttpError } = require('./http');
const { seedDemo } = require('./seedDemo');
const { migrar } = require('./migracoes');
const { agendarAvisos } = require('./services/avisos');

const app = express();
app.set('trust proxy', true);
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const PORT = process.env.PORT || 4000;

const ROTAS = [
  ['GET', '/health', 'Status do serviço e do banco'],
  ['GET', '/api/rotas', 'Catálogo de rotas'],
  ['GET', '/api/perfis', 'Perfis RBAC com permissões e restrições'],
  ['POST', '/api/auth/login', 'Login (email, senha) → JWT'],
  ['GET', '/api/auth/me', 'Usuário autenticado'],
  ['GET', '/api/publico/empresa', 'Dados institucionais da loja'],
  ['POST', '/api/publico/pedidos', 'Formulário público de pedido (sem login)'],
  ['GET', '/api/produtos', 'Catálogo com busca, categoria, preço, disponibilidade, promoção, ordenação e paginação'],
  ['GET', '/api/produtos/:idOuSlug', 'Ficha do produto (lotes para equipe interna)'],
  ['GET', '/api/produtos/:idOuSlug/preco', 'Preço, parcelas e Pix'],
  ['GET', '/api/categorias', 'Categorias oficiais com contagem'],
  ['GET', '/api/canais', 'Canais de origem'],
  ['GET', '/api/dashboard', 'Painel por perfil'],
  ['GET', '/api/pedidos', 'Pedidos (status, tipo, cliente_id, busca, ativos)'],
  ['POST', '/api/pedidos', 'Criar pedido (idempotente por chave_idempotencia)'],
  ['GET', '/api/pedidos/:id', 'Detalhe com itens, histórico, alocações, orçamento e financeiro'],
  ['POST', '/api/pedidos/:id/transicao', 'Avançar etapa {status, motivo}'],
  ['GET', '/api/pedidos/:id/sugestao-separacao', 'Guia FEFO de separação e embalagem'],
  ['POST', '/api/pedidos/:id/orcamentos', 'Enviar revisão de orçamento (personalizado)'],
  ['POST', '/api/pedidos/:id/orcamentos/:revisao/aprovar', 'Aprovar orçamento com evidência'],
  ['POST', '/api/pedidos/:id/orcamentos/:revisao/recusar', 'Recusar orçamento'],
  ['POST', '/api/pedidos/:id/recompra', 'Recompra B2B com preços atuais'],
  ['GET', '/api/estoque/lotes', 'Lotes FEFO (status=bloqueado|alerta)'],
  ['POST', '/api/estoque/lotes', 'Entrada de lote com conferência de peso'],
  ['POST', '/api/estoque/lotes/:id/perdas', 'Perda justificada'],
  ['GET', '/api/estoque/movimentos', 'Movimentações de estoque'],
  ['GET', '/api/estoque/alertas', 'Alertas de validade e reposição'],
  ['POST', '/api/estoque/conferencia-peso', 'Tolerância de pesagem ±5%'],
  ['GET', '/api/clientes', 'Clientes B2C/B2B com métricas'],
  ['POST', '/api/clientes', 'Cadastrar cliente'],
  ['GET', '/api/clientes/:id', 'Ficha, endereços, histórico e contas'],
  ['PATCH', '/api/clientes/:id', 'Atualizar cliente (crédito só administrador)'],
  ['POST', '/api/clientes/:id/enderecos', 'Adicionar endereço'],
  ['GET', '/api/financeiro/contas-receber', 'Contas a receber (status=pendente|parcial|vencida|quitada)'],
  ['GET', '/api/financeiro/resumo', 'Aging e previsão de recebimentos'],
  ['POST', '/api/financeiro/pagamentos', 'Registrar recebimento (idempotente)'],
  ['POST', '/api/financeiro/pagamentos/:id/estorno', 'Estornar pagamento com motivo'],
  ['GET', '/api/produtores', 'Produtores, certificações e capacidade'],
  ['POST', '/api/produtores', 'Cadastrar produtor'],
  ['POST', '/api/produtores/:id/certificacoes', 'Registrar certificação'],
  ['PUT', '/api/produtores/:id/produtos/:produtoId', 'Capacidade e custo de referência'],
  ['GET', '/api/exportacao/produtos.csv', 'Exportação CSV (UTF-8 BOM)'],
  ['GET', '/api/exportacao/completo.json', 'Exportação completa JSON'],
  ['GET', '/api/assistente/status', 'Modo do assistente RAG (local ou Gemini) e documentos indexados'],
  ['POST', '/api/assistente/chat', 'Pergunta ao assistente {pergunta, sessao_id}'],
  ['POST', '/api/assistente/chat/stream', 'Pergunta ao assistente com eventos SSE por etapa do grafo'],
  ['POST', '/api/pedidos/simular', 'Prévia do carrinho: preço pela tabela do cliente, total e análise de crédito'],
  ['GET', '/api/financeiro/contas-receber/:id/fatura', 'Segunda via da fatura (emitente, cliente, itens e pagamentos)'],
  ['GET', '/api/assistente/insights', 'Revisão assistida do financeiro: achados calculados e resumo do assistente (atualizar=true)'],
  ['GET', '/api/avisos', 'Avisos do perfil (todos=true inclui resolvidos)'],
  ['GET', '/api/avisos/contagem', 'Avisos não lidos e abertos'],
  ['POST', '/api/avisos/lidos', 'Marcar avisos como lidos {ids?}'],
  ['POST', '/api/avisos/gerar', 'Gerar avisos agora (administrador)'],
  ['GET', '/api/avisos/envios', 'Fila de envios por e-mail e WhatsApp (administrador)'],
  ['GET', '/api/relatorios', 'Relatórios disponíveis para o perfil'],
  ['GET', '/api/relatorios/:tipo', 'Relatório (ini, fim, formato=csv)'],
  ['GET', '/api/portal/resumo', 'Portal B2B: crédito, faturas, pedidos para repetir e mais comprados'],
].map(([method, path, descricao]) => ({ method, path, descricao }));

app.get('/health', ah(async (req, res) => {
  const { rows } = await db.query('SELECT NOW() AS now, (SELECT COUNT(*) FROM produtos)::INTEGER AS produtos, (SELECT COUNT(*) FROM pedidos)::INTEGER AS pedidos');
  res.json({ status: 'ok', service: 'encantos-api', time: rows[0].now, produtos: rows[0].produtos, pedidos: rows[0].pedidos });
}));

app.get('/api/rotas', (req, res) => res.json({ service: 'Encantos da Serra ERP API v2', endpoints: ROTAS }));
app.get('/api/perfis', (req, res) => res.json(Object.entries(PROFILES).map(([id, p]) => ({ id, ...p }))));

app.post('/api/auth/login', ah(async (req, res) => {
  res.json(await login(req.body.email, req.body.senha));
}));
app.get('/api/auth/me', authenticate, ah(async (req, res) => {
  const { rows } = await db.query('SELECT * FROM usuarios WHERE id = $1 AND ativo', [req.user.id]);
  if (!rows[0]) throw new HttpError(401, 'Usuário inativo.');
  res.json(publicUser(rows[0]));
}));

app.use('/api/publico', require('./routes/publico').router);
app.use('/api', require('./routes/catalogo'));
app.use('/api', require('./routes/painel'));
app.use('/api/pedidos', require('./routes/pedidos'));
app.use('/api/estoque', require('./routes/estoque'));
app.use('/api/clientes', require('./routes/clientes'));
app.use('/api/financeiro', require('./routes/financeiro'));
app.use('/api/produtores', require('./routes/produtores'));
app.use('/api/assistente', require('./routes/assistente'));
app.use('/api/avisos', require('./routes/avisos'));
app.use('/api/relatorios', require('./routes/relatorios'));
app.use('/api/portal', require('./routes/portal'));

app.use((req, res, next) => next(new HttpError(404, `Rota ${req.method} ${req.path} não encontrada.`)));
app.use(errorHandler);

async function start() {
  await migrar();
  if (process.env.SEED_DEMO !== 'false') {
    try {
      await seedDemo();
    } catch (err) {
      console.error('[seed-demo] falhou:', err.message);
    }
  }
  app.listen(PORT, () => console.log(`[Encantos API v2] Rodando na porta ${PORT}`));
  agendarAvisos();
}

if (require.main === module) start();

module.exports = { app };
