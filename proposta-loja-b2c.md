# Loja B2C — notas para discussão

Status: proposta em discussão. Este documento registra a conversa; não altera o ERP nem representa uma decisão de implementação.

## A experiência para o cliente

A loja deve parecer uma loja, não uma versão reduzida do ERP. A navegação pode começar com **Produtos**, **Carrinho**, **Meus pedidos** e **Minha conta**. O catálogo pode ser aberto sem login, com busca e filtros por categoria e disponibilidade. A conta é necessária para enviar o pedido, acompanhar a compra e falar com a equipe. Assim, quem chega por um link consegue conhecer os produtos antes de preencher um cadastro.

Na ficha do produto, mostrar fotos, descrição, preço, unidade ou peso, quantidade e eventuais opções de personalização. No exemplo de um queijo da Canastra, um botão «Perguntar sobre este produto» abre o assistente já com o queijo selecionado. No carrinho, mostrar o subtotal e informar **«Frete a confirmar pela equipe»** antes de o cliente enviar a solicitação.

## Do carrinho à entrega

1. **Explorar e adicionar ao carrinho.** O cliente escolhe produto, quantidade e opções disponíveis. No catálogo, o botão pode ser **Adicionar ao carrinho**; no checkout, **Solicitar pedido**. Isso deixa claro que ainda não houve cobrança.
2. **Identificar-se e escolher o endereço.** Ao enviar o pedido, coletar nome, contato verificado e, para entrega, CEP, número, complemento quando houver e demais dados necessários ao endereço. Guardar o endereço escolhido no pedido para que uma edição posterior do cadastro não altere a entrega já combinada. Idade foi levantada na conversa; a recomendação é não exigir idade ou data de nascimento de todos sem motivo definido. Se houver venda de bebidas alcoólicas ou outro item com restrição, definir como e quando verificar a idade nesse fluxo.
3. **Abrir o pedido e a conversa.** Criar um card no Kanban interno já no envio, com estado visível de **Aguardando cotação de frete**. Para o cliente: «Recebemos seu pedido. Vamos calcular o frete e avisar aqui antes do pagamento». O número do pedido e o chat ficam acessíveis também em **Meus pedidos**, sem depender de como a pessoa abriu a compra.
4. **Cotar e apresentar o total.** Atendimento confirma estoque, frete, prazo e ajustes de personalização. A cotação aparece no pedido como um resumo estruturado — itens, frete, adicionais, descontos, total e prazo estimado — com botão **Aceitar e pagar**. O chat explica e permite tirar dúvidas, mas a aprovação fica registrada no pedido. Se mudar preço, frete ou itens, emitir nova revisão e invalidar a cobrança anterior quando o provedor permitir. Uma confirmação tardia de cobrança antiga deve ir para conciliação, sem liberar o pedido automaticamente.
5. **Cobrar via InfinitePay.** Integrar Pix e cartão conforme os recursos disponíveis para a conta do estabelecimento. A opção inicial a avaliar é o checkout hospedado pelo provedor, sem coletar dados do cartão no ERP. Mostrar QR Pix dentro da loja só se a integração disponibilizar esse recurso; caso contrário, apresentar o Pix no checkout do provedor. Antes de escolher o desenho, confirmar na documentação oficial disponibilidade de Pix, cartão, identificadores, callback, consulta de status, expiração e estorno.
6. **Confirmar o pagamento e mover o mesmo card.** Retorno do navegador, mensagem do cliente ou comprovante anexado não confirmam pagamento. O backend valida a confirmação com o provedor e concilia identificador da cobrança, pedido e valor. Tratar notificações duplicadas sem contabilizar duas vezes. Com o pagamento integral confirmado, o mesmo card fica apto para separação; não se cria outro pedido.
7. **Acompanhar a entrega.** Exibir atualizações automáticas e histórico no chat do pedido: solicitação recebida, cotação pronta, pagamento confirmado, em separação, saiu para entrega e entregue. Eventos vêm do estado registrado pelo ERP, não de texto interpretado pelo assistente. Avisos fora da loja podem entrar depois para trazer o cliente de volta à conversa.

O caso do **frete** define a ordem do fluxo: o card precisa existir antes do pagamento para alguém cotar. O que muda quando o cliente paga é o estado do card. Para um piloto, a cotação pode aproveitar a etapa interna de análise com uma etiqueta de frete pendente, antes de decidir se merece uma coluna exclusiva.

A criação do card deve ser **automática ao enviar o pedido**, não ao adicionar um produto ao carrinho. Um clique repetido ou reenvio da mesma solicitação deve retornar o mesmo pedido. O frete é de responsabilidade **exclusiva da equipe**: só perfis internos autorizados informam ou revisam o valor, e o cliente apenas consulta e aceita a cotação. Distinguir **frete pendente** de **frete grátis (R$ 0,00)**.

## Status, pagamento e notificações

- **Kanban interno:** manter dois sinais no mesmo card. A coluna mostra a etapa operacional; um selo de pagamento mostra **Aguardando pagamento**, **Pago**, **Em conciliação** ou **Estornado**, conforme o caso. O selo «Pago» só aparece após a confirmação registrada com valor e data, e não muda porque alguém arrastou o card. Permitir filtrar **Pagos aguardando separação**, inclusive se houver pendência de estoque.
- **Meus pedidos:** mostrar o status atual em linguagem simples, como «Calculando frete», «Frete pronto para aprovação», «Pagamento confirmado» ou «Saiu para entrega». Em cada pedido, uma área **Atualizações** mantém o histórico e indica mensagens não lidas. Uma central de notificações da loja pode levar diretamente ao pedido certo. Para a equipe, destacar novas mensagens e cotações pendentes no card.
- **WhatsApp no piloto:** quando a equipe publicar a cotação de frete, enviar um aviso para quem tiver autorizado esse canal no número informado. Usar a fila e o webhook de avisos existentes, conectados a um provedor oficial do WhatsApp Business, com um modelo de mensagem aprovado quando exigido. Exemplo: «O frete do seu pedido nº 1042 está pronto. Veja o valor e o prazo em Meus pedidos: [link]». O link leva ao pedido após o login; o WhatsApp serve para avisar, e a conversa com a equipe continua no site. Registrar o resultado do envio e usar o pedido e a revisão da cotação para evitar duplicidade em reprocessamentos. Se o envio falhar ou a pessoa desativar esse canal, a cotação permanece disponível no site.
- **Conta e sessão B2C:** sessão da loja separada da sessão do ERP, com token de curta duração e renovação revogável. O backend valida que o token foi emitido para a loja, que o usuário está ativo e que o pedido, a conversa ou o endereço pertence à conta. Ocultar menus internos não substitui essa verificação. Um link de notificação abre a página do pedido, mas não concede acesso sem autenticação.

## Caixa de entrada e fila de atendimento

- **Uma fila da equipe, sem duplicar pedidos.** Ao enviar o pedido, o cliente gera automaticamente o card no Kanban e uma pendência de cotação na **Caixa de entrada** interna. As duas telas apontam para o mesmo pedido. O Kanban mostra a etapa operacional; a caixa de entrada mostra o que precisa de resposta.
- **Visões da caixa de entrada:** **Cotações pendentes**, **Mensagens não lidas** e **Meus atendimentos**. Cada linha mostra número do pedido, motivo da pendência, responsável, tempo de espera e prazo. As cotações vencidas aparecem primeiro, seguidas das mais próximas de vencer. A equipe pode assumir o atendimento e abrir o pedido diretamente para responder ou publicar a cotação.
- **Prazo de resposta:** a proposta inicial é de **até 4 horas de atendimento** para cotar o frete, a confirmar com a equipe antes de divulgar. O horário de atendimento é configurável; pedidos feitos fora desse horário entram na fila na hora, mas a contagem começa no próximo período de atendimento. O cálculo considera apenas as horas em que a equipe atende.
- **O que o cliente vê:** em **Meus pedidos**, mostrar a previsão concreta, por exemplo, «Seu frete será cotado até amanhã, às 12h». Se o prazo passar, mostrar que a cotação ainda está pendente; não prorrogar o prazo silenciosamente. O prazo é para **responder com a cotação**, não para entregar o pedido.
- **Quando a pendência termina:** publicar a cotação encerra a pendência de frete e gera os avisos no site e, para quem autorizou, no WhatsApp. Mensagens novas do cliente continuam sinalizadas separadamente. Quem informa e revisa o frete é sempre a equipe.

## Cadastro, recomendações e análise financeira

Para criar conta, pedir nome e um contato verificado. Na primeira compra com entrega, pedir o endereço e, se necessário para a entrega, um telefone. Para melhorar recomendações, oferecer preferências **opcionais e editáveis** depois do cadastro: categorias favoritas e interesse em receitas, kits ou harmonizações, por exemplo.

O histórico de compras já permite recomendações úteis, como «Comprar novamente» e sugestões de combinações. Para o financeiro, começar por métricas agregadas — canais com maior conversão, ticket médio, recompra e desistências após a cotação de frete — sem enviar nome, telefone, endereço ou conversa privada ao modelo. Dados extras só entram no cadastro quando houver uma finalidade definida; não são pré-requisito para testar essas análises.

## Conferência do pedido atual: frete e desconto negativos

O carrinho interno declara `min="0"` nos dois campos, mas avança e envia por ações em JavaScript sem validar explicitamente os sinais. A [simulação](services/api/src/services/pedidos.js) recebe os valores numéricos e pode calcular uma prévia incorreta: frete negativo reduz o total; desconto negativo aumenta. O [banco](docker/postgres/init.sql) bloqueia o armazenamento de ambos. A correção proposta é validar no formulário, na API de simulação e na criação do pedido, exibindo uma mensagem clara. Desconto deve ser digitado como valor positivo (por exemplo, `10,00`) e aparecer como dedução (`− R$ 10,00`); frete aceito é zero ou positivo.

## Duas conversas, funções diferentes

- **Assistente de produtos:** dicas culinárias, receitas e harmonizações (por exemplo, vinho, assados e frituras), com contexto do produto selecionado. A descrição, ingredientes, origem e alergênicos declarados vêm da ficha oficial. Se a informação não estiver cadastrada, o assistente diz que não sabe. Sugestões culinárias aparecem como sugestões, e não como atributos verificados. Esse assistente não tem acesso ao RAG financeiro, aos dados de clientes nem às operações internas do ERP.
- **Chat do pedido:** conversa privada entre o comprador e a equipe autorizada, vinculada ao pedido. Mensagens humanas, eventos automáticos e eventuais mensagens do assistente devem ter autor identificado. No início, automatizar só confirmações e atualizações verificáveis; deixar frete, prazo, negociação e exceções com a equipe. As notas internas não aparecem para o cliente.

O `main.py` atual não tem um fluxo culinário e inclui `receita` entre os termos de faturamento. A melhoria proposta é criar um fluxo próprio para perguntas como «Como faço uma receita com este queijo?» e testar que «Qual foi a receita do mês?» continua sendo uma pergunta financeira no assistente interno. Abrir o assistente de produtos na ficha já informa qual produto está em foco; uma base curta de receitas e harmonizações permite testar respostas úteis mesmo antes de ampliar o conteúdo.

Para personalização, oferecer campos antes do pagamento quando o produto permitir (por exemplo, embalagem ou mensagem do cartão) e permitir ajustes pelo chat enquanto o pedido estiver em análise. Se o pedido já estiver pago, tratar como solicitação de mudança: a equipe avalia disponibilidade e, se necessário, apresenta complemento ou estorno, sem editar silenciosamente o que foi pago.

## O que já existe e o que muda

- O [formulário público atual](services/api/src/routes/publico.js) já recebe itens e detalhes de personalização e abre um pedido interno em `novo`. Ele não gera uma conta autenticada para o consumidor. O novo portal não deve atribuir pedidos antigos a uma conta apenas porque alguém digitou o mesmo telefone ou e-mail: primeiro é necessário comprovar a posse do contato e resolver possíveis cadastros duplicados.
- O [catálogo](services/api/src/routes/catalogo.js) e as [regras do pedido](services/api/src/businessRules.js) dão uma base para busca, totais, status, aprovação de orçamento personalizado e bloqueio da separação até a quitação de um pedido à vista.
- O [portal B2B](services/api/src/routes/portal.js) é uma referência para mostrar só pedidos do titular, mas não deve ser reaproveitado como se o varejo tivesse acesso a crédito comercial. A loja B2C precisa de identidade própria e permissões limitadas aos próprios pedidos, endereços e conversas, verificadas pela API.
- Faltam nesse fluxo o cadastro/login B2C, a cotação de frete aprovada pelo cliente, o chat persistente por pedido, a integração e conciliação de pagamentos e o assistente comercial separado do assistente interno. A API deve recalcular preço e validar disponibilidade ao emitir a cobrança. Se houver reserva temporária de estoque para pagamento, ela precisa expirar e liberar o estoque.

## Como dividir uma implementação futura

1. **Loja e atendimento:** catálogo público, carrinho, conta B2C, pedidos próprios, card automático, caixa de entrada com fila e prazo de cotação, chat com histórico, notificações no site e aviso de cotação pronta por WhatsApp. Para o piloto, o chat pode começar com atualização periódica, sem depender de infraestrutura de tempo real.
2. **Pagamento e conciliação:** Pix e cartão no checkout escolhido, estados de cobrança e confirmação integrada ao pedido e à separação. Validar o fluxo antes de abrir vendas reais.
3. **Assistente de produtos e recomendações:** enriquecer fichas, testar receitas e harmonizações, acompanhar onde o fluxo gera dúvidas ou abandono e avaliar outros avisos externos, como «Saiu para entrega».

## Pontos para acrescentar ao piloto

- **Validade e exceções da cotação:** definir por quanto tempo valor, prazo e disponibilidade ficam válidos. Quando expirar, oferecer **Pedir nova cotação**. Prever também o que a equipe faz quando falta estoque ou o endereço está fora da área atendida, sem cobrar antes da confirmação.
- **Pós-compra:** mostrar o comprovante ou resumo do pagamento e, quando existir, o rastreio da entrega. Deixar o cliente pedir ajuda ou solicitar cancelamento no próprio pedido. Definir quem resolve pedidos pagos que não podem ser atendidos e como o estorno será acompanhado.
- **Métricas para decidir o próximo passo:** acompanhar tempo de cotação, conversão de cotações em pedidos pagos e falhas no envio por WhatsApp. Assim dá para descobrir se a maior dificuldade está no prazo de resposta, no preço do frete ou na notificação.
- **Cenários de aceite:** testar clique duplo no checkout, frete grátis versus frete pendente, cotação revisada, WhatsApp indisponível, confirmação de pagamento duplicada e tentativa de abrir um pedido de outra conta. Em todos os casos, manter um único pedido e o histórico consistente.

## Plano de implementação do piloto

O que entra agora, na ordem em que cada parte depende da anterior:

1. **Banco e regras.** Perfil `cliente_b2c`, sessões da loja, código de verificação de e-mail, cotações de frete, mensagens do pedido, cobranças e os campos novos do pedido (origem, frete pendente, prazo da cotação, atendente). Validação de frete e desconto negativos na simulação e na criação. Prazo de cotação calculado em horas de atendimento.
2. **Conta e sessão da loja.** Token de acesso curto (15 minutos) emitido só para a loja, com renovação revogável guardada como hash. A API do ERP recusa token da loja e a loja recusa token do ERP. O cadastro só vira cliente no CRM depois do e-mail verificado; um cadastro B2C antigo com o mesmo e-mail é reaproveitado nesse momento.
3. **Pedido, cotação e conversa.** O envio do carrinho cria o card no Marco Zero com frete pendente. A equipe publica a cotação (frete, adicional, desconto, prazo e validade), o cliente aceita e o mesmo card segue para o Acerto. Mensagens do cliente, da equipe e do sistema ficam no pedido; notas internas não saem para a loja.
4. **Pagamento.** Checkout hospedado da InfinitePay: a API cria o link, o cliente paga lá e volta para a loja. A confirmação só vale depois da consulta `payment_check` feita pelo servidor, porque o webhook não é assinado. Cobrança paga duas vezes não gera dois recebimentos; pagamento em link de cotação substituída vai para conciliação. Sem a InfiniteTag configurada, a cobrança fica em modo manual e a equipe registra o recebimento no Financeiro.
5. **Caixa de entrada e selos.** Fila da equipe com cotações pendentes, mensagens não lidas e meus atendimentos, ordenada pelo prazo. No Kanban, selo de pagamento separado da coluna.
6. **Avisos.** Cotação pronta, pagamento confirmado e pedido enviado aparecem em Meus pedidos. WhatsApp só para a cotação pronta e só para quem autorizou.
7. **Assistentes.** Assistente de produtos na loja, com base própria de receitas e harmonizações e sem acesso a dados financeiros ou de clientes. No assistente interno, perguntas culinárias passam a ser respondidas e «receita do mês» continua financeira. A revisão do financeiro ganha um próximo passo por achado e o funil da loja.
8. **Loja no celular.** Página própria (`loja.html`), com catálogo, produto, carrinho, conta, Meus pedidos e conversa.

Fica fora do piloto, por depender de decisão ou de conta externa:

- **QR Pix dentro da loja.** A InfinitePay não oferece API para devolver o código Pix; ele aparece na página de pagamento dela.
- **Desconto no Pix.** O checkout aceita desconto por meio de pagamento com API Key; a loja não anuncia o desconto enquanto isso não for decidido.
- **Estorno automático.** A API da InfinitePay não estorna; o estorno é feito no app dela e registrado no Financeiro do ERP.
- **Chat pelo WhatsApp e verificação de telefone.** O WhatsApp só chama o cliente de volta para a loja.
- **Cálculo automático de frete.** O frete continua exclusivo da equipe.

Antes do piloto, confirmar **os CEPs atendidos, se haverá retirada, os horários da equipe e se a meta de 4 horas de atendimento é realista**. A segunda decisão é como lidar com estoque e personalização enquanto se aguarda pagamento.

## Situação do piloto

Os oito itens do plano estão implementados e rodando no ambiente local. Como usar está no [README](README.md#loja-do-consumidor).

| Parte | Situação | Como foi conferido |
|---|---|---|
| Conta e sessão da loja | Pronto | Unitários da API e cenários de aceite (token do ERP recusado na loja e o contrário, renovação de uso único). |
| Pedido, cotação e conversa | Pronto | 14 cenários de aceite em banco separado (`scripts/teste-loja.sh`) e fluxo completo pelo navegador no banco de ensaio. |
| Pagamento InfinitePay | Pronto no código, **sem teste com conta real** | Cenários de aceite contra um provedor simulado. O ambiente local está em modo manual. |
| Caixa de entrada e selos no quadro | Pronto | Telas conferidas no computador e no celular. |
| Avisos e WhatsApp da cotação | Pronto, **sem provedor ligado** | Os envios ficam registrados como `sem_provedor` até existir `AVISOS_WEBHOOK_URL`. |
| Assistente de produtos e receitas | Pronto | 77 testes do RAG, incluindo todo produto ativo com família e perguntas reais contra o catálogo. |
| Próximo passo e funil da loja na revisão financeira | Pronto | Testes de insights: cada proposta só usa números do próprio achado e não cita clientes da loja. |
| Loja no celular | Pronto | Telas a 390 px sem rolagem lateral, alvos de toque de 44 px, tema claro e escuro. |

Melhorias que entraram além do plano:

- **Receita de cozinha no assistente interno.** A pergunta que antes caía em "fora do escopo" agora é respondida, sem tirar o sentido financeiro de "receita do mês".
- **Contexto na conversa com o assistente.** Depois de uma resposta sobre um produto, "e como conservar?" continua no mesmo produto. Quem marcou no cadastro que evita álcool, lactose, carne suína ou pimenta não recebe essas sugestões.
- **Pedido pago sem estoque.** Em vez de travar, o pedido fica marcado e aparece em Exceções com uma nota interna explicando o motivo. O cliente vê o pagamento confirmado; avisar sobre o prazo fica com a equipe, pela conversa.
- **Página mais leve.** Compressão no Nginx e nas respostas JSON da API (o catálogo caiu de 73 KB para 11 KB), fotos carregadas sob demanda e cache de uma semana para imagens.
- **Banco de ensaio.** `scripts/loja-ensaio.sh` sobe uma segunda API para clicar na loja sem alterar os dados de demonstração.

O que falta para vender de verdade, tudo dependente de decisão ou conta externa:

1. **Conta InfinitePay.** Informar a InfiniteTag, fazer um pagamento real de valor baixo e conferir os nomes dos campos devolvidos. A integração seguiu a documentação pública e não há ambiente de testes do provedor.
2. **Endereço público HTTPS da API** para o webhook. Sem ele, o pagamento só é confirmado quando o cliente volta do checkout para a loja.
3. **Provedor de e-mail e WhatsApp** ligado ao webhook de avisos, e `LOJA_MODO_DEMO=false`. Hoje o código do cadastro aparece na tela.
4. **Texto de privacidade e termos** revisado por quem responde pela loja. O cadastro exige a marcação do aceite, mas o texto é provisório e a API ainda não guarda a data nem a versão aceita.
5. **Revisão da base de receitas** por alguém da casa: as 19 receitas e as combinações foram escritas para o piloto e não informam alergênicos nem ingredientes.
6. As decisões listadas acima continuam abertas: CEPs atendidos, retirada, expediente e meta de 4 horas.

