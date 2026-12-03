-- Encantos da Serra v2 | PostgreSQL 16 + pgvector Schema
-- Moeda em centavos (INTEGER), quantidades em milésimos da unidade (INTEGER).
-- Timestamps em TIMESTAMPTZ (UTC).

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "vector";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- CURRENT_DATE (validade FEFO, vencimentos) deve seguir o dia comercial da loja, não UTC.
ALTER DATABASE encantos_da_serra SET timezone TO 'America/Sao_Paulo';
SET timezone TO 'America/Sao_Paulo';

-- 1. USUÁRIOS & AUTENTICAÇÃO
-- cliente_b2b e produtor são perfis externos; o vínculo (cliente_id / produtor_id) é adicionado após as tabelas referenciadas.
CREATE TABLE usuarios (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    senha_hash VARCHAR(255) NOT NULL,
    perfil VARCHAR(50) NOT NULL CHECK(perfil IN ('administrador','atendimento','operacoes','financeiro','cliente_b2b','produtor')),
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. CANAIS DE VENDA
CREATE TABLE canais (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(100) NOT NULL UNIQUE,
    ativo BOOLEAN NOT NULL DEFAULT TRUE
);

-- 3. TABELAS COMERCIAIS (B2C / B2B)
CREATE TABLE tabelas_comerciais (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(100) NOT NULL UNIQUE,
    perfil VARCHAR(10) NOT NULL CHECK(perfil IN ('B2C','B2B')),
    minimo_centavos INTEGER NOT NULL DEFAULT 0 CHECK(minimo_centavos >= 0),
    minimo_qtd_milesimos INTEGER CHECK(minimo_qtd_milesimos > 0),
    ativo BOOLEAN NOT NULL DEFAULT TRUE
);

-- 4. CLIENTES (CRM)
CREATE TABLE clientes (
    id SERIAL PRIMARY KEY,
    tipo VARCHAR(10) NOT NULL CHECK(tipo IN ('B2C','B2B')),
    nome VARCHAR(255) NOT NULL,
    documento VARCHAR(50) UNIQUE,
    telefone VARCHAR(50),
    email VARCHAR(255),
    canal_origem_id INTEGER NOT NULL REFERENCES canais(id),
    tabela_comercial_id INTEGER REFERENCES tabelas_comerciais(id),
    preferencias TEXT,
    fiado_autorizado BOOLEAN NOT NULL DEFAULT FALSE,
    limite_credito_centavos INTEGER NOT NULL DEFAULT 0 CHECK(limite_credito_centavos >= 0),
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_cliente_contato CHECK (telefone IS NOT NULL OR email IS NOT NULL)
);

CREATE TABLE enderecos_clientes (
    id SERIAL PRIMARY KEY,
    cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
    descricao VARCHAR(100),
    cep VARCHAR(20) NOT NULL,
    logradouro VARCHAR(255) NOT NULL,
    numero VARCHAR(50),
    complemento VARCHAR(100),
    bairro VARCHAR(100),
    cidade VARCHAR(100) NOT NULL,
    uf CHAR(2) NOT NULL,
    principal BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE UNIQUE INDEX ux_endereco_principal ON enderecos_clientes(cliente_id) WHERE principal = TRUE;

-- 5. PRODUTORES & CERTIFICAÇÕES
CREATE TABLE produtores (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(255) NOT NULL,
    documento VARCHAR(50) UNIQUE,
    contato VARCHAR(255),
    municipio VARCHAR(100) NOT NULL,
    uf CHAR(2) NOT NULL,
    observacoes TEXT,
    ativo BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE certificacoes_produtor (
    id SERIAL PRIMARY KEY,
    produtor_id INTEGER NOT NULL REFERENCES produtores(id) ON DELETE CASCADE,
    tipo VARCHAR(100) NOT NULL,
    numero VARCHAR(100),
    orgao_emissor VARCHAR(100),
    emitida_em DATE,
    valida_ate DATE,
    arquivo_uri TEXT,
    status VARCHAR(50) NOT NULL CHECK(status IN ('pendente','valida','expirada')),
    CONSTRAINT chk_cert_datas CHECK (valida_ate IS NULL OR emitida_em IS NULL OR valida_ate >= emitida_em)
);

ALTER TABLE usuarios
    ADD COLUMN cliente_id INTEGER REFERENCES clientes(id),
    ADD COLUMN produtor_id INTEGER REFERENCES produtores(id),
    ADD CONSTRAINT chk_usuario_vinculo CHECK (
        (perfil <> 'cliente_b2b' OR cliente_id IS NOT NULL) AND
        (perfil <> 'produtor' OR produtor_id IS NOT NULL)
    );

-- 6. PRODUTOS & CATÁLOGO
CREATE TABLE categorias (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(100) NOT NULL UNIQUE,
    slug VARCHAR(100) UNIQUE
);

CREATE TABLE produtos (
    id SERIAL PRIMARY KEY,
    sku VARCHAR(50) NOT NULL UNIQUE,
    slug VARCHAR(255) UNIQUE,
    nome VARCHAR(255) NOT NULL,
    descricao TEXT,
    apresentacao VARCHAR(255),
    marca VARCHAR(100),
    categoria_id INTEGER NOT NULL REFERENCES categorias(id),
    unidade VARCHAR(20) NOT NULL CHECK(unidade IN ('un','kg','g','l','pote','garrafa','kit')),
    preco_varejo_centavos INTEGER NOT NULL CHECK(preco_varejo_centavos >= 0),
    preco_comparacao_centavos INTEGER CHECK(preco_comparacao_centavos >= 0),
    estoque_minimo_milesimos INTEGER NOT NULL DEFAULT 0 CHECK(estoque_minimo_milesimos >= 0),
    refrigerado BOOLEAN NOT NULL DEFAULT FALSE,
    instrucao_embalagem TEXT,
    perecivel BOOLEAN NOT NULL DEFAULT TRUE,
    imagens JSONB NOT NULL DEFAULT '[]'::jsonb,
    url_origem TEXT,
    verificado_em DATE,
    ativo BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE produtos_categorias (
    produto_id INTEGER NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
    categoria_id INTEGER NOT NULL REFERENCES categorias(id),
    PRIMARY KEY (produto_id, categoria_id)
);

CREATE TABLE produtos_produtores (
    id SERIAL PRIMARY KEY,
    produto_id INTEGER NOT NULL REFERENCES produtos(id),
    produtor_id INTEGER NOT NULL REFERENCES produtores(id),
    capacidade_mensal_milesimos INTEGER NOT NULL CHECK(capacidade_mensal_milesimos >= 0),
    custo_referencia_centavos INTEGER NOT NULL CHECK(custo_referencia_centavos >= 0),
    prazo_producao_dias INTEGER NOT NULL DEFAULT 0 CHECK(prazo_producao_dias >= 0),
    UNIQUE(produto_id, produtor_id)
);

CREATE TABLE precos_comerciais (
    id SERIAL PRIMARY KEY,
    tabela_id INTEGER NOT NULL REFERENCES tabelas_comerciais(id),
    produto_id INTEGER NOT NULL REFERENCES produtos(id),
    quantidade_minima_milesimos INTEGER NOT NULL DEFAULT 1000 CHECK(quantidade_minima_milesimos > 0),
    preco_centavos INTEGER NOT NULL CHECK(preco_centavos >= 0),
    UNIQUE(tabela_id, produto_id, quantidade_minima_milesimos)
);

-- 7. ORDENS DE COMPRA & ENTRADA DE LOTE
CREATE TABLE ordens_compra (
    id SERIAL PRIMARY KEY,
    numero VARCHAR(50) NOT NULL UNIQUE,
    produtor_id INTEGER NOT NULL REFERENCES produtores(id),
    status VARCHAR(50) NOT NULL CHECK(status IN ('rascunho','emitida','parcial','recebida','cancelada')),
    emitida_em TIMESTAMPTZ NOT NULL,
    prevista_em DATE NOT NULL,
    responsavel_id INTEGER REFERENCES usuarios(id),
    observacoes TEXT
);

CREATE TABLE itens_compra (
    id SERIAL PRIMARY KEY,
    ordem_compra_id INTEGER NOT NULL REFERENCES ordens_compra(id),
    produto_id INTEGER NOT NULL REFERENCES produtos(id),
    quantidade_milesimos INTEGER NOT NULL CHECK(quantidade_milesimos > 0),
    custo_unitario_centavos INTEGER NOT NULL CHECK(custo_unitario_centavos >= 0),
    peso_esperado_gramas INTEGER CHECK(peso_esperado_gramas > 0)
);

CREATE TABLE recebimentos_compra (
    id SERIAL PRIMARY KEY,
    ordem_compra_id INTEGER NOT NULL REFERENCES ordens_compra(id),
    recebido_em TIMESTAMPTZ NOT NULL,
    conferente_id INTEGER REFERENCES usuarios(id),
    documento_referencia VARCHAR(100),
    observacoes TEXT
);

CREATE TABLE lotes (
    id SERIAL PRIMARY KEY,
    produto_id INTEGER NOT NULL REFERENCES produtos(id),
    produtor_id INTEGER NOT NULL REFERENCES produtores(id),
    codigo VARCHAR(100) NOT NULL,
    fabricado_em DATE NOT NULL,
    validade_em DATE, -- NULL = validade indeterminada (ex.: cachaças)
    recebido_em DATE NOT NULL,
    localizacao VARCHAR(100) NOT NULL,
    custo_unitario_centavos INTEGER NOT NULL CHECK(custo_unitario_centavos >= 0),
    saldo_milesimos INTEGER NOT NULL DEFAULT 0 CHECK(saldo_milesimos >= 0),
    refrigerado BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE(produto_id, produtor_id, codigo),
    CONSTRAINT chk_lote_datas CHECK((validade_em IS NULL OR validade_em >= fabricado_em) AND recebido_em >= fabricado_em)
);

CREATE TABLE itens_recebimento (
    id SERIAL PRIMARY KEY,
    recebimento_id INTEGER NOT NULL REFERENCES recebimentos_compra(id),
    item_compra_id INTEGER NOT NULL REFERENCES itens_compra(id),
    lote_id INTEGER NOT NULL REFERENCES lotes(id),
    quantidade_milesimos INTEGER NOT NULL CHECK(quantidade_milesimos > 0),
    peso_aferido_gramas INTEGER CHECK(peso_aferido_gramas > 0),
    divergencia_justificativa TEXT
);

-- 8. PEDIDOS (NOVO FLUXO 8 ETAPAS)
CREATE TABLE pedidos (
    id SERIAL PRIMARY KEY,
    numero VARCHAR(50) NOT NULL UNIQUE,
    chave_idempotencia VARCHAR(100) NOT NULL UNIQUE,
    cliente_id INTEGER NOT NULL REFERENCES clientes(id),
    canal_id INTEGER NOT NULL REFERENCES canais(id),
    tipo VARCHAR(20) NOT NULL CHECK(tipo IN ('padrao','personalizado')),
    status VARCHAR(50) NOT NULL CHECK(status IN ('novo','analise','orcamento','aguardando_pagamento','separacao','pronto','transito','entregue','cancelado')),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    entrega_prevista_em DATE NOT NULL,
    concluido_em TIMESTAMPTZ,
    condicao_pagamento VARCHAR(20) NOT NULL CHECK(condicao_pagamento IN ('avista','prazo')),
    vencimento_em DATE,
    aprovador_credito_id INTEGER REFERENCES usuarios(id),
    responsavel_id INTEGER REFERENCES usuarios(id),
    endereco_entrega_snapshot JSONB,
    tabela_nome_snapshot VARCHAR(100),
    frete_centavos INTEGER NOT NULL DEFAULT 0 CHECK(frete_centavos >= 0),
    desconto_centavos INTEGER NOT NULL DEFAULT 0 CHECK(desconto_centavos >= 0),
    personalizacao_centavos INTEGER NOT NULL DEFAULT 0 CHECK(personalizacao_centavos >= 0),
    total_centavos INTEGER NOT NULL CHECK(total_centavos >= 0),
    meio_pagamento_previsto VARCHAR(50) CHECK(meio_pagamento_previsto IN ('pix','dinheiro','cartao','transferencia','boleto')),
    observacoes TEXT,
    cancelado_em TIMESTAMPTZ,
    motivo_cancelamento TEXT,
    pedido_origem_id INTEGER REFERENCES pedidos(id),
    CONSTRAINT chk_pedido_prazo CHECK (condicao_pagamento <> 'prazo' OR vencimento_em IS NOT NULL),
    CONSTRAINT chk_pedido_concluido CHECK (status NOT IN ('entregue') OR concluido_em IS NOT NULL),
    CONSTRAINT chk_pedido_cancelado CHECK (status <> 'cancelado' OR motivo_cancelamento IS NOT NULL)
);

CREATE SEQUENCE seq_pedido_numero START 1041;

CREATE TABLE itens_pedido (
    id SERIAL PRIMARY KEY,
    pedido_id INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
    produto_id INTEGER NOT NULL REFERENCES produtos(id),
    nome_snapshot VARCHAR(255) NOT NULL,
    unidade_snapshot VARCHAR(20) NOT NULL,
    quantidade_milesimos INTEGER NOT NULL CHECK(quantidade_milesimos > 0),
    preco_unitario_centavos INTEGER NOT NULL CHECK(preco_unitario_centavos >= 0),
    desconto_centavos INTEGER NOT NULL DEFAULT 0 CHECK(desconto_centavos >= 0),
    subtotal_centavos INTEGER NOT NULL CHECK(subtotal_centavos >= 0),
    observacoes TEXT
);

CREATE TABLE personalizados (
    id SERIAL PRIMARY KEY,
    pedido_id INTEGER NOT NULL UNIQUE REFERENCES pedidos(id) ON DELETE CASCADE,
    descricao TEXT NOT NULL,
    ocasiao VARCHAR(100),
    instrucao_embalagem TEXT,
    texto_cartao TEXT,
    referencia_uri TEXT
);

CREATE TABLE orcamentos_personalizados (
    id SERIAL PRIMARY KEY,
    personalizado_id INTEGER NOT NULL REFERENCES personalizados(id) ON DELETE CASCADE,
    revisao INTEGER NOT NULL CHECK(revisao > 0),
    valor_centavos INTEGER NOT NULL CHECK(valor_centavos >= 0),
    detalhes TEXT NOT NULL,
    valido_ate DATE NOT NULL,
    status VARCHAR(50) NOT NULL CHECK(status IN ('rascunho','enviado','aprovado','recusado','substituido')),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    aprovado_em TIMESTAMPTZ,
    evidencia_aprovacao TEXT,
    UNIQUE(personalizado_id, revisao),
    CONSTRAINT chk_orcamento_aprovado CHECK (status <> 'aprovado' OR (aprovado_em IS NOT NULL AND evidencia_aprovacao IS NOT NULL))
);

CREATE TABLE historico_pedidos (
    id SERIAL PRIMARY KEY,
    pedido_id INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
    status_anterior VARCHAR(50),
    status_novo VARCHAR(50) NOT NULL,
    alterado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    usuario_id INTEGER REFERENCES usuarios(id),
    comentario TEXT
);

-- 9. RESERVA FEFO & MOVIMENTAÇÕES DE ESTOQUE
CREATE TABLE alocacoes_lotes (
    id SERIAL PRIMARY KEY,
    item_pedido_id INTEGER NOT NULL REFERENCES itens_pedido(id) ON DELETE CASCADE,
    lote_id INTEGER NOT NULL REFERENCES lotes(id),
    quantidade_milesimos INTEGER NOT NULL CHECK(quantidade_milesimos > 0),
    custo_unitario_snapshot_centavos INTEGER NOT NULL CHECK(custo_unitario_snapshot_centavos >= 0),
    status VARCHAR(50) NOT NULL CHECK(status IN ('reservada','baixada','estornada')),
    UNIQUE(item_pedido_id, lote_id)
);

CREATE TABLE movimentos_estoque (
    id SERIAL PRIMARY KEY,
    chave_idempotencia VARCHAR(100) NOT NULL UNIQUE,
    lote_id INTEGER NOT NULL REFERENCES lotes(id),
    tipo VARCHAR(50) NOT NULL CHECK(tipo IN ('entrada','venda','perda','ajuste_entrada','ajuste_saida','estorno')),
    quantidade_milesimos INTEGER NOT NULL CHECK(quantidade_milesimos > 0),
    item_pedido_id INTEGER REFERENCES itens_pedido(id),
    item_recebimento_id INTEGER REFERENCES itens_recebimento(id),
    movimento_origem_id INTEGER REFERENCES movimentos_estoque(id),
    motivo TEXT,
    usuario_id INTEGER REFERENCES usuarios(id),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_mov_motivo CHECK (tipo NOT IN ('perda','ajuste_entrada','ajuste_saida','estorno') OR motivo IS NOT NULL),
    CONSTRAINT chk_mov_venda CHECK (tipo <> 'venda' OR item_pedido_id IS NOT NULL),
    CONSTRAINT chk_mov_estorno CHECK (tipo <> 'estorno' OR movimento_origem_id IS NOT NULL)
);

CREATE TABLE expedicoes (
    id SERIAL PRIMARY KEY,
    pedido_id INTEGER NOT NULL UNIQUE REFERENCES pedidos(id) ON DELETE CASCADE,
    status VARCHAR(50) NOT NULL CHECK(status IN ('pendente','separando','embalado','enviado','entregue')),
    responsavel_id INTEGER REFERENCES usuarios(id),
    embalagem_termica BOOLEAN NOT NULL DEFAULT FALSE,
    protecao_garrafas BOOLEAN NOT NULL DEFAULT FALSE,
    transportadora VARCHAR(100),
    rastreio VARCHAR(100),
    enviado_em TIMESTAMPTZ,
    entregue_em TIMESTAMPTZ,
    observacoes TEXT
);

-- 10. FINANCEIRO (CONTAS A RECEBER E PAGAR COM SUB-FLUXO INDEPENDENTE)
CREATE TABLE contas_receber (
    id SERIAL PRIMARY KEY,
    pedido_id INTEGER NOT NULL UNIQUE REFERENCES pedidos(id),
    valor_centavos INTEGER NOT NULL CHECK(valor_centavos > 0),
    emitida_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    vencimento_em DATE NOT NULL,
    cancelada_em TIMESTAMPTZ,
    motivo_cancelamento TEXT,
    CONSTRAINT chk_cr_cancelada CHECK (cancelada_em IS NULL OR motivo_cancelamento IS NOT NULL)
);

CREATE TABLE pagamentos (
    id SERIAL PRIMARY KEY,
    conta_receber_id INTEGER NOT NULL REFERENCES contas_receber(id),
    chave_idempotencia VARCHAR(100) NOT NULL UNIQUE,
    valor_centavos INTEGER NOT NULL CHECK(valor_centavos > 0),
    recebido_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- 'demonstracao': baixa automática da loja em modo demonstração (nenhum valor recebido); nunca lançada por pessoa.
    meio VARCHAR(50) NOT NULL CHECK(meio IN ('pix','dinheiro','cartao','transferencia','boleto','demonstracao')),
    referencia VARCHAR(100),
    usuario_id INTEGER REFERENCES usuarios(id),
    estornado_em TIMESTAMPTZ,
    motivo_estorno TEXT,
    CONSTRAINT chk_pg_estornado CHECK (estornado_em IS NULL OR motivo_estorno IS NOT NULL)
);

CREATE TABLE contas_pagar (
    id SERIAL PRIMARY KEY,
    ordem_compra_id INTEGER REFERENCES ordens_compra(id),
    produtor_id INTEGER REFERENCES produtores(id),
    descricao VARCHAR(255) NOT NULL,
    categoria VARCHAR(100) NOT NULL,
    valor_centavos INTEGER NOT NULL CHECK(valor_centavos > 0),
    competencia_em DATE NOT NULL,
    vencimento_em DATE NOT NULL,
    cancelada_em TIMESTAMPTZ,
    motivo_cancelamento TEXT
);

CREATE TABLE pagamentos_fornecedores (
    id SERIAL PRIMARY KEY,
    conta_pagar_id INTEGER NOT NULL REFERENCES contas_pagar(id),
    chave_idempotencia VARCHAR(100) NOT NULL UNIQUE,
    valor_centavos INTEGER NOT NULL CHECK(valor_centavos > 0),
    pago_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    meio VARCHAR(50) NOT NULL,
    usuario_id INTEGER REFERENCES usuarios(id),
    estornado_em TIMESTAMPTZ,
    motivo_estorno TEXT
);

-- 11. AUDITORIA
CREATE TABLE auditoria (
    id SERIAL PRIMARY KEY,
    entidade VARCHAR(100) NOT NULL,
    entidade_id VARCHAR(100) NOT NULL,
    acao VARCHAR(50) NOT NULL,
    usuario_id INTEGER REFERENCES usuarios(id),
    instante_utc TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    detalhes JSONB
);

-- 12. TABELAS DE VETORES & CHAT RAG (LANGGRAPH OBSERVABILITY & MEMORY)
CREATE TABLE rag_documentos_financeiros (
    id SERIAL PRIMARY KEY,
    titulo VARCHAR(255) NOT NULL,
    tipo VARCHAR(50) NOT NULL CHECK(tipo IN ('dre','politica_credito','politica_operacional','procedimento','fechamento_mensal','fluxo_caixa','auditoria')),
    conteudo TEXT NOT NULL,
    embedding vector(1536), -- gemini-embedding-001 com outputDimensionality = 1536
    embedding_modelo VARCHAR(80),
    busca tsvector GENERATED ALWAYS AS (to_tsvector('portuguese', titulo || ' ' || conteudo)) STORED,
    metadata JSONB,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ix_rag_doc_busca ON rag_documentos_financeiros USING GIN (busca);

CREATE TABLE rag_sessoes_chat (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    titulo VARCHAR(255) NOT NULL DEFAULT 'Nova Conversa Financeira',
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE rag_mensagens_chat (
    id SERIAL PRIMARY KEY,
    sessao_id UUID NOT NULL REFERENCES rag_sessoes_chat(id) ON DELETE CASCADE,
    remetente VARCHAR(20) NOT NULL CHECK(remetente IN ('user','assistant','system')),
    conteudo TEXT NOT NULL,
    rag_metadata JSONB, -- nós visitados no LangGraph, latência, faithfulness score, SQL gerado
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ÍNDICES DE PERFORMANCE
CREATE INDEX ix_pedidos_status_entrega ON pedidos(status, entrega_prevista_em);
CREATE INDEX ix_pedidos_cliente ON pedidos(cliente_id, criado_em);
CREATE INDEX ix_lotes_fefo ON lotes(produto_id, validade_em, recebido_em);
CREATE INDEX ix_movimentos_lote ON movimentos_estoque(lote_id, criado_em);
CREATE INDEX ix_receber_vencimento ON contas_receber(vencimento_em) WHERE cancelada_em IS NULL;
CREATE INDEX ix_pagamentos_conta ON pagamentos(conta_receber_id);
CREATE INDEX ix_historico_pedido ON historico_pedidos(pedido_id, alterado_em);
CREATE INDEX ix_rag_doc_embedding ON rag_documentos_financeiros USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

CREATE INDEX ix_alocacoes_lote_status ON alocacoes_lotes(lote_id, status);

-- VIEW SALDOS DE CONTAS A RECEBER (status financeiro independente do status do pedido)
CREATE OR REPLACE VIEW vw_contas_receber_saldos AS
WITH base AS (
    SELECT
        c.id,
        c.pedido_id,
        p.cliente_id,
        c.vencimento_em,
        c.valor_centavos,
        COALESCE(SUM(CASE WHEN pg.estornado_em IS NULL THEN pg.valor_centavos ELSE 0 END), 0)::INTEGER AS recebido_centavos
    FROM contas_receber c
    JOIN pedidos p ON p.id = c.pedido_id
    LEFT JOIN pagamentos pg ON pg.conta_receber_id = c.id
    WHERE c.cancelada_em IS NULL
    GROUP BY c.id, c.pedido_id, p.cliente_id, c.vencimento_em, c.valor_centavos
)
SELECT
    base.*,
    (valor_centavos - recebido_centavos)::INTEGER AS saldo_centavos,
    CASE
        WHEN valor_centavos - recebido_centavos = 0 THEN 'quitada'
        WHEN vencimento_em < CURRENT_DATE THEN 'vencida'
        WHEN recebido_centavos > 0 THEN 'parcial'
        ELSE 'pendente'
    END AS status_financeiro,
    GREATEST(CURRENT_DATE - vencimento_em, 0)::INTEGER AS dias_atraso
FROM base;

-- VIEW DISPONIBILIDADE DE LOTES (reserva provisória = alocações 'reservada')
CREATE OR REPLACE VIEW vw_lotes_disponibilidade AS
SELECT
    l.*,
    COALESCE(r.reservado, 0)::INTEGER AS reservado_milesimos,
    (l.saldo_milesimos - COALESCE(r.reservado, 0))::INTEGER AS disponivel_milesimos,
    CASE WHEN l.validade_em IS NULL THEN NULL ELSE (l.validade_em - CURRENT_DATE) END AS dias_para_vencer
FROM lotes l
LEFT JOIN (
    SELECT lote_id, SUM(quantidade_milesimos) AS reservado
    FROM alocacoes_lotes WHERE status = 'reservada' GROUP BY lote_id
) r ON r.lote_id = l.id;

-- TRIGGER DE PROTEÇÃO FINANCEIRA: IMPEDIR RECEBIMENTO EXCEDENTE
-- O FOR UPDATE serializa recebimentos concorrentes da mesma conta.
CREATE OR REPLACE FUNCTION fn_impedir_recebimento_excedente()
RETURNS TRIGGER AS $$
DECLARE
    v_cancelada TIMESTAMPTZ;
    v_valor_total INTEGER;
    v_ja_pago INTEGER;
BEGIN
    IF NEW.estornado_em IS NOT NULL THEN
        RETURN NEW;
    END IF;

    SELECT cancelada_em, valor_centavos INTO v_cancelada, v_valor_total
    FROM contas_receber
    WHERE id = NEW.conta_receber_id
    FOR UPDATE;

    IF v_cancelada IS NOT NULL THEN
        RAISE EXCEPTION 'Não é permitido registrar pagamento em conta a receber cancelada';
    END IF;

    SELECT COALESCE(SUM(valor_centavos), 0) INTO v_ja_pago
    FROM pagamentos
    WHERE conta_receber_id = NEW.conta_receber_id 
      AND estornado_em IS NULL
      AND id <> COALESCE(NEW.id, 0);

    IF (NEW.valor_centavos + v_ja_pago) > v_valor_total THEN
        RAISE EXCEPTION 'Recebimento de % centavos excede o saldo devedor restante (% centavos)', 
            NEW.valor_centavos, (v_valor_total - v_ja_pago);
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_impedir_recebimento_excedente
BEFORE INSERT OR UPDATE ON pagamentos
FOR EACH ROW
EXECUTE FUNCTION fn_impedir_recebimento_excedente();

-- DADOS MESTRES INICIAIS
INSERT INTO canais (id, nome) VALUES
(1, 'WhatsApp'),
(2, 'Instagram'),
(3, 'Formulário Web'),
(4, 'Presencial / Loja Física');

-- Categorias oficiais da loja (encantosdaserra.lojavirtualnuvem.com.br, consulta de 03/11/2026)
INSERT INTO categorias (id, nome, slug) VALUES
(1, 'Bebidas', 'bebidas'),
(2, 'Biscoitos e Desidratados', 'biscoitos-e-desidratados'),
(3, 'Carnes e Defumados', 'carnes-e-defumados'),
(4, 'Doces', 'doces'),
(5, 'Geléias e Molhos', 'geleias-e-molhos'),
(6, 'Kits', 'kits'),
(7, 'Mel', 'mel'),
(8, 'Muçarela', 'mucarela'),
(9, 'Queijos e Iguarias', 'queijos-e-iguarias');
