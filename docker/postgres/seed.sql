-- Seed base: usuários, clientes, lotes e documentos do RAG.
-- Catálogo e produtores vêm de 02-catalogo-oficial.sql; pedidos de demonstração são criados pela API
-- (services/api/src/seedDemo.js) para passarem pelas mesmas regras de reserva, baixa e financeiro.

-- 1. USUÁRIOS (senha de desenvolvimento: admin123 para o administrador, operador123 para os demais)
INSERT INTO tabelas_comerciais (id, nome, perfil, minimo_centavos) VALUES
(1, 'Varejo', 'B2C', 0),
(2, 'Parceiros B2B', 'B2B', 0);

-- 2. CLIENTES (mesmos exemplos do protótipo legado)
INSERT INTO clientes (id, tipo, nome, documento, telefone, email, canal_origem_id, tabela_comercial_id, preferencias, fiado_autorizado, limite_credito_centavos) VALUES
(1, 'B2C', 'Marina Costa', NULL, '(31) 99123-4567', NULL, 1, 1, 'Retira na loja no período da tarde.', FALSE, 0),
(2, 'B2B', 'Empório Raízes', '11.222.333/0001-44', '(31) 98765-4321', 'compras@emporioraizes.com.br', 1, 2, 'Entrega no empório parceiro da Estrada Real.', TRUE, 200000),
(3, 'B2C', 'Clara Almeida', NULL, NULL, 'clara.almeida@email.com', 2, 1, 'Gosta de kits de presente.', FALSE, 0),
(4, 'B2B', 'Pousada Ipê', '22.333.444/0001-55', '(31) 99888-7766', NULL, 1, 2, 'Recepção até 17h.', TRUE, 150000),
(5, 'B2C', 'Rafael Nunes', NULL, '(31) 99555-1122', NULL, 3, 1, NULL, FALSE, 0),
(6, 'B2C', 'Luiza Ferreira', NULL, NULL, 'luiza.ferreira@email.com', 2, 1, NULL, FALSE, 0);

INSERT INTO enderecos_clientes (cliente_id, descricao, cep, logradouro, numero, bairro, cidade, uf, principal) VALUES
(1, 'Casa', '30110-000', 'Rua da Bahia', '1200', 'Centro', 'Belo Horizonte', 'MG', TRUE),
(2, 'Loja', '33400-000', 'Rua Estrada Real', '45', 'Centro', 'Lagoa Santa', 'MG', TRUE),
(3, 'Casa', '30140-000', 'Av. Afonso Pena', '3000', 'Funcionários', 'Belo Horizonte', 'MG', TRUE),
(4, 'Pousada', '35847-000', 'Estrada da Serra', 'km 3', 'Rural', 'Serra do Cipó', 'MG', TRUE),
(5, 'Casa', '32010-000', 'Rua João César', '88', 'Eldorado', 'Contagem', 'MG', TRUE),
(6, 'Casa', '30150-000', 'Rua Pernambuco', '500', 'Savassi', 'Belo Horizonte', 'MG', TRUE);

INSERT INTO usuarios (id, nome, email, senha_hash, perfil, cliente_id, produtor_id) VALUES
(1, 'Administrador Geral', 'admin@encantosdaserra.com.br', crypt('admin123', gen_salt('bf', 10)), 'administrador', NULL, NULL),
(2, 'Carlos Atendimento', 'atendimento@encantosdaserra.com.br', crypt('operador123', gen_salt('bf', 10)), 'atendimento', NULL, NULL),
(3, 'Mariana Estoquista', 'estoque@encantosdaserra.com.br', crypt('operador123', gen_salt('bf', 10)), 'operacoes', NULL, NULL),
(4, 'Roberto Financeiro', 'financeiro@encantosdaserra.com.br', crypt('operador123', gen_salt('bf', 10)), 'financeiro', NULL, NULL),
(5, 'Paula Compras', 'compras@encantosdaserra.com.br', crypt('operador123', gen_salt('bf', 10)), 'operacoes', NULL, NULL),
(6, 'Empório Raízes', 'compras@emporioraizes.com.br', crypt('operador123', gen_salt('bf', 10)), 'cliente_b2b', 2, NULL),
(7, 'Família Oliveira', 'contato@familiaoliveira.com.br', crypt('operador123', gen_salt('bf', 10)), 'produtor', NULL, 6);

-- 3. LOTES (cenário FEFO do legado, com datas relativas ao dia atual)
-- Lote 1 vence em 5 dias (bloqueado), lote 5 em 13 dias (alerta), lote 4 tem validade indeterminada.
INSERT INTO lotes (id, produto_id, produtor_id, codigo, fabricado_em, validade_em, recebido_em, localizacao, custo_unitario_centavos, saldo_milesimos, refrigerado) VALUES
(1, 1, 6, 'QMC-1026', CURRENT_DATE - 12, CURRENT_DATE + 5,  CURRENT_DATE - 9,  'Câmara A · 01',     2900,  8000, TRUE),
(2, 1, 6, 'QMC-1101', CURRENT_DATE - 4,  CURRENT_DATE + 21, CURRENT_DATE - 2,  'Câmara A · 02',     2900, 26000, TRUE),
(3, 2, 7, 'DDL-1028', CURRENT_DATE - 8,  CURRENT_DATE + 55, CURRENT_DATE - 6,  'Prateleira B · 01', 1800, 42000, FALSE),
(4, 3, 1, 'CAC-0901', CURRENT_DATE - 90, NULL,              CURRENT_DATE - 63, 'Prateleira C · 02', 3800, 19000, FALSE),
(5, 4, 3, 'GJB-1020', CURRENT_DATE - 16, CURRENT_DATE + 13, CURRENT_DATE - 14, 'Prateleira B · 03', 1500,  9000, FALSE),
(6, 5, 7, 'SAL-1029', CURRENT_DATE - 7,  CURRENT_DATE + 24, CURRENT_DATE - 5,  'Câmara A · 03',     2500, 17000, TRUE);

-- 3b. PRONTA ENTREGA: um lote para mais 26 produtos, cobrindo todas as categorias menos Mel.
-- Produtor, custo e refrigeração vêm do cadastro do produto. Saldos acima do estoque mínimo e validades acima de
-- 15 dias, para não mudar os alertas do cenário FEFO acima. Os demais produtos seguem sob encomenda; o produto 6 (mel)
-- fica sem saldo de propósito, porque os testes de integração o usam como item sem estoque.
-- Colunas: id, produto, código, fabricado há (dias), vence em (dias; vazio = validade indeterminada), recebido há (dias), local, saldo.
INSERT INTO lotes (id, produto_id, produtor_id, codigo, fabricado_em, validade_em, recebido_em, localizacao, custo_unitario_centavos, saldo_milesimos, refrigerado)
SELECT v.id, p.id, pp.produtor_id, v.codigo, CURRENT_DATE - v.fabricado, CURRENT_DATE + v.validade, CURRENT_DATE - v.recebido, v.localizacao, pp.custo_referencia_centavos, v.saldo, p.refrigerado
FROM (VALUES
  -- Queijos e Iguarias
  (7,   8, 'QSL-1124',  9,  36,           7, 'Câmara A · 04',     14000),
  (8,  11, 'PQQ-1120', 13,  47,          11, 'Câmara A · 05',     18000),
  (9,  37, 'PCP-1105', 28,  92,          24, 'Câmara B · 01',     12000),
  (10, 43, 'PRP-1122', 11,  49,           9, 'Câmara A · 06',     22000),
  (11, 46, 'QOR-1126',  7,  28,           5, 'Câmara B · 02',     10000),
  (12, 48, 'QRJ-1125',  8,  32,           6, 'Câmara B · 03',     16000),
  (13, 50, 'QCC-1110', 23,  67,          20, 'Câmara B · 04',     15000),
  (14, 51, 'CMC-1121', 12,  33,          10, 'Câmara B · 05',     20000),
  (15, 60, 'QTA-1127',  6,  29,           4, 'Câmara B · 06',     11000),
  -- Muçarela
  (16, 12, 'MCB-1127',  6,  24,           4, 'Câmara C · 01',     18000),
  (17, 32, 'MNZ-1128',  5,  25,           3, 'Câmara C · 02',     24000),
  (18, 35, 'MTR-1126',  7,  23,           5, 'Câmara C · 03',     16000),
  -- Biscoitos e Desidratados
  (19, 15, 'BMM-1112', 21,  69,          18, 'Prateleira B · 04', 20000),
  (20, 40, 'PLN-1117', 16,  74,          13, 'Prateleira D · 01', 30000),
  (21, 56, 'CPT-1109', 24,  96,          21, 'Prateleira D · 02', 26000),
  -- Carnes e Defumados
  (22, 22, 'CNL-1118', 15,  75,          12, 'Câmara A · 07',     12000),
  (23, 39, 'PSD-1124',  9,  36,           7, 'Câmara A · 08',     16000),
  (24, 67, 'SLD-1119', 14,  46,          11, 'Câmara A · 09',     28000),
  -- Doces
  (25, 23, 'DLP-1114', 19,  71,          16, 'Prateleira B · 05', 24000),
  (26, 27, 'GCU-1106', 27, 153,          24, 'Prateleira B · 02', 30000),
  -- Bebidas (validade indeterminada)
  (27, 16, 'CBN-1015', 49, NULL::INTEGER, 40, 'Prateleira C · 03', 18000),
  (28, 18, 'CEC-0920', 74, NULL,          60, 'Prateleira C · 04', 24000),
  (29, 21, 'CPR-0901', 93, NULL,          63, 'Prateleira C · 01', 14000),
  -- Geléias e Molhos
  (30, 24, 'GPP-1103', 30, 150,          27, 'Prateleira D · 03', 22000),
  (31, 26, 'GAD-1107', 26, 154,          23, 'Prateleira D · 04', 18000),
  -- Kits
  (32,  9, 'KPV-1125',  8,  37,           6, 'Prateleira B · 06', 14000)
) AS v(id, produto_id, codigo, fabricado, validade, recebido, localizacao, saldo)
JOIN produtos p ON p.id = v.produto_id
JOIN produtos_produtores pp ON pp.produto_id = p.id
ON CONFLICT DO NOTHING;
-- fim 3b

INSERT INTO movimentos_estoque (chave_idempotencia, lote_id, tipo, quantidade_milesimos, motivo)
SELECT 'seed-entrada-' || id, id, 'entrada', saldo_milesimos, 'Saldo inicial' FROM lotes;

-- 4. DOCUMENTOS PARA O RAG (políticas)
INSERT INTO rag_documentos_financeiros (id, titulo, tipo, conteudo, metadata) VALUES
(1, 'Política Comercial e Liberação de Fiado', 'politica_credito',
 'Política de Crédito: somente clientes com fiado autorizado compram a prazo, com vencimento obrigatório e dentro do limite de crédito cadastrado (saldo em aberto + novo pedido). Clientes sem autorização operam à vista via Pix, cartão ou dinheiro.',
 '{"departamento": "financeiro", "vigencia": "2026"}'::jsonb),
(2, 'Diretriz de Estoque e Segurança FEFO', 'politica_operacional',
 'Regra Operacional FEFO: a separação usa primeiro o lote com menor validade. Lotes com 7 dias ou menos de validade (incluindo o 7º dia) são bloqueados para novas vendas; lotes com até 15 dias geram alerta. Produtos com validade indeterminada, como cachaças, permanecem elegíveis e são usados depois dos lotes com validade.',
 '{"departamento": "estoque", "versao": "2.0"}'::jsonb),
(3, 'Recebimentos, pagamentos parciais e estornos', 'politica_credito',
 'Pagamento e entrega têm ciclos independentes. A conta a receber é aberta quando o pedido vai para aguardando pagamento. Pagamentos parciais são aceitos e nunca podem ultrapassar o saldo em aberto. A situação financeira é pendente, parcial, vencida (saldo após o vencimento) ou quitada. Estornar um pagamento exige motivo e devolve o valor ao saldo. Pedidos à vista só seguem para separação depois de quitados; pedidos a prazo seguem após a análise de crédito.',
 '{"departamento": "financeiro", "vigencia": "2026"}'::jsonb),
(4, 'Cancelamento de pedidos', 'procedimento',
 'Cancelar um pedido exige motivo registrado. O cancelamento libera as reservas de lote e cancela a conta a receber. Pedidos com pagamento registrado não podem ser cancelados até que os pagamentos sejam estornados pelo financeiro. Pedidos entregues não são cancelados.',
 '{"departamento": "atendimento"}'::jsonb),
(5, 'Pedidos personalizados e orçamento', 'procedimento',
 'Cestas, kits e cartões personalizados passam por orçamento antes da cobrança. Cada nova revisão substitui a anterior. A aprovação exige evidência do aceite do cliente (por exemplo, mensagem no WhatsApp) e um orçamento dentro da validade. O valor aprovado entra como personalização no total do pedido.',
 '{"departamento": "atendimento"}'::jsonb),
(6, 'Recompra para clientes comerciais (B2B)', 'politica_credito',
 'Clientes B2B podem repetir um pedido entregue. A recompra cria um novo pedido com os preços atuais da tabela comercial do cliente e mantém a condição de pagamento do pedido original; para pedidos a prazo o prazo padrão é de 15 dias. O novo pedido passa pela análise de crédito normalmente.',
 '{"departamento": "comercial"}'::jsonb),
(7, 'Recebimento de lotes, pesagem e perdas', 'politica_operacional',
 'Na entrada de um lote, o peso aferido é comparado com o esperado com tolerância de 5% para mais ou para menos. Fora da tolerância, a entrada exige justificativa registrada para auditoria. Perdas (avaria, vencimento, refrigeração) só podem ser lançadas sobre o saldo livre, que não está reservado para pedidos. A baixa de estoque de uma venda acontece uma única vez, na entrega.',
 '{"departamento": "estoque"}'::jsonb),
(8, 'Condições de pagamento no varejo', 'politica_credito',
 'No varejo o pagamento é à vista por Pix, cartão ou dinheiro. A simulação de preço oferece 1x, 3x ou 6x sem juros no cartão e desconto de 5% no Pix. O frete e a disponibilidade são confirmados pela equipe no contato com o cliente.',
 '{"departamento": "comercial"}'::jsonb);

-- 5. SEQUÊNCIAS: os inserts acima usam ids explícitos; sem isto o próximo INSERT colidiria com id 1.
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT c.relname AS tabela, a.attname AS coluna
    FROM pg_class c
    JOIN pg_attribute a ON a.attrelid = c.oid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'r' AND n.nspname = 'public' AND a.attnum > 0 AND NOT a.attisdropped
      AND pg_get_serial_sequence(c.relname, a.attname) IS NOT NULL
  LOOP
    EXECUTE format(
      'SELECT setval(pg_get_serial_sequence(%L, %L), COALESCE((SELECT MAX(%I) FROM %I), 0) + 1, false)',
      r.tabela, r.coluna, r.coluna, r.tabela
    );
  END LOOP;
END $$;
