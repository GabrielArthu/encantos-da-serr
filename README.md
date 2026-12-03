# Encantos da Serra — ERP v2

ERP para operação de um empório: catálogo, vendas, estoque por lote, relacionamento com clientes, contas a receber e portais para parceiros. Este guia descreve a **implementação atual**. As análises e propostas anteriores estão na seção [Histórico do projeto](#histórico-do-projeto).

## Início rápido

Pré-requisitos: Docker em execução e Docker Compose. Se `docker compose version` não estiver disponível, mas `docker-compose version` funcionar, use `docker-compose` no lugar de `docker compose` nos comandos abaixo. Execute na raiz do projeto:

```bash
# Preserva um .env que já esteja configurado.
test -f .env || cp .env.example .env
docker compose up -d --build
docker compose ps
curl -fsS http://localhost:4000/health
curl -fsS http://127.0.0.1:8001/health
```

Abra **[http://localhost:3001](http://localhost:3001)**. O Compose padrão carrega dados de demonstração; use os acessos de demonstração apresentados na tela de login para explorar os perfis. Não é necessário configurar Gemini para usar o ERP ou o assistente em modo local.

| Serviço | Responsabilidade | Acesso no ambiente local |
|---|---|---|
| `frontend` | SPA em JavaScript, servida pelo Nginx | `http://localhost:3001` |
| `api` | Express/Node.js 20: regras de negócio, JWT, permissões e agendamento de avisos | `http://localhost:4000` |
| `rag` | FastAPI/LangGraph: assistente, busca em políticas e revisão financeira | `http://127.0.0.1:8001` |
| `postgres` | Dados operacionais e vetores com pgvector | porta `5432` |
| `redis` | Serviço auxiliar definido no Compose | porta `6379` |

O navegador chama a API, e a API encaminha as solicitações do assistente ao RAG usando um token interno. O RAG consulta o PostgreSQL. O Compose deste projeto é de **desenvolvimento e demonstração**: inclui credenciais locais, dados de exemplo e portas publicadas. Para implantação, use configuração própria, substitua os segredos, desative a carga de demo da API e restrinja o acesso às portas internas.

## Funcionalidades

- **Pedidos e catálogo:** busca e filtros, carrinho com simulação de crédito, pedidos à vista ou a prazo e fluxo de orçamento para pedidos personalizados.
- **Estoque e produtores:** lotes, validade, conferência de peso, perdas justificadas e separação pelo critério FEFO (primeiro a vencer, primeiro a sair).
- **Financeiro:** contas a receber, pagamentos parciais, estornos auditados, aging da carteira, segunda via da fatura e revisão assistida.
- **Portal B2B:** pedidos e faturas da própria empresa, crédito disponível, itens mais comprados e recompra. O portal do produtor tem escopo próprio para lotes e pedidos relacionados.
- **Relatórios:** contas a receber, vendas por produto, vendas por cliente e giro de estoque, conforme permissões. A interface oferece CSV e impressão.
- **Avisos:** faturas próximas do vencimento ou em atraso, validade de lotes, estoque abaixo do mínimo e pedido pronto. A central funciona sem provedor externo; e-mail e WhatsApp dependem de webhook.

## Perfis e permissões

| Perfil | Acesso principal |
|---|---|
| `administrador` | Visão global, auditoria, relatórios e configurações operacionais. |
| `atendimento` | Catálogo, criação de pedidos, personalizados e CRM; sem acesso ao financeiro global. |
| `operacoes` | Estoque, lotes, produtores e operação de pedidos; sem acesso ao financeiro. |
| `financeiro` | Carteira, recebimentos, estornos e assistente; sem movimentação física de lotes. |
| `cliente_b2b` | Catálogo, pedidos e faturas da própria empresa; sem acesso à carteira global ou ao assistente. |
| `produtor` | Catálogo e informações vinculadas à própria operação; sem acesso ao financeiro ou ao cadastro de clientes. |

A referência para permissões é [`services/api/src/auth.js`](services/api/src/auth.js), também exposta em [`GET /api/perfis`](http://localhost:4000/api/perfis). Além da permissão por módulo, a API aplica escopo por cliente ou produtor nas rotas correspondentes.

## Assistente e revisão financeira

O assistente responde perguntas sobre dados do ERP e políticas internas. Sem `GEMINI_API_KEY`, usa busca textual e monta as respostas a partir das fontes locais. Com a chave, habilita busca vetorial quando há embeddings disponíveis e pode usar o Gemini para redigir respostas. Os guardrails validam formatos reconhecidos, como valores, datas e números de pedido, e bloqueiam padrões conhecidos de vazamento de instruções e alegações de ações executadas. O assistente não registra pagamentos nem altera pedidos pelo chat.

A seção **Financeiro → Revisão assistida** é acessível a administrador e financeiro. Os achados vêm de consultas SQL predefinidas em transações de leitura; o modelo não calcula os indicadores nem gera SQL para esse painel. Quando configurado, o Gemini recebe os achados para redigir o resumo. Se o modelo estiver indisponível ou o texto for descartado pelas verificações, o painel exibe um resumo pelas regras.

| Achado | Como ler |
|---|---|
| Atraso | Compara o saldo vencido hoje com o saldo vencido 30 dias atrás, considerando os pagamentos, estornos e cancelamentos que já haviam ocorrido na data de cada apuração. |
| Vencimentos e previsão | Exibe o saldo em aberto com vencimento até 7 e 30 dias, a partir de hoje. É uma projeção pelo calendário de vencimentos, não uma garantia de entrada de caixa. |
| Ritmo de recebimentos | Compara pagamentos não estornados nos últimos 30 dias com os 30 anteriores. Quando há faturas quitadas recentes, traz também o prazo médio entre emissão e quitação. |
| Concentração | Mostra a participação do maior cliente e dos até três maiores no saldo aberto; depende de haver saldo na carteira. |

Os cartões apontam para faturas e clientes conforme as permissões e oferecem perguntas para abrir o assistente. A API guarda o resultado por perfil por cinco minutos; **Atualizar** solicita uma nova apuração.

## Configuração

| Variável | Uso |
|---|---|
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Chave opcional do Gemini e modelo usado na redação. O padrão do Compose é `gemini-2.5-flash`. |
| `RAG_INTERNAL_TOKEN` | Segredo compartilhado entre API e RAG. O mesmo valor é passado aos dois serviços. |
| `LANGSMITH_API_KEY`, `LANGSMITH_TRACING` | Configuração opcional de observabilidade do LangGraph. |
| `AVISOS_INTERVALO_MIN` | Intervalo de processamento dos avisos; padrão de 15 minutos. |
| `AVISOS_WEBHOOK_URL`, `AVISOS_WEBHOOK_TOKEN` | Destino opcional da fila de avisos e token Bearer do webhook, se necessário. |

Para avisos externos, adicione as variáveis `AVISOS_*` ao `.env`. O webhook recebe um `POST` JSON com `envio_id`, `canal`, `destino`, `titulo` e `mensagem`. O provedor é responsável pela entrega; a API registra o resultado. Sem URL, os envios são marcados como `sem_provedor`.

O `.env` é lido pelo Compose, mas só as variáveis referenciadas em [`docker-compose.yml`](docker-compose.yml) chegam aos containers. No Compose padrão, por exemplo, `JWT_SECRET`, `DATABASE_URL` e `SEED_DEMO` são definidos na configuração do serviço, não por substituição do `.env`. Não coloque chaves reais no `.env.example`.

## API

Consulte [`GET /api/rotas`](http://localhost:4000/api/rotas) para o catálogo de endpoints. Rotas protegidas usam `Authorization: Bearer <token>`; `POST /api/auth/login` recebe o JSON `{ "email": "...", "senha": "..." }` e retorna o token. Exemplos de consulta após autenticar:

| Rota | Resultado |
|---|---|
| `GET /api/auth/me` | Usuário autenticado. |
| `GET /api/financeiro/contas-receber/:id/fatura` | Dados da segunda via da fatura, respeitando o escopo do cliente. |
| `GET /api/assistente/insights?atualizar=true` | Achados e resumo do financeiro, sem usar o cache. Omita o parâmetro para permitir cache. |
| `POST /api/assistente/chat` | Resposta a uma pergunta. O corpo aceita `pergunta` e `sessao_id` opcional. |
| `GET /api/avisos` | Avisos disponíveis para o perfil autenticado. |
| `GET /api/relatorios` | Lista de relatórios disponíveis para o perfil. |
| `GET /api/relatorios/:tipo?formato=csv` | Exportação de um relatório permitido. Alguns relatórios aceitam `ini` e `fim` em `AAAA-MM-DD`. |
| `GET /api/portal/resumo` | Resumo do cliente autenticado no portal B2B. |

Valores enviados como `*_centavos` são inteiros em centavos; as regras de peso usam milésimos. A referência de datas operacionais é `America/Sao_Paulo`.

## Testes e manutenção local

```bash
# Unitários da API, com Node.js 20 instalado na máquina.
(cd services/api && npm install && npm test)

# Guardrails e revisão financeira; o banco de demonstração deve estar ativo.
docker compose exec -T rag python -m unittest -v test_guardrails test_insights

# Logs e reconstrução de um serviço após editar código.
docker compose logs --tail=100 api rag
docker compose up -d --build --no-deps api

# Para encerrar sem apagar os volumes de dados.
docker compose stop
```

Os unitários da API cobrem regras de negócio, escopo de avisos e relatórios. A suíte `npm run test:api`, em `services/api`, é diferente: chama uma API em execução (`API_URL`, padrão `http://localhost:4000`) e **grava dados** durante os testes. Use somente uma instância descartável com dados de demonstração.

Se um serviço não subir, consulte `docker compose ps` e os logs, confira se as portas da tabela estão livres e valide a configuração com `docker compose config --quiet`. Se só o resumo continuar no modo local, confira `/health` do RAG e `/api/assistente/status`. Após alterar a configuração do Gemini, recrie o serviço com `docker compose up -d --no-deps rag`; após alterar um segredo compartilhado, recrie tanto `api` quanto `rag`.

## Organização do código

- [`services/frontend/public`](services/frontend/public): SPA, estilos e módulos de tela em `js/telas/`; `index.html` define a ordem de carregamento dos scripts.
- [`services/api/src`](services/api/src): rotas Express, autenticação, regras de negócio, serviços e migrações aplicadas na inicialização da API.
- [`services/rag/main.py`](services/rag/main.py): busca em políticas, grafo do assistente, guardrails e apuração da revisão financeira.
- [`docker/postgres`](docker/postgres): esquema, views e SQL de carga inicial do PostgreSQL. Scripts de inicialização não são reaplicados automaticamente a um volume já existente.

## Histórico do projeto

- [Análise do legado e visão da v2](analise-projeto-legado.md): regras de negócio levantadas e arquitetura originalmente proposta.
- [Melhorias e tendências](melhorias-e-tendencias.md): diagnóstico, propostas e priorização histórica. Esses documentos não são uma lista do que está implantado.
