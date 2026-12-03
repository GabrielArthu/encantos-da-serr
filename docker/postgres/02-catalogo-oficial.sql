-- GERADO por scripts/gerar-catalogo-oficial.js a partir do repositório legado (revisão oficial-api-2026-11-03.2).
-- Não editar manualmente. Preços e fotos: loja oficial em 2026-11-03. Custos de referência são fictícios (costIsDemo).

INSERT INTO produtores (id, nome, municipio, uf, observacoes) VALUES
(1, 'Vale da Canastra', 'Piumhi', 'MG', 'Cachaças Ouro, Prata, Imperial e Magnate com a marca no nome. A página da Cachaça Ouro indicava Piumhi, 39% de teor alcoólico e validade indeterminada.'),
(2, 'Engenho da Canastra', 'São Roque de Minas', 'MG', 'A descrição da cachaça informa “Produzida em: São Roque de Minas”, teor alcoólico de 40% e validade indeterminada.'),
(3, 'Canastra Rosquinhas e Casadinhos', 'Piumhi', 'MG', 'Produção indicada nas descrições dos biscoitos de nata recheados (goiabada, doce de leite e meio a meio).'),
(4, 'Faz O Bem Orgânicos', 'Piumhi', 'MG', 'Queijo Canastra orgânico de pequena propriedade familiar, segundo a descrição publicada.'),
(5, 'Vimilk', 'Cidade não informada no site', 'MG', 'Marca citada no nome do queijo minas padrão sem lactose. A loja não descreve a produção.'),
(6, 'Família Oliveira', 'Exemplo fictício', 'MG', 'Produtor inventado para demonstrar o perfil Produtor Canastra. Não consta no site e não representa fornecedor real da empresa.'),
(7, 'Produtor não informado no site', 'A confirmar', 'MG', 'Agrupa produtos cuja origem não consta na loja oficial; usado para registrar lotes até o levantamento com a empresa.');

INSERT INTO certificacoes_produtor (produtor_id, tipo, status) VALUES
(4, 'Selo “Orgânico Brasil” citado na descrição', 'pendente');

INSERT INTO produtos (id, sku, slug, nome, descricao, apresentacao, marca, categoria_id, unidade, preco_varejo_centavos, preco_comparacao_centavos, estoque_minimo_milesimos, refrigerado, instrucao_embalagem, perecivel, imagens, url_origem, verificado_em) VALUES
(1, 'ES-P1', 'provolone-recheado-com-picanha-suina-defumada-400g', 'Provolone recheado com Picanha suína defumada 400g', 'Queijo provolone com recheio de picanha suína defumada.', 'Aproximadamente 400 g', 'Encantos da Serra', 3, 'un', 4290, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-05-28-at-22-37-26-39772b78256302c38817169469880866-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/provolone-recheado-com-picanha-suina-defumada-400g/', '2026-11-03'),
(2, 'ES-P2', 'goiabada-cascao-artesanal-serra-da-canastra-kg', 'Goiabada Cascão artesanal Serra da Canastra kg', 'Goiabada cascão artesanal apresentada em embalagem de 1 kg.', '1 kg', 'Encantos da Serra', 4, 'kg', 3500, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-23-53-34-254adcf46c9ab8d6fb17234902190335-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/goiabada-cascao-artesanal-serra-da-canastra-kg/', '2026-11-03'),
(3, 'ES-P3', 'cachaca-vale-da-canastra-ouro-670ml', 'Cachaça Vale da Canastra Ouro 670ML', 'Cachaça Ouro de Piumhi, na região da Canastra. A página informa 39% de teor alcoólico e validade indeterminada.', '670 ml', 'Encantos da Serra', 1, 'garrafa', 4900, NULL, 8000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', FALSE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-04-05-at-3-14-01-pm-2-7bdf3826da1259a22c17169455340150-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-06-28-at-18-35-10-1-0cef5209eef78ba83d17232466708406-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/cachaca-vale-da-canastra-ouro-670ml/', '2026-11-03'),
(4, 'ES-P4', 'biscoito-nata-artesanal-recheado-com-goiabada', 'Biscoito Nata Artesanal recheado com goiabada', 'Biscoito de nata com recheio de goiabada, apresentado em pote. A produção indicada fica em Piumhi, MG.', 'Aproximadamente 400 g', 'Encantos da Serra', 4, 'pote', 3000, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-06-28-at-18-35-08-fcb87c8709628e2c3a17232487023895-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-05-28-at-22-37-25-1-6995fde89f7005dc4e17169468584609-1024-1024.jpeg"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/biscoito-nata-artesanal-recheado-com-goiabada/', '2026-11-03'),
(5, 'ES-P5', 'kit-provolone-c-salame', 'Kit Provolone C/ Salame', 'Kit de provolone e salame. A descrição apresenta dois pesos diferentes, que precisam de confirmação.', 'Peso a confirmar', 'Encantos da Serra', 3, 'kit', 4490, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/provolombo-mineiro1-55d3cf8aac822ca9d915216283354688-1024-1024-c24433303e4249780817303352526420-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/kit-provolone-c-salame/', '2026-11-03'),
(6, 'ES-P6', 'mel-silvestre-organico-200ml', 'MEL SILVESTRE ORGÂNICO 200ML', 'Mel silvestre anunciado como orgânico no nome do produto.', '200 ml', 'Encantos da Serra', 7, 'garrafa', 1990, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', FALSE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-10-30-at-18-10-07-2d601dc74fb54a855117303353303629-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/mel-silvestre-organico-200ml/', '2026-11-03'),
(7, 'ES-P7', 'requeijao-raspa-500g', 'Requeijão raspa 500g', 'Requeijão raspa artesanal em embalagem de 500 g.', '500 g', 'Encantos da Serra', 9, 'un', 3500, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/1000065055-84f2574069b73f851117694682754180-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/requeijao-raspa-500g/', '2026-11-03'),
(8, 'ES-P8', 'queijo-sem-lactose-queijo-minas-padrao-sem-lactose-vimilk', 'QUEIJO SEM LACTOSE - QUEIJO MINAS PADRÃO SEM LACTOSE VIMILK', 'Queijo Minas Padrão Vimilk anunciado como sem lactose. Preço promocional observado na consulta.', 'Peso a confirmar', 'Encantos da Serra', 9, 'un', 4200, 4500, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/queijo-queijo-zero-lactose-queijo-sem-lactose-queijo-minas-padrao-zero-lactose-vimilk-peso-500g-p-1627589650872-4e541a9212ac38265717303334505031-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/minas-padrao-zero-lactose-1-e772a68be54ce08c5617303334502987-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-sem-lactose-queijo-minas-padrao-sem-lactose-vimilk/', '2026-11-03'),
(9, 'ES-P9', 'kit-provoleto', 'Kit provoleto', 'Kit que reúne provolone temperado, tipo Gouda, defumado e salame.', 'Composição publicada', 'Encantos da Serra', 6, 'kit', 3990, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/78ef78fed7bef2365766ab2be9d9bd9a-1511d6e8cc43d93fdf17169453493778-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/16dfc2df8a-45ec7d0ebb30856c3017232517074660-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2023-09-08-at-11-32-00-1-4d2df6100eb331a0b817232517074447-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/kit-provoleto/', '2026-11-03'),
(10, 'ES-P10', 'chips-provolone-recheado-com-goiabada', 'chips provolone recheado com goiabada', 'Chips de provolone com recheio de goiabada.', 'Peso não informado', 'Encantos da Serra', 4, 'un', 3000, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/queijo-provolone-desidratado-goiabada4-768x768-a9d6c03a4fc620509917169459834423-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/chips-provolone-recheado-com-goiabada/', '2026-11-03'),
(11, 'ES-P11', 'provolone-quatro-queijos-napolitano', 'Provolone quatro queijos - Napolitano', 'Provolone quatro queijos, apresentado como Napolitano.', '500 g', 'Encantos da Serra', 9, 'un', 3990, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-04-05-at-3-13-59-pm-1-2f50c677609ea2a54617169457220774-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-45-57-1-600f202f75b0b8e36817232543443173-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/provolone-quatro-queijos-napolitano/', '2026-11-03'),
(12, 'ES-P12', 'mucarela-cabacinha-branca', 'Muçarela Cabacinha Branca', 'Muçarela cabacinha artesanal associada à Serra da Canastra na descrição.', 'Peso não informado', 'Encantos da Serra', 8, 'un', 3990, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-04-05-at-3-13-58-pm-2-f9a41936825a370d2217169457767305-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-42-35-1-f64268bc63760132aa17232524258012-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-42-36-13bd771d32a8cec70917232524257808-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/mucarela-cabacinha-branca/', '2026-11-03'),
(13, 'ES-P13', 'mucarela-branca-com-tomate-seco', 'Muçarela branca com tomate seco', 'Muçarela com tomate seco. A descrição informa produção na região da Canastra e peso aproximado.', 'Aproximadamente 500 g', 'Encantos da Serra', 8, 'un', 3900, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/tranca-de-mussarela-com-tomate-seco-vila-caipira-serra-da-canastra-2-fb19bd6e54faa486ec17232550848936-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/tranca-de-mussarela-com-tomate-seco-vila-caipira-serra-da-canastra-2-273884aa31c05459e617232551528054-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/mucarela-branca-com-tomate-seco/', '2026-11-03'),
(14, 'ES-P14', 'biscoito-nata-artesanal-recheado-com-doce-de-leite', 'Biscoito Nata Artesanal Recheado com Doce de Leite', 'Biscoito Nata Artesanal recheado com Doce de Leite
Harmonização: Esse biscoito é perfeito para comer acompanhado daquele cafézinho coado na hora! Irresistível em todas as horas do dia.
Peso: Pote com aproximadamente 400g.
Produção: Canastra Rosquinhas e Casadinhos, Piumhi/MG, Região da Canastra.', 'Unidade', 'Encantos da Serra', 4, 'pote', 3000, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-27-55-7e935b88656df7b31d17232522050984-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-06-28-at-18-35-07-1-c8eeb64c33319e02ca17232522225282-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/biscoito-nata-artesanal-recheado-com-doce-de-leite/', '2026-11-03'),
(15, 'ES-P15', 'biscoito-nata-artesanal-recheado-meio-a-meio', 'Biscoito Nata Artesanal Recheado Meio a Meio', 'Biscoito Nata Artesanal recheado meio a meio
metade doce de leite e metado goiabada
Harmonização: Esse biscoito é perfeito para comer acompanhado daquele cafézinho coado na hora! Irresistível em todas as horas do dia.
Peso: Pote com aproximadamente 400g.
Produção: Canastra Rosquinhas e Casadinhos, Piumhi/MG, Região da Canastra.', 'Unidade', 'Encantos da Serra', 2, 'pote', 3000, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-06-28-at-18-35-07-1-49c5c6d8c1978af08517232494743862-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-06-28-at-18-35-07-7259da8f28b074382017232494743367-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/biscoito-nata-artesanal-recheado-meio-a-meio/', '2026-11-03'),
(16, 'ES-P16', 'cachaca-com-banana', 'Cachaça com Banana', 'Cachaça com Banana artesanal
garrafa 600ml
por encomenda', 'Unidade', 'Encantos da Serra', 1, 'garrafa', 3990, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', FALSE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2023-08-12-at-08-36-11-1-5b0bf917a0fe15cae017232552792166-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-45-47-e24d90e08fe10a673317232552912703-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/cachaca-com-banana/', '2026-11-03'),
(17, 'ES-P17', 'cachaca-encantos-da-serra-caveira', 'Cachaça Encantos da Serra Caveira', 'Cachaça de caveira artesanal ouro
embalagem com 650ml', '650 ml', 'Encantos da Serra', 1, 'garrafa', 6500, NULL, 8000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', FALSE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/d_nq_np_2x_713125-mlb71863706267_092023-f-e33c041df16546830117169454263324-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/d_nq_np_2x_713125-mlb71863706267_092023-f-2a7dd92215dc14545217232477748823-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/d_nq_np_2x_962388-mlb71863586767_092023-f-df7b298b76609e6b2f17232477755048-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/cachaca-encantos-da-serra-caveira/', '2026-11-03'),
(18, 'ES-P18', 'cachaca-mineira-engenho-da-canastra', 'Cachaça Mineira Engenho da Canastra', 'Cachaça Mineira do Vale da Canastra Engenho da Canastra

Na garrafa de vidro de 700 ML

DISPONÍVEL NA CACHAÇA BRANCA

Produzida em: São Roque de Minas

Teor alcoólico: 40 %

Volume: 700 ML

Validade: indeterminada', '700 ml', 'Encantos da Serra', 1, 'garrafa', 4000, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', FALSE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/d_nq_np_2x_627374-mlb29512351568_022019-f-fd733a658833f4bc2c17245385707166-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/cachaca-mineira-engenho-da-canastra/', '2026-11-03'),
(19, 'ES-P19', 'cachaca-vale-da-canastra-750ml-imperial', 'CACHAÇA VALE DA CANASTRA 750ml IMPERIAL', 'A cachaça Vale da Canastra e a mais vendida da região da Serra da Canastra, como o próprio nome diz, é feita a partir de canas rigorosamente selecionadas. Linha Premium, envelhecida em tonéis de madeira de amendoim, a cachaça Vale da Canastra tem o sabor refinado, qualidade e paladar diferenciado. Volume 750ml.

Se nessa casa tem goteira, pinga nimim! Falando em cachaça, você com certeza lembra de Minas Gerais. Após rigorosa consulta aos melhores alambiques mineiros o Kanto de Minas traz uma seleção exclusiva com as melhores cachaças mineiras. É o Kanto seguindo no garimpo das melhores iguarias das Minas Gerais para você.

Somos artesanais, mineiros e simples.

Um pedacinho de Minas Gerais na palma de sua mão.

Deguste com prazer.', '750 ml', 'Encantos da Serra', 1, 'garrafa', 17490, NULL, 8000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', FALSE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/110211564337495ecead813cb430-68767462-1590603137_l-4c26cc50d636181fb917303375237439-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/cachaca-vale-da-canastra-750ml-imperial/', '2026-11-03'),
(20, 'ES-P20', 'cachaca-vale-da-canastra-750ml-magnate', 'CACHAÇA VALE DA CANASTRA 750ml MAGNATE', 'A cachaça Vale da Canastra e a mais vendida da região da Serra da Canastra, como o próprio nome diz, é feita a partir de canas rigorosamente selecionadas. Linha Premium, envelhecida em tonéis de madeira de amendoim, a cachaça Vale da Canastra tem o sabor refinado, qualidade e paladar diferenciado. Volume 750ml.

Se nessa casa tem goteira, pinga nimim! Falando em cachaça, você com certeza lembra de Minas Gerais. Após rigorosa consulta aos melhores alambiques mineiros o Kanto de Minas traz uma seleção exclusiva com as melhores cachaças mineiras. É o Kanto seguindo no garimpo das melhores iguarias das Minas Gerais para você.

Somos artesanais, mineiros e simples.

Um pedacinho de Minas Gerais na palma de sua mão.

Deguste com prazer.', '750 ml', 'Encantos da Serra', 1, 'garrafa', 16990, NULL, 8000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', FALSE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/11029938768115eceb3dcba3335-74742970-1590604764_l-f64590ee2efa24a79117303373847475-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/cachaca-vale-da-canastra-750ml-magnate/', '2026-11-03'),
(21, 'ES-P21', 'cachaca-vale-da-canastra-prata-670ml', 'Cachaça Vale da Canastra Prata 670ML', 'Cachaça Vale da Canastra Prata - 670ml A cana da cachaça Vale da Canastra é cultivada nos solos férteis da região da Serra da Canastra, berço da nascente do…', '670 ml', 'Encantos da Serra', 1, 'garrafa', 4900, NULL, 8000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', FALSE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2023-09-21-at-23-16-00-d176290f8daaf0c48717169456012041-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/cachaca-vale-da-canastra-prata-670ml/', '2026-11-03'),
(22, 'ES-P22', 'carne-na-lata-artesanal-900g', 'Carne na Lata artesanal 900g', 'Carne na Lata artesanal
Cada lata Contém 900g. Sendo cerca de 600g de carne e 300g de banha suína.

Neste processo a carne é frita lentamente em sua própria gordura e em seguida armazenada em uma lata, vem daí a origem do seu nome, onde é coberta pela própria gordura, retirando assim grande parte da água e umidade do preparo.

Recomendações:
- Aqueça a carne no micro-ondas, air fryer, ou em uma panela juntamente com a banha.
- Na embalagem mantenha a carne coberta pela gordura.
- Armazenar em temperatura ambiente longe de umidade.
- Não introduzir talher úmido para retirar o alimento.
- Após o consumo da carne poderá utilizar a banha normalmente substituindo pelo óleo de soja.

Experimente esta novidade fabricada na Serra da Canastra!', '900 g', 'Encantos da Serra', 3, 'un', 5490, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-23-43-53-5def0f2adc6ad8d88317232579796185-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-23-43-41-9e8458bc6a4223583f17232579797166-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/carne-na-lata-artesanal-900g/', '2026-11-03'),
(23, 'ES-P23', 'doce-de-leite-na-palha-artesanal', 'Doce de Leite na Palha Artesanal', 'Doce de leite na palha. Feito com leite puro, ponto de brigadeiro, casquinha por fora e mole por dentro.', 'Unidade', 'Encantos da Serra', 4, 'pote', 2500, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-23-17-38-4025b5569ec953ae4217232562730255-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-42-32-1-685e7b978aa7d8f92517232560992594-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-42-32-2-d22fc1596a6bafd89a17232560992010-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-42-32-c4bc295b0cdbc699c717232560989041-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/doce-de-leite-na-palha-artesanal/', '2026-11-03'),
(24, 'ES-P24', 'geleia-de-pimenta-com-pequi', 'Geleia de Pimenta com Pequi', 'Geleia de Pimenta com Pequi 260g', '260 g', 'Encantos da Serra', 5, 'un', 2000, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-23-36-04-745eb0052cd3f247c617232573837483-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/geleia-de-pimenta-com-pequi/', '2026-11-03'),
(25, 'ES-P25', 'geleia-de-pimenta-extra-forte', 'Geleia de Pimenta Extra Forte', 'Geleia de Pimenta Extra Forte 260g', '260 g', 'Encantos da Serra', 5, 'un', 2000, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-23-37-00-668e0190b91ed9449f17232574578143-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/geleia-de-pimenta-extra-forte/', '2026-11-03'),
(26, 'ES-P26', 'geleia-uai-abacaxi-defumado-peso-260g', 'Geleia Uai Abacaxi Defumado Peso: 260G', '', '260 g', 'Encantos da Serra', 5, 'un', 2000, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-23-28-59-2fb41a1f53bc8de0b817232569653229-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/geleia-uai-abacaxi-defumado-peso-260g/', '2026-11-03'),
(27, 'ES-P27', 'goiabada-cascao-artesanal-serra-da-canastra', 'Goiabada Cascão artesanal Serra da Canastra', 'Goiabada Cascão artesanal Serra da Canastra
embalagem 500g', '500 g', 'Encantos da Serra', 4, 'un', 2300, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-23-53-34-cd65ab0547293d940f17232584704778-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-23-53-34-83039de94447888bb617232584775538-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/goiabada-cascao-artesanal-serra-da-canastra/', '2026-11-03'),
(28, 'ES-P28', 'kit-parmesao-quatro-queijos', 'Kit Parmesão quatro queijos', 'Kit 4 Parmesão 500g!', '500 g', 'Encantos da Serra', 6, 'kit', 3990, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/queijo-parmesao-kit-parmesao-2-b6d8e5eb1b5e7a7c2917169463639169-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/kit-com-4-e1d02fa3e0b5c3fde617232520040480-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/kit-parmesao-quatro-queijos/', '2026-11-03'),
(29, 'ES-P29', 'maturador-queijo-mdf-delicia-mineira', 'Maturador Queijo MDF Delícia Mineira', '', 'Unidade', 'Encantos da Serra', 9, 'un', 3990, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/4b4723aa4d399e05a173ca11024fe14b-1e873a88996f315dd217245380345284-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/51405c69727534471570607452a53dc0-61561a4ddff18762ae17245380343501-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/fca29cfd947360e53e532776eec8632c-8692a67be11183334b17245380344087-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/maturador-queijo-mdf-delicia-mineira/', '2026-11-03'),
(30, 'ES-P30', 'molho-agridoce-de-pimenta-com-alho-caramelizado-frasco-260g', 'Molho Agridoce de Pimenta com Alho Caramelizado - Frasco 260g', 'Molho Agridoce de Pimenta com Alho Caramelizado - Frasco 260g

Nosso Molho de Pimenta com alho Caramelizado é uma explosão de sabores deliciosos que irão dar um toque especial em suas refeições. Combinando o sabor forte da pimenta com o doce do alho caramelizado, este molho é perfeito para ser usado em carnes vermelhas e brancas, churrascos, hamburgueres e muito mais.

O molho é feito com ingredientes cuidadosamente selecionados e com a melhor qualidade, garantindo que você tenha uma experiência gastronômica única. Com uma textura suave e um sabor inconfundível, este molho será o destaque de qualquer prato.

Experimente o nosso Molho de Pimenta com alho Caramelizado e surpreenda-se com a sua capacidade de transformar refeições comuns em algo extraordinário. Ideal para quem gosta de sabores intensos e não tem medo de experimentar novos aromas e sabores. Compre agora e torne suas refeições ainda mais especiais!', '260 g', 'Encantos da Serra', 5, 'pote', 2000, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', FALSE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-23-25-37-1819cdf8d4ff9ff86f17232567950079-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/molho-agridoce-de-pimenta-com-alho-caramelizado-frasco-260g/', '2026-11-03'),
(31, 'ES-P31', 'molho-de-pimenta-defumada-agridoce', 'Molho de Pimenta Defumada Agridoce', 'Molho de Pimenta Defumada Agridoce 260g', '260 g', 'Encantos da Serra', 5, 'pote', 2000, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-23-30-12-7405350d734e8a836f17232570302386-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/molho-de-pimenta-defumada-agridoce/', '2026-11-03'),
(32, 'ES-P32', 'mucarela-nozinho-branca', 'Muçarela Nozinho Branca', 'Muçarela nozinho é simplesmente irresistível, derrete na boca e vai conquistar o seu paladar com sua textura macia e sabor suave. Perfeito para qualquer ocasião, seja para um lanche rápido, acompanhando aquele vinho especial ou até mesmo em receitas mais elaboradas. Surpreenda-se com a qualidade e o sabor único deste queijo produzido com ingredientes selecionados e cuidados especiais', 'Unidade', 'Encantos da Serra', 8, 'un', 3990, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/queijo-nozinho-tipo-mussarela-4999-o-kg-emporio-jeitinho-de-minas-ribeirao-preto-sp-71d08567b433dc93ea17169481287007-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/dsc0331-da3179a093862fc91a17232525642538-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/mucarela-nozinho-branca/', '2026-11-03'),
(33, 'ES-P33', 'mucarela-palito-branca', 'Muçarela Palito Branca', 'Muçarela Palito branca,
embalagem 500g', '500 g', 'Encantos da Serra', 8, 'un', 3500, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-04-05-at-3-13-58-pm-98bc74e2d0d53798c217169456538088-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/mucarela-palito-branca/', '2026-11-03'),
(34, 'ES-P34', 'mucarela-palito-temperada', 'Muçarela Palito Temperada', '', 'Unidade', 'Encantos da Serra', 8, 'un', 3990, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/dsc0339-86ac020ab7174517bf17232527580113-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/dsc0337-9288ffb797228f359a17232527580213-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/mucarela-palito-temperada/', '2026-11-03'),
(35, 'ES-P35', 'mucarela-trancinha', 'Muçarela Trancinha', 'Muçarela Trancinha Branca
embalagem 500g', '500 g', 'Encantos da Serra', 8, 'un', 3990, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-05-28-at-22-37-24-1-8331c13f7116ec455e17169467003599-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/mucarela-trancinha/', '2026-11-03'),
(36, 'ES-P36', 'palito-queijo-canastra', 'PALITO QUEIJO CANASTRA', 'PALITO DE QUEIJO CANASTRA

EMBALAGEM COM 400G EM MÉDIA.
OPÇÃO DE NOZINHO E PALITO DE QUEIJO CANASTRA', '400 g', 'Encantos da Serra', 9, 'un', 2590, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-10-02-at-16-49-54-57a4581acfa73ea41a17303345632303-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/palito-queijo-canastra/', '2026-11-03'),
(37, 'ES-P37', 'parmesao-capa-preta', 'Parmesão capa preta', 'Parmesão artesanal Capa Preta Serra da Canastra

400g', '400 g', 'Encantos da Serra', 9, 'un', 5890, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-10-at-00-13-30-7319c606ffce43af2917232596795808-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-10-at-00-13-20-ff8975ef8d34001c4017232596797640-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/parmesao-capa-preta/', '2026-11-03'),
(38, 'ES-P38', 'parmesao-com-manjericao-novidade', 'Parmesão com Manjericão - NOVIDADE', 'Parmesão com requeijão artesanal da Serra da Canastra
NOVIDADE.', 'Unidade', 'Encantos da Serra', 9, 'un', 5590, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-42-31-6fd649eb10e681f7c117232556801115-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/parmesao-com-manjericao-novidade/', '2026-11-03'),
(39, 'ES-P39', 'picanha-suina-defumada-500g', 'Picanha Suína Defumada 500g', 'Picanha Suína Defumada artesanal
embalagem aproximada 500g

produto pronto para consumo.', '500 g', 'Encantos da Serra', 3, 'un', 3990, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-04-05-at-3-13-59-pm-c95d6e5ce7f75be9a017169460362931-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-22-57-14-53df82d0391dd158ef17232550485387-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/picanha-suina-defumada-500g/', '2026-11-03'),
(40, 'ES-P40', 'pipoca-com-leite-ninho-120g', 'Pipoca com Leite Ninho 120g', '', '120 g', 'Encantos da Serra', 2, 'un', 1900, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-24-at-19-36-45-6a251c9ff6a6ab666f17245391630384-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-24-at-19-36-56-9257baa8f34bb0df5117245391635311-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-24-at-19-37-11-31795d86d0f9432fc517245391642401-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/pipoca-com-leite-ninho-120g/', '2026-11-03'),
(41, 'ES-P41', 'pipoca-com-ovolmatine-120g', 'Pipoca com Ovolmatine 120g', 'Pipoca com Leite Ninho 120g', '120 g', 'Encantos da Serra', 2, 'un', 1900, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/418462136_17935071641794841_6370315560681581623_n-b2dd779ea5cba2b08b17245393716806-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/pipoca-com-ovolmatine-120g/', '2026-11-03'),
(42, 'ES-P42', 'provolone-defumado-puro', 'Provolone Defumado Puro', 'Provolone Defumado Puro
embalagem 500g', '500 g', 'Encantos da Serra', 3, 'un', 3990, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/dsc0202-2b26ebe5947907e58417232560402230-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-10-at-00-11-00-26e8863b16d270c9d617232594953568-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/provolone-defumado-puro/', '2026-11-03'),
(43, 'ES-P43', 'provolone-puro', 'Provolone Puro', 'Provolone Puro

embalagem aproximadamente 500g', '500 g', 'Encantos da Serra', 9, 'un', 3990, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-04-05-at-3-14-00-pm-1-a35fa6a513e8629d9d17169452822606-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/dsc0351-a8e1a7acdcc4edeb7817232542490811-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/provolone-puro/', '2026-11-03'),
(44, 'ES-P44', 'provolone-recheado-com-requeijao-bombolone', 'Provolone recheado com Requeijão - BOMBOLONE', 'Provolone trufado com requeijão

Peça com aproximadamente 500g', '500 g', 'Encantos da Serra', 9, 'un', 3990, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-04-05-at-3-14-02-pm-7ab835af377400746f17169451738207-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/captura-de-tela-2024-08-09-212957-e2641af9ca952574be17232498115070-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/01f596f4-b4aa-417b-a387-94f339368ade-f8d6bdbd0ac6137c4517232532532091-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/provolone-recheado-com-requeijao-bombolone/', '2026-11-03'),
(45, 'ES-P45', 'provolone-recheado-com-salaminho', 'Provolone Recheado com salaminho', 'Provolone Recheado com salaminho

peso aproximado de 500g', '500 g', 'Encantos da Serra', 3, 'un', 4490, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-45-55-ab6d36e222d49e93fc17232600291436-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-45-57-2-23a055fae9fdc7c4f017232600293253-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-45-57-c543fc7b440f56375617232600292248-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/provolone-recheado-com-salaminho/', '2026-11-03'),
(46, 'ES-P46', 'queijo-artesanal-organico-faz-bem-organico-meia-peca', 'Queijo Artesanal orgânico - Faz Bem Orgânico - meia peça', 'Queijo Artesanal orgânico - Faz Bem Orgânico - meia peça
aproximadamente 550g

A Faz O Bem Orgânicos nasceu do sonho de pessoas que amam a terra e possuem uma ligação emocional com ela e que sonharam produzir algo familiar e em pequena escala, de forma sustentável e ligada aos seus valores e princípios.

Para realizar este sonho, o engenheiro agrônomo, Vinícius Soares, deixou o emprego em uma multinacional do setor de laticínios e voltou para sua terra natal em Piumhi, Minas Gerais. E em 2019 começou a estruturar o projeto na pequena propriedade da família, que fica à beira do ribeirão Araras, afluente do Rio São Francisco.

Na produção da comida dos animais não são utilizados adubos químicos, agrotóxicos e nem transgênicos e as vacas são tratadas com homeopatia, fitoterapia, vacinação e controle biológico.

O queijo obteve o selo “Orgânico Brasil” e é o primeiro e único queijo Canastra orgânico certificado!

O queijo é só uma consequência da nossa missão, do nosso propósito e do bem que fazemos todos os dias.

Não almejamos fazer o melhor queijo do mundo, mas sim, o melhor queijo para o mundo!', '550 g', 'Encantos da Serra', 9, 'un', 7290, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-05-28-at-22-37-24-cad74a2f1bcf7cc9d717169467266386-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2023-08-12-at-15-10-46-b86614ef2951fc332617232539873477-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2023-08-12-at-15-10-46-1-7eccf8e04a6ee671f417232539870171-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-artesanal-organico-faz-bem-organico-meia-peca/', '2026-11-03'),
(47, 'ES-P47', 'queijo-artesanal-organico-faz-bem-organico-peca', 'Queijo Artesanal orgânico - Faz Bem Orgânico - Peça', 'Queijo Artesanal Premiado orgânico Faz Bem Orgânico - Peça

aproximadamente 1kg

A Faz O Bem Orgânicos nasceu do sonho de pessoas que amam a terra e possuem uma ligação emocional com ela e que sonharam produzir algo familiar e em pequena escala, de forma sustentável e ligada aos seus valores e princípios.

Para realizar este sonho, o engenheiro agrônomo, Vinícius Soares, deixou o emprego em uma multinacional do setor de laticínios e voltou para sua terra natal em Piumhi, Minas Gerais. E em 2019 começou a estruturar o projeto na pequena propriedade da família, que fica à beira do ribeirão Araras, afluente do Rio São Francisco.

Na produção da comida dos animais não são utilizados adubos químicos, agrotóxicos e nem transgênicos e as vacas são tratadas com homeopatia, fitoterapia, vacinação e controle biológico.

O queijo obteve o selo “Orgânico Brasil” e é o primeiro e único queijo Canastra orgânico certificado!

O queijo é só uma consequência da nossa missão, do nosso propósito e do bem que fazemos todos os dias.

Não almejamos fazer o melhor queijo do mundo, mas sim, o melhor queijo para o mundo!', '1 kg', 'Encantos da Serra', 9, 'kg', 13690, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2023-08-12-at-15-03-04-1-aeeb2cb6557cd64f7817232538314446-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2023-08-12-at-15-03-04-44023aff6efc94354717232538315406-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2023-08-12-at-15-10-44-f458e9471eaef0304117232538315593-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2023-08-12-at-15-10-45-13ca3cceef59fc479d17232538310040-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-artesanal-organico-faz-bem-organico-peca/', '2026-11-03'),
(48, 'ES-P48', 'queijo-artesanal-romeu-e-julieta', 'Queijo Artesanal Romeu e Julieta', 'Queijo Artesanal Romeu e Julieta
Queijo + Goiabada
embalagem 500g', '500 g', 'Encantos da Serra', 9, 'un', 3990, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/163967722161bb7d2592c05_75_75-eaa6d4706800875fa717169477436445-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-45-56-aec6dbda65907099e017232547734803-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-artesanal-romeu-e-julieta/', '2026-11-03'),
(49, 'ES-P49', 'queijo-artesanal-trufado-com-goiabada', 'Queijo Artesanal Trufado com Goiabada', '', 'Unidade', 'Encantos da Serra', 4, 'un', 4500, NULL, 8000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/sebrae-lages-keylex-03-3-scaled-a7c0ad7dcd63f1a84e17232557786781-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-45-54-2-084b9d09860c22a52817232557777625-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-artesanal-trufado-com-goiabada/', '2026-11-03'),
(50, 'ES-P50', 'queijo-canastra-curado-meia-peca', 'Queijo Canastra - Curado Meia peça', 'Queijo Canastra - Curado Meia peça
aproximadamente 600g', '600 g', 'Encantos da Serra', 9, 'un', 4290, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-05-28-at-22-37-25-2-a4f7289b2fc2e80e3017169468161639-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/sem-titulo-9e50ca3ea63098425b17232482260604-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-canastra-curado-meia-peca/', '2026-11-03'),
(51, 'ES-P51', 'queijo-canastra-meia-cura-meia-peca', 'Queijo Canastra Meia Cura Meia Peça', 'embalagem com aproximadamente 500g', '500 g', 'Encantos da Serra', 9, 'un', 3990, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/cheese-3463368_1280-819e6b64f42abd836117169458560088-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-canastra-meia-cura-meia-peca/', '2026-11-03'),
(52, 'ES-P52', 'queijo-chips-provolone-desidratado-alho-170g', 'queijo chips provolone desidratado Alho 170g', '', '170 g', 'Encantos da Serra', 2, 'un', 2500, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/fd2cc5da-9ee1-465d-b4bc-0bd1483bd667-90b2ff0be98b0c153b17232615375277-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-chips-provolone-desidratado-alho-170g/', '2026-11-03'),
(53, 'ES-P53', 'queijo-chips-provolone-desidratado-chimichurri-170g', 'queijo chips provolone desidratado Chimichurri 170g', '', '170 g', 'Encantos da Serra', 2, 'un', 2500, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/chips_de_provolone_tradicional_190g_155_1_20200810111206-650de850f86da53bdb17232615616665-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-chips-provolone-desidratado-chimichurri-170g/', '2026-11-03'),
(54, 'ES-P54', 'queijo-chips-provolone-desidratado-pimenta-170g', 'queijo chips provolone desidratado Pimenta 170g', '', '170 g', 'Encantos da Serra', 2, 'un', 2500, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/chips_de_provolone_tradicional_190g_155_1_20200810111206-91f190de00d5dffbbd17232615910676-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-chips-provolone-desidratado-pimenta-170g/', '2026-11-03'),
(55, 'ES-P55', 'queijo-chips-provolone-desidratado-salsa-170g', 'queijo chips provolone desidratado salsa 170g', '', '170 g', 'Encantos da Serra', 2, 'un', 2500, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/fd2cc5da-9ee1-465d-b4bc-0bd1483bd667-742ccf419a8460407117232617530881-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-chips-provolone-desidratado-salsa-170g/', '2026-11-03'),
(56, 'ES-P56', 'queijo-chips-provolone-desidratado-tradicional-170g', 'queijo chips provolone desidratado tradicional 170g', '', '170 g', 'Encantos da Serra', 2, 'un', 2500, NULL, 12000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/fd2cc5da-9ee1-465d-b4bc-0bd1483bd667-bdec67a625b471fcf917169454668261-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/chips_de_provolone_tradicional_190g_155_1_20200810111206-e3d8ff54554b131c8617232512131790-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-chips-provolone-desidratado-tradicional-170g/', '2026-11-03'),
(57, 'ES-P57', 'queijo-parmesao-curado-com-cafe', 'QUEIJO PARMESÃO CURADO COM CAFÉ', 'QUEIJO PARMESÃO CURADO COM CAFÉ
500G', '500 g', 'Encantos da Serra', 9, 'un', 5590, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/captura-de-tela-2024-10-30-220848-ffc402f32d9ee3b33117303369852289-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-parmesao-curado-com-cafe/', '2026-11-03'),
(58, 'ES-P58', 'queijo-parmesao-de-panela1', 'QUEIJO PARMESÃO DE PANELA (Esgotado)', 'QUEIJO PARMESÃO DE PANELA

PEÇA DE APROXIMADAMENTE 1KG', '1 kg', 'Encantos da Serra', 9, 'kg', 3500, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-10-30-at-21-26-07-e07c459d5796d89f1817303344808514-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-parmesao-de-panela1/', '2026-11-03'),
(59, 'ES-P59', 'queijo-parmesao-defumado', 'QUEIJO PARMESÃO DEFUMADO', 'QUEIJO PARMESÃO DEFUMADO
500g

Por encomenda', '500 g', 'Encantos da Serra', 3, 'un', 4490, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/dsc0347-9f7af69724a57e379e17303336251203-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-parmesao-defumado/', '2026-11-03'),
(60, 'ES-P60', 'queijo-trufado-com-avela-artesanal', 'Queijo trufado com Avelã Artesanal', 'Queijo trufado com Avelã Artesanal
embalagem 400g', '400 g', 'Encantos da Serra', 9, 'un', 4500, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-45-49-80522ebb2cc253129d17232564339084-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-trufado-com-avela-artesanal/', '2026-11-03'),
(61, 'ES-P61', 'queijo-trufado-com-doce-de-leite-artesanal', 'Queijo trufado com Doce de Leite Artesanal', 'Queijo trufado com Doce de Leite Artesanal
Serra da Canastra

embalagem 400g', '400 g', 'Encantos da Serra', 4, 'pote', 4500, NULL, 8000, FALSE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-45-51-2-d309e49a9bd65fdf1317232563577055-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-trufado-com-doce-de-leite-artesanal/', '2026-11-03'),
(62, 'ES-P62', 'queijo-trufado-com-requeijao-e-azeitona', 'Queijo Trufado com Requeijão e Azeitona', 'Queijo Trufado com Requeijão e Azeitona
500g', '500 g', 'Encantos da Serra', 9, 'un', 4490, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/queijo-trufado-com-requeijao-e-azeitona-21-fe81ff944de26157dd16227121038393-480-0-06b4662e80c8cbfaf717303349902032-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-trufado-com-requeijao-e-azeitona/', '2026-11-03'),
(63, 'ES-P63', 'queijo-trufado-com-requeijao-mineiro-e-bacon', 'Queijo Trufado Com Requeijão Mineiro e Bacon', 'Queijo Trufado Com Requeijão Mineiro e Bacon
500g', '500 g', 'Encantos da Serra', 9, 'un', 4490, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/d763645f-a405-42be-aee4-f5c308fddff01-7da87023e0e856809516733570810747-240-0-9a20c14e48dd4a93c017303350463082-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-trufado-com-requeijao-mineiro-e-bacon/', '2026-11-03'),
(64, 'ES-P64', 'queijo-trufado-com-requeijao-mineiro-e-bacon-e-azeitona', 'Queijo Trufado Com Requeijão Mineiro e Bacon e Azeitona', 'Queijo Trufado Com Requeijão Mineiro e Bacon e Azeitona
500G', '500 g', 'Encantos da Serra', 9, 'un', 4590, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/img_4595-d60ee2b5fb87610e9117009188889450-240-0-990199c922b0bad03e17303347614346-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-trufado-com-requeijao-mineiro-e-bacon-e-azeitona/', '2026-11-03'),
(65, 'ES-P65', 'queijo-trufado-com-tomate-seco', 'Queijo trufado com tomate seco', 'Queijo trufado com tomate seco
500g', '500 g', 'Encantos da Serra', 9, 'un', 4500, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-10-at-00-28-34-0de0c969d97e8a36fd17232605714264-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-trufado-com-tomate-seco/', '2026-11-03'),
(66, 'ES-P66', 'queijo-trufado-com-tomate-seco1', 'Queijo Trufado Com Tomate Seco', 'Queijo Trufado Com Tomate Seco

500g', '500 g', 'Encantos da Serra', 9, 'un', 4490, NULL, 8000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/queijo-trufado-queijo-trufado-de-tomate-seco-bom-da-fazenda-p-1578073294949-9750a711422442ab4817303348085560-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/queijo-trufado-com-tomate-seco1/', '2026-11-03'),
(67, 'ES-P67', 'salaminho-defumado', 'Salaminho Defumado', '', 'Unidade', 'Encantos da Serra', 3, 'un', 2500, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2023-07-24-at-23-51-32-2a2ed4c4b2200f181517232548188181-1024-1024.webp","https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-42-37-2-6cda5cafb31638ec9e17232548186551-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/salaminho-defumado/', '2026-11-03'),
(68, 'ES-P68', 'tranca-ao-vinho', 'Trança ao Vinho', '', 'Unidade', 'Encantos da Serra', 8, 'un', 3990, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-09-at-21-45-58-634617ee055b95cfdc17232603774777-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/tranca-ao-vinho/', '2026-11-03'),
(69, 'ES-P69', 'tranca-temperada-550g', 'Trança Temperada 550g', '', '550 g', 'Encantos da Serra', 8, 'un', 3900, NULL, 12000, TRUE, 'Instrução operacional: embalagem protegida; manter em temperatura adequada.', TRUE, '["https://dcdn-us.mitiendanube.com/stores/004/696/843/products/whatsapp-image-2024-08-10-at-00-23-23-4451af7b7b2c73f73917232602209219-1024-1024.webp"]'::jsonb, 'https://encantosdaserra.lojavirtualnuvem.com.br/produtos/tranca-temperada-550g/', '2026-11-03');

INSERT INTO produtos_categorias (produto_id, categoria_id) VALUES
(1, 3),
(1, 9),
(2, 4),
(2, 9),
(3, 1),
(3, 9),
(4, 4),
(4, 2),
(5, 3),
(5, 6),
(5, 9),
(6, 7),
(7, 9),
(8, 9),
(9, 6),
(9, 9),
(10, 4),
(10, 2),
(10, 9),
(11, 9),
(12, 8),
(13, 8),
(14, 4),
(14, 2),
(15, 2),
(16, 1),
(17, 1),
(18, 1),
(18, 9),
(19, 1),
(19, 9),
(20, 1),
(20, 9),
(21, 1),
(21, 9),
(22, 3),
(23, 4),
(24, 5),
(25, 5),
(26, 5),
(26, 3),
(27, 4),
(27, 9),
(28, 6),
(28, 9),
(29, 9),
(30, 5),
(31, 5),
(32, 8),
(33, 8),
(34, 8),
(35, 8),
(36, 9),
(37, 9),
(38, 9),
(39, 3),
(40, 2),
(41, 2),
(42, 3),
(42, 9),
(43, 9),
(44, 9),
(45, 3),
(45, 9),
(46, 9),
(47, 9),
(48, 9),
(49, 4),
(49, 9),
(50, 9),
(51, 9),
(52, 2),
(52, 9),
(53, 2),
(53, 9),
(54, 2),
(54, 9),
(55, 2),
(55, 9),
(56, 2),
(56, 9),
(57, 9),
(58, 9),
(59, 3),
(59, 9),
(60, 9),
(61, 4),
(61, 9),
(62, 9),
(63, 9),
(64, 9),
(65, 9),
(66, 9),
(67, 3),
(68, 8),
(69, 8)
ON CONFLICT DO NOTHING;

INSERT INTO produtos_produtores (produto_id, produtor_id, capacidade_mensal_milesimos, custo_referencia_centavos, prazo_producao_dias) VALUES
(1, 6, 0, 2900, 0),
(2, 7, 0, 1800, 0),
(3, 1, 0, 3800, 0),
(4, 3, 0, 1500, 0),
(5, 7, 0, 2500, 0),
(6, 7, 0, 1293, 0),
(7, 7, 0, 2275, 0),
(8, 5, 0, 2730, 0),
(9, 7, 0, 2593, 0),
(10, 7, 0, 1950, 0),
(11, 7, 0, 2593, 0),
(12, 7, 0, 2593, 0),
(13, 7, 0, 2535, 0),
(14, 3, 0, 1950, 0),
(15, 3, 0, 1950, 0),
(16, 7, 0, 2593, 0),
(17, 7, 0, 4225, 0),
(18, 2, 0, 2600, 0),
(19, 1, 0, 11369, 0),
(20, 1, 0, 11044, 0),
(21, 1, 0, 3185, 0),
(22, 7, 0, 3569, 0),
(23, 7, 0, 1625, 0),
(24, 7, 0, 1300, 0),
(25, 7, 0, 1300, 0),
(26, 7, 0, 1300, 0),
(27, 7, 0, 1495, 0),
(28, 7, 0, 2593, 0),
(29, 7, 0, 2593, 0),
(30, 7, 0, 1300, 0),
(31, 7, 0, 1300, 0),
(32, 7, 0, 2593, 0),
(33, 7, 0, 2275, 0),
(34, 7, 0, 2593, 0),
(35, 7, 0, 2593, 0),
(36, 7, 0, 1684, 0),
(37, 7, 0, 3829, 0),
(38, 7, 0, 3634, 0),
(39, 7, 0, 2593, 0),
(40, 7, 0, 1235, 0),
(41, 7, 0, 1235, 0),
(42, 7, 0, 2593, 0),
(43, 7, 0, 2593, 0),
(44, 7, 0, 2593, 0),
(45, 7, 0, 2918, 0),
(46, 4, 0, 4739, 0),
(47, 4, 0, 8899, 0),
(48, 7, 0, 2593, 0),
(49, 7, 0, 2925, 0),
(50, 7, 0, 2789, 0),
(51, 7, 0, 2593, 0),
(52, 7, 0, 1625, 0),
(53, 7, 0, 1625, 0),
(54, 7, 0, 1625, 0),
(55, 7, 0, 1625, 0),
(56, 7, 0, 1625, 0),
(57, 7, 0, 3634, 0),
(58, 7, 0, 2275, 0),
(59, 7, 0, 2918, 0),
(60, 7, 0, 2925, 0),
(61, 7, 0, 2925, 0),
(62, 7, 0, 2918, 0),
(63, 7, 0, 2918, 0),
(64, 7, 0, 2984, 0),
(65, 7, 0, 2925, 0),
(66, 7, 0, 2918, 0),
(67, 7, 0, 1625, 0),
(68, 7, 0, 2593, 0),
(69, 7, 0, 2535, 0);
