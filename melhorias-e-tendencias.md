# Encantos da Serra v2 — Melhorias, Tendências de Mercado & Análise do Fluxo

---

## 1. Análise Crítica do Fluxo de Cards Atual

### Fluxo atual (5 etapas)

```mermaid
flowchart LR
    A["Novo"] --> B["Em Análise"] --> C["Em Separação"] --> D["Pronto"] --> E["Concluído"]
    B --> F["Cancelado"]
```

### Veredicto: O conceito é bom, mas está **incompleto para produção**

| ✅ O que funciona | ⚠️ O que falta |
|---|---|
| Conceito Kanban é correto | Pagamento não tem etapa própria |
| Progressão linear é clara | Não diferencia entrega de conclusão |
| Status de cancelamento existe | Não há devolução/troca |
| Funciona para operação pequena | Não há faturamento (NF-e) como etapa |
| | Não há etapa de expedição/logística |
| | Cancelamento só é possível antes de concluir |

### O que o mercado faz

**ERPs de referência para pequeno/médio varejo alimentício:**

| Sistema | Fluxo de Pedidos |
|---|---|
| **Bling / Tiny (Olist)** | Rascunho → Aprovado → Faturado → Expedido → Entregue |
| **TOTVS Protheus** | Orçamento → Pedido → Liberação Crédito → Faturamento → Expedição → Entrega |
| **SAP Business One** | Cotação → Pedido → Entrega → Fatura → Pagamento |
| **Nuvemshop (e-commerce)** | Aguardando Pagamento → Pago → Preparando → Enviado → Entregue |

> [!IMPORTANT]
> Em todos os ERPs de mercado, **pagamento e entrega são eventos separados**. No protótipo atual, a "conclusão" mistura entrega + baixa de estoque + geração financeira em uma única operação, o que não reflete a realidade operacional.

---

## 2. Fluxo Proposto para a v2

### Fluxo principal (8 etapas)

```mermaid
flowchart TD
    A["📥 Novo Pedido"] --> B["🔍 Em Análise"]
    B --> C{"Personalizado?"}
    C -->|Sim| D["🎨 Aguardando Aprovação de Orçamento"]
    C -->|Não| E["💳 Aguardando Pagamento"]
    D -->|Aprovado| E
    D -->|Recusado| CANCEL["❌ Cancelado"]
    E -->|Pago / Crédito Aprovado| F["📦 Em Separação"]
    E -->|Timeout / Recusa| CANCEL
    F --> G["✅ Pronto para Retirada/Envio"]
    G --> H["🚚 Em Trânsito / Retirado"]
    H --> I["✔️ Entregue"]
    I --> J{"Problema?"}
    J -->|Sim| K["🔄 Devolução / Troca"]
    J -->|Não| FIM["📋 Finalizado"]
    K --> FIM

    B --> CANCEL
    F --> CANCEL
```

### Detalhamento das etapas

| Etapa | Trigger de Entrada | Ações do Sistema | Quem opera |
|---|---|---|---|
| **Novo Pedido** | Formulário, WhatsApp, API | Gera protocolo, notifica equipe | Automático |
| **Em Análise** | Equipe abre o pedido | Valida estoque, verifica cliente | Atendimento |
| **Aguard. Orçamento** | Pedido é personalizado | Registra revisões, envia ao cliente | Atendimento |
| **Aguard. Pagamento** | Análise concluída / orçamento aprovado | Gera cobrança (Pix, boleto), monitora | Financeiro / Auto |
| **Em Separação** | Pagamento confirmado OU crédito aprovado | Reserva FEFO, gera guia de picking | Almoxarifado |
| **Pronto** | Separação física concluída | Embala, registra peso conferido | Almoxarifado |
| **Em Trânsito** | Saiu para entrega OU cliente retirou | Registra transportadora/rastreio | Expedição |
| **Entregue/Finalizado** | Confirmação de recebimento | Baixa definitiva, encerra ciclo | Automático |

### Sub-fluxo financeiro (paralelo)

```mermaid
stateDiagram-v2
    [*] --> Pendente: Pedido aprovado
    Pendente --> Pago_Parcial: Recebimento parcial
    Pendente --> Pago_Total: Pix / Cartão
    Pago_Parcial --> Pago_Total: Restante quitado
    Pendente --> Vencido: Passou do prazo
    Vencido --> Pago_Total: Pagamento tardio
    Vencido --> Negociado: Renegociação
    Negociado --> Pago_Total: Quitação
    Pago_Total --> [*]
```

> [!TIP]
> A separação entre **fluxo do pedido** e **fluxo financeiro** é uma das práticas mais importantes do mercado. Um pedido pode estar "Entregue" mas com pagamento "Vencido" — são ciclos de vida independentes que se correlacionam.

---

## 3. Melhorias por Categoria

### 3.1 🏗️ Arquitetura & Infraestrutura

| Melhoria | O que é | Por que importa |
|---|---|---|
| **Event-Driven Architecture** | Cada ação (pedido criado, pagamento recebido, estoque baixado) emite um evento | Desacopla serviços, permite auditoria completa e alimenta o RAG em tempo real |
| **CQRS (Command Query Responsibility Segregation)** | Separar operações de escrita (comandos) de leitura (consultas) | Otimiza performance: dashboards leem de views materializadas sem travar transações |
| **API-First com OpenAPI 3.1** | Especificação formal da API antes do código | Gera SDKs, documentação e mocks automaticamente |
| **Feature Flags** | Ativar/desativar funcionalidades sem deploy | Permite rollout gradual e testes A/B |
| **Multi-tenancy** | Suporte a múltiplas empresas/filiais no mesmo sistema | Escala o produto para outros empórios |

### 3.2 📋 Fluxo de Pedidos

| Melhoria | Prática de mercado |
|---|---|
| **Separar pagamento de entrega** | Dois ciclos de vida independentes (como descrito acima) |
| **Automação de status** | Webhook do gateway de pagamento move automaticamente para "Em Separação" |
| **SLA por etapa** | Timer configurável — se ficar 2h em "Em Análise", escala para supervisor |
| **Histórico completo** | Timeline visual com quem fez o quê e quando (como o Jira) |
| **Templates de pedido** | Clientes B2B podem ter pedidos recorrentes pré-configurados |
| **Regras de aprovação** | Pedidos acima de X reais exigem aprovação de gerente |
| **Devolução/troca** | Fluxo reverso com reingresso no estoque e estorno financeiro |

### 3.3 💰 Financeiro & RAG (Diferencial Principal)

| Melhoria | Descrição |
|---|---|
| **Contas a Pagar** | O legado modela mas não implementa — essencial para DRE |
| **DRE Simplificado** | Receita - Custos - Despesas = Lucro, por período |
| **Fluxo de Caixa projetado** | Saldo previsto com base nos vencimentos futuros |
| **Conciliação bancária** | Importar extrato (OFX) e conciliar com pagamentos |
| **Curva ABC** | Classificação de produtos por representatividade no faturamento |
| **Margem por produto/produtor** | Preço de venda - Custo do lote = Margem unitária |
| **RAG com memória conversacional** | O chat lembra contexto de perguntas anteriores na sessão |
| **RAG com ações** | Além de responder, o chat pode executar ações ("Gere um relatório de inadimplência") |
| **Alertas inteligentes** | IA detecta anomalias: "Faturamento caiu 30% esta semana vs média" |

### 3.4 📦 Estoque & Supply Chain

| Melhoria | Prática de mercado |
|---|---|
| **Estoque mínimo com reposição automática** | Ao atingir mínimo, gera sugestão de ordem de compra |
| **Curva de giro** | Identifica produtos parados vs alta rotatividade |
| **Rastreabilidade completa** | Do produtor ao cliente final (exigência sanitária) |
| **QR Code por lote** | Leitura rápida na separação e conferência |
| **Inventário cíclico** | Contagem parcial rotativa, sem parar a operação |
| **Multi-depósito** | Suporte a câmaras diferentes (fria, seca, etc.) |

### 3.5 👥 CRM & Relacionamento

| Melhoria | Prática de mercado |
|---|---|
| **Score de cliente** | Frequência × Ticket médio × Recência (RFM) |
| **Segmentação automática** | Classificar clientes por comportamento de compra |
| **Portal B2B self-service** | Cliente B2B faz pedido sozinho, consulta faturas e rastreia entregas |
| **Programa de fidelidade** | Pontos por compra, descontos progressivos |
| **Comunicação integrada** | Histórico de mensagens WhatsApp/email vinculado ao cliente |

### 3.6 🎨 UX / Interface

| Melhoria | Prática de mercado |
|---|---|
| **Design System** | Componentes reutilizáveis com Figma → código |
| **Dark Mode** | Já existe branch no legado — expandir |
| **Drag & Drop no Kanban** | Arrastar cards entre colunas (como Trello/Jira) |
| **Busca global (Command Palette)** | `Ctrl+K` para buscar pedidos, clientes, produtos |
| **Notificações em tempo real** | WebSocket/SSE para atualizações push |
| **PWA com offline** | Funciona sem internet, sincroniza ao reconectar |
| **Responsividade mobile-first** | Almoxarife usa celular na câmara fria |

### 3.7 🔗 Integrações

| Integração | Prioridade | Descrição |
|---|---|---|
| **WhatsApp Business API** | 🔴 Alta | Receber pedidos, enviar status e cobranças |
| **Pix API (PSP)** | 🔴 Alta | Gerar QR Code, confirmar pagamento automático |
| **Nuvemshop** | 🟡 Média | Sincronizar catálogo e pedidos com a loja online existente |
| **NF-e (Nota Fiscal Eletrônica)** | 🟡 Média | Emissão obrigatória para B2B |
| **Transportadora / Correios** | 🟢 Baixa | Rastreamento de entregas |
| **Google Sheets / Excel** | 🟢 Baixa | Exportação de relatórios em formato familiar |

### 3.8 📊 Observabilidade & DevOps

| Melhoria | Prática de mercado |
|---|---|
| **Logs estruturados (JSON)** | Facilita busca e análise com ELK/Loki |
| **Health checks em cada container** | Docker restart automático se serviço cair |
| **Métricas de negócio no Grafana** | Pedidos/hora, ticket médio, tempo médio por etapa |
| **CI/CD (GitHub Actions)** | Testes automáticos + deploy no push |
| **Backup automatizado** | pg_dump diário do PostgreSQL |
| **Rate limiting na API** | Proteção contra abuso |

---

## 4. Tendências de Mercado para ERPs (2026)

```mermaid
flowchart TD
    subgraph Tendencias["🔮 Tendências ERP 2026"]
        AI["🤖 IA Embarcada\n(RAG, copilots, automação)"]
        EVENT["⚡ Event-Driven\n(tempo real, reativo)"]
        COMPOSE["🧩 Composable ERP\n(módulos independentes)"]
        MOBILE["📱 Mobile-First\n(PWA, offline-first)"]
        LOW["🔧 Low-Code\n(fluxos customizáveis)"]
        API_FIRST["🔌 API-First\n(headless, integrável)"]
    end

    AI --> CHAT["Chat com insights\n(nosso RAG financeiro)"]
    EVENT --> REALTIME["Dashboards em\ntempo real"]
    COMPOSE --> MICRO["Microserviços\ncontainerizados"]
    MOBILE --> PWA["PWA com\nsincronização"]
    LOW --> WORKFLOW["Workflow\nvisual editor"]
    API_FIRST --> INTEG["Hub de\nintegrações"]
```

| Tendência | Como se aplica ao nosso projeto |
|---|---|
| **IA Embarcada** | ✅ RAG financeiro é exatamente isso — o diferencial |
| **Event-Driven** | ✅ Alimenta o RAG e dashboards em tempo real |
| **Composable ERP** | ✅ Containerização permite ligar/desligar módulos |
| **Mobile-First** | Almoxarife com celular na mão — essencial |
| **Low-Code** | Futuro: editor visual de regras de aprovação e alertas |
| **API-First** | ✅ Permite integrar WhatsApp, Nuvemshop, Pix sem reescrever |

> [!NOTE]
> Os ERPs líderes de mercado (SAP S/4HANA, Oracle Cloud ERP, TOTVS) estão **todos** investindo pesadamente em IA embarcada. Para um ERP de nicho como o nosso, o **RAG financeiro com chat** é um diferencial competitivo real — poucos sistemas de pequeno porte oferecem isso.

---

## 5. Priorização Sugerida (Fases de Entrega)

### Fase 1 — Fundação (Semanas 1-3)
> Infraestrutura containerizada + API core + banco de dados real

- [ ] Docker Compose com PostgreSQL, Redis, API, Frontend
- [ ] Migrar schema SQLite → PostgreSQL
- [ ] Implementar autenticação JWT + RBAC real
- [ ] API core com as 10 regras de negócio do legado
- [ ] CI/CD básico (GitHub Actions)

### Fase 2 — Fluxo Completo (Semanas 4-6)
> Pedidos, estoque e financeiro funcionando end-to-end

### 3.9 🧠 LangGraph & Observabilidade do RAG

A arquitetura RAG moderna para dados financeiros não pode ser uma cadeia linear simples (Query → Embed → Retrieve → Answer), pois consultas financeiras exigem precisão matemática, validação de fatos e controle de alucinação. Utilizaremos o **LangGraph** para orquestrar o fluxo de decisão baseado em grafos com estado (Stateful Multi-Agent Workflow).

```mermaid
flowchart TD
    UserQuery["💬 Pergunta Financeira"] --> Router["🔀 Router Node (Classificador)"]
    Router -->|Consulta Analítica/SQL| Text2SQL["📊 Text-to-SQL (PostgreSQL)"]
    Router -->|Políticas/Relatórios Textuais| VectorSearch["🔍 Vector Search (pgvector)"]
    Router -->|Cálculo Preciso/DRE| CalcEngine["🧮 Motor de Cálculo"]
    
    Text2SQL --> QueryValidator{"Validação de Query"}
    QueryValidator -->|SQL Válido| ExecSQL["Executar SQL"]
    QueryValidator -->|Erro| Text2SQL
    
    VectorSearch --> RelevanceCheck{"Relevância dos Chunks"}
    RelevanceCheck -->|Baixa Relevância| QueryRewriter["Reescrever Busca"]
    QueryRewriter --> VectorSearch
    RelevanceCheck -->|Relevante| ContextReady["Contexto Pronto"]

    ExecSQL --> Aggregator["📦 Agregador de Evidências"]
    ContextReady --> Aggregator
    CalcEngine --> Aggregator

    Aggregator --> LLMAnswer["🤖 Geração da Resposta"]
    LLMAnswer --> HallucinationGuard{"🛡️ Hallucination Guard (Fact Check)"}
    HallucinationGuard -->|Passou| OutputResponse["✅ Resposta Final + Fontes"]
    HallucinationGuard -->|Alucinação Detectada| Regenerate["Regenerar Resposta"]
    Regenerate --> LLMAnswer
```

#### Métricas e Monitoramento do RAG com LangGraph + LangSmith / OpenTelemetry:
- **Faithfulness (Fidelidade)**: Mede se a resposta gerada está 100% ancorada nas evidências extraídas do banco de dados/documentos.
- **Answer Relevance**: Avalia se a resposta de fato sanou a dúvida financeira do usuário.
- **Context Precision & Recall**: Mede a qualidade do retrieval (se os dados financeiros resgatados eram os corretos).
- **Latência por Nó do Grafo**: Monitoramento individual do tempo gasto no Router, Text-to-SQL, Embedding Search e LLM.
- **Custo e Consumo de Tokens**: Rastreio do gasto de tokens por sessão de chat e por usuário.
- **Human-in-the-loop (HITL)**: Mecanismo onde ações financeiras críticas sugeridas pelo chat (ex: "liquidar conta", "enviar cobrança") exigem aprovação explícita de um gestor humano antes de acionar mutações no ERP.

---

### 3.10 🎨 Diagnóstico Visual (UI/UX) e Possíveis Melhorias

Avaliando o CSS e os layouts do protótipo legado (`styles.css` e telas existentes):

#### Pontos Positivos Atuais
- **Identidade Temática Consistente**: Paleta de cores inspirada em produtos artesanais mineiros (`--madeira`, `--terracota`, `--ouro`, `--paper`, `--taipa`).
- **Tipografia com Personalidade**: Uso de fontes serifadas e clássicas (`Lora`, `Cinzel`) com sem-serifa moderna (`Plus Jakarta Sans`).

#### Problemas Críticos Encontrados
1. **Contraste e Acessibilidade (WCAG AA/AAA)**: 
   - A combinação de fundo estilo papel (`#faf3e4` com dot-pattern de `0.6px`) com textos secundários (`--muted: #6e5b49` e `--pedra`) possui baixo contraste em telas com muito brilho ou luz ambiente.
   - O padrão de pontos de fundo polui a leitura em tabelas densas com muitos dados financeiros e de estoque.
2. **Densidade de Informação e Scroll Excessivo**:
   - Para um ERP operacional, os espaçamentos (`padding: 32px 38px 48px`, cabeçalho com `min-height: 72px`) são excessivos, reduzindo o volume de linhas visíveis por tela em listas de pedidos e faturas.
3. **Falta de Feedback Interativo nos Cards do Kanban**:
   - Ausência de animações de transição suaves, estados vazios (*empty states*) ilustrados e indicadores visuais claros de atraso/urgência (ex: badge piscante para SLA estourado).
4. **Responsividade em Dispositivos Móveis e Câmaras Frias**:
   - Menu e tabelas dependem de layouts fixos ou flex com quebras que empilham excessivamente no mobile. O almoxarife usando luvas ou aparelho móvel tem dificuldade com botões pequenos de ação (`10px 16px`).
5. **Inexistência de Modo Noturno Nativo Polido**:
   - A paleta clara cansa os olhos em turnos longos de operação administrativa/financeira.

#### Melhorias Visuais Propostas para a v2
- **Design System com Tailwind CSS / Radix UI / Shadcn UI**:
  - Manter as cores de marca (tons de madeira, ouro e terracota como acentos elegantes), mas adotar superfícies neutras de alto contraste (cinzas/brancos limpos para modo claro, e fundo ardósia/grafite escuro para dark mode).
- **Data-Dense Tables (Tabelas Densas)**:
  - Toggle de densidade: Compacta (para operadores financeiros e almoxarife), Padrão e Confortável.
  - Sticky headers e colunas de ação congeladas para rolagens horizontais.
- **Kanban Interativo de Alta Performance**:
  - Cards com micro-status visuais: Tag de canal (WhatsApp, Balcão, B2B), barra de progresso de pagamento, avatar do operador responsável e alerta de tempo na coluna.
- **Painel Split-Screen para o Chat com IA (RAG)**:
  - Gaveta lateral retrátil (*drawer/sidebar*) ou botão flutuante com comando rápido (`Cmd + K` / `Cmd + J`) que não cobre os dados da tela principal, permitindo perguntar sobre a tabela que o usuário está visualizando.

---

## 4. Tendências de Mercado para ERPs (2026)

```mermaid
flowchart TD
    subgraph Tendencias["🔮 Tendências ERP 2026"]
        AI["🤖 IA Embarcada\n(RAG, LangGraph, copilots)"]
        EVENT["⚡ Event-Driven\n(tempo real, reativo)"]
        COMPOSE["🧩 Composable ERP\n(módulos independentes)"]
        MOBILE["📱 Mobile-First\n(PWA, offline-first)"]
        LOW["🔧 Low-Code\n(fluxos customizáveis)"]
        API_FIRST["🔌 API-First\n(headless, integrável)"]
    end

    AI --> CHAT["Chat com insights\n(nosso RAG financeiro com LangGraph)"]
    EVENT --> REALTIME["Dashboards em\ntempo real"]
    COMPOSE --> MICRO["Microserviços\ncontainerizados"]
    MOBILE --> PWA["PWA com\nsincronização"]
    LOW --> WORKFLOW["Workflow\nvisual editor"]
    API_FIRST --> INTEG["Hub de\nintegrações"]
```

| Tendência | Como se aplica ao nosso projeto |
|---|---|
| **IA Embarcada** | ✅ RAG financeiro com LangGraph para precisão e guardrails |
| **Event-Driven** | ✅ Alimenta o RAG e dashboards em tempo real |
| **Composable ERP** | ✅ Containerização permite ligar/desligar módulos |
| **Mobile-First** | Almoxarife com celular na mão — essencial |
| **Low-Code** | Futuro: editor visual de regras de aprovação e alertas |
| **API-First** | ✅ Permite integrar WhatsApp, Nuvemshop, Pix sem reescrever |

> [!NOTE]
> Os ERPs líderes de mercado (SAP S/4HANA, Oracle Cloud ERP, TOTVS) estão **todos** investindo pesadamente em IA embarcada. Para um ERP de nicho como o nosso, o **RAG financeiro com chat e guardrails de LangGraph** é um diferencial competitivo real — poucos sistemas de pequeno porte oferecem isso.

---

## 5. Priorização Sugerida (Fases de Entrega)

### Fase 1 — Fundação (Semanas 1-3)
> Infraestrutura containerizada + API core + banco de dados real

- [ ] Docker Compose com PostgreSQL, Redis, API, Frontend
- [ ] Migrar schema SQLite → PostgreSQL
- [ ] Implementar autenticação JWT + RBAC real
- [ ] API core com as 10 regras de negócio do legado
- [ ] CI/CD básico (GitHub Actions)

### Fase 2 — Fluxo Completo (Semanas 4-6)
> Pedidos, estoque e financeiro funcionando end-to-end

- [ ] Fluxo de pedidos com 8 etapas
- [ ] Separação financeiro × pedido (ciclos independentes)
- [ ] Kanban com drag & drop e micro-status visuais
- [ ] Dashboard com métricas em tempo real (WebSocket)
- [ ] Estoque FEFO com reserva e baixa
- [ ] Novo Design System com Tailwind / Shadcn UI (alto contraste + dark mode)

### Fase 3 — RAG & Inteligência com LangGraph (Semanas 7-9)
> Chat financeiro + orquestração LangGraph + relatórios + alertas

- [ ] Orquestrador de fluxo em LangGraph (Router, Text-to-SQL, pgvector, Hallucination Guard)
- [ ] Rastreabilidade e métricas de fidelidade (LangSmith / OpenTelemetry)
- [ ] Pipeline de ingestão (dados financeiros → embeddings)
- [ ] Chat integrado no frontend (drawer flutuante / split-screen)
- [ ] Relatórios: DRE, Curva ABC, Fluxo de Caixa projetado
- [ ] Alertas inteligentes de anomalias

### Fase 4 — Integrações & Polimento (Semanas 10-12)
> WhatsApp, Pix, mobile, monitoramento

- [ ] Integração WhatsApp Business API
- [ ] Pix API (geração de QR Code e conciliação automática)
- [ ] PWA com suporte offline para almoxarifado
- [ ] Monitoramento (Prometheus + Grafana)
- [ ] Portal B2B self-service
- [ ] Documentação completa da API (OpenAPI)

---

## 6. Decisões em Aberto

| Decisão | Opções | Recomendação |
|---|---|---|
| **Framework Backend** | NestJS (TypeScript) vs FastAPI (Python) | FastAPI se RAG/LangGraph for em Python, ou NestJS com serviço Python dedicado para IA |
| **Framework Frontend** | Next.js vs Nuxt vs SPA React | Next.js (SSR, performance, ecossistema Shadcn) |
| **Orquestrador de IA** | LangGraph (Python/JS) | LangGraph (controle estrito de estado, ciclos e guardrails) |
| **LLM para RAG** | Gemini 1.5 Pro / Flash vs Claude 3.5 Sonnet | Gemini API (velocidade, janela de contexto imensa e custo reduzido) |
| **Vector DB** | pgvector (dentro do Postgres) vs Qdrant dedicado | pgvector para começar (unifica dados relacionais e vetoriais) |
| **Orquestrador de Containers** | Docker Compose vs Kubernetes | Docker Compose para MVP e dev local |
| **Gateway de pagamento** | Mercado Pago vs Asaas vs direto PSP Pix | Asaas ou PSP direto Pix (foco em automação de cobrança e boletos) |

