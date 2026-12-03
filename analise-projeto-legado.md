# Encantos da Serra — Análise do Projeto Legado & Visão da Nova Solução

> Documento de referência para a construção do **Encantos da Serra ERP v2**, baseado na engenharia reversa completa do [repositório original](https://github.com/pwdro2brb/encantos-da-serra-erp).

---

## 1. Objetivo do Projeto Original

O projeto é um **protótipo acadêmico de ERP** (Enterprise Resource Planning) desenvolvido no contexto de Engenharia da Computação para a empresa **Encantos da Serra**, um empório de produtos artesanais mineiros (queijos, doces, embutidos, destilados) localizado na região da Serra da Canastra, MG.

O objetivo central é **organizar e dar visibilidade ao atendimento, pedidos, estoque e financeiro** da empresa em um ambiente unificado, substituindo controles manuais e dispersos.

---

## 2. Stack Tecnológica Atual

| Camada | Tecnologia | Observações |
|---|---|---|
| **Frontend** | HTML + CSS + JS vanilla | Arquivos estáticos em `prototipo/dist/` |
| **Backend / API** | Node.js 20+ (server.mjs) | Servidor HTTP puro, sem framework |
| **Regras de negócio** | `core.js` (IIFE) | Motor de regras exportado como CommonJS |
| **Persistência** | `localStorage` (browser) / memória RAM (server) | Sem banco de dados real conectado |
| **Modelo de dados proposto** | SQLite 3 (`database/schema.sql`) | 29 tabelas — proposta separada, não conectada |
| **Catálogo** | `products.json` (150KB) | 69 produtos extraídos da loja oficial |
| **Testes** | Node.js `--test` nativo | Testes de regras de negócio e API |

> [!WARNING]
> **Não há persistência real.** O estado é mantido em memória no servidor e em `localStorage` no browser. Reiniciar o servidor perde tudo. Não há autenticação, autorização real, nem sincronização entre clientes.

---

## 3. Arquitetura Atual

```mermaid
flowchart LR
    subgraph Browser["🖥️ Navegador"]
        UI["app.js + official-ui.js"]
        LS["localStorage"]
    end
    subgraph Server["🟢 Node.js (server.mjs)"]
        API["REST API (HTTP puro)"]
        CORE["core.js (Regras ERP)"]
        MEM["Estado em memória"]
    end
    UI --> LS
    UI --> API
    API --> CORE
    CORE --> MEM
```

---

## 4. Módulos Funcionais

### 4.1 Visão Geral (Dashboard)

- Contadores: pedidos em andamento, valor de concluídos no dia, saldo a receber
- Alertas de estoque (validade próxima, estoque mínimo)
- Pedidos recentes e distribuição por etapa
- Feed de atividades recentes

### 4.2 Catálogo de Produtos

- 69 produtos com nome, descrição, preço, fotos, slug, SKU e categoria
- Busca textual, filtro por categoria, faixa de preço, disponibilidade e desconto
- Ordenação (nome, preço, desconto) e paginação
- Ficha de produto com galeria de imagens e simulação de parcelamento
- 11 categorias oficiais (Queijos, Doces, Destilados, Embutidos, etc.)

### 4.3 Atendimento e Pedidos

- **Formulário de entrada** — cliente informa dados e seleciona produtos
- **Quadro Kanban** com 5 etapas: `Novo → Em Análise → Em Separação → Pronto → Concluído`
- Status adicional: `Cancelado`
- Tipos: pedido padrão e personalizado
- Condições de pagamento: `à vista` (pix, cartão) ou `a prazo` (fiado com vencimento)
- Canal de origem preservado (WhatsApp, Instagram, Formulário, Presencial)

### 4.4 Pedidos Personalizados

- Cestas, kits, cartões e embalagens especiais
- Descrição livre, ocasião, instrução de embalagem e referência
- Sistema de orçamentos com revisões (rascunho → enviado → aprovado/recusado)
- Exige aprovação formal antes do avanço para separação

### 4.5 Clientes (CRM)

- Tipos: **B2C** (consumo final) e **B2B** (comercial/revenda)
- Dados: nome, documento, telefone, email, canal de origem, cidade
- Tabela comercial vinculada (preços diferenciados B2B)
- Controle de fiado: autorização e limite de crédito
- Endereços com marcação de principal
- Histórico de pedidos e funcionalidade de **recompra** (B2B)

### 4.6 Estoque e Lotes (FEFO)

**Lógica FEFO (First Expired, First Out):**
- Lotes rastreados por: produto, produtor, código, fabricação, validade, recebimento, localização e custo
- Separação automática sugere lote com **menor validade** primeiro
- **Alerta**: lotes com ≤ 15 dias de validade
- **Bloqueio**: lotes com ≤ 7 dias (incluindo o 7°) não podem ser usados em pedidos online
- **Reserva provisória** (soft-lock): reserva lotes ao avançar para separação, libera se cancelar
- **Baixa idempotente**: conclusão do pedido baixa o estoque uma única vez
- **Estoque insuficiente** impede conclusão (sem baixa parcial)
- Movimentos de estoque: `entrada`, `venda`, `perda`, `ajuste_entrada`, `ajuste_saida`, `estorno`
- Conferência de pesagem com tolerância de **±5%**
- Suporte a produto com validade indeterminada

### 4.7 Financeiro (Contas a Receber)

- Conta a receber gerada automaticamente na conclusão do pedido
- Pagamento à vista: registra recebimento imediato
- Venda a prazo (fiado): abre conta com vencimento obrigatório
- **Recebimentos parciais** com histórico
- Saldo em aberto calculado: `total - Σ pagamentos não estornados`
- Meios: pix, dinheiro, cartão, transferência
- Trigger no banco impede recebimento que exceda o saldo
- Estornos exigem justificativa auditada

### 4.8 Produtores e Fornecedores

- Cadastro de produtores artesanais (queijarias, etc.)
- Certificações (SIM/SIF/IMA) com validade e status
- Capacidade mensal de produção por produto
- Ordens de compra com status (rascunho → emitida → parcial → recebida → cancelada)
- Recebimentos de compra com conferência e divergência

### 4.9 RBAC (Controle de Acesso por Perfil)

| Perfil | Acesso Principal |
|---|---|
| **Administrador Geral** | Tudo (superusuário) |
| **Atendimento & Comercial** | Pedidos, clientes, catálogo |
| **Almoxarifado & Expedição** | Estoque, lotes, separação |
| **Gestão Financeira** | Contas a receber, pagamentos |
| **Suprimentos & Produtores** | Fornecedores, compras, estoque (consulta) |
| **Cliente B2B** (externo) | Seus pedidos e faturas apenas |
| **Produtor** (externo) | Seus lotes e capacidade apenas |

### 4.10 API REST

24 endpoints documentados, incluindo:
- Health check e discovery de rotas
- CRUD de produtos, pedidos, clientes, lotes
- Reserva e liberação de estoque
- Conclusão de pedido com baixa
- Recebimentos financeiros
- Exportação JSON e CSV com BOM UTF-8
- Estatísticas operacionais

---

## 5. Modelo de Dados Proposto (29 Tabelas)

```mermaid
erDiagram
    canais ||--o{ clientes : origem
    canais ||--o{ pedidos : entrada
    clientes ||--o{ pedidos : solicita
    pedidos ||--|{ itens_pedido : contém
    produtos ||--o{ itens_pedido : vendido
    pedidos ||--o| personalizados : detalha
    personalizados ||--o{ orcamentos_personalizados : revisões
    pedidos ||--o{ historico_pedidos : registra
    pedidos ||--o| expedicoes : expede
    pedidos ||--o| contas_receber : gera
    contas_receber ||--o{ pagamentos : recebe
    categorias ||--o{ produtos : agrupa
    produtos ||--o{ lotes : rastreia
    lotes ||--o{ movimentos_estoque : movimenta
    itens_pedido ||--o{ alocacoes_lotes : separa
    produtores ||--o{ lotes : produz
    produtores ||--o{ ordens_compra : recebe_compra
    ordens_compra ||--|{ itens_compra : contém
    ordens_compra ||--o{ recebimentos_compra : entregas
```

**Tabelas principais:** `usuarios`, `canais`, `clientes`, `enderecos_clientes`, `tabelas_comerciais`, `precos_comerciais`, `categorias`, `produtos`, `produtores`, `certificacoes_produtor`, `produtos_produtores`, `ordens_compra`, `itens_compra`, `recebimentos_compra`, `itens_recebimento`, `lotes`, `pedidos`, `itens_pedido`, `personalizados`, `orcamentos_personalizados`, `historico_pedidos`, `alocacoes_lotes`, `movimentos_estoque`, `expedicoes`, `contas_receber`, `pagamentos`, `contas_pagar`, `pagamentos_fornecedores`, `auditoria`.

---

## 6. Regras de Negócio Críticas Identificadas

| # | Regra | Implementação Atual |
|---|---|---|
| 1 | FEFO — menor validade sai primeiro | `plan()` ordena por `expiry ASC, received ASC` |
| 2 | Bloqueio de 7 dias de validade | `days(expiry) <= 7` impede uso |
| 3 | Alerta de 15 dias de validade | Indicadores no dashboard |
| 4 | Baixa idempotente | Se `status === 'concluido'`, retorna sem re-executar |
| 5 | Estoque insuficiente bloqueia | `throw Error(...)` sem permitir baixa parcial |
| 6 | Personalizado exige aprovação | `approved === false` impede conclusão |
| 7 | Fiado exige vencimento válido | `payment === 'fiado' && (!due || days(due) < 0)` bloqueia |
| 8 | Recebimento não pode exceder saldo | Trigger no SQL e validação no JS |
| 9 | Tolerância de pesagem ±5% | `checkWeightTolerance()` |
| 10 | Reserva provisória (soft-lock) | `reserve()` / `releaseReservation()` |

---

## 7. Limitações do Projeto Atual

| Limitação | Impacto |
|---|---|
| **Sem banco de dados real** | Dados se perdem ao reiniciar |
| **Sem autenticação/autorização real** | RBAC é apenas visual |
| **Sem sincronização** | Cada browser tem dados isolados |
| **Estado em memória** | Não escala, não persiste |
| **Sem integração com mensageiros** | WhatsApp/Instagram são só labels |
| **Sem processamento de pagamentos** | Nenhum gateway integrado |
| **Sem containerização** | Deploy manual e frágil |
| **Sem relatórios gerenciais** | Apenas contadores básicos |
| **Sem concorrência** | Sem controle transacional real |
| **Data fixa (03/11/2026)** | Simulação estática |

---

## 8. Visão da Nova Solução (v2)

### 8.1 Objetivos Estratégicos

1. **Transformar o protótipo acadêmico em um sistema de produção** robusto e escalável
2. **Containerizar toda a infraestrutura** para deploy reprodutível e portável
3. **Implementar RAG financeiro** com chat inteligente para insights em tempo real
4. **Manter as regras de negócio validadas** (FEFO, idempotência, RBAC) como base sólida

### 8.2 Arquitetura Proposta

```mermaid
flowchart TD
    subgraph Client["🖥️ Frontend (SPA)"]
        WEB["App React/Next.js"]
        CHAT["💬 Chat Financeiro (RAG)"]
    end

    subgraph Gateway["🔒 API Gateway / Reverse Proxy"]
        NGINX["Nginx / Traefik"]
    end

    subgraph Services["🐳 Serviços Containerizados"]
        API_SVC["API ERP (Node.js/Python)"]
        AUTH["Auth Service (JWT/OAuth)"]
        RAG_SVC["RAG Service (LLM + Embeddings)"]
        WORKER["Worker (Filas / Eventos)"]
    end

    subgraph Data["💾 Camada de Dados"]
        PG["PostgreSQL (Dados ERP)"]
        REDIS["Redis (Cache/Sessions)"]
        VECTOR["Vector DB (pgvector/Qdrant)"]
        S3["Object Storage (Imagens)"]
    end

    subgraph Infra["⚙️ Orquestração"]
        DOCKER["Docker Compose / K8s"]
        MONITOR["Monitoramento (Prometheus/Grafana)"]
    end

    WEB --> NGINX
    CHAT --> NGINX
    NGINX --> API_SVC
    NGINX --> RAG_SVC
    API_SVC --> AUTH
    API_SVC --> PG
    API_SVC --> REDIS
    API_SVC --> WORKER
    RAG_SVC --> VECTOR
    RAG_SVC --> PG
    WORKER --> PG
    DOCKER -.-> Services
    DOCKER -.-> Data
    MONITOR -.-> Services
```

### 8.3 Containerização (Docker)

Cada serviço terá seu próprio container:

| Container | Responsabilidade |
|---|---|
| `erp-api` | API REST principal com as regras de negócio |
| `erp-frontend` | SPA servida por Nginx |
| `erp-auth` | Autenticação e autorização (JWT + RBAC real) |
| `erp-rag` | Serviço de RAG financeiro (LLM + embeddings) |
| `erp-worker` | Jobs assíncronos (alertas, relatórios, integração) |
| `postgres` | Banco de dados relacional (baseado nas 29 tabelas) |
| `redis` | Cache, sessões e filas |
| `vector-db` | Banco vetorial para embeddings financeiros |

**Benefícios:**
- Deploy com `docker compose up` em qualquer máquina
- Ambientes idênticos (dev, staging, produção)
- Escala horizontal dos serviços críticos
- Isolamento de falhas entre componentes

### 8.4 RAG Financeiro Avançado — LangGraph & Insights com Guardrails

O módulo financeiro utiliza **LangGraph** para orquestrar um grafo de estados robusto, impedindo alucinações e garantindo que valores matemáticos venham de consultas analíticas precisas (`Text-to-SQL` no PostgreSQL), enquanto termos e políticas usem busca vetorial semântica (`pgvector`).

```mermaid
flowchart TD
    UserQuery["💬 Pergunta Financeira"] --> Router["🔀 Router Node (Classificador)"]
    Router -->|Consulta Quantitativa/Faturamento| Text2SQL["📊 Text-to-SQL (PostgreSQL)"]
    Router -->|Políticas/Relatórios Textuais| VectorSearch["🔍 Vector Search (pgvector)"]
    Router -->|Cálculo Preciso/DRE| CalcEngine["🧮 Motor de Cálculo"]
    
    Text2SQL --> QueryValidator{"Validação de Query"}
    QueryValidator -->|SQL Válido| ExecSQL["Executar SQL"]
    QueryValidator -->|Erro Sintático/Segurança| Text2SQL
    
    VectorSearch --> RelevanceCheck{"Relevância dos Chunks"}
    RelevanceCheck -->|Baixa Relevância| QueryRewriter["Reescrever Busca"]
    QueryRewriter --> VectorSearch
    RelevanceCheck -->|Relevante| ContextReady["Contexto Pronto"]

    ExecSQL --> Aggregator["📦 Agregador de Evidências"]
    ContextReady --> Aggregator
    CalcEngine --> Aggregator

    Aggregator --> LLMAnswer["🤖 Geração da Resposta"]
    LLMAnswer --> HallucinationGuard{"🛡️ Hallucination Guard (Fact Check)"}
    HallucinationGuard -->|Fidedigno| OutputResponse["✅ Resposta Final + Fontes"]
    HallucinationGuard -->|Alucinação Detectada| Regenerate["Regenerar Resposta"]
    Regenerate --> LLMAnswer
```

**Métricas do RAG Monitoradas (LangSmith / OpenTelemetry):**
- **Faithfulness (Fidelidade)**: Verificação estrita se os números citados batem com os dados retornados pelo SQL/banco.
- **Answer Relevance**: Adequação da resposta ao comando do gestor.
- **Context Precision & Recall**: Eficiência do resgate semântico.
- **Latência e Tokens por Nó**: Diagnóstico fino de gargalos no pipeline.
- **Human-in-the-Loop (HITL)**: Confirmação de segurança humana antes de executar operações de escrita no ERP solicitadas no chat.

**Exemplos de perguntas que o chat responderá com precisão cirúrgica:**

- *"Qual o saldo total a receber esta semana?"*
- *"Quais clientes estão inadimplentes há mais de 30 dias?"*
- *"Qual foi o faturamento do mês passado por categoria?"*
- *"Qual produto tem a maior margem de lucro?"*
- *"Quais lotes vencem nos próximos 7 dias e quanto valem?"*
- *"Me dê um resumo da saúde financeira do empório"*
- *"Compare o faturamento B2B vs B2C do último trimestre"*


### 8.5 Funcionalidades Mantidas (do Legado)

Todas as regras de negócio validadas serão portadas:

- ✅ Fluxo de pedidos em 6 etapas (incluindo cancelado)
- ✅ Lógica FEFO com alertas de 15 dias e bloqueio de 7 dias
- ✅ Baixa de estoque idempotente e proteção contra duplicação
- ✅ Reserva provisória (soft-lock) de lotes
- ✅ Pedidos personalizados com orçamento e aprovação
- ✅ CRM com B2C/B2B e recompra
- ✅ Contas a receber com recebimentos parciais
- ✅ Tolerância de pesagem ±5%
- ✅ 7 perfis RBAC com restrições granulares
- ✅ Catálogo com busca, filtros e paginação

### 8.6 Novas Funcionalidades (v2)

| Funcionalidade | Descrição |
|---|---|
| **🔐 Autenticação real** | JWT + OAuth2, login com email/senha e social |
| **💬 Chat financeiro (RAG)** | Insights em linguagem natural, em tempo real |
| **📊 Relatórios gerenciais** | Curva ABC, DRE simplificado, margem por produto/produtor |
| **🔔 Notificações** | Alertas de vencimento, estoque baixo e contas vencidas |
| **📱 Responsividade aprimorada** | PWA com suporte offline básico |
| **🔗 Integração WhatsApp** | Webhook para receber pedidos via API do WhatsApp Business |
| **💳 Gateway de pagamento** | Integração com Pix API e gateways (Mercado Pago, etc.) |
| **📋 Auditoria completa** | Registro de todas as operações com `usuario_id` e timestamp |
| **🐳 Containerização** | Docker Compose para dev, Docker/K8s para produção |
| **📈 Monitoramento** | Prometheus + Grafana para métricas operacionais |

---

## 9. Resumo Comparativo

| Aspecto | Legado (v1) | Nova Solução (v2) |
|---|---|---|
| Persistência | localStorage / memória | PostgreSQL + Redis |
| Autenticação | Visual (simulada) | JWT + OAuth2 real |
| Deploy | `npm start` manual | `docker compose up` |
| Escalabilidade | Nenhuma | Horizontal por serviço |
| Inteligência financeira | Contadores estáticos | **RAG com chat em tempo real** |
| Integração externa | Nenhuma | WhatsApp, Pix, webhooks |
| Monitoramento | Nenhum | Prometheus + Grafana |
| Testes | Unitários básicos | Unitários + integração + E2E |
| Modelo de dados | 29 tabelas (proposta) | 29+ tabelas (implementadas) |

---

## 10. Próximos Passos

1. **Definir stack final** — Confirmar frameworks (Next.js? FastAPI? NestJS?) e LLM provider
2. **Criar estrutura do monorepo** com Docker Compose inicial
3. **Portar o schema SQL** de SQLite para PostgreSQL
4. **Implementar API core** com as regras de negócio validadas
5. **Configurar pipeline RAG** com ingestão e banco vetorial
6. **Desenvolver frontend** com dashboard e chat integrado
7. **Implementar autenticação** real com RBAC
8. **Testar e validar** regras de negócio portadas

> [!IMPORTANT]
> Este documento é a **base de referência** para todas as decisões da v2. As regras de negócio do core (FEFO, idempotência, RBAC, recebimentos parciais) são o patrimônio principal do projeto legado e devem ser preservadas integralmente.
