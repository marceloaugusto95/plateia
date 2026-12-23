# Plateia: bilheteria com assentos ao vivo

Data: 2026-12-23
Estado: construído. Este documento é o desenho que guiou a construção; o README descreve o resultado.

## Objetivo

Plateia é uma bilheteria de demonstração que qualquer pessoa abre e usa sem cadastro. Ela mostra três problemas difíceis resolvidos: muita gente disputando o mesmo assento, pagamento confirmado por webhook e telas que se atualizam ao vivo.

Quem usa:

- **Recrutadores**, que precisam entender a ideia em um minuto, sem ler instruções.
- **Engenheiros**, que vão abrir o código, os testes e as decisões.

Metas:

- Ir do link ao ingresso emitido em cerca de um minuto.
- Mostrar números medidos na hora, nunca escritos à mão.
- Ficar no ar o ano todo em planos gratuitos.
- Rodar inteira no computador de quem clonar o repositório, com um comando e sem criar contas.

Seria um fracasso se um assento fosse vendido duas vezes, se o link abrisse lento ou fora do ar, se a demo pedisse dados pessoais ou se os números fossem encenados.

Fora desta versão: login, cadastro de eventos, área do organizador, leitura de ingressos na portaria, cupons, envio de e-mail, aplicativo e reinício de sala (quem quiser recomeçar abre uma sala nova).

## Telas

Todas em inglês (padrão) e português, com o seletor no topo. Funcionam no celular e no computador.

### 1. Início

Página estática, que não consulta o banco.

```
Plateia                                      EN | PT    GitHub
--------------------------------------------------------------
Noite no Cerrado · Teatro Plateia (evento fictício)

300 pessoas querem o mesmo assento. Só uma pode ficar com ele.

[ Entrar na demonstração ]

Demonstração: nenhum pagamento é real.
```

### 2. Sala

```
Noite no Cerrado                                   ao vivo (o)
                        P A L C O
 A   o o o # # o     o o x x o o     Premium  R$ 180
 B   o o @ @ o o     o o o o o o
 ...
 H   o o o o o o     o o o o o o     Padrão   R$ 120

 o livre    @ seu    # reservado    x vendido

 B3 e B4 · R$ 360,00                              [ Reservar ]

 [ Abrir em outro aparelho ]  [ Simular 300 compradores ]  [ Nova sala ]
```

Depois de reservar, o rodapé mostra a contagem regressiva, os botões "Pagar" e "Desistir" e o cartão de teste do Stripe com botão de copiar. Um aviso diz que qualquer nome serve no cartão.

"Abrir em outro aparelho" mostra o link da sala e um QR code. É o jeito mais rápido de ver o mapa mudar em duas telas.

### 3. Pagamento

Página do próprio Stripe, em modo de teste, no idioma escolhido. Enquanto o Stripe não estiver ligado, uma página da própria demo simula o pagamento e avisa isso na tela.

### 4. Ingresso

Evento, fila, assento, código e QR code. O QR code abre a página pública do ingresso, que informa se ele é válido.

### 5. Resultado do simulador

Painel dentro da sala. Os valores são sempre os da última execução.

```
                              Sem proteção    Com a regra no banco
Tentativas                        ...                 ...
Assentos vendidos                 ...                 ...
Tentativas recusadas              ...                 ...
Assentos vendidos em dobro        ...                 ...
Tempo por tentativa (p50/p95)     ...                 ...

[ Liberar assentos simulados ]
```

## Regras

### Sala

- Quem entra recebe uma sala própria: uma cópia do evento com 96 assentos, válida por 24 horas.
- A sala aceita compras nas primeiras 23 horas. Assim nenhum pagamento termina depois de ela vencer.
- Entrar de novo leva à sala que a pessoa já tem. "Nova sala" cria outra.
- São 8 filas de 12, com corredor no meio. Filas A a C custam R$ 180 (Premium) e D a H, R$ 120 (Padrão).
- O link da sala pode ser aberto em outros aparelhos. Cada navegador é um comprador diferente.
- Só quem criou a sala usa o simulador.

### Reserva

- Um pedido tem de 1 a 4 assentos e guarda quais são e quanto custam. Cada comprador tem no máximo um pedido aberto por sala.
- É tudo ou nada: se um dos assentos acabou de ser tomado, nenhum é reservado, e a tela diz qual foi perdido.
- A reserva dura 10 minutos.
- Ao clicar em "Pagar", ela passa a durar 35 minutos a partir do primeiro clique. A página do Stripe vale por no mínimo 30 minutos, e o assento não pode ser liberado enquanto ainda dá para pagar por ele. A tela conta o tempo da página, que fecha aos 31 minutos. Clicar de novo abre a mesma página.
- Reserva vencida não depende de limpeza: o próximo comprador simplesmente pega o assento. As telas recebem o fim de cada reserva e mostram o assento livre na hora certa, pelo relógio do servidor.
- Um novo pedido fecha o pedido vencido do mesmo comprador.
- "Desistir" fecha primeiro a página do Stripe e só depois libera os assentos. Se ela acabou de ser paga, o pedido segue como pago.

### Pagamento

- Só o Stripe confirma um pagamento, por webhook assinado ou quando o servidor pergunta diretamente a ele. Voltar para o site, sozinho, não confirma nada: a tela mostra "confirmando pagamento" até a resposta.
- Avisos repetidos não têm efeito.
- Reserva vencida que ninguém tomou ainda vale se o pagamento chegar.
- O valor inteiro é devolvido automaticamente, com o motivo na tela, quando o pagamento chega para um pedido que perdeu algum assento, foi cancelado ou foi fechado. Um segundo pagamento do mesmo pedido também é devolvido, sem aviso na tela, porque os ingressos continuam válidos.
- Se a devolução falhar, o pedido fica com "devolução pendente" e é retomado no próximo aviso do Stripe ou na próxima visita do comprador. Antes de tentar de novo, o sistema confere se o valor já foi devolvido.
- Aviso de página expirada libera os assentos do pedido.
- Preços em reais nos dois idiomas.
- O e-mail exigido pelo Stripe vai preenchido com um endereço fictício.

### Ao vivo

- Uma mudança de assento aparece em todas as telas abertas da sala em cerca de um segundo.
- Se a conexão ou o banco cair, a tela reconecta sozinha e recebe o estado completo. Sem resposta em 10 segundos, ela passa a consultar o servidor a cada 5 segundos.
- A atualização pausa depois de 10 minutos sem interação ou com a aba escondida, e volta com um toque.
- Há um teto de 4 horas de atualização ao vivo por dia, somando todas as salas. Acima dele, as telas consultam o servidor a cada 5 segundos.

### Acessibilidade

- O mapa inteiro funciona pelo teclado.
- Cada estado tem forma e cor diferentes, e cada assento tem descrição para leitor de tela, como "Fila B, assento 3, Premium, R$ 180, livre".
- Alvos de toque com pelo menos 24 por 24 pixels, mesmo em telas de 360 pixels.

## Como funciona por dentro

Base: Next.js 16 (App Router), React 19, TypeScript estrito, Tailwind CSS 4, Postgres no Neon com SQL explícito, Zod, Vitest, Playwright, pnpm e Node 22. Publicação na Vercel, com função e banco em São Paulo.

### O coração: duas barreiras no Postgres

**Na reserva**, uma transação trava os assentos pedidos e só continua se todos estiverem livres ou com reserva vencida.

```sql
select seat_id, status, held_until from seats
 where room_id = $1 and seat_id = any($2)
 order by seat_id
   for update;
```

**Na venda**, a tabela de ingressos tem chave única por sala e assento. Mesmo com um erro no código, o banco recusa o segundo ingresso.

Toda operação trava primeiro o pedido e depois os assentos, em ordem alfabética. Com a mesma ordem em todo lugar, dois pedidos não ficam esperando um pelo outro. Se ainda assim o banco abortar uma transação por disputa, ela é repetida até três vezes.

### Pagamento

- Nenhuma chamada ao Stripe acontece dentro de uma transação do banco.
- A confirmação é uma função só, chamada pelo webhook e pela consulta direta. Ela decide pelo estado do pedido, por isso repetir não muda o resultado.
- Estados do pedido: reservado, aguardando pagamento, pago, vencido, cancelado, devolução pendente e devolvido.

Há dois modos de pagamento com a mesma interface: **Stripe** e **simulado**. O simulado serve ao computador de quem desenvolve, ao CI e às publicações de teste, e também à produção enquanto o Stripe não estiver ligado.

### Atualização ao vivo

- Um gatilho no banco envia o aviso (`pg_notify`) na mesma transação da mudança. Se ela for desfeita, nenhum aviso sai.
- O navegador recebe os avisos por Server-Sent Events. Ao conectar, recebe o estado completo; depois, só as mudanças.
- Cada instância do servidor mantém uma única conexão direta com o banco para ouvir os avisos e os distribui para as telas ligadas a ela. As demais consultas usam o pool.
- A Vercel encerra a função aos 300 segundos, e o navegador reconecta sozinho.
- O banco dorme após 5 minutos parado e derruba essa conexão. Ela é refeita enquanto houver alguma tela conectada e sem pausa.

## Simulador

- São 300 compradores querendo 1 ou 2 assentos cada, com preferência pelas filas da frente e pelo centro. Eles chegam em 10 ondas de 30 pedidos simultâneos.
- Cada execução começa liberando as vendas simuladas da anterior. A mesma demanda roda duas vezes, a partir dos mesmos assentos livres:
  1. **Sem proteção:** o código consulta se o assento está livre e depois grava, em uma tabela separada e sem chave única. É o erro comum que o projeto quer evitar.
  2. **Com a regra no banco:** usa, na sala do visitante, o mesmo código de reserva e venda das compras reais. O mapa se enche ao vivo.
- Compradores simulados não passam pelo Stripe, e a tela informa isso.
- Assentos que o visitante já reservou ou comprou continuam dele. A tela sugere fazer esse teste.
- Cada tentativa fica gravada com resultado e duração, e os números da tela vêm de consultas a esses registros e aos ingressos.
- Uma execução por vez em cada sala, com intervalo mínimo de 30 segundos.

## Dados

| Tabela | Guarda |
|---|---|
| `rooms` | sala, quem criou, até quando vende e quando vence |
| `seats` | assento, preço, estado, pedido e fim da reserva |
| `orders` | comprador, origem, estado, valor, prazo e sessão de pagamento |
| `order_seats` | assentos e preços de cada pedido |
| `tickets` | ingresso e código, com chave única por sala e assento |
| `simulated_checkouts` | páginas de pagamento do modo simulado |
| `simulation_runs` e `simulation_attempts` | execuções e cada tentativa, com resultado e duração |
| `naive_tickets` | vendas da simulação sem proteção |
| `live_usage` | segundos de atualização ao vivo por dia |

- Valores em centavos, como número inteiro, sempre calculados no servidor.
- Nenhum dado pessoal: o comprador é um identificador aleatório em um cookie assinado, válido por 24 horas.
- Criar uma sala apaga até 20 salas vencidas há mais de uma hora, exceto as que têm pagamento ou devolução em andamento, que ficam por até 3 dias. Não há tarefa agendada.

## Limites e proteção

- **Vercel gratuita:** 360 GB-hora de memória por mês, para a conta inteira. O teto de 4 horas por dia limita a atualização ao vivo a cerca de 240 GB-hora e deixa folga para os outros sites da conta.
- **Neon gratuito:** 100 horas de computação por mês, ou cerca de 400 horas acordado no menor tamanho.
- No máximo 2.000 salas abertas. Acima disso, a tela pede para tentar mais tarde.
- O firewall da Vercel limita a criação de salas a 10 por IP a cada 10 minutos. O IP não é gravado no banco. O limite do simulador fica no próprio aplicativo.
- Segredos só em variáveis de ambiente, com varredura no CI.

## Testes

Com Postgres de verdade:

- 200 pedidos simultâneos pelo mesmo assento: exatamente um vence, em 20 repetições.
- Pedidos simultâneos de 2 a 4 assentos que se sobrepõem: nenhum travamento e nenhum pedido pela metade.
- Tentativa direta de gravar dois ingressos para o mesmo assento: o banco recusa.
- Reserva vencida: outro comprador consegue pegar, e o dono antigo consegue fazer novo pedido.
- Mesma confirmação entregue cinco vezes, uma após a outra e ao mesmo tempo: um só ingresso por assento.
- Pagamento que chega depois de um dos três assentos ser tomado: devolução inteira e nenhum ingresso.
- Pagamento de pedido cancelado: devolução.
- Devolução que falha na primeira vez: concluída na segunda, sem devolver duas vezes.
- "Desistir" de uma página que acabou de ser paga: o pedido termina pago.
- Assinatura de webhook inválida: recusada.
- Limpeza de salas: preserva as que têm pagamento em andamento.

No navegador, com pagamento simulado:

- Compra completa em inglês e em português.
- Dois navegadores na mesma sala veem a mudança um do outro.
- Simulador termina com zero assentos vendidos em dobro na coluna protegida.
- Compra completa usando só o teclado, sem falhas sérias no axe.

O CI roda tipos, lint, formatação, testes, build, varredura de segredos e a subida por Docker em cada pull request e em cada envio à `main`.

`docker compose up` sobe o aplicativo e o banco no modo simulado.

## Caminhos considerados

| Caminho | Vantagem | Custo |
|---|---|---|
| **Regra no Postgres (escolhido)** | O banco garante o resultado, mesmo com erro no código, e não exige outro serviço. | Em picos enormes, o banco vira o limite. |
| Trava temporária no Redis | Muito rápida e comum em bilheterias grandes. | Mais um serviço, e é preciso tratar a trava que vence no meio do pagamento. |
| Fila de compras | Aguenta picos sem sobrecarregar o banco. | O comprador espera a resposta, e a demo perde o efeito ao vivo. |

A regra no Postgres foi escolhida por ser a mais simples de explicar e de testar.

## Verificado antes de construir

- **Avisos ao vivo no Neon (2026-12-23):** 20 de 20 avisos enviados pelo pool chegaram à conexão direta, com mediana de 27 ms e máximo de 70 ms. O aviso de uma transação desfeita não foi enviado.
- **Região:** o Neon gratuito oferece São Paulo pela integração da Vercel.
- **Falta verificar:** o ambiente de teste do Stripe criado pela Vercel precisa aceitar preços em reais e permitir criar o webhook. O autor precisa assumir esse ambiente, porque o Stripe apaga os que ninguém assume.

## Pronto quando

- O site está no ar e uma compra completa funciona nele, do início ao ingresso.
- O simulador rodou em produção, e os números estão no README com data e método.
- Todos os testes passam no CI.
- O README, em inglês com versão em português, explica o problema, as decisões, os limites conhecidos e como rodar.
- O cartão do projeto está no portfólio, com imagens, nos dois idiomas.
