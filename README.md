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

Abra **[http://localhost:3001](http://localhost:3001)** para o ERP e **[http://localhost:3001/loja.html](http://localhost:3001/loja.html)** para a loja do consumidor. O Compose padrão carrega dados de demonstração; use os acessos de demonstração apresentados na tela de login para explorar os perfis. Na loja, o botão **Usar conta de demonstração** preenche `clara.almeida@email.com` / `cliente123`, uma conta com três pedidos em pontos diferentes do fluxo. Não é necessário configurar Gemini para usar o ERP, a loja ou os assistentes em modo local.

| Serviço | Responsabilidade | Acesso no ambiente local |
|---|---|---|
| `frontend` | ERP (`index.html`) e loja do consumidor (`loja.html`) em JavaScript, servidos pelo Nginx com gzip | `http://localhost:3001` |
| `api` | Express/Node.js 20: regras de negócio, JWT, permissões e agendamento de avisos | `http://localhost:4000` |
| `rag` | FastAPI/LangGraph: assistente interno, assistente de produtos da loja, busca em políticas e revisão financeira | `http://127.0.0.1:8001` |
| `postgres` | Dados operacionais e vetores com pgvector | porta `5432` |
| `redis` | Serviço auxiliar definido no Compose | porta `6379` |

O navegador chama a API, e a API encaminha as solicitações do assistente ao RAG usando um token interno. O RAG consulta o PostgreSQL. O Compose deste projeto é de **desenvolvimento e demonstração**: inclui credenciais locais, dados de exemplo e portas publicadas. Para implantação, use configuração própria, substitua os segredos, desative a carga de demo da API e restrinja o acesso às portas internas.

## Funcionalidades

- **Pedidos e catálogo:** busca e filtros, carrinho com simulação de crédito, pedidos à vista ou a prazo e fluxo de orçamento para pedidos personalizados.
- **Estoque e produtores:** lotes, validade, conferência de peso, perdas justificadas e separação pelo critério FEFO (primeiro a vencer, primeiro a sair).
- **Financeiro:** contas a receber, pagamentos parciais, estornos auditados, aging da carteira, segunda via da fatura e revisão assistida.
- **Portal B2B:** pedidos e faturas da própria empresa, crédito disponível, itens mais comprados e recompra. O portal do produtor tem escopo próprio para lotes e pedidos relacionados.
- **Relatórios:** contas a receber, vendas por produto, vendas por cliente e giro de estoque, conforme permissões. A interface oferece CSV e impressão.
- **Loja do consumidor:** catálogo, carrinho, cadastro com e-mail confirmado, Meus pedidos, conversa com a equipe e assistente de produtos, feita primeiro para o celular. Detalhes em [Loja do consumidor](#loja-do-consumidor).
- **Caixa de entrada do atendimento:** filas de frete a cotar (pelo prazo), mensagens sem resposta, exceções e meus atendimentos; no quadro de pedidos, selo de pagamento separado da etapa.
- **Avisos:** faturas próximas do vencimento ou em atraso, validade de lotes, estoque abaixo do mínimo e pedido pronto. A central funciona sem provedor externo; e-mail e WhatsApp dependem de webhook.

## Loja do consumidor

O frete não é calculado na hora: quem cota é a equipe. O caminho de um pedido é este:

1. O cliente monta o carrinho e envia. O pedido entra no quadro em **Marco Zero**, com o selo **Cotar frete em …** e o prazo contado em horas de atendimento (`COTACAO_PRAZO_HORAS`, `ATENDIMENTO_HORARIO`, `ATENDIMENTO_DIAS`).
2. O atendimento abre o pedido pela **Caixa de entrada**, informa frete, modalidade, prazo e, se quiser, desconto e um recado. Frete, desconto e adicional negativos são recusados pela API.
3. O cliente confere o total em **Meus pedidos** e aceita. Só então a cobrança é criada e o pedido vai para **Acerto**. Uma cotação vencida pode ser pedida de novo.
4. O pagamento é confirmado pela InfinitePay (quando configurada) ou pelo recebimento registrado no Financeiro. O pedido ganha o selo **✓ Pago** e segue sozinho para a separação; se faltar estoque, fica marcado como exceção na Caixa de entrada. Em modo demonstração esta etapa não existe: o aceite da cotação já aprova o pedido (veja abaixo).
5. Cada mudança vira uma mensagem na conversa do pedido, que é onde cliente e equipe se falam. A equipe pode registrar notas internas, que não aparecem na loja.

Pontos que valem saber:

- **Conta e sessão próprias.** A loja usa token de 15 minutos com renovação revogável, emitido só para ela: a API do ERP recusa token da loja e a loja recusa token do ERP. O cadastro só vira cliente depois do código enviado por e-mail.
- **Dois canais separados.** O **Assistente de produtos** responde na hora sobre receitas, combinações, preparo, conservação, preço e disponibilidade. A **conversa do pedido** é com pessoas da equipe. O assistente não vê pedidos, clientes nem dados financeiros.
- **Pagamento.** Sem `INFINITEPAY_HANDLE`, a loja mostra o total e a equipe combina o pagamento pela conversa (modo manual). Com a InfiniteTag, o cliente paga por Pix ou cartão na página da InfinitePay e a API confirma consultando o provedor.
- **Demonstração sem pagamento.** Com `LOJA_MODO_DEMO=true` e sem `INFINITEPAY_HANDLE` (o padrão do Compose), nenhum pagamento é cobrado: quando o cliente aceita a cotação do frete, o pedido é aprovado na hora e vai para a separação. A conta do pedido é quitada por um lançamento marcado como **Demonstração** (com a observação de que nenhum valor foi recebido), que aparece no Financeiro e entra nos totais de recebimentos. Pedido aceito antes de o modo ser ligado, ainda sem nenhum valor recebido, é aprovado pela rotina da loja em até cinco minutos. Com a InfiniteTag configurada a cobrança real volta a valer; com `LOJA_MODO_DEMO=false`, vale o modo manual.
- **Código de cadastro na tela.** Com `LOJA_MODO_DEMO=true` e sem provedor de e-mail, o código de confirmação aparece na própria tela. Desative em produção.
- **Recomendações.** As preferências do cadastro (categorias, ocasiões e o que evitar) e as compras anteriores ordenam a faixa **Para você**; somadas, sem dados individuais, alimentam a revisão financeira.

## Perfis e permissões

| Perfil | Acesso principal |
|---|---|
| `administrador` | Visão global, auditoria, relatórios e configurações operacionais. |
| `atendimento` | Catálogo, criação de pedidos, personalizados e CRM; sem acesso ao financeiro global. |
| `operacoes` | Estoque, lotes, produtores e operação de pedidos; sem acesso ao financeiro. |
| `financeiro` | Carteira, recebimentos, estornos e assistente; sem movimentação física de lotes. |
| `cliente_b2b` | Catálogo, pedidos e faturas da própria empresa; sem acesso à carteira global ou ao assistente. |
| `produtor` | Catálogo e informações vinculadas à própria operação; sem acesso ao financeiro ou ao cadastro de clientes. |

O consumidor da loja não é um perfil do ERP: tem conta própria e enxerga somente os próprios pedidos, endereço e conversas.

A referência para permissões é [`services/api/src/auth.js`](services/api/src/auth.js), também exposta em [`GET /api/perfis`](http://localhost:4000/api/perfis). Além da permissão por módulo, a API aplica escopo por cliente ou produtor nas rotas correspondentes.

## Assistente e revisão financeira

O assistente responde perguntas sobre dados do ERP e políticas internas. Sem `GEMINI_API_KEY`, usa busca textual e monta as respostas a partir das fontes locais. Com a chave, habilita busca vetorial quando há embeddings disponíveis e pode usar o Gemini para redigir respostas. Os guardrails validam formatos reconhecidos, como valores, datas e números de pedido, e bloqueiam padrões conhecidos de vazamento de instruções e alegações de ações executadas. O assistente não registra pagamentos nem altera pedidos pelo chat.

Perguntas de cozinha também são respondidas no assistente interno ("receita com provolone", "o que combina com goiabada"), a partir da mesma base da loja. A palavra *receita* continua financeira quando vem com período ou termos de negócio ("receita do mês", "receita caiu").

### Assistente de produtos

A loja pergunta em `POST /api/loja/assistente`; a API repassa ao RAG em `POST /api/rag/produtos`. As respostas saem de uma base curada, [`services/rag/conhecimento/produtos.json`](services/rag/conhecimento/produtos.json), com 27 famílias de produto, 19 receitas e sugestões por ocasião, combinada com o catálogo público (nome, preço, unidade e disponibilidade). Para acrescentar uma receita ou uma família, edite esse arquivo e reconstrua o serviço `rag`; `test_produtos` confere se todo produto ativo tem família.

| Pergunta | De onde vem a resposta |
|---|---|
| Receita, preparo, conservação, combinações | Base curada. Receitas, preços e avisos nunca passam pelo modelo. |
| Preço e disponibilidade | Catálogo, lido na hora. |
| Frete, pagamento, troca, como pedir | Textos fixos da loja; o frete é sempre "a equipe calcula". |
| Saúde, alergia, ingredientes | Não responde: orienta a conferir o rótulo ou falar com a equipe. |
| Dados internos, pedidos de outras pessoas, tentativa de mudar as instruções | Bloqueado. |

Com `GEMINI_API_KEY`, o modelo pode apenas reescrever com outras palavras as respostas de preparo, combinação e comparação. O texto é descartado se trouxer número, preço, promessa ou alegação que não estava na resposta original.

A seção **Financeiro → Revisão assistida** é acessível a administrador e financeiro. Os achados vêm de consultas SQL predefinidas em transações de leitura; o modelo não calcula os indicadores nem gera SQL para esse painel. Quando configurado, o Gemini recebe os achados para redigir o resumo. Se o modelo estiver indisponível ou o texto for descartado pelas verificações, o painel exibe um resumo pelas regras.

| Achado | Como ler |
|---|---|
| Atraso | Compara o saldo vencido hoje com o saldo vencido 30 dias atrás, considerando os pagamentos, estornos e cancelamentos que já haviam ocorrido na data de cada apuração. |
| Vencimentos e previsão | Exibe o saldo em aberto com vencimento até 7 e 30 dias, a partir de hoje. É uma projeção pelo calendário de vencimentos, não uma garantia de entrada de caixa. |
| Ritmo de recebimentos | Compara pagamentos não estornados nos últimos 30 dias com os 30 anteriores. Quando há faturas quitadas recentes, traz também o prazo médio entre emissão e quitação. |
| Concentração | Mostra a participação do maior cliente e dos até três maiores no saldo aberto; depende de haver saldo na carteira. |
| Loja online | Funil dos últimos 30 dias: pedidos enviados, cotados, aceitos e pagos, mais o que está parado (sem cotação, fora do prazo, aceito sem pagamento há mais de 24 horas, pago sem estoque). |
| Interesses dos clientes | Soma das preferências declaradas no cadastro da loja. Aparece só quando há cadastros com preferência e avisa quando a amostra é pequena. |

Cada cartão traz um **Próximo passo**, escolhido por regra a partir dos mesmos números do achado (por exemplo, qual fatura cobrar primeiro). O resumo do topo termina com o próximo passo do achado mais urgente.

Os cartões apontam para faturas e clientes conforme as permissões e oferecem perguntas para abrir o assistente. A API guarda o resultado por perfil por cinco minutos; **Atualizar** solicita uma nova apuração.

## Configuração

| Variável | Uso |
|---|---|
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Chave opcional do Gemini e modelo usado na redação. O padrão do Compose é `gemini-2.5-flash`. |
| `RAG_INTERNAL_TOKEN` | Segredo compartilhado entre API e RAG. O mesmo valor é passado aos dois serviços. |
| `LANGSMITH_API_KEY`, `LANGSMITH_TRACING` | Configuração opcional de observabilidade do LangGraph. |
| `AVISOS_INTERVALO_MIN` | Intervalo de processamento dos avisos; padrão de 15 minutos. |
| `AVISOS_WEBHOOK_URL`, `AVISOS_WEBHOOK_TOKEN` | Destino opcional da fila de avisos e token Bearer do webhook, se necessário. Também entrega o código do cadastro por e-mail e o aviso de cotação pronta por WhatsApp. |
| `LOJA_MODO_DEMO` | Com `true`, o código de confirmação do cadastro aparece na tela quando não há provedor de e-mail e, sem a InfiniteTag, os pedidos da loja são aprovados sem pagamento no aceite da cotação. Use `false` em produção. |
| `LOJA_PUBLIC_URL` | Endereço público da loja, usado nos avisos e na volta do pagamento. |
| `COTACAO_PRAZO_HORAS`, `COTACAO_VALIDADE_HORAS` | Prazo da equipe para cotar o frete, em horas de atendimento (padrão 4), e validade da cotação enviada (padrão 48). |
| `ATENDIMENTO_HORARIO`, `ATENDIMENTO_DIAS` | Expediente usado no prazo da cotação: `09:00-18:00` e dias da semana, com 0 para domingo. |
| `INFINITEPAY_HANDLE`, `INFINITEPAY_API_KEY`, `PAGAMENTO_PRAZO_HORAS` | InfiniteTag do Checkout Integrado, chave opcional e prazo do link. Sem a InfiniteTag, o pagamento fica em modo manual (ou dispensado, com `LOJA_MODO_DEMO=true`). |
| `API_PUBLIC_URL` | Endereço público HTTPS da API para o webhook da InfinitePay. Sem ele, a confirmação acontece quando o cliente volta do checkout. |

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
| `GET /api/atendimento/caixa` | Filas da loja para a equipe, contagens e métricas de 30 dias. |
| `POST /api/pedidos/:id/cotacoes` | Publica a cotação de frete de um pedido da loja. |
| `GET` e `POST /api/pedidos/:id/mensagens` | Conversa do pedido vista pela equipe; o `POST` aceita `interna: true` para nota interna. |

As rotas em `/api/loja/*` são da loja e usam o token do consumidor, obtido em `POST /api/loja/sessao`. Respostas JSON maiores saem comprimidas quando o cliente envia `Accept-Encoding: gzip`.

Valores enviados como `*_centavos` são inteiros em centavos; as regras de peso usam milésimos. A referência de datas operacionais é `America/Sao_Paulo`.

## Testes e manutenção local

```bash
# Unitários da API, com Node.js 20 instalado na máquina.
(cd services/api && npm install && npm test)

# Assistente de produtos, guardrails e revisão financeira; o banco de demonstração deve estar ativo.
docker compose exec -T rag python -m unittest -v test_produtos test_guardrails test_insights

# Cenários de aceite da loja, do cadastro ao pagamento, em um banco separado que o script cria e apaga.
sh scripts/teste-loja.sh

# Ensaio manual da loja sem tocar nos dados de demonstração: sobe uma segunda API na porta 4010.
sh scripts/loja-ensaio.sh subir      # depois abra http://localhost:3001/loja.html?api=4010
sh scripts/loja-ensaio.sh derrubar

# Logs e reconstrução de um serviço após editar código.
docker compose logs --tail=100 api rag
docker compose up -d --build --no-deps api

# Para encerrar sem apagar os volumes de dados.
docker compose stop
```

Os unitários da API cobrem regras de negócio, escopo de avisos, relatórios e as regras da loja (valores, prazo de cotação, selo de pagamento, separação de tokens). `scripts/teste-loja.sh` roda 14 cenários contra uma API de teste com uma InfinitePay simulada, incluindo clique duplo no envio, confirmação de pagamento repetida, cotação revisada e tentativa de abrir o pedido de outra conta. Os dois scripts usam a imagem e a rede dos contêineres do Compose, que precisam estar no ar. A suíte `npm run test:api`, em `services/api`, é diferente: chama uma API em execução (`API_URL`, padrão `http://localhost:4000`) e **grava dados** durante os testes. Use somente uma instância descartável com dados de demonstração.

Se um serviço não subir, consulte `docker compose ps` e os logs, confira se as portas da tabela estão livres e valide a configuração com `docker compose config --quiet`. Se só o resumo continuar no modo local, confira `/health` do RAG e `/api/assistente/status`. Após alterar a configuração do Gemini, recrie o serviço com `docker compose up -d --no-deps rag`; após alterar um segredo compartilhado, recrie tanto `api` quanto `rag`.

## Organização do código

- [`services/frontend/public`](services/frontend/public): SPA do ERP, estilos e módulos de tela em `js/telas/`; `index.html` define a ordem de carregamento dos scripts. A loja fica em `loja.html`, `loja.css` e `js/loja/`, sem depender dos arquivos do ERP.
- [`services/api/src`](services/api/src): rotas Express, autenticação, regras de negócio, serviços e migrações aplicadas na inicialização da API.
- [`services/rag/main.py`](services/rag/main.py): busca em políticas, grafo do assistente, guardrails e apuração da revisão financeira. [`services/rag/produtos.py`](services/rag/produtos.py) responde às perguntas sobre produtos a partir de `conhecimento/produtos.json`.
- [`scripts`](scripts): cenários de aceite e ensaio da loja em banco separado.
- [`docker/postgres`](docker/postgres): esquema, views e SQL de carga inicial do PostgreSQL. Scripts de inicialização não são reaplicados automaticamente a um volume já existente.

## Histórico do projeto

- [Análise do legado e visão da v2](analise-projeto-legado.md): regras de negócio levantadas e arquitetura originalmente proposta.
- [Loja B2C: proposta, plano e situação do piloto](proposta-loja-b2c.md): decisões da loja do consumidor, o que foi entregue e o que depende de conta externa.
- [Melhorias e tendências](melhorias-e-tendencias.md): diagnóstico, propostas e priorização histórica. Esses documentos não são uma lista do que está implantado.
